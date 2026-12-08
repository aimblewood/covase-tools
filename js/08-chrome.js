// ─── EDIT MODE: click any element to style it (overrides shared via
// covase_config key 'font_overrides'; injected as !important CSS so they win
// over inline styles). Selectors are class-based, so styling one kanban title
// styles them all — the popover shows how many elements a rule hits. ───
let feMode=false,feOverrides={},feTargetSel=null,feSaveTimer=null;
const FE_STATE_CLASSES=['active','open','disabled','cancelled','selected','pal','lbl','mvcd-over','mvkan-over','fe-hi'];
function feStyleTag(){let t=document.getElementById('fe-style');if(!t){t=document.createElement('style');t.id='fe-style';document.head.appendChild(t);}return t;}
function feBuildCss(){
  feStyleTag().textContent=Object.entries(feOverrides).map(([sel,o])=>{
    const d=[];
    if(o.family)d.push("font-family:'"+o.family+"',sans-serif !important");
    if(o.size)d.push('font-size:'+o.size+'px !important');
    if(o.weight)d.push('font-weight:'+o.weight+' !important');
    if(o.italic)d.push('font-style:italic !important');
    if(o.color)d.push('color:'+o.color+' !important');
    return d.length?sel+'{'+d.join(';')+'}':'';
  }).filter(Boolean).join('\n');
}
async function loadFontOverrides(){
  try{
    const rows=await sbReq('covase_config?key=eq.font_overrides&select=value');
    const v=Array.isArray(rows)&&rows[0]?rows[0].value:null;
    if(v&&typeof v==='object'){feOverrides=v;feBuildCss();ftEnsureFonts(Object.values(v).map(o=>o.family));}
  }catch(e){}
}
function feSaveSoon(){
  clearTimeout(feSaveTimer);
  feSaveTimer=setTimeout(async()=>{
    try{await sbReq('covase_config',{method:'POST',body:{key:'font_overrides',value:feOverrides,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});}
    catch(e){toast('Style save failed: '+e.message,'error');}
  },700);
}
// Derive a stable, class-based selector for the clicked element
function feSelectorFor(el){
  let node=el;
  while(node&&node!==document.body){
    if(node.classList&&node.classList.length){
      const cls=[...node.classList].filter(c=>!FE_STATE_CLASSES.includes(c)&&!/^bill-/.test(c)&&!/^mvcal-(quoted|booked|in_progress|completed_pending_fuel|invoiced|paid|cancelled|today|empty)$/.test(c)&&!/^stat-(covase|indigo|orange|green|purple|red)$/.test(c));
      if(cls.length)return node.tagName.toLowerCase()+'.'+cls.join('.');
    }
    if(node.id&&!/^(badge-|gf-|fe-)/.test(node.id))return '#'+node.id;
    node=node.parentElement;
  }
  return null;
}
function toggleEditMode(){
  feMode=!feMode;
  const bar=document.getElementById('fe-bar');if(bar)bar.style.display=feMode?'flex':'none';
  if(!feMode)feClosePop();
  const cp=document.getElementById('config-panel');if(cp)cp.classList.remove('open');
  document.querySelectorAll('.fe-hi').forEach(x=>x.classList.remove('fe-hi'));
}
function feClosePop(){const p=document.getElementById('fe-pop');if(p)p.style.display='none';feTargetSel=null;}
function feOpenPop(x,y,sel){
  feTargetSel=sel;
  const o=feOverrides[sel]||{};
  const fam=document.getElementById('fe-family');
  if(fam&&fam.options.length<2)fam.innerHTML='<option value="">— inherit —</option>'+FT_FONTS.map(f=>'<option value="'+esc(f)+'">'+esc(f)+'</option>').join('');
  const setv=(id,v)=>{const e=document.getElementById(id);if(e)e.value=v;};
  if(o.family&&FT_FONTS.includes(o.family)){setv('fe-family',o.family);setv('fe-family-custom','');}
  else{setv('fe-family','');setv('fe-family-custom',o.family||'');}
  setv('fe-size',o.size||'');setv('fe-weight',o.weight||'');
  document.getElementById('fe-italic').checked=!!o.italic;
  document.getElementById('fe-color-on').checked=!!o.color;
  if(o.color)setv('fe-color',o.color);
  const n=(()=>{try{return document.querySelectorAll(sel).length;}catch(e){return '?';}})();
  document.getElementById('fe-target').textContent='Applies to: '+sel+' · '+n+' element'+(n===1?'':'s');
  const p=document.getElementById('fe-pop');
  p.style.display='block';
  p.style.left=Math.min(x,window.innerWidth-270)+'px';
  p.style.top=Math.min(y+10,window.innerHeight-260)+'px';
}
function feApply(){
  if(!feTargetSel)return;
  const custom=(document.getElementById('fe-family-custom').value||'').trim();
  const o={
    family:custom||document.getElementById('fe-family').value||null,
    size:parseInt(document.getElementById('fe-size').value,10)||null,
    weight:document.getElementById('fe-weight').value||null,
    italic:document.getElementById('fe-italic').checked||null,
    color:document.getElementById('fe-color-on').checked?document.getElementById('fe-color').value:null
  };
  Object.keys(o).forEach(k=>{if(!o[k])delete o[k];});
  if(Object.keys(o).length)feOverrides[feTargetSel]=o;else delete feOverrides[feTargetSel];
  if(o.family)ftEnsureFonts([o.family]);
  feBuildCss();feSaveSoon();
}
function feRemove(){if(!feTargetSel)return;delete feOverrides[feTargetSel];feBuildCss();feSaveSoon();feClosePop();toast('Style removed','success');}
function initEditMode(){
  document.addEventListener('mouseover',e=>{
    if(!feMode)return;
    if(e.target.closest('#fe-pop,#fe-bar'))return;
    document.querySelectorAll('.fe-hi').forEach(x=>x.classList.remove('fe-hi'));
    if(e.target!==document.body)e.target.classList.add('fe-hi');
  },true);
  document.addEventListener('click',e=>{
    if(!feMode)return;
    if(e.target.closest('#fe-pop,#fe-bar'))return;
    e.preventDefault();e.stopPropagation();
    const sel=feSelectorFor(e.target);
    if(!sel){toast('Could not identify that element','error');return;}
    feOpenPop(e.clientX,e.clientY,sel);
  },true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&feMode)toggleEditMode();});
}

// ─── FONTS & APPEARANCE (shared via covase_config key 'app_theme') ───
const FT_FONTS=['Outfit','DM Sans','Inter','Roboto','Open Sans','Lato','Montserrat','Poppins','Nunito','Raleway','Work Sans','Source Sans 3','IBM Plex Sans','Manrope','Space Grotesk','Karla','Rubik','Figtree','Lexend','Plus Jakarta Sans'];
const DEFAULT_THEME={head:'Outfit',body:'DM Sans',scale:100};
let appTheme={...DEFAULT_THEME};
function ftNormalize(t){
  const x=t&&typeof t==='object'?t:{};
  return {head:String(x.head||DEFAULT_THEME.head).trim(),body:String(x.body||DEFAULT_THEME.body).trim(),scale:Math.min(130,Math.max(80,parseInt(x.scale,10)||100))};
}
// Load a Google Fonts stylesheet for any families not already loaded
function ftEnsureFonts(fams){
  const need=[...new Set(fams.filter(Boolean))];
  need.forEach(f=>{
    const id='gf-'+f.toLowerCase().replace(/[^a-z0-9]+/g,'-');
    if(document.getElementById(id))return;
    const l=document.createElement('link');
    l.id=id;l.rel='stylesheet';
    l.href='https://fonts.googleapis.com/css2?family='+encodeURIComponent(f).replace(/%20/g,'+')+':wght@300;400;500;600;700;800&display=swap';
    document.head.appendChild(l);
  });
}
function applyTheme(t){
  appTheme=ftNormalize(t);
  ftEnsureFonts([appTheme.head,appTheme.body]);
  const r=document.documentElement.style;
  r.setProperty('--font-head',"'"+appTheme.head+"',sans-serif");
  r.setProperty('--font-body',"'"+appTheme.body+"',sans-serif");
  document.body.style.zoom=appTheme.scale===100?'':String(appTheme.scale/100);
}
async function loadTheme(){
  try{
    const rows=await sbReq('covase_config?key=eq.app_theme&select=value');
    const v=Array.isArray(rows)&&rows[0]?rows[0].value:null;
    if(v)applyTheme(v);
  }catch(e){/* keep defaults */}
}
function ftSelValue(sel,custom){const c=(document.getElementById(custom)?.value||'').trim();return c||document.getElementById(sel)?.value||'';}
function openFontEditor(){
  ['ft-head','ft-body'].forEach(id=>{
    const s=document.getElementById(id);
    if(s&&s.options.length<2)s.innerHTML=FT_FONTS.map(f=>'<option value="'+esc(f)+'">'+esc(f)+'</option>').join('');
  });
  const setSel=(id,cid,val)=>{const s=document.getElementById(id),c=document.getElementById(cid);if(FT_FONTS.includes(val)){s.value=val;c.value='';}else{s.value=FT_FONTS[0];c.value=val;}};
  setSel('ft-head','ft-head-custom',appTheme.head);
  setSel('ft-body','ft-body-custom',appTheme.body);
  document.getElementById('ft-scale').value=String(appTheme.scale);
  const cp=document.getElementById('config-panel');if(cp)cp.classList.remove('open');
  document.getElementById('font-editor-modal').classList.add('open');
  ftPreview();
}
function closeFontEditor(){document.getElementById('font-editor-modal').classList.remove('open');}
function ftResetDefault(){document.getElementById('ft-head').value=DEFAULT_THEME.head;document.getElementById('ft-head-custom').value='';document.getElementById('ft-body').value=DEFAULT_THEME.body;document.getElementById('ft-body-custom').value='';document.getElementById('ft-scale').value='100';ftPreview();}
function ftPreview(){
  const head=ftSelValue('ft-head','ft-head-custom'),body=ftSelValue('ft-body','ft-body-custom');
  ftEnsureFonts([head,body]);
  const ph=document.getElementById('ft-prev-head'),pb=document.getElementById('ft-prev-body');
  const scale=(parseInt(document.getElementById('ft-scale')?.value,10)||100)/100;
  if(ph){ph.style.fontFamily="'"+head+"',sans-serif";ph.style.fontSize=(17*scale)+'px';}
  if(pb){pb.style.fontFamily="'"+body+"',sans-serif";pb.style.fontSize=(13*scale)+'px';}
}
async function saveFontTheme(){
  const t=ftNormalize({head:ftSelValue('ft-head','ft-head-custom'),body:ftSelValue('ft-body','ft-body-custom'),scale:document.getElementById('ft-scale').value});
  applyTheme(t);
  try{
    await sbReq('covase_config',{method:'POST',body:{key:'app_theme',value:t,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
    toast('Appearance saved — applies for everyone','success');closeFontEditor();
  }catch(e){toast('Save failed: '+e.message+' (is covase_config applied?)','error');}
}

// ─── REALTIME: Supabase pushes table changes over a websocket; each change
// debounce-reloads the affected module, so every open browser stays current —
// n8n inserts, imports, and colleagues' edits appear within ~a second. ───
const RT_TABLES={
  covase_hires:()=>{hiresLoaded=false;loadHires();},
  covase_movements:()=>loadMovements(),
  covase_claims:()=>loadClaims(),
  covase_fines:()=>loadFines(),
  covase_supplier_replies:()=>loadSupplierReplies(),
  whatsapp_messages:()=>{if(typeof waOnRealtime==='function')waOnRealtime();},
  covase_invoices:()=>{loadInvoices();loadOutgoing();},
  covase_accounts:()=>loadAccounts(),
  covase_contacts:()=>loadContacts(),
  covase_vehicles:()=>loadVehicles(),
  covase_config:()=>{loadBookingTemplate();loadAgentInstructions();loadMovementCardLayout();loadHireCardLayout();loadFineCardLayout();loadSidebarLayout();loadTheme();loadFontOverrides();loadFineTemplates();loadFineDash();loadMovementTemplate();loadOffhireTemplate();}
};
let _rtTimers={};
function rtIndicator(on,msg){
  const el=document.getElementById('rt-live');if(!el)return;
  el.textContent=(on?'● ':'○ ')+(msg||(on?'Live — updates apply instantly':'Live updates off'));
  el.style.color=on?'#03d3c6':'rgba(255,255,255,.35)';
}
async function initRealtime(){
  if(typeof covaseAuthWait==='function')await covaseAuthWait();
  const c=getConfig();
  if(!c.url||!c.key){rtIndicator(false,'Live updates off — no Supabase config');return;}
  try{
    await new Promise((res,rej)=>{
      if(window.supabase)return res();
      const s=document.createElement('script');
      s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
      s.onload=res;s.onerror=()=>rej(new Error('lib load failed'));
      document.head.appendChild(s);
    });
  }catch(e){rtIndicator(false,'Live updates unavailable (script blocked)');return;}
  try{
    const client=window.supabase.createClient(c.url,c.key);
    window._rtClient=client;{const t=typeof covaseAuthToken==='function'&&covaseAuthToken();if(t)client.realtime.setAuth(t);}
    const ch=client.channel('orbis-live');
    Object.keys(RT_TABLES).forEach(t=>{
      ch.on('postgres_changes',{event:'*',schema:'public',table:t},()=>{
        clearTimeout(_rtTimers[t]);
        _rtTimers[t]=setTimeout(()=>{try{RT_TABLES[t]();}catch(e){}},900);
      });
    });
    ch.subscribe(status=>{rtIndicator(status==='SUBSCRIBED',status==='SUBSCRIBED'?null:'Live updates: '+String(status).toLowerCase());});
  }catch(e){rtIndicator(false);}
}

// ─── ORBIS sidebar icons (Simon, 8 Dec 2026) ───
// Bespoke line set: 24px grid, 1.6 stroke, round ends, drawn in the text colour,
// and every icon carries exactly ONE teal "body" (class ac) — the same idea as the
// three bodies in the ORBIS mark. Add a new screen's icon here and use sbIco(key).
const SB_ICON_PATHS={
  'received':'<path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5"/><path d="M3.5 13.5v4A2.5 2.5 0 0 0 6 20h12a2.5 2.5 0 0 0 2.5-2.5v-4"/><path d="M12 6.2v5M9 8.6l3 3 3-3"/><circle class="ac" cx="12" cy="3.6" r="1.7"/>',
  'outgoing':'<path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5"/><path d="M3.5 13.5v4A2.5 2.5 0 0 0 6 20h12a2.5 2.5 0 0 0 2.5-2.5v-4"/><path d="M12 9.2V4.4M9 7l3-3 3 3"/><circle class="ac" cx="12" cy="11.4" r="1.6"/>',
  'hires-pipeline':'<path d="M4.8 16H3.5v-2.4c0-.7.4-1.3 1-1.6l1.6-.7 2-3.3a2 2 0 0 1 1.7-1h5a2 2 0 0 1 1.6.8l2.6 3.4 1.7.5c.7.2 1.2.9 1.2 1.6V16h-1M9.2 16h5.6M8 11h10.4"/><circle cx="7" cy="16.3" r="2.2"/><circle class="ac" cx="17" cy="16.3" r="2.3"/>',
  'hires-dashboard':'<path d="M3.5 20h17"/><rect x="5" y="13" width="3" height="7" rx="1"/><rect x="10.5" y="9.5" width="3" height="10.5" rx="1"/><rect x="16" y="11.5" width="3" height="8.5" rx="1"/><circle class="ac" cx="12" cy="5" r="1.8"/>',
  'hires-recharge':'<path d="M15.2 7.6a3.2 3.2 0 0 0-5.8 1.9V18M7 13.4h5.6M7 18h9.5"/><circle class="ac" cx="18.2" cy="5.6" r="1.8"/>',
  'movements':'<path d="M2.5 13h11.5M4 13l1.3-2.3a1.5 1.5 0 0 1 1.3-.8h3.9a1.5 1.5 0 0 1 1.2.6L13.2 13M2.5 13v3.3H5M9 16.3h6M14 16.3V7.8h3.4a1.6 1.6 0 0 1 1.3.7l1.6 2.4c.2.3.2.6.2.9v4.5h-1.3"/><circle cx="7" cy="16.6" r="2"/><circle class="ac" cx="17" cy="16.6" r="2.1"/>',
  'claims':'<path d="M12 3.5 5 6.2v5.3c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6.2Z"/><path d="M12 8.2v4.6"/><circle class="ac" cx="12" cy="16" r="1.4"/>',
  'fines':'<path d="M3.8 7.5A1.5 1.5 0 0 1 5.3 6h13.4a1.5 1.5 0 0 1 1.5 1.5v2.2a2.3 2.3 0 0 0 0 4.6v2.2a1.5 1.5 0 0 1-1.5 1.5H5.3a1.5 1.5 0 0 1-1.5-1.5v-2.2a2.3 2.3 0 0 0 0-4.6Z"/><path d="M16 7.5v1.2M16 11.4v1.2M16 15.3v1.2"/><circle cx="10.2" cy="12" r="3"/><circle class="ac" cx="10.2" cy="12" r="1.3"/>',
  'supplier-replies':'<rect x="3" y="7" width="15" height="11.5" rx="2"/><path d="m3.7 8.4 6.8 4.9 6.8-4.9"/><circle class="ac" cx="19.6" cy="6.2" r="2.2"/>',
  'whatsapp':'<path d="M20.2 11.3c0 3.9-3.7 7-8.2 7-1.2 0-2.3-.2-3.3-.6L4.5 19l1.1-3.5C4.6 14.3 4 12.9 4 11.3c0-3.9 3.6-7 8-7s8.2 3.1 8.2 7Z"/><circle class="fc" cx="8.4" cy="11.3" r="1"/><circle class="ac" cx="12" cy="11.3" r="1.35"/><circle class="fc" cx="15.6" cy="11.3" r="1"/>',
  'accounts':'<path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h7A1.5 1.5 0 0 1 15 5.5V20M15 10h3a1.5 1.5 0 0 1 1.5 1.5V20M3.5 20h17M8.5 8h3M8.5 11.5h3M8.5 15h3"/><circle class="ac" cx="17.2" cy="14.6" r="1.4"/>',
  'contacts':'<circle cx="11" cy="8.4" r="3.6"/><path d="M4.2 19.8c.8-3.4 3.5-5.5 6.8-5.5s6 2.1 6.8 5.5"/><circle class="ac" cx="18.4" cy="5.4" r="1.8"/>',
  'vehicles':'<path d="m5.2 11.5 1.5-4.2a2 2 0 0 1 1.9-1.4h6.8a2 2 0 0 1 1.9 1.4l1.5 4.2"/><path d="M4 17.5v-4.2a1.8 1.8 0 0 1 1.8-1.8h12.4a1.8 1.8 0 0 1 1.8 1.8v4.2ZM6 17.5v2M18 17.5v2M6.8 14.5h1.6M15.6 14.5h1.6"/><circle class="ac" cx="12" cy="14.5" r="1.4"/>',
  'orders':'<path d="M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8Z"/><path d="M14 3.5V8h4.5M8.8 12.5h6.4M8.8 16h3.6"/><circle class="ac" cx="15.6" cy="16" r="1.4"/>',
  'fleet':'<path d="M4.5 20 10.2 4.5M19.5 20 13.8 4.5M12 18.6v1.6M12 10v1.4M12 6v.8"/><circle class="ac" cx="12" cy="14.6" r="1.7"/>',
  'crm-dashboard':'<circle cx="12" cy="12" r="7.8"/><path d="M12 12V4.2M12 12l6.7 4"/><circle class="ac" cx="12" cy="12" r="1.8"/>',
  'choice-lists':'<path d="M10 7h9.5M10 12h9.5M10 17h6"/><circle class="ac" cx="5.8" cy="7" r="1.7"/><circle cx="5.8" cy="12" r="1.6"/><circle cx="5.8" cy="17" r="1.6"/>',
  'mileage':'<path d="M5 17a8 8 0 1 1 14 0M8.5 19.5h7M12 14l3.6-4.6M6.6 12.2l1.1.4M12 6.8v1.2M17.4 12.2l-1.1.4"/><circle class="ac" cx="12" cy="14" r="1.8"/>',
  'onboarding':'<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M5.7 16.2c.5-1.5 1.5-2.3 2.8-2.3s2.3.8 2.8 2.3M14 10.2h4M14 13.6h2.6"/><circle class="ac" cx="8.5" cy="10.4" r="1.9"/>',
  'licence-checks':'<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M6.5 10h5M6.5 13.6h3.4"/><path class="acs" d="m13.6 12.3 1.9 1.9 3.4-3.7"/>',
  'users':'<circle cx="8" cy="15.5" r="4"/><path d="M10.9 12.6 19.5 4M16.4 7.1l2.4 2.4M14.3 9.2l1.8 1.8"/><circle class="ac" cx="8" cy="15.5" r="1.5"/>',
  'reconciliation':'<path d="M4 8h14M15 5l3 3-3 3M20 16H6M9 13l-3 3 3 3"/><circle class="ac" cx="12" cy="12" r="1.4"/>',
  'sage':'<path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v13.5H6.5A1.5 1.5 0 0 0 5 19M5 5.5V19a1.5 1.5 0 0 0 1.5 1.5H19v-3"/><circle class="ac" cx="14.5" cy="8.6" r="1.5"/>',
  'gocardless':'<path d="M19 12a7 7 0 0 1-12 4.9M5 12a7 7 0 0 1 12-4.9M17.4 3.8v3.4H14M6.6 20.2v-3.4H10"/><circle class="ac" cx="12" cy="12" r="1.5"/>',
  'customise':'<path d="M12 4a8 8 0 0 0 0 16c1.1 0 1.6-.8 1.3-1.7-.4-1.1.3-2.3 1.5-2.3H17a3 3 0 0 0 3-3c0-5-3.6-9-8-9Z"/><circle class="fc" cx="8" cy="11" r="1.1"/><circle class="fc" cx="11.2" cy="7.7" r="1.1"/><circle class="ac" cx="15.4" cy="9" r="1.5"/>',
  'settings':'<circle cx="12" cy="12" r="7.5" stroke-width="2.6" stroke-dasharray="2.7 3.19" stroke-linecap="butt"/><circle cx="12" cy="12" r="5.6"/><circle class="ac" cx="12" cy="12" r="1.8"/>'
};
function sbIco(k){const p=SB_ICON_PATHS[k];return p?'<svg class="ci" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>':'';}

// ─── SIDEBAR ORGANISER (layout shared via covase_config key 'sidebar_layout') ───
// alert:true = the item shows a coral unread badge when its count is above 0 (and stays
// visible in a closed section). Other badge ids still exist, hidden, so the code that
// fills them keeps working — counts are no longer shown as a staple (Simon, 8 Dec 2026).
const SB_ITEMS={
  'received':{icon:sbIco('received'),label:'Received invoices',view:'received',badge:'badge-pending'},
  'outgoing':{icon:sbIco('outgoing'),label:'Outgoing invoices',view:'outgoing'},
  'new-invoice':{button:true,label:'+ New invoice',action:'openGenerator()'},
  'hires-pipeline':{icon:sbIco('hires-pipeline'),label:'Bookings',view:'hires-pipeline',badge:'badge-pipeline'},
  'hires-dashboard':{icon:sbIco('hires-dashboard'),label:'Bookings dashboard',view:'hires-dashboard',home:'hires-pipeline'},
  'hires-recharge':{icon:sbIco('hires-recharge'),label:'Pending recharge',view:'hires-recharge',badge:'badge-pending-recharge'},
  'movements':{icon:sbIco('movements'),label:'Movements',view:'movements',badge:'badge-movements'},
  'claims':{icon:sbIco('claims'),label:'Claims',view:'claims',badge:'badge-claims'},
  'fines':{icon:sbIco('fines'),label:'Fines & penalties',view:'fines',badge:'badge-fines',alert:true},
  'supplier-replies':{icon:sbIco('supplier-replies'),label:'Review queue',view:'supplier-replies',badge:'badge-supplier-replies',alert:true},
  'whatsapp':{icon:sbIco('whatsapp'),label:'WhatsApp',view:'whatsapp',badge:'badge-whatsapp',alert:true,home:'supplier-replies'},
  'accounts':{icon:sbIco('accounts'),label:'Accounts',view:'accounts',badge:'badge-accounts'},
  'contacts':{icon:sbIco('contacts'),label:'Contacts',view:'contacts',badge:'badge-contacts'},
  'vehicles':{icon:sbIco('vehicles'),label:'Vehicles',view:'vehicles',badge:'badge-vehicles'},
  'orders':{icon:sbIco('orders'),label:'Orders',view:'orders',badge:'badge-orders',home:'accounts'},
  'fleet':{icon:sbIco('fleet'),label:'Lease fleet',view:'fleet',badge:'badge-fleet',home:'vehicles'},
  'crm-dashboard':{icon:sbIco('crm-dashboard'),label:'CRM dashboard',view:'crm-dashboard',home:'accounts'},
  'choice-lists':{icon:sbIco('choice-lists'),label:'Choice lists',view:'choice-lists',home:'orders'},
  'mileage':{icon:sbIco('mileage'),label:'Mileage',view:'mileage',home:'fleet'},
  'onboarding':{icon:sbIco('onboarding'),label:'Driver onboarding',view:'onboarding',badge:'badge-onboarding',home:'contacts'},
  'licence-checks':{icon:sbIco('licence-checks'),label:'Licence checks',view:'licence-checks',home:'contacts'},
  'users':{icon:sbIco('users'),label:'Users',view:'users',home:'sage'},
  'reconciliation':{icon:sbIco('reconciliation'),label:'Reconciliation',disabled:true},
  'sage':{icon:sbIco('sage'),label:'Sage',disabled:true},
  'gocardless':{icon:sbIco('gocardless'),label:'GoCardless',disabled:true}
};
const DEFAULT_SB_LAYOUT={sections:[
  {label:'Billing',items:['received','outgoing','new-invoice']},
  {label:'Short Hires',items:['hires-dashboard','hires-pipeline','hires-recharge']},
  {label:'Logistics',items:['movements']},
  {label:'Accident management',items:['claims']},
  {label:'Fines & penalties',items:['fines']},
  {label:'Action Inbox',items:['whatsapp','supplier-replies']},
  {label:'CRM',items:['crm-dashboard','choice-lists','orders','accounts','onboarding','contacts']},
  {label:'Fleet',items:['fleet','mileage','vehicles']},
  {label:'Reports',items:['reconciliation']},
  {label:'Integrations',items:['users','sage','gocardless']}
],hidden:[]};
let sbLayout=null,sboDraft=null,sbDrag=null;
// Normalise any saved shape; unknown keys dropped, new modules auto-appended.
function sbCloneLayout(src){
  const s=src||{};
  const sections=Array.isArray(s.sections)&&s.sections.length
    ?s.sections.map(x=>({label:String(x.label||''),items:Array.isArray(x.items)?x.items.filter(k=>SB_ITEMS[k]):[]}))
    :DEFAULT_SB_LAYOUT.sections.map(x=>({label:x.label,items:x.items.slice()}));
  let hidden=Array.isArray(s.hidden)?s.hidden.filter(k=>SB_ITEMS[k]):[];
  // dedupe (first occurrence wins), then append any catalog keys not present
  const used=new Set();
  sections.forEach(x=>{x.items=x.items.filter(k=>{if(used.has(k))return false;used.add(k);return true;});});
  hidden=hidden.filter(k=>{if(used.has(k))return false;used.add(k);return true;});
  // new modules with a `home` join the section that holds their home item
  // (a saved layout otherwise drops them into "Other")
  Object.keys(SB_ITEMS).filter(k=>!used.has(k)&&SB_ITEMS[k].home).forEach(k=>{
    const sec=sections.find(x=>x.items.includes(SB_ITEMS[k].home));
    if(sec){sec.items.splice(sec.items.indexOf(SB_ITEMS[k].home),0,k);used.add(k);}
  });
  const missing=Object.keys(SB_ITEMS).filter(k=>!used.has(k));
  if(missing.length){
    let other=sections.find(x=>x.label==='Other');
    if(!other){other={label:'Other',items:[]};sections.push(other);}
    other.items.push(...missing);
  }
  return {sections:sections,hidden:hidden};
}
async function loadSidebarLayout(){
  try{
    const rows=await sbReq('covase_config?key=eq.sidebar_layout&select=value');
    const v=Array.isArray(rows)&&rows[0]?rows[0].value:null;
    sbLayout=sbCloneLayout(v);
  }catch(e){sbLayout=sbCloneLayout(null);}
  renderSidebar();
}
function renderSidebar(){
  const nav=document.querySelector('.sb-nav');if(!nav||!sbLayout)return;
  const cur=window._sbCurrentView||'hires-pipeline';
  const secs=sbLayout.sections.map(sec=>{
    const items=sec.items.filter(k=>!sbLayout.hidden.includes(k)&&(typeof covaseCanSee!=='function'||covaseCanSee(k)));
    if(!items.length)return '';
    const inner=items.map(k=>{
      const it=SB_ITEMS[k];if(!it)return '';
      if(it.button)return '<button class="sb-new-btn" onclick="'+it.action+'">'+esc(it.label)+'</button>';
      if(it.disabled)return '<div class="sb-item disabled" title="Coming soon"><span class="icon">'+it.icon+'</span> '+esc(it.label)+'</div>';
      return '<div class="sb-item'+(it.view===cur?' active':'')+'" data-view="'+esc(it.view)+'" onclick="window._sbCurrentView=\''+it.view+'\';showView(\''+it.view+'\',this)"><span class="icon">'+it.icon+'</span> '+esc(it.label)
        +(it.badge?(it.alert?' <span class="sb-badge sb-alert" id="'+it.badge+'" data-zero></span>':'<span class="sb-count" id="'+it.badge+'" hidden></span>'):'')+'</div>';
    }).join('');
    const closed=sbClosedSections().includes(sec.label);
    return '<div class="sb-section'+(closed?' closed':'')+'" data-sec="'+esc(sec.label)+'"><div class="sb-section-label" role="button" tabindex="0" title="'+(closed?'Show':'Hide')+' this section" onclick="sbToggleSection(this.parentNode)" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();sbToggleSection(this.parentNode)}"><span>'+esc(sec.label)+'</span><span class="sb-chev" aria-hidden="true">›</span></div>'+inner+'</div>';
  }).filter(Boolean);
  nav.innerHTML='<div class="sb-all-row"><button type="button" id="sb-all-toggle" class="sb-all-toggle" onclick="sbToggleAllSections()"></button></div>'+secs.join('<div class="sb-divider"></div>');
  sbUpdateAllToggle();
  if(typeof updateBadges==='function'){try{updateBadges();}catch(e){}}
}
// ── Collapsible sections (per machine; Simon, 24 Nov 2026) ──
// A closed section keeps only the screen you're on visible. Stored in
// localStorage 'covase_sb_closed' as section labels. Ignored on the icon rail.
function sbClosedSections(){try{const v=JSON.parse(localStorage.getItem('covase_sb_closed')||'[]');return Array.isArray(v)?v:[];}catch(e){return [];}}
function sbSaveClosed(list){try{localStorage.setItem('covase_sb_closed',JSON.stringify(list));}catch(e){}}
function sbToggleSection(el){
  const label=el.getAttribute('data-sec');let list=sbClosedSections();
  const closing=!list.includes(label);
  list=closing?list.concat(label):list.filter(x=>x!==label);
  sbSaveClosed(list);el.classList.toggle('closed',closing);
  const l=el.querySelector('.sb-section-label');if(l)l.title=(closing?'Show':'Hide')+' this section';
  sbUpdateAllToggle();
}
function sbToggleAllSections(){
  const secs=[...document.querySelectorAll('.sb-nav .sb-section')];
  const anyOpen=secs.some(s=>!s.classList.contains('closed'));
  sbSaveClosed(anyOpen?secs.map(s=>s.getAttribute('data-sec')):[]);
  secs.forEach(s=>s.classList.toggle('closed',anyOpen));
  sbUpdateAllToggle();
}
function sbUpdateAllToggle(){
  const b=document.getElementById('sb-all-toggle');if(!b)return;
  const anyOpen=[...document.querySelectorAll('.sb-nav .sb-section')].some(s=>!s.classList.contains('closed'));
  b.textContent=anyOpen?'Collapse all':'Expand all';b.title=anyOpen?'Hide every section':'Show every section';
}
// ── Organiser modal ──
function openSbOrganiser(){sboDraft=sbCloneLayout(sbLayout);sboRender();const cp=document.getElementById('config-panel');if(cp)cp.classList.remove('open');document.getElementById('sb-organiser-modal').classList.add('open');}
function closeSbOrganiser(){document.getElementById('sb-organiser-modal').classList.remove('open');}
function sboResetDefault(){sboDraft=sbCloneLayout(null);sboRender();}
function sboAddSection(){sboDraft.sections.push({label:'New section',items:[]});sboRender();}
function sboItemChip(k,loc){
  const it=SB_ITEMS[k];if(!it)return '';
  return '<span class="mvcd-chip" draggable="true" ondragstart="sboDragStart(event,\'item\',\''+k+'\',\''+loc+'\')" ondragover="sboChipOver(event)" ondrop="sboDropOnItem(event,\''+loc+'\',\''+k+'\')">'+(it.icon?it.icon+' ':'')+esc(it.label)
    +(loc!=='hidden'?' <span class="x" title="Hide from sidebar" onclick="sboHide(event,\''+k+'\')">🚫</span>':'')+'</span>';
}
function sboRender(){
  const wrap=document.getElementById('sbo-sections');if(!wrap)return;
  wrap.innerHTML=sboDraft.sections.map((sec,si)=>
    '<div style="border:1px solid var(--n200);border-radius:8px;padding:8px;margin-bottom:8px;background:#fff" ondragover="sboAllow(event)" ondrop="sboDropSection(event,'+si+')">'
    +'<div style="display:flex;align-items:center;gap:6px;margin-bottom:6px">'
    +'<span class="mvcd-line-handle" draggable="true" ondragstart="sboDragStart(event,\'sec\',\''+si+'\',\'\')" title="Drag to reorder section">⠿</span>'
    +'<input value="'+esc(sec.label)+'" onchange="sboDraft.sections['+si+'].label=this.value" style="flex:1;font-size:12px;font-weight:700;padding:4px 8px;border:1px solid var(--n200);border-radius:6px">'
    +(sec.items.length?'':'<span style="cursor:pointer;color:var(--tl-red-t);font-size:11px" onclick="sboDraft.sections.splice('+si+',1);sboRender()">delete</span>')
    +'</div>'
    +'<div class="mvcd-zone" ondragover="sboAllow(event)" ondrop="sboDropItems(event,'+si+')">'+(sec.items.length?sec.items.map(k=>sboItemChip(k,String(si))).join(''):'<span class="mvcd-zone-empty">Drag items here</span>')+'</div>'
    +'</div>'
  ).join('');
  const hid=document.getElementById('sbo-hidden');
  if(hid)hid.innerHTML=sboDraft.hidden.length?sboDraft.hidden.map(k=>sboItemChip(k,'hidden')).join(''):'<span class="mvcd-zone-empty">Nothing hidden — drop items here to hide them</span>';
}
function sboAllow(e){e.preventDefault();}
function sboChipOver(e){e.preventDefault();e.stopPropagation();}
function sboDragStart(e,kind,a,b){sbDrag={kind:kind,key:kind==='item'?a:null,sec:kind==='sec'?parseInt(a,10):null,from:b};e.stopPropagation();try{e.dataTransfer.setData('text/plain',a);}catch(_){}}
function sboStrip(key){sboDraft.sections.forEach(s=>{const i=s.items.indexOf(key);if(i>=0)s.items.splice(i,1);});const j=sboDraft.hidden.indexOf(key);if(j>=0)sboDraft.hidden.splice(j,1);}
function sboMoveSection(ti){const from=sbDrag.sec;sbDrag=null;if(from==null||from===ti)return;const s=sboDraft.sections.splice(from,1)[0];let to=ti;if(to>from)to--;sboDraft.sections.splice(to,0,s);sboRender();}
function sboDropSection(e,ti){e.preventDefault();if(!sbDrag||sbDrag.kind!=='sec')return;sboMoveSection(ti);}
function sboDropItems(e,si){
  e.preventDefault();e.stopPropagation();if(!sbDrag)return;
  if(sbDrag.kind==='sec'){sboMoveSection(si);return;}
  const k=sbDrag.key;sbDrag=null;sboStrip(k);sboDraft.sections[si].items.push(k);sboRender();
}
function sboDropOnItem(e,loc,target){
  e.preventDefault();e.stopPropagation();if(!sbDrag||sbDrag.kind!=='item')return;
  const k=sbDrag.key;sbDrag=null;if(k===target)return;
  sboStrip(k);
  if(loc==='hidden'){const ti=sboDraft.hidden.indexOf(target);sboDraft.hidden.splice(ti<0?sboDraft.hidden.length:ti,0,k);}
  else{const arr=sboDraft.sections[parseInt(loc,10)].items;const ti=arr.indexOf(target);arr.splice(ti<0?arr.length:ti,0,k);}
  sboRender();
}
function sboDropHidden(e){e.preventDefault();if(!sbDrag||sbDrag.kind!=='item')return;const k=sbDrag.key;sbDrag=null;sboStrip(k);sboDraft.hidden.push(k);sboRender();}
function sboHide(e,k){e.stopPropagation();sboStrip(k);sboDraft.hidden.push(k);sboRender();}
async function saveSbOrganiser(){
  const layout={sections:sboDraft.sections.map(s=>({label:s.label,items:s.items.slice()})),hidden:sboDraft.hidden.slice()};
  sbLayout=sbCloneLayout(layout);
  try{
    await sbReq('covase_config',{method:'POST',body:{key:'sidebar_layout',value:layout,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
    toast('Sidebar layout saved','success');closeSbOrganiser();renderSidebar();
  }catch(e){toast('Save failed: '+e.message+' (is covase_config applied?)','error');}
}

// Boot — Active hires (Pipeline) is the default landing view
loadHires();
// Also load accounts in the background so the client filter dropdown is populated immediately
loadAccounts();
// Load the shared supplier booking email template (falls back to default if unset)
loadBookingTemplate();
// Load the shared card layouts (drag-and-drop designers; fall back to defaults)
loadMovementCardLayout();loadHireCardLayout();loadFineCardLayout();
// Load the movement request email template
loadMovementTemplate();loadOffhireTemplate();
// Prime the supplier-replies review-queue badge
loadSupplierReplies();
// Prime the accident-claims badge (open-claim count)
loadClaims();
// Prime the fines badge + templates + dashboard config
loadFines();loadFineTemplates();loadFineDash();
// Prime ALL remaining sidebar badges at boot (previously '—' until visited)
loadInvoices();loadOutgoing();loadMovements();loadContacts();loadVehicles();
// Go live: subscribe to database changes so the app stays current by itself
initRealtime();
// Fine notice viewer (wheel-zoom / drag-pan handlers)
initFinePdfViewer();
// Load the reply-agent instructions (for the Settings editor)
loadAgentInstructions();
// Load the shared sidebar layout and render the (organisable) sidebar
loadSidebarLayout();
// Load the shared fonts/appearance theme
loadTheme();
// Element-level style overrides (Edit mode) + listeners
loadFontOverrides();
initEditMode();

// ═══════════════════════════════════════════════════════════════════
// SUPPLIER-REPLY ATTACHMENTS
// Files live in the public reply-attachments Storage bucket; the row carries
// only metadata. Signature logos are filtered out upstream by size, so
// anything that reaches here is worth showing.
// ═══════════════════════════════════════════════════════════════════
function replyAttachments(r){
  const a=r&&r.attachments;
  if(Array.isArray(a))return a;
  if(typeof a==='string'){try{const p=JSON.parse(a);return Array.isArray(p)?p:[];}catch(e){return [];}}
  return [];
}
function attIcon(t){
  t=String(t||'').toLowerCase();
  if(t.indexOf('image/')===0)return '🖼';
  if(t.indexOf('pdf')!==-1)return '📄';
  if(/sheet|excel|csv/.test(t))return '📊';
  if(/word|document/.test(t))return '📝';
  return '📎';
}
function attSize(n){
  n=Number(n)||0;
  return n>=1048576?(n/1048576).toFixed(1)+' MB':(n>=1024?Math.round(n/1024)+' KB':n+' B');
}
function attChips(r){
  const list=replyAttachments(r);
  if(!list.length)return '';
  return '<div class="att-row">'+list.map((f,i)=>
    '<button type="button" class="att-chip" onclick="openAttachment(\''+esc(r.id)+'\','+i+')" title="'+esc((f.name||'attachment')+' · '+attSize(f.size))+'">'
    +attIcon(f.type)+' <span class="att-name">'+esc(f.name||'attachment')+'</span>'
    +'<span class="att-size">'+attSize(f.size)+'</span></button>').join('')+'</div>';
}
// A chip can be clicked from the review queue or from inside a thread, so look
// in both caches rather than assuming which view is open.
// allSupplierReplies is a top-level `let`, which does NOT become a property of
// window — reach it by identifier. _threadMsgs is explicitly set on window by
// openThread, so that one is addressed differently on purpose.
function openAttachment(replyId,i){
  const queue=(typeof allSupplierReplies!=='undefined'&&Array.isArray(allSupplierReplies))?allSupplierReplies:[];
  const thread=Array.isArray(window._threadMsgs)?window._threadMsgs:[];
  const r=queue.find(x=>x&&x.id===replyId)||thread.find(x=>x&&x.id===replyId);
  const f=r&&replyAttachments(r)[i];
  // Separate messages: a missing row is a bug here, a missing url means the
  // upload into Storage did not land.
  if(!r){toast('Could not find that reply — refresh and try again','error');return;}
  if(!f){toast('That attachment is no longer on the reply','error');return;}
  if(!f.url){toast('That attachment has no stored file','error');return;}
  if(String(f.type||'').indexOf('image/')===0)openAttLightbox(f);
  else window.open(f.url,'_blank','noopener');
}
function openAttLightbox(f){
  let el=document.getElementById('att-lightbox');
  if(!el){
    el=document.createElement('div');el.id='att-lightbox';el.className='att-lightbox';
    el.addEventListener('click',ev=>{if(ev.target===el||ev.target.classList.contains('att-lb-close'))closeAttLightbox();});
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape')closeAttLightbox();});
    document.body.appendChild(el);
  }
  el.innerHTML='<div class="att-lb-bar"><span>'+esc(f.name||'image')+'</span>'
    +'<a href="'+esc(f.url)+'" target="_blank" rel="noopener">Open original ↗</a>'
    +'<button type="button" class="att-lb-close" aria-label="Close">✕</button></div>'
    +'<img src="'+esc(f.url)+'" alt="'+esc(f.name||'attachment')+'">';
  el.classList.add('open');
}
function closeAttLightbox(){const el=document.getElementById('att-lightbox');if(el)el.classList.remove('open');}

// ═══════════════════════════════════════════════════════════════════
// RESPONSIVE / TOUCH  (iPhone / iPad)
// Desktop behaviour is untouched: every branch below is gated on
// IS_TOUCH or on the ≤1024px breakpoint.
// ═══════════════════════════════════════════════════════════════════

// Coarse pointer with no hover = phone/tablet. iOS Safari never fires
// HTML5 drag events, so these devices get the tap-to-move sheet instead.
// matchMedia is authoritative where present: a touchscreen laptop reports
// hover:hover and keeps the desktop drag behaviour.
const IS_TOUCH = window.matchMedia
  ? window.matchMedia('(hover:none) and (pointer:coarse)').matches
  : ('ontouchstart' in window && (navigator.maxTouchPoints||0) > 0);

// ── Off-canvas sidebar ──────────────────────────────────────────────
function setNav(open){
  document.body.classList.toggle('nav-open', !!open);
  document.querySelectorAll('.nav-toggle').forEach(b=>b.setAttribute('aria-expanded', open?'true':'false'));
}
function toggleNav(){ setNav(!document.body.classList.contains('nav-open')); }

function initResponsiveNav(){
  // One hamburger per view topbar — views are static markup, so this runs once.
  document.querySelectorAll('.topbar').forEach(tb=>{
    if(tb.querySelector('.nav-toggle')) return;
    const b=document.createElement('button');
    b.type='button'; b.className='nav-toggle'; b.innerHTML='☰';
    b.setAttribute('aria-label','Menu'); b.setAttribute('aria-expanded','false');
    b.onclick=e=>{e.stopPropagation();toggleNav();};
    tb.insertBefore(b, tb.firstChild);
  });
  // Scrim closes the drawer
  if(!document.querySelector('.nav-scrim')){
    const sc=document.createElement('div');
    sc.className='nav-scrim';
    sc.onclick=()=>setNav(false);
    document.body.appendChild(sc);
  }
  // Picking a destination closes the drawer. Delegated, because the sidebar
  // is re-rendered by the organiser (loadSidebarLayout).
  const sb=document.querySelector('.sidebar');
  if(sb && !sb.dataset.navBound){
    sb.dataset.navBound='1';
    sb.addEventListener('click', e=>{
      if(e.target.closest('.sb-item') && !e.target.closest('.sb-item').classList.contains('disabled')) setNav(false);
    });
  }
  // Escape closes it; widening past the breakpoint resets state
  document.addEventListener('keydown', e=>{ if(e.key==='Escape') setNav(false); });
  if(window.matchMedia) window.matchMedia('(max-width:1024px)').addEventListener('change', ev=>{ if(!ev.matches) setNav(false); });
}

// ── Collapsible sidebar (desktop) ───────────────────────────────────
// Per machine (localStorage), like the other display conveniences. Below 1024px
// the CSS ignores the class and the off-canvas drawer is used as before.
const SB_COLLAPSE_KEY='covase_sb_collapsed';
function setSbCollapsed(on){
  document.body.classList.toggle('sb-collapsed',!!on);
  const b=document.querySelector('.sb-collapse');
  if(b){const t=on?'Expand sidebar':'Collapse sidebar';b.setAttribute('aria-label',t);b.title=t+'  ( [ )';}
  try{localStorage.setItem(SB_COLLAPSE_KEY,on?'1':'0');}catch(e){}
  sbHideTip();
}
function toggleSbCollapse(){ setSbCollapsed(!document.body.classList.contains('sb-collapsed')); }
// Settings and the organiser need the full width — open it out first
function sbExpand(){ if(document.body.classList.contains('sb-collapsed')) setSbCollapsed(false); }

function sbTipText(el){
  if(el.id==='rt-live') return el.textContent.replace(/^[●○]\s*/,'');
  let t='';
  el.childNodes.forEach(n=>{ if(!(n.classList&&(n.classList.contains('icon')||n.classList.contains('sb-badge')))) t+=n.textContent; });
  return t.trim();
}
function sbHideTip(){ const t=document.querySelector('.sb-tip'); if(t) t.classList.remove('show'); }
function sbShowTip(el){
  let tip=document.querySelector('.sb-tip');
  if(!tip){ tip=document.createElement('div'); tip.className='sb-tip'; document.body.appendChild(tip); }
  const badge=el.querySelector('.sb-badge'), n=badge?badge.textContent.trim():'';
  tip.innerHTML=esc(sbTipText(el))+(el.classList.contains('disabled')?' <span style="opacity:.55;font-weight:500">· coming soon</span>':'')
    +(n&&n!=='0'&&n!=='—'?'<span class="n">'+esc(n)+'</span>':'');
  const r=el.getBoundingClientRect(), sr=document.querySelector('.sidebar').getBoundingClientRect();
  tip.style.left=(sr.right+8)+'px';
  tip.style.top=(r.top+r.height/2-tip.offsetHeight/2)+'px';
  tip.classList.add('show');
}

function initSbCollapse(){
  let on=false; try{on=localStorage.getItem(SB_COLLAPSE_KEY)==='1';}catch(e){}
  setSbCollapsed(on);
  const sb=document.querySelector('.sidebar'); if(!sb) return;
  // Delegated — the organiser re-renders the nav
  const TIP='.sb-item,.sb-new-btn,.sb-config-toggle,#rt-live';
  sb.addEventListener('mouseover',e=>{
    if(!document.body.classList.contains('sb-collapsed')) return;
    const el=e.target.closest(TIP); if(el) sbShowTip(el); else sbHideTip();
  });
  sb.addEventListener('mouseleave',sbHideTip);
  sb.addEventListener('scroll',sbHideTip,{passive:true});
  // Zero / empty badges would be noise on the rail; flag them so CSS can hide them there
  const nav=sb.querySelector('.sb-nav');
  // Alert badges: hidden at zero; when the count goes up they give one ping (8 Dec 2026)
  const markZero=()=>nav.querySelectorAll('.sb-badge').forEach(b=>{
    const v=b.textContent.trim(),n=parseInt(v,10)||0,prev=parseInt(b.dataset.n||'0',10);
    if(String(n)===b.dataset.n&&b.hasAttribute('data-zero')===!n)return; // unchanged — stops observer loops
    b.dataset.n=String(n);
    b.toggleAttribute('data-zero',!n);
    const item=b.closest('.sb-item');if(item)item.classList.toggle('has-alert',!!n);
    if(n>prev&&b.classList.contains('sb-alert')){b.classList.remove('ping');void b.offsetWidth;b.classList.add('ping');}
  });
  if(nav){ markZero(); new MutationObserver(markZero).observe(nav,{subtree:true,childList:true,characterData:true}); }
  // [ toggles, unless typing
  document.addEventListener('keydown',e=>{
    if(e.key!=='['||e.ctrlKey||e.metaKey||e.altKey) return;
    const a=document.activeElement;
    if(a&&(a.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    if(document.querySelector('.modal-overlay.open')) return;
    e.preventDefault(); toggleSbCollapse();
  });
}

// ── Tap-to-move sheet (replaces drag on touch) ──────────────────────
let tapMoveCtx=null;

function openTapMove(e,kind,id){
  if(e){e.stopPropagation();e.preventDefault();}
  let title,lanes,current,apply;
  const reg=(window.TAPMOVE_KINDS||{})[kind]; // later section files register their boards here
  if(reg){
    const c=reg(id); if(!c) return;
    title=c.title; lanes=c.lanes; current=c.current; apply=c.apply;
  }else if(kind==='mv'){
    const m=(allMovements||[]).find(x=>x.id===id); if(!m) return;
    current=m.movement_status;
    // 'in_progress' is retired — only offer it if the card is already sitting there
    lanes=MV_KANBAN_COLS.filter(c=>c.key!=='in_progress'||current==='in_progress')
                        .map(c=>({key:c.key,label:c.label}));
    title='Move movement to'; apply=mvSetStatus;
  }else{
    const f=(allFines||[]).find(x=>x.id===id); if(!f) return;
    current=f.status;
    lanes=FINE_KAN_MAIN.concat(FINE_KAN_PARKED).map(k=>({key:k,label:FINE_STATUS_LABEL[k]||k}));
    title='Move fine to'; apply=fineSetStatus;
  }
  tapMoveCtx={id,apply};
  let sheet=document.getElementById('tapmove-sheet');
  if(!sheet){
    sheet=document.createElement('div');
    sheet.id='tapmove-sheet'; sheet.className='tapmove-sheet';
    sheet.addEventListener('click',ev=>{ if(ev.target===sheet) closeTapMove(); });
    document.body.appendChild(sheet);
  }
  sheet.innerHTML='<div class="tapmove-panel">'
    +'<div class="tapmove-title">'+esc(title)+'</div>'
    + lanes.map(l=>l.key===current
        ? '<div class="tapmove-opt current">'+esc(l.label)+'</div>'
        : '<div class="tapmove-opt" onclick="tapMoveApply(\''+l.key+'\')">'+esc(l.label)+'</div>').join('')
    +'<div class="tapmove-cancel" onclick="closeTapMove()">Cancel</div>'
    +'</div>';
  sheet.classList.add('open');
}
function closeTapMove(){
  const sheet=document.getElementById('tapmove-sheet');
  if(sheet) sheet.classList.remove('open');
  tapMoveCtx=null;
}
async function tapMoveApply(status){
  const ctx=tapMoveCtx; closeTapMove();
  if(!ctx) return;
  await ctx.apply(ctx.id,status);   // same code path drag-and-drop uses
}

// Mobile/tablet chrome: hamburger + off-canvas sidebar + tap-to-move
initResponsiveNav();
// Views injected by later files (orders, fleet, mileage, onboarding, users, licence
// checks, settings, whatsapp…) don't exist yet at this point, so on phones they had
// no ☰ button (found 7 Dec 2026). It skips topbars that already have one, so run it
// again once every script has run.
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initResponsiveNav);
initSbCollapse();
