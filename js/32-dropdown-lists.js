// ═══════════════════════════════════════════════════════════════════
// 32 — Dropdown lists (Simon, 10 Dec 2026)
// Settings → Set-up lists → Dropdown lists. Admins add their own items to
// the plain pick-lists on the forms, hide ones they don't use and put them
// in order. Nothing is ever renamed or deleted from a record: a record that
// holds an item since hidden still shows it when opened.
//
// Shared in covase_config 'dropdown_lists':
//   { <list key>: { added:[{v,l}], hidden:[v], order:[v] } }
// Only the differences from the built-in list are stored. Admin-only on
// screen and in the database (phase-dropdown-lists.sql).
//
// Three ways a list reaches its dropdowns:
//   ids   — <select>s in the page; the built-in items are read from them
//   arr   — a const array another file renders from; changed in place
//   items — built-in items kept here; the form calls ddList(key)
// Workflow stages, statuses and anything the database polices are NOT here
// on purpose.
// ═══════════════════════════════════════════════════════════════════

const DD_KEY='dropdown_lists';
const DD_MAX=40;
const ddQuoteArr=f=>()=>{for(const g of QUOTE_FIELDS){const x=g[1].find(r=>r[0]===f);if(x)return x[3];}return null;};
const ddDays=s=>/\d/.test(s)?'':'Payment terms need a number of days, e.g. 21 days.';
const ddTime=s=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?'':'Type the time as HH:MM, e.g. 07:30.';

const DD_LISTS=[
  {key:'hire_category',group:'Bookings',label:'Vehicle category',where:'Booking form and Replace vehicle',ids:['hf-category','rv-category']},
  {key:'hire_fuel',group:'Bookings',label:'Fuel',where:'Booking form and Replace vehicle',ids:['hf-fuel','rv-fuel']},
  {key:'hire_start_time',group:'Bookings',label:'Preferred delivery time',where:'Booking form',ids:['hf-start-time'],check:ddTime},
  {key:'hire_supplier',group:'Bookings',label:'Hire supplier',where:'Booking form',ids:['hf-supplier'],
    hint:'To email a booking request to a new supplier, it also needs a Supplier account in the CRM with a booking email, and a company name that contains this wording.'},
  {key:'hire_supp',group:'Bookings',label:'Extra charge types',where:'Supplementary charges on a booking',arr:()=>SUPP_TYPES,locked:['Fuel','Delivery','Collection','Delivery/Collection','Other']},
  {key:'mv_supp',group:'Movements',label:'Extra charge types',where:'Supplementary charges on a movement',arr:()=>MV_SUPP_TYPES,locked:['Ferry','Other']},
  {key:'account_manager',group:'Accounts',label:'Account manager',where:'Account form',ids:['acf-manager']},
  {key:'payment_terms',group:'Accounts',label:'Payment terms',where:'Account form and invoices',ids:['acf-terms'],arr:()=>BILL_TERMS,check:ddDays,locked:['30 days'],
    hint:'An invoice\'s due date is worked out from the number in the wording.'},
  {key:'contact_type',group:'Contacts',label:'Contact type',where:'Contact form',ids:['ctf-type'],lower:true,locked:['driver','fleet manager']},
  {key:'contact_status',group:'Contacts',label:'Employee status',where:'Contact form',ids:['ctf-status'],lower:true,locked:['employed','leaver','unknown']},
  {key:'contact_addr_type',group:'Contacts',label:'Address type',where:'Contact form',ids:['ctf-addr-type'],lower:true,locked:['home']},
  {key:'vehicle_source',group:'Vehicles',label:'Source',where:'Vehicle form',ids:['vf-source']},
  {key:'vehicle_type',group:'Vehicles',label:'Vehicle type',where:'Vehicle form',ids:['vf-vtype']},
  {key:'vehicle_body',group:'Vehicles',label:'Body style',where:'Vehicle form',ids:['vf-body']},
  {key:'vehicle_fuel',group:'Vehicles',label:'Fuel',where:'Vehicle form',ids:['vf-fuel'],locked:['Electric']},
  {key:'vehicle_trans',group:'Vehicles',label:'Gearbox',where:'Vehicle form',ids:['vf-trans']},
  {key:'vehicle_funding',group:'Vehicles',label:'Funding method',where:'Vehicle form',ids:['vf-fundmethod'],locked:['Contract Hire']},
  {key:'vehicle_contract',group:'Vehicles',label:'Contract type',where:'Vehicle form',ids:['vf-conttype'],locked:['Full Maintenance','Non Maintenance']},
  {key:'order_source',group:'Orders and quotes',label:'Order source',where:'Order form',ids:['of-source']},
  {key:'order_decision',group:'Orders and quotes',label:'Decision timeframe',where:'Order form',ids:['of-decision']},
  {key:'charge_types',group:'Invoices',label:'Charge types',where:'Invoice window, and the POs kept on an account',arr:()=>BILL_CHARGE_TYPES,locked:['Management fees','Set-up fee','Licence checks','Short hire','Vehicle movement','Sundry item'],
    hint:'Management fees and Set-up fee fill the invoice in from a few boxes. A charge type you add here is a label: it can have its own PO on an account, and shows in the invoice list.'},
  {key:'order_lost',group:'Orders and quotes',label:'Reasons an order was lost',where:'Moving an order to Lost',arr:()=>LOST_REASONS,locked:['Price','Other']},
  {key:'quote_fuel',group:'Orders and quotes',label:'Quote: fuel',where:'Quote editor',arr:ddQuoteArr('fuel_type'),locked:['Electric']},
  {key:'quote_trans',group:'Orders and quotes',label:'Quote: gearbox',where:'Quote editor',arr:ddQuoteArr('transmission')},
  {key:'quote_funding',group:'Orders and quotes',label:'Quote: funding method',where:'Quote editor',arr:ddQuoteArr('funding_method'),locked:['Contract Hire']},
  {key:'quote_contract',group:'Orders and quotes',label:'Quote: contract type',where:'Quote editor',arr:ddQuoteArr('contract_type'),locked:['Full Maintenance','Non Maintenance']},
  {key:'handover_reason',group:'Fleet',label:'Why a vehicle changed hands',where:'Driver history on a vehicle',arr:()=>DH_REASONS,locked:['Driver swap','Temporary cover']},
  {key:'nobody_reason',group:'Fleet',label:'Why nobody has a vehicle',where:'Driver history on a vehicle',arr:()=>DH_NOBODY,locked:['Pool car']},
  {key:'history_end',group:'Fleet',label:'Why a vehicle went back',where:'Driver history on a vehicle',arr:()=>DH_END,locked:['Vehicle returned']}
];
const DD_BY_KEY={};DD_LISTS.forEach(d=>{DD_BY_KEY[d.key]=d;});

let ddCfg={};        // saved differences, as in covase_config
let ddDraft=null;    // copy being edited in the window
let ddPick=DD_LISTS[0].key;
let ddDirty=false;

// ── built-in items, read once before anything is changed ──
function ddInitBuiltins(){
  DD_LISTS.forEach(d=>{
    if(d.builtin)return;
    let b=null;
    if(d.ids){const el=d.ids.map(id=>document.getElementById(id)).find(Boolean);
      if(el)b=[...el.options].filter(o=>o.value!=='').map(o=>({v:o.value,l:o.textContent.trim()}));}
    if(!b&&d.arr){let a=null;try{a=d.arr();}catch(e){}if(a)b=a.map(x=>({v:String(x),l:String(x)}));}
    if(!b&&d.items)b=d.items.map(x=>({v:x,l:x}));
    d.builtin=b||[];
    (d.ids||[]).forEach(id=>{const el=document.getElementById(id);if(el)el.dataset.dd=d.key;});
  });
}

// Every item of a list in display order: built-in then added, re-ordered by any saved order.
function ddItems(key,cfg){
  const d=DD_BY_KEY[key];if(!d)return[];
  const c=(cfg||ddCfg)[key]||{};
  const hidden=new Set(c.hidden||[]),locked=new Set(d.locked||[]);
  const seen=new Set();const all=[];
  d.builtin.forEach(b=>{if(seen.has(b.v))return;seen.add(b.v);all.push({v:b.v,l:b.l,builtin:true});});
  (c.added||[]).forEach(a=>{if(!a||a.v==null||seen.has(String(a.v)))return;seen.add(String(a.v));all.push({v:String(a.v),l:String(a.l||a.v),builtin:false});});
  if(Array.isArray(c.order)&&c.order.length){
    const pos=new Map(c.order.map((v,i)=>[String(v),i]));
    all.forEach((it,i)=>{it._i=i;});
    all.sort((a,b)=>{const pa=pos.has(a.v)?pos.get(a.v):1e6+a._i,pb=pos.has(b.v)?pos.get(b.v):1e6+b._i;return pa-pb;});
  }
  all.forEach(it=>{delete it._i;it.locked=locked.has(it.v);it.hidden=!it.locked&&hidden.has(it.v);});
  return all;
}
function ddLabel(key,v){const it=ddItems(key).find(x=>x.v===String(v));return it?it.l:String(v);}

// For forms built on the fly: the list as lsOptions() wants it.
function ddList(key){
  const d=DD_BY_KEY[key];if(!d)return[];
  if(!d.builtin)ddInitBuiltins();
  return ddItems(key).filter(i=>!i.hidden).map(i=>i.v===i.l?i.v:[i.v,i.l]);
}
// A plain list plus the value a record already holds, so a hidden item still shows.
function ddWith(list,cur){return cur&&!list.includes(cur)?list.concat([cur]):list;}

// ── a dropdown never blanks a value it has no option for ──
// Any <select data-dd="…"> set to a value that is not in its list gets that
// value as a one-off option, so opening and saving an old record keeps it.
(function(){
  const desc=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value');
  if(!desc||!desc.set||HTMLSelectElement.prototype._ddPatched)return;
  Object.defineProperty(HTMLSelectElement.prototype,'value',{configurable:true,enumerable:desc.enumerable,
    get(){return desc.get.call(this);},
    set(v){
      const key=this.dataset&&this.dataset.dd;
      if(key){
        v=v==null?'':String(v);
        this.querySelectorAll('option[data-dd-temp]').forEach(o=>{if(o.value!==v)o.remove();});
        if(v!==''&&![...this.options].some(o=>o.value===v)){const o=new Option(ddLabel(key,v),v);o.dataset.ddTemp='1';this.add(o);}
      }
      desc.set.call(this,v);
    }});
  HTMLSelectElement.prototype._ddPatched=true;
})();

// ── push the saved lists into the dropdowns ──
function ddApply(){
  ddInitBuiltins();
  DD_LISTS.forEach(d=>{
    const act=ddItems(d.key).filter(i=>!i.hidden);
    if(!act.length)return; // never leave a dropdown empty
    (d.ids||[]).forEach(id=>{
      const el=document.getElementById(id);if(!el)return;
      const cur=el.value;
      [...el.options].forEach(o=>{if(o.value!=='')o.remove();});
      act.forEach(i=>el.add(new Option(i.l,i.v)));
      el.value=cur;
    });
    if(d.arr){let a=null;try{a=d.arr();}catch(e){}
      if(a){a.length=0;act.forEach(i=>a.push(i.v));}}
  });
}
function ddClean(cfg){
  const out={};
  Object.keys(cfg||{}).forEach(k=>{
    if(!DD_BY_KEY[k])return;const c=cfg[k]||{},o={};
    if(Array.isArray(c.added)&&c.added.length)o.added=c.added.filter(a=>a&&a.v!=null&&String(a.v).trim()!=='').map(a=>({v:String(a.v),l:String(a.l||a.v)}));
    if(Array.isArray(c.hidden)&&c.hidden.length)o.hidden=c.hidden.map(String);
    if(Array.isArray(c.order)&&c.order.length)o.order=c.order.map(String);
    if(o.added&&!o.added.length)delete o.added;
    if(Object.keys(o).length)out[k]=o;
  });
  return out;
}
async function loadDropdownLists(){
  try{const r=await sbReq('covase_config?key=eq.'+DD_KEY+'&select=value');
    ddCfg=ddClean(r&&r[0]&&r[0].value||{});}catch(e){return;}
  ddApply();
}

// ── the window (admins only) ──
function ddIsAdmin(){return !!(window.covaseMe&&window.covaseMe.role==='admin');}
lsInjectModal('dropdown-lists-modal',`
  <div class="modal-header"><div class="modal-title">Dropdown lists</div><button class="modal-close" onclick="closeDropdownLists()">✕</button></div>
  <div class="modal-body">
    <div style="font-size:12px;color:var(--n500);margin-bottom:10px">Add your own items to the pick-lists on the forms, hide ones you don't use and put them in the order you want. Hiding only takes an item off the list for new entries: records that already use it keep it.</div>
    <div class="form-row"><div class="form-field"><label>List</label><select id="dd-pick" onchange="ddPickList(this.value)"></select></div></div>
    <div id="dd-body"></div>
  </div>
  <div class="modal-footer"><button class="btn-secondary-modal" onclick="closeDropdownLists()">Cancel</button><button class="btn-primary-modal" id="dd-save" onclick="saveDropdownLists()">Save lists</button></div>`,true);

async function openDropdownLists(){
  if(!ddIsAdmin()){toast('Only admins can change the dropdown lists','error');return;}
  await loadDropdownLists();
  ddDraft=JSON.parse(JSON.stringify(ddCfg));ddDirty=false;
  const groups=[];DD_LISTS.forEach(d=>{if(!groups.includes(d.group))groups.push(d.group);});
  document.getElementById('dd-pick').innerHTML=groups.map(g=>`<optgroup label="${esc(g)}">${DD_LISTS.filter(d=>d.group===g).map(d=>`<option value="${d.key}"${d.key===ddPick?' selected':''}>${esc(d.label)}</option>`).join('')}</optgroup>`).join('');
  ddRender();
  document.getElementById('dropdown-lists-modal').classList.add('open');
}
function closeDropdownLists(){ddDraft=null;ddDirty=false;document.getElementById('dropdown-lists-modal').classList.remove('open');}
function ddPickList(k){if(DD_BY_KEY[k]){ddPick=k;ddRender();}}
function ddC(){if(!ddDraft[ddPick])ddDraft[ddPick]={};return ddDraft[ddPick];}
function ddRender(){
  const d=DD_BY_KEY[ddPick],items=ddItems(ddPick,ddDraft),el=document.getElementById('dd-body');if(!el)return;
  const changed=!!(ddDraft[ddPick]&&Object.keys(ddClean({[ddPick]:ddDraft[ddPick]})).length);
  const row=(it,i)=>{
    const note=it.locked?'<span class="dd-note" title="Other parts of Covase Tools rely on this item, so it stays on the list">Always on the list</span>':it.hidden?'<span class="dd-note">Hidden</span>':!it.builtin?'<span class="dd-note dd-yours">Added by you</span>':'';
    const act=it.locked?'':it.builtin?`<button type="button" class="btn btn-edit" onclick="ddToggle(${i})">${it.hidden?'Show':'Hide'}</button>`:`<button type="button" class="btn btn-edit" onclick="ddToggle(${i})">${it.hidden?'Show':'Hide'}</button> <button type="button" class="btn btn-edit" onclick="ddRemove(${i})">Remove</button>`;
    return `<tr class="${it.hidden?'dd-off':''}"><td class="dd-mv"><button type="button" class="btn btn-edit" title="Move up" aria-label="Move ${esc(it.l)} up" onclick="ddMove(${i},-1)"${i===0?' disabled':''}>▲</button><button type="button" class="btn btn-edit" title="Move down" aria-label="Move ${esc(it.l)} down" onclick="ddMove(${i},1)"${i===items.length-1?' disabled':''}>▼</button></td><td class="dd-name">${esc(it.l)} ${note}</td><td class="dd-act">${act}</td></tr>`;};
  el.innerHTML=`
    <div style="font-size:12px;color:var(--n500);margin-bottom:6px">Used on: ${esc(d.where)}.${d.hint?' '+esc(d.hint):''}</div>
    <form class="dd-add" onsubmit="ddAdd();return false"><input id="dd-new" maxlength="${DD_MAX}" placeholder="New item" autocomplete="off"><button type="submit" class="btn btn-edit">+ Add</button></form>
    <div id="dd-msg" class="dd-msg"></div>
    <table class="ls-table dd-table">${items.map(row).join('')}</table>
    ${changed?'<button type="button" class="btn btn-edit" style="margin-top:10px" onclick="ddReset()">↺ Put this list back to standard</button>':''}`;
}
function ddMsg(t){const m=document.getElementById('dd-msg');if(m)m.textContent=t||'';}
function ddAdd(){
  const d=DD_BY_KEY[ddPick],inp=document.getElementById('dd-new');
  const l=String(inp.value||'').replace(/\s+/g,' ').trim();
  if(!l){ddMsg('Type the new item first.');return;}
  if(l.length>DD_MAX){ddMsg('Keep it to '+DD_MAX+' characters or fewer.');return;}
  if(d.check){const bad=d.check(l);if(bad){ddMsg(bad);return;}}
  const v=d.lower?l.toLowerCase():l,c=ddC();
  const hit=ddItems(ddPick,ddDraft).find(i=>i.v.toLowerCase()===v.toLowerCase()||i.l.toLowerCase()===l.toLowerCase());
  if(hit){
    if(hit.hidden){c.hidden=(c.hidden||[]).filter(x=>x!==hit.v);ddDirty=true;ddRender();ddMsg('"'+hit.l+'" was hidden, so it has been put back on the list.');}
    else ddMsg('"'+hit.l+'" is already on this list.');
    return;}
  c.added=(c.added||[]).concat([{v,l}]);
  if(Array.isArray(c.order)&&c.order.length)c.order=c.order.concat([v]);
  ddDirty=true;ddRender();
  const n=document.getElementById('dd-new');if(n)n.focus();
}
function ddToggle(i){
  const items=ddItems(ddPick,ddDraft),it=items[i];if(!it||it.locked)return;const c=ddC();
  if(it.hidden)c.hidden=(c.hidden||[]).filter(x=>x!==it.v);
  else{
    if(items.filter(x=>!x.hidden).length<=1){ddMsg('A list needs at least one item.');return;}
    c.hidden=(c.hidden||[]).concat([it.v]);}
  ddDirty=true;ddRender();
}
function ddRemove(i){
  const items=ddItems(ddPick,ddDraft),it=items[i];if(!it||it.builtin)return;const c=ddC();
  if(!it.hidden&&items.filter(x=>!x.hidden).length<=1){ddMsg('A list needs at least one item.');return;}
  c.added=(c.added||[]).filter(a=>String(a.v)!==it.v);
  c.hidden=(c.hidden||[]).filter(x=>x!==it.v);
  if(c.order)c.order=c.order.filter(x=>x!==it.v);
  ddDirty=true;ddRender();
  ddMsg('"'+it.l+'" taken off. Records that already use it keep it.');
}
function ddMove(i,dir){
  const items=ddItems(ddPick,ddDraft),j=i+dir;if(j<0||j>=items.length)return;
  const order=items.map(x=>x.v);const t=order[i];order[i]=order[j];order[j]=t;
  ddC().order=order;ddDirty=true;ddRender();
}
function ddReset(){delete ddDraft[ddPick];ddDirty=true;ddRender();ddMsg('Back to the standard list. Press Save lists to keep that.');}
async function saveDropdownLists(){
  if(!ddIsAdmin()){toast('Only admins can change the dropdown lists','error');return;}
  // an order that matches the natural one is not worth storing
  Object.keys(ddDraft).forEach(k=>{const c=ddDraft[k];if(!c||!c.order)return;
    const nat=ddItems(k,{[k]:{added:c.added,hidden:c.hidden}}).map(x=>x.v);
    if(nat.length===c.order.length&&nat.every((v,i)=>v===c.order[i]))delete c.order;});
  const value=ddClean(ddDraft),btn=document.getElementById('dd-save');
  if(btn)btn.disabled=true;
  try{
    await sbReq('covase_config',{method:'POST',body:{key:DD_KEY,value,updated_at:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
    ddCfg=value;ddApply();toast('Dropdown lists saved','success');closeDropdownLists();
  }catch(e){toast('Save failed: '+e.message,'error');}
  if(btn)btn.disabled=false;
}

// ── start-up + keep in step when someone else saves ──
ddInitBuiltins();
loadDropdownLists();
{const prevCfg=RT_TABLES.covase_config;RT_TABLES.covase_config=()=>{if(prevCfg)prevCfg();if(!ddDraft)loadDropdownLists();};}
