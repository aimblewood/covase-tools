// ══ Hire cars are fleet cars (Simon, 16 Dec 2026) ══
// "they are part of the fleet, just not the leased fleet. they need to be fully visible alongside all the
//  other vehicles even though they have their own different origin and processes."
// A short-hire car has its own row in covase_vehicles with origin 'hired'. The database makes that row and
// keeps it in step with the car's bookings (phase-hire-cars-in-fleet.sql) — nothing in this file writes to it,
// and nothing about the car is typed twice: to change it, change the booking.
// Before that SQL is applied no vehicle has an origin, every vehicle counts as leased and nothing here shows.

let hcHires=[],hcLoaded=false,hcLoading=null;
let hcRec={id:null,rows:[],loaded:false};

function hcIsHired(v){return !!v&&v.origin==='hired';}
// The mark for where a vehicle came from. A leased car we supplied carries none (quiet until it matters).
function hcOriginMark(v){
  if(!v)return '';
  if(v.origin==='hired')return '<span class="vo-mark vo-hired" title="A short-hire car. It belongs to the supplier and follows its booking.">Short hire</span>';
  if(v.origin==='adopted')return '<span class="vo-mark vo-adopted" title="Adopted: the client already had this vehicle with another funder.">Adopted</span>';
  return '';
}
// Every booking that is linked to a vehicle. Only asked for when a hire car is on the list.
async function hcLoad(force){
  if(!(allVehicles||[]).some(hcIsHired)){hcHires=[];hcLoaded=false;return false;}
  if(hcLoading)return hcLoading;
  if(hcLoaded&&!force)return false;
  hcLoading=(async()=>{
    try{hcHires=await sbReq('covase_hires?vehicle_id=not.is.null&select=id,job_ref,customer,driver,vehicle_reg,vehicle_id,make_model,supplier,start_date,end_date,collection_date,hire_status,client_account_id,driver_contact_id&order=start_date.desc.nullslast&limit=2000')||[];hcLoaded=true;return true;}
    catch(e){return false;}
    finally{hcLoading=null;}
  })();
  return hcLoading;
}
function hcFor(v){return hcHires.filter(h=>h.vehicle_id===v.id);}
// The booking that speaks for the car: on hire now, else booked, else the most recent. Same rule as the database.
function hcLeadOf(rows){
  const live=(rows||[]).filter(h=>h.hire_status!=='cancelled');
  const rank=h=>h.hire_status==='active'?0:['pending','requested','booked'].includes(h.hire_status)?1:2;
  return live.slice().sort((a,b)=>rank(a)-rank(b)||String(b.start_date||'').localeCompare(String(a.start_date||'')))[0]||null;
}
function hcStatus(v){return v.status==='active'?'active':v.status==='ordered'?'ordered':'returned';}
function hcStatusWord(v){return {active:'On hire',ordered:'Booked',returned:'Off-hired'}[hcStatus(v)];}
function hcBadge(v){const s=hcStatus(v);return `<span class="badge badge-${s==='active'?'active':s==='ordered'?'ordered':'closed'}">${hcStatusWord(v)}</span>`;}
function hcClient(v,b){return accName(v.account_id)||(b&&b.customer)||'';}
function hcDriver(v,b){return conName(v.driver_id)||(b&&b.driver)||'';}
function hcBack(b){return b?(b.collection_date||b.end_date||''):'';}
function hcName(v){return v.name||[typeof lsMake==='function'?lsMake(v.manufacturer):v.manufacturer,v.model].filter(Boolean).join(' ');}
// A hire car with no booking left that actually ran (a registration typed wrongly then corrected, or its only booking cancelled) is not shown.
function hcGhost(v){return hcIsHired(v)&&hcLoaded&&!hcFor(v).some(h=>h.hire_status!=='cancelled');}
// extra words the Vehicles search can find a hire car by: who has it now (from the booking) and every job number it has been out on
function hcSearch(v){if(!hcIsHired(v))return '';const rows=hcFor(v),b=hcLeadOf(rows);return [b&&b.driver,b&&b.customer].concat(rows.map(h=>h.job_ref)).filter(Boolean).join(' ');}
function hcCanBook(){return typeof covaseCanSee!=='function'||covaseCanSee('hires-pipeline');}

async function hcOpenBooking(id){
  if(!hcCanBook()){toast('Bookings is not switched on for your login','error');return;}
  try{
    if(!(allHires||[]).some(x=>x.id===id)&&typeof loadHires==='function')await loadHires();
    if(!(allHires||[]).some(x=>x.id===id)){const r=await sbReq('covase_hires?id=eq.'+encodeURIComponent(id));if(r&&r[0])allHires.push(r[0]);}
  }catch(e){}
  if(!(allHires||[]).some(x=>x.id===id)){toast('That booking could not be found','error');return;}
  if(typeof closeVehicleRecord==='function'&&vrId)closeVehicleRecord();
  openEditHire(id);
}
function hcBookingRows(rows,v){
  if(!rows.length)return `<div class="empty-sub" style="padding:4px 0 10px">${hcLoaded||hcRec.loaded?'No bookings.':'Loading…'}</div>`;
  const can=hcCanBook();
  return `<table class="ls-table hc-table"><tr><th>Booking</th><th>Driver</th><th>Client</th><th>From</th><th>To</th><th>Status</th></tr>${rows.map(h=>`<tr${can?` style="cursor:pointer" onclick="hcOpenBooking('${esc(h.id)}')" title="Open the booking"`:''}><td><strong>${esc(h.job_ref||'—')}</strong></td><td>${esc(h.driver||'—')}</td><td>${esc(accName(h.client_account_id)||h.customer||'—')}</td><td>${esc(fmtUK(h.start_date)||'—')}</td><td>${esc(fmtUK(hcBack(h))||(h.hire_status==='active'?'No end date yet':'—'))}</td><td>${esc(typeof hireStatusLabel==='function'?hireStatusLabel(h.hire_status):h.hire_status||'')}</td></tr>`).join('')}</table>`;
}

// ── The card in the Vehicles list ──
function hcCard(v){
  const rows=hcFor(v),b=hcLeadOf(rows),s=hcStatus(v);
  const when=s==='active'?['Due back',fmtUK(hcBack(b))||'No end date yet']:s==='ordered'?['Starts',fmtUK(v.delivery_date||(b&&b.start_date))||'—']:['Off-hired',fmtUK(v.de_hire_date||hcBack(b))||'—'];
  const id=esc(v.id);
  return `<div class="vehicle-card" id="vhc-${id}">
    <div class="vehicle-header" onclick="toggleCard('vhc-${id}')">
      <div>
        <div class="vh-reg">${esc(v.reg||v.registration||'—')}${hcOriginMark(v)}</div>
        <div class="vh-model">${esc(hcName(v)||'—')}</div>
      </div>
      <div class="inv-col"><div class="inv-col-label">Account</div><div class="inv-col-val">${esc(hcClient(v,b)||'—')}</div></div>
      <div class="inv-col"><div class="inv-col-label">Driver</div><div class="inv-col-val">${esc(hcDriver(v,b)||'—')}</div></div>
      <div class="inv-col"><div class="inv-col-label">Supplier</div><div class="inv-col-val">${esc(v.hire_supplier||'—')}</div></div>
      <div class="inv-col"><div class="inv-col-label">${when[0]}</div><div class="inv-col-val">${esc(when[1])}</div></div>
      ${hcBadge(v)}
      <div class="expand-arrow">▶</div>
    </div>
    <div class="card-detail">
      <div class="detail-section-head">Vehicle</div>
      <div class="detail-grid-4">
        <div class="detail-field"><div class="detail-label">Reg</div><div class="detail-val">${esc(v.reg||v.registration||'—')}</div></div>
        <div class="detail-field"><div class="detail-label">Vehicle</div><div class="detail-val">${esc(hcName(v)||'—')}</div></div>
        <div class="detail-field"><div class="detail-label">Fuel</div><div class="detail-val">${esc(v.fuel_type||'—')}</div></div>
        <div class="detail-field"><div class="detail-label">P11D</div><div class="detail-val">${v.p11d_value?'£'+parseFloat(v.p11d_value).toLocaleString('en-GB'):'—'}</div></div>
      </div>
      <div class="detail-section-head">Bookings (${rows.length})</div>
      ${hcBookingRows(rows,v)}
      <div class="action-row">
        <button class="btn btn-recharge" onclick="openVehicleRecord('${id}')">Open record</button>
        ${b&&hcCanBook()?`<button class="btn btn-edit" onclick="hcOpenBooking('${esc(b.id)}')">Open the booking${b.job_ref?' '+esc(b.job_ref):''}</button>`:''}
        <button class="btn btn-edit" onclick="openDocs('vehicle','${id}','${esc(v.reg||v.registration||'')}')">📎 Documents</button>
      </div>
    </div>
  </div>`;
}

// ── The vehicle record, for a hire car ──
const HC_TABS=[['summary','Summary'],['bookings','Bookings'],['history','Fines, claims & moves']];
async function hcRecLoad(id){
  try{const r=await sbReq('covase_hires?vehicle_id=eq.'+encodeURIComponent(id)+'&order=start_date.desc.nullslast&limit=200');if(hcRec.id===id){hcRec.rows=r||[];hcRec.loaded=true;if(vrId===id)renderVehicleRecord();}}
  catch(e){if(hcRec.id===id)hcRec.loaded=true;}
}
// The answer first: who has it, since when, when it is due back.
function hcNow(v,b){
  const s=hcStatus(v),who=hcDriver(v,b),cl=hcClient(v,b),sup=v.hire_supplier;
  let line;
  if(s==='active')line=`<strong>On hire</strong>${who?' with '+esc(who):''}${cl?' for '+esc(cl):''}${b&&b.start_date?' since '+esc(fmtUK(b.start_date)):''}. ${hcBack(b)?'Due back '+esc(fmtUK(hcBack(b)))+'.':'No end date yet.'}`;
  else if(s==='ordered')line=`<strong>Booked</strong>${who?' for '+esc(who):''}${cl?', '+esc(cl):''}${b&&b.start_date?', from '+esc(fmtUK(b.start_date)):''}.`;
  else line=`<strong>Off-hired</strong>${hcBack(b)?' on '+esc(fmtUK(hcBack(b))):''}.${who||cl?' Last with '+esc([who,cl].filter(Boolean).join(', '))+'.':''}`;
  return `<div class="hc-now"><div class="hc-now-text">${line}<div class="hc-now-sub">A short-hire car${sup?' from '+esc(sup):''}. It follows its booking, so any change is made on the booking.</div></div>${b&&hcCanBook()?`<button class="btn btn-recharge" onclick="hcOpenBooking('${esc(b.id)}')">Open the booking${b.job_ref?' '+esc(b.job_ref):''}</button>`:''}</div>`;
}
function hcRenderRecord(v){
  if(hcRec.id!==v.id){hcRec={id:v.id,rows:hcFor(v),loaded:false};hcRecLoad(v.id);}
  const rows=hcRec.rows,b=hcLeadOf(rows),s=hcStatus(v);
  if(!HC_TABS.some(t=>t[0]===vrTab))vrTab='summary';
  const reg=vehicleRegOf(v);
  document.getElementById('vr-title').innerHTML=esc([reg||'Reg TBC',hcName(v)].filter(Boolean).join(' · '))+hcOriginMark(v);
  document.getElementById('vr-sub').textContent=[hcClient(v,b),hcDriver(v,b),v.hire_supplier&&('Supplier: '+v.hire_supplier)].filter(Boolean).join(' · ');
  document.getElementById('vr-stagebar').innerHTML='';
  document.getElementById('vr-tabs').innerHTML=HC_TABS.map(([k,l])=>`<button class="seg-btn${vrTab===k?' active':''}" onclick="vrTab='${k}';renderVehicleRecord()">${esc(l)}${k==='bookings'&&rows.length?' ('+rows.length+')':''}</button>`).join('');
  const dvf=(l,x)=>`<div class="detail-field"><div class="detail-label">${esc(l)}</div><div class="detail-val">${x==null||x===''?'—':esc(String(x))}</div></div>`;
  let body;
  if(vrTab==='bookings')body=`<div style="font-size:12px;color:var(--n500);margin-bottom:8px">Every booking this car has been out on. Click one to open it.</div>${hcBookingRows(rows,v)}`;
  else if(vrTab==='history')body=VR_RENDER.history(v);
  else body=`${hcNow(v,b)}
    <div class="detail-section-head">Vehicle</div><div class="detail-grid">
      ${dvf('Registration',reg)}${dvf('Vehicle',hcName(v))}${dvf('Fuel',v.fuel_type)}
      ${dvf('P11D',v.p11d_value!=null&&v.p11d_value!==''?'£'+parseFloat(v.p11d_value).toLocaleString('en-GB'):'')}${dvf('CO2',v.co2_emissions)}${dvf('EV range',v.ev_range)}
    </div>
    <div class="detail-section-head">${s==='returned'?'Last hire':'This hire'}</div><div class="detail-grid">
      ${dvf('Client',hcClient(v,b))}${dvf('Driver',hcDriver(v,b))}${dvf('Supplier',v.hire_supplier)}
      ${dvf('From',fmtUK(b&&b.start_date))}${dvf(s==='returned'?'Off-hired':'Due back',fmtUK(hcBack(b))||(s==='active'?'No end date yet':''))}${dvf('Times hired',rows.filter(h=>h.hire_status!=='cancelled').length||'')}
    </div>`;
  document.getElementById('vr-body').innerHTML=body;
}
if(typeof renderVehicleRecord==='function'){
  const hcRender0=renderVehicleRecord;
  renderVehicleRecord=function(){
    const v=(allVehicles||[]).find(x=>x.id===vrId);
    const eb=document.getElementById('vr-edit-btn');
    if(v&&hcIsHired(v)){if(eb)eb.style.display='none';hcRenderRecord(v);return;}
    if(eb)eb.style.display='';
    hcRender0();
    if(v&&v.origin==='adopted'){const t=document.getElementById('vr-title');if(t)t.insertAdjacentHTML('beforeend',hcOriginMark(v));}
  };
}
