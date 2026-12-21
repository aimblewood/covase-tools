// ═══ GoCardless — Direct Debit collections for issued invoices ═══════════════
// Loaded after 30-supplier-matching.js. Talks to Edge Function `gocardless`
// (supabase/functions/gocardless), which holds the access token and makes every
// decision that matters: the amount is the issued invoice's stored total and the
// mandate is the one linked to the invoice's client — this file only asks.
//
//  • A client is linked to its GoCardless mandate once (Billing set-up → Direct Debit),
//    kept in covase_accounts.billing.gocardless.
//  • An issued Direct Debit invoice gets "Add to GoCardless": one confirm (amount,
//    customer as GoCardless knows them, collection date) and the payment is created.
//    Straight after Issue the question comes up by itself.
//  • What happened is kept on the invoice in external_refs.gocardless
//    {payment_id, status, charge_date, amount (pence), history[…]} and checked again
//    (gcSync) when billing figures load, at most every GC_SYNC_MS per computer and only
//    while a collection is still open: paid into the bank → invoice paid, failed → owed again.
//  • Paid means the money has reached the bank (Simon, 21 Dec 2026), not that GoCardless has
//    collected it: `confirmed` = collected, payout due; `paid_out` + the payout's arrival
//    date reached = paid. The payout is kept in external_refs.gocardless.payout
//    {id, reference, arrival_date, amount, status}. A scheduled job makes the same check
//    with nobody signed in and leaves `jobs:'todo'` for gcCatchUp() to finish here.
//  • Nothing here ever runs without a person pressing the button — there is no
//    collect-on-issue without the confirm.
const GC_LIVE=['pending_customer_approval','pending_submission','submitted','confirmed','paid_out'];
const GC_OPEN=['pending_customer_approval','pending_submission','submitted','confirmed'];
const GC_WAITING=['pending_customer_approval','pending_submission','submitted'];
const GC_COLLECTED=['confirmed','paid_out'];
const GC_WORDS={pending_customer_approval:'waiting for the customer to approve',pending_submission:'set up',submitted:'with the bank',confirmed:'collected, payout due',paid_out:'paid out',cancelled:'cancelled',failed:'failed',charged_back:'charged back',customer_approval_denied:'refused by the customer'};
const GC_MANDATE_WORDS={pending_customer_approval:'Waiting for the customer',pending_submission:'Being set up',submitted:'Being set up',active:'Active',failed:'Failed',cancelled:'Cancelled',expired:'Expired',consumed:'Used (one-off)',blocked:'Blocked',suspended_by_payer:'Suspended by the customer'};
const GC_SYNC_MS=15*60*1000;
let gcState={connected:null,mode:'',creditor:'',problem:'',at:0};
let gcMandates=null,gcLinkFor=null,_gcSyncBusy=false;

function gcRef(i){return (i&&i.external_refs&&i.external_refs.gocardless)||null;}
function gcAccLink(accId){const a=(typeof allAccounts!=='undefined'?allAccounts||[]:[]).find(x=>x.id===accId);return (a&&a.billing&&a.billing.gocardless)||null;}
function gcIsDD(i){return !!i&&i.kind!=='credit'&&i.payment_method==='direct_debit'&&i.status!=='draft'&&i.status!=='void';}
// An issued Direct Debit invoice with no collection running.
function gcWants(i){const r=gcRef(i);return gcIsDD(i)&&(i.status==='issued'||i.status==='sent')&&!(r&&r.payment_id&&GC_LIVE.includes(r.status));}
function gcFailed(i){const r=gcRef(i);return gcWants(i)&&!!r&&!!r.payment_id&&r.status!=='cancelled';}
// GoCardless is "in use" once a client has been linked or an invoice has been through it — until then nothing nags.
function gcInUse(){return (typeof allAccounts!=='undefined'?allAccounts||[]:[]).some(a=>a.billing&&a.billing.gocardless)||allSalesInvoices.some(i=>gcRef(i));}
// Still worth asking GoCardless about: the collection can change, or it has been paid out but the invoice is still owed.
function gcOpen(i){const r=gcRef(i);if(!r||!r.payment_id)return false;if(GC_OPEN.includes(r.status))return ['issued','sent','paid'].includes(i.status);return r.status==='paid_out'&&(i.status==='issued'||i.status==='sent');}
// Where the money is once GoCardless has it: '' = not paid out yet, else words about the payout.
function gcPayoutWords(r){const p=r&&r.payout;if(!r||r.status!=='paid_out')return '';if(!p)return 'GoCardless has paid it out';return (p.status==='bounced'?'the payout to the bank bounced':'payout'+(p.arrival_date?(p.arrival_date<=billToday()?' reached the bank on ':' due in the bank on ')+fmtUK(p.arrival_date):' on its way to the bank'))+(p.reference?' ('+p.reference+')':'');}
function gcPence(p){return fmtMoney((Number(p)||0)/100);}
function gcNorm(s){return String(s||'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9 ]+/g,' ').split(/\s+/).filter(w=>w&&!['the','ltd','limited','plc','llp','uk','co','company','and','group'].includes(w));}
function gcNameMatch(a,b){const x=gcNorm(a),y=gcNorm(b);if(!x.length||!y.length)return false;const sub=(p,q)=>p.every(w=>q.includes(w));return sub(x,y)||sub(y,x);}

async function gcCall(action,extra){
  const c=getConfig();let r;
  try{r=await fetch(c.url+'/functions/v1/gocardless',{method:'POST',headers:{apikey:c.key,Authorization:'Bearer '+((typeof covaseAuthToken==='function'&&covaseAuthToken())||c.key),'Content-Type':'application/json'},body:JSON.stringify(Object.assign({action},extra||{}))});}
  catch(e){throw new Error('Could not reach the GoCardless link — check the connection and try again.');}
  let j=null;try{j=await r.json();}catch(e){}
  if(!j||j.ok===undefined)throw new Error(r.status===404?'The GoCardless link is not switched on yet.':r.status===401?'Your sign-in has run out — sign in again.':'The GoCardless link could not be reached ('+r.status+').');
  if(!j.ok){const e=new Error(j.error||'GoCardless returned an error.');e.status=r.status;e.notConnected=j.connected===false;if(e.notConnected)gcState=Object.assign({},gcState,{connected:false,problem:j.error,at:Date.now()});throw e;}
  return j;
}
async function gcStatus(force){
  if(!force&&gcState.connected!==null&&Date.now()-gcState.at<10*60*1000)return gcState;
  try{const j=await gcCall('status');gcState={connected:!!j.connected,mode:j.mode||'',creditor:j.creditor||'',problem:j.problem||'',at:Date.now()};}
  catch(e){gcState={connected:false,mode:'',creditor:'',problem:e.message,at:Date.now()};}
  return gcState;
}
const GC_HOWTO=`<ol class="gc-steps"><li>In <strong>GoCardless</strong>: Developers → Create → Access token. Name it “Covase Tools”, give it <strong>read-write</strong> access and copy the token it shows (it is only shown once).</li><li>In <strong>Supabase</strong>: Edge Functions → Secrets → add a secret called <code>GOCARDLESS_ACCESS_TOKEN</code> and paste the token in as its value.</li><li>Come back here and press <strong>Check connection</strong>.</li></ol>`;

// ── Invoices list: the DD badge and the "to set up" chip ──
function gcBadge(i){
  if(i.payment_method!=='direct_debit')return '';
  const r=gcRef(i),plain=' <span class="badge badge-sm">DD</span>';
  if(!gcIsDD(i))return plain;
  if(r&&r.payment_id&&GC_COLLECTED.includes(r.status)){
    const on=r.charge_date?' on '+fmtUK(r.charge_date):'',po=r.payout;
    if(i.status==='paid')return ' <span class="badge badge-sm gc-b ok" title="'+esc('Collected by GoCardless'+on+(gcPayoutWords(r)?' — '+gcPayoutWords(r):''))+'">DD paid</span>';
    if(r.status==='paid_out')return ' <span class="badge badge-sm gc-b go" title="'+esc('Collected by GoCardless'+on+' — '+gcPayoutWords(r))+'">DD payout'+(po&&po.arrival_date?' '+fmtUK(po.arrival_date):'')+'</span>';
    return ' <span class="badge badge-sm gc-b go" title="Collected by GoCardless'+on+'. Not yet paid into the bank, so the invoice is still awaiting payment.">DD collected</span>';
  }
  if(r&&r.payment_id&&GC_LIVE.includes(r.status))return ' <span class="badge badge-sm gc-b go" title="GoCardless collection '+esc(GC_WORDS[r.status]||r.status)+'">DD '+(r.charge_date?fmtUK(r.charge_date):'set up')+'</span>';
  if(gcFailed(i))return ' <span class="badge badge-sm gc-b bad" title="'+esc(r.reason||'The GoCardless collection '+(GC_WORDS[r.status]||r.status))+'">DD '+esc(GC_WORDS[r.status]||'failed')+'</span>';
  if(gcWants(i)&&gcInUse())return ' <span class="badge badge-sm gc-b todo" title="Not yet added to GoCardless — nothing will be collected">DD not set up</span>';
  return plain;
}
function gcChip(){
  const n=allSalesInvoices.filter(gcWants).length;
  return (n&&gcInUse())||billFilter==='dd'?[['dd','Direct Debit to set up'+(n?' ('+n+')':'')]]:[];
}

// ── Inside the invoice window ──
function gcStripHtml(i){
  if(!gcIsDD(i))return '';
  const r=gcRef(i),btn=(l,fn,cls)=>`<button type="button" class="gc-btn${cls?' '+cls:''}" onclick="${fn}">${l}</button>`;
  const wrap=(cls,text,btns)=>`<div class="bill-banner gc-strip ${cls}" id="gc-strip"><span>${text}${r&&r.mode==='sandbox'?' <span class="gc-test">TEST — GoCardless sandbox, no money moves</span>':''}</span><span class="gc-btns">${btns||''}</span></div>`;
  if(!r||!r.payment_id){
    if(i.status==='paid')return '';
    return wrap('todo','<strong>Direct Debit</strong> — not yet added to GoCardless, so nothing will be collected.',btn('Add to GoCardless','gcAsk()','on'));
  }
  const amt=gcPence(r.amount),on=r.charge_date?fmtUK(r.charge_date):'',odd=GC_LIVE.includes(r.status)&&Math.round(Number(i.total)*100)!==Number(r.amount)?` <strong>This collection is for ${amt} but the invoice total is ${fmtMoney(i.total)}</strong> — check it in GoCardless.`:'';
  const who=r.customer_name?' from '+esc(r.customer_name):'';
  if(r.status==='pending_submission'||r.status==='pending_customer_approval')return wrap('go',`<strong>Direct Debit</strong> — GoCardless will collect <strong>${amt}</strong>${who} on <strong>${on}</strong>${r.status==='pending_customer_approval'?' once the customer approves it':''}.${odd}`,btn('Check now','gcCheckNow()')+btn('Cancel collection','gcCancelAsk()'));
  if(r.status==='submitted')return wrap('go',`<strong>Direct Debit</strong> — ${amt}${who} has gone to the bank and will be collected on <strong>${on}</strong>. It is too late to cancel.${odd}`,btn('Check now','gcCheckNow()'));
  if(GC_COLLECTED.includes(r.status)){
    const got=`<strong>Direct Debit</strong> — ${amt}${who} collected by GoCardless on ${on}`,pw=gcPayoutWords(r);
    if(i.status==='paid')return wrap('ok',`${got}${pw?'; '+esc(pw):''}.${odd}`,'');
    if(odd)return wrap('todo',`${got}. The invoice is not marked as paid.${odd}`,btn('Check now','gcCheckNow()'));
    if(r.status==='paid_out')return wrap(r.payout&&r.payout.status==='bounced'?'bad':'go',`${got}; ${esc(pw)}. ${r.payout&&r.payout.status==='bounced'?'Check it in GoCardless.':'The invoice is marked as paid once the money is in the bank.'}`,btn('Check now','gcCheckNow()'));
    return wrap('go',`${got}. GoCardless has not paid it into the bank yet, so the invoice is still awaiting payment.`,btn('Check now','gcCheckNow()'));
  }
  if(i.status==='paid')return '';
  if(r.status==='cancelled')return wrap('todo',`<strong>Direct Debit</strong> — the collection set up for ${on} was cancelled, so nothing will be collected.`,btn('Add to GoCardless','gcAsk()','on'));
  return wrap('bad',`<strong>Direct Debit</strong> — the collection of ${amt} on ${on} ${esc(GC_WORDS[r.status]||r.status)}${r.reason?': '+esc(r.reason):''}.`,btn('Try again','gcAsk()','on'));
}
function gcDecorate(){
  const f=document.getElementById('bill-form');if(!f||!billEdit||!billEdit.inv)return;
  const old=document.getElementById('gc-strip');if(old)old.remove();
  const html=gcStripHtml(billEdit.inv);if(!html)return;
  const at=f.querySelector('.form-section-label');
  if(at)at.insertAdjacentHTML('beforebegin',html);else f.insertAdjacentHTML('afterbegin',html);
}
function gcFootButton(){
  const foot=document.getElementById('bill-foot');if(!foot||!billEdit||!billEdit.inv||!gcWants(billEdit.inv))return;
  foot.insertAdjacentHTML('beforeend','<button class="btn-primary-modal" onclick="gcAsk()" title="Set up the Direct Debit collection for this invoice">Add to GoCardless</button>');
}
function gcRefreshOpen(inv){
  if(inv)billEdit.inv=inv;else if(billEdit&&billEdit.inv&&billEdit.inv.id){const cur=billInv(billEdit.inv.id);if(cur)billEdit.inv=cur;}
  const m=document.getElementById('bill-modal');if(m&&m.classList.contains('open'))billShow();
}

// The question: how much, from whom, on which day. `auto` = raised by itself straight after Issue.
async function gcAsk(auto){
  const i=billEdit&&billEdit.inv;if(!i||!gcWants(i))return;
  const stop=`<button class="btn-secondary-modal" onclick="billAsk(null)">${auto?'Not now':'Close'}</button>`;
  if(auto){const s=await gcStatus();if(!s.connected)return;}
  billAsk('<span>Checking with GoCardless…</span>');
  try{
    const p=await gcCall('preview',{invoice_id:i.id});
    if(!billEdit.inv||billEdit.inv.id!==i.id)return;
    const hint=[p.due_date?'Due '+fmtUK(p.due_date):'',p.earliest?'earliest GoCardless can collect is '+fmtUK(p.earliest):'',p.mandate&&p.mandate.reference?'mandate '+esc(p.mandate.reference):'',p.mode==='sandbox'?'<strong>TEST — sandbox, no money moves</strong>':''].filter(Boolean).join(' · ');
    billAsk(`<span>Collect <strong>${gcPence(p.amount)}</strong> from <strong>${esc(p.customer_name||i.bill_to_name||'the client')}</strong> by Direct Debit on</span><input type="date" id="gc-date" min="${esc(p.earliest||'')}" value="${esc(p.suggested||'')}"><span class="bill-hint gc-ask-hint">${hint}</span><button class="btn-secondary-modal" onclick="billAsk(null)">Not now</button><button class="btn-primary-modal" id="gc-go" onclick="gcCollect()">Add to GoCardless</button>`);
  }catch(e){
    if(!billEdit.inv||billEdit.inv.id!==i.id)return;
    if(e.notConnected){if(auto){billAsk(null);return;}billAsk(`<span>GoCardless isn't connected yet. It takes two minutes — see <strong>Billing set-up → Direct Debit</strong>.</span><button class="btn-secondary-modal" onclick="billAsk(null);openBillSettings()">Open Billing set-up</button>${stop}`);return;}
    if(/No Direct Debit mandate is linked/.test(e.message)&&i.account_id){billAsk(`<span>${esc(e.message)}</span><button class="btn-primary-modal" onclick="gcLinkOpen('${esc(i.account_id)}',true)">Link a mandate</button>${stop}`);return;}
    billAsk(`<span>${esc(e.message)}</span>${stop}`);
  }
}
async function gcCollect(){
  const i=billEdit.inv,d=(document.getElementById('gc-date')||{}).value,b=document.getElementById('gc-go');
  if(!d){toast('Pick the collection date','error');return;}
  if(b){b.disabled=true;b.textContent='Adding…';}
  try{
    const j=await gcCall('collect',{invoice_id:i.id,charge_date:d});
    billAsk(null);await loadBillingData();gcRefreshOpen(j.invoice||null);billAfterChange();
    if(j.warning)toast(j.warning,'error');
    else toast(`Added to GoCardless — ${gcPence(j.payment.amount)} will be collected on ${fmtUK(j.payment.charge_date)}`+(j.repeat?' (it was already there)':''),'success');
  }catch(e){
    if(b){b.disabled=false;b.textContent='Add to GoCardless';}
    toast('Not added — '+e.message,'error');
    if(e.status===409){try{await loadBillingData();gcRefreshOpen();}catch(_){}}
  }
}
function gcCancelAsk(){
  const r=gcRef(billEdit.inv);if(!r)return;
  billAsk(`<span>Cancel the Direct Debit collection of <strong>${gcPence(r.amount)}</strong> on ${r.charge_date?fmtUK(r.charge_date):'its date'}? The invoice itself stays as it is.</span><button class="btn-secondary-modal" onclick="billAsk(null)">Keep it</button><button class="btn-primary-modal" id="gc-go" onclick="gcCancel()">Cancel the collection</button>`);
}
async function gcCancel(){
  const i=billEdit.inv,b=document.getElementById('gc-go');if(b){b.disabled=true;b.textContent='Cancelling…';}
  try{const j=await gcCall('cancel',{invoice_id:i.id});billAsk(null);await loadBillingData();gcRefreshOpen(j.invoice||null);billAfterChange();toast('Collection cancelled — nothing will be taken','success');}
  catch(e){billAsk(null);toast('Not cancelled — '+e.message,'error');try{await loadBillingData();gcRefreshOpen();}catch(_){}}
}
function gcCheckNow(){const i=billEdit.inv;if(i&&i.id)gcSync(true,[i.id]);}
// Reopening or voiding an invoice while money is on its way for it would leave the two out of step.
function gcBlocks(){
  const r=gcRef(billEdit&&billEdit.inv);
  if(r&&r.payment_id&&GC_WAITING.includes(r.status)){toast(r.status==='submitted'?'A Direct Debit collection for this invoice is already with the bank — wait for it to finish, then use a credit note':'A Direct Debit collection is set up for this invoice — cancel the collection first','error');return true;}
  return false;
}

// ── Keeping invoices in step with GoCardless ──
// What paying / un-paying an invoice means for its jobs (the same moves billSideEffects makes for the open invoice).
async function gcJobEffects(invId,what){
  try{
    const ls=billLinks.filter(l=>l.invoice_id===invId),mids=[...new Set(ls.map(l=>l.movement_id).filter(Boolean))],hids=[...new Set(ls.map(l=>l.hire_id).filter(Boolean))];
    const mv={paid:['invoiced','paid'],issued:['paid','invoiced']}[what];
    if(mids.length&&mv)await sbReq(`covase_movements?id=in.(${mids.join(',')})&movement_status=eq.${mv[0]}`,{method:'PATCH',body:{movement_status:mv[1]},prefer:'return=minimal'});
    if(hids.length&&typeof billSyncHires==='function')await billSyncHires(hids);
    if(mids.length&&typeof loadMovements==='function'&&typeof movementsLoaded!=='undefined'&&movementsLoaded)loadMovements();
  }catch(e){console.warn('gocardless job effects',e);}
}
async function gcSync(force,ids){
  if(_gcSyncBusy||typeof billLoaded==='undefined'||!billLoaded)return;
  if(!ids&&!allSalesInvoices.some(gcOpen))return;
  let last=0;try{last=Number(localStorage.getItem('covase_gc_sync')||0);}catch(e){}
  if(!force&&Date.now()-last<GC_SYNC_MS)return;
  _gcSyncBusy=true;try{localStorage.setItem('covase_gc_sync',String(Date.now()));}catch(e){}
  try{
    const j=await gcCall('sync',ids?{invoice_ids:ids}:{}),ch=j.changes||[];
    if(!ch.length){if(force)toast('GoCardless: nothing has changed');return;}
    await gcBaseLoad();
    for(const c of ch){
      if(c.paid===true){await gcJobEffects(c.invoice_id,'paid');toast(`Invoice ${c.number} — ${gcPence(c.amount)} by Direct Debit has reached the bank, marked as paid`,'success');}
      else if(c.paid===false){await gcJobEffects(c.invoice_id,'issued');toast(`Invoice ${c.number} — the Direct Debit ${GC_WORDS[c.to]||c.to}${c.reason?': '+c.reason:''}. It is owed again.`,'error');}
      else if(c.mismatch)toast(`Invoice ${c.number} — GoCardless collected ${gcPence(c.amount)}, which is not the invoice total. Not marked as paid.`,'error');
      else if(!GC_LIVE.includes(c.to))toast(`Invoice ${c.number} — the Direct Debit collection ${GC_WORDS[c.to]||c.to}${c.reason?': '+c.reason:''}`,'error');
      else if(force)toast(`Invoice ${c.number} — Direct Debit ${c.to==='paid_out'?gcPayoutWords({status:'paid_out',payout:c.payout}):GC_WORDS[c.to]||c.to}`);
    }
    await gcBaseLoad();
    if(billEdit&&billEdit.inv&&ch.some(c=>c.invoice_id===billEdit.inv.id))gcRefreshOpen();
    billAfterChange();if(typeof updateBadges==='function')updateBadges();
  }catch(e){if(force)toast(e.message,'error');}
  finally{_gcSyncBusy=false;}
}

// The scheduled check marks invoices paid (or owed again) with nobody signed in, and leaves `jobs:'todo'`
// on each: the movements and bookings on those invoices are moved on here, by the first browser to load billing.
let _gcCatchBusy=false;
async function gcCatchUp(){
  if(_gcCatchBusy||typeof billLoaded==='undefined'||!billLoaded)return;
  const todo=allSalesInvoices.filter(i=>{const r=gcRef(i);return r&&r.jobs==='todo';});if(!todo.length)return;
  _gcCatchBusy=true;
  try{
    for(const i of todo){
      await gcJobEffects(i.id,i.status==='paid'?'paid':'issued');
      const cur=await sbReq('covase_sales_invoices?id=eq.'+i.id+'&select=id,external_refs'),row=cur&&cur[0],r=row&&row.external_refs&&row.external_refs.gocardless;
      if(!r||r.jobs!=='todo')continue;
      const ref=Object.assign({},r);delete ref.jobs;
      await sbReq('covase_sales_invoices?id=eq.'+i.id,{method:'PATCH',body:{external_refs:Object.assign({},row.external_refs,{gocardless:ref})},prefer:'return=minimal'});
      const mine=gcRef(i);if(mine)delete mine.jobs;
    }
  }catch(e){console.warn('gocardless catch-up',e);}
  finally{_gcCatchBusy=false;}
}

// ── Linking a client to its mandate (Billing set-up → Direct Debit) ──
lsInjectModal('gc-link-modal',`
  <div class="modal-header"><div class="modal-title" id="gc-link-title">Link a Direct Debit mandate</div><button class="modal-close" onclick="gcLinkClose()">✕</button></div>
  <div class="modal-body"><input class="search-box" id="gc-link-q" placeholder="Search name, email or mandate reference…" oninput="gcLinkRender()" style="width:100%;margin-bottom:10px"><div id="gc-link-list"><div class="empty-state">Loading…</div></div></div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="gcLinkClose()">Close</button></div>`,true);
function gcLinkClose(){document.getElementById('gc-link-modal').classList.remove('open');}
async function gcLinkOpen(accId,fromInvoice){
  await lsEnsureCrm();const acc=(allAccounts||[]).find(a=>a.id===accId);if(!acc)return;
  gcLinkFor={id:accId,fromInvoice:!!fromInvoice};
  const m=document.getElementById('gc-link-modal');m.style.zIndex='270';m.classList.add('open');
  document.getElementById('gc-link-title').textContent='Which GoCardless mandate does '+acc.company_name+' pay by?';
  document.getElementById('gc-link-q').value='';
  const el=document.getElementById('gc-link-list');el.innerHTML='<div class="empty-state">Asking GoCardless…</div>';
  try{if(!gcMandates){const j=await gcCall('mandates');gcMandates=j.mandates||[];}gcLinkRender();}
  catch(e){el.innerHTML=`<div class="bill-banner void">${esc(e.message)}</div>${e.notConnected?GC_HOWTO:''}`;}
}
function gcLinkRender(){
  const el=document.getElementById('gc-link-list');if(!el||!gcLinkFor||!gcMandates)return;
  const acc=(allAccounts||[]).find(a=>a.id===gcLinkFor.id),cur=gcAccLink(gcLinkFor.id),q=(document.getElementById('gc-link-q').value||'').trim().toLowerCase();
  const names=[acc.company_name,acc.billing&&acc.billing.invoice_name].filter(Boolean),taken={};
  (allAccounts||[]).forEach(a=>{const l=a.billing&&a.billing.gocardless;if(l&&a.id!==acc.id)taken[l.mandate_id]=a.company_name;});
  let rows=gcMandates.map(m=>Object.assign({},m,{like:names.some(n=>gcNameMatch(n,m.name)),mine:!!cur&&cur.mandate_id===m.mandate_id}));
  if(q)rows=rows.filter(m=>[m.name,m.email,m.reference,m.mandate_id].join(' ').toLowerCase().includes(q));
  rows.sort((a,b)=>(b.mine-a.mine)||(b.like-a.like)||(b.usable-a.usable)||String(a.name).localeCompare(String(b.name)));
  if(!rows.length){el.innerHTML=`<div class="empty-state">${gcMandates.length?'Nothing matches.':'GoCardless has no mandates on this account yet.'}</div>`;return;}
  el.innerHTML=`<table class="bill-table gc-link-table"><thead><tr><th>Customer in GoCardless</th><th>Mandate</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(m=>`<tr class="${m.usable?'':'void'}"><td><strong>${esc(m.name||'(no name)')}</strong>${m.like?' <span class="badge badge-sm gc-b go">looks like '+esc(acc.company_name)+'</span>':''}<div class="sub">${esc(m.email||'')}</div></td><td>${esc(m.reference||m.mandate_id)}<div class="sub">${esc((m.scheme||'').toUpperCase())}${m.next_possible_charge_date&&m.usable?' · can collect from '+fmtUK(m.next_possible_charge_date):''}</div></td><td>${esc(GC_MANDATE_WORDS[m.status]||m.status)}${taken[m.mandate_id]?'<div class="sub">linked to '+esc(taken[m.mandate_id])+'</div>':''}</td><td style="text-align:right">${m.mine?'<span class="badge bill-st-paid">Linked</span> <button class="gc-btn" onclick="gcLinkSet(null)">Unlink</button>':m.usable?`<button class="gc-btn on" onclick="gcLinkSet('${esc(m.mandate_id)}')">Link</button>`:''}</td></tr>`).join('')}</tbody></table>`;
}
async function gcLinkSet(mandateId){
  const f=gcLinkFor;if(!f)return;
  try{
    const j=await gcCall('link',{account_id:f.id,mandate_id:mandateId});
    const acc=(allAccounts||[]).find(a=>a.id===f.id);if(acc)acc.billing=j.billing;
    toast(mandateId?'Linked — '+((j.billing.gocardless&&j.billing.gocardless.customer_name)||'mandate')+' will be used for '+(acc?acc.company_name:'this client')+'’s Direct Debits':'Unlinked','success');
    gcLinkClose();gcSetupRender();billAfterChange();
    if(f.fromInvoice&&mandateId)gcAsk();
  }catch(e){toast('Not saved — '+e.message,'error');}
}
// The Direct Debit block inside Billing set-up.
async function gcSetupRender(check){
  const body=document.getElementById('bill-settings-body');if(!body)return;
  let box=document.getElementById('gc-setup');
  if(!box){const labels=body.querySelectorAll('.form-section-label'),at=[...labels].find(l=>/How each client is invoiced/.test(l.textContent));if(!at)return;at.insertAdjacentHTML('beforebegin','<div id="gc-setup"></div>');box=document.getElementById('gc-setup');}
  const s=check?await gcStatus(check==='force'):gcState;
  const dd=(allAccounts||[]).filter(a=>a.type==='client'&&(/debit/i.test(a.payment_method||'')||(a.billing&&a.billing.gocardless))).sort((a,b)=>String(a.company_name).localeCompare(String(b.company_name)));
  const line=s.connected===null?'Checking GoCardless…':s.connected?`<span class="gc-dot ok"></span>Connected to GoCardless${s.creditor?' — '+esc(s.creditor):''}${s.mode==='sandbox'?' <span class="gc-test">TEST — sandbox, no money moves</span>':''}`:`<span class="gc-dot bad"></span>GoCardless isn't connected${s.problem?' — '+esc(s.problem):''}`;
  box.innerHTML=`<div class="form-section-label">Direct Debit (GoCardless)</div>
    <div class="gc-setup-line">${line} <button type="button" class="gc-btn" onclick="gcSetupRender('force')">Check connection</button></div>
    ${s.connected===false?GC_HOWTO:''}
    <div class="bill-hint" style="margin:6px 0 8px">Link each Direct Debit client to its mandate once. After that an issued Direct Debit invoice can be added to GoCardless in one press, and it marks itself as paid when GoCardless has paid the money into the bank. A client shows here when its account says it pays by Direct Debit.</div>
    ${dd.length?`<table class="bill-table gc-clients"><thead><tr><th>Client</th><th>Pays by this GoCardless mandate</th><th></th></tr></thead><tbody>${dd.map(a=>{const l=a.billing&&a.billing.gocardless;return `<tr><td><strong>${esc(a.company_name)}</strong><div class="sub">${esc(a.payment_terms||'')}</div></td><td>${l?esc(l.customer_name||'(no name)')+'<div class="sub">'+esc(l.reference||l.mandate_id)+(l.mode==='sandbox'?' · TEST':'')+'</div>':'<span class="gc-none">Not linked — nothing can be collected yet</span>'}</td><td style="text-align:right"><button type="button" class="gc-btn${l?'':' on'}" onclick="gcLinkOpen('${esc(a.id)}')"${s.connected?'':' disabled'}>${l?'Change':'Link a mandate'}</button></td></tr>`;}).join('')}</tbody></table>`:'<div class="bill-hint">No client is set to pay by Direct Debit yet — set “Payment method” on the client’s account.</div>'}`;
}

// ── Command centre: "Needs someone" ──
function gcNeeds(n){
  try{
    if(typeof covaseCanSee==='function'&&!covaseCanSee('outgoing'))return;
    const bad=allSalesInvoices.filter(gcFailed),todo=allSalesInvoices.filter(i=>gcWants(i)&&!gcFailed(i));
    const who=a=>a.slice(0,3).map(i=>billNo(i)+' '+(i.bill_to_name||'')).join(', ')+(a.length>3?' and '+(a.length-3)+' more':'');
    if(bad.length)n.push({sev:0,icon:'outgoing',title:cmdPlural(bad.length,'Direct Debit collection')+' did not go through',sub:who(bad),go:"billFilter='dd';cmdGo('outgoing')"});
    if(todo.length&&gcInUse())n.push({sev:1,icon:'outgoing',title:cmdPlural(todo.length,'Direct Debit invoice')+' not yet added to GoCardless',sub:who(todo)+' — nothing will be collected until '+(todo.length===1?'it is':'they are'),go:"billFilter='dd';cmdGo('outgoing')"});
  }catch(e){}
}

// ── Hooks into the billing screens (25-billing.js) ──
const gcBaseLoad=loadBillingData;
loadBillingData=async function(){const r=await gcBaseLoad.apply(this,arguments);setTimeout(()=>{gcCatchUp();gcSync(false);},200);return r;};
{const base=billShow;billShow=function(){const r=base.apply(this,arguments);try{gcDecorate();}catch(e){}return r;};}
{const base=billFoot;billFoot=function(){const r=base.apply(this,arguments);try{gcFootButton();}catch(e){}return r;};}
{const base=billIssue;billIssue=async function(){const was=billEdit&&billEdit.inv&&billEdit.inv.status;const r=await base.apply(this,arguments);try{const i=billEdit&&billEdit.inv;if(was==='draft'&&i&&i.status==='issued'&&gcWants(i))gcAsk(true);}catch(e){}return r;};}
{const base=billReopen;billReopen=function(){if(gcBlocks())return;return base.apply(this,arguments);};}
{const base=billVoidAsk;billVoidAsk=function(){if(gcBlocks())return;return base.apply(this,arguments);};}
{const base=openBillSettings;openBillSettings=async function(){const r=await base.apply(this,arguments);try{gcSetupRender();gcSetupRender('check');}catch(e){}return r;};}
