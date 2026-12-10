// ─── COMMAND CENTRE (Simon, 9 Dec 2026) ───
// One screen for the whole business: headline numbers, the week ahead, what
// needs someone, what has just come in, where every pipeline stands, who has
// vehicles out, and the money waiting. Read-only — every tile, row and stage
// opens the record or screen behind it. No SQL and nothing stored: it reads the
// same lists the other screens already hold (hires, movements, fines, claims,
// replies, invoices, WhatsApp) plus one light query for open onboarding cases.
// Each part only appears for people who can open the screen behind it.
// Uses the client colours and calendar chips from 22-calendar.js.
let cmdOnb=null,cmdOnbAt=0,cmdShowAllNeeds=false;
const CMD_DAY=86400000;
function cmdCan(k){return typeof covaseCanSee!=='function'||covaseCanSee(k);}
function cmdGo(view){window._sbCurrentView=view;showView(view,document.querySelector('.sb-item[data-view="'+view+'"]'));}
function cmdNum(v){const n=parseFloat(v);return isNaN(n)?0:n;}
function cmdMoney(v){return '£'+Math.round(v||0).toLocaleString('en-GB');}
function cmdPlural(n,one,many){return n+' '+(n===1?one:(many||one+'s'));}
function cmdAgo(ts){
  const t=new Date(ts).getTime();if(!ts||isNaN(t))return '';
  const m=Math.round((Date.now()-t)/60000);
  if(m<1)return 'just now';if(m<60)return m+' min ago';
  const h=Math.round(m/60);if(h<24)return h+(h===1?' hr ago':' hrs ago');
  const d=Math.round(h/24);if(d===1)return 'yesterday';if(d<7)return d+' days ago';
  return new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
}
function cmdDayWord(key){
  const diff=Math.round((calDate(key)-calDate(calToday()))/CMD_DAY);
  if(diff===0)return 'today';if(diff===1)return 'tomorrow';if(diff===-1)return 'yesterday';
  if(diff>1&&diff<7)return 'on '+calDate(key).toLocaleDateString('en-GB',{weekday:'long'});
  return 'on '+fmtUK(key);
}

lsInjectView('view-command-centre',`
  <div class="topbar">
    <h1>Command centre</h1>
    <span class="cmd-updated" id="cmd-updated"></span>
    <button class="topbar-btn" onclick="cmdRefresh()">↻ Refresh</button>
  </div>
  <div class="content cmd" id="cmd-body"><div class="loading">Loading…</div></div>`);

async function loadCommandCentre(){
  const el=document.getElementById('cmd-body');if(!el||needsSetup(el))return;
  renderCommandCentre();
  cmdLoadExtras();
}
// Open onboarding cases — the only thing not already in memory.
async function cmdLoadExtras(force){
  if(!cmdCan('onboarding'))return;
  if(!force&&cmdOnb&&Date.now()-cmdOnbAt<60000)return;
  try{
    cmdOnb=await sbReq('covase_onboarding_cases?status=eq.open&select=id,case_ref,first_name,last_name,preferred_name,client_name,account_id,start_date,created_at,source&order=created_at.desc&limit=200');
    cmdOnbAt=Date.now();
    if(typeof currentViewId!=='undefined'&&currentViewId==='command-centre')renderCommandCentre();
  }catch(e){cmdOnb=cmdOnb||[];}
}
function cmdRefresh(){
  hiresLoaded=false;
  [loadHires,loadMovements,loadFines,loadClaims,loadSupplierReplies,()=>loadSupplierInvoices(),loadAccounts].forEach(fn=>{try{fn();}catch(e){}});
  cmdLoadExtras(true);
  toast('Refreshing…','success');
}

// ── The numbers behind the screen ──
function cmdData(){
  ccReset();
  const today=calToday(),t0=calDate(today);
  const key=n=>calKey(new Date(t0.getFullYear(),t0.getMonth(),t0.getDate()+n));
  const wkEnd=key(6);
  const canH=cmdCan('hires-pipeline'),canM=cmdCan('movements');
  const hires=canH?(allHires||[]).filter(h=>h.hire_status!=='cancelled'):[];
  const moves=canM?(typeof allMovements!=='undefined'?(allMovements||[]):[]).filter(m=>m.movement_status!=='cancelled'):[];
  const events=calEvents();
  const week=events.filter(e=>e.date>=today&&e.date<=wkEnd);
  const onHire=hires.filter(h=>h.hire_status==='active');
  // vehicles out per day, last 30 days (today last)
  const trend=[];for(let i=29;i>=0;i--){const k=key(-i);trend.push({k:k,n:canH?calOnHire(k).length:0});}
  const fines=cmdCan('fines')&&typeof allFines!=='undefined'?(allFines||[]):[];
  const claims=cmdCan('claims')&&typeof allClaims!=='undefined'?(allClaims||[]):[];
  const openClaims=claims.filter(c=>{try{return claimOpen(c);}catch(e){return false;}});
  const flagged=openClaims.filter(c=>{try{return claimAlerts(c).some(a=>a.cls!=='info');}catch(e){return false;}});
  const replies=cmdCan('supplier-replies')&&typeof allSupplierReplies!=='undefined'?(allSupplierReplies||[]):[];
  const wa=cmdCan('whatsapp')&&typeof waAwaitingCount==='function'?waAwaitingCount():0;
  const invoices=cmdCan('received')&&typeof allInvoices!=='undefined'?allInvoices.filter(i=>i.status==='pending'||i.status==='flagged'):[];
  const ready=cmdCan('hires-recharge')&&typeof billReadyCounts==='function'?billReadyCounts():null;
  const owed=cmdCan('outgoing')&&typeof allSalesInvoices!=='undefined'?allSalesInvoices.filter(i=>(i.status==='issued'||i.status==='sent')&&i.kind!=='credit'):[];
  return {today,key,wkEnd,canH,canM,hires,moves,events,week,onHire,trend,fines,claims,openClaims,flagged,replies,wa,invoices,ready,owed,onb:cmdCan('onboarding')?(cmdOnb||[]):[]};
}

// ── Hero ──
function cmdOrbit(){
  let cols=['#03d3c6','#ffffff','#a7eb52'];
  try{const s=JSON.parse(localStorage.getItem('covase_orbis_colours')||'null');const b=s&&(s.body||s);if(Array.isArray(b)&&b.length===3&&b.every(ccValid))cols=b;}catch(e){}
  return '<svg class="cmd-orbit" viewBox="0 0 400 400" aria-hidden="true">'
    +'<circle cx="200" cy="200" r="188" class="ring"/><circle cx="200" cy="200" r="132" class="ring"/><circle cx="200" cy="200" r="78" class="ring"/>'
    +'<g class="o1"><circle cx="200" cy="12" r="7" fill="'+cols[0]+'"/><path d="M200 12A188 188 0 0 0 67 67" stroke="'+cols[0]+'" class="trail"/></g>'
    +'<g class="o2"><circle cx="332" cy="200" r="5.5" fill="'+cols[1]+'"/><path d="M332 200A132 132 0 0 0 293 107" stroke="'+cols[1]+'" class="trail"/></g>'
    +'<g class="o3"><circle cx="200" cy="278" r="4.5" fill="'+cols[2]+'"/><path d="M200 278A78 78 0 0 0 255 255" stroke="'+cols[2]+'" class="trail"/></g>'
    +'</svg>';
}
function cmdHeroWaiting(){
  const me=window.covaseMe,name=me?String(me.full_name||'').trim().split(/\s+/)[0]:'';
  const hr=new Date().getHours(),greet=hr<12?'Good morning':(hr<18?'Good afternoon':'Good evening');
  return '<section class="cmd-hero cmd-hero-wait">'+cmdOrbit()+'<div class="cmd-hero-in"><div class="cmd-date">'+esc(new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))+'</div>'
    +'<h2 class="cmd-greet">'+greet+(name?', '+esc(name):'')+'</h2><p class="cmd-sum">Gathering today\u2019s picture…</p></div></section>';
}
function cmdHero(d,needs){
  const me=window.covaseMe,name=me?String(me.full_name||'').trim().split(/\s+/)[0]:'';
  const hr=new Date().getHours(),greet=hr<12?'Good morning':(hr<18?'Good afternoon':'Good evening');
  const out=d.week.filter(e=>e.kind==='out').length,back=d.week.filter(e=>e.kind==='back').length,mv=d.week.filter(e=>e.kind==='move').length;
  const bits=[];
  if(d.canH)bits.push('<b>'+d.onHire.length+'</b> '+(d.onHire.length===1?'vehicle':'vehicles')+' out on hire');
  const wk=[];
  if(d.canH){wk.push('<b>'+out+'</b> '+(out===1?'delivery':'deliveries'));wk.push('<b>'+back+'</b> '+(back===1?'collection':'collections'));}
  if(d.canM)wk.push('<b>'+mv+'</b> '+(mv===1?'movement':'movements'));
  if(wk.length)bits.push(wk.join(wk.length>2?', ':' and ').replace(/, ([^,]*)$/,' and $1')+' in the next 7 days');
  const urgent=needs.filter(n=>n.sev===0).length;
  const tail=needs.length?'<b>'+needs.length+'</b> '+(needs.length===1?'thing needs':'things need')+' someone'+(urgent?' — <b class="hot">'+urgent+' urgent</b>':''):'Nothing is waiting on anyone';
  const acts=[];
  if(d.canH)acts.push('<button type="button" class="cmd-act primary" onclick="openNewHire()">+ New hire</button>');
  if(d.canM)acts.push('<button type="button" class="cmd-act" onclick="openNewMovement()">+ New movement</button>');
  if(cmdCan('calendar'))acts.push('<button type="button" class="cmd-act" onclick="cmdGo(\'calendar\')">'+ico('calendar')+' Open calendar</button>');
  return '<section class="cmd-hero">'+cmdOrbit()
    +'<div class="cmd-hero-in"><div class="cmd-date">'+esc(new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))+'</div>'
    +'<h2 class="cmd-greet">'+greet+(name?', '+esc(name):'')+'</h2>'
    +'<p class="cmd-sum">'+bits.join(' · ')+(bits.length?'. ':'')+tail+'.</p>'
    +'<div class="cmd-acts">'+acts.join('')+'</div></div></section>';
}

// ── Headline tiles ──
function cmdSpark(trend){
  const W=132,H=34,max=Math.max(1,...trend.map(p=>p.n)),min=Math.min(...trend.map(p=>p.n));
  const lo=Math.max(0,min-Math.max(1,(max-min)*.35)),span=Math.max(1,max-lo);
  const x=i=>(i/(trend.length-1))*(W-4),y=n=>H-3-((n-lo)/span)*(H-8);
  const pts=trend.map((p,i)=>x(i).toFixed(1)+' '+y(p.n).toFixed(1));
  const last=trend.length-1,step=(W-4)/(trend.length-1);
  return '<span class="cmd-spark-w"><svg class="cmd-spark" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" role="img" aria-label="Vehicles on hire each day, last 30 days">'
    +'<defs><linearGradient id="cmd-sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#03d3c6" stop-opacity=".28"/><stop offset="1" stop-color="#03d3c6" stop-opacity="0"/></linearGradient></defs>'
    +'<path d="M'+pts.join('L')+'L'+x(last).toFixed(1)+' '+H+'L'+x(0).toFixed(1)+' '+H+'Z" fill="url(#cmd-sg)"/>'
    +'<path d="M'+pts.join('L')+'" fill="none" stroke="#03b8ad" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>'
    +trend.map((p,i)=>'<rect x="'+(x(i)-step/2).toFixed(1)+'" y="0" width="'+step.toFixed(1)+'" height="'+H+'" fill="transparent" data-tip="'+esc(calDate(p.k).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})+'\n'+p.n+' on hire')+'"/>').join('')
    +'</svg><i class="cmd-spark-dot" style="top:'+(y(trend[last].n)/H*100).toFixed(1)+'%"></i></span>';
}
function cmdWeekBars(d){
  const days=[];for(let i=0;i<7;i++){const k=d.key(i);days.push({k:k,n:d.week.filter(e=>e.date===k).length});}
  const max=Math.max(1,...days.map(x=>x.n));
  return '<div class="cmd-wbars" role="img" aria-label="Jobs per day, next 7 days">'+days.map((x,i)=>'<span class="cmd-wbar'+(i===0?' now':'')+'" data-tip="'+esc(calDate(x.k).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short'})+'\n'+cmdPlural(x.n,'job'))+'"><i style="height:'+(x.n?Math.max(5,Math.round(x.n/max*26)):2)+'px"></i><b>'+'SMTWTFS'[calDate(x.k).getDay()]+'</b></span>').join('')+'</div>';
}
function cmdTile(o){
  return '<button type="button" class="cmd-tile'+(o.alert?' alert':'')+'" onclick="'+o.go+'"><span class="cmd-tile-top"><span class="cmd-tile-ic">'+ico(o.icon)+'</span><span class="cmd-tile-label">'+esc(o.label)+'</span></span>'
    +'<span class="cmd-tile-mid"><span class="cmd-tile-val">'+o.val+'</span>'+(o.viz||'')+'</span><span class="cmd-tile-sub">'+esc(o.sub||'')+'</span></button>';
}
function cmdTiles(d){
  const t=[];
  if(d.canH){
    const clients=new Set(d.onHire.map(h=>ccClient(h).key)).size;
    const ago=d.trend[0].n,now=d.trend[d.trend.length-1].n,diff=now-ago;
    t.push(cmdTile({icon:'hires-pipeline',label:'On hire now',val:String(d.onHire.length),viz:cmdSpark(d.trend),sub:cmdPlural(clients,'client')+' · '+(diff===0?'level with':(Math.abs(diff)+(diff>0?' up on':' down on')))+' 30 days ago',go:"cmdGo('hires-pipeline')"}));
  }
  if(d.canH||d.canM){
    const out=d.week.filter(e=>e.kind==='out').length,back=d.week.filter(e=>e.kind==='back').length,mv=d.week.filter(e=>e.kind==='move').length;
    t.push(cmdTile({icon:'calendar',label:'Next 7 days',val:String(d.week.length),viz:cmdWeekBars(d),sub:[d.canH?out+' out · '+back+' back':'',d.canM?cmdPlural(mv,'movement'):''].filter(Boolean).join(' · '),go:cmdCan('calendar')?"cmdGo('calendar')":"cmdGo('hires-pipeline')"}));
  }
  if(d.canM){
    const open=d.moves.filter(m=>['quoted','booked','in_progress'].includes(m.movement_status));
    const next=open.map(m=>calK(m.movement_date)).filter(k=>k&&k>=d.today).sort()[0];
    t.push(cmdTile({icon:'movements',label:'Movements',val:String(open.length),sub:open.length?'quoted or booked'+(next?' · next '+cmdDayWord(next):''):'nothing in hand',go:"cmdGo('movements')"}));
  }
  if(cmdCan('supplier-replies')||cmdCan('whatsapp')){
    const n=d.replies.length+d.wa;
    t.push(cmdTile({icon:'supplier-replies',label:'Inbox',val:String(n),alert:n>0,sub:[cmdCan('supplier-replies')?cmdPlural(d.replies.length,'reply','replies')+' to review':'',cmdCan('whatsapp')?d.wa+' WhatsApp waiting':''].filter(Boolean).join(' · '),go:d.replies.length||!cmdCan('whatsapp')||!d.wa?"cmdGo('"+(cmdCan('supplier-replies')?'supplier-replies':'whatsapp')+"')":"cmdGo('whatsapp')"}));
  }
  if(cmdCan('fines')){
    const fresh=d.fines.filter(f=>f.status==='new').length,open=d.fines.filter(f=>FINE_OPEN(f.status)).length;
    t.push(cmdTile({icon:'fines',label:'New fines',val:String(fresh),alert:fresh>0,sub:open+' in progress altogether',go:"cmdGo('fines')"}));
  }
  if(cmdCan('claims'))t.push(cmdTile({icon:'claims',label:'Open claims',val:String(d.openClaims.length),sub:d.flagged.length?d.flagged.length+' flagged for attention':'none flagged',go:"cmdGo('claims')"}));
  return t.length?'<section class="cmd-tiles" style="--n:'+t.length+'">'+t.join('')+'</section>':'';
}

// ── The week ahead ──
function cmdWeek(d){
  if(!d.canH&&!d.canM)return '';
  let cols='';
  for(let i=0;i<7;i++){
    const k=d.key(i),dt=calDate(k),items=d.week.filter(e=>e.date===k),wd=(dt.getDay()+6)%7;
    const vis=items.length>5?items.slice(0,4):items,more=items.length-vis.length;
    cols+='<div class="cmd-wd'+(i===0?' today':'')+(wd>4?' we':'')+'"><button type="button" class="cmd-wd-head" onclick="calOpenDay(\''+k+'\')" title="Everything on '+esc(fmtUK(k))+'"><span class="cmd-wd-name">'+(i===0?'Today':(i===1?'Tomorrow':dt.toLocaleDateString('en-GB',{weekday:'short'})))+'</span><span class="cmd-wd-num">'+dt.getDate()+'</span></button>'
      +'<div class="cmd-wd-evs">'+(vis.length?vis.map(calChip).join(''):'<span class="cmd-wd-clear">Clear</span>')+(more?'<button type="button" class="cal-more" onclick="calOpenDay(\''+k+'\')">+'+more+' more</button>':'')+'</div></div>';
  }
  const seen={};d.week.forEach(e=>{seen[e.c.key]=e.c;});
  const key=Object.values(seen).sort((a,b)=>a.name.localeCompare(b.name)).map(c=>'<span class="cmd-ckey"><i style="background:'+c.colour+'"></i>'+esc(c.short)+'</span>').join('');
  return '<section class="cmd-card cmd-week"><header class="cmd-card-head"><h3>The week ahead</h3><div class="cmd-ckeys">'+key+'</div>'+(cmdCan('calendar')?'<button type="button" class="cmd-link" onclick="cmdGo(\'calendar\')">Open calendar ›</button>':'')+'</header><div class="cmd-wk">'+cols+'</div></section>';
}

// ── Needs someone ──
// sev 0 = urgent, 1 = soon, 2 = when you can.
function cmdNeeds(d){
  const n=[],T=d.today,soon=d.key(3);
  d.hires.forEach(h=>{
    const s=calK(h.start_date),c=ccClient(h),who=[c.short,h.driver].filter(Boolean).join(' — ');
    if(['pending','requested'].includes(h.hire_status)&&s&&s<=soon)
      n.push({sev:s<=d.key(1)?0:1,icon:'hires-pipeline',title:who+' starts '+cmdDayWord(s),sub:'Booking is still '+hireStatusLabel(h.hire_status).toLowerCase()+' — not confirmed with a supplier'+(h.job_ref?' · '+h.job_ref:''),go:"openEditHire('"+esc(h.id)+"')",at:s});
    else if(['booked','active'].includes(h.hire_status)){
      const miss=typeof hdMissing==='function'?hdMissing(h):[];
      if(miss.length&&s&&s<=d.key(1))n.push({sev:h.hire_status==='active'?1:2,icon:'hires-pipeline',title:who+' — no '+miss.join(', ')+' on the booking',sub:(h.hire_status==='active'?'On hire since ':'Starts ')+fmtUK(s)+(h.job_ref?' · '+h.job_ref:''),go:"openEditHire('"+esc(h.id)+"')",at:s});
    }
  });
  d.moves.forEach(m=>{
    const k=calK(m.movement_date);if(!k)return;const c=ccClient(m),what=[c.short,calMoveRoute(m)||m.vehicle_reg].filter(Boolean).join(' — ');
    if(m.movement_status==='booked'&&k<T)n.push({sev:1,icon:'movements',title:what+' was due '+cmdDayWord(k),sub:'Still marked as booked — has it happened?'+(m.job_ref?' · '+m.job_ref:''),go:"openEditMovement('"+esc(m.id)+"')",at:k});
    else if(m.movement_status==='quoted'&&k<=soon)n.push({sev:k<=d.key(1)?0:1,icon:'movements',title:what+' is '+(k<T?'dated '+fmtUK(k):'due '+cmdDayWord(k)),sub:'Only quoted so far — not booked'+(m.job_ref?' · '+m.job_ref:''),go:"openEditMovement('"+esc(m.id)+"')",at:k});
  });
  if(d.replies.length){
    const un=d.replies.filter(r=>r.status==='unmatched'||(!r.hire_id&&!r.movement_id)).length;
    n.push({sev:1,icon:'supplier-replies',title:cmdPlural(d.replies.length,'supplier reply','supplier replies')+' to review',sub:un?un+' could not be matched to a job':'All matched to a job — check and apply',go:"cmdGo('supplier-replies')"});
  }
  if(d.wa)n.push({sev:1,icon:'whatsapp',title:cmdPlural(d.wa,'WhatsApp chat')+' waiting for a reply',sub:'Free replies close 24 hours after their last message',go:"cmdGo('whatsapp')"});
  const fresh=d.fines.filter(f=>f.status==='new');
  if(fresh.length)n.push({sev:1,icon:'fines',title:cmdPlural(fresh.length,'new fine')+' to deal with',sub:fresh.slice(0,3).map(f=>f.vehicle_reg||'no reg').join(', ')+(fresh.length>3?' and '+(fresh.length-3)+' more':''),go:"cmdGo('fines')"});
  if(d.flagged.length)n.push({sev:2,icon:'claims',title:cmdPlural(d.flagged.length,'claim')+' flagged',sub:d.flagged.slice(0,3).map(c=>{let a='';try{a=(claimAlerts(c).find(x=>x.cls!=='info')||{}).label||'';}catch(e){}return (c.vehicle_reg||c.claim_reference||'claim')+(a?' ('+a.toLowerCase()+')':'');}).join(', ')+(d.flagged.length>3?' and '+(d.flagged.length-3)+' more':''),go:"cmdGo('claims')"});
  d.onb.forEach(c=>{
    const s=calK(c.start_date),nm=[c.preferred_name||c.first_name,c.last_name].filter(Boolean).join(' ')||c.case_ref;
    if(s&&s<=d.key(7))n.push({sev:s<=d.key(2)?0:1,icon:'onboarding',title:nm+(s<T?' started ':' starts ')+cmdDayWord(s),sub:'Onboarding still open'+(c.client_name?' · '+ccShort(c.client_name):'')+(c.case_ref?' · '+c.case_ref:''),go:"cmdGo('onboarding')",at:s});
    else if(c.source==='client_portal'&&Date.now()-new Date(c.created_at).getTime()<3*CMD_DAY)n.push({sev:1,icon:'onboarding',title:'New request from the client portal — '+nm,sub:(c.client_name?ccShort(c.client_name)+' · ':'')+'sent '+cmdAgo(c.created_at),go:"cmdGo('onboarding')"});
  });
  if(d.ready&&(d.ready.hires+d.ready.supps+d.ready.moves)){const bits=[];if(d.ready.hires)bits.push(cmdPlural(d.ready.hires,'hire'));if(d.ready.supps)bits.push(cmdPlural(d.ready.supps,'extra charge'));if(d.ready.moves)bits.push(cmdPlural(d.ready.moves,'movement'));n.push({sev:2,icon:'hires-recharge',title:'Ready to bill — '+bits.join(', '),sub:cmdMoney(d.ready.amount)+' before VAT, not yet on an invoice',go:"cmdGo('hires-recharge')"});}
  {const late=d.owed.filter(i=>typeof billOverdue==='function'&&billOverdue(i));if(late.length)n.push({sev:2,icon:'outgoing',title:cmdPlural(late.length,'invoice')+' overdue',sub:cmdMoney(late.reduce((s,i)=>s+cmdNum(i.total),0))+' owed past its due date',go:"cmdGo('outgoing')"});}
  if(d.invoices.length)n.push({sev:2,icon:'received',title:cmdPlural(d.invoices.length,'supplier invoice')+' to check',sub:cmdMoney(d.invoices.reduce((s,i)=>s+cmdNum(i.total),0))+' in total',go:"cmdGo('received')"});
  if(typeof gcNeeds==='function')gcNeeds(n);
  return n.sort((a,b)=>a.sev-b.sev||String(a.at||'9').localeCompare(String(b.at||'9')));
}
const CMD_SEV=[['urgent','Urgent'],['soon','Soon'],['later','When you can']];
function cmdNeedsCard(needs){
  const MAX=8,vis=cmdShowAllNeeds?needs:needs.slice(0,MAX);
  const body=needs.length?vis.map(x=>'<button type="button" class="cmd-need sev-'+CMD_SEV[x.sev][0]+'" onclick="'+x.go+'"><span class="cmd-need-ic">'+ico(x.icon)+'</span><span class="cmd-need-tx"><span class="t">'+esc(x.title)+'</span><span class="s">'+esc(x.sub||'')+'</span></span><span class="cmd-sev">'+CMD_SEV[x.sev][1]+'</span></button>').join('')
    +(needs.length>MAX?'<button type="button" class="cmd-link cmd-more" onclick="cmdShowAllNeeds=!cmdShowAllNeeds;renderCommandCentre()">'+(cmdShowAllNeeds?'Show fewer':'Show all '+needs.length)+'</button>':'')
    :'<div class="cmd-allclear"><span class="cmd-allclear-ic">'+ico('check')+'</span><div><b>All clear</b><span>Nothing is waiting on anyone right now.</span></div></div>';
  return '<section class="cmd-card cmd-needs"><header class="cmd-card-head"><h3>Needs someone</h3>'+(needs.length?'<span class="cmd-count">'+needs.length+'</span>':'')+'</header>'+body+'</section>';
}

// ── Just in ──
function cmdFeed(d){
  const f=[],add=(at,icon,title,sub,go)=>{if(at&&!isNaN(new Date(at).getTime()))f.push({at:at,icon:icon,title:title,sub:sub,go:go});};
  d.hires.forEach(h=>add(h.created_at,'hires-pipeline','New booking — '+(h.driver||h.vehicle_reg||'no driver yet'),[ccClient(h).short,h.job_ref,h.start_date?'from '+fmtUK(calK(h.start_date)):''].filter(Boolean).join(' · '),"openEditHire('"+esc(h.id)+"')"));
  d.moves.forEach(m=>add(m.created_at,'movements','New movement — '+(calMoveRoute(m)||m.vehicle_reg||'route to follow'),[ccClient(m).short,m.job_ref,m.movement_date?fmtUK(calK(m.movement_date)):''].filter(Boolean).join(' · '),"openEditMovement('"+esc(m.id)+"')"));
  d.replies.forEach(r=>add(r.received_at||r.created_at,'supplier-replies','Supplier reply — '+(r.subject||'no subject'),[r.from_email,'waiting for review'].filter(Boolean).join(' · '),"cmdGo('supplier-replies')"));
  d.fines.forEach(x=>add(x.created_at,'fines','Fine received — '+(x.vehicle_reg||'no reg'),[x.issuer,x.driver_name,(typeof FINE_STATUS_LABEL!=='undefined'&&FINE_STATUS_LABEL[x.status])||x.status].filter(Boolean).join(' · '),"cmdGo('fines')"));
  d.claims.forEach(c=>add(c.first_seen_at||c.created_at,'claims','Claim logged — '+(c.vehicle_reg||c.claim_reference||''),[c.driver_name,c.incident_type].filter(Boolean).join(' · '),"cmdGo('claims')"));
  if(cmdCan('received')&&typeof allInvoices!=='undefined')allInvoices.forEach(i=>add(i.received_at||i.created_at,'received','Invoice in — '+(i.vendor||'supplier'),[i.invoice_number,i.total!=null?cmdMoney(cmdNum(i.total)):''].filter(Boolean).join(' · '),"cmdGo('received')"));
  d.onb.forEach(c=>add(c.created_at,'onboarding','New driver to onboard — '+([c.preferred_name||c.first_name,c.last_name].filter(Boolean).join(' ')||c.case_ref),[c.client_name?ccShort(c.client_name):'',c.source==='client_portal'?'from the client portal':''].filter(Boolean).join(' · '),"cmdGo('onboarding')"));
  const rows=f.sort((a,b)=>new Date(b.at)-new Date(a.at)).slice(0,9);
  return '<section class="cmd-card cmd-feed"><header class="cmd-card-head"><h3>Just in</h3></header>'
    +(rows.length?rows.map(x=>'<button type="button" class="cmd-feed-row" onclick="'+x.go+'"><span class="cmd-feed-ic">'+ico(x.icon)+'</span><span class="cmd-need-tx"><span class="t">'+esc(x.title)+'</span><span class="s">'+esc(x.sub||'')+'</span></span><span class="cmd-ago">'+esc(cmdAgo(x.at))+'</span></button>').join(''):'<div class="cal-none" style="padding:14px 0">Nothing new yet.</div>')+'</section>';
}

// ── Pipelines ──
function cmdPipes(d){
  const lines=[];
  const stage=(n,label,go)=>'<button type="button" class="cmd-stage'+(n?'':' zero')+'" onclick="'+go+'"><b>'+n+'</b><span>'+esc(label)+'</span></button>';
  const line=(icon,name,stages)=>'<div class="cmd-pipe"><div class="cmd-pipe-name">'+ico(icon)+esc(name)+'</div><div class="cmd-stages">'+stages.join('<i class="cmd-chev" aria-hidden="true">›</i>')+'</div></div>';
  if(d.canH){const c=s=>d.hires.filter(h=>h.hire_status===s).length;
    lines.push(line('hires-pipeline','Bookings',[['pending','Pending'],['requested','Requested'],['booked','Booked'],['active','On hire']].map(x=>stage(c(x[0]),x[1],"cmdGo('hires-pipeline')"))));}
  if(d.canM){const c=s=>d.moves.filter(m=>m.movement_status===s).length;
    lines.push(line('movements','Movements',[['quoted','Quoted'],['booked','Booked'],['completed_pending_fuel','Awaiting invoice'],['invoiced','Invoiced']].map(x=>stage(c(x[0]),x[1],"cmdGo('movements')"))));}
  if(cmdCan('fines')){const c=s=>d.fines.filter(f=>f.status===s).length;
    lines.push(line('fines','Fines',[['new','New'],['driver_notified','Driver notified'],['address_requested','Address requested'],['nominated','Nominated'],['on_coin','On COIN'],['to_be_charged','To be charged']].map(x=>stage(c(x[0]),x[1],"cmdGo('fines')"))));}
  if(cmdCan('claims')&&d.claims.length&&typeof claimStage==='function'){
    const dmg=d.openClaims.filter(c=>{try{return claimType(c)==='damage';}catch(e){return false;}}),c=s=>dmg.filter(x=>{try{return claimStage(x)===s;}catch(e){return false;}}).length;
    lines.push(line('claims','Damage claims',[['reported','Reported'],['booked','Booked in'],['offroad','Off road'],['completed','Completed']].map(x=>stage(c(x[0]),x[1],"cmdGo('claims')"))));}
  return lines.length?'<section class="cmd-card cmd-pipes"><header class="cmd-card-head"><h3>Where everything stands</h3></header>'+lines.join('')+'</section>':'';
}

// ── On hire by client ──
function cmdClients(d){
  if(!d.canH)return '';
  const g={};
  d.onHire.forEach(h=>{const c=ccClient(h);(g[c.key]=g[c.key]||{c:c,n:0,mv:0}).n++;});
  d.moves.filter(m=>['quoted','booked','in_progress'].includes(m.movement_status)).forEach(m=>{const c=ccClient(m);(g[c.key]=g[c.key]||{c:c,n:0,mv:0}).mv++;});
  const rows=Object.values(g).sort((a,b)=>b.n-a.n||b.mv-a.mv||a.c.name.localeCompare(b.c.name));
  const max=Math.max(1,...rows.map(r=>r.n));
  const body=rows.length?rows.map(r=>'<button type="button" class="cmd-cl" onclick="'+(cmdCan('calendar')?"calSolo('"+esc(r.c.key)+"')":"cmdGo('hires-pipeline')")+'" data-tip="'+esc(r.c.name+'\n'+r.n+' on hire'+(r.mv?'\n'+cmdPlural(r.mv,'open movement'):'')+(cmdCan('calendar')?'\nClick to see their calendar':''))+'"><span class="cmd-cl-name"><i style="background:'+r.c.colour+'"></i><span>'+esc(r.c.short)+'</span></span><span class="cmd-cl-track">'+(r.n?'<i style="width:'+(r.n/max*100).toFixed(1)+'%;background:'+r.c.colour+'"></i>':'')+'</span><span class="cmd-cl-n">'+r.n+'</span>'+(d.canM?'<span class="cmd-cl-mv">'+(r.mv?calIco('move')+r.mv:'')+'</span>':'')+'</button>').join('')
    :'<div class="cal-none" style="padding:14px 0">No vehicles out on hire.</div>';
  return '<section class="cmd-card cmd-clients"><header class="cmd-card-head"><h3>Out on hire, by client</h3>'+(cmdCan('calendar')?'<button type="button" class="cmd-link" onclick="openClientColours()">Colours</button>':'')+'</header>'+body+'</section>';
}

// ── Money ──
function cmdMoneyCard(d){
  const cells=[],cell=(label,val,sub,go)=>cells.push('<button type="button" class="cmd-money" onclick="'+go+'"><span class="l">'+esc(label)+'</span><span class="v">'+esc(val)+'</span><span class="s">'+esc(sub)+'</span></button>');
  if(d.canH&&typeof hdMonthSlices==='function'){
    const n=new Date(),ms=n.getFullYear()+'-'+calPad(n.getMonth()+1);
    const profit=hdMonthSlices(d.hires.filter(h=>h.billing_status!=='direct')).filter(s=>s._month===ms).reduce((s,h)=>s+h._days*cmdNum(h.upsell_per_day),0);
    cell('Hire profit this month',cmdMoney(profit),'daily upsell so far, before extras',cmdCan('hires-dashboard')?"cmdGo('hires-dashboard')":"cmdGo('hires-pipeline')");
  }
  if(d.ready)cell('Ready to bill',cmdMoney(d.ready.amount),[d.ready.hires?cmdPlural(d.ready.hires,'hire'):'',d.ready.supps?cmdPlural(d.ready.supps,'extra charge'):'',d.ready.moves?cmdPlural(d.ready.moves,'movement'):''].filter(Boolean).join(', ')||'nothing waiting',"cmdGo('hires-recharge')");
  if(cmdCan('outgoing')&&typeof allSalesInvoices!=='undefined')cell('Owed by clients',cmdMoney(d.owed.reduce((s,i)=>s+cmdNum(i.total),0)),cmdPlural(d.owed.length,'invoice')+' issued, not yet paid',"cmdGo('outgoing')");
  if(d.canM){const open=d.moves.filter(m=>['quoted','booked','in_progress'].includes(m.movement_status));cell('Movements in hand',cmdMoney(open.reduce((s,m)=>s+cmdNum(m.quote_total),0)),cmdPlural(open.length,'job')+' quoted or booked',"cmdGo('movements')");}
  if(cmdCan('received'))cell('Supplier invoices to check',cmdMoney(d.invoices.reduce((s,i)=>s+cmdNum(i.total),0)),cmdPlural(d.invoices.length,'invoice')+' to check',"cmdGo('received')");
  return cells.length?'<section class="cmd-card cmd-moneycard"><header class="cmd-card-head"><h3>Money</h3></header><div class="cmd-moneys">'+cells.join('')+'</div></section>':'';
}

function renderCommandCentre(){
  const el=document.getElementById('cmd-body');if(!el)return;
  // Opened as the start screen: until the first bookings have arrived, say so rather than show a row of noughts.
  // …and until we know who has signed in, show nothing they might not be allowed to see.
  if((cmdIsStart&&!window.covaseMe)||(cmdCan('hires-pipeline')&&!hiresLoaded&&!(allHires||[]).length)){el.innerHTML=cmdHeroWaiting();return;}
  const d=cmdData(),needs=cmdNeeds(d);
  const sy=document.scrollingElement?document.scrollingElement.scrollTop:0;
  el.innerHTML=cmdHero(d,needs)+cmdTiles(d)
    +'<div class="cmd-grid">'+cmdWeek(d)+cmdNeedsCard(needs)+cmdFeed(d)+cmdPipes(d)+cmdClients(d)+cmdMoneyCard(d)+'</div>';
  if(document.scrollingElement)document.scrollingElement.scrollTop=sy;
  const up=document.getElementById('cmd-updated');if(up)up.textContent='Updated '+new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
}
// Onboarding and WhatsApp aren't covered by updateBadges() — refresh on their own changes too.
RT_TABLES.covase_onboarding_cases=(prev=>()=>{if(prev)prev();if(typeof currentViewId!=='undefined'&&currentViewId==='command-centre')cmdLoadExtras(true);})(RT_TABLES.covase_onboarding_cases);
window.EXTRA_VIEW_LOADERS=Object.assign(window.EXTRA_VIEW_LOADERS||{},{'command-centre':loadCommandCentre});

// ── Start screen (Simon, 9 Dec 2026) ──
// The command centre is the first screen after sign-in. It is put up straight away, before anything is painted, so the
// Bookings board never flashes first. Who is signed in isn't known yet at that point, so once the profile arrives
// (covaseAfterAuthChange) a login that can't see the command centre is moved to Bookings, or its first allowed screen.
let cmdIsStart=false;
function cmdShowDirect(id){ // no permission toast, no sidebar click — used only for the start screen
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.querySelectorAll('.sb-item').forEach(n=>n.classList.remove('active'));
  const v=document.getElementById('view-'+id);if(v)v.classList.add('active');
  window._sbCurrentView=id;currentViewId=id;
  const it=document.querySelector('.sb-item[data-view="'+id+'"]');if(it)it.classList.add('active');
  try{if(typeof sbLayout!=='undefined'&&sbLayout)renderSidebar();}catch(e){}
  loadCurrentView();
}
function cmdStartFallback(){
  const order=['hires-pipeline'];
  try{sbLayout.sections.forEach(sec=>sec.items.forEach(k=>{const it=SB_ITEMS[k];if(it&&it.view&&!sbLayout.hidden.includes(k))order.push(it.view);}));}catch(e){}
  return order.find(v=>covaseCanSee(v))||'hires-pipeline';
}
if(!window._sbCurrentView&&location.hash!=='#claude-todo'){cmdIsStart=true;cmdShowDirect('command-centre');}
{const _after=covaseAfterAuthChange;covaseAfterAuthChange=function(){
  const r=_after.apply(this,arguments);
  try{
    if(cmdIsStart&&window.covaseMe){
      cmdIsStart=false;
      if(currentViewId==='command-centre'&&!covaseCanSee('command-centre'))cmdShowDirect(cmdStartFallback());
    }
    if(currentViewId==='command-centre')renderCommandCentre(); // the greeting now knows the name
  }catch(e){}
  return r;
};}
