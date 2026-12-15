// ─── SUPPLIER INVOICES ↔ THE JOBS ALREADY ON THE SYSTEM ───
// Simon, 10 Dec 2026: "IVS logistics have emailed in an invoice today for a
// movement that's on the system … I still need to reconcile supplier invoices
// against ones we are sending out."
//
// A supplier invoice line can be matched to the booking (CVB-) or movement
// (CVM-) it is for, and to which part of it: a movement's job price, its fuel /
// charging, or an extra; a hire's days, RFT, delivery, collection, or another
// charge. The match is kept on the line itself (covase_invoices.line_items[n]
// .match = {kind, id, part, supp, ref}) — no new table.
//  • Suggested on opening, unique match or nothing: our job number on the line,
//    then the supplier's own reference (a hire's FVSL number), then the
//    registration within the dates; lines with nothing of their own follow the
//    one job the rest of the invoice is for. Shown as "matched automatically —
//    check" until the invoice is saved.
//  • Under the lines, one card per job compares what the job holds with what
//    the supplier charged and what the client is (or was) charged. A difference
//    is never corrected silently: each has its own button.
//  • Matched lines are billed through the job (Ready to bill), so they start
//    unticked in "Rebill to a client" and a fully matched invoice does not sit
//    under "To rebill".
//  • "Jobs without a supplier invoice" lists the other direction: movements and
//    hires, what the supplier has invoiced and what the client has been billed.
let smHires=[],smMoves=[],smLoaded=false,smLoading=null,smPickK=null,smPickQ='',_smIdx=null,smSince=null,smBusy=false;
const SM_PARTS={movement:[['job','Job price'],['fuel','Fuel / charging'],['extra','Extra charge']],hire:[['days','Hire days'],['rft','RFT'],['delivery','Delivery'],['collection','Collection'],['extra','Other charge']]};

function smLoad(force){
  if(smLoaded&&!force)return Promise.resolve();
  if(smLoading)return smLoading;
  return smLoading=Promise.all([
    sbReq('covase_hires?select=id,job_ref,customer,client_account_id,driver,vehicle_reg,supplier,reference,start_date,end_date,hire_status,billing_status,cost_per_day,upsell_per_day,rft_per_day,vat_status,supplementaries,replaces_hire_id,invoiced_to,preferred_start_time,collection_time&hire_status=neq.cancelled&order=start_date.desc&limit=5000'),
    sbReq('covase_movements?select=*&movement_status=neq.cancelled&order=movement_date.desc&limit=3000'),
    typeof loadBillingData==='function'&&!billLoaded?loadBillingData():null
  ]).then(([h,m])=>{smHires=h;smMoves=m;smLoaded=true;}).finally(()=>{smLoading=null;});
}
function smJob(kind,id){return (kind==='hire'?smHires:smMoves).find(j=>j.id===id)||null;}
function smAl(s){return String(s||'').toUpperCase().replace(/[^A-Z0-9]+/g,'');}
function smSame(a,b){return Math.abs(billR2(a)-billR2(b))<0.011;}
function smNet(l){return billR2(Number(l.net)||0);}
function smSupps(j){return Array.isArray(j.supplementaries)?j.supplementaries:[];}
function smRate(n){return '£'+(Number(n)||0).toFixed(2);}
function smTidy(d){return String(d||'').replace(/^\s*\d{2,4}\s*[-–:]\s*/,'').replace(/\s+/g,' ').trim().slice(0,90);}
function smShort(kind,j){return [j.job_ref||(kind==='hire'?'Booking':'Movement'),j.vehicle_reg||'',kind==='hire'?(j.driver||''):''].filter(Boolean).join(' · ');}
function smLong(kind,j){
  return kind==='hire'
    ?[j.vehicle_reg||'no reg yet',j.driver,j.customer,(j.start_date?fmtUK(j.start_date):'?')+' – '+(j.end_date?fmtUK(j.end_date):'still out'),[j.supplier,j.reference].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
    :[j.vehicle_reg,j.customer,(j.pickup_town||j.pickup_postcode||'?')+' to '+(j.dropoff_town||j.dropoff_postcode||'?'),j.movement_date?fmtUK(j.movement_date):'',j.supplier].filter(Boolean).join(' · ');
}
function smStatus(kind,j){return kind==='hire'?(typeof hireStatusLabel==='function'?hireStatusLabel(j.hire_status):j.hire_status):(typeof mvStatusLabel==='function'?mvStatusLabel(j.movement_status):j.movement_status);}

// ── Which lines are matched to which job ──
function smDirty(){_smIdx=null;}
function smIndex(){
  if(_smIdx)return _smIdx;const ix={};
  (typeof allInvoices!=='undefined'&&allInvoices||[]).forEach(r=>{if(r.status==='rejected')return;siLines(r).forEach(l=>{if(l.match&&l.match.id){const k=l.match.kind+':'+l.match.id;(ix[k]=ix[k]||[]).push({r,l});}});});
  return _smIdx=ix;
}
// In the open window, what is on screen stands in for that invoice's saved lines.
function smFor(kind,id){
  const live=typeof siEdit!=='undefined'&&siEdit?siEdit:null;
  const out=(smIndex()[kind+':'+id]||[]).filter(x=>!live||x.r.id!==live.row.id);
  if(live&&live.row.status!=='rejected')live.lines.forEach(l=>{if(l.match&&l.match.kind===kind&&l.match.id===id)out.push({r:live.row,l,here:true});});
  return out;
}
function smRefsOf(r){const o=[];siLines(r).forEach(l=>{if(l.match&&l.match.id&&!o.some(x=>x.id===l.match.id))o.push(l.match);});return o;}
function smAllMatched(r){const ls=siLines(r).filter(l=>Number(l.net));return ls.length>0&&ls.every(l=>l.match&&l.match.id);}
function smSupplierNo(r){return r.invoice_number||r.vendor||'supplier invoice';}

// ── Suggesting a match: unique or nothing ──
function smJobRefs(text){const o=[];String(text||'').replace(/\bCV([BM])[\s\-–_:#]*0*(\d{1,6})\b/gi,(x,k,n)=>{o.push('CV'+k.toUpperCase()+'-'+parseInt(n,10));return x;});return [...new Set(o)];}
function smRefKey(ref){const m=/^\s*CV([BM])[\s\-–]*0*(\d+)\s*$/i.exec(String(ref||''));return m?'CV'+m[1].toUpperCase()+'-'+parseInt(m[2],10):null;}
function smRegs(text){const o=[];String(text||'').toUpperCase().replace(/\b([A-Z]{2}\d{2}\s?[A-Z]{3})\b/g,(x,r)=>{o.push(r.replace(/\s/g,''));return x;});return [...new Set(o)];}
function smLineText(l){return [l.description,l.reference,l.job_ref].filter(Boolean).join(' ');}
function smUniq(a){const k=[...new Set(a.map(x=>x.kind+':'+x.id))];return k.length===1?a[0]:null;}
function smByJobRef(text){
  const out=[];smJobRefs(text).forEach(k=>{const hire=k.charAt(2)==='B';(hire?smHires:smMoves).forEach(j=>{if(smRefKey(j.job_ref)===k)out.push({kind:hire?'hire':'movement',id:j.id});});});return out;
}
function smBySupplierRef(text){const t=smAl(text);if(t.length<6)return [];return smHires.filter(h=>{const r=smAl(h.reference);return r.length>=6&&t.indexOf(r)>=0;}).map(h=>({kind:'hire',id:h.id}));}
function smSupplierIs(j,row){
  if(row.supplier_account_id&&j.supplier_account_id)return j.supplier_account_id===row.supplier_account_id;
  const a=siNorm(row.vendor),b=siNorm(j.supplier);return !!a&&!!b&&(a===b||a.indexOf(b)>=0||b.indexOf(a)>=0);
}
function smByReg(l,row){
  const regs=[...new Set((l.registration?[smAl(l.registration)]:[]).concat(smRegs(l.description)))];if(!regs.length)return [];
  const ref=row.invoice_date||billToday(),lo=billAddDays(ref,-75),hi=billAddDays(ref,7);let c=[];
  smMoves.forEach(m=>{if(regs.indexOf(smAl(m.vehicle_reg))>=0&&m.movement_date&&m.movement_date>=lo&&m.movement_date<=hi)c.push({kind:'movement',id:m.id,j:m});});
  smHires.forEach(h=>{if(regs.indexOf(smAl(h.vehicle_reg))<0||!h.start_date)return;const pf=l.period_from||lo,pt=l.period_to||hi;if(h.start_date<=pt&&(!h.end_date||h.end_date>=pf))c.push({kind:'hire',id:h.id,j:h});});
  if(c.length>1){const s=c.filter(x=>smSupplierIs(x.j,row));if(s.length)c=s;}
  return c;
}
// One invoice can list several hires (Ogilvie, Simon 15 Dec 2026), and a supplier can print the wrong
// registration on a line (Ogilvie billed Nick Reed-Beale's car as SA74NFC; he only ever drove ML26VCJ).
// So a line no registration settles is tried on the driver's name — same supplier-and-dates rule, unique or
// refused — and when the registration points at one booking but the line names a driver who is plainly not that
// booking's and who has exactly one booking of their own, the driver's booking wins (and the line says why).
function smNm(s){return String(s||'').toLowerCase().replace(/[^a-z]+/g,'');}
function smNameLike(a,b){const w=s=>String(s||'').toLowerCase().split(/[^a-z]+/).filter(x=>x.length>2),B=w(b);return w(a).some(x=>B.indexOf(x)>=0);}
function smByDriver(l,row){
  const d=smNm(l.driver);if(d.length<5)return [];
  const ref=row.invoice_date||billToday(),pf=l.period_from||billAddDays(ref,-75),pt=l.period_to||billAddDays(ref,7);
  let c=smHires.filter(h=>smNm(h.driver)===d&&h.start_date&&h.start_date<=pt&&(!h.end_date||h.end_date>=pf)).map(h=>({kind:'hire',id:h.id,j:h,why:'driver'}));
  if(c.length>1){const s=c.filter(x=>smSupplierIs(x.j,row));if(s.length)c=s;}
  return c;
}
function smRegOrDriver(l,row){
  const reg=smUniq(smByReg(l,row));
  if(reg&&reg.kind==='hire'&&l.driver){const h=smJob('hire',reg.id);if(h&&h.driver&&!smNameLike(l.driver,h.driver)){const d=smUniq(smByDriver(l,row));if(d&&d.id!==reg.id)return d;}}
  return reg||smUniq(smByDriver(l,row));
}
function smGuessPart(kind,l,own){
  const d=String(l.description||'').toLowerCase();
  if(kind==='movement'){
    if(/wait/.test(d))return 'extra';
    if(/fuel|petrol|diesel|unleaded|electric|charging|charge cost/.test(d))return 'fuel';
    return own?'job':'extra';
  }
  if(/\brf[tl]\b|road fund|re-?fuel/.test(d))return 'rft'; // Fourways prints RFT, Ogilvie RFL: the same daily charge
  if(/collect/.test(d))return 'collection';
  if(/deliver/.test(d))return 'delivery';
  if(/damage|tyre|fine|pcn|penalt|excess|valet|clean|fuel|admin|screen|repair/.test(d))return 'extra';
  if(/rental|hire|daily|\bdays?\b|weekly|monthly/.test(d)||(Number(l.quantity)>1&&l.unit_price!=null)||l.period_from)return 'days';
  return 'extra';
}
function smMatchOf(kind,id,l,own,auto){const j=smJob(kind,id),m={kind,id,part:smGuessPart(kind,l,own),ref:j&&j.job_ref||''};if(auto)m.auto=true;return m;}
// A movement invoice always has a job-price line: when none was told apart, the biggest "extra" is it.
function smFixParts(lines){
  const by={};lines.forEach(l=>{if(l.match&&l.match.kind==='movement')(by[l.match.id]=by[l.match.id]||[]).push(l);});
  Object.keys(by).forEach(id=>{const ls=by[id];if(ls.some(l=>l.match.part==='job')||smFor('movement',id).some(x=>!x.here&&x.l.match.part==='job'))return;
    const ex=ls.filter(l=>l.match.part==='extra'&&l.match.auto).sort((a,b)=>smNet(b)-smNet(a));if(ex.length)ex[0].match.part='job';});
}
// Fills l.match on the lines nobody has looked at yet (match undefined). Returns how many it matched.
function smSuggest(row,lines){
  if(!smLoaded)return 0;
  const todo=lines.filter(l=>l.match===undefined);if(!todo.length)return 0;
  const rd=row.read_data||{},head=[row.customer_po,row.description,rd.supplier_reference,Array.isArray(rd.our_job_refs)?rd.our_job_refs.join(' '):'',rd.summary].filter(Boolean).join(' ');
  const found=new Map();
  todo.forEach(l=>{const t=smLineText(l),hit=smUniq(smByJobRef(t))||smUniq(smBySupplierRef(t))||smRegOrDriver(l,row);if(hit)found.set(l,hit);});
  const jobs=new Set();lines.forEach(l=>{if(l.match&&l.match.id)jobs.add(l.match.kind+':'+l.match.id);});found.forEach(v=>jobs.add(v.kind+':'+v.id));
  if(!jobs.size){const hit=smUniq(smByJobRef(head))||smUniq(smBySupplierRef(head));if(hit)jobs.add(hit.kind+':'+hit.id);}
  let only=null;if(jobs.size===1){const k=[...jobs][0],n=k.indexOf(':');only={kind:k.slice(0,n),id:k.slice(n+1)};}
  let n=0;
  todo.forEach(l=>{const hit=found.get(l);if(hit){l.match=smMatchOf(hit.kind,hit.id,l,true,true);if(hit.why)l.match.why=hit.why;n++;}else if(only){l.match=smMatchOf(only.kind,only.id,l,false,true);n++;}});
  smFixParts(lines);
  return n;
}
// Called by siOpen once the window is up.
async function smOnOpen(id){
  try{await smLoad();}catch(e){console.warn('jobs for matching',e);return;}
  if(typeof siEdit==='undefined'||!siEdit||siEdit.row.id!==id)return;
  siReadForm();
  if(siEdit.row.status!=='rejected'&&smSuggest(siEdit.row,siEdit.lines)){
    // The supplier account, when the invoice has none and every matched job names the same one.
    const sel=document.getElementById('sf-account');
    if(sel&&!sel.value){const ids=[...new Set(siEdit.lines.map(l=>l.match&&l.match.kind==='movement'&&(smJob('movement',l.match.id)||{}).supplier_account_id).filter(Boolean))];if(ids.length===1&&[...sel.options].some(o=>o.value===ids[0]))sel.value=ids[0];}
  }
  siRenderLines();
}

// ── The strip under each line ──
function smLineHtml(l){
  const m=l.match&&l.match.id?l.match:null;
  if(!m&&!smLoaded)return '';
  let h='<div class="sm-strip">';
  if(m){const j=smJob(m.kind,m.id);
    h+=`<button type="button" class="sm-chip" title="Change the job this line is for" onclick="smPickOpen(${l._k})">${esc(j?smShort(m.kind,j):(m.ref||'Job'))}</button><select class="sm-part" title="Which part of the job this line is" onchange="smSetPart(${l._k},this.value)">${SM_PARTS[m.kind].map(p=>`<option value="${p[0]}"${m.part===p[0]?' selected':''}>${p[1]}</option>`).join('')}</select><button type="button" class="sm-x" title="This line is not for that job" onclick="smClear(${l._k})">✕</button>${m.auto?`<span class="sm-auto">${m.why==='driver'?'matched by the driver\'s name'+(j&&j.vehicle_reg?' — the booking\'s car is '+esc(j.vehicle_reg):'')+' — check':'matched automatically — check'}</span>`:''}`;
  }else h+=`<button type="button" class="sm-link" onclick="smPickOpen(${l._k})">Match to a job…</button>`;
  if(smPickK===l._k)h+=`<div class="sm-pick"><input id="sm-pick-q" placeholder="Job number, registration, driver, client…" value="${esc(smPickQ)}" oninput="smPickFilter(this.value)"><div id="sm-pick-list">${smPickList()}</div></div>`;
  return h+'</div>';
}
function smLineOf(k){return siEdit?siEdit.lines.find(x=>x._k===k):null;}
function smPickOpen(k){siReadForm();smPickK=smPickK===k?null:k;smPickQ='';siRenderLines();const i=document.getElementById('sm-pick-q');if(i)i.focus();}
function smPickFilter(v){smPickQ=v;const el=document.getElementById('sm-pick-list');if(el)el.innerHTML=smPickList();}
function smPickList(){
  const l=smLineOf(smPickK);if(!l||!smLoaded)return '<div class="sub">Loading the jobs…</div>';
  const q=smPickQ.trim().toLowerCase().split(/\s+/).filter(Boolean),regs=[...new Set((l.registration?[smAl(l.registration)]:[]).concat(smRegs(l.description)))];
  const mk=(kind,j,date)=>({kind,j,date:date||'',text:[j.job_ref,j.vehicle_reg,smAl(j.vehicle_reg),j.customer,j.supplier,j.reference,smAl(j.reference),j.driver,j.driver_name,j.pickup_town,j.dropoff_town].filter(Boolean).join(' ').toLowerCase()});
  let list=smMoves.map(j=>mk('movement',j,j.movement_date)).concat(smHires.map(j=>mk('hire',j,j.start_date)));
  if(q.length)list=list.filter(c=>q.every(w=>c.text.indexOf(w)>=0));
  list.forEach(c=>{c.score=(regs.indexOf(smAl(c.j.vehicle_reg))>=0?2:0)+(smSupplierIs(c.j,siEdit.row)?1:0);});
  list.sort((a,b)=>b.score-a.score||(a.date<b.date?1:a.date>b.date?-1:0));
  if(!list.length)return '<div class="sub">No booking or movement matches that.</div>';
  return list.slice(0,8).map(c=>`<button type="button" class="sm-opt" onclick="smPickSet('${c.kind}','${esc(c.j.id)}')"><strong>${esc(c.j.job_ref||'—')}</strong> ${esc(smLong(c.kind,c.j))}<span class="sub"> · ${esc(smStatus(c.kind,c.j))}</span></button>`).join('')+(list.length>8?`<div class="sub">${list.length-8} more — type to narrow it down.</div>`:'');
}
function smPickSet(kind,id){
  const l=smLineOf(smPickK);if(!l)return;siReadForm();
  l.match=smMatchOf(kind,id,l,true,false);smPickK=null;
  // Lines nobody has looked at follow, when this is the only job on the invoice.
  const jobs=new Set(siEdit.lines.filter(x=>x.match&&x.match.id).map(x=>x.match.kind+':'+x.match.id));
  if(jobs.size===1)siEdit.lines.forEach(x=>{if(x.match===undefined)x.match=smMatchOf(kind,id,x,false,true);});
  smFixParts(siEdit.lines);siRenderLines();
}
function smSetPart(k,v){const l=smLineOf(k);if(!l||!l.match)return;siReadForm();l.match.part=v;delete l.match.supp;delete l.match.auto;siRenderLines();}
function smClear(k){const l=smLineOf(k);if(!l)return;siReadForm();l.match=null;smPickK=null;siRenderLines();}

// ── Movement: the job against the supplier's invoice ──
function smMoveCost(m){return billR2(Number(m.price_override)>0?Number(m.price_override):Number(m.base_charge)||0);}
function smMoveSuppCharge(s){const u=parseFloat(s.upsell_amount);return billR2(!isNaN(u)?u:(parseFloat(s.cost_amount)||0));}
function smFindSupp(j,x){const S=smSupps(j),m=x.l.match;return (m.supp&&S.find(s=>s.id===m.supp))||S.find(s=>s.src&&s.src.inv===x.r.id&&s.src.line===x.l.id)||null;}
function smMoveCheck(m){
  const all=smFor('movement',m.id),part=p=>all.filter(x=>(x.l.match.part||'job')===p),sum=a=>billR2(a.reduce((s,x)=>s+smNet(x.l),0));
  const billed=billLinksFor('movement_id',m.id),onInv=[...new Set(billed.map(l=>l.invoice_id))].map(billInv).filter(Boolean),bsum=t=>billR2(billed.filter(l=>l.line_type===t).reduce((s,l)=>s+(Number(l.amount)||0),0));
  const st=(ours,theirs)=>theirs==null?'none':!(ours>0)?'missing':smSame(ours,theirs)?'ok':'diff',rows=[];
  const cost=smMoveCost(m),job=part('job'),jt=job.length?sum(job):null;
  rows.push({key:'job',label:'Job price',ours:cost,theirs:jt,lines:job,state:st(cost,jt),client:billed.length?bsum('movement'):billR2(cost+(Number(m.markup_flat)||0))});
  const fuel=part('fuel'),fo=billR2(Number(m.actual_fuel_cost)||0),ft=fuel.length?sum(fuel):null;
  if(fuel.length||fo>0){const mk=m.fuel_markup_amount!=null&&fo>0?Number(m.fuel_markup_amount):fo*(Number(m.fuel_markup_pct)||0)/100;
    rows.push({key:'fuel',label:'Fuel / charging',ours:fo,theirs:ft,lines:fuel,state:st(fo,ft),client:billed.length?bsum('movement_fuel'):(fo>0?billR2(fo+mk):null),pct:Number(m.fuel_markup_pct)||0});}
  const used=new Set();
  part('extra').forEach(x=>{const s=smFindSupp(m,x);if(s)used.add(s);const ours=s?billR2(parseFloat(s.cost_amount)||0):0;
    rows.push({key:'x:'+x.r.id+':'+x.l.id,label:smTidy(x.l.description)||'Extra charge',ours:s?ours:null,theirs:smNet(x.l),lines:[x],supp:s,state:!s?'missing':smSame(ours,smNet(x.l))?'ok':'diff',client:s?smMoveSuppCharge(s):null,extra:true});});
  smSupps(m).forEach(s=>{if(used.has(s))return;const c=billR2(parseFloat(s.cost_amount)||0);if(!c&&!smMoveSuppCharge(s))return;rows.push({key:'s:'+(s.id||s.type),label:(s.type||'Extra')+(s.notes?' – '+s.notes:''),ours:c,theirs:null,lines:[],state:'none',client:smMoveSuppCharge(s),extra:true});});
  const invs=[...new Set(all.map(x=>x.r))],others=invs.filter(r=>!all.some(x=>x.r===r&&x.here));
  const dupe=[...new Set(job.map(x=>x.r))].length>1;
  const theirs=sum(all),clientTotal=billed.length?billR2(billed.reduce((s,l)=>s+(Number(l.amount)||0),0)):(typeof brMoveLines==='function'?billR2(brMoveLines(m).reduce((s,l)=>s+l.amount,0)):null);
  return {m,rows,all,invs,others,dupe,billed,onInv,theirs,clientTotal,ok:all.length>0&&!dupe&&rows.every(r=>r.state==='ok'||r.state==='none')};
}
function smStateCell(kind,id,r,locked){
  if(r.state==='ok')return '<span class="sm-ok">Agrees</span>';
  if(r.state==='none')return '<span class="sub">not on a supplier invoice yet</span>';
  if(r.state==='unknown')return `<span class="sub">${r.unknownText||'nothing to compare'}</span>`;
  const what=kind==='hire'?'booking':'job',d=billR2(r.theirs-r.ours),btn=t=>locked||!t?'':` <button type="button" class="btn btn-edit" ${smBusy?'disabled':''} onclick="smApply('${kind}','${esc(id)}','${esc(r.key)}')">${t}</button>`;
  if(r.state==='missing')return `<span class="warn">${r.missText||'Not on the '+what}</span>${btn(r.addLabel||'Add to the '+what)}`;
  return `<span class="warn">${r.diffText||fmtMoney(Math.abs(d))+(d>0?' more than the ':' less than the ')+what+' says'}</span>${btn(r.fixLabel||'Use the supplier\'s figure')}`;
}
function smCardHead(kind,j,extra){
  return `<div class="sm-head"><div><strong>${esc(j.job_ref||'')}</strong> <span class="badge badge-sm">${esc(smStatus(kind,j))}</span><div class="sub">${esc(smLong(kind,j))}</div></div><div class="sm-head-r">${extra||''}<button type="button" class="btn btn-edit" onclick="smOpenJob('${kind}','${esc(j.id)}')">Open the ${kind==='hire'?'booking':'job'}</button></div></div>`;
}
function smOtherInvs(c){return c.others.length?`<div class="sm-note">Also on ${c.others.map(r=>`${esc(r.vendor||'supplier')} invoice <a href="#" onclick="event.preventDefault();siOpen('${esc(r.id)}')">${esc(r.invoice_number||'(no number)')}</a>`).join(', ')}.</div>`:'';}
function smOnInvText(invs){return invs.map(i=>`<a href="#" onclick="event.preventDefault();siGoInvoice('${i.id}')">${esc(billNo(i))}${i.status==='draft'?' (draft)':''}</a>`).join(', ');}
function smMoveCard(id){
  const m=smJob('movement',id);if(!m)return '<div class="sm-card"><div class="sm-note warn">That movement is no longer on the system (cancelled or deleted). Take the match off the line.</div></div>';
  const c=smMoveCheck(m),locked=c.onInv.length>0,draft=locked&&c.onInv.every(i=>i.status==='draft');
  let h=`<div class="sm-card">${smCardHead('movement',m)}`;
  if(m.supplier&&siEdit.row.vendor&&!smSupplierIs(m,siEdit.row))h+=`<div class="sm-note">The job was given to <strong>${esc(m.supplier)}</strong>; this invoice is from <strong>${esc(siEdit.row.vendor)}</strong>. Fine if they are the same firm — link the supplier account above so it is recognised next time.</div>`;
  if(c.dupe)h+='<div class="sm-note warn">The job price for this movement is on more than one supplier invoice — check it has not been charged twice.</div>';
  h+=smOtherInvs(c);
  if(locked)h+=`<div class="sm-note">${draft?'This job is already on draft invoice ':'The client has already been invoiced for this job on '}${smOnInvText(c.onInv)}. ${draft?'To change the job, delete the draft, put the figures right here, then make the draft again.':'Anything the supplier has charged on top that the client was not billed for can go to them as an extra — the button at the bottom does it.'}</div>`;
  h+=`<table class="bill-table sm-table"><thead><tr><th>Charge</th><th class="num">On the job</th><th class="num">This supplier</th><th></th><th class="num">Client ${locked&&!draft?'was':'is'} charged</th></tr></thead><tbody>${c.rows.map(r=>`<tr><td>${esc(r.label)}${r.key==='fuel'&&r.pct&&!locked?`<div class="sub">+ ${r.pct}% fuel markup set on this job</div>`:''}</td><td class="num">${r.ours==null||(!r.ours&&r.state==='missing')?'—':fmtMoney(r.ours)}</td><td class="num">${r.theirs==null?'—':fmtMoney(r.theirs)}</td><td>${smStateCell('movement',m.id,r,locked)}</td><td class="num">${r.client==null?(r.extra&&locked?'<span class="warn">not charged</span>':'—'):fmtMoney(r.client)}</td></tr>`).join('')}
    <tr class="tot"><td>Total</td><td></td><td class="num">${fmtMoney(c.theirs)}</td><td>${c.clientTotal!=null?'margin '+fmtMoney(c.clientTotal-c.theirs):''}</td><td class="num">${c.clientTotal!=null?fmtMoney(c.clientTotal):'—'}</td></tr></tbody></table>`;
  const before=['quoted','booked','in_progress'].includes(m.movement_status);
  h+=`<div class="sm-foot">${locked?'':before?`<span>This job is still at <strong>${esc(smStatus('movement',m))}</strong>. Creating the client's invoice moves it on to Awaiting invoice; or do that now on its own.</span><button type="button" class="btn btn-edit" ${smBusy?'disabled':''} onclick="smMoveOn('${esc(m.id)}')">Move it to Awaiting invoice</button>`:c.ok?'<span class="sm-ok">Everything the supplier charged is on the job. It is ready to go to the client.</span>':'<span>Put the differences right (or leave them), then create the client\'s invoice with the button at the bottom.</span>'}</div></div>`;
  return h;
}

// ── Hire: the booking against the supplier's invoice ──
function smOverlap(a1,a2,b1,b2){const s=a1>b1?a1:b1,e=a2<b2?a2:b2;return e>=s?billSpan(s,e):0;}
// The calendar days a supplier's line covers, counted the way the client is billed. The supplier's "to" date is
// where its 24-hour block ends; it is a charged day only when it is the hire's own last charged day.
function smWindow(h,l){
  if(!l.period_from||!l.period_to||!h.start_date)return null;
  const from=l.period_from>h.start_date?l.period_from:h.start_date,last=brLastDay(h,smHires),final=!!(h.end_date&&l.period_to>=h.end_date);
  // Fourways prints 24-hour blocks (16/11 to 14/12 = 28 days: the "to" date is not a charged day). Ogilvie prints
  // calendar days (01/11 to 30/11 = 30 days: it is). The supplier's own day count says which.
  const q=Number(l.quantity)>0?Number(l.quantity):null,incl=q!=null&&q===billSpan(l.period_from,l.period_to);
  let to=l.period_to===l.period_from||incl?l.period_to:billAddDays(l.period_to,-1);
  if(final&&last)to=last;
  return to>=from?{from,to,days:billSpan(from,to),final}:null;
}
function smClientDays(h,from,to){
  let n=0;const invs=new Set();
  billLinks.forEach(l=>{if(l.hire_id!==h.id||l.line_type!=='hire'||!l.period_from||!l.period_to||!billLive(l.invoice_id))return;const o=smOverlap(l.period_from,l.period_to,from,to);if(o){n+=o;invs.add(l.invoice_id);}});
  const before=h.invoiced_to&&h.start_date?smOverlap(h.start_date,h.invoiced_to,from,to):0;
  return {days:n+before,before,invs:[...invs].map(billInv).filter(Boolean)};
}
function smHireSuppFor(h,x,claimed){
  const S=smSupps(h),m=x.l.match;let s=(m.supp&&S.find(q=>q.id===m.supp))||null;
  if(!s&&(m.part==='delivery'||m.part==='collection')){const re=m.part==='delivery'?/deliver/i:/collect/i,c=S.filter(q=>re.test(q.type||'')&&!claimed.has(q));
    s=c.find(q=>(q.type||'').toLowerCase()===m.part)||c[0]||null;}
  // A charge this invoice put on the booking before — also when the invoice was deleted and the same PDF added
  // again (14 Dec 2026: DAM0049340-1 was uploaded three times and its charges were added again each time).
  if(!s){const no=smSrcNo(x.r),c=S.filter(q=>q.src&&!claimed.has(q)&&(q.src.inv===x.r.id||(no&&q.src.no===no)));
    s=c.find(q=>q.src.line===x.l.id)||c.find(q=>smSame(parseFloat(q.cost_amount)||0,smNet(x.l)))||null;}
  return s;
}
// What a charge on a booking remembers about the supplier invoice it came from: supplier + invoice number.
function smSrcNo(r){const n=String(r&&r.invoice_number||'').trim().toLowerCase();return n?siNorm(r.vendor)+'|'+n:'';}
function smSrc(x){return {inv:x.r.id,line:x.l.id,no:smSrcNo(x.r)};}
// Extra charges (damage, fuel, fines…) are billed on their own, from the supplier invoice window.
// A row is "open" while the client has not been billed for it. smX = what he typed as the client's charge.
let smX={};
function smXOpen(r){return r.kind==='supp'&&r.extra&&!r.link&&!(r.supp&&r.supp.billed_elsewhere);}
function smXCharge(r){return smX[r.key]!=null?smX[r.key]:(r.client!=null?r.client:r.theirs);}
function smXSet(key,v){const n=billNum(v);if(String(v).trim()===''||!isFinite(n))delete smX[key];else smX[key]=billR2(n);smRender();if(typeof siNextRender==='function')siNextRender();}
function smHireCheck(h){
  const all=smFor('hire',h.id),here=all.filter(x=>x.here),src=here.length?here:all,part=p=>src.filter(x=>x.l.match.part===p),rows=[],cost=billR2(Number(h.cost_per_day)||0);
  let dayCount=0,dayKnown=true;
  part('days').forEach(x=>{
    const l=x.l,q=Number(l.quantity)>0?Number(l.quantity):null,net=smNet(l),rate=l.unit_price!=null&&l.unit_price!==''?billR2(l.unit_price):(q?billR2(net/q):null),w=smWindow(h,l),cd=w?smClientDays(h,w.from,w.to):null;
    if(q)dayCount+=q;else dayKnown=false;
    rows.push({key:'d:'+x.r.id+':'+l.id,kind:'days',label:'Hire days',x,q,rate,net,w,cd,ours:cost,theirs:rate,state:rate==null?'unknown':!(cost>0)?'missing':Math.abs(rate-cost)<0.005?'ok':'diff',dayDiff:q!=null&&w&&q!==w.days,end:w&&w.final?brEndDay(h,smHires):null,unknownText:'no day rate printed',missText:'No cost per day on the booking',
      diffText:rate!=null?'Day rate is '+smRate(Math.abs(rate-cost))+(rate>cost?' more':' less')+' than the booking':'',addLabel:'Set the cost to '+smRate(rate)+' a day',fixLabel:'Change the cost to '+smRate(rate)+' a day'});
  });
  const rft=part('rft');
  if(rft.length){const net=billR2(rft.reduce((s,x)=>s+smNet(x.l),0)),per=dayKnown&&dayCount?billR2(net/dayCount):null,ours=billR2(Number(h.rft_per_day)||0);
    rows.push({key:'rft',kind:'rft',label:'RFT',net,per,days:dayCount,ours,theirs:per,state:per==null?'unknown':!(ours>0)?'missing':Math.abs(per-ours)<0.005?'ok':'diff',unknownText:'days not printed, so no daily figure',missText:'No RFT on the booking',
      diffText:per!=null?'RFT is '+smRate(Math.abs(per-ours))+' a day'+(per>ours?' more':' less')+' than the booking':'',addLabel:'Set RFT to '+smRate(per)+' a day',fixLabel:'Change RFT to '+smRate(per)+' a day'});}
  const claimed=new Set();
  src.filter(x=>['delivery','collection','extra'].includes(x.l.match.part)).forEach(x=>{
    const s=smHireSuppFor(h,x,claimed);if(s)claimed.add(s);const ours=s?billR2(parseFloat(s.cost_amount)||0):null,net=smNet(x.l);
    const link=s&&s.id?billLinks.find(l=>l.hire_id===h.id&&l.supp_id===s.id&&billLive(l.invoice_id)):null;
    rows.push({key:'x:'+x.r.id+':'+x.l.id,kind:'supp',label:x.l.match.part==='delivery'?'Delivery':x.l.match.part==='collection'?'Collection':(smTidy(x.l.description)||'Other charge'),x,supp:s,ours,theirs:net,state:!s?'missing':smSame(ours,net)?'ok':'diff',link,extra:x.l.match.part==='extra',
      client:s?billR2((parseFloat(s.cost_amount)||0)+(parseFloat(s.upsell_amount)||0)):null});
  });
  const others=[...new Set(all.map(x=>x.r))].filter(r=>!all.some(x=>x.r===r&&x.here));
  return {h,rows,all,others,tot:smHireTotals(h,all),ok:src.length>0&&rows.every(r=>r.state==='ok'&&!r.dayDiff)};
}
// Across every supplier invoice matched to the hire: days charged, how far they run, what it came to; and the client side.
function smHireTotals(h,all){
  all=all||smFor('hire',h.id);const d=all.filter(x=>x.l.match.part==='days');let days=0,known=true,to=null;
  d.forEach(x=>{const q=Number(x.l.quantity)>0?Number(x.l.quantity):null;if(q)days+=q;else known=false;const w=smWindow(h,x.l);if(w&&(!to||w.to>to))to=w.to;});
  let cDays=0;billLinks.forEach(l=>{if(l.hire_id===h.id&&l.line_type==='hire'&&billLive(l.invoice_id))cDays+=Number(l.days)||(l.period_from&&l.period_to?billSpan(l.period_from,l.period_to):0);});
  if(h.invoiced_to&&h.start_date&&h.invoiced_to>=h.start_date)cDays+=billSpan(h.start_date,h.invoiced_to);
  return {invoices:[...new Set(all.map(x=>x.r))],sDays:d.length&&known?days:null,sTo:to,sNet:billR2(all.reduce((s,x)=>s+smNet(x.l),0)),cDays,cTo:brCovered(h),last:brLastDay(h,smHires)};
}
function smHireCard(id){
  const h=smJob('hire',id);if(!h)return '<div class="sm-card"><div class="sm-note warn">That booking is no longer on the system (cancelled or deleted). Take the match off the line.</div></div>';
  const c=smHireCheck(h),t=c.tot;
  let html=`<div class="sm-card">${smCardHead('hire',h)}${smOtherInvs(c)}`;
  html+=`<table class="bill-table sm-table"><thead><tr><th>Charge</th><th>On the booking</th><th>This supplier</th><th></th><th>Client</th></tr></thead><tbody>${c.rows.map(r=>{
    if(r.kind==='days'){
      const cl=!r.cd?'—':r.cd.days>=r.w.days?`billed all ${r.w.days} day${r.w.days===1?'':'s'}${r.cd.invs.length?' on '+smOnInvText(r.cd.invs):''}${r.cd.before&&!r.cd.invs.length?' (invoiced before)':''}`:r.cd.days?`billed ${r.cd.days} of ${r.w.days} days${r.cd.invs.length?' on '+smOnInvText(r.cd.invs):''}`:'<span class="sub">not billed yet</span>';
      return `<tr><td>Hire days<div class="sub">${r.x.l.period_from?fmtUK(r.x.l.period_from)+' – '+fmtUK(r.x.l.period_to||''):'no dates on the line'}</div></td>
        <td>${r.w?r.w.days+' day'+(r.w.days===1?'':'s')+' × ':''}${r.ours>0?smRate(r.ours):'<span class="warn">no cost</span>'}${r.w&&r.ours>0?'<div class="sub">'+fmtMoney(r.w.days*r.ours)+'</div>':''}</td>
        <td>${r.q!=null?r.q+' day'+(r.q===1?'':'s')+' × ':''}${r.rate!=null?smRate(r.rate):'—'}<div class="sub">${fmtMoney(r.net)}</div></td>
        <td>${smStateCell('hire',h.id,r,false)}${r.dayDiff?`<div class="warn">Supplier charged ${r.q} day${r.q===1?'':'s'}; by the booking this stretch is ${r.w.days}${r.end&&r.end.note?' ('+esc(r.end.note)+')':''}.</div>`:''}</td><td>${cl}</td></tr>`;
    }
    if(r.kind==='rft')return `<tr><td>RFT</td><td>${r.ours>0?smRate(r.ours)+' a day':'<span class="warn">none</span>'}</td><td>${r.per!=null?smRate(r.per)+' a day':'—'}<div class="sub">${fmtMoney(r.net)}</div></td><td>${smStateCell('hire',h.id,r,false)}</td><td><span class="sub">inside the day rate</span></td></tr>`;
    if(smXOpen(r)&&h.billing_status!=='direct')return `<tr><td>${esc(r.label)}</td><td>${r.ours==null?'—':fmtMoney(r.ours)}</td><td>${fmtMoney(r.theirs)}</td><td>${r.state==='missing'?'<span class="sub">not on the booking yet</span>':r.state==='ok'?'<span class="sm-ok">On the booking</span>':'<span class="warn">'+fmtMoney(r.ours)+' on the booking — the supplier\'s figure will be used</span>'}</td>
      <td><input class="br-in sm-xin" inputmode="decimal" title="What the client is charged for this, before VAT" value="${smXCharge(r).toFixed(2)}" onchange="smXSet('${esc(r.key)}',this.value)"><div class="sub">to charge the client · not billed yet</div></td></tr>`;
    return `<tr><td>${esc(r.label)}</td><td>${r.ours==null?'—':fmtMoney(r.ours)}</td><td>${fmtMoney(r.theirs)}</td><td>${smStateCell('hire',h.id,r,false)}</td><td>${r.link?'billed '+fmtMoney(r.link.amount)+' on '+smOnInvText([billInv(r.link.invoice_id)].filter(Boolean)):r.supp&&r.supp.billed_elsewhere?'<span class="sub">invoiced before</span>':r.client!=null?fmtMoney(r.client)+'<div class="sub">not billed yet</div>':'—'}${r.link&&r.state!=='ok'&&r.supp?'<div class="warn">already billed at the old figure</div>':''}</td></tr>`;
  }).join('')}</tbody></table>`;
  const xo=h.billing_status==='direct'?[]:c.rows.filter(smXOpen);
  if(xo.length){const tot=xo.reduce((s,r)=>s+smXCharge(r),0),cost=xo.reduce((s,r)=>s+r.theirs,0),dirty=xo.some(r=>!r.supp||!smSame(r.ours,r.theirs)||!smSame(r.client,smXCharge(r)));
    html+=`<div class="sm-foot sm-bill"><span><strong>${xo.length===1?'This extra charge':'These '+xo.length+' extra charges'}</strong> can be billed to ${esc(h.customer||'the client')} now, on ${xo.length===1?'its':'their'} own: <strong>${fmtMoney(tot)}</strong> before VAT${smSame(tot,cost)?' (at cost — change the figure above to add a margin)':', '+fmtMoney(tot-cost)+(tot>cost?' over':' under')+' cost'}. The hire days are not touched. Press <strong>Create the client's invoice</strong> at the bottom.</span>
      ${dirty?`<button type="button" class="btn btn-edit" ${smBusy?'disabled':''} title="Puts the charge on the booking at these figures without making an invoice. It is then offered in ${esc(smScreen())}." onclick="smBillExtras('${esc(h.id)}',true)">Put on the booking, bill later</button>`:''}</div>`;}
  html+=`<div class="sm-foot"><span>${t.sDays!=null?`Supplier has charged <strong>${t.sDays} day${t.sDays===1?'':'s'}</strong>${t.sTo?' up to '+fmtUK(t.sTo):''} over ${t.invoices.length} invoice${t.invoices.length===1?'':'s'}`:'Supplier\'s days are not all printed'}; the client has been billed <strong>${t.cDays} day${t.cDays===1?'':'s'}</strong>${t.cTo?' up to '+fmtUK(t.cTo):''}. Changing a rate here changes what is billed from now on — days already invoiced stay as they were.</span><button type="button" class="btn btn-edit" onclick="smGoBill('hire','${esc(h.id)}')">Open ${esc(smScreen())}</button></div></div>`;
  return html;
}

function smRender(){
  const el=document.getElementById('si-match');if(!el||typeof siEdit==='undefined'||!siEdit)return;
  const jobs=[];siEdit.lines.forEach(l=>{if(l.match&&l.match.id&&!jobs.some(x=>x.kind===l.match.kind&&x.id===l.match.id))jobs.push({kind:l.match.kind,id:l.match.id});});
  const head='<div class="form-section-label">Jobs on the system</div>';
  if(!smLoaded){el.innerHTML=jobs.length?head+'<div class="bill-empty">Loading the jobs…</div>':'';return;}
  if(!jobs.length){el.innerHTML=head+`<div class="bill-empty">${siEdit.lines.length?'No line is matched to a booking or movement. If this invoice is for one, use “Match to a job…” under the line.':'Add a line for each charge, then match it to the booking or movement it is for.'}</div>`;return;}
  el.innerHTML=head+jobs.map(x=>x.kind==='movement'?smMoveCard(x.id):smHireCard(x.id)).join('');
}

// ── Putting a figure right on the job ──
function smVatPct(m){
  const S=smSupps(m),vatable=smMoveCost(m)+(Number(m.markup_flat)||0)+S.filter(s=>(s.vat_status||'full')==='full').reduce((a,s)=>a+smMoveSuppCharge(s),0),v=parseFloat(m.vat_total);
  const p=vatable>0&&v>0?Math.round(v/vatable*1000)/10:20;return isFinite(p)&&p>0&&p<=25?p:20;
}
// The totals a movement keeps, worked out the way the movement form does.
function smMoveStored(m,pct){
  const S=smSupps(m),vatable=smMoveCost(m)+(Number(m.markup_flat)||0)+S.filter(s=>(s.vat_status||'full')==='full').reduce((a,s)=>a+smMoveSuppCharge(s),0),exempt=S.filter(s=>s.vat_status==='outside_of_scope').reduce((a,s)=>a+smMoveSuppCharge(s),0);
  const vat=vatable*pct/100,quote=vatable+exempt+vat,fuel=Number(m.actual_fuel_cost)||0,mk=fuel*(Number(m.fuel_markup_pct)||0)/100;
  return {vat_total:billR2(vat),quote_total:billR2(quote),fuel_markup_amount:fuel>0?billR2(mk):null,invoice_total:fuel>0?billR2(quote+(fuel+mk)*(1+pct/100)):null};
}
function smNewSuppId(){return 'sp-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);}
function smSpread(kind,j){ // the same job as other screens hold it
  const pools=kind==='hire'?[typeof allHires!=='undefined'?allHires:null,typeof brHires!=='undefined'?brHires:null]:[typeof allMovements!=='undefined'?allMovements:null,typeof brMoves!=='undefined'?brMoves:null];
  pools.forEach(p=>{const o=p&&p.find(x=>x.id===j.id);if(o)Object.assign(o,j);});
}
async function smFresh(kind,id){
  const sel=kind==='hire'?'covase_hires?select=id,job_ref,customer,client_account_id,driver,vehicle_reg,supplier,reference,start_date,end_date,hire_status,billing_status,cost_per_day,upsell_per_day,rft_per_day,vat_status,supplementaries,replaces_hire_id,invoiced_to,preferred_start_time,collection_time&id=eq.':'covase_movements?select=*&id=eq.';
  const j=(await sbReq(sel+encodeURIComponent(id)))[0];if(!j)throw new Error('that job is no longer there');
  const pool=kind==='hire'?smHires:smMoves,n=pool.findIndex(x=>x.id===id);if(n>=0)pool[n]=j;else pool.push(j);return j;
}
async function smApply(kind,id,key){
  if(smBusy||!siEdit)return;smBusy=true;
  try{
    if(!(await siSave(null,true)))return;                // the match itself is saved first
    const j=await smFresh(kind,id),c=kind==='hire'?smHireCheck(j):smMoveCheck(j),r=c.rows.find(x=>x.key===key);
    if(!r||(r.state!=='diff'&&r.state!=='missing')){siRenderLines();toast('Nothing to change — it already agrees','success');return;}
    const tbl=kind==='hire'?'covase_hires':'covase_movements',body={updated_at:new Date().toISOString()};let link=null,said='';
    if(kind==='movement'){
      if(c.onInv.length){toast('This job is already on an invoice — it was not changed','error');siRenderLines();return;}
      const pct=smVatPct(j),S=smSupps(j).map(s=>Object.assign({},s));
      if(key==='job'){body.price_override=r.theirs;said='Job price is now '+fmtMoney(r.theirs);}
      else if(key==='fuel'){body.actual_fuel_cost=r.theirs;if(j.fuel_markup_pct==null)body.fuel_markup_pct=0;said='Fuel of '+fmtMoney(r.theirs)+' is on the job';}
      else{
        const x=r.lines[0],at=r.supp?smSupps(j).indexOf(r.supp):-1;
        if(at>=0){const old=S[at],was=billR2(parseFloat(old.cost_amount)||0);if(smSame(smMoveSuppCharge(old),was))old.upsell_amount=r.theirs;old.cost_amount=r.theirs;if(!old.id)old.id=smNewSuppId();link={l:x.l,supp:old.id};}
        else{const s={id:smNewSuppId(),type:'Other',notes:smTidy(x.l.description)||null,vat_status:x.l.vat_exempt?'outside_of_scope':'full',cost_amount:r.theirs,upsell_amount:r.theirs,src:{inv:x.r.id,line:x.l.id}};S.push(s);link={l:x.l,supp:s.id};}
        body.supplementaries=S;said=(smTidy(x.l.description)||'Extra charge')+' is on the job at '+fmtMoney(r.theirs);
      }
      Object.assign(body,smMoveStored(Object.assign({},j,body),pct));
    }else{
      if(r.kind==='days'){if(r.rate==null)return;body.cost_per_day=r.rate;said='Cost is now '+smRate(r.rate)+' a day';}
      else if(r.kind==='rft'){if(r.per==null)return;body.rft_per_day=r.per;said='RFT is now '+smRate(r.per)+' a day';}
      else{
        const S=smSupps(j).map(s=>Object.assign({},s)),x=r.x,at=r.supp?smSupps(j).indexOf(r.supp):-1,p=x.l.match.part;
        if(at>=0){S[at].cost_amount=r.theirs;if(!S[at].id)S[at].id=smNewSuppId();link={l:x.l,supp:S[at].id};}
        else{const s={id:smNewSuppId(),type:p==='delivery'?'Delivery':p==='collection'?'Collection':'Other',notes:p==='extra'?(smTidy(x.l.description)||null):null,vat_status:x.l.vat_exempt?'outside_of_scope':'full',cost_amount:r.theirs,upsell_amount:0,src:smSrc(x)};
          if(p==='extra'&&(x.l.period_from||x.r.invoice_date))s.date=x.l.period_from||x.r.invoice_date;S.push(s);link={l:x.l,supp:s.id};}
        body.supplementaries=S;said=r.label+' is on the booking at '+fmtMoney(r.theirs);
      }
    }
    await sbReq(tbl+'?id=eq.'+encodeURIComponent(id),{method:'PATCH',body,prefer:'return=minimal'});
    Object.assign(j,body);smSpread(kind,j);
    if(link&&link.l.match){link.l.match.supp=link.supp;await siSave(null,true);}
    toast(said,'success');if(typeof updateBadges==='function')updateBadges();
  }catch(e){toast('Could not change the '+(kind==='hire'?'booking':'job')+' — '+billErr(e),'error');}
  finally{smBusy=false;if(siEdit)siRenderLines();}
}
async function smMoveOn(id){
  if(smBusy)return;smBusy=true;
  try{await sbReq('covase_movements?id=eq.'+encodeURIComponent(id)+'&movement_status=in.(quoted,booked,in_progress)',{method:'PATCH',body:{movement_status:'completed_pending_fuel',updated_at:new Date().toISOString()},prefer:'return=minimal'});
    const j=await smFresh('movement',id);smSpread('movement',j);toast('Moved to Awaiting invoice','success');if(typeof updateBadges==='function')updateBadges();}
  catch(e){toast('Could not move it — '+billErr(e),'error');}
  finally{smBusy=false;if(siEdit)siRenderLines();}
}
// Short hires are billed from Ready to bill (monthly for some clients): go there showing only this client.
async function smGoBill(kind,id){
  let key=null;
  if(siEdit){
    const n=smNext(siEdit.row,siEdit.lines),hit=kind==='hire'?(n.hires.find(x=>x.h.id===id)||n.hires.find(x=>x.open)||n.hires[0]):(n.moves[0]||null),j=hit&&(hit.h||hit.m);
    const ck=x=>x.client_account_id||('name:'+(x.customer||'?'));
    if(j)key=ck(j);
    // One invoice for several clients' hires (no booking named): show every client, not just the first.
    if(kind==='hire'&&!id){const ks=[...new Set(n.hires.filter(x=>x.open>x.xopen).map(x=>ck(x.h)))];if(ks.length>1)key=null;}
    if(!(await siSave(siEdit.row.status!=='approved'?'approved':null,true)))return;
  }
  siClose();showView('hires-recharge');
  if(typeof brOnly!=='undefined')brOnly=key;
  if(typeof brSetTab==='function')brSetTab(kind==='hire'?'hires':'moves');
}
async function smGoDraft(){
  if(!siEdit)return;const n=smNext(siEdit.row,siEdit.lines),d=n.invs.find(i=>i.status==='draft');if(!d)return;
  if(!(await siSave(null,true)))return;
  siGoInvoice(d.id);
}
// The client's invoice for a matched movement, made here — the same draft Ready to bill would make.
async function smBillMoves(){
  if(smBusy||!siEdit)return;
  const list=smNext(siEdit.row,siEdit.lines).moves;if(!list.length)return;
  const diffs=list.reduce((s,x)=>s+x.diffs,0);
  if(diffs&&!confirm('The supplier\'s figures and the job do not agree in '+diffs+' place'+(diffs===1?'':'s')+' (see “Jobs on the system”). The client\'s invoice is made from what is on the job.\n\nCreate it anyway?'))return;
  smBusy=true;siFoot();
  try{
    if(!(await siSave(siEdit.row.status!=='approved'?'approved':null,true)))return;
    await loadBillingData();
    const ids=[];
    for(const x of list){
      let m=await smFresh('movement',x.m.id);
      if(billLinksFor('movement_id',m.id).length)continue;            // a colleague got there first
      if(['quoted','booked','in_progress'].includes(m.movement_status)){
        await sbReq('covase_movements?id=eq.'+encodeURIComponent(m.id)+'&movement_status=in.(quoted,booked,in_progress)',{method:'PATCH',body:{movement_status:'completed_pending_fuel',updated_at:new Date().toISOString()},prefer:'return=minimal'});
        m=await smFresh('movement',m.id);
      }
      smSpread('movement',m);
      const acc=brAcc(m.client_account_id),base=Object.assign(billAccountDefaults(acc,'Vehicle movement'),{source:'movement'});if(!acc){base.bill_to_name=m.customer||'';base.customer=base.bill_to_name;}
      // As in Ready to bill: the job's customer reference is the invoice's PO number and is not repeated on the line.
      const ref=String(m.customer_reference||'').trim();
      ids.push(await billCreateDraft(Object.assign(base,{title:`Vehicle movement – ${m.vehicle_reg||''} ${m.pickup_town||''} to ${m.dropoff_town||''}`.replace(/\s+/g,' ').trim()},ref?{po_number:ref}:{}),brMoveLines(m,!!ref)));
    }
    await loadBillingData();if(typeof updateBadges==='function')updateBadges();
    if(!ids.length){toast('Already on an invoice — nothing new was made','success');return;}
    siClose();
    if(ids.length===1){toast('Draft invoice created — check it, then issue','success');billOpen(ids[0]);}
    else toast(ids.length+' draft invoices created — find them under '+(typeof sbLabel==='function'?sbLabel('outgoing'):'Invoices')+' → Drafts','success');
  }catch(e){toast('Could not create the draft — '+billErr(e),'error');}
  finally{smBusy=false;if(siEdit)siRenderLines();}
}
// Extra charges on a booking, billed to the client from here in one press (Simon, 14 Dec 2026). For each booking:
// the charges go on the booking (cost = the supplier's figure, upsell = what he set above it), each remembering
// this invoice so a second upload of the same PDF finds them, then one draft is made with those charges only.
// id = one booking, or none for every booking this invoice has open extras on. later = booking only, no draft.
async function smBillExtras(id,later){
  if(smBusy||!siEdit)return;smBusy=true;siFoot();
  try{
    if(!(await siSave(!later&&siEdit.row.status!=='approved'?'approved':null,true)))return;
    const targets=id?[id]:smNext(siEdit.row,siEdit.lines).hires.filter(x=>x.xopen).map(x=>x.h.id),made=[];let put=0;
    for(const hid of targets){
      const j=await smFresh('hire',hid);if(j.billing_status==='direct')continue;
      const rows=smHireCheck(j).rows.filter(smXOpen);if(!rows.length)continue;
      const was=smSupps(j),S=was.map(s=>Object.assign({},s)),want=[];
      rows.forEach(r=>{
        const x=r.x,charge=smXCharge(r);let s=r.supp?S[was.indexOf(r.supp)]:null;
        if(!s){s={id:smNewSuppId(),type:'Other',notes:smTidy(x.l.description)||null,vat_status:x.l.vat_exempt?'outside_of_scope':'full'};const d=x.l.period_from||x.r.invoice_date;if(d)s.date=d;S.push(s);}
        if(!s.id)s.id=smNewSuppId();
        s.cost_amount=r.theirs;s.upsell_amount=billR2(charge-r.theirs);s.src=smSrc(x);
        x.l.match.supp=s.id;want.push(s.id);delete smX[r.key];
      });
      await sbReq('covase_hires?id=eq.'+encodeURIComponent(hid),{method:'PATCH',body:{supplementaries:S,updated_at:new Date().toISOString()},prefer:'return=minimal'});
      j.supplementaries=S;smSpread('hire',j);put+=want.length;
      if(!later){const d=await brBillSupps(j,want);if(d)made.push(d);}
    }
    await siSave(null,true);                              // the lines now point at their charges on the booking
    if(typeof updateBadges==='function')updateBadges();
    if(later){toast(put?put+' charge'+(put===1?' is':'s are')+' on the booking — bill '+(put===1?'it':'them')+' from '+smScreen()+' when you are ready':'Nothing to add','success');return;}
    if(!made.length){toast('Already on an invoice — nothing new was made','success');return;}
    siClose();
    if(made.length===1){toast('Draft invoice created — check it, then issue','success');billOpen(made[0]);}
    else toast(made.length+' draft invoices created — find them under '+(typeof sbLabel==='function'?sbLabel('outgoing'):'Invoices')+' → Drafts','success');
  }catch(e){toast('Could not bill the extra charges — '+billErr(e),'error');}
  finally{smBusy=false;if(siEdit)siRenderLines();}
}
// Deleting a supplier invoice: the charges it put on bookings that no client has been billed for would be left
// behind (and were added again when the PDF was uploaded again). Offer to take them off. Returns false to stop.
async function smBeforeDelete(row){
  try{await smLoad();}catch(e){return true;}
  const hit=[];smHires.forEach(h=>{const n=smSupps(h).filter(s=>s.src&&s.src.inv===row.id&&!s.billed_elsewhere&&!(s.id&&billLinks.some(l=>l.hire_id===h.id&&l.supp_id===s.id&&billLive(l.invoice_id)))).length;if(n)hit.push({h,n});});
  if(!hit.length)return true;
  const n=hit.reduce((s,x)=>s+x.n,0);
  if(!confirm('This invoice put '+n+' charge'+(n===1?'':'s')+' on '+hit.map(x=>x.h.job_ref||'a booking').join(', ')+' that the client has not been billed for.\n\nOK = take '+(n===1?'it':'them')+' off the booking too.\nCancel = leave '+(n===1?'it':'them')+' on the booking.'))return true;
  for(const x of hit){
    const j=await smFresh('hire',x.h.id),S=smSupps(j).filter(s=>!(s.src&&s.src.inv===row.id&&!s.billed_elsewhere&&!(s.id&&billLinks.some(l=>l.hire_id===j.id&&l.supp_id===s.id&&billLive(l.invoice_id)))));
    await sbReq('covase_hires?id=eq.'+encodeURIComponent(j.id),{method:'PATCH',body:{supplementaries:S,updated_at:new Date().toISOString()},prefer:'return=minimal'});
    j.supplementaries=S;smSpread('hire',j);
  }
  return true;
}
async function smOpenJob(kind,id){
  if(siEdit&&!(await siSave(null,true)))return;
  siClose();
  try{
    if(kind==='hire'){if(!(allHires||[]).some(x=>x.id===id))await loadHires();if(!(allHires||[]).some(x=>x.id===id)){toast('That booking is older than the ones Bookings loads — search for it there','error');return;}showView('hires-pipeline');openEditHire(id);}
    else{if(!(allMovements||[]).some(x=>x.id===id))await loadMovements();showView('movements');openEditMovement(id);}
  }catch(e){toast('Could not open it — '+billErr(e),'error');}
}
// The client a matched invoice would be rebilled to, when every matched job has the same one.
function smClientOf(lines){const ids=[...new Set(lines.map(l=>{const j=l.match&&l.match.id?smJob(l.match.kind,l.match.id):null;return j&&j.client_account_id;}).filter(Boolean))];return ids.length===1?ids[0]:'';}

// ── What happens next with a supplier invoice ──
// Simon, 11 Dec 2026: after an invoice was matched it was not clear how to bill it. One answer per invoice:
//   move   a matched movement is not on a client invoice        → create the client's invoice here
//   hire   a matched hire has days / charges the client has not been billed → Ready to bill, on that client
//   extra  the job is already invoiced but this supplier charged something that is not on it → rebill those lines
//   rebill lines that are for no job                             → rebill to a client, or "our own cost"
//   draft / billed  everything is on a client invoice            → nothing to do
//   own    marked as our own cost; wait = the jobs are not loaded yet
// Worked out from the invoice lines and the client invoices each time, never stored.
function smScreen(){return typeof sbLabel==='function'?sbLabel('hires-recharge'):'Ready to bill';}
function smNext(r,lines){
  lines=lines||siLines(r);
  const rebills=siRebills(r.id),own=r.sub_category==='no_rebill',jobs=[];
  lines.forEach(l=>{if(l.match&&l.match.id&&!jobs.some(x=>x.kind===l.match.kind&&x.id===l.match.id))jobs.push(l.match);});
  const o={code:'none',jobs,moves:[],hires:[],extra:[],loose:[],looseAll:false,gone:0,own,rebills,invs:rebills.slice()};
  const addInv=i=>{if(i&&!o.invs.includes(i))o.invs.push(i);},mine=x=>!!(x&&x.r&&x.r.id===r.id);
  if(jobs.length&&!smLoaded){o.code=own?'own':'wait';return o;}
  jobs.forEach(j=>{
    if(j.kind==='movement'){
      const m=smJob('movement',j.id);if(!m){o.gone++;return;}
      const c=smMoveCheck(m);
      if(!c.onInv.length){o.moves.push({m,c,before:['quoted','booked','in_progress'].includes(m.movement_status),diffs:c.rows.filter(q=>q.state==='diff'||q.state==='missing').length+(c.dupe?1:0)});return;}
      c.onInv.forEach(addInv);
      if(!rebills.length&&!own)c.rows.forEach(q=>{if(q.state==='missing')q.lines.forEach(x=>{if(mine(x)&&!o.extra.includes(x.l))o.extra.push(x.l);});});
    }else{
      const h=smJob('hire',j.id);if(!h){o.gone++;return;}
      const c=smHireCheck(h),t=c.tot,whole=!!(t.last&&t.cTo&&t.cTo>=t.last),direct=h.billing_status==='direct';let open=0,diffs=0,xopen=0;
      c.rows.forEach(q=>{
        if(q.kind==='rft'){if(q.state==='diff'||q.state==='missing')diffs++;return;}
        if(!mine(q.x))return;
        const xo=smXOpen(q);                             // an extra still to bill: handled here, never a "difference"
        if(!xo&&(q.state==='diff'||q.state==='missing'||q.dayDiff))diffs++;
        if(xo){open++;xopen++;return;}
        if(q.kind==='days'){if(q.cd)q.cd.invs.forEach(addInv);if(!(q.w?(q.cd&&q.cd.days>=q.w.days):whole))open++;}
        else if(q.link)addInv(billInv(q.link.invoice_id));
        else if(!(q.supp&&q.supp.billed_elsewhere))open++;
      });
      o.hires.push({h,c,open:direct?0:open,xopen:direct?0:xopen,diffs,direct});
    }
  });
  if(!rebills.length&&!own){
    const valued=lines.filter(l=>Number(l.net));
    o.loose=valued.filter(l=>!(l.match&&l.match.id));
    o.looseAll=!valued.length&&!jobs.length&&Number(r.subtotal)>0;
  }
  const drafts=o.invs.filter(i=>i.status==='draft');
  o.code=o.moves.length?'move':o.hires.some(x=>x.open>x.xopen)?'hire':o.hires.some(x=>x.xopen)?'hx':o.extra.length?'extra':(o.loose.length||o.looseAll)?'rebill':drafts.length?'draft':o.invs.length?'billed':own?'own':'none';
  return o;
}
// The same thing in words, at the top of the supplier invoice window.
function smNextHtml(n){
  if(!n||!siEdit)return '';
  const r=siEdit.row,P=n=>n===1?'':'s',sum=ls=>fmtMoney(ls.reduce((s,l)=>s+smNet(l),0)),job=(kind,j)=>`<strong>${esc(j.job_ref||(kind==='hire'?'The booking':'The movement'))}</strong>${j.customer?' for '+esc(j.customer):''}`;
  const inv=list=>list.map(i=>`<a href="#" onclick="event.preventDefault();siGoInvoice('${i.id}')">${i.status==='draft'?'a draft invoice':'invoice '+esc(billNo(i))}</a>${i.bill_to_name?' to '+esc(i.bill_to_name):''}`).join(', ');
  const also=!siEdit.rebill&&n.code!=='rebill'&&n.code!=='extra'&&n.code!=='wait'&&!(n.code==='own'&&!n.jobs.length)?` <a href="#" class="si-next-alt" onclick="event.preventDefault();siRebillToggle()">Rebill lines to a client by hand</a>`:'';
  const appr=r.status!=='approved'&&['move','hire','hx','extra','rebill'].includes(n.code)?' The button also approves this invoice.':'';
  let cls='todo',t='';
  switch(n.code){
    case 'wait':cls='';t='Looking up the jobs this invoice is matched to…';break;
    case 'own':cls='';t=`Our own cost — nothing to bill to a client. <a href="#" onclick="event.preventDefault();siNoRebill(false)">It does need billing</a>`;break;
    case 'move':t=n.moves.map(x=>`${job('movement',x.m)} has not been billed to the client yet. ${x.diffs?`<span class="warn">The supplier's figures and the job differ in ${x.diffs} place${P(x.diffs)} — check “Jobs on the system” below first.</span>`:'Everything the supplier charged is on the job.'}${x.before?' It is still at '+esc(smStatus('movement',x.m))+' and will be moved on to Awaiting invoice.':''}`).join('<br>')+` <strong>Create the client's invoice</strong> makes the draft and opens it.`;break;
    case 'hx':t=n.hires.filter(x=>x.xopen).map(x=>{const xs=x.c.rows.filter(smXOpen);return `${job('hire',x.h)}${x.h.driver?' ('+esc(x.h.driver)+')':''}: ${xs.length===1?'an extra charge':xs.length+' extra charges'} the client has not been billed for — ${esc(xs.map(q=>q.label).join(', '))} (${fmtMoney(xs.reduce((s,q)=>s+q.theirs,0))} from the supplier).`;}).join('<br>')+` <strong>Create the client's invoice</strong> puts ${n.hires.reduce((s,x)=>s+x.xopen,0)===1?'it':'them'} on the booking and on a draft of ${n.hires.reduce((s,x)=>s+x.xopen,0)===1?'its':'their'} own. The hire days are not touched. To add a margin first, change the client's figure under “Jobs on the system” below.`;break;
    case 'hire':t=n.hires.filter(x=>x.open>x.xopen).map(x=>{const q=x.c.tot;return `${job('hire',x.h)}${x.h.driver?' ('+esc(x.h.driver)+')':''}: the client has ${q.cTo?'been billed to '+fmtUK(q.cTo):'not been billed yet'}${q.sTo?'; the supplier has invoiced to '+fmtUK(q.sTo):''}. ${x.diffs?`<span class="warn">The supplier's figures and the booking differ in ${x.diffs} place${P(x.diffs)} — check “Jobs on the system” below first.</span> `:''}`;}).join('<br>')+`What is left goes on the client's next hire invoice, made from <strong>${esc(smScreen())}</strong>.`+(()=>{const xs=[];n.hires.forEach(x=>{if(x.xopen)x.c.rows.filter(smXOpen).forEach(q=>xs.push((x.h.job_ref||'a booking')+' '+(q.label.length>42?q.label.slice(0,40).trim()+'…':q.label)));});
      return xs.length?`<br>${xs.length===1?'One extra charge':xs.length+' extra charges'} on this invoice (${esc(xs.join(', '))}) can go to the client now, without waiting for the hire days: <strong>Bill the extra charges now</strong>.`:'';})();break;
    case 'extra':t=`The job is already on ${inv(n.invs.filter(i=>!n.rebills.includes(i)))||'a client invoice'}, but the supplier has charged ${sum(n.extra)} the client was not billed for: ${esc(n.extra.map(l=>smTidy(l.description)||'a charge').join(', '))}. <strong>Bill the extra to the client</strong> puts ${n.extra.length===1?'it':'them'} on a new draft.`;break;
    case 'rebill':t=n.jobs.length?`${n.loose.length} line${P(n.loose.length)} (${sum(n.loose)}) ${n.loose.length===1?'is':'are'} not for a booking or movement. Rebill ${n.loose.length===1?'it':'them'} to a client, or mark the invoice as our own cost.`:'This is not matched to a booking or movement. Either rebill it to a client, or mark it as our own cost if nobody is to be billed.';break;
    case 'draft':t=`On ${inv(n.invs)}. Open the draft to check it and issue it.`;break;
    case 'billed':cls='done';t=`Billed on ${inv(n.invs)}. Nothing more to do.`;break;
    default:return '';
  }
  if(n.gone)t+=` <span class="warn">${n.gone} matched job${P(n.gone)} ${n.gone===1?'is':'are'} no longer on the system.</span>`;
  return `<div class="bill-banner si-next ${cls}"><span class="si-next-h">Next step</span><div>${t}${appr}${also}</div></div>`;
}

// ── Supplier invoices dropped onto Ready to bill ──
// The same reader and the same window, opened over the top: closing it lands back on the job, ready to bill.
(function(){
  const v=document.getElementById('view-hires-recharge');if(!v)return;
  const pdfs=dt=>dt&&[...dt.types].includes('Files'),over=on=>{const d=document.getElementById('br-drop');if(d)d.classList.toggle('over',on);};
  v.addEventListener('dragover',e=>{if(brTab!=='lic'&&pdfs(e.dataTransfer)){e.preventDefault();over(true);}});
  v.addEventListener('dragleave',e=>{if(e.target===v||!v.contains(e.relatedTarget))over(false);});
  v.addEventListener('drop',e=>{if(brTab==='lic'||!e.dataTransfer||!e.dataTransfer.files.length)return;e.preventDefault();over(false);siUpload(e.dataTransfer.files);});
})();

// ── On the other screens ──
// Supplier invoices list: the jobs an invoice is matched to.
function smListCell(r){
  const refs=smRefsOf(r);if(!refs.length)return '';
  return '<div class="sm-refs">'+refs.map(m=>`<span class="badge badge-sm sm-ref">${esc(m.ref||(m.kind==='hire'?'Booking':'Movement'))}</span>`).join(' ')+'</div>';
}
// "Rebilled on" column: client invoices the matched jobs are on.
function smJobInvoices(r){
  const ids=new Set();smRefsOf(r).forEach(m=>billLinksFor(m.kind==='hire'?'hire_id':'movement_id',m.id).forEach(l=>ids.add(l.invoice_id)));
  return [...ids].map(billInv).filter(Boolean);
}
// Ready to bill → Movements: what the supplier has invoiced for the job.
function smBillCell(m){
  const all=smFor('movement',m.id);if(!all.length)return '<span class="sub">not in yet</span>';
  const c=smMoveCheck(m);
  return `${[...new Set(all.map(x=>x.r))].map(r=>`<a href="#" onclick="event.preventDefault();smOpenInvoice('${esc(r.id)}')">${esc(r.invoice_number||r.vendor||'invoice')}</a>`).join(', ')}<div class="sub">${fmtMoney(c.theirs)}${c.ok?' · agrees':''}</div>${c.ok?'':'<div class="sub warn">differs from the job — check</div>'}`;
}
// Ready to bill → Short hires: how far the supplier's invoices run.
function smBillHire(h){const t=smFor('hire',h.id);if(!t.length)return '';const d=t.filter(x=>x.l.match.part==='days'&&x.l.period_to).map(x=>x.l.period_to).sort().pop();return `<div class="sub">${esc(h.supplier||'Supplier')} has invoiced${d?' to '+fmtUK(d):''}</div>`;}
async function smOpenInvoice(id){if(!(allInvoices||[]).some(x=>x.id===id))await loadSupplierInvoices();siOpen(id);}

// ── Jobs without a supplier invoice (and how each side stands) ──
function smSinceDefault(){const s=(billSettings&&billSettings.start_date)||billToday();return billAddDays(s.slice(0,8)+'01',-1).slice(0,8)+'01';}
function smSetSince(v){smSince=v||smSinceDefault();renderSupplierInvoices();}
function smGapsHtml(){
  if(!smLoaded){smLoad().then(()=>{if(siFilter==='gaps')renderSupplierInvoices();}).catch(e=>{const el=document.getElementById('si-list');if(el)el.innerHTML=`<div class="empty-state">Could not load the jobs — ${esc(e.message)}</div>`;});return '<div class="empty-state">Loading the jobs…</div>';}
  if(!smSince)smSince=smSinceDefault();
  const today=billToday(),inv=x=>[...new Set(x.map(y=>y.r))].map(r=>`<a href="#" onclick="event.preventDefault();siOpen('${esc(r.id)}')">${esc(r.invoice_number||r.vendor||'invoice')}</a>`).join(', ');
  const moves=smMoves.filter(m=>['completed_pending_fuel','invoiced','paid'].includes(m.movement_status)&&m.movement_date&&m.movement_date>=smSince).map(m=>({m,c:smMoveCheck(m)})).sort((a,b)=>a.m.movement_date<b.m.movement_date?1:-1);
  const hires=smHires.filter(h=>h.billing_status!=='direct'&&h.start_date&&h.start_date<=today&&['active','offhired'].includes(h.hire_status)&&(!h.end_date||h.end_date>=smSince)).map(h=>({h,t:smHireTotals(h)})).sort((a,b)=>(a.h.customer||'').localeCompare(b.h.customer||'')||(a.h.start_date<b.h.start_date?1:-1));
  const mState=x=>!x.c.all.length?'<span class="warn">No supplier invoice yet</span>':x.c.ok?'<span class="sm-ok">Agrees</span>':'<span class="warn">Differs — open the invoice</span>';
  const hState=x=>{const t=x.t,h=x.h;if(!t.invoices.length)return '<span class="warn">No supplier invoice yet</span>';
    const done=h.hire_status==='offhired'&&t.last&&t.sTo&&t.sTo>=t.last&&t.cTo&&t.cTo>=t.last;
    if(done&&t.sDays!=null)return t.sDays===t.cDays?`<span class="sm-ok">Agrees — ${t.sDays} days</span>`:`<span class="warn">Client billed ${t.cDays} days, supplier charged ${t.sDays}</span>`;
    if(t.sTo&&t.cTo&&t.cTo>t.sTo)return `<span class="sub">Client billed ahead of the supplier (to ${fmtUK(t.cTo)}; supplier to ${fmtUK(t.sTo)})</span>`;
    if(t.sTo&&(!t.cTo||t.sTo>t.cTo))return `<span class="warn">Supplier has invoiced to ${fmtUK(t.sTo)}; client ${t.cTo?'only to '+fmtUK(t.cTo):'not billed yet'}</span>`;
    return '<span class="sub">In step so far</span>';};
  const mNo=moves.filter(x=>!x.c.all.length).length,hNo=hires.filter(x=>!x.t.invoices.length).length;
  let h=`<div class="notes-box">Every movement that has been done and every hire that has been out since <input type="date" class="br-in" value="${smSince}" onchange="smSetSince(this.value)">, with what the supplier has invoiced (from the supplier invoices matched to it) beside what the client has been billed. <strong>${mNo}</strong> movement${mNo===1?'':'s'} and <strong>${hNo}</strong> hire${hNo===1?'':'s'} have no supplier invoice matched yet.</div>`;
  h+=`<div class="br-client"><div class="br-sub" style="border-top:none">Movements</div>${moves.length?`<table class="bill-table sm-gaps"><thead><tr><th>Job</th><th>Date</th><th>Vehicle</th><th>Client</th><th>Supplier</th><th class="num">Cost on the job</th><th class="num">Supplier invoiced</th><th class="num">Billed to client</th><th></th></tr></thead><tbody>${moves.map(x=>{const m=x.m,c=x.c,cost=billR2(smMoveCost(m)+(Number(m.actual_fuel_cost)||0)+smSupps(m).reduce((s,q)=>s+(parseFloat(q.cost_amount)||0),0));
      return `<tr><td><strong>${esc(m.job_ref||'')}</strong><div class="sub">${esc(smStatus('movement',m))}</div></td><td>${fmtUK(m.movement_date)}</td><td>${esc(m.vehicle_reg||'—')}</td><td>${esc(m.customer||'—')}</td><td>${esc(m.supplier||'—')}</td><td class="num">${fmtMoney(cost)}</td><td class="num">${c.all.length?fmtMoney(c.theirs)+'<div class="sub">'+inv(c.all)+'</div>':'—'}</td><td class="num">${c.billed.length?fmtMoney(c.clientTotal)+'<div class="sub">'+smOnInvText(c.onInv)+'</div>':'<span class="sub">not yet</span>'}</td><td>${mState(x)}</td></tr>`;}).join('')}</tbody></table>`:'<div class="bill-empty" style="margin:12px 16px">No movements done since then.</div>'}</div>`;
  h+=`<div class="br-client"><div class="br-sub" style="border-top:none">Short hires</div>${hires.length?`<table class="bill-table sm-gaps"><thead><tr><th>Booking</th><th>Vehicle</th><th>Client</th><th>Supplier</th><th>On hire</th><th>Supplier has invoiced</th><th>Client has been billed</th><th></th></tr></thead><tbody>${hires.map(x=>{const b=x.h,t=x.t;
      return `<tr><td><strong>${esc(b.job_ref||'')}</strong><div class="sub">${esc(smStatus('hire',b))}</div></td><td>${esc(b.vehicle_reg||'—')}<div class="sub">${esc(b.driver||'')}</div></td><td>${esc(b.customer||'—')}</td><td>${esc(b.supplier||'—')}<div class="sub">${esc(b.reference||'')}</div></td><td>${fmtUK(b.start_date)} – ${b.end_date?fmtUK(b.end_date):'still out'}</td>
        <td>${t.invoices.length?(t.sDays!=null?t.sDays+' days':'days not printed')+(t.sTo?' to '+fmtUK(t.sTo):'')+'<div class="sub">'+fmtMoney(t.sNet)+' · '+inv(smFor('hire',b.id))+'</div>':'—'}</td><td>${t.cDays?t.cDays+' days'+(t.cTo?' to '+fmtUK(t.cTo):''):'<span class="sub">not yet</span>'}</td><td>${hState(x)}</td></tr>`;}).join('')}</tbody></table>`:'<div class="bill-empty" style="margin:12px 16px">No hires out since then.</div>'}</div>`;
  return h;
}
