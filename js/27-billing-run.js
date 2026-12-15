// ─── READY TO BILL: short hires and movements → draft invoices ───
// Simon, 9 Dec 2026. Replaces the old "Pending recharge" list.
//
// SHORT HIRES. Nothing is stored about "billed so far" on a hire: for each hire
// the screen works out the first day not yet covered by an invoice line (or by
// "already invoiced to", for what was billed before invoicing moved in here)
// and offers the days from there up to the "bill up to" date — by default the
// last day of last month, which is the Woodland Trust agreement: hire charges
// for a month are invoiced at the start of the next one, because days × rate
// is always known. Supplementary charges (damage, fuel, delivery…) are offered
// whenever one exists that is not on an invoice yet, so they follow a month
// later once the supplier has billed them.
//   Days are whole calendar days. The delivery day is always charged. The
//   collection day follows the setting (Invoices → Billing set-up): charged,
//   not charged, or "by the clock" — Fourways' rule as told to Simon, 10 Dec
//   2026: a day is 24 hours from the delivery time (09:00 to 09:00 = one day)
//   with 29 minutes' grace, so the collection day is charged only when the car
//   goes back more than 29 minutes later in the day than it was delivered.
//   With a time missing on the booking the day is charged and the row says so.
//   When a replacement car starts the day the old one goes back, that day is
//   charged once, on the new car. Checked against invoice 9149 line by line.
//   A client set to "one invoice for the month" gets every ticked row on one
//   draft (+ summary sheet); otherwise one draft per hire.
//   WHICH DAYS (Simon, 15 Dec 2026, after a Kendra hire was billed to month end
//   by mistake). Each client is billed one of two ways (Billing set-up →
//   covase_accounts.billing.hire_period): 'month_end' as above, or 'supplier' —
//   the hire is billed up to the last day the supplier's own invoices cover
//   (read from the supplier invoice lines matched to the booking as hire days),
//   as Kendra and most clients always were, in the supplier's 28-day blocks.
//   With no setting, a client on one invoice for the month is month end and
//   everyone else follows the supplier. A follow-the-supplier hire with no
//   supplier invoice for its unbilled days waits behind a link, with a
//   "Bill to month end anyway" button; the To date can still be overtyped.
// MOVEMENTS. Jobs at "Awaiting invoice" with no live invoice line: job price
// (override or base, + markup), each supplementary, and fuel + its markup.
// Issuing the invoice moves the job to Invoiced (25-billing.js).
let brTab='hires',brUpTo=null,brHires=[],brMoves=[],brRunLoaded=false,brSel={},brToOv={},brRateOv={},brShowOld=false,brShowWait=false,brBusy=false,brKeys=[],brOnly=null,brME={},brShowSup=false; // brOnly: show one client only (arriving from a supplier invoice)
// Until this screen has been opened, counts elsewhere (sidebar, dashboards) work from the bookings and movements already loaded.
function brPoolH(){return brRunLoaded?brHires:(typeof allHires!=='undefined'&&allHires||[]);}
function brPoolM(){return brRunLoaded?brMoves:(typeof allMovements!=='undefined'&&allMovements||[]).filter(m=>m.movement_status==='completed_pending_fuel');}
// Client keys can hold any character (a name with an apostrophe), so buttons carry a number instead.
function brKeyIx(k){let i=brKeys.indexOf(k);if(i<0){brKeys.push(k);i=brKeys.length-1;}return i;}

lsInjectView('view-hires-recharge',`
  <div class="topbar">
    <h1>Ready to bill</h1>
    <div class="bill-tabs"><button id="br-tab-hires" onclick="brSetTab('hires')">Short hires</button><button id="br-tab-moves" onclick="brSetTab('moves')">Movements</button><button id="br-tab-lic" onclick="brSetTab('lic')">Licence checks</button></div>
    <label class="br-upto" id="br-upto-wrap">Bill hire days up to <input type="date" id="br-upto" onchange="brUpTo=this.value||brDefaultUpTo();brToOv={};renderBillRun()"></label>
    <button class="topbar-btn" onclick="loadBillRun()">Refresh</button>
    <label class="topbar-btn" id="br-add-si" style="cursor:pointer" title="Add the supplier's invoice for a job here: it is read, matched and opened for you to check">+ Supplier invoice (PDF)<input type="file" accept="application/pdf,.pdf" multiple style="display:none" onchange="siUpload(this.files);this.value=''"></label>
  </div>
  <div class="content"><div class="bill-drop" id="br-drop">Got the supplier's invoice for one of these jobs? Drop the PDF here. It is read, matched to the job and opened for you to check, then you are back here to bill it.</div><div id="br-body"><div class="empty-state">Loading…</div></div></div>`);

function brDefaultUpTo(){const t=billToday();return billAddDays(t.slice(0,8)+'01',-1);}
function brSetTab(t){brTab=t;renderBillRun();}
function brAcc(id){return (allAccounts||[]).find(a=>a.id===id)||null;}
function brStart(acc){return (acc&&acc.billing&&acc.billing.bill_from)||billSettings.start_date||null;}
function brMode(acc){return acc&&acc.billing&&acc.billing.hire_mode==='monthly'?'monthly':'per_hire';}
// How a client's hire days are billed: 'month_end', or 'supplier' = up to where the supplier's invoices run.
function brPeriod(acc){const p=acc&&acc.billing&&acc.billing.hire_period;return p==='month_end'||p==='supplier'?p:(brMode(acc)==='monthly'?'month_end':'supplier');}
// The last day the supplier's invoices cover for a booking, counted the way the client is billed, and the
// invoice line it came from. A supplier's "to" date is where its 24-hour block ends, so it is normally not a
// charged day (28/09 – 26/10 is 28 days, to the 25th); when the line prints its days, those decide.
function brSup(h){
  if(typeof smFor!=='function'||!h.start_date)return null;
  let best=null;const last=brLastDay(h);
  smFor('hire',h.id).forEach(x=>{
    const l=x.l;if(!l.match||l.match.part!=='days'||!l.period_from||!l.period_to)return;
    const q=Number(l.quantity)>0&&Number.isInteger(Number(l.quantity))?Number(l.quantity):null;
    let to=l.period_to===l.period_from?l.period_to:billAddDays(l.period_to,-1);
    if(q){const byDays=billAddDays(l.period_from,q-1);if(byDays===l.period_to||byDays===billAddDays(l.period_to,-1))to=byDays;}
    if(h.end_date&&l.period_to>=h.end_date&&last)to=last;
    if(last&&to>last)to=last;
    if(to<h.start_date)return;
    if(!best||to>best.to)best={to,inv:x.r,from:l.period_from,until:l.period_to,q};
  });
  return best;
}
function brSupName(h,sup){return (sup&&sup.inv&&sup.inv.vendor)||h.supplier||'the supplier';}
function brRate(h){return billR2((Number(h.cost_per_day)||0)+(Number(h.upsell_per_day)||0)+(Number(h.rft_per_day)||0));}
function brSuppKey(s,n){return s&&s.id?s.id:'i'+n;}
function brSuppCharge(s){return billR2((parseFloat(s.cost_amount)||0)+(parseFloat(s.upsell_amount)||0));}
function brMax(a,b){return !a?b:!b?a:(a>b?a:b);}
function brClock(t){const m=/^(\d{1,2}):(\d{2})/.exec(String(t||''));return m?(+m[1])*60+(+m[2]):null;}
function brHHMM(t){return String(t||'').slice(0,5);}
// Is the collection day charged? {charged, note, check} — note is shown on the row, check marks a guess.
function brEndDay(h,pool){
  if(!h.end_date)return {charged:true,note:''};
  if((pool||brPoolH()).some(x=>x.replaces_hire_id===h.id&&x.hire_status!=='cancelled'&&x.start_date===h.end_date))return {charged:false,note:fmtUK(h.end_date)+' is charged on the replacement car'};
  const mode=billSettings.count_end_day;
  if(mode===false)return {charged:false,note:'collection day '+fmtUK(h.end_date)+' not charged'};
  if(mode!=='clock')return {charged:true,note:''};
  const d=brClock(h.preferred_start_time),c=brClock(h.collection_time);
  if(d==null||c==null)return {charged:true,check:true,note:'no '+(d==null&&c==null?'delivery or collection time':d==null?'delivery time':'collection time')+' on the booking — last day charged, check it'};
  const times='back '+brHHMM(h.collection_time)+', delivered '+brHHMM(h.preferred_start_time);
  return c>d+29?{charged:true,note:times}:{charged:false,note:'collection day '+fmtUK(h.end_date)+' not charged — '+times};
}
// Last day that is charged, or null while the car is still out.
function brLastDay(h,pool){
  if(!h.end_date)return null;
  const e=brEndDay(h,pool).charged?h.end_date:billAddDays(h.end_date,-1);
  return e<h.start_date?h.start_date:e;
}
// Latest day already covered: by an invoice line here (drafts count unless liveOnly) or by "already invoiced to".
function brCovered(h,issuedOnly){
  let c=h.invoiced_to||null;
  billLinks.forEach(l=>{if(l.hire_id!==h.id||l.line_type!=='hire'||!l.period_to||!billLive(l.invoice_id))return;if(issuedOnly&&billInv(l.invoice_id).status==='draft')return;c=brMax(c,l.period_to);});
  return c;
}
function brHireRow(h){
  if(!h.start_date||!['booked','active','offhired'].includes(h.hire_status)||h.billing_status==='direct')return null; // 'direct' = billed by the supplier, never by us
  const acc=brAcc(h.client_account_id),cov=brCovered(h),last=brLastDay(h);
  let from=brMax(h.start_date,brStart(acc));if(cov)from=brMax(from,billAddDays(cov,1));
  const mode=brPeriod(acc),sup=mode==='supplier'?brSup(h):null,me=mode==='supplier'&&!!brME[h.id];
  let to=brToOv[h.id]||(mode==='month_end'||me?brUpTo:(sup?sup.to:null)),wait='';
  if(last&&to&&to>last)to=last;
  if(mode==='supplier'&&(!to||from>to)){
    // Nothing from the supplier for these days yet: the hire waits, shown behind a link with the days it would
    // be billed to month end (or to today, for a hire that only has this month's days).
    if(brToOv[h.id])return null;
    to=brMax(brUpTo,billToday());if(last&&to>last)to=last;
    if(from>to)return null;
    wait=me?'nothing to bill up to '+fmtUK(brUpTo)+' — move the “Bill hire days up to” date, or type a To date':sup?'billed up to the last invoice from '+brSupName(h,sup)+' ('+fmtUK(sup.to)+') — waiting for the next one':'waiting for the invoice from '+brSupName(h,sup);
  }
  if(from>to)return null;
  const rate=brRateOv[h.id]!=null?brRateOv[h.id]:brRate(h),days=billSpan(from,to);
  return {key:'h:'+h.id,h,acc,from,to,days,rate,amount:billR2(days*rate),final:!!last&&to===last,first:from===h.start_date,end:brEndDay(h),mode,sup,me,waitSup:wait,typed:!!brToOv[h.id]};
}
// The note under a follow-the-supplier row's To date: where the date came from, and the way to the other choice.
function brPeriodNote(r){
  if(r.mode!=='supplier')return '';
  const id=esc(r.h.id),sup=r.sup,name=esc(brSupName(r.h,sup)),ref=sup?`${name}${sup.inv&&sup.inv.invoice_number?' '+esc(sup.inv.invoice_number):''}: ${fmtUK(sup.from)} – ${fmtUK(sup.until)}${sup.q?', '+sup.q+' day'+(sup.q===1?'':'s'):''}`:'';
  const toME=`<button class="btn btn-edit br-per" onclick="brSetME('${id}',true)">Bill to month end anyway</button>`,toSup=`<button class="btn btn-edit br-per" onclick="brSetME('${id}',false)">${sup?'Use the supplier’s dates':'Wait for the supplier’s invoice'}</button>`;
  if(r.waitSup)return `<div class="sub warn">${esc(r.waitSup.charAt(0).toUpperCase()+r.waitSup.slice(1))}</div>${r.me?toSup:toME}`;
  if(r.typed)return `<div class="sub">date typed by hand</div>${ref?`<div class="sub">${ref}</div>`:''}<button class="btn btn-edit br-per" onclick="brSetTo('${id}','')">Back to the suggested date</button>`;
  if(r.me)return `<div class="sub warn">month end, not the supplier’s dates</div>${ref?`<div class="sub">${ref}</div>`:''}${toSup}`;
  return `<div class="sub">from the supplier’s invoice</div><div class="sub">${ref}</div>${toME}`;
}
function brSetME(id,v){if(v)brME[id]=true;else delete brME[id];delete brToOv[id];delete brSel['h:'+id];renderBillRun();}
// When a supplementary charge is due (Simon, 9 Dec 2026). Delivery: the hire's first invoice, since it
// has happened. Collection (and the combined delivery/collection): only once the car has gone back, on
// the invoice that reaches its last day, because the fee can change if the collection address does.
// Anything else (tyre, fuel, fine, damage…): from its own date; with no date, as soon as it is on the booking.
// Returns '' when due, otherwise the reason it is waiting.
function brSuppWait(h,s){
  const t=String(s.type||'').toLowerCase();
  if(t.indexOf('collection')>=0){
    if(h.hire_status!=='offhired'||!h.end_date)return 'waits until the car has gone back';
    const d=brMax(s.date||null,h.end_date);
    return d>brUpTo?'car went back '+fmtUK(h.end_date)+', after '+fmtUK(brUpTo):'';
  }
  // A charge that has already happened is due, whatever month the hire days are being billed up to
  // (Simon, 14 Dec 2026: extras are billed straight away, hire days at month end).
  const d=s.date||(t==='delivery'?h.start_date:null),lim=brMax(brUpTo,billToday());
  if(!d||d<=lim)return '';
  return (t==='delivery'?'delivery ':'dated ')+fmtUK(d)+', after '+fmtUK(lim);
}
function brSuppRows(h){
  if(h.hire_status==='cancelled'||h.billing_status==='direct'||!Array.isArray(h.supplementaries))return [];
  const acc=brAcc(h.client_account_id),start=brStart(acc);
  return h.supplementaries.map((s,n)=>{
    const id=brSuppKey(s,n);
    if(billLinks.some(l=>l.hire_id===h.id&&l.supp_id===id&&billLive(l.invoice_id)))return null;
    return {key:'s:'+h.id+':'+id,h,acc,s,n,id,amount:brSuppCharge(s),elsewhere:!!s.billed_elsewhere,old:!!(h.end_date&&start&&h.end_date<billAddDays(start,-62))&&!s.src&&!(s.date&&s.date>=start),wait:brSuppWait(h,s)};
  }).filter(Boolean);
}
function brOn(r){return brSel[r.key]!==undefined?brSel[r.key]:(r.amount>0&&!r.elsewhere&&!r.old&&!r.wait&&!r.dupe&&!r.waitSup);}
function brReg(h){const r=String(h.vehicle_reg||'').toUpperCase().replace(/\s+/g,'');return /^TBC/.test(r)?'':r;}

async function loadBillRun(){
  const el=document.getElementById('br-body');
  try{
    if(!brUpTo)brUpTo=brDefaultUpTo();
    const [h,m]=await Promise.all([
      sbReq('covase_hires?select=id,job_ref,customer,client_account_id,driver,vehicle_reg,supplier,reference,start_date,end_date,hire_status,billing_status,cost_per_day,upsell_per_day,rft_per_day,vat_status,supplementaries,replaces_hire_id,invoiced_to,preferred_start_time,collection_time&hire_status=neq.cancelled&order=start_date.asc&limit=5000'),
      sbReq('covase_movements?select=*&movement_status=eq.completed_pending_fuel&order=movement_date.asc&limit=1000'),
      typeof loadSupplierInvoices==='function'?loadSupplierInvoices():loadBillingData(), // 28: also re-reads the supplier invoices, whose dates decide a follow-the-supplier hire's period
      typeof lbLoad==='function'?lbLoad().catch(e=>console.warn('licence checks',e)):null]); // 29-licence-billing.js
    brHires=h;brMoves=m;brRunLoaded=true;renderBillRun();if(typeof updateBadges==='function')updateBadges();
  }catch(e){if(el)el.innerHTML=`<div class="empty-state">Could not load — ${esc(e.message)}</div>`;}
}
function renderBillRun(){
  const el=document.getElementById('br-body');if(!el)return;
  const lc=typeof lbCounts==='function'?lbCounts():null,lt=document.getElementById('br-tab-lic');
  if(lt)lt.textContent='Licence checks'+(lc&&(lc.bill+lc.needs)?' ('+(lc.bill+lc.needs)+')':'');
  ['hires','moves','lic'].forEach(t=>{const b=document.getElementById('br-tab-'+t);if(b)b.classList.toggle('on',brTab===t);});
  const up=document.getElementById('br-upto');if(up&&brUpTo)up.value=brUpTo;
  document.getElementById('br-upto-wrap').style.visibility=brTab==='hires'?'visible':'hidden';
  ['br-drop','br-add-si'].forEach(id=>{const d=document.getElementById(id);if(d)d.style.display=brTab==='lic'||typeof siUpload!=='function'?'none':'';});
  if(!billLoaded){el.innerHTML='<div class="empty-state">Loading…</div>';return;}
  el.innerHTML=(brOnly&&brTab!=='lic'?brOnlyBar():'')+(brTab==='hires'?brHiresHtml():brTab==='lic'&&typeof lbHtml==='function'?lbHtml():brMovesHtml());
}
function brOnlyName(){const a=brAcc(brOnly);return a?a.company_name:String(brOnly||'').replace(/^name:/,'');}
function brOnlyBar(){return `<div class="bill-banner br-only"><span>Showing <strong>${esc(brOnlyName())}</strong> only.</span><button class="btn btn-edit" onclick="brOnly=null;renderBillRun()">Show every client</button></div>`;}
function brGroups(){
  const g={};
  const add=(r,kind)=>{const k=r.h.client_account_id||('name:'+(r.h.customer||'?'));(g[k]=g[k]||{key:k,acc:r.acc,name:(r.acc&&r.acc.company_name)||r.h.customer||'No client',hires:[],supps:[],hidden:[],waiting:[],swait:[]})[kind].push(r);};
  brHires.forEach(h=>{const r=brHireRow(h);if(r)add(r,r.waitSup&&!brShowSup?'swait':'hires');brSuppRows(h).forEach(s=>add(s,(s.elsewhere||s.old)?(brShowOld?'supps':'hidden'):s.wait?(brShowWait?'supps':'waiting'):'supps'));});
  // The same car on two bookings for the same days (a booking keyed twice, or a swap entered on both): flag both
  // rows and tick neither, so it cannot go out twice by accident — he picks the right one.
  Object.values(g).forEach(x=>x.hires.forEach(r=>{const reg=brReg(r.h);if(!reg)return;const o=x.hires.filter(q=>q!==r&&brReg(q.h)===reg&&q.from<=r.to&&r.from<=q.to);if(o.length)r.dupe=o.map(q=>q.h.job_ref||'another booking').join(', ');}));
  return Object.values(g).sort((a,b)=>a.name.localeCompare(b.name));
}
function brHiresHtml(){
  const groups=brGroups(),hiddenN=groups.reduce((s,g)=>s+g.hidden.length,0),waitN=groups.reduce((s,g)=>s+g.waiting.length,0),supN=groups.filter(g=>!brOnly||g.key===brOnly).reduce((s,g)=>s+g.swait.length+g.hires.filter(r=>r.waitSup).length,0),shown=groups.filter(g=>(g.hires.length||g.supps.length)&&(!brOnly||g.key===brOnly));
  const start=billSettings.start_date;
  let html=`<div class="notes-box">Hire days not yet on an invoice. A client billed <strong>to month end</strong> is offered days up to <strong>${fmtUK(brUpTo)}</strong>; a client that <strong>follows the supplier’s invoice</strong> is offered days up to where the supplier’s own invoice for the hire runs, and waits until that invoice is in (Invoices → Billing set-up says which way each client is billed)${start?`. Days before <strong>${fmtUK(start)}</strong> were invoiced the old way and are left out, unless the client has its own start date (Invoices → Billing set-up); "already invoiced to" sets it per hire`:''}. Extra charges: delivery goes on a hire's first invoice, collection once the car has gone back, anything else as soon as its date has come — untick the hire rows to bill extras on their own. Nothing is sent from here — each button makes a draft invoice for you to check.</div>`;
  if(!shown.length)html+=`<div class="empty-state">Nothing to bill${brOnly?' for '+esc(brOnlyName()):''} up to ${fmtUK(brUpTo)}.${brOnly?' Move the “Bill hire days up to” date later to bill this month\'s days.':''}</div>`;
  shown.forEach(g=>{
    const monthly=brMode(g.acc)==='monthly',rows=g.hires.concat(g.supps),on=rows.filter(brOn),tot=on.reduce((s,r)=>s+r.amount,0),nHire=new Set(on.map(r=>r.h.id)).size;
    html+=`<div class="br-client"><div class="br-head"><div><strong>${esc(g.name)}</strong><span class="br-mode">${monthly?'One invoice for the month'+(g.acc&&g.acc.billing&&g.acc.billing.summary_sheet?' + summary sheet':''):'One invoice per hire'}</span><span class="br-mode">${brPeriod(g.acc)==='month_end'?'Hire days to month end':'Hire days follow the supplier’s invoice'}</span></div>
      <div class="br-head-r"><span>${on.length} line${on.length===1?'':'s'} ticked · <strong>${fmtMoney(tot)}</strong> before VAT</span><button class="btn-primary-modal" ${on.length&&!brBusy?'':'disabled'} onclick="brCreateHires(${brKeyIx(g.key)})">${monthly||nHire<2?'Create draft invoice':'Create '+nHire+' draft invoices'}</button></div></div>`;
    if(g.hires.length)html+=`<table class="bill-table br-table"><thead><tr><th></th><th>Vehicle</th><th>Driver</th><th>From</th><th>To</th><th class="num">Days</th><th class="num">Rate / day</th><th class="num">Amount</th><th>Already invoiced to</th></tr></thead><tbody>${g.hires.map(r=>`<tr class="${brOn(r)?'':'off'}">
        <td><input type="checkbox" ${brOn(r)?'checked':''} ${r.waitSup?'disabled title="Waiting for the supplier’s invoice: use the button under the To date, or type a To date"':''} onchange="brTick('${r.key}',this.checked)"></td>
        <td><strong>${esc(r.h.vehicle_reg||'—')}</strong><div class="sub">${esc(r.h.job_ref||'')}${r.h.supplier?' · '+esc(r.h.supplier):''}</div>${typeof smBillHire==='function'?smBillHire(r.h):''}${r.dupe?`<div class="sub warn">Same car and days as ${esc(r.dupe)} — tick only one</div>`:''}</td><td>${esc(r.h.driver||'—')}</td>
        <td>${fmtUK(r.from)}${r.first?'<div class="sub">delivery</div>':''}</td>
        <td><input type="date" class="br-in" value="${r.to}" min="${r.from}" onchange="brSetTo('${r.h.id}',this.value)">${brPeriodNote(r)}${r.final?`<div class="sub">last day of hire</div>${r.end.note?`<div class="sub${r.end.check?' warn':''}">${esc(r.end.note)}</div>`:''}`:r.h.end_date?'':r.h.hire_status==='offhired'?'<div class="sub warn">marked off-hired but no end date — check the booking</div>':'<div class="sub">still out</div>'}</td>
        <td class="num">${r.days}</td>
        <td class="num"><input class="br-in br-rate" inputmode="decimal" value="${r.rate.toFixed(2)}" onchange="brSetRate('${r.h.id}',this.value)">${r.rate?'':'<div class="sub warn">no day rate</div>'}</td>
        <td class="num"><strong>${fmtMoney(r.amount)}</strong><div class="sub">${r.h.vat_status==='outside_of_scope'?'no VAT':'+ VAT'}</div></td>
        <td><input type="date" class="br-in" value="${r.h.invoiced_to||''}" title="If this hire was invoiced outside ORBIS up to a date, put it here" onchange="brSetInvoicedTo('${r.h.id}',this.value)"></td></tr>`).join('')}</tbody></table>`;
    if(g.supps.length)html+=`<div class="br-sub">Supplementary charges</div><table class="bill-table br-table"><thead><tr><th></th><th>Driver</th><th>Vehicle</th><th>Charge</th><th>Notes</th><th class="num">Amount</th><th></th></tr></thead><tbody>${g.supps.map(r=>`<tr class="${brOn(r)?'':'off'}">
        <td><input type="checkbox" ${brOn(r)?'checked':''} ${r.elsewhere?'disabled':''} onchange="brTick('${r.key}',this.checked)"></td>
        <td>${esc(r.h.driver||'—')}</td><td>${esc(r.h.vehicle_reg||'—')}<div class="sub">${esc(r.h.job_ref||'')}</div></td><td>${esc(r.s.type||'Other')}${r.s.date?`<div class="sub">${fmtUK(r.s.date)}</div>`:''}</td><td class="sub">${esc(r.s.notes||'')}${r.wait&&!r.elsewhere?`<div class="warn">Not due yet — ${esc(r.wait)}</div>`:''}</td>
        <td class="num"><strong>${fmtMoney(r.amount)}</strong><div class="sub">${r.s.vat_status==='outside_of_scope'?'no VAT':'+ VAT'}${r.amount?'':' · <span class="warn">no amount yet</span>'}</div></td>
        <td>${r.elsewhere?`<span class="sub">marked already invoiced</span> <button class="btn btn-edit" onclick="brSuppElsewhere('${r.h.id}','${r.id}',false)">Undo</button>`:`<button class="btn btn-edit" title="It was invoiced before billing moved into ORBIS" onclick="brSuppElsewhere('${r.h.id}','${r.id}',true)">Already invoiced</button>`}</td></tr>`).join('')}</tbody></table>`;
    html+='</div>';
  });
  if(waitN||brShowWait)html+=`<div class="br-more"><button class="btn btn-edit" onclick="brShowWait=!brShowWait;renderBillRun()">${brShowWait?'Hide charges that are not due yet':'Show '+waitN+' charge'+(waitN===1?'':'s')+' not due yet'}</button> <span class="sub">Collection charges wait until the car has gone back; dated charges wait for their date. Tick one to bill it now anyway.</span></div>`;
  if(supN||brShowSup)html+=`<div class="br-more"><button class="btn btn-edit" onclick="brShowSup=!brShowSup;renderBillRun()">${brShowSup?'Hide hires waiting for the supplier’s invoice':'Show '+supN+' hire'+(supN===1?'':'s')+' waiting for the supplier’s invoice'}</button> <span class="sub">These clients are billed by the supplier’s invoice dates. Add the supplier’s invoice and the hire appears with its dates, or show them and bill to month end anyway.</span></div>`;
  const direct=brHires.filter(h=>h.billing_status==='direct'&&['booked','active'].includes(h.hire_status));
  if(direct.length)html+=`<div class="br-more"><span class="sub"><strong>Not billed by us</strong> (billed direct to the client, so never offered here): ${direct.map(h=>`<a href="#" onclick="event.preventDefault();${typeof smOpenJob==='function'?'smOpenJob(\'hire\',':'openEditHire('}'${esc(h.id)}')">${esc(h.job_ref||'')} ${esc(h.driver||'')}</a>${h.vehicle_reg?' · '+esc(h.vehicle_reg):''}${h.customer?' ('+esc(h.customer)+')':''}`).join('; ')}. Change it on the booking, under Billing status.</span></div>`;
  if(hiddenN||brShowOld)html+=`<div class="br-more"><button class="btn btn-edit" onclick="brShowOld=!brShowOld;renderBillRun()">${brShowOld?'Hide':'Show'} ${brShowOld?'':hiddenN+' '}older or already-invoiced supplementary charge${hiddenN===1&&!brShowOld?'':'s'}</button></div>`;
  return html;
}
function brTick(k,v){brSel[k]=v;renderBillRun();}
function brSetTo(id,v){if(v)brToOv[id]=v;else delete brToOv[id];renderBillRun();}
function brSetRate(id,v){const n=billNum(v);if(String(v).trim()==='')delete brRateOv[id];else brRateOv[id]=billR2(n);renderBillRun();}
async function brSetInvoicedTo(id,v){
  try{await sbReq('covase_hires?id=eq.'+id,{method:'PATCH',body:{invoiced_to:v||null},prefer:'return=minimal'});const h=brHires.find(x=>x.id===id);if(h)h.invoiced_to=v||null;delete brToOv[id];renderBillRun();toast(v?'Noted — invoiced to '+fmtUK(v):'Cleared','success');}
  catch(e){toast('Could not save — '+billErr(e),'error');}
}
async function brSuppElsewhere(hireId,suppId,flag){
  try{
    const cur=(await sbReq('covase_hires?id=eq.'+hireId+'&select=supplementaries'))[0];if(!cur)return;
    const arr=(cur.supplementaries||[]).map((s,n)=>{if(brSuppKey(s,n)!==suppId)return s;const c=Object.assign({},s);if(!c.id)c.id=brNewId();if(flag)c.billed_elsewhere=true;else delete c.billed_elsewhere;return c;});
    await sbReq('covase_hires?id=eq.'+hireId,{method:'PATCH',body:{supplementaries:arr},prefer:'return=minimal'});
    const h=brHires.find(x=>x.id===hireId);if(h)h.supplementaries=arr;renderBillRun();
  }catch(e){toast('Could not save — '+billErr(e),'error');}
}
function brNewId(){return 'sp-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);}
function brVat(st){return st==='outside_of_scope'?'outside':'standard';}
function brHireLine(r){
  const h=r.h;
  return {line_type:'hire',hire_id:h.id,description:`${h.vehicle_reg||'Hire car'} for ${h.driver||'driver'} @ £${r.rate.toFixed(2)} per day\n(${r.days} day${r.days===1?'':'s'} – ${fmtUK(r.from)} – ${fmtUK(r.to)})`,amount:r.amount,vat_code:brVat(h.vat_status),period_from:r.from,period_to:r.to,days:r.days,day_rate:r.rate,cost_amount:billR2(r.days*(Number(h.cost_per_day)||0)),meta:{reg:h.vehicle_reg||'',driver:h.driver||'',job_ref:h.job_ref||''}};
}
function brSuppLine(r){
  const h=r.h,s=r.s,type=String(s.type||'Other'),what=/^other$/i.test(type)?(s.notes||'other charge'):type.charAt(0).toLowerCase()+type.slice(1);
  return {line_type:'hire_supp',hire_id:h.id,supp_id:r.id,description:`${h.driver||h.vehicle_reg||'Hire'} – ${what}`,amount:r.amount,vat_code:brVat(s.vat_status),cost_amount:billR2(parseFloat(s.cost_amount)||0),meta:{reg:h.vehicle_reg||'',driver:h.driver||'',supp_type:type,job_ref:h.job_ref||''}};
}
// The client's invoice for chosen extra charges of one booking, on their own — never any hire days
// (Simon, 14 Dec 2026: damage, fuel and the like are billed when they come in, whether the hire is live,
// closed or already invoiced). h = the booking as just read; ids = the charges' ids. Returns the draft's id,
// or null when none of them can be billed (no amount, already on an invoice, marked already invoiced).
async function brBillSupps(h,ids){
  await loadBillingData();
  const rows=(Array.isArray(h.supplementaries)?h.supplementaries:[]).map((s,n)=>({h,s,n,id:s.id,amount:brSuppCharge(s)}))
    .filter(r=>r.id&&ids.includes(r.id)&&r.amount>0&&!r.s.billed_elsewhere&&!billLinks.some(l=>l.hire_id===h.id&&l.supp_id===r.id&&billLive(l.invoice_id)));
  if(!rows.length)return null;
  const acc=brAcc(h.client_account_id),base=Object.assign(billAccountDefaults(acc,'Short hire'),{source:'hire_run',source_ref:{extras_only:true}});
  if(!acc){base.bill_to_name=h.customer||'';base.customer=base.bill_to_name;}
  const id=await billCreateDraft(Object.assign(base,{title:`Hire car charges – ${h.driver||''} ${h.vehicle_reg||''}`.replace(/\s+/g,' ').trim()}),rows.map(brSuppLine));
  await loadBillingData();if(typeof updateBadges==='function')updateBadges();
  return id;
}
async function brCreateHires(ix){
  const gkey=brKeys[ix];if(brBusy||gkey==null)return;const g=brGroups().find(x=>x.key===gkey);if(!g)return;
  const hires=g.hires.filter(brOn),supps=g.supps.filter(brOn);if(!hires.length&&!supps.length)return;
  // A supplementary with no saved id gets one now, so the invoice line can point at it for good.
  brBusy=true;renderBillRun();
  try{
    for(const hid of [...new Set(supps.filter(r=>!r.s.id).map(r=>r.h.id))]){
      const cur=(await sbReq('covase_hires?id=eq.'+hid+'&select=supplementaries'))[0],arr=(cur.supplementaries||[]).map((s,n)=>{if(s.id)return s;const c=Object.assign({},s,{id:brNewId()});supps.forEach(r=>{if(r.h.id===hid&&r.n===n){r.id=c.id;r.s=c;}});return c;});
      await sbReq('covase_hires?id=eq.'+hid,{method:'PATCH',body:{supplementaries:arr},prefer:'return=minimal'});
    }
    const base=Object.assign(billAccountDefaults(g.acc,'Short hire'),{source:'hire_run',source_ref:{up_to:brUpTo}});if(!g.acc){base.bill_to_name=g.name;base.customer=g.name;}
    const M=['January','February','March','April','May','June','July','August','September','October','November','December'],ids=[];
    if(brMode(g.acc)==='monthly'){
      const mon=M[parseInt(brUpTo.slice(5,7),10)-1]+' '+brUpTo.slice(0,4);
      ids.push(await billCreateDraft(Object.assign({},base,{title:(hires.length?'Hire cars – ':'Hire car supplementary charges – ')+mon}),hires.map(brHireLine).concat(supps.map(brSuppLine))));
    }else{
      const by={};hires.forEach(r=>(by[r.h.id]=by[r.h.id]||{h:r.h,l:[]}).l.push(brHireLine(r)));supps.forEach(r=>(by[r.h.id]=by[r.h.id]||{h:r.h,l:[]}).l.push(brSuppLine(r)));
      for(const k of Object.keys(by))ids.push(await billCreateDraft(Object.assign({},base,{title:`Hire car – ${by[k].h.driver||''} ${by[k].h.vehicle_reg||''}`.replace(/\s+/g,' ').trim()}),by[k].l));
    }
    hires.concat(supps).forEach(r=>delete brSel[r.key]);
    await loadBillingData();brBusy=false;renderBillRun();if(typeof updateBadges==='function')updateBadges();
    if(ids.length===1){toast('Draft invoice created — check it, then issue','success');billOpen(ids[0]);}
    else toast(ids.length+' draft invoices created — find them under Invoices → Drafts','success');
  }catch(e){brBusy=false;renderBillRun();toast('Could not create the draft — '+billErr(e),'error');}
}

// ── Movements ──
function brMoveLines(m,noRef){
  const job=billR2((Number(m.price_override)>0?Number(m.price_override):Number(m.base_charge)||0)+(Number(m.markup_flat)||0)),meta={reg:m.vehicle_reg||'',job_ref:m.job_ref||'',driver:m.driver_name||''};
  const a=m.pickup_town||m.pickup_postcode||'',b=m.dropoff_town||m.dropoff_postcode||'';
  const lines=[{line_type:'movement',movement_id:m.id,description:`Collection / Delivery – ${m.vehicle_reg||'vehicle'}${a||b?` from ${a||'?'} to ${b||'?'}`:''}${m.driver_name?' – '+m.driver_name:''}${m.customer_reference&&!noRef?'\nYour reference: '+m.customer_reference:''}`,amount:job,vat_code:'standard',period_from:m.movement_date||null,period_to:m.movement_date||null,meta}];
  (Array.isArray(m.supplementaries)?m.supplementaries:[]).forEach(s=>{const up=parseFloat(s.upsell_amount),amt=billR2(!isNaN(up)?up:(parseFloat(s.cost_amount)||0));if(!amt)return;
    lines.push({line_type:'movement_supp',movement_id:m.id,description:/^other$/i.test(s.type||'')&&s.notes?s.notes:(s.type||'Additional charge')+(s.notes?' – '+s.notes:''),amount:amt,vat_code:brVat(s.vat_status),cost_amount:billR2(parseFloat(s.cost_amount)||0),meta});});
  const fuel=Number(m.actual_fuel_cost)||0;
  if(fuel>0){const mk=m.fuel_markup_amount!=null?Number(m.fuel_markup_amount):fuel*(Number(m.fuel_markup_pct)||0)/100;lines.push({line_type:'movement_fuel',movement_id:m.id,description:'Fuel',amount:billR2(fuel+mk),vat_code:'standard',cost_amount:billR2(fuel),meta});}
  return lines;
}
function brMoveRows(){return brPoolM().filter(m=>!billLinks.some(l=>l.movement_id===m.id&&billLive(l.invoice_id))).map(m=>{const lines=brMoveLines(m);return {key:'m:'+m.id,m,acc:brAcc(m.client_account_id),lines,amount:billR2(lines.reduce((s,l)=>s+l.amount,0))};});}
function brMovesHtml(){
  const g={};brMoveRows().forEach(r=>{const k=r.m.client_account_id||('name:'+(r.m.customer||'?'));(g[k]=g[k]||{key:k,acc:r.acc,name:(r.acc&&r.acc.company_name)||r.m.customer||'No client',rows:[]}).rows.push(r);});
  const groups=Object.values(g).filter(x=>!brOnly||x.key===brOnly).sort((a,b)=>a.name.localeCompare(b.name));
  let html=`<div class="notes-box">Movements at <strong>Awaiting invoice</strong> that are not on an invoice yet. Each draft carries the job price, any extra charges and fuel with its markup, exactly as on the movement. The last column shows the supplier's own invoice for the job once it has been logged under Supplier invoices and matched. Issuing the invoice moves the job to Invoiced.</div>`;
  if(!groups.length)return html+'<div class="empty-state">No movements are waiting to be invoiced.</div>';
  groups.forEach(gr=>{
    const on=gr.rows.filter(brOn),tot=on.reduce((s,r)=>s+r.amount,0);
    html+=`<div class="br-client"><div class="br-head"><div><strong>${esc(gr.name)}</strong></div><div class="br-head-r"><span>${on.length} ticked · <strong>${fmtMoney(tot)}</strong> before VAT</span>
      ${on.length>1?`<button class="btn-secondary-modal" ${brBusy?'disabled':''} onclick="brCreateMoves(${brKeyIx(gr.key)},true)">One invoice for all ${on.length}</button>`:''}<button class="btn-primary-modal" ${on.length&&!brBusy?'':'disabled'} onclick="brCreateMoves(${brKeyIx(gr.key)},false)">${on.length>1?'Create '+on.length+' draft invoices':'Create draft invoice'}</button></div></div>
      <table class="bill-table br-table"><thead><tr><th></th><th>Job</th><th>Date</th><th>Vehicle</th><th>Journey</th><th class="num">Job</th><th class="num">Extras</th><th class="num">Fuel</th><th class="num">Total</th><th>Supplier's invoice</th></tr></thead><tbody>${gr.rows.map(r=>{const m=r.m,part=t=>r.lines.filter(l=>l.line_type===t).reduce((s,l)=>s+l.amount,0);
        return `<tr class="${brOn(r)?'':'off'}"><td><input type="checkbox" ${brOn(r)?'checked':''} onchange="brTick('${r.key}',this.checked)"></td><td><strong>${esc(m.job_ref||'')}</strong></td><td>${m.movement_date?fmtUK(m.movement_date):'—'}</td><td>${esc(m.vehicle_reg||'—')}<div class="sub">${esc(m.vehicle_makemodel||'')}</div></td><td>${esc(m.pickup_town||m.pickup_postcode||'?')} to ${esc(m.dropoff_town||m.dropoff_postcode||'?')}</td>
        <td class="num">${fmtMoney(part('movement'))}</td><td class="num">${fmtMoney(part('movement_supp'))}</td><td class="num">${part('movement_fuel')?fmtMoney(part('movement_fuel')):'<span class="warn">none entered</span>'}</td><td class="num"><strong>${fmtMoney(r.amount)}</strong></td><td>${typeof smBillCell==='function'?smBillCell(m):''}</td></tr>`;}).join('')}</tbody></table></div>`;
  });
  return html;
}
async function brCreateMoves(ix,together){
  const gkey=brKeys[ix];if(brBusy||gkey==null)return;const rows=brMoveRows().filter(r=>(r.m.client_account_id||('name:'+(r.m.customer||'?')))===gkey&&brOn(r));if(!rows.length)return;
  brBusy=true;renderBillRun();
  try{
    const acc=rows[0].acc,base=Object.assign(billAccountDefaults(acc,'Vehicle movement'),{source:'movement'});if(!acc){base.bill_to_name=rows[0].m.customer||'';base.customer=base.bill_to_name;}
    const title=m=>`Vehicle movement – ${m.vehicle_reg||''} ${m.pickup_town||''} to ${m.dropoff_town||''}`.replace(/\s+/g,' ').trim(),ids=[];
    // The job's customer reference is the invoice's PO number: it goes in the PO box and is not repeated on the line.
    // Several jobs with different references on one invoice keep theirs on their own lines.
    const ref=m=>String(m.customer_reference||'').trim(),refs=[...new Set(rows.map(r=>ref(r.m)).filter(Boolean))],one=refs.length===1&&rows.every(r=>ref(r.m));
    if(together)ids.push(await billCreateDraft(Object.assign({},base,{title:rows.length+' vehicle movements'},one?{po_number:refs[0]}:{}),rows.flatMap(r=>one?brMoveLines(r.m,true):r.lines)));
    else for(const r of rows)ids.push(await billCreateDraft(Object.assign({},base,{title:title(r.m)},ref(r.m)?{po_number:ref(r.m)}:{}),ref(r.m)?brMoveLines(r.m,true):r.lines));
    rows.forEach(r=>delete brSel[r.key]);
    await loadBillingData();brBusy=false;renderBillRun();if(typeof updateBadges==='function')updateBadges();
    if(ids.length===1){toast('Draft invoice created — check it, then issue','success');billOpen(ids[0]);}
    else toast(ids.length+' draft invoices created — find them under Invoices → Drafts','success');
  }catch(e){brBusy=false;renderBillRun();toast('Could not create the draft — '+billErr(e),'error');}
}

// Keeps the booking's own billing status in step with its invoices: recharged
// once an off-hired booking is invoiced (issued, not draft) to its last day,
// paid when every one of those invoices is paid, pending again otherwise.
async function billSyncHires(ids){
  if(!ids||!ids.length)return;
  const list=ids.join(','),hs=await sbReq(`covase_hires?id=in.(${list})&select=id,start_date,end_date,hire_status,billing_status,invoiced_to,replaces_hire_id,preferred_start_time,collection_time`),reps=await sbReq(`covase_hires?replaces_hire_id=in.(${list})&select=id,start_date,hire_status,replaces_hire_id`);
  for(const h of hs){
    const last=brLastDay(h,reps),cov=brCovered(h,true),full=h.hire_status==='offhired'&&!!last&&!!cov&&cov>=last;
    const invs=[...new Set(billLinks.filter(l=>l.hire_id===h.id&&billLive(l.invoice_id)).map(l=>l.invoice_id))].map(billInv).filter(i=>i.status!=='draft');
    const want=full?(invs.length&&invs.every(i=>i.status==='paid')?'paid':'recharged'):((h.billing_status==='recharged'||h.billing_status==='paid')?'pending':h.billing_status);
    if(want&&want!==h.billing_status)await sbReq('covase_hires?id=eq.'+h.id,{method:'PATCH',body:{billing_status:want},prefer:'return=minimal'});
  }
}
// How many things are waiting — for the sidebar and the command centre.
function billReadyCounts(){
  if(!billLoaded)return null;
  const keep=brUpTo;brUpTo=brUpTo||brDefaultUpTo();
  try{
    let hires=0,supps=0,amount=0;brPoolH().forEach(h=>{const r=brHireRow(h);if(r&&!r.waitSup&&r.amount>0){hires++;amount+=r.amount;}brSuppRows(h).forEach(s=>{if(!s.elsewhere&&!s.old&&!s.wait&&s.amount>0){supps++;amount+=s.amount;}});});
    const mv=brMoveRows(),mvAmount=billR2(mv.reduce((s,r)=>s+r.amount,0));
    return {hires,supps,moves:mv.length,hireAmount:billR2(amount),moveAmount:mvAmount,amount:billR2(amount+mvAmount)};
  }finally{brUpTo=keep;}
}
// What one booking still has to be invoiced (days up to the standard date + supplementary charges), before VAT.
function billHireReady(h){
  if(!billLoaded)return 0;
  const keep=brUpTo;brUpTo=brUpTo||brDefaultUpTo();
  try{let a=0;const r=brHireRow(h);if(r&&!r.waitSup)a+=r.amount;brSuppRows(h).forEach(s=>{if(!s.elsewhere&&!s.old&&!s.wait)a+=s.amount;});return billR2(a);}
  finally{brUpTo=keep;}
}

// Arriving from the sidebar shows everyone; smGoBill (30-supplier-matching.js) sets brOnly after the screen is up.
window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{'hires-recharge':()=>{brOnly=null;return loadBillRun();}});
