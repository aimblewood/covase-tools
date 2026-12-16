// ── File names, the Covase way (Simon, 11 Dec 2026) ──
// Every file the system makes is named as the business has always named them by
// hand: client, then what it is, and the number last — all lower case, apart
// from registrations. Examples from the Invoices folder:
//   woodland trust hire cars invoice 9169
//   andreas stihl andrew acheson hire car invoice 9171
//   woodland trust BF23HFH - movement invoice 9172
//   blesma september 2026 management fee invoice 9134
//   woodland trust short hire summary 10 12 2026 9169
//   kendra energy solutions felix booker ford kuga purchase order 14004
// The client's part comes from the account: "Name used in file names" on the
// account form (covase_accounts.billing.file_name), else the company name
// without a leading "The" or a trailing Ltd / Limited / plc / LLP.

const FN_REG=/^[a-z]{2}\d{2}[a-z]{3}$/;
// Lower case, registrations in capitals, nothing a file name can't hold.
function fnClean(s){
  return String(s==null?'':s).replace(/[–—]/g,'-').replace(/[\\/:*?"<>|\r\n\t]+/g,' ').toLowerCase()
    .split(/\s+/).filter(Boolean).map(w=>{const m=w.match(/^([^a-z0-9]*)([a-z0-9]+)([^a-z0-9]*)$/);return m&&FN_REG.test(m[2])?m[1]+m[2].toUpperCase()+m[3]:w;})
    .join(' ').replace(/^[\s.\-]+|[\s.\-]+$/g,'');
}
function fnDefaultClient(name){
  return fnClean(String(name||'').replace(/^\s*the\s+/i,'').replace(/[\s,]+(ltd|limited|plc|llp)\.?\s*$/i,''));
}
// acc = an account row, an account id, or a plain name.
function fnClient(acc,fallbackName){
  if(typeof acc==='string'&&acc){const a=(typeof allAccounts!=='undefined'&&allAccounts||[]).find(x=>x.id===acc);if(a)acc=a;else{fallbackName=fallbackName||acc;acc=null;}}
  if(acc&&typeof acc==='object'){const f=acc.billing&&acc.billing.file_name;if(f&&String(f).trim())return fnClean(f);return fnDefaultClient(acc.company_name||fallbackName);}
  // No account: a client known only by name still gets its account's file name when exactly one account has that name.
  const n=String(fallbackName||'').trim().toLowerCase();
  if(n){const hits=(typeof allAccounts!=='undefined'&&allAccounts||[]).filter(a=>String(a.company_name||'').trim().toLowerCase()===n);if(hits.length===1)return fnClient(hits[0]);}
  return fnDefaultClient(fallbackName);
}
// Today (or an ISO date) as "11 12 2026".
function fnDate(iso){
  const d=iso?String(iso).slice(0,10):new Date().toLocaleDateString('en-CA',{timeZone:'Europe/London'});
  const m=d.match(/^(\d{4})-(\d{2})-(\d{2})/);return m?m[3]+' '+m[2]+' '+m[1]:d;
}
function fnJoin(){return fnClean(Array.prototype.slice.call(arguments).filter(x=>x!=null&&String(x).trim()!=='').join(' '));}
function fnPerson(contactId){
  const c=(typeof allContacts!=='undefined'&&allContacts||[]).find(x=>x.id===contactId);
  return c?[c.first_name,c.last_name].filter(Boolean).join(' '):'';
}
// "QT 2005" / "PO 14004" / 9169 → the bare number.
function fnNum(ref){return String(ref==null?'':ref).replace(/^\s*(qt|po|cr)\s*/i,'').trim();}
function fnUniq(a){const seen={},out=[];a.forEach(v=>{const s=String(v||'').trim();if(!s)return;const k=s.toLowerCase().replace(/\s+/g,'');if(!seen[k]){seen[k]=1;out.push(s);}});return out;}

// The middle of an invoice's name: what it is for.
function fnInvoiceItem(inv,lines,client){
  const ct=typeof billCT==='function'?billCT(inv):'',r=(inv&&inv.source_ref)||{},L=lines||[];
  const meta=k=>fnUniq(L.map(l=>l.meta&&l.meta[k]));
  if(ct==='Short hire'||(!ct&&L.some(l=>l.hire_id))){
    const hires=fnUniq(L.map(l=>l.hire_id)),drivers=meta('driver');
    if(hires.length===1&&drivers.length===1)return drivers[0]+' hire car';
    return 'hire cars';
  }
  if(ct==='Vehicle movement'||(!ct&&L.some(l=>l.movement_id))){
    const regs=meta('reg').map(x=>x.replace(/\s+/g,'').toUpperCase());
    if(regs.length&&regs.length<=2)return regs.join(' ')+' - movement';
    return fnUniq(L.map(l=>l.movement_id)).length>1?'movements':'movement';
  }
  if(ct==='Management fees'){const mon=typeof billMonthName==='function'?billMonthName(r.mf_month):'';return (mon?mon+' ':'')+'management fee';}
  if(ct==='Set-up fee'){const su=Array.isArray(r.su_items)&&r.su_items.length?r.su_items:[{driver:r.su_driver,vehicle:r.su_vehicle}];
    return su.length>1?'set up fees':[su[0].driver,su[0].vehicle,'set up fee'].filter(Boolean).join(' ');}
  if(ct==='Licence checks')return 'licence checks';
  // Anything else: the invoice's own description, without the client's name or a stray "invoice" in it.
  let t=fnClean(inv&&inv.title);
  [client,fnDefaultClient(inv&&inv.bill_to_name),fnClean(inv&&inv.bill_to_name)].filter(Boolean).forEach(c=>{if(t.indexOf(c)===0)t=t.slice(c.length).trim();});
  t=t.replace(/\b(invoice|credit note)\b/g,' ').replace(/\s+/g,' ').replace(/^[\s.\-]+|[\s.\-]+$/g,'');
  if(ct==='Finance commission'&&!/commission/.test(t))t=(t?t+' ':'')+'commission';
  return t||fnClean(ct==='Sundry item'?'':ct);
}
// "woodland trust hire cars invoice 9169" (no extension). Before issue the number reads "draft".
function fnInvoice(inv,lines){
  const acc=(typeof allAccounts!=='undefined'&&allAccounts||[]).find(a=>a.id===(inv&&inv.account_id));
  const client=fnClient(acc||null,inv&&(inv.bill_to_name||inv.customer));
  return fnJoin(client,fnInvoiceItem(inv,lines,client),inv&&inv.kind==='credit'?'credit note':'invoice',inv&&inv.invoice_number?inv.invoice_number:'draft');
}
// "woodland trust short hire summary 10 12 2026 9169"
function fnSummary(inv){
  const acc=(typeof allAccounts!=='undefined'&&allAccounts||[]).find(a=>a.id===(inv&&inv.account_id));
  return fnJoin(fnClient(acc||null,inv&&(inv.bill_to_name||inv.customer)),'short hire summary',fnDate(inv&&inv.invoice_date),inv&&inv.invoice_number?inv.invoice_number:'draft');
}
// Lease paperwork: "kendra energy solutions felix booker ford kuga purchase order 14004" / "… quote 2005".
function fnLeaseDoc(accountId,driverContactId,make,model,what,ref){
  return fnJoin(accountId?fnClient(accountId):'',fnPerson(driverContactId),make,model,what,fnNum(ref));
}
// Reports and lists: "fines report 11 12 2026", "woodland trust choice list 11 12 2026".
function fnReport(what,client){return fnJoin(client||'',what,fnDate());}

// Several invoices in one PDF: "covase invoices 9181 to 9192" (one invoice: "covase invoice 9181").
function fnBatch(from,to){return String(from)===String(to)?fnJoin('covase invoice',from):fnJoin('covase invoices',from,'to',to);}

// ── The box on the account form ──
// Drawn by acfBillingRender (25-billing.js) for a saved client account; kept as soon as it is changed.
function fnAccBoxHtml(acc){
  const cur=(acc.billing&&acc.billing.file_name)||'',def=fnDefaultClient(acc.company_name);
  return `<div class="form-field"><label>Name used in file names</label><input id="acf-file-name" value="${esc(cur)}" placeholder="${esc(def)}" maxlength="60" onchange="fnAccBoxSave('${esc(acc.id)}',this)"><div class="bill-hint" id="acf-file-name-hint">${fnAccBoxHint(acc)}</div></div>`;
}
function fnAccBoxHint(acc){return 'How this client is written at the start of every file the system makes, e.g. <strong>'+esc(fnJoin(fnClient(acc),'hire cars invoice 9169'))+'</strong>. Leave empty to use the company name.';}
async function fnAccBoxSave(accId,el){
  const v=fnClean(el.value);el.value=v;
  try{
    await billAccPatch(accId,b=>{if(v)b.file_name=v;else delete b.file_name;});
    const acc=(allAccounts||[]).find(a=>a.id===accId),h=document.getElementById('acf-file-name-hint');if(acc&&h)h.innerHTML=fnAccBoxHint(acc);
    toast(v?'File names for this client will start "'+v+'"':'File names will use the company name','success');
  }catch(e){toast('Could not keep the file name — '+e.message,'error');}
}
