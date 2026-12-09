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
// Managing chats (phase-whatsapp-manage.sql; Simon, 7 Dec 2026): delete a message or a whole
// chat (RPCs whatsapp_delete_messages / whatsapp_delete_chat only stamp deleted_at; Undo =
// whatsapp_restore(batch)), archive (conversation_controls.archived_at; the view's `archived`
// turns false again when the customer writes after it), rename + notes (display_name, notes),
// link to a CRM contact (contact_id; numbers matched on mobile, staff pick — never automatic),
// and photos / voice notes (media_* columns, private bucket 'whatsapp-media', signed links).
const WA_SEND_HOOK='https://covase.app.n8n.cloud/webhook/covase-whatsapp-send';
const WA_WINDOW_MS=24*3600*1000;
const WA_POLL_MS=30000;
let waConvs=[],waSel=null,waLoaded=false,waLoading=null,waTimer=null,waSending=false;
let waShown=new Set(),waLastDay=null,waRows=new Map();
let waView='chats',waAcc=null,waContactsLoading=null,waUndoTimer=null,waUndoFn=null,waMedia=new Map();

// The number clients message us on — shown on the screen so colleagues can read it out (Simon, 9 Dec 2026).
const WA_NUMBER='07441 923775';
function waNumberBtn(cls){return `<button type="button" class="wa-num ${cls||''}" onclick="waCopyNumber()" title="Our WhatsApp number — click to copy"><span class="wa-num-ico">${ico('whatsapp')}</span><span class="wa-num-lbl">Our WhatsApp number</span><b>${WA_NUMBER}</b></button>`;}
function waCopyNumber(){
  const done=()=>toast('Number copied — '+WA_NUMBER,'success'),fail=()=>toast('Our WhatsApp number is '+WA_NUMBER);
  try{navigator.clipboard.writeText(WA_NUMBER).then(done,fail);}catch(e){fail();}
}
lsInjectView('view-whatsapp',`
  <div class="topbar"><h1>WhatsApp</h1>
    ${waNumberBtn('wa-num-top')}
    <span class="wa-top-gap"></span>
    <span class="wa-topnote" id="wa-topnote"></span>
    <button class="topbar-btn" onclick="waLoad()" title="Refresh">↻<span class="wa-refresh-lbl"> Refresh</span></button></div>
  <div class="content wa-content">
    <div class="wa-shell" id="wa-shell">
      <aside class="wa-list-pane">
        ${waNumberBtn('wa-num-strip')}
        <div class="wa-search"><input id="wa-search" type="search" placeholder="Search name, number or message" autocomplete="off"></div>
        <div class="wa-tabs" role="tablist">
          <button type="button" class="wa-tab active" data-wa-tab="chats" role="tab">Chats</button>
          <button type="button" class="wa-tab" data-wa-tab="archived" role="tab">Archived <span class="wa-tab-n" id="wa-arch-n"></span></button>
        </div>
        <div class="wa-list" id="wa-list"><div class="loading">Loading conversations…</div></div>
      </aside>
      <section class="wa-chat-pane" id="wa-chat">
        <div class="empty-state"><div style="font-size:30px">💬</div><div>Pick a conversation on the left</div></div>
      </section>
    </div>
    <div class="wa-undo" id="wa-undo" hidden><span class="wa-undo-text" id="wa-undo-text"></span><button type="button" id="wa-undo-btn">Undo</button></div>
    <div class="wa-menu" id="wa-menu" hidden></div>
  </div>`);

// ── Small helpers (own escaper: the shared esc() leaves ' alone and blanks 0) ──
function waEsc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function waPhoneLabel(p){p=String(p||'');return /^\d+$/.test(p)?'+'+p:p;}
// UK numbers as WhatsApp writes them (447…), so a CRM mobile typed 07… / +44 7… / 0044… still matches.
function waNormPhone(s){let d=String(s||'').replace(/\D/g,'');if(d.startsWith('00'))d=d.slice(2);else if(d.startsWith('0'))d='44'+d.slice(1);return d;}
function waContacts(){return typeof allContacts!=='undefined'&&Array.isArray(allContacts)?allContacts:[];}
function waContactById(id){return id?waContacts().find(x=>x.id===id)||null:null;}
function waContactName(ct){return ct?[ct.first_name,ct.last_name].filter(Boolean).join(' ').trim():'';}
function waCompany(ct){return ct&&ct.account_id&&waAcc?(waAcc.get(ct.account_id)||''):'';}
function waWaName(c){return c&&c.customer_name&&c.customer_name!==c.phone_number?c.customer_name:'';}
// Name shown: our own name for the chat → linked CRM contact → WhatsApp profile name → number.
function waName(c){if(!c)return '';return (c.display_name&&String(c.display_name).trim())||waContactName(waContactById(c.contact_id))||waWaName(c)||waPhoneLabel(c.phone_number);}
function waInitials(c){
  const n=String(waName(c)||'').trim();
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
function waWaiting(c){return !!c&&!c.archived&&c.last_sender==='customer'&&waInWindow(c);}
function waMediaLabel(t){return ({image:'📷 Photo',audio:'🎤 Voice note',voice:'🎤 Voice note',video:'🎥 Video',document:'📄 Document',sticker:'🙂 Sticker',location:'📍 Location',contacts:'👤 Contact card'})[t]||'';}
function waIsPlaceholder(t){return /^\[[a-z_]+\]$/.test(String(t||''));}   // what the bot logs for a photo etc. with no caption
function waPreview(c){
  const t=String(c.last_message||''),ml=waMediaLabel(c.last_media_type)||(waIsPlaceholder(t)?waMediaLabel(t.slice(1,-1)):'');
  if(!ml)return t;
  return waIsPlaceholder(t)?ml:ml+' · '+t;
}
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
      if(waSel&&!waConvs.some(c=>c.phone_number===waSel))waCloseChat();   // deleted (here or by someone else)
      waRenderList();waBadge();waTopNote();
      if(waSel){waChatInfo();await waLoadChat(false);}
      if(!waAcc&&!waContactsLoading)waEnsureContacts().then(()=>{waRenderList();waChatInfo();}).catch(()=>{});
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
  const nArch=waConvs.filter(c=>c.archived).length,an=document.getElementById('wa-arch-n');
  if(an)an.textContent=nArch?String(nArch):'';
  document.querySelectorAll('#view-whatsapp .wa-tab').forEach(b=>b.classList.toggle('active',b.dataset.waTab===waView));
  const list=waConvs.filter(c=>waView==='archived'?!!c.archived:!c.archived);
  if(!list.length){box.innerHTML=`<div class="empty-state">${waView==='archived'?'No archived chats.<br><span class="wa-empty-sub">Archive a chat once it\'s dealt with. It comes back here if they message again.</span>':(waConvs.length?'Nothing waiting here. Everything is archived.':'No WhatsApp conversations yet')}</div>`;return;}
  box.innerHTML=list.map(c=>{
    const waiting=waWaiting(c),name=waName(c),num=waPhoneLabel(c.phone_number);
    const mine=c.last_sender!=='customer'?'<span class="wa-tick">✓</span> ':'';
    return `<div class="wa-conv${c.phone_number===waSel?' active':''}${waiting?' waiting':''}" data-phone="${waEsc(c.phone_number)}" role="button" tabindex="0">
      ${waAvatar(c)}
      <div class="wa-conv-main">
        <div class="wa-conv-top"><div class="wa-name">${waEsc(name)}${name!==num?`<span class="wa-phone">${waEsc(num)}</span>`:''}</div><div class="wa-time">${waEsc(waListTime(c.last_timestamp))}</div></div>
        <div class="wa-conv-bottom"><div class="wa-last">${mine}${waEsc(waPreview(c))}</div>${c.notes?'<span class="wa-note-dot" title="Has notes">📝</span>':''}${waiting?'<span class="wa-pill" title="Last message is theirs, under 24 hours old">Reply</span>':''}</div>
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
    const ct=c&&waContactById(c.contact_id);
    const hay=c?[waName(c),waWaName(c),c.phone_number,waPhoneLabel(c.phone_number),waPreview(c),c.notes,waContactName(ct),waCompany(ct)].filter(Boolean).join(' ').toLowerCase():'';
    el.style.display=!term||hay.includes(term)?'':'none';
  });
}

// ── Open chat ──
async function waOpen(phone){
  const shell=document.getElementById('wa-shell');if(shell)shell.classList.add('chat-open');
  if(phone===waSel&&document.getElementById('wa-msgs'))return;   // already open: keep any half-typed reply
  waSel=phone;waShown=new Set();waLastDay=null;waRows=new Map();
  waRenderList();
  waRenderChatShell();
  await waLoadChat(true);
}
function waCloseChat(){
  waSel=null;waShown=new Set();waLastDay=null;waRows=new Map();
  const pane=document.getElementById('wa-chat');
  if(pane)pane.innerHTML='<div class="empty-state"><div style="font-size:30px">💬</div><div>Pick a conversation on the left</div></div>';
  waBack();
}
function waRenderChatShell(){
  const c=waConvs.find(x=>x.phone_number===waSel);const pane=document.getElementById('wa-chat');if(!pane||!c)return;
  pane.innerHTML=`
    <div class="wa-chat-head">
      <button class="wa-back" type="button" title="Back to the list" onclick="waBack()">‹</button>
      <span id="wa-head-av">${waAvatar(c)}</span>
      <div class="wa-chat-who" data-wa-act="details" role="button" tabindex="0" title="Name, notes and CRM contact"><div class="wa-chat-name" id="wa-chat-name">${waEsc(waName(c))}</div><div class="wa-chat-sub" id="wa-chat-sub"></div></div>
      <div class="wa-head-actions">
        <button type="button" class="wa-hbtn" data-wa-act="details" title="Name, notes and CRM contact">ⓘ<span> Details</span></button>
        <button type="button" class="wa-hbtn" data-wa-act="archive" id="wa-arch-btn" title="Archive this chat">🗄<span> Archive</span></button>
        <button type="button" class="wa-hbtn danger" data-wa-act="delchat" title="Delete this chat">🗑<span> Delete</span></button>
      </div>
    </div>
    <div class="wa-confirm" id="wa-confirm" hidden></div>
    <aside class="wa-details" id="wa-details" hidden></aside>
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
  const name=waName(c),nm=document.getElementById('wa-chat-name');if(nm)nm.textContent=name;
  const av=document.getElementById('wa-head-av');if(av)av.innerHTML=waAvatar(c);
  const ab=document.getElementById('wa-arch-btn');
  if(ab){ab.dataset.waAct=c.archived?'unarchive':'archive';ab.title=c.archived?'Move back to Chats':'Archive this chat';ab.innerHTML=c.archived?'↩<span> Unarchive</span>':'🗄<span> Archive</span>';}
  const sub=document.getElementById('wa-chat-sub');
  if(sub){
    const ct=waContactById(c.contact_id),wn=waWaName(c),bits=[waEsc(waPhoneLabel(c.phone_number))];
    if(wn&&wn!==name)bits.push('WhatsApp name '+waEsc(wn));
    if(ct)bits.push(`<a href="#" class="wa-sub-contact" data-wa-act="opencontact" title="Open the CRM contact">👤 ${waEsc(waContactName(ct))}${waCompany(ct)?' · '+waEsc(waCompany(ct)):''}</a>`);
    bits.push('last message '+waEsc(waAgo(c.last_timestamp)));
    sub.innerHTML=bits.join(' · ');
  }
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
    const rows=await sbReq('whatsapp_messages?phone_number=eq.'+encodeURIComponent(phone)+'&deleted_at=is.null&select=id,phone_number,message_text,sender_type,sent_by,status,timestamp,media_type,media_path,media_mime&order=timestamp.asc,id.asc&limit=1000');
    if(phone!==waSel)return;
    const box=document.getElementById('wa-msgs');if(!box)return;
    const ids=new Set((rows||[]).map(r=>r.id));
    let lastTs=0;waRows.forEach(r=>{const t=Date.parse(r.timestamp);if(t>lastTs)lastTs=t;});
    const gone=[...waShown].some(id=>!ids.has(id));
    const back=(rows||[]).some(r=>!waShown.has(r.id)&&Date.parse(r.timestamp)<lastTs);   // an undone delete lands mid-chat
    if(!first&&(gone||back)){                                  // something was deleted or restored: redraw in order
      const keep=box.scrollTop;first=true;box.innerHTML='';waShown=new Set();waLastDay=null;waRows=new Map();
      (rows||[]).forEach(m=>waAppend(m,true));box.scrollTop=keep;waChatInfo();return;
    }
    if(first)box.innerHTML='';
    if(first&&!(rows||[]).length)box.innerHTML='<div class="empty-state">No messages in this chat.</div>';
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
  waShown.add(m.id);waRows.set(m.id,m);
  const empty=box.querySelector(':scope > .empty-state');if(empty)empty.remove();
  const t=new Date(m.timestamp);
  if(!isNaN(t)&&waDayKey(t)!==waLastDay){waLastDay=waDayKey(t);box.insertAdjacentHTML('beforeend',`<div class="wa-day">${waEsc(waDayLabel(t))}</div>`);}
  const out=m.sender_type!=='customer',who=waWho(m);
  // Photos / voice notes: the bot stores the file in the private bucket; the bubble asks for a short-lived link.
  const txt=String(m.message_text||''),mt=m.media_type||(waIsPlaceholder(txt)&&waMediaLabel(txt.slice(1,-1))?txt.slice(1,-1):'');
  let media='',body=txt;
  if(mt){
    const lbl=waMediaLabel(mt)||'📎 Attachment';
    media=m.media_path?`<div class="wa-media" data-path="${waEsc(m.media_path)}" data-type="${waEsc(mt)}" data-mime="${waEsc(m.media_mime||'')}">${waEsc(lbl)} · loading…</div>`
                      :`<div class="wa-media missing">${waEsc(lbl)} · not saved here</div>`;
    if(waIsPlaceholder(txt))body='';
  }
  box.insertAdjacentHTML('beforeend',`<div class="wa-bub ${out?'out':'in'}${m.sender_type==='ai'?' bot':''}" data-id="${waEsc(m.id)}"><button type="button" class="wa-bub-more" data-wa-act="msgmenu" title="Copy or delete" aria-label="Message options">⌄</button>${media}${body?`<div class="wa-text">${waEsc(body)}</div>`:''}<div class="wa-meta">${who?waEsc(who)+' · ':''}${isNaN(t)?'':waEsc(waClock(t))}${out?' <span class="wa-tick">✓✓</span>':''}</div></div>`);
  const mel=m.media_path&&box.lastElementChild.querySelector('.wa-media[data-path]');if(mel)waShowMedia(mel);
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

// ── Shared bits for managing chats ──
function waErr(e){const s=String((e&&e.message)||e||'');try{const j=JSON.parse(s);return j.message||j.hint||s;}catch(_){return s;}}
function waReload(){return (waLoading?waLoading.catch(()=>{}):Promise.resolve()).then(()=>waLoad());}   // a fresh read after a change
function waSetControls(phone,patch){
  return sbReq('conversation_controls?on_conflict=phone_number',{method:'POST',body:Object.assign({phone_number:phone},patch),prefer:'resolution=merge-duplicates,return=minimal'});
}
function waEnsureContacts(){
  if(waContactsLoading)return waContactsLoading;
  waContactsLoading=(async()=>{
    try{
      if(!waContacts().length){const r=await sbReq('covase_contacts?order=last_name.asc,first_name.asc&limit=2000');if(Array.isArray(r)&&!waContacts().length)allContacts=r;}
      if(!waAcc){const a=await sbReq('covase_accounts?select=id,company_name&limit=1000');waAcc=new Map((a||[]).map(x=>[x.id,x.company_name]));}
    }catch(e){console.error('WhatsApp: contacts load failed',e);waContactsLoading=null;throw e;}
  })();
  return waContactsLoading;
}

// ── Undo bar (10 s) ──
function waShowUndo(text,fn){
  const bar=document.getElementById('wa-undo');if(!bar)return;
  document.getElementById('wa-undo-text').textContent=text;
  waUndoFn=fn;bar.hidden=false;
  clearTimeout(waUndoTimer);waUndoTimer=setTimeout(waHideUndo,10000);
}
function waHideUndo(){clearTimeout(waUndoTimer);waUndoFn=null;const bar=document.getElementById('wa-undo');if(bar)bar.hidden=true;}
async function waRunUndo(){const fn=waUndoFn;waHideUndo();if(!fn)return;try{await fn();}catch(e){toast('Couldn\'t undo: '+waErr(e),'error');}}

// ── Photos / voice notes (private bucket 'whatsapp-media', 30-minute signed links) ──
async function waMediaUrl(path){
  const hit=waMedia.get(path);if(hit&&hit.exp>Date.now())return hit.url;
  const base=getConfig().url;
  const r=await fetch(`${base}/storage/v1/object/sign/whatsapp-media/${String(path).split('/').map(encodeURIComponent).join('/')}`,{method:'POST',headers:docHeaders({'Content-Type':'application/json'}),body:JSON.stringify({expiresIn:1800})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok||!j.signedURL)throw new Error(j.message||j.error||('HTTP '+r.status));
  const url=`${base}/storage/v1${j.signedURL}`;
  waMedia.set(path,{url,exp:Date.now()+25*60*1000});
  return url;
}
async function waShowMedia(el){
  const type=el.dataset.type,lbl=waMediaLabel(type)||'📎 Attachment';
  try{
    const u=waEsc(await waMediaUrl(el.dataset.path));
    if(type==='image'||type==='sticker')el.innerHTML=`<a href="${u}" target="_blank" rel="noopener" title="Open full size"><img src="${u}" alt="${waEsc(lbl)}" loading="lazy"></a>`;
    else if(type==='audio'||type==='voice')el.innerHTML=`<audio controls preload="none" src="${u}"></audio><a class="wa-media-open" href="${u}" target="_blank" rel="noopener">Open</a>`;
    else if(type==='video')el.innerHTML=`<video controls preload="metadata" src="${u}"></video>`;
    else el.innerHTML=`<a class="wa-media-open" href="${u}" target="_blank" rel="noopener">${waEsc(lbl)} · open</a>`;
    el.classList.add('ready');
  }catch(e){el.textContent=lbl+' · couldn\'t load';el.classList.add('missing');}
}

// ── Message menu: copy / delete ──
function waOpenMenu(btn){
  const bub=btn.closest('.wa-bub'),id=Number(bub&&bub.dataset.id),m=waRows.get(id);
  const menu=document.getElementById('wa-menu');if(!m||!menu)return;
  const txt=String(m.message_text||'');
  menu.innerHTML=`${txt&&!waIsPlaceholder(txt)?'<button type="button" data-wa-act="copymsg">Copy text</button>':''}<button type="button" class="danger" data-wa-act="delmsg">Delete message</button>`;
  menu.dataset.id=String(id);menu.hidden=false;
  const r=btn.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
  let x=Math.min(r.right-w,innerWidth-w-8),y=r.bottom+4;
  if(x<8)x=8;if(y+h>innerHeight-8)y=Math.max(8,r.top-h-4);
  menu.style.left=x+'px';menu.style.top=y+'px';
}
function waCloseMenu(){const m=document.getElementById('wa-menu');if(m&&!m.hidden)m.hidden=true;}
async function waCopyMsg(id){
  waCloseMenu();const m=waRows.get(id);if(!m)return;
  try{await navigator.clipboard.writeText(String(m.message_text||''));toast('Copied','success');}catch(e){toast('Couldn\'t copy','error');}
}
async function waDeleteMsg(id){
  waCloseMenu();if(!id)return;
  try{
    const r=await sbReq('rpc/whatsapp_delete_messages',{method:'POST',body:{p_ids:[id]}});
    const batch=r&&r.batch;
    await waReload();
    waShowUndo('Message deleted',async()=>{await sbReq('rpc/whatsapp_restore',{method:'POST',body:{p_batch:batch}});await waReload();toast('Message restored','success');});
  }catch(e){toast('Couldn\'t delete: '+waErr(e),'error');}
}

// ── Whole chat: delete / archive ──
function waHideConfirm(){const b=document.getElementById('wa-confirm');if(b){b.hidden=true;b.innerHTML='';}}
function waAskDeleteChat(){
  const c=waConvs.find(x=>x.phone_number===waSel),box=document.getElementById('wa-confirm');if(!c||!box)return;
  box.innerHTML=`<div><strong>Delete the whole chat with ${waEsc(waName(c))}?</strong><br>It disappears from Covase Tools for everyone. Their own WhatsApp isn't touched, and if they message again a new chat starts.</div>
    <div class="wa-confirm-btns"><button type="button" class="btn-secondary-modal" data-wa-act="cancelconfirm">Cancel</button><button type="button" class="btn-danger wa-btn" data-wa-act="delchatyes">Delete chat</button></div>`;
  box.hidden=false;
}
async function waDeleteChat(){
  const phone=waSel;if(!phone)return;
  const c=waConvs.find(x=>x.phone_number===phone),name=c?waName(c):waPhoneLabel(phone);
  try{
    const r=await sbReq('rpc/whatsapp_delete_chat',{method:'POST',body:{p_phone:phone}});
    const batch=r&&r.batch;
    waCloseChat();await waReload();
    waShowUndo('Chat with '+name+' deleted',async()=>{await sbReq('rpc/whatsapp_restore',{method:'POST',body:{p_batch:batch}});await waReload();waOpen(phone);toast('Chat restored','success');});
  }catch(e){toast('Couldn\'t delete: '+waErr(e),'error');}
}
async function waArchive(on){
  const phone=waSel;if(!phone)return;
  const c=waConvs.find(x=>x.phone_number===phone);
  // never earlier than their last message, even if this computer's clock is behind the server's
  const at=new Date(Math.max(Date.now(),(Date.parse(c&&c.last_customer_at)||0)+1000)).toISOString();
  const me=(window.covaseMe&&window.covaseMe.email)||null;
  try{
    await waSetControls(phone,on?{archived_at:at,archived_by:me}:{archived_at:null,archived_by:null});
    await waReload();
    if(on)waShowUndo('Chat archived. It comes back if they message again',async()=>{await waSetControls(phone,{archived_at:null,archived_by:null});await waReload();});
    else toast('Moved back to Chats','success');
  }catch(e){toast('Couldn\'t '+(on?'archive':'move back')+': '+waErr(e),'error');}
}

// ── Details: our own name, notes, CRM contact ──
function waToggleDetails(open){
  const det=document.getElementById('wa-details');if(!det)return;
  const show=open===undefined?det.hidden:!!open;
  det.hidden=!show;
  if(show){waRenderDetails();waEnsureContacts().then(waRenderDetailsContact).catch(()=>{});}
}
function waRenderDetails(){
  const det=document.getElementById('wa-details'),c=waConvs.find(x=>x.phone_number===waSel);if(!det||!c)return;
  det.innerHTML=`<div class="wa-det-head"><strong>Chat details</strong><button type="button" class="wa-det-x" data-wa-act="closedetails" title="Close">✕</button></div>
    <div class="wa-det-body">
      <label for="wa-det-name">Name shown in Covase Tools</label>
      <input id="wa-det-name" type="text" maxlength="80" value="${waEsc(c.display_name||'')}" placeholder="${waEsc(waContactName(waContactById(c.contact_id))||waWaName(c)||waPhoneLabel(c.phone_number))}">
      <div class="wa-det-hint">${waEsc(waPhoneLabel(c.phone_number))}${waWaName(c)?' · WhatsApp name '+waEsc(waWaName(c)):''}. Leave blank to use the contact's or WhatsApp name.</div>
      <label for="wa-det-notes">Notes for the team</label>
      <textarea id="wa-det-notes" rows="4" maxlength="2000" placeholder="Anything the team should know about this chat">${waEsc(c.notes||'')}</textarea>
      <div class="wa-det-save"><button type="button" class="btn-primary-modal" data-wa-act="savedetails">Save</button></div>
      <div class="wa-det-sec">CRM contact</div>
      <div id="wa-det-contact"></div>
    </div>`;
  waRenderDetailsContact();
}
function waCtRow(x){
  return `<div class="wa-ct-row"><div class="wa-ct-txt"><div class="wa-ct-name">${waEsc(waContactName(x)||'(no name)')}</div><div class="wa-ct-sub">${[waCompany(x),x.mobile,x.email].filter(Boolean).map(waEsc).join(' · ')}</div></div><button type="button" class="topbar-btn" data-wa-act="link" data-ct="${waEsc(x.id)}">Link</button></div>`;
}
function waRenderDetailsContact(){
  const box=document.getElementById('wa-det-contact'),c=waConvs.find(x=>x.phone_number===waSel);if(!box||!c)return;
  const prevQ=(document.getElementById('wa-ct-q')||{}).value||'',hadFocus=document.activeElement&&document.activeElement.id==='wa-ct-q';
  const ct=waContactById(c.contact_id);
  if(ct){
    box.innerHTML=`<div class="wa-ct-card"><div class="wa-ct-name">${waEsc(waContactName(ct)||'(no name)')}</div><div class="wa-ct-sub">${[waCompany(ct),ct.mobile,ct.email].filter(Boolean).map(waEsc).join(' · ')}</div>
      <div class="wa-ct-btns"><button type="button" class="topbar-btn" data-wa-act="opencontact">Open contact</button><button type="button" class="topbar-btn" data-wa-act="unlink">Unlink</button></div></div>`;
    return;
  }
  if(!waContacts().length){box.innerHTML='<div class="wa-det-hint">Loading contacts…</div>';return;}
  // Same mobile number → offered, never linked automatically (unique-match-or-refuse: a person picks).
  const matches=waContacts().filter(x=>x.mobile&&waNormPhone(x.mobile)===c.phone_number);
  box.innerHTML=(matches.length
      ?`<div class="wa-det-hint">${matches.length===1?'This contact has the same mobile number:':'These contacts share this mobile number. Pick the right one:'}</div>${matches.map(waCtRow).join('')}`
      :'<div class="wa-det-hint">No contact has this mobile number. Search for one:</div>')
    +'<input id="wa-ct-q" class="wa-ct-q" type="search" placeholder="Find a contact by name, email or mobile" autocomplete="off"><div id="wa-ct-res"></div>';
  const q=document.getElementById('wa-ct-q');if(prevQ){q.value=prevQ;waCtSearch();}if(hadFocus)q.focus();
}
function waCtSearch(){
  const res=document.getElementById('wa-ct-res');if(!res)return;
  const q=String((document.getElementById('wa-ct-q')||{}).value||'').trim().toLowerCase();
  if(q.length<2){res.innerHTML='';return;}
  const words=q.split(/\s+/),qd=q.replace(/\D/g,'');
  const hits=waContacts().filter(x=>{
    const hay=[waContactName(x),x.preferred_name,x.email,x.mobile,waCompany(x)].filter(Boolean).join(' ').toLowerCase();
    return words.every(w=>hay.includes(w))||(qd.length>=5&&!!x.mobile&&waNormPhone(x.mobile).includes(waNormPhone(qd)));
  }).slice(0,8);
  res.innerHTML=hits.length?hits.map(waCtRow).join(''):'<div class="wa-det-hint">No contacts found.</div>';
}
async function waSaveDetails(){
  const phone=waSel;if(!phone)return;
  const dn=String((document.getElementById('wa-det-name')||{}).value||'').trim(),notes=String((document.getElementById('wa-det-notes')||{}).value||'').trim();
  try{await waSetControls(phone,{display_name:dn||null,notes:notes||null});await waReload();toast('Saved','success');}
  catch(e){toast('Couldn\'t save: '+waErr(e),'error');}
}
async function waLink(ctId){
  const phone=waSel;if(!phone)return;
  try{await waSetControls(phone,{contact_id:ctId||null});await waReload();waRenderDetailsContact();toast(ctId?'Linked to the CRM contact':'Unlinked','success');}
  catch(e){toast('Couldn\'t save: '+waErr(e),'error');}
}
async function waOpenContact(){
  const c=waConvs.find(x=>x.phone_number===waSel);if(!c||!c.contact_id)return;
  try{await waEnsureContacts();}catch(e){}
  // the contact form's company list is built from allAccounts; an empty one would blank the company on save
  if(typeof allAccounts!=='undefined'&&(!Array.isArray(allAccounts)||!allAccounts.length)){try{allAccounts=await sbReq('covase_accounts?order=company_name.asc&limit=500');}catch(e){}}
  if(!waContactById(c.contact_id)){toast('That contact no longer exists','error');return;}
  if(typeof allAccounts!=='undefined'&&Array.isArray(allAccounts)&&allAccounts.length&&typeof openEditContact==='function')openEditContact(c.contact_id);
  else toast('Couldn\'t load the companies list to open the contact. Try again.','error');
}

function waAct(act,el){
  switch(act){
    case 'details':waToggleDetails();break;
    case 'closedetails':waToggleDetails(false);break;
    case 'savedetails':waSaveDetails();break;
    case 'archive':waArchive(true);break;
    case 'unarchive':waArchive(false);break;
    case 'delchat':waAskDeleteChat();break;
    case 'delchatyes':waHideConfirm();waDeleteChat();break;
    case 'cancelconfirm':waHideConfirm();break;
    case 'msgmenu':waOpenMenu(el);break;
    case 'copymsg':waCopyMsg(Number(document.getElementById('wa-menu').dataset.id));break;
    case 'delmsg':waDeleteMsg(Number(document.getElementById('wa-menu').dataset.id));break;
    case 'opencontact':waOpenContact();break;
    case 'link':waLink(el.dataset.ct);break;
    case 'unlink':waLink(null);break;
  }
}

// ── Wiring ──
document.addEventListener('click',e=>{
  const t=e.target;if(!t||!t.closest)return;
  const menu=document.getElementById('wa-menu');
  if(menu&&!menu.hidden&&!t.closest('#wa-menu')&&!t.closest('[data-wa-act="msgmenu"]'))waCloseMenu();
  if(t.closest('#wa-undo-btn')){waRunUndo();return;}
  const tab=t.closest('#view-whatsapp .wa-tab');
  if(tab){waView=tab.dataset.waTab==='archived'?'archived':'chats';waRenderList();return;}
  const a=t.closest('#view-whatsapp [data-wa-act]');
  if(a){e.preventDefault();waAct(a.dataset.waAct,a);return;}
  const el=t.closest('#wa-list .wa-conv');
  if(el)waOpen(el.dataset.phone);
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&waOnScreen()){
    const menu=document.getElementById('wa-menu'),conf=document.getElementById('wa-confirm'),det=document.getElementById('wa-details');
    if(menu&&!menu.hidden){waCloseMenu();return;}
    if(conf&&!conf.hidden){waHideConfirm();return;}
    if(det&&!det.hidden){waToggleDetails(false);return;}
    return;
  }
  if(e.key!=='Enter'&&e.key!==' ')return;
  const el=e.target.closest&&e.target.closest('#wa-list .wa-conv');
  if(el){e.preventDefault();waOpen(el.dataset.phone);return;}
  const who=e.target.closest&&e.target.closest('#view-whatsapp .wa-chat-who');
  if(who){e.preventDefault();waToggleDetails();}
});
document.addEventListener('input',e=>{
  if(!e.target)return;
  if(e.target.id==='wa-search')waFilter();
  else if(e.target.id==='wa-ct-q')waCtSearch();
});
document.addEventListener('scroll',e=>{if(e.target&&e.target.id==='wa-msgs')waCloseMenu();},true);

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
