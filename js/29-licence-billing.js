// ═══════════════════════════════════════════════════════════════════════════
// LICENCE CHECKS → READY TO BILL  (Simon, 10 Dec 2026; phase-licence-billing.sql)
//
// Drivetech charges Covase per licence check and sends a spreadsheet with each
// invoice ("162277 - Andreas Stihl Limited - November 2026 - LC.xlsx"): one row
// per check.  That spreadsheet is dropped in here and every check lands in the
// register (covase_licence_billing), once — Drivetech's own id for the check is
// the key, so the same file twice adds nothing.
//
// What is charged on to the client (flat price, billing_settings.licence_price):
//   • a nominee's check                       — always
//   • an ad hoc member of staff's check       — always
//   • a fleet driver's own check              — only when it comes sooner than
//     licence_months after their last COVERED check (the yearly one is inside
//     the management fee).  Measured from the last covered check, not the last
//     check, or a driver on six-monthly checks would be charged for ever.
//   • someone not yet marked fleet / ad hoc   — nothing is guessed; the screen
//     asks.  The mark is kept per person (covase_licence_people); Drivetech's
//     "Group" is used when it says fleet / ad hoc and no mark has been made.
// Any single check can be overruled by hand (decision charge / covered).
//
// Nothing is worked out in the database and "billed" is never stored on a
// check: a check is billed while a live invoice line (line_type licence_check)
// names it in meta.checks — same rule as hires and movements.
// Checks dated before billing_settings.licence_from were invoiced the old way;
// they are never offered, but still count as "the last covered check".
// ═══════════════════════════════════════════════════════════════════════════

let lbChecks=[],lbPeople={},lbLines=[],lbLoaded=false,lbSel={},lbShowCovered=false,lbBusy=false,lbImp=null,lbKeys=[];
const LB_DT_COST={normal:4.95}; // Drivetech's price for a standard check on the Nov 2026 invoices; shown in the import window to overtype
const LB_CATS={nominee:['nominee check','nominee checks'],additional:['additional driver check','additional driver checks'],adhoc:['ad hoc driver check','ad hoc driver checks'],driver:['driver check','driver checks']};
const LB_MON=['January','February','March','April','May','June','July','August','September','October','November','December'];

function lbPrice(){const n=Number(billSettings.licence_price);return n>0?billR2(n):10;}
function lbFrom(){return billSettings.licence_from||'2026-11-01';}
function lbMonths(){const n=parseInt(billSettings.licence_months,10);return n>0?n:11;}
function lbMe(){return (window.covaseMe&&covaseMe.email)||null;}
function lbKeyIx(k){let i=lbKeys.indexOf(k);if(i<0){lbKeys.push(k);i=lbKeys.length-1;}return i;}
function lbNewId(){return 'lcb-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);}
function lbAddMonths(iso,n){
  const y=+iso.slice(0,4),m=+iso.slice(5,7)-1+n,d=+iso.slice(8,10),ty=y+Math.floor(m/12),tm=((m%12)+12)%12,last=new Date(Date.UTC(ty,tm+1,0)).getUTCDate();
  return ty+'-'+String(tm+1).padStart(2,'0')+'-'+String(Math.min(d,last)).padStart(2,'0');
}
function lbGap(a,b){const days=Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);return days<1?'the same day':days<60?days+' day'+(days===1?'':'s'):'about '+Math.round(days/30.44)+' months';}
function lbGroupKind(g){g=String(g||'');return /fleet/i.test(g)?'fleet':/ad\s*-?\s*hoc/i.test(g)?'adhoc':null;}

// ── Loading ──
async function lbAll(path){
  let out=[],off=0;
  for(;;){const page=await sbReq(path+'&limit=1000&offset='+off);out=out.concat(page);if(page.length<1000)break;off+=1000;}
  return out;
}
async function lbLoad(){
  const [c,p,l]=await Promise.all([
    lbAll('covase_licence_billing?select=id,source,source_ref,account_id,company_name,supplier_invoice,checked_on,checked_time,person_key,person_name,staff_code,nominee,dt_group,charge_type,cost,decision,decided_by&deleted_at=is.null&order=checked_on.asc,checked_time.asc,id.asc'),
    lbAll('covase_licence_people?select=*&order=person_key.asc'),
    lbAll('covase_sales_invoice_lines?select=id,invoice_id,meta&line_type=eq.licence_check&order=id.asc')]);
  lbChecks=c;lbPeople={};p.forEach(x=>{lbPeople[x.person_key]=x;});lbLines=l;lbLoaded=true;
}

// ── The rules ──
// One entry per check: {c, kind, kfrom, cat, charge, needs, why, invoice, old}
function lbAssess(){
  const live={};lbLines.forEach(l=>{if(billLive(l.invoice_id))((l.meta&&l.meta.checks)||[]).forEach(id=>{live[id]=l.invoice_id;});});
  const byP={},out=[],from=lbFrom(),months=lbMonths();
  lbChecks.forEach(c=>{(byP[c.person_key]=byP[c.person_key]||[]).push(c);});
  Object.keys(byP).forEach(pk=>{
    const rows=byP[pk].sort((a,b)=>a.checked_on.localeCompare(b.checked_on)||String(a.checked_time||'').localeCompare(String(b.checked_time||''))),tag=lbPeople[pk];let kind=tag?tag.kind:null,kfrom=tag?'tag':null;
    // No mark made here: take Drivetech's Group from the person's most recent check that says one or the other.
    if(!kind)for(let i=rows.length-1;i>=0;i--){const k=lbGroupKind(rows[i].dt_group);if(k){kind=k;kfrom='group';break;}}
    let last=null;
    rows.forEach(c=>{
      const r={c,kind,kfrom,invoice:live[c.id]||null,old:c.checked_on<from,needs:false};
      if(c.nominee){r.cat='nominee';r.charge=c.decision!=='covered';r.why=r.charge?'Nominee check':'Marked not to charge';}
      else if(c.decision==='covered'){r.cat='own';r.charge=false;r.why='Marked as covered';if(kind!=='adhoc')last=c.checked_on;}
      else if(c.decision==='charge'){r.cat=kind==='adhoc'?'adhoc':kind==='fleet'?'additional':'driver';r.charge=true;r.why='Marked to charge';}
      else if(!kind){r.cat='own';r.charge=false;r.needs=true;r.why='Fleet driver or ad hoc?';}
      else if(kind==='adhoc'){r.cat='adhoc';r.charge=true;r.why='Ad hoc — every check is charged';}
      else if(last&&c.checked_on<lbAddMonths(last,months)){r.cat='additional';r.charge=true;r.why='Checked again '+lbGap(last,c.checked_on)+' after the covered check on '+fmtUK(last);}
      else{r.cat='own';r.charge=false;r.why=last?'Yearly check — the last covered one was '+fmtUK(last):'Yearly check — the first one on record';last=c.checked_on;}
      out.push(r);
    });
  });
  return out;
}
function lbOn(r){return lbSel[r.c.id]!==undefined?lbSel[r.c.id]:true;}
function lbGroups(){
  const g={};
  lbAssess().forEach(r=>{
    if(r.old||r.invoice)return;
    const acc=brAcc(r.c.account_id),k=r.c.account_id||('name:'+(r.c.company_name||'?'));
    const x=g[k]=g[k]||{key:k,acc,name:(acc&&acc.company_name)||r.c.company_name||'No client',bill:[],needs:[],covered:[]};
    x[r.needs?'needs':r.charge?'bill':'covered'].push(r);
  });
  return Object.values(g).sort((a,b)=>a.name.localeCompare(b.name));
}
// For the tab label and anything else that wants a number.
function lbCounts(){
  if(!lbLoaded||!billLoaded)return null;
  let bill=0,needs=0;lbGroups().forEach(g=>{bill+=g.bill.length;needs+=g.needs.length;});
  return {bill,needs,amount:billR2(bill*lbPrice())};
}

// ── The tab ──
function lbKindSelect(r){
  const pk=r.c.person_key,cur=lbPeople[pk]?lbPeople[pk].kind:'';
  return `<select class="br-in lb-kind" onchange="lbSetKind(${lbKeyIx(pk)},this.value)"><option value=""${cur?'':' selected'}>${r.kfrom==='group'?'From Drivetech: '+(r.kind==='fleet'?'fleet driver':'ad hoc'):'Choose…'}</option><option value="fleet"${cur==='fleet'?' selected':''}>Fleet driver</option><option value="adhoc"${cur==='adhoc'?' selected':''}>Ad hoc</option></select>`;
}
function lbWho(r){return `<strong>${esc(r.c.person_name)}</strong><div class="sub">${[r.c.staff_code?'staff code '+esc(r.c.staff_code):'',r.c.dt_group&&r.c.dt_group.toLowerCase()!==String(r.c.company_name||'').toLowerCase()?'Drivetech group: '+esc(r.c.dt_group):''].filter(Boolean).join(' · ')}</div>`;}
function lbWhen(r){return `${fmtUK(r.c.checked_on)}<div class="sub">${[r.c.supplier_invoice?'Drivetech inv. '+esc(r.c.supplier_invoice):'',r.c.charge_type&&!/^normal$/i.test(r.c.charge_type)?esc(r.c.charge_type):''].filter(Boolean).join(' · ')}</div>`;}
function lbHtml(){
  if(!lbLoaded)return '<div class="empty-state">Loading…</div>';
  const groups=lbGroups(),price=lbPrice(),oldN=lbChecks.filter(c=>c.checked_on<lbFrom()).length,onInv=lbAssess().filter(r=>r.invoice&&!r.old).length;
  const coveredN=groups.reduce((s,g)=>s+g.covered.length,0);
  let html=`<div class="notes-box">Licence checks we have been charged for, sorted into what goes on to the client at <strong>${fmtMoney(price)}</strong> a check and what our management fee already covers. <strong>Nominee</strong> checks and <strong>ad hoc</strong> staff are always charged. A <strong>fleet driver's</strong> own check is covered once a year; one that comes within ${lbMonths()} months of their last covered check is charged as an additional check. Anyone not yet marked as fleet or ad hoc waits for you. Nothing is sent from here — the button makes a draft invoice that names everyone.</div>
    <input type="file" id="lb-file" accept=".xlsx" multiple style="display:none" onchange="lbFiles(this.files);this.value=''">
    <div class="bill-drop" id="lb-drop" ondragover="event.preventDefault();this.classList.add('over')" ondragleave="this.classList.remove('over')" ondrop="event.preventDefault();this.classList.remove('over');lbFiles(event.dataTransfer.files)">Drop the spreadsheet Drivetech sends with each invoice here (the file ending “LC.xlsx”), or <button class="btn btn-edit" onclick="document.getElementById('lb-file').click()">choose files</button>. Adding the same file twice does no harm.</div>`;
  if(!lbChecks.length)return html+'<div class="empty-state">No licence checks on record yet.</div>';
  html+=`<div class="lb-tally">${lbChecks.length} check${lbChecks.length===1?'':'s'} on record${onInv?' · '+onInv+' already on an invoice or a draft':''}${oldN?' · '+oldN+' from before '+fmtUK(lbFrom())+' kept as history only':''}</div>`;
  const shown=groups.filter(g=>g.bill.length||g.needs.length||(lbShowCovered&&g.covered.length));
  if(!shown.length)html+='<div class="empty-state">Nothing waiting to be billed.</div>';
  shown.forEach(g=>{
    const on=g.bill.filter(lbOn),ix=lbKeyIx(g.key),lpo=g.acc&&g.acc.billing&&g.acc.billing.licence_po;
    html+=`<div class="br-client"><div class="br-head"><div><strong>${esc(g.name)}</strong>${g.acc?(lpo?`<span class="br-mode">PO ${esc(lpo)}</span>`:''):'<span class="br-mode lb-warn">not matched to a client</span>'}</div>
      <div class="br-head-r"><span>${on.length} check${on.length===1?'':'s'} ticked · <strong>${fmtMoney(on.length*price)}</strong> before VAT</span><button class="btn-primary-modal" ${on.length&&!lbBusy?'':'disabled'} onclick="lbCreate(${ix})">Create draft invoice</button></div></div>`;
    if(g.needs.length){
      const people=[...new Set(g.needs.map(r=>r.c.person_key))].length;
      html+=`<div class="br-sub lb-needs">Fleet driver or ad hoc? — ${people} ${people===1?'person':'people'} to mark <span class="lb-all">Mark all ${people} as <button class="btn btn-edit" onclick="lbSetKindAll(${ix},'fleet')">Fleet drivers</button> <button class="btn btn-edit" onclick="lbSetKindAll(${ix},'adhoc')">Ad hoc</button></span></div>
      <table class="bill-table br-table"><thead><tr><th>Person</th><th>Checked</th><th>They are a…</th><th></th></tr></thead><tbody>${g.needs.map(r=>`<tr>
        <td>${lbWho(r)}</td><td>${lbWhen(r)}</td><td>${lbKindSelect(r)}</td>
        <td><button class="btn btn-edit" title="Charge this one check without marking the person" onclick="lbDecide('${r.c.id}','charge')">Charge this check</button></td></tr>`).join('')}</tbody></table>`;
    }
    if(g.bill.length)html+=`<div class="br-sub">To charge</div><table class="bill-table br-table"><thead><tr><th></th><th>Driver</th><th>Check for</th><th>Checked</th><th>Why</th><th class="num">Amount</th><th></th></tr></thead><tbody>${g.bill.map(r=>`<tr class="${lbOn(r)?'':'off'}">
        <td><input type="checkbox" ${lbOn(r)?'checked':''} onchange="lbTick('${r.c.id}',this.checked)"></td>
        <td>${lbWho(r)}</td>
        <td>${r.cat==='nominee'?'Nominee: <strong>'+esc(r.c.nominee)+'</strong>':r.cat==='additional'?'Driver — additional check':r.cat==='adhoc'?'Ad hoc member of staff':'Driver'}</td>
        <td>${lbWhen(r)}</td><td class="sub">${esc(r.why)}${r.cat==='nominee'?'':'<div>'+lbKindSelect(r)+'</div>'}</td>
        <td class="num"><strong>${fmtMoney(price)}</strong><div class="sub">+ VAT${r.c.cost!=null?' · cost '+fmtMoney(r.c.cost):''}</div></td>
        <td>${r.c.decision==='charge'?`<button class="btn btn-edit" onclick="lbDecide('${r.c.id}','')">Undo</button>`:`<button class="btn btn-edit" title="Leave this check off the client's invoices" onclick="lbDecide('${r.c.id}','covered')">Don't charge</button>`}</td></tr>`).join('')}</tbody></table>`;
    if(lbShowCovered&&g.covered.length)html+=`<div class="br-sub">Not charged — covered by the management fee</div><table class="bill-table br-table"><thead><tr><th>Driver</th><th>Check for</th><th>Checked</th><th>Why</th><th></th></tr></thead><tbody>${g.covered.map(r=>`<tr>
        <td>${lbWho(r)}</td><td>${r.c.nominee?'Nominee: '+esc(r.c.nominee):'Driver'}</td><td>${lbWhen(r)}</td>
        <td class="sub">${esc(r.why)}${r.c.nominee?'':'<div>'+lbKindSelect(r)+'</div>'}</td>
        <td>${r.c.decision==='covered'?`<button class="btn btn-edit" onclick="lbDecide('${r.c.id}','')">Undo</button>`:`<button class="btn btn-edit" onclick="lbDecide('${r.c.id}','charge')">Charge it</button>`}</td></tr>`).join('')}</tbody></table>`;
    html+='</div>';
  });
  if(coveredN||lbShowCovered)html+=`<div class="br-more"><button class="btn btn-edit" onclick="lbShowCovered=!lbShowCovered;renderBillRun()">${lbShowCovered?'Hide the checks that are not charged':'Show '+coveredN+' check'+(coveredN===1?'':'s')+' not charged'}</button> <span class="sub">The yearly check on each fleet driver, and any you marked not to charge.</span></div>`;
  return html;
}
function lbTick(id,v){lbSel[id]=v;renderBillRun();}

// ── Marking people and overruling single checks ──
async function lbSetKind(ix,kind){
  const pk=lbKeys[ix];if(pk==null)return;
  try{
    if(!kind){await sbReq('covase_licence_people?person_key=eq.'+encodeURIComponent(pk),{method:'DELETE',prefer:'return=minimal'});delete lbPeople[pk];}
    else{
      const c=lbChecks.slice().reverse().find(x=>x.person_key===pk),body={person_key:pk,account_id:c?c.account_id:null,name:c?c.person_name:null,kind,set_by:lbMe(),set_at:new Date().toISOString()};
      await sbReq('covase_licence_people?on_conflict=person_key',{method:'POST',body,prefer:'resolution=merge-duplicates,return=minimal'});lbPeople[pk]=body;
    }
  }catch(e){toast('Could not save — '+billErr(e),'error');}
  renderBillRun();
}
async function lbSetKindAll(ix,kind){
  const g=lbGroups().find(x=>x.key===lbKeys[ix]);if(!g||!g.needs.length)return;
  const seen={},rows=[];g.needs.forEach(r=>{if(seen[r.c.person_key])return;seen[r.c.person_key]=1;rows.push({person_key:r.c.person_key,account_id:r.c.account_id||null,name:r.c.person_name,kind,set_by:lbMe(),set_at:new Date().toISOString()});});
  try{
    await sbReq('covase_licence_people?on_conflict=person_key',{method:'POST',body:rows,prefer:'resolution=merge-duplicates,return=minimal'});
    rows.forEach(b=>{lbPeople[b.person_key]=b;});
    toast(rows.length+(rows.length===1?' person':' people')+' marked as '+(kind==='fleet'?'fleet drivers':'ad hoc')+' — change any one of them on its row','success');
  }catch(e){toast('Could not save — '+billErr(e),'error');}
  renderBillRun();
}
async function lbDecide(id,decision){
  try{
    const body={decision:decision||null,decided_by:decision?lbMe():null,decided_at:decision?new Date().toISOString():null};
    await sbReq('covase_licence_billing?id=eq.'+id,{method:'PATCH',body,prefer:'return=minimal'});
    const c=lbChecks.find(x=>x.id===id);if(c)Object.assign(c,body);delete lbSel[id];
    if(decision==='covered'&&!lbShowCovered)toast('Left off — find it under “Show checks not charged”','success');
  }catch(e){toast('Could not save — '+billErr(e),'error');}
  renderBillRun();
}

// ── Draft invoice ──
function lbLine(cat,rows){
  const p=lbPrice(),n=rows.length,dates=rows.map(r=>r.c.checked_on).sort(),costs=rows.map(r=>r.c.cost);
  return {line_type:'licence_check',
    description:`Driving licence checks: ${n} x ${LB_CATS[cat][n===1?0:1]} at £${p.toFixed(2)}${n===1?'':' each'}\n`+rows.map(r=>cat==='nominee'?`${r.c.person_name} (${r.c.nominee})`:r.c.person_name).join('\n'),
    amount:billR2(n*p),vat_code:'standard',period_from:dates[0],period_to:dates[n-1],
    cost_amount:costs.every(v=>v!=null)?billR2(costs.reduce((s,v)=>s+Number(v),0)):null,
    meta:{category:cat,price:p,checks:rows.map(r=>r.c.id),people:rows.map(r=>({driver:r.c.person_name,nominee:r.c.nominee||null,date:r.c.checked_on}))}};
}
function lbPeriod(rows){
  const d=rows.map(r=>r.c.checked_on).sort(),a=d[0],b=d[d.length-1],ma=LB_MON[+a.slice(5,7)-1],mb=LB_MON[+b.slice(5,7)-1];
  return a.slice(0,7)===b.slice(0,7)?mb+' '+b.slice(0,4):a.slice(0,4)===b.slice(0,4)?ma+' to '+mb+' '+b.slice(0,4):ma+' '+a.slice(0,4)+' to '+mb+' '+b.slice(0,4);
}
async function lbCreate(ix){
  const g=lbGroups().find(x=>x.key===lbKeys[ix]);if(lbBusy||!g)return;
  const rows=g.bill.filter(lbOn);if(!rows.length)return;
  rows.sort((a,b)=>a.c.person_name.localeCompare(b.c.person_name)||a.c.checked_on.localeCompare(b.c.checked_on));
  lbBusy=true;renderBillRun();
  try{
    const base=Object.assign(billAccountDefaults(g.acc),{source:'licence_run',source_ref:{checks:rows.length},title:'Driving licence checks – '+lbPeriod(rows)});
    base.po_number=(g.acc&&g.acc.billing&&g.acc.billing.licence_po)||''; // licence checks have their own PO; never borrow the short-hire one
    if(!g.acc){base.bill_to_name=g.name;base.customer=g.name;}
    const lines=Object.keys(LB_CATS).map(cat=>({cat,rows:rows.filter(r=>r.cat===cat)})).filter(x=>x.rows.length).map(x=>lbLine(x.cat,x.rows));
    const id=await billCreateDraft(base,lines);
    rows.forEach(r=>{delete lbSel[r.c.id];});
    await Promise.all([loadBillingData(),lbLoad()]);lbBusy=false;renderBillRun();if(typeof updateBadges==='function')updateBadges();
    toast('Draft invoice created — check it, then issue','success');billOpen(id);
  }catch(e){lbBusy=false;renderBillRun();toast('Could not create the draft — '+billErr(e),'error');}
}

// ── Reading Drivetech's spreadsheet ──
function lbCell(v){
  if(v==null)return '';
  if(v instanceof Date)return v;
  if(typeof v==='object'){if(v.richText)return v.richText.map(t=>t.text).join('');if(v.result!==undefined)return lbCell(v.result);if(v.text!==undefined)return String(v.text);return '';}
  return v;
}
function lbStr(v){v=lbCell(v);return v instanceof Date?v.toISOString():String(v).replace(/\s+/g,' ').trim();}
// Drivetech types names every which way ("cooper, benjamin michael", "CHURCHYARD, THOMAS CHARLES"); only those get re-cased.
// Word by word: a word typed with its own capitals ("McLellan", "O'Brien") is left exactly as it is.
function lbCase(s){
  return String(s||'').replace(/\s+/g,' ').trim().split(' ').map(w=>(w!==w.toLowerCase()&&w!==w.toUpperCase())||!/[a-zA-Z]/.test(w)?w:
    w.toLowerCase().replace(/(^|[\-'’])([a-zà-ÿ])/g,(m,a,b)=>a+b.toUpperCase()).replace(/^Mc([a-z])/,(m,a)=>'Mc'+a.toUpperCase())).join(' ');
}
function lbPersonName(s){s=String(s||'').replace(/\s+/g,' ').trim();const k=s.indexOf(',');return lbCase(k<0?s:(s.slice(k+1).trim()+' '+s.slice(0,k).trim()).trim());}
function lbNominee(s){s=String(s||'').replace(/^[\s(]+|[\s)]+$/g,'').replace(/\s+/g,' ').trim();return s?lbCase(s):null;}
function lbWhenOf(v){
  v=lbCell(v);
  if(typeof v==='number'&&v>20000&&v<80000)v=new Date(Math.round((v-25569)*86400000)); // Excel day number
  if(v instanceof Date&&!isNaN(v))return {date:v.toISOString().slice(0,10),time:v.toISOString().slice(11,16)};
  const s=String(v||'').trim();let m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T]+(\d{1,2}):(\d{2}))?/.exec(s);
  if(m)return {date:m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'),time:m[4]?m[4].padStart(2,'0')+':'+m[5]:null};
  m=/^(\d{4})-(\d{2})-(\d{2})(?:[ T]+(\d{2}):(\d{2}))?/.exec(s);
  if(m)return {date:m[1]+'-'+m[2]+'-'+m[3],time:m[4]?m[4]+':'+m[5]:null};
  return null;
}
function lbNorm(s){return String(s||'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9 ]+/g,' ').split(/\s+/).filter(w=>w&&!/^(the|ltd|limited|uk|plc|llp|co|company|group)$/.test(w)).join(' ');}
// Which client is this? Same company name as a check already on record, else a unique name match, else ask.
function lbMatchAccount(company){
  const was=lbChecks.slice().reverse().find(c=>c.account_id&&String(c.company_name||'').toLowerCase()===String(company||'').toLowerCase());
  if(was)return was.account_id;
  const n=lbNorm(company);if(!n)return '';
  const hits=(allAccounts||[]).filter(a=>a.type==='client'&&lbNorm(a.company_name)===n);
  return hits.length===1?hits[0].id:'';
}
async function lbReadFile(file){
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(await file.arrayBuffer());
  const inv=(/^\s*(\d{4,})\b/.exec(file.name)||[])[1]||'',blocks={},skipped=[];let found=false;
  wb.eachSheet(ws=>{
    let head=null,hr=0;
    for(let r=1;r<=Math.min(ws.rowCount,15)&&!head;r++){
      const names={};ws.getRow(r).eachCell((cell,col)=>{names[lbStr(cell.value).toLowerCase()]=col;});
      if(names['item']&&names['event time']&&names['user']){head=names;hr=r;}
    }
    if(!head)return;found=true;
    for(let r=hr+1;r<=ws.rowCount;r++){
      const row=ws.getRow(r),get=k=>head[k]?row.getCell(head[k]).value:null,raw={};
      Object.keys(head).forEach(k=>{const s=lbStr(get(k));if(s)raw[k]=s;});
      const item=lbStr(get('item')),user=lbStr(get('user'));if(!item&&!user)continue;
      const guid=(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s*$/i.exec(item)||[])[1],when=lbWhenOf(get('event time'));
      if(!item||!user||!when){skipped.push('row '+r+(user?' ('+user+')':'')+': '+(!item?'no check id':!user?'no name':'no date'));continue;}
      const company=lbStr(get('company name'))||'(no company name)',uid=lbStr(get('user id')).replace(/[^A-Za-z0-9]/g,'');
      const b=blocks[company]=blocks[company]||{file:file.name,company,invoice:inv,rows:[],account:lbMatchAccount(company),types:{}};
      const type=lbStr(get('charge type'))||'Normal';b.types[type]=(b.types[type]||0)+1;
      b.rows.push({source:'drivetech',source_ref:(guid||item).toUpperCase(),company_name:company,checked_on:when.date,checked_time:when.time,
        person_key:uid?'dt:'+uid:'dn:'+lbNorm(company).replace(/ /g,'-')+':'+lbNorm(user).replace(/ /g,'-'),
        person_name:lbPersonName(user),staff_code:lbStr(get('staff code'))||null,nominee:lbNominee(lbStr(get('nominee'))),dt_group:lbStr(get('group'))||null,location:lbStr(get('location'))||null,charge_type:type,raw});
    }
  });
  if(!found)throw new Error('this does not look like a Drivetech licence-check spreadsheet (no Item / Event Time / User columns)');
  const list=Object.values(blocks);list.forEach(b=>{b.costs={};Object.keys(b.types).forEach(t=>{const c=LB_DT_COST[t.toLowerCase()];b.costs[t]=c==null?'':c.toFixed(2);});});
  return {name:file.name,blocks:list,skipped};
}

lsInjectModal('lb-import-modal',`
  <div class="modal-header"><div class="modal-title">Add licence checks</div><button class="modal-close" onclick="lbImportClose()">✕</button></div>
  <div class="modal-body" id="lb-import-body"></div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="lbImportClose()">Cancel</button><button class="btn-primary-modal" id="lb-import-go" onclick="lbImportSave()">Add</button></div>`,true);
function lbImportClose(){document.getElementById('lb-import-modal').classList.remove('open');lbImp=null;}
async function lbFiles(files){
  files=[...(files||[])].filter(f=>/\.xlsx$/i.test(f.name));
  if(!files.length){toast('Choose the .xlsx file Drivetech sends with the invoice','error');return;}
  try{await Promise.all([billLoadScript('js/vendor/exceljs.min.js'),lsEnsureCrm(),lbLoaded?null:lbLoad()]);}catch(e){toast('Could not start — '+billErr(e),'error');return;}
  const out=[];
  for(const f of files){try{out.push(await lbReadFile(f));}catch(e){out.push({name:f.name,blocks:[],skipped:[],error:String(e&&e.message||e)});}}
  // Which of these checks are already on record?
  try{
    const refs=[...new Set(out.flatMap(f=>f.blocks.flatMap(b=>b.rows.map(r=>r.source_ref))))],have={};
    for(let i=0;i<refs.length;i+=80){(await sbReq('covase_licence_billing?select=id,source_ref,account_id&source=eq.drivetech&source_ref=in.('+refs.slice(i,i+80).map(r=>'"'+r.replace(/"/g,'')+'"').join(',')+')')).forEach(x=>{have[x.source_ref]=x;});}
    out.forEach(f=>f.blocks.forEach(b=>b.rows.forEach(r=>{r.have=have[r.source_ref]||null;})));
  }catch(e){toast('Could not check what is already on record — '+billErr(e),'error');return;}
  lbImp=out;lbImportRender();document.getElementById('lb-import-modal').classList.add('open');
}
function lbImportBlocks(){return (lbImp||[]).flatMap(f=>f.blocks);}
function lbImportRender(){
  const clients=(allAccounts||[]).filter(a=>a.type==='client').sort((a,b)=>String(a.company_name).localeCompare(String(b.company_name)));
  let n=0,html='';
  (lbImp||[]).forEach(f=>{
    if(f.error){html+=`<div class="lb-imp"><strong>${esc(f.name)}</strong><div class="lb-imp-err">Not added — ${esc(f.error)}.</div></div>`;return;}
    f.blocks.forEach(b=>{
      const ix=n++,fresh=b.rows.filter(r=>!r.have).length,nom=b.rows.filter(r=>r.nominee).length,d=b.rows.map(r=>r.checked_on).sort();
      html+=`<div class="lb-imp"><strong>${esc(b.company)}</strong><div class="sub">${esc(f.name)}</div>
        <div class="lb-imp-line">${b.rows.length} check${b.rows.length===1?'':'s'}, ${fmtUK(d[0])}${d[0]===d[d.length-1]?'':' to '+fmtUK(d[d.length-1])} — ${nom} for a nominee, ${b.rows.length-nom} on the driver's own licence. ${fresh===b.rows.length?'':fresh?`<strong>${b.rows.length-fresh} already on record</strong>, ${fresh} new.`:'<strong>All already on record</strong> — nothing new to add.'}</div>
        <div class="form-row trio">
          <div class="form-field"><label>Client</label><select onchange="lbImportBlocks()[${ix}].account=this.value;lbImportRender()"><option value="">Choose the client…</option>${clients.map(a=>`<option value="${a.id}"${b.account===a.id?' selected':''}>${esc(a.company_name)}</option>`).join('')}</select>${b.account?'':'<div class="bill-hint lb-imp-err">Not sure which client this is — choose one.</div>'}</div>
          <div class="form-field"><label>Drivetech invoice number</label><input value="${esc(b.invoice)}" onchange="lbImportBlocks()[${ix}].invoice=this.value.trim()"></div>
          <div class="form-field"><label>What Drivetech charged us per check (£)</label>${Object.keys(b.types).map(t=>`<div class="lb-cost"><span>${esc(t)} × ${b.types[t]}</span><input inputmode="decimal" value="${esc(b.costs[t])}" placeholder="not known" onchange="lbImportBlocks()[${ix}].costs[${JSON.stringify(t).replace(/"/g,'&quot;')}]=this.value"></div>`).join('')}<div class="bill-hint">Never shown to the client. Leave blank if you don't know.</div></div>
        </div></div>`;
    });
    if(f.skipped.length)html+=`<div class="lb-imp-err" style="margin:-4px 0 12px">${f.skipped.length} row${f.skipped.length===1?'':'s'} in ${esc(f.name)} could not be read and ${f.skipped.length===1?'is':'are'} left out: ${esc(f.skipped.slice(0,6).join('; '))}${f.skipped.length>6?'…':''}</div>`;
  });
  const blocks=lbImportBlocks(),fresh=blocks.reduce((s,b)=>s+b.rows.filter(r=>!r.have).length,0),moved=blocks.reduce((s,b)=>s+b.rows.filter(r=>r.have&&b.account&&r.have.account_id!==b.account).length,0);
  document.getElementById('lb-import-body').innerHTML=html||'<div class="empty-state">Nothing to add.</div>';
  const go=document.getElementById('lb-import-go');go.textContent=fresh?'Add '+fresh+' check'+(fresh===1?'':'s'):moved?'Save the client':'Nothing new to add';go.disabled=!(fresh||moved)||blocks.some(b=>!b.account&&b.rows.some(r=>!r.have));
}
async function lbImportSave(){
  const blocks=lbImportBlocks(),go=document.getElementById('lb-import-go');if(!blocks.length)return;go.disabled=true;
  try{
    const add=[],fix=[];
    blocks.forEach(b=>b.rows.forEach(r=>{
      if(r.have){if(b.account&&r.have.account_id!==b.account)fix.push({id:r.have.id,account_id:b.account});return;}
      const cost=billNum(b.costs[r.charge_type]);
      add.push({id:lbNewId(),source:r.source,source_ref:r.source_ref,account_id:b.account||null,company_name:r.company_name,supplier_invoice:b.invoice||null,checked_on:r.checked_on,checked_time:r.checked_time,person_key:r.person_key,person_name:r.person_name,staff_code:r.staff_code,nominee:r.nominee,dt_group:r.dt_group,location:r.location,charge_type:r.charge_type,cost:String(b.costs[r.charge_type]||'').trim()===''?null:billR2(cost),raw:r.raw,created_by:lbMe()});
    }));
    for(let i=0;i<add.length;i+=200)await sbReq('covase_licence_billing',{method:'POST',body:add.slice(i,i+200),prefer:'return=minimal'});
    const byAcc={};fix.forEach(x=>{(byAcc[x.account_id]=byAcc[x.account_id]||[]).push(x.id);});
    for(const a of Object.keys(byAcc))for(let i=0;i<byAcc[a].length;i+=80)await sbReq('covase_licence_billing?id=in.('+byAcc[a].slice(i,i+80).join(',')+')',{method:'PATCH',body:{account_id:a},prefer:'return=minimal'});
    await lbLoad();document.getElementById('lb-import-modal').classList.remove('open');lbImp=null;
    const c=lbCounts()||{bill:0,needs:0};
    toast((add.length?add.length+' check'+(add.length===1?'':'s')+' added':'Client saved')+' — '+c.bill+' to charge'+(c.needs?', '+c.needs+' waiting for you to say fleet or ad hoc':''),'success');
    if(typeof brTab!=='undefined'){brTab='lic';renderBillRun();}
  }catch(e){go.disabled=false;toast('Could not add the checks — '+billErr(e),'error');}
}
