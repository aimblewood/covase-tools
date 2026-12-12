// ── Edit layout on list screens (Simon, 12 Dec 2026) ──
// The same idea as 35-form-layout.js, for screens that are not forms: an admin
// can reorder / hide the summary tiles, the filter chips (and choose the one the
// screen opens on), the columns of the list, and the big parts of the screen.
// Layouts are shared with everyone and live in the same covase_config value as
// the form layouts (key form_layouts, so the same admin-only rule applies),
// under 'screen:<sidebar key>':
//   {blocks:{order,hidden}, tiles:{order,hidden}, chips:{order,hidden,open},
//    tables:{<table id>:{order,hidden,w:{col:px}}}}
// Nothing in the screens' own code changes: this file watches each registered
// view and, after the screen has drawn itself, moves what it drew. A screen with
// no saved layout is not touched at all.
//
// To add a screen: slRegister({key:<sidebar key>, title, blocks:[{id,sel,label,lock}],
// tiles:<selector of the tile row>, chips:{sel,label,get,set,lock:[keys]},
// tables:[{id,title,sig:[header texts in the order the code draws them],cols:{n:{label,lock}}}]}).
// A table is recognised by its headings exactly as drawn; if the code later
// changes them the table is simply left alone until its sig is updated here.

const SL_SCREENS={};
const SL_WIDTHS=[[0,'Auto width'],[90,'Narrow'],[160,'Medium'],[280,'Wide']];
let slEdit=null;       // {key,draft} while an admin is editing
let slBusy=false,slOpenedOnce=false;
function slRegister(def){SL_SCREENS[def.key]=def;}
function slKey(k){return 'screen:'+k;}
function slSaved(k){return (typeof flCfg!=='undefined'&&flCfg&&flCfg[slKey(k)])||null;}
function slView(def){return document.getElementById('view-'+def.key);}
function slTxt(e){return (e.textContent||'').replace(/\s+/g,' ').trim();}

// ── what the screen has, in the order its own code draws it ──
function slBlocks(def){return (def.blocks||[]).map(b=>({id:b.id,label:b.label,lock:!!b.lock}));}
function slTileRow(def){const v=slView(def);return def.tiles&&v?v.querySelector(def.tiles):null;}
function slTiles(def){
  if(def._tiles)return def._tiles;
  const row=slTileRow(def);if(!row)return [];
  def._tiles=[...row.children].map((c,i)=>{const v=c.querySelector('[id]'),l=c.querySelector('.stat-label');const id=(v&&v.id)||('tile'+i);c.dataset.slT=id;return {id,label:l?slTxt(l):('Tile '+(i+1))};});
  return def._tiles;
}
function slChipBox(def){const v=slView(def);return def.chips&&v?v.querySelector(def.chips.sel):null;}
function slChipKey(b){const m=/\(\s*'([^']+)'\s*\)/.exec(b.getAttribute('onclick')||'');return m?m[1]:null;}
// chips are redrawn by the screen each time, so untagged buttons mean a fresh draw in the natural order
function slChips(def){
  const box=slChipBox(def);if(!box)return def._chips||[];
  const btns=[...box.children].filter(b=>slChipKey(b));
  if(btns.length&&btns.some(b=>!b.dataset.slK)){
    const fresh=btns.map(b=>{const k=slChipKey(b);b.dataset.slK=k;return {id:k,label:slTxt(b).replace(/\s*\(\d+\)\s*$/,'')||k,lock:(def.chips.lock||[]).includes(k)};});
    // a chip that only shows now and then (Direct Debit to set up) keeps its place in what we know
    const old=(def._chips||[]).filter(c=>!fresh.some(f=>f.id===c.id));
    def._chips=fresh.concat(old.map(c=>Object.assign({},c,{gone:true})));
  }
  return def._chips||[];
}
function slCols(t){
  const seen={};
  return t.sig.map((h,i)=>{const o=(t.cols&&t.cols[i])||{};let id=h||('col'+i);if(seen[id])id=id+'#'+(i+1);seen[id]=1;return {id,label:o.label||h||('Column '+(i+1)),lock:!!o.lock};});
}

// ── saved layout made safe against today's screen ──
function slList(items,saved,keepGone){
  const ids=items.map(x=>x.id),s=saved||{};
  const order=(s.order||[]).filter(id=>ids.includes(id));
  ids.forEach(id=>{if(!order.includes(id))order.push(id);});
  const hidden=(s.hidden||[]).filter(id=>ids.includes(id)&&!(items.find(x=>x.id===id)||{}).lock);
  return {order,hidden};
}
function slResolve(def,saved){
  const s=saved||{},out={blocks:slList(slBlocks(def),s.blocks),tiles:slList(slTiles(def),s.tiles),chips:slList(slChips(def),s.chips),tables:{}};
  out.chips.open=s.chips&&s.chips.open&&out.chips.order.includes(s.chips.open)&&!out.chips.hidden.includes(s.chips.open)?s.chips.open:null;
  (def.tables||[]).forEach(t=>{const c=slCols(t),r=slList(c,s.tables&&s.tables[t.id]),w={};
    const sw=(s.tables&&s.tables[t.id]&&s.tables[t.id].w)||{};c.forEach(x=>{if(SL_WIDTHS.some(o=>o[0]&&o[0]===sw[x.id]))w[x.id]=sw[x.id];});
    r.w=w;out.tables[t.id]=r;});
  return out;
}
function slLay(def){return slEdit&&slEdit.key===def.key?slEdit.draft:slResolve(def,slSaved(def.key));}

// ── put the layout on the screen ──
function slOrder(parent,els){
  // only touch the page when the order is really different
  const cur=[...parent.children].filter(c=>els.includes(c));
  if(cur.length===els.length&&cur.every((c,i)=>c===els[i]))return;
  els.forEach(e=>parent.appendChild(e));
}
function slApply(def){
  const view=slView(def);if(!view)return false;
  const lay=slLay(def);let again=false;
  view.classList.add('sl-on');
  // tiles (cache their natural order before anything moves)
  const row=slTileRow(def);
  if(row){slTiles(def);
    const by={};[...row.children].forEach(c=>{if(c.dataset.slT)by[c.dataset.slT]=c;});
    slOrder(row,lay.tiles.order.map(id=>by[id]).filter(Boolean));
    let n=0;lay.tiles.order.forEach(id=>{const c=by[id];if(!c)return;const h=lay.tiles.hidden.includes(id);c.classList.toggle('sl-hide',h);if(!h)n++;});
    row.dataset.slN=n;
  }
  // the big parts of the screen, all inside .content so they can be put in any order
  const content=view.querySelector('.content');
  if(content&&(def.blocks||[]).length){
    const by={};def.blocks.forEach(b=>{const e=view.querySelector(b.sel);if(e)by[b.id]=e;});
    Object.values(by).forEach(e=>{if(e.parentNode!==content){e.classList.add('sl-in');content.insertBefore(e,content.firstChild);}});
    slOrder(content,lay.blocks.order.map(id=>by[id]).filter(Boolean));
    lay.blocks.order.forEach(id=>{if(by[id])by[id].classList.toggle('sl-hide',lay.blocks.hidden.includes(id));});
  }
  // filter chips / tabs
  const box=slChipBox(def);
  if(box){slChips(def);
    const by={};[...box.children].forEach(b=>{if(b.dataset.slK)by[b.dataset.slK]=b;});
    slOrder(box,lay.chips.order.map(id=>by[id]).filter(Boolean));
    lay.chips.order.forEach(id=>{if(by[id])by[id].classList.toggle('sl-hide',lay.chips.hidden.includes(id));});
    // never leave the screen sitting on a chip that is hidden
    const now=def.chips.get(),first=lay.chips.order.find(id=>by[id]&&!lay.chips.hidden.includes(id));
    if(first&&now&&lay.chips.hidden.includes(now)){def.chips.set(lay.chips.open||first);again=true;}
  }
  // list columns
  (def.tables||[]).length&&view.querySelectorAll('table').forEach(tb=>slTable(def,tb,lay));
  return again;
}
function slTable(def,tb,lay){
  const head=tb.tHead&&tb.tHead.rows[0];if(!head)return;
  let t=tb._slT;
  if(!t){const sig=[...head.cells].map(slTxt).join('|');t=def.tables.find(x=>x.sig.join('|')===sig);if(!t)return;tb._slT=t;tb._slCur=slCols(t).map(c=>c.id);tb._slHid=[];}
  const L=lay.tables[t.id];if(!L)return;
  const cur=tb._slCur,want=L.order,n=cur.length,move=want.some((id,i)=>cur[i]!==id);
  const hidChanged=L.hidden.length!==tb._slHid.length||L.hidden.some(id=>!tb._slHid.includes(id));
  if(move||hidChanged){
    const perm=want.map(id=>cur.indexOf(id)),flag=want.map(id=>L.hidden.includes(id));
    const rows=[head].concat(...[...tb.tBodies].map(b=>[...b.rows]),tb.tFoot?[...tb.tFoot.rows]:[]);
    rows.forEach(r=>{if(r.cells.length!==n)return;   // a row that spans columns is left as it is
      const cells=[...r.cells];
      if(move)perm.forEach(i=>r.appendChild(cells[i]));
      const now=move?perm.map(i=>cells[i]):cells;
      now.forEach((c,i)=>{if(flag[i])c.classList.add('sl-hide');else if(c.classList.contains('sl-hide'))c.classList.remove('sl-hide');});});
    tb._slCur=want.slice();tb._slHid=L.hidden.slice();
  }
  [...head.cells].forEach((th,i)=>{const w=L.w[tb._slCur[i]]||0;const s=w?w+'px':'';if(th.style.minWidth!==s){th.style.minWidth=s;th.style.width=s;}});
}
// run after the screen has drawn (or redrawn) itself
function slRun(key,force){
  const def=SL_SCREENS[key];if(!def||slBusy)return;
  if(!force&&!slSaved(key)&&!(slEdit&&slEdit.key===key)&&!def._touched)return;   // nobody has rearranged it: leave it alone
  slBusy=true;
  try{def._touched=true;for(let i=0;i<3&&slApply(def);i++);}catch(e){console.warn('screen layout',key,e);}
  finally{if(def._obs)def._obs.takeRecords();slBusy=false;}
}
function slWatch(){
  Object.values(SL_SCREENS).forEach(def=>{
    const v=slView(def);if(!v||def._obs)return;
    def._obs=new MutationObserver(()=>slRun(def.key));
    def._obs.observe(v,{childList:true,subtree:true});
    new MutationObserver(()=>{if(slEdit&&slEdit.key===def.key&&!v.classList.contains('active'))slCancel();}).observe(v,{attributes:true,attributeFilter:['class']});
  });
}
// once the saved layouts have arrived: opening chips, then draw
function slOnCfg(){
  slWatch();slButtons();
  Object.values(SL_SCREENS).forEach(def=>{
    const s=slSaved(def.key);if(!s)return;
    if(!slOpenedOnce&&def.chips&&s.chips&&s.chips.open){try{def.chips.set(s.chips.open);}catch(e){}}
    slRun(def.key);
  });
  slOpenedOnce=true;
}

// ── the Edit layout button and the editing panel ──
function slButtons(){
  const show=typeof flShowButtons==='function'&&flShowButtons();
  Object.values(SL_SCREENS).forEach(def=>{
    const v=slView(def),bar=v&&v.querySelector('.topbar');if(!bar)return;
    let b=bar.querySelector('.sl-edit-btn');
    if(!show){if(b)b.remove();if(slEdit&&slEdit.key===def.key)slCancel();return;}
    if(b)return;
    b=document.createElement('button');b.type='button';b.className='topbar-btn sl-edit-btn';b.textContent='Edit layout';
    b.title='Admins: reorder or hide the tiles, chips, columns and parts of this screen';
    b.onclick=()=>slStart(def.key);bar.appendChild(b);
  });
}
function slStart(key){
  const def=SL_SCREENS[key];
  if(!def||typeof flIsAdmin!=='function'||!flIsAdmin()){toast('Only admins can change a screen\'s layout','error');return;}
  if(slEdit)slCancel();
  slRun(key,true);                                   // learn the screen's own order first
  slEdit={key,draft:slResolve(def,slSaved(key))};
  document.body.classList.add('sl-open');
  slPanel();slRun(key,true);
}
function slEnd(){slEdit=null;document.body.classList.remove('sl-open');const p=document.getElementById('sl-panel');if(p)p.remove();}
function slCancel(){if(!slEdit)return;const k=slEdit.key;slEnd();slRun(k,true);}
function slReset(){if(!slEdit)return;const def=SL_SCREENS[slEdit.key];slEdit.draft=slResolve(def,null);slPanel();slRun(def.key,true);}
function slPart(path){const d=slEdit.draft;return path[0]==='tables'?d.tables[path[1]]:d[path[0]];}
function slMove(path,id,by){const L=slPart(path),i=L.order.indexOf(id),j=i+by;if(i<0||j<0||j>=L.order.length)return;L.order.splice(i,1);L.order.splice(j,0,id);slChanged();}
function slHideToggle(path,id){
  const L=slPart(path),i=L.hidden.indexOf(id);
  if(i>=0)L.hidden.splice(i,1);
  else{if(L.order.filter(x=>!L.hidden.includes(x)).length<=1){toast('At least one has to stay','error');return;}
    L.hidden.push(id);if(path[0]==='chips'&&L.open===id)L.open=null;}
  slChanged();
}
function slOpenOn(id){const L=slEdit.draft.chips;L.open=L.open===id?null:id;const def=SL_SCREENS[slEdit.key];if(L.open){try{def.chips.set(L.open);}catch(e){}}slChanged();}
function slWidth(tid,id,w){const L=slEdit.draft.tables[tid];w=+w||0;if(w)L.w[id]=w;else delete L.w[id];slChanged(true);}
function slChanged(keep){if(!keep)slPanel();slRun(slEdit.key,true);}
function slPanel(){
  const def=SL_SCREENS[slEdit.key],d=slEdit.draft;
  let p=document.getElementById('sl-panel');
  if(!p){p=document.createElement('div');p.id='sl-panel';p.className='no-ico';document.body.appendChild(p);}
  const keep=p.querySelector('.sl-body')?p.querySelector('.sl-body').scrollTop:0;
  const e=s=>esc(String(s)).replace(/'/g,'&#39;');
  const rows=(path,items,L,extra)=>L.order.map((id,i)=>{const it=items.find(x=>x.id===id);if(!it)return '';
    const hid=L.hidden.includes(id),pj=e(JSON.stringify(path)),ij=e(JSON.stringify(id));
    return `<div class="sl-row${hid?' sl-row-off':''}"><span class="sl-name">${e(it.label)}${it.gone?' <em>(not showing just now)</em>':''}</span>${extra?extra(it,hid):''}
      <button type="button" class="fl-btn" title="Move earlier" ${i?'':'disabled'} onclick='slMove(${pj},${ij},-1)'>▲</button>
      <button type="button" class="fl-btn" title="Move later" ${i<L.order.length-1?'':'disabled'} onclick='slMove(${pj},${ij},1)'>▼</button>
      <button type="button" class="fl-btn sl-hb" ${it.lock?'disabled title="The screen needs this one, so it can\'t be hidden"':''} onclick='slHideToggle(${pj},${ij})'>${hid?'Show':'Hide'}</button></div>`;}).join('');
  let h=`<div class="sl-head"><strong>Edit layout: ${e(def.title)}</strong><button type="button" class="modal-close" title="Cancel" onclick="slCancel()">✕</button></div>
    <div class="sl-body"><p class="sl-note">The screen changes as you go. Nothing here changes any figures, and everyone sees the layout once you save it.</p>`;
  if(slBlocks(def).length>1)h+=`<div class="sl-sec">Parts of the screen</div>${rows(['blocks'],slBlocks(def),d.blocks)}`;
  if(slTiles(def).length)h+=`<div class="sl-sec">Summary tiles</div>${rows(['tiles'],slTiles(def),d.tiles)}`;
  if(slChips(def).length)h+=`<div class="sl-sec">${e(def.chips.label)}</div><p class="sl-note">Press <b>Opens here</b> on the one the screen should start on.</p>${rows(['chips'],slChips(def),d.chips,(it,hid)=>`<button type="button" class="fl-btn sl-open-btn${d.chips.open===it.id?' fl-btn-on':''}" ${hid?'disabled':''} onclick='slOpenOn(${e(JSON.stringify(it.id))})'>Opens here</button>`)}`;
  (def.tables||[]).forEach(t=>{const L=d.tables[t.id];
    h+=`<div class="sl-sec">Columns: ${e(t.title)}</div>${rows(['tables',t.id],slCols(t),L,(it)=>`<select class="sl-w" title="Column width" onchange='slWidth(${e(JSON.stringify(t.id))},${e(JSON.stringify(it.id))},this.value)'>${SL_WIDTHS.map(([w,l])=>`<option value="${w}"${(L.w[it.id]||0)===w?' selected':''}>${l}</option>`).join('')}</select>`)}`;});
  h+=`</div><div class="sl-foot"><button type="button" class="btn-secondary-modal" onclick="slReset()">Put back to standard</button><button type="button" class="btn-secondary-modal" onclick="slCancel()">Cancel</button><button type="button" class="btn-primary-modal" id="sl-save" onclick="slSave()">Save layout</button></div>`;
  p.innerHTML=h;p.querySelector('.sl-body').scrollTop=keep;
}
// what gets stored: only what differs from the screen's own layout
function slStore(def,d,old){
  const out={},same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
  const part=(name,items,L,prev)=>{const nat=items.map(x=>x.id),o={};
    // a chip that isn't showing just now (and wasn't seen this visit) keeps whatever was saved for it
    const order=L.order.slice(),hidden=L.hidden.slice();
    if(prev){(prev.order||[]).forEach(id=>{if(!order.includes(id))order.push(id);});(prev.hidden||[]).forEach(id=>{if(!nat.includes(id)&&!hidden.includes(id))hidden.push(id);});}
    if(!same(order,nat))o.order=order;
    if(hidden.length)o.hidden=hidden;
    return o;};
  let o=part('blocks',slBlocks(def),d.blocks);if(Object.keys(o).length)out.blocks=o;
  o=part('tiles',slTiles(def),d.tiles);if(Object.keys(o).length)out.tiles=o;
  o=part('chips',slChips(def),d.chips,old&&old.chips);if(d.chips.open)o.open=d.chips.open;if(Object.keys(o).length)out.chips=o;
  (def.tables||[]).forEach(t=>{const L=d.tables[t.id];o=part('t',slCols(t),L);if(Object.keys(L.w).length)o.w=Object.assign({},L.w);if(Object.keys(o).length){out.tables=out.tables||{};out.tables[t.id]=o;}});
  return Object.keys(out).length?out:null;
}
async function slSave(){
  if(!slEdit||typeof flIsAdmin!=='function'||!flIsAdmin())return;
  const key=slEdit.key,def=SL_SCREENS[key],btn=document.getElementById('sl-save');
  if(btn)btn.disabled=true;
  try{
    // every form's and screen's layout lives in the same value: read it again first so nobody's save is lost
    const r=await sbReq('covase_config?key=eq.'+FL_KEY+'&select=value');
    const cur=r&&r[0]&&r[0].value,value=cur&&typeof cur==='object'&&!Array.isArray(cur)?cur:{};
    const lay=slStore(def,slEdit.draft,value[slKey(key)]);
    if(lay)value[slKey(key)]=lay;else delete value[slKey(key)];
    await sbReq('covase_config',{method:'POST',body:{key:FL_KEY,value,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
    flCfg=value;flCfgAt=Date.now();slEnd();slRun(key,true);toast('Layout saved — everyone sees it from now on','success');
  }catch(e){toast('The layout was not saved: '+e.message,'error');if(btn)btn.disabled=false;}
}

// ── screens that can be rearranged ──
function slRedraw(key,fn){if(typeof currentViewId!=='undefined'&&currentViewId===key&&typeof fn==='function')fn();}
slRegister({key:'received',title:'Supplier invoices',tiles:'.stats-row',
  blocks:[{id:'tiles',sel:'.stats-row',label:'Summary tiles'},{id:'drop',sel:'#si-drop',label:'Drop strip for PDFs'},{id:'chips',sel:'#si-filters',label:'Filter chips',lock:true},{id:'list',sel:'#si-list',label:'The list',lock:true}],
  chips:{sel:'#si-filters',label:'Filter chips',get:()=>siFilter,set:k=>{siFilter=k;slRedraw('received',renderSupplierInvoices);}},
  tables:[{id:'list',title:'the list',sig:['Received','Supplier','Their number','Invoice date','What for','Net','VAT','Total','Next step']}]});
slRegister({key:'outgoing',title:'Invoices',tiles:'.stats-row',
  blocks:[{id:'tiles',sel:'.stats-row',label:'Summary tiles'},{id:'chips',sel:'#bill-filters',label:'Filter chips',lock:true},{id:'list',sel:'#bill-list',label:'The list',lock:true}],
  chips:{sel:'#bill-filters',label:'Filter chips',get:()=>billFilter,set:k=>{billFilter=k;slRedraw('outgoing',renderBilling);}},
  tables:[{id:'list',title:'the list',sig:['No.','Date','Invoice to','Description','Net','VAT','Total','Status']}]});
slRegister({key:'hires-recharge',title:'Ready to bill',
  blocks:[{id:'drop',sel:'#br-drop',label:'Drop strip for PDFs'},{id:'body',sel:'#br-body',label:'The lists',lock:true}],
  chips:{sel:'.bill-tabs',label:'Tabs',get:()=>brTab,set:k=>{brTab=k;slRedraw('hires-recharge',renderBillRun);}},
  tables:[
    {id:'hires',title:'short hire days',sig:['','Vehicle','Driver','From','To','Days','Rate / day','Amount','Already invoiced to'],cols:{0:{label:'Tick box',lock:true}}},
    {id:'supps',title:'supplementary charges',sig:['','Driver','Vehicle','Charge','Notes','Amount',''],cols:{0:{label:'Tick box',lock:true},6:{label:'Already invoiced button'}}},
    {id:'moves',title:'movements',sig:['','Job','Date','Vehicle','Journey','Job','Extras','Fuel','Total','Supplier\'s invoice'],cols:{0:{label:'Tick box',lock:true},5:{label:'Job price'}}}]});

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',slWatch);else slWatch();
