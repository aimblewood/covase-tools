// ══ Agreements (Simon, 16–17 Dec 2026: Foundations, part 4) ══
// A car's lease terms are a record of their own: one agreement for each set of terms the car has run on, in a chain.
//   Extend  = a new agreement that follows the last one when it runs out.
//   Amend   = the same agreement re-written from a date, for a change the funder agreed part-way through.
//   Correct = putting right something that was entered wrongly.
// Nothing is overwritten: the old terms stay in the chain with their dates, a correction is kept in the change log, and
// a wrong extension or amend is removed, not deleted. The database keeps those rules, and keeps the vehicle's own lease
// boxes in step with the agreement in force (phase-agreements.sql); this file is the screens.
// Until that SQL is applied, the tab shows the figures from the vehicle, exactly as the old Financials tab did.

let agOn=null,agOnAt=0;                               // is the database side there?  null = not asked yet
let agD={id:null,rows:[],removed:[],loaded:false},agSeq=0;   // the open car's agreements
let agLog={},agLogKey='',agLogBusy='';                // change-log rows for them, by agreement id
let agOpenId=null,agShowRemoved=false;
let agF=null;                                         // the open form {mode,id,vid,from}
let agCaught=0;

const AG_KIND={new:'Original agreement',adopted:'Adopted agreement',extension:'Extension',amend:'Amend'};
const AG_FIELD={account_id:'Client',funder_id:'Funder',funder_ref:'Funder reference',funding_method:'Funding method',contract_type:'Contract type',
  term_months:'Term (months)',annual_mileage:'Miles a year',contract_mileage:'Contract mileage',payment_profile:'Payment profile',vat_type:'VAT type',
  finance_rental:'Finance rental',service_rental:'Service rental',excess_mileage_ppm:'Excess mileage',initial_payment:'Initial payment',
  final_payment:'Final payment',driver_contribution:'Driver contribution',commissions:'Commission',setup_fee:'Set-up fee',management_fee:'Management fee',
  other_revenue:'Other revenue',costs:'Costs',start_date:'From',end_date:'Due to end',ended_on:'Last day',end_reason:'Why it ended',notes:'Notes',
  removed_at:'Removed',removed_reason:'Why it was removed'};
const AG_MONEY=['finance_rental','service_rental','initial_payment','final_payment','driver_contribution','commissions','setup_fee','management_fee','other_revenue','costs'];
const AG_AUTO=['ended_on','end_reason','removed_at','removed_reason'];   // set by Extend / Amend / Remove themselves: not a correction
// form box → [column, kind of value]
const AG_IN={'ag-term':['term_months','int'],'ag-end':['end_date','date'],'ag-miles':['annual_mileage','int'],'ag-cmiles':['contract_mileage','int'],
  'ag-profile':['payment_profile','profile'],'ag-vat':['vat_type','text'],'ag-funder':['funder_id','text'],'ag-fref':['funder_ref','text'],
  'ag-method':['funding_method','text'],'ag-ctype':['contract_type','text'],'ag-fin':['finance_rental','num'],'ag-svc':['service_rental','num'],
  'ag-xs':['excess_mileage_ppm','num'],'ag-init':['initial_payment','num'],'ag-final':['final_payment','num'],'ag-drv':['driver_contribution','num'],
  'ag-comm':['commissions','num'],'ag-setup':['setup_fee','num'],'ag-mgmt':['management_fee','num'],'ag-other':['other_revenue','num'],'ag-costs':['costs','num']};

function agErr(e){let m=String((e&&e.message)||e||'');try{const j=JSON.parse(m);m=j.message||j.msg||j.error||m;}catch(_){}return m;}
function agToday(){try{return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}catch(e){return new Date().toISOString().slice(0,10);}}
function agGap(a,b){return Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/864e5);}   // days from a to b
// a date plus whole months, the way the database counts them (31 January + 1 month = the last day of February)
function agAddMonths(iso,n){const p=String(iso).split('-').map(Number);const d=new Date(Date.UTC(p[0],p[1]-1+n,1));const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(p[2],last));return d.toISOString().slice(0,10);}
function agWhen(ts){try{const d=new Date(ts);return fmtUK(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(d))+' '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'});}catch(e){return '';}}
async function agProbe(){
  if(agOn)return true;
  if(agOn===false&&Date.now()-agOnAt<60000)return false;
  try{await sbReq('covase_agreements?select=id&limit=1');agOn=true;}catch(e){agOn=false;}
  agOnAt=Date.now();return agOn;
}
async function agFetch(vid){
  const seq=++agSeq;
  if(agD.id!==vid)agD={id:vid,rows:[],removed:[],loaded:false};
  let rows=null;
  try{if(await agProbe())rows=await sbReq(`covase_agreements?vehicle_id=eq.${encodeURIComponent(vid)}&order=start_date.asc.nullslast,created_at.asc&limit=200`);}catch(e){}
  if(seq!==agSeq||agD.id!==vid)return;
  if(rows){agD.rows=rows.filter(a=>!a.removed_at);agD.removed=rows.filter(a=>a.removed_at);}
  agD.loaded=true;
}

// ── reading the chain ──
// The agreement in force, picked the way the database picks it: the one covering today, else the next to start, else the last.
function agCur(rows,t){
  const rk=a=>a.ended_on&&a.ended_on<t?2:(a.start_date&&a.start_date<=t?0:1);
  const by=k=>rows.filter(a=>rk(a)===k);
  return by(0).sort((a,b)=>String(b.start_date).localeCompare(String(a.start_date)))[0]
    ||by(1).sort((a,b)=>String(a.start_date||'9999').localeCompare(String(b.start_date||'9999')))[0]
    ||by(2).sort((a,b)=>String(b.start_date).localeCompare(String(a.start_date)))[0]||null;
}
// the day an agreement's terms count from: an amend re-writes an agreement that began earlier
function agFrom(a,rows){let p=a,n=0;while(p&&p.kind==='amend'&&p.follows_id&&n++<50){const q=rows.find(x=>x.id===p.follows_id);if(!q)break;p=q;}return (p&&p.start_date)||a.start_date;}
function agWhat(a){return (a.funding_method||'Lease')+(a.contract_type?' ('+a.contract_type+')':'');}
function agRent(a){return a.finance_rental==null&&a.service_rental==null?null:lsRound(lsNum(a.finance_rental)+lsNum(a.service_rental));}
function agMoneyLine(a){const r=agRent(a);return [r!=null?lsMoney(r)+' a month':'',a.annual_mileage?Number(a.annual_mileage).toLocaleString('en-GB')+' miles a year':''].filter(Boolean).join(' · ');}
function agLeft(t,end){const d=agGap(t,end);if(d<=0)return '';if(d<=60)return d+(d===1?' day':' days')+' to run';return Math.round(d/30.44)+' months to run';}
// A car that has been extended: the mileage tab measures the whole time on fleet, every agreement's allowance added up.
// (An amend speaks for the agreement it re-wrote, so only the last line of each agreement is counted.)
function agWhole(v){
  if(!v||agD.id!==v.id||!agD.loaded||agD.rows.length<2)return v;
  const rows=agD.rows.slice().sort((a,b)=>String(a.start_date||'9999').localeCompare(String(b.start_date||'9999')));
  const last=[];rows.forEach(a=>{if(a.kind==='amend'&&last.length)last[last.length-1]=a;else last.push(a);});
  if(last.length<2)return v;
  let months=0,miles=0;
  for(const a of last){const m=parseInt(a.term_months)||0,al=parseInt(a.contract_mileage)||Math.round((parseInt(a.annual_mileage)||0)*m/12);if(!m||!al)return v;months+=m;miles+=al;}
  return Object.assign({},v,{term_months:months,annual_mileage:null,contract_mileage:miles});
}

// ── the answer first: what the car is running on ──
function agNowHtml(v,rows,t){
  const box=(main,sub,btns,amber)=>`<div class="hc-now${amber?' ag-over':''}"><div class="hc-now-text">${main}${sub?`<div class="hc-now-sub">${sub}</div>`:''}</div>${btns?`<div class="ag-btns">${btns}</div>`:''}</div>`;
  const cur=agCur(rows,t);
  if(!cur)return box('<strong>No agreement yet.</strong>','It starts itself as soon as the car has lease terms: a funder, a term or a rental.',`<button class="btn btn-recharge" onclick="agEditTerms()">Add the terms</button>`);
  const next=rows.find(a=>a.id!==cur.id&&!a.ended_on&&a.start_date&&a.start_date>t);
  const funder=accName(cur.funder_id),from=agFrom(cur,rows),money=agMoneyLine(cur);
  const head=`<strong>${esc(agWhat(cur))}</strong>${funder?' with '+esc(funder):''}`;
  const span=`${cur.term_months?esc(cur.term_months)+' months, ':''}${esc(fmtUK(from))}${cur.end_date?' to '+esc(fmtUK(cur.end_date)):''}`;
  const fix=`<button class="btn btn-edit" onclick="agOpenForm('correct','${esc(cur.id)}')">Correct</button>`;
  if(!cur.start_date)return box(`${head}${cur.term_months?', '+esc(cur.term_months)+' months':''}. <strong>Not started yet.</strong>`,[money,'It starts on the day the car is delivered.'].filter(Boolean).join(' · '),fix);
  if(cur.start_date>t)return box(`${head}. Starts on ${esc(fmtUK(cur.start_date))}${cur.end_date?', due to end '+esc(fmtUK(cur.end_date)):''}.`,money,fix);
  if(cur.ended_on&&cur.ended_on<t)return box(`<strong>Ended</strong> on ${esc(fmtUK(cur.ended_on))}${cur.end_reason?': '+esc(String(cur.end_reason).toLowerCase()):''}.`,`${esc(agWhat(cur))}${funder?' with '+esc(funder):''}, ${span}.`);
  const kindNote=cur.kind==='extension'?'An extension of the agreement before it.':(cur.kind==='amend'?`Amended from ${esc(fmtUK(cur.start_date))}.`:'');
  if(next){
    const nm=agMoneyLine(next);
    const what=next.kind==='extension'?`extended${next.term_months?' by '+esc(next.term_months)+' months':''}${next.end_date?' to '+esc(fmtUK(next.end_date)):''}`:'amended terms';
    // an extension waiting to start has already fixed this one's last day (the day before it starts): say that day, as History does
    const upto=next.kind==='extension'&&cur.ended_on?`${cur.term_months?esc(cur.term_months)+' months, ':''}${esc(fmtUK(from))} to ${esc(fmtUK(cur.ended_on))}`:span;
    return box(`${head}: ${upto}.`,[kindNote,money?money+'.':'',`From ${esc(fmtUK(next.start_date))}: ${what}${nm?' at '+nm:''}. Open it below to correct or remove it.`].filter(Boolean).join(' '));
  }
  const over=cur.end_date&&cur.end_date<=t?agGap(cur.end_date,t):-1;
  const btn=(mode,label,main)=>`<button class="btn ${main?'btn-recharge':'btn-edit'}" onclick="agOpenForm('${mode}')">${label}</button>`;
  if(over>=0)return box(over===0?'<strong>Due to end today, and the car is still on fleet.</strong>':`<strong>Ended ${over.toLocaleString('en-GB')} day${over===1?'':'s'} ago and the car is still on fleet.</strong>`,
    `${esc(agWhat(cur))}${funder?' with '+esc(funder):''}, ${span}.${money?' '+money+'.':''} Extend it, or move the car to Off hire when it goes back.`,btn('extend','Extend',true)+btn('amend','Amend'),true);
  const left=cur.end_date?agLeft(t,cur.end_date):'',soon=cur.end_date&&agGap(t,cur.end_date)<=90;
  return box(`${head}: ${span}.${left?` <span class="ag-left">${esc(left.charAt(0).toUpperCase()+left.slice(1))}.</span>`:''}`,[kindNote,money?money+'.':''].filter(Boolean).join(' '),btn('extend','Extend',soon)+btn('amend','Amend'));
}
// the figures of one agreement (the same sums the old Financials tab showed, from the agreement instead of the vehicle)
function agFigs(a,v){
  const s=leaseSums(Object.assign({},a,{vehicle_type:v.vehicle_type}));
  return `<div class="financials-row">
    <div><span>Term / miles</span><strong>${esc(a.term_months||'—')}m · ${a.annual_mileage?Number(a.annual_mileage).toLocaleString('en-GB'):'—'} pa</strong></div><div><span>Profile</span><strong>${esc(lsProfile(a.payment_profile)||'—')}</strong></div>
    <div><span>Finance rental</span><strong>${lsMoney(a.finance_rental)}</strong></div><div><span>Service rental</span><strong>${lsMoney(a.service_rental)}</strong></div>
    <div><span>Total rental</span><strong>${lsMoney(s.total)}</strong></div><div><span>Effective rental</span><strong>${lsMoney(s.effective)}</strong></div></div>
    <div class="financials-row"><div><span>Commission</span><strong>${lsMoney(a.commissions)}</strong></div><div><span>Set-up fee</span><strong>${lsMoney(a.setup_fee)}</strong></div>
    <div><span>Mgmt fee</span><strong>${lsMoney(a.management_fee)}/m</strong></div><div><span>Mgmt fee profit</span><strong>${lsMoney(s.mgmtProfit)}</strong></div>
    <div><span>Other revenue − costs</span><strong>${lsMoney(lsNum(a.other_revenue)-lsNum(a.costs))}</strong></div><div><span>Total profit</span><strong class="${s.profit>0?'profit-pos':s.profit<0?'profit-neg':''}">${lsMoney(s.profit)}</strong></div></div>
    <div class="detail-grid ag-grid">${dv('Funder',accName(a.funder_id))}${dv('Funder reference',a.funder_ref)}${dv('Excess mileage',a.excess_mileage_ppm!=null&&a.excess_mileage_ppm!==''?Number(a.excess_mileage_ppm)+'p a mile':'')}
      ${dv('Initial payment',a.initial_payment!=null?lsMoney(a.initial_payment):'')}${dv('Final payment',a.final_payment!=null?lsMoney(a.final_payment):'')}${dv('Driver contribution',a.driver_contribution!=null?lsMoney(a.driver_contribution):'')}</div>`;
}

// ── who entered it, and what has been corrected since ──
function agVal(k,x){
  if(x==null||x==='')return 'blank';
  if(k==='funder_id'||k==='account_id')return accName(x)||'an account';
  if(k==='start_date'||k==='end_date'||k==='ended_on')return fmtUK(String(x).slice(0,10));
  if(k==='removed_at')return 'yes';
  if(AG_MONEY.includes(k))return lsMoney(x);
  if((k==='annual_mileage'||k==='contract_mileage')&&!isNaN(Number(x)))return Number(x).toLocaleString('en-GB');
  if(k==='excess_mileage_ppm')return Number(x)+'p a mile';
  return String(x);
}
function agEdits(id){return (agLog[id]||[]).filter(r=>r.action==='update'&&Object.keys(r.diff||{}).some(k=>AG_FIELD[k]&&!AG_AUTO.includes(k))).length;}
function agChangesHtml(a){
  const made=a.created_by==='From the vehicle record'?`Made from the vehicle record${a.created_at?' on '+esc(agWhen(a.created_at)):''}.`:`Entered${a.created_by?' by '+esc(a.created_by):''}${a.created_at?' on '+esc(agWhen(a.created_at)):''}.`;
  const lines=(agLog[a.id]||[]).filter(r=>r.action==='update').map(r=>{
    const d=r.diff||{},keys=Object.keys(d).filter(k=>AG_FIELD[k]),who=`<span class="dh-when">${esc(agWhen(r.changed_at))}</span> ${esc(r.actor||'')}`;
    if(!keys.length)return '';
    // the lines Extend, Amend, Remove and a de-hire write themselves, said as what happened
    if(keys.every(k=>AG_AUTO.includes(k))){
      if(d.removed_at&&d.removed_at.new)return `<div>${who} removed it${d.removed_reason&&d.removed_reason.new?': '+esc(d.removed_reason.new):''}</div>`;
      if(d.ended_on&&d.ended_on.new)return `<div>${who} ended it on <strong>${esc(agVal('ended_on',d.ended_on.new))}</strong>${d.end_reason&&d.end_reason.new?': '+esc(String(d.end_reason.new).toLowerCase()):''}</div>`;
      if(d.ended_on&&!d.ended_on.new)return `<div>${who} set it running again</div>`;
    }
    return `<div>${who} changed ${keys.map(k=>`${esc(AG_FIELD[k])}: ${esc(agVal(k,d[k].old))} → <strong>${esc(agVal(k,d[k].new))}</strong>`).join('; ')}</div>`;
  }).filter(Boolean);
  return lines.length?`<div class="dh-made">${made}</div><div class="dh-changes">${lines.join('')}</div>`:`<div class="dh-made">${made} Not changed since.</div>`;
}
async function agLoadLog(key,ids){
  if(agLogBusy===key)return;agLogBusy=key;
  try{
    const rows=ids.length?await sbReq(`covase_audit?table_name=eq.covase_agreements&record_id=in.(${ids.map(i=>'"'+i+'"').join(',')})&select=record_id,action,changed_at,actor,diff&order=changed_at.asc&limit=1000`):[];
    const m={};rows.forEach(r=>{(m[r.record_id]=m[r.record_id]||[]).push(r);});agLog=m;
  }catch(e){agLog={};}
  agLogKey=key;agLogBusy='';
  if(vrId&&vrTab==='financials')renderVehicleRecord();
}

// ── the tab ──
const agOld=VR_RENDER.financials;   // the figures straight from the vehicle: what shows until the database side is there
function agTab(v){
  if(agD.id!==v.id||!agD.loaded){
    if(agD.id!==v.id)agFetch(v.id).then(()=>{if(vrId===v.id&&vrTab==='financials')renderVehicleRecord();});
    return '<div class="empty-sub" style="padding:10px 0">Loading the agreement…</div>';
  }
  if(!agOn)return agOld(v)+'<div class="notes-box">Extending and amending an agreement is being switched on. Until then these are the figures on the vehicle.</div>';
  const t=agToday(),rows=agD.rows,removed=agD.removed,cur=agCur(rows,t);
  const key=v.id+'|'+rows.concat(removed).map(a=>a.id+':'+(a.updated_at||'')).join(',');
  if(key!==agLogKey)agLoadLog(key,rows.concat(removed).map(a=>a.id));
  const line=a=>{
    const open=agOpenId===a.id,n=agEdits(a.id),planned=a.start_date&&a.start_date>t,force=cur&&cur.id===a.id&&a.start_date&&a.start_date<=t&&!(a.ended_on&&a.ended_on<t);
    const rent=agRent(a),tail=(a.kind==='extension'||a.kind==='amend')&&!rows.some(x=>x.follows_id===a.id);
    return `<tr class="dh-row${open?' open':''}" onclick="agOpenId=agOpenId==='${esc(a.id)}'?null:'${esc(a.id)}';renderVehicleRecord()">
      <td>${esc(AG_KIND[a.kind]||a.kind||'Agreement')}${force?' <span class="dh-tag ag-tag-run">In force</span>':''}${planned?' <span class="dh-tag">Planned</span>':''}${!a.start_date?' <span class="dh-tag">Not started</span>':''}${n?' <span class="dh-tag dh-tag-ch" title="Open to see what changed">Changed</span>':''}</td>
      <td>${a.start_date?esc(fmtUK(a.start_date)):'—'}</td>
      <td>${a.ended_on?esc(fmtUK(a.ended_on)):(a.end_date?esc(fmtUK(a.end_date)):'—')}${a.ended_on&&a.end_reason?`<div class="dh-sub">${esc(a.end_reason)}</div>`:''}</td>
      <td>${a.term_months?esc(a.term_months)+'m':'—'}</td><td>${rent!=null?lsMoney(rent):'—'}</td><td>${a.annual_mileage?Number(a.annual_mileage).toLocaleString('en-GB'):'—'}</td></tr>
      ${open?`<tr class="dh-detail"><td colspan="6">${agChangesHtml(a)}${a.notes?`<div class="dh-notes">${esc(a.notes)}</div>`:''}
        ${cur&&cur.id===a.id?'':`<div class="ag-detail-figs">${agFigs(a,v)}</div>`}
        <div class="action-row" style="margin:8px 0 2px"><button class="btn btn-edit" onclick="event.stopPropagation();agOpenForm('correct','${esc(a.id)}')">Correct this agreement</button>${tail?`<button class="btn btn-danger" onclick="event.stopPropagation();agOpenForm('remove','${esc(a.id)}')">Remove this ${a.kind==='extension'?'extension':'amend'}</button>`:''}</div></td></tr>`:''}`;
  };
  const newest=rows.slice().sort((a,b)=>String(b.start_date||'9999').localeCompare(String(a.start_date||'9999'))||String(b.created_at||'').localeCompare(String(a.created_at||'')));
  return agNowHtml(v,rows,t)
    +(cur?`<div class="detail-section-head">${cur.ended_on&&cur.ended_on<t?'The last terms':(cur.start_date&&cur.start_date<=t?'The terms in force':'The terms agreed')}</div>${agFigs(cur,v)}`:'')
    +(rows.length?`<div class="detail-section-head">History</div>
      <table class="ls-table dh-table ag-table"><tr><th>Agreement</th><th>From</th><th>To</th><th>Term</th><th>Rental a month</th><th>Miles a year</th></tr>${newest.map(line).join('')}</table>`:'')
    +(removed.length?`<div class="dh-removed"><a href="#" onclick="agShowRemoved=!agShowRemoved;renderVehicleRecord();return false">${agShowRemoved?'Hide':'Show'} ${removed.length} removed</a>
      ${agShowRemoved?`<table class="ls-table" style="margin-top:6px"><tr><th>Agreement</th><th>From</th><th>Removed</th><th>Why</th></tr>${removed.map(a=>`<tr><td>${esc(AG_KIND[a.kind]||a.kind||'')}</td><td>${a.start_date?esc(fmtUK(a.start_date)):'—'}</td><td>${esc(agWhen(a.removed_at))}${a.removed_by?' by '+esc(a.removed_by):''}</td><td>${esc(a.removed_reason||'')}</td></tr>`).join('')}</table>`:''}</div>`:'')
    +(rows.length?`<div class="dh-foot">Extend starts a new agreement when this one runs out. Amend re-writes it from a date, for a change agreed part-way through. Correct puts right something entered wrongly. What it said before is always kept.</div>`:'');
}
function agEditTerms(){
  const id=vrIdLast;closeVehicleRecord();openEditVehicle(id);
  setTimeout(()=>{const el=[...document.querySelectorAll('#vehicle-modal .modal-tab')].find(x=>/'contract'/.test(x.getAttribute('onclick')||''));if(el)switchVehicleTab('contract',el);},0);
}

// ── the form: extend, amend, correct, remove ──
lsInjectModal('ag-modal',`<div class="modal-header"><div class="modal-title" id="ag-title">Extend</div><button class="modal-close" onclick="agCloseForm()">✕</button></div>
  <div class="modal-body" id="ag-body"></div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="agCloseForm()">Cancel</button><button class="btn-primary-modal" id="ag-save" onclick="agSave()">Save</button></div>`);
function agCloseForm(){document.getElementById('ag-modal').classList.remove('open');agF=null;}
// the choices the vehicle form offers for a box, so Dropdown lists changes apply here too
function agOpts(id,sel){const el=document.getElementById(id);const list=el?[...el.options].filter(o=>o.value!=='').map(o=>[o.value,o.textContent]):[];if(sel&&!list.some(o=>o[0]===sel))list.push([sel,sel]);return lsOptions(list,sel||'','—');}
function agFunders(sel){const list=(allAccounts||[]).filter(a=>a.type==='funder'||a.type==='client'||!a.type||a.id===sel).sort((a,b)=>String(a.company_name||'').localeCompare(String(b.company_name||''),undefined,{sensitivity:'base'}));return lsOptions(list.map(a=>[a.id,a.company_name||a.id]),sel||'','—');}
function agOpenForm(mode,id){
  const v=(allVehicles||[]).find(x=>x.id===vrId);if(!v||agD.id!==v.id)return;
  const t=agToday(),rows=agD.rows,open=rows.find(a=>!a.ended_on);          // the one still running is the one Extend and Amend act on
  const a=id?rows.find(x=>x.id===id):open;if(!a)return;
  const from=agFrom(a,rows);agF={mode,id:a.id,vid:v.id,from};
  const fld=(l,h)=>`<div class="form-field"><label>${l}</label>${h}</div>`;
  const num=(i,val,step)=>`<input type="number" id="${i}" min="0" step="${step||'0.01'}" inputmode="decimal" value="${val??''}">`;
  const txt=(i,val,ph)=>`<input id="${i}" value="${esc(val??'')}"${ph?` placeholder="${esc(ph)}"`:''}>`;
  const date=(i,val,extra)=>`<input type="date" id="${i}" value="${esc(val||'')}"${extra||''}>`;
  const sec=l=>`<div class="form-section-label">${l}</div>`;
  let title='',save='Save',h='';
  if(mode==='extend'){
    title='Extend the agreement';save='Save the extension';
    h=`<div class="dh-hint" style="margin:0 0 12px">${esc(agWhat(a))}${accName(a.funder_id)?' with '+esc(accName(a.funder_id)):''}${a.end_date?', due to end '+esc(fmtUK(a.end_date)):''}. The extension is a new agreement that follows it.</div>
      <div class="form-row trio">${fld('Starts on *',date('ag-from',a.end_date||t))}${fld('For how many months',`<input type="number" id="ag-term" min="1" step="1" inputmode="numeric" placeholder="e.g. 12">`)}${fld('or until',date('ag-end',''))}</div>
      <div class="form-row trio">${fld('Finance rental (£ a month)',num('ag-fin',a.finance_rental))}${fld('Service rental (£ a month)',num('ag-svc',a.service_rental))}${fld('Management fee (£ a month)',num('ag-mgmt',a.management_fee))}</div>
      <div class="form-row trio">${fld('Miles a year',num('ag-miles',a.annual_mileage,'1'))}${fld('Excess mileage (ppm)',num('ag-xs',a.excess_mileage_ppm,'0.0001'))}${fld('Funder reference',txt('ag-fref','','for the extension'))}</div>
      <div class="form-row">${fld('Commission (£)',num('ag-comm',''))}${fld('Set-up fee (£)',num('ag-setup',''))}</div>
      ${fld('Notes',txt('ag-notes',''))}
      <div class="dh-hint">The current agreement ends the day before, so no day is left out or counted twice. Rentals, mileage and the management fee carry on unless you change them here. One-off amounts start empty.</div>`;
  }else if(mode==='amend'){
    title='Amend the agreement';save='Save the amend';
    h=`<div class="dh-hint" style="margin:0 0 12px">For a change the funder has agreed part-way through, such as a new mileage or rental. The agreement is re-written from the date you give and what it said before is kept. To put right a typing mistake, use Correct instead.</div>
      <div class="form-row trio">${fld('New terms start on *',date('ag-from',t))}${fld('Miles a year',num('ag-miles',a.annual_mileage,'1'))}${fld('Contract mileage',num('ag-cmiles',a.contract_mileage,'1'))}</div>
      <div class="form-row trio">${fld('Finance rental (£ a month)',num('ag-fin',a.finance_rental))}${fld('Service rental (£ a month)',num('ag-svc',a.service_rental))}${fld('Excess mileage (ppm)',num('ag-xs',a.excess_mileage_ppm,'0.0001'))}</div>
      <div class="form-row trio">${fld('Term (months)',`<input type="number" id="ag-term" min="1" step="1" inputmode="numeric" value="${a.term_months??''}" oninput="agTermTyped()">`)}${fld('Due to end',date('ag-end',a.end_date))}${fld('Management fee (£ a month)',num('ag-mgmt',a.management_fee))}</div>
      <div class="form-row">${fld('Funder reference',txt('ag-fref',a.funder_ref))}${fld('Payment profile',txt('ag-profile',lsProfile(a.payment_profile),'e.g. 3+35'))}</div>
      ${fld('Notes',txt('ag-notes','','e.g. mileage amend agreed with the funder'))}
      <div class="dh-hint">Change only what is different. Everything else carries on as it is.</div>`;
  }else if(mode==='correct'){
    title='Correct this agreement';save='Save the correction';
    h=`<div class="dh-hint" style="margin:0 0 4px">${esc(AG_KIND[a.kind]||'Agreement')}${a.start_date?', from '+esc(fmtUK(a.start_date)):', not started yet'}. ${a.kind==='extension'||a.kind==='amend'?'Its start date is fixed by the agreement before it.':'It starts on the car’s delivery date, which is changed on the vehicle.'}</div>
      ${sec('Term')}<div class="form-row trio">${fld('Term (months)',`<input type="number" id="ag-term" min="1" step="1" inputmode="numeric" value="${a.term_months??''}">`)}${fld('Due to end',date('ag-end',a.end_date))}${fld('Miles a year',num('ag-miles',a.annual_mileage,'1'))}</div>
      <div class="form-row trio">${fld('Contract mileage',num('ag-cmiles',a.contract_mileage,'1'))}${fld('Payment profile',txt('ag-profile',lsProfile(a.payment_profile),'e.g. 3+35'))}${fld('VAT type',`<select id="ag-vat">${agOpts('vf-vattype',a.vat_type)}</select>`)}</div>
      ${sec('Funder')}<div class="form-row">${fld('Funder',`<select id="ag-funder">${agFunders(a.funder_id)}</select>`)}${fld('Funder reference',txt('ag-fref',a.funder_ref))}</div>
      <div class="form-row">${fld('Funding method',`<select id="ag-method">${agOpts('vf-fundmethod',a.funding_method)}</select>`)}${fld('Contract type',`<select id="ag-ctype">${agOpts('vf-conttype',a.contract_type)}</select>`)}</div>
      ${sec('Rentals')}<div class="form-row trio">${fld('Finance rental (£ a month)',num('ag-fin',a.finance_rental))}${fld('Service rental (£ a month)',num('ag-svc',a.service_rental))}${fld('Excess mileage (ppm)',num('ag-xs',a.excess_mileage_ppm,'0.0001'))}</div>
      ${sec('Payments')}<div class="form-row trio">${fld('Initial payment (£)',num('ag-init',a.initial_payment))}${fld('Final payment (£)',num('ag-final',a.final_payment))}${fld('Driver contribution (£)',num('ag-drv',a.driver_contribution))}</div>
      ${sec('Fees and profit')}<div class="form-row trio">${fld('Commission (£)',num('ag-comm',a.commissions))}${fld('Set-up fee (£)',num('ag-setup',a.setup_fee))}${fld('Management fee (£ a month)',num('ag-mgmt',a.management_fee))}</div>
      <div class="form-row">${fld('Other revenue (£)',num('ag-other',a.other_revenue))}${fld('Costs (£)',num('ag-costs',a.costs))}</div>
      ${fld('Notes',txt('ag-notes',a.notes))}
      <div class="dh-hint">What it said before is kept, with your name and the time, and shows when the agreement is opened in the history.</div>`;
  }else if(mode==='remove'){
    const before=rows.find(x=>x.id===a.follows_id);
    title=a.kind==='extension'?'Remove this extension':'Remove this amend';save=a.kind==='extension'?'Remove the extension':'Remove the amend';
    h=`<div class="dh-hint" style="margin:0 0 12px">${esc(AG_KIND[a.kind]||'Agreement')} from ${esc(fmtUK(a.start_date))}. It is taken out of the history, not deleted, and it cannot be put back${before?`. The agreement before it${before.start_date?', from '+esc(fmtUK(before.start_date))+',':''} carries on as if this one had never been entered`:''}.</div>
      ${fld('Why is it being removed? *',txt('ag-rmwhy','','e.g. entered on the wrong car'))}`;
  }else return;
  document.getElementById('ag-title').textContent=title;document.getElementById('ag-save').textContent=save;
  document.getElementById('ag-body').innerHTML=h;document.getElementById('ag-modal').classList.add('open');
}
// an amend that changes the term: the end date follows, counted from the day the agreement began
function agTermTyped(){
  if(!agF||agF.mode!=='amend'||!agF.from)return;
  const n=parseInt(document.getElementById('ag-term').value,10),end=document.getElementById('ag-end');
  if(end&&n>0)end.value=agAddMonths(agF.from,n);
}
function agRead(){
  const out={};
  Object.keys(AG_IN).forEach(i=>{const el=document.getElementById(i);if(!el||!el.closest('#ag-body'))return;
    const col=AG_IN[i][0],kind=AG_IN[i][1],raw=String(el.value||'').trim();let val=raw===''?null:raw;
    if(val!==null&&kind==='int'){val=parseInt(raw,10);if(isNaN(val)||val<0)val=null;}
    if(val!==null&&kind==='num'){val=parseFloat(raw);if(isNaN(val)||val<0)val=null;}
    if(val!==null&&kind==='profile')val=lsProfile(raw)||null;
    out[col]=val;});
  return out;
}
function agSame(col,was,now){
  const kind=(Object.values(AG_IN).find(x=>x[0]===col)||[])[1];
  if(was==null||was==='')return now==null;
  if(now==null)return false;
  if(kind==='int'||kind==='num')return Number(was)===Number(now);
  if(kind==='date')return String(was).slice(0,10)===String(now);
  if(kind==='profile')return lsProfile(was)===now;
  return String(was)===String(now);
}
async function agSave(){
  if(!agF)return;const m=agF.mode,vid=agF.vid,a=agD.rows.find(x=>x.id===agF.id);if(!a)return;
  const g=i=>{const el=document.getElementById(i);return el?el.value.trim():'';};
  const read=agRead(),from=g('ag-from'),notes=g('ag-notes'),btn=document.getElementById('ag-save');
  const diff={};Object.keys(read).forEach(k=>{if(!agSame(k,a[k],read[k]))diff[k]=read[k];});
  if(m==='extend'){
    if(!from){toast('Choose the date the extension starts','error');return;}
    if(read.term_months==null&&read.end_date==null){toast('Say how long the extension runs: a number of months, or the date it ends','error');return;}
    if(read.end_date&&read.end_date<=from){toast('The end date has to be after the start date','error');return;}
  }
  if(m==='amend'){
    if(!from){toast('Choose the date the new terms start','error');return;}
    if(!Object.keys(diff).length){toast('Change at least one of the terms, or use Cancel','error');return;}
  }
  if(m==='correct'){
    if((notes||null)!==(a.notes||null))diff.notes=notes||null;
    if(!Object.keys(diff).length){toast('Nothing was changed','info');return;}
    if(diff.end_date&&a.start_date&&diff.end_date<a.start_date){toast('The end date cannot be before the start date','error');return;}
  }
  if(m==='remove'&&!g('ag-rmwhy')){toast('Say why it is being removed','error');return;}
  btn.disabled=true;
  try{
    if(m==='extend')await sbReq('rpc/covase_agreement_change',{method:'POST',body:{p_vehicle:vid,p_kind:'extension',p_from:from,p_changes:read,p_notes:notes||null}});
    else if(m==='amend')await sbReq('rpc/covase_agreement_change',{method:'POST',body:{p_vehicle:vid,p_kind:'amend',p_from:from,p_changes:diff,p_notes:notes||null}});
    else if(m==='correct')await sbReq(`covase_agreements?id=eq.${encodeURIComponent(a.id)}`,{method:'PATCH',body:diff,prefer:'return=minimal'});
    else if(m==='remove')await sbReq('rpc/covase_agreement_remove',{method:'POST',body:{p_id:a.id,p_reason:g('ag-rmwhy')}});
    agCloseForm();agOpenId=null;
    toast({extend:'Extension saved',amend:'Amend saved',correct:'Correction saved',remove:a.kind==='extension'?'Extension removed':'Amend removed'}[m],'success');
    await agAfter(vid);
  }catch(e){toast(agErr(e),'error');}
  finally{btn.disabled=false;}
}
// the database copies the agreement in force onto the vehicle's own lease boxes; bring that back to the screens
async function agAfter(vid){
  try{const r=await sbReq(`covase_vehicles?id=eq.${encodeURIComponent(vid)}`);const v=(allVehicles||[]).find(x=>x.id===vid);if(v&&r&&r[0])Object.assign(v,r[0]);}catch(e){}
  if(vrId===vid)await loadVehicleRecordData();
  if(typeof renderFleet==='function'&&document.getElementById('view-fleet')?.classList.contains('active'))renderFleet();
  if(typeof renderVehicles==='function'&&document.getElementById('view-vehicles')?.classList.contains('active'))renderVehicles();
}
// an extension or amend dated ahead takes effect on its day; the fleet screens ask the database to catch up when they load
const AG_COLS='id,funder_id,funders_quote_no,funding_method,contract_type,term_months,annual_mileage,contract_mileage,payment_profile,vat_type,finance_rental,service_rental,excess_mileage_ppm,initial_payment,final_payment,driver_contribution,commissions,setup_fee,management_fee,other_revenue,costs,renewal_date,lease_start_date,lease_end_date';
async function agCatchUp(){
  if(Date.now()-agCaught<600000)return;agCaught=Date.now();
  try{if(!(await agProbe()))return;const n=await sbReq('rpc/covase_agreement_catch_up',{method:'POST',body:{}});
    if(Number(n)>0){const r=await sbReq('covase_vehicles?select='+AG_COLS+'&limit=2000');const m={};r.forEach(x=>{m[x.id]=x;});(allVehicles||[]).forEach(v=>{if(m[v.id])Object.assign(v,m[v.id]);});
      if(typeof renderVehicles==='function'&&document.getElementById('view-vehicles')?.classList.contains('active'))renderVehicles();
      if(typeof renderFleet==='function'&&document.getElementById('view-fleet')?.classList.contains('active'))renderFleet();}
  }catch(e){}
}

// ── wiring ──
(function(){
  // the record's Financials tab becomes Agreement (same place, same key, so nothing that opens it has to change)
  const tab=typeof VR_TABS!=='undefined'&&VR_TABS.find(x=>x[0]==='financials');if(tab)tab[1]='Agreement';
  VR_RENDER.financials=agTab;
  // the car's agreements load with the rest of its record
  if(typeof loadVehicleRecordData==='function'){const o=loadVehicleRecordData;loadVehicleRecordData=async function(){
    const id=vrId,v=(allVehicles||[]).find(x=>x.id===id);
    if(!id||!v||(typeof hcIsHired==='function'&&hcIsHired(v)))return o.apply(this,arguments);
    let done=false;const p=agFetch(id).then(()=>{done=true;},()=>{done=true;});
    const r=await o.apply(this,arguments);
    if(!done){await p;if(vrId===id&&(vrTab==='financials'||(vrTab==='mileage'&&!(document.getElementById('ml-odo')||{}).value)))renderVehicleRecord();}
    return r;};}
  if(typeof mileageProjection==='function'){const o=mileageProjection;mileageProjection=function(v,miles){return o(agWhole(v),miles);};}
  if(typeof loadVehicles==='function'){const o=loadVehicles;loadVehicles=async function(){const r=await o.apply(this,arguments);agCatchUp();return r;};}
  if(typeof loadFleet==='function'){const o=loadFleet;loadFleet=async function(){const r=await o.apply(this,arguments);agCatchUp();return r;};if(window.EXTRA_VIEW_LOADERS&&window.EXTRA_VIEW_LOADERS.fleet)window.EXTRA_VIEW_LOADERS.fleet=loadFleet;}
})();
