// ─── CLIENT COLOURS + UNIFIED CALENDAR (Simon, 9 Dec 2026) ───
// One calendar for short hires and movements together, colour-coded by client.
// A client's colour lives on the account (covase_accounts.colour, '#rrggbb';
// phase-account-colour.sql). NULL = automatic: a steady pick from CC_PALETTE.
// The colour helpers (cc*) are shared with the command centre (23).
//
// Three views of the same events:
//   Month    — key dates (deliveries, collections, movements) as chips, plus a
//              slim "on hire that day" strip split by client. Hovering a hire
//              chip tints the days that hire runs across.
//   Timeline — one row per hire as a bar across the month, grouped by client,
//              movements as markers. Open-ended hires fade off to the right.
//   Agenda   — a day-by-day list (the default on phones).
// Nothing is stored except the client colour; view choice is per machine.

// Default client colours. Order checked with the dataviz palette validator
// (adjacent pairs pass colour-blind and normal-vision separation); every chip
// also carries a name, so colour is never the only way to tell clients apart.
const CC_PALETTE=['#00a99d','#f47230','#6a4ce2','#e9a100','#257de0','#e24d8b','#5aa800','#a8621c','#16a5d8','#b04fd0'];
const CC_PALETTE_NAMES=['Teal','Orange','Violet','Amber','Blue','Pink','Green','Bronze','Sky','Orchid'];
let ccIdx=null;
function ccReset(){ccIdx=null;}
function ccValid(h){return /^#[0-9a-f]{6}$/i.test(h||'');}
function ccNorm(s){return String(s||'').toLowerCase().replace(/\b(ltd|limited|plc|llp)\b\.?/g,'').replace(/^\s*the\s+/,'').replace(/[^a-z0-9]+/g,' ').trim();}
function ccShort(n){return String(n||'').replace(/\s+(ltd|limited|plc|llp)\.?$/i,'').replace(/^the\s+/i,'').trim();}
function ccHash(s){let h=0;for(const ch of String(s))h=(h*31+ch.charCodeAt(0))>>>0;return h;}
function ccIsClient(a){return (a.type||'client')==='client';}
function ccIndex(){
  if(ccIdx)return ccIdx;
  const accs=Array.isArray(allAccounts)?allAccounts:[];
  const byId={},byName={},auto={};
  // Automatic colours go to client accounts in the order they were created, so
  // adding a new client never repaints an existing one.
  const clients=accs.filter(ccIsClient).slice().sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id).localeCompare(String(b.id)));
  clients.forEach((a,i)=>{auto[a.id]=CC_PALETTE[i%CC_PALETTE.length];});
  accs.forEach(a=>{byId[a.id]=a;});
  clients.concat(accs.filter(a=>!ccIsClient(a))).forEach(a=>{const n=ccNorm(a.company_name);if(n&&!byName[n])byName[n]=a;});
  return ccIdx={byId,byName,auto,clients};
}
function ccAccountColour(a){
  if(!a)return '#9294a8';
  return ccValid(a.colour)?a.colour.toLowerCase():(ccIndex().auto[a.id]||CC_PALETTE[ccHash(a.id)%CC_PALETTE.length]);
}
// Which client a booking / movement / fine belongs to: the linked account,
// else an account with the same name, else the name as typed.
function ccClient(rec){
  const ix=ccIndex();
  const a=(rec&&rec.client_account_id&&ix.byId[rec.client_account_id])||ix.byName[ccNorm(rec&&(rec.customer||rec.client_name))]||null;
  if(a)return {key:a.id,name:a.company_name||'—',short:ccShort(a.company_name)||'—',colour:ccAccountColour(a),account:a};
  const n=String((rec&&(rec.customer||rec.client_name))||'').trim();
  if(!n)return {key:'none',name:'No client',short:'No client',colour:'#9294a8',account:null};
  return {key:'n:'+ccNorm(n),name:n,short:ccShort(n),colour:CC_PALETTE[ccHash(ccNorm(n))%CC_PALETTE.length],account:null};
}
function ccRgb(hex){const n=parseInt(String(hex).slice(1),16);return [(n>>16)&255,(n>>8)&255,n&255];}
function ccTint(hex,a){const c=ccRgb(hex);return 'rgba('+c[0]+','+c[1]+','+c[2]+','+a+')';}
// Ink that reads on top of the solid colour (white or the house indigo).
function ccOn(hex){
  const c=ccRgb(hex).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});
  return (.2126*c[0]+.7152*c[1]+.0722*c[2])>.22?'#242254':'#fff';
}
async function ccSetColour(accountId,hex){
  const a=(allAccounts||[]).find(x=>x.id===accountId);if(!a)return false;
  const v=ccValid(hex)?hex.toLowerCase():null,prev=a.colour;
  a.colour=v;ccReset();
  try{await sbReq('covase_accounts?id=eq.'+encodeURIComponent(accountId),{method:'PATCH',body:{colour:v,updated_at:new Date().toISOString()},prefer:'return=minimal'});return true;}
  catch(e){a.colour=prev;ccReset();toast('Colour not saved: '+e.message,'error');return false;}
}
// Swatch picker used on the account form and in the Client colours window.
// `onpick` is a JS expression; the chosen value is available to it as `v` ('' = automatic).
function ccPickerHtml(current,autoHex,onpick){
  const cur=ccValid(current)?current.toLowerCase():'';
  const custom=cur&&!CC_PALETTE.includes(cur);
  const pick=v=>'onclick="(function(v){'+onpick+'})(\''+v+'\')"';
  return '<div class="cc-picker">'
    +'<button type="button" class="cc-sw cc-sw-auto'+(cur?'':' on')+'" '+pick('')+' title="Automatic — Covase Tools picks one"><i style="background:'+esc(autoHex||'#9294a8')+'"></i><span>Auto</span></button>'
    +CC_PALETTE.map((h,i)=>'<button type="button" class="cc-sw'+(cur===h?' on':'')+'" '+pick(h)+' title="'+CC_PALETTE_NAMES[i]+'" aria-label="'+CC_PALETTE_NAMES[i]+'"><i style="background:'+h+'"></i></button>').join('')
    +'<label class="cc-sw cc-sw-custom'+(custom?' on':'')+'" title="Any other colour"><i style="background:'+(custom?esc(cur):'conic-gradient(#e24d8b,#e9a100,#5aa800,#16a5d8,#6a4ce2,#e24d8b)')+'"></i><input type="color" value="'+esc(cur||autoHex||'#03d3c6')+'" onchange="(function(v){'+onpick+'})(this.value)"></label>'
    +'</div>';
}

// ── Shared hover tip: any element with data-tip="line one\nline two" ──
(function(){
  let tip=null,cur=null;
  const hide=()=>{if(tip)tip.classList.remove('on');cur=null;};
  function show(el,x,y){
    if(!tip){tip=document.createElement('div');tip.className='cc-tip';document.body.appendChild(tip);}
    if(cur!==el){cur=el;tip.textContent=el.getAttribute('data-tip')||'';}
    tip.classList.add('on');
    const w=tip.offsetWidth,h=tip.offsetHeight,vw=window.innerWidth;
    let left=x+14,top=y+16;
    if(left+w>vw-8)left=Math.max(8,x-w-10);
    if(top+h>window.innerHeight-8)top=Math.max(8,y-h-12);
    tip.style.left=left+'px';tip.style.top=top+'px';
  }
  document.addEventListener('mousemove',e=>{
    const el=e.target&&e.target.closest?e.target.closest('[data-tip]'):null;
    if(el&&el.getAttribute('data-tip'))show(el,e.clientX,e.clientY);else if(cur)hide();
  },{passive:true});
  document.addEventListener('scroll',hide,{passive:true,capture:true});
  document.addEventListener('click',hide,{passive:true,capture:true});
})();

// ─── CALENDAR ───
const CAL_VIEWS=[['month','Month'],['timeline','Timeline'],['agenda','Agenda']];
const CAL_KINDS={out:{label:'Delivery',plural:'Deliveries'},back:{label:'Collection',plural:'Collections'},move:{label:'Movement',plural:'Movements'},ol:{label:'Outlook',plural:'Outlook'}};
// 'ol' = entries from Simon's chosen Outlook calendars (24-outlook-calendar.js). Calendar screen only.
function calOlOn(){return typeof olActive==='function'&&olActive();}
const CAL_STATE_LABEL={tbc:'Not confirmed yet',live:'',done:'Completed'};
let calView=(function(){try{const v=localStorage.getItem('covase_cal_view');if(CAL_VIEWS.some(x=>x[0]===v))return v;}catch(e){}return window.matchMedia&&window.matchMedia('(max-width:700px)').matches?'agenda':'month';})();
let calCursor=null,calOff=new Set(),calKinds={out:true,back:true,move:true,ol:true},calAgendaMonth='';
const calPad=n=>String(n).padStart(2,'0');
function calKey(d){return d.getFullYear()+'-'+calPad(d.getMonth()+1)+'-'+calPad(d.getDate());}
function calDate(k){const p=String(k).slice(0,10).split('-');return new Date(+p[0],+p[1]-1,+p[2]);}
function calToday(){return calKey(new Date());}
function calK(v){return v?String(v).slice(0,10):null;}
function calTime(v){return v?String(v).slice(0,5):'';}
function calCan(k){return typeof covaseCanSee!=='function'||covaseCanSee(k);}
function calIco(kind){
  // tiny glyphs in the text colour: out = leaves us, back = returns, move = truck
  if(kind==='out')return '<svg class="cal-g" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 11.5 11 5M6.2 4.6H11.4V9.8"/></svg>';
  if(kind==='back')return '<svg class="cal-g" viewBox="0 0 16 16" aria-hidden="true"><path d="M11.5 4.5 5 11M9.8 11.4H4.6V6.2"/></svg>';
  if(kind==='ol')return '<svg class="cal-g" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3.6" width="11" height="9.9" rx="1.8"/><path d="M2.5 6.9h11M5.6 2.2v2.6M10.4 2.2v2.6"/></svg>';
  return '<svg class="cal-g" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.8 4.5h7v6h-7zM8.8 6.6h2.6l2 2.1v1.8H8.8"/><circle cx="4.6" cy="11.4" r="1.15"/><circle cx="11.2" cy="11.4" r="1.15"/></svg>';
}
// End of a hire for calendar purposes: the requested collection once an
// offhire is in, else the end date. NULL = open-ended.
function calHireEnd(h){return calK((h.offhire_requested_at&&h.collection_date)?h.collection_date:(h.end_date||h.collection_date));}
function calHireState(h){return ['pending','requested'].includes(h.hire_status)?'tbc':(h.hire_status==='offhired'?'done':'live');}
function calMoveState(m){return m.movement_status==='quoted'?'tbc':(['booked','in_progress'].includes(m.movement_status)?'live':'done');}
function calHireLabel(h){return h.driver||h.vehicle_reg||h.job_ref||'Booking';}
function calPlace(town,pc){return [town,pc].map(v=>String(v||'').trim()).filter(Boolean)[0]||'';}
function calMoveRoute(m){const a=calPlace(m.pickup_town,m.pickup_postcode),b=calPlace(m.dropoff_town,m.dropoff_postcode);return (a||b)?(a||'?')+' → '+(b||'?'):'';}
function calMoveLabel(m){return calMoveRoute(m)||m.vehicle_reg||m.job_ref||'Movement';}
// Every dated thing as a flat list. Cancelled jobs never appear.
// withOutlook: the calendar screen also asks for Outlook entries; the command
// centre does not (it would cost an n8n run every time the start screen opens).
function calEvents(withOutlook){
  ccReset();const ev=[];
  if(calCan('hires-pipeline'))(allHires||[]).forEach(h=>{
    if(h.hire_status==='cancelled')return;
    const c=ccClient(h),st=calHireState(h),s=calK(h.start_date),e=calHireEnd(h);
    if(s)ev.push({kind:'out',date:s,time:calTime(h.preferred_start_time),id:h.id,rec:h,c:c,state:st==='done'?'live':st});
    if(e)ev.push({kind:'back',date:e,time:calTime(h.collection_time),id:h.id,rec:h,c:c,state:st});
  });
  if(calCan('movements'))(typeof allMovements!=='undefined'?(allMovements||[]):[]).forEach(m=>{
    if(m.movement_status==='cancelled'||!m.movement_date)return;
    ev.push({kind:'move',date:calK(m.movement_date),time:'',id:m.id,rec:m,c:ccClient(m),state:calMoveState(m)});
  });
  if(withOutlook&&calOlOn())olEvents().forEach(e=>ev.push(e));
  // Covase jobs first on each day, then Outlook entries, each by time
  const ord={out:0,back:1,move:2,ol:3},grp=e=>e.kind==='ol'?1:0;
  return ev.sort((a,b)=>a.date.localeCompare(b.date)||grp(a)-grp(b)||(a.time||'99').localeCompare(b.time||'99')||ord[a.kind]-ord[b.kind]||String(a.id).localeCompare(String(b.id)));
}
function calShown(e){return calKinds[e.kind]&&!calOff.has(e.c.key);}
// Hires on hire on a given day (open-ended ones count until they are off-hired).
function calOnHire(key){
  if(!calCan('hires-pipeline'))return [];
  return (allHires||[]).filter(h=>{
    if(h.hire_status==='cancelled')return false;
    const s=calK(h.start_date);if(!s||s>key)return false;
    const e=calHireEnd(h);return e?e>=key:h.hire_status!=='offhired';
  });
}
function calTipFor(ev){
  const r=ev.rec,l=[];
  if(ev.kind==='ol')return olTip(ev);
  if(ev.kind==='move'){
    l.push('Movement · '+ev.c.name);
    const route=calMoveRoute(r);if(route)l.push(route);
    const v=[r.vehicle_reg,r.vehicle_makemodel].filter(Boolean).join(' · ');if(v)l.push(v);
    l.push([r.job_ref,mvStatusLabel(r.movement_status),r.supplier].filter(Boolean).join(' · '));
  }else{
    l.push(CAL_KINDS[ev.kind].label+' · '+ev.c.name);
    l.push([r.driver,r.vehicle_reg,r.make_model].filter(Boolean).join(' · ')||'No driver or vehicle yet');
    const s=calK(r.start_date),e=calHireEnd(r);
    l.push(fmtUK(s)+' → '+(e?fmtUK(e):'no end date yet'));
    const where=ev.kind==='out'?calPlace(r.delivery_town,r.delivery_postcode):calPlace(r.collection_town||r.delivery_town,r.collection_postcode||r.delivery_postcode);
    if(where)l.push((ev.kind==='out'?'To ':'From ')+where);
    l.push([r.job_ref,hireStatusLabel(r.hire_status),r.supplier].filter(Boolean).join(' · '));
  }
  return l.filter(Boolean).join('\n');
}
// One event as a chip. Client colour = left edge + soft fill; text stays in ink.
function calChip(ev){
  const label=ev.kind==='ol'?ev.rec.subject:(ev.kind==='move'?calMoveLabel(ev.rec):calHireLabel(ev.rec));
  return '<button type="button" class="cal-chip cal-k-'+ev.kind+' is-'+ev.state+'" style="--cc:'+ev.c.colour+';--cc-bg:'+ccTint(ev.c.colour,ev.state==='done'?.07:.13)+'"'
    +(ev.kind==='move'||ev.kind==='ol'?'':' data-hire="'+esc(ev.id)+'"')+' data-tip="'+esc(calTipFor(ev))+'" onclick="calOpen(\''+ev.kind+'\',\''+esc(ev.id)+'\')">'
    +calIco(ev.kind)+'<span class="cal-chip-tx">'+(ev.time?'<b>'+esc(ev.time)+'</b> ':'')+esc(label)+'</span></button>';
}
function calOpen(kind,id){
  const dm=document.getElementById('cal-day-modal');if(dm)dm.classList.remove('open');
  if(kind==='ol'){olOpenEvent(id);return;}
  if(kind==='move'){if((allMovements||[]).some(x=>x.id===id))openEditMovement(id);}
  else if((allHires||[]).some(x=>x.id===id))openEditHire(id);
}

lsInjectView('view-calendar',`
  <div class="topbar cal-topbar">
    <h1>Calendar</h1>
    <div class="cal-nav">
      <button class="topbar-btn cal-arrow" onclick="calNav(-1)" title="Earlier (←)" aria-label="Earlier">‹</button>
      <button class="topbar-btn" onclick="calGoToday()" title="Back to today (T)">Today</button>
      <button class="topbar-btn cal-arrow" onclick="calNav(1)" title="Later (→)" aria-label="Later">›</button>
      <div class="cal-title" id="cal-title"></div>
    </div>
    <div class="seg" id="cal-view-seg">${CAL_VIEWS.map(v=>'<button class="seg-btn" data-cv="'+v[0]+'" onclick="calSetView(\''+v[0]+'\')">'+v[1]+'</button>').join('')}</div>
    <button class="topbar-btn" id="cal-ol-btn" style="display:none" onclick="openOutlookCalendars()" title="Outlook calendars — choose which of yours show here"><svg class="cal-g" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3.6" width="11" height="9.9" rx="1.8"/><path d="M2.5 6.9h11M5.6 2.2v2.6M10.4 2.2v2.6"/></svg> <span class="cal-ol-btn-tx">Outlook</span></button>
    <button class="topbar-btn" onclick="openClientColours()" title="Choose each client's colour"><span class="cal-dots"><i></i><i></i><i></i></span><span class="cal-cc-tx">Client colours</span></button>
    <button class="topbar-btn" id="cal-new-mv" onclick="openNewMovement()">+ Movement</button>
    <button class="topbar-btn primary" id="cal-new-hire" onclick="openNewHire()">+ New hire</button>
  </div>
  <div class="content cal" id="cal-wrap">
    <div class="cal-legend" id="cal-legend"></div>
    <div id="cal-body"><div class="loading">Loading…</div></div>
  </div>`);
lsInjectModal('cal-day-modal',`
  <div class="modal-header"><div class="modal-title" id="cal-day-title"></div><button class="modal-close" onclick="document.getElementById('cal-day-modal').classList.remove('open')">✕</button></div>
  <div class="modal-body" id="cal-day-body"></div>
  <div class="modal-footer" id="cal-day-foot"></div>`);
lsInjectModal('cc-modal',`
  <div class="modal-header"><div class="modal-title">Client colours</div><button class="modal-close" onclick="document.getElementById('cc-modal').classList.remove('open')">✕</button></div>
  <div class="modal-body"><div class="cc-intro">Each client keeps its colour everywhere — the calendar, the command centre and the client keys. Pick one, or leave it on Auto. Saved for everyone as soon as you choose.</div><div id="cc-list"></div></div>
  <div class="modal-footer"><button class="btn-primary-modal" onclick="document.getElementById('cc-modal').classList.remove('open')">Done</button></div>`);

async function loadCalendar(){
  const el=document.getElementById('cal-body');if(!el||needsSetup(el))return;
  const jobs=[];
  if(calCan('hires-pipeline')&&!hiresLoaded)jobs.push(loadHires());
  if(calCan('movements')&&!movementsLoaded)jobs.push(loadMovements());
  if(!Array.isArray(allAccounts)||!allAccounts.length)jobs.push(sbReq('covase_accounts?order=company_name.asc&limit=500').then(r=>{allAccounts=r||[];}).catch(()=>{}));
  if(typeof olLoadRows==='function')jobs.push(olLoadRows());
  if(jobs.length){try{await Promise.all(jobs);}catch(e){}}
  renderCalendar();
}
function calSetView(v){calView=v;try{localStorage.setItem('covase_cal_view',v);}catch(e){}calAgendaMonth='';renderCalendar();}
function calNav(d){if(!calCursor)calGoToday(true);calCursor=new Date(calCursor.getFullYear(),calCursor.getMonth()+d,1);renderCalendar();}
function calGoToday(quiet){const t=new Date();calCursor=new Date(t.getFullYear(),t.getMonth(),1);calAgendaMonth='';if(quiet!==true)renderCalendar();}
function calToggleClient(key){if(calOff.has(key))calOff.delete(key);else calOff.add(key);renderCalendar();}
function calToggleKind(k){calKinds[k]=!calKinds[k];renderCalendar();}
function calShowAll(){calOff.clear();calKinds={out:true,back:true,move:true,ol:true};renderCalendar();}
// Open the calendar showing only one client (used by the command centre).
function calSolo(key){
  ccReset();const keys=new Set();calEvents(true).forEach(e=>keys.add(e.c.key));
  calOff=new Set([...keys].filter(k=>k!==key));
  if(typeof olSoloFor==='function')olSoloFor(key); // also hides Outlook calendars that have not loaded yet
  window._sbCurrentView='calendar';showView('calendar',document.querySelector('.sb-item[data-view="calendar"]'));
}
function calMonthKeys(){
  const y=calCursor.getFullYear(),m=calCursor.getMonth(),n=new Date(y,m+1,0).getDate(),out=[];
  for(let d=1;d<=n;d++)out.push(y+'-'+calPad(m+1)+'-'+calPad(d));
  return out;
}

function renderCalendar(){
  const body=document.getElementById('cal-body');if(!body)return;
  if(!calCursor)calGoToday(true);
  if(typeof olEnsure==='function')olEnsure();
  const all=calEvents(true);
  const title=document.getElementById('cal-title');if(title)title.textContent=calCursor.toLocaleDateString('en-GB',{month:'long',year:'numeric'});
  document.querySelectorAll('#cal-view-seg .seg-btn').forEach(b=>b.classList.toggle('active',b.getAttribute('data-cv')===calView));
  const nh=document.getElementById('cal-new-hire'),nm=document.getElementById('cal-new-mv');
  if(nh)nh.style.display=calCan('hires-pipeline')?'':'none';if(nm)nm.style.display=calCan('movements')?'':'none';
  calRenderLegend(all);
  const shown=all.filter(calShown);
  if(calView==='timeline')calRenderTimeline(body,shown);
  else if(calView==='agenda')calRenderAgenda(body,shown);
  else calRenderMonth(body,shown);
}
function calRenderLegend(all){
  const el=document.getElementById('cal-legend');if(!el)return;
  const keys=calMonthKeys(),first=keys[0],last=keys[keys.length-1];
  // an Outlook entry that runs over several days is counted once
  const seen=new Set();
  const inMonth=all.filter(e=>e.date>=first&&e.date<=last).filter(e=>{if(e.kind!=='ol')return true;if(seen.has(e.id))return false;seen.add(e.id);return true;});
  // clients with anything this month: an event, or a vehicle on hire
  const clients={};
  const add=(c,n)=>{(clients[c.key]=clients[c.key]||{c:c,n:0}).n+=n;};
  inMonth.forEach(e=>add(e.c,1));
  if(calCan('hires-pipeline'))(allHires||[]).forEach(h=>{
    if(h.hire_status==='cancelled')return;const s=calK(h.start_date),e=calHireEnd(h);
    if(s&&s<=last&&(e?e>=first:h.hire_status!=='offhired'))add(ccClient(h),0);
  });
  const list=Object.values(clients).sort((a,b)=>a.c.name.localeCompare(b.c.name));
  const kinds=Object.keys(CAL_KINDS).filter(k=>k==='ol'?calOlOn():(k==='move'?calCan('movements'):calCan('hires-pipeline'))).map(k=>{
    const n=inMonth.filter(e=>e.kind===k&&!calOff.has(e.c.key)).length;
    return '<button type="button" class="cal-pill'+(calKinds[k]?' on':'')+'" onclick="calToggleKind(\''+k+'\')" aria-pressed="'+calKinds[k]+'" title="Show or hide '+(k==='ol'?'Outlook entries':CAL_KINDS[k].plural.toLowerCase())+'">'+calIco(k)+esc(CAL_KINDS[k].plural)+'<span class="cal-pill-n">'+n+'</span></button>';
  }).join('');
  const cl=list.map(x=>{
    const on=!calOff.has(x.c.key);
    return '<button type="button" class="cal-client'+(on?' on':'')+(x.c.outlook?' cal-client-ol':'')+'" style="--cc:'+x.c.colour+'" onclick="calToggleClient(\''+esc(x.c.key)+'\')" aria-pressed="'+on+'" title="'+esc(x.c.name)+(x.c.outlook?' (Outlook calendar)':'')+' — click to '+(on?'hide':'show')+'"><i></i>'+esc(x.c.short)+(x.n?'<span class="cal-pill-n">'+x.n+'</span>':'')+'</button>';
  }).join('');
  const anyOff=calOff.size||Object.values(calKinds).some(v=>!v);
  el.innerHTML='<div class="cal-legend-row"><div class="cal-pills">'+kinds+'</div>'
    +'<div class="cal-keys"><span class="cal-keyitem"><i class="k-tbc"></i>Not confirmed yet</span><span class="cal-keyitem"><i class="k-done"></i>Completed</span></div></div>'
    +'<div class="cal-legend-row"><div class="cal-clients">'+(cl||'<span class="cal-none">Nothing booked this month.</span>')+(anyOff?'<button type="button" class="cal-reset" onclick="calShowAll()">Show everything</button>':'')+'</div>'+(typeof olStatusHtml==='function'?olStatusHtml():'')+'</div>';
}

// ── Month ──
function calOnHireStrip(key){
  const rows=calOnHire(key);if(!rows.length)return '';
  const g={};rows.forEach(h=>{const c=ccClient(h);if(calOff.has(c.key))return;(g[c.key]=g[c.key]||{c:c,n:0}).n++;});
  const list=Object.values(g).sort((a,b)=>b.n-a.n||a.c.name.localeCompare(b.c.name));
  const total=list.reduce((s,x)=>s+x.n,0);if(!total)return '';
  const tip=total+' on hire\n'+list.map(x=>x.c.short+' · '+x.n).join('\n');
  return '<button type="button" class="cal-onhire" data-tip="'+esc(tip)+'" onclick="calOpenDay(\''+key+'\')" aria-label="'+total+' on hire"><span class="cal-onhire-n">'+total+'</span><span class="cal-onhire-bar">'+list.map(x=>'<i style="flex:'+x.n+';background:'+x.c.colour+'"></i>').join('')+'</span></button>';
}
function calRenderMonth(el,evs){
  const y=calCursor.getFullYear(),m=calCursor.getMonth();
  const first=new Date(y,m,1),lead=(first.getDay()+6)%7,dim=new Date(y,m+1,0).getDate();
  const weeks=Math.ceil((lead+dim)/7),today=calToday();
  const by={};evs.forEach(e=>{(by[e.date]=by[e.date]||[]).push(e);});
  const MAX=3;
  let cells='';
  for(let i=0;i<weeks*7;i++){
    const d=new Date(y,m,1-lead+i),key=calKey(d),out=d.getMonth()!==m,dow=(d.getDay()+6)%7;
    const items=by[key]||[];
    const vis=items.length>MAX+1?items.slice(0,MAX):items;
    const more=items.length-vis.length;
    cells+='<div class="cal-cell'+(out?' cal-outmonth':'')+(key===today?' cal-today':'')+(dow>4?' cal-weekend':'')+(key<today?' cal-past':'')+'" data-date="'+key+'">'
      +'<div class="cal-cell-head"><button type="button" class="cal-daynum" onclick="calOpenDay(\''+key+'\')" title="Everything on '+esc(fmtUK(key))+'">'+d.getDate()+'</button>'
      +(d.getDate()===1||i===0?'<span class="cal-cell-mon">'+d.toLocaleDateString('en-GB',{month:'short'})+'</span>':'')+(key===today?'<span class="cal-cell-today">Today</span>':'')+'</div>'
      +'<div class="cal-cell-evs">'+vis.map(calChip).join('')+(more?'<button type="button" class="cal-more" onclick="calOpenDay(\''+key+'\')">+'+more+' more</button>':'')+'</div>'
      +calOnHireStrip(key)+'</div>';
  }
  const dow=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((x,i)=>'<div class="cal-dow'+(i>4?' cal-weekend':'')+'">'+x+'</div>').join('');
  el.innerHTML='<div class="cal-month"><div class="cal-dows">'+dow+'</div><div class="cal-grid" id="cal-grid" style="grid-template-rows:repeat('+weeks+',minmax(118px,1fr))">'+cells+'</div></div>'
    +'<div class="cal-foot">Chips are key dates — a delivery, a collection or a movement. The coloured strip under each day is how many vehicles are out on hire, split by client. Point at a booking to see the days it runs across.'+(calOlOn()?' Chips with a small calendar mark come from Outlook.':'')+'</div>';
  const grid=document.getElementById('cal-grid');
  grid.addEventListener('mouseover',e=>{const c=e.target.closest&&e.target.closest('.cal-chip[data-hire]');if(c)calSpan(c.getAttribute('data-hire'));});
  grid.addEventListener('mouseout',e=>{const c=e.target.closest&&e.target.closest('.cal-chip[data-hire]');if(c&&!c.contains(e.relatedTarget))calSpan(null);});
}
// Tint the days a hire runs across while its chip is pointed at.
function calSpan(hireId){
  const grid=document.getElementById('cal-grid');if(!grid)return;
  grid.querySelectorAll('.cal-inspan').forEach(c=>{c.classList.remove('cal-inspan','cal-span-s','cal-span-e');c.style.removeProperty('--span');});
  grid.querySelectorAll('.cal-chip.is-hot').forEach(c=>c.classList.remove('is-hot'));
  grid.classList.toggle('cal-spanning',!!hireId);
  if(!hireId)return;
  const h=(allHires||[]).find(x=>x.id===hireId);if(!h)return;
  const s=calK(h.start_date),e=calHireEnd(h)||'9999-12-31',col=ccClient(h).colour;
  grid.querySelectorAll('.cal-cell').forEach(c=>{
    const k=c.getAttribute('data-date');
    if(k>=s&&k<=e){c.classList.add('cal-inspan');c.style.setProperty('--span',ccTint(col,.12));if(k===s)c.classList.add('cal-span-s');if(k===e)c.classList.add('cal-span-e');}
  });
  grid.querySelectorAll('.cal-chip[data-hire]').forEach(c=>{if(c.getAttribute('data-hire')===hireId)c.classList.add('is-hot');});
}

// ── Timeline ──
function calRenderTimeline(el,evs){
  const keys=calMonthKeys(),N=keys.length,first=keys[0],last=keys[N-1],today=calToday();
  const showHires=calCan('hires-pipeline')&&(calKinds.out||calKinds.back);
  const groups={};
  const grp=c=>(groups[c.key]=groups[c.key]||{c:c,hires:[],moves:[],ol:[]});
  if(showHires)(allHires||[]).forEach(h=>{
    if(h.hire_status==='cancelled')return;const s=calK(h.start_date);if(!s||s>last)return;
    const e=calHireEnd(h);if(e?e<first:h.hire_status==='offhired')return;
    const c=ccClient(h);if(calOff.has(c.key))return;
    grp(c).hires.push(h);
  });
  evs.forEach(e=>{
    if(e.date<first||e.date>last)return;
    if(e.kind==='move')grp(e.c).moves.push(e);
    else if(e.kind==='ol'){const g=grp(e.c);if(!g.ol.some(x=>x.id===e.id))g.ol.push(e);} // one bar per entry, however many days it covers
  });
  const list=Object.values(groups).sort((a,b)=>a.c.name.localeCompare(b.c.name));
  if(!list.length){el.innerHTML='<div class="cal-empty"><div class="cal-empty-t">Nothing on the timeline this month</div><div class="cal-empty-s">No hires, movements or Outlook entries for the clients and types you have switched on.</div></div>';return;}
  // weekend shading + day lines as one background, shared by every row
  const bands=[];keys.forEach((k,i)=>{const d=(calDate(k).getDay()+6)%7;if(d>4)bands.push('rgba(36,34,84,.035) '+(i/N*100).toFixed(4)+'% '+((i+1)/N*100).toFixed(4)+'%');else bands.push('transparent '+(i/N*100).toFixed(4)+'% '+((i+1)/N*100).toFixed(4)+'%');});
  const bg='linear-gradient(90deg,'+bands.join(',')+')';
  const head='<div class="tl-row tl-head"><div class="tl-label"></div><div class="tl-track">'+keys.map((k,i)=>{const d=calDate(k),wd=(d.getDay()+6)%7;return '<button type="button" class="tl-day'+(k===today?' tl-today-h':'')+(wd>4?' tl-we':'')+'" style="grid-column:'+(i+1)+'" onclick="calOpenDay(\''+k+'\')" title="Everything on '+esc(fmtUK(k))+'"><span>'+'MTWTFSS'[wd]+'</span><b>'+d.getDate()+'</b></button>';}).join('')+'</div></div>';
  const col=k=>k<first?1:(keys.indexOf(k)+1);
  let rows='';
  list.forEach(g=>{
    const onNow=g.hires.filter(h=>{const s=calK(h.start_date),e=calHireEnd(h);return s<=today&&(e?e>=today:h.hire_status!=='offhired');}).length;
    rows+='<div class="tl-row tl-client" style="--cc:'+g.c.colour+'"><div class="tl-label"><i></i><span class="tl-client-name">'+esc(g.c.short)+'</span></div><div class="tl-track tl-client-track"><span class="tl-client-meta">'+[g.hires.length?g.hires.length+' hire'+(g.hires.length===1?'':'s'):'',g.moves.length?g.moves.length+' movement'+(g.moves.length===1?'':'s'):'',g.ol.length?g.ol.length+' Outlook':'',first<=today&&today<=last&&onNow?onNow+' out today':''].filter(Boolean).join(' · ')+'</span></div></div>';
    g.hires.sort((a,b)=>String(a.start_date).localeCompare(String(b.start_date))||String(a.driver||'').localeCompare(String(b.driver||''))).forEach(h=>{
      const s=calK(h.start_date),e=calHireEnd(h),st=calHireState(h);
      const c1=col(s),c2=(!e||e>last)?N+1:col(e)+1;
      const ev={kind:'out',rec:h,c:g.c,id:h.id};
      // open-ended and running: solid up to today, soft beyond it (--p = where today falls along the bar)
      let p=100;if(!e&&st==='live'&&h.hire_status!=='booked'){const ti=keys.indexOf(today);p=today<first?0:(ti<0?100:Math.max(0,Math.min(100,(ti+2-c1)/(c2-c1)*100)));}
      const cls='tl-bar is-'+st+(h.hire_status==='booked'?' is-booked':'')+(s<first?' tl-from-before':'')+(!e?' tl-open'+(p<45?' tl-ink':''):(e>last?' tl-to-after':''));
      rows+='<div class="tl-row"><div class="tl-label tl-hire-label" onclick="calOpen(\'out\',\''+esc(h.id)+'\')" title="Open booking"><div class="tl-l1">'+esc(h.driver||'No driver yet')+'</div><div class="tl-l2">'+esc([h.vehicle_reg,h.job_ref].filter(Boolean).join(' · ')||hireStatusLabel(h.hire_status))+'</div></div>'
        +'<div class="tl-track"><button type="button" class="'+cls+'" style="grid-column:'+c1+'/'+c2+';--cc:'+g.c.colour+';--cc-bg:'+ccTint(g.c.colour,.16)+';--on:'+ccOn(g.c.colour)+';--p:'+p.toFixed(1)+'%" data-tip="'+esc(calTipFor(ev).replace(/^Delivery · /,''))+'" onclick="calOpen(\'out\',\''+esc(h.id)+'\')">'+(c2-c1>=3?'<span>'+esc([h.driver,h.vehicle_reg].filter(Boolean).join(' · ')||h.job_ref||'Booking')+'</span>':'')+'</button></div></div>';
    });
    if(g.moves.length){
      rows+='<div class="tl-row"><div class="tl-label"><div class="tl-l1 tl-l1-mv">'+calIco('move')+'Movements</div></div><div class="tl-track tl-moves">'
        +g.moves.map(e=>'<button type="button" class="tl-mv is-'+e.state+'" style="grid-column:'+col(e.date)+';--cc:'+g.c.colour+';--on:'+ccOn(g.c.colour)+'" data-tip="'+esc(calTipFor(e))+'" onclick="calOpen(\'move\',\''+esc(e.id)+'\')" aria-label="Movement '+esc(fmtUK(e.date))+'">'+calIco('move')+'</button>').join('')
        +'</div></div>';
    }
    if(g.ol.length)rows+=olTimelineRow(g,keys);
  });
  const ti=keys.indexOf(today);
  el.innerHTML='<div class="tl-scroll"><div class="tl" style="--n:'+N+';--tl-bg:'+bg+'">'+head+'<div class="tl-body">'+rows+(ti>=0?'<div class="tl-now" style="--i:'+ti+'"></div>':'')+'</div></div></div>'
    +'<div class="cal-foot">One bar per hire, from delivery to collection. A bar that fades out to the right has no end date yet; a dashed bar is not confirmed.</div>';
}

// ── Agenda ──
function calStatusPill(ev){
  if(ev.kind==='ol'){const l=olShowAs(ev.rec);return l?'<span class="cal-st is-ol is-'+ev.state+'">'+esc(l)+'</span>':'<span></span>';}
  const label=ev.kind==='move'?mvStatusLabel(ev.rec.movement_status):hireStatusLabel(ev.rec.hire_status);
  return '<span class="cal-st is-'+ev.state+'">'+esc(label)+'</span>';
}
function calAgendaRow(ev){
  const r=ev.rec;
  if(ev.kind==='ol')return olAgendaRow(ev);
  const main=ev.kind==='move'?(calMoveRoute(r)||'Movement'):([r.driver,r.vehicle_reg].filter(Boolean).join(' · ')||'No driver or vehicle yet');
  const sub=ev.kind==='move'?[r.vehicle_reg,r.vehicle_makemodel,r.supplier,r.job_ref].filter(Boolean).join(' · ')
    :[r.make_model,ev.kind==='out'?calPlace(r.delivery_town,r.delivery_postcode):calPlace(r.collection_town||r.delivery_town,r.collection_postcode||r.delivery_postcode),r.supplier,r.job_ref].filter(Boolean).join(' · ');
  return '<button type="button" class="ag-row is-'+ev.state+'" style="--cc:'+ev.c.colour+'" onclick="calOpen(\''+ev.kind+'\',\''+esc(ev.id)+'\')">'
    +'<span class="ag-time">'+(ev.time?esc(ev.time):'')+'</span>'
    +'<span class="ag-kind">'+calIco(ev.kind)+esc(CAL_KINDS[ev.kind].label)+'</span>'
    +'<span class="ag-main"><span class="ag-l1">'+esc(main)+'</span><span class="ag-l2">'+esc(sub)+'</span></span>'
    +'<span class="ag-client"><i></i>'+esc(ev.c.short)+'</span>'+calStatusPill(ev)+'</button>';
}
function calDayHeading(key){
  const d=calDate(key),t=calToday(),diff=Math.round((d-calDate(t))/86400000);
  const rel=diff===0?'Today':(diff===1?'Tomorrow':(diff===-1?'Yesterday':''));
  return {rel:rel,text:d.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})};
}
function calRenderAgenda(el,evs){
  const keys=calMonthKeys(),first=keys[0],last=keys[keys.length-1],today=calToday();
  const by={};evs.forEach(e=>{if(e.date>=first&&e.date<=last)(by[e.date]=by[e.date]||[]).push(e);});
  const days=Object.keys(by).sort();
  if(!days.length){el.innerHTML='<div class="cal-empty"><div class="cal-empty-t">Nothing in the diary this month</div><div class="cal-empty-s">No deliveries, collections, movements or Outlook entries for the clients and types you have switched on.</div></div>';return;}
  el.innerHTML='<div class="ag">'+days.map(k=>{
    const h=calDayHeading(k),no=by[k].filter(e=>e.kind==='ol').length,n=by[k].length-no;
    return '<section class="ag-day'+(k===today?' ag-today':'')+(k<today?' ag-past':'')+'" data-date="'+k+'"><header class="ag-head"><span class="ag-date">'+(h.rel?'<b>'+h.rel+'</b> ':'')+esc(h.text)+'</span><span class="ag-count">'+[n?n+' '+(n===1?'job':'jobs'):'',no?no+' Outlook':''].filter(Boolean).join(' · ')+'</span></header>'+by[k].map(calAgendaRow).join('')+'</section>';
  }).join('')+'</div>';
  // first look at the current month: start at today (or the next busy day)
  const mk=first.slice(0,7);
  if(calAgendaMonth!==mk){calAgendaMonth=mk;
    if(today>=first&&today<=last){const next=days.find(k=>k>=today);const t=next&&el.querySelector('.ag-day[data-date="'+next+'"]');if(t&&days[0]!==next)setTimeout(()=>{try{t.scrollIntoView({block:'start'});const sc=document.scrollingElement;if(sc)sc.scrollTop-=130;}catch(e){}},30);}
  }
}

// ── Day window: everything on one day ──
function calOpenDay(key){
  const all=calEvents(true).filter(e=>e.date===key);
  const h=calDayHeading(key);
  document.getElementById('cal-day-title').textContent=(h.rel?h.rel+' · ':'')+h.text;
  const sec=(k)=>{const rows=all.filter(e=>e.kind===k);return rows.length?'<div class="cal-day-sec"><div class="cal-day-h">'+esc(CAL_KINDS[k].plural)+'<span>'+rows.length+'</span></div>'+rows.map(calAgendaRow).join('')+'</div>':'';};
  let html=sec('out')+sec('back')+sec('move')+sec('ol');
  const on=calOnHire(key);
  if(on.length){
    const g={};on.forEach(x=>{const c=ccClient(x);(g[c.key]=g[c.key]||{c:c,rows:[]}).rows.push(x);});
    html+='<div class="cal-day-sec"><div class="cal-day-h">Out on hire<span>'+on.length+'</span></div>'
      +Object.values(g).sort((a,b)=>b.rows.length-a.rows.length||a.c.name.localeCompare(b.c.name)).map(x=>'<div class="cal-day-client" style="--cc:'+x.c.colour+'"><div class="cal-day-cname"><i></i>'+esc(x.c.short)+'<span>'+x.rows.length+'</span></div>'
        +x.rows.sort((a,b)=>String(a.driver||'').localeCompare(String(b.driver||''))).map(r=>{const e=calHireEnd(r);return '<button type="button" class="cal-day-hire" onclick="calOpen(\'out\',\''+esc(r.id)+'\')"><span class="l">'+esc([r.driver,r.vehicle_reg].filter(Boolean).join(' · ')||r.job_ref||'Booking')+'</span><span class="r">since '+esc(fmtUK(calK(r.start_date)))+(e?' · back '+esc(fmtUK(e)):' · no end date')+'</span></button>';}).join('')+'</div>').join('')
      +'</div>';
  }
  document.getElementById('cal-day-body').innerHTML=html||'<div class="cal-empty" style="padding:28px 0"><div class="cal-empty-t">A clear day</div><div class="cal-empty-s">Nothing is booked for this date.</div></div>';
  document.getElementById('cal-day-foot').innerHTML=(calCan('movements')?'<button class="btn-secondary-modal" onclick="calNewOn(\'move\',\''+key+'\')">+ Movement on this day</button>':'')+(calCan('hires-pipeline')?'<button class="btn-primary-modal" onclick="calNewOn(\'hire\',\''+key+'\')">+ New hire from this day</button>':'');
  document.getElementById('cal-day-modal').classList.add('open');
}
async function calNewOn(kind,key){
  document.getElementById('cal-day-modal').classList.remove('open');
  if(kind==='move'){await openNewMovement();const f=document.getElementById('mv-movement-date');if(f)f.value=key;}
  else{await openNewHire();const f=document.getElementById('hf-start');if(f){f.value=key;try{f.dispatchEvent(new Event('change',{bubbles:true}));}catch(e){}}}
}

// ── Client colours window ──
let ccOpenRow=null;
function openClientColours(){ccOpenRow=null;ccRenderList();document.getElementById('cc-modal').classList.add('open');}
function ccRenderList(){
  ccReset();const ix=ccIndex();
  const busy=new Set();calEvents().forEach(e=>{if(e.c.account)busy.add(e.c.account.id);});
  const list=ix.clients.slice().sort((a,b)=>(busy.has(b.id)-busy.has(a.id))||(a.status==='active'?0:1)-(b.status==='active'?0:1)||String(a.company_name||'').localeCompare(String(b.company_name||'')));
  const el=document.getElementById('cc-list');if(!el)return;
  if(!list.length){el.innerHTML='<div class="cal-none">No client accounts yet.</div>';return;}
  el.innerHTML=list.map(a=>{
    const col=ccAccountColour(a),open=ccOpenRow===a.id;
    return '<div class="cc-row'+(open?' open':'')+'"><button type="button" class="cc-row-head" onclick="ccOpenRow=ccOpenRow===\''+esc(a.id)+'\'?null:\''+esc(a.id)+'\';ccRenderList()"><i class="cc-dot" style="background:'+col+'"></i><span class="cc-row-name">'+esc(a.company_name||'—')+'</span><span class="cc-row-mode">'+(ccValid(a.colour)?'Chosen':'Auto')+'</span><span class="cc-row-chev" aria-hidden="true">›</span></button>'
      +(open?'<div class="cc-row-pick">'+ccPickerHtml(a.colour,ix.auto[a.id],'ccPick(\''+esc(a.id)+'\',v)')+'</div>':'')+'</div>';
  }).join('');
}
async function ccPick(id,v){
  const ok=await ccSetColour(id,v||null);
  ccRenderList();calRefreshOpen();
  if(typeof renderAccounts==='function'&&document.getElementById('account-list'))try{renderAccounts();}catch(e){}
  if(ok)toast('Colour saved','success');
}
// Account form: the colour field (markup in covase-platform.html, #acf-colour-wrap).
function acfColourRender(){
  const w=document.getElementById('acf-colour-pick'),inp=document.getElementById('acf-colour');if(!w||!inp)return;
  ccReset();const auto=(typeof editAccountId!=='undefined'&&editAccountId&&ccIndex().auto[editAccountId])||'#9294a8';
  w.innerHTML=ccPickerHtml(inp.value,auto,"document.getElementById('acf-colour').value=v;acfColourRender()");
  const wrap=document.getElementById('acf-colour-wrap'),ty=document.getElementById('acf-type');
  if(wrap&&ty)wrap.style.display=ty.value==='client'?'':'none';
}

// ── Keeping it fresh ──
// updateBadges() runs after nearly every data change (loads, saves, realtime),
// so it is the one place to hang a refresh of whichever of these screens is open.
let _calRefreshT=null;
function calRefreshOpen(){
  clearTimeout(_calRefreshT);
  _calRefreshT=setTimeout(()=>{
    ccReset();
    if(typeof currentViewId==='undefined')return;
    if(currentViewId==='calendar')renderCalendar();
    else if(currentViewId==='command-centre'&&typeof renderCommandCentre==='function')renderCommandCentre();
  },180);
}
{const _ub=updateBadges;updateBadges=function(){const r=_ub.apply(this,arguments);calRefreshOpen();return r;};}
document.addEventListener('keydown',e=>{
  if(typeof currentViewId==='undefined'||currentViewId!=='calendar')return;
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  const t=e.target;if(t&&(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||t.isContentEditable))return;
  if(document.querySelector('.modal-overlay.open'))return;
  if(e.key==='ArrowLeft'){calNav(-1);e.preventDefault();}
  else if(e.key==='ArrowRight'){calNav(1);e.preventDefault();}
  else if(e.key==='t'||e.key==='T'){calGoToday();}
});
window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{calendar:loadCalendar});
