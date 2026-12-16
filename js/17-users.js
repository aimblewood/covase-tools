// ─── USERS + ACCOUNT (logins-plan.md step 2; invites 3 Dec 2026) ───
// Account strip at the foot of the sidebar (name, change password, sign out).
// Users screen (admins only): invite people, choose what they can use, send
// reset links, switch accounts off. Nobody is ever given a password: the n8n
// "Covase — User Admin" workflow emails a one-off link (welcome.html) and the
// person chooses their own. Modules and role are plain profile updates allowed
// to admins by RLS. Ticks hide sidebar items and block opening those screens —
// screen level, not data level. Two ticks aren't screens in the sidebar:
//   settings  = ⚙ Settings (email templates, reply agents, set-up lists)
//   customise = 🎨 Customise look (organise sidebar, fonts, edit mode, card designs,
//               dashboard widgets) — a separate tick (can_customise), admins always.
// Admins and "Everything" logins get Settings. Two-step sign-in is a per-login
// tick too (mfa_required, enforced in the database).
const USR_EXTRA_PERMS=[['settings','⚙','Settings — email templates, reply agents and other set-up']];
// 'customise' is its own switch (covase_profiles.can_customise), never part of "Everything":
// Simon wants it for himself only for now. Admins always have it.
function usrPermLabel(k){const x=USR_EXTRA_PERMS.find(e=>e[0]===k);return x?x[2].split(' — ')[0]:(SB_ITEMS[k]?sbLabel(k):k);}

// ── Account strip + what this person may change ──
function covaseRenderAccountChip(){
  const me=window.covaseMe,can=k=>typeof covaseCanSee==='function'&&covaseCanSee(k);
  const cust=!!me&&can('customise'),sett=!!me&&can('settings');
  document.body.classList.toggle('no-customise',!cust);
  const ct=document.getElementById('sb-customise-toggle'),st=document.getElementById('sb-settings-toggle'),cp=document.getElementById('config-panel');
  if(ct)ct.style.display=cust?'':'none';
  if(cp&&!cust)cp.classList.remove('open');
  if(st)st.style.display=sett?'':'none';
  const el=document.getElementById('auth-chip');if(!el)return;
  const initials=me?String(me.full_name||me.email).split(/[\s@.]+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join(''):'?';
  el.innerHTML=me
    ?`<div class="sb-acc-row" title="Signed in as ${esc(me.full_name||me.email)}"><span class="sb-acc-av">${esc(initials)}</span><span class="sb-label sb-acc-name">${esc(me.full_name||me.email)}${me.role==='admin'?' <span class="sb-acc-role">admin</span>':''}</span></div><div class="sb-label sb-acc-links"><a onclick="openChangePassword()">Change password</a> · <a onclick="covaseSignOut()">Sign out</a></div>`
    :`<div class="sb-acc-row"><span class="sb-acc-av">?</span><span class="sb-label sb-acc-links"><a onclick="covaseShowLogin()">Sign in</a></span></div>`;
}

lsInjectModal('pw-modal',`
  <div class="modal-header"><div class="modal-title">Change your password</div><button class="modal-close" onclick="document.getElementById('pw-modal').classList.remove('open')">✕</button></div>
  <form id="pw-form" method="post" action="#" onsubmit="saveMyPassword(event);return false" autocomplete="on">
  <div class="modal-body">
    <input type="email" id="pw-user" name="username" autocomplete="username" readonly style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0" tabindex="-1" aria-hidden="true">
    <div class="form-field"><label for="pw-new">New password (10+ characters)</label><input type="password" id="pw-new" name="new-password" autocomplete="new-password" minlength="10" required></div>
    <div class="form-field"><label for="pw-new2">New password again</label><input type="password" id="pw-new2" name="confirm-password" autocomplete="new-password" minlength="10" required></div>
  </div>
  <div class="modal-footer"><button type="button" class="btn-secondary-modal" onclick="document.getElementById('pw-modal').classList.remove('open')">Cancel</button><button type="submit" class="btn-primary-modal">Change password</button></div>
  </form>`);
function openChangePassword(){['pw-new','pw-new2'].forEach(id=>document.getElementById(id).value='');document.getElementById('pw-user').value=(window.covaseMe||{}).email||'';document.getElementById('pw-modal').classList.add('open');setTimeout(()=>document.getElementById('pw-new').focus(),50);}
async function saveMyPassword(ev){
  if(ev&&ev.preventDefault)ev.preventDefault();
  const a=document.getElementById('pw-new').value,b=document.getElementById('pw-new2').value;
  if(a.length<10){toast('At least 10 characters','error');return;}if(a!==b){toast('The two passwords don\'t match','error');return;}
  try{await covaseAuthWait();const {url,key}=covaseAuthBase();
    const r=await fetch(url+'/auth/v1/user',{method:'PUT',headers:{apikey:key,Authorization:'Bearer '+covaseAuthToken(),'Content-Type':'application/json'},body:JSON.stringify({password:a})});
    const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.msg||j.error_description||j.error||('HTTP '+r.status));
    await covaseRememberLogin((window.covaseMe||{}).email||'',a,(window.covaseMe||{}).full_name);
    document.getElementById('pw-modal').classList.remove('open');toast('Password changed','success');}
  catch(e){toast('Couldn\'t change it: '+e.message,'error');}
}

// ── Screen gating ──
{const _showView=showView;showView=function(id,el){
  if(((typeof SB_ITEMS!=='undefined'&&SB_ITEMS[id])||id==='settings')&&!covaseCanSee(id)){toast('You don\'t have access to that part of Covase Tools','error');return;}
  if(id!=='settings'){const st=document.getElementById('sb-settings-toggle');if(st)st.classList.remove('active');}
  return _showView.apply(this,arguments);
};}
// Visual changes are shared by everyone, so only people given 🎨 Customise look may open them.
['openSbOrganiser','openFontEditor','openHireCardDesigner','openMvCardDesigner','openFineCardDesigner','toggleEditMode','hdMove','hdRemove','hdAddChart','hdAddList','hdReset','hdEdOpen'].forEach(fn=>{
  const orig=window[fn];if(typeof orig!=='function')return;
  window[fn]=function(){
    if(fn==='toggleEditMode'&&typeof feMode!=='undefined'&&feMode)return orig.apply(this,arguments); // always allow switching it off
    if(!covaseCanSee('customise')){toast('Customising the look isn\'t switched on for your login — ask Simon','error');return;}
    return orig.apply(this,arguments);
  };
});

// ── Users screen ──
let usrRows=[],usrEdit=null,usrAccounts=[];
function usrAccName(id){const a=(usrAccounts||[]).find(x=>x.id===id);return a?a.company_name:(id||'no company');}
// Client logins (Dec 2026): the client portal only, tied to one company; no internal screens.
function usrRoleChanged(){const cl=document.getElementById('usr-role').value==='client',ad=document.getElementById('usr-role').value==='admin';document.getElementById('usr-cust-wrap').style.display=cl||ad?'none':'';document.getElementById('usr-batch-wrap').style.display=cl?'none':'';document.getElementById('usr-acc-wrap').style.display=cl?'':'none';document.getElementById('usr-ticks-wrap').style.display=cl?'none':'';}
function usrModuleList(){
  // Sidebar items grouped as in the standard layout; buttons/disabled/Users itself left out.
  const used=new Set(),groups=[];
  (DEFAULT_SB_LAYOUT.sections||[]).forEach(sec=>{
    const items=sec.items.filter(k=>SB_ITEMS[k]&&!SB_ITEMS[k].button&&!SB_ITEMS[k].disabled&&k!=='users'&&k!=='patch-notes');
    items.forEach(k=>used.add(k));if(items.length)groups.push([sec.label,items]);
  });
  const rest=Object.keys(SB_ITEMS).filter(k=>!used.has(k)&&!SB_ITEMS[k].button&&!SB_ITEMS[k].disabled&&k!=='users'&&k!=='patch-notes');
  if(rest.length)groups.push(['Other',rest]);
  groups.push(['Settings and look',USR_EXTRA_PERMS.map(e=>e[0])]);
  return groups;
}
function usrModuleTicks(sel){
  const all=!Array.isArray(sel);
  return `<label class="usr-all"><input type="checkbox" id="usr-all" ${all?'checked':''} onchange="document.getElementById('usr-mods').style.display=this.checked?'none':''"> Everything (including new modules as they're added)</label>
  <div id="usr-mods" class="usr-mods" style="${all?'display:none':''}">${usrModuleList().map(([g,items])=>`<div class="usr-group"><div class="usr-group-label">${esc(g)}</div>${items.map(k=>{const x=USR_EXTRA_PERMS.find(e=>e[0]===k);return `<label${x?' class="usr-wide"':''}><input type="checkbox" class="usr-mod" value="${esc(k)}" ${!all&&sel.includes(k)?'checked':''}> ${x?x[1]:(SB_ITEMS[k].icon||'')} ${esc(x?x[2]:sbLabel(k))}</label>`;}).join('')}</div>`).join('')}</div>`;
}
function usrReadModules(){if(document.getElementById('usr-all').checked)return null;return [...document.querySelectorAll('.usr-mod:checked')].map(x=>x.value);}

lsInjectView('view-users',`
  <div class="topbar"><h1>Users</h1>
    <button class="topbar-btn" onclick="loadUsers()">↻ Refresh</button>
    <button class="topbar-btn primary" onclick="openUserModal()">+ Invite someone</button></div>
  <div class="content" style="max-width:1000px"><div id="usr-list"><div class="loading">Loading…</div></div></div>`);

async function loadUsers(){
  const el=document.getElementById('usr-list');if(!el)return;
  if(!window.covaseMe||window.covaseMe.role!=='admin'){el.innerHTML='<div class="empty-state"><div class="empty-title">Admins only</div><div class="empty-sub">Sign in as an admin to manage users.</div></div>';return;}
  try{
    [usrRows,usrAccounts]=await Promise.all([sbReq('covase_profiles?select=*&order=full_name.asc.nullslast'),sbReq('covase_accounts?select=id,company_name&order=company_name.asc&limit=5000').catch(()=>[])]);
    el.innerHTML=`<table class="usr-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Can see</th><th></th></tr></thead><tbody>${usrRows.map(u=>`<tr class="${u.active?'':'usr-off'}">
      <td>${esc(u.full_name||'—')}</td><td>${esc(u.email)}</td><td>${u.role==='admin'?'Admin':u.role==='client'?'Client':'User'}</td>
      <td>${u.role==='client'?'Client portal only · '+esc(usrAccName(u.account_id)):u.role==='admin'||!Array.isArray(u.modules)?'Everything':esc(u.modules.map(usrPermLabel).join(', ')||'Nothing')}${u.active?'':' · <strong>switched off</strong>'}${u.active&&!u.password_set_at?' · <span class="usr-pending">invited — hasn\'t chosen a password yet</span>':''}${u.role==='admin'||u.can_customise?' · 🎨 customise look':''}${u.mfa_required?' · 🔐 two-step sign-in':''}${u.can_batch_pdf?' · batch PDF':''}</td>
      <td class="usr-acts"><button class="btn btn-edit" onclick="openUserModal('${esc(u.user_id)}')">Edit</button>${!u.active?'':!u.password_set_at?`<button class="btn btn-edit" onclick="usrSendLink('${esc(u.user_id)}','resend_invite')">Resend invite</button>`:`<button class="btn btn-edit" onclick="usrSendLink('${esc(u.user_id)}','send_reset')">Send reset link</button>`}${u.mfa_required?`<button class="btn btn-edit" onclick="usrMfaReset('${esc(u.user_id)}')" title="For a lost or new phone: they set up their authenticator again at next sign-in">Reset two-step</button>`:''}${u.user_id===(window.covaseMe||{}).user_id?'':`<button class="btn ${u.active?'btn-danger':'btn-edit'}" onclick="usrSetActive('${esc(u.user_id)}',${!u.active})">${u.active?'Switch off':'Switch on'}</button>`}</td></tr>`).join('')}</tbody></table>`;
  }catch(e){el.innerHTML=`<div class="empty-state"><div class="empty-title">Couldn't load users</div><div class="empty-sub">${esc(e.message)}</div></div>`;}
}

lsInjectModal('usr-modal',`
  <div class="modal-header"><div class="modal-title" id="usr-title">Add user</div><button class="modal-close" onclick="document.getElementById('usr-modal').classList.remove('open')">✕</button></div>
  <div class="modal-body">
    <div class="form-row"><div class="form-field"><label>Name</label><input id="usr-name"></div><div class="form-field"><label>Work email</label><input id="usr-email" type="email"></div></div>
    <div class="form-row"><div class="form-field"><label>Role</label><select id="usr-role" onchange="usrRoleChanged()"><option value="user">User</option><option value="admin">Admin (sees everything, manages users)</option><option value="client">Client (client portal only)</option></select></div></div>
    <div class="form-row" id="usr-acc-wrap" style="display:none"><div class="form-field"><label>Company (they only ever see this company's drivers)</label><select id="usr-acc"></select></div></div>
    <div class="notes-box" id="usr-note">They'll get an email from you with a link to choose their own password (the link lasts 7 days). Staff links open Covase Tools; client links open the client portal.</div>
    <div class="form-section-label">Security and look</div>
    <label class="usr-switch"><input type="checkbox" id="usr-mfa"> 🔐 Two-step sign-in — they enter a code from an authenticator app on their phone after their password</label>
    <label class="usr-switch" id="usr-cust-wrap"><input type="checkbox" id="usr-cust"> 🎨 Customise look — sidebar, fonts, edit mode, card designs and dashboard widgets (changes apply for everyone)</label>
    <label class="usr-switch" id="usr-batch-wrap"><input type="checkbox" id="usr-batch"> Batch PDF — a button on the Invoices screen that puts a range of invoice numbers into one PDF, and remembers where the last batch stopped</label>
    <div id="usr-ticks-wrap"><div class="form-section-label">Which parts of Covase Tools they can use</div>
    <div id="usr-ticks"></div></div>
  </div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="document.getElementById('usr-modal').classList.remove('open')">Cancel</button><button class="btn-primary-modal" id="usr-save" onclick="saveUser()">Save</button></div>`,true);

function openUserModal(id){
  const u=id?usrRows.find(x=>x.user_id===id):null;usrEdit=u?u.user_id:null;
  document.getElementById('usr-title').textContent=u?'Edit '+(u.full_name||u.email):'Invite someone';
  document.getElementById('usr-note').style.display=u?'none':'';document.getElementById('usr-save').textContent=u?'Save':'Send invite';
  document.getElementById('usr-name').value=u?u.full_name||'':'';
  const em=document.getElementById('usr-email');em.value=u?u.email:'';em.disabled=!!u;
  document.getElementById('usr-role').value=u?u.role:'user';
  document.getElementById('usr-mfa').checked=!!(u&&u.mfa_required);document.getElementById('usr-cust').checked=!!(u&&u.can_customise);document.getElementById('usr-batch').checked=!!(u&&u.can_batch_pdf);
  document.getElementById('usr-ticks').innerHTML=usrModuleTicks(u&&u.role!=='client'?u.modules:null);
  document.getElementById('usr-acc').innerHTML='<option value="">Choose…</option>'+(usrAccounts||[]).map(a=>`<option value="${esc(a.id)}">${esc(a.company_name||a.id)}</option>`).join('');
  document.getElementById('usr-acc').value=u&&u.account_id?u.account_id:'';
  usrRoleChanged();
  document.getElementById('usr-modal').classList.add('open');
}
async function usrHook(body){
  await covaseAuthWait();
  const r=await fetch(COVASE_USER_ADMIN_HOOK,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,token:covaseAuthToken()})});
  if(r.status===404)throw new Error('the user admin workflow is not switched on in n8n yet');
  const j=await r.json().catch(()=>({}));if(!j.ok)throw new Error(j.error||('HTTP '+r.status));return j;
}
async function saveUser(){
  const name=document.getElementById('usr-name').value.trim(),role=document.getElementById('usr-role').value,client=role==='client',modules=client?[]:usrReadModules(),account_id=client?document.getElementById('usr-acc').value:null;
  const mfa_required=document.getElementById('usr-mfa').checked,can_customise=role==='user'&&document.getElementById('usr-cust').checked,can_batch_pdf=!client&&document.getElementById('usr-batch').checked;
  if(client&&!account_id){toast('Choose their company','error');return;}
  if(!client&&Array.isArray(modules)&&!modules.length&&role!=='admin'&&!confirm('No modules ticked — they will be able to sign in but see nothing. Carry on?'))return;
  const b=document.getElementById('usr-save');b.disabled=true;
  try{
    if(usrEdit){
      if(usrEdit===(window.covaseMe||{}).user_id&&role!=='admin'){toast('You can\'t remove your own admin role','error');return;}
      await sbReq('covase_profiles?user_id=eq.'+encodeURIComponent(usrEdit),{method:'PATCH',body:{full_name:name||null,role,modules,account_id,mfa_required,can_customise,can_batch_pdf,updated_at:new Date().toISOString()},prefer:'return=minimal'});
      if(usrEdit===(window.covaseMe||{}).user_id&&mfa_required&&!(window.covaseMe||{}).mfa_required)toast('Two-step sign-in is on for you — you\'ll set it up next time you sign in','info');
      toast('Saved — applies next time they open Covase Tools','success');
    }else{
      const email=document.getElementById('usr-email').value.trim();
      if(!name){toast('Add their name — it goes in the invite email','error');return;}
      const j=await usrHook({action:'invite',full_name:name,email,role,modules,account_id});
      if(j.user_id&&(mfa_required||can_customise||can_batch_pdf))await sbReq('covase_profiles?user_id=eq.'+encodeURIComponent(j.user_id),{method:'PATCH',body:{mfa_required,can_customise,can_batch_pdf},prefer:'return=minimal'}).catch(e=>toast('Invite sent, but the two-step / customise / batch PDF setting didn\'t save — edit them again: '+e.message,'error'));
      if(j.emailed===false)usrShowLink(email,j.link,'invite');
      else toast('Invite sent to '+email,'success');
    }
    document.getElementById('usr-modal').classList.remove('open');loadUsers();
  }catch(e){toast('Couldn\'t save: '+e.message,'error');}
  finally{b.disabled=false;}
}
// If the email couldn't be sent, show the link so Simon can pass it on another way.
lsInjectModal('usr-link-modal',`
  <div class="modal-header"><div class="modal-title">Email didn't go — send them this link</div><button class="modal-close" onclick="document.getElementById('usr-link-modal').classList.remove('open')">✕</button></div>
  <div class="modal-body"><div class="notes-box" id="usr-link-note"></div><div class="form-field"><label>Their link (works once)</label><input id="usr-link" readonly onclick="this.select()"></div></div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="document.getElementById('usr-link-modal').classList.remove('open')">Close</button><button class="btn-primary-modal" onclick="navigator.clipboard.writeText(document.getElementById('usr-link').value).then(()=>toast('Link copied','success'))">Copy link</button></div>`);
function usrShowLink(email,link,kind){
  document.getElementById('usr-link-note').textContent=`The login for ${email} is ready, but the email to them didn't send. Copy this link and send it to them yourself (Teams, text, your own email). ${kind==='invite'?'It lasts 7 days.':'It lasts 24 hours.'}`;
  document.getElementById('usr-link').value=link||'';document.getElementById('usr-link-modal').classList.add('open');
}
async function usrSendLink(id,action){
  const u=usrRows.find(x=>x.user_id===id)||{},who=u.full_name||u.email;
  if(!confirm(action==='resend_invite'?`Send ${who} a new invite email? Any earlier link stops working.`:`Email ${who} a link to choose a new password? Their current password keeps working until they use it.`))return;
  try{const j=await usrHook({action,user_id:id});
    if(j.emailed===false)usrShowLink(u.email,j.link,action==='resend_invite'?'invite':'reset');
    else toast((action==='resend_invite'?'Invite':'Reset link')+' sent to '+u.email,'success');}
  catch(e){toast('Couldn\'t send it: '+e.message,'error');}
}
async function usrMfaReset(id){
  const u=usrRows.find(x=>x.user_id===id)||{};
  if(!confirm(`Reset two-step sign-in for ${u.full_name||u.email}? Their authenticator stops working and they set it up again (new QR code) next time they sign in. Use this for a lost or new phone.`))return;
  try{const j=await usrHook({action:'mfa_reset',user_id:id});toast(j.removed?'Two-step reset — they\'ll set it up again at next sign-in':'They hadn\'t set it up yet — nothing to reset','success');}
  catch(e){toast('Couldn\'t reset: '+e.message,'error');}
}
async function usrSetActive(id,active){
  const u=usrRows.find(x=>x.user_id===id)||{};
  if(!confirm((active?'Switch on ':'Switch off ')+(u.full_name||u.email)+'?'+(active?'':' They will be signed out and unable to sign in.')))return;
  try{await usrHook({action:'set_active',user_id:id,active});toast(active?'Switched on':'Switched off','success');loadUsers();}
  catch(e){toast('Failed: '+e.message,'error');}
}
window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{users:loadUsers});
covaseRenderAccountChip();
