// ─── SIGN-IN (logins-plan.md; Supabase Auth, email + password) ───
// Loaded FIRST. Every database call (sbReq) awaits covaseAuthWait() and sends
// the signed-in person's token instead of the shared key, so once the lock is
// on (step 4) only members get data. Until then COVASE_AUTH.required is false:
// the app works exactly as before, and signing in (Settings → Sign in) is
// optional — it just switches calls to your token and unlocks the Users screen.
// Step 4 = set required:true and fill url + anonKey here (the anon key is only
// safe in this public repo once the database is locked).
const COVASE_AUTH={required:true,url:'https://nlvlyfdsvgrdlcqksafb.supabase.co',anonKey:'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5sdmx5ZmRzdmdyZGxjcWtzYWZiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTM4MDA0MjAsImV4cCI6MjA2OTM3NjQyMH0.MLg9xi2mOVSk6vQQxnlMBr58yVbUwzOrjNydsN_tWzg'}; // step 4 (lock on): public anon key is safe now — it reaches nothing without a member sign-in
const COVASE_USER_ADMIN_HOOK='https://covase.app.n8n.cloud/webhook/covase-user-admin';
const COVASE_KEY_MAP={ors_api_key:'covase_ors_api_key',idealpc_key:'covase_idealpc_key',tile_url:'covase_tile_url',tile_attribution:'covase_tile_attribution',mapbox_key:'covase_mapbox_key'};
window.covaseMe=null; // {user_id,email,full_name,role,modules,active}

function covaseAuthBase(){
  const url=(localStorage.getItem('covase_sb_url')||COVASE_AUTH.url||'').replace(/\/+$/,'');
  const key=localStorage.getItem('covase_sb_key')||COVASE_AUTH.anonKey||'';
  return {url,key};
}
function covaseSession(){try{return JSON.parse(localStorage.getItem('covase_session')||'null');}catch(e){return null;}}
function covaseSaveSession(s){if(s)localStorage.setItem('covase_session',JSON.stringify(s));else localStorage.removeItem('covase_session');}
function covaseAuthToken(){const s=covaseSession();return s&&s.access_token&&(s.expires_at||0)*1000>Date.now()+15000?s.access_token:null;}
function covaseStoreTokens(j){
  const s={access_token:j.access_token,refresh_token:j.refresh_token,expires_at:j.expires_at||Math.floor(Date.now()/1000)+(j.expires_in||3600),user:{id:j.user&&j.user.id,email:j.user&&j.user.email}};
  covaseSaveSession(s);document.documentElement.classList.remove('covase-locked');
  try{if(window._rtClient&&window._rtClient.realtime)window._rtClient.realtime.setAuth(s.access_token);}catch(e){}
  return s;
}
let _covaseRefreshing=null;
function covaseAuthRefresh(){
  if(_covaseRefreshing)return _covaseRefreshing;
  _covaseRefreshing=(async()=>{
    const s=covaseSession(),{url,key}=covaseAuthBase();
    if(!s||!s.refresh_token||!url||!key)return false;
    try{
      const r=await fetch(url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:s.refresh_token})});
      if(!r.ok){if(r.status===400||r.status===401){covaseSaveSession(null);window.covaseMe=null;}return false;}
      covaseStoreTokens(await r.json());return true;
    }catch(e){return false;}
  })().finally(()=>{_covaseRefreshing=null;});
  return _covaseRefreshing;
}
let _covaseWaiters=[];
async function covaseAuthWait(){
  await _covaseAuthWaitToken();
  await covaseMfaGate();
}
async function _covaseAuthWaitToken(){
  const s=covaseSession();
  if(covaseAuthToken()){
    if(s.expires_at*1000<Date.now()+120000)await covaseAuthRefresh(); // top up early
    return;
  }
  if(s&&s.refresh_token&&await covaseAuthRefresh())return;
  if(!COVASE_AUTH.required||window.COVASE_NO_AUTO_LOGIN){document.documentElement.classList.remove('covase-locked');return;}
  covaseShowLogin();
  await new Promise(r=>_covaseWaiters.push(r));
}

// ── Two-step sign-in (Simon, 3 Dec 2026; phase-mfa-customise.sql) ──
// Per login: covase_profiles.mfa_required. The database only lets such a login
// reach data with a two-step ("aal2") session, so this is the friendly half: after
// the password, ask for the 6-digit code from an authenticator app — or, the first
// time, show a QR code to set one up. Supabase Auth MFA (TOTP) through plain fetch.
// Admins can clear someone's authenticator (Users → Reset two-step) if a phone is lost.
let _covaseMfaOkFor=null,_covaseMfaWaiting=null,_covaseMfaDone=null,_covaseMfaFactor=null;
function covaseJwtAal(tok){try{return JSON.parse(atob(tok.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).aal||'aal1';}catch(e){return 'aal1';}}
async function covaseMfaGate(){
  const tok=covaseAuthToken(),s=covaseSession(),uid=s&&s.user&&s.user.id;
  if(!tok||!uid||_covaseMfaOkFor===uid)return;
  if(covaseJwtAal(tok)==='aal2'){_covaseMfaOkFor=uid;return;}
  if(_covaseMfaWaiting)return _covaseMfaWaiting;
  _covaseMfaWaiting=(async()=>{
    let prof=null;try{prof=(await covaseRest('covase_profiles?user_id=eq.'+encodeURIComponent(uid)+'&select=mfa_required'))[0];}catch(e){}
    if(!prof||!prof.mfa_required){_covaseMfaOkFor=uid;return;}
    if(window.COVASE_NO_AUTO_LOGIN)return; // welcome page: the next page asks for the code
    await covaseMfaPrompt();
    _covaseMfaOkFor=uid;
  })().finally(()=>{_covaseMfaWaiting=null;});
  return _covaseMfaWaiting;
}
function covaseMfaHeaders(){const {key}=covaseAuthBase();return {apikey:key,Authorization:'Bearer '+covaseAuthToken(),'Content-Type':'application/json'};}
async function covaseMfaPrompt(){
  covaseShowLogin();covaseShowPanel('mfa');
  const close=document.getElementById('auth-close');if(close)close.style.display='none';
  const {url}=covaseAuthBase(),m=document.getElementById('auth-m-msg'),setup=document.getElementById('auth-m-setup'),intro=document.getElementById('auth-m-intro');
  m.textContent='';setup.innerHTML='';
  try{
    const u=await (await fetch(url+'/auth/v1/user',{headers:covaseMfaHeaders()})).json();
    const totp=(u.factors||[]).filter(f=>f.factor_type==='totp');
    const ok=totp.find(f=>f.status==='verified');
    if(ok){_covaseMfaFactor=ok.id;intro.textContent='Enter the 6-digit code from your authenticator app.';}
    else{
      for(const f of totp)await fetch(url+'/auth/v1/factors/'+f.id,{method:'DELETE',headers:covaseMfaHeaders()}).catch(()=>{});
      const r=await fetch(url+'/auth/v1/factors',{method:'POST',headers:covaseMfaHeaders(),body:JSON.stringify({factor_type:'totp',friendly_name:'Authenticator '+new Date().toISOString().slice(0,16),issuer:'Covase'})});
      const j=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(j.msg||j.error_description||j.error||('HTTP '+r.status));
      _covaseMfaFactor=j.id;
      intro.innerHTML='Two-step sign-in is switched on for your login. Scan this with an authenticator app on your phone (Microsoft Authenticator, Google Authenticator, 1Password…), then type the 6-digit code it shows.';
      const sec=(j.totp&&j.totp.secret)||'';
      setup.innerHTML=(j.totp&&j.totp.qr_code?`<img class="auth-qr" alt="QR code" src="${j.totp.qr_code.replace(/"/g,'%22')}">`:'')+(sec?`<div class="auth-note">Can't scan it? Add this key by hand:<br><code class="auth-secret">${sec.replace(/(.{4})/g,'$1 ').trim()}</code></div>`:'');
    }
  }catch(e){m.textContent='Two-step sign-in couldn\'t start: '+e.message+'. Sign out and try again, or ask Simon.';}
  setTimeout(()=>document.getElementById('auth-m-code')?.focus(),50);
  await new Promise(r=>{_covaseMfaDone=r;});
}
async function covaseMfaSubmit(ev){
  if(ev&&ev.preventDefault)ev.preventDefault();
  const b=document.getElementById('auth-m-go'),m=document.getElementById('auth-m-msg'),code=document.getElementById('auth-m-code').value.replace(/\D/g,'');
  if(code.length!==6){m.textContent='The code is 6 digits';return false;}
  if(!_covaseMfaFactor){m.textContent='Sign out and try again';return false;}
  b.disabled=true;m.textContent='Checking…';
  try{
    const {url}=covaseAuthBase();
    const c=await fetch(url+'/auth/v1/factors/'+_covaseMfaFactor+'/challenge',{method:'POST',headers:covaseMfaHeaders(),body:'{}'});
    const cj=await c.json().catch(()=>({}));if(!c.ok)throw new Error(cj.msg||cj.error||('HTTP '+c.status));
    const v=await fetch(url+'/auth/v1/factors/'+_covaseMfaFactor+'/verify',{method:'POST',headers:covaseMfaHeaders(),body:JSON.stringify({challenge_id:cj.id,code})});
    const vj=await v.json().catch(()=>({}));
    if(!v.ok)throw new Error(/invalid|expired|incorrect/i.test(vj.msg||vj.error_description||vj.error||'')?'That code didn\'t work — check the time on your phone and try the next one':(vj.msg||vj.error||('HTTP '+v.status)));
    covaseStoreTokens(vj);
    document.getElementById('auth-m-code').value='';m.textContent='';
    covaseHideLogin();
    const d=_covaseMfaDone;_covaseMfaDone=null;if(d)d();
  }catch(e){m.textContent=e.message;}
  finally{b.disabled=false;}
  return false;
}
// Keep the session topped up while the page is open.
setInterval(()=>{const s=covaseSession();if(s&&s.refresh_token&&(s.expires_at||0)*1000<Date.now()+300000)covaseAuthRefresh();},60000);

async function covaseRest(path,opts){
  const {url,key}=covaseAuthBase(),tok=covaseAuthToken();
  const r=await fetch(url+'/rest/v1/'+path,{method:(opts&&opts.method)||'GET',headers:{apikey:key,Authorization:'Bearer '+(tok||key),'Content-Type':'application/json',Prefer:'return=representation'},body:opts&&opts.body?JSON.stringify(opts.body):undefined});
  if(!r.ok)throw new Error(await r.text());const t=await r.text();return t?JSON.parse(t):[];
}
async function covaseLoadMe(){
  const s=covaseSession();if(!s||!s.user||!s.user.id){window.covaseMe=null;return null;}
  const rows=await covaseRest('covase_profiles?user_id=eq.'+encodeURIComponent(s.user.id)+'&select=*');
  window.covaseMe=rows&&rows[0]&&rows[0].active?rows[0]:null;
  // Client logins (portal users, Simon 1 Dec 2026) belong on the client portal, never the internal screens.
  if(window.covaseMe&&window.covaseMe.role==='client'&&!window.COVASE_PORTAL){location.replace(/^(orbis|tools)\./i.test(location.hostname)?'https://portal.covase.co.uk/':'client-portal.html');}
  return window.covaseMe;
}
// Shared browser keys (ORS, Ideal Postcodes, map tiles): the central copy wins.
async function covaseLoadSharedKeys(){
  try{const rows=await covaseRest('covase_app_settings?key=eq.browser_keys&select=value');const v=rows&&rows[0]&&rows[0].value;
    if(v)Object.entries(COVASE_KEY_MAP).forEach(([k,ls])=>{if(v[k])localStorage.setItem(ls,v[k]);});}catch(e){}
}
async function covaseSignIn(email,password){
  const {url,key}=covaseAuthBase();
  if(!url||!key)throw new Error('This browser has no database connection set up yet');
  const r=await fetch(url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email:String(email).trim().toLowerCase(),password})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(/invalid/i.test(j.error_description||j.msg||j.error||'')?'Email or password not recognised':(j.error_description||j.msg||j.error||'Sign-in failed'));
  covaseStoreTokens(j);
  if(!window.COVASE_NO_AUTO_LOGIN)await covaseMfaGate();
  const me=await covaseLoadMe().catch(()=>null);
  if(!me){await covaseSignOut(true);throw new Error('This login has no access to Covase Tools — ask Simon');}
  await covaseLoadSharedKeys();
  covaseAfterAuthChange();
  const w=_covaseWaiters;_covaseWaiters=[];w.forEach(f=>f());
  covaseHideLogin();
  return me;
}
async function covaseSignOut(quiet){
  const {url,key}=covaseAuthBase(),tok=covaseAuthToken();
  if(tok&&url)fetch(url+'/auth/v1/logout',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+tok}}).catch(()=>{});
  covaseSaveSession(null);window.covaseMe=null;
  if(quiet)return;
  if(COVASE_AUTH.required){location.reload();return;}
  covaseAfterAuthChange();
}
function covaseAfterAuthChange(){
  try{if(typeof renderSidebar==='function'&&typeof sbLayout!=='undefined'&&sbLayout)renderSidebar();}catch(e){}
  try{if(typeof covaseRenderAccountChip==='function')covaseRenderAccountChip();}catch(e){}
}
// Which sidebar modules this person may open. Not signed in (only possible
// before the lock): everything except Users.
function covaseCanSee(k){
  const me=window.covaseMe;
  if(k==='users')return !!(me&&me.role==='admin');
  if(k==='patch-notes')return true; // what's new is for everyone; each note is filtered by the screen it is about
  // Changing the shared look is never implied by "Everything" — admins, or a login given it by hand (Simon, 3 Dec 2026).
  if(k==='customise')return !!(me&&(me.role==='admin'||me.can_customise));
  if(!me||me.role==='admin')return true;
  return !Array.isArray(me.modules)||me.modules.includes(k);
}

// ── Sign-in screen ──
// Real <form>s with username / current-password / new-password fields and submit
// buttons, so browsers and password managers (1Password, Bitwarden, iCloud Keychain…)
// recognise them, fill them and offer to save (Simon, 3 Dec 2026). Chrome/Edge are
// also told directly via the Credential Management API after a good sign-in.
function covaseShowLogin(){
  let el=document.getElementById('auth-overlay');
  if(!el){
    el=document.createElement('div');el.id='auth-overlay';
    el.innerHTML=`<div class="auth-card">
      <button type="button" class="auth-close" id="auth-close" onclick="covaseHideLogin()" title="Close">✕</button>
      <div class="auth-brand">Covase Tools</div>
      <form id="auth-signin" method="post" action="#" onsubmit="return covaseLoginSubmit(event)" autocomplete="on">
        <label for="auth-email">Email</label><input id="auth-email" name="username" type="email" autocomplete="username" autocapitalize="off" spellcheck="false" required>
        <label for="auth-pw">Password</label><input id="auth-pw" name="password" type="password" autocomplete="current-password" required>
        <button class="auth-btn" id="auth-go" type="submit">Sign in</button>
        <div class="auth-msg" id="auth-msg"></div>
        <a class="auth-link auth-forgot" onclick="covaseShowPanel('forgot')">Forgotten your password?</a>
      </form>
      <form id="auth-forgot" method="post" action="#" onsubmit="return covaseForgotSubmit(event)" style="display:none">
        <div class="auth-note">Enter your email and we'll send you a link to choose a new password.</div>
        <label for="auth-f-email">Email</label><input id="auth-f-email" name="username" type="email" autocomplete="username" autocapitalize="off" spellcheck="false" required>
        <button class="auth-btn" id="auth-f-go" type="submit">Email me a link</button>
        <div class="auth-msg" id="auth-f-msg"></div>
        <a class="auth-link" onclick="covaseShowPanel('signin')">Back to sign in</a>
      </form>
      <form id="auth-mfa" method="post" action="#" onsubmit="return covaseMfaSubmit(event)" style="display:none">
        <div class="auth-note" id="auth-m-intro">Enter the 6-digit code from your authenticator app.</div>
        <div id="auth-m-setup"></div>
        <label for="auth-m-code">Code</label><input id="auth-m-code" name="one-time-code" inputmode="numeric" pattern="[0-9 ]*" maxlength="7" autocomplete="one-time-code" required>
        <button class="auth-btn" id="auth-m-go" type="submit">Confirm</button>
        <div class="auth-msg" id="auth-m-msg"></div>
        <a class="auth-link" onclick="covaseSignOut()">Sign out</a>
      </form>
      <form id="auth-boot" method="post" action="#" onsubmit="return covaseBootstrapSubmit(event)" style="display:none">
        <div class="auth-note">Only for the very first (admin) account. Everyone else is invited from the Users screen.</div>
        <label for="auth-b-name">Your name</label><input id="auth-b-name" name="name" autocomplete="name">
        <label for="auth-b-email">Email</label><input id="auth-b-email" name="username" type="email" autocomplete="username">
        <label for="auth-b-pw">Choose a password (10+ characters)</label><input id="auth-b-pw" name="new-password" type="password" autocomplete="new-password">
        <label for="auth-b-pw2">Password again</label><input id="auth-b-pw2" name="confirm-password" type="password" autocomplete="new-password">
        <button class="auth-btn" id="auth-b-go" type="submit">Create admin account</button>
        <div class="auth-msg" id="auth-b-msg"></div>
        <a class="auth-link" onclick="covaseShowPanel('signin')">Back to sign in</a>
      </form>
    </div>`;
    document.body.appendChild(el);
  }
  document.getElementById('auth-close').style.display=COVASE_AUTH.required?'none':'';
  covaseShowPanel('signin');
  el.classList.add('open');setTimeout(()=>document.getElementById('auth-email')?.focus(),50);
  // Staff pages that load js/orbis-sky.js get the ORBIS night-sky sign-in; the client
  // portal and welcome page never load it, so clients keep the plain Covase box.
  if(window.orbisSky&&!window.COVASE_PORTAL)try{orbisSky.start(el);}catch(e){console.warn('ORBIS sky',e);}
  // The page started dark (no saved sign-in); the sign-in box now covers it, so lift that.
  document.documentElement.classList.remove('covase-locked');
}
function covaseHideLogin(){const el=document.getElementById('auth-overlay');if(el)el.classList.remove('open');}
function covaseShowPanel(which){
  ['signin','forgot','boot','mfa'].forEach(k=>{const f=document.getElementById('auth-'+k);if(f)f.style.display=k===which?'':'none';});
  if(which==='forgot'){const a=document.getElementById('auth-email'),b=document.getElementById('auth-f-email');if(a&&b&&!b.value)b.value=a.value;setTimeout(()=>b&&b.focus(),30);}
}
function covaseShowBootstrap(on){covaseShowPanel(on?'boot':'signin');} // old name, kept for safety
// Hand a good email + password to the browser's password manager where it supports it.
async function covaseRememberLogin(email,password,name){
  try{if(window.PasswordCredential&&navigator.credentials)await navigator.credentials.store(new PasswordCredential({id:String(email).trim().toLowerCase(),password,name:name||email}));}catch(e){}
}
async function covaseLoginSubmit(ev){
  if(ev&&ev.preventDefault)ev.preventDefault();
  const b=document.getElementById('auth-go'),m=document.getElementById('auth-msg');
  const email=document.getElementById('auth-email').value,pw=document.getElementById('auth-pw').value;
  b.disabled=true;m.textContent='Signing in…';
  try{const me=await covaseSignIn(email,pw);
    await covaseRememberLogin(email,pw,me.full_name);
    document.getElementById('auth-pw').value='';m.textContent='';
    if(typeof toast==='function')toast('Signed in as '+(me.full_name||me.email),'success');}
  catch(e){m.textContent=e.message;}
  finally{b.disabled=false;}
  return false;
}
async function covaseForgotSubmit(ev){
  if(ev&&ev.preventDefault)ev.preventDefault();
  const b=document.getElementById('auth-f-go'),m=document.getElementById('auth-f-msg'),email=document.getElementById('auth-f-email').value.trim();
  if(!email){m.textContent='Enter your email';return false;}
  b.disabled=true;m.textContent='Sending…';
  try{await fetch(COVASE_USER_ADMIN_HOOK,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'forgot',email})});
    m.style.color='inherit';m.textContent='If that email has a login, a link is on its way. It lasts an hour — check your junk folder too.';}
  catch(e){m.textContent='Couldn\'t reach Covase — check your connection and try again.';}
  finally{b.disabled=false;}
  return false;
}
async function covaseBootstrapSubmit(ev){
  if(ev&&ev.preventDefault)ev.preventDefault();
  const g=id=>document.getElementById(id).value,m=document.getElementById('auth-b-msg'),b=document.getElementById('auth-b-go');
  if(g('auth-b-pw')!==g('auth-b-pw2')){m.textContent='The two passwords don\'t match';return false;}
  b.disabled=true;m.textContent='Creating…';
  try{
    const r=await fetch(COVASE_USER_ADMIN_HOOK,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'bootstrap',full_name:g('auth-b-name'),email:g('auth-b-email'),password:g('auth-b-pw')})});
    if(r.status===404)throw new Error('The user admin workflow is not switched on in n8n yet');
    const j=await r.json().catch(()=>({}));if(!j.ok)throw new Error(j.error||('HTTP '+r.status));
    await covaseSignIn(g('auth-b-email'),g('auth-b-pw'));
    await covaseRememberLogin(g('auth-b-email'),g('auth-b-pw'),g('auth-b-name'));
    ['auth-b-pw','auth-b-pw2'].forEach(id=>document.getElementById(id).value='');covaseShowPanel('signin');
    if(typeof toast==='function')toast('Admin account created — you are signed in','success');
  }catch(e){m.textContent=e.message;}
  finally{b.disabled=false;}
  return false;
}
// Refresh who-I-am on load (modules can change).
if(covaseSession()&&!window.COVASE_NO_AUTO_LOGIN)setTimeout(()=>{covaseAuthWait().then(()=>covaseLoadMe()).then(()=>{covaseLoadSharedKeys();covaseAfterAuthChange();}).catch(()=>{});},0);
