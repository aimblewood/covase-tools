// ─── PAYMENTS TO MAKE — preparing supplier payments (bank link, step 3) ───
// Simon, 21 Dec 2026: "setting up payments for outgoing invoices" = paying suppliers
// (his choice on a card), then "go" to step 3 after the bank statement steps.
//
// • Orbis PREPARES; the money only moves when a person makes the payment at the bank.
//   Nothing here talks to the bank. Lloyds Online for Business takes payments typed in
//   (Bulk Payments: up to 25 in a batch, payees can be stored) — no file upload was found
//   on Lloyds' own pages, so the output is a list to work from: every figure has a Copy
//   button, and the list downloads as a CSV.
// • A supplier's bank details live in covase_supplier_bank (phase-supplier-bank.sql):
//   every member reads, only an ADMIN adds or changes, the database stamps who checked
//   them with the supplier and clears that check when the numbers change. A supplier whose
//   details are missing or unchecked CANNOT be ticked for payment.
// • What is offered: supplier invoices that are approved, not marked as paid, over £0, in
//   pounds, from a supplier account paid by bank transfer (the account's payment method is
//   not Direct Debit or Card). One payment per supplier = the ticked invoices added up.
// • "Mark as sent to the bank" stamps read_data.pay {batch,at,by,amount,ref} on each
//   invoice so it is not offered twice; it is NOT paid. Paid stays what the bank statement
//   shows (45-bank-statement.js): the reference carries the supplier's invoice number, so
//   the statement step ticks it on its own.
// • Before the SQL exists the window still lists what is owed and says bank details are
//   being switched on.

const SP_REF_MAX=18; // a UK payment reference holds 18 characters
let spBank=null,spOff=false,spOn={},spBusy=false,spEditId=null,spLoadedAt=0;

function spCan(){const me=window.covaseMe;return !!(me&&me.role!=='client'&&(typeof covaseCanSee!=='function'||covaseCanSee('received')));}
function spAdmin(){const me=window.covaseMe;return !!(me&&me.role==='admin');}
function spDigits(s){return String(s==null?'':s).replace(/\D/g,'');}
function spSort(s){const d=spDigits(s);return d.length===6?d.slice(0,2)+'-'+d.slice(2,4)+'-'+d.slice(4):String(s||'');}
function spPence(v){const n=parseFloat(v);return isNaN(n)?0:Math.round(n*100);}
function spMoney(p){return (p/100).toFixed(2);}
function spPm(acc){const m=String(acc&&acc.payment_method||'').toLowerCase();return /direct\s*debit/.test(m)?'dd':/card/.test(m)?'card':'transfer';}
function spRefClean(s){return String(s||'').toUpperCase().replace(/[^A-Z0-9 .\/&-]/g,' ').replace(/\s+/g,' ').trim();}
// The reference for one payment: what the supplier asks for when the account holds one, else
// their invoice numbers; too long for the bank's box → the first number and how many more.
function spRef(invs,bank){
  const own=spRefClean(bank&&bank.reference);if(own)return own.slice(0,SP_REF_MAX);
  const nos=invs.map(r=>spRefClean(r.invoice_number)).filter(Boolean);if(!nos.length)return '';
  const all=nos.join(' ');if(all.length<=SP_REF_MAX)return all;
  const more=nos.length>1?' +'+(nos.length-1):'';return nos[0].slice(0,SP_REF_MAX-more.length)+more;
}
// Pure: what there is to pay. invs = covase_invoices rows, accounts = covase_accounts rows,
// bank = {account id: covase_supplier_bank row}. Nothing is read or written here.
function spPlan(invs,accounts,bank,today){
  const accs={};(accounts||[]).forEach(a=>{accs[a.id]=a;});bank=bank||{};
  const out={groups:[],sent:[],skipped:{other:0,foreign:0,nosup:0,otherTotal:0}},by={};
  (invs||[]).forEach(r=>{
    if(!r||r.status==='rejected'||!(Number(r.total)>0))return;
    const rd=r.read_data||{};if(rd.paid&&rd.paid.date)return;
    if(rd.pay&&rd.pay.at){out.sent.push(r);return;}
    if(r.currency&&String(r.currency).toUpperCase()!=='GBP'){out.skipped.foreign++;return;}
    const acc=r.supplier_account_id&&accs[r.supplier_account_id];
    if(!acc){out.skipped.nosup++;return;}
    if(spPm(acc)!=='transfer'){out.skipped.other++;out.skipped.otherTotal+=spPence(r.total);return;}
    (by[acc.id]=by[acc.id]||{acc,bank:bank[acc.id]||null,rows:[]}).rows.push(r);
  });
  Object.keys(by).forEach(k=>{
    const g=by[k];g.ready=!!(g.bank&&g.bank.checked_at);
    g.rows.sort((a,b)=>String(a.due_date||a.invoice_date||'9').localeCompare(String(b.due_date||b.invoice_date||'9')));
    g.rows.forEach(r=>{r._ok=r.status==='approved';});
    g.first=g.rows.map(r=>r.due_date).filter(Boolean).sort()[0]||null;
    g.late=g.rows.some(r=>r._ok&&r.due_date&&today&&r.due_date<today);
    out.groups.push(g);
  });
  out.groups.sort((a,b)=>String(a.first||'9').localeCompare(String(b.first||'9'))||String(a.acc.company_name||'').localeCompare(String(b.acc.company_name||'')));
  out.sent.sort((a,b)=>String(b.read_data.pay.at).localeCompare(String(a.read_data.pay.at)));
  return out;
}

async function spLoadBank(force){
  if(!force&&spBank&&Date.now()-spLoadedAt<60000)return;
  try{const r=await sbReq('covase_supplier_bank?select=*&limit=2000');spBank={};(r||[]).forEach(x=>{spBank[x.id]=x;});spOff=false;}
  catch(e){spBank={};spOff=true;}
  spLoadedAt=Date.now();
}
function spBtn(){const b=document.getElementById('si-pay-btn');if(b)b.style.display=spCan()?'':'none';}

// ── the window ──
if(typeof lsInjectModal==='function'){
  lsInjectModal('sp-modal',`
  <div class="modal-header"><div class="modal-title">Payments to make</div><button class="modal-close" onclick="spClose()">✕</button></div>
  <div class="modal-body"><div class="bk-sum" id="sp-sum"></div><div id="sp-body"></div></div>
  <div class="modal-footer"><span class="ib-prog" id="sp-prog"></span><button class="btn-secondary-modal" onclick="spClose()">Close</button><button class="btn-secondary-modal" id="sp-csv" style="display:none" onclick="spCsv()">Download the list</button><button class="btn-primary-modal" id="sp-go" style="display:none" onclick="spSend()">Mark as sent to the bank</button></div>`,true);
  lsInjectModal('spb-modal',`
  <div class="modal-header"><div><div class="modal-title">Bank details</div><div id="spb-sub" style="font-size:12px;color:var(--n500);margin-top:2px"></div></div><button class="modal-close" onclick="spBankClose()">✕</button></div>
  <div class="modal-body" id="spb-body"></div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="spBankClose()">Cancel</button><button class="btn-primary-modal" id="spb-save" onclick="spBankSave()">Save bank details</button></div>`);
}
function spClose(){if(spBusy)return;document.getElementById('sp-modal').classList.remove('open');}
async function spOpen(){
  if(!spCan())return;
  spOn={};document.getElementById('sp-sum').textContent='';document.getElementById('sp-body').innerHTML='<div class="empty-state">Working out what there is to pay…</div>';
  document.getElementById('sp-modal').classList.add('open');spFoot();
  try{
    if(typeof lsEnsureCrm==='function')await lsEnsureCrm();
    await Promise.all([spLoadBank(true),typeof loadSupplierInvoices==='function'?loadSupplierInvoices():null]);
  }catch(e){}
  spDraw(true);
}
function spPlanNow(){return spPlan(typeof allInvoices!=='undefined'?allInvoices:[],typeof allAccounts!=='undefined'?allAccounts:[],spBank||{},billToday());}
function spTicked(g){return g.ready?g.rows.filter(r=>r._ok&&spOn[r.id]):[];}
function spCopyBtn(v,what){return `<button type="button" class="sp-copy" title="Copy ${esc(what)}" data-v="${esc(v)}" onclick="spCopy(this,this.dataset.v)">Copy</button>`;}
function spCopy(btn,v){
  const done=()=>{const t=btn.textContent;btn.textContent='Copied';btn.classList.add('ok');setTimeout(()=>{btn.textContent=t;btn.classList.remove('ok');},1200);};
  try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(v).then(done,()=>toast('Could not copy — select it and copy by hand','error'));return;}}catch(e){}
  const ta=document.createElement('textarea');ta.value=v;document.body.appendChild(ta);ta.select();try{document.execCommand('copy');done();}catch(e){toast('Could not copy — select it and copy by hand','error');}ta.remove();
}
function spBankLine(g){
  const b=g.bank,id=esc(g.acc.id);
  if(spOff)return `<div class="sp-bank none">Bank details are being switched on.</div>`;
  if(!b)return `<div class="sp-bank none">No bank details kept for this supplier yet.${spAdmin()?` <button type="button" class="btn btn-edit" onclick="spBankEdit('${id}')">Add bank details</button>`:' An admin can add them.'}</div>`;
  const tot=spTicked(g).reduce((s,r)=>s+spPence(r.total),0),ref=spRef(spTicked(g).length?spTicked(g):g.rows.filter(r=>r._ok),b);
  return `<div class="sp-bank${g.ready?'':' warn'}">
    <div class="sp-cells">
      <div><label>Pay</label><strong>${esc(b.payee_name)}</strong>${spCopyBtn(b.payee_name,'the name')}</div>
      <div><label>Sort code</label><strong>${esc(spSort(b.sort_code))}</strong>${spCopyBtn(b.sort_code,'the sort code')}</div>
      <div><label>Account number</label><strong>${esc(b.account_number)}</strong>${spCopyBtn(b.account_number,'the account number')}</div>
      ${g.ready&&tot?`<div><label>Amount</label><strong>${fmtMoney(tot/100)}</strong>${spCopyBtn(spMoney(tot),'the amount')}</div>`:''}
      ${g.ready&&ref?`<div><label>Reference</label><strong>${esc(ref)}</strong>${spCopyBtn(ref,'the reference')}</div>`:''}
    </div>
    <div class="sub">${g.ready?`Checked with the supplier ${fmtUK(String(b.checked_at).slice(0,10))}${b.checked_by?' by '+esc(b.checked_by):''}.`:`<span class="warn">Not yet checked with the supplier, so nothing can be ticked.</span>`}${spAdmin()?` <a href="#" onclick="spBankEdit('${id}');return false">${g.ready?'Change':'Check or change'}</a>`:(g.ready?'':' An admin can check them.')}</div>
  </div>`;
}
function spDraw(first){
  const el=document.getElementById('sp-body');if(!el)return;
  const p=spPlanNow(),today=billToday();
  if(first)p.groups.forEach(g=>{if(g.ready)g.rows.forEach(r=>{if(r._ok)spOn[r.id]=true;});});
  const pay=p.groups.map(g=>({g,t:spTicked(g)})).filter(x=>x.t.length),tot=pay.reduce((s,x)=>s+x.t.reduce((a,r)=>a+spPence(r.total),0),0);
  const owed=p.groups.reduce((s,g)=>s+g.rows.reduce((a,r)=>a+spPence(r.total),0),0);
  document.getElementById('sp-sum').innerHTML=!p.groups.length?'':(pay.length?`<strong>${pay.length} payment${pay.length===1?'':'s'} ticked, ${fmtMoney(tot/100)} in all.</strong> `:'<strong>Nothing is ticked.</strong> ')+`${fmtMoney(owed/100)} is owed to ${p.groups.length} supplier${p.groups.length===1?'':'s'} paid by bank transfer. Orbis only prepares the list: the money moves when you make the payments at the bank.`+(pay.length>25?' <span class="warn">Lloyds takes 25 payments in one batch, so this needs more than one.</span>':'');
  let h='';
  if(!p.groups.length)h+=`<div class="empty-state">Nothing to pay by bank transfer. Every supplier invoice on Orbis is paid, sent to the bank, or paid another way.</div>`;
  p.groups.forEach(g=>{
    const id=esc(g.acc.id),gt=g.rows.reduce((s,r)=>s+spPence(r.total),0);
    h+=`<div class="sp-group${g.ready?'':' off'}"><div class="sp-top"><div><strong>${esc(g.acc.company_name||'')}</strong> <span class="sub">${g.rows.length} invoice${g.rows.length===1?'':'s'}, ${fmtMoney(gt/100)}${g.late?' · <span class="warn">overdue</span>':''}</span></div>
      <select class="bk-pick sp-how" onchange="spHow('${id}',this.value)" title="How this supplier is paid"><option value="">Paid by bank transfer</option><option value="Card">Paid by card instead</option><option value="Direct Debit">Paid by Direct Debit instead</option></select></div>
      ${spBankLine(g)}
      <table class="bill-table bk-table sp-table"><thead><tr><th></th><th>Their number</th><th>Invoice date</th><th>Due</th><th>What for</th><th class="num">Total</th></tr></thead><tbody>${g.rows.map(r=>{
        const can=g.ready&&r._ok,late=r.due_date&&r.due_date<today;
        return `<tr class="${can?(spOn[r.id]?'bk-sure':''):'bk-none'}"><td>${can?`<input type="checkbox" ${spOn[r.id]?'checked':''} onchange="spTick('${esc(r.id)}',this.checked)">`:''}</td><td>${esc(r.invoice_number||'—')}</td><td>${r.invoice_date?fmtUK(r.invoice_date):'—'}</td><td>${r.due_date?(late?`<span class="warn">${fmtUK(r.due_date)}</span>`:fmtUK(r.due_date)):'<span class="sub">no due date</span>'}</td><td class="sub">${esc(String(r.description||'').slice(0,80))}${r._ok?'':`<div class="warn">${r.status==='flagged'?'Marked as a query':'Still to check'}: approve it in the list first.</div>`}</td><td class="num"><strong>${fmtMoney(r.total)}</strong></td></tr>`;}).join('')}</tbody></table></div>`;
  });
  if(p.sent.length){
    h+=`<div class="bk-head">Sent to the bank · waiting to show on a statement</div><table class="bill-table bk-table sp-table sp-sent"><thead><tr><th></th><th>Supplier</th><th>Their number</th><th>Sent</th><th>Reference</th><th class="num">Total</th></tr></thead><tbody>${p.sent.map(r=>{const y=r.read_data.pay;
      return `<tr class="bk-done"><td></td><td><strong>${esc(r.vendor||'—')}</strong></td><td>${esc(r.invoice_number||'—')}</td><td>${fmtUK(String(y.at).slice(0,10))}${y.by?`<div class="sub">${esc(y.by)}</div>`:''}</td><td class="sub">${esc(y.ref||'')} <a href="#" onclick="spBack('${esc(r.id)}');return false">Put back</a></td><td class="num">${fmtMoney(r.total)}</td></tr>`;}).join('')}</tbody></table>
      <div class="bill-hint">These show as paid once a bank statement with the payment on it is dropped on Bank statement.</div>`;
  }
  const s=p.skipped,notes=[];
  if(s.other)notes.push(`${s.other} invoice${s.other===1?'':'s'} (${fmtMoney(s.otherTotal/100)}) from suppliers paid by card or Direct Debit`);
  if(s.foreign)notes.push(`${s.foreign} not in pounds`);
  if(s.nosup)notes.push(`${s.nosup} with no supplier account linked`);
  if(notes.length)h+=`<div class="bill-hint sp-foot">Not listed: ${notes.join('; ')}.</div>`;
  el.innerHTML=h;spFoot();
}
function spFoot(){
  const p=spBank?spPlanNow():{groups:[]},n=p.groups.reduce((s,g)=>s+spTicked(g).length,0),pays=p.groups.filter(g=>spTicked(g).length).length;
  const go=document.getElementById('sp-go'),csv=document.getElementById('sp-csv');
  if(go){go.style.display=n?'':'none';go.disabled=spBusy;go.textContent=spBusy?'Marking…':`Mark ${pays} payment${pays===1?'':'s'} as sent to the bank`;}
  if(csv){csv.style.display=n?'':'none';csv.disabled=spBusy;}
}
function spTick(id,on){if(on)spOn[id]=true;else delete spOn[id];spDraw();}
// "Paid by card / Direct Debit instead": kept as the supplier account's payment method.
async function spHow(accId,v){
  if(!v)return;
  try{
    await sbReq('covase_accounts?id=eq.'+encodeURIComponent(accId),{method:'PATCH',body:{payment_method:v},prefer:'return=minimal'});
    const a=(allAccounts||[]).find(x=>x.id===accId);if(a)a.payment_method=v;
    toast((a?a.company_name:'Supplier')+' is now set as paid by '+(v==='Card'?'card':'Direct Debit')+'. Change it back on the account.','success');
  }catch(e){toast('Could not save: '+(typeof billErr==='function'?billErr(e):e.message),'error');}
  spDraw();
}
function spLines(){
  return spPlanNow().groups.map(g=>({g,t:spTicked(g)})).filter(x=>x.t.length).map(x=>({acc:x.g.acc,bank:x.g.bank,invs:x.t,amount:x.t.reduce((s,r)=>s+spPence(r.total),0),ref:spRef(x.t,x.g.bank),due:x.t.map(r=>r.due_date).filter(Boolean).sort()[0]||''}));
}
function spCsv(){
  const L=spLines();if(!L.length)return;
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  // sort code and account number as text, so a spreadsheet keeps the leading zeros
  const rows=[['Supplier','Pay (name on the account)','Sort code','Account number','Amount','Reference','Invoices','Earliest due']].concat(L.map(x=>[x.acc.company_name,x.bank.payee_name,spSort(x.bank.sort_code),'="'+x.bank.account_number+'"',spMoney(x.amount),x.ref,x.invs.map(r=>r.invoice_number||'').join(' '),x.due?fmtUK(x.due):'']));
  const csv='\ufeff'+rows.map(r=>r.map(q).join(',')).join('\r\n');
  billDownload(new TextEncoder().encode(csv),(typeof fnReport==='function'?fnReport('supplier payments'):'supplier payments')+'.csv','text/csv');
}
async function spSend(){
  if(spBusy)return;const L=spLines();if(!L.length)return;
  spBusy=true;spFoot();const prog=document.getElementById('sp-prog'),me=(window.covaseMe&&(covaseMe.full_name||covaseMe.email))||'',batch='pay-'+Date.now().toString(36),at=new Date().toISOString();
  let done=0;const missed=[];
  try{
    for(const x of L){
      for(const inv of x.invs){
        if(prog)prog.textContent='Marking '+(inv.invoice_number||'an invoice')+'…';
        try{
          // Read it again first: a colleague may have paid, queried or already sent it.
          const cur=(await sbReq('covase_invoices?id=eq.'+encodeURIComponent(inv.id)+'&select=id,status,read_data'))[0];
          const rd=cur&&cur.read_data||{};
          if(!cur||cur.status!=='approved'||(rd.paid&&rd.paid.date)||(rd.pay&&rd.pay.at)){missed.push(inv.invoice_number||inv.vendor||'one');continue;}
          const next=Object.assign({},rd,{pay:{batch,at,by:me,amount:spPence(inv.total),ref:x.ref}});
          await sbReq('covase_invoices?id=eq.'+encodeURIComponent(inv.id),{method:'PATCH',body:{read_data:next,updated_at:at},prefer:'return=minimal'});
          inv.read_data=next;delete spOn[inv.id];done++;
        }catch(e){missed.push((inv.invoice_number||'one')+' ('+(typeof billErr==='function'?billErr(e):e.message)+')');}
      }
    }
  }finally{spBusy=false;if(prog)prog.textContent='';}
  toast(done?`${done} invoice${done===1?'':'s'} marked as sent to the bank`+(missed.length?'; not changed: '+missed.join(', '):''):'Nothing was changed: '+missed.join(', '),done?'success':'error');
  if(typeof loadSupplierInvoices==='function')try{await loadSupplierInvoices();}catch(e){}
  spDraw();
}
async function spBack(id){
  if(spBusy)return;
  try{
    const cur=(await sbReq('covase_invoices?id=eq.'+encodeURIComponent(id)+'&select=id,read_data'))[0];if(!cur)return;
    const next=Object.assign({},cur.read_data||{});delete next.pay;
    await sbReq('covase_invoices?id=eq.'+encodeURIComponent(id),{method:'PATCH',body:{read_data:next,updated_at:new Date().toISOString()},prefer:'return=minimal'});
    const r=(allInvoices||[]).find(x=>x.id===id);if(r)r.read_data=next;
    toast('Put back on the list to pay','success');
  }catch(e){toast('Could not put it back: '+(typeof billErr==='function'?billErr(e):e.message),'error');}
  spDraw();
}
function spSent(r){const rd=r&&r.read_data;return rd&&rd.pay&&rd.pay.at&&!(rd.paid&&rd.paid.date)?rd.pay:null;}

// ── bank details: one small window, admins only ──
// What a supplier's own invoices print, newest first, for "Use these" (never applied on its own).
function spPrinted(accId){
  return (typeof allInvoices!=='undefined'?allInvoices:[]).filter(r=>r.supplier_account_id===accId&&r.read_data&&r.read_data.supplier_details).sort((a,b)=>String(b.invoice_date||'').localeCompare(String(a.invoice_date||''))).map(r=>{
    const sd=r.read_data.supplier_details,sort=spDigits(sd.bank_sort_code),no=spDigits(sd.bank_account_number);
    return sort.length===6&&no.length===8?{sort,no,name:String(sd.bank_account_name||sd.legal_name||'').trim(),inv:r.invoice_number||'',date:r.invoice_date||''}:null;}).filter(Boolean)[0]||null;
}
function spBankClose(){document.getElementById('spb-modal').classList.remove('open');spEditId=null;}
async function spBankEdit(accId){
  if(!spAdmin()){toast('Only an admin can change bank details','error');return;}
  await spLoadBank(true);
  if(spOff){toast('Bank details are being switched on','error');return;}
  const acc=(allAccounts||[]).find(a=>a.id===accId);if(!acc)return;
  spEditId=accId;const b=spBank[accId]||null,pr=spPrinted(accId);
  document.getElementById('spb-sub').textContent=acc.company_name||'';
  const same=pr&&b&&pr.sort===b.sort_code&&pr.no===b.account_number;
  document.getElementById('spb-body').innerHTML=`
    ${pr&&!same?`<div class="sp-printed">Their invoice ${esc(pr.inv)}${pr.date?' dated '+fmtUK(pr.date):''} prints ${esc(spSort(pr.sort))} · ${esc(pr.no)}${pr.name?' · '+esc(pr.name):''}${b?' — <strong>not the details kept here</strong>':''}. <a href="#" onclick="spBankUse();return false">Use these</a></div>`:''}
    <div class="form-field"><label>Name on their bank account</label><input type="text" id="spb-name" oninput="spBankMoved()" maxlength="80" value="${esc(b?b.payee_name:'')}"></div>
    <div class="form-row"><div class="form-field"><label>Sort code</label><input type="text" id="spb-sort" oninput="spBankMoved()" inputmode="numeric" maxlength="8" placeholder="00-00-00" value="${esc(b?spSort(b.sort_code):'')}"></div>
    <div class="form-field"><label>Account number</label><input type="text" id="spb-no" oninput="spBankMoved()" inputmode="numeric" maxlength="8" placeholder="8 digits" value="${esc(b?b.account_number:'')}"></div></div>
    <div class="form-field"><label>Reference they ask for (optional)</label><input type="text" id="spb-ref" maxlength="18" value="${esc(b&&b.reference||'')}"><div class="bill-hint">Leave empty and each payment quotes their invoice number. Fill it in only if the supplier wants one fixed reference, such as our account number with them.</div></div>
    <label class="sp-check"><input type="checkbox" id="spb-ok" ${b&&b.checked_at?'checked':''} onchange="if(this.checked)this.dataset.again=1;else delete this.dataset.again"> <span>I have checked these details with the supplier, by phone on a number we already had.</span></label>
    <div class="bill-hint warn" id="spb-moved" style="display:none">The details have changed, so the tick has been taken off. Tick it again once you have checked the new details with the supplier.</div>
    <div class="bill-hint">Payments can only be prepared once this is ticked. If the sort code, account number or name is changed later, tick it again after checking: an email asking to change bank details is the commonest way money goes to a fraudster.</div>
    ${b?`<div class="bill-hint" style="margin-top:10px">${b.checked_at?`Checked ${fmtUK(String(b.checked_at).slice(0,10))}${b.checked_by?' by '+esc(b.checked_by):''}. `:''}Last changed ${fmtUK(String(b.updated_at).slice(0,10))}${b.updated_by?' by '+esc(b.updated_by):''}.</div>`:''}`;
  document.getElementById('spb-modal').classList.add('open');
  document.getElementById('spb-modal').style.zIndex=270;
}
// Changing the name, sort code or account number takes the tick off: it has to be ticked again on purpose,
// so a changed number can never ride on the old check (the database enforces the same).
function spBankMoved(){
  const b=spBank&&spBank[spEditId];if(!b||!b.checked_at)return;
  const moved=document.getElementById('spb-name').value.trim()!==b.payee_name||spDigits(document.getElementById('spb-sort').value)!==b.sort_code||spDigits(document.getElementById('spb-no').value)!==b.account_number;
  const box=document.getElementById('spb-ok'),n=document.getElementById('spb-moved');
  if(moved&&!box.dataset.again){box.checked=false;if(n)n.style.display='';}
  if(!moved){box.checked=true;delete box.dataset.again;if(n)n.style.display='none';}
}
function spBankUse(){
  const pr=spPrinted(spEditId);if(!pr)return;
  document.getElementById('spb-sort').value=spSort(pr.sort);document.getElementById('spb-no').value=pr.no;
  if(pr.name&&!document.getElementById('spb-name').value.trim())document.getElementById('spb-name').value=pr.name;
  document.getElementById('spb-ok').checked=false;
  toast('Filled in from their invoice. Check them with the supplier before ticking the box.','');
}
async function spBankSave(){
  const id=spEditId;if(!id)return;
  const name=document.getElementById('spb-name').value.trim(),sort=spDigits(document.getElementById('spb-sort').value),no=spDigits(document.getElementById('spb-no').value),ref=spRefClean(document.getElementById('spb-ref').value).slice(0,SP_REF_MAX),ok=document.getElementById('spb-ok').checked;
  if(!name){toast('Type the name on their bank account','error');return;}
  if(sort.length!==6){toast('A sort code is 6 digits','error');return;}
  if(no.length!==8){toast('An account number is 8 digits','error');return;}
  const b=spBank[id]||null,moved=b&&(b.payee_name!==name||b.sort_code!==sort||b.account_number!==no);
  // Still ticked and nothing moved → send the old stamp back untouched; newly ticked, or ticked with changed details → a new one (the database stamps the real time and name).
  const body={payee_name:name,sort_code:sort,account_number:no,reference:ref||null,checked_at:ok?(b&&b.checked_at&&!moved?b.checked_at:new Date().toISOString()):null};
  const btn=document.getElementById('spb-save');btn.disabled=true;
  try{
    const pr=spPrinted(id);
    if(b)await sbReq('covase_supplier_bank?id=eq.'+encodeURIComponent(id),{method:'PATCH',body,prefer:'return=minimal'});
    else await sbReq('covase_supplier_bank',{method:'POST',body:Object.assign({id,source:pr&&pr.sort===sort&&pr.no===no?'As printed on invoice '+pr.inv:'Typed in'},body),prefer:'return=minimal'});
    await spLoadBank(true);spBankClose();toast('Bank details saved','success');
    if(document.getElementById('sp-modal').classList.contains('open'))spDraw();
    spAcfRender();
  }catch(e){toast('Could not save: '+(typeof billErr==='function'?billErr(e):e.message),'error');}
  finally{btn.disabled=false;}
}

// ── the account form's own line (every account that is not a client) ──
function spAcfRender(){
  const w=document.getElementById('acf-bank-wrap');if(!w)return;
  const t=document.getElementById('acf-type'),id=typeof editAccountId!=='undefined'?editAccountId:null;
  if(!t||t.value==='client'||!window.covaseMe||window.covaseMe.role==='client'){w.style.display='none';return;}
  w.style.display='';
  if(!id){w.innerHTML=`<div class="form-field"><label>Bank details for paying them</label><div class="bill-hint">Save the account first — then an admin can add its bank details here.</div></div>`;return;}
  if(!spBank){w.innerHTML=`<div class="form-field"><label>Bank details for paying them</label><div class="bill-hint">Looking…</div></div>`;spLoadBank().then(()=>{if(editAccountId===id)spAcfRender();});return;}
  const b=spBank[id];
  w.innerHTML=`<div class="form-field"><label>Bank details for paying them</label><div class="acf-billing-line"><span>${spOff?'Being switched on.':b?`${esc(b.payee_name)} · ${esc(spSort(b.sort_code))} · ${esc(b.account_number)} · ${b.checked_at?'checked with the supplier '+fmtUK(String(b.checked_at).slice(0,10)):'<span class="warn">not yet checked with the supplier</span>'}`:'None kept yet'}</span>${spAdmin()&&!spOff?`<button type="button" class="btn btn-edit" onclick="spBankEdit('${esc(id)}')">${b?'Edit bank details':'Add bank details'}</button>`:''}</div><div class="bill-hint">Used by Payments to make. Only an admin can change them, and every change is logged.</div></div>`;
}
if(typeof toggleAcfBookingEmail==='function'){const _spT=toggleAcfBookingEmail;toggleAcfBookingEmail=function(){const r=_spT.apply(this,arguments);try{spAcfRender();}catch(e){}return r;};}

if(typeof module!=='undefined')module.exports={spPlan,spRef,spSort,spPm,spRefClean};
