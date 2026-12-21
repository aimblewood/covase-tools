// ─── BANK STATEMENT — which invoices has the bank been paid for? ───
// Simon, 21 Dec 2026: "can we hook our bank account up so we can start some basic
// tasks? I'm thinking of having the system check whether or not invoices have been
// paid". First step, chosen by him the same day: no live link yet — he downloads
// the transactions from Lloyds Online for Business (CSV) and drops the file here.
//
// • Read in the browser only. The file is never uploaded or stored. Money IN is
//   shown. Money OUT (step 2, Simon's "go" 21 Dec 2026) is only ever shown when it
//   pays, or is plainly from, a supplier with an invoice in Invoices In — wages
//   and everything else are dropped as the file is matched and never drawn.
// • Each payment in is compared with the invoices still awaiting payment.
//   Unique match or refuse: a payment is only ticked when exactly one answer fits
//   (the invoice number is in the bank's wording and the amount agrees, or we know
//   whose payment it is and the amount fits exactly one set of their invoices).
//   Anything else is left for a person to pick.
// • Nothing is marked as paid without the button. Marking writes what Mark as
//   paid writes (status, paid_at = the bank's date, paid_note) plus
//   external_refs.bank {key,date,amount,description,by,at}, so the same statement
//   line is recognised if the file is dropped again.
// • Memory: covase_config 'bank_payers' {<payer as the bank prints it>: account id},
//   learnt each time a payment is confirmed against a client's invoice (the bank
//   prints 'KE EN SO LTD SW KENDRA' for Kendra Energy Solutions).
// • Money out → supplier invoices (covase_invoices). Same unique-match-or-refuse
//   rule (bkMatchOut). Paid is kept on the supplier invoice as read_data.paid
//   {key,date,amount (pence),description,by,at} — no SQL — and the payee is learnt
//   in covase_config 'bank_payees' {<payee as the bank prints it>: supplier key}.
//   A card payment or Direct Debit whose amount fits exactly one invoice is only
//   suggested; a bank transfer to a name Orbis does not know is never shown.
// • GoCardless payouts are recognised and left alone: Direct Debit invoices are
//   marked as paid by the GoCardless check itself.

const BK_KEY='bank_payers',BK_NOISE=['LTD','LIMITED','LIMI','LIMIT','PLC','LLP','THE','AND','CO','UK','SERVICES','SERVICE','GROUP'];
const BKO_KEY='bank_payees';
let bkRows=[],bkPayers={},bkInfo=null,bkBusy=false,bkOut=[],bkPayees={},bkOutAll=[];

function bkSee(k){const me=window.covaseMe;return !!(me&&me.role!=='client'&&(typeof covaseCanSee!=='function'||covaseCanSee(k)));}
function bkCanIn(){return bkSee('outgoing');}
function bkCanOut(){return bkSee('received');}
function bkCan(){return bkCanIn()||bkCanOut();}
function bkP(v){const n=parseFloat(String(v==null?'':v).replace(/[£,\s]/g,''));return isNaN(n)?0:Math.round(n*100);}
function bkMoney(p){return fmtMoney(p/100);}
function bkNorm(s){return String(s||'').toUpperCase().replace(/[^A-Z0-9 ]/g,' ').replace(/\s+/g,' ').trim();}

// One line of CSV → cells (quotes understood).
function bkCells(line){const out=[];let cur='',q=false;for(let i=0;i<line.length;i++){const c=line[i];if(q){if(c==='"'){if(line[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=c;}else if(c==='"')q=true;else if(c===','){out.push(cur);cur='';}else cur+=c;}out.push(cur);return out.map(s=>s.trim());}
function bkDate(s){let m=String(s||'').match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');m=String(s||'').match(/^(\d{4})-(\d{2})-(\d{2})/);return m?m[1]+'-'+m[2]+'-'+m[3]:'';}
// The payer as the bank prints it: the words before the first reference number.
function bkPayer(desc){const w=bkNorm(desc).split(' '),out=[];for(const t of w){if(/\d/.test(t))break;out.push(t);}return out.join(' ');}
function bkIsGc(desc){const d=bkNorm(desc);return /^GC C\d /.test(d)||d.indexOf('GOCARDLESS')>=0;}

// The file → {rows (money in only), account, from, to, out} or {error}.
function bkParse(text){
  const lines=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
  if(lines.length<2)return {error:'That file has no transactions in it.'};
  const head=bkCells(lines[0]).map(h=>h.toLowerCase()),col=re=>head.findIndex(h=>re.test(h));
  const cD=col(/date/),cDesc=col(/description|narrative|details/),cCr=col(/credit|paid in|money in/),cDb=col(/debit|paid out|money out/),cAmt=col(/^amount$/),cAcc=col(/account number/),cTy=col(/type/);
  if(cD<0||cDesc<0||(cCr<0&&cAmt<0))return {error:'That does not look like a bank download. It needs a heading row with a date, a description and a credit amount, as Lloyds Online for Business exports it (CSV).'};
  const rows=[],outs=[];let out=0,acc='',from='',to='';
  lines.slice(1).forEach(l=>{
    const c=bkCells(l),date=bkDate(c[cD]);if(!date)return;
    if(cAcc>=0&&c[cAcc])acc=c[cAcc].replace(/\D/g,'');
    if(!from||date<from)from=date;if(!to||date>to)to=date;
    let p=cCr>=0?bkP(c[cCr]):0;if(cCr<0){const a=bkP(c[cAmt]);p=a>0?a:0;}
    const desc=String(c[cDesc]||'').replace(/\s+/g,' ').trim(),type=cTy>=0?String(c[cTy]||'').toUpperCase():'';
    if(p<=0){
      out++;let d=cDb>=0?bkP(c[cDb]):0;if(cDb<0&&cAmt>=0){const a=bkP(c[cAmt]);d=a<0?-a:0;}
      if(d>0){const fx=desc.match(/(\d[\d,]*\.\d{2})\s+VISAXR/i);outs.push({date,type,desc,amount:d,payer:bkPayer(desc),foreign:fx?bkP(fx[1]):0});}
      return;
    }
    rows.push({date,type,desc,amount:p,payer:bkPayer(desc)});
  });
  // Two identical lines on one day are two payments: number them so each has its own key.
  const seen={};rows.forEach(r=>{const k=r.date+'|'+r.amount+'|'+bkNorm(r.desc);seen[k]=(seen[k]||0)+1;r.key=k+(seen[k]>1?'|'+seen[k]:'');});
  const seenO={};outs.forEach(r=>{const k='out|'+r.date+'|'+r.amount+'|'+bkNorm(r.desc);seenO[k]=(seenO[k]||0)+1;r.key=k+(seenO[k]>1?'|'+seenO[k]:'');});
  const byDate=(a,b)=>a.date<b.date?-1:a.date>b.date?1:0;
  rows.sort(byDate);outs.sort(byDate);
  return {rows,outs,account:acc,from,to,out};
}

function bkWords(s){return bkNorm(s).split(' ').filter(w=>w.length>=4&&!/\d/.test(w)&&!BK_NOISE.includes(w));}
// Whose payment is it? A payer we have been told about, else the one account whose name shares most words. Unique or nobody.
function bkWho(payer,accounts,payers){
  if(!payer)return null;
  if(payers[payer]&&accounts.some(a=>a.id===payers[payer]))return {id:payers[payer],how:'known'};
  const pw=bkWords(payer);if(!pw.length)return null;
  let best=0,ids=[];
  accounts.forEach(a=>{const aw=bkWords(a.name);const n=pw.filter(p=>aw.some(w=>w===p||(p.length>=5&&w.startsWith(p))||(w.length>=5&&p.startsWith(w)))).length;if(!n)return;if(n>best){best=n;ids=[a.id];}else if(n===best&&!ids.includes(a.id))ids.push(a.id);});
  return ids.length===1?{id:ids[0],how:'name'}:null;
}
// Every set of these invoices that adds up to the amount (stops at two: one is an answer, two is a refusal).
function bkSets(list,amount){
  const found=[];if(list.length>16)list=list.slice(0,16);
  (function go(i,left,pick){if(found.length>1)return;if(left===0&&pick.length){found.push(pick.slice());return;}if(i>=list.length||left<0)return;pick.push(list[i]);go(i+1,left-list[i].p,pick);pick.pop();go(i+1,left,pick);})(0,amount,[]);
  return found;
}

// rows × invoices awaiting payment → each row gets state + invs + why. Pure: nothing is read or saved here.
//  state: sure (ticked) | check (suggested, not ticked) | pick (several fit) | none | gc | done
function bkMatch(rows,invoices,accounts,payers){
  const owed=invoices.filter(i=>(i.status==='issued'||i.status==='sent')&&i.kind!=='credit'&&i.invoice_number&&Number(i.total)>0&&!(i.external_refs&&i.external_refs.gocardless&&i.external_refs.gocardless.payment_id)).map(i=>({i,p:bkP(i.total)})).sort((a,b)=>a.i.invoice_number-b.i.invoice_number);
  const usedKey={};invoices.forEach(i=>{const b=i.external_refs&&i.external_refs.bank;if(b&&b.key)(usedKey[b.key]=usedKey[b.key]||[]).push(i);});
  const taken={};
  const accName=id=>{const a=accounts.find(x=>x.id===id);return a?a.name:'';};
  rows.forEach(r=>{
    r.invs=[];r.why='';r.options=[];r.acc=null;r.accHow='';
    if(usedKey[r.key]){r.state='done';r.invs=usedKey[r.key];return;}
    if(bkIsGc(r.desc)){r.state='gc';return;}
    // An invoice raised after the money arrived cannot be what it paid.
    const free=owed.filter(o=>!taken[o.i.id]&&(!o.i.invoice_date||String(o.i.invoice_date).slice(0,10)<=r.date));
    const who=bkWho(r.payer,accounts,payers);if(who){r.acc=who.id;r.accHow=who.how;r.accName=accName(who.id);}
    const mine=who?free.filter(o=>o.i.account_id===who.id):[];
    const toks=bkNorm(r.desc).split(' ').filter(t=>/^\d{4,6}$/.test(t)).map(Number);
    const named=free.filter(o=>toks.includes(o.i.invoice_number)&&(!who||o.i.account_id===who.id));
    const take=(state,list,why)=>{r.state=state;r.invs=list.map(o=>o.i);r.why=why;if(state==='sure')list.forEach(o=>{taken[o.i.id]=1;});};
    if(named.length&&named.reduce((s,o)=>s+o.p,0)===r.amount)return take('sure',named,named.length>1?'The bank\'s wording names these invoices and the amount is their total':'The bank\'s wording names the invoice and the amount agrees');
    if(who){
      const sets=bkSets(mine,r.amount);
      if(sets.length===1)return take('sure',sets[0],sets[0].length>1?'From '+r.accName+', and the amount is the total of these invoices':'From '+r.accName+', and the amount is this invoice exactly');
      if(sets.length>1){r.state='pick';r.why='From '+r.accName+', but more than one set of their invoices adds up to this amount';r.options=mine.map(o=>o.i);return;}
    }
    if(named.length)return take('check',named,'The bank\'s wording names invoice '+named.map(o=>o.i.invoice_number).join(', ')+', but the amount is not its total');
    if(!who){const same=free.filter(o=>o.p===r.amount);if(same.length===1)return take('check',same,'Only this invoice is for exactly this amount, but the payer\'s name is not one Orbis knows');}
    r.state='none';r.why=who?(mine.length?'From '+r.accName+', but the amount fits none of their invoices awaiting payment':'From '+r.accName+', who has no invoice awaiting payment on Orbis'):'';
  });
  return rows;
}

// ── money out → supplier invoices ──
function bkNum(s){return String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');}
function bkDay(iso,n){const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
// Whose payment is it? A payee we have been told about, else the one supplier whose name fits best
// (shared words, and the first word counts double: 'DMC / XPERIENCE' is DMC Software Solutions). Unique or nobody.
function bkWhoOut(payee,sups,payees){
  if(!payee)return null;
  if(payees[payee]&&sups.some(s=>s.id===payees[payee]))return {id:payees[payee],how:'known'};
  const toks=n=>bkNorm(n).split(' ').filter(w=>w&&!BK_NOISE.includes(w)),first=toks(payee)[0]||'',pw=bkWords(payee);
  let best=0,ids=[];
  sups.forEach(s=>{let n=0;
    s.names.forEach(nm=>{const aw=bkWords(nm);let k=pw.filter(p=>aw.some(w=>w===p||(p.length>=5&&w.startsWith(p))||(w.length>=5&&p.startsWith(w)))).length;if(first.length>=3&&!/\d/.test(first)&&toks(nm)[0]===first)k+=2;if(k>n)n=k;});
    if(!n)return;if(n>best){best=n;ids=[s.id];}else if(n===best&&!ids.includes(s.id))ids.push(s.id);});
  return ids.length===1?{id:ids[0],how:'name'}:null;
}
// outs × supplier invoices → the rows worth showing, each with state + invs + why. Pure.
//  invs: [{id,sup,supName,number,date,total,paid:{key}|null,ok}]  (ok = may be marked: not rejected, not paid, has a total)
//  state: sure | check | pick | none (a known supplier, nothing fits) | done. Anything else is NOT returned.
function bkMatchOut(outs,invs,payees){
  const sm={};invs.forEach(i=>{if(!i.sup)return;const s=sm[i.sup]=sm[i.sup]||{id:i.sup,names:[]};(i.names||[i.supName]).forEach(n=>{if(n&&!s.names.includes(n))s.names.push(n);});});
  const sups=Object.values(sm),supName=id=>{const i=invs.find(x=>x.sup===id);return i?i.supName:'';};
  const owed=invs.filter(i=>i.ok).map(i=>({i,p:bkP(i.total)})).sort((a,b)=>String(a.i.date||'')<String(b.i.date||'')?-1:1);
  const usedKey={};invs.forEach(i=>{if(i.paid&&i.paid.key)(usedKey[i.paid.key]=usedKey[i.paid.key]||[]).push(i);});
  const taken={},shown=[];
  outs.forEach(r=>{
    r.invs=[];r.why='';r.sup=null;r.supName='';r.state='';
    if(usedKey[r.key]){r.state='done';r.invs=usedKey[r.key];shown.push(r);return;}
    // An invoice dated well after the money left cannot be what it paid (three days' grace: a card payment can post before the invoice's date).
    const lim=bkDay(r.date,3),free=owed.filter(o=>!taken[o.i.id]&&(!o.i.date||String(o.i.date).slice(0,10)<=lim));
    const who=bkWhoOut(r.payer,sups,payees);if(who){r.sup=who.id;r.supName=supName(who.id);}
    const mine=who?free.filter(o=>o.i.sup===who.id):[];
    const toks=bkNorm(r.desc).split(' ');
    const named=free.filter(o=>{if(who&&o.i.sup!==who.id)return false;const f=bkNum(o.i.number),core=(String(o.i.number||'').match(/\d{5,}/g)||[]);return (f.length>=5&&toks.includes(f))||core.some(c=>toks.includes(c));});
    const take=(state,list,why)=>{r.state=state;r.invs=list.map(o=>o.i);r.why=why;if(state==='sure')list.forEach(o=>{taken[o.i.id]=1;});shown.push(r);};
    if(named.length&&named.reduce((s,o)=>s+o.p,0)===r.amount)return take('sure',named,named.length>1?'The bank\'s wording names these invoices and the amount is their total':'The bank\'s wording names the invoice and the amount agrees');
    if(who){
      const sets=bkSets(mine,r.amount);
      if(sets.length===1)return take('sure',sets[0],sets[0].length>1?'To '+r.supName+', and the amount is the total of these invoices':'To '+r.supName+', and the amount is this invoice exactly');
      if(sets.length>1){r.state='pick';r.why='To '+r.supName+', but more than one set of their invoices adds up to this amount';shown.push(r);return;}
      if(r.foreign){const fx=mine.filter(o=>o.p===r.foreign);if(fx.length===1)return take('check',fx,'Paid by card in another currency: the invoice is for '+(r.foreign/100).toFixed(2)+' and the bank took '+(r.amount/100).toFixed(2)+' in pounds');}
    }
    if(named.length)return take('check',named,'The bank\'s wording names invoice '+named.map(o=>o.i.number).join(', ')+', but the amount is not its total');
    if(!who){
      // A name Orbis does not know: only a card payment or a Direct Debit is ever suggested (a transfer could be to a person).
      if(r.type==='DEB'||r.type==='DD'){const same=free.filter(o=>o.p===r.amount);if(same.length===1)return take('check',same,'Only this invoice is for exactly this amount, but the name on the statement is not one Orbis knows');}
      return; // not shown, not kept
    }
    r.state='none';r.why=mine.length?'To '+r.supName+', but the amount fits none of their invoices still to pay':owed.some(o=>o.i.sup===who.id&&!taken[o.i.id])?'To '+r.supName+', but their invoices on Orbis are all dated after this payment':'To '+r.supName+', but Orbis has no invoice of theirs still to pay';shown.push(r);
  });
  return shown;
}

// ── the window ──
lsInjectModal('bk-modal',`
  <div class="modal-header"><div class="modal-title">Bank statement</div><button class="modal-close" onclick="bkClose()">✕</button></div>
  <div class="modal-body">
    <div class="bill-drop bk-drop" id="bk-drop" onclick="document.getElementById('bk-file').click()">Drop the transactions file you downloaded from the bank here, or click to choose it.<div class="bill-hint">In Lloyds Online for Business: open the account, then Export transactions, and choose the dates and CSV. The file is read on this computer only and never stored. Money out is only shown when it pays a supplier invoice on Orbis.</div></div>
    <input type="file" id="bk-file" accept=".csv,text/csv" style="display:none" onchange="bkPicked(this)">
    <div class="bk-sum" id="bk-sum"></div>
    <div id="bk-rows"></div>
    <div id="bk-out"></div>
  </div>
  <div class="modal-footer"><span class="ib-prog" id="bk-prog"></span><button class="btn-secondary-modal" onclick="bkClose()">Close</button><button class="btn-secondary-modal" id="bk-again" style="display:none" onclick="bkReset()">Another file</button><button class="btn-primary-modal" id="bk-go" style="display:none" onclick="bkMark()">Mark as paid</button></div>`,true);

function bkClose(){if(bkBusy)return;document.getElementById('bk-modal').classList.remove('open');bkRows=[];bkOut=[];bkOutAll=[];bkInfo=null;bkDraw();}
function bkReset(){if(bkBusy)return;bkRows=[];bkOut=[];bkOutAll=[];bkInfo=null;const f=document.getElementById('bk-file');if(f)f.value='';bkDraw();}
async function bkOpen(){
  if(!bkCan())return;
  bkRows=[];bkOut=[];bkOutAll=[];bkInfo=null;bkDraw();
  document.getElementById('bk-modal').classList.add('open');
  const d=document.getElementById('bk-drop');
  if(d&&!d._bk){d._bk=1;
    ['dragenter','dragover'].forEach(ev=>d.addEventListener(ev,e=>{e.preventDefault();d.classList.add('over');}));
    ['dragleave','drop'].forEach(ev=>d.addEventListener(ev,e=>{e.preventDefault();d.classList.remove('over');}));
    d.addEventListener('drop',e=>{const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)bkRead(f);});
  }
  const obj=v=>(v&&typeof v==='object'&&!Array.isArray(v))?v:{};
  try{const r=await sbReq('covase_config?key=in.('+BK_KEY+','+BKO_KEY+')&select=key,value');bkPayers=obj((r.find(x=>x.key===BK_KEY)||{}).value);bkPayees=obj((r.find(x=>x.key===BKO_KEY)||{}).value);}catch(e){bkPayers={};bkPayees={};}
}
function bkPicked(inp){const f=inp.files&&inp.files[0];if(f)bkRead(f);}
function bkAccounts(){return (allAccounts||[]).map(a=>({id:a.id,name:[a.company_name,a.billing&&a.billing.invoice_name].filter(Boolean).join(' ')}));}
// Supplier invoices as bkMatchOut wants them. A supplier is its CRM account, else its name as printed.
function bkSupInvs(){
  const accName=id=>{const a=(typeof allAccounts!=='undefined'&&allAccounts||[]).find(x=>x.id===id);return a?a.company_name:'';};
  return (typeof allInvoices!=='undefined'&&allInvoices||[]).map(r=>{const an=r.supplier_account_id?accName(r.supplier_account_id):'',paid=(r.read_data&&r.read_data.paid)||null;
    return {id:r.id,sup:r.supplier_account_id||(r.vendor?'v:'+siNorm(r.vendor):''),supName:an||r.vendor||'',names:[r.vendor,an].filter(Boolean),number:r.invoice_number||'',date:r.invoice_date,total:r.total,paid,ok:!paid&&r.status!=='rejected'&&Number(r.total)>0};});
}
function bkRematchOut(){
  if(!bkCanOut()){bkOut=[];return;}
  const invs=bkSupInvs();
  bkOut=bkMatchOut(bkOutAll,invs,bkPayees);
  bkOutAll.forEach(r=>{
    if(r.hand&&r.state!=='done'){const i=invs.find(x=>x.id===r.hand&&x.ok);if(i){if(!bkOut.includes(r))bkOut.push(r);r.state='hand';r.invs=[i];}else r.hand=null;}
    if(r.on==null)r.on=r.state==='sure'||r.state==='hand';
  });
}
function bkRematch(){
  bkRematchOut();
  if(!bkCanIn()){bkRows=[];return;}
  bkMatch(bkRows,allSalesInvoices||[],bkAccounts(),bkPayers);
  bkRows.forEach(r=>{
    if(r.hand&&r.state!=='done'){const i=(allSalesInvoices||[]).find(x=>x.id===r.hand&&(x.status==='issued'||x.status==='sent'));if(i){r.state='hand';r.invs=[i];}else r.hand=null;}
    if(r.on==null)r.on=r.state==='sure'||r.state==='hand';
  });
}
async function bkRead(file){
  if(bkBusy)return;
  try{
    if(!/\.csv$/i.test(file.name)&&file.type!=='text/csv'){toast('Choose the CSV download from the bank','error');return;}
    const res=bkParse(await file.text());
    if(res.error){toast(res.error,'error');return;}
    if(bkCanIn())await loadBillingData();
    if(bkCanOut()){if(typeof lsEnsureCrm==='function')await lsEnsureCrm();await loadSupplierInvoices();}
    bkInfo=res;bkRows=bkCanIn()?res.rows:[];bkOutAll=res.outs||[];bkRows.concat(bkOutAll).forEach(r=>{r.on=null;r.hand=null;});
    bkRematch();bkDraw();
  }catch(e){toast('Could not read that file — '+(e.message||e),'error');}
}
function bkInvLabel(i){return esc(billNo(i))+' · '+esc(i.bill_to_name||'')+' · '+fmtMoney(i.total);}
function bkOwedOptions(r){
  const owed=(allSalesInvoices||[]).filter(i=>(i.status==='issued'||i.status==='sent')&&i.kind!=='credit'&&i.invoice_number).sort((a,b)=>{const am=a.account_id===r.acc?0:1,bm=b.account_id===r.acc?0:1;return am-bm||a.invoice_number-b.invoice_number;});
  return '<option value="">'+(r.state==='none'||r.state==='pick'?'Choose an invoice…':'A different invoice…')+'</option>'+owed.map(i=>`<option value="${esc(i.id)}"${r.hand===i.id?' selected':''}>${bkInvLabel(i)}</option>`).join('');
}
function bkRowHtml(r,n){
  const tick=['sure','check','hand'].includes(r.state),sum=r.invs.reduce((s,i)=>s+bkP(i.total),0),diff=tick&&sum!==r.amount;
  let pays='';
  if(r.state==='done')pays=`<span class="badge badge-sm bk-b ok">Already marked</span> ${r.invs.map(i=>esc(billNo(i))).join(', ')}`;
  else if(r.state==='gc')pays='<span class="badge badge-sm bk-b">GoCardless payout</span><div class="sub">Direct Debit invoices are marked as paid by the GoCardless check.</div>';
  else{
    if(r.invs.length)pays=r.invs.map(i=>`<div><strong>${esc(billNo(i))}</strong> ${esc(i.bill_to_name||'')} <span class="sub">${fmtMoney(i.total)}${i.title?' · '+esc(i.title):''}</span></div>`).join('');
    else pays='<span class="sub">No invoice awaiting payment matches.</span>';
    if(r.why&&r.state!=='hand')pays+=`<div class="sub${r.state==='check'||r.state==='pick'?' warn':''}">${esc(r.why)}.</div>`;
    if(r.state==='hand')pays+='<div class="sub">Chosen by hand.</div>';
    if(diff)pays+=`<div class="sub warn">The invoice${r.invs.length>1?'s come':' comes'} to ${bkMoney(sum)}, ${bkMoney(Math.abs(sum-r.amount))} ${sum>r.amount?'more':'less'} than was paid.</div>`;
    pays+=`<select class="bk-pick" onchange="bkHand(${n},this.value)">${bkOwedOptions(r)}</select>`;
  }
  return `<tr class="bk-${r.state}"><td>${tick?`<input type="checkbox" ${r.on?'checked':''} onchange="bkTick(${n},this.checked)" aria-label="Mark as paid">`:''}</td><td>${fmtUK(r.date)}</td><td><strong>${esc(r.state==='gc'?'GoCardless':(r.payer||r.desc))}</strong><div class="sub">${esc(r.desc)}</div></td><td class="num"><strong>${bkMoney(r.amount)}</strong></td><td>${pays}</td></tr>`;
}
function bkDraw(){
  const sumEl=document.getElementById('bk-sum'),rowsEl=document.getElementById('bk-rows'),drop=document.getElementById('bk-drop'),go=document.getElementById('bk-go'),again=document.getElementById('bk-again');
  if(!sumEl)return;
  const outEl=document.getElementById('bk-out');
  if(!bkInfo){drop.style.display='';sumEl.innerHTML='';rowsEl.innerHTML='';if(outEl)outEl.innerHTML='';go.style.display='none';again.style.display='none';return;}
  drop.style.display='none';again.style.display='';
  const n=s=>bkRows.filter(r=>s.includes(r.state)).length,sure=n(['sure','hand']),chk=n(['check','pick']),none=n(['none']),gc=n(['gc']),done=n(['done']);
  const ours=typeof BILL_CO!=='undefined'&&BILL_CO.bank&&BILL_CO.bank.acc,wrong=bkInfo.account&&ours&&bkInfo.account!==String(ours).replace(/\D/g,'');
  const parts=[];if(sure)parts.push(`<strong>${sure}</strong> ${sure===1?'matches an invoice':'match an invoice'}`);if(chk)parts.push(`${chk} to check`);if(none)parts.push(`${none} with no invoice on Orbis`);if(gc)parts.push(`${gc} GoCardless ${gc===1?'payout':'payouts'}`);if(done)parts.push(`${done} already marked`);
  sumEl.innerHTML=(wrong?`<div class="ib-warn">This file is for account ${esc(bkInfo.account)}, not the account printed on Covase invoices.</div>`:'')+
    (!bkCanIn()?'':bkRows.length?`${bkRows.length} ${bkRows.length===1?'payment':'payments'} in between ${fmtUK(bkInfo.from)} and ${fmtUK(bkInfo.to)}: ${parts.join(', ')}.`:`No money came in between ${fmtUK(bkInfo.from)} and ${fmtUK(bkInfo.to)}.`)+
    `<div class="ib-out">${bkCanOut()?'Payments out are only shown when they pay a supplier invoice on Orbis, or go to a supplier with one. Wages and everything else are not shown or kept.':'Payments out are not shown or kept.'} Nothing is marked as paid until you press the button.</div>`;
  const order={sure:0,hand:0,check:1,pick:1,none:2,gc:3,done:4},idx=bkRows.map((r,i)=>i).sort((a,b)=>order[bkRows[a].state]-order[bkRows[b].state]||(bkRows[a].date<bkRows[b].date?1:-1));
  rowsEl.innerHTML=bkRows.length?`${bkCanOut()?'<div class="bk-head">Money in · your invoices</div>':''}<table class="bill-table bk-table"><thead><tr><th></th><th>Date</th><th>From</th><th class="num">Paid in</th><th>Pays</th></tr></thead><tbody>${idx.map(i=>bkRowHtml(bkRows[i],i)).join('')}</tbody></table>`:'';
  if(outEl){
    if(!bkCanOut())outEl.innerHTML='';
    else{
      const m=s=>bkOut.filter(r=>s.includes(r.state)).length,os=m(['sure','hand']),oc=m(['check','pick']),on=m(['none']),od=m(['done']),op=[];
      if(os)op.push(`<strong>${os}</strong> ${os===1?'pays a supplier invoice':'pay a supplier invoice'}`);if(oc)op.push(`${oc} to check`);if(on)op.push(`${on} to a supplier but fitting no invoice`);if(od)op.push(`${od} already marked`);
      const oi=bkOut.map((r,i)=>i).sort((a,b)=>order[bkOut[a].state]-order[bkOut[b].state]||(bkOut[a].date<bkOut[b].date?1:-1));
      outEl.innerHTML=`<div class="bk-head">Money out · supplier invoices</div><div class="bk-sum">${bkOut.length?op.join(', ')+'.':'No payment out in this file pays a supplier invoice on Orbis.'}</div>`+
        (bkOut.length?`<table class="bill-table bk-table"><thead><tr><th></th><th>Date</th><th>To</th><th class="num">Paid out</th><th>Pays</th></tr></thead><tbody>${oi.map(i=>bkOutRowHtml(bkOut[i],bkOutAll.indexOf(bkOut[i]))).join('')}</tbody></table>`:'');
    }
  }
  bkFoot();
}
function bkFoot(){
  const go=document.getElementById('bk-go');if(!go)return;
  const k=bkRows.concat(bkOut).filter(r=>r.on&&['sure','check','hand'].includes(r.state)).reduce((s,r)=>s+r.invs.length,0);
  go.style.display=bkInfo?'':'none';go.disabled=!k||bkBusy;go.textContent=k?`Mark ${k} ${k===1?'invoice':'invoices'} as paid`:'Mark as paid';
}
function bkTick(n,on,out){const r=(out?bkOutAll:bkRows)[n];if(r){r.on=!!on;bkFoot();}}
function bkOutLabel(i){return esc(i.supName||'')+' · '+esc(i.number||'no number')+' · '+fmtMoney(i.total);}
function bkOutRowHtml(r,n){
  const tick=['sure','check','hand'].includes(r.state),sum=r.invs.reduce((s,i)=>s+bkP(i.total),0),diff=tick&&sum!==r.amount&&!(r.foreign&&sum===r.foreign);
  let pays='';
  if(r.state==='done')pays=`<span class="badge badge-sm bk-b ok">Already marked</span> ${r.invs.map(i=>esc(i.supName+' '+i.number)).join(', ')}`;
  else{
    if(r.invs.length)pays=r.invs.map(i=>`<div><strong>${esc(i.number||'no number')}</strong> ${esc(i.supName||'')} <span class="sub">${fmtMoney(i.total)}${i.date?' · dated '+fmtUK(String(i.date).slice(0,10)):''}</span></div>`).join('');
    else pays='<span class="sub">No supplier invoice still to pay matches.</span>';
    if(r.why&&r.state!=='hand')pays+=`<div class="sub${r.state==='check'||r.state==='pick'?' warn':''}">${esc(r.why)}.</div>`;
    if(r.state==='hand')pays+='<div class="sub">Chosen by hand.</div>';
    if(diff)pays+=`<div class="sub warn">The invoice${r.invs.length>1?'s come':' comes'} to ${bkMoney(sum)}, ${bkMoney(Math.abs(sum-r.amount))} ${sum>r.amount?'more':'less'} than was paid.</div>`;
    const owed=bkSupInvs().filter(i=>i.ok).sort((a,b)=>{const am=a.sup===r.sup?0:1,bm=b.sup===r.sup?0:1;return am-bm||(String(a.date||'')<String(b.date||'')?1:-1);});
    pays+=`<select class="bk-pick" onchange="bkHandOut(${n},this.value)"><option value="">${r.invs.length?'A different invoice…':'Choose an invoice…'}</option>${owed.map(i=>`<option value="${esc(i.id)}"${r.hand===i.id?' selected':''}>${bkOutLabel(i)}</option>`).join('')}</select>`;
  }
  return `<tr class="bk-${r.state}"><td>${tick?`<input type="checkbox" ${r.on?'checked':''} onchange="bkTick(${n},this.checked,1)" aria-label="Mark as paid">`:''}</td><td>${fmtUK(r.date)}</td><td><strong>${esc(r.supName||r.payer||r.desc)}</strong><div class="sub">${esc(r.desc)}</div></td><td class="num"><strong>${bkMoney(r.amount)}</strong></td><td>${pays}</td></tr>`;
}
function bkHandOut(n,id){
  const r=bkOutAll[n];if(!r)return;
  if(id&&bkOut.some(x=>x!==r&&x.on&&x.invs.some(v=>v.id===id))){toast('That invoice is already matched to another payment in this file','error');bkDraw();return;}
  r.hand=id||null;r.on=null;bkRematchOut();bkDraw();
}
function bkHand(n,id){
  const r=bkRows[n];if(!r)return;
  if(id&&bkRows.some((x,i)=>i!==n&&x.on&&x.invs.some(v=>v.id===id))){toast('That invoice is already matched to another payment in this file','error');bkDraw();return;}
  r.hand=id||null;r.on=null;bkRematch();bkDraw();
}
async function bkMark(){
  if(bkBusy)return;
  const live=r=>r.on&&['sure','check','hand'].includes(r.state)&&r.invs.length;
  const todo=bkRows.filter(live),todoOut=bkOut.filter(live);if(!todo.length&&!todoOut.length)return;
  bkBusy=true;bkFoot();const prog=document.getElementById('bk-prog');
  const me=(window.covaseMe&&(covaseMe.full_name||covaseMe.email))||'',done=[],missed=[],learnt={};
  try{
    for(const r of todo){
      for(const inv of r.invs){
        if(prog)prog.textContent='Marking '+billNo(inv)+'…';
        try{
          // Read it again first: a colleague may have marked or reopened it, and external_refs may hold a GoCardless link to keep.
          const cur=(await sbReq('covase_sales_invoices?id=eq.'+inv.id+'&select=id,status,external_refs'))[0];
          if(!cur||(cur.status!=='issued'&&cur.status!=='sent')){missed.push(billNo(inv));continue;}
          const refs=Object.assign({},cur.external_refs||{},{bank:{key:r.key,date:r.date,amount:r.amount,description:r.desc,by:me,at:new Date().toISOString()}});
          const out=await sbReq('covase_sales_invoices?id=eq.'+inv.id+'&status=in.(issued,sent)',{method:'PATCH',body:{status:'paid',paid_at:r.date,paid_note:('Bank statement '+fmtUK(r.date)+' — '+r.desc).slice(0,160),external_refs:refs}});
          if(!out||!out[0]){missed.push(billNo(inv));continue;}
          done.push(inv);
          if(r.payer&&inv.account_id&&bkPayers[r.payer]!==inv.account_id)learnt[r.payer]=inv.account_id;
        }catch(e){missed.push(billNo(inv)+' ('+(typeof billErr==='function'?billErr(e):e.message)+')');}
      }
    }
    if(Object.keys(learnt).length){
      try{const r=await sbReq('covase_config?key=eq.'+BK_KEY+'&select=value');const v=Object.assign({},(r[0]&&r[0].value&&typeof r[0].value==='object'&&!Array.isArray(r[0].value))?r[0].value:{},learnt);
        await sbReq('covase_config',{method:'POST',body:{key:BK_KEY,value:v,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});bkPayers=v;}catch(e){console.warn('bank payers',e);}
    }
    // Money out: the supplier invoice keeps what paid it (read_data.paid). Read again first, and never mark one twice.
    const learntOut={};let doneOut=0;
    for(const r of todoOut){
      for(const inv of r.invs){
        if(prog)prog.textContent='Marking '+(inv.supName||'')+' '+(inv.number||'')+'…';
        try{
          const cur=(await sbReq('covase_invoices?id=eq.'+inv.id+'&select=id,status,read_data'))[0];
          if(!cur||cur.status==='rejected'||(cur.read_data&&cur.read_data.paid)){missed.push((inv.supName||'')+' '+(inv.number||''));continue;}
          const paid={key:r.key,date:r.date,amount:r.amount,description:r.desc,by:me,at:new Date().toISOString()};if(r.foreign)paid.foreign=r.foreign;
          await sbReq('covase_invoices?id=eq.'+inv.id,{method:'PATCH',body:{read_data:Object.assign({},cur.read_data||{},{paid}),updated_at:new Date().toISOString()},prefer:'return=minimal'});
          doneOut++;
          if(r.payer&&inv.sup&&bkPayees[r.payer]!==inv.sup)learntOut[r.payer]=inv.sup;
        }catch(e){missed.push((inv.supName||'')+' '+(inv.number||'')+' ('+(typeof billErr==='function'?billErr(e):e.message)+')');}
      }
    }
    if(Object.keys(learntOut).length){
      try{const r=await sbReq('covase_config?key=eq.'+BKO_KEY+'&select=value');const v=Object.assign({},(r[0]&&r[0].value&&typeof r[0].value==='object'&&!Array.isArray(r[0].value))?r[0].value:{},learntOut);
        await sbReq('covase_config',{method:'POST',body:{key:BKO_KEY,value:v,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});bkPayees=v;}catch(e){console.warn('bank payees',e);}
    }
    if(todo.length)await loadBillingData();
    if(doneOut){await loadSupplierInvoices();}
    if(typeof gcJobEffects==='function')for(const inv of done)await gcJobEffects(inv.id,'paid');
    bkRows.concat(bkOutAll).forEach(r=>{r.on=null;});bkRematch();
    if(done.length&&typeof billAfterChange==='function')billAfterChange();
    if(done.length)toast(`${done.length} ${done.length===1?'invoice':'invoices'} marked as paid`,'success');
    if(doneOut)toast(`${doneOut} supplier ${doneOut===1?'invoice':'invoices'} marked as paid`,'success');
    if(missed.length)toast('Not marked: '+missed.join(', ')+'. Open the invoice to see why.','error');
  }finally{bkBusy=false;if(prog)prog.textContent='';bkDraw();}
}
// Called by renderBilling.
function bkBtn(){['bill-bank-btn','si-bank-btn'].forEach(id=>{const b=document.getElementById(id);if(b)b.style.display=bkCan()?'':'none';});}
if(typeof module!=='undefined')module.exports={bkParse,bkMatch,bkMatchOut,bkWhoOut,bkPayer,bkWho,bkSets,bkP};
