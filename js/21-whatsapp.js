// ─── WHATSAPP (phase-whatsapp.sql; n8n "Covase — WhatsApp Send" 4serCMw6o6xswzFV) ───
// Simon, 7 Dec 2026: the standalone WhatsApp Business dashboard moved in here.
// Data: whatsapp_messages (members READ-ONLY) + view whatsapp_conversations (one row
// per chat). The bot (n8n "Whatsappbiz") logs each customer message and its reply
// through a direct Postgres credential. Staff replies go out through n8n webhook
// covase-whatsapp-send ({token, phone, text}): sign-in checked, existing conversation
// only, sent with n8n's WhatsApp credential, logged as sender_type 'human' + sent_by.
// Live: RT_TABLES.whatsapp_messages (08-chrome.js) → waOnRealtime(); plus a 30 s
// refresh only while this screen is on show, and on tab focus. Badge = chats whose
// last message is the customer's and is under 24 h old (WhatsApp's free-reply window).
const WA_SEND_HOOK='https://covase.app.n8n.cloud/webhook/covase-whatsapp-send';
const WA_WINDOW_MS=24*3600*1000;
const WA_POLL_MS=30000;
let waConvs=[],waSel=null,waLoaded=false,waLoading=null,waTimer=null,waSending=false;
let waShown=new Set(),waLastDay=null,waChatRows=[];

lsInjectView('view-whatsapp',`
  <div class="topbar"><h1>WhatsApp</h1>
    <span class="wa-topnote" id="wa-topnote"></span>
    <button class="topbar-btn" onclick="waLoad()">↻ Refresh</button></div>
  <div class="content wa-content">
    <div class="wa-shell" id="wa-shell">
      <aside class="wa-list-pane">
        <div class="wa-search"><input id="wa-search" type="search" placeholder="Search name, number or message" autocomplete="off"></div>
        <div class="wa-list" id="wa-list"><div class="loading">Loading conversations…</div></div>
      </aside>
      <section class="wa-chat-pane" id="wa-chat">
        <div class="empty-state"><div style="font-size:30px">💬</div><div>Pick a conversation on the left</div></div>
      </section>
    </div>
  </div>`);

// ── Small helpers (own escaper: the shared esc() leaves ' alone and blanks 0) ──
function waEsc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function waPhoneLabel(p){p=String(p||'');return /^\d+$/.test(p)?'+'+p:p;}
function waName(c){return c&&c.customer_name&&c.customer_name!==c.phone_number?c.customer_name:waPhoneLabel(c&&c.phone_number);}
function waInitials(c){
  const n=c&&c.customer_name&&c.customer_name!==c.phone_number?String(c.customer_name).trim():'';
  if(!n||/^\+?[\d\s]+$/.test(n))return '👤';
  const p=n.split(/\s+/),a=Array.from(p[0])[0]||'',b=p.length>1?(Array.from(p[p.length-1])[0]||''):'';
  return (a+b).toUpperCase();
}
function waColour(s){const cols=['#242254','#03d3c6','#8b5cf6','#ff7650','#3d7a00','#4e5068','#b83d1a','#0e9f97'];let h=0;s=String(s||'');for(let i=0;i<s.length;i++)h=s.charCodeAt(i)+((h<<5)-h);return cols[Math.abs(h)%cols.length];}
function waAvatar(c){
  const img=c&&typeof c.customer_avatar_url==='string'&&/^https:\/\//i.test(c.customer_avatar_url)?c.customer_avatar_url:'';
  return `<div class="wa-av" style="background:${waColour(c&&c.phone_number)}">${waEsc(waInitials(c))}${img?`<img src="${waEsc(img)}" alt="" onerror="this.remove()">`:''}</div>`;
}
function waDayKey(d){return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();}
function waDaysAgo(d){const a=new Date(d.getFullYear(),d.getMonth(),d.getDate()),n=new Date(),b=new Date(n.getFullYear(),n.getMonth(),n.getDate());return Math.round((b-a)/864e5);}
function waClock(d){return d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});}
function waListTime(ts){const d=new Date(ts);if(isNaN(d))return '';const n=waDaysAgo(d);if(n<=0)return waClock(d);if(n===1)return 'Yesterday';if(n<7)return d.toLocaleDateString('en-GB',{weekday:'long'});return d.toLocaleDateString('en-GB');}
function waDayLabel(d){const n=waDaysAgo(d);if(n<=0)return 'Today';if(n===1)return 'Yesterday';if(n<7)return d.toLocaleDateString('en-GB',{weekday:'long'});return d.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});}
function waAgo(ts){
  const d=new Date(ts);if(isNaN(d))return '';const m=(Date.now()-d)/6e4;
  if(m<1)return 'just now';if(m<60)return Math.floor(m)+' min ago';
  const n=waDaysAgo(d);if(n<=0)return 'today at '+waClock(d);if(n===1)return 'yesterday at '+waClock(d);return waDayLabel(d);
}
function waInWindow(c){return !!(c&&c.last_customer_at&&Date.now()-Date.parse(c.last_customer_at)<WA_WINDOW_MS);}
function waWaiting(c){return !!c&&c.last_sender==='customer'&&waInWindow(c);}
function waAwaitingCount(){return waConvs.filter(waWaiting).length;}
function waWho(m){
  if(m.sender_type==='customer')return '';
  if(m.sender_type==='human'){
    const e=String(m.sent_by||'');if(!e)return 'Covase';
    return e.split('@')[0].split(/[._-]+/).filter(Boolean).map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');
  }
  return 'Bot';
}
function waBadge(){const b=document.getElementById('badge-whatsapp');if(b)b.textContent=String(waAwaitingCount());}
function waOnScreen(){return typeof currentViewId!=='undefined'&&currentViewId==='whatsapp'&&!document.hidden;}

// ── Loading ──
function waLoad(){
  if(waLoading)return waLoading;
  waLoading=(async()=>{
    try{
      const rows=await sbReq('whatsapp_conversations?select=*&order=last_timestamp.desc&limit=1000');
      waConvs=Array.isArray(rows)?rows:[];
      waLoaded=true;
      waRenderList();waBadge();waTopNote();
      if(waSel)await waLoadChat(false);
    }catch(e){
      console.error('WhatsApp load failed',e);
      if(!waLoaded){const l=document.getElementById('wa-list');if(l)l.innerHTML='<div class="empty-state">Couldn\'t load the WhatsApp conversations.<br><button class="topbar-btn" onclick="waLoad()">Try again</button></div>';}
    }finally{waLoading=null;}
  })();
  return waLoading;
}
function waTopNote(){
  const el=document.getElementById('wa-topnote');if(!el)return;
  const n=waAwaitingCount();
  el.textContent=n?n+' waiting for a reply':'';
}
function waOpenView(){
  waLoad();
  clearInterval(waTimer);
  waTimer=setInterval(()=>{if(waOnScreen())waLoad();},WA_POLL_MS);
}
function waOnRealtime(){if(waLoaded||waOnScreen())waLoad();}
document.addEventListener('visibilitychange',()=>{if(waOnScreen())waLoad();});

// ── Conversation list ──
function waRenderList(){
  const box=document.getElementById('wa-list');if(!box)return;
  if(!waConvs.length){box.innerHTML='<div class="empty-state">No WhatsApp conversations yet</div>';return;}
  box.innerHTML=waConvs.map(c=>{
    const waiting=waWaiting(c);
    const mine=c.last_sender!=='customer'?'<span class="wa-tick">✓</span> ':'';
    return `<div class="wa-conv${c.phone_number===waSel?' active':''}${waiting?' waiting':''}" data-phone="${waEsc(c.phone_number)}" role="button" tabindex="0">
      ${waAvatar(c)}
      <div class="wa-conv-main">
        <div class="wa-conv-top"><div class="wa-name">${waEsc(waName(c))}${c.customer_name&&c.customer_name!==c.phone_number?`<span class="wa-phone">${waEsc(waPhoneLabel(c.phone_number))}</span>`:''}</div><div class="wa-time">${waEsc(waListTime(c.last_timestamp))}</div></div>
        <div class="wa-conv-bottom"><div class="wa-last">${mine}${waEsc(c.last_message)}</div>${waiting?'<span class="wa-pill" title="Last message is theirs, under 24 hours old">Reply</span>':''}</div>
      </div>
    </div>`;
  }).join('');
  waFilter();
}
function waFilter(){
  const q=(document.getElementById('wa-search')||{}).value;const term=String(q||'').trim().toLowerCase();
  const by=new Map(waConvs.map(c=>[c.phone_number,c]));
  document.querySelectorAll('#wa-list .wa-conv').forEach(el=>{
    const c=by.get(el.dataset.phone);
    const hay=c?(waName(c)+' '+c.phone_number+' '+waPhoneLabel(c.phone_number)+' '+(c.last_message||'')).toLowerCase():'';
    el.style.display=!term||hay.includes(term)?'':'none';
  });
}

// ── Open chat ──
async function waOpen(phone){
  const shell=document.getElementById('wa-shell');if(shell)shell.classList.add('chat-open');
  if(phone===waSel&&document.getElementById('wa-msgs'))return;   // already open: keep any half-typed reply
  waSel=phone;waShown=new Set();waLastDay=null;waChatRows=[];
  waRenderList();
  waRenderChatShell();
  await waLoadChat(true);
}
function waRenderChatShell(){
  const c=waConvs.find(x=>x.phone_number===waSel);const pane=document.getElementById('wa-chat');if(!pane||!c)return;
  pane.innerHTML=`
    <div class="wa-chat-head">
      <button class="wa-back" type="button" title="Back to the list" onclick="waBack()">‹</button>
      ${waAvatar(c)}
      <div class="wa-chat-who"><div class="wa-chat-name">${waEsc(waName(c))}</div><div class="wa-chat-sub" id="wa-chat-sub"></div></div>
    </div>
    <div class="wa-msgs" id="wa-msgs"><div class="loading">Loading messages…</div></div>
    <div class="wa-note" id="wa-note" style="display:none"></div>
    <div class="wa-compose">
      <textarea id="wa-input" rows="1" placeholder="Type a reply" title="Enter sends · Shift+Enter starts a new line"></textarea>
      <button class="wa-send" id="wa-send" type="button" title="Send on WhatsApp" disabled>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg></button>
    </div>`;
  const ta=document.getElementById('wa-input'),btn=document.getElementById('wa-send');
  ta.addEventListener('input',()=>{ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,140)+'px';btn.disabled=!ta.value.trim()||waSending;});
  ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();waSend();}});
  btn.addEventListener('click',waSend);
  waChatInfo();
  if(!(typeof IS_TOUCH!=='undefined'&&IS_TOUCH))ta.focus();
}
function waChatInfo(){
  const c=waConvs.find(x=>x.phone_number===waSel);if(!c)return;
  const sub=document.getElementById('wa-chat-sub');
  if(sub)sub.textContent=waPhoneLabel(c.phone_number)+' · last message '+waAgo(c.last_timestamp);
  const note=document.getElementById('wa-note');
  if(note){
    const out=!waInWindow(c);
    note.style.display=out?'':'none';
    note.textContent=out?(c.last_customer_at?'Their last message was '+waAgo(c.last_customer_at)+'. WhatsApp only allows a normal reply within 24 hours of the customer\'s last message, so this one may be refused.':'They haven\'t messaged yet, so WhatsApp may refuse a normal reply.'):'';
  }
}
function waBack(){
  const shell=document.getElementById('wa-shell');if(shell)shell.classList.remove('chat-open');
}
async function waLoadChat(first){
  const phone=waSel;if(!phone)return;
  try{
    const rows=await sbReq('whatsapp_messages?phone_number=eq.'+encodeURIComponent(phone)+'&select=id,phone_number,message_text,sender_type,sent_by,status,timestamp&order=timestamp.asc,id.asc&limit=1000');
    if(phone!==waSel)return;
    const box=document.getElementById('wa-msgs');if(!box)return;
    if(first)box.innerHTML='';
    (rows||[]).forEach(m=>waAppend(m,first));
    if(first)box.scrollTop=box.scrollHeight;
    waChatInfo();
  }catch(e){
    console.error('WhatsApp chat load failed',e);
    if(first){const box=document.getElementById('wa-msgs');if(box)box.innerHTML='<div class="empty-state">Couldn\'t load this conversation.</div>';}
  }
}
function waAppend(m,quiet){
  const box=document.getElementById('wa-msgs');
  if(!box||!m||m.phone_number!==waSel||waShown.has(m.id))return;
  const near=box.scrollHeight-box.scrollTop-box.clientHeight<160;
  waShown.add(m.id);
  const t=new Date(m.timestamp);
  if(!isNaN(t)&&waDayKey(t)!==waLastDay){waLastDay=waDayKey(t);box.insertAdjacentHTML('beforeend',`<div class="wa-day">${waEsc(waDayLabel(t))}</div>`);}
  const out=m.sender_type!=='customer',who=waWho(m);
  box.insertAdjacentHTML('beforeend',`<div class="wa-bub ${out?'out':'in'}${m.sender_type==='ai'?' bot':''}" data-id="${waEsc(m.id)}"><div class="wa-text">${waEsc(m.message_text)}</div><div class="wa-meta">${who?waEsc(who)+' · ':''}${isNaN(t)?'':waEsc(waClock(t))}${out?' <span class="wa-tick">✓✓</span>':''}</div></div>`);
  if(!quiet&&(near||out))box.scrollTo({top:box.scrollHeight,behavior:'smooth'});
}

// ── Send (n8n covase-whatsapp-send) ──
async function waSend(){
  const ta=document.getElementById('wa-input'),btn=document.getElementById('wa-send');
  if(!ta||!waSel||waSending)return;
  const text=ta.value.trim();if(!text)return;
  const phone=waSel;
  waSending=true;btn.disabled=true;ta.disabled=true;
  try{
    await covaseAuthWait();
    let r;
    try{
      r=await fetch(WA_SEND_HOOK,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:covaseAuthToken(),phone,text})});
    }catch(netErr){throw new Error('couldn\'t reach n8n — is the WhatsApp Send workflow switched on?');}
    if(r.status===404)throw new Error('the WhatsApp Send workflow is not switched on in n8n yet');
    const j=await r.json().catch(()=>({}));
    if(!r.ok||!j.ok)throw new Error(j.error||j.message||('HTTP '+r.status));
    if(phone===waSel){ta.value='';ta.style.height='auto';}
    if(j.message&&j.message.id)waAppend(j.message);
    if(j.logged===false)toast('Sent on WhatsApp, but it couldn\'t be saved here','error');
    else toast('Sent on WhatsApp','success');
    waLoad();
  }catch(e){
    toast('Not sent: '+e.message,'error');   // text stays in the box
  }finally{
    waSending=false;ta.disabled=false;btn.disabled=!ta.value.trim();
    if(!(typeof IS_TOUCH!=='undefined'&&IS_TOUCH))ta.focus();
  }
}

// ── Wiring ──
document.addEventListener('click',e=>{
  const el=e.target.closest&&e.target.closest('#wa-list .wa-conv');
  if(el)waOpen(el.dataset.phone);
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'&&e.key!==' ')return;
  const el=e.target.closest&&e.target.closest('#wa-list .wa-conv');
  if(el){e.preventDefault();waOpen(el.dataset.phone);}
});
document.addEventListener('input',e=>{if(e.target&&e.target.id==='wa-search')waFilter();});

window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{whatsapp:waOpenView});

// Sidebar badge after sign-in, for people who can see this screen.
setTimeout(async()=>{
  try{
    const c=getConfig();if(!c.url||!c.key)return;
    if(typeof covaseAuthWait==='function')await covaseAuthWait();
    if(typeof covaseCanSee==='function'&&!covaseCanSee('whatsapp'))return;
    if(!waLoaded)await waLoad();
  }catch(e){}
},2500);
