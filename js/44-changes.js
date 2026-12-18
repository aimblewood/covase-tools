// ─── CHANGES: who changed what, and when (phase-change-log.sql, Foundations part 5, 18 Dec 2026) ───
// One shared window, opened from the Changes button that sits beside Documents on a lease vehicle, an account,
// a contact and an order, and (phase-change-log-quotes-pos.sql, the same day) in the row of buttons under each
// quote in an order's window and each purchase order on a vehicle record: chOpen(kind, id, title).
// It only READS covase_audit (members can read it; nobody can
// write, change or empty it from a login). The database writes one line per change:
//   how 'direct'      the person changed this record themselves
//       'follow_on'   the database changed it because the person changed something else (agreement, driver history)
//       'on_the_day'  a change dated ahead came into effect; signed Orbis, nobody pressed anything
// Short-hire cars are not logged (their row only echoes the booking), so they have no Changes button.
// A new record type needs: its trigger (see the SQL file), an entry in CH_KINDS and CH_F, and a button.
const CH_SINCE='2026-12-18';   // the day the log was switched on for these records; nothing earlier was kept
const CH_MAX=300;
const CH_KINDS={
  vehicle:{table:'covase_vehicles',noun:'vehicle'},
  account:{table:'covase_accounts',noun:'account'},
  contact:{table:'covase_contacts',noun:'contact'},
  order:{table:'covase_orders',noun:'order'},
  quote:{table:'covase_quotes',noun:'quote'},
  po:{table:'covase_purchase_orders',noun:'purchase order',added:'Raised this purchase order.'}
};
// field → the name it has on its form. The order here is the order a change is read out in.
const CH_ADDR={address_line1:'Address line 1',address_line2:'Address line 2',address_line3:'Address line 3',town:'Town',county:'County',postcode:'Postcode',country:'Country',address:'Old address'};
const CH_F={
  vehicle:{reg:'Registration',registration:'Registration',name:'Name / label',description:'Description / notes line',status:'Status',lease_stage:'Stage',stage_checklist:'Checklist',
    account_id:'Client account',driver_id:'Driver',funder_id:'Funder',dealer_id:'Supplying dealer',
    funders_quote_no:'Funder\'s quote no.',covase_po_number:'Covase PO number',legacy_po_number:'Legacy PO number',lex_900_number:'Lex 900 number',source:'Source',origin:'Kind of vehicle',hire_supplier:'Hire supplier',
    vehicle_type:'Vehicle type',body_style:'Body style',num_doors:'No. of doors',manufacturer:'Manufacturer',make:'Make',model:'Model',derivative:'Derivative',engine_size:'Engine size',engine_cc:'Engine CC',
    fuel_type:'Fuel type',transmission:'Transmission',ev_range:'EV range (miles)',exterior_colour:'Exterior colour',colour:'Colour',interior_trim:'Interior trim',chassis_number:'VIN (chassis number)',key_number:'Key number',
    p11d_value:'P11D value',co2_emissions:'CO₂ (g/km)',co2_gkm:'CO₂ (g/km)',bik_band:'BIK band',fuel_consumption:'Fuel consumption (mpg)',mot_held:'MOT held?',standard_items:'Standard items',optional_extras:'Optional extras',
    term_months:'Term (months)',annual_mileage:'Annual mileage',contract_mileage:'Contract mileage',payment_profile:'Payment profile',vat_type:'VAT type',funding_method:'Funding method',contract_type:'Contract type',
    finance_rental:'Finance rental',service_rental:'Service rental',monthly_rental:'Monthly rental',excess_mileage_ppm:'Excess mileage (ppm)',excess_mileage_rate:'Excess mileage rate',otr:'OTR',
    initial_payment:'Initial payment',final_payment:'Final payment',driver_contribution:'Driver contribution',commissions:'Commissions',setup_fee:'Set up fee',management_fee:'Management fee',other_revenue:'Other revenue',costs:'Costs',
    order_received_date:'Order received',proposal_sent_date:'Proposal sent',order_to_dealer_date:'Order to dealer',order_confirmed_date:'Order confirmed',build_date_confirmed:'Build confirmed',
    expected_delivery_date:'Expected delivery',delivery_date:'Delivery date',registration_date:'Date of registration',date_of_registration:'Date of registration',contracts_sent_date:'Contracts sent',contracts_signed_date:'Contracts signed',
    sent_for_payment_date:'Sent for payment',paid_out_date:'Paid out',lease_start_date:'Lease start',lease_end_date:'Lease end',renewal_date:'Renewal date',de_hire_date:'De-hire date',
    mot_1_due:'1st MOT due',mot_2_due:'2nd MOT due',mot_expiry:'MOT expiry',driver_card_sent_date:'Driver card & VRF sent',driver_card_received_date:'Driver card & VRF received',
    connected_car:'Connected car',order_id:'Order',quote_id:'Quote',schedule_ref:'Schedule reference',mha_ref:'MHA reference',agreement_ref:'Agreement reference',notes:'Notes',dynamics_id:'Dynamics ID'},
  account:{company_name:'Company name',type:'Account type',status:'Status',mha:'MHA reference',contact_name:'Contact name',contact_email:'Email',contact_phone:'Phone',phone:'Phone',account_manager:'Account manager',
    ...CH_ADDR,website:'Website',company_number:'Company number',vat_number:'VAT number',ordering_route:'How they take vehicle orders',payment_method:'Payment method',payment_terms:'Payment terms',
    booking_email:'Booking request email',colour:'Calendar colour',billing:'Billing set-up',notes:'Notes',dynamics_id:'Dynamics ID'},
  contact:{first_name:'First name',last_name:'Surname',preferred_name:'Preferred name',account_id:'Account',employee_number:'Employee number',email:'Email',mobile:'Mobile',phone:'Phone',
    ...CH_ADDR,address_type:'Address type',contact_type:'Contact type',employee_status:'Employee status',status:'Status',job_description:'Job description',job_title:'Job title',driver_grade:'Driver grade',
    driving_licence_no:'Driving licence number',licence_expiry:'Licence expiry',licence_check_date:'Licence check date',is_driver:'Driver?',is_primary_contact:'Primary contact?',is_fleet_contact:'Fleet contact?',is_billing_contact:'Billing contact?',
    notes:'Notes',dynamics_id:'Dynamics ID'},
  order:{order_ref:'Order number',title:'Title',stage:'Stage',lost_reason:'Reason lost',account_id:'Client account',driver_contact_id:'Driver',contact_id:'Contact',source:'Source',territory:'Territory',owner:'Owner',
    expected_delivery_date:'Expected delivery',decision_timeframe:'Decision timeframe',funder_account_id:'Funder',dealer_account_id:'Supplying dealer',chosen_quote_id:'Chosen quote',vehicle_id:'Vehicle',won_at:'Won',lost_at:'Lost',notes:'Notes'},
  // a quote's boxes are named as on the quote form (without the £); a purchase order has no form, so its names follow the printed PO
  quote:{quote_no:'Quote number',status:'Status',quote_date:'Quote date',order_id:'Order',
    vehicle_type:'Vehicle type',manufacturer:'Manufacturer',model:'Model',derivative:'Derivative',engine_size:'Engine size',engine_cc:'Engine CC',fuel_type:'Fuel type',transmission:'Transmission',body_style:'Body style',num_doors:'Doors',
    exterior_colour:'Exterior colour',interior_trim:'Interior trim',co2_emissions:'CO2 g/km',p11d_value:'P11D value',otr:'OTR',ev_range:'EV range (miles)',fuel_consumption:'Fuel consumption',
    funder_account_id:'Funder',funders_quote_no:'Funder quote no',funding_method:'Funding method',contract_type:'Contract type',term_months:'Term (months)',annual_mileage:'Annual mileage',payment_profile:'Payment profile',
    excess_mileage_ppm:'Excess mileage (£ a mile)',vat_type:'VAT',finance_rental:'Finance rental',service_rental:'Service rental',commissions:'Commission',setup_fee:'Set-up fee',management_fee:'Management fee (a month)',
    other_revenue:'Other revenue',costs:'Costs',standard_items:'Standard items',optional_extras:'Optional extras',notes:'Notes',reader_notes:'Worksheet reader\'s notes',source_document_id:'Worksheet PDF'},
  po:{po_number:'PO number',status:'Status',po_date:'PO date',vehicle_id:'Vehicle',order_id:'Order',dealer_account_id:'Dealer',funder_account_id:'Funder',dealer_quote_ref:'Dealer\'s quote reference',dealer_quote_date:'Dealer\'s quote date',
    vehicle_description:'Vehicle details',extras:'Colour and extras',otr:'Total OTR',registration_address:'Registration address',invoice_address:'Invoice address',delivery_contact:'Delivery contact',delivery_phone:'Delivery phone',
    delivery_address:'Delivery address',required_not_before:'Required no sooner than',sent_at:'Sent',confirmed_at:'Dealer confirmed',notes:'Notes'}
};
const CH_SKIP=['id','created_at','updated_at','updated_by','is_test','stage_changed_at','connected_info','worksheet_values'];
const CH_MONEY=['finance_rental','service_rental','monthly_rental','otr','initial_payment','final_payment','driver_contribution','commissions','setup_fee','management_fee','other_revenue','costs','p11d_value'];
const CH_NUM=['annual_mileage','contract_mileage','ev_range','engine_cc'];
const CH_ACC=['account_id','funder_id','dealer_id','funder_account_id','dealer_account_id'];
const CH_CON=['driver_id','contact_id','driver_contact_id'];
// what the agreement keeps in step on the vehicle: a follow-on line made only of these came through the agreement
const CH_LEASE=['funder_id','funders_quote_no','funding_method','contract_type','term_months','annual_mileage','contract_mileage','payment_profile','vat_type','finance_rental','service_rental','excess_mileage_ppm',
  'initial_payment','final_payment','driver_contribution','commissions','setup_fee','management_fee','other_revenue','costs','renewal_date','lease_start_date','lease_end_date'];
const CH_BILL={invoice_name:'invoice name',invoice_address:'invoice address',invoice_email:'invoice email',po_number:'purchase order',licence_po:'licence check PO',pos:'purchase orders',hire_mode:'how short hires are invoiced',
  hire_period:'which hire days are billed',summary_sheet:'summary sheet',bill_from:'bill from date',mgmt_fee:'management fee',setup_fee:'set-up fee',file_name:'name used in file names',gocardless:'Direct Debit mandate'};
const CH_ORIGIN={supplied:'Leased',adopted:'Adopted',hired:'Short hire'};
let chCtx=null,chRows=null,chErr='';

if(typeof lsInjectModal==='function')lsInjectModal('ch-modal',`
  <div class="modal-header"><div><div class="modal-title" id="ch-title">Changes</div><div id="ch-sub" style="font-size:12px;color:var(--n500);margin-top:2px"></div></div><button class="modal-close" onclick="chClose()">✕</button></div>
  <div class="modal-body" id="ch-body"></div>
  <div class="modal-footer"><button class="btn-primary-modal" onclick="chClose()">Close</button></div>`);

function chLondon(ts){return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ts));}
function chTime(ts){try{return new Date(ts).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'});}catch(e){return '';}}
function chDay(iso){
  const t=chLondon(Date.now()),y=chLondon(Date.now()-864e5);
  return iso===t?'Today':iso===y?'Yesterday':fmtUK(iso);
}
function chTidy(k){const s=String(k).replace(/_id$/,'').replace(/_/g,' ');return s.charAt(0).toUpperCase()+s.slice(1);}
function chWords(v){const s=String(v).replace(/[_-]+/g,' ');return s.charAt(0).toUpperCase()+s.slice(1);}
function chClip(s){s=String(s).replace(/\s+/g,' ').trim();return s.length>90?s.slice(0,88)+'…':s;}
function chActor(r){const a=String(r.actor||'').trim();return a==='Direct database change'?'Changed in the database':(a||'Not recorded');}
// a value as staff would read it; null = nothing there
function chVal(kind,k,v){
  if(v===null||v===undefined||v==='')return null;
  if(typeof v==='boolean')return v?'Yes':'No';
  if(['won_at','lost_at','sent_at','confirmed_at'].includes(k))return fmtUK(chLondon(v))+' '+chTime(v);
  if(/_date$|_due$/.test(k)||['mot_expiry','build_date_confirmed','date_of_registration','licence_expiry','required_not_before'].includes(k))return fmtUK(String(v).slice(0,10));
  if(CH_MONEY.includes(k)&&!isNaN(Number(v))){const n=Number(v);return (n<0?'-':'')+'£'+Math.abs(n).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});}
  if(CH_NUM.includes(k)&&!isNaN(Number(v)))return Number(v).toLocaleString('en-GB');
  if(CH_ACC.includes(k)){const a=(allAccounts||[]).find(x=>x.id===v);return a?a.company_name:'an account no longer on the system';}
  if(CH_CON.includes(k)){const c=(allContacts||[]).find(x=>x.id===v);return c?(((c.first_name||'')+' '+(c.last_name||'')).trim()||contactDisplayName(c)):'a person no longer on the system';}
  if(k==='vehicle_id'){const x=(allVehicles||[]).find(y=>y.id===v);return x?(vehicleRegOf(x)||x.name||'a vehicle on order'):'a vehicle no longer on the system';}
  if(k==='order_id'){const o=(typeof allOrders!=='undefined'&&allOrders||[]).find(y=>y.id===v);return o?o.order_ref:'an order';}
  if(k==='quote_id'||k==='chosen_quote_id'){const q=(typeof allQuotes!=='undefined'&&allQuotes||[]).find(y=>y.id===v);return q&&q.quote_no?q.quote_no:'a quote';}
  if(k==='source_document_id')return 'a file on the order';
  if(k==='lease_stage'){const s=(typeof LEASE_STAGES!=='undefined'?LEASE_STAGES:[]).find(x=>x[0]===v);return s?s[1]:chWords(v);}
  if(k==='stage'&&kind==='order'){const s=(typeof ORDER_STAGES!=='undefined'?ORDER_STAGES:[]).find(x=>x[0]===v);return s?s[1]:chWords(v);}
  if(k==='origin')return CH_ORIGIN[v]||chWords(v);
  if(['status','type','contact_type','employee_status','address_type','ordering_route','payment_method'].includes(k))return chWords(v);
  if(k==='registration'&&/^TBC\b/i.test(String(v)))return null;   // the stand-in a car on order carries until it has a plate
  return chClip(v);
}
function chBilling(o,n){
  o=o&&typeof o==='object'?o:{};n=n&&typeof n==='object'?n:{};
  const ks=[...new Set(Object.keys(o).concat(Object.keys(n)))].filter(k=>JSON.stringify(o[k]??null)!==JSON.stringify(n[k]??null));
  return ks.length?ks.map(k=>CH_BILL[k]||chTidy(k).toLowerCase()).join(', '):'updated';
}
function chFieldHtml(kind,k,o,n){
  const lab=esc((CH_F[kind]||{})[k]||chTidy(k));
  if(k==='billing')return `<span class="chg-lab">${lab}:</span> ${esc(chBilling(o,n))}`;
  if((o&&typeof o==='object')||(n&&typeof n==='object'))return `<span class="chg-lab">${lab}:</span> updated`;
  const a=chVal(kind,k,o),b=chVal(kind,k,n),bl='<span class="chg-blank">blank</span>';
  return `<span class="chg-lab">${lab}:</span> ${a===null?bl:`<span class="chg-old">${esc(a)}</span>`} <span class="chg-to">→</span> ${b===null?bl:`<strong>${esc(b)}</strong>`}`;
}
// the fields of one line that are worth reading out, in form order
function chKeys(kind,r){
  const d=r.diff||{},order=Object.keys(CH_F[kind]||{});
  let ks=Object.keys(d).filter(k=>!CH_SKIP.includes(k));
  if(ks.includes('reg')&&ks.includes('registration'))ks=ks.filter(k=>k!=='registration');
  // the agreement's end is kept in two boxes; when both moved together, read it out once
  if(ks.includes('renewal_date')&&ks.includes('lease_end_date')&&JSON.stringify(d.renewal_date)===JSON.stringify(d.lease_end_date))ks=ks.filter(k=>k!=='lease_end_date');
  // a purchase order marked sent or confirmed is stamped with the time as well; the line's own time already says it
  const st=(d.status||{}).new;
  if(st==='sent')ks=ks.filter(k=>k!=='sent_at');
  if(st==='confirmed')ks=ks.filter(k=>k!=='confirmed_at');
  // a tick box that went from never-set to No is not a change anyone made
  ks=ks.filter(k=>{const o=d[k]||{};if((o.old&&typeof o.old==='object')||(o.new&&typeof o.new==='object'))return true;if((o.old===false||o.old==null)&&(o.new===false||o.new==null))return false;return chVal(kind,k,o.old)!==chVal(kind,k,o.new);});
  const at=k=>{const i=order.indexOf(k);return i<0?999:i;};
  return ks.sort((a,b)=>at(a)-at(b));
}
function chHowTag(kind,r,ks){
  if(r.how==='on_the_day')return 'a change dated ahead came into effect';
  if(r.how!=='follow_on')return '';
  if(kind==='vehicle'&&ks.length&&ks.every(k=>k==='driver_id'))return 'through the driver history';
  if(kind==='vehicle'&&ks.length&&ks.every(k=>CH_LEASE.includes(k)))return 'through the agreement';
  return 'kept in step with another change';
}
function chEntryHtml(kind,r){
  const noun=CH_KINDS[kind].noun,ks=r.action==='update'?chKeys(kind,r):[];
  if(r.action==='update'&&!ks.length)return '';
  const tag=chHowTag(kind,r,ks);
  const what=r.action==='insert'?`<div class="chg-f">${esc(CH_KINDS[kind].added||('Added this '+noun+'.'))}</div>`
    :r.action==='delete'?`<div class="chg-f">Removed this ${noun}.</div>`
    :ks.map(k=>`<div class="chg-f">${chFieldHtml(kind,k,r.diff[k].old,r.diff[k].new)}</div>`).join('');
  return `<div class="chg-row${r.how&&r.how!=='direct'?' chg-soft':''}"><div class="chg-time">${esc(chTime(r.changed_at))}</div>
    <div class="chg-main"><div class="chg-who">${esc(chActor(r))}${tag?` <span class="chg-tag">${esc(tag)}</span>`:''}</div>${what}</div></div>`;
}
function chDraw(){
  const el=document.getElementById('ch-body');if(!el||!chCtx)return;
  const kind=chCtx.kind,noun=CH_KINDS[kind].noun,since=fmtUK(CH_SINCE);
  if(chErr){el.innerHTML=`<div class="notes-box">The change log could not be read just now. ${esc(chErr)}</div>`;return;}
  if(!chRows){el.innerHTML='<div class="loading">Loading the changes…</div>';return;}
  const shown=chRows.map(r=>({r,html:chEntryHtml(kind,r)})).filter(x=>x.html);
  const foot=`<div class="chg-foot">Orbis has kept a log of this ${noun} since ${since}. Changes before then were not recorded.${kind==='vehicle'?' The lease terms and the drivers also keep their own history, entry by entry, on the Agreement and Driver history tabs.':''}${chRows.length>=CH_MAX?` Showing the latest ${CH_MAX} lines.`:''}</div>`;
  if(!shown.length){el.innerHTML=`<div class="chg-now">Nothing has changed on this ${noun} since the log began on ${since}.</div>${foot}`;return;}
  const last=shown[0].r,n=shown.length;
  const head=`<div class="chg-now">Last changed by <strong>${esc(chActor(last))}</strong> on ${esc(fmtUK(chLondon(last.changed_at)))} at ${esc(chTime(last.changed_at))}. ${n===1?'One change':n+' changes'} logged since ${since}.</div>`;
  let day='',out='';
  shown.forEach(x=>{const d=chLondon(x.r.changed_at);if(d!==day){day=d;out+=`<div class="chg-day">${esc(chDay(d))}</div>`;}out+=x.html;});
  el.innerHTML=head+`<div class="chg-list">${out}</div>`+foot;
}
async function chOpen(kind,id,title){
  if(!CH_KINDS[kind]||!id)return;
  chCtx={kind,id};chRows=null;chErr='';
  document.getElementById('ch-title').textContent='Changes'+(title?' — '+String(title).trim():'');
  document.getElementById('ch-sub').textContent='Who changed what, and when';
  document.getElementById('ch-modal').classList.add('open');chDraw();
  const mine=chCtx;
  try{
    if(typeof lsEnsureCrm==='function')await lsEnsureCrm();
    const rows=await sbReq(`covase_audit?table_name=eq.${CH_KINDS[kind].table}&record_id=eq.${encodeURIComponent(id)}&select=id,action,changed_at,actor,diff,how&order=id.desc&limit=${CH_MAX}`);
    if(chCtx!==mine)return;
    chRows=rows||[];
  }catch(e){
    if(chCtx!==mine)return;
    chErr=typeof dhErr==='function'?dhErr(e):String((e&&e.message)||e||'');
  }
  chDraw();
}
function chClose(){document.getElementById('ch-modal').classList.remove('open');chCtx=null;chRows=null;}
// a quote (in an order's window) and a purchase order (on a vehicle record): the window is titled with its number
function chOpenQuote(id){const q=(typeof allQuotes!=='undefined'&&allQuotes||[]).find(x=>x.id===id);return chOpen('quote',id,q?q.quote_no:'');}
function chOpenPo(id){const p=(typeof vrData!=='undefined'&&vrData&&vrData.pos||[]).find(x=>x.id===id);return chOpen('po',id,p?p.po_number:'');}

// the vehicle record's Changes button is not offered for a short-hire car (nothing is logged for those)
if(typeof renderVehicleRecord==='function'){
  const chRender0=renderVehicleRecord;
  renderVehicleRecord=function(){
    chRender0.apply(this,arguments);
    const b=document.getElementById('vr-changes-btn'),v=(allVehicles||[]).find(x=>x.id===vrId);
    if(b)b.style.display=v&&v.origin==='hired'?'none':'';
  };
}
