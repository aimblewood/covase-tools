// ─── BILLING: invoices Covase raises ───
// Rebuilt from scratch (Simon, 9 Dec 2026) to replace the invoice-log
// spreadsheet + hand-typed Word invoices. Tables: covase_sales_invoices,
// covase_sales_invoice_lines, covase_billing_counter (phase-billing.sql).
//
//  • An invoice starts as a DRAFT with no number. The next number in Covase's
//    one sequence is given by the database when it is ISSUED
//    (covase_sales_invoice_issue), so two people can never get the same one
//    and an abandoned draft never burns a number. Credit notes share the
//    sequence and print as "CR nnnn", as the old list did.
//  • Once issued, what the invoice says is locked by database triggers.
//    Reopen keeps its number; a numbered invoice is voided, never deleted.
//  • "What has been billed" is never stored on the hire or movement: it is
//    read back from the invoice lines (line → hire_id / movement_id / supp_id /
//    purchase_invoice_id). A draft counts as "on a draft"; voiding or deleting
//    frees the items again.
//  • The PDF is drawn by js/26-invoice-pdf.js; "Ready to bill" is
//    js/27-billing-run.js; supplier invoices are js/28-supplier-invoices.js.
const BILL_CO={name:'Covase Ltd',addr:['Woodgreen Farm Barns','Mead Lane, Upper Basildon','Berkshire, RG8 8NA'],tel:'0345 369 7100',email:'admin@covase.co.uk',web:'www.covase.co.uk',vat:'866 3107 19',reg:'5569777',bank:{name:'Covase Ltd',sort:'30 67 53',acc:'21384560'},small:'Covase Ltd. is a credit broker, not a lender and is a member of the BVRLA (membership number 2181).'};
const BILL_TERMS=['7 days','14 days','28 days','30 days','45 days','60 days'];
// What an invoice is for. The wording is what is stored (on the invoice and against an account's POs), so an
// item can be added or hidden in Settings → Dropdown lists but the built-in ones with a rule are never renamed.
const BILL_CHARGE_TYPES=['Management fees','Set-up fee','Finance commission','Licence checks','Short hire','Vehicle movement','Sundry item'];
const BILL_CT_MGMT='Management fees',BILL_CT_SETUP='Set-up fee';
const BILL_CT_BY_SOURCE={hire_run:'Short hire',movement:'Vehicle movement',licence_run:'Licence checks'};
// These get a PO of their own each time, so the invoice window never offers to keep one on the account.
const BILL_CT_ONEOFF=['Short hire','Vehicle movement','Sundry item'];
const BILL_MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const BILL_STATUS={draft:'Draft',issued:'Issued',sent:'Sent',paid:'Paid',void:'Void'};
const BILL_LINE_TAG={hire:'Hire',hire_supp:'Hire extra',movement:'Movement',movement_supp:'Movement extra',movement_fuel:'Fuel',rebill:'Rebill',licence_check:'Licence checks',mgmt_fee:'Management fee',setup_fee:'Set-up fee'};
let allSalesInvoices=[],billLinks=[],billLoaded=false,billFilter='open',billEdit=null,_billPrevTimer=null,_billPrevSeq=0,_billPrevUrl=null;
// start_date: hire days before it were invoiced the old way. count_end_day: true = the collection day is
// charged, false = it is not, 'clock' = only when the car goes back later in the day than it was delivered
// (24-hour days, 29 minutes' grace — brEndDay in 27-billing-run.js).
let billSettings={start_date:'2026-12-01',count_end_day:true};

function billR2(n){return Math.round(((Number(n)||0)+Number.EPSILON)*100)/100;}
function billNum(v){const n=parseFloat(String(v==null?'':v).replace(/[£,\s]/g,''));return isNaN(n)?0:n;}
function billNo(inv){return inv&&inv.invoice_number?(inv.kind==='credit'?'CR ':'')+inv.invoice_number:'Draft';}
function billToday(){return new Date().toLocaleDateString('en-CA',{timeZone:'Europe/London'});}
function billT(iso){const p=String(iso).slice(0,10).split('-').map(Number);return Date.UTC(p[0],p[1]-1,p[2]);}
function billAddDays(iso,n){return new Date(billT(iso)+n*86400000).toISOString().slice(0,10);}
function billSpan(a,b){return Math.round((billT(b)-billT(a))/86400000)+1;} // days, both ends counted
function billMe(){return (window.covaseMe&&(covaseMe.full_name||covaseMe.email))||'';}
function billDue(inv){const m=String(inv.payment_terms||'').match(/(\d+)/);return inv.invoice_date&&m?billAddDays(inv.invoice_date,parseInt(m[1],10)):null;}
function billRef(inv){const r=inv&&inv.source_ref;return r&&typeof r==='object'&&!Array.isArray(r)?r:{};}
// Charge type: what was picked on the invoice, else what the run that made it implies.
function billCT(inv){return billRef(inv).charge_type||BILL_CT_BY_SOURCE[inv&&inv.source]||'';}
function billMonthName(ym){const m=String(ym||'').match(/^(\d{4})-(\d{2})/);return m?BILL_MONTHS[parseInt(m[2],10)-1]+' '+m[1]:'';}
function billLastMonth(){const t=billToday(),y=parseInt(t.slice(0,4),10),m=parseInt(t.slice(5,7),10);return m===1?(y-1)+'-12':y+'-'+String(m-1).padStart(2,'0');}
// The POs kept on an account: [{type, po, note}] — type '' is the one for any charge without its own.
function billPos(acc){
  const b=(acc&&acc.billing)||{};if(Array.isArray(b.pos))return b.pos.filter(x=>x&&x.po);
  const o=[];if(b.po_number)o.push({type:'',po:b.po_number});if(b.licence_po)o.push({type:'Licence checks',po:b.licence_po});return o;
}
// strict = only a PO kept for exactly this charge type (never borrow the general one).
function billPoFor(acc,type,strict){const p=billPos(acc),hit=(type&&p.find(x=>x.type===type))||(strict?null:p.find(x=>!x.type));return hit?String(hit.po):'';}
function billFee(acc,key){const n=Number(((acc&&acc.billing)||{})[key]);return n>0?n:null;}
function billPoSummary(acc){
  const out=[],f=billFee(acc,'mgmt_fee'),su=billFee(acc,'setup_fee');
  if(f)out.push('£'+f.toFixed(2)+' a vehicle a month');if(su)out.push('set-up fee £'+su.toFixed(2));
  billPos(acc).forEach(x=>out.push((x.type||'Any other charge')+' PO '+x.po));
  return out.join(' · ');
}
// Re-reads the account's billing profile, changes it, saves it — so nothing another window has stored there is lost.
async function billAccPatch(accId,fn){
  const acc=(allAccounts||[]).find(a=>a.id===accId);let b=(acc&&acc.billing)||{};
  const r=await sbReq('covase_accounts?id=eq.'+encodeURIComponent(accId)+'&select=billing');if(r[0])b=r[0].billing||{};
  const out=Object.assign({},b);fn(out);
  await sbReq('covase_accounts?id=eq.'+encodeURIComponent(accId),{method:'PATCH',body:{billing:out},prefer:'return=minimal'});
  if(acc)acc.billing=out;return out;
}
function billInv(id){return allSalesInvoices.find(i=>i.id===id);}
// VAT is worked out once on the invoice (standard-rated net × rate), not line by line — the same sum the database does at issue.
function billTotals(lines){
  const net=billR2(lines.reduce((s,l)=>s+billNum(l.amount),0)),by={};
  lines.forEach(l=>{if(l.vat_code==='standard'){const r=Number(l.vat_rate)||20;by[r]=(by[r]||0)+billNum(l.amount);}});
  const vat=billR2(Object.keys(by).reduce((s,r)=>s+billR2(by[r]*r/100),0));
  return {net,vat,total:billR2(net+vat)};
}
function billOverdue(i){return (i.status==='issued'||i.status==='sent')&&i.kind!=='credit'&&i.due_date&&i.due_date<billToday();}
// A line "counts" while its invoice is a live invoice (not void, not a credit note).
function billLive(invId){const i=billInv(invId);return !!i&&i.status!=='void'&&i.kind!=='credit';}
function billLinksFor(field,id){return billLinks.filter(l=>l[field]===id&&billLive(l.invoice_id));}

async function billCfgLoad(){try{const r=await sbReq('covase_config?key=eq.billing_settings&select=value');if(r[0]&&r[0].value)billSettings=Object.assign({start_date:'2026-12-01',count_end_day:true},r[0].value);}catch(e){}}
async function loadBillingData(){
  await lsEnsureCrm();
  const [inv,links]=await Promise.all([
    sbReq('covase_sales_invoices?select=*&order=created_at.desc&limit=3000'),
    sbReq('covase_sales_invoice_lines?select=id,invoice_id,line_type,hire_id,movement_id,supp_id,period_from,period_to,days,amount,purchase_invoice_id&or=(hire_id.not.is.null,movement_id.not.is.null,purchase_invoice_id.not.is.null)&limit=20000'),
    billCfgLoad()]);
  allSalesInvoices=inv;billLinks=links;billLoaded=true;
}
async function loadBilling(){
  const el=document.getElementById('bill-list');
  try{await loadBillingData();renderBilling();}
  catch(e){if(el)el.innerHTML=`<div class="empty-state">Could not load invoices — ${esc(e.message)}</div>`;}
}

lsInjectView('view-outgoing',`
  <div class="topbar">
    <h1>Invoices</h1>
    <input class="search-box" type="text" id="bill-search" placeholder="Search number, client, description…" oninput="renderBilling()">
    <button class="topbar-btn" onclick="billExport()">Export list</button>
    <button class="topbar-btn" id="bill-bank-btn" style="display:none" onclick="bkOpen()">Bank statement</button>
    <button class="topbar-btn" id="bill-batch-btn" style="display:none" onclick="ibOpen()">Batch PDF</button>
    <button class="topbar-btn" onclick="openBillSettings()">Billing set-up</button>
    <button class="topbar-btn primary" onclick="billNew()">+ New invoice</button>
  </div>
  <div class="stats-row">
    <div class="stat-card stat-covase"><div class="stat-label">Drafts</div><div class="stat-val" id="sbl-draft">—</div><div class="stat-sub" id="sbl-draft-sub">not yet issued</div></div>
    <div class="stat-card stat-indigo"><div class="stat-label">Awaiting payment</div><div class="stat-val" id="sbl-owed">—</div><div class="stat-sub" id="sbl-owed-sub"></div></div>
    <div class="stat-card stat-orange"><div class="stat-label">Overdue</div><div class="stat-val" id="sbl-over">—</div><div class="stat-sub" id="sbl-over-sub"></div></div>
    <div class="stat-card stat-green"><div class="stat-label">Raised this month</div><div class="stat-val" id="sbl-month">—</div><div class="stat-sub" id="sbl-month-sub"></div></div>
  </div>
  <div class="content">
    <div class="bill-filters" id="bill-filters"></div>
    <div id="bill-list"><div class="empty-state">Loading…</div></div>
  </div>`);

function billSetFilter(f){billFilter=f;renderBilling();}
function renderBilling(){
  const el=document.getElementById('bill-list');if(!el)return;
  if(typeof bkBtn==='function')bkBtn(); // Bank statement (45-bank-statement.js)
  if(typeof ibBtn==='function')ibBtn(); // Batch PDF: only for logins with the switch on (39-invoice-batch.js)
  const today=billToday(),month=today.slice(0,7),all=allSalesInvoices,sign=i=>i.kind==='credit'?-1:1;
  const drafts=all.filter(i=>i.status==='draft'),owed=all.filter(i=>(i.status==='issued'||i.status==='sent')&&i.kind!=='credit'),over=owed.filter(billOverdue),mon=all.filter(i=>i.invoice_number&&i.status!=='void'&&i.status!=='draft'&&String(i.invoice_date||'').slice(0,7)===month);
  const sum=(a,f)=>a.reduce((s,i)=>s+sign(i)*(Number(i[f])||0),0),set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;};
  set('sbl-draft',drafts.length);set('sbl-draft-sub',drafts.length?fmtMoney(sum(drafts,'total'))+' inc. VAT':'not yet issued');
  set('sbl-owed',fmtMoney(sum(owed,'total')));set('sbl-owed-sub',owed.length+' invoice'+(owed.length===1?'':'s'));
  set('sbl-over',fmtMoney(sum(over,'total')));set('sbl-over-sub',over.length?over.length+' past their due date':'nothing overdue');
  set('sbl-month',fmtMoney(sum(mon,'net')));set('sbl-month-sub',mon.length+' raised, before VAT');
  const F=[['open','Open'],['draft','Drafts'],['unpaid','Awaiting payment'],['overdue','Overdue'],['paid','Paid'],['void','Void'],['all','Everything']].concat(typeof gcChip==='function'?gcChip():[]);
  document.getElementById('bill-filters').innerHTML=F.map(([k,l])=>`<button class="bill-chip${billFilter===k?' on':''}" onclick="billSetFilter('${k}')">${l}</button>`).join('');
  const q=(document.getElementById('bill-search').value||'').trim().toLowerCase();
  let rows=all.filter(i=>billFilter==='all'||(billFilter==='open'&&i.status!=='paid'&&i.status!=='void')||(billFilter==='draft'&&i.status==='draft')||(billFilter==='unpaid'&&(i.status==='issued'||i.status==='sent'))||(billFilter==='overdue'&&billOverdue(i))||(billFilter==='paid'&&i.status==='paid')||(billFilter==='void'&&i.status==='void')||(billFilter==='dd'&&typeof gcWants==='function'&&gcWants(i)));
  if(q)rows=rows.filter(i=>[billNo(i),i.bill_to_name,i.customer,i.title,i.po_number,billCT(i)].join(' ').toLowerCase().includes(q));
  rows.sort((a,b)=>(a.status==='draft'?0:1)-(b.status==='draft'?0:1)||(b.invoice_number||0)-(a.invoice_number||0)||String(b.created_at).localeCompare(String(a.created_at)));
  if(!rows.length){el.innerHTML=`<div class="empty-state">${all.length?'Nothing matches.':'No invoices yet. Use <strong>+ New invoice</strong>, or go to <strong>Ready to bill</strong> for short hires and movements.'}</div>`;return;}
  el.innerHTML=`<table class="bill-table"><thead><tr><th>No.</th><th>Date</th><th>Invoice to</th><th>Description</th><th class="num">Net</th><th class="num">VAT</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>${rows.map(i=>{
    const od=billOverdue(i),st=od?'Overdue':BILL_STATUS[i.status]||i.status;
    return `<tr onclick="billOpen('${i.id}')" class="${i.status==='void'?'void':''}"><td class="no">${esc(billNo(i))}</td><td>${i.invoice_date?fmtUK(i.invoice_date):'—'}</td><td>${esc(i.bill_to_name||'—')}${i.customer&&i.customer!==i.bill_to_name?`<div class="sub">for ${esc(i.customer)}</div>`:''}</td><td>${esc(i.title||'')}${billCT(i)?`<div class="sub">${esc(billCT(i))}</div>`:''}${typeof gcBadge==='function'?gcBadge(i):(i.payment_method==='direct_debit'?' <span class="badge badge-sm">DD</span>':'')}</td><td class="num">${fmtMoney(sign(i)*i.net)}</td><td class="num">${fmtMoney(sign(i)*i.vat)}</td><td class="num"><strong>${fmtMoney(sign(i)*i.total)}</strong></td><td><span class="badge bill-st-${od?'overdue':i.status}">${st}</span>${i.status==='paid'&&i.paid_at?`<div class="sub">${fmtUK(i.paid_at)}</div>`:od||i.status==='issued'||i.status==='sent'?`<div class="sub">due ${i.due_date?fmtUK(i.due_date):'—'}</div>`:''}</td></tr>`;}).join('')}</tbody></table>`;
}

// The register in the shape of the old invoice-log spreadsheet, plus the money columns the book-keeper needs.
function billExport(){
  const rows=allSalesInvoices.filter(i=>i.invoice_number).sort((a,b)=>a.invoice_number-b.invoice_number);
  if(!rows.length){toast('No issued invoices to export yet');return;}
  const cell=v=>{const s=String(v==null?'':v);return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;},sg=i=>i.kind==='credit'?-1:1;
  const out=[['Number','Invoice to','Description','Customer','Date raised','Net','VAT','Total','Payment','Terms','Due','Status','Paid on','PO number','Prepared by','Charge type']].concat(rows.map(i=>[billNo(i),i.bill_to_name,i.title,i.customer||i.bill_to_name,fmtUK(i.invoice_date),(sg(i)*i.net).toFixed(2),(sg(i)*i.vat).toFixed(2),(sg(i)*i.total).toFixed(2),i.payment_method==='direct_debit'?'Direct Debit':'BACS',i.payment_terms,fmtUK(i.due_date),BILL_STATUS[i.status]||i.status,fmtUK(i.paid_at),i.po_number,i.prepared_by,billCT(i)]));
  billDownload('﻿'+out.map(r=>r.map(cell).join(',')).join('\r\n'),fnReport('covase invoice list')+'.csv','text/csv');
}

// ── Editor ──
lsInjectModal('bill-modal',`
  <div class="modal-header"><div class="modal-title" id="bill-title">Invoice</div><button class="modal-close" onclick="billClose()">✕</button></div>
  <div class="bill-ed">
    <div class="bill-ed-form" id="bill-form"></div>
    <div class="bill-ed-prev"><div class="bill-prev-bar"><span id="bill-prev-note">Preview</span><button class="btn btn-edit" onclick="billPreviewTab()">Open full size</button></div><iframe id="bill-prev" title="Invoice preview"></iframe></div>
  </div>
  <div class="bill-ask" id="bill-ask" style="display:none"></div>
  <div class="modal-footer" id="bill-foot"></div>`,true);
(function(){const m=document.querySelector('#bill-modal .modal');if(m)m.classList.add('bill-modal');})();

function billBlank(pre){
  return Object.assign({id:null,kind:'invoice',status:'draft',invoice_number:null,account_id:null,bill_to_name:'',bill_to_address:'',bill_to_email:'',customer:'',title:'',invoice_date:null,payment_terms:'30 days',payment_method:'bacs',po_number:'',prepared_by:billMe(),footer_note:'',internal_notes:'',source:'manual',net:0,vat:0,total:0},pre||{});
}
// Invoice address for an account: the one typed in Billing set-up, else the
// account's own address boxes (one per row), else the old free-text address.
// A first row that only repeats the name printed above it is left out.
function billAccAddress(acc){
  if(!acc)return '';const b=acc.billing||{};
  if(String(b.invoice_address||'').trim())return b.invoice_address;
  const nm=String(b.invoice_name||acc.company_name||'').trim().toLowerCase();
  const rows=[acc.address_line1,acc.address_line2,acc.address_line3,acc.town,acc.county,acc.postcode].map(v=>String(v||'').trim()).filter(Boolean);
  if(rows.length>1&&rows[0].toLowerCase()===nm)rows.shift();
  return rows.length?rows.join('\n'):String(acc.address||'').trim();
}
function billAccountDefaults(acc,chargeType){
  if(!acc)return {};const b=acc.billing||{};
  return {account_id:acc.id,bill_to_name:b.invoice_name||acc.company_name||'',bill_to_address:billAccAddress(acc),bill_to_email:b.invoice_email||acc.contact_email||'',po_number:billPoFor(acc,chargeType||''),payment_method:/debit/i.test(acc.payment_method||'')?'direct_debit':'bacs',payment_terms:acc.payment_terms||'30 days',customer:acc.company_name||''};
}
let _billKey=0;
function billLineBlank(pre){return Object.assign({_k:++_billKey,description:'',amount:'',vat_code:'standard',vat_rate:20,line_type:'manual'},pre||{});}
async function billNew(pre,lines){
  await lsEnsureCrm();if(!billLoaded)await loadBillingData().catch(()=>{});
  billEdit={inv:billBlank(pre),lines:(lines&&lines.length?lines:[{}]).map(billLineBlank),dirty:false};
  billShow();
}
async function billNewFor(accountId){await lsEnsureCrm();billNew(billAccountDefaults((allAccounts||[]).find(a=>a.id===accountId)));}
async function billOpen(id){
  try{
    await lsEnsureCrm();
    const [inv,lines]=await Promise.all([sbReq('covase_sales_invoices?id=eq.'+encodeURIComponent(id)+'&select=*'),sbReq('covase_sales_invoice_lines?invoice_id=eq.'+encodeURIComponent(id)+'&select=*&order=position.asc,created_at.asc')]);
    if(!inv[0]){toast('That invoice no longer exists','error');return;}
    billEdit={inv:inv[0],lines:lines.map(billLineBlank),dirty:false};billShow();
  }catch(e){toast('Could not open the invoice — '+e.message,'error');}
}
function billClose(force){
  if(!force&&billEdit&&billEdit.dirty&&billEdit.inv.status==='draft'&&!confirm('Close without saving your changes?'))return;
  document.getElementById('bill-modal').classList.remove('open');billEdit=null;clearTimeout(_billPrevTimer);
  if(_billPrevUrl){URL.revokeObjectURL(_billPrevUrl);_billPrevUrl=null;}
  if(typeof currentViewId!=='undefined'&&currentViewId==='outgoing')renderBilling();
}
function billShow(){
  const i=billEdit.inv,ro=i.status!=='draft',cr=i.kind==='credit',dis=ro?' disabled':'';
  document.getElementById('bill-title').innerHTML=`${i.invoice_number?(cr?'Credit note ':'Invoice ')+esc(billNo(i)):(cr?'New credit note':'New invoice')} <span class="badge bill-st-${billOverdue(i)?'overdue':i.status}">${billOverdue(i)?'Overdue':BILL_STATUS[i.status]}</span>`;
  const v=k=>esc(i[k]==null?'':i[k]);
  const terms=BILL_TERMS.includes(i.payment_terms)||!i.payment_terms?BILL_TERMS:[i.payment_terms].concat(BILL_TERMS);
  const cof=i.credit_of?billInv(i.credit_of):null;
  document.getElementById('bill-form').innerHTML=`
    ${i.status==='void'?`<div class="bill-banner void">Void${i.void_reason?' — '+esc(i.void_reason):''}. It keeps its number in the list but is not owed.</div>`:''}
    ${ro&&i.status!=='void'?`<div class="bill-banner">Issued ${i.issued_at?fmtUK(String(i.issued_at).slice(0,10)):''}${i.issued_by?' by '+esc(i.issued_by):''}${i.sent_at?' · marked sent '+fmtUK(String(i.sent_at).slice(0,10)):''}${i.paid_at?' · paid '+fmtUK(i.paid_at):''}. To change what it says, reopen it — it keeps its number.</div>`:''}
    ${cr?`<div class="bill-banner">Credit note${cof?' against invoice '+esc(billNo(cof)):''}. Type the amounts as positive figures; they are taken off what the client owes.</div>`:''}
    <div class="form-section-label">Who it is to</div>
    <div class="form-row">
      <div class="form-field"><label>Account</label><select id="bf-account" onchange="billAccountPicked()"${dis}>${lsAccountOptions(null,i.account_id,'— not in the CRM / type below —')}</select></div>
      <div class="form-field"><label>Invoice to (name) *</label><input id="bf-name" value="${v('bill_to_name')}" oninput="billChanged()"${dis}></div>
    </div>
    <div class="form-row">
      <div class="form-field"><label>Invoice address</label><textarea id="bf-address" rows="4" oninput="billChanged()"${dis}>${v('bill_to_address')}</textarea></div>
      <div><div class="form-field"><label>Email it goes to</label><input id="bf-email" value="${v('bill_to_email')}" oninput="billChanged(1)"${dis}></div>
      <div class="form-field" style="margin-top:11px"><label>Customer (if different — e.g. a funder invoice for a client)</label><input id="bf-customer" value="${v('customer')}" oninput="billChanged(1)"${dis}></div></div>
    </div>
    <div class="form-section-label">The invoice</div>
    <div class="form-row">
      <div class="form-field"><label>Charge type</label><select id="bf-ct" onchange="billCtPicked()"${dis}>${lsOptions(billCT(i)&&!BILL_CHARGE_TYPES.includes(billCT(i))?BILL_CHARGE_TYPES.concat([billCT(i)]):BILL_CHARGE_TYPES,billCT(i),'— not set —')}</select></div>
      <div class="bill-hint" id="bf-ct-hint" style="align-self:end;padding-bottom:9px">${ro?'':'What the invoice is for. It brings in the account\'s PO for that charge; Management fees and Set-up fee also write the line for you.'}</div>
    </div>
    <div id="bf-rule"></div>
    <div class="form-row">
      <div class="form-field"><label>Description for the invoice list</label><input id="bf-title" value="${v('title')}" placeholder="e.g. Hire cars – November 2026" oninput="billChanged(1)"${dis}></div>
      <div class="form-row" style="gap:11px">
        <div class="form-field"><label>${cr?'Credit note':'Invoice'} date</label><input type="date" id="bf-date" value="${v('invoice_date')}" oninput="billChanged()"${dis}></div>
        <div class="form-field"><label>PO number</label><input id="bf-po" value="${v('po_number')}" oninput="billChanged();billPoHint()"${dis}><div class="bill-hint" id="bf-po-hint"></div></div>
      </div>
    </div>
    <div class="form-row trio">
      <div class="form-field"><label>How it is paid</label><select id="bf-method" onchange="billChanged()"${dis}><option value="bacs"${i.payment_method!=='direct_debit'?' selected':''}>BACS (bank details printed)</option><option value="direct_debit"${i.payment_method==='direct_debit'?' selected':''}>Direct Debit</option></select></div>
      <div class="form-field"><label>Payment terms</label><select id="bf-terms" onchange="billChanged()"${dis}>${lsOptions(terms,i.payment_terms||'30 days')}</select></div>
      <div class="form-field"><label>Prepared by</label><input id="bf-prepared" list="bf-prepared-list" value="${v('prepared_by')}" oninput="billChanged()"${dis}><datalist id="bf-prepared-list">${[...new Set(['Simon Homer','Andy Jackson',billMe()].filter(Boolean))].map(n=>`<option value="${esc(n)}">`).join('')}</datalist></div>
    </div>
    <div class="form-section-label" style="display:flex;justify-content:space-between;align-items:center"><span>Lines</span>${ro?'':'<button class="btn btn-edit" onclick="billAddLine()">+ Add line</button>'}</div>
    <div id="bill-lines"></div>
    <div class="bill-totals" id="bill-totals"></div>
    <div class="form-row">
      <div class="form-field"><label>Note printed under the payment details (optional)</label><textarea id="bf-footer" rows="2" oninput="billChanged()"${dis}>${v('footer_note')}</textarea></div>
      <div class="form-field"><label>Internal notes (never printed)</label><textarea id="bf-notes" rows="2" oninput="billChanged(1)">${v('internal_notes')}</textarea></div>
    </div>`;
  if(billEdit._poAuto===undefined&&i.po_number&&i.po_number===billPoFor(billAcc(),billCT(i)))billEdit._poAuto=i.po_number;
  billRuleShow();billRenderLines();billFoot();billAsk(null);billPoHint();
  document.getElementById('bill-modal').classList.add('open');
  billPreviewSoon(50);
}
function billRenderLines(){
  const ro=billEdit.inv.status!=='draft',el=document.getElementById('bill-lines');
  el.innerHTML=billEdit.lines.map((l,n)=>{
    const tag=BILL_LINE_TAG[l.line_type],cost=l.cost_amount!=null&&l.line_type==='rebill'?` · cost ${fmtMoney(l.cost_amount)}`:'';
    return `<div class="bill-line" data-k="${l._k}">
      <div class="bill-line-desc"><textarea rows="${Math.max(1,String(l.description||'').split('\n').length)}" placeholder="Description" oninput="billLineGrow(this);billChanged()"${ro?' disabled':''}>${esc(l.description||'')}</textarea>${tag?`<div class="bill-line-tag">${tag}${cost}</div>`:''}</div>
      <input class="bill-line-amt" inputmode="decimal" placeholder="0.00" value="${l.amount===''||l.amount==null?'':Number(l.amount).toFixed(2)}" oninput="billChanged()"${ro?' disabled':''}>
      <select class="bill-line-vat" onchange="billChanged()"${ro?' disabled':''}><option value="standard"${l.vat_code!=='outside'?' selected':''}>VAT 20%</option><option value="outside"${l.vat_code==='outside'?' selected':''}>No VAT</option></select>
      ${ro?'':`<span class="bill-line-btns"><button title="Move up" onclick="billMoveLine(${l._k},-1)"${n===0?' disabled':''}>↑</button><button title="Move down" onclick="billMoveLine(${l._k},1)"${n===billEdit.lines.length-1?' disabled':''}>↓</button><button title="Remove line" onclick="billRemoveLine(${l._k})">✕</button></span>`}
    </div>`;}).join('')||'<div class="bill-empty">No lines yet.</div>';
  billShowTotals();billGrowAll(el);
}
// A text box is as tall as what is in it: long wording wraps and the box grows, it is never clipped.
function billLineGrow(t){if(!t||!t.offsetParent)return;t.style.height='auto';t.style.height=(t.scrollHeight+2)+'px';}
function billGrowAll(root){requestAnimationFrame(()=>{(root||document).querySelectorAll('.bill-line textarea,textarea.bill-grow').forEach(billLineGrow);});}
window.addEventListener('resize',()=>{clearTimeout(window._billGrowT);window._billGrowT=setTimeout(()=>billGrowAll(),120);});
// Pull what is on screen back into billEdit (the form is the source while editing).
function billRead(){
  if(!billEdit)return;const i=billEdit.inv,g=id=>{const e=document.getElementById(id);return e?e.value:'';};
  if(i.status==='draft'){
    Object.assign(i,{account_id:g('bf-account')||null,bill_to_name:g('bf-name').trim(),bill_to_address:g('bf-address').replace(/\s+$/,''),bill_to_email:g('bf-email').trim(),customer:g('bf-customer').trim(),title:g('bf-title').trim(),invoice_date:g('bf-date')||null,po_number:g('bf-po').trim(),payment_method:g('bf-method')||'bacs',payment_terms:g('bf-terms'),prepared_by:g('bf-prepared').trim(),footer_note:g('bf-footer').trim()});
    billRuleRead();
    document.querySelectorAll('#bill-lines .bill-line').forEach(row=>{const l=billEdit.lines.find(x=>x._k==row.dataset.k);if(!l)return;l.description=row.querySelector('textarea').value;const a=row.querySelector('.bill-line-amt').value.trim();l.amount=a===''?'':billR2(billNum(a));l.vat_code=row.querySelector('.bill-line-vat').value;});
    Object.assign(i,billTotals(billEdit.lines));
  }
  i.internal_notes=g('bf-notes').trim();
}
function billShowTotals(){
  const i=billEdit.inv,t=i.status==='draft'?billTotals(billEdit.lines):i,el=document.getElementById('bill-totals');
  if(el)el.innerHTML=`<span>Net <strong>${fmtMoney(t.net)}</strong></span><span>VAT <strong>${fmtMoney(t.vat)}</strong></span><span class="tot">${i.kind==='credit'?'Credit':'To pay'} <strong>${fmtMoney(t.total)}</strong></span>`;
}
function billChanged(quiet){if(!billEdit)return;billEdit.dirty=true;if(quiet)return;billRead();billShowTotals();billPreviewSoon();}
function billAccountPicked(){
  const acc=(allAccounts||[]).find(a=>a.id===document.getElementById('bf-account').value);
  if(acc){const d=billAccountDefaults(acc),set=(id,val)=>{document.getElementById(id).value=val||'';};
    set('bf-name',d.bill_to_name);set('bf-address',d.bill_to_address);set('bf-email',d.bill_to_email);set('bf-customer',d.customer);set('bf-method',d.payment_method);
    const t=document.getElementById('bf-terms');if(![...t.options].some(o=>o.value===d.payment_terms))t.add(new Option(d.payment_terms,d.payment_terms));t.value=d.payment_terms;}
  billPoAuto(true);billRuleShow(true);billRuleApply();billChanged();
}
function billAddLine(){billRead();billEdit.lines.push(billLineBlank());billEdit.dirty=true;billRenderLines();const t=document.querySelectorAll('#bill-lines textarea');if(t.length)t[t.length-1].focus();}
function billRemoveLine(k){billRead();billEdit.lines=billEdit.lines.filter(l=>l._k!==k);billEdit.dirty=true;billRenderLines();billPreviewSoon();}
function billMoveLine(k,d){billRead();const a=billEdit.lines,n=a.findIndex(l=>l._k===k),m=n+d;if(n<0||m<0||m>=a.length)return;[a[n],a[m]]=[a[m],a[n]];billEdit.dirty=true;billRenderLines();billPreviewSoon();}

function billFoot(){
  const i=billEdit.inv,s=i.status,B=(label,fn,cls,title)=>`<button class="${cls||'btn-secondary-modal'}" onclick="${fn}"${title?` title="${esc(title)}"`:''}>${label}</button>`;
  const hasHire=billEdit.lines.some(l=>l.line_type==='hire'),left=[],right=[];
  if(s==='draft'){
    if(i.id)left.push(i.invoice_number?B('Void','billVoidAsk()'):B('Delete draft','billDelete()'));
    right.push(B('Download draft PDF','billPdfDownload()'));if(hasHire)right.push(B('Summary sheet','billSummaryDownload()'));
    right.push(B('Save draft','billSave()'));right.push(B(i.invoice_number?'Issue again as '+billNo(i):'Issue '+(i.kind==='credit'?'credit note':'invoice'),'billIssue()','btn-primary-modal','Gives it the next number and locks it'));
  }else{
    if(s==='issued'||s==='sent'){left.push(B('Reopen','billReopen()','','Back to a draft to change it; keeps its number'));left.push(B('Void','billVoidAsk()'));}
    if(s!=='void'&&i.kind!=='credit')left.push(B('Credit note','billCredit()'));
    left.push(B('Copy as new','billCopy()'));
    right.push(B('Download PDF','billPdfDownload()',s==='paid'||s==='void'?'btn-primary-modal':''));if(hasHire)right.push(B('Summary sheet','billSummaryDownload()'));
    if(s==='issued')right.push(B('Mark as sent','billMarkSent()','btn-primary-modal'));
    if(s==='issued'||s==='sent')right.push(B(i.kind==='credit'?'Mark as settled':'Mark as paid','billPaidAsk()',s==='sent'?'btn-primary-modal':''));
    if(s==='paid')right.push(B('Not paid after all','billUnpaid()'));
    right.unshift(B('Save notes','billSaveNotes()'));
  }
  document.getElementById('bill-foot').innerHTML=`<span style="margin-right:auto;display:flex;gap:8px;flex-wrap:wrap">${left.join('')}</span>${right.join('')}`;
}
// Small in-window question (reason / date) instead of a browser pop-up.
function billAsk(html){const el=document.getElementById('bill-ask');if(!html){el.style.display='none';el.innerHTML='';return;}el.innerHTML=html;el.style.display='flex';const f=el.querySelector('input');if(f)f.focus();}

function billPdfInv(){const i=Object.assign({},billEdit.inv);if(!i.invoice_date)i.invoice_date=billToday();if(i.credit_of){const o=billInv(i.credit_of);if(o)i.credit_ref=billNo(o);}return i;}
function billPreviewSoon(ms){clearTimeout(_billPrevTimer);_billPrevTimer=setTimeout(billPreview,ms==null?700:ms);}
async function billPreview(){
  if(!billEdit)return;const fr=document.getElementById('bill-prev');if(!fr||fr.offsetParent===null)return;
  const seq=++_billPrevSeq,note=document.getElementById('bill-prev-note');
  try{billRead();const bytes=await billPdfBytes(billPdfInv(),billEdit.lines);if(seq!==_billPrevSeq||!billEdit)return;
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));fr.src=url+'#toolbar=0&navpanes=0&view=FitH';if(_billPrevUrl)URL.revokeObjectURL(_billPrevUrl);_billPrevUrl=url;
    note.textContent=billEdit.inv.status==='draft'?'Preview — draft, no number yet':'Preview';
  }catch(e){note.textContent='Preview not available — '+e.message;}
}
async function billPreviewTab(){const w=window.open('','_blank');try{billRead();const bytes=await billPdfBytes(billPdfInv(),billEdit.lines);const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));if(w)w.location=url;else billDownload(bytes,billFileName()+'.pdf','application/pdf');}catch(e){if(w)w.close();toast('Could not make the PDF — '+e.message,'error');}}
function billFileName(){return fnInvoice(billEdit.inv,billEdit.lines);}
async function billPdfDownload(){try{billRead();billDownload(await billPdfBytes(billPdfInv(),billEdit.lines),billFileName()+'.pdf','application/pdf');}catch(e){toast('Could not make the PDF — '+e.message,'error');}}
async function billSummaryDownload(){try{billRead();billDownload(await billSummaryXlsx(billEdit.inv,billEdit.lines),fnSummary(billPdfInv())+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');}catch(e){toast('Could not make the summary — '+e.message,'error');}}

// ── Charge type: its rule, and the PO it brings in ──
function billAcc(){const e=document.getElementById('bf-account'),id=e?e.value:(billEdit&&billEdit.inv.account_id);return (allAccounts||[]).find(a=>a.id===id)||null;}
function billCtNow(){const e=document.getElementById('bf-ct');return e?e.value:billCT(billEdit.inv);}
function billDraft(){return !!billEdit&&billEdit.inv.status==='draft';}
// The boxes a charge type adds under the dropdown. Management fees: month, vehicles, fee. Set-up fee: car, driver, reg, delivery, fee — once per vehicle.
function billRuleShow(fromAccount){
  const el=document.getElementById('bf-rule');if(!el||!billEdit)return;
  const i=billEdit.inv,ct=billCtNow(),r=billRef(i),acc=billAcc(),a=v=>esc(v==null?'':v);
  if(!billDraft()||i.kind==='credit'){el.innerHTML='';return;}
  if(ct===BILL_CT_MGMT){
    const stored=billFee(acc,'mgmt_fee'),rate=fromAccount||r.mf_rate==null?stored:r.mf_rate;
    el.innerHTML=`<div class="bill-rule"><div class="form-row trio">
      <div class="form-field"><label>Month the fee is for</label><input type="month" id="bf-mf-month" value="${a(r.mf_month||billLastMonth())}" oninput="billRuleApply()"></div>
      <div class="form-field"><label>Number of vehicles</label><input type="number" min="0" step="1" inputmode="numeric" id="bf-mf-n" value="${a(r.mf_vehicles)}" oninput="billRuleApply()"></div>
      <div class="form-field"><label>Fee per vehicle a month (£)</label><input inputmode="decimal" id="bf-mf-rate" value="${rate==null?'':Number(rate).toFixed(2)}" oninput="billRuleApply()"></div>
    </div><div class="bill-hint" id="bf-rule-hint"></div></div>`;
  }else if(ct===BILL_CT_SETUP){
    const stored=billFee(acc,'setup_fee'),items=billSuItems(r);
    items.forEach(x=>{if(fromAccount||x.fee==null)x.fee=stored||250;});
    el.innerHTML=`<div class="bill-rule"><div id="bf-su-list">${items.map((x,n)=>billSuRowHtml(x,n,items.length)).join('')}</div>
      <div class="bill-su-add"><button type="button" class="btn btn-edit" onclick="billSuAdd()">+ Add another vehicle</button></div>
      <div class="bill-hint" id="bf-rule-hint"></div></div>`;
  }else el.innerHTML='';
  billRuleHint();
}
// Set-up fees: one invoice can carry several vehicles, each with its own line. They are kept as source_ref.su_items
// [{id,vehicle,driver,reg,delivery,fee}]; an invoice saved before that has the single su_vehicle / su_driver… keys, read as one vehicle.
function billSuItems(r){
  r=r||{};
  if(Array.isArray(r.su_items)&&r.su_items.length)return r.su_items.map(x=>Object.assign({},x));
  return [{id:'su0',vehicle:r.su_vehicle||null,driver:r.su_driver||null,reg:r.su_reg||null,delivery:r.su_delivery||null,fee:r.su_fee==null?null:r.su_fee}];
}
function billSuRowHtml(x,n,count){
  const a=v=>esc(v==null?'':v),fee=x.fee;
  return `<div class="bill-su-row" data-id="${a(x.id)}">${count>1?`<div class="bill-su-head"><span>Vehicle ${n+1}</span><a href="#" onclick="billSuRemove('${a(x.id)}');return false">Remove</a></div>`:''}
    <div class="form-row trio">
      <div class="form-field"><label>Vehicle</label><input class="su-vehicle" placeholder="e.g. Citroen Berlingo" value="${a(x.vehicle)}" oninput="billRuleApply()"></div>
      <div class="form-field"><label>Driver</label><input class="su-driver" value="${a(x.driver)}" oninput="billRuleApply()"></div>
      <div class="form-field"><label>Registration</label><input class="su-reg" value="${a(x.reg)}" oninput="billRuleApply()"></div>
    </div><div class="form-row trio">
      <div class="form-field"><label>Delivery date</label><input type="date" class="su-delivery" value="${a(x.delivery)}" oninput="billRuleApply()"></div>
      <div class="form-field"><label>Set-up fee (£)</label><input inputmode="decimal" class="su-fee" value="${fee==null?'':Number(fee).toFixed(2)}" oninput="billRuleApply()"></div>
      <div></div>
    </div></div>`;
}
function billSuAdd(){
  if(!billDraft())return;billRead();
  const i=billEdit.inv,r=Object.assign({},billRef(i)),items=billSuItems(r),last=items[items.length-1];
  // The new vehicle starts with the fee of the one above it (the account's, or whatever was typed for this invoice).
  items.push({id:'su'+Date.now().toString(36)+Math.floor(Math.random()*1e4).toString(36),vehicle:null,driver:null,reg:null,delivery:null,fee:last&&last.fee!=null?last.fee:(billFee(billAcc(),'setup_fee')||250)});
  r.su_items=items;i.source_ref=r;
  billRuleShow();billRuleApply();
  const rows=document.querySelectorAll('#bf-su-list .bill-su-row'),f=rows.length?rows[rows.length-1].querySelector('.su-vehicle'):null;if(f)f.focus();
}
function billSuRemove(id){
  if(!billDraft())return;billRead();
  const i=billEdit.inv,r=Object.assign({},billRef(i)),items=billSuItems(r).filter(x=>x.id!==id);if(!items.length)return;
  r.su_items=items;i.source_ref=r;
  billRuleShow();billRuleApply();
}
// What the boxes say goes on the invoice's record (source_ref), so a saved draft opens as it was left.
function billRuleRead(){
  const i=billEdit.inv,e=document.getElementById('bf-ct');if(!e)return;
  const r=Object.assign({},billRef(i)),ct=e.value,g=id=>{const x=document.getElementById(id);return x?x.value.trim():null;},num=id=>{const v=g(id);return v==null||v===''?null:billR2(billNum(v));};
  if(ct)r.charge_type=ct;else delete r.charge_type;
  if(ct===BILL_CT_MGMT){if(document.getElementById('bf-mf-month')){r.mf_month=g('bf-mf-month')||null;const n=parseInt(g('bf-mf-n'),10);r.mf_vehicles=isNaN(n)||n<0?null:n;r.mf_rate=num('bf-mf-rate');}}
  else['mf_month','mf_vehicles','mf_rate'].forEach(k=>delete r[k]);
  const suOld=['su_vehicle','su_driver','su_reg','su_delivery','su_fee'];
  if(ct===BILL_CT_SETUP){const rows=document.querySelectorAll('#bf-su-list .bill-su-row');
    if(rows.length){r.su_items=[...rows].map(row=>{const q=c=>{const x=row.querySelector('.'+c);return x?x.value.trim():'';},f=q('su-fee');
        return {id:row.dataset.id,vehicle:q('su-vehicle')||null,driver:q('su-driver')||null,reg:q('su-reg').toUpperCase()||null,delivery:q('su-delivery')||null,fee:f===''?null:billR2(billNum(f))};});
      suOld.forEach(k=>delete r[k]);}}
  else suOld.concat('su_items').forEach(k=>delete r[k]);
  i.source_ref=Object.keys(r).length?r:null;
}
// Writes the rule's line and the list description from the boxes. Wording follows the invoices raised by hand:
// "Monthly fleet management fee for September 2026 / 173 vehicles @ £15.00 each". Anything typed on further rows
// of the line (e.g. "per attached summary") is kept.
function billRuleApply(){
  if(!billDraft())return;billRead();
  const i=billEdit.inv,r=billRef(i);let type=null,head=[],amount='',title='';
  if(r.charge_type===BILL_CT_MGMT){
    type='mgmt_fee';const mon=billMonthName(r.mf_month);
    head=['Monthly fleet management fee'+(mon?' for '+mon:'')];title='Fleet management fee'+(mon?' – '+mon:'');
    if(r.mf_vehicles!=null&&r.mf_rate!=null){head.push(r.mf_vehicles+' vehicle'+(r.mf_vehicles===1?'':'s')+' @ £'+Number(r.mf_rate).toFixed(2)+' each');amount=billR2(r.mf_vehicles*r.mf_rate);}
  }else if(r.charge_type===BILL_CT_SETUP){billSuApply(r);return;}
  if(!type){billRuleHint();return;}
  let l=billEdit.lines.find(x=>x.line_type===type);
  if(!l){
    l=billEdit.lines.find(x=>(!x.line_type||x.line_type==='manual')&&!String(x.description||'').trim()&&!billNum(x.amount));
    if(l)l.line_type=type;else{l=billLineBlank({line_type:type});billEdit.lines.unshift(l);}
    l.meta=null;
  }
  const keep=l.meta&&l.meta.gen!=null?String(l.description||'').split('\n').slice(l.meta.gen):[];
  l.description=head.concat(keep).join('\n');l.amount=amount;l.vat_code='standard';l.meta={gen:head.length};
  const t=document.getElementById('bf-title');
  if(t&&(!t.value.trim()||t.value===billEdit._autoTitle||/^Fleet management fee( – [A-Z][a-z]+ \d{4})?$/.test(t.value))){t.value=title;i.title=title;}
  billEdit._autoTitle=title;billEdit.dirty=true;
  billRenderLines();billPreviewSoon();billRuleHint();
}
// Set-up fees: one line per vehicle, in the order of the boxes, each in the hand-raised wording
// ("Set-up fee for Citroen Berlingo for the following driver: / Name – REG – delivery 01/12/2026"). Typed rows under a line are kept.
function billSuApply(r){
  const i=billEdit.inv,items=billSuItems(r),ids=items.map(x=>x.id),typed=l=>l.meta&&l.meta.gen!=null?String(l.description||'').split('\n').slice(l.meta.gen):[];
  // A line written before there could be several vehicles belongs to the first one.
  const old=billEdit.lines.find(l=>l.line_type==='setup_fee'&&!(l.meta&&l.meta.su));
  if(old&&!billEdit.lines.some(l=>l.line_type==='setup_fee'&&l.meta&&l.meta.su===ids[0]))old.meta=Object.assign({},old.meta||{},{su:ids[0]});
  // A vehicle taken off takes its line with it, unless something was typed under it — then it stays as an ordinary line.
  billEdit.lines=billEdit.lines.filter(l=>{if(l.line_type!=='setup_fee'||(l.meta&&ids.includes(l.meta.su)))return true;
    if(!typed(l).length)return false;l.line_type='manual';l.meta=null;return true;});
  let prev=null;
  items.forEach(x=>{
    const who=[x.driver,x.reg,x.delivery?'delivery '+fmtUK(x.delivery):''].filter(Boolean).join(' – ');
    const head=who?['Set-up fee'+(x.vehicle?' for '+x.vehicle:'')+' for the following driver:',who]:['Set-up fee'+(x.vehicle?' for '+x.vehicle:'')];
    let l=billEdit.lines.find(y=>y.line_type==='setup_fee'&&y.meta&&y.meta.su===x.id);
    if(!l){
      if(prev){l=billLineBlank({line_type:'setup_fee'});billEdit.lines.splice(billEdit.lines.indexOf(prev)+1,0,l);}
      else{l=billEdit.lines.find(y=>(!y.line_type||y.line_type==='manual')&&!String(y.description||'').trim()&&!billNum(y.amount));
        if(l)l.line_type='setup_fee';else{l=billLineBlank({line_type:'setup_fee'});billEdit.lines.unshift(l);}}
      l.meta=null;
    }
    l.description=head.concat(typed(l)).join('\n');l.amount=x.fee==null?'':x.fee;l.vat_code='standard';l.meta={gen:head.length,su:x.id};
    prev=l;
  });
  if(!billEdit.lines.length)billEdit.lines.push(billLineBlank());
  const one=items[0],title=items.length>1?'Set-up fees – '+items.length+' vehicles':'Set-up fee'+([one.driver,one.reg].filter(Boolean).length?' – '+[one.driver,one.reg].filter(Boolean).join(' '):'');
  const t=document.getElementById('bf-title');
  if(t&&(!t.value.trim()||t.value===billEdit._autoTitle||/^Set-up fees – \d+ vehicles$/.test(t.value))){t.value=title;i.title=title;}
  billEdit._autoTitle=title;billEdit.dirty=true;
  billRenderLines();billPreviewSoon();billRuleHint();
}
function billRuleHint(){
  const el=document.getElementById('bf-rule-hint');if(!el||!billEdit)return;
  const acc=billAcc(),ct=billCtNow(),i=billEdit.inv,out=[],fig=id=>{const x=document.getElementById(id);return x&&x.value.trim()!==''?billR2(billNum(x.value)):null;};
  if(ct===BILL_CT_MGMT){
    const stored=billFee(acc,'mgmt_fee'),typed=fig('bf-mf-rate');
    if(!acc)out.push('Pick the account to bring in its monthly fee.');
    else if(stored)out.push(typed===stored?`${esc(acc.company_name)}'s fee, kept on the account.`:`The account's fee is £${stored.toFixed(2)} a vehicle a month.`);
    else out.push('No monthly fee is kept on this account yet.');
    if(acc&&typed>0&&typed!==stored)out.push(`<a href="#" onclick="billFeeKeep('mgmt_fee');return false">Keep £${typed.toFixed(2)} as the account's fee</a>`);
    const prev=acc?allSalesInvoices.filter(x=>x.account_id===acc.id&&x.id!==i.id&&x.status!=='void'&&x.kind!=='credit'&&billRef(x).charge_type===BILL_CT_MGMT&&billRef(x).mf_vehicles!=null).sort((a,b)=>String(b.source_ref.mf_month||'').localeCompare(String(a.source_ref.mf_month||'')))[0]:null;
    if(prev)out.push(`Last time: ${prev.source_ref.mf_vehicles} vehicles for ${esc(billMonthName(prev.source_ref.mf_month))}${prev.invoice_number?' (invoice '+esc(billNo(prev))+')':' (a draft)'}.`);
    const dup=acc&&document.getElementById('bf-mf-month')?allSalesInvoices.find(x=>x.account_id===acc.id&&x.id!==i.id&&x.status!=='void'&&x.kind!=='credit'&&billRef(x).charge_type===BILL_CT_MGMT&&billRef(x).mf_month===document.getElementById('bf-mf-month').value):null;
    if(dup)out.push(`<span class="bill-warn">${esc(billMonthName(dup.source_ref.mf_month))} is already on ${dup.invoice_number?'invoice '+esc(billNo(dup)):'another draft'}.</span>`);
  }else if(ct===BILL_CT_SETUP){
    const stored=billFee(acc,'setup_fee'),items=billSuItems(billRef(i)),fees=[...document.querySelectorAll('#bf-su-list .su-fee')].map(x=>x.value.trim()===''?null:billR2(billNum(x.value)));
    const same=fees.length&&fees.every(f=>f===fees[0]),typed=same?fees[0]:null;
    if(fees.length>1)out.push(`${fees.length} vehicles, one line each: ${fmtMoney(billR2(fees.reduce((t,f)=>t+(f||0),0)))} before VAT.`);
    if(acc&&stored)out.push(same&&typed===stored?`${esc(acc.company_name)}'s set-up fee, kept on the account.`:`The account's set-up fee is £${stored.toFixed(2)}.`);
    if(acc&&typed>0&&typed!==stored)out.push(`<a href="#" onclick="billFeeKeep('setup_fee');return false">Keep £${typed.toFixed(2)} as the account's set-up fee</a>`);
    // The same registration twice: on this invoice, or already on another set-up fee invoice for the client.
    const reg=x=>String(x||'').replace(/\s+/g,'').toUpperCase(),mine=items.map(x=>reg(x.reg)).filter(Boolean);
    const twice=[...new Set(mine.filter((x,n)=>mine.indexOf(x)!==n))];
    if(twice.length)out.push(`<span class="bill-warn">${esc(twice.join(', '))} is on this invoice twice.</span>`);
    if(acc)mine.filter((x,n)=>mine.indexOf(x)===n).forEach(g=>{
      const dup=allSalesInvoices.find(x=>x.account_id===acc.id&&x.id!==i.id&&x.status!=='void'&&x.kind!=='credit'&&billRef(x).charge_type===BILL_CT_SETUP&&billSuItems(billRef(x)).some(y=>reg(y.reg)===g));
      if(dup)out.push(`<span class="bill-warn">${esc(g)} already has a set-up fee on ${dup.invoice_number?'invoice '+esc(billNo(dup)):'another draft'}.</span>`);});
  }
  el.innerHTML=out.join(' ');
}
async function billFeeKeep(key){
  const acc=billAcc(),x=key==='mgmt_fee'?document.getElementById('bf-mf-rate'):document.querySelector('#bf-su-list .su-fee'),v=x?billR2(billNum(x.value)):0;if(!acc||!(v>0))return;
  try{await billAccPatch(acc.id,b=>{b[key]=v;});toast('Kept on '+acc.company_name+'\'s account','success');billRuleHint();billPoRefresh(acc.id);}catch(e){toast('Could not save — '+billErr(e),'error');}
}
function billCtPicked(){
  if(!billDraft())return;billRead();
  const ct=billCtNow(),mine=ct===BILL_CT_MGMT?'mgmt_fee':ct===BILL_CT_SETUP?'setup_fee':null;
  // A line the previous charge type wrote goes, unless something was typed under it — then it stays as an ordinary line.
  billEdit.lines=billEdit.lines.filter(l=>{if((l.line_type!=='mgmt_fee'&&l.line_type!=='setup_fee')||l.line_type===mine)return true;
    if(l.meta&&l.meta.gen!=null&&String(l.description||'').split('\n').length<=l.meta.gen)return false;l.line_type='manual';l.meta=null;return true;});
  if(!billEdit.lines.length)billEdit.lines.push(billLineBlank());
  const t=document.getElementById('bf-title');if(t&&billEdit._autoTitle&&t.value===billEdit._autoTitle&&!mine){t.value='';billEdit.inv.title='';}
  billRuleShow();billPoAuto();
  if(mine)billRuleApply();else{billRenderLines();billPreviewSoon();}
  billEdit.dirty=true;
}
// The PO box follows the account and the charge type until something else is typed in it.
function billPoAuto(force){
  const box=document.getElementById('bf-po');if(!box||!billDraft())return;
  const want=billPoFor(billAcc(),billCtNow()),cur=box.value.trim();
  if(force||!cur||cur===billEdit._poAuto){box.value=want;billEdit._poAuto=want;billEdit.inv.po_number=want;}
  billPoHint();
}
function billPoHint(){
  const el=document.getElementById('bf-po-hint'),box=document.getElementById('bf-po');if(!el||!box||!billEdit)return;
  const acc=billAcc(),ct=billCtNow(),cur=box.value.trim();let h='';
  if(billDraft()&&acc){
    const own=billPoFor(acc,ct,true),gen=billPoFor(acc,''),standing=ct&&!BILL_CT_ONEOFF.includes(ct);
    if(cur&&ct&&cur===own)h=`The account's ${esc(ct)} PO.`;
    else if(cur&&cur===gen)h=`The account's PO for any other charge.`;
    else if(cur&&standing)h=`<a href="#" onclick="billPoKeep();return false">Keep as the account's ${esc(ct)} PO</a>${own?' (now '+esc(own)+')':''}`;
    else if(!cur&&standing)h=`No ${esc(ct)} PO is kept on this account. <a href="#" onclick="billPoEdit('${acc.id}');return false">Add one</a>`;
  }
  el.innerHTML=h;
}
async function billPoKeep(){
  const acc=billAcc(),ct=billCtNow(),box=document.getElementById('bf-po'),po=box?box.value.trim():'';if(!acc||!ct||!po)return;
  try{
    await billAccPatch(acc.id,b=>{const pos=billPos({billing:b}).filter(x=>(x.type||'')!==ct).map(x=>Object.assign({},x));pos.push({type:ct,po});b.pos=pos;delete b.po_number;delete b.licence_po;});
    billEdit._poAuto=po;toast('Kept as '+acc.company_name+'\'s '+ct+' PO','success');billPoHint();billPoRefresh(acc.id);
  }catch(e){toast('Could not save — '+billErr(e),'error');}
}
// A movement's customer reference and the invoice's PO are one thing: typed on the job it comes through to the
// invoice; typed here on the invoice of a single movement that has none, it goes back on the job.
async function billPoToJob(inv,lines){
  const po=String(inv.po_number||'').trim(),ids=[...new Set(lines.map(l=>l.movement_id).filter(Boolean))];
  if(!po||ids.length!==1||lines.some(l=>l.hire_id))return;
  const m=(await sbReq('covase_movements?id=eq.'+encodeURIComponent(ids[0])+'&select=id,customer_reference'))[0];
  if(!m||String(m.customer_reference||'').trim())return;
  await sbReq('covase_movements?id=eq.'+encodeURIComponent(m.id),{method:'PATCH',body:{customer_reference:po},prefer:'return=minimal'});
  const loc=typeof allMovements!=='undefined'&&Array.isArray(allMovements)?allMovements.find(x=>x.id===m.id):null;if(loc)loc.customer_reference=po;
}

// ── Fees and purchase orders kept on an account ──
lsInjectModal('bill-po-modal',`
  <div class="modal-header"><div class="modal-title" id="bill-po-title">Fees and purchase orders</div><button class="modal-close" onclick="billPoClose()">✕</button></div>
  <div class="modal-body" id="bill-po-body"></div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="billPoClose()">Cancel</button><button class="btn-primary-modal" onclick="billPoSave()">Save fees and POs</button></div>`);
let billPoAccId=null;
function billPoClose(){document.getElementById('bill-po-modal').classList.remove('open');billPoAccId=null;}
function billPoRowHtml(x){
  x=x||{};const types=x.type&&!BILL_CHARGE_TYPES.includes(x.type)?BILL_CHARGE_TYPES.concat([x.type]):BILL_CHARGE_TYPES;
  return `<div class="bp-row"><select class="bp-type">${lsOptions(types,x.type||'','Any other charge')}</select><input class="bp-po" placeholder="PO number" value="${esc(x.po||'')}"><input class="bp-note" placeholder="Note, e.g. April 2026 to March 2027" value="${esc(x.note||'')}"><button class="btn btn-edit" title="Remove this PO" onclick="this.parentNode.remove()">✕</button></div>`;
}
function billPoAddRow(){const w=document.getElementById('bp-rows');w.insertAdjacentHTML('beforeend',billPoRowHtml());const r=w.lastElementChild;if(r)r.querySelector('select').focus();}
async function billPoEdit(accId){
  await lsEnsureCrm();const acc=(allAccounts||[]).find(a=>a.id===accId);if(!acc){toast('Save the account first','error');return;}
  try{const r=await sbReq('covase_accounts?id=eq.'+encodeURIComponent(accId)+'&select=billing');if(r[0])acc.billing=r[0].billing||acc.billing;}catch(e){}
  billPoAccId=accId;const f=billFee(acc,'mgmt_fee'),su=billFee(acc,'setup_fee'),pos=billPos(acc);
  document.getElementById('bill-po-title').textContent='Fees and purchase orders — '+acc.company_name;
  document.getElementById('bill-po-body').innerHTML=`
    <div class="form-section-label">Fees</div>
    <div class="form-row">
      <div class="form-field"><label>Monthly management fee (£ per vehicle)</label><input id="bp-mgmt" inputmode="decimal" value="${f?f.toFixed(2):''}" placeholder="e.g. 15.00"><div class="bill-hint">A Management fees invoice works out vehicles × this.</div></div>
      <div class="form-field"><label>Set-up fee (£ per vehicle)</label><input id="bp-setup" inputmode="decimal" value="${su?su.toFixed(2):''}" placeholder="250.00 if left blank"></div>
    </div>
    <div class="form-section-label">Purchase orders</div>
    <div class="bill-hint" style="margin-bottom:10px">Keep the POs that stay the same for a while here, one per charge type — a yearly PO for management fees, say. An invoice brings in the one for its charge type; when the client sends a new one, change it here. A PO that belongs to one job (a short hire, a movement) is still typed on the job or the invoice.</div>
    <div id="bp-rows">${pos.map(billPoRowHtml).join('')}</div>
    <button class="btn btn-edit" style="width:auto" onclick="billPoAddRow()">+ Add a PO</button>`;
  document.getElementById('bill-po-modal').classList.add('open');
}
async function billPoSave(){
  const id=billPoAccId;if(!id)return;
  const rows=[...document.querySelectorAll('#bp-rows .bp-row')].map(r=>({type:r.querySelector('.bp-type').value,po:r.querySelector('.bp-po').value.trim(),note:r.querySelector('.bp-note').value.trim()})).filter(x=>x.po);
  const seen=new Set(),twice=rows.find(x=>{if(seen.has(x.type))return true;seen.add(x.type);return false;});
  if(twice){toast('There are two POs for '+(twice.type||'Any other charge')+' — keep one','error');return;}
  const mg=billR2(billNum(document.getElementById('bp-mgmt').value)),su=billR2(billNum(document.getElementById('bp-setup').value));
  try{
    await billAccPatch(id,b=>{if(mg>0)b.mgmt_fee=mg;else delete b.mgmt_fee;if(su>0)b.setup_fee=su;else delete b.setup_fee;
      b.pos=rows.map(x=>x.note?x:{type:x.type,po:x.po});delete b.po_number;delete b.licence_po;});
    billPoClose();toast('Fees and POs saved','success');billPoRefresh(id);
    if(billDraft()&&billEdit.inv.account_id===id||billDraft()&&billAcc()&&billAcc().id===id){billPoAuto();billRuleShow(true);billRuleApply();}
    if(typeof renderBillRun==='function'&&typeof currentViewId!=='undefined'&&currentViewId==='hires-recharge')renderBillRun();
  }catch(e){toast('Could not save — '+billErr(e),'error');}
}
// Wherever an account's fees and POs are shown in words, bring the words up to date.
function billPoRefresh(accId){
  const acc=(allAccounts||[]).find(a=>a.id===accId);
  document.querySelectorAll('[data-bspo]').forEach(e=>{if(e.dataset.bspo===accId)e.textContent=billPoSummary(acc)||'Nothing kept yet';});
  acfBillingRender();
}
// The account form's own line about them (clients only; a new account has to be saved first).
function acfBillingRender(){
  const w=document.getElementById('acf-billing-wrap');if(!w)return;
  const t=document.getElementById('acf-type'),id=typeof editAccountId!=='undefined'?editAccountId:null,acc=id?(allAccounts||[]).find(a=>a.id===id):null;
  if(!t||t.value!=='client'){w.style.display='none';return;}
  w.style.display='';
  w.innerHTML=acc?fnAccBoxHtml(acc)+`<div class="form-field"><label>Fees and purchase orders</label><div class="acf-billing-line"><span data-bspo="${esc(acc.id)}">${esc(billPoSummary(acc)||'Nothing kept yet')}</span><button type="button" class="btn btn-edit" onclick="billPoEdit('${esc(acc.id)}')">Edit fees and POs</button></div><div class="bill-hint">The monthly management fee per vehicle, and the POs an invoice brings in for each charge type.</div></div>`
    :`<div class="form-field"><label>Fees and purchase orders</label><div class="bill-hint">Save the account first — then its monthly fee and POs can be added here.</div></div>`;
}

// ── Saving ──
function billInvBody(i){
  const b={};['kind','account_id','bill_to_name','bill_to_address','bill_to_email','customer','title','invoice_date','payment_terms','payment_method','po_number','prepared_by','footer_note','internal_notes','net','vat','total','source','source_ref','credit_of'].forEach(k=>{b[k]=i[k]===''?null:(i[k]===undefined?null:i[k]);});
  b.payment_method=b.payment_method||'bacs';b.source=b.source||'manual';b.due_date=billDue(i);return b;
}
function billLineBody(l,n,invId){
  return {invoice_id:invId,position:n,description:l.description||'',amount:billR2(billNum(l.amount)),vat_code:l.vat_code==='outside'?'outside':'standard',vat_rate:Number(l.vat_rate)||20,line_type:l.line_type||'manual',hire_id:l.hire_id||null,movement_id:l.movement_id||null,supp_id:l.supp_id||null,period_from:l.period_from||null,period_to:l.period_to||null,days:l.days==null?null:l.days,day_rate:l.day_rate==null?null:l.day_rate,cost_amount:l.cost_amount==null?null:l.cost_amount,purchase_invoice_id:l.purchase_invoice_id||null,meta:l.meta||null};
}
// Creates a draft straight from data (used by Ready to bill and supplier rebills). Returns the new id.
async function billCreateDraft(inv,lines){
  const full=billBlank(inv);Object.assign(full,billTotals(lines));
  const body=billInvBody(full);body.created_by=(window.covaseMe&&covaseMe.email)||null;
  const row=(await sbReq('covase_sales_invoices',{method:'POST',body}))[0];
  try{if(lines.length)await sbReq('covase_sales_invoice_lines',{method:'POST',body:lines.map((l,n)=>billLineBody(l,n,row.id)),prefer:'return=minimal'});}
  catch(e){await sbReq('covase_sales_invoices?id=eq.'+row.id,{method:'DELETE',prefer:'return=minimal'}).catch(()=>{});throw e;}
  return row.id;
}
async function billSave(quiet){
  billRead();const i=billEdit.inv;
  if(i.status!=='draft')return billSaveNotes();
  const lines=billEdit.lines.filter(l=>String(l.description||'').trim()||billNum(l.amount));
  if(!i.bill_to_name){toast('Say who the invoice is to first','error');return null;}
  try{
    const body=billInvBody(i);let row;
    if(i.id)row=(await sbReq('covase_sales_invoices?id=eq.'+i.id,{method:'PATCH',body}))[0];
    else{body.created_by=(window.covaseMe&&covaseMe.email)||null;row=(await sbReq('covase_sales_invoices',{method:'POST',body}))[0];}
    if(!row)throw new Error('the invoice could not be saved (has someone else issued it?)');
    // New set of lines in first, old set out second, so a failure never leaves the draft empty.
    const old=await sbReq('covase_sales_invoice_lines?invoice_id=eq.'+row.id+'&select=id');
    if(lines.length)await sbReq('covase_sales_invoice_lines',{method:'POST',body:lines.map((l,n)=>billLineBody(l,n,row.id)),prefer:'return=minimal'});
    if(old.length)await sbReq('covase_sales_invoice_lines?id=in.('+old.map(o=>o.id).join(',')+')',{method:'DELETE',prefer:'return=minimal'});
    billPoToJob(row,lines).catch(()=>{});
    const keepAuto={_poAuto:billEdit._poAuto,_autoTitle:billEdit._autoTitle};
    billEdit.inv=row;billEdit.lines=lines.map(billLineBlank);billEdit.dirty=false;Object.assign(billEdit,keepAuto);
    await loadBillingData();if(!quiet){toast('Draft saved','success');billShow();}
    billAfterChange();return row.id;
  }catch(e){toast('Save failed — '+billErr(e),'error');return null;}
}
async function billSaveNotes(){
  billRead();const i=billEdit.inv;if(!i.id)return;
  try{await sbReq('covase_sales_invoices?id=eq.'+i.id,{method:'PATCH',body:{internal_notes:i.internal_notes||null},prefer:'return=minimal'});billEdit.dirty=false;toast('Notes saved','success');}catch(e){toast('Save failed — '+billErr(e),'error');}
}
function billErr(e){let m=String(e&&e.message||e);try{const j=JSON.parse(m);m=j.message||j.error||m;}catch(_){ }return m;}
async function billRpc(fn,args){
  const r=await sbReq('rpc/'+fn,{method:'POST',body:args});return Array.isArray(r)?r[0]:r;
}
async function billIssue(){
  {const d=document.getElementById('bf-date');if(d&&!d.value)d.value=billToday();} // dated the day it is issued, so the due date can be worked out
  billRead();const i=billEdit.inv;
  // an invoice never goes out without an address when the account has one
  if(!String(i.bill_to_address||'').trim()&&i.account_id){
    const ad=billAccAddress((allAccounts||[]).find(x=>x.id===i.account_id));
    if(ad){i.bill_to_address=ad;const el=document.getElementById('bf-address');if(el)el.value=ad;if(typeof billChanged==='function')billChanged();}
  }
  if(!String(i.bill_to_address||'').trim()&&!confirm('This '+(i.kind==='credit'?'credit note':'invoice')+' has no invoice address.\n\nOK = issue it anyway.\nCancel = go back and add one.'))return;
  if(!billEdit.lines.some(l=>String(l.description||'').trim()||billNum(l.amount))){toast('Add at least one line first','error');return;}
  const t=billTotals(billEdit.lines);
  if(!confirm(`${i.invoice_number?'Issue again as '+billNo(i):'Issue this '+(i.kind==='credit'?'credit note':'invoice')+' — it will be given the next number'}?\n\n${i.bill_to_name||'(no name)'}\n${fmtMoney(t.total)} including VAT\n\nOnce issued it is locked. You can reopen it later if something is wrong.`))return;
  const id=await billSave(true);if(!id)return;
  try{
    const row=await billRpc('covase_sales_invoice_issue',{p_id:id});
    billEdit.inv=row;toast((row.kind==='credit'?'Credit note ':'Invoice ')+billNo(row)+' issued','success');
    await billStorePdf().catch(e=>console.warn('PDF copy not stored:',e));
    await billSideEffects('issued');await loadBillingData();billShow();billAfterChange();
  }catch(e){toast('Could not issue — '+billErr(e),'error');await billOpen(id);}
}
// Keeps the exact PDF that was issued in the private documents store, linked to the invoice.
async function billStorePdf(){
  const i=billEdit.inv,bytes=await billPdfBytes(billPdfInv(),billEdit.lines),name=billFileName()+'.pdf',path=`invoice/${i.id}/${Date.now()}-${name.replace(/[^\w.\-]+/g,'_')}`;
  const r=await fetch(docStorageUrl('documents/'+path),{method:'POST',headers:docHeaders({'Content-Type':'application/pdf','x-upsert':'false'}),body:new Blob([bytes],{type:'application/pdf'})});
  if(!r.ok)throw new Error(await r.text());
  const doc=(await sbReq('covase_documents',{method:'POST',body:{storage_path:path,file_name:name,mime_type:'application/pdf',size_bytes:bytes.length,doc_type:'invoice',source:'generated'}}))[0];
  await sbReq('covase_document_links',{method:'POST',body:{document_id:doc.id,record_type:'invoice',record_id:i.id},prefer:'return=minimal'});
  await sbReq('covase_sales_invoices?id=eq.'+i.id,{method:'PATCH',body:{pdf_document_id:doc.id},prefer:'return=minimal'});i.pdf_document_id=doc.id;
}
async function billReopen(){
  const i=billEdit.inv;if(!confirm(`Reopen ${billNo(i)} as a draft?\n\nIt keeps its number. If it has already gone to the client, a credit note is usually the better route.`))return;
  try{billEdit.inv=await billRpc('covase_sales_invoice_reopen',{p_id:i.id});await loadBillingData();billShow();billAfterChange();toast('Reopened as a draft','success');}catch(e){toast('Could not reopen — '+billErr(e),'error');}
}
function billVoidAsk(){billAsk(`<span>Void ${esc(billNo(billEdit.inv))} — why?</span><input id="bill-ask-in" placeholder="Reason (kept on the record)"><button class="btn-secondary-modal" onclick="billAsk(null)">Cancel</button><button class="btn-primary-modal" onclick="billVoid()">Void it</button>`);}
async function billVoid(){
  const i=billEdit.inv,why=document.getElementById('bill-ask-in').value.trim();if(!why){toast('Give a reason','error');return;}
  try{billEdit.inv=await billRpc('covase_sales_invoice_void',{p_id:i.id,p_reason:why});await billSideEffects('void');await loadBillingData();billShow();billAfterChange();toast(billNo(i)+' is void','success');}catch(e){toast('Could not void — '+billErr(e),'error');}
}
async function billDelete(){
  const i=billEdit.inv;if(!confirm('Delete this draft? Anything on it goes back to "ready to bill".'))return;
  try{await sbReq('covase_sales_invoices?id=eq.'+i.id,{method:'DELETE',prefer:'return=minimal'});await loadBillingData();billClose(true);billAfterChange();toast('Draft deleted','success');}catch(e){toast('Could not delete — '+billErr(e),'error');}
}
async function billPatch(body,msg){
  const i=billEdit.inv;try{const r=await sbReq('covase_sales_invoices?id=eq.'+i.id,{method:'PATCH',body});if(r[0])billEdit.inv=r[0];await loadBillingData();billShow();billAfterChange();if(msg)toast(msg,'success');return true;}catch(e){toast('Could not save — '+billErr(e),'error');return false;}
}
function billMarkSent(){const i=billEdit.inv;billPatch({status:'sent',sent_at:new Date().toISOString(),sent_to:i.bill_to_email||null,sent_by:(window.covaseMe&&covaseMe.email)||null},'Marked as sent');}
function billPaidAsk(){billAsk(`<span>Paid on</span><input type="date" id="bill-ask-in" value="${billToday()}"><input id="bill-ask-note" placeholder="Note (optional) — e.g. GoCardless, bank ref" style="flex:1"><button class="btn-secondary-modal" onclick="billAsk(null)">Cancel</button><button class="btn-primary-modal" onclick="billPaid()">Mark as paid</button>`);}
async function billPaid(){const d=document.getElementById('bill-ask-in').value||billToday(),n=document.getElementById('bill-ask-note').value.trim();if(await billPatch({status:'paid',paid_at:d,paid_note:n||null},'Marked as paid'))billSideEffects('paid');}
async function billUnpaid(){const i=billEdit.inv;if(await billPatch({status:i.sent_at?'sent':'issued',paid_at:null,paid_note:null},'Back to awaiting payment'))billSideEffects('issued');}
function billCredit(){
  const i=billEdit.inv;
  billNew({kind:'credit',credit_of:i.id,account_id:i.account_id,bill_to_name:i.bill_to_name,bill_to_address:i.bill_to_address,bill_to_email:i.bill_to_email,customer:i.customer,title:'Credit for invoice '+billNo(i),payment_method:i.payment_method,payment_terms:i.payment_terms,po_number:i.po_number,source:'credit'},
    billEdit.lines.map(l=>({description:l.description,amount:l.amount,vat_code:l.vat_code,vat_rate:l.vat_rate})));
  toast('Credit note drafted — remove or change lines so it credits only what it should');
}
function billCopy(){const i=billEdit.inv;billNew({account_id:i.account_id,bill_to_name:i.bill_to_name,bill_to_address:i.bill_to_address,bill_to_email:i.bill_to_email,customer:i.customer,title:i.title,payment_method:i.payment_method,payment_terms:i.payment_terms,po_number:i.po_number,footer_note:i.footer_note,source_ref:billCT(i)?Object.assign({},...Object.keys(billRef(i)).filter(k=>k==='charge_type'||/^(mf|su)_/.test(k)).map(k=>({[k]:billRef(i)[k]})),{charge_type:billCT(i)}):null},billEdit.lines.map(l=>({description:l.description,amount:l.amount,vat_code:l.vat_code,vat_rate:l.vat_rate,line_type:l.line_type==='mgmt_fee'||l.line_type==='setup_fee'?l.line_type:'manual'})));}

// What issuing / paying / voiding means for the jobs on the invoice.
//  Movements: Awaiting invoice → Invoiced at issue, → Paid when the invoice is paid, back to Awaiting invoice if it is voided.
//  Hires: billing status → recharged once an off-hired booking is billed to its last day, → paid when all its invoices are.
async function billSideEffects(what){
  try{
    const i=billEdit.inv;if(i.kind==='credit')return;
    const mids=[...new Set(billEdit.lines.map(l=>l.movement_id).filter(Boolean))],hids=[...new Set(billEdit.lines.map(l=>l.hire_id).filter(Boolean))];
    const mv={issued:['completed_pending_fuel','invoiced'],paid:['invoiced','paid'],void:['invoiced','completed_pending_fuel']}[what];
    if(mids.length&&mv)await sbReq(`covase_movements?id=in.(${mids.join(',')})&movement_status=eq.${mv[0]}`,{method:'PATCH',body:{movement_status:mv[1]},prefer:'return=minimal'});
    if(what==='issued'&&mids.length)await sbReq(`covase_movements?id=in.(${mids.join(',')})&movement_status=eq.paid`,{method:'PATCH',body:{movement_status:'invoiced'},prefer:'return=minimal'});
    if(hids.length){await loadBillingData();if(typeof billSyncHires==='function')await billSyncHires(hids);}
    if(mids.length&&typeof loadMovements==='function'&&typeof movementsLoaded!=='undefined'&&movementsLoaded)loadMovements();
  }catch(e){console.warn('billing side effects',e);}
}
// Anything else on screen that shows billing state refreshes itself through here.
function billAfterChange(){
  if(typeof currentViewId==='undefined')return;
  if(typeof billHireStat==='function')billHireStat();
  if(currentViewId==='hires-dashboard'&&typeof renderHireDash==='function')renderHireDash();
  if(currentViewId==='command-centre'&&typeof renderCommandCentre==='function')renderCommandCentre();
  if(currentViewId==='outgoing')renderBilling();
  if(currentViewId==='hires-recharge'&&typeof renderBillRun==='function')renderBillRun();
  if(currentViewId==='received'&&typeof renderSupplierInvoices==='function')renderSupplierInvoices();
  if(typeof updateBadges==='function')updateBadges();
}

// Sidebar counts — called from updateBadges() (05-crm.js).
function billBadges(set){
  set('badge-pending',typeof allInvoices!=='undefined'?allInvoices.filter(i=>i.status==='pending'||i.status==='flagged').length:0);
  set('badge-bill-drafts',allSalesInvoices.filter(i=>i.status==='draft').length);
  const c=typeof billReadyCounts==='function'?billReadyCounts():null;
  set('badge-pending-recharge',c?c.hires+c.supps+c.moves:0);
}
// The "Ready to bill" tile above the hire list.
function billHireStat(){
  const el=document.getElementById('sh-recharge');if(!el)return;
  const c=typeof billReadyCounts==='function'?billReadyCounts():null;
  el.textContent=c?String(c.hires+c.supps):'—';
  const sub=document.getElementById('sh-recharge-sub');if(sub)sub.textContent=c&&(c.hires+c.supps)?fmtMoney(c.hireAmount)+' of hire charges to invoice':'hire charges not yet invoiced';
}
// Someone else changed an invoice: fetch again, quietly.
let _billRtBusy=false;
async function billOnRealtime(){
  if(!billLoaded||_billRtBusy)return;_billRtBusy=true;
  try{await loadBillingData();billAfterChange();}catch(e){}finally{_billRtBusy=false;}
}

// ── Billing set-up ──
lsInjectModal('bill-settings-modal',`
  <div class="modal-header"><div class="modal-title">Billing set-up</div><button class="modal-close" onclick="document.getElementById('bill-settings-modal').classList.remove('open')">✕</button></div>
  <div class="modal-body" id="bill-settings-body"></div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="document.getElementById('bill-settings-modal').classList.remove('open')">Close</button><button class="btn-primary-modal" onclick="saveBillSettings()">Save</button></div>`,true);
async function openBillSettings(){
  await lsEnsureCrm();await billCfgLoad();
  let next='—';try{const c=await sbReq('covase_billing_counter?select=next_number');next=c[0]?c[0].next_number:'—';}catch(e){}
  const admin=window.covaseMe&&covaseMe.role==='admin',clients=(allAccounts||[]).filter(a=>a.type==='client').sort((a,b)=>String(a.company_name).localeCompare(String(b.company_name)));
  document.getElementById('bill-settings-body').innerHTML=`
    <div class="form-section-label">Numbering and short-hire rules</div>
    <div class="form-row trio">
      <div class="form-field"><label>Next invoice number</label><input id="bs-next" type="number" value="${next}" data-was="${next}"${admin?'':' disabled'}><div class="bill-hint">${admin?'Set this to one more than the last number in the old spreadsheet on the day you switch over. It can only go up.':'Only an admin can change this.'}</div></div>
      <div class="form-field"><label>Bill short hires from</label><input id="bs-start" type="date" value="${esc(billSettings.start_date||'')}"><div class="bill-hint">Hire days before this date were invoiced the old way and are never offered here. A client's own date below overrides it.</div></div>
      <div class="form-field"><label>Collection day</label><select id="bs-endday"><option value="clock"${billSettings.count_end_day==='clock'?' selected':''}>By the clock (24-hour days from the delivery time)</option><option value="1"${billSettings.count_end_day!==false&&billSettings.count_end_day!=='clock'?' selected':''}>Always charged (delivery day and collection day both count)</option><option value="0"${billSettings.count_end_day===false?' selected':''}>Never charged</option></select><div class="bill-hint">By the clock: a hire day runs 24 hours from the delivery time, so the collection day is only charged when the car goes back more than 29 minutes later in the day than it was delivered. If a time is missing on the booking the day is charged and flagged. When a replacement car arrives the day the old one goes back, that day is only charged once.</div></div>
    </div>
    <div class="form-section-label">Licence checks</div>
    <div class="form-row trio">
      <div class="form-field"><label>Charge per check (£)</label><input id="bs-lic-price" inputmode="decimal" value="${(Number(billSettings.licence_price)>0?Number(billSettings.licence_price):10).toFixed(2)}"><div class="bill-hint">One price for every check charged on to a client, whatever it cost us.</div></div>
      <div class="form-field"><label>Bill licence checks from</label><input id="bs-lic-from" type="date" value="${esc(billSettings.licence_from||'2026-11-01')}"><div class="bill-hint">Checks before this date were invoiced the old way. They are never offered, but still count as a driver's last check.</div></div>
      <div class="form-field"><label>A fleet driver's check is extra if within (months)</label><input id="bs-lic-months" type="number" min="1" max="24" value="${parseInt(billSettings.licence_months,10)>0?parseInt(billSettings.licence_months,10):11}"><div class="bill-hint">…of their last covered check. The yearly check is covered by the management fee; 11 rather than 12 leaves room for a yearly re-check that lands a few days early.</div></div>
    </div>
    <div class="form-section-label">How each client is invoiced</div>
    <div class="bill-hint" style="margin-bottom:8px">These fill in the invoice automatically. Leave the name blank to use the company name.</div>
    <table class="bill-table bill-clients"><thead><tr><th>Client</th><th>Invoice to</th><th>Invoice address</th><th>Email</th><th>Fees and POs</th><th>Short hires</th><th>Bill from</th></tr></thead><tbody>${clients.map(a=>{const b=a.billing||{};return `<tr data-id="${a.id}"><td><strong>${esc(a.company_name)}</strong><div class="sub">${esc(a.payment_method||'BACS')} · ${esc(a.payment_terms||'')}</div></td>
      <td><input data-f="invoice_name" value="${esc(b.invoice_name||'')}" placeholder="${esc(a.company_name)}"></td>
      <td><textarea data-f="invoice_address" rows="3" placeholder="One line per row">${esc(b.invoice_address||'')}</textarea></td>
      <td><input data-f="invoice_email" value="${esc(b.invoice_email||'')}" placeholder="${esc(a.contact_email||'')}"></td>
      <td><div class="sub" data-bspo="${a.id}">${esc(billPoSummary(a)||'Nothing kept yet')}</div><button class="btn btn-edit" style="margin-top:5px" onclick="billPoEdit('${a.id}')">Edit</button></td>
      <td><select data-f="hire_mode"><option value="per_hire"${b.hire_mode!=='monthly'?' selected':''}>One invoice per hire</option><option value="monthly"${b.hire_mode==='monthly'?' selected':''}>One invoice for the month</option></select><select data-f="hire_period" style="margin-top:5px" title="Which hire days are offered on a draft: up to the end of last month, or up to where the supplier's own invoice for the hire runs">${(p=>`<option value="supplier"${p==='supplier'?' selected':''}>Days by the supplier's invoice</option><option value="month_end"${p==='month_end'?' selected':''}>Days to month end</option>`)(typeof brPeriod==='function'?brPeriod(a):(b.hire_period||'supplier'))}</select><label class="bill-tick"><input type="checkbox" data-f="summary_sheet"${b.summary_sheet?' checked':''}> with summary sheet</label></td>
      <td><input type="date" data-f="bill_from" value="${esc(b.bill_from||'')}"></td></tr>`;}).join('')}</tbody></table>`;
  document.getElementById('bill-settings-modal').classList.add('open');
}
async function saveBillSettings(){
  try{
    const nx=document.getElementById('bs-next');
    if(!nx.disabled&&nx.value&&String(nx.value)!==String(nx.dataset.was))await billRpc('covase_billing_set_next_number',{p_next:parseInt(nx.value,10)});
    // Object.assign keeps any setting this window has no box for.
    billSettings=Object.assign({},billSettings,{start_date:document.getElementById('bs-start').value||null,count_end_day:(v=>v==='clock'?'clock':v==='1')(document.getElementById('bs-endday').value),
      licence_price:billR2(billNum(document.getElementById('bs-lic-price').value))||10,licence_from:document.getElementById('bs-lic-from').value||null,licence_months:parseInt(document.getElementById('bs-lic-months').value,10)||11});
    await sbReq('covase_config',{method:'POST',body:{key:'billing_settings',value:billSettings,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
    for(const tr of document.querySelectorAll('#bill-settings-body tr[data-id]')){
      const acc=(allAccounts||[]).find(a=>a.id===tr.dataset.id);if(!acc)continue;const b={},boxes=[];
      tr.querySelectorAll('[data-f]').forEach(e=>{boxes.push(e.dataset.f);const val=e.type==='checkbox'?e.checked:e.value.trim();if(val!==''&&val!==false)b[e.dataset.f]=val;});
      const was=acc.billing||{};if(!acc.billing&&b.hire_mode==='per_hire'&&b.hire_period==='supplier'&&Object.keys(b).length===2)continue; // nothing but the standard choices on a client with no billing profile
      // Only this row's own boxes are compared and rewritten. Anything else kept on the client's billing
      // profile (the GoCardless mandate link, say) is read fresh and carried over, so a set-up window left
      // open on another computer can never wipe it.
      const mine=o=>JSON.stringify(boxes.map(k=>o[k]===undefined?null:o[k]));
      if(mine(was)!==mine(b)){
        let fresh=was;try{const r=await sbReq('covase_accounts?id=eq.'+acc.id+'&select=billing');if(r[0])fresh=r[0].billing||{};}catch(e){}
        const out={};Object.keys(fresh).forEach(k=>{if(!boxes.includes(k))out[k]=fresh[k];});Object.assign(out,b);
        await sbReq('covase_accounts?id=eq.'+acc.id,{method:'PATCH',body:{billing:out},prefer:'return=minimal'});acc.billing=out;
      }
    }
    document.getElementById('bill-settings-modal').classList.remove('open');toast('Billing set-up saved','success');billAfterChange();
  }catch(e){toast('Could not save — '+billErr(e),'error');}
}

window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{'outgoing':loadBilling});
