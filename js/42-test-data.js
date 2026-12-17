// ══ Test data (Simon, 16 Dec 2026) ══
// "i like the idea of building the modules first, then using some placeholder data to populate and test ... when we
//  are satisfied the system is good to go and the data is clean, we blow away the test data and import over from dynamics."
// A made-up fleet to build the new screens on. The database keeps the rules (phase-test-fleet.sql): a test record
// carries a mark the browser cannot set, it is hidden from every login that has not switched test data on, an admin
// adds the fleet and only Simon removes it. This file is the screens: the Test data card in Settings, the line at
// the foot of the sidebar while test data is showing, and the Test tag on a test record.
// Showing, hiding, adding and removing all reload the page, because every screen keeps its own copy of the lists.

let tdS=null,tdAt=0;     // what the database says.  false = the database side is not there yet,  'error' = could not ask
let tdM='';              // the open window: 'add' | 'remove'
let tdBusy=false;
const TD_BACK='covase_td_back';

function tdOn(){return !!(window.covaseMe&&window.covaseMe.show_test);}
// The tag on a test record. A real record carries none.
function tdMark(r){return r&&r.is_test?'<span class="vo-mark vo-test" title="Made-up test data. It is removed before the real records come in.">Test</span>':'';}
// Board cards are narrow and their first line is cut short with dots, so there the tag sits on the card's top edge and costs the name no room.
function tdCorner(r){return r&&r.is_test?'<span class="vo-mark vo-test td-corner" title="Made-up test data. It is removed before the real records come in.">Test</span>':'';}
function tdErr(e){let m=String((e&&e.message)||e||'');try{const j=JSON.parse(m);m=j.message||j.msg||j.error||m;}catch(_){}return m;}
function tdN(n,one,many){n=Number(n)||0;return n.toLocaleString('en-GB')+' '+(n===1?one:(many||one+'s'));}
function tdAnd(a){a=a.filter(Boolean);return a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];}
function tdSummary(c){c=c||{};return tdAnd([tdN(c.clients,'made-up client'),tdN(c.people,'person','people'),tdN(c.vehicles,'vehicle'),tdN(c.orders,'order')]);}

async function tdStatus(force){
  if(!force&&tdS!==null&&tdS!=='error'&&Date.now()-tdAt<30000)return tdS;
  try{const r=await sbReq('rpc/covase_test_status',{method:'POST',body:{}});tdS=(r&&typeof r==='object'&&!Array.isArray(r))?r:'error';}
  catch(e){tdS=/PGRST202|could not find the function|404/i.test(String(e&&e.message))?false:'error';}
  tdAt=Date.now();return tdS;
}
function tdGo(v){
  if(typeof covaseCanSee==='function'&&!covaseCanSee(v))return;
  if(v==='settings'){showView('settings');return;}
  window._sbCurrentView=v;showView(v,document.querySelector('.sb-item[data-view="'+v+'"]'));
}
// Every screen keeps its own copy of clients, people, vehicles and orders, so a change to what this login may
// see is followed by a fresh start. The person lands back where they were, with one line saying what happened.
function tdReload(msg,view){
  try{sessionStorage.setItem(TD_BACK,JSON.stringify({msg:msg||'',view:view||(typeof currentViewId!=='undefined'?currentViewId:'')||''}));}catch(e){}
  location.reload();
}
function tdBack(){
  let j=null;try{j=JSON.parse(sessionStorage.getItem(TD_BACK)||'null');sessionStorage.removeItem(TD_BACK);}catch(e){}
  if(!j)return;
  try{if(j.view&&j.view!==currentViewId&&document.getElementById('view-'+j.view))tdGo(j.view);}catch(e){}
  if(j.msg)setTimeout(()=>{try{toast(j.msg,'success');}catch(e){}},500);
}

// ── the line at the foot of the sidebar: there whenever this login is looking at test data ──
function tdFoot(){
  let el=document.getElementById('sb-test-toggle');
  const on=tdOn();
  document.body.classList.toggle('td-on',on);
  if(!on){if(el)el.remove();return;}
  if(el)return;
  const st=document.getElementById('sb-settings-toggle');if(!st||!st.parentNode)return;
  el=document.createElement('div');el.id='sb-test-toggle';el.className='sb-config-toggle sb-test';
  el.title='Test data is showing on your login';
  el.onclick=function(ev){if(ev.target&&ev.target.closest&&ev.target.closest('.sb-test-hide'))return;if(typeof sbExpand==='function'&&document.body.classList.contains('sb-collapsed'))sbExpand();tdGo('settings');};
  el.innerHTML='<span class="icon">'+ico('flask')+'</span><span class="sb-label">Test data showing</span><a class="sb-label sb-test-hide" onclick="tdShow(false)">Hide</a>';
  st.parentNode.insertBefore(el,st);
}

async function tdShow(on){
  if(tdBusy)return;tdBusy=true;
  try{
    await sbReq('rpc/covase_test_show',{method:'POST',body:{p_on:!!on}});
    tdReload(on?'Test data is showing on your login.':'Test data is hidden on your login.');
  }catch(e){tdBusy=false;toast('Couldn\'t change it: '+tdErr(e),'error');}
}

// ── Settings → Test data ──
function tdCardHtml(){return '<section class="set-card td-card" id="td-card" hidden></section>';}
async function tdCardFill(force){
  if(!document.getElementById('td-card')||!window.covaseMe)return;
  const s=await tdStatus(force);
  const el=document.getElementById('td-card'),me=window.covaseMe;if(!el||!me)return;   // the screen may have been redrawn meanwhile
  const admin=me.role==='admin';
  const about='A made-up fleet for trying the new screens on. It is kept apart from the real records, and nobody sees it unless they switch it on for their own login.';
  const row=(icon,label,desc,action)=>`<button type="button" class="set-row" onclick="${action}"><span class="set-ic">${icon}</span><span class="set-txt"><strong>${esc(label)}</strong><span>${esc(desc)}</span></span><span class="set-go">›</span></button>`;
  let h='';
  if(s==='error'){
    if(!admin){el.hidden=true;return;}
    h=`<p class="set-sub">${about}</p><div class="td-note">The test data could not be read just now. <a onclick="tdCardFill(true)">Try again</a></div>`;
  }else if(s===false){
    if(!admin){el.hidden=true;return;}
    h=`<p class="set-sub">${about}</p><div class="td-note">Test data is being switched on.</div>`;
  }else if(!s.exists){
    if(!s.can_add){el.hidden=true;return;}
    h=`<p class="set-sub">${about} There is none at the moment.</p>`
     +row(ico('flask'),'Add the test fleet','Three made-up clients with their people, vehicles and orders.',"tdOpen('add')");
  }else{
    const links=s.shown?['vehicles','fleet','orders','accounts','contacts'].filter(k=>typeof covaseCanSee==='function'&&covaseCanSee(k)&&typeof SB_ITEMS!=='undefined'&&SB_ITEMS[k]).map(k=>`<a onclick="tdGo('${k}')">${esc(typeof sbLabel==='function'?sbLabel(k):k)}</a>`):[];
    h=`<p class="set-sub">${about}</p>
      <div class="td-now${s.shown?' on':''}">
        <span class="td-dot"></span>
        <div class="td-now-txt"><strong>${s.shown?'Test data is showing on your login.':'Test data is hidden on your login.'}</strong>
          <span>There ${Number((s.counts||{}).clients)===1?'is':'are'} ${esc(tdSummary(s.counts))}.${links.length?' See them on '+tdAnd(links)+'.':''}</span></div>
        <button type="button" class="btn ${s.shown?'btn-edit':'btn-recharge'}" id="td-show-btn" onclick="tdShow(${s.shown?'false':'true'})">${s.shown?'Hide test data':'Show test data'}</button>
      </div>`
     +(s.can_remove?row(ico('trash'),'Remove all test data','Takes every test record out, for everyone. Real records are never touched.',"tdOpen('remove')")
       :(admin?'<div class="set-hint td-only">Only Simon can remove the test data.</div>':''));
  }
  el.innerHTML='<h2>Test data</h2>'+h;el.hidden=false;
}

// ── the two windows: add the fleet, remove everything ──
lsInjectModal('td-modal',`
  <div class="modal-header"><div class="modal-title" id="td-title">Test data</div><button class="modal-close" onclick="tdClose()">✕</button></div>
  <div class="modal-body td-body" id="td-body"></div>
  <div class="modal-footer" id="td-foot"></div>`);
function tdClose(){tdM='';const m=document.getElementById('td-modal');if(m)m.classList.remove('open');}
async function tdOpen(mode){
  tdM=mode;tdBusy=false;
  const m=document.getElementById('td-modal');if(!m)return;
  document.getElementById('td-title').textContent=mode==='add'?'Add the test fleet':'Remove all test data';
  if(mode==='remove'){
    document.getElementById('td-body').innerHTML='<div class="td-wait">Checking what is there…</div>';
    document.getElementById('td-foot').innerHTML='<button class="btn-secondary-modal" onclick="tdClose()">Cancel</button>';
    m.classList.add('open');
    await tdStatus(true);
    if(tdM!=='remove')return;
  }
  tdDraw();m.classList.add('open');
}
function tdDraw(){
  const b=document.getElementById('td-body'),f=document.getElementById('td-foot');if(!b||!f)return;
  if(tdM==='add'){
    b.innerHTML=`
      <p>This adds a made-up fleet for trying the new screens on:</p>
      <ul class="td-list">
        <li><strong>3 clients</strong>: Northfield Trust, Alder Tools and Brightwater Energy, with 2 funders and 3 dealers</li>
        <li><strong>80 people</strong> and <strong>60 vehicles</strong>, from on order through on fleet to gone back</li>
        <li>Orders, quotes, purchase orders, driver histories and mileage readings to go with them</li>
      </ul>
      <p>Every test record carries a <span class="vo-mark vo-test" style="margin-left:0">Test</span> tag. It shows on your login straight away; other people only see it if they switch it on in Settings.</p>
      <p class="td-safe">No real record is changed. Bookings, movements, fines and invoices are not touched.</p>`;
    f.innerHTML=`<button class="btn-secondary-modal" onclick="tdClose()">Cancel</button><button class="btn-primary-modal" id="td-go" onclick="tdAdd()">Add the test fleet</button>`;
    return;
  }
  const s=tdS;
  if(!s||s==='error'||!s.exists){
    b.innerHTML=`<p>${s&&s!=='error'?'There is no test data to remove.':'The test data could not be read just now. Close this and try again.'}</p>`;
    f.innerHTML=`<button class="btn-secondary-modal" onclick="tdClose()">Close</button>`;return;
  }
  const c=s.counts||{},bl=Array.isArray(s.blockers)?s.blockers:[];
  const list=`<ul class="td-list">
      <li>${esc(tdAnd([tdN(c.clients,'made-up client'),Number(c.others)?tdN(c.others,'made-up funder or dealer','made-up funders and dealers'):'']))}</li>
      <li>${esc(tdN(c.people,'person','people'))}</li>
      <li>${esc(tdN(c.vehicles,'vehicle'))}, with ${esc(tdAnd([Number(c.agreements)?tdN(c.agreements,'agreement'):'',tdN(c.entries,'driver history entry','driver history entries'),tdN(c.readings,'mileage reading')]))}</li>
      <li>${esc(tdN(c.orders,'order'))}, with ${esc(tdAnd([tdN(c.quotes,'quote'),tdN(c.pos,'purchase order')]))}</li>
    </ul>`;
  if(bl.length){
    b.innerHTML=`
      <div class="td-block"><strong>It can't be removed yet.</strong> ${bl.length>=60?'At least 60 real records are':(bl.length===1?'One real record is':bl.length+' real records are')} attached to test data. Nothing real is ever removed, so move each one off the test record first, then check again.</div>
      <div class="td-bl">${bl.map(x=>`<div class="td-bl-row"><span class="td-bl-kind">${esc(x.kind||'')}</span><span class="td-bl-ref">${esc(x.ref||'')}</span><span class="td-bl-why">${esc(x.why||'')}</span></div>`).join('')}</div>
      <p class="td-sub">What would be removed once they are clear:</p>${list}`;
    f.innerHTML=`<button class="btn-secondary-modal" onclick="tdClose()">Close</button><button class="btn-primary-modal" id="td-go" onclick="tdOpen('remove')">Check again</button>`;
    return;
  }
  b.innerHTML=`
    <p>This takes every test record out, for everyone:</p>${list}
    <p>Anything a colleague has added to a test client goes with it, and test data is switched off on every login. It cannot be undone, though the test fleet can be added again.</p>
    <p class="td-safe">No real record is removed or changed.</p>
    <div class="form-field td-confirm"><label for="td-word">Type REMOVE to confirm</label><input id="td-word" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" oninput="tdWord()" onkeydown="if(event.key==='Enter'){event.preventDefault();tdRemove();}"></div>`;
  f.innerHTML=`<button class="btn-secondary-modal" onclick="tdClose()">Cancel</button><button class="btn btn-danger td-remove" id="td-go" onclick="tdRemove()" disabled>Remove all test data</button>`;
  setTimeout(()=>{const i=document.getElementById('td-word');if(i&&!(typeof IS_TOUCH!=='undefined'&&IS_TOUCH))i.focus();},60);
}
function tdWordOk(){const i=document.getElementById('td-word');return !!i&&i.value.trim().toUpperCase()==='REMOVE';}
function tdWord(){const g=document.getElementById('td-go');if(g)g.disabled=!tdWordOk();}
async function tdAdd(){
  if(tdBusy)return;tdBusy=true;
  const g=document.getElementById('td-go');if(g){g.disabled=true;g.textContent='Adding…';}
  try{
    await sbReq('rpc/covase_test_add',{method:'POST',body:{}});
    tdReload('The test fleet is in, and showing on your login.','settings');
  }catch(e){tdBusy=false;if(g){g.disabled=false;g.textContent='Add the test fleet';}toast('Nothing was added: '+tdErr(e),'error');}
}
async function tdRemove(){
  if(tdBusy||!tdWordOk())return;
  tdBusy=true;
  const g=document.getElementById('td-go');if(g){g.disabled=true;g.textContent='Removing…';}
  try{
    await sbReq('rpc/covase_test_remove',{method:'POST',body:{p_confirm:'REMOVE'}});
    tdReload('All test data has been removed.','settings');
  }catch(e){
    tdBusy=false;toast(tdErr(e),'error');
    await tdStatus(true);if(tdM==='remove')tdDraw();   // most likely something real was attached in the meantime: show it
  }
}

// ── the Test tag wherever a test record is listed ──
// Vehicles: the tag sits with the mark for where a car came from (40-hire-cars.js), so every place that shows one shows both.
if(typeof hcOriginMark==='function'){const tdOrigin0=hcOriginMark;hcOriginMark=function(v){return tdOrigin0(v)+tdMark(v);};}
if(typeof renderVehicleRecord==='function'){
  const tdRender0=renderVehicleRecord;
  renderVehicleRecord=function(){
    const r=tdRender0.apply(this,arguments);
    try{
      const v=(allVehicles||[]).find(x=>x.id===vrId),t=document.getElementById('vr-title');
      if(v&&v.is_test&&t&&!t.querySelector('.vo-test'))t.insertAdjacentHTML('beforeend',tdMark(v));
    }catch(e){}
    return r;
  };
}

// after sign-in: draw the sidebar line, and finish a change that reloaded the page
{const _after=covaseAfterAuthChange;covaseAfterAuthChange=function(){
  const r=_after.apply(this,arguments);
  try{tdFoot();if(window.covaseMe)tdBack();}catch(e){}
  return r;
};}
