// ─── CONNECTED CARS ───
// Simon, 14 Dec 2026.  The link to Orbis-Dad (Alan's Orbis) for connected-car data.
// Simon's direction: the link should be almost invisible.  What a car reports sits
// alongside the ordinary data (mileage, battery, range, service due) and a small
// mark — one teal body on a ring, after the ORBIS mark — says the figure came from
// the car, with when the car said it.  Each vehicle has a "Connection" tab for the
// rest: is it connected, when it was last heard from, everything it reports.
//   1. "Bring in from Dynamics" — makes (or fills the gaps on) a vehicle record
//      from Dynamics by registration, or by VIN for a client's connected cars.
//   2. Readings come through Edge Function vehicle-data (Alan's Vehicle Data
//      Partner API v0.1): latest held by Orbis-Dad, never fetched from the car,
//      only the car's own readings.  They live in covase_vehicle_readings, which
//      the browser can only read.  A connected car's record refreshes itself
//      quietly when opened (at most every 30 minutes).
// On screen Alan's system is never named: staff see "connected" and "from the car".
// Alan's rule: a mileage figure never appears without its source and time.

// Friendly names for the points we expect first.  Anything else is shown under the car's own name, tidied.
const CX_POINTS={
  odometer:'Mileage',estimated_range:'Range',battery_level:'Battery',fuel_level:'Fuel',
  charging_state:'Charging',tyre_pressures:'Tyre pressures',service_due_distance:'Service due (distance)',service_due_days:'Service due (time)',warning_lights:'Warning lights',
  engine_oil_level:'Engine oil',adblue_level:'AdBlue level',battery_voltage:'12V battery',
  location:'Last known location',location_heading:'Heading',location_altitude:'Altitude',trip_start:'Last trip started at',trip_end:'Last trip ended at',speed:'Speed'};
const CX_SOURCES={car:'From the car',manual:'Typed in',projected:'Projected',assumed:'Assumed',unknown:'Not stated'};
const CX_GROUPS=['diagnostics','maintenance','dashboard_lights','usage','charging','vehicle_location','trips'];
function cxLabel(k){
  if(CX_POINTS[k])return CX_POINTS[k];
  const parts=String(k||'').split('.'),name=parts.length>1?((CX_GROUPS.includes(parts[0])&&!/^(status|state)$/.test(parts[1])?'':parts[0]+' ')+parts.slice(1).join(' ')):parts[0];
  const t=name.replace(/[._-]+/g,' ').replace(/\btire\b/g,'tyre').trim();return t?t.charAt(0).toUpperCase()+t.slice(1):'—';
}
function cxSource(s){return CX_SOURCES[s]||CX_SOURCES.unknown;}
function cxValue(r){
  if(r.value_num!=null){const n=Number(r.value_num);const txt=Math.abs(n)>=1000?Math.round(n).toLocaleString('en-GB'):String(Math.round(n*10)/10);return txt+(r.unit?(r.unit==='%'?'%':' '+r.unit):'');}
  return r.value_text||'—';
}
// A position reading gets a small Map link (OpenStreetMap, new tab). Only for readings that are a plain "lat, lng".
function cxMapLink(r){
  if(!r||!/^(location|trip_start|trip_end)$/.test(r.data_point))return '';
  const m=/^\s*(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(r.value_text||'');if(!m)return '';
  return ` <a class="cx-map" target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/?mlat=${m[1]}&mlon=${m[2]}#map=16/${m[1]}/${m[2]}">Map</a>`;
}
// London wall-clock DD/MM/YYYY HH:MM
function cxWhen(iso){
  if(!iso)return '—';const d=new Date(iso);if(isNaN(d))return '—';
  try{const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(d).reduce((o,x)=>(o[x.type]=x.value,o),{});
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;}catch(e){return d.toISOString().slice(0,16).replace('T',' ');}
}
function cxAgo(iso){
  const ms=Date.now()-new Date(iso).getTime();if(isNaN(ms))return '';
  const m=Math.round(ms/6e4);if(m<2)return 'just now';if(m<60)return m+' minutes ago';
  const h=Math.round(m/60);if(h<36)return h+' hour'+(h===1?'':'s')+' ago';
  const d=Math.round(h/24);return d+' days ago';
}
// Newest row per data point, mileage first, then by name.
function cxLatest(rows){
  const m=new Map();
  (rows||[]).forEach(r=>{const c=m.get(r.data_point);if(!c||String(r.taken_at)>String(c.taken_at))m.set(r.data_point,r);});
  return [...m.values()].sort((a,b)=>(a.data_point==='odometer'?0:1)-(b.data_point==='odometer'?0:1)||cxLabel(a.data_point).localeCompare(cxLabel(b.data_point)));
}

// ── The mark: "this came from the car" ──
// One teal body on a faint ring.  Grey once the reading is more than a week old.
const CX_STALE_DAYS=7;
// Five marks to choose from (Settings → Your account), kept per computer in localStorage covase_cx_mark:
// ring (the standard one), signal, thread, edge, spark.  Thread and edge are drawn on the figure itself, so the
// figure's html is passed in as `inner`; the other three follow it.  A mark beside a figure plays its movement
// once when it is drawn (`anim`), one after another; marks on fleet cards only move on hover.
const CX_MARKS=[['ring','Ring','A slow orbit, like the ORBIS O'],['signal','Signal','Two arcs ripple out'],['thread','Thread','A glint runs along the line'],['edge','Edge','Light fills a slim edge'],['spark','Spark','One slow breath']];
const CX_GLYPHS={
  ring:'<svg viewBox="0 0 16 16" aria-hidden="true"><circle class="cx-ring" cx="8" cy="8" r="5.4"/><g class="cx-orb"><circle class="cx-body" cx="8" cy="2.6" r="2.1"/></g></svg>',
  signal:'<svg viewBox="0 0 16 16" aria-hidden="true"><circle class="cx-body" cx="4" cy="12" r="2.2"/><path class="cx-arc cx-a1" d="M4 6.6a5.4 5.4 0 0 1 5.4 5.4"/><path class="cx-arc cx-a2" d="M4 2.4a9.6 9.6 0 0 1 9.6 9.6"/></svg>'
};
function cxStyle(){let k='';try{k=localStorage.getItem('covase_cx_mark')||'';}catch(e){}return CX_MARKS.some(m=>m[0]===k)?k:'ring';}
let cxSeq=0,cxSeqT=null;
function cxMark(tip,stale,inner,anim,style){
  const k=style||cxStyle(),has=inner!=null&&inner!=='';
  let d='';
  if(anim&&!stale){d=` style="--cx-d:${(Math.min(cxSeq++,10)*0.16).toFixed(2)}s"`;if(!cxSeqT)cxSeqT=setTimeout(()=>{cxSeq=0;cxSeqT=null;},0);}
  const at=`class="cx-live cx-${k}${stale?' stale':''}${anim&&!stale?' in':''}${has?'':' bare'}" tabindex="0" role="img" aria-label="${esc(tip)}" data-cx-tip="${esc(tip)}"${d}`;
  if(k==='thread'||k==='edge')return `<span ${at}>${has?`<span class="cx-in" role="presentation">${inner}</span>`:''}</span>`;
  return (has?inner:'')+`<span ${at}>${CX_GLYPHS[k]||''}</span>`;
}
function cxCue(r,inner){
  if(!r||r.source!=='car')return inner||'';
  const old=(Date.now()-new Date(r.taken_at).getTime())/864e5>CX_STALE_DAYS;
  return cxMark('From the car · '+cxWhen(r.taken_at)+(old?' · '+cxAgo(r.taken_at):''),old,inner,true);
}
// On a fleet card and beside the record's title.
function cxBadge(v,inner){
  if(!v||!v.connected_car)return inner||'';
  const heard=(v.connected_info||{}).last_heard_at;
  return cxMark(heard?'Connected · last heard '+cxWhen(heard):'Connected car',heard?(Date.now()-new Date(heard).getTime())/864e5>CX_STALE_DAYS:false,inner);
}
// The picker in Settings.
function cxPickerHtml(){
  const cur=cxStyle();
  return `<div class="cx-pick" id="cx-pick"><div class="cx-pick-h"><strong>Connected car mark</strong><span>How figures that came from the car are marked for you on this computer. Hover one to see it move.</span></div><div class="cx-pick-row">${CX_MARKS.map(m=>`<button type="button" class="cx-opt${m[0]===cur?' on':''}" onclick="cxSetStyle('${m[0]}')"><span class="cx-opt-fig">${cxMark('From the car',false,'18,462',true,m[0])}</span><strong>${m[1]}</strong><span>${m[2]}</span></button>`).join('')}</div></div>`;
}
function cxSetStyle(k){
  try{localStorage.setItem('covase_cx_mark',k);}catch(e){}
  const el=document.getElementById('cx-pick');if(el)el.outerHTML=cxPickerHtml();
  try{if(typeof vrId!=='undefined'&&vrId&&typeof renderVehicleRecord==='function')renderVehicleRecord();if(typeof renderFleet==='function'&&document.getElementById('view-fleet'))renderFleet();}catch(e){}
  toast('Mark changed to '+(CX_MARKS.find(m=>m[0]===k)||[])[1],'success');
}
const cxField=(l,html)=>`<div class="detail-field"><div class="detail-label">${esc(l)}</div><div class="detail-val">${html}</div></div>`;
// The newest mileage we hold, whichever way it arrived: the car's own reading or the mileage log.
function cxMileage(){
  const car=cxLatest(vrData.readings||[]).find(r=>r.data_point==='odometer'&&r.value_num!=null);
  const log=(vrData.miles||[])[0];
  const carDay=car?String(car.taken_at).slice(0,10):'';
  if(car&&(!log||log.source==='orbis'||String(log.reading_date)<=carDay))return {miles:Math.round(Number(car.value_num)),car:car};
  if(log)return {miles:Number(log.odometer),note:fmtUK(log.reading_date)};
  return null;
}
// Fields for the record's Summary: the regular figures, marked when the car supplied them.
function cxSummaryFields(v){
  const L={};cxLatest(vrData.readings||[]).forEach(r=>{L[r.data_point]=r;});
  const out=[],m=cxMileage();
  out.push(cxField('Mileage',m?`${cxCue(m.car,m.miles.toLocaleString('en-GB')+' miles')}${m.note?` <span class="cx-note">${esc(m.note)}</span>`:''}`:'—'));
  ['battery_level','fuel_level','estimated_range'].forEach(k=>{if(L[k])out.push(cxField(cxLabel(k),cxCue(L[k],esc(cxValue(L[k])))));});
  const sd=L.service_due_distance,st=L.service_due_days;
  if(sd||st)out.push(cxField('Service due in',cxCue(sd||st,[sd&&esc(cxValue(sd)),st&&esc(cxValue(st))].filter(Boolean).join(' or '))));
  if(L.warning_lights)out.push(cxField('Warning lights',cxCue(L.warning_lights,esc(cxValue(L.warning_lights)))));
  if(L.location&&!(typeof cxMapOn==='function'&&cxMapOn()))out.push(cxField('Last known location',cxCue(L.location,esc(cxValue(L.location)))+cxMapLink(L.location)));
  return out.join('');
}
// Mileage log: a row the car supplied carries the mark instead of a source word.
const CX_MILE_SRC={manual:'Entered here',driver:'From the driver',mot:'MOT record',service:'Service / repair',invoice:'Invoice',handover:'Handover',movement:'Movement',hire:'Hire'};
function cxMileSource(m){return m.source==='orbis'?cxMark('From the car · '+fmtUK(m.reading_date),false,'From the car'):esc(CX_MILE_SRC[m.source]||m.source||'');}
function cxMileCue(inner){const m=(vrData.miles||[])[0];return m&&m.source==='orbis'?cxMark('From the car · '+fmtUK(m.reading_date),false,inner,true):(inner||'');}

// ── Talking to the server function ──
async function cxFn(body){
  const c=getConfig();
  const r=await fetch(c.url+'/functions/v1/vehicle-data',{method:'POST',headers:{apikey:c.key,Authorization:'Bearer '+((typeof covaseAuthToken==='function'&&covaseAuthToken())||c.key),'Content-Type':'application/json'},body:JSON.stringify(body)});
  let d=null;try{d=await r.json();}catch(e){}
  return d||{ok:false,code:'http_'+r.status,message:'The connected-car link did not answer.'};
}
const CX_EVERY=30*60*1000;      // a record refreshes itself at most this often
const cxOff={};                 // account id → why the link is not available, for this visit
const cxLast={};                // vehicle id → the last problem, shown on the Connection tab
let cxRefreshing=null;
async function cxRefresh(id,quiet){
  const v=(allVehicles||[]).find(x=>x.id===id);if(!v||cxRefreshing===id)return;
  cxRefreshing=id;if(vrId===id&&vrTab==='connected')renderVehicleRecord();
  let res=null;
  try{const d=await cxFn({action:'read',vehicle_ids:[id]});res=(d.results||[])[0]||{ok:false,code:d.code,message:d.message};}
  catch(e){res={ok:false,code:'network',message:'The connected-car link could not be reached.'};}
  cxRefreshing=null;
  if(res.ok){
    delete cxLast[id];v.connected_car=res.connected;v.connected_info=res.connected_info||v.connected_info;
    if(!quiet)toast(res.connected?(res.new_readings?res.new_readings+' new reading'+(res.new_readings===1?'':'s')+' from the car':'Nothing new from the car since last time'):'This car has not connected yet',res.connected?'success':'info');
    if(vrId===id)loadVehicleRecordData();
    if(typeof fleetLoaded!=='undefined'&&fleetLoaded)renderFleet();
  }else{
    cxLast[id]=res.message||'Readings could not be fetched.';
    if(['organisation_not_authorised','no_org','no_secret','signature','partner_suspended','paused'].includes(res.code))cxOff[v.account_id||'']=res.code;
    if(!quiet)toast(cxLast[id],'error');
    if(vrId===id)renderVehicleRecord();
  }
}
// Opening a connected car's record brings its readings up to date, quietly.
function cxAuto(id){
  const v=(allVehicles||[]).find(x=>x.id===id);if(!v||!v.connected_car||cxOff[v.account_id||''])return;
  if(typeof vinProblem==='function'&&(!v.chassis_number||vinProblem(v.chassis_number)))return;
  const at=(v.connected_info||{}).checked_at;
  if(at&&Date.now()-new Date(at).getTime()<CX_EVERY)return;
  cxRefresh(id,true);
}
if(typeof openVehicleRecord==='function'){const cxOpen0=openVehicleRecord;openVehicleRecord=async function(id){await cxOpen0(id);if(vrId===id)cxAuto(id);};}

// ── Vehicle record: Connection tab ──
let cxShowAll=false;
if(typeof VR_TABS!=='undefined'&&!VR_TABS.some(t=>t[0]==='connected')){
  VR_TABS.splice(Math.max(1,VR_TABS.findIndex(t=>t[0]==='mileage')+1),0,['connected','Connection']);
  VR_RENDER.connected=function(v){
    const info=v.connected_info||{},rows=vrData.readings||[],latest=cxLatest(rows);
    const vin=v.chassis_number||'',vp=typeof vinProblem==='function'?vinProblem(vin):'';
    const busy=cxRefreshing===v.id,canAsk=vin&&!vp;
    const held=Object.values(info.not_sent||{}).reduce((a,b)=>a+(Number(b)||0),0);
    const state=v.connected_car
      ?`<strong>Connected.</strong> ${info.last_heard_at?`Last heard from the car ${esc(cxWhen(info.last_heard_at))} (${esc(cxAgo(info.last_heard_at))}).`:(info.how==='hand'?`Marked by hand${info.marked_by?' by '+esc(info.marked_by):''}; nothing has been read from the car yet.`:'Nothing has been read from the car yet.')}${info.checked_at?` <span class="cx-note">Checked ${esc(cxAgo(info.checked_at))}</span>`:''}`
      :'<strong>Not connected.</strong> Figures on this vehicle are the ones typed in.';
    const tbl=(list)=>`<table class="ls-table"><tr><th>What</th><th>Value</th><th>When the car said it</th></tr>${list.map(r=>`<tr><td>${esc(cxLabel(r.data_point))}</td><td>${r.source==='car'?cxCue(r,`<strong>${esc(cxValue(r))}</strong>`):`<strong>${esc(cxValue(r))}</strong> <span class="cx-warn">${esc(cxSource(r.source))}</span>`}${cxMapLink(r)}</td><td>${esc(cxWhen(r.taken_at))}</td></tr>`).join('')}</table>`;
    return `<div class="notes-box cx-state${v.connected_car?' on':''}">${v.connected_car?cxBadge(v)+' ':''}${state}
        <div class="action-row" style="margin-top:8px"><button class="btn btn-recharge" ${canAsk&&!busy?'':'disabled'} onclick="cxRefresh('${esc(v.id)}')">${busy?'Checking…':'Refresh'}</button>
          <button class="btn btn-edit" onclick="cxSetConnected('${esc(v.id)}',${v.connected_car?'false':'true'})">${v.connected_car?'Mark as not connected':'Mark as connected'}</button></div>
        ${cxLast[v.id]?`<div class="cx-warn" style="margin-top:6px">${esc(cxLast[v.id])}</div>`:''}</div>
      <div class="detail-grid">${dv('VIN',vin)}${dv('Registration',vehicleRegOf(v))}${dv('Client',accName(v.account_id))}${dv('Driver',conName(v.driver_id))}</div>
      ${!vin?'<div class="notes-box">No VIN on this vehicle yet. A connected car is known by its VIN, so add it with “Edit all fields” before readings can be fetched.</div>':vp?`<div class="notes-box">${esc(vp)} Check it with “Edit all fields”.</div>`:''}
      <div class="detail-section-head">Everything the car reports</div>
      ${latest.length?tbl(latest)+`<div class="cx-foot">These are the latest figures the car has sent. A parked car can go hours or days without sending anything, so each one shows when the car said it. Nothing here is typed in or estimated.${latest.some(r=>r.data_point==='location')?' The location is the last place the car reported, not a live track, and only the latest one is kept.':''}${held?' Some of what this car sends is not shared.':''}</div>
        <div class="action-row" style="margin-top:0"><button class="btn btn-edit" onclick="cxShowAll=!cxShowAll;renderVehicleRecord()">${cxShowAll?'Hide earlier readings':'Show every reading ('+rows.length+')'}</button></div>${cxShowAll?tbl(rows):''}`
        :`<div class="empty-sub" style="padding:4px 0 10px">${v.connected_car?'No readings from the car yet. Press Refresh to look for them.':'Nothing from the car. What a connected car reports depends on its maker.'}</div>`}`;
  };
}
async function cxSetConnected(id,on){
  const v=(allVehicles||[]).find(x=>x.id===id);if(!v)return;
  const me=window.covaseMe||{};
  const info={...(v.connected_info||{}),marked_by:me.full_name||me.email||null,marked_at:new Date().toISOString(),how:'hand'};
  const prev={connected_car:v.connected_car,connected_info:v.connected_info};
  v.connected_car=!!on;v.connected_info=info;
  if(vrId===id)renderVehicleRecord();if(typeof renderFleet==='function'&&typeof fleetLoaded!=='undefined'&&fleetLoaded)renderFleet();
  try{await sbReq(`covase_vehicles?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',body:{connected_car:!!on,connected_info:info,updated_at:new Date().toISOString()},prefer:'return=minimal'});toast(on?'Marked as connected':'Marked as not connected','success');if(on)cxAuto(id);}
  catch(e){Object.assign(v,prev);if(vrId===id)renderVehicleRecord();toast('Not saved: '+e.message,'error');}
}
if(typeof RT_TABLES!=='undefined')RT_TABLES.covase_vehicle_readings=()=>{if(typeof vrId!=='undefined'&&vrId)loadVehicleRecordData();};

// ── Bring cars in from Dynamics ──
const CX_MAX=60;
let cxRows=[],cxBusy=false;
lsInjectModal('cx-import-modal',`
  <div class="modal-header"><div class="modal-title">Bring cars in from Dynamics</div><button class="modal-close" onclick="cxImportClose()">✕</button></div>
  <div class="modal-body">
    <div class="notes-box">Type or paste registrations or VINs, one per line. Each car found in Dynamics becomes a vehicle here with its client, driver, contract dates, mileage allowance and VIN. A car that is already here only has its empty boxes filled in; nothing you have typed is overwritten. Nothing changes in Dynamics. Choose the client to use VINs, or to have its connected cars recognised.</div>
    <div class="form-row"><div class="form-field"><label>Client</label><select id="cx-client"></select></div>
      <div class="form-field" style="align-self:end"><button class="btn btn-edit" id="cx-fill" onclick="cxFillConnected()">Add this client’s connected cars</button></div></div>
    <div class="form-field"><label>Registrations or VINs</label><textarea id="cx-regs" rows="5" placeholder="AB12 CDE&#10;WVWZZZ1KZAW000001" style="text-transform:uppercase"></textarea></div>
    <div class="action-row" style="margin-top:0"><button class="btn btn-recharge" id="cx-look" onclick="cxLookup()">Look up</button></div>
    <div id="cx-found"></div>
  </div>
  <div class="modal-footer"><label class="cx-tick" style="margin-right:auto"><input type="checkbox" id="cx-mark"> Mark them as connected</label>
    <button class="btn-secondary-modal" onclick="cxImportClose()">Close</button><button class="btn-primary-modal" id="cx-go" onclick="cxImportGo()" disabled>Bring in</button></div>`,true);
async function cxImportOpen(){
  cxRows=[];document.getElementById('cx-found').innerHTML='';document.getElementById('cx-regs').value='';document.getElementById('cx-mark').checked=false;cxFoot();
  document.getElementById('cx-import-modal').classList.add('open');
  try{await lsEnsureCrm();allVehicles=await sbReq('covase_vehicles?order=created_at.desc&limit=1000');}catch(e){}
  const sel=document.getElementById('cx-client'),keep=sel.value;
  sel.innerHTML='<option value="">— not chosen —</option>'+(allAccounts||[]).filter(a=>/client/i.test(a.type||'')).sort((a,b)=>String(a.company_name).localeCompare(String(b.company_name))).map(a=>`<option value="${esc(a.id)}">${esc(a.company_name)}</option>`).join('');
  sel.value=keep;
}
// A client's connected cars, as the connected-car service lists them (registration, VIN, make, model).
let cxConn={acc:'',list:[]};
async function cxConnected(accId){
  if(cxConn.acc===accId&&cxConn.list.length)return {ok:true,vehicles:cxConn.list};
  let d;try{d=await cxFn({action:'list',account_id:accId});}catch(e){d={ok:false,message:'The connected-car link could not be reached.'};}
  if(d.ok)cxConn={acc:accId,list:d.vehicles||[]};
  return d;
}
async function cxFillConnected(){
  const acc=document.getElementById('cx-client').value;if(!acc){toast('Choose the client first','error');return;}
  const b=document.getElementById('cx-fill');b.disabled=true;
  const d=await cxConnected(acc);b.disabled=false;
  if(!d.ok){toast(d.message||'The connected cars could not be listed','error');return;}
  const have=new Set((allVehicles||[]).filter(v=>v.connected_car).map(v=>vinClean(v.chassis_number)).filter(Boolean));
  const fresh=d.vehicles.filter(o=>o.vin&&!have.has(o.vin));
  if(!fresh.length){toast(d.vehicles.length?'All '+d.vehicles.length+' of this client’s connected cars are already here':'This client has no connected cars','info');return;}
  const box=document.getElementById('cx-regs'),cur=box.value.trim();
  box.value=(cur?cur+'\n':'')+fresh.slice(0,CX_MAX).map(o=>o.vin).join('\n');
  toast(fresh.length>CX_MAX?'Added the first '+CX_MAX+' of '+fresh.length+' connected cars not yet here':'Added '+fresh.length+' connected car'+(fresh.length===1?'':'s')+' not yet here','success');
}
// What was typed: 17-character VINs apart from registrations.
function cxParseBox(text){
  const vins=[],rest=[];
  String(text||'').split(/[\n,;]+/).forEach(line=>{
    const left=[];
    line.trim().split(/\s+/).forEach(tok=>{const t=tok.toUpperCase().replace(/-/g,'');if(/^[A-HJ-NPR-Z0-9]{17}$/.test(t)){if(!vins.includes(t))vins.push(t);}else if(tok)left.push(tok);});
    if(left.length)rest.push(left.join(' '));
  });
  return {vins,regs:cxParseRegs(rest.join('\n'))};
}
function cxImportClose(){document.getElementById('cx-import-modal').classList.remove('open');}
function cxParseRegs(text){
  const out=[];
  String(text||'').split(/[\n,;]+/).forEach(chunk=>{
    const whole=normReg(chunk);if(!whole)return;
    // one registration is at most 8 characters; a longer chunk is several typed on one line
    (whole.length<=8?[whole]:chunk.trim().split(/\s+/).map(normReg)).forEach(r=>{if(r.length>=2&&r.length<=8&&!out.includes(r))out.push(r);});
  });
  return out;
}
const cxNormName=s=>String(s||'').toLowerCase().replace(/&/g,'and').replace(/\b(the|ltd|limited|plc|llp|uk)\b/g,'').replace(/[^a-z0-9]/g,'');
// A funder account only on a unique name match — otherwise left blank, never guessed.
function cxFunder(name){
  const n=cxNormName(name);if(!n)return null;
  const hits=(allAccounts||[]).filter(a=>/funder/i.test(a.type||'')).filter(a=>{const m=cxNormName(a.company_name);return m&&(m===n||m.includes(n)||n.includes(m));});
  return hits.length===1?hits[0].id:null;
}
function cxOnFleet(h){return /on\s*fleet/i.test(h.fleetStatus||'');}
async function cxLookup(){
  if(cxBusy)return;
  const typed=cxParseBox(document.getElementById('cx-regs').value),regs=typed.regs,el=document.getElementById('cx-found');
  const accId=document.getElementById('cx-client').value,client=(allAccounts||[]).find(a=>a.id===accId)||null;
  if(!regs.length&&!typed.vins.length){toast('Type at least one registration or VIN','error');return;}
  if(regs.length+typed.vins.length>CX_MAX){toast('That is '+(regs.length+typed.vins.length)+' cars. Please do '+CX_MAX+' or fewer at a time.','error');return;}
  if(typed.vins.length&&!accId){toast('Choose the client these VINs belong to','error');return;}
  const url=getConfig().n8nVehicle;if(!url){toast('The Dynamics vehicle lookup is not set up on this computer','error');return;}
  cxBusy=true;el.innerHTML='<div class="loading">Looking…</div>';
  try{
    // the client's connected cars: turns a VIN into its registration, and tells us which typed registrations are connected
    const byVin=new Map(),byReg=new Map(),lost=[];
    if(accId){
      const d=await cxConnected(accId);
      if(d.ok)d.vehicles.forEach(o=>{if(o.vin)byVin.set(o.vin,o);if(o.registration)byReg.set(normReg(o.registration),o);});
      else if(typed.vins.length){cxBusy=false;el.innerHTML=`<div class="empty-sub">${esc(d.message||'The connected cars could not be listed.')}</div>`;cxRows=[];cxFoot();return;}
    }
    typed.vins.forEach(vin=>{
      const o=byVin.get(vin),reg=o&&normReg(o.registration);
      if(!o)lost.push({reg:vin,state:'none',note:'Not among this client’s connected cars'});
      else if(!reg)lost.push({reg:vin,state:'none',note:'Connected, but it has no registration recorded'});
      else if(!regs.includes(reg))regs.push(reg);
    });
    const found=new Map();
    for(let i=0;i<regs.length;i+=40){
      const r=await fetch(url+'?q='+encodeURIComponent(regs.slice(i,i+40).join(',')),{mode:'cors'});
      const data=await r.json();
      (Array.isArray(data)?data:[]).forEach(v=>{const k=normReg(v.reg);if(!k)return;if(!found.has(k))found.set(k,[]);found.get(k).push(v);});
    }
    cxRows=regs.map(reg=>{
      let hits=found.get(reg)||[];
      const cx=byReg.get(reg)||null;
      if(hits.length>1){const on=hits.filter(cxOnFleet);if(on.length===1)hits=on;}
      if(hits.length>1)return {reg,state:'many',note:'More than one car in Dynamics has this registration'};
      if(!hits.length){
        if(!cx)return {reg,state:'none',note:'Not found in Dynamics'};
        // a connected car Dynamics does not know: the little the connection tells us is enough to start a record
        const local=(allVehicles||[]).find(v=>normReg(vehicleRegOf(v))===reg)||(allVehicles||[]).find(v=>vinClean(v.chassis_number)===cx.vin);
        return {reg,state:local?'here':'new',hit:{reg,name:[cx.make,cx.model].filter(Boolean).join(' '),model:cx.model||'',makeModel:[cx.make,cx.model].filter(Boolean).join(' '),chassis:cx.vin,fleetStatus:'On Fleet'},local,acc:client,cx,tick:true,note:'Not in Dynamics: only the car’s make, model and VIN are known'};
      }
      const hit=hits[0];
      const local=(allVehicles||[]).find(v=>hit.vehicleId&&v.dynamics_id===hit.vehicleId)||(allVehicles||[]).find(v=>normReg(vehicleRegOf(v))===reg);
      const acc=(hit.accountId?(allAccounts||[]).find(a=>a.dynamics_id===hit.accountId):null)||(cx?client:null);
      const notes=[];
      if(!cxOnFleet(hit))notes.push('Dynamics has it as '+(hit.fleetStatus||'no fleet status'));
      if(!acc)notes.push(hit.accountName?'Client “'+hit.accountName+'” is not linked to an account here':'No client in Dynamics');
      if(cx){if(hit.chassis&&vinClean(hit.chassis)!==cx.vin)notes.push('Dynamics has a different VIN; the connected one is used');}
      else if(!hit.chassis)notes.push('No VIN in Dynamics');
      else if(typeof vinProblem==='function'&&vinProblem(hit.chassis))notes.push('VIN in Dynamics looks wrong');
      return {reg,state:local?'here':'new',hit:cx?{...hit,chassis:cx.vin}:hit,local,acc,cx,tick:cxOnFleet(hit)||!!cx,note:notes.join(' · ')};
    }).concat(lost);
    cxBusy=false;cxDraw();
  }catch(e){cxBusy=false;el.innerHTML='<div class="empty-sub">Dynamics did not answer. Try again in a moment.</div>';cxRows=[];cxFoot();}
}
function cxDraw(){
  const el=document.getElementById('cx-found');if(!el)return;
  const badge={new:'<span class="badge badge-active">New</span>',here:'<span class="badge badge-pending">Already here</span>',none:'<span class="badge badge-closed">Not found</span>',many:'<span class="badge badge-closed">Skipped</span>',done:'<span class="badge badge-active">Done</span>',fail:'<span class="badge badge-closed">Failed</span>'};
  el.innerHTML=`<table class="ls-table cx-table"><tr><th></th><th>Registration</th><th>Car</th><th>Client</th><th>Driver</th><th>VIN</th><th></th><th>Notes</th></tr>${cxRows.map((r,i)=>{
    const h=r.hit||{},can=r.state==='new'||r.state==='here';
    return `<tr><td>${can?`<input type="checkbox" ${r.tick?'checked':''} onchange="cxRows[${i}].tick=this.checked;cxFoot()">`:''}</td><td>${r.cx?cxMark('Connected'+(r.cx.last_heard_at?' · last heard '+cxWhen(r.cx.last_heard_at):''),false,`<strong>${esc(h.reg||r.reg)}</strong>`):`<strong>${esc(h.reg||r.reg)}</strong>`}</td><td>${esc(h.makeModel||'')}</td><td>${esc(r.acc?r.acc.company_name:(h.accountName||''))}</td><td>${esc(h.driverName||'')}</td><td>${esc(typeof vinClean==='function'?(vinClean(h.chassis)||''):(h.chassis||''))}</td><td>${badge[r.state]||''}</td><td>${r.note?`<span class="cx-warn">${esc(r.note)}</span>`:''}</td></tr>`;}).join('')}</table>
    <div style="font-size:11px;color:var(--n400)">Cars Dynamics does not have as On Fleet start unticked. Tick one to bring it in anyway.</div>`;
  cxFoot();
}
function cxFoot(){
  const n=cxRows.filter(r=>r.tick&&(r.state==='new'||r.state==='here')).length,b=document.getElementById('cx-go');
  if(b){b.disabled=!n||cxBusy;b.textContent=n?'Bring in '+n+' car'+(n===1?'':'s'):'Bring in';}
}
// What a vehicle record gets from one Dynamics row.  Only values Dynamics holds; nothing guessed.
function cxBody(h,accId,driverId,funderId){
  const d=v=>v?String(v).slice(0,10):null,int=v=>{const n=parseInt(v,10);return isNaN(n)?null:n;},num=v=>{const n=parseFloat(v);return isNaN(n)?null:n;};
  const name=(h.name||h.makeModel||'').trim(),model=(h.model||'').trim();
  // the make is whatever comes before the model in Dynamics' own name, e.g. "Audi" in "Audi Q3 Sport"
  let make=null;if(name&&model){const i=name.toLowerCase().indexOf(model.toLowerCase());if(i>0)make=name.slice(0,i).trim()||null;}
  // Dynamics holds excess mileage as pounds a mile on most cars (0.154) and pence on a few old ones (10.1); the box here is pence a mile
  const x=num(h.excessMileage),ppm=x==null||x<=0?null:(x<1?Math.round(x*10000)/100:x);
  const today=new Date().toISOString().slice(0,10),dehire=d(h.dehireDate);
  const on=cxOnFleet(h),off=!on&&dehire&&dehire<=today;
  return {
    reg:String(h.reg||'').toUpperCase().trim(),name:name||null,manufacturer:make?(typeof lsMake==='function'?lsMake(make):make):null,model:model||null,derivative:(h.derivative||'').trim()||null,
    account_id:accId||null,driver_id:driverId||null,funder_id:funderId||null,
    chassis_number:typeof vinClean==='function'?vinClean(h.chassis):(h.chassis||null),
    p11d_value:num(h.p11d),co2_emissions:int(h.co2),engine_cc:int(h.engineCc),registration_date:d(h.dateOfRegistration),
    delivery_date:d(h.deliveryDate),expected_delivery_date:d(h.expectedDeliveryDate),de_hire_date:dehire,
    term_months:int(h.termMonths),annual_mileage:int(h.annualMileage),excess_mileage_ppm:ppm,funders_quote_no:(h.funderQuoteNo||'').trim()||null,
    dynamics_id:h.vehicleId||null,
    status:off?'returned':(/order/i.test(h.fleetStatus||'')&&!on?'ordered':'active'),lease_stage:on?'on_fleet':off?'off_hire':null
  };
}
async function cxImportGo(){
  if(cxBusy)return;const todo=cxRows.filter(r=>r.tick&&(r.state==='new'||r.state==='here'));if(!todo.length)return;
  cxBusy=true;cxFoot();
  const mark=document.getElementById('cx-mark').checked,me=window.covaseMe||{},now=new Date().toISOString();
  const info={marked_by:me.full_name||me.email||null,marked_at:now,how:'hand'};
  let made=0,filled=0,failed=0,seq=0;const toRead=[];
  const cxInfo=r=>({how:'orbis',marked_at:now,last_heard_at:r.cx.last_heard_at||null,signals:r.cx.signals||[]});
  for(const r of todo){
    const h=r.hit;
    try{
      let driverId=null;
      if(h.driverId&&r.acc){
        const c=await createContactFromDynamics({contactId:h.driverId,firstName:h.driverFirstName,lastName:h.driverLastName,fullName:h.driverName,email:h.driverEmail,mobile:h.driverMobile},r.acc.id);
        driverId=c&&c.id||null;
      }
      const body=cxBody(h,r.acc&&r.acc.id,driverId,cxFunder(h.funderName));
      if(r.local){
        // fill the gaps only: a box that already holds something is left alone
        const patch={};Object.keys(body).forEach(k=>{if(['status','lease_stage','reg'].includes(k))return;const cur=r.local[k];if((cur==null||cur==='')&&body[k]!=null&&body[k]!=='')patch[k]=body[k];});
        if(r.cx&&!r.local.connected_car){patch.connected_car=true;patch.connected_info={...(r.local.connected_info||{}),...cxInfo(r)};}
        else if(mark&&!r.local.connected_car){patch.connected_car=true;patch.connected_info={...(r.local.connected_info||{}),...info};}
        if(r.cx&&r.local.chassis_number&&vinClean(r.local.chassis_number)!==r.cx.vin)r.keepVin=true;
        if(Object.keys(patch).length){patch.updated_at=now;await sbReq(`covase_vehicles?id=eq.${encodeURIComponent(r.local.id)}`,{method:'PATCH',body:patch,prefer:'return=minimal'});Object.assign(r.local,patch);}
        filled++;r.note=(r.keepVin?'This vehicle already has a different VIN, left as it is. ':'')+'Empty boxes filled in'+(Object.keys(patch).length?'':' (nothing was missing)');
        if(r.cx&&!r.keepVin)toRead.push(r.local.id);
      }else{
        const row={...body,id:'veh-'+Date.now()+'-'+(seq++),registration:body.reg,source:'Dynamics',updated_at:now};
        if(row.lease_stage)row.stage_changed_at=now;
        if(r.cx){row.connected_car=true;row.connected_info=cxInfo(r);}
        else if(mark){row.connected_car=true;row.connected_info=info;}
        const res=await sbReq('covase_vehicles',{method:'POST',body:row});
        const saved=(Array.isArray(res)?res[0]:res)||row;(allVehicles||[]).unshift(saved);r.local=saved;made++;r.note='';if(r.cx)toRead.push(saved.id);
      }
      r.state='done';r.tick=false;
    }catch(e){failed++;r.state='fail';r.tick=false;r.note=String(e.message||e).slice(0,140);}
    cxDraw();
  }
  // connected cars get their first readings straight away, quietly
  for(let i=0;i<toRead.length;i+=20){try{const d=await cxFn({action:'read',vehicle_ids:toRead.slice(i,i+20)});(d.results||[]).forEach(x=>{const v=(allVehicles||[]).find(c=>c.id===x.id);if(v&&x.ok){v.connected_car=x.connected;v.connected_info=x.connected_info||v.connected_info;}});}catch(e){}}
  cxBusy=false;cxFoot();
  toast([made&&made+' brought in',filled&&filled+' already here',failed&&failed+' failed'].filter(Boolean).join(' · ')||'Nothing to do',failed?'error':'success');
  if(typeof fleetLoaded!=='undefined'&&fleetLoaded)renderFleet();
  if(typeof renderVehicles==='function'&&document.getElementById('view-vehicles')?.classList.contains('active')){if(typeof updateVehicleStats==='function')updateVehicleStats();renderVehicles();}
}
