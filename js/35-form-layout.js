// ═══════════════════════════════════════════════════════════════════
// 35 — Edit layout (Simon, 12 Dec 2026)
// Admins rearrange a form: drag the boxes into the order they want, group
// them under named sections, set each one's width, hide the ones nobody
// uses. The saved layout is shared — everyone sees it. It only MOVES what
// the form already draws: no box is added, renamed or recalculated, and a
// hidden box stays in the page (not shown) so the form reads and saves
// exactly as before.
//
// Shared in covase_config 'form_layouts':
//   { <form key>: { sections:[{id,title,items:[{id,w}]}], hidden:[id] } }
// w = columns out of 12 (3 quarter, 4 third, 6 half, 12 full). Only forms
// that differ from their standard layout are stored. Admin-only on screen
// and in the database (phase-form-layouts.sql).
//
// A form joins in by (1) flRegister({key,title,body,modal,required}) and
// (2) calling flApply(key) at the end of the function that draws it. The
// standard layout is read from what the form drew:
//   .form-section-label            → a section
//   .form-row (.trio / .quad)      → its .form-field children, half / third / quarter
//   .form-field on its own         → full width
//   [data-fl="id" data-fl-label]   → any other block (full width); data-fl-lock = can't be hidden
//   [data-fl-hint="field id"]      → a note that travels with that box, shown under its row
//   [data-fl-fixed]                → stays at the top, never moved
// A box is known by the id of its input (or data-fl). A box the saved
// layout has never heard of (added to the form later) is shown at the end
// of its standard section — never lost.
// ═══════════════════════════════════════════════════════════════════

const FL_KEY='form_layouts';
const FL_WIDTHS=[[3,'Quarter'],[4,'Third'],[6,'Half'],[12,'Full']];
const FL_FORMS={};
const flState={};      // form key → what was found in the page
let flCfg={};          // saved layouts
let flCfgAt=0;
let flEdit=null;       // {key, draft, dirty}
let flDrag=null;

function flRegister(def){FL_FORMS[def.key]=def;}
function flIsAdmin(){return !!(window.covaseMe&&window.covaseMe.role==='admin');}
function flClone(x){return JSON.parse(JSON.stringify(x));}
function flSlug(s){return String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'section';}
function flEl(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}

async function flLoad(){
  try{const r=await sbReq('covase_config?key=eq.'+FL_KEY+'&select=value');
    const v=r&&r[0]&&r[0].value;flCfg=v&&typeof v==='object'&&!Array.isArray(v)?v:{};flCfgAt=Date.now();return true;}catch(e){return false;}
}

// ── read the standard layout from what the form drew ──
function flDiscover(key){
  const def=FL_FORMS[key];if(!def)return null;
  const body=document.querySelector(def.body);if(!body)return null;
  let st=flState[key];
  if(st&&st.root&&st.root.parentNode===body)return st;
  st=flState[key]={units:{},sections:[],root:null,fresh:true};
  const req=def.required||[];
  let sec=null,last=null,n=0;const hints=[];
  const secFor=()=>{if(!sec){sec={id:'_top',title:'',items:[]};st.sections.push(sec);}return sec;};
  const add=(el,id,label,w,lock)=>{
    if(!id||st.units[id])id='_blk'+(++n);
    st.units[id]={id,el,label:label||'Untitled',w,hints:[],lock:!!lock||req.includes(id)};
    secFor().items.push({id,w});last=id;
  };
  const addField=(el,w)=>{
    if(!el.classList.contains('form-field')){add(el,el.dataset.fl||'',el.dataset.flLabel||(el.textContent||'').trim().slice(0,40),w,el.hasAttribute('data-fl-lock'));return;}
    const inp=el.querySelector('input,select,textarea'),lab=el.querySelector('label');
    add(el,el.dataset.fl||(inp&&inp.id)||'',el.dataset.flLabel||(lab?lab.textContent.trim():''),w,el.hasAttribute('data-fl-lock'));
  };
  const fixed=[];
  [...body.children].forEach(el=>{
    if(el.hasAttribute('data-fl-fixed')){fixed.push(el);return;}
    if(el.classList.contains('form-section-label')){
      let id=flSlug(el.textContent);while(st.sections.some(s=>s.id===id))id+='-2';
      sec={id,title:el.textContent.trim(),items:[]};st.sections.push(sec);el.remove();return;}
    if(el.dataset.flHint!==undefined){hints.push([el,el.dataset.flHint,last]);el.remove();return;}
    if(el.classList.contains('form-row')&&!el.dataset.fl){
      const w=el.classList.contains('quad')?3:el.classList.contains('trio')?4:6;
      [...el.children].forEach(c=>addField(c,w));el.remove();return;}
    addField(el,12);
  });
  hints.forEach(([el,want,prev])=>{const u=st.units[want]||st.units[prev];if(u)u.hints.push(el);});
  st.sections=st.sections.filter(s=>s.items.length);
  st.root=flEl('div','fl-root no-ico');
  fixed.forEach(el=>body.appendChild(el));
  body.appendChild(st.root);
  st.root.addEventListener('dragover',flDragOver);
  st.root.addEventListener('drop',flDrop);
  st.root.addEventListener('dragend',flDragEnd);
  return st;
}
function flDefault(st){return {sections:flClone(st.sections),hidden:[]};}

// a saved layout, made safe against the form as it is today
function flResolve(st,lay){
  if(!lay||!Array.isArray(lay.sections))return flDefault(st);
  const seen={},okW=w=>[3,4,6,12].includes(w);
  const hidden=(Array.isArray(lay.hidden)?lay.hidden:[]).filter(id=>st.units[id]&&!st.units[id].lock&&!seen[id]&&(seen[id]=1));
  const secs=lay.sections.filter(s=>s&&typeof s==='object').map((s,i)=>({id:String(s.id||'s'+i),title:String(s.title||'').slice(0,60),
    items:(Array.isArray(s.items)?s.items:[]).filter(it=>it&&st.units[it.id]&&!seen[it.id]&&(seen[it.id]=1)).map(it=>({id:it.id,w:okW(it.w)?it.w:st.units[it.id].w}))}));
  // boxes the saved layout has never heard of: end of their standard section, else the last one
  st.sections.forEach(ds=>ds.items.forEach(it=>{
    if(seen[it.id])return;
    let t=secs.find(s=>s.id===ds.id)||secs[secs.length-1];
    if(!t){t={id:ds.id,title:ds.title,items:[]};secs.push(t);}
    t.items.push({id:it.id,w:it.w});seen[it.id]=1;}));
  return {sections:secs,hidden};
}
function flSame(a,b){return JSON.stringify(a)===JSON.stringify(b);}

// ── draw ──
function flRender(key,lay,editing){
  const st=flState[key],root=st.root,narrow=window.matchMedia('(max-width:700px)').matches;
  root.textContent='';
  root.classList.toggle('fl-editing',!!editing);
  Object.values(st.units).forEach(u=>{u.el.querySelectorAll(':scope > .fl-tools').forEach(t=>t.remove());u.el.removeAttribute('draggable');
    u.el.classList.remove('fl-u','fl-w3','fl-w4','fl-w6','fl-w12','fl-drop-before','fl-drop-after','fl-dragging');});
  lay.sections.forEach((s,si)=>{
    if(!editing&&!s.items.length)return;
    if(editing){
      const h=flEl('div','fl-sec-head');
      const inp=flEl('input');inp.value=s.title;inp.placeholder='Section name (blank = no heading)';inp.maxLength=60;
      inp.oninput=()=>{s.title=inp.value;flEdit.dirty=true;};
      h.appendChild(inp);
      const b=(t,tip,fn,off)=>{const x=flEl('button','fl-btn',t);x.type='button';x.title=tip;x.disabled=!!off;x.onclick=fn;h.appendChild(x);};
      b('▲','Move this section up',()=>flSecMove(si,-1),si===0);
      b('▼','Move this section down',()=>flSecMove(si,1),si===lay.sections.length-1);
      b('Remove section','Remove this section — its boxes move to the section next to it',()=>flSecRemove(si),lay.sections.length<2);
      root.appendChild(h);
    }else if(s.title){root.appendChild(flEl('div','form-section-label',s.title));}
    const grid=flEl('div','fl-grid');grid.dataset.sec=si;
    let row=[],used=0;
    const flush=()=>{row.forEach(u=>u.hints.forEach(h=>{h.classList.add('fl-hint');grid.appendChild(h);}));row=[];used=0;};
    s.items.forEach(it=>{
      const u=st.units[it.id],w=narrow?12:it.w;
      if(used+w>12)flush();
      u.el.classList.add('fl-u','fl-w'+it.w);u.el.dataset.flId=it.id;
      if(editing)flTools(u,it);
      grid.appendChild(u.el);row.push(u);used+=w;
    });
    flush();
    if(editing&&!s.items.length)grid.appendChild(flEl('div','fl-empty','Nothing in this section yet — drag a box here'));
    root.appendChild(grid);
  });
  // hidden boxes stay in the page so the form still reads and saves them
  const hold=flEl('div','fl-hidden');
  lay.hidden.forEach(id=>{const u=st.units[id];hold.appendChild(u.el);u.hints.forEach(h=>hold.appendChild(h));});
  root.appendChild(hold);
  if(editing){
    const add=flEl('button','btn btn-link','+ Add section');add.type='button';add.onclick=flSecAdd;
    const wrap=flEl('div','fl-addsec');wrap.appendChild(add);root.appendChild(wrap);
    const tray=flEl('div','fl-tray');
    tray.appendChild(flEl('div','fl-tray-title',lay.hidden.length?'Hidden boxes — not shown to anyone':'Hidden boxes'));
    if(!lay.hidden.length)tray.appendChild(flEl('div','fl-tray-none','Nothing is hidden. Press Hide on a box you never use.'));
    lay.hidden.forEach(id=>{const c=flEl('span','fl-chip',st.units[id].label+' ');const x=flEl('button','fl-btn','Show');x.type='button';x.onclick=()=>flShow(id);c.appendChild(x);tray.appendChild(c);});
    root.appendChild(tray);
  }
}
function flTools(u,it){
  u.el.setAttribute('draggable','true');
  const t=flEl('div','fl-tools');t.title='Drag to move: '+u.label;
  const bar=flEl('div','fl-bar');
  const b=(txt,tip,fn,off)=>{const x=flEl('button','fl-btn',txt);x.type='button';x.title=tip;x.disabled=!!off;x.onclick=e=>{e.stopPropagation();fn();};bar.appendChild(x);};
  b('◀','Move earlier',()=>flStep(u.id,-1));
  b('▶','Move later',()=>flStep(u.id,1));
  const wl=(FL_WIDTHS.find(w=>w[0]===it.w)||FL_WIDTHS[3])[1];
  b(wl,'Width: '+wl+' — press to change',()=>flWidth(u.id));
  b('Hide',u.lock?'The form needs this one, so it can\'t be hidden':'Hide this box from the form',()=>flHide(u.id),u.lock);
  t.appendChild(bar);u.el.appendChild(t);
}

// ── show the saved layout on a form (called by the form each time it draws) ──
function flApply(key){
  const st=flDiscover(key);if(!st)return;
  const def=FL_FORMS[key],fresh=st.fresh;st.fresh=false;
  if(fresh&&flEdit&&flEdit.key===key)flEditEnd();       // the form was redrawn (closed and reopened)
  if(flEdit&&flEdit.key===key){flRender(key,flEdit.draft,true);return;}
  flRender(key,flResolve(st,flCfg[key]),false);
  flButton(def);
  if(fresh&&Date.now()-flCfgAt>60000){const before=JSON.stringify(flCfg[key]||null);
    flLoad().then(ok=>{if(ok&&!flEdit&&JSON.stringify(flCfg[key]||null)!==before&&flState[key]===st&&st.root.isConnected)flRender(key,flResolve(st,flCfg[key]),false);});}
}
function flButton(def){
  const m=document.getElementById(def.modal);if(!m)return;
  const head=m.querySelector('.modal-header');if(!head)return;
  let b=head.querySelector('.fl-edit-btn');
  if(!flIsAdmin()){if(b)b.remove();return;}
  if(b)return;
  b=flEl('button','btn btn-link fl-edit-btn','Edit layout');b.type='button';b.title='Admins: move, resize, group or hide the boxes on this form';
  b.onclick=()=>flEditStart(def.key);
  head.insertBefore(b,head.querySelector('.modal-close'));
}

// ── edit mode ──
function flEditStart(key){
  if(!flIsAdmin()){toast('Only admins can change a form\'s layout','error');return;}
  const st=flDiscover(key);if(!st)return;
  const def=FL_FORMS[key],m=document.getElementById(def.modal),body=document.querySelector(def.body);
  flEdit={key,draft:flResolve(st,flCfg[key]),dirty:false};
  if(m)m.classList.add('fl-on');
  const bar=flEl('div','fl-editbar');
  const msg=flEl('div','fl-editbar-msg');
  msg.appendChild(flEl('b',null,'Editing the layout. '));
  msg.appendChild(document.createTextNode('Drag a box to move it, or use the buttons on it. Nothing here changes what the form works out, and everyone sees the layout once you save it.'));
  bar.appendChild(msg);
  const btns=flEl('div','fl-editbar-btns');
  const b=(t,cls,fn)=>{const x=flEl('button',cls,t);x.type='button';x.onclick=fn;btns.appendChild(x);return x;};
  b('Put back to standard','btn-secondary-modal',flReset);
  b('Cancel','btn-secondary-modal',()=>{flEditEnd();flApply(key);});
  b('Save layout','btn-primary-modal',flSave).id='fl-save';
  bar.appendChild(btns);
  body.insertBefore(bar,body.firstChild);
  flRender(key,flEdit.draft,true);
}
function flEditEnd(){
  if(!flEdit)return;
  const def=FL_FORMS[flEdit.key],m=document.getElementById(def.modal);
  if(m){m.classList.remove('fl-on');m.querySelectorAll('.fl-editbar').forEach(x=>x.remove());}
  flEdit=null;flDrag=null;
}
function flRedraw(){flEdit.dirty=true;flRender(flEdit.key,flEdit.draft,true);}
function flFind(id){const d=flEdit.draft;for(let si=0;si<d.sections.length;si++){const ii=d.sections[si].items.findIndex(x=>x.id===id);if(ii>=0)return {si,ii,it:d.sections[si].items[ii]};}return null;}
function flStep(id,dir){
  const p=flFind(id);if(!p)return;const d=flEdit.draft,items=d.sections[p.si].items;
  const j=p.ii+dir;
  if(j>=0&&j<items.length){items.splice(p.ii,1);items.splice(j,0,p.it);}
  else{const ts=d.sections[p.si+dir];if(!ts)return;items.splice(p.ii,1);if(dir<0)ts.items.push(p.it);else ts.items.unshift(p.it);}
  flRedraw();
}
function flWidth(id){const p=flFind(id);if(!p)return;const i=FL_WIDTHS.findIndex(w=>w[0]===p.it.w);p.it.w=FL_WIDTHS[(i+1)%FL_WIDTHS.length][0];flRedraw();}
function flHide(id){const p=flFind(id);if(!p||flState[flEdit.key].units[id].lock)return;flEdit.draft.sections[p.si].items.splice(p.ii,1);flEdit.draft.hidden.push(id);flRedraw();}
function flShow(id){
  const d=flEdit.draft,st=flState[flEdit.key],i=d.hidden.indexOf(id);if(i<0)return;d.hidden.splice(i,1);
  const home=st.sections.find(s=>s.items.some(x=>x.id===id));
  const t=(home&&d.sections.find(s=>s.id===home.id))||d.sections[d.sections.length-1];
  t.items.push({id,w:st.units[id].w});flRedraw();
}
function flSecMove(si,dir){const s=flEdit.draft.sections,j=si+dir;if(j<0||j>=s.length)return;const t=s[si];s[si]=s[j];s[j]=t;flRedraw();}
function flSecRemove(si){
  const s=flEdit.draft.sections;if(s.length<2)return;
  const gone=s.splice(si,1)[0];
  if(si>0)s[si-1].items.push(...gone.items);else s[0].items.unshift(...gone.items);
  flRedraw();
}
function flSecAdd(){flEdit.draft.sections.push({id:'s'+Date.now().toString(36),title:'New section',items:[]});flRedraw();
  const heads=flState[flEdit.key].root.querySelectorAll('.fl-sec-head input');const last=heads[heads.length-1];if(last){last.focus();last.select();}}
function flReset(){flEdit.draft=flDefault(flState[flEdit.key]);flRedraw();toast('Back to the standard layout. Press Save layout to keep that.','success');}

// drag and drop (desktop; touch screens use the ◀ ▶ buttons)
function flDragClear(root){root.querySelectorAll('.fl-drop-before,.fl-drop-after,.fl-drop-in').forEach(x=>x.classList.remove('fl-drop-before','fl-drop-after','fl-drop-in'));}
document.addEventListener('dragstart',e=>{
  if(!flEdit)return;const u=e.target&&e.target.closest&&e.target.closest('.fl-editing .fl-u');if(!u)return;
  flDrag=u.dataset.flId;try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',flDrag);}catch(x){}
  u.classList.add('fl-dragging');
});
function flDragTarget(e){
  const u=e.target.closest('.fl-u');
  if(u&&u.dataset.flId&&u.parentNode.classList.contains('fl-grid')){const r=u.getBoundingClientRect();return {u,after:e.clientX>r.left+r.width/2};}
  const g=e.target.closest('.fl-grid');return g?{g}:null;
}
function flDragOver(e){
  if(!flEdit||!flDrag)return;const t=flDragTarget(e);if(!t)return;
  e.preventDefault();flDragClear(this);
  if(t.u){if(t.u.dataset.flId!==flDrag)t.u.classList.add(t.after?'fl-drop-after':'fl-drop-before');}else t.g.classList.add('fl-drop-in');
}
function flDrop(e){
  if(!flEdit||!flDrag)return;const t=flDragTarget(e);if(!t)return;e.preventDefault();
  const id=flDrag;flDrag=null;const d=flEdit.draft;
  if(t.u&&t.u.dataset.flId===id){flDragEnd.call(this);return;}
  const p=flFind(id);if(!p)return;
  d.sections[p.si].items.splice(p.ii,1);
  if(t.u){const q=flFind(t.u.dataset.flId);d.sections[q.si].items.splice(q.ii+(t.after?1:0),0,p.it);}
  else d.sections[+t.g.dataset.sec].items.push(p.it);
  flRedraw();
}
function flDragEnd(){flDrag=null;flDragClear(this);this.querySelectorAll('.fl-dragging').forEach(x=>x.classList.remove('fl-dragging'));}

async function flSave(){
  if(!flIsAdmin()||!flEdit)return;
  const key=flEdit.key,st=flState[key],btn=document.getElementById('fl-save');
  const d=flEdit.draft;
  const lay={sections:d.sections.map(s=>({id:s.id,title:(s.title||'').trim(),items:s.items.map(it=>({id:it.id,w:it.w}))})),hidden:d.hidden.slice()};
  if(btn)btn.disabled=true;
  try{
    // other forms' layouts live in the same value: read it again first so a colleague's save isn't lost
    const r=await sbReq('covase_config?key=eq.'+FL_KEY+'&select=value');
    const cur=r&&r[0]&&r[0].value,value=cur&&typeof cur==='object'&&!Array.isArray(cur)?cur:{};
    if(flSame(lay,flDefault(st)))delete value[key];else value[key]=lay;
    await sbReq('covase_config',{method:'POST',body:{key:FL_KEY,value,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
    flCfg=value;flCfgAt=Date.now();flEditEnd();flApply(key);toast('Layout saved — everyone sees it from now on','success');
  }catch(e){toast('The layout was not saved: '+e.message,'error');if(btn)btn.disabled=false;}
}

// ── forms that can be rearranged ──
flRegister({key:'cl_policy',title:'Client policy (Choice lists)',body:'#clp-body',modal:'cl-policy-modal',required:['clp-name','clp-term','clp-miles']});

// ── start-up ──
{const _after=covaseAfterAuthChange;covaseAfterAuthChange=function(){const r=_after.apply(this,arguments);
  try{if(window.covaseMe&&!flCfgAt)flLoad();Object.values(FL_FORMS).forEach(flButton);}catch(e){}return r;};}
