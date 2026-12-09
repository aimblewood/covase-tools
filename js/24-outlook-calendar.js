// ─── OUTLOOK CALENDARS ON THE CALENDAR SCREEN (Simon, 9 Dec 2026) ───
// Simon picks which of his Outlook calendars show on the Covase Tools calendar
// (22-calendar.js). Each can be linked to a client, so its entries take that
// client's colour and filter under the client's key, or left as "just my
// diary" with its own colour. Entries are READ from Outlook when the calendar
// is looked at and never stored; nothing is written back to Outlook.
//
//   Choices  — covase_outlook_calendars (phase-outlook-calendars.sql). RLS: a
//              member sees their own rows plus rows marked shared; only the
//              mailbox owner can change them.
//   Entries  — n8n "Covase — Calendar Entry" (covase-calendar-entry) action
//              'events' {from,to}. The workflow decides who may see what: the
//              mailbox owner gets every chosen calendar, other staff only the
//              shared ones, with private appointments masked.
//   Cost     — one n8n run per month looked at, kept in memory for 30 minutes
//              (per page load; deliberately not in browser storage, so diary
//              entries are never left behind on a shared computer). No run at
//              all for someone with no calendars to see.
const OL_HOOK='https://covase.app.n8n.cloud/webhook/covase-calendar-entry';
const OL_MAILBOX='simon.homer@covase.co.uk'; // the mailbox the n8n Outlook credential belongs to
const OL_TTL=30*60*1000,OL_RETRY=60*1000;
const OL_SHOWAS={free:'Free',tentative:'Tentative',oof:'Away',workingElsewhere:'Elsewhere'};
let olRows=[];            // enabled calendars this login may see
let olCache={};           // 'from|to' -> {at,events,calendars}
let olBusy={},olFail={};  // per range: request in flight / time of last failure
let olCur=[];             // entries behind the chips on screen (index = chip id)
let olSoloKey=null,olChooserOpen=false;

function olIsOwner(){return !!(window.covaseMe&&String(window.covaseMe.email||'').trim().toLowerCase()===OL_MAILBOX);}
function olActive(){return olRows.length>0;}
async function olLoadRows(){
  try{const r=await sbReq('covase_outlook_calendars?enabled=eq.true&select=*&order=name.asc');olRows=Array.isArray(r)?r:[];}
  catch(e){olRows=[];}
  if(olSoloKey!=null){olRows.forEach(row=>{const c=olClient(row);if(c.key!==olSoloKey)calOff.add(c.key);});olSoloKey=null;}
}
function olSoloFor(key){olSoloKey=key;}
// The days the month grid shows: Monday on/before the 1st up to the Sunday after the last day.
function olRange(){
  if(!calCursor)calGoToday(true);
  const y=calCursor.getFullYear(),m=calCursor.getMonth(),lead=(new Date(y,m,1).getDay()+6)%7,dim=new Date(y,m+1,0).getDate();
  const weeks=Math.ceil((lead+dim)/7),from=calKey(new Date(y,m,1-lead)),to=calKey(new Date(y,m,1-lead+weeks*7));
  return {from:from,to:to,key:from+'|'+to};
}
async function olCall(body){
  await covaseAuthWait();
  const r=await fetch(OL_HOOK,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({token:covaseAuthToken()},body))});
  const t=await r.text();let j=null;try{j=JSON.parse(t);}catch(e){}
  if(!r.ok||!j||!j.ok)throw new Error((j&&(j.error||j.message))||'Outlook link answered '+r.status);
  return j;
}
// Called on every calendar render: fetch this month's entries if we have none, or they are stale.
function olEnsure(){
  const b=document.getElementById('cal-ol-btn');if(b)b.style.display=olIsOwner()?'':'none';
  if(!olActive()||olChooserOpen)return;
  const r=olRange(),c=olCache[r.key];
  if(olBusy[r.key])return;
  if(c&&Date.now()-c.at<OL_TTL)return;
  if(olFail[r.key]&&Date.now()-olFail[r.key]<OL_RETRY)return;
  olBusy[r.key]=true;
  olCall({action:'events',from:r.from,to:r.to})
    .then(j=>{olCache[r.key]={at:Date.now(),events:Array.isArray(j.events)?j.events:[],calendars:Array.isArray(j.calendars)?j.calendars:[]};delete olFail[r.key];})
    .catch(()=>{olFail[r.key]=Date.now();})
    .then(()=>{delete olBusy[r.key];if(typeof currentViewId!=='undefined'&&currentViewId==='calendar')renderCalendar();});
}
function olRefresh(){const r=olRange();delete olCache[r.key];delete olFail[r.key];renderCalendar();}

// Which "client" an Outlook calendar counts as: the linked account, else a
// stand-in named after the calendar (so it gets its own key pill and colour).
function olClient(row){
  if(row.account_id){const a=ccIndex().byId[row.account_id];if(a)return ccClient({client_account_id:a.id});}
  const col=ccValid(row.colour)?row.colour.toLowerCase():(ccValid(row.outlook_colour)?row.outlook_colour.toLowerCase():'#7b7f9e');
  return {key:'ol:'+ccHash(row.id).toString(36),name:row.name,short:row.name,colour:col,account:null,outlook:true};
}
function olStep(k,n){const d=calDate(k);d.setDate(d.getDate()+n);return calKey(d);}
function olSpan(e){
  const s=String(e.start||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;
  let last=String(e.end||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(last))last=s;
  // an all-day entry ends at midnight on the day AFTER its last day; so does a timed one that stops at 00:00
  if(last>s&&(e.allDay||String(e.end).slice(11,16)==='00:00'))last=olStep(last,-1);
  if(last<s)last=s;
  return {s:s,e:last,n:Math.round((calDate(last)-calDate(s))/864e5)+1};
}
// Outlook entries as calendar events: one per day an entry covers, inside the month grid.
function olEvents(){
  const r=olRange(),c=olCache[r.key];olCur=[];
  if(!c)return [];
  const rows={};olRows.forEach(x=>{rows[x.id]=x;});
  const lastDay=olStep(r.to,-1),out=[];
  c.events.forEach(e=>{
    const row=rows[e.cal];if(!row)return;
    const sp=olSpan(e);if(!sp||sp.e<r.from||sp.s>lastDay)return;
    const id='o'+olCur.length,cl=olClient(row);
    const rec=Object.assign({},e,{_row:row,_s:sp.s,_e:sp.e,_n:sp.n,_c:cl,subject:String(e.subject||'').trim()||'(no title)'});
    olCur.push(rec);
    const state=e.showAs==='tentative'?'tbc':'live';
    for(let d=sp.s<r.from?r.from:sp.s;d<=sp.e&&d<=lastDay;d=olStep(d,1))
      out.push({kind:'ol',date:d,time:(!e.allDay&&d===sp.s)?String(e.start).slice(11,16):'',id:id,rec:rec,c:cl,state:state});
  });
  return out;
}
function olShowAs(rec){return rec.private?'Private':(OL_SHOWAS[rec.showAs]||'');}
function olNice(k){return calDate(k).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});}
function olWhen(rec){
  const t1=String(rec.start).slice(11,16),t2=String(rec.end).slice(11,16);
  if(rec.allDay)return rec._n>1?'All day · '+olNice(rec._s)+' to '+olNice(rec._e):'All day · '+olNice(rec._s);
  if(rec._n>1)return olNice(rec._s)+' '+t1+' to '+olNice(String(rec.end).slice(0,10))+' '+t2;
  return olNice(rec._s)+' · '+t1+'–'+t2;
}
function olWhenShort(ev){
  const rec=ev.rec;
  if(rec._n>1)return 'Day '+(Math.round((calDate(ev.date)-calDate(rec._s))/864e5)+1)+' of '+rec._n;
  return rec.allDay?'All day':String(rec.start).slice(11,16)+'–'+String(rec.end).slice(11,16);
}
function olTip(ev){
  const rec=ev.rec,linked=!rec._c.outlook;
  return ['Outlook · '+rec._row.name+(linked?' · '+rec._c.name:''),rec.subject,olWhen(rec),rec.location,olShowAs(rec)].filter(Boolean).join('\n');
}
function olAgendaRow(ev){
  const rec=ev.rec,linked=!rec._c.outlook;
  const sub=[olWhenShort(ev),rec.location,linked?rec._row.name+' calendar':''].filter(Boolean).join(' · ');
  return '<button type="button" class="ag-row ag-ol is-'+ev.state+'" style="--cc:'+ev.c.colour+'" onclick="calOpen(\'ol\',\''+ev.id+'\')">'
    +'<span class="ag-time">'+(ev.time?esc(ev.time):'')+'</span>'
    +'<span class="ag-kind">'+calIco('ol')+'Outlook</span>'
    +'<span class="ag-main"><span class="ag-l1">'+esc(rec.subject)+'</span><span class="ag-l2">'+esc(sub)+'</span></span>'
    +'<span class="ag-client"><i></i>'+esc(ev.c.short)+'</span>'+calStatusPill(ev)+'</button>';
}
// Timeline: one slim bar per entry, across the days it covers.
function olTimelineRow(g,keys){
  const N=keys.length,first=keys[0],last=keys[N-1];
  const bars=g.ol.slice().sort((a,b)=>a.rec._s.localeCompare(b.rec._s)||String(a.rec.start).localeCompare(String(b.rec.start))).map(e=>{
    const rec=e.rec,c1=rec._s<first?1:keys.indexOf(rec._s)+1,c2=rec._e>last?N+1:keys.indexOf(rec._e)+2;
    return '<button type="button" class="tl-ol is-'+e.state+(c2-c1<2?' tl-ol-dot':'')+'" style="grid-column:'+c1+'/'+c2+';--cc:'+g.c.colour+';--cc-bg:'+ccTint(g.c.colour,.14)+'" data-tip="'+esc(olTip(e))+'" onclick="calOpen(\'ol\',\''+e.id+'\')" aria-label="'+esc(rec.subject)+'">'+(c2-c1<2?calIco('ol'):'<span>'+esc(rec.subject)+'</span>')+'</button>';
  }).join('');
  return '<div class="tl-row"><div class="tl-label"><div class="tl-l1 tl-l1-mv">'+calIco('ol')+'Outlook</div></div><div class="tl-track tl-ols">'+bars+'</div></div>';
}
// Small line at the end of the client keys: when Outlook was last read, and a refresh.
function olStatusHtml(){
  if(!olActive())return '';
  const r=olRange(),c=olCache[r.key];
  let tx='',cls='';
  if(olBusy[r.key])tx=c?'Refreshing Outlook…':'Reading Outlook…';
  else if(!c){tx=olFail[r.key]?'Outlook did not answer':'';cls=' is-bad';}
  else{
    const bad=c.calendars.filter(x=>!x.ok).map(x=>x.name),more=c.calendars.filter(x=>x.more).map(x=>x.name);
    tx='Outlook as of '+new Date(c.at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
    if(olFail[r.key])tx+=' · could not refresh';
    if(bad.length){tx+=' · could not read '+bad.join(', ');cls=' is-bad';}
    if(more.length)tx+=' · '+more.join(', ')+': first 250 entries only';
  }
  if(!tx)return '';
  return '<span class="cal-ol-status'+cls+'">'+calIco('ol')+'<span>'+esc(tx)+'</span>'+(olBusy[r.key]?'':'<button type="button" class="cal-reset" onclick="olRefresh()" title="Read Outlook again">'+(c?'Refresh':'Try again')+'</button>')+'</span>';
}

// ── One Outlook entry ──
lsInjectModal('ol-ev-modal',`
  <div class="modal-header"><div class="modal-title" id="ol-ev-title"></div><button class="modal-close" onclick="document.getElementById('ol-ev-modal').classList.remove('open')">✕</button></div>
  <div class="modal-body" id="ol-ev-body"></div>
  <div class="modal-footer" id="ol-ev-foot"></div>`);
function olOpenEvent(id){
  const rec=olCur[+String(id).slice(1)];if(!rec)return;
  const linked=!rec._c.outlook,row=(l,v)=>v?'<div class="olv-row"><span>'+l+'</span><div>'+v+'</div></div>':'';
  document.getElementById('ol-ev-title').textContent=rec.subject;
  document.getElementById('ol-ev-body').innerHTML='<div class="olv" style="--cc:'+rec._c.colour+'">'
    +row('When',esc(olWhen(rec)))
    +row('Where',esc(rec.location||''))
    +row('Calendar','<i class="olv-sq"></i>'+esc(rec._row.name)+' <em>in Outlook</em>')
    +(linked?row('Client','<i class="olv-dot"></i>'+esc(rec._c.name)):'')
    +row('Shows as',esc(olShowAs(rec)||(rec.showAs==='busy'?'Busy':'')))
    +'</div><div class="olv-note">'+(rec._row.shared?'The team can see this calendar here.'+(rec.private?' This one is marked private in Outlook, so they only see “Private appointment”.':''):'Only you can see this here.')+' To change it, edit it in Outlook.</div>';
  const link=/^https:\/\//.test(rec.link||'')?rec.link:'';
  document.getElementById('ol-ev-foot').innerHTML=(link?'<a class="btn-secondary-modal olv-link" href="'+esc(link)+'" target="_blank" rel="noopener">Open in Outlook</a>':'')
    +'<button class="btn-primary-modal" onclick="document.getElementById(\'ol-ev-modal\').classList.remove(\'open\')">Close</button>';
  document.getElementById('ol-ev-modal').classList.add('open');
}

// ── Choosing calendars (mailbox owner only) ──
lsInjectModal('ol-modal',`
  <div class="modal-header"><div class="modal-title">Outlook calendars</div><button class="modal-close" onclick="olCloseChooser()">✕</button></div>
  <div class="modal-body"><div class="cc-intro">Switch on the Outlook calendars you want to see on this calendar. Link one to a client and its entries take that client’s colour and sit under the client’s key. Only you see them unless you tick <b>Share with the team</b>. Nothing is ever changed in Outlook.</div><div id="ol-list"></div></div>
  <div class="modal-footer"><button class="btn-primary-modal" onclick="olCloseChooser()">Done</button></div>`);
let olItems=[],olAll={},olGone=[],olListErr='',olListBusy=false,olDirty=false;
async function openOutlookCalendars(){
  if(!olIsOwner()){toast('Only '+OL_MAILBOX+' can choose Outlook calendars','error');return;}
  olChooserOpen=true;olDirty=false;olListErr='';olListBusy=true;olItems=[];
  document.getElementById('ol-modal').classList.add('open');olRenderList();
  try{
    const jobs=[olCall({action:'list'}),sbReq('covase_outlook_calendars?mailbox=eq.'+encodeURIComponent(OL_MAILBOX)+'&select=*')];
    if(!Array.isArray(allAccounts)||!allAccounts.length)jobs.push(sbReq('covase_accounts?order=company_name.asc&limit=500').then(r=>{allAccounts=r||[];}));
    const res=await Promise.all(jobs);
    olItems=Array.isArray(res[0].items)?res[0].items:[];
    olAll={};(res[1]||[]).forEach(r=>{olAll[r.id]=r;});
  }catch(e){olListErr=e.message||'Could not read your Outlook calendars';}
  olListBusy=false;olRenderList();
}
function olCloseChooser(){
  document.getElementById('ol-modal').classList.remove('open');olChooserOpen=false;
  if(olDirty){olCache={};olFail={};olDirty=false;}
  if(typeof currentViewId!=='undefined'&&currentViewId==='calendar')renderCalendar();
}
function olRowColour(item,row){
  if(row&&row.account_id){const a=(allAccounts||[]).find(x=>x.id===row.account_id);if(a)return ccAccountColour(a);}
  if(row&&ccValid(row.colour))return row.colour.toLowerCase();
  return ccValid(item.colour)?item.colour.toLowerCase():'#7b7f9e';
}
function olRenderList(){
  const el=document.getElementById('ol-list');if(!el)return;
  if(olListBusy){el.innerHTML='<div class="olc-wait">Reading your Outlook calendars…</div>';return;}
  if(olListErr){el.innerHTML='<div class="olc-wait is-bad">'+esc(olListErr)+' <button type="button" class="cal-reset" onclick="openOutlookCalendars()">Try again</button></div>';return;}
  if(!olItems.length){el.innerHTML='<div class="olc-wait">No calendars found in Outlook.</div>';return;}
  ccReset();
  const clients=ccIndex().clients.slice().sort((a,b)=>String(a.company_name||'').localeCompare(String(b.company_name||'')));
  const known=new Set(olItems.map(x=>x.id));
  const gone=olGone=Object.values(olAll).filter(r=>!known.has(r.id));
  el.innerHTML=olItems.map((it,i)=>{
    const row=olAll[it.id],on=!!(row&&row.enabled),col=olRowColour(it,row);
    const acc=on&&row.account_id?(allAccounts||[]).find(a=>a.id===row.account_id):null;
    return '<div class="olc-row'+(on?' on':'')+'">'
      +'<label class="olc-head"><span class="olc-switch"><input type="checkbox"'+(on?' checked':'')+' onchange="olToggle('+i+',this.checked)"><i></i></span>'
      +'<i class="cc-dot" style="background:'+col+'"></i><span class="olc-name">'+esc(it.name)+(it.isDefault?' <em>your main calendar</em>':'')+'</span>'
      +'<span class="olc-state">'+(on?(row.shared?'Shared with the team':'Only you'):'Off')+'</span></label>'
      +(on?'<div class="olc-opts">'
        +'<div class="olc-f"><span>Client</span><select class="filter-select" onchange="olSetClient('+i+',this.value)"><option value="">No client — just my diary</option>'+clients.map(a=>'<option value="'+esc(a.id)+'"'+(row.account_id===a.id?' selected':'')+'>'+esc(a.company_name||'—')+'</option>').join('')+'</select></div>'
        +(acc?'<div class="olc-hint">Entries take '+esc(ccShort(acc.company_name))+'’s colour and show or hide with that client.</div>'
          :'<div class="olc-f"><span>Colour</span>'+ccPickerHtml(row.colour,ccValid(it.colour)?it.colour.toLowerCase():'#7b7f9e','olSetColour('+i+',v)')+'</div>')
        +'<label class="olc-share"><input type="checkbox"'+(row.shared?' checked':'')+' onchange="olSetShared('+i+',this.checked)"><span><b>Share with the team</b><small>Everyone who can open the calendar sees these entries. Anything marked private in Outlook shows to them only as “Private appointment”.</small></span></label>'
        +'</div>':'')
      +'</div>';
  }).join('')
  +(gone.length?'<div class="olc-gone-h">No longer in Outlook</div>'+gone.map(r=>'<div class="olc-row olc-gone"><div class="olc-head"><i class="cc-dot" style="background:#c9cbd8"></i><span class="olc-name">'+esc(r.name)+'</span><button type="button" class="cal-reset" onclick="olForget('+olGone.indexOf(r)+')">Remove</button></div></div>').join(''):'');
}
// A calendar called "Stihl" and one client called "Andreas Stihl": offer the link. Only when exactly one client fits.
function olGuessAccount(name){
  const words=ccNorm(name).split(' ').filter(Boolean);if(!words.length)return null;
  const hits=ccIndex().clients.filter(a=>{const w=ccNorm(a.company_name).split(' ');return words.every(x=>w.includes(x));});
  return hits.length===1?hits[0]:null;
}
async function olSave(i,patch){
  const it=olItems[i];if(!it)return false;
  const prev=olAll[it.id];
  const row=Object.assign({id:it.id,mailbox:OL_MAILBOX,enabled:false,shared:false,account_id:null,colour:null},prev||{},patch,{name:it.name,outlook_colour:ccValid(it.colour)?it.colour.toLowerCase():null,updated_at:new Date().toISOString()});
  delete row.created_at;
  olAll[it.id]=row;olRenderList();
  try{
    await sbReq('covase_outlook_calendars?on_conflict=id',{method:'POST',body:row,prefer:'resolution=merge-duplicates,return=minimal'});
  }catch(e){
    if(prev)olAll[it.id]=prev;else delete olAll[it.id];
    olRenderList();toast('Not saved: '+(e.message||'').slice(0,140),'error');return false;
  }
  olRows=Object.values(olAll).filter(r=>r.enabled).sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  renderCalendar();
  return true;
}
async function olToggle(i,on){
  const it=olItems[i];if(!it)return;
  const patch={enabled:!!on};let guess=null;
  if(on&&!olAll[it.id]){ccReset();guess=olGuessAccount(it.name);if(guess)patch.account_id=guess.id;}
  if(on)olDirty=true;
  if(await olSave(i,patch)&&guess)toast('Linked to '+ccShort(guess.company_name)+' — change it under Client if that is wrong','success');
}
function olSetClient(i,v){olSave(i,{account_id:v||null});}
function olSetColour(i,v){olSave(i,{colour:ccValid(v)?v.toLowerCase():null});}
function olSetShared(i,on){olSave(i,{shared:!!on});}
async function olForget(n){
  const row=olGone[n];if(!row)return;const id=row.id;
  try{await sbReq('covase_outlook_calendars?id=eq.'+encodeURIComponent(id),{method:'DELETE',prefer:'return=minimal'});}
  catch(e){toast('Not removed: '+(e.message||'').slice(0,140),'error');return;}
  delete olAll[id];olRows=olRows.filter(r=>r.id!==id);olRenderList();renderCalendar();
}
