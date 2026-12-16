// ─── BATCH PDF — a range of invoice numbers as one PDF ───
// Simon, 16 Dec 2026: "a user specific (me toggle it in their settings) option to
// create a single pdf from invoices out for a range of invoice numbers with some
// kind of memory so that when they do the next batch, they know where to start from".
//
// • Who: logins with covase_profiles.can_batch_pdf (a tick in Users, admins
//   included; phase-invoice-batch.sql) who can open the Invoices screen.
// • What: every numbered invoice and credit note in the range, in number order,
//   each drawn by billPdfBytes exactly as its own PDF, joined into one file.
//   Void ones are left out unless ticked; a reopened one (back in draft) and a
//   number nobody used are left out and named.
// • Memory: shared, covase_config 'invoice_batch_pdf'
//   {next, last:{from,to,count,by,at}, history:[≤10]}. `next` only ever moves
//   forward and `last` is the batch that reached furthest, so printing an old
//   range again does not lose the place (it is only added to the history).

const IB_KEY='invoice_batch_pdf',IB_MAX=250;
let ibMem={},ibBusy=false;

function ibCan(){const me=window.covaseMe;return !!(me&&me.can_batch_pdf&&me.role!=='client'&&(typeof covaseCanSee!=='function'||covaseCanSee('outgoing')));}
// Called by renderBilling: the button only exists for logins with the switch on.
function ibBtn(){const b=document.getElementById('bill-batch-btn');if(b)b.style.display=ibCan()?'':'none';}
function ibNumbered(){return (allSalesInvoices||[]).filter(i=>i.invoice_number).sort((a,b)=>a.invoice_number-b.invoice_number);}
function ibWhen(iso){if(!iso)return '';const d=new Date(iso);if(isNaN(d))return '';return d.toLocaleDateString('en-GB',{timeZone:'Europe/London'})+' at '+d.toLocaleTimeString('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit'});}
function ibList(a){return a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];}
function ibClean(v){const m=v&&typeof v==='object'&&!Array.isArray(v)?v:{};return {next:parseInt(m.next,10)||null,last:m.last&&typeof m.last==='object'?m.last:null,history:Array.isArray(m.history)?m.history:[]};}
async function ibMemLoad(){try{const r=await sbReq('covase_config?key=eq.'+IB_KEY+'&select=value');ibMem=ibClean(r[0]&&r[0].value);}catch(e){ibMem=ibClean(null);}return ibMem;}

// What a range holds. Nothing is fetched: the Invoices screen already has every invoice.
function ibPlan(from,to,withVoid){
  const all=ibNumbered(),byNo={};all.forEach(i=>{byNo[i.invoice_number]=i;});
  const take=[],voids=[],drafts=[],unused=[];
  for(let n=from;n<=to;n++){
    const i=byNo[n];
    if(!i)unused.push(n);
    else if(i.status==='draft')drafts.push(n);
    else if(i.status==='void'&&!withVoid)voids.push(n);
    else take.push(i);
  }
  return {take,voids,drafts,unused};
}

lsInjectModal('ib-modal',`
  <div class="modal-header"><div class="modal-title">Batch PDF</div><button class="modal-close" onclick="ibClose()">✕</button></div>
  <div class="modal-body">
    <div class="notes-box" id="ib-last"></div>
    <div class="form-row">
      <div class="form-field"><label>From invoice number</label><input id="ib-from" inputmode="numeric" oninput="ibPreview()"></div>
      <div class="form-field"><label>To invoice number</label><input id="ib-to" inputmode="numeric" oninput="ibPreview()"></div>
    </div>
    <label class="usr-switch"><input type="checkbox" id="ib-void" onchange="ibPreview()"> Include void invoices</label>
    <div class="ib-sum" id="ib-sum"></div>
    <div class="ib-rows" id="ib-rows"></div>
    <div class="bill-hint" id="ib-hist"></div>
  </div>
  <div class="modal-footer"><span class="ib-prog" id="ib-prog"></span><button class="btn-secondary-modal" onclick="ibClose()">Close</button><button class="btn-secondary-modal" id="ib-tab" onclick="ibMake(true)">Open in a new tab</button><button class="btn-primary-modal" id="ib-go" onclick="ibMake(false)">Download PDF</button></div>`);

function ibClose(){if(ibBusy)return;document.getElementById('ib-modal').classList.remove('open');}
async function ibOpen(){
  if(!ibCan()){toast('Batch PDF is not switched on for your login — an admin can tick it in Users','error');return;}
  if(!billLoaded){try{await loadBillingData();}catch(e){toast('Could not load invoices — '+e.message,'error');return;}}
  await ibMemLoad();
  const all=ibNumbered(),lo=all.length?all[0].invoice_number:null,hi=all.length?all[all.length-1].invoice_number:null,L=ibMem.last;
  const start=ibMem.next||lo;
  document.getElementById('ib-last').innerHTML=!all.length?'No invoice has a number yet, so there is nothing to put in a batch.'
    :L?`Last batch: <strong>${esc(L.from)} to ${esc(L.to)}</strong> (${esc(L.count)} invoice${L.count===1?'':'s'})${L.by?', made by '+esc(L.by):''}${L.at?' on '+esc(ibWhen(L.at)):''}.<br>${start>hi?`Nothing has been issued since, so there is nothing new to batch. The next batch will start at <strong>${start}</strong>.`:`This batch starts at <strong>${start}</strong>, where that one stopped.`}`
    :`No batch has been made yet, so this one starts at the first invoice in the system, <strong>${lo}</strong>. Change the numbers to suit; the system remembers where each batch stops.`;
  document.getElementById('ib-from').value=start||'';document.getElementById('ib-to').value=hi&&start&&start<=hi?hi:(start||'');
  document.getElementById('ib-void').checked=false;
  const H=ibMem.history.filter(h=>!(L&&h.at===L.at&&h.from===L.from&&h.to===L.to)).slice(0,5);
  document.getElementById('ib-hist').innerHTML=H.length?'Earlier batches: '+H.map(h=>esc(h.from)+' to '+esc(h.to)+(h.by?' ('+esc(h.by)+(h.at?', '+esc(fmtUK(String(h.at).slice(0,10))):'')+')':'')).join(' · '):'';
  document.getElementById('ib-prog').textContent='';
  ibPreview();
  document.getElementById('ib-modal').classList.add('open');
}
function ibRange(){
  const f=parseInt(document.getElementById('ib-from').value,10),t=parseInt(document.getElementById('ib-to').value,10);
  if(!(f>0)||!(t>0))return {err:'Type the first and last invoice number.'};
  if(t<f)return {err:'The last number is lower than the first.'};
  if(t-f+1>IB_MAX)return {err:'That is more than '+IB_MAX+' numbers. Make it in smaller batches.'};
  return {from:f,to:t};
}
function ibPreview(){
  const sum=document.getElementById('ib-sum'),rows=document.getElementById('ib-rows'),r=ibRange(),set=on=>{['ib-go','ib-tab'].forEach(id=>{document.getElementById(id).disabled=!on||ibBusy;});};
  if(r.err){sum.innerHTML=`<span class="ib-warn">${esc(r.err)}</span>`;rows.innerHTML='';set(false);return null;}
  const p=ibPlan(r.from,r.to,document.getElementById('ib-void').checked),n=p.take.length,out=[];
  if(p.voids.length)out.push(ibList(p.voids)+(p.voids.length===1?' is void':' are void'));
  if(p.drafts.length)out.push(ibList(p.drafts)+(p.drafts.length===1?' has':' have')+' been reopened and '+(p.drafts.length===1?'is':'are')+' back in draft');
  if(p.unused.length)out.push(p.unused.length>12?p.unused.length+' numbers in the range are not in the system':ibList(p.unused)+(p.unused.length===1?' is':' are')+' not in the system');
  const L=ibMem.last,again=ibMem.next&&r.from<ibMem.next?`Numbers up to ${ibMem.next-1} have been in a batch before.`:'';
  sum.innerHTML=(n?`<strong>${n} invoice${n===1?'':'s'}</strong> will go into one PDF, in number order.`:'<span class="ib-warn">There is nothing in that range to put in a PDF.</span>')
    +(out.length?`<div class="ib-out">Left out: ${esc(out.join('; '))}.</div>`:'')+(again?`<div class="ib-out">${esc(again)}</div>`:'');
  rows.innerHTML=n?`<table class="bill-table ib-table"><thead><tr><th>No.</th><th>Date</th><th>Invoice to</th><th>Description</th><th class="num">Total</th></tr></thead><tbody>${p.take.map(i=>`<tr class="${i.status==='void'?'void':''}"><td class="no">${esc(billNo(i))}</td><td>${i.invoice_date?fmtUK(i.invoice_date):''}</td><td>${esc(i.bill_to_name||'')}</td><td>${esc(i.title||'')}${i.status==='void'?' <span class="badge badge-sm">Void</span>':''}</td><td class="num">${fmtMoney((i.kind==='credit'?-1:1)*i.total)}</td></tr>`).join('')}</tbody></table>`:'';
  set(n>0);
  return Object.assign(r,p);
}

// Lines of many invoices in a few calls, grouped by invoice, in each invoice's own order.
async function ibLines(ids){
  const by={};
  for(let k=0;k<ids.length;k+=40){
    const part=ids.slice(k,k+40);
    const got=await sbReq('covase_sales_invoice_lines?invoice_id=in.('+part.map(encodeURIComponent).join(',')+')&select=*&order=position.asc,created_at.asc&limit=20000');
    (got||[]).forEach(l=>{(by[l.invoice_id]=by[l.invoice_id]||[]).push(l);});
  }
  return by;
}
async function ibMake(tab){
  if(ibBusy)return;
  const p=ibPreview();if(!p||!p.take.length)return;
  const prog=document.getElementById('ib-prog'),w=tab?window.open('','_blank'):null;
  ibBusy=true;ibPreview();
  try{
    prog.textContent='Reading the invoices…';
    const lines=await ibLines(p.take.map(i=>i.id));
    await billPdfLibs();
    const out=await PDFLib.PDFDocument.create();
    for(let k=0;k<p.take.length;k++){
      prog.textContent='Making '+(k+1)+' of '+p.take.length+'…';
      const inv=Object.assign({},p.take[k]);
      if(inv.credit_of){const o=billInv(inv.credit_of);if(o)inv.credit_ref=billNo(o);}
      const one=await PDFLib.PDFDocument.load(await billPdfBytes(inv,lines[inv.id]||[]));
      (await out.copyPages(one,one.getPageIndices())).forEach(pg=>out.addPage(pg));
    }
    const first=p.take[0].invoice_number,last=p.take[p.take.length-1].invoice_number,name=fnBatch(first,last);
    out.setTitle('Covase invoices '+first+(last!==first?' to '+last:''));out.setAuthor(BILL_CO.name);out.setCreator('ORBIS by Covase');
    const bytes=await out.save();
    if(w){const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));w.location=url;setTimeout(()=>URL.revokeObjectURL(url),120000);}
    else billDownload(bytes,name+'.pdf','application/pdf');
    prog.textContent='';
    let kept=true;
    try{await ibRemember(p.from,p.to,p.take.length);}catch(e){kept=false;}
    toast(p.take.length+' invoice'+(p.take.length===1?'':'s')+' in one PDF'+(kept?' — the next batch will start at '+ibMem.next:' — but the place could not be remembered; note that this batch stopped at '+p.to),kept?'success':'error');
    ibBusy=false;document.getElementById('ib-modal').classList.remove('open');
  }catch(e){
    if(w)try{w.close();}catch(_){}
    prog.textContent='';toast('Could not make the batch PDF — '+(typeof billErr==='function'?billErr(e):e.message),'error');
  }finally{ibBusy=false;if(document.getElementById('ib-modal').classList.contains('open'))ibPreview();}
}
// Re-read first, so two people batching on the same day do not lose each other's place.
async function ibRemember(from,to,count){
  await ibMemLoad();
  const rec={from,to,count,by:billMe(),at:new Date().toISOString()};
  // `last` is the batch that reached furthest: printing an old range again goes in the history only.
  const ahead=!ibMem.last||to+1>=(ibMem.next||0);
  const value={next:Math.max(ibMem.next||0,to+1),last:ahead?rec:ibMem.last,history:[rec].concat(ibMem.history).slice(0,10)};
  await sbReq('covase_config',{method:'POST',body:{key:IB_KEY,value,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
  ibMem=value;
}
