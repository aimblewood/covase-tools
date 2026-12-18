// ══ Driver history (Simon, 16 Dec 2026) ══
// "i want 'allocations' built in (call it something better if you see fit). Dynamics offers no way to allocate cars
//  to drivers with tracked changes. this is essential for things like p11d reporting but also to be able to see (and
//  report on) in a pinch, who has been driving a vehicle from/to"
// One dated entry for each stretch: who had the car (or why nobody did), from and to. Nothing is overwritten: a change
// of driver ends the last entry the day before and starts a new one, a correction is kept in the change log, and a
// wrong entry is removed, not deleted. The database keeps those rules (phase-driver-history.sql); this file is the
// screens. Short-hire cars are in the same history through their bookings (view covase_driver_history), so
// "who had this car on 3 March" has one place to ask whatever kind of car it is.

let dhOn=null,dhOnAt=0;                 // is the database side there?  null = not asked yet
let dhLog={},dhLogKey='',dhLogBusy='';  // change-log rows for the open car's entries, by entry id
let dhOpenId=null,dhShowRemoved=false,dhAsk='';
let dhF=null;                           // the open form {mode,id,vid}
let dhL={tab:'car',reg:'',date:'',rows:null,contact:'',cname:'',crows:null,busy:false};   // the Who had it? window
let dhCaught=0;

function dhErr(e){let m=String((e&&e.message)||e||'');try{const j=JSON.parse(m);m=j.message||j.msg||j.error||m;}catch(_){}return m;}
function dhToday(){try{return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}catch(e){return new Date().toISOString().slice(0,10);}}
function dhAdd(iso,n){const d=new Date(iso+'T12:00:00');d.setDate(d.getDate()+n);return d.toISOString().slice(0,10);}
function dhDays(a,b){return Math.round((new Date(b+'T12:00:00')-new Date(a+'T12:00:00'))/864e5)+1;}
function dhFull(c){return c?(((c.first_name||'')+' '+(c.last_name||'')).trim()||c.preferred_name||''):'';}
function dhConFull(id){return dhFull((allContacts||[]).find(x=>x.id===id))||'';}
function dhWhoText(e){return e.contact_id?(dhConFull(e.contact_id)||e.driver_name||'A driver'):('Nobody: '+String(e.no_driver_reason||'no reason given').toLowerCase());}
function dhCovers(e,d,fk,tk){const f=e[fk||'start_date'],t=e[tk||'end_date'];return !!f&&f<=d&&(!t||t>=d);}
function dhWhen(ts){try{const d=new Date(ts);return fmtUK(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(d))+' '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'});}catch(e){return '';}}
function dhReg(t){return String(t||'').toUpperCase().replace(/[^A-Z0-9]/g,'');}
async function dhProbe(){
  if(dhOn)return true;
  if(dhOn===false&&Date.now()-dhOnAt<60000)return false;
  try{await sbReq('covase_driver_history?select=id&limit=1');dhOn=true;}catch(e){dhOn=false;}
  dhOnAt=Date.now();return dhOn;
}

// ── the car's own history (vehicle record → Driver history) ──
function dhRows(){return (vrData.allocs||[]).slice().sort((a,b)=>String(a.start_date).localeCompare(String(b.start_date)));}
function dhCur(rows,t){return rows.find(e=>dhCovers(e,t))||null;}
function dhEnded(e){return !!(e&&e.end_date&&DH_END.includes(e.end_reason||''));}
// days nobody has accounted for. "No silent gaps": each one is shown, in its place, with a way to fill it.
function dhGaps(v,rows,t){
  const g=[];if(!rows.length)return g;
  if(v.delivery_date&&v.delivery_date<rows[0].start_date)g.push({from:v.delivery_date,to:dhAdd(rows[0].start_date,-1),lead:true});
  for(let i=1;i<rows.length;i++){const p=rows[i-1];if(p.end_date&&dhAdd(p.end_date,1)<rows[i].start_date)g.push({from:dhAdd(p.end_date,1),to:dhAdd(rows[i].start_date,-1)});}
  const last=rows[rows.length-1];
  if(last.end_date&&last.end_date<t&&!dhEnded(last))g.push({from:dhAdd(last.end_date,1),to:null,tail:true});
  return g;
}
// the answer first: who has it now
function dhNowHtml(v,rows,t){
  const cur=dhCur(rows,t),next=rows.find(e=>e.start_date>t),last=rows[rows.length-1];
  let main='',sub='',btn=`<button class="btn btn-recharge" onclick="dhOpenForm('handover')">Change driver</button>`;
  if(!rows.length){
    main='<strong>No driver history yet.</strong>';
    sub=v.driver_id?`The driver on the record is ${esc(conName(v.driver_id))}. Start the history from the day they took the car.`:'Start it from the day the first driver took the car.';
    btn=`<button class="btn btn-recharge" onclick="dhOpenForm('handover')">Start the history</button>`;
  }else if(cur){
    main=cur.contact_id?`With <strong>${esc(dhConFull(cur.contact_id)||'a driver')}</strong> since ${esc(fmtUK(cur.start_date))}.`:`<strong>Nobody has it</strong> since ${esc(fmtUK(cur.start_date))}: ${esc(String(cur.no_driver_reason||'').toLowerCase())}.`;
    if(cur.end_date&&!next)main+=` Until ${esc(fmtUK(cur.end_date))}.`;
    sub=[cur.allocation_type==='temporary'?'Temporary cover.':'',next?`From ${esc(fmtUK(next.start_date))}: ${esc(dhWhoText(next))}.`:''].filter(Boolean).join(' ');
  }else if(dhEnded(last)&&last.end_date<t){
    main=`<strong>Gone back</strong> on ${esc(fmtUK(last.end_date))}.`+(last.contact_id?` Last with ${esc(dhConFull(last.contact_id))}.`:'');
    sub=esc(last.end_reason||'');
    btn=`<button class="btn btn-edit" onclick="dhOpenForm('handover')">Hand it to a driver again</button>`;
  }else if(next){
    main='<strong>Nobody is recorded for today.</strong>';sub=`From ${esc(fmtUK(next.start_date))}: ${esc(dhWhoText(next))}.`;
  }else{
    main=`<strong>Not recorded</strong> since ${esc(fmtUK(dhAdd(last.end_date,1)))}.`;sub='Say who has had it since then, or that nobody has.';
  }
  return `<div class="hc-now"><div class="hc-now-text">${main}${sub?`<div class="hc-now-sub">${sub}</div>`:''}</div>${btn}</div>`;
}
const DH_FIELD={contact_id:'Driver',no_driver_reason:'Why nobody had it',start_date:'From',end_date:'To',start_reason:'Why',end_reason:'Why it ended',start_mileage:'Miles at the start',end_mileage:'Miles at the end',allocation_type:'Kind',notes:'Notes',removed_at:'Removed',removed_reason:'Why it was removed',vehicle_id:'Vehicle'};
function dhVal(k,x){
  if(x==null||x==='')return 'blank';
  if(k==='contact_id')return dhConFull(x)||'a driver';
  if(k==='start_date'||k==='end_date')return fmtUK(String(x).slice(0,10));
  if(k==='removed_at')return 'yes';
  if((k==='start_mileage'||k==='end_mileage')&&!isNaN(Number(x)))return Number(x).toLocaleString('en-GB');
  return String(x);
}
function dhChangesHtml(e){
  const log=(dhLog[e.id]||[]).filter(r=>r.action==='update');
  const made=`Entered${e.created_by?' by '+esc(e.created_by):''}${e.created_at?' on '+esc(dhWhen(e.created_at)):''}.`;
  if(!log.length)return `<div class="dh-made">${made} Not changed since.</div>`;
  return `<div class="dh-made">${made}</div><div class="dh-changes">`+log.map(r=>{
    const parts=Object.keys(r.diff||{}).filter(k=>DH_FIELD[k]&&k!=='removed_by').map(k=>`${esc(DH_FIELD[k])}: ${esc(dhVal(k,r.diff[k].old))} → <strong>${esc(dhVal(k,r.diff[k].new))}</strong>`);
    return parts.length?`<div><span class="dh-when">${esc(dhWhen(r.changed_at))}</span> ${esc(r.actor||'')} changed ${parts.join('; ')}</div>`:'';
  }).join('')+'</div>';
}
async function dhLoadLog(key,ids){
  if(dhLogBusy===key)return;dhLogBusy=key;
  try{
    const rows=ids.length?await sbReq(`covase_audit?table_name=eq.covase_assignments&record_id=in.(${ids.map(i=>'"'+i+'"').join(',')})&select=record_id,action,changed_at,actor,diff&order=changed_at.asc&limit=1000`):[];
    const m={};rows.forEach(r=>{(m[r.record_id]=m[r.record_id]||[]).push(r);});dhLog=m;
  }catch(e){dhLog={};}
  dhLogKey=key;dhLogBusy='';
  if(vrId&&vrTab==='allocations')renderVehicleRecord();
}
function dhTab(v){
  if(dhOn===null||(dhOn===false&&Date.now()-dhOnAt>=60000)){dhProbe().then(()=>{if(vrId===v.id&&vrTab==='allocations')renderVehicleRecord();});return '<div class="empty-sub" style="padding:10px 0">Loading the driver history…</div>';}
  if(!dhOn)return '<div class="notes-box">Driver history is being switched on. Try again in a few minutes.</div>';
  const t=dhToday(),rows=dhRows(),gaps=dhGaps(v,rows,t),cur=dhCur(rows,t),removed=vrData.allocsRemoved||[];
  const key=v.id+'|'+rows.concat(removed).map(e=>e.id+':'+(e.updated_at||'')).join(',');
  if(key!==dhLogKey)dhLoadLog(key,rows.concat(removed).map(e=>e.id));
  // "who had it on" a day
  let ask='';
  if(dhAsk){const hit=rows.filter(e=>dhCovers(e,dhAsk));
    ask=hit.length?`On ${esc(fmtUK(dhAsk))}: <strong>${esc(hit.map(dhWhoText).join(' and '))}</strong>.`:`Nobody is recorded for ${esc(fmtUK(dhAsk))}.`;}
  const line=(e)=>{
    const open=dhOpenId===e.id,n=(dhLog[e.id]||[]).filter(r=>r.action==='update').length,planned=e.start_date>t;
    const hit=dhAsk&&dhCovers(e,dhAsk);
    return `<tr class="dh-row${open?' open':''}${hit?' dh-hit':''}" onclick="dhOpenId=dhOpenId==='${esc(e.id)}'?null:'${esc(e.id)}';renderVehicleRecord()">
      <td>${e.contact_id?esc(dhConFull(e.contact_id)||'Driver not found'):`<span class="dh-nobody">Nobody: ${esc(String(e.no_driver_reason||'').toLowerCase())}</span>`}${e.allocation_type==='temporary'?' <span class="dh-tag">Temporary</span>':''}${planned?' <span class="dh-tag">Planned</span>':''}${n?` <span class="dh-tag dh-tag-ch" title="Open to see what changed">Changed</span>`:''}</td>
      <td>${esc(fmtUK(e.start_date))}</td><td>${e.end_date?esc(fmtUK(e.end_date)):(planned?'—':'<strong>now</strong>')}</td>
      <td>${planned?'—':dhDays(e.start_date,e.end_date&&e.end_date<t?e.end_date:t).toLocaleString('en-GB')}</td>
      <td>${esc(e.start_reason||'')}${dhEnded(e)?`<div class="dh-sub">${esc(e.end_reason)}</div>`:''}</td>
      <td>${e.start_mileage!=null?Number(e.start_mileage).toLocaleString('en-GB'):'—'}${e.end_mileage!=null?' → '+Number(e.end_mileage).toLocaleString('en-GB'):''}</td></tr>
      ${open?`<tr class="dh-detail"><td colspan="6">${dhChangesHtml(e)}${e.notes?`<div class="dh-notes">${esc(e.notes)}</div>`:''}
        <div class="action-row" style="margin:8px 0 2px"><button class="btn btn-edit" onclick="event.stopPropagation();dhOpenForm('correct','${esc(e.id)}')">Correct this entry</button><button class="btn btn-danger" onclick="event.stopPropagation();dhOpenForm('remove','${esc(e.id)}')">Remove this entry</button></div></td></tr>`:''}`;
  };
  const gapLine=g=>`<tr class="dh-gap${g.lead?' dh-lead':''}"><td>${g.lead?'Nothing recorded before the history starts':'Not recorded'}</td><td>${esc(fmtUK(g.from))}</td><td>${g.to?esc(fmtUK(g.to)):'now'}</td><td>${dhDays(g.from,g.to||t).toLocaleString('en-GB')}</td>
    <td colspan="2"><button class="btn btn-edit" onclick="dhOpenForm('${g.tail?'handover':'fill'}',null,{from:'${g.from}',to:'${g.to||''}'})">${g.tail?'Say who has it':'Fill this gap'}</button></td></tr>`;
  // newest first, each gap in its place
  const all=rows.map(e=>({d:e.start_date,h:line(e)})).concat(gaps.map(g=>({d:g.from,h:gapLine(g)}))).sort((a,b)=>String(b.d).localeCompare(String(a.d)));
  return dhNowHtml(v,rows,t)+
    `<div class="dh-tools">${cur?`<button class="btn btn-edit" onclick="dhOpenForm('end')">Car has gone back</button>`:''}
      <label class="dh-ask">Who had it on <input type="date" value="${esc(dhAsk)}" onchange="dhAsk=this.value;renderVehicleRecord()"></label>
      ${rows.length?`<button class="btn btn-edit" onclick="dhCarCsv()">Download this history</button>`:''}</div>
    ${ask?`<div class="dh-answer">${ask}</div>`:''}
    <table class="ls-table dh-table"><tr><th>Who</th><th>From</th><th>To</th><th>Days</th><th>Why</th><th>Miles at handover</th></tr>
    ${all.map(x=>x.h).join('')||'<tr><td colspan="6" style="color:var(--n400)">Nothing recorded yet.</td></tr>'}</table>
    ${removed.length?`<div class="dh-removed"><a href="#" onclick="dhShowRemoved=!dhShowRemoved;renderVehicleRecord();return false">${dhShowRemoved?'Hide':'Show'} ${removed.length} removed entr${removed.length===1?'y':'ies'}</a>
      ${dhShowRemoved?`<table class="ls-table" style="margin-top:6px"><tr><th>Who</th><th>From</th><th>To</th><th>Removed</th><th>Why</th><th></th></tr>${removed.map(e=>`<tr><td>${esc(dhWhoText(e))}</td><td>${esc(fmtUK(e.start_date))}</td><td>${e.end_date?esc(fmtUK(e.end_date)):'—'}</td><td>${esc(dhWhen(e.removed_at))}${e.removed_by?' by '+esc(e.removed_by):''}</td><td>${esc(e.removed_reason||'')}</td><td><button class="btn btn-edit" onclick="dhRestore('${esc(e.id)}')">Put back</button></td></tr>`).join('')}</table>`:''}</div>`:''}
    <div class="dh-foot">Every day of the car is accounted for here. This is the history P11D and the “who had it” questions are answered from.</div>`;
}

// ── the form: change driver, fill a gap, correct, gone back, remove ──
lsInjectModal('dh-modal',`<div class="modal-header"><div class="modal-title" id="dh-title">Change driver</div><button class="modal-close" onclick="dhCloseForm()">✕</button></div>
  <div class="modal-body" id="dh-body"></div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="dhCloseForm()">Cancel</button><button class="btn-primary-modal" id="dh-save" onclick="dhSave()">Save</button></div>`);
function dhCloseForm(){document.getElementById('dh-modal').classList.remove('open');dhF=null;}
function dhWhoOptions(v,sel){
  const list=(allContacts||[]).filter(c=>!v.account_id||c.account_id===v.account_id).sort((a,b)=>dhFull(a).localeCompare(dhFull(b),undefined,{sensitivity:'base'}));
  const isNone=String(sel||'').indexOf('none:')===0,extra=sel&&!isNone&&!list.some(c=>c.id===sel)?(allContacts||[]).find(c=>c.id===sel):null;
  const none=DH_NOBODY.slice();if(isNone&&!none.includes(sel.slice(5)))none.push(sel.slice(5));
  return '<option value="">— choose —</option>'
    +`<optgroup label="${esc(v.account_id&&accName(v.account_id)?'Drivers at '+accName(v.account_id):'Drivers')}">`+(extra?[extra]:[]).concat(list).map(c=>`<option value="${esc(c.id)}"${c.id===sel?' selected':''}>${esc(dhFull(c))}</option>`).join('')+'</optgroup>'
    +'<optgroup label="Nobody has it">'+none.map(r=>`<option value="none:${esc(r)}"${sel==='none:'+r?' selected':''}>Nobody: ${esc(r.toLowerCase())}</option>`).join('')+'</optgroup>';
}
function dhOpenForm(mode,id,preset){
  const v=(allVehicles||[]).find(x=>x.id===vrId);if(!v)return;
  const t=dhToday(),rows=dhRows(),cur=dhCur(rows,t),last=rows[rows.length-1];
  const e=id?(vrData.allocs||[]).find(x=>x.id===id):(mode==='end'?cur:null);
  if((mode==='correct'||mode==='remove'||mode==='end')&&!e)return;
  dhF={mode,id:e?e.id:null,vid:v.id};preset=preset||{};
  const fld=(l,h,cls)=>`<div class="form-field${cls?' '+cls:''}"><label>${l}</label>${h}</div>`;
  const why=(sel,list,blank)=>{const a=list.slice();if(sel&&!a.includes(sel))a.push(sel);return lsOptions(a,sel||'',blank);};
  let title='Change driver',save='Save',h='';
  if(mode==='handover'){
    const first=!rows.length;title=first?'Start the driver history':'Change driver';save=first?'Start the history':'Save the handover';
    const from=preset.from||(first&&v.delivery_date?v.delivery_date:t);
    h=`<div class="form-row">${fld('Who has it from this date? *',`<select id="dh-who">${dhWhoOptions(v,first&&v.driver_id?v.driver_id:'')}</select>`)}${fld('From *',`<input type="date" id="dh-from" value="${esc(from)}">`)}</div>
      <div class="form-row">${fld('Why',`<select id="dh-why">${why(first?'New vehicle':'Driver swap',DH_REASONS,'—')}</select>`)}${fld('Miles at handover',`<input type="number" id="dh-miles" min="0" inputmode="numeric">`)}</div>
      ${fld('Notes','<input id="dh-notes">')}
      <div class="dh-hint">${last&&(!last.end_date||last.end_date>=from)?`${esc(dhWhoText(last))} ends the day before, so no day is left out or counted twice. `:''}The miles also go into the mileage log.</div>`;
  }else if(mode==='fill'){
    title='Fill the gap';save='Save';
    h=`<div class="form-row">${fld('Who had it? *',`<select id="dh-who">${dhWhoOptions(v,'')}</select>`)}${fld('Why',`<select id="dh-why">${why('',DH_REASONS,'—')}</select>`)}</div>
      <div class="form-row">${fld('From *',`<input type="date" id="dh-from" value="${esc(preset.from||'')}">`)}${fld('To *',`<input type="date" id="dh-to" value="${esc(preset.to||'')}">`)}</div>
      ${fld('Notes','<input id="dh-notes">')}
      <div class="dh-hint">If more than one person had it in this time, save the first and fill what is left.</div>`;
  }else if(mode==='correct'){
    title='Correct this entry';save='Save the correction';
    h=`<div class="form-row">${fld('Who had it? *',`<select id="dh-who">${dhWhoOptions(v,e.contact_id||('none:'+(e.no_driver_reason||'')))}</select>`)}${fld('Why',`<select id="dh-why">${why(e.start_reason,DH_REASONS,'—')}</select>`)}</div>
      <div class="form-row">${fld('From *',`<input type="date" id="dh-from" value="${esc(e.start_date)}">`)}${fld('To <span style="font-weight:400;color:var(--n400)">(blank = still has it)</span>',`<input type="date" id="dh-to" value="${esc(e.end_date||'')}">`)}</div>
      <div class="form-row trio">${fld('Miles at the start',`<input type="number" id="dh-miles" min="0" inputmode="numeric" value="${e.start_mileage??''}">`)}${fld('Miles at the end',`<input type="number" id="dh-miles-end" min="0" inputmode="numeric" value="${e.end_mileage??''}">`)}${fld('Why it ended',`<select id="dh-endwhy">${why(e.end_reason,DH_END.concat(DH_REASONS.filter(r=>!DH_END.includes(r))),'—')}</select>`)}</div>
      ${fld('Notes',`<input id="dh-notes" value="${esc(e.notes||'')}">`)}
      <div class="dh-hint">What it said before is kept, with your name and the time, and shows when the entry is opened.</div>`;
  }else if(mode==='end'){
    title='Car has gone back';save='Save';
    h=`<div class="dh-hint" style="margin:0 0 12px">${esc(dhWhoText(e))} has had it since ${esc(fmtUK(e.start_date))}. This ends the car’s history; use Change driver instead if someone else is taking it on.</div>
      <div class="form-row trio">${fld('Last day *',`<input type="date" id="dh-from" value="${esc(t)}">`)}${fld('Why',`<select id="dh-endwhy">${why('Vehicle returned',DH_END)}</select>`)}${fld('Miles at the end',`<input type="number" id="dh-miles-end" min="0" inputmode="numeric">`)}</div>`;
  }else if(mode==='remove'){
    title='Remove this entry';save='Remove the entry';
    h=`<div class="dh-hint" style="margin:0 0 12px">${esc(dhWhoText(e))}, ${esc(fmtUK(e.start_date))} to ${e.end_date?esc(fmtUK(e.end_date)):'now'}. It is taken out of the history, not deleted: it stays in the list of removed entries and can be put back.</div>
      ${fld('Why is it being removed? *','<input id="dh-rmwhy" placeholder="e.g. entered on the wrong car">')}`;
  }
  document.getElementById('dh-title').textContent=title;document.getElementById('dh-save').textContent=save;
  document.getElementById('dh-body').innerHTML=h;document.getElementById('dh-modal').classList.add('open');
}
async function dhSave(){
  if(!dhF)return;const g=id=>{const el=document.getElementById(id);return el?el.value.trim():'';};
  const num=id=>{const x=g(id);if(x==='')return null;const n=parseInt(x,10);return isNaN(n)||n<0?null:n;};
  const who=g('dh-who'),none=who.indexOf('none:')===0,contact=who&&!none?who:null,why=none?who.slice(5):null,from=g('dh-from'),to=g('dh-to'),reason=g('dh-why')||null;
  const kind=()=>!contact&&/^pool/i.test(why||'')?'pool':(reason==='Temporary cover'?'temporary':'permanent');
  const enc=encodeURIComponent,m=dhF.mode,btn=document.getElementById('dh-save');
  if(m==='handover'||m==='fill'||m==='correct'){
    if(!who){toast('Choose who has the car, or that nobody has it','error');return;}
    if(!from){toast('Choose the date it starts','error');return;}
    if(m==='fill'&&!to){toast('Choose the date it ends','error');return;}
    if(to&&to<from){toast('The end date is before the start date','error');return;}
  }
  if(m==='end'&&!from){toast('Choose the last day','error');return;}
  if(m==='remove'&&!g('dh-rmwhy')){toast('Say why it is being removed','error');return;}
  btn.disabled=true;
  try{
    if(m==='handover'){
      await sbReq('rpc/covase_handover',{method:'POST',body:{p_vehicle:dhF.vid,p_from:from,p_contact:contact,p_no_driver_reason:why,p_reason:reason,p_temporary:reason==='Temporary cover',p_mileage:num('dh-miles'),p_notes:g('dh-notes')||null}});
    }else if(m==='fill'){
      await sbReq('covase_assignments',{method:'POST',body:{vehicle_id:dhF.vid,contact_id:contact,no_driver_reason:why,start_date:from,end_date:to,start_reason:reason,allocation_type:kind(),notes:g('dh-notes')||null},prefer:'return=minimal'});
    }else if(m==='correct'){
      await sbReq(`covase_assignments?id=eq.${enc(dhF.id)}`,{method:'PATCH',body:{contact_id:contact,no_driver_reason:why,start_date:from,end_date:to||null,start_reason:reason,end_reason:to?(g('dh-endwhy')||null):null,allocation_type:kind(),start_mileage:num('dh-miles'),end_mileage:num('dh-miles-end'),notes:g('dh-notes')||null},prefer:'return=minimal'});
    }else if(m==='end'){
      const miles=num('dh-miles-end');
      await sbReq(`covase_assignments?id=eq.${enc(dhF.id)}`,{method:'PATCH',body:{end_date:from,end_reason:g('dh-endwhy')||'Vehicle returned',end_mileage:miles},prefer:'return=minimal'});
      if(miles!=null)await sbReq('covase_mileage_readings',{method:'POST',body:{vehicle_id:dhF.vid,reading_date:from,odometer:miles,source:'handover'},prefer:'return=minimal'}).catch(()=>{});
    }else if(m==='remove'){
      await sbReq(`covase_assignments?id=eq.${enc(dhF.id)}`,{method:'PATCH',body:{removed_at:new Date().toISOString(),removed_reason:g('dh-rmwhy')},prefer:'return=minimal'});
    }
    const vid=dhF.vid;dhCloseForm();dhOpenId=null;
    toast({handover:'Handover saved',fill:'Gap filled',correct:'Correction saved',end:'History ended',remove:'Entry removed'}[m],'success');
    await dhAfter(vid);
  }catch(e){toast(dhErr(e),'error');}
  finally{btn.disabled=false;}
}
async function dhRestore(id){
  try{await sbReq(`covase_assignments?id=eq.${encodeURIComponent(id)}`,{method:'PATCH',body:{removed_at:null},prefer:'return=minimal'});toast('Entry put back','success');await dhAfter(vrId);}
  catch(e){toast(dhErr(e),'error');}
}
// the database moves the vehicle's "driver now" with the history; bring that back to the screens
async function dhAfter(vid){
  try{const r=await sbReq(`covase_vehicles?id=eq.${encodeURIComponent(vid)}&select=id,driver_id`);const v=(allVehicles||[]).find(x=>x.id===vid);if(v&&r&&r[0])v.driver_id=r[0].driver_id;}catch(e){}
  if(vrId===vid)await loadVehicleRecordData();
  if(typeof renderFleet==='function'&&document.getElementById('view-fleet')?.classList.contains('active'))renderFleet();
  if(typeof renderVehicles==='function'&&document.getElementById('view-vehicles')?.classList.contains('active'))renderVehicles();
}
// a handover dated ahead takes effect on its day; the fleet screens ask the database to catch up when they load
async function dhCatchUp(){
  if(Date.now()-dhCaught<600000)return;dhCaught=Date.now();
  try{if(!(await dhProbe()))return;const n=await sbReq('rpc/covase_driver_catch_up',{method:'POST',body:{}});
    if(Number(n)>0){const r=await sbReq('covase_vehicles?select=id,driver_id&limit=2000');const m={};r.forEach(x=>{m[x.id]=x.driver_id;});(allVehicles||[]).forEach(v=>{if(v.id in m)v.driver_id=m[v.id];});
      if(typeof renderVehicles==='function'&&document.getElementById('view-vehicles')?.classList.contains('active'))renderVehicles();
      if(typeof renderFleet==='function'&&document.getElementById('view-fleet')?.classList.contains('active'))renderFleet();}
  }catch(e){}
}

// ── downloads ──
function dhCsv(rows,name){
  const csv=rows.map(r=>r.map(x=>{const s=String(x??'');return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download=name+'.csv';a.click();
}
function dhCarCsv(){
  const v=(allVehicles||[]).find(x=>x.id===vrId);if(!v)return;const t=dhToday();
  const out=[['Registration','Who','From','To','Days','Why','Why it ended','Miles at the start','Miles at the end','Notes']];
  dhRows().forEach(e=>out.push([vehicleRegOf(v),dhWhoText(e),fmtUK(e.start_date),e.end_date?fmtUK(e.end_date):'',e.start_date>t?'':dhDays(e.start_date,e.end_date&&e.end_date<t?e.end_date:t),e.start_reason||'',e.end_reason||'',e.start_mileage??'',e.end_mileage??'',e.notes||'']));
  dhCsv(out,fnJoin(fnClient((allAccounts||[]).find(a=>a.id===v.account_id),accName(v.account_id)),vehicleRegOf(v),'driver history',fnDate()));
}
async function dhReportCsv(){
  const from=document.getElementById('dhr-from').value,to=document.getElementById('dhr-to').value,acc=document.getElementById('dhr-client').value;
  if(!from||!to||to<from){toast('Choose the two dates, earliest first','error');return;}
  try{
    const rows=await sbReq(`covase_driver_history?from_date=lte.${to}&or=(to_date.is.null,to_date.gte.${from})${acc?'&account_id=eq.'+encodeURIComponent(acc):''}&order=client_name.asc.nullslast,reg.asc,from_date.asc&limit=5000`);
    if(!rows.length){toast('Nobody is recorded with a car between those dates','info');return;}
    const t=dhToday(),out=[['Client','Registration','Kind','Who','From','To','Days in this period','Why','Job number','Supplier']];
    rows.forEach(r=>{
      // days inside the period: from the later start to the earlier end; an entry still running stops at today
      const s=r.from_date>from?r.from_date:from,stop=r.to_date||t,e=stop<to?stop:to;
      out.push([r.client_name||'',r.reg,r.kind==='hire'?'Short hire':'Leased',r.driver_name||('Nobody: '+String(r.no_driver_reason||'').toLowerCase()),fmtUK(r.from_date),r.to_date?fmtUK(r.to_date):'',e<s?0:dhDays(s,e),r.start_reason||'',r.job_ref||'',r.supplier||'']);});
    const a=(allAccounts||[]).find(x=>x.id===acc);
    dhCsv(out,fnJoin(a?fnClient(a,a.company_name):'','who drove what',fnDate(from),'to',fnDate(to)));
    toast(`${rows.length} line${rows.length===1?'':'s'} downloaded`,'success');
  }catch(e){toast(dhErr(e),'error');}
}
// P11D: every stretch a driver had a leased car available in a tax year (6 April to 5 April)
async function dhP11dCsv(){
  const ys=parseInt(document.getElementById('dhr-year').value,10),acc=document.getElementById('dhr-p11d-client').value;if(!ys)return;
  const from=`${ys}-04-06`,to=`${ys+1}-04-05`;
  try{
    await lsEnsureCrm();
    const allocs=(await sbReq(`covase_assignments?start_date=lte.${to}&or=(end_date.is.null,end_date.gte.${from})&limit=5000`)).filter(a=>!a.removed_at&&a.contact_id);
    const out=[['Client','Driver','Employee no','Registration','Vehicle','Fuel','P11D value','CO2 g/km','EV range','First registered','Available from','Available to','Days available','Driver contribution']];
    allocs.forEach(a=>{const v=(allVehicles||[]).find(x=>x.id===a.vehicle_id)||{};if(acc&&v.account_id!==acc)return;const c=(allContacts||[]).find(x=>x.id===a.contact_id)||{};
      const s=a.start_date>from?a.start_date:from,e=a.end_date&&a.end_date<to?a.end_date:to;
      out.push([accName(v.account_id),dhFull(c),c.employee_number||'',vehicleRegOf(v),[lsMake(v.manufacturer||v.make),v.model,v.derivative].filter(Boolean).join(' '),v.fuel_type||'',v.p11d_value??'',v.co2_emissions??v.co2_gkm??'',v.ev_range??'',v.registration_date||v.date_of_registration||'',fmtUK(s),fmtUK(e),dhDays(s,e),v.driver_contribution??'']);});
    if(out.length===1){toast('No driver had a leased car in that tax year yet','info');return;}
    out.splice(1,out.length-1,...out.slice(1).sort((x,y)=>String(x[0]).localeCompare(String(y[0]))||String(x[1]).localeCompare(String(y[1]))||String(x[3]).localeCompare(String(y[3]))));
    const a=(allAccounts||[]).find(x=>x.id===acc);
    dhCsv(out,fnJoin(a?fnClient(a,a.company_name):'','p11d vehicles',ys+'-'+String(ys+1).slice(2)));
    toast(`${out.length-1} line${out.length===2?'':'s'} downloaded`,'success');
  }catch(e){toast(dhErr(e),'error');}
}
function exportP11d(){dhOpenLookup('reports');}

// ── Who had it?  One window, from anywhere: a car on a date, a driver's cars, the reports ──
lsInjectModal('dh-look-modal',`<div class="modal-header"><div class="modal-title">Who had it?</div><button class="modal-close" onclick="document.getElementById('dh-look-modal').classList.remove('open')">✕</button></div>
  <div class="modal-body" id="dh-look-body"></div>`,true);
async function dhOpenLookup(tab,preset){
  preset=preset||{};dhL.tab=tab||'car';
  if(preset.reg!=null){dhL.reg=dhReg(preset.reg);dhL.rows=null;}
  if(preset.date)dhL.date=preset.date;
  if(!dhL.date)dhL.date=dhToday();
  document.getElementById('dh-look-modal').classList.add('open');dhLookDraw();
  try{await lsEnsureCrm();}catch(e){}
  await dhProbe();dhLookDraw();
  if(preset.contact){dhLookDriver(preset.contact);}
  else if(dhL.tab==='car'&&dhL.reg&&!dhL.rows)dhLookCar();
}
function dhCanVeh(){return typeof covaseCanSee!=='function'||covaseCanSee('vehicles')||covaseCanSee('fleet');}
function dhStretch(r,hit){
  const open=r.kind==='hire'?(typeof hcCanBook==='function'&&hcCanBook()?`hcLookOpen('${esc(r.id)}')`:''):(r.vehicle_id&&dhCanVeh()?`dhLookRecord('${esc(r.vehicle_id)}')`:'');
  return `<tr class="${hit?'dh-hit':''}${open?' dh-row':''}"${open?` onclick="${open}"`:''}><td>${esc(r.reg||'')}</td><td>${r.driver_name?esc(r.driver_name):`<span class="dh-nobody">Nobody: ${esc(String(r.no_driver_reason||'').toLowerCase())}</span>`}</td><td>${esc(r.client_name||'')}</td><td>${esc(fmtUK(r.from_date))}</td><td>${r.to_date?esc(fmtUK(r.to_date)):'<strong>now</strong>'}</td><td>${r.kind==='hire'?'Short hire'+(r.job_ref?' '+esc(r.job_ref):''):'Leased'}</td></tr>`;
}
function hcLookOpen(id){document.getElementById('dh-look-modal').classList.remove('open');hcOpenBooking(id);}
function dhLookRecord(vid){document.getElementById('dh-look-modal').classList.remove('open');openVehicleRecord(vid);}
function dhLookDraw(){
  const el=document.getElementById('dh-look-body');if(!el)return;
  const tabs=`<div class="seg dh-seg">${[['car','A car on a date'],['driver','A driver’s cars'],['reports','Reports']].map(([k,l])=>`<button class="seg-btn${dhL.tab===k?' active':''}" onclick="dhL.tab='${k}';dhLookDraw()">${l}</button>`).join('')}</div>`;
  if(dhOn===null){el.innerHTML=tabs+'<div class="empty-sub" style="padding:14px 0">Loading…</div>';return;}
  if(!dhOn){el.innerHTML=tabs+'<div class="notes-box" style="margin-top:14px">Driver history is being switched on. Try again in a few minutes.</div>';return;}
  const head='<tr><th>Car</th><th>Who</th><th>Client</th><th>From</th><th>To</th><th>Kind</th></tr>';
  let h='';
  if(dhL.tab==='car'){
    h=`<div class="dh-find"><div class="form-field"><label>Registration</label><input id="dhl-reg" value="${esc(dhL.reg)}" placeholder="AB12 CDE" style="text-transform:uppercase" onkeydown="if(event.key==='Enter')dhLookCar()"></div>
      <div class="form-field"><label>On this day</label><input type="date" id="dhl-date" value="${esc(dhL.date)}" onchange="dhLookDate(this.value)"></div>
      <button class="btn btn-recharge" onclick="dhLookCar()">Find</button></div>`;
    if(dhL.busy)h+='<div class="empty-sub" style="padding:12px 0">Looking…</div>';
    else if(dhL.rows){
      const d=dhL.date,hit=dhL.rows.filter(r=>dhCovers(r,d,'from_date','to_date'));
      if(!dhL.rows.length)h+=`<div class="dh-answer">Nothing is recorded for <strong>${esc(dhL.reg)}</strong>. A short-hire car is in here from its booking; a leased car once its driver history has been started.</div>`;
      else{
        h+=`<div class="dh-answer">`+(hit.length===1?`On ${esc(fmtUK(d))}, <strong>${esc(dhL.reg)}</strong> was ${hit[0].driver_name?'with <strong>'+esc(hit[0].driver_name)+'</strong>':'with nobody: '+esc(String(hit[0].no_driver_reason||'').toLowerCase())}${hit[0].client_name?' ('+esc(hit[0].client_name)+')':''}. ${hit[0].kind==='hire'?'Short hire'+(hit[0].job_ref?' '+esc(hit[0].job_ref):'')+(hit[0].supplier?' from '+esc(hit[0].supplier):''):'Leased'}, ${esc(fmtUK(hit[0].from_date))} to ${hit[0].to_date?esc(fmtUK(hit[0].to_date)):'now'}.`
          :hit.length?`${hit.length} entries cover ${esc(fmtUK(d))} for <strong>${esc(dhL.reg)}</strong>: ${hit.map(r=>esc(r.driver_name||'nobody')).join(' and ')}. Check which is right before relying on it.`
          :`Nobody is recorded for <strong>${esc(dhL.reg)}</strong> on ${esc(fmtUK(d))}.`)+`</div>
          <table class="ls-table dh-table">${head}${dhL.rows.map(r=>dhStretch(r,hit.includes(r))).join('')}</table>`;
      }
    }
  }else if(dhL.tab==='driver'){
    h=`<div class="dh-find"><div class="form-field" style="flex:1"><label>Driver</label><input id="dhl-driver" value="${esc(dhL.cname)}" placeholder="Start typing a name" autocomplete="off" oninput="dhLookNames(this.value)"></div></div><div id="dhl-names" class="dh-names"></div>`;
    if(dhL.busy)h+='<div class="empty-sub" style="padding:12px 0">Looking…</div>';
    else if(dhL.crows){
      h+=dhL.crows.length?`<div class="dh-answer"><strong>${esc(dhL.cname)}</strong> has had ${dhL.crows.length} car${dhL.crows.length===1?'':'s or spells with a car'}.${dhL.crows.some(r=>!r.to_date)?' One is still with them.':''}</div><table class="ls-table dh-table">${head}${dhL.crows.map(r=>dhStretch(r,!r.to_date)).join('')}</table>`
        :`<div class="dh-answer">No car is recorded for <strong>${esc(dhL.cname)}</strong>.</div>`;
    }
  }else{
    const t=dhToday(),clients=(allAccounts||[]).filter(a=>(a.type||'client')==='client').sort((a,b)=>String(a.company_name||'').localeCompare(String(b.company_name||'')));
    const copt='<option value="">All clients</option>'+clients.map(a=>`<option value="${esc(a.id)}">${esc(a.company_name)}</option>`).join('');
    const y0=(()=>{const n=new Date();return n.getMonth()>3||(n.getMonth()===3&&n.getDate()>=6)?n.getFullYear():n.getFullYear()-1;})();
    h=`<div class="dh-report"><div class="dh-report-h">Who drove what</div><div class="dh-report-s">Everyone who had a car between two dates: leased cars and short hires, with the days that fall in the period.</div>
        <div class="dh-find"><div class="form-field"><label>From</label><input type="date" id="dhr-from" value="${t.slice(0,8)}01"></div><div class="form-field"><label>To</label><input type="date" id="dhr-to" value="${t}"></div>
        <div class="form-field" style="flex:1"><label>Client</label><select id="dhr-client">${copt}</select></div><button class="btn btn-recharge" onclick="dhReportCsv()">Download</button></div></div>
      <div class="dh-report"><div class="dh-report-h">P11D</div><div class="dh-report-s">Each driver and each leased car, with the dates it was available to them in the tax year, list price, CO2 and fuel.</div>
        <div class="dh-find"><div class="form-field"><label>Tax year</label><select id="dhr-year">${[0,1,2,3].map(i=>`<option value="${y0-i}"${i===1?' selected':''}>${y0-i}/${String(y0-i+1).slice(2)}</option>`).join('')}</select></div>
        <div class="form-field" style="flex:1"><label>Client</label><select id="dhr-p11d-client">${copt}</select></div><button class="btn btn-recharge" onclick="dhP11dCsv()">Download</button></div></div>`;
  }
  el.innerHTML=tabs+h;
}
// a new day for the same car needs no new search; a registration typed but not yet searched is searched, not wiped
function dhLookDate(v){dhL.date=v;const typed=dhReg(document.getElementById('dhl-reg')?.value);if(typed&&typed!==dhL.reg)dhLookCar();else if(dhL.rows)dhLookDraw();}
async function dhLookCar(){
  const reg=dhReg(document.getElementById('dhl-reg')?.value||dhL.reg);dhL.date=document.getElementById('dhl-date')?.value||dhL.date||dhToday();
  if(!reg){toast('Type the registration','error');return;}
  dhL.reg=reg;dhL.busy=true;dhLookDraw();
  try{dhL.rows=await sbReq(`covase_driver_history?reg=eq.${encodeURIComponent(reg)}&order=from_date.desc&limit=300`);}catch(e){dhL.rows=null;toast(dhErr(e),'error');}
  dhL.busy=false;dhLookDraw();
}
function dhLookNames(q){
  const el=document.getElementById('dhl-names');if(!el)return;q=String(q||'').trim().toLowerCase();
  if(q.length<2){el.innerHTML='';return;}
  const hits=(allContacts||[]).filter(c=>(dhFull(c)+' '+(c.preferred_name||'')).toLowerCase().includes(q)).slice(0,8);
  el.innerHTML=hits.map(c=>`<button class="dh-name" onclick="dhLookDriver('${esc(c.id)}')">${esc(dhFull(c))}<span>${esc(accName(c.account_id)||'')}</span></button>`).join('')||'<div class="empty-sub" style="padding:6px 0">No contact by that name.</div>';
}
async function dhLookDriver(id){
  const c=(allContacts||[]).find(x=>x.id===id);if(!c)return;
  dhL.tab='driver';dhL.contact=id;dhL.cname=dhFull(c);dhL.busy=true;dhLookDraw();
  try{
    // their own entries, and short hires where the booking only has their name typed
    const nm='"'+dhL.cname.replace(/["\\]/g,'')+'"';
    dhL.crows=await sbReq(`covase_driver_history?or=${encodeURIComponent(`(contact_id.eq.${id},and(contact_id.is.null,driver_name.ilike.${nm}))`)}&order=from_date.desc&limit=300`);
  }catch(e){dhL.crows=null;toast(dhErr(e),'error');}
  dhL.busy=false;dhLookDraw();
}

// ── a fine: the driver on the day it happened, not today's driver ──
let dhFineT=null,dhFineRows={},dhFineHit=null;
async function dhFineLine(){
  const el=document.getElementById('ff-onday');if(!el)return;
  const reg=dhReg(document.getElementById('ff-reg')?.value),day=String(document.getElementById('ff-when')?.value||'').slice(0,10);
  dhFineHit=null;
  if(!reg||!day||!(await dhProbe())){el.style.display='none';el.innerHTML='';return;}
  let rows=dhFineRows[reg];
  if(!rows){try{rows=await sbReq(`covase_driver_history?reg=eq.${encodeURIComponent(reg)}&order=from_date.desc&limit=300`);}catch(e){rows=[];}dhFineRows[reg]=rows;}
  if(dhReg(document.getElementById('ff-reg')?.value)!==reg)return;   // typed on since
  if(!rows.length){el.style.display='none';el.innerHTML='';return;}
  const hit=rows.filter(r=>dhCovers(r,day,'from_date','to_date')),cur=String(document.getElementById('ff-driver')?.value||'').trim().toLowerCase();
  let h='';
  if(hit.length===1&&hit[0].driver_name){
    const r=hit[0],same=cur&&cur===r.driver_name.toLowerCase();dhFineHit=r;
    h=`Driver on the day (${esc(fmtUK(day))}): <strong>${esc(r.driver_name)}</strong>${r.client_name?', '+esc(r.client_name):''} · ${r.kind==='hire'?'short hire'+(r.job_ref?' '+esc(r.job_ref):''):'leased car'}`
      +(same?' <span class="dh-ok">matches</span>':` <button type="button" class="btn btn-edit" onclick="dhFineUse()">Use this driver</button>`);
  }else if(hit.length===1)h=`On ${esc(fmtUK(day))} nobody had this car: ${esc(String(hit[0].no_driver_reason||'').toLowerCase())}.`;
  else if(hit.length)h=`${hit.length} entries cover ${esc(fmtUK(day))} for this car: ${hit.map(r=>esc(r.driver_name||'nobody')).join(' and ')}. Check which is right.`;
  else h=`Nobody is recorded with this car on ${esc(fmtUK(day))}.`;
  el.innerHTML=h;el.style.display='';
}
function dhFineUse(){
  const r=dhFineHit;if(!r)return;const d=document.getElementById('ff-driver'),c=document.getElementById('ff-client');
  if(d)d.value=r.driver_name;
  if(c&&r.account_id&&!c.value&&[...c.options].some(o=>o.value===r.account_id))c.value=r.account_id;
  dhFineLine();
}
function dhFineSoon(){clearTimeout(dhFineT);dhFineT=setTimeout(dhFineLine,400);}

// ── a claim: who had the car on the day of the incident, beside the driver FMG names ──
let dhClaimHit=null,dhClaimFor='';
// the day of the incident as the UK had it, whatever time the import stored with it
function dhClaimDay(v){
  if(!v)return '';const d=new Date(v);if(isNaN(d))return '';
  try{return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);}catch(e){return d.toISOString().slice(0,10);}
}
// the same person? surname the same, first names the same or a usual short form (Seb = Sebastian): the claims import's own rule
function dhNameParts(n){
  let s=String(n||'').toLowerCase().replace(/[’'.]/g,'').replace(/-/g,' ');
  if(s.includes(',')){const p=s.split(',');s=p.slice(1).join(' ')+' '+p[0];}      // "SURNAME, First"
  const t=s.replace(/\s+/g,' ').trim().split(' ').filter(Boolean);
  while(t.length>2&&['mr','mrs','ms','miss','mx','dr'].includes(t[0]))t.shift();
  return {f:t[0]||'',l:t.length>1?t[t.length-1]:''};
}
function dhSameName(a,b){
  const x=dhNameParts(a),y=dhNameParts(b);
  if(!x.f||!y.f||!x.l||x.l!==y.l)return false;
  return x.f===y.f||(typeof clmFirstNamesMatch==='function'&&clmFirstNamesMatch(x.f,y.f));
}
async function dhClaimLine(id){
  dhClaimFor=id;dhClaimHit=null;
  const box=()=>document.getElementById('clm-onday'),hide=()=>{const e=box();if(e){e.style.display='none';e.innerHTML='';}};
  const c=(typeof allClaims!=='undefined'?(allClaims||[]):[]).find(x=>x.id===id);
  const reg=dhReg(c&&c.vehicle_reg),day=dhClaimDay(c&&c.incident_date);
  if(!c||!reg||!day||!(await dhProbe()))return hide();
  let rows;try{rows=await sbReq(`covase_driver_history?reg=eq.${encodeURIComponent(reg)}&order=from_date.desc&limit=300`);}catch(e){rows=[];}
  const el=box();if(!el||dhClaimFor!==id)return;      // another claim was opened meanwhile
  if(!rows.length)return hide();                       // a car the system has no history for: say nothing
  const hit=rows.filter(r=>dhCovers(r,day,'from_date','to_date')),fmg=String(c.driver_name||'').trim();
  let h='',warn=false;
  if(hit.length===1&&hit[0].driver_name){
    const r=hit[0],same=!!fmg&&dhSameName(fmg,r.driver_name),linked=!!r.contact_id&&c.driver_contact_id===r.contact_id;
    h=`Driver on the day (${esc(fmtUK(day))}): <strong>${esc(r.driver_name)}</strong>${r.client_name?', '+esc(r.client_name):''} · ${r.kind==='hire'?'short hire'+(r.job_ref?' '+esc(r.job_ref):''):'leased car'}`;
    if(fmg&&!same){warn=true;h+=`<div class="dh-onday-note">FMG names <strong>${esc(fmg)}</strong> as the driver. Check who was driving.</div>`;}
    else{
      if(same)h+=' <span class="dh-ok">matches FMG</span>';
      else if(linked)h+=' <span class="dh-ok">linked to this claim</span>';
      if(r.contact_id&&!linked){
        // FMG's driver is this person (or FMG names nobody) and the claim is not linked to them yet: one press links it
        dhClaimHit={id,contact_id:r.contact_id};
        const other=c.driver_contact_id?dhFull((allContacts||[]).find(x=>x.id===c.driver_contact_id)):'';
        h+=(c.driver_contact_id?` <span class="dh-onday-sub">The claim is linked to ${other?esc(other):'another contact'}.</span>`:'')
          +` <button type="button" class="btn btn-edit" onclick="dhClaimUse()">Link this driver</button>`;
      }
    }
  }else if(hit.length===1)h=`On ${esc(fmtUK(day))} nobody had this car: ${esc(String(hit[0].no_driver_reason||'').toLowerCase())}.`+(fmg?` FMG names <strong>${esc(fmg)}</strong> as the driver.`:'');
  else if(hit.length)h=`${hit.length} entries cover ${esc(fmtUK(day))} for this car: ${hit.map(r=>esc(r.driver_name||'nobody')).join(' and ')}. Check which is right.`;
  else h=`Nobody is recorded with this car on ${esc(fmtUK(day))}.`;
  el.className='dh-onday clm'+(warn?' warn':'');el.innerHTML=h;el.style.display='';
}
async function dhClaimUse(){
  const hit=dhClaimHit;if(!hit)return;const c=(allClaims||[]).find(x=>x.id===hit.id);if(!c)return;
  dhClaimHit=null;
  try{
    await sbReq('covase_claims?id=eq.'+encodeURIComponent(hit.id),{method:'PATCH',body:{driver_contact_id:hit.contact_id,updated_at:new Date().toISOString()},prefer:'return=minimal'});
    c.driver_contact_id=hit.contact_id;toast('Driver linked to the claim','success');
    if(typeof updateClaimStats==='function')updateClaimStats();
    if(typeof renderClaimsView==='function')renderClaimsView();
    if(window._clmClaimId===hit.id&&document.getElementById('claim-modal')?.classList.contains('open'))openClaimDetail(hit.id);   // the Driver chip and this line, afresh
  }catch(e){toast('Could not link the driver: '+dhErr(e),'error');dhClaimLine(hit.id);}
}

// ── wiring ──
(function(){
  if(typeof openFineModal==='function'){const o=openFineModal;openFineModal=function(id){const r=o.apply(this,arguments);dhFineRows={};dhFineLine();return r;};}
  ['ff-reg','ff-when','ff-driver'].forEach(id=>{const el=document.getElementById(id);if(el){el.addEventListener('input',dhFineSoon);el.addEventListener('change',dhFineSoon);}});
  if(typeof loadVehicles==='function'){const o=loadVehicles;loadVehicles=async function(){const r=await o.apply(this,arguments);dhCatchUp();return r;};}
  if(typeof loadFleet==='function'){const o=loadFleet;loadFleet=async function(){const r=await o.apply(this,arguments);dhCatchUp();return r;};if(window.EXTRA_VIEW_LOADERS&&window.EXTRA_VIEW_LOADERS.fleet)window.EXTRA_VIEW_LOADERS.fleet=loadFleet;}
  // once a car has a history, its driver is changed there (with a date), not typed over on the vehicle form
  if(typeof openEditVehicle==='function'){const o=openEditVehicle;openEditVehicle=function(id){const r=o.apply(this,arguments);dhLockDriver(id);return r;};}
  if(typeof openNewVehicle==='function'){const o=openNewVehicle;openNewVehicle=function(){const r=o.apply(this,arguments);dhLockDriver(null);return r;};}
})();
async function dhLockDriver(id){
  const sel=document.getElementById('vf-driver');if(!sel)return;
  let note=document.getElementById('vf-driver-note');
  sel.disabled=false;if(note)note.style.display='none';
  if(!id||!(await dhProbe()))return;
  let has=false;try{has=(await sbReq(`covase_assignments?vehicle_id=eq.${encodeURIComponent(id)}&removed_at=is.null&select=id&limit=1`)).length>0;}catch(e){}
  if(!has||typeof editVehicleId==='undefined'||editVehicleId!==id)return;
  sel.disabled=true;
  if(!note){note=document.createElement('div');note.id='vf-driver-note';note.className='dh-hint';note.style.marginTop='4px';sel.parentNode.appendChild(note);}
  note.textContent='This car has a driver history. Change the driver there, on the vehicle’s record.';note.style.display='';
}
