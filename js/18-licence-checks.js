// ─── DVLA LICENCE CHECKS (phase-dvla-portal.sql; design dvla-and-portal-design.md) ───
// Replaces Drivetech (Simon, 1 Dec 2026). Checks run through Alan's Orbis partner
// API from two Supabase Edge Functions, so the signing secret never reaches a browser:
//   dvla-check   — signed-in staff run a check from a case (consent recorded as
//                  in person / phone / paper), or finish checks left pending;
//   dvla-consent — the driver's (or nominee's) personal link page, licence-check.html.
// Results land in covase_licence_checks (members read only) and tick the case's
// 'licence' step. Re-check due dates come from the policy's recheck_bands
// (0–4 points 12 months, 5–8 six months, 9+ three months).
const LC_PAGE='https://portal.covase.co.uk/licence-check.html?t='; // driver-facing, so the portal address (moved off GitHub Pages Dec 2026)
const LC_METHODS=[['in_person','In person'],['phone','On the phone'],['paper','Signed paper form'],['web_form','Driver\'s own link']];
const LC_OUTCOMES={passed:'✅ Passed',attention:'⚠️ Needs attention',refused:'⛔ Did not agree'};
let lcLoaded=false,lcRows=[],lcInvRows=[];

function lcFnUrl(name){return getConfig().url+'/functions/v1/'+name;}
async function lcCall(body){
  await covaseAuthWait();const {key}=covaseAuthBase();
  const r=await fetch(lcFnUrl('dvla-check'),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+covaseAuthToken(),'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  if(r.status===404&&!j.message)throw new Error('the DVLA check service isn\'t set up yet');
  return j;
}
function lcPence(p){return p==null?'':'£'+(Number(p)/100).toFixed(2);}
function lcStatusText(x){
  if(x.status==='pending')return '⏳ Waiting on DVLA';
  if(x.status==='error')return '⚠️ Didn\'t go through ('+(x.error||'error')+')';
  return LC_OUTCOMES[x.outcome]||x.status;
}

// ── Personal link (one open invite per driver; nominees get their own) ──
async function onbConsentLink(caseId,person,nomineeName,nomineeEmail){
  const now=Date.now();
  const open=(onbInvites||[]).find(i=>i.case_id===caseId&&i.person===(person||'driver')&&!i.used_at&&Date.parse(i.expires_at)>now+3*864e5&&(person!=='nominee'||i.nominee_name===nomineeName));
  if(open)return LC_PAGE+open.token;
  const r=await sbReq('covase_check_invites',{method:'POST',body:{case_id:caseId,person:person||'driver',nominee_name:nomineeName||null,nominee_email:nomineeEmail||null,created_by:(window.covaseMe&&window.covaseMe.email)||'staff'}});
  const row=Array.isArray(r)?r[0]:r;if(!row||!row.token)throw new Error('no link came back');
  onbInvites.unshift(row);return LC_PAGE+row.token;
}
async function onbCopyConsentLink(caseId){
  try{const u=await onbConsentLink(caseId,'driver');
    try{await navigator.clipboard.writeText(u);toast('Link copied. It works for 30 days and only once.','success');}
    catch(e){prompt('Copy this link:',u);}
    if(onbEditId===caseId)onbRenderChecklist();}
  catch(e){toast('Couldn\'t make the link: '+e.message,'error');}
}

// ── Checks on a case (shown under the checklist) ──
function onbChecksHtml(c){
  const rows=(onbChecks||[]).filter(x=>x.case_id===c.id);
  const inv=(onbInvites||[]).filter(i=>i.case_id===c.id&&!i.used_at&&Date.parse(i.expires_at)>Date.now());
  if(!rows.length&&!inv.length)return '';
  const items=rows.map(x=>`<div class="onb-step"><div class="onb-step-main"><div class="onb-step-label">${esc((x.first_names||'')+' '+(x.last_name||''))} <span class="onb-kind">${x.person==='nominee'?'Nominee':'Driver'}</span></div>
    <div class="onb-step-res">${esc(lcStatusText(x))}${x.status==='checked'&&x.outcome!=='refused'?' · '+esc(String(x.penalty_points??0))+' points':''}${x.checked_at?' · '+esc(fmtUK(String(x.checked_at).slice(0,10))):' · '+esc(fmtUK(String(x.created_at).slice(0,10)))}${x.next_check_due?' · next check by '+esc(fmtUK(x.next_check_due)):''}${x.outcome_note?' · '+esc(x.outcome_note):''} · ${esc(onbLbl(LC_METHODS,x.consent_method))}</div></div></div>`).join('');
  const waiting=inv.map(i=>`<div class="onb-step"><div class="onb-step-main"><div class="onb-step-label">${esc(i.person==='nominee'?(i.nominee_name||'Nominee'):'Driver')} <span class="onb-kind">link sent, not used yet</span></div><div class="onb-step-res">Made ${esc(fmtUK(String(i.created_at).slice(0,10)))} · works until ${esc(fmtUK(String(i.expires_at).slice(0,10)))}</div></div></div>`).join('');
  return '<div class="form-section-label">DVLA licence checks</div>'+items+waiting;
}

// ── Run a check from the case (staff) ──
lsInjectModal('lc-modal',`
  <div class="modal-header"><div class="modal-title" id="lc-title">Run DVLA check</div><button class="modal-close" onclick="document.getElementById('lc-modal').classList.remove('open')">✕</button></div>
  <div class="modal-body">
    <div class="notes-box">Use this when you have the driver's licence details and their go-ahead. Every check is a real DVLA enquiry and costs 60p, so check the details first. The driver's own link is usually easier: it's in the Driving for Business email.</div>
    <div class="form-row"><div class="form-field"><label>Who</label><select id="lc-person" onchange="lcPersonChanged()"><option value="driver">The driver</option><option value="nominee">A nominee (e.g. spouse)</option></select></div></div>
    <div class="form-row"><div class="form-field"><label>First name(s), as on the licence</label><input id="lc-first"></div><div class="form-field"><label>Surname</label><input id="lc-last"></div></div>
    <div class="form-row"><div class="form-field"><label>Driving licence number (16 characters)</label><input id="lc-lic" maxlength="20" style="text-transform:uppercase" autocomplete="off"></div><div class="form-field"><label>Date of birth</label><input type="date" id="lc-dob"></div></div>
    <div class="form-row"><div class="form-field"><label>How did they agree?</label><select id="lc-method"><option value="">Choose…</option><option value="in_person">In person</option><option value="phone">On the phone</option><option value="paper">Signed paper form</option></select></div></div>
    <div class="form-field"><label>What they agreed to</label><div class="notes-box" id="lc-wording" style="margin:0"></div></div>
    <label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px"><input type="checkbox" id="lc-ok" style="width:auto;margin-top:3px"> <span>The person named above has agreed to this check, in the words shown.</span></label>
    <div id="lc-result" style="margin-top:10px"></div>
  </div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="document.getElementById('lc-modal').classList.remove('open')">Close</button><button class="btn-primary-modal" id="lc-go" onclick="lcRun()">Run check</button></div>`);
let lcCaseId=null;
function onbOpenDvla(caseId){
  const c=onbCases.find(x=>x.id===caseId);if(!c)return;const pol=onbPolicy(c)||{};
  lcCaseId=caseId;
  document.getElementById('lc-title').textContent='Run DVLA check — '+onbName(c);
  document.getElementById('lc-person').value='driver';
  ['lc-lic','lc-dob','lc-method'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('lc-ok').checked=false;document.getElementById('lc-result').innerHTML='';
  document.getElementById('lc-wording').textContent=pol.consent_wording||'(No consent wording set for this client yet.)';
  lcPersonChanged();
  if(!pol.orbis_organisation_id)document.getElementById('lc-result').innerHTML='<div class="onb-hint">⚠ This client has no Orbis organisation number yet (Alan sets it up), so the check won\'t run until it\'s added.</div>';
  document.getElementById('lc-modal').classList.add('open');
}
function lcPersonChanged(){
  const c=onbCases.find(x=>x.id===lcCaseId);if(!c)return;const nom=document.getElementById('lc-person').value==='nominee';
  document.getElementById('lc-first').value=nom?'':(c.first_name||'');document.getElementById('lc-last').value=nom?'':(c.last_name||'');
}
async function lcRun(){
  const v=id=>document.getElementById(id).value.trim();
  const lic=v('lc-lic').replace(/\s+/g,'').toUpperCase();
  if(!v('lc-first')||!v('lc-last')){toast('First name and surname are needed','error');return;}
  if(lic.length!==16){toast('A GB licence number has 16 characters','error');return;}
  if(!v('lc-dob')){toast('Date of birth is needed','error');return;}
  if(!v('lc-method')){toast('Choose how they agreed','error');return;}
  if(!document.getElementById('lc-ok').checked){toast('Tick to confirm they agreed','error');return;}
  const btn=document.getElementById('lc-go'),out=document.getElementById('lc-result');btn.disabled=true;btn.textContent='Checking with DVLA…';
  out.innerHTML='<div class="onb-hint">Checking… this can take up to a minute.</div>';
  try{
    const j=await lcCall({action:'check',case_id:lcCaseId,person:v('lc-person'),first_names:v('lc-first'),last_name:v('lc-last'),date_of_birth:v('lc-dob'),licence_number:lic,consent_method:v('lc-method'),consent_confirmed:true});
    const head=j.outcome==='passed'?'✅ Check passed':j.outcome==='attention'?'⚠️ Done, but it needs your attention (see the case)':j.pending?'⏳ DVLA is slow. It will finish shortly; use "Finish waiting checks" on the Licence checks screen.':'⚠️ '+(j.message||'It didn\'t go through');
    out.innerHTML='<div class="notes-box" style="margin:0">'+esc(head)+(j.code&&!j.pending&&!j.outcome?'<br><span class="onb-hint">Code: '+esc(j.code)+'</span>':'')+'</div>';
    if(j.ok){document.getElementById('lc-lic').value='';}
    await loadOnboarding();
  }catch(e){out.innerHTML='<div class="notes-box" style="margin:0">⚠️ '+esc(e.message)+'</div>';}
  finally{btn.disabled=false;btn.textContent='Run check';}
}

// ── Licence checks screen: who's due, what's waiting, billing ──
lsInjectView('view-licence-checks',`
  <div class="topbar"><h1>Licence checks</h1>
    <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn btn-edit" onclick="lcReconcile()">↻ Finish waiting checks</button>
    </div></div>
  <div class="content">
    <div class="stats-row">
      <div class="stat-card stat-orange"><div class="stat-label">Re-check overdue</div><div class="stat-val" id="lc-s-over">–</div></div>
      <div class="stat-card stat-covase"><div class="stat-label">Re-check due in 30 days</div><div class="stat-val" id="lc-s-soon">–</div></div>
      <div class="stat-card stat-indigo"><div class="stat-label">Need attention</div><div class="stat-val" id="lc-s-att">–</div></div>
      <div class="stat-card stat-green"><div class="stat-label">Waiting on DVLA</div><div class="stat-val" id="lc-s-pend">–</div></div>
    </div>
    <div class="form-section-label">Drivers and nominees (latest check each)</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
      <input id="lc-q" placeholder="Search name, client or case" oninput="renderLicenceChecks()" style="max-width:280px">
      <select id="lc-show" onchange="renderLicenceChecks()"><option value="all">Everyone</option><option value="due">Overdue or due in 30 days</option><option value="att">Needs attention</option></select>
    </div>
    <div id="lc-table" style="overflow-x:auto"></div>
    <div class="form-section-label" style="margin-top:22px">Billing</div>
    <div class="notes-box">Each DVLA check that returned a licence costs 60p from Orbis. Refusals, not-found and errors are free. The recharge is the amount to bill the client.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <label>Month <input type="month" id="lc-month" onchange="renderLicenceBilling()"></label>
      <button class="btn btn-edit" onclick="lcBillingCsv()">⬇ Download CSV</button>
    </div>
    <div id="lc-bill" style="margin-top:8px;overflow-x:auto"></div>
  </div>`);
async function loadLicenceChecks(){
  const el=document.getElementById('lc-table');if(!el||needsSetup(el))return;
  const m=document.getElementById('lc-month');if(m&&!m.value)m.value=new Date().toISOString().slice(0,7);
  try{
    const [r,i]=await Promise.all([
      sbReq('covase_licence_checks?select=id,case_id,person,first_names,last_name,email,status,outcome,outcome_note,penalty_points,next_check_due,checked_at,check_id,unit_price_pence,recharge_pence,consent_method,error,created_at,covase_onboarding_cases(case_ref,client_name,account_id,status)&order=created_at.desc&limit=5000'),
      sbReq('covase_check_invites?select=token,case_id,person,nominee_name,created_at,expires_at,used_at&order=created_at.desc&limit=5000')]);
    lcRows=r||[];lcInvRows=i||[];lcLoaded=true;renderLicenceChecks();renderLicenceBilling();
  }catch(e){el.innerHTML=`<div class="empty-state"><div class="empty-title">Couldn't load licence checks</div><div class="empty-sub">${esc(e.message)}</div></div>`;}
}
function lcLatest(){
  const seen=new Map();
  lcRows.forEach(x=>{const k=x.case_id+'|'+x.person+'|'+String((x.first_names||'')+' '+(x.last_name||'')).toUpperCase().replace(/[^A-Z]/g,'');
    const cur=seen.get(k);
    // Prefer the latest completed check; a later failed attempt doesn't hide a good result.
    const rank=y=>(y.status==='checked'||y.status==='not_checked'?2:1);
    if(!cur||rank(x)>rank(cur)||(rank(x)===rank(cur)&&x.created_at>cur.created_at))seen.set(k,x);});
  return [...seen.values()];
}
function lcDueDays(x){if(!x.next_check_due)return null;return onbDays(x.next_check_due);}
function renderLicenceChecks(){
  const el=document.getElementById('lc-table');if(!el)return;
  const latest=lcLatest().filter(x=>(x.covase_onboarding_cases||{}).status!=='cancelled');
  const q=(document.getElementById('lc-q')?.value||'').toLowerCase().trim(),show=document.getElementById('lc-show')?.value||'all';
  const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;};
  set('lc-s-over',latest.filter(x=>{const d=lcDueDays(x);return d!=null&&d<0;}).length);
  set('lc-s-soon',latest.filter(x=>{const d=lcDueDays(x);return d!=null&&d>=0&&d<=30;}).length);
  set('lc-s-att',latest.filter(x=>x.outcome==='attention'||x.outcome==='refused'||x.status==='error').length);
  set('lc-s-pend',lcRows.filter(x=>x.status==='pending').length);
  let rows=latest.filter(x=>!q||[x.first_names,x.last_name,(x.covase_onboarding_cases||{}).client_name,(x.covase_onboarding_cases||{}).case_ref].join(' ').toLowerCase().includes(q));
  if(show==='due')rows=rows.filter(x=>{const d=lcDueDays(x);return d!=null&&d<=30;});
  if(show==='att')rows=rows.filter(x=>x.outcome==='attention'||x.outcome==='refused'||x.status==='error');
  rows.sort((a,b)=>(a.next_check_due||'9999')<(b.next_check_due||'9999')?-1:1);
  if(!rows.length){el.innerHTML='<div class="empty-state"><div class="empty-title">No checks yet</div><div class="empty-sub">Checks appear here once a driver uses their link or you run one from a case.</div></div>';return;}
  el.innerHTML=`<table class="lc-tbl"><thead><tr><th>Name</th><th>Who</th><th>Client</th><th>Case</th><th>Result</th><th>Points</th><th>Checked</th><th>Next check due</th><th></th></tr></thead><tbody>`+
    rows.map(x=>{const c=x.covase_onboarding_cases||{},d=lcDueDays(x);
      const due=x.next_check_due?`<span style="${d<0?'color:#b42318;font-weight:600':d<=30?'color:#b54708;font-weight:600':''}">${esc(fmtUK(x.next_check_due))}${d<0?' (overdue)':''}</span>`:'—';
      return `<tr><td>${esc((x.first_names||'')+' '+(x.last_name||''))}</td><td>${x.person==='nominee'?'Nominee':'Driver'}</td><td>${esc(c.client_name||'')}</td><td><a onclick="lcOpenCase('${esc(x.case_id)}')" style="cursor:pointer">${esc(c.case_ref||'')}</a></td><td>${esc(lcStatusText(x))}${x.outcome_note?'<div class="onb-hint">'+esc(x.outcome_note)+'</div>':''}</td><td>${x.status==='checked'?esc(String(x.penalty_points??0)):''}</td><td>${x.checked_at?esc(fmtUK(String(x.checked_at).slice(0,10))):''}</td><td>${due}</td>
        <td>${x.person==='driver'&&d!=null&&d<=30?`<button class="btn btn-edit" onclick="lcRecheckLink('${esc(x.case_id)}')">🔗 New link</button>`:''}</td></tr>`;}).join('')+'</tbody></table>';
}
async function lcRecheckLink(caseId){
  if(!onbLoaded)await loadOnboarding().catch(()=>{});
  await onbCopyConsentLink(caseId);
}
function lcOpenCase(caseId){showView('onboarding');setTimeout(async()=>{if(!onbLoaded)await loadOnboarding();openEditOnb(caseId);},300);}
function lcBillRows(){
  const m=document.getElementById('lc-month')?.value||'';
  return lcRows.filter(x=>x.status==='checked'&&x.check_id!=null&&String(x.checked_at||'').slice(0,7)===m).sort((a,b)=>a.checked_at<b.checked_at?-1:1);
}
function renderLicenceBilling(){
  const el=document.getElementById('lc-bill');if(!el)return;const rows=lcBillRows();
  if(!rows.length){el.innerHTML='<div class="onb-hint">No charged checks in this month.</div>';return;}
  const by={};rows.forEach(x=>{const k=(x.covase_onboarding_cases||{}).client_name||'(no client)';by[k]=by[k]||{n:0,cost:0,re:0};by[k].n++;by[k].cost+=Number(x.unit_price_pence||0);by[k].re+=Number(x.recharge_pence||0);});
  el.innerHTML=`<table class="lc-tbl"><thead><tr><th>Client</th><th>Checks</th><th>Cost to us</th><th>To recharge</th></tr></thead><tbody>`+
    Object.entries(by).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v.n}</td><td>${lcPence(v.cost)}</td><td>${lcPence(v.re)}</td></tr>`).join('')+'</tbody></table>';
}
function lcBillingCsv(){
  const rows=lcBillRows();if(!rows.length){toast('Nothing to export for that month','error');return;}
  const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const lines=[['Date checked','Client','Case','Name','Who','Orbis check id','Cost','Recharge'].map(q).join(',')].concat(rows.map(x=>{const c=x.covase_onboarding_cases||{};
    return [fmtUK(String(x.checked_at).slice(0,10)),c.client_name,c.case_ref,(x.first_names||'')+' '+(x.last_name||''),x.person==='nominee'?'Nominee':'Driver',x.check_id,(Number(x.unit_price_pence||0)/100).toFixed(2),(Number(x.recharge_pence||0)/100).toFixed(2)].map(q).join(',');}));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/csv'}));a.download=fnJoin('licence checks',(typeof billMonthName==='function'&&billMonthName(document.getElementById('lc-month').value))||document.getElementById('lc-month').value||fnDate())+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
async function lcReconcile(){
  try{const j=await lcCall({action:'reconcile'});toast(j.reconciled?('Finished '+j.reconciled+' waiting check'+(j.reconciled===1?'':'s')):'Nothing was waiting','success');await loadLicenceChecks();}
  catch(e){toast('Couldn\'t finish them: '+e.message,'error');}
}

window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{'licence-checks':loadLicenceChecks});
RT_TABLES.covase_check_invites=()=>{if(onbLoaded)loadOnboarding();if(lcLoaded)loadLicenceChecks();};
