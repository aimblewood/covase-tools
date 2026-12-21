// ─── SUPPLIER INVOICES: the log of invoices Covase receives ───
// Simon, 9 Dec 2026. Table covase_invoices (kept from the old build, emptied
// and given source / document_id / read_data / supplier_account_id).
//  • + Add supplier invoice: the PDF goes into the private documents store,
//    the Edge Function `read-invoice` (Claude) reads it, and the result opens
//    beside the PDF to be checked. Nothing is guessed: what the invoice does
//    not print stays blank, and the reader's doubts are listed.
//  • Rows also arrive from the n8n "Invoice Email Processor" (source blank,
//    pdf_url in the public invoice-pdfs bucket); they show here the same way.
//  • Rebill to a client: tick the lines, pick the client, add a markup (none,
//    a percentage, or a fixed amount spread across the lines) → a draft
//    invoice in Invoices, each line pointing back at this supplier invoice
//    (covase_sales_invoice_lines.purchase_invoice_id), so "rebilled" is read
//    from the invoice lines, never ticked by hand.
//  • A line can instead be matched to the booking or movement it is for
//    (30-supplier-matching.js): the job is then checked against the supplier's
//    figures here and billed from Ready to bill, not rebilled a second time.
//  • What happens next (Simon, 11 Dec 2026 — "it feels clunky and unintuitive"):
//    the window works out the one next step for the invoice (smNext in
//    30-supplier-matching.js) and offers it as the main button — create the
//    client's invoice for a matched movement, open Ready to bill on the client
//    for a hire, bill a late extra, or choose between rebilling and "our own
//    cost". The list shows the same thing in its Next step column.
let allInvoices=[],siFilter='todo',siEdit=null,_siKey=0,siBusy=0;
const SI_STATUS={pending:'To check',approved:'Approved',flagged:'Query',rejected:'Rejected'};

lsInjectView('view-received',`
  <div class="topbar">
    <h1>Supplier invoices</h1>
    <input class="search-box" type="text" id="si-search" placeholder="Search supplier, number, description…" oninput="renderSupplierInvoices()">
    <button class="topbar-btn" onclick="loadSupplierInvoices()">Refresh</button>
    <button class="topbar-btn" id="si-pay-btn" style="display:none" onclick="spOpen()">Payments to make</button>
    <button class="topbar-btn" id="si-bank-btn" style="display:none" onclick="bkOpen()">Bank statement</button>
    <button class="topbar-btn" onclick="siNewBlank()">Add without a PDF</button>
    <label class="topbar-btn primary" style="cursor:pointer">+ Add supplier invoice (PDF)<input type="file" accept="application/pdf,.pdf" multiple style="display:none" onchange="siUpload(this.files);this.value=''"></label>
  </div>
  <div class="stats-row">
    <div class="stat-card stat-orange"><div class="stat-label">To check</div><div class="stat-val" id="ssi-todo">—</div><div class="stat-sub">read, waiting for a person</div></div>
    <div class="stat-card stat-covase"><div class="stat-label">To bill</div><div class="stat-val" id="ssi-rebill">—</div><div class="stat-sub">checked, the client not billed yet</div></div>
    <div class="stat-card stat-indigo"><div class="stat-label">Billed</div><div class="stat-val" id="ssi-done">—</div><div class="stat-sub" id="ssi-done-sub"></div></div>
    <div class="stat-card stat-green"><div class="stat-label">Received this month</div><div class="stat-val" id="ssi-month">—</div><div class="stat-sub" id="ssi-month-sub"></div></div>
  </div>
  <div class="content">
    <div class="bill-drop" id="si-drop">Drop supplier invoice PDFs here, or use the button above. Each one is read and opened for you to check. A file with several invoices in it is split into its invoices.</div>
    <div class="bill-filters" id="si-filters"></div>
    <div id="si-list"><div class="empty-state">Loading…</div></div>
  </div>`);
(function(){const v=document.getElementById('view-received');if(!v)return;
  const over=on=>{const d=document.getElementById('si-drop');if(d)d.classList.toggle('over',on);};
  v.addEventListener('dragover',e=>{if(e.dataTransfer&&[...e.dataTransfer.types].includes('Files')){e.preventDefault();over(true);}});
  v.addEventListener('dragleave',e=>{if(e.target===v||!v.contains(e.relatedTarget))over(false);});
  v.addEventListener('drop',e=>{if(e.dataTransfer&&e.dataTransfer.files.length){e.preventDefault();over(false);siUpload(e.dataTransfer.files);}});})();

async function loadSupplierInvoices(){
  const el=document.getElementById('si-list');
  try{const [rows]=await Promise.all([sbReq('covase_invoices?select=*&order=created_at.desc&limit=2000'),loadBillingData()]);allInvoices=rows;renderSupplierInvoices();if(typeof updateBadges==='function')updateBadges();}
  catch(e){if(el)el.innerHTML=`<div class="empty-state">Could not load supplier invoices — ${esc(e.message)}</div>`;}
}
// Client invoices (live ones) this supplier invoice has been rebilled on.
function siRebills(id){return [...new Set(billLinksFor('purchase_invoice_id',id).map(l=>l.invoice_id))].map(billInv).filter(Boolean);}
function siLines(r){
  const src=Array.isArray(r.line_items)?r.line_items:[];
  return src.map((l,n)=>({id:l.id||('ln'+n),description:l.description||l.desc||'',net:l.net!=null?l.net:(l.amt!=null?l.amt:l.amount),vat_exempt:!!(l.vat_exempt||l.vatExempt),registration:l.registration||null,driver:l.driver||null,period_from:siIso(l.period_from),period_to:siIso(l.period_to),
    quantity:l.quantity!=null?l.quantity:null,unit_price:l.unit_price!=null?l.unit_price:null,reference:l.reference||null,job_ref:l.job_ref||null,match:l.match===undefined?undefined:(l.match&&l.match.id?Object.assign({},l.match):null)}));
}
function siSetFilter(f){siFilter=f;renderSupplierInvoices();}
function renderSupplierInvoices(){
  const el=document.getElementById('si-list');if(!el)return;
  if(typeof smDirty==='function')smDirty();
  if(typeof bkBtn==='function')bkBtn(); // Bank statement (45-bank-statement.js)
  if(typeof spBtn==='function')spBtn(); // Payments to make (46-supplier-payments.js)
  const month=billToday().slice(0,7),set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;};
  // Where each invoice stands: 'todo' to check, 'bill' the client still to be billed, 'done' on a client invoice or draft, 'own' our own cost.
  const nx=new Map();allInvoices.forEach(r=>nx.set(r,siNextOf(r)));
  const grp=r=>nx.get(r).group;
  // The jobs are needed to say whether a matched invoice has been billed: fetch them once this screen is being looked at.
  if(typeof smLoaded!=='undefined'&&!smLoaded&&typeof currentViewId!=='undefined'&&currentViewId==='received'&&allInvoices.some(r=>grp(r)==='wait'))smLoad().then(()=>renderSupplierInvoices()).catch(e=>console.warn('jobs for the next step',e));
  const todo=allInvoices.filter(r=>grp(r)==='todo'),toBill=allInvoices.filter(r=>grp(r)==='bill'),done=allInvoices.filter(r=>grp(r)==='done'),mon=allInvoices.filter(r=>String(r.invoice_date||r.created_at||'').slice(0,7)===month&&r.status!=='rejected');
  set('ssi-todo',todo.length);set('ssi-rebill',toBill.length);set('ssi-done',done.length);set('ssi-done-sub',done.length?fmtMoney(done.reduce((s,r)=>s+(Number(r.subtotal)||0),0))+' of supplier cost':'');
  set('ssi-month',fmtMoney(mon.reduce((s,r)=>s+(Number(r.total)||0),0)));set('ssi-month-sub',mon.length+' invoice'+(mon.length===1?'':'s')+', inc. VAT');
  if(!SI_FILTERS.includes(siFilter))siFilter='todo';
  const F=[['todo','To check'],['bill','To bill'],['done','Billed'],['own','Our own cost'],['all','Everything'],['gaps','Jobs without a supplier invoice']];
  document.getElementById('si-filters').innerHTML=F.map(([k,l])=>`<button class="bill-chip${siFilter===k?' on':''}${k==='gaps'?' sm-gap-chip':''}" onclick="siSetFilter('${k}')">${l}${k==='todo'&&todo.length?' ('+todo.length+')':k==='bill'&&toBill.length?' ('+toBill.length+')':''}</button>`).join('');
  if(siFilter==='gaps'&&typeof smGapsHtml==='function'){el.innerHTML=smGapsHtml();return;}
  const q=(document.getElementById('si-search').value||'').trim().toLowerCase();
  let rows=allInvoices.filter(r=>siFilter==='all'||grp(r)===siFilter||(siFilter==='bill'&&grp(r)==='wait'));
  if(q)rows=rows.filter(r=>[r.vendor,r.invoice_number,r.description,r.customer_po,r.email_subject].concat(typeof smRefsOf==='function'?smRefsOf(r).map(m=>m.ref):[]).join(' ').toLowerCase().includes(q));
  if(!rows.length){el.innerHTML=`<div class="empty-state">${allInvoices.length?'Nothing here.':'No supplier invoices logged yet. Add a PDF to start.'}</div>`;return;}
  el.innerHTML=`<table class="bill-table"><thead><tr><th>Received</th><th>Supplier</th><th>Their number</th><th>Invoice date</th><th>What for</th><th class="num">Net</th><th class="num">VAT</th><th class="num">Total</th><th>Next step</th></tr></thead><tbody>${rows.map(r=>{
    const n=nx.get(r);
    return `<tr onclick="siOpen('${esc(r.id)}')"><td>${fmtUK(String(r.received_at||r.created_at||'').slice(0,10))}</td><td><strong>${esc(r.vendor||'—')}</strong></td><td>${esc(r.invoice_number||'—')}</td><td>${r.invoice_date?fmtUK(r.invoice_date):'—'}</td><td class="sub">${esc(String(r.description||'').slice(0,90))}${typeof smListCell==='function'?smListCell(r):''}</td><td class="num">${fmtMoney(r.subtotal)}</td><td class="num">${fmtMoney(r.vat_amount)}</td><td class="num"><strong>${fmtMoney(r.total)}</strong>${siPaid(r)?`<div class="sub si-paid">Paid ${fmtUK(siPaid(r).date)}</div>`:(typeof spSent==='function'&&spSent(r)?`<div class="sub">Sent to the bank ${fmtUK(String(spSent(r).at).slice(0,10))}</div>`:'')}</td>
      <td><span class="badge si-nx si-nx-${n.cls}">${n.label}</span>${(n.invs||[]).map(i=>` <span class="badge badge-sm">${esc(billNo(i))}</span>`).join('')}${n.sub?`<div class="sub">${n.sub}</div>`:''}${r.parse_error?'<div class="sub warn">could not be read</div>':''}</td></tr>`;}).join('')}</tbody></table>`;
}
// Paid = the bank statement showed the money leaving (45-bank-statement.js); kept in read_data.paid.
function siPaid(r){const p=r&&r.read_data&&r.read_data.paid;return p&&p.date?p:null;}
function siPaidHtml(r){const p=siPaid(r);if(!p)return '';
  return `<div class="bill-banner si-paid-bar">Paid on ${fmtUK(p.date)}: ${fmtMoney((Number(p.amount)||0)/100)} left the bank${p.description?' ('+esc(p.description)+')':''}.${p.by?' Marked by '+esc(p.by)+'.':''} <a href="#" onclick="siUnpaid();return false">Not paid after all</a></div>`;}
async function siUnpaid(){
  const id=siEdit&&siEdit.row&&siEdit.row.id;if(!id)return;
  try{const cur=(await sbReq('covase_invoices?id=eq.'+id+'&select=read_data'))[0],rd=Object.assign({},(cur&&cur.read_data)||{});delete rd.paid;
    await sbReq('covase_invoices?id=eq.'+id,{method:'PATCH',body:{read_data:rd,updated_at:new Date().toISOString()},prefer:'return=minimal'});
    siEdit.row.read_data=rd;const n=allInvoices.findIndex(x=>x.id===id);if(n>=0)allInvoices[n]=Object.assign({},allInvoices[n],{read_data:rd});
    renderSupplierInvoices();siShow();toast('No longer marked as paid','success');}
  catch(e){toast('Could not change it — '+billErr(e),'error');}
}
// The Next step column: what the invoice is waiting for, in a couple of words.
const SI_FILTERS=['todo','bill','done','own','all','gaps'];
function siNextOf(r){
  if(r._reading)return {group:'todo',cls:'todo',label:'Reading…'};
  if(r.status==='rejected')return {group:'none',cls:'none',label:'Rejected'};
  if(r.status==='pending')return {group:'todo',cls:'todo',label:'Check it'};
  if(r.status==='flagged')return {group:'todo',cls:'query',label:'Query'};
  const n=typeof smNext==='function'?smNext(r):{code:siRebills(r.id).length?'billed':r.sub_category==='no_rebill'?'own':'rebill',invs:siRebills(r.id)};
  const drafts=(n.invs||[]).filter(i=>i.status==='draft'),issued=(n.invs||[]).filter(i=>i.status!=='draft');
  switch(n.code){
    case 'own':return {group:'own',cls:'own',label:'Our own cost'};
    case 'wait':return {group:'wait',cls:'none',label:'…'};
    case 'hire':return {group:'bill',cls:'bill',label:'Bill the client',sub:'goes on their next hire invoice',invs:n.invs};
    case 'hx':return {group:'bill',cls:'bill',label:'Bill the client',sub:'extra charges on a booking',invs:n.invs};
    case 'move':case 'extra':case 'rebill':return {group:'bill',cls:'bill',label:'Bill the client',sub:n.code==='extra'?'an extra the client was not charged':'',invs:n.invs};
    case 'draft':return {group:'done',cls:'draft',label:'On a draft',invs:issued};
    case 'billed':return {group:'done',cls:'done',label:'Billed on',invs:n.invs};
  }
  return {group:'none',cls:'none',label:'Nothing to bill'};
}

// ── Adding ──
function siNewId(){return 'inv-'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
// A file is stored, then becomes one row in the log — or several: Fourways sends one PDF with a separate
// invoice on every page (Simon, 15 Dec 2026). A PDF of more than one page is first shown to the reader
// (read-invoice, mode 'map'), which says which pages belong to which invoice; when there is more than one,
// the file is cut up here (pdf-lib) and every invoice is stored, logged and read on its own. The file as it
// arrived is kept too and linked to each of them. One invoice that lists several hires (Ogilvie) is NOT
// cut up: it stays one invoice and its lines are matched to their bookings (30-supplier-matching.js).
function siSafe(n){return String(n||'').replace(/[^\w.\-]+/g,'_').slice(-100);}
async function siStore(id,name,blob){
  const path=`invoice/${id}/${Date.now()}-${siSafe(name)}`;
  const r=await fetch(docStorageUrl('documents/'+path),{method:'POST',headers:docHeaders({'Content-Type':'application/pdf','x-upsert':'false'}),body:blob});
  if(!r.ok)throw new Error(await r.text());
  const doc=(await sbReq('covase_documents',{method:'POST',body:{storage_path:path,file_name:name,mime_type:'application/pdf',size_bytes:blob.size,doc_type:'invoice',source:'upload'}}))[0];
  return {path,doc};
}
async function siNewRow(id,doc,name,from){
  await sbReq('covase_document_links',{method:'POST',body:{document_id:doc.id,record_type:'invoice',record_id:id},prefer:'return=minimal'});
  const body={id,status:'pending',source:'upload',document_id:doc.id,received_at:new Date().toISOString(),description:name,is_short_hire:false};
  if(from)body.read_data={from_file:from};
  const row=(await sbReq('covase_invoices',{method:'POST',body}))[0];
  row._reading=true;allInvoices.unshift(row);renderSupplierInvoices();return row;
}
async function siPdfLoad(f){
  try{await billLoadScript('js/vendor/pdf-lib.min.js');return await PDFLib.PDFDocument.load(await f.arrayBuffer(),{ignoreEncryption:true});}catch(e){return null;} // unreadable here: treated as one invoice, as before
}
// The reader's answer made safe: invoices in page order, inside the file, not overlapping. null = do not cut.
function siMapCheck(d,pages){
  const inv=(d&&Array.isArray(d.invoices)?d.invoices:[]).map(x=>({no:String(x.invoice_number||'').trim(),from:parseInt(x.first_page,10),to:parseInt(x.last_page,10)})).sort((a,b)=>a.from-b.from);
  if(inv.length<2)return null;
  let last=0;for(const x of inv){if(!(x.from>last&&x.to>=x.from&&x.to<=pages))return null;last=x.to;}
  return inv;
}
async function siMap(path,pages){
  try{
    const r=await fetch(getConfig().url+'/functions/v1/read-invoice',{method:'POST',headers:{apikey:getConfig().key,Authorization:'Bearer '+((typeof covaseAuthToken==='function'&&covaseAuthToken())||getConfig().key),'Content-Type':'application/json'},body:JSON.stringify({path,mode:'map'})});
    const j=await r.json().catch(()=>({}));
    return r.ok&&j.ok?siMapCheck(j.data,pages):null;
  }catch(e){return null;}
}
function siPartName(fileName,x){return fileName.replace(/\.pdf$/i,'')+' - '+(x.no?x.no.replace(/[\\/:*?"<>|]+/g,' ').trim():'page '+x.from)+'.pdf';}
// What an upload is doing, kept on screen until it is done (a toast is gone in three seconds, and
// checking a file for several invoices and reading them can take a minute).
function siSay(msg){
  let b=document.getElementById('si-working');
  if(!msg){if(b)b.remove();return;}
  if(!b){b=document.createElement('div');b.id='si-working';b.className='si-working';b.setAttribute('role','status');b.innerHTML='<span class="si-working-dot"></span><span class="si-working-txt"></span>';document.body.appendChild(b);}
  b.querySelector('.si-working-txt').textContent=msg;
}
async function siSplit(f,src,orig,parts){
  const batch=siNewId(),made=[];
  // Last first, so the list (newest on top) shows them in the file's order.
  for(let i=parts.length-1;i>=0;i--){
    const x=parts[i],out=await PDFLib.PDFDocument.create(),idx=[];for(let p=x.from;p<=x.to;p++)idx.push(p-1);
    (await out.copyPages(src,idx)).forEach(pg=>out.addPage(pg));
    const blob=new Blob([await out.save()],{type:'application/pdf'}),name=siPartName(f.name,x),id=siNewId();
    try{
      const st=await siStore(id,name,blob);
      const row=await siNewRow(id,st.doc,name,{batch,name:f.name,doc:orig.doc.id,part:i+1,of:parts.length,pages:x.from===x.to?String(x.from):x.from+'–'+x.to});
      await sbReq('covase_document_links',{method:'POST',body:{document_id:orig.doc.id,record_type:'invoice',record_id:id},prefer:'return=minimal'}).catch(()=>{});
      made.unshift({row,path:st.path});
    }catch(e){toast(name+': could not be added — '+billErr(e),'error');}
  }
  // Read three at a time.
  siSay(made.length+' invoices found in '+f.name+'. Reading each one, about half a minute…');
  let n=0;const next=async()=>{while(n<made.length){const m=made[n++];await siRead(m.row,m.path);}};
  await Promise.all([next(),next(),next()]);
  return made.map(m=>m.row.id);
}
async function siUpload(files){
  const list=[...files].filter(f=>/pdf$/i.test(f.type)||/\.pdf$/i.test(f.name));
  if(!list.length){toast('Choose PDF files','error');return;}
  let last=null,count=0,msg='';
  for(const f of list){
    if(f.size>20*1024*1024){toast(f.name+' is over 20MB — not added','error');continue;}
    const id=siNewId();
    try{
      siBusy++;siSay('Adding '+f.name+'…');
      const st=await siStore(id,f.name,f),src=await siPdfLoad(f),pages=src?src.getPageCount():1;
      let parts=null;
      if(pages>1){siSay(f.name+' has '+pages+' pages. Checking whether it holds more than one invoice, about half a minute…');parts=await siMap(st.path,pages);}
      if(parts){
        const ids=await siSplit(f,src,st,parts),left=pages-parts.reduce((t,x)=>t+x.to-x.from+1,0);
        if(ids.length){last=ids[0];count+=ids.length;msg=ids.length+' separate invoices were found in '+f.name+' and each has been added on its own'+(left>0?' ('+left+' page'+(left===1?'':'s')+' that '+(left===1?'is':'are')+' not part of an invoice '+(left===1?'was':'were')+' left out — the whole file is kept with each one)':'')+'. This is the first; the rest are in the list to check.';}
      }else{
        const row=await siNewRow(id,st.doc,f.name);
        siSay('Reading '+f.name+'…');
        await siRead(row,st.path);last=row.id;count++;
      }
    }catch(e){toast(f.name+': could not be added — '+billErr(e),'error');}
    finally{siBusy--;}
  }
  siSay('');
  await loadSupplierInvoices();
  if(last&&list.length===1){siOpen(last);if(msg)toast(msg,'success');}else if(last)toast(count+' invoices added — open each to check it','success');
}
async function siRead(row,path){
  const from=row.read_data&&row.read_data.from_file||null; // one of several invoices cut from one file: kept through a re-read
  const wasPaid=row.read_data&&row.read_data.paid||null; // so is what the bank statement said paid it
  const wasPay=row.read_data&&row.read_data.pay||null; // and that it has been sent to the bank (46-supplier-payments.js)
  try{
    await lsEnsureCrm(); // the supplier is matched to an account below, so the accounts must be in
    const r=await fetch(getConfig().url+'/functions/v1/read-invoice',{method:'POST',headers:{apikey:getConfig().key,Authorization:'Bearer '+((typeof covaseAuthToken==='function'&&covaseAuthToken())||getConfig().key),'Content-Type':'application/json'},body:JSON.stringify({path})});
    const j=await r.json().catch(()=>({}));
    if(!r.ok||!j.ok)throw new Error(j.error||('reader error '+r.status));
    const d=j.data||{},acc=siMatchSupplier(d.vendor,d.vendor_vat_number);
    const body={vendor:d.vendor||null,vat_number:d.vendor_vat_number||null,invoice_number:d.invoice_number||null,invoice_date:siIso(d.invoice_date),due_date:siIso(d.due_date),payment_terms:d.payment_terms||null,customer_po:d.customer_po||null,subtotal:d.subtotal,vat_amount:d.vat_amount,total:d.total,currency:d.currency||'GBP',description:d.summary||row.description,line_items:Array.isArray(d.lines)?d.lines:[],read_data:Object.assign({},d,from?{from_file:from}:{},wasPaid?{paid:wasPaid}:{},wasPay?{pay:wasPay}:{}),parse_error:false,supplier_account_id:acc?acc.id:null,category:d.document_type||null};
    await sbReq('covase_invoices?id=eq.'+row.id,{method:'PATCH',body,prefer:'return=minimal'});
    return true;
  }catch(e){
    await sbReq('covase_invoices?id=eq.'+row.id,{method:'PATCH',body:{parse_error:true,read_data:Object.assign({notes:['Could not be read automatically: '+billErr(e)]},from?{from_file:from}:{},wasPaid?{paid:wasPaid}:{},wasPay?{pay:wasPay}:{})},prefer:'return=minimal'}).catch(()=>{});
    toast('Added, but it could not be read — '+billErr(e)+'. Type the details in.','error');return false;
  }
}
function siIso(v){return /^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?v:null;}
function siNorm(s){return String(s||'').toLowerCase().replace(/\b(ltd|limited|plc|llp|uk|the|group|t\/a)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim();}
// Unique match or nothing: the supplier account whose name is the vendor's (ignoring Ltd / punctuation);
// failing that, the one account holding the same VAT number (IVS prints 'Independent Vehicle Solutions',
// the account is 'IVS Logistics').
function siVatKey(v){const d=String(v||'').replace(/\D/g,'');return d.length>=9?d.slice(-9):'';}
function siNameHits(vendor){const v=siNorm(vendor);if(!v)return [];return (allAccounts||[]).filter(a=>a.type!=='client'&&siNorm(a.company_name)&&(siNorm(a.company_name)===v||v.startsWith(siNorm(a.company_name)+' ')||siNorm(a.company_name).startsWith(v+' ')));}
function siVatHits(vat){const k=siVatKey(vat);if(!k)return [];return (allAccounts||[]).filter(a=>a.type!=='client'&&siVatKey(a.vat_number)===k);}
function siMatchSupplier(vendor,vat){const hits=siNameHits(vendor);if(hits.length===1)return hits[0];if(hits.length)return null;const byVat=siVatHits(vat);return byVat.length===1?byVat[0]:null;}

// ── A new supplier account straight from the invoice ──
// Under the account box when nothing is linked: accounts that look like this supplier (to link with one
// click) and "Create a new account", which opens the ordinary account form filled in from the invoice.
function siAccHint(){
  const el=document.getElementById('si-acc-hint');if(!el||!siEdit)return;
  const sel=document.getElementById('sf-account');if(sel.value){el.innerHTML='';return;}
  const vendor=document.getElementById('sf-vendor').value.trim(),r=siEdit.row,seen=new Set(),like=[];
  siVatHits(r.vat_number).forEach(a=>{if(!seen.has(a.id)){seen.add(a.id);like.push([a,'same VAT number']);}});
  siNameHits(vendor).forEach(a=>{if(!seen.has(a.id)){seen.add(a.id);like.push([a,'similar name']);}});
  el.innerHTML=(like.length?'Could be '+like.slice(0,4).map(([a,why])=>`<a onclick="siAccLink('${a.id}')" title="Link this invoice to ${esc(a.company_name)}">${esc(a.company_name)}</a> (${why})`).join(', ')+'. Click a name to link it, or ':(vendor?'No account matches this supplier. ':'Not linked to an account. '))
    +`<a onclick="siAccCreate()">${like.length?'create a new account':'+ Create a new account'}</a>${like.length?'.':' from this invoice.'}`;
}
function siAccLink(id){const sel=document.getElementById('sf-account');sel.value=id;siAccHint();}
// What the invoice says about the supplier, shaped as account-form boxes. Only what was printed.
function siAccFromInvoice(r,sd){
  sd=sd||{};const t=v=>String(v==null?'':v).replace(/\s+/g,' ').trim(),out={};
  const put=(k,v)=>{v=t(v);if(v)out[k]=v;};
  put('acf-company',r.vendor||sd.legal_name||sd.trading_name);
  put('acf-addr1',sd.address_line1);put('acf-addr2',sd.address_line2);put('acf-town',sd.town);put('acf-county',sd.county);put('acf-postcode',t(sd.postcode).toUpperCase());
  put('acf-contact',sd.contact_name);put('acf-email',sd.email);put('acf-phone',sd.phone);
  put('acf-website',t(sd.website).replace(/^https?:\/\//i,'').replace(/\/$/,''));put('acf-company-number',sd.company_number);put('acf-vat',r.vat_number);
  const days=/(\d{1,3})\s*(?:calendar\s+|working\s+)?days?/i.exec(t(r.payment_terms));if(days&&+days[1]>0)out['acf-terms']=(+days[1])+' days';
  if(/direct\s+debit/i.test(t(sd.payment_method_note)))out['acf-pm']='Direct Debit';
  const bank=[['Account name',sd.bank_account_name],['Bank',sd.bank_name],['Sort code',sd.bank_sort_code],['Account number',sd.bank_account_number],['IBAN',sd.bank_iban],['BIC',sd.bank_bic]].filter(x=>t(x[1])).map(x=>x[0]+': '+t(x[1]));
  const notes=[];
  if(t(sd.legal_name)&&t(sd.trading_name)&&siNorm(sd.legal_name)!==siNorm(sd.trading_name))notes.push('Registered name: '+t(sd.legal_name)+' (trading as '+t(sd.trading_name)+').');
  else if(t(sd.legal_name)&&siNorm(sd.legal_name)!==siNorm(out['acf-company']))notes.push('Registered name on their invoice: '+t(sd.legal_name)+'.');
  if(t(sd.country))notes.push('Country: '+t(sd.country)+'.');
  if(bank.length)notes.push('Bank details as printed on invoice '+(t(r.invoice_number)||'(no number)')+(r.invoice_date?' dated '+fmtUK(r.invoice_date):'')+':\n'+bank.join('\n')+'\nConfirm with the supplier by phone before paying to these for the first time.');
  if(t(sd.payment_method_note))notes.push('How they are paid: '+t(sd.payment_method_note)+'.');
  if(notes.length)out['acf-notes']=notes.join('\n\n');
  return out;
}
let siAccBusy=false;
async function siAccCreate(){
  if(!siEdit||siAccBusy)return;siReadForm();
  const r=siEdit.row,id=r.id;let sd=r.read_data&&r.read_data.supplier_details,readNow=false,readFail='';
  // Read before the reader picked up supplier details (or typed in by hand with a PDF attached): ask the
  // reader for them now. Nothing on the invoice itself is changed by this.
  if(!sd&&siEdit.pdf&&siEdit.pdf.path){
    siAccBusy=true;toast('Reading the supplier\'s details from the PDF…');
    try{
      const f=await fetch(getConfig().url+'/functions/v1/read-invoice',{method:'POST',headers:{apikey:getConfig().key,Authorization:'Bearer '+((typeof covaseAuthToken==='function'&&covaseAuthToken())||getConfig().key),'Content-Type':'application/json'},body:JSON.stringify({path:siEdit.pdf.path})});
      const j=await f.json().catch(()=>({}));if(!f.ok||!j.ok)throw new Error(j.error||('reader error '+f.status));
      sd=(j.data&&j.data.supplier_details)||null;readNow=true;
      if(sd){if(!r.vat_number&&j.data.vendor_vat_number)r.vat_number=j.data.vendor_vat_number;if(!r.vendor&&j.data.vendor)r.vendor=j.data.vendor;if(!r.payment_terms&&j.data.payment_terms)r.payment_terms=j.data.payment_terms;}
    }catch(e){readFail=billErr(e);}
    siAccBusy=false;if(!siEdit||siEdit.row.id!==id)return;
  }
  const vals=siAccFromInvoice(r,sd);
  openNewAccount();
  const set=(fid,v)=>{const e=document.getElementById(fid);if(!e)return;if(e.tagName==='SELECT'&&![...e.options].some(o=>o.value===v)){const o=document.createElement('option');o.value=o.textContent=v;e.appendChild(o);}e.value=v;const lab=e.closest('.form-field')&&e.closest('.form-field').querySelector('label');if(lab)lab.classList.add('acf-read');};
  document.getElementById('acf-type').value='supplier';toggleAcfBookingEmail();toggleAcfOrdering();if(typeof acfColourRender==='function')acfColourRender();
  Object.keys(vals).forEach(k=>set(k,vals[k]));
  document.getElementById('account-modal-title').textContent='New supplier account';
  const n=document.getElementById('acf-from-note'),filled=Object.keys(vals).length,twin=(allAccounts||[]).filter(a=>siNorm(a.company_name)&&siNorm(a.company_name)===siNorm(vals['acf-company']));
  n.innerHTML=`<strong>Filled in from invoice${r.invoice_number?' '+esc(r.invoice_number):''}${r.vendor?' from '+esc(r.vendor):''}.</strong> The boxes with a teal edge came from the invoice — check them against the PDF, add anything missing, then save. The invoice will be linked to the new account.`
    +(twin.length?`<br><strong>There is already an account called ${esc(twin[0].company_name)}${twin[0].type?' ('+esc(twin[0].type)+')':''}</strong> — make sure this is not a second copy.`:'')
    +(readFail?`<br>The supplier's address and contact details could not be read from the PDF (${esc(readFail)}), so only what was already on the invoice is filled in.`:(!sd?'<br>There is no PDF to read the address and contact details from, so only what was typed on the invoice is filled in.':(filled<=3?'<br>The invoice prints very little about the supplier, so most boxes are blank.':'')))
    +(vals['acf-notes']&&/Bank details/.test(vals['acf-notes'])?'<br>Their bank details are in <strong>Notes</strong> at the bottom.':'');
  n.style.display='';document.getElementById('account-modal').classList.add('over');
  acfAfterCreate=acc=>siAccCreated(id,acc);
  const b=document.querySelector('#account-modal .modal-body');if(b)b.scrollTop=0;
}
// The account exists now: link this invoice (kept straight away, with nothing else on the form saved) and any
// other unlinked invoice carrying exactly the same supplier name.
async function siAccCreated(id,acc){
  if(acc.type==='client'){toast('Account saved as a client, so it was not linked as this invoice\'s supplier','error');return;}
  const row=allInvoices.find(x=>x.id===id),name=siNorm(siEdit&&siEdit.row.id===id?siEdit.row.vendor:row&&row.vendor);
  const others=name?allInvoices.filter(x=>x.id!==id&&!x.supplier_account_id&&siNorm(x.vendor)===name):[],ids=[id].concat(others.map(x=>x.id));
  try{
    await sbReq('covase_invoices?id=in.('+ids.map(encodeURIComponent).join(',')+')',{method:'PATCH',body:{supplier_account_id:acc.id},prefer:'return=minimal'});
    allInvoices.forEach(x=>{if(ids.includes(x.id))x.supplier_account_id=acc.id;});
    if(siEdit&&siEdit.row.id===id){siReadForm();siEdit.row.supplier_account_id=acc.id;siShow();}
    renderSupplierInvoices();
    toast('Account created and linked'+(others.length?' — and to '+others.length+' other invoice'+(others.length===1?'':'s')+' from '+acc.company_name:''),'success');
  }catch(e){
    if(siEdit&&siEdit.row.id===id){siReadForm();siEdit.row.supplier_account_id=acc.id;siShow();}
    toast('Account created. The link will be kept when you save the invoice ('+billErr(e)+')','error');
  }
}
async function siNewBlank(){
  try{const row=(await sbReq('covase_invoices',{method:'POST',body:{id:siNewId(),status:'pending',source:'manual',received_at:new Date().toISOString(),is_short_hire:false,line_items:[]}}))[0];allInvoices.unshift(row);renderSupplierInvoices();siOpen(row.id);}
  catch(e){toast('Could not add — '+billErr(e),'error');}
}

// ── Checking one ──
lsInjectModal('si-modal',`
  <div class="modal-header"><div class="modal-title" id="si-title">Supplier invoice</div><button class="modal-close" onclick="siClose()">✕</button></div>
  <div class="bill-ed">
    <div class="bill-ed-form" id="si-form"></div>
    <div class="bill-ed-prev"><div class="bill-prev-bar"><span id="si-prev-note">The supplier's PDF</span><button class="btn btn-edit" id="si-prev-open" onclick="siOpenPdf()">Open full size</button></div><iframe id="si-prev" title="Supplier invoice PDF"></iframe></div>
  </div>
  <div class="modal-footer" id="si-foot"></div>`,true);
(function(){const m=document.querySelector('#si-modal .modal');if(m)m.classList.add('bill-modal');})();

async function siPdfUrl(r){
  if(r.document_id){
    const d=(await sbReq('covase_documents?id=eq.'+r.document_id+'&select=storage_path'))[0];if(!d)return null;
    const s=await fetch(`${getConfig().url}/storage/v1/object/sign/documents/${d.storage_path.split('/').map(encodeURIComponent).join('/')}`,{method:'POST',headers:docHeaders({'Content-Type':'application/json'}),body:JSON.stringify({expiresIn:1800})});
    if(!s.ok)return null;const j=await s.json();return {url:getConfig().url+'/storage/v1'+(j.signedURL||j.signedUrl),path:d.storage_path};
  }
  return r.pdf_url?{url:r.pdf_url,path:null}:null;
}
async function siOpen(id){
  await lsEnsureCrm();
  const r=allInvoices.find(x=>x.id===id);if(!r)return;
  siEdit={row:Object.assign({},r),lines:siLines(r).map(l=>Object.assign({_k:++_siKey},l)),pdf:null,rebill:false};
  siShow();document.getElementById('si-modal').classList.add('open');
  if(typeof smOnOpen==='function')smOnOpen(id); // the jobs it might be for load in the background, then the lines are offered a match
  const fr=document.getElementById('si-prev');fr.removeAttribute('src');
  try{const p=await siPdfUrl(r);if(siEdit&&siEdit.row.id===id){siEdit.pdf=p;if(p)fr.src=p.url+'#view=FitH';document.getElementById('si-prev-note').textContent=p?'The supplier\'s PDF':'No PDF with this one';document.getElementById('si-prev-open').style.display=p?'':'none';}}catch(e){}
}
function siClose(){
  document.getElementById('si-modal').classList.remove('open');siEdit=null;if(typeof smPickK!=='undefined')smPickK=null;
  renderSupplierInvoices();
  // Opened over Ready to bill (dropped there, or from a job's row): the jobs behind may have changed.
  if(typeof currentViewId!=='undefined'&&currentViewId==='hires-recharge'&&typeof loadBillRun==='function')loadBillRun();
}
// One of several invoices that arrived in one file: say so, and step to the others.
function siFromHtml(r){
  const ff=r.read_data&&r.read_data.from_file;if(!ff)return '';
  const sibs=allInvoices.filter(x=>x.read_data&&x.read_data.from_file&&x.read_data.from_file.batch===ff.batch).sort((a,b)=>a.read_data.from_file.part-b.read_data.from_file.part),n=sibs.findIndex(x=>x.id===r.id),prev=n>0?sibs[n-1]:null,next=n>=0&&n<sibs.length-1?sibs[n+1]:null;
  const todo=sibs.filter(x=>x.id!==r.id&&x.status==='pending').length,go=(x,l)=>`<button type="button" class="btn btn-edit" ${x?`onclick="siOpen('${esc(x.id)}')"`:'disabled'}>${l}</button>`;
  return `<div class="bill-banner si-from"><span>Invoice <strong>${ff.part} of ${ff.of}</strong> that arrived in one file, <strong>${esc(ff.name||'')}</strong> (page ${esc(ff.pages||'')}).${todo?' '+todo+' other'+(todo===1?' is':'s are')+' still to check.':''}</span>
    <span class="si-from-btns">${go(prev,'‹ Previous')}${go(next,'Next ›')}${ff.doc?`<button type="button" class="btn btn-edit" onclick="siOpenDoc('${esc(ff.doc)}')">Open the whole file</button>`:''}</span></div>`;
}
async function siOpenDoc(docId){
  const p=await siPdfUrl({document_id:docId}).catch(()=>null);
  if(p)window.open(p.url,'_blank');else toast('That file could not be opened','error');
}
function siOpenPdf(){if(siEdit&&siEdit.pdf)window.open(siEdit.pdf.url,'_blank');}
function siShow(){
  const r=siEdit.row,v=k=>esc(r[k]==null?'':r[k]),on=siRebills(r.id),notes=(r.read_data&&Array.isArray(r.read_data.notes)?r.read_data.notes:[]).filter(Boolean);
  document.getElementById('si-title').innerHTML=`Supplier invoice ${esc(r.invoice_number||'')} <span class="badge si-st-${r.status}">${SI_STATUS[r.status]||r.status}</span>`;
  const dup=r.invoice_number?allInvoices.find(x=>x.id!==r.id&&x.invoice_number&&String(x.invoice_number).trim().toLowerCase()===String(r.invoice_number).trim().toLowerCase()&&siNorm(x.vendor)===siNorm(r.vendor)):null;
  document.getElementById('si-form').innerHTML=`
    ${dup?`<div class="bill-banner void">This looks like a second copy of ${esc(r.vendor||'the same supplier')} invoice ${esc(r.invoice_number)} already logged ${fmtUK(String(dup.created_at).slice(0,10))}.</div>`:''}
    ${siFromHtml(r)}
    ${siPaidHtml(r)}
    <div id="si-next"></div>
    ${notes.length?`<div class="bill-banner"><strong>From the reader — please check:</strong><ul>${notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul></div>`:''}
    ${on.length?`<div class="bill-banner">Rebilled on ${on.map(i=>`<a href="#" onclick="event.preventDefault();siGoInvoice('${i.id}')">${esc(billNo(i))}${i.status==='draft'?' (draft)':''}</a> to ${esc(i.bill_to_name||'')}`).join(', ')}.</div>`:''}
    <div class="form-section-label">The supplier's invoice</div>
    <div class="form-row">
      <div class="form-field"><label>Supplier</label><textarea class="bill-grow" rows="1" id="sf-vendor" oninput="billLineGrow(this);siAccHint()" onkeydown="if(event.key==='Enter')event.preventDefault()">${v('vendor')}</textarea></div>
      <div class="form-field"><label>Supplier account (CRM)</label><select id="sf-account" onchange="siAccHint()">${lsOptions((allAccounts||[]).filter(a=>a.type!=='client').map(a=>[a.id,a.company_name]),r.supplier_account_id,'— not linked —')}</select><div class="si-acc-hint" id="si-acc-hint"></div></div>
    </div>
    <div class="form-row quad">
      <div class="form-field"><label>Their invoice no.</label><textarea class="bill-grow" rows="1" id="sf-number" oninput="billLineGrow(this)" onkeydown="if(event.key==='Enter')event.preventDefault()">${v('invoice_number')}</textarea></div>
      <div class="form-field"><label>Invoice date</label><input type="date" id="sf-date" value="${v('invoice_date')}"></div>
      <div class="form-field"><label>Due</label><input type="date" id="sf-due" value="${v('due_date')}"></div>
      <div class="form-field"><label>Our PO / ref</label><textarea class="bill-grow" rows="1" id="sf-po" oninput="billLineGrow(this)" onkeydown="if(event.key==='Enter')event.preventDefault()">${v('customer_po')}</textarea></div>
    </div>
    <div class="form-row quad">
      <div class="form-field"><label>Net</label><input id="sf-net" inputmode="decimal" value="${r.subtotal==null?'':Number(r.subtotal).toFixed(2)}"></div>
      <div class="form-field"><label>VAT</label><input id="sf-vat" inputmode="decimal" value="${r.vat_amount==null?'':Number(r.vat_amount).toFixed(2)}"></div>
      <div class="form-field"><label>Total</label><input id="sf-total" inputmode="decimal" value="${r.total==null?'':Number(r.total).toFixed(2)}"></div>
      <div class="form-field"><label>Terms</label><textarea class="bill-grow" rows="1" id="sf-terms" oninput="billLineGrow(this)" onkeydown="if(event.key==='Enter')event.preventDefault()">${v('payment_terms')}</textarea></div>
    </div>
    <div class="form-field"><label>What it is for</label><textarea class="bill-grow" rows="1" id="sf-desc" oninput="billLineGrow(this)" onkeydown="if(event.key==='Enter')event.preventDefault()">${v('description')}</textarea></div>
    <div class="form-section-label" style="display:flex;justify-content:space-between;align-items:center"><span>Lines</span><button class="btn btn-edit" onclick="siAddLine()">+ Add line</button></div>
    <div id="si-lines"></div>
    <div class="bill-totals" id="si-check"></div>
    <div id="si-match"></div>
    <div class="form-field"><label>Notes</label><textarea id="sf-notes" rows="2">${v('notes')}</textarea></div>
    <div id="si-rebill"></div>`;
  siRenderLines();siFoot();if(siEdit.rebill)siRebillShow();siAccHint();billGrowAll(document.getElementById('si-modal'));
}
function siRenderLines(){
  document.getElementById('si-lines').innerHTML=siEdit.lines.map(l=>`<div class="bill-line" data-k="${l._k}">
    <div class="bill-line-desc"><textarea rows="1" placeholder="Description" oninput="billLineGrow(this)">${esc(l.description||'')}</textarea>${l.registration||l.driver||l.period_from?`<div class="bill-line-tag">${esc([l.registration,l.driver,l.period_from?fmtUK(l.period_from)+(l.period_to?' – '+fmtUK(l.period_to):''):''].filter(Boolean).join(' · '))}</div>`:''}${typeof smLineHtml==='function'?smLineHtml(l):''}</div>
    <input class="bill-line-amt" inputmode="decimal" placeholder="0.00" value="${l.net==null||l.net===''?'':Number(l.net).toFixed(2)}" oninput="siCheck()">
    <select class="bill-line-vat" onchange="siCheck()"><option value="0"${l.vat_exempt?'':' selected'}>VAT 20%</option><option value="1"${l.vat_exempt?' selected':''}>No VAT</option></select>
    <span class="bill-line-btns"><button title="Remove line" onclick="siRemoveLine(${l._k})">✕</button></span></div>`).join('')||'<div class="bill-empty">No lines. Add them if you want to rebill line by line; otherwise the net total is used as one line.</div>';
  siCheck();billGrowAll(document.getElementById('si-modal'));
}
function siReadForm(){
  const r=siEdit.row,g=id=>document.getElementById(id).value.replace(/\s*\n\s*/g,' ').trim(),num=id=>{const s=g(id);return s===''?null:billR2(billNum(s));};
  Object.assign(r,{vendor:g('sf-vendor')||null,supplier_account_id:g('sf-account')||null,invoice_number:g('sf-number')||null,invoice_date:g('sf-date')||null,due_date:g('sf-due')||null,customer_po:g('sf-po')||null,subtotal:num('sf-net'),vat_amount:num('sf-vat'),total:num('sf-total'),payment_terms:g('sf-terms')||null,description:g('sf-desc')||null,notes:document.getElementById('sf-notes').value.trim()||null});
  document.querySelectorAll('#si-lines .bill-line').forEach(row=>{const l=siEdit.lines.find(x=>x._k==row.dataset.k);if(!l)return;l.description=row.querySelector('textarea').value;const a=row.querySelector('.bill-line-amt').value.trim();l.net=a===''?null:billR2(billNum(a));l.vat_exempt=row.querySelector('.bill-line-vat').value==='1';});
}
// Do the lines add up to the net? Shown, never "fixed".
function siCheck(){
  if(!siEdit)return;siReadForm();const sum=billR2(siEdit.lines.reduce((s,l)=>s+(Number(l.net)||0),0)),net=siEdit.row.subtotal,el=document.getElementById('si-check');
  if(typeof smRender==='function')smRender();
  siNextRender();
  if(!siEdit.lines.length){el.innerHTML='';return;}
  const ok=net==null||Math.abs(sum-net)<.011;
  el.innerHTML=`<span>Lines add up to <strong>${fmtMoney(sum)}</strong></span>${ok?'':`<span class="warn">Net on the invoice is ${fmtMoney(net)} — ${fmtMoney(Math.abs(sum-net))} ${sum>net?'over':'short'}</span>`}`;
  if(siEdit.rebill)siRebillCalc();
}
function siAddLine(){siReadForm();siEdit.lines.push({_k:++_siKey,id:'ln-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),description:'',net:null,vat_exempt:false});siRenderLines();}
function siRemoveLine(k){siReadForm();siEdit.lines=siEdit.lines.filter(l=>l._k!==k);siRenderLines();}
// What happens next, said once at the top of the window and offered as the main button at the bottom.
function siNextNow(){return siEdit&&typeof smNext==='function'?smNext(siEdit.row,siEdit.lines):null;}
function siNextRender(){
  const el=document.getElementById('si-next');if(!el||!siEdit)return;
  el.innerHTML=typeof smNextHtml==='function'?smNextHtml(siNextNow()):'';
  siFoot();
}
function siFoot(){
  const r=siEdit.row,busy=typeof smBusy!=='undefined'&&smBusy,B=(l,fn,c)=>`<button class="${c||'btn-secondary-modal'}" ${busy?'disabled':''} onclick="${fn}">${l}</button>`,P='btn-primary-modal',on=siRebills(r.id),n=siNextNow(),code=siEdit.rebill||!n?'':n.code;
  // One main button: the next step for this invoice. Everything else is secondary.
  let main='';
  if(code==='move')main=B(n.moves.length>1?'Create '+n.moves.length+' client invoices':'Create the client\'s invoice','smBillMoves()',P);
  else if(code==='hire')main=(n.hires.some(x=>x.xopen)?B('Bill the extra charges now','smBillExtras()'):'')+B('Open '+esc(smScreen()),'smGoBill(\'hire\')',P);
  else if(code==='hx')main=B(n.hires.filter(x=>x.xopen).length>1?'Create the clients\' invoices':'Create the client\'s invoice','smBillExtras()',P);
  else if(code==='extra')main=B('Bill the extra to the client','siRebillExtra()',P);
  else if(code==='rebill')main=B('Our own cost — nothing to bill','siNoRebill(true)')+B('Rebill to a client…','siRebillToggle()',P);
  else if(code==='draft')main=B('Open the draft invoice','smGoDraft()',P);
  const approve=r.status!=='approved'?B('Save and approve','siSave(\'approved\')',main||siEdit.rebill?'':P):'';
  document.getElementById('si-foot').innerHTML=`<span style="margin-right:auto;display:flex;gap:8px;flex-wrap:wrap">${on.length?'':B('Delete','siDelete()')}${r.document_id?B('Read the PDF again','siReread()'):''}${r.status!=='flagged'?B('Mark as a query','siSave(\'flagged\')'):''}</span>
    ${B('Save','siSave()',!main&&!approve&&!siEdit.rebill?P:'')}${approve}${main}`;
}
function siBody(){
  const r=siEdit.row;
  return {vendor:r.vendor,supplier_account_id:r.supplier_account_id,invoice_number:r.invoice_number,invoice_date:r.invoice_date,due_date:r.due_date,customer_po:r.customer_po,subtotal:r.subtotal,vat_amount:r.vat_amount,total:r.total,payment_terms:r.payment_terms,description:r.description,notes:r.notes,status:r.status,sub_category:r.sub_category||null,updated_at:new Date().toISOString(),
    line_items:siEdit.lines.filter(l=>String(l.description||'').trim()||l.net!=null).map(l=>{const o={id:l.id,description:l.description,net:l.net,vat_exempt:!!l.vat_exempt,registration:l.registration||null,driver:l.driver||null,period_from:l.period_from||null,period_to:l.period_to||null,quantity:l.quantity!=null?l.quantity:null,unit_price:l.unit_price!=null?l.unit_price:null,reference:l.reference||null,job_ref:l.job_ref||null};
      // Saving is the person's say-so: the "matched automatically" mark goes. null = looked at, not for a job.
      if(l.match&&l.match.id){o.match={kind:l.match.kind,id:l.match.id,part:l.match.part,ref:l.match.ref||''};if(l.match.supp)o.match.supp=l.match.supp;}else if(l.match===null)o.match=null;return o;})};
}
async function siSave(status,quiet){
  siReadForm();const r=siEdit.row;if(status)r.status=status;
  try{const row=(await sbReq('covase_invoices?id=eq.'+r.id,{method:'PATCH',body:siBody()}))[0];const n=allInvoices.findIndex(x=>x.id===r.id);if(row&&n>=0)allInvoices[n]=row;if(row)siEdit.row=Object.assign({},row);siEdit.lines.forEach(l=>{if(l.match)delete l.match.auto;});
    renderSupplierInvoices();if(typeof updateBadges==='function')updateBadges();if(!quiet){toast(status==='approved'?'Approved':status==='flagged'?'Marked as a query':'Saved','success');siShow();}return true;}
  catch(e){toast('Could not save — '+billErr(e),'error');return false;}
}
function siNoRebill(flag){siEdit.row.sub_category=flag?'no_rebill':null;siSave(flag&&siEdit.row.status==='pending'?'approved':null);}
async function siDelete(){
  if(!confirm('Delete this supplier invoice from the log? The PDF stays in the document store.'))return;
  try{if(typeof smBeforeDelete==='function')await smBeforeDelete(siEdit.row);
    await sbReq('covase_invoices?id=eq.'+siEdit.row.id,{method:'DELETE',prefer:'return=minimal'});allInvoices=allInvoices.filter(x=>x.id!==siEdit.row.id);siClose();renderSupplierInvoices();if(typeof updateBadges==='function')updateBadges();toast('Deleted','success');}
  catch(e){toast('Could not delete — '+billErr(e),'error');}
}
async function siReread(){
  if(!siEdit.pdf||!siEdit.pdf.path){toast('No stored PDF to read','error');return;}
  if(!confirm('Read the PDF again? What is typed here now will be replaced by what the reader finds.'))return;
  const id=siEdit.row.id;toast('Reading…');const ok=await siRead(siEdit.row,siEdit.pdf.path);await loadSupplierInvoices();if(ok)toast('Read again — check it','success');siOpen(id);
}
function siGoInvoice(id){siClose();billOpen(id);}

// ── Rebill with a markup ──
function siRebillToggle(){siEdit.rebill=!siEdit.rebill;siFoot();if(siEdit.rebill){siRebillShow();document.getElementById('si-rebill').scrollIntoView({behavior:'smooth',block:'nearest'});}else document.getElementById('si-rebill').innerHTML='';}
function siRebillExtra(){
  siReadForm();const n=siNextNow(),keep=new Set((n&&n.extra||[]).map(l=>l._k)),off={};
  siEdit.lines.forEach(l=>{if(!keep.has(l._k))off[l._k]=true;});
  siEdit.rb={account:typeof smClientOf==='function'?smClientOf(siEdit.lines):'',markup:'',unit:'pct',off};
  siEdit.rebill=true;siFoot();siRebillShow();document.getElementById('si-rebill').scrollIntoView({behavior:'smooth',block:'nearest'});
}
function siRebillLines(){
  siReadForm();const ls=siEdit.lines.filter(l=>l.net!=null&&l.net!==0);
  return ls.length?ls:[{_k:0,description:siEdit.row.description||('Recharge of '+(siEdit.row.vendor||'supplier')+' invoice '+(siEdit.row.invoice_number||'')),net:siEdit.row.subtotal||0,vat_exempt:!(Number(siEdit.row.vat_amount)>0)&&siEdit.row.vat_amount!=null}];
}
function siRebillShow(){
  if(!siEdit.rb){siReadForm();const off={};siEdit.lines.forEach(l=>{if(l.match&&l.match.id)off[l._k]=true;}); // matched lines are billed through their job
    siEdit.rb={account:typeof smClientOf==='function'?smClientOf(siEdit.lines):'',markup:'',unit:'pct',off};}
  const st=siEdit.rb;
  document.getElementById('si-rebill').innerHTML=`<div class="form-section-label">Rebill to a client</div>
    <div class="form-row trio">
      <div class="form-field"><label>Client</label><select id="rb-account" onchange="siEdit.rb.account=this.value;siRebillCalc()">${lsAccountOptions(['client'],st.account,'— choose —')}</select></div>
      <div class="form-field"><label>Markup</label><div style="display:flex;gap:6px"><input id="rb-markup" style="flex:0 0 96px;min-width:0" inputmode="decimal" placeholder="0 = at cost" value="${esc(st.markup)}" oninput="siEdit.rb.markup=this.value;siRebillCalc()"><select id="rb-unit" style="flex:1;min-width:0" onchange="siEdit.rb.unit=this.value;siRebillCalc()"><option value="pct"${st.unit==='pct'?' selected':''}>% on each line</option><option value="flat"${st.unit==='flat'?' selected':''}>£ in total, spread across the lines</option></select></div></div>
      <div class="form-field"><label>&nbsp;</label><button class="btn-primary-modal" onclick="siRebillCreate()">Create draft invoice</button></div>
    </div>
    <div id="rb-table"></div>`;
  siRebillCalc();
}
// Charge per line: cost + markup. A fixed amount is shared out in proportion to cost; the last ticked line takes the odd pence.
function siRebillCharges(){
  const st=siEdit.rb,ls=siRebillLines(),on=ls.filter(l=>!st.off[l._k]),m=billNum(st.markup),tot=on.reduce((s,l)=>s+(Number(l.net)||0),0);let left=billR2(m);
  return ls.map(l=>{const cost=billR2(l.net),ticked=!st.off[l._k];let charge=cost;
    if(ticked&&m){if(st.unit==='pct')charge=billR2(cost*(1+m/100));else{const isLast=on[on.length-1]===l,share=isLast?left:billR2(tot?m*cost/tot:0);left=billR2(left-share);charge=billR2(cost+share);}}
    return {l,cost,charge,ticked};});
}
function siRebillCalc(){
  const el=document.getElementById('rb-table');if(!el||!siEdit.rb)return;const rows=siRebillCharges(),on=rows.filter(r=>r.ticked),cost=on.reduce((s,r)=>s+r.cost,0),charge=on.reduce((s,r)=>s+r.charge,0);
  el.innerHTML=`<table class="bill-table br-table"><thead><tr><th></th><th>Line</th><th class="num">Supplier cost</th><th class="num">Client is charged</th><th>VAT</th></tr></thead><tbody>${rows.map(r=>`<tr class="${r.ticked?'':'off'}"><td><input type="checkbox" ${r.ticked?'checked':''} onchange="siEdit.rb.off[${r.l._k}]=!this.checked;siRebillCalc()"></td><td>${esc(r.l.description||'')}${r.l.match&&r.l.match.id?`<div class="sub">matched to ${esc(r.l.match.ref||'a job')} — normally billed through the job; tick only for a charge that came after the job was invoiced</div>`:''}</td><td class="num">${fmtMoney(r.cost)}</td><td class="num"><strong>${fmtMoney(r.charge)}</strong></td><td>${r.l.vat_exempt?'No VAT':'+ VAT'}</td></tr>`).join('')}
    <tr class="tot"><td></td><td>${on.length} line${on.length===1?'':'s'}</td><td class="num">${fmtMoney(cost)}</td><td class="num"><strong>${fmtMoney(charge)}</strong></td><td>${charge-cost?'margin '+fmtMoney(charge-cost):'at cost'}</td></tr></tbody></table>`;
}
async function siRebillCreate(){
  const st=siEdit.rb,acc=(allAccounts||[]).find(a=>a.id===st.account);if(!acc){toast('Choose the client first','error');return;}
  const rows=siRebillCharges().filter(r=>r.ticked);if(!rows.length){toast('Tick at least one line','error');return;}
  const already=siRebills(siEdit.row.id);
  if(already.length&&!confirm('This supplier invoice is already on '+already.map(billNo).join(', ')+'. Rebill it again?'))return;
  if(!(await siSave(siEdit.row.status!=='approved'?'approved':null,true)))return;
  try{
    const r=siEdit.row,id=await billCreateDraft(Object.assign(billAccountDefaults(acc),{title:(r.description||'Recharge')+(r.vendor?' ('+r.vendor+')':''),source:'rebill',source_ref:{purchase_invoice_id:r.id}}),
      rows.map(x=>({line_type:'rebill',purchase_invoice_id:r.id,description:x.l.description||r.description||'Recharge',amount:x.charge,cost_amount:x.cost,vat_code:x.l.vat_exempt?'outside':'standard',period_from:x.l.period_from||null,period_to:x.l.period_to||null,meta:Object.assign({reg:x.l.registration||'',driver:x.l.driver||'',supplier:r.vendor||'',supplier_invoice:r.invoice_number||''},x.l.match&&x.l.match.id?{job_ref:x.l.match.ref||'',job_kind:x.l.match.kind,job_id:x.l.match.id}:{})})));
    await loadBillingData();siClose();renderSupplierInvoices();toast('Draft invoice created — check the wording, then issue','success');billOpen(id);
  }catch(e){toast('Could not create the draft — '+billErr(e),'error');}
}

window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{'received':loadSupplierInvoices});
// A new one arrived (from a colleague, or the email reader): fetch again unless an upload is mid-way.
function siOnRealtime(){if(!siBusy)loadSupplierInvoices();}
// Prime the billing figures at start-up so the menu counts, dashboards and command centre have them.
loadSupplierInvoices().then(()=>{if(typeof billAfterChange==='function')billAfterChange();});
