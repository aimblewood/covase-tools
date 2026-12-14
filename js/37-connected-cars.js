// ─── CONNECTED CARS ───
// Simon, 14 Dec 2026.  Groundwork for the link to Alan's Orbis (connected-car
// data).  Nothing in this file talks to Orbis.  It gives the data a home:
//   1. "Bring in from Dynamics" — fleet cars still live in Dynamics; this makes
//      (or fills the gaps on) a vehicle record here from the Dynamics lookup,
//      by registration, a few cars at a time.
//   2. A "Connected car" tab on the vehicle record: is the car connected, its
//      VIN (how Orbis knows it), and the latest value of every data point the
//      car has reported, each with when the car said it and where it came from.
// Readings live in covase_vehicle_readings (phase-connected-cars.sql) and are
// read-only in the browser; they will be written by a server function once the
// link exists.  data_point is free text because what a car reports depends on
// its maker — an unknown point is still shown, under a tidied version of its key.
// Alan's rule: a mileage figure never appears without its source.

// Friendly names for the points we expect first.  Anything else is shown as-is.
const CX_POINTS={
  odometer:'Mileage',estimated_range:'Estimated range',battery_level:'Battery level',fuel_level:'Fuel level',
  charging_state:'Charging',tyre_pressures:'Tyre pressures',service_due:'Service due',warning_lights:'Warning lights',
  location:'Last known location',engine_oil_level:'Engine oil',adblue_level:'AdBlue level',battery_voltage:'12V battery'};
const CX_SOURCES={car:'From the car',manual:'Typed in',projected:'Projected',assumed:'Assumed',unknown:'Not stated'};
function cxLabel(k){if(CX_POINTS[k])return CX_POINTS[k];const t=String(k||'').replace(/[._-]+/g,' ').trim();return t?t.charAt(0).toUpperCase()+t.slice(1):'—';}
function cxSource(s){return CX_SOURCES[s]||CX_SOURCES.unknown;}
function cxValue(r){
  if(r.value_num!=null){const n=Number(r.value_num);const txt=Math.abs(n)>=1000?Math.round(n).toLocaleString('en-GB'):String(Math.round(n*10)/10);return txt+(r.unit?(r.unit==='%'?'%':' '+r.unit):'');}
  return r.value_text||'—';
}
// London wall-clock DD/MM/YYYY HH:MM
function cxWhen(iso){
  if(!iso)return '—';const d=new Date(iso);if(isNaN(d))return '—';
  try{const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(d).reduce((o,x)=>(o[x.type]=x.value,o),{});
    return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;}catch(e){return d.toISOString().slice(0,16).replace('T',' ');}
}
// Newest row per data point, mileage first, then by name.
function cxLatest(rows){
  const m=new Map();
  (rows||[]).forEach(r=>{const c=m.get(r.data_point);if(!c||String(r.taken_at)>String(c.taken_at))m.set(r.data_point,r);});
  return [...m.values()].sort((a,b)=>(a.data_point==='odometer'?0:1)-(b.data_point==='odometer'?0:1)||cxLabel(a.data_point).localeCompare(cxLabel(b.data_point)));
}

// ── Vehicle record tab ──
let cxShowAll=false;
if(typeof VR_TABS!=='undefined'&&!VR_TABS.some(t=>t[0]==='connected')){
  VR_TABS.splice(Math.max(1,VR_TABS.findIndex(t=>t[0]==='mileage')+1),0,['connected','Connected car']);
  VR_RENDER.connected=function(v){
    const info=v.connected_info||{},rows=vrData.readings||[],latest=cxLatest(rows);
    const vin=v.chassis_number||'',vp=typeof vinProblem==='function'?vinProblem(vin):'';
    const state=v.connected_car
      ?`<strong>Connected in Orbis.</strong>${info.marked_by?` Marked by ${esc(info.marked_by)}${info.marked_at?' on '+esc(fmtUK(String(info.marked_at).slice(0,10))):''}.`:''}`
      :'<strong>Not marked as connected.</strong> Mark it when you can see this car reporting in Orbis.';
    const tbl=(list)=>`<table class="ls-table"><tr><th>What</th><th>Value</th><th>Reported by the car</th><th>Where the figure is from</th><th>Fetched</th></tr>${list.map(r=>`<tr><td>${esc(cxLabel(r.data_point))}</td><td><strong>${esc(cxValue(r))}</strong></td><td>${esc(cxWhen(r.taken_at))}</td><td>${r.source==='car'?esc(cxSource(r.source)):`<span class="cx-warn">${esc(cxSource(r.source))}</span>`}</td><td>${esc(cxWhen(r.fetched_at))}</td></tr>`).join('')}</table>`;
    return `<div class="notes-box cx-state${v.connected_car?' on':''}"><span class="cx-dot${v.connected_car?' on':''}"></span> ${state}
        <div class="action-row" style="margin-top:8px"><button class="btn ${v.connected_car?'btn-edit':'btn-recharge'}" onclick="cxSetConnected('${esc(v.id)}',${v.connected_car?'false':'true'})">${v.connected_car?'Mark as not connected':'Mark as connected'}</button></div></div>
      <div class="detail-grid">${dv('VIN',vin)}${dv('Registration',vehicleRegOf(v))}${dv('Client',accName(v.account_id))}${dv('Driver',conName(v.driver_id))}</div>
      ${!vin?'<div class="notes-box">No VIN on this vehicle yet. Orbis knows a car by its VIN, so add it with “Edit all fields” before readings can be fetched.</div>':vp?`<div class="notes-box">${esc(vp)} Check it with “Edit all fields”.</div>`:''}
      <div class="detail-section-head">Latest from the car</div>
      ${latest.length?tbl(latest)+`<div style="font-size:11px;color:var(--n400);margin-bottom:10px">Each figure shows when the car reported it and where it came from. Only “From the car” is a reading off the vehicle itself.</div>
        <div class="action-row" style="margin-top:0"><button class="btn btn-edit" onclick="cxShowAll=!cxShowAll;renderVehicleRecord()">${cxShowAll?'Hide earlier readings':'Show every reading ('+rows.length+')'}</button></div>${cxShowAll?tbl(rows):''}`
        :'<div class="empty-sub" style="padding:4px 0 10px">No readings from the car yet. They will appear here once the link to Orbis is switched on for this client. What each car can report depends on its maker.</div>'}`;
  };
}
async function cxSetConnected(id,on){
  const v=(allVehicles||[]).find(x=>x.id===id);if(!v)return;
  const me=window.covaseMe||{};
  const info={...(v.connected_info||{}),marked_by:me.full_name||me.email||null,marked_at:new Date().toISOString(),how:'hand'};
  const prev={connected_car:v.connected_car,connected_info:v.connected_info};
  v.connected_car=!!on;v.connected_info=info;
  if(vrId===id)renderVehicleRecord();if(typeof renderFleet==='function'&&typeof fleetLoaded!=='undefined'&&fleetLoaded)renderFleet();
  try{await sbReq(`covase_vehicles?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',body:{connected_car:!!on,connected_info:info,updated_at:new Date().toISOString()},prefer:'return=minimal'});toast(on?'Marked as connected':'Marked as not connected','success');}
  catch(e){Object.assign(v,prev);if(vrId===id)renderVehicleRecord();toast('Not saved: '+e.message,'error');}
}
if(typeof RT_TABLES!=='undefined')RT_TABLES.covase_vehicle_readings=()=>{if(typeof vrId!=='undefined'&&vrId)loadVehicleRecordData();};

// ── Bring cars in from Dynamics ──
const CX_MAX=60;
let cxRows=[],cxBusy=false;
lsInjectModal('cx-import-modal',`
  <div class="modal-header"><div class="modal-title">Bring cars in from Dynamics</div><button class="modal-close" onclick="cxImportClose()">✕</button></div>
  <div class="modal-body">
    <div class="notes-box">Type or paste registrations, one per line. Each car found in Dynamics becomes a vehicle here with its client, driver, contract dates, mileage allowance and VIN. A car that is already here only has its empty boxes filled in; nothing you have typed is overwritten. Nothing changes in Dynamics.</div>
    <div class="form-field"><label>Registrations</label><textarea id="cx-regs" rows="5" placeholder="AB12 CDE&#10;CD34 EFG" style="text-transform:uppercase"></textarea></div>
    <div class="action-row" style="margin-top:0"><button class="btn btn-recharge" id="cx-look" onclick="cxLookup()">Look up in Dynamics</button></div>
    <div id="cx-found"></div>
  </div>
  <div class="modal-footer"><label class="cx-tick" style="margin-right:auto"><input type="checkbox" id="cx-mark"> Mark them as connected in Orbis</label>
    <button class="btn-secondary-modal" onclick="cxImportClose()">Close</button><button class="btn-primary-modal" id="cx-go" onclick="cxImportGo()" disabled>Bring in</button></div>`,true);
async function cxImportOpen(){
  cxRows=[];document.getElementById('cx-found').innerHTML='';document.getElementById('cx-regs').value='';document.getElementById('cx-mark').checked=false;cxFoot();
  document.getElementById('cx-import-modal').classList.add('open');
  try{await lsEnsureCrm();allVehicles=await sbReq('covase_vehicles?order=created_at.desc&limit=1000');}catch(e){}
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
  const regs=cxParseRegs(document.getElementById('cx-regs').value),el=document.getElementById('cx-found');
  if(!regs.length){toast('Type at least one registration','error');return;}
  if(regs.length>CX_MAX){toast('That is '+regs.length+' registrations. Please do '+CX_MAX+' or fewer at a time.','error');return;}
  const url=getConfig().n8nVehicle;if(!url){toast('The Dynamics vehicle lookup is not set up on this computer','error');return;}
  cxBusy=true;el.innerHTML='<div class="loading">Looking in Dynamics…</div>';
  try{
    const found=new Map();
    for(let i=0;i<regs.length;i+=40){
      const r=await fetch(url+'?q='+encodeURIComponent(regs.slice(i,i+40).join(',')),{mode:'cors'});
      const data=await r.json();
      (Array.isArray(data)?data:[]).forEach(v=>{const k=normReg(v.reg);if(!k)return;if(!found.has(k))found.set(k,[]);found.get(k).push(v);});
    }
    cxRows=regs.map(reg=>{
      let hits=found.get(reg)||[];
      if(hits.length>1){const on=hits.filter(cxOnFleet);if(on.length===1)hits=on;}
      if(!hits.length)return {reg,state:'none',note:'Not found in Dynamics'};
      if(hits.length>1)return {reg,state:'many',note:'More than one car in Dynamics has this registration'};
      const hit=hits[0];
      const local=(allVehicles||[]).find(v=>hit.vehicleId&&v.dynamics_id===hit.vehicleId)||(allVehicles||[]).find(v=>normReg(vehicleRegOf(v))===reg);
      const acc=hit.accountId?(allAccounts||[]).find(a=>a.dynamics_id===hit.accountId):null;
      const notes=[];
      if(!cxOnFleet(hit))notes.push('Dynamics has it as '+(hit.fleetStatus||'no fleet status'));
      if(!acc)notes.push(hit.accountName?'Client “'+hit.accountName+'” is not linked to an account here':'No client in Dynamics');
      if(!hit.chassis)notes.push('No VIN in Dynamics');
      else if(typeof vinProblem==='function'&&vinProblem(hit.chassis))notes.push('VIN in Dynamics looks wrong');
      return {reg,state:local?'here':'new',hit,local,acc,tick:cxOnFleet(hit),note:notes.join(' · ')};
    });
    cxBusy=false;cxDraw();
  }catch(e){cxBusy=false;el.innerHTML='<div class="empty-sub">Dynamics did not answer. Try again in a moment.</div>';cxRows=[];cxFoot();}
}
function cxDraw(){
  const el=document.getElementById('cx-found');if(!el)return;
  const badge={new:'<span class="badge badge-active">New</span>',here:'<span class="badge badge-pending">Already here</span>',none:'<span class="badge badge-closed">Not found</span>',many:'<span class="badge badge-closed">Skipped</span>',done:'<span class="badge badge-active">Done</span>',fail:'<span class="badge badge-closed">Failed</span>'};
  el.innerHTML=`<table class="ls-table cx-table"><tr><th></th><th>Registration</th><th>Car</th><th>Client</th><th>Driver</th><th>VIN</th><th></th><th>Notes</th></tr>${cxRows.map((r,i)=>{
    const h=r.hit||{},can=r.state==='new'||r.state==='here';
    return `<tr><td>${can?`<input type="checkbox" ${r.tick?'checked':''} onchange="cxRows[${i}].tick=this.checked;cxFoot()">`:''}</td><td><strong>${esc(h.reg||r.reg)}</strong></td><td>${esc(h.makeModel||'')}</td><td>${esc(r.acc?r.acc.company_name:(h.accountName||''))}</td><td>${esc(h.driverName||'')}</td><td>${esc(typeof vinClean==='function'?(vinClean(h.chassis)||''):(h.chassis||''))}</td><td>${badge[r.state]||''}</td><td>${r.note?`<span class="cx-warn">${esc(r.note)}</span>`:''}</td></tr>`;}).join('')}</table>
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
  let made=0,filled=0,failed=0,seq=0;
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
        if(mark&&!r.local.connected_car){patch.connected_car=true;patch.connected_info={...(r.local.connected_info||{}),...info};}
        if(Object.keys(patch).length){patch.updated_at=now;await sbReq(`covase_vehicles?id=eq.${encodeURIComponent(r.local.id)}`,{method:'PATCH',body:patch,prefer:'return=minimal'});Object.assign(r.local,patch);}
        filled++;r.note='Empty boxes filled in'+(Object.keys(patch).length?'':' (nothing was missing)');
      }else{
        const row={...body,id:'veh-'+Date.now()+'-'+(seq++),registration:body.reg,source:'Dynamics',updated_at:now};
        if(row.lease_stage)row.stage_changed_at=now;
        if(mark){row.connected_car=true;row.connected_info=info;}
        const res=await sbReq('covase_vehicles',{method:'POST',body:row});
        const saved=(Array.isArray(res)?res[0]:res)||row;(allVehicles||[]).unshift(saved);r.local=saved;made++;r.note='';
      }
      r.state='done';r.tick=false;
    }catch(e){failed++;r.state='fail';r.tick=false;r.note=String(e.message||e).slice(0,140);}
    cxDraw();
  }
  cxBusy=false;cxFoot();
  toast([made&&made+' brought in',filled&&filled+' already here',failed&&failed+' failed'].filter(Boolean).join(' · ')||'Nothing to do',failed?'error':'success');
  if(typeof fleetLoaded!=='undefined'&&fleetLoaded)renderFleet();
  if(typeof renderVehicles==='function'&&document.getElementById('view-vehicles')?.classList.contains('active')){if(typeof updateVehicleStats==='function')updateVehicleStats();renderVehicles();}
}
