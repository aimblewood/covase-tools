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
const BILL_STATUS={draft:'Draft',issued:'Issued',sent:'Sent',paid:'Paid',void:'Void'};
const BILL_LINE_TAG={hire:'Hire',hire_supp:'Hire extra',movement:'Movement',movement_supp:'Movement extra',movement_fuel:'Fuel',rebill:'Rebill',licence_check:'Licence checks'};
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
  if(q)rows=rows.filter(i=>[billNo(i),i.bill_to_name,i.customer,i.title,i.po_number].join(' ').toLowerCase().includes(q));
  rows.sort((a,b)=>(a.status==='draft'?0:1)-(b.status==='draft'?0:1)||(b.invoice_number||0)-(a.invoice_number||0)||String(b.created_at).localeCompare(String(a.created_at)));
  if(!rows.length){el.innerHTML=`<div class="empty-state">${all.length?'Nothing matches.':'No invoices yet. Use <strong>+ New invoice</strong>, or go to <strong>Ready to bill</strong> for short hires and movements.'}</div>`;return;}
  el.innerHTML=`<table class="bill-table"><thead><tr><th>No.</th><th>Date</th><th>Invoice to</th><th>Description</th><th class="num">Net</th><th class="num">VAT</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>${rows.map(i=>{
    const od=billOverdue(i),st=od?'Overdue':BILL_STATUS[i.status]||i.status;
    return `<tr onclick="billOpen('${i.id}')" class="${i.status==='void'?'void':''}"><td class="no">${esc(billNo(i))}</td><td>${i.invoice_date?fmtUK(i.invoice_date):'—'}</td><td>${esc(i.bill_to_name||'—')}${i.customer&&i.customer!==i.bill_to_name?`<div class="sub">for ${esc(i.customer)}</div>`:''}</td><td>${esc(i.title||'')}${typeof gcBadge==='function'?gcBadge(i):(i.payment_method==='direct_debit'?' <span class="badge badge-sm">DD</span>':'')}</td><td class="num">${fmtMoney(sign(i)*i.net)}</td><td class="num">${fmtMoney(sign(i)*i.vat)}</td><td class="num"><strong>${fmtMoney(sign(i)*i.total)}</strong></td><td><span class="badge bill-st-${od?'overdue':i.status}">${st}</span>${i.status==='paid'&&i.paid_at?`<div class="sub">${fmtUK(i.paid_at)}</div>`:od||i.status==='issued'||i.status==='sent'?`<div class="sub">due ${i.due_date?fmtUK(i.due_date):'—'}</div>`:''}</td></tr>`;}).join('')}</tbody></table>`;
}

// The register in the shape of the old invoice-log spreadsheet, plus the money columns the book-keeper needs.
function billExport(){
  const rows=allSalesInvoices.filter(i=>i.invoice_number).sort((a,b)=>a.invoice_number-b.invoice_number);
  if(!rows.length){toast('No issued invoices to export yet');return;}
  const cell=v=>{const s=String(v==null?'':v);return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;},sg=i=>i.kind==='credit'?-1:1;
  const out=[['Number','Invoice to','Description','Customer','Date raised','Net','VAT','Total','Payment','Terms','Due','Status','Paid on','PO number','Prepared by']].concat(rows.map(i=>[billNo(i),i.bill_to_name,i.title,i.customer||i.bill_to_name,fmtUK(i.invoice_date),(sg(i)*i.net).toFixed(2),(sg(i)*i.vat).toFixed(2),(sg(i)*i.total).toFixed(2),i.payment_method==='direct_debit'?'Direct Debit':'BACS',i.payment_terms,fmtUK(i.due_date),BILL_STATUS[i.status]||i.status,fmtUK(i.paid_at),i.po_number,i.prepared_by]));
  billDownload('﻿'+out.map(r=>r.map(cell).join(',')).join('\r\n'),'Covase invoice list '+billToday()+'.csv','text/csv');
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
function billAccountDefaults(acc){
  if(!acc)return {};const b=acc.billing||{};
  return {account_id:acc.id,bill_to_name:b.invoice_name||acc.company_name||'',bill_to_address:b.invoice_address||acc.address||'',bill_to_email:b.invoice_email||acc.contact_email||'',po_number:b.po_number||'',payment_method:/debit/i.test(acc.payment_method||'')?'direct_debit':'bacs',payment_terms:acc.payment_terms||'30 days',customer:acc.company_name||''};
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
      <div class="form-field"><label>Description for the invoice list</label><input id="bf-title" value="${v('title')}" placeholder="e.g. Hire cars – November 2026" oninput="billChanged(1)"${dis}></div>
      <div class="form-row" style="gap:11px">
        <div class="form-field"><label>${cr?'Credit note':'Invoice'} date</label><input type="date" id="bf-date" value="${v('invoice_date')}" oninput="billChanged()"${dis}></div>
        <div class="form-field"><label>PO number</label><input id="bf-po" value="${v('po_number')}" oninput="billChanged()"${dis}></div>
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
  billRenderLines();billFoot();billAsk(null);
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
    set('bf-name',d.bill_to_name);set('bf-address',d.bill_to_address);set('bf-email',d.bill_to_email);set('bf-customer',d.customer);set('bf-po',d.po_number);set('bf-method',d.payment_method);
    const t=document.getElementById('bf-terms');if(![...t.options].some(o=>o.value===d.payment_terms))t.add(new Option(d.payment_terms,d.payment_terms));t.value=d.payment_terms;}
  billChanged();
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
function billFileName(){const i=billEdit.inv;return ('Covase '+(i.kind==='credit'?'credit note ':'invoice ')+billNo(i)+(i.bill_to_name?' '+i.bill_to_name:'')).replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();}
async function billPdfDownload(){try{billRead();billDownload(await billPdfBytes(billPdfInv(),billEdit.lines),billFileName()+'.pdf','application/pdf');}catch(e){toast('Could not make the PDF — '+e.message,'error');}}
async function billSummaryDownload(){try{billRead();billDownload(await billSummaryXlsx(billEdit.inv,billEdit.lines),billFileName().replace(/invoice/,'short hire summary')+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');}catch(e){toast('Could not make the summary — '+e.message,'error');}}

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
    billEdit.inv=row;billEdit.lines=lines.map(billLineBlank);billEdit.dirty=false;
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
function billCopy(){const i=billEdit.inv;billNew({account_id:i.account_id,bill_to_name:i.bill_to_name,bill_to_address:i.bill_to_address,bill_to_email:i.bill_to_email,customer:i.customer,title:i.title,payment_method:i.payment_method,payment_terms:i.payment_terms,po_number:i.po_number,footer_note:i.footer_note},billEdit.lines.map(l=>({description:l.description,amount:l.amount,vat_code:l.vat_code,vat_rate:l.vat_rate})));}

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
    <table class="bill-table bill-clients"><thead><tr><th>Client</th><th>Invoice to</th><th>Invoice address</th><th>Email</th><th>PO number</th><th>Licence check PO</th><th>Short hires</th><th>Bill from</th></tr></thead><tbody>${clients.map(a=>{const b=a.billing||{};return `<tr data-id="${a.id}"><td><strong>${esc(a.company_name)}</strong><div class="sub">${esc(a.payment_method||'BACS')} · ${esc(a.payment_terms||'')}</div></td>
      <td><input data-f="invoice_name" value="${esc(b.invoice_name||'')}" placeholder="${esc(a.company_name)}"></td>
      <td><textarea data-f="invoice_address" rows="3" placeholder="One line per row">${esc(b.invoice_address||'')}</textarea></td>
      <td><input data-f="invoice_email" value="${esc(b.invoice_email||'')}" placeholder="${esc(a.contact_email||'')}"></td>
      <td><input data-f="po_number" value="${esc(b.po_number||'')}"></td>
      <td><input data-f="licence_po" value="${esc(b.licence_po||'')}" title="Printed on licence-check invoices only"></td>
      <td><select data-f="hire_mode"><option value="per_hire"${b.hire_mode!=='monthly'?' selected':''}>One invoice per hire</option><option value="monthly"${b.hire_mode==='monthly'?' selected':''}>One invoice for the month</option></select><label class="bill-tick"><input type="checkbox" data-f="summary_sheet"${b.summary_sheet?' checked':''}> with summary sheet</label></td>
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
      const was=acc.billing||{};if(!was.hire_mode&&b.hire_mode==='per_hire'&&Object.keys(b).length===1&&!acc.billing)continue;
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
