// ─── ASK ORBIS — chat assistant, stage 1 (questions only) ───
// Floating ✦ button → side panel (desktop) / full screen (phone). Questions go to the
// Supabase Edge Function ask-orbis, which has Claude look things up under the user's
// own sign-in (read-only). Mic = browser speech recognition where available (Chrome,
// Edge, Safari); the phone keyboard's own dictation works everywhere. CVB-/CVM-/CVN-
// refs in answers open the record. Conversation kept per machine (localStorage).
const ASK_KEY='covase_ask_chat';
let askMsgs=[],askBusy=false,askRec=null,askSpoke=false;
try{askMsgs=JSON.parse(localStorage.getItem(ASK_KEY)||'[]')||[];}catch(e){askMsgs=[];}

function askH(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function askSave(){try{localStorage.setItem(ASK_KEY,JSON.stringify(askMsgs.slice(-40)));}catch(e){}}

function askInit(){
  if(document.getElementById('ask-fab'))return;
  const fab=document.createElement('button');
  fab.id='ask-fab';fab.type='button';fab.title='Ask ORBIS';fab.setAttribute('aria-label','Ask ORBIS');
  fab.innerHTML='<span class="ask-fab-star">✦</span><span class="ask-fab-txt">Ask</span>';
  fab.onclick=()=>askOpen();
  document.body.appendChild(fab);
  const p=document.createElement('div');
  p.id='ask-panel';p.setAttribute('role','dialog');p.setAttribute('aria-label','Ask ORBIS');
  p.innerHTML=`<div class="ask-head"><div class="ask-title">✦ Ask ORBIS</div>
      <button type="button" class="ask-hbtn" onclick="askSiri()" title="Ask by voice with Siri on your iPhone">🎙 Siri</button>
      <button type="button" class="ask-hbtn" onclick="askNew()" title="Start a new conversation">New chat</button>
      <button type="button" class="ask-hbtn ask-x" onclick="askClose()" title="Close" aria-label="Close">✕</button></div>
    <div class="ask-body" id="ask-body"></div>
    <form class="ask-foot" onsubmit="event.preventDefault();askSend()">
      <textarea id="ask-input" rows="1" placeholder="Ask a question…" onkeydown="askKey(event)" oninput="askGrow(this)"></textarea>
      <button type="button" id="ask-mic" class="ask-mic" onclick="askMic()" title="Speak your question" aria-label="Speak your question">🎤</button>
      <button type="submit" id="ask-go" class="ask-go" aria-label="Send">➤</button>
    </form>`;
  document.body.appendChild(p);
  if(!(window.SpeechRecognition||window.webkitSpeechRecognition))document.getElementById('ask-mic').style.display='none';
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key==='/'){e.preventDefault();document.body.classList.contains('ask-open')?askClose():askOpen();}
    else if(e.key==='Escape'&&document.body.classList.contains('ask-open')&&!document.querySelector('.modal-overlay.open'))askClose();
  });
  askRender();
  // Opened from the iPhone home-screen icon: go straight to the question box.
  if((window.navigator.standalone||matchMedia('(display-mode: standalone)').matches)&&window.innerWidth<=700)
    covaseAuthWait().then(()=>askOpen()).catch(()=>{});
}
function askOpen(){
  document.body.classList.add('ask-open');askRender();
  const i=document.getElementById('ask-input');if(i&&!IS_TOUCH_ASK())setTimeout(()=>i.focus(),50);
}
function IS_TOUCH_ASK(){return typeof IS_TOUCH!=='undefined'?IS_TOUCH:matchMedia('(hover:none) and (pointer:coarse)').matches;}
function askClose(){document.body.classList.remove('ask-open');askStopMic();try{speechSynthesis.cancel();}catch(e){}}
function askNew(){if(askBusy)return;askSiriOpen=false;askMsgs=[];askSave();askRender();const i=document.getElementById('ask-input');if(i)i.focus();}
function askKey(e){if(e.key==='Enter'&&!e.shiftKey&&!IS_TOUCH_ASK()){e.preventDefault();askSend();}}
function askGrow(t){t.style.height='auto';t.style.height=Math.min(140,t.scrollHeight)+'px';}

const ASK_EXAMPLES=['Which hires end this week?','What\'s on hire for Woodland Trust right now?','Any new fines today?','How many movements are awaiting invoice?'];
function askRender(){
  const b=document.getElementById('ask-body');if(!b)return;
  if(askSiriOpen){askSiriRender();return;}
  if(!askMsgs.length){
    b.innerHTML=`<div class="ask-empty"><div class="ask-empty-t">Ask me about anything in Covase Tools.</div>
      <div class="ask-empty-s">I can look things up, but I can't change anything yet.</div>
      <div class="ask-chips">${ASK_EXAMPLES.slice(0,4).map(q=>`<button type="button" class="ask-chip" onclick="askSend(${askH(JSON.stringify(q))})">${askH(q)}</button>`).join('')}</div></div>`;
    return;
  }
  b.innerHTML=askMsgs.map((m,i)=>m.role==='user'
    ?`<div class="ask-msg ask-u">${askH(m.content).replace(/\n/g,'<br>')}</div>`
    :`<div class="ask-msg ask-a${m.error?' ask-err':''}">${askMd(m.content)}${m.log_id?`<div class="ask-rate"><button type="button" class="${m.rating===1?'on':''}" onclick="askRate(${i},1)" title="Helpful">👍</button><button type="button" class="${m.rating===-1?'on':''}" onclick="askRate(${i},-1)" title="Wrong or unhelpful">👎</button></div>`:''}</div>`).join('')
    +(askBusy?'<div class="ask-msg ask-a ask-wait"><span></span><span></span><span></span> Looking it up…</div>':'');
  b.scrollTop=b.scrollHeight;
}
// Small, safe markdown: escape first, then bold/italic/code, lists, tables, refs → links.
function askMd(src){
  const lines=String(src||'').split('\n');let out='',list=null,tbl=null;
  const inline=s=>askH(s)
    .replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')
    .replace(/`([^`]+)`/g,'<code>$1</code>')
    .replace(/(^|[\s(])\*(?!\s)([^*]+?)\*(?=[\s).,;:!?]|$)/g,'$1<em>$2</em>')
    .replace(/\b(CV[BMNO]-\d{3,6})\b/g,'<a href="#" class="ask-ref" onclick="event.preventDefault();askOpenRef(\'$1\')">$1</a>');
  const closeList=()=>{if(list){out+=`</${list}>`;list=null;}};
  const closeTbl=()=>{if(tbl){out+='<div class="ask-tw"><table class="ask-t">'+tbl.map((r,i)=>'<tr>'+r.map(c=>i===0?`<th>${inline(c)}</th>`:`<td>${inline(c)}</td>`).join('')+'</tr>').join('')+'</table></div>';tbl=null;}};
  for(const raw of lines){
    const l=raw.trimEnd();
    if(/^\s*\|.*\|\s*$/.test(l)){closeList();if(/^\s*\|[\s:|-]+\|\s*$/.test(l))continue;(tbl=tbl||[]).push(l.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim()));continue;}
    closeTbl();
    let m;
    if((m=l.match(/^\s*[-*•]\s+(.*)$/))){if(list!=='ul'){closeList();out+='<ul>';list='ul';}out+=`<li>${inline(m[1])}</li>`;continue;}
    if((m=l.match(/^\s*\d+[.)]\s+(.*)$/))){if(list!=='ol'){closeList();out+='<ol>';list='ol';}out+=`<li>${inline(m[1])}</li>`;continue;}
    closeList();
    if((m=l.match(/^#{1,4}\s+(.*)$/))){out+=`<div class="ask-h">${inline(m[1])}</div>`;continue;}
    if(!l.trim()){out+='<div class="ask-gap"></div>';continue;}
    out+=`<p>${inline(l)}</p>`;
  }
  closeList();closeTbl();return out;
}
async function askOpenRef(ref){
  try{
    if(ref.startsWith('CVB-')){
      if(!hiresLoaded)await loadHires();
      const h=(allHires||[]).find(x=>x.job_ref===ref);
      if(!h){toast(ref+' isn\'t in the latest 500 bookings','error');return;}
      if(window.innerWidth<=1024)askClose();openEditHire(h.id);
    }else if(ref.startsWith('CVM-')){
      if(!movementsLoaded)await loadMovements();
      const m=(allMovements||[]).find(x=>x.job_ref===ref);
      if(!m){toast(ref+' not found','error');return;}
      if(window.innerWidth<=1024)askClose();openEditMovement(m.id);
    }else if(ref.startsWith('CVN-')&&typeof showView==='function'){
      if(window.innerWidth<=1024)askClose();showView('onboarding');toast('Opened Driver onboarding — look for '+ref);
    }else if(ref.startsWith('CVO-')&&typeof showView==='function'){
      if(window.innerWidth<=1024)askClose();showView('orders');toast('Opened Orders — look for '+ref);
    }
  }catch(e){toast('Couldn\'t open '+ref,'error');}
}
function askContext(){
  const ctx={view:(typeof currentViewId!=='undefined'?currentViewId:null)};
  const open=id=>document.getElementById(id)?.classList.contains('open');
  try{
    if(open('hire-modal')&&editHireId){const h=(allHires||[]).find(x=>x.id===editHireId);if(h)ctx.record={type:'hire',id:h.id,job_ref:h.job_ref,driver:h.driver,vehicle_reg:h.vehicle_reg};}
    else if(open('movement-modal')&&editMovementId){const m=(allMovements||[]).find(x=>x.id===editMovementId);if(m)ctx.record={type:'movement',id:m.id,job_ref:m.job_ref,vehicle_reg:m.vehicle_reg};}
    else if(open('fine-modal')&&editFineId){const f=(allFines||[]).find(x=>x.id===editFineId);if(f)ctx.record={type:'fine',id:f.id,vehicle_reg:f.vehicle_reg,issuer_ref:f.issuer_ref,driver:f.driver_name};}
  }catch(e){}
  return ctx;
}
async function askSend(text){
  const inp=document.getElementById('ask-input');
  const q=String(text!=null?text:(inp?inp.value:'')).trim();
  if(!q||askBusy)return;
  askSiriOpen=false;
  if(text==null)askSpoke=false;
  if(inp){inp.value='';askGrow(inp);}
  askStopMic();
  askMsgs.push({role:'user',content:q});askBusy=true;askSave();askRender();
  const spoke=askSpoke;askSpoke=false;
  let msg;
  try{
    await covaseAuthWait();
    const {url,key}=covaseAuthBase();
    const r=await fetch(url+'/functions/v1/ask-orbis',{method:'POST',
      headers:{apikey:key,Authorization:'Bearer '+covaseAuthToken(),'Content-Type':'application/json'},
      body:JSON.stringify({messages:askMsgs.filter(m=>!m.error).map(m=>({role:m.role,content:m.content})),context:askContext()})});
    const j=await r.json().catch(()=>({}));
    if(r.status===404&&!j.message)msg={role:'assistant',content:'The assistant isn\'t set up yet.',error:true};
    else if(!j.ok)msg={role:'assistant',content:j.message||'Something went wrong — try again.',error:true};
    else msg={role:'assistant',content:j.answer,log_id:j.log_id||null};
  }catch(e){msg={role:'assistant',content:'Couldn\'t reach the assistant — check your connection and try again.',error:true};}
  askBusy=false;askMsgs.push(msg);askSave();askRender();
  if(spoke&&!msg.error)askSpeak(msg.content);
}
async function askRate(i,v){
  const m=askMsgs[i];if(!m||!m.log_id)return;
  m.rating=m.rating===v?null:v;askSave();askRender();
  try{await sbReq('covase_assistant_log?id=eq.'+m.log_id,{method:'PATCH',body:{rating:m.rating},prefer:'return=minimal'});}catch(e){}
  if(m.rating===-1)toast('Thanks — tell me what was wrong in your next message and Simon can improve it');
}
// ── Voice ──
function askMic(){
  if(askRec){askStopMic();return;}
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return;
  const inp=document.getElementById('ask-input');const base=inp.value?inp.value.trim()+' ':'';
  const rec=new SR();rec.lang='en-GB';rec.interimResults=true;rec.continuous=false;
  let finalText='';
  rec.onresult=e=>{let interim='';finalText='';for(let i=0;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)finalText+=t;else interim+=t;}inp.value=base+finalText+interim;askGrow(inp);};
  rec.onerror=e=>{if(e.error==='not-allowed'||e.error==='service-not-allowed')toast('Microphone blocked — allow it for this site, or use your keyboard\'s dictation','error');};
  rec.onend=()=>{const had=askRec===rec;askRec=null;document.getElementById('ask-mic')?.classList.remove('on');if(had&&inp.value.trim()){askSpoke=true;askSend(inp.value);}};
  askRec=rec;document.getElementById('ask-mic').classList.add('on');
  try{speechSynthesis.cancel();}catch(e){}
  try{rec.start();}catch(e){askRec=null;document.getElementById('ask-mic').classList.remove('on');}
}
function askStopMic(){const r=askRec;if(r){askRec=null;try{r.abort();}catch(e){}document.getElementById('ask-mic')?.classList.remove('on');}}
function askSpeak(md){
  try{
    if(!window.speechSynthesis)return;
    const plain=String(md).replace(/\|[\s:|-]+\|/g,' ').replace(/[|*`#•]/g,' ').replace(/\bCV([BMNO])-(\d+)/g,'C V $1 $2').replace(/\s+/g,' ').trim();
    const u=new SpeechSynthesisUtterance(plain.slice(0,1200));u.lang='en-GB';
    speechSynthesis.cancel();speechSynthesis.speak(u);
  }catch(e){}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',askInit);else askInit();

// ── Siri (stage 2): personal key + Shortcut instructions ──
// The key is made here, shown once, and only its SHA-256 is saved (covase_siri_keys).
// The Shortcut POSTs {question} to ask-orbis with header X-Siri-Key and speaks the reply.
let askSiriOpen=false,askSiriKeys=null,askSiriNew='';
function askFnUrl(){return covaseAuthBase().url+'/functions/v1/ask-orbis';}
function askSiri(){askSiriOpen=!askSiriOpen;askSiriNew='';askRender();if(askSiriOpen)askSiriLoad();}
async function askSiriLoad(){
  try{askSiriKeys=await sbReq('covase_siri_keys?revoked_at=is.null&select=id,label,created_at,last_used_at&order=created_at.desc');}
  catch(e){askSiriKeys=[];toast('Couldn\'t load your Siri keys','error');}
  askRender();
}
function askCopy(t,what){
  (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>toast((what||'Copied')+' — copied','success'))
    .catch(()=>{const i=document.createElement('textarea');i.value=t;document.body.appendChild(i);i.select();try{document.execCommand('copy');toast((what||'Copied')+' — copied','success');}catch(e){}i.remove();});
}
async function askSiriMake(){
  const b=new Uint8Array(24);crypto.getRandomValues(b);
  const key='orbis_'+btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)))).map(x=>x.toString(16).padStart(2,'0')).join('');
  const label=/iPhone|iPad/.test(navigator.userAgent)?(navigator.userAgent.match(/iPhone|iPad/)[0]):'Siri';
  try{await sbReq('covase_siri_keys',{method:'POST',body:{key_hash:h,label},prefer:'return=minimal'});askSiriNew=key;await askSiriLoad();}
  catch(e){toast('Couldn\'t make a key: '+e.message,'error');}
}
async function askSiriCancel(id){
  if(!confirm('Cancel this Siri key? Any Shortcut using it will stop working.'))return;
  try{await sbReq('covase_siri_keys?id=eq.'+id,{method:'PATCH',body:{revoked_at:new Date().toISOString()},prefer:'return=minimal'});askSiriNew='';await askSiriLoad();toast('Siri key cancelled','success');}
  catch(e){toast('Couldn\'t cancel: '+e.message,'error');}
}
function askSiriRender(){
  const b=document.getElementById('ask-body');const url=askFnUrl();
  const keys=askSiriKeys==null?'<p class="ask-s-muted">Loading…</p>':!askSiriKeys.length?'<p class="ask-s-muted">You have no Siri key yet.</p>'
    :'<ul class="ask-s-keys">'+askSiriKeys.map(k=>`<li><span><strong>${askH(k.label||'Siri')}</strong> · made ${askH(fmtUK(String(k.created_at).slice(0,10)))}${k.last_used_at?' · last used '+askH(fmtUK(String(k.last_used_at).slice(0,10))):' · not used yet'}</span><button type="button" onclick="askSiriCancel(${k.id})">Cancel</button></li>`).join('')+'</ul>';
  const code=(t,what)=>`<div class="ask-s-code"><code>${askH(t)}</code><button type="button" onclick="askCopy(${askH(JSON.stringify(t))},'${what}')">Copy</button></div>`;
  b.innerHTML=`<div class="ask-siri">
    <div class="ask-s-h">🎙 Ask ORBIS with Siri</div>
    <p>Say <strong>“Hey Siri, Ask ORBIS”</strong>, speak your question, and Siri reads the answer back. Like the chat, it can only look things up.</p>
    <div class="ask-s-step"><b>1</b><div><strong>Your Siri key</strong>${keys}
      ${askSiriNew?`<div class="ask-s-new">Here's your new key. Copy it now — it won't be shown again.${code(askSiriNew,'Siri key')}</div>`
        :`<button type="button" class="ask-s-btn" onclick="askSiriMake()">Make a Siri key</button>`}
      <p class="ask-s-muted">Keep it private: anyone with it can ask questions as you. If your phone goes missing, cancel it here.</p></div></div>
    <div class="ask-s-step"><b>2</b><div><strong>Make the Shortcut</strong> (on your iPhone, in the Shortcuts app)
      <ol>
        <li>Tap <strong>+</strong>, then rename the shortcut to <strong>Ask ORBIS</strong>.</li>
        <li>Add the action <strong>Ask for Input</strong>. Set the question to <em>What's your question?</em></li>
        <li>Add <strong>Get Contents of URL</strong>. For the address, paste:${code(url,'Address')}</li>
        <li>In that action, tap the arrow to show more and set:
          <ul><li><strong>Method:</strong> POST</li>
          <li><strong>Headers:</strong> add one. Key <code>X-Siri-Key</code>, value: paste your Siri key.</li>
          <li><strong>Request Body:</strong> JSON. Add a <em>Text</em> field with key <code>question</code>, and for its value pick <strong>Provided Input</strong>.</li></ul></li>
        <li>Add <strong>Speak Text</strong>, and make it speak <strong>Contents of URL</strong>.</li>
        <li>Tap <strong>Done</strong>.</li>
      </ol></div></div>
    <div class="ask-s-step"><b>3</b><div><strong>Try it:</strong> “Hey Siri, Ask ORBIS” … “Which hires end this week?”. Follow-up questions within 10 minutes remember the last few, so “what about next week?” works.</div></div>
    <button type="button" class="ask-hbtn ask-s-back" onclick="askSiri()">‹ Back to the chat</button>
  </div>`;
}
