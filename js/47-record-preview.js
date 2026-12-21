// ── Vehicle record: the new look, as a prototype behind a switch (Simon, 21 Dec 2026) ──
// From the UX guide of the same day: a quiet stage line instead of ten buttons, underlined tabs, the answer first,
// three lead figures, one main button, the rest behind a link, one kit of buttons / labels / tags.
// NOTHING the old record does is changed: the old render runs first, every time, and this only re-dresses what it drew
// (class vr2 on the window + css under "#vehicle-record-modal.vr2") and re-draws the stage line, the Summary tab and the
// top of the Agreement tab. Switch = "New look" in the record's header, admins only, per computer (localStorage covase_vr2).
// Short-hire cars keep the old look (their record is drawn by 40-hire-cars.js). No SQL, nothing stored on any record.
const VR2_KEY='covase_vr2';
let vr2Figs=false;   // "Show all the figures" open on the Agreement tab
let vr2More=false;   // "Order details" open on the Summary tab
function vr2Can(){return !!(window.covaseMe&&window.covaseMe.role==='admin');}
function vr2On(){try{return vr2Can()&&localStorage.getItem(VR2_KEY)==='1';}catch(e){return false;}}
function vr2Set(on){try{localStorage.setItem(VR2_KEY,on?'1':'0');}catch(e){}if(typeof vrId!=='undefined'&&vrId)renderVehicleRecord();}
function vr2Today(){return typeof agToday==='function'?agToday():new Date().toISOString().slice(0,10);}
function vr2Gap(a,b){return Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/864e5);}
function vr2Days(n){return n.toLocaleString('en-GB')+(n===1?' day':' days');}
function vr2Left(t,end){const d=vr2Gap(t,end);if(d<0)return 'ended '+vr2Days(-d)+' ago';if(d===0)return 'ends today';if(d<=60)return vr2Days(d)+' to run';return Math.round(d/30.4)+' months to run';}
function vr2Fig(label,n,sub,warn){return `<div class="vr2-fig${warn?' warn':''}"><div class="vr2-fig-l">${esc(label)}</div><div class="vr2-fig-n">${n}</div>${sub?`<div class="vr2-fig-s">${esc(sub)}</div>`:''}</div>`;}
function vr2Stage(sel,id){
  const k=sel.value;sel.value='';if(!k)return;
  if(confirm('Move to '+stageLabel(k)+'?'))vehicleSetStage(id,k);
}
function vr2StageHtml(v,st){
  const idx=LEASE_STAGES.findIndex(s=>s[0]===st),n=LEASE_STAGES.length;
  const dots=LEASE_STAGES.map(([k,l],i)=>`${i?`<u class="${i<=idx?'':'no'}"></u>`:''}<i class="${i<idx?'':i===idx?'now':'no'}" title="${esc(l)}"></i>`).join('');
  return `<div class="vr2-stage"><div class="vr2-dots">${dots}</div>
    <div class="vr2-stage-l"><strong>${esc(stageLabel(st))}</strong>${idx>=0?` · stage ${idx+1} of ${n}`:''}</div>
    <select class="vr2-stage-sel" aria-label="Change stage" onchange="vr2Stage(this,'${esc(v.id)}')"><option value="">Change stage</option>${LEASE_STAGES.map(([k,l])=>`<option value="${k}"${k===st?' disabled':''}>${esc(l)}</option>`).join('')}</select></div>`;
}
function vr2Summary(v,st){
  const t=vr2Today(),driver=conName(v.driver_id),client=accName(v.account_id),end=vehicleRenewal(v);
  const iFleet=LEASE_STAGES.findIndex(s=>s[0]==='on_fleet'),idx=LEASE_STAGES.findIndex(s=>s[0]===st);
  const goAg=`vrTab='financials';renderVehicleRecord()`;
  let main='',sub='',btns='',amber=false;
  if(st==='off_hire'){
    main='<strong>This car has gone back.</strong>';
    sub=[v.de_hire_date?'Off hire on '+fmtUK(v.de_hire_date):'',driver?'Last driver '+driver:'',client].filter(Boolean).map(esc).join(' · ');
  }else if(idx>=0&&idx<iFleet){
    const nx=nextStage(st);
    main=`<strong>On order</strong>${driver?' for '+esc(driver):''}${client?(driver?', ':' for ')+esc(client):''}. Now at “${esc(stageLabel(st))}”.`;
    sub=v.expected_delivery_date?'Delivery expected '+esc(fmtUK(v.expected_delivery_date))+'.':'No delivery date yet.';
    if(nx)btns=`<button class="btn btn-recharge" onclick="vehicleSetStage('${esc(v.id)}','${nx}')">Move to ${esc(stageLabel(nx))}</button>`;
  }else{
    main=driver?`<strong>${esc(driver)}</strong> has this car${client?' for '+esc(client):''}.`:`<strong>Nobody is recorded with this car.</strong>${client?' It is on fleet for '+esc(client)+'.':''}`;
    const since=v.delivery_date?'On fleet since '+esc(fmtUK(v.delivery_date)):'';
    if(end){
      const d=vr2Gap(t,end);
      if(d<=0){amber=true;sub=(d===0?'The agreement is due to end today':'The agreement ended '+vr2Days(-d)+' ago')+' and the car is still on fleet. Extend it, or move the car to Off hire when it goes back.';btns=`<button class="btn btn-recharge" onclick="${goAg}">Open the agreement</button>`;}
      else if(d<=90){sub=`The agreement ends on ${esc(fmtUK(end))}, ${esc(vr2Left(t,end))}.`;btns=`<button class="btn btn-edit" onclick="${goAg}">Open the agreement</button>`;}
      else sub=[since,'agreement runs to '+esc(fmtUK(end))].filter(Boolean).join(' · ');
    }else sub=since;
  }
  // three lead figures
  const s=leaseSums(v),hasRent=v.finance_rental!=null||v.service_rental!=null;
  const p=mileageProjection(v,vrData.miles||[]),last=(vrData.miles||[])[0];
  const cue=x=>typeof cxMileCue==='function'?cxMileCue(x):x;
  let mileN='—',mileS=v.annual_mileage?Number(v.annual_mileage).toLocaleString('en-GB')+' miles a year allowed':'No reading yet',mileW=false;
  if(p){mileN=cue(p.latest.toLocaleString('en-GB'));mileW=p.allowance&&p.variance>0.1;mileS=p.allowance?(Math.abs(p.variance)<=0.1?'On course for the allowance':'Heading '+Math.abs(Math.round(p.variance*100))+'% '+(p.variance>0?'over':'under')+' the allowance'):p.perYear.toLocaleString('en-GB')+' miles a year';}
  else if(last){mileN=cue(Number(last.odometer).toLocaleString('en-GB'));mileS='Read on '+fmtUK(last.reading_date);}
  const pipe=idx>=0&&idx<iFleet;
  const third=pipe?vr2Fig('Delivery expected',v.expected_delivery_date?esc(fmtUK(v.expected_delivery_date)):'—',v.order_received_date?'Ordered '+fmtUK(v.order_received_date):'')
    :vr2Fig(end&&end<=t?'Agreement ended':'Agreement ends',end?esc(fmtUK(end)):'—',end?vr2Left(t,end).replace(/^./,c=>c.toUpperCase()):'No end date yet',!!(end&&end<=t&&st!=='off_hire'));
  const figs=`<div class="vr2-figs">${vr2Fig('Rental a month',hasRent?lsMoney(s.total):'—',[v.term_months?v.term_months+' months':'',lsProfile(v.payment_profile)?'profile '+lsProfile(v.payment_profile):''].filter(Boolean).join(' · '))}${vr2Fig('Miles on the clock',mileN,mileS,mileW)}${third}</div>`;
  const list=stageChecklist(v,st),cl=(v.stage_checklist||{})[st]||{};
  const todo=list.length?`<div class="detail-section-head">To do at “${esc(stageLabel(st))}”</div><div class="ls-check">${list.map(([k,l])=>`<label><input type="checkbox" ${cl[k]?'checked':''} onchange="toggleChecklist('${esc(v.id)}','${st}','${k}',this.checked)"> ${esc(l)}${cl[k]?` <span>${esc(fmtUK(cl[k]))}</span>`:''}</label>`).join('')}</div>`:'';
  return `<div class="hc-now${amber?' ag-over':''}"><div class="hc-now-text">${main}${sub?`<div class="hc-now-sub">${sub}</div>`:''}</div>${btns?`<div class="ag-btns">${btns}</div>`:''}</div>
    ${figs}${todo}
    <div class="detail-section-head">The car</div><div class="detail-grid">
      ${dv('Vehicle',[lsMake(v.manufacturer||v.make),v.model,v.derivative].filter(Boolean).join(' '))}${dv('Fuel',v.fuel_type)}${dv('Colour',[v.exterior_colour,v.interior_trim].filter(Boolean).join(' / '))}
      ${dv('P11D',v.p11d_value!=null?lsMoney(v.p11d_value):'')}${dv('CO2',v.co2_emissions??v.co2_gkm)}${v.ev_range?dv('EV range',v.ev_range):''}${dv('VIN',v.chassis_number)}
      ${typeof cxSummaryFields==='function'?cxSummaryFields(v):''}</div>
    <div class="detail-section-head">Who is involved</div><div class="detail-grid">${dv('Client',client)}${dv('Driver',driver)}${dv('Funder',accName(v.funder_id))}${dv('Dealer',accName(v.dealer_id))}</div>
    ${typeof cxMapHtml==='function'?cxMapHtml(v):''}
    <details class="vr2-more"${vr2More?' open':''} ontoggle="vr2More=this.open"><summary>Order details</summary><div class="detail-grid">${dv('Funder quote no',v.funders_quote_no)}${dv('Lex 900 number',v.lex_900_number)}${dv('Expected delivery',fmtUK(v.expected_delivery_date))}</div>
      ${v.order_id?`<div class="action-row"><button class="btn btn-edit" onclick="closeVehicleRecord();showView('orders',document.querySelector('[data-view=orders]'));setTimeout(()=>openEditOrder('${esc(v.order_id)}'),400)">Open the order</button></div>`:''}</details>`;
}
// Agreement tab: the old tab is drawn as it is; three figures are put in front and the full figures folded behind a link
function vr2Agreement(v,body){
  if(typeof agD==='undefined'||!agD.loaded||agD.id!==v.id||typeof agOn==='undefined'||!agOn)return;
  const head=body.querySelector(':scope > .detail-section-head');if(!head||!/terms/i.test(head.textContent))return;
  const t=vr2Today(),cur=agCur(agD.rows,t);if(!cur)return;
  const inside=[];for(let el=head.nextElementSibling;el&&!el.classList.contains('detail-section-head');el=el.nextElementSibling)inside.push(el);
  if(!inside.length)return;
  const det=document.createElement('details');det.className='vr2-more';det.open=vr2Figs;det.ontoggle=()=>{vr2Figs=det.open;};
  det.innerHTML='<summary>Show all the figures</summary>';
  head.parentNode.insertBefore(det,inside[0]);inside.forEach(el=>det.appendChild(el));
  const rent=agRent(cur),gone=cur.ended_on&&cur.ended_on<t,end=gone?cur.ended_on:cur.end_date,over=!gone&&end&&end<=t;
  const figs=document.createElement('div');figs.className='vr2-figs';
  figs.innerHTML=vr2Fig('Rental a month',rent!=null?lsMoney(rent):'—',[cur.term_months?cur.term_months+' months':'',lsProfile(cur.payment_profile)?'profile '+lsProfile(cur.payment_profile):''].filter(Boolean).join(' · '))
    +vr2Fig('Miles a year',cur.annual_mileage?Number(cur.annual_mileage).toLocaleString('en-GB'):'—',cur.excess_mileage_ppm!=null&&cur.excess_mileage_ppm!==''?Number(cur.excess_mileage_ppm)+'p a mile over':'')
    +vr2Fig(gone||over?'Ended':(cur.start_date&&cur.start_date>t?'Due to end':'Ends'),end?esc(fmtUK(end)):'—',gone?(cur.end_reason||''):(end?vr2Left(t,end).replace(/^./,c=>c.toUpperCase()):'No end date yet'),over);
  head.parentNode.insertBefore(figs,det);
}
function vr2Apply(){
  const m=document.getElementById('vehicle-record-modal');if(!m||typeof vrId==='undefined'||!vrId)return;
  const v=(allVehicles||[]).find(x=>x.id===vrId);if(!v)return;
  const lease=v.origin!=='hired';
  // the switch: admins only, in the header beside Close
  let sw=document.getElementById('vr2-switch');
  if(!sw&&vr2Can()){
    const close=m.querySelector('.modal-header .modal-close');
    if(close){sw=document.createElement('label');sw.id='vr2-switch';sw.className='vr2-switch no-ico';sw.title='Prototype: switch between the record as it is and the new look. Only on this computer.';
      sw.innerHTML='<input type="checkbox" id="vr2-toggle" onchange="vr2Set(this.checked)"><span class="vr2-sw"></span><span>New look</span>';close.parentNode.insertBefore(sw,close);}
  }
  if(sw){sw.style.display=vr2Can()&&lease?'':'none';const cb=sw.querySelector('input');if(cb)cb.checked=vr2On();}
  const on=vr2On()&&lease;
  m.classList.toggle('vr2',on);
  if(!on)return;
  const st=vehicleStage(v);
  document.getElementById('vr-stagebar').innerHTML=vr2StageHtml(v,st);
  const body=document.getElementById('vr-body');
  if(vrTab==='summary'){body.innerHTML=vr2Summary(v,st);if(typeof cxMapMount==='function')cxMapMount();}
  else if(vrTab==='financials')vr2Agreement(v,body);
}
if(typeof renderVehicleRecord==='function'){
  const vr2Render0=renderVehicleRecord;
  renderVehicleRecord=function(){
    const r=vr2Render0.apply(this,arguments);
    try{vr2Apply();}catch(e){try{document.getElementById('vehicle-record-modal').classList.remove('vr2');}catch(_){}console.warn('new look not drawn',e);}
    return r;
  };
}
