// ─── UPDATES screen (was 'Patch notes' until 12 Dec 2026; Simon, 11 Dec 2026) ───
// One screen that tells staff, in plain words, what has changed in ORBIS and when.
// Notes live in covase_patch_notes (phase-patch-notes.sql): members can only read
// them — Claude adds a row with each piece of work. The global admin (Simon alone)
// can also change a note's wording and remove / restore it from the screen
// (phase-patch-notes-admin-edit.sql; the database refuses anyone else, other admins included). "Read up to" is kept per login
// in covase_patch_notes_seen, so the sidebar count follows the person, not the computer.
// A note only shows to people who can open the screen it is about (needs:).
// In the wording, {received} / {outgoing} / … become that screen's sidebar name,
// so a renamed sidebar item reads the same here as it does in the sidebar; *x* = bold.
const PN_TYPES={
  new:{label:'New',icon:'sparkle'},
  improved:{label:'Improved',icon:'bolt'},
  fixed:{label:'Fixed',icon:'check'}
};
const PN_FIRST_DAYS=14; // a login that has never opened the screen sees the last fortnight as new
let PN_NOTES=[],pnLoaded=false,pnOff=false,pnSeenMs=null,pnLoading=null;
function pnRow(r){
  return {id:r.id,at:r.live_at,ms:new Date(r.live_at).getTime(),type:PN_TYPES[r.type]?r.type:'improved',area:r.area||'',needs:r.needs||'everyone',
    title:r.title||'',sum:r.summary||'',pts:Array.isArray(r.points)?r.points.map(String):[],img:r.image||'',ask:r.ask||'',go:r.go||'',big:!!r.big};
}
// Notes + this login's read-up-to time. Quiet on failure: before the SQL is run the screen just says so.
function pnLoad(force){
  if(pnLoading)return pnLoading;
  if(pnLoaded&&!force)return Promise.resolve();
  pnLoading=(async()=>{
    try{
      const rows=await sbReq('covase_patch_notes?deleted_at=is.null&select=id,live_at,type,area,needs,title,summary,points,image,ask,go,big&order=live_at.desc&limit=300');
      PN_NOTES=(rows||[]).map(pnRow).filter(n=>n.ms<=Date.now()+60000);pnOff=false;
      try{const s=await sbReq('covase_patch_notes_seen?select=seen_at&limit=1');pnSeenMs=s&&s[0]?new Date(s[0].seen_at).getTime():null;}catch(e){}
      pnLoaded=true;
      if(pnAdmin())pnLoadGone();
    }catch(e){pnOff=true;PN_NOTES=[];}
  })().finally(()=>{pnLoading=null;pnBadge();if(typeof currentViewId!=='undefined'&&currentViewId==='patch-notes')renderPatchNotes();});
  return pnLoading;
}

let pnFilter='all',pnArea='',pnQuery='',pnOnlyNew=false,pnSeenAtOpen=null; // pnSeenAtOpen: what counted as read when the screen was opened

function pnCan(n){
  const k=n.needs;if(!k||k==='everyone')return true;
  if(k==='admin')return !!(window.covaseMe&&window.covaseMe.role==='admin');
  return typeof covaseCanSee!=='function'||covaseCanSee(k);
}
function pnMine(){return PN_NOTES.filter(pnCan).sort((a,b)=>b.ms-a.ms);}
function pnSeen(){return pnSeenMs===null?Date.now()-PN_FIRST_DAYS*86400000:pnSeenMs;}
function pnUnread(){const s=pnSeen();return pnMine().filter(n=>n.ms>s);}
// Read up to the newest note this login can see. Kept on the login's own row.
function pnSaveSeen(){
  const a=pnMine();if(!a.length||!pnLoaded)return;
  if(pnSeenMs!==null&&pnSeenMs>=a[0].ms)return;
  pnSeenMs=a[0].ms;
  const s=typeof covaseSession==='function'?covaseSession():null;if(!s||!s.user||!s.user.id)return;
  sbReq('covase_patch_notes_seen?on_conflict=user_id',{method:'POST',body:{user_id:s.user.id,seen_at:new Date(pnSeenMs).toISOString(),updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'}).catch(()=>{});
}
function pnAreaName(n){return (typeof SB_ITEMS!=='undefined'&&SB_ITEMS[n.area])?sbLabel(n.area):n.area;}
function pnAreaIcon(n){const m={Ask:'sparkle',Settings:'settings',Sidebar:'customise'};return ico(SB_ITEMS[n.area]?n.area:(m[n.area]||'info'));}
// Plain text → safe HTML; *bold*; {key} → that screen's sidebar name.
function pnText(s){
  return esc(s).replace(/\{([a-z-]+)\}/g,(m,k)=>'<span class="pn-scr">'+esc(SB_ITEMS[k]?sbLabel(k):k)+'</span>').replace(/\*([^*]+)\*/g,'<b>$1</b>');
}
function pnDayKey(n){const d=new Date(n.ms),p=x=>String(x).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
function pnDayLabel(key){
  const d=new Date(key+'T12:00'),t=new Date(),y=new Date(t.getFullYear(),t.getMonth(),t.getDate()-1);
  const same=(a,b)=>a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();
  return {big:same(d,t)?'Today':(same(d,y)?'Yesterday':d.toLocaleDateString('en-GB',{weekday:'long'})),small:d.toLocaleDateString('en-GB',{day:'numeric',month:'long'})};
}
function pnTime(n){return new Date(n.ms).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});}

lsInjectView('view-patch-notes',`
  <div class="topbar">
    <h1>Updates</h1>
    <span class="cmd-updated" id="pn-updated"></span>
    <button class="topbar-btn" id="pn-readall" onclick="pnMarkAll()">✓ Mark all as read</button>
  </div>
  <div class="content pn" id="pn-body"><div class="loading">Loading…</div></div>`);

function loadPatchNotes(){
  // What counted as "new to you" when the screen was opened stays marked until you leave it.
  const el=document.getElementById('pn-body');if(!el||needsSetup(el))return;
  pnLoad().then(()=>{if(pnSeenAtOpen===null)pnSeenAtOpen=pnSeen();renderPatchNotes();});
}
function pnIsNew(n){return n.ms>(pnSeenAtOpen===null?pnSeen():pnSeenAtOpen);}
function pnMarkAll(){
  pnSaveSeen();
  pnSeenAtOpen=pnSeen();pnOnlyNew=false;pnBadge();renderPatchNotes();toast('All caught up','success');
}
function pnBadge(){const el=document.getElementById('badge-patch-notes');if(el)el.textContent=String(pnUnread().length);}
function pnSet(k,v){
  if(k==='type')pnFilter=v;else if(k==='area')pnArea=(pnArea===v?'':v);else if(k==='new')pnOnlyNew=!pnOnlyNew;
  renderPatchNotes();
}
function pnSearch(v){pnQuery=String(v||'').toLowerCase();pnList();}
function pnOpen(n){
  if(n.go==='ask'){if(typeof askOpen==='function')askOpen();return;}
  const v=n.go||(SB_ITEMS[n.area]&&SB_ITEMS[n.area].view);if(!v)return;
  window._sbCurrentView=v;showView(v,document.querySelector('.sb-item[data-view="'+v+'"]'));
}
function pnGo(id){const n=PN_NOTES.find(x=>x.id===id);if(n)pnOpen(n);}
function pnAsk(id){
  const n=PN_NOTES.find(x=>x.id===id);if(!n||typeof askOpen!=='function')return;
  askOpen();if(typeof askSend==='function')askSend(n.ask);
}
function pnZoom(src,title){
  let el=document.getElementById('pn-zoom');
  if(!el){el=document.createElement('div');el.id='pn-zoom';el.className='pn-zoom';el.onclick=()=>el.classList.remove('open');document.body.appendChild(el);}
  el.innerHTML='<figure><img src="'+esc(src)+'" alt=""><figcaption>'+esc(title)+' <span>Click anywhere to close</span></figcaption></figure>';
  el.classList.add('open');
}

function pnHero(all){
  const fresh=all.filter(pnIsNew),last=all[0];
  const month=all.filter(n=>last&&pnDayKey(n).slice(0,7)===pnDayKey(last).slice(0,7)).length;
  const seen=pnSeenMs!==null&&pnSeenAtOpen?new Date(pnSeenAtOpen):null;
  const head=fresh.length?fresh.length+' '+(fresh.length===1?'thing is':'things are')+' new since you last looked':'You’re all caught up';
  const sub=(fresh.length&&seen?'You last read these on <b>'+esc(seen.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'}))+'</b>. ':'')
    +'<b>'+month+'</b> '+(month===1?'change':'changes')+' so far this month'
    +(last?', the latest <b>'+esc(pnDayLabel(pnDayKey(last)).big.toLowerCase())+' at '+pnTime(last)+'</b>':'')+'.';
  const top=fresh.filter(n=>n.type==='new').slice(0,3);
  const acts=[];
  if(fresh.length){
    acts.push('<button type="button" class="cmd-act primary" onclick="pnSet(\'new\')">'+(pnOnlyNew?'Show everything':'Show only what’s new to me')+'</button>');
    acts.push('<button type="button" class="cmd-act" onclick="pnMarkAll()">'+ico('check')+' Mark all as read</button>');
  }
  return '<section class="cmd-hero pn-hero">'+(typeof cmdOrbit==='function'?cmdOrbit():'')
    +'<div class="cmd-hero-in"><div class="cmd-date">What’s new in ORBIS</div>'
    +'<h2 class="cmd-greet">'+esc(head)+'</h2><p class="cmd-sum">'+sub+'</p>'
    +(top.length?'<ul class="pn-hl">'+top.map(n=>'<li><a href="#pn-'+n.id+'" onclick="event.preventDefault();pnJump(\''+n.id+'\')">'+ico('sparkle')+'<span>'+pnText(n.title)+'</span></a></li>').join('')+'</ul>':'')
    +'<div class="cmd-acts">'+acts.join('')+'</div></div></section>';
}
function pnJump(id){const el=document.getElementById('pn-'+id);if(el){el.scrollIntoView({behavior:'smooth',block:'center'});el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),1600);}}

function pnBar(all){
  const count=t=>all.filter(n=>t==='all'||n.type===t).length;
  const pill=(t,label)=>'<button type="button" class="filter-pill'+(pnFilter===t?' active':'')+'" onclick="pnSet(\'type\',\''+t+'\')">'+(t!=='all'?'<i class="pn-dot pn-'+t+'"></i>':'')+label+' <em>'+count(t)+'</em></button>';
  return '<div class="pn-bar"><div class="pn-pills">'+pill('all','Everything')+pill('new','New')+pill('improved','Improved')+pill('fixed','Fixed')+'</div>'
    +'<label class="pn-search">'+ico('search')+'<input type="search" placeholder="Search the updates…" value="'+esc(pnQuery)+'" oninput="pnSearch(this.value)"></label></div>';
}
function pnCard(n){
  const t=PN_TYPES[n.type],isNew=pnIsNew(n);
  const canGo=n.go==='ask'||n.go||(SB_ITEMS[n.area]&&SB_ITEMS[n.area].view);
  const goLabel=n.go==='ask'?'Open Ask':'Open '+(n.go==='settings'?'Settings':pnAreaName(n));
  const acts=[];
  if(canGo)acts.push('<button type="button" class="pn-btn primary" onclick="pnGo(\''+n.id+'\')">'+esc(goLabel)+' <span aria-hidden="true">→</span></button>');
  if(n.ask)acts.push('<button type="button" class="pn-btn" onclick="pnAsk(\''+n.id+'\')">'+ico('sparkle')+' Ask how it works</button>');
  return '<article class="pn-card'+(isNew?' is-new':'')+(n.big?' big':'')+(n.img?' has-img':'')+'" id="pn-'+n.id+'">'
    +'<div class="pn-main"><div class="pn-meta"><span class="pn-type pn-'+n.type+'">'+ico(t.icon)+t.label+'</span>'
    +'<button type="button" class="pn-area'+(pnArea===n.area?' on':'')+'" onclick="pnSet(\'area\',\''+esc(n.area)+'\')" title="Show only '+esc(pnAreaName(n))+'">'+pnAreaIcon(n)+esc(pnAreaName(n))+'</button>'
    +(n.needs==='admin'?'<span class="pn-who">'+ico('lock')+'Admins</span>':'')
    +'<span class="pn-time">'+pnTime(n)+'</span>'
    +(pnAdmin()?'<span class="pn-tools"><button type="button" class="pn-tool" onclick="pnEdit(\''+n.id+'\')" title="Change the wording of this update">'+ico('edit')+'Edit</button><button type="button" class="pn-tool del" onclick="pnDelete(\''+n.id+'\')" title="Take this update off the list for everyone">'+ico('trash')+'Delete</button></span>':'')
    +(isNew?'<span class="pn-fresh">New to you</span>':'')+'</div>'
    +'<h3>'+pnText(n.title)+'</h3><p class="pn-sum">'+pnText(n.sum)+'</p>'
    +(n.pts&&n.pts.length?'<ul class="pn-pts">'+n.pts.map(p=>'<li>'+pnText(p)+'</li>').join('')+'</ul>':'')
    +(acts.length?'<div class="pn-acts">'+acts.join('')+'</div>':'')+'</div>'
    +(n.img?'<button type="button" class="pn-shot" onclick="pnZoom(\''+esc(n.img)+'\',\''+esc(n.title).replace(/'/g,'\\\'')+'\')" title="See it full size"><img src="'+esc(n.img)+'" alt="" loading="lazy"><span>'+ico('search')+' See it</span></button>':'')
    +'</article>';
}
function pnShown(){
  return pnMine().filter(n=>(pnFilter==='all'||n.type===pnFilter)&&(!pnArea||n.area===pnArea)&&(!pnOnlyNew||pnIsNew(n))
    &&(!pnQuery||(n.title+' '+n.sum+' '+(n.pts||[]).join(' ')+' '+pnAreaName(n)).toLowerCase().includes(pnQuery)));
}
function pnListHtml(){
  const rows=pnShown();
  if(!rows.length)return '<div class="pn-empty">'+ico('search')+'<p>Nothing matches that.</p><button type="button" class="pn-btn" onclick="pnFilter=\'all\';pnArea=\'\';pnQuery=\'\';pnOnlyNew=false;renderPatchNotes()">Show everything</button></div>';
  const days=[];rows.forEach(n=>{const k=pnDayKey(n);let d=days.find(x=>x.k===k);if(!d){d={k:k,rows:[]};days.push(d);}d.rows.push(n);});
  let cut=false;
  return days.map(d=>{
    const l=pnDayLabel(d.k);
    return '<section class="pn-day"><header class="pn-date"><b>'+esc(l.big)+'</b><span>'+esc(l.small)+'</span><em>'+d.rows.length+' '+(d.rows.length===1?'change':'changes')+'</em></header><div class="pn-cards">'
      +d.rows.map(n=>{
        let line='';
        if(!cut&&!pnIsNew(n)&&rows.some(pnIsNew)&&!pnOnlyNew){cut=true;line='<div class="pn-cut"><span>You’ve seen everything below</span></div>';}
        return line+pnCard(n);
      }).join('')+'</div></section>';
  }).join('');
}
function pnSide(all){
  const areas=[];all.forEach(n=>{let a=areas.find(x=>x.k===n.area);if(!a){a={k:n.area,n:n,c:0,f:0};areas.push(a);}a.c++;if(pnIsNew(n))a.f++;});
  areas.sort((a,b)=>b.c-a.c);
  return '<aside class="pn-side"><div class="cmd-card"><div class="cmd-card-head"><h3>By screen</h3></div>'
    +areas.map(a=>'<button type="button" class="pn-arow'+(pnArea===a.k?' on':'')+'" onclick="pnSet(\'area\',\''+esc(a.k)+'\')">'+pnAreaIcon(a.n)+'<span>'+esc(pnAreaName(a.n))+'</span>'+(a.f?'<i>'+a.f+' new</i>':'')+'<em>'+a.c+'</em></button>').join('')
    +(pnArea?'<button type="button" class="pn-clear" onclick="pnSet(\'area\',\''+esc(pnArea)+'\')">Show every screen</button>':'')+'</div>'
    +'<div class="cmd-card pn-tip">'+ico('sparkle')+'<div><b>Not sure how something works?</b><p>Open Ask and type your question. It knows every change on this page.</p></div></div></aside>';
}
function pnList(){const el=document.getElementById('pn-list');if(el)el.innerHTML=pnListHtml();}
function renderPatchNotes(){
  const el=document.getElementById('pn-body');if(!el)return;
  if(!pnLoaded){el.innerHTML=pnOff?'<div class="pn-empty">'+ico('info')+'<p>Updates can\u2019t be read just now.</p><button type="button" class="pn-btn" onclick="pnLoad(true)">Try again</button></div>':'<div class="loading">Loading…</div>';return;}
  const all=pnMine();
  if(!all.length){el.innerHTML='<div class="pn-empty">'+ico('sparkle')+'<p>Nothing to report yet. Changes to the screens you use will appear here.</p></div><div id="pn-gone">'+pnGoneHtml()+'</div>';return;}
  el.innerHTML=pnHero(all)+'<div class="pn-wrap"><div class="pn-col">'+pnBar(all)+'<div id="pn-list">'+pnListHtml()+'</div><div id="pn-gone">'+pnGoneHtml()+'</div></div>'+pnSide(all)+'</div>';
  const up=document.getElementById('pn-updated');if(up&&all[0])up.textContent='Last change '+pnDayLabel(pnDayKey(all[0])).big.toLowerCase()+' at '+pnTime(all[0]);
  const rb=document.getElementById('pn-readall');if(rb)rb.style.display=all.some(pnIsNew)?'':'none';
}

// ─── Global admin: edit the wording, delete, restore (Simon, 12 Dec 2026) ───
// "i want me as a global admin alone": Simon's login only, not every admin. The database
// is what enforces it (covase_is_global_admin(), phase-patch-notes-admin-edit.sql — keep
// PN_OWNER in step with the email there); the buttons are simply not drawn for anyone else. Delete = deleted_at stamp, so a note
// can be put back: Undo for ten seconds, then 'Deleted updates' under the list.
// Notes Claude is holding back until a change is live have no deleted_by and never show here.
let PN_GONE=[],pnGoneOpen=false,pnEditId=null,pnUndoTimer=null,pnUndoId=null;
const PN_COLS='id,live_at,type,area,needs,title,summary,points,image,ask,go,big';
const PN_OWNER='simon.homer@covase.co.uk';
function pnAdmin(){
  if(!(window.covaseMe&&window.covaseMe.role==='admin'))return false;
  const s=typeof covaseSession==='function'?covaseSession():null;
  return String(s&&s.user&&s.user.email||'').toLowerCase()===PN_OWNER;
}
function pnLoadGone(){
  return sbReq('covase_patch_notes?deleted_at=not.is.null&deleted_by=not.is.null&select='+PN_COLS+',deleted_at,deleted_by&order=deleted_at.desc&limit=100')
    .then(rows=>{PN_GONE=(rows||[]).map(r=>Object.assign(pnRow(r),{goneAt:r.deleted_at,goneBy:r.deleted_by||''}));})
    .catch(()=>{PN_GONE=[];}) // before the SQL is run the columns don't exist: no list, nothing else breaks
    .then(()=>{const el=document.getElementById('pn-gone');if(el)el.innerHTML=pnGoneHtml();});
}
function pnGoneHtml(){
  if(!pnAdmin()||!PN_GONE.length)return '';
  const who=e=>{const s=String(e||'').split('@')[0].replace(/[._]+/g,' ');return s?s.replace(/\b[a-z]/g,c=>c.toUpperCase()):'';};
  return '<div class="pn-gone"><button type="button" class="pn-gone-head" onclick="pnGoneOpen=!pnGoneOpen;document.getElementById(\'pn-gone\').innerHTML=pnGoneHtml()">'+ico('trash')+'<span>Deleted updates</span><em>'+PN_GONE.length+'</em><i>'+(pnGoneOpen?'Hide':'Show')+'</i></button>'
    +(pnGoneOpen?'<p class="pn-gone-note">Only you see this list. Nobody else can see these updates until you restore them.</p>'+PN_GONE.map(n=>{
      const d=new Date(n.goneAt);
      return '<div class="pn-gone-row"><div><b>'+pnText(n.title)+'</b><span>Deleted '+esc(d.toLocaleDateString('en-GB',{day:'numeric',month:'long'}))+' at '+esc(d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}))+(who(n.goneBy)?' by '+esc(who(n.goneBy)):'')+'</span></div>'
        +'<button type="button" class="pn-btn" onclick="pnRestore(\''+n.id+'\')">'+ico('undo')+' Restore</button></div>';
    }).join(''):'')+'</div>';
}
function pnWhy(e){
  const m=String(e&&e.message||e||'');
  if(/held back/i.test(m))return 'That update is being held back until its change is live';
  if(/permission denied|row-level|42501/i.test(m))return 'Only the global admin can change the updates';
  return 'That didn\u2019t save. Please try again';
}
// PATCH one note; an empty answer means the database let nothing through (not an admin).
async function pnPatch(id,body){
  const r=await sbReq('covase_patch_notes?id=eq.'+encodeURIComponent(id)+'&select='+PN_COLS,{method:'PATCH',body:body});
  if(!r||!r.length)throw new Error('permission denied');
  return r[0];
}
lsInjectModal('pn-edit-modal',`
  <div class="modal-header"><div class="modal-title">Edit this update</div><button class="modal-close" onclick="pnEditClose()">✕</button></div>
  <div class="modal-body">
    <div class="pn-edit-note">Everyone who can see this update sees the new wording straight away. Put *stars* round words to make them bold.</div>
    <div class="form-field" style="max-width:220px"><label for="pn-e-type">Kind of change</label><select id="pn-e-type"><option value="new">New</option><option value="improved">Improved</option><option value="fixed">Fixed</option></select></div>
    <div class="form-field"><label for="pn-e-title">Heading</label><input id="pn-e-title" maxlength="160" autocomplete="off"></div>
    <div class="form-field"><label for="pn-e-sum">Sentence under the heading</label><textarea id="pn-e-sum" rows="3" maxlength="600"></textarea></div>
    <div class="form-field"><label for="pn-e-pts">Points, one on each line (leave empty for none)</label><textarea id="pn-e-pts" rows="5"></textarea></div>
  </div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="pnEditClose()">Cancel</button><button class="btn-primary-modal" id="pn-e-save" onclick="pnEditSave()">Save update</button></div>`);
function pnEdit(id){
  const n=PN_NOTES.find(x=>x.id===id);if(!n||!pnAdmin())return;
  pnEditId=id;
  document.getElementById('pn-e-type').value=n.type;
  document.getElementById('pn-e-title').value=n.title;
  document.getElementById('pn-e-sum').value=n.sum;
  document.getElementById('pn-e-pts').value=(n.pts||[]).join('\n');
  document.getElementById('pn-edit-modal').classList.add('open');
  setTimeout(()=>{const t=document.getElementById('pn-e-title');if(t&&!(typeof IS_TOUCH!=='undefined'&&IS_TOUCH))t.focus();},60);
}
function pnEditClose(){pnEditId=null;const m=document.getElementById('pn-edit-modal');if(m)m.classList.remove('open');}
async function pnEditSave(){
  const id=pnEditId;if(!id)return;
  const one=v=>String(v||'').replace(/\s+/g,' ').trim();
  const body={type:document.getElementById('pn-e-type').value,title:one(document.getElementById('pn-e-title').value),summary:one(document.getElementById('pn-e-sum').value),
    points:document.getElementById('pn-e-pts').value.split('\n').map(one).filter(Boolean)};
  if(!body.title){toast('Give the update a heading','error');return;}
  if(!body.summary){toast('Write the sentence under the heading','error');return;}
  const btn=document.getElementById('pn-e-save');btn.disabled=true;
  try{
    const row=await pnPatch(id,body);
    const i=PN_NOTES.findIndex(x=>x.id===id);if(i>=0)PN_NOTES[i]=pnRow(row);
    pnEditClose();renderPatchNotes();toast('Update saved','success');
  }catch(e){toast(pnWhy(e),'error');}
  finally{btn.disabled=false;}
}
async function pnDelete(id){
  const n=PN_NOTES.find(x=>x.id===id);if(!n||!pnAdmin())return;
  try{await pnPatch(id,{deleted_at:new Date().toISOString()});}catch(e){toast(pnWhy(e),'error');return;}
  PN_NOTES=PN_NOTES.filter(x=>x.id!==id);
  pnBadge();renderPatchNotes();pnLoadGone();
  pnUndoShow(id,'Update deleted: '+n.title);
}
async function pnRestore(id){
  pnUndoHide();
  try{await pnPatch(id,{deleted_at:null});}catch(e){toast(pnWhy(e),'error');return;}
  PN_GONE=PN_GONE.filter(x=>x.id!==id);
  await pnLoad(true);toast('Update restored','success');
}
function pnUndoShow(id,text){
  let bar=document.getElementById('pn-undo');
  if(!bar){bar=document.createElement('div');bar.id='pn-undo';bar.className='wa-undo pn-undo';bar.innerHTML='<span class="wa-undo-text"></span><button type="button" onclick="pnRestore(pnUndoId)">Undo</button>';document.body.appendChild(bar);}
  pnUndoId=id;bar.querySelector('span').textContent=text;bar.hidden=false;
  clearTimeout(pnUndoTimer);pnUndoTimer=setTimeout(pnUndoHide,10000);
}
function pnUndoHide(){clearTimeout(pnUndoTimer);const bar=document.getElementById('pn-undo');if(bar)bar.hidden=true;}

window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{'patch-notes':loadPatchNotes});
// The sidebar badge = notes you haven't read yet. Leaving the screen counts as having read them.
{const _ub=typeof updateBadges==='function'?updateBadges:null;if(_ub)updateBadges=function(){const r=_ub.apply(this,arguments);try{pnBadge();}catch(e){}return r;};}
{const _sv=showView;showView=function(id){
  if(typeof currentViewId!=='undefined'&&currentViewId==='patch-notes'&&id!=='patch-notes'){pnSaveSeen();pnSeenAtOpen=null;}
  const r=_sv.apply(this,arguments);try{pnBadge();}catch(e){}return r;
};}
// A new note reaches everyone straight away (the count in the sidebar goes up; the open screen redraws).
RT_TABLES.covase_patch_notes=()=>{pnLoad(true);};
// The count needs the notes before the screen is ever opened: fetch them once the login is known.
{const _after=covaseAfterAuthChange;covaseAfterAuthChange=function(){const r=_after.apply(this,arguments);try{if(window.covaseMe&&!pnLoaded)pnLoad();else pnBadge();}catch(e){}return r;};}
