// ─── SETTINGS SCREEN (Simon, 3 Dec 2026) ───
// One place for the non-visual set-up: email templates, the reply agents'
// instructions, links to each area's own set-up lists, your account, and (admins
// only) the shared map / mileage / address-lookup keys. Opened from ⚙ Settings at
// the foot of the sidebar. Needs the 'settings' permission (Users → Settings and
// look); admins and "Everything" logins have it. Visual changes (sidebar, fonts,
// edit mode, card designs) are separate: 🎨 Customise look, permission 'customise'.
// Shared keys live in covase_app_settings 'browser_keys' (admin-write RLS); every
// computer copies them on sign-in (covaseLoadSharedKeys in 00-auth.js). This replaces
// the old per-computer key boxes and Users → "Share this computer's keys".

lsInjectView('view-settings',`
  <div class="topbar"><h1>Settings</h1></div>
  <div class="content set-page" id="set-body"></div>`);

const SET_KEY_FIELDS=[
  ['idealpc_key','Ideal Postcodes key','Finds addresses from a postcode (📮 Find addresses). Starts ak_…','password'],
  ['ors_api_key','OpenRouteService key','Works out mileage and draws the journey map route.','password'],
  ['mapbox_key','Mapbox key','Draws a connected car\'s last known location on a map. The public kind, starting pk.…','password'],
  ['tile_url','Map style address','Leave blank for the standard OpenStreetMap map. Only change this if you\'ve signed up to another map provider.','text'],
  ['tile_attribution','Map credit line','Shown in the corner of the map. Most providers require it.','text']
];
let setKeys=null;

function setCard(title,sub,inner){return `<section class="set-card"><h2>${title}</h2>${sub?`<p class="set-sub">${sub}</p>`:''}${inner}</section>`;}
function setBtn(icon,label,desc,action){return `<button type="button" class="set-row" onclick="${action}"><span class="set-ic">${icon}</span><span class="set-txt"><strong>${esc(label)}</strong><span>${esc(desc)}</span></span><span class="set-go">›</span></button>`;}

async function loadSettings(){
  const el=document.getElementById('set-body');if(!el)return;
  const me=window.covaseMe;
  if(!me||!covaseCanSee('settings')){el.innerHTML='<div class="empty-state"><div class="empty-title">Settings aren\'t switched on for your login</div><div class="empty-sub">Ask Simon if you need them.</div></div>';return;}
  document.getElementById('sb-settings-toggle')?.classList.add('active');
  const admin=me.role==='admin';
  const setup=[
    covaseCanSee('onboarding')?setBtn('🪪','Client onboarding policies','Steps, emails, documents and signature for each client\'s driver onboarding.','openOnbPolicies()'):'',
    covaseCanSee('crm-dashboard')||covaseCanSee('orders')?setBtn('📄','Funder rules','What each funder\'s worksheet wording means when a quote is read in.','openFunderRules()'):'',
    covaseCanSee('choice-lists')?setBtn('🧮','Tax tables, fuel and energy prices','Used for choice lists and whole-life costs.','clOpenSettings()'):'',
    admin?setBtn('📋','Dropdown lists','Add your own items to the pick-lists on the forms, hide ones you don\'t use and set their order. Admins only.','openDropdownLists()'):''
  ].join('');
  el.innerHTML=
    setCard('Email templates','The wording Covase Tools starts from when it writes to suppliers and drivers. You can still change any email before it goes.',
      setBtn('✉','Hire booking request','Sent to the hire supplier from rentals@.','openEmailTemplate()')
     +setBtn('📦','Offhire request','Asks the supplier to collect a hire car, from rentals@.','openOffhireTemplate()')
     +setBtn('🚚','Movement request','Sent to the transport supplier from logistics@.','openMovementTemplate()')
     +setBtn('🚨','Fines driver emails','What drivers are told about a fine or penalty.','openFineTemplates()'))
   +setCard('Reply agents','How the email assistants read and sort supplier replies.',
      setBtn('🤖','Hire reply agent','Reads replies to rentals@.',"openAgentInstructions('hire')")
     +setBtn('🤖','Movement reply agent','Reads replies to logistics@.',"openAgentInstructions('movement')"))
   +(setup?setCard('Set-up lists','',setup):'')
   +(admin?setCard('Shared service keys','Keys for the outside services Covase Tools uses. Saved once here, they reach every computer the next time someone signs in. Only admins can see or change these.',
      `<form id="set-keys" onsubmit="saveSettingsKeys(event);return false" autocomplete="off">${SET_KEY_FIELDS.map(([k,label,hint,type])=>`<div class="form-field"><label for="set-k-${k}">${esc(label)}</label><div class="set-keyrow"><input id="set-k-${k}" type="${type}" autocomplete="off" spellcheck="false" placeholder="Loading…">${type==='password'?`<button type="button" class="btn btn-edit" onclick="const i=document.getElementById('set-k-${k}');i.type=i.type==='password'?'text':'password';this.textContent=i.type==='password'?'Show':'Hide'">Show</button>`:''}</div><div class="set-hint">${esc(hint)}</div></div>`).join('')}
      <button type="submit" class="btn-primary-modal" id="set-keys-save">Save keys</button></form>`):'')
   +setCard('Your account',`Signed in as <strong>${esc(me.full_name||me.email)}</strong> (${esc(me.email)})${admin?' · admin':''}.`,
      setBtn('🔒','Change your password','Choose a new password for your login.','openChangePassword()')
     +(admin?setBtn('👥','Users','Invite people and choose what they can use.',"showView('users')"):'')
     +setBtn('↩','Sign out','Sign out on this computer.','covaseSignOut()')
     +(typeof cxPickerHtml==='function'&&covaseCanSee('fleet')?cxPickerHtml():''))
   +(typeof tdCardHtml==='function'?tdCardHtml():'');
  if(admin)loadSettingsKeys();
  if(typeof tdCardFill==='function')tdCardFill();
}

async function loadSettingsKeys(){
  try{const r=await sbReq('covase_app_settings?key=eq.browser_keys&select=value');setKeys=(r&&r[0]&&r[0].value)||{};}
  catch(e){setKeys={};toast('Couldn\'t load the shared keys: '+e.message,'error');}
  SET_KEY_FIELDS.forEach(([k])=>{const i=document.getElementById('set-k-'+k);if(i){i.value=setKeys[k]||'';i.placeholder=k==='tile_url'?'Blank = OpenStreetMap':k==='tile_attribution'?'&copy; OpenStreetMap contributors':'Not set';}});
}
async function saveSettingsKeys(ev){
  if(ev&&ev.preventDefault)ev.preventDefault();
  const v=Object.assign({},setKeys||{});
  SET_KEY_FIELDS.forEach(([k])=>{const x=(document.getElementById('set-k-'+k).value||'').trim();if(x)v[k]=x;else delete v[k];});
  const b=document.getElementById('set-keys-save');b.disabled=true;
  try{
    await sbReq('covase_app_settings',{method:'POST',body:{key:'browser_keys',value:v,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
    setKeys=v;
    // Use them on this computer straight away (a cleared key clears here too).
    Object.entries(COVASE_KEY_MAP).forEach(([k,ls])=>{if(v[k])localStorage.setItem(ls,v[k]);else localStorage.removeItem(ls);});
    toast('Keys saved — other computers pick them up next time they sign in','success');
  }catch(e){toast('Couldn\'t save: '+e.message,'error');}
  finally{b.disabled=false;}
}

window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{settings:loadSettings});

// ─── ORBIS COLOURS (Simon, 3 Dec 2026) ───
// The three orbiting bodies are the three brands: Covase teal, ORBIS (white, or the
// older ORBIS orange) and Perx lime. Shared in covase_config 'orbis_colours'
// {body:[hex,hex,hex]}; each computer keeps a copy (orbisSky.setColours) so the
// sign-in sky, drawn before anyone signs in, uses them too. 🎨 Customise look only.
const OC_NAMES=['Covase','ORBIS','Perx'];
const OC_PRESETS=[
  ['Covase · ORBIS white · Perx',['#03d3c6','#ffffff','#a7eb52']],
  ['Covase · ORBIS orange · Perx',['#03d3c6','#ff7650','#a7eb52']],
  ['Original (teal, white, lilac)',['#03d3c6','#ffffff','#b9b6ef']]
];
let ocSaved=null,ocDraft=null;
async function loadOrbisColours(){
  if(typeof orbisSky==='undefined')return;
  try{const rows=await sbReq('covase_config?key=eq.orbis_colours&select=value');
    const v=Array.isArray(rows)&&rows[0]&&rows[0].value;
    if(v&&Array.isArray(v.body))orbisSky.setColours(v.body);}catch(e){/* keep this computer's copy */}
}
function ocRender(){
  document.getElementById('oc-rows').innerHTML=ocDraft.map((c,i)=>`<label style="display:flex;align-items:center;gap:10px">
    <input type="color" value="${c}" oninput="ocPick(${i},this.value)" style="width:42px;height:32px;padding:0;border:none;background:none;cursor:pointer">
    <span style="width:62px;font-weight:600;font-size:13px">${OC_NAMES[i]}</span>
    <input type="text" value="${c}" maxlength="7" spellcheck="false" onchange="ocPick(${i},this.value)" style="width:100px;font-family:monospace">
  </label>`).join('');
  document.getElementById('oc-presets').innerHTML=OC_PRESETS.map(([n,cols],k)=>`<button type="button" class="btn-secondary-modal" style="display:flex;gap:6px;align-items:center" onclick="ocSet(OC_PRESETS[${k}][1])">${cols.map(c=>`<span style="width:12px;height:12px;border-radius:50%;background:${c};box-shadow:0 0 0 1px rgba(0,0,0,.15)"></span>`).join('')}${esc(n)}</button>`).join('');
  orbisSky.markSvg(ocDraft).then(u=>{const im=document.getElementById('oc-preview');if(im)im.src=u;});
}
function ocPick(i,v){v=String(v||'').trim();if(!v.startsWith('#'))v='#'+v;
  if(/^#[0-9a-f]{3}$/i.test(v))v='#'+v.slice(1).split('').map(x=>x+x).join('');
  if(!/^#[0-9a-f]{6}$/i.test(v)){toast('Colours look like #03d3c6','error');ocRender();return;}
  ocDraft[i]=v.toLowerCase();orbisSky.setColours(ocDraft,false);ocRender();}
function ocSet(cols){ocDraft=cols.slice();orbisSky.setColours(ocDraft,false);ocRender();}
function openOrbisColours(){
  if(typeof orbisSky==='undefined')return;
  if(!covaseCanSee('customise')){toast('Customising the look isn\'t switched on for your login — ask Simon','error');return;}
  ocSaved=orbisSky.colours;ocDraft=ocSaved.slice();ocRender();
  document.getElementById('orbis-colours-modal').classList.add('open');
}
function closeOrbisColours(){if(ocSaved)orbisSky.setColours(ocSaved,false);ocSaved=null;document.getElementById('orbis-colours-modal').classList.remove('open');}
async function saveOrbisColours(){
  const b=document.getElementById('oc-save');b.disabled=true;
  try{await sbReq('covase_config',{method:'POST',body:{key:'orbis_colours',value:{body:ocDraft},updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
    orbisSky.setColours(ocDraft);ocSaved=null;document.getElementById('orbis-colours-modal').classList.remove('open');
    toast('ORBIS colours saved — everyone gets them next time they open ORBIS','success');}
  catch(e){toast('Couldn\'t save: '+e.message,'error');}
  finally{b.disabled=false;}
}
loadOrbisColours();

// ─── ALERT BADGE COLOUR (Simon, 8 Dec 2026) ───
// Colour of the sidebar's unread badges. Shared in covase_config 'badge_colour'
// {colour:'#rrggbb'}; each computer keeps a copy so there's no flash of the default.
// The number is white or indigo, whichever reads better on the colour. 🎨 Customise look only.
const BC_DEFAULT='#ff5d5d',BC_KEY='covase_badge_colour';
const BC_PRESETS=[['Coral','#ff5d5d'],['ORBIS orange','#ff7650'],['Amber','#ffb020'],['Perx lime','#a7eb52'],['Covase teal','#03d3c6'],['Pink','#ff4fa3'],['Lilac','#b9b6ef'],['White','#ffffff']];
let bcSaved=null,bcDraft=null;
function bcApply(hex){
  if(!/^#[0-9a-f]{6}$/i.test(hex||''))hex=BC_DEFAULT;
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const lum=(0.2126*r+0.7152*g+0.0722*b)/255;
  const st=document.documentElement.style;
  st.setProperty('--sb-alert',hex);st.setProperty('--sb-alert-rgb',r+','+g+','+b);
  st.setProperty('--sb-alert-text',lum>0.62?'#242254':'#fff');
}
try{bcApply(localStorage.getItem(BC_KEY)||BC_DEFAULT);}catch(e){bcApply(BC_DEFAULT);}
async function loadBadgeColour(){
  try{const rows=await sbReq('covase_config?key=eq.badge_colour&select=value');
    const v=Array.isArray(rows)&&rows[0]&&rows[0].value;
    if(v&&v.colour){bcApply(v.colour);try{localStorage.setItem(BC_KEY,v.colour);}catch(e){}}}catch(e){/* keep this computer's copy */}
}
function bcCurrent(){try{return localStorage.getItem(BC_KEY)||BC_DEFAULT;}catch(e){return BC_DEFAULT;}}
function bcRender(){
  document.getElementById('bc-picker').value=bcDraft;document.getElementById('bc-hex').value=bcDraft;
  document.getElementById('bc-preview').innerHTML=['whatsapp','supplier-replies'].map((k,i)=>'<div class="sb-item has-alert" style="cursor:default;margin:1px 2px;padding:8px 10px"><span class="icon">'+sbIco(k)+'</span> '+(i?'Review queue':'WhatsApp')+' <span class="sb-badge sb-alert">'+(i?12:3)+'</span></div>').join('');
  document.getElementById('bc-presets').innerHTML=BC_PRESETS.map(([n,c])=>`<button type="button" class="btn-secondary-modal" style="display:flex;gap:6px;align-items:center" onclick="bcPick('${c}')"><span style="width:12px;height:12px;border-radius:50%;background:${c};box-shadow:0 0 0 1px rgba(0,0,0,.2)"></span>${esc(n)}</button>`).join('');
}
function bcPick(v){v=String(v||'').trim();if(!v.startsWith('#'))v='#'+v;
  if(/^#[0-9a-f]{3}$/i.test(v))v='#'+v.slice(1).split('').map(x=>x+x).join('');
  if(!/^#[0-9a-f]{6}$/i.test(v)){toast('Colours look like #ff5d5d','error');bcRender();return;}
  bcDraft=v.toLowerCase();bcApply(bcDraft);bcRender();}
function openBadgeColour(){
  if(!covaseCanSee('customise')){toast('Customising the look isn\'t switched on for your login — ask Simon','error');return;}
  bcSaved=bcCurrent();bcDraft=bcSaved;bcRender();
  document.getElementById('badge-colour-modal').classList.add('open');
}
function closeBadgeColour(){if(bcSaved)bcApply(bcSaved);bcSaved=null;document.getElementById('badge-colour-modal').classList.remove('open');}
async function saveBadgeColour(){
  const b=document.getElementById('bc-save');b.disabled=true;
  try{await sbReq('covase_config',{method:'POST',body:{key:'badge_colour',value:{colour:bcDraft},updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
    try{localStorage.setItem(BC_KEY,bcDraft);}catch(e){}
    bcApply(bcDraft);bcSaved=null;document.getElementById('badge-colour-modal').classList.remove('open');
    toast('Badge colour saved — everyone gets it next time they open ORBIS','success');}
  catch(e){toast('Couldn\'t save: '+e.message,'error');}
  finally{b.disabled=false;}
}
loadBadgeColour();
