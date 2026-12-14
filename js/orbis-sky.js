// ─── ORBIS SIGN-IN SKY (Simon, 3 Dec 2026) ───
// The staff sign-in screen as a full-screen night sky that hides the empty system
// behind it. ORBIS (always capitals) is the staff name; the client portal never
// loads this file, so clients keep the plain Covase sign-in.
//  • The O of the wordmark is Lagrange's three bodies chasing clockwise round one ring.
//  • The sky starts empty but for drifting stardust. Hold the pointer still (touch
//    and hold on a phone) and it becomes a gravity well; when enough dust has
//    gathered it bursts ("big bang") into a random real three-body orbit.
//  • Spacing: each orbit keeps a clear box away from the card, the screen edge and
//    the others; a crowded spot moves the new one to the nearest free space, then
//    tries it smaller, then collapses the oldest. At most 7 (3 on phones).
//  • Big crunch (pill, bottom right, only once there is something to clear) pulls
//    every orbit back into its centre.
//  • Untouched for ~9 s, the sky makes one of its own (twice at most).
//  • Reduced-motion settings get a still sky.
// 00-auth.js calls orbisSky.start(overlay) when the sign-in box opens; the loop
// stops itself once the overlay closes. The 16 simulated orbits (≈0.9MB) load from
// js/orbis-orbits.js after the form is on screen; until then only the three drawn
// ones (Lagrange, two close pairs) can be born.
window.orbisSky=(()=>{
// Body colours = the three brands (Simon, 3 Dec 2026): Covase teal, ORBIS white, Perx lime.
// Editable in 🎨 Customise look → ORBIS colours (shared covase_config 'orbis_colours');
// this computer keeps a copy so the sign-in sky can use them before anyone signs in.
const DEFCOLS=['#03d3c6','#ffffff','#a7eb52'],CKEY='covase_orbis_colours',okHex=h=>/^#[0-9a-f]{6}$/i.test(h||''),hexRgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
function readCols(){try{const v=JSON.parse(localStorage.getItem(CKEY)||'null');if(Array.isArray(v)&&v.length===3&&v.every(okHex))return v.map(x=>x.toLowerCase());}catch(e){}return DEFCOLS.slice();}
let HEX=readCols(),COLS=HEX.map(hexRgb);
const WHITE=[255,255,255],TINT=[185,182,239],SPU=1.4,GAP=22,EDGE=26,DATA='js/orbis-orbits.js?v=1';
const rnd=(a,b)=>a+Math.random()*(b-a),ease=t=>1-(1-t)**3,easeIO=t=>t<.5?4*t*t*t:1-(-2*t+2)**3/2;
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;

function analytic(S,f){const P=new Float32Array(S*6);let m=0;for(let s=0;s<S;s++){const v=f(2*Math.PI*s/S);for(let i=0;i<6;i++){P[s*6+i]=v[i];m=Math.max(m,Math.abs(v[i]));}}for(let i=0;i<P.length;i++)P[i]/=m;return P;}
const ros=(n,a)=>t=>{const c=Math.cos(t),s=Math.sin(t),bx=c/3,by=s/3,ti=n*t;return [bx+a*Math.cos(ti),by+a*Math.sin(ti),bx-a*Math.cos(ti),by-a*Math.sin(ti),-2*c/3,-2*s/3];};
const ORBITS=[{k:'lagrange',name:'Lagrange circle',who:'Lagrange, 1772',T:2*Math.PI,S:900,f:t=>[0,1,2].flatMap(k=>[Math.cos(t+k*2.0944),Math.sin(t+k*2.0944)]),tr:.3},
  {k:'pair1',name:'Close pair',who:'a tight pair circling a third body',T:22,S:2600,f:ros(8,.2)},
  {k:'pair2',name:'Close pair',who:'a wider pair circling a third body',T:20,S:2400,f:ros(5,.3)}];
function pts(o){if(o.P)return o.P;if(o.f)return o.P=analytic(o.S,o.f);
  const b=atob(o.d),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);
  const q=new Int16Array(u.buffer),P=new Float32Array(q.length);for(let i=0;i<q.length;i++)P[i]=q[i]/32000;o.d=null;return o.P=P;}
let dataAsked=false;
function loadData(){if(dataAsked)return;dataAsked=true;const s=document.createElement('script');s.src=DATA;s.async=true;
  s.onload=()=>{(window.ORBIS_ORBITS||[]).forEach(o=>{if(!ORBITS.some(x=>x.k===o.k))ORBITS.push(o);});window.ORBIS_ORBITS=null;};document.head.appendChild(s);}

const CSS=`
#auth-overlay.orbis{background:#1b1944;justify-content:flex-start;padding:24px max(7vw,16px);overflow:hidden}
#orbis-bg,#orbis-sky{position:absolute;inset:0;width:100%;height:100%;display:block}
#orbis-sky{cursor:crosshair;touch-action:none}
#auth-overlay.orbis{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}#auth-overlay.orbis input,#auth-overlay.orbis textarea{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default}
#auth-overlay.orbis .auth-card{z-index:1;max-width:400px;max-height:calc(100dvh - 32px);overflow:auto;padding:32px 30px 26px;border-radius:22px;background:rgba(20,18,56,.62);border:1px solid rgba(255,255,255,.16);box-shadow:none;color:#fff;-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);font-family:'DM Sans',system-ui,sans-serif}
#auth-overlay.orbis .auth-card label{color:#fff;text-transform:none;letter-spacing:0;font-size:14px;font-weight:500;margin:14px 0 6px}
#auth-overlay.orbis .auth-card input{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);color:#fff;font-size:16px;padding:12px 14px;border-radius:12px}
#auth-overlay.orbis .auth-card input:focus{outline:none;border-color:#03d3c6;background:rgba(255,255,255,.09)}
#auth-overlay.orbis .auth-btn{margin-top:22px;background:#03d3c6;color:#242254;border-radius:12px;padding:13px;font-size:16px;font-weight:600}
#auth-overlay.orbis .auth-link,#auth-overlay.orbis .auth-note{color:rgba(255,255,255,.7);font-size:14px}
#auth-overlay.orbis .auth-msg{color:#ffa3a3;font-size:13px}
#auth-overlay.orbis .auth-close{color:#fff}
#auth-overlay.orbis .auth-brand{margin:0 0 6px}
.orbis-word{display:flex;align-items:center;font:500 64px/1 'Outfit',sans-serif;letter-spacing:.04em;color:#fff}
.orbis-o{width:.86em;height:.86em;margin:0 .03em 0 -.06em;flex:none}
.orbis-by{display:flex;align-items:center;gap:10px;margin:12px 0 14px;color:rgba(255,255,255,.66);font:400 15px 'DM Sans',sans-serif}
.orbis-by img{height:20px;width:auto;display:block;filter:brightness(0) invert(1)}
.orbis-foot{position:absolute;z-index:1;right:max(3vw,16px);bottom:calc(18px + env(safe-area-inset-bottom,0px));display:flex;align-items:center;gap:14px;pointer-events:none}
.orbis-hint{font:13px 'DM Sans',sans-serif;color:rgba(255,255,255,.6);transition:opacity 1s}
.orbis-crunch{pointer-events:auto;display:inline-flex;align-items:center;gap:7px;font:500 12px 'DM Sans',sans-serif;color:rgba(255,255,255,.62);background:rgba(20,18,56,.4);border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:6px 12px 6px 9px;cursor:pointer;opacity:0;transform:translateY(4px);transition:opacity .5s,transform .5s,color .2s,border-color .2s;visibility:hidden}
.orbis-crunch.show{opacity:1;transform:none;visibility:visible}
.orbis-crunch:hover,.orbis-crunch:focus-visible{color:#fff;border-color:#03d3c6;outline:none}
.orbis-crunch svg{width:14px;height:14px;display:block}
.orbis-tag{position:absolute;z-index:1;pointer-events:none;font:500 13px 'Outfit',sans-serif;letter-spacing:.06em;color:#fff;opacity:0;transition:opacity .3s;transform:translate(-50%,0);white-space:nowrap;text-align:center}
.orbis-tag small{display:block;font:12px 'DM Sans',sans-serif;letter-spacing:0;color:rgba(255,255,255,.66)}
.orbis-hm{display:none}
@media(max-width:700px){#auth-overlay.orbis{align-items:flex-end;justify-content:center;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px))}
 #auth-overlay.orbis .auth-card{padding:24px 22px 20px}.orbis-word{font-size:52px}
 .orbis-foot{top:calc(14px + env(safe-area-inset-top,0px));bottom:auto;left:16px;right:16px;justify-content:space-between}.orbis-hd{display:none}.orbis-hm{display:inline}}`;

let ov=null,bgc,cv,ctx,card,tag,hint,btn,foot,oc,ox,W=0,H=0,DPR=1,phone=false,CR={l:0,t:0,r:0,b:0},FR={l:0,t:0,r:0,b:0};
let SYS=[],dust=[],sparks=[],flashes=[],recent=[],running=false,last=0,frameN=0;
// Quality steps down by itself if frames run slow (Firefox draws canvas on the main
// processor and was visibly juddery where Edge/Chrome were smooth, 3 Dec 2026).
// Tier 0 = full; each step lowers pixel density, trail pieces and glow. Never steps back up.
const TIERS=[{dpr:1.5,K:12,glow:3,skip:1.6},{dpr:1.25,K:9,glow:2,skip:2.2},{dpr:1,K:7,glow:1,skip:3},{dpr:1,K:5,glow:0,skip:4}];
// Firefox starts one step down: it was the browser seen juddering at full quality.
let tier=/firefox/i.test(navigator.userAgent)?1:0,perf=[];
const MAX=()=>phone?3:7;

function build(el){
  ov=el;el.classList.add('orbis');
  if(!document.getElementById('orbis-sky-css')){const st=document.createElement('style');st.id='orbis-sky-css';st.textContent=CSS;document.head.appendChild(st);}
  // The starry background is a still layer of its own; only the moving parts are redrawn each frame.
  bgc=document.createElement('canvas');bgc.id='orbis-bg';bgc.setAttribute('aria-hidden','true');
  cv=document.createElement('canvas');cv.id='orbis-sky';cv.setAttribute('aria-hidden','true');el.insertBefore(cv,el.firstChild);el.insertBefore(bgc,cv);ctx=cv.getContext('2d');
  card=el.querySelector('.auth-card');
  const brand=el.querySelector('.auth-brand');
  if(brand)brand.innerHTML='<div class="orbis-word" role="img" aria-label="ORBIS"><canvas class="orbis-o" aria-hidden="true"></canvas><span aria-hidden="true">RBIS</span></div><div class="orbis-by">by <img src="img/covase-logo.png" alt="Covase"></div>';
  oc=el.querySelector('.orbis-o');ox=oc&&oc.getContext('2d');
  tag=document.createElement('div');tag.className='orbis-tag';el.appendChild(tag);
  foot=document.createElement('div');foot.className='orbis-foot';
  foot.innerHTML='<span class="orbis-hint"><span class="orbis-hd">Hold your pointer still in the sky to gather the stars</span><span class="orbis-hm">Touch and hold the sky</span></span>'+
    '<button type="button" class="orbis-crunch" title="Pull every orbit back in and start again with an empty sky"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.2" fill="currentColor"/><path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.4 3.4l2.1 2.1M10.5 10.5l2.1 2.1M12.6 3.4l-2.1 2.1M5.5 10.5l-2.1 2.1" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>Big crunch</button>';
  el.appendChild(foot);hint=foot.querySelector('.orbis-hint');btn=foot.querySelector('.orbis-crunch');btn.onclick=crunch;
  const word=el.querySelector('.orbis-word');if(word){word.addEventListener('pointerenter',()=>oFast=1);word.addEventListener('pointerleave',()=>oFast=0);}
  el.addEventListener('pointermove',point);el.addEventListener('pointerdown',point);
  el.addEventListener('pointerleave',()=>well.on=false);addEventListener('blur',()=>well.on=false);
  el.addEventListener('pointerup',e=>{if(e.pointerType!=='mouse')well.on=false;});el.addEventListener('pointercancel',()=>well.on=false);
  // A long press on the sky must not start the phone's text selection, magnifier or menu.
  const sky=e=>e.target===cv||e.target===bgc||e.target===el;
  el.addEventListener('touchstart',e=>{if(sky(e)){e.preventDefault();const a=document.activeElement;if(a&&a.blur&&/INPUT|TEXTAREA/.test(a.tagName))a.blur();}},{passive:false});
  el.addEventListener('contextmenu',e=>{if(sky(e))e.preventDefault();});
  el.addEventListener('selectstart',e=>{if(!e.target.closest||!e.target.closest('input,textarea'))e.preventDefault();});
  addEventListener('resize',()=>{if(running)resize();});
}

function makeBg(){const d=Math.min(devicePixelRatio||1,2);bgc.width=W*d;bgc.height=H*d;const b=bgc.getContext('2d');b.scale(d,d);
  const g=b.createRadialGradient(W*.7,H*.45,0,W*.7,H*.45,Math.max(W,H)*.9);g.addColorStop(0,'#2d2a72');g.addColorStop(.55,'#242254');g.addColorStop(1,'#121033');
  b.fillStyle=g;b.fillRect(0,0,W,H);let s=7;const r=()=>(s=s*16807%2147483647)/2147483647;
  for(let i=0;i<W*H/2600;i++){b.fillStyle=`rgba(255,255,255,${.08+r()*.35})`;b.beginPath();b.arc(r()*W,r()*H,r()*1.1+.2,0,7);b.fill();}}
const SPR={};function sprite(c){const k=c.join();if(SPR[k])return SPR[k];const s=document.createElement('canvas');s.width=s.height=64;const x=s.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,`rgba(${c},1)`);g.addColorStop(.18,`rgba(${c},.55)`);g.addColorStop(.45,`rgba(${c},.12)`);g.addColorStop(1,`rgba(${c},0)`);x.fillStyle=g;x.fillRect(0,0,64,64);return SPR[k]=s;}
function makeDust(){const n=phone?55:130;dust=Array.from({length:n},()=>{const a=rnd(0,7),sp=rnd(6,16);return {x:rnd(0,W),y:rnd(0,H),vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,bx:Math.cos(a)*sp,by:Math.sin(a)*sp,t:[],c:Math.random()<.35?0:1};});}
function cardRect(){const r=card.getBoundingClientRect(),o=ov.getBoundingClientRect();CR={l:r.left-o.left,t:r.top-o.top,r:r.right-o.left,b:r.bottom-o.top};
  // The hint / Big crunch strip is kept clear like the card (it spans the top edge on phones).
  const f=foot.getBoundingClientRect();FR={l:Math.min(f.left-o.left,phone?0:W-260),t:f.top-o.top-6,r:f.right-o.left+6,b:f.bottom-o.top+6};}
// Canvas size at the current quality tier (a tier change redraws at the new density without disturbing the sky).
function setCanvas(bgToo){DPR=Math.min(devicePixelRatio||1,TIERS[tier].dpr);cv.width=W*DPR;cv.height=H*DPR;if(bgToo)makeBg();if(oc){const n=oc.clientWidth;oc.width=oc.height=Math.round(n*DPR);}}
function resize(){W=ov.clientWidth;H=ov.clientHeight;phone=W<700;setCanvas(true);cardRect();makeDust();
  SYS=SYS.filter(s=>s.cx-s.ex>0&&s.cx+s.ex<W&&s.cy-s.ey>0&&s.cy+s.ey<H&&!hitCard(s.cx,s.cy,s.ex,s.ey));
  if(reduce)staticSky();}

// ---- spacing ----
const hitBox=(B,x,y,ex,ey)=>x+ex+GAP>B.l&&x-ex-GAP<B.r&&y+ey+GAP>B.t&&y-ey-GAP<B.b;
function hitCard(x,y,ex,ey){return hitBox(CR,x,y,ex,ey)||hitBox(FR,x,y,ex,ey);}
function fits(x,y,ex,ey){if(x-ex<EDGE||x+ex>W-EDGE||y-ey<EDGE||y+ey>H-EDGE||hitCard(x,y,ex,ey))return false;
  for(const s of SYS)if(s.state!=='dying'&&Math.abs(x-s.cx)<ex+s.ex+GAP&&Math.abs(y-s.cy)<ey+s.ey+GAP)return false;return true;}
function extent(o,cs,sn,R){const P=pts(o);let ex=0,ey=0;for(let i=0;i<P.length;i+=8){const x=P[i],y=P[i+1],X=x*cs-y*sn,Y=x*sn+y*cs;ex=Math.max(ex,Math.abs(X));ey=Math.max(ey,Math.abs(Y));}return [ex*R+10,ey*R+10];}
function place(px,py,ex,ey,reach){for(let r=0;r<=reach;r+=16){const n=r?Math.ceil(2*Math.PI*r/16):1,a0=Math.random()*7;for(let k=0;k<n;k++){const a=a0+k*2*Math.PI/n,x=px+r*Math.cos(a),y=py+r*Math.sin(a);if(fits(x,y,ex,ey))return [x,y];}}return null;}
function baseR(){return phone?W*.2:Math.max(80,Math.min(150,Math.min(W,H)*.15));}
function pickOrbit(){const live=new Set(SYS.map(s=>s.o.k));let pool=ORBITS.filter(o=>!live.has(o.k)&&!recent.includes(o.k));if(!pool.length)pool=ORBITS.filter(o=>!live.has(o.k));if(!pool.length)pool=ORBITS;
  const o=pool[Math.floor(Math.random()*pool.length)];recent.push(o.k);if(recent.length>6)recent.shift();return o;}
const liveN=()=>SYS.filter(s=>s.state!=='dying').length;
function retireOldest(){const s=SYS.find(s=>s.state!=='dying');if(!s)return false;s.state='dying';s.die=0;return true;}
function plan(px,py,reach){const o=pickOrbit(),ang=rnd(0,2*Math.PI),cs=Math.cos(ang),sn=Math.sin(ang);
  if(liveN()>=MAX())retireOldest();
  for(let pass=0;pass<2;pass++){for(const f of [1,.8,.62]){const R=baseR()*f,[ex,ey]=extent(o,cs,sn,R),p=place(px,py,ex,ey,reach);if(p)return {o,cs,sn,R,ex,ey,x:p[0],y:p[1]};}
    if(!retireOldest())break;}
  return null;}
const trailOf=o=>Math.min(8,Math.max(2.5,o.T*(o.tr||.42)));

function bang(px,py){
  const p=plan(px,py,phone?260:420),near=dust.filter(d=>Math.hypot(d.x-px,d.y-py)<170);
  if(!p){flashes.push({x:px,y:py,t:0,R:40,small:true});near.forEach(d=>{const a=Math.atan2(d.y-py,d.x-px);d.vx=Math.cos(a)*rnd(80,160);d.vy=Math.sin(a)*rnd(80,160);});return;}
  flashes.push({x:px,y:py,t:0,R:p.R});
  near.forEach(d=>{const a=Math.atan2(d.y-py,d.x-px)+rnd(-.3,.3),v=rnd(320,780);d.vx=Math.cos(a)*v;d.vy=Math.sin(a)*v;d.t=[];});
  for(let i=0;i<34;i++){const a=rnd(0,7),v=rnd(200,900);sparks.push({x:px,y:py,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:rnd(.4,1),age:0,c:i%3});}
  const ord=[0,1,2].sort(()=>Math.random()-.5);
  SYS.push({...p,cx:p.x,cy:p.y,fx:px,fy:py,ord,ph:rnd(0,p.o.T),hist:0,age:0,state:'born',die:0,hl:0,tr:trailOf(p.o)});
  hint.style.opacity=0;
}
// Big crunch: every orbit falls back into its own centre, one after another.
function crunch(){let i=0;for(const s of SYS)if(s.state!=='dying'){s.state='dying';s.die=-(i++)*.12;s.crunch=true;}charge=0;cool=2.5;auto=null;idle=0;btn.classList.remove('show');}

// ---- the gravity well ----
// Same feel in every browser (Simon, 3 Dec 2026): 'still' = the pointer has stayed within a
// small circle (bigger for a finger), timed in real seconds — browsers report pointer moves
// at very different rates, so the old speed estimate charged at different paces. The charge
// then fills at a fixed rate, so a bang always comes ~STILL+CHARGE_T after the hand stops.
const STILL=.25,CHARGE_T=2.6,STEP=1/60;
const well={x:0,y:0,on:false,ax:0,ay:0,still:0,touch:false};let charge=0,cool=0,idle=0,auto=null,autoN=0;
// The card and the hint / Big crunch strip are quiet ground: no gathering there.
function overCard(x,y){return (x>CR.l-8&&x<CR.r+8&&y>CR.t-8&&y<CR.b+8)||(x>FR.l-30&&x<FR.r+20&&y>FR.t-24&&y<FR.b+20);}
function point(e){const o=ov.getBoundingClientRect(),x=e.clientX-o.left,y=e.clientY-o.top;well.touch=e.pointerType!=='mouse';
  if(!well.on||e.type==='pointerdown'||Math.hypot(x-well.ax,y-well.ay)>(well.touch?22:12)){well.ax=x;well.ay=y;well.still=0;}
  well.x=x;well.y=y;well.on=true;auto=null;idle=0;}
function stepWell(dt){
  cool=Math.max(0,cool-dt);if(well.on)well.still+=dt;
  if(!well.on){idle+=dt;if(!auto&&idle>9&&autoN<2&&liveN()<2){for(let i=0;i<40;i++){const x=rnd(.15,.9)*W,y=rnd(.12,.88)*H;if(fits(x,y,baseR(),baseR()*.7)){auto={x,y,t:0};break;}}}}
  if(auto){auto.t+=dt;if(auto.t>12)auto=null;}
  const src=well.on&&!overCard(well.x,well.y)?well:auto;
  if(src&&(src===auto||well.still>=STILL)&&!cool)charge+=dt/CHARGE_T;else charge-=dt*1.2;
  charge=Math.max(0,Math.min(1,charge));
  if(charge>=1&&src){bang(src.x,src.y);charge=0;cool=1.2;if(src===auto){auto=null;autoN++;idle=0;}}
  return src;
}

// Dust moves in fixed 1/60 s steps whatever the screen's frame rate, so trails cover the same
// time and the gathering looks the same at 30, 60 or 144 frames a second.
function stepDust(dt,src){
  const G=(phone?2.4e6:3.4e6)*(1+charge*1.6),eps=900;
  for(const d of dust){
    if(src){const dx=src.x-d.x,dy=src.y-d.y,r2=dx*dx+dy*dy+eps;if(r2<2.6e5){const inv=G/(r2*Math.sqrt(r2));d.vx+=dx*inv*dt;d.vy+=dy*inv*dt;}}
    const k=Math.min(1,dt*.35);d.vx+=(d.bx-d.vx)*k;d.vy+=(d.by-d.vy)*k;
    const sp=Math.hypot(d.vx,d.vy);if(sp>900){d.vx*=900/sp;d.vy*=900/sp;}
    d.x+=d.vx*dt;d.y+=d.vy*dt;
    if(d.x<-20||d.x>W+20||d.y<-20||d.y>H+20){d.x=(d.x+W+40)%(W+40)-20;d.y=(d.y+H+40)%(H+40)-20;d.t=[];}
    d.t.push(d.x,d.y);if(d.t.length>28)d.t.splice(0,2);d.sp=sp;}
}
let simAcc=0,simSrc=null;
function simulate(dt){simAcc=Math.min(simAcc+dt,.25);while(simAcc>=STEP){simAcc-=STEP;simSrc=stepWell(STEP);stepDust(STEP,simSrc);}return simSrc;}
function drawDust(dt,src){
  const B=[];
  for(const d of dust){const fast=Math.min(1,(d.sp||0)/240),key=(d.c===0?0:3)+(fast<.2?0:fast<.6?1:2);(B[key]||(B[key]=[])).push(d);}
  // One trail path and one dot path per colour and speed band.
  for(let key=0;key<6;key++){const L=B[key];if(!L)continue;const c=key<3?COLS[0]:TINT,f=[.1,.4,.85][key%3];
    ctx.beginPath();for(const d of L)if(d.t.length>4){ctx.moveTo(d.t[0],d.t[1]);for(let i=2;i<d.t.length;i+=2)ctx.lineTo(d.t[i],d.t[i+1]);}
    ctx.strokeStyle=`rgba(${c},${.08+.32*f})`;ctx.lineWidth=1;ctx.stroke();
    ctx.beginPath();const r=1.1+.5*f;for(const d of L){ctx.moveTo(d.x+r,d.y);ctx.arc(d.x,d.y,r,0,7);}
    ctx.fillStyle=`rgba(${c},${.35+.5*f})`;ctx.fill();}
  if(src){const g=40+90*charge;ctx.globalAlpha=.35+.55*charge;ctx.drawImage(sprite(charge>.6?WHITE:COLS[0]),src.x-g/2,src.y-g/2,g,g);ctx.globalAlpha=1;
    if(charge>.02){ctx.beginPath();ctx.arc(src.x,src.y,26,-Math.PI/2,-Math.PI/2+charge*2*Math.PI);ctx.strokeStyle=`rgba(${TINT},.7)`;ctx.lineWidth=2;ctx.stroke();}}
}
function drawFlashes(dt){
  flashes=flashes.filter(f=>(f.t+=dt)<1.1);
  for(const f of flashes){const u=Math.min(1,f.t/1.1),big=f.small?.35:1,g=(60+420*ease(u))*big;
    ctx.globalAlpha=(1-u)**2.2*big;ctx.drawImage(sprite(WHITE),f.x-g/2,f.y-g/2,g,g);ctx.globalAlpha=1;
    ctx.beginPath();ctx.arc(f.x,f.y,f.R*2*ease(u),0,7);ctx.strokeStyle=`rgba(${COLS[0]},${(1-u)*.8})`;ctx.lineWidth=3*(1-u)+.5;ctx.stroke();
    ctx.beginPath();ctx.arc(f.x,f.y,f.R*1.3*ease(Math.min(1,u*1.4)),0,7);ctx.strokeStyle=`rgba(255,255,255,${(1-u)**2*.6})`;ctx.lineWidth=1.5;ctx.stroke();}
  sparks=sparks.filter(s=>(s.age+=dt)<s.life);
  for(const s of sparks){const u=s.age/s.life,dr=Math.pow(.15,dt);s.vx*=dr;s.vy*=dr;const x0=s.x,y0=s.y;s.x+=s.vx*dt;s.y+=s.vy*dt;
    ctx.beginPath();ctx.moveTo(x0-s.vx*.03,y0-s.vy*.03);ctx.lineTo(s.x,s.y);ctx.strokeStyle=`rgba(${COLS[s.c]},${1-u})`;ctx.lineWidth=1.6;ctx.stroke();}
}
function drawSystem(s,dt){
  const o=s.o,P=pts(o),S=o.S,T=o.T;
  s.age+=dt;if(s.state==='born'&&s.age>1.8)s.state='live';
  let grow=ease(Math.min(1,s.age/1.6)),alpha=1;
  if(s.state==='dying'){s.die+=dt/(s.crunch?1:1.4);const dd=Math.max(0,s.die);grow*=Math.max(0,1-dd)**(s.crunch?2.2:1.5);alpha=Math.max(0,1-dd*(s.crunch?.6:1));}
  const m=easeIO(Math.min(1,s.age/1.1)),cx=s.fx+(s.cx-s.fx)*m,cy=s.fy+(s.cy-s.fy)*m;
  const near=well.on&&s.state!=='dying'&&Math.abs(well.x-cx)<s.ex&&Math.abs(well.y-cy)<s.ey;s.hl+=((near?1:0)-s.hl)*Math.min(1,dt*4);
  const spin=s.state==='dying'&&s.crunch?1+3*Math.max(0,s.die):1;
  const adv=dt/SPU*(1+.8*s.hl)*(s.state==='born'?.6+.4*grow:1)*spin;s.ph=(s.ph+adv)%T;s.hist=Math.min(s.tr,s.hist+adv);
  const R=s.R*grow*(1+.04*s.hl),cs=s.cs,sn=s.sn,u=s.ph/T*S,Ls=Math.max(2,s.hist/T*S),Q=TIERS[tier],K=Q.K,base=alpha*(.7+.3*s.hl),wid=Math.max(1.3,s.R/62);
  if(R<.5)return {cx,cy};
  const X=(i,b)=>{i=((i%S)+S)%S;const x=P[i*6+2*b],y=P[i*6+2*b+1];return [cx+(x*cs-y*sn)*R,cy-(x*sn+y*cs)*R];};
  for(let b=0;b<3;b++){const c=COLS[s.ord[b]],h0=Math.floor(u),f=u-h0,a0=X(h0,b),a1=X(h0+1,b),hx=a0[0]+(a1[0]-a0[0])*f,hy=a0[1]+(a1[1]-a0[1])*f,st=Math.floor(u-Ls);
    for(let k=0;k<K;k++){const i0=st+Math.floor(Ls*k/K),i1=st+Math.floor(Ls*(k+1)/K),q=(k+1)/K;
      ctx.beginPath();let p=X(i0,b),lx=p[0],ly=p[1];ctx.moveTo(lx,ly);
      for(let i=i0+1;i<i1;i++){p=X(i,b);if(Math.abs(p[0]-lx)+Math.abs(p[1]-ly)>Q.skip){ctx.lineTo(p[0],p[1]);lx=p[0];ly=p[1];}}
      if(k===K-1)ctx.lineTo(hx,hy);else{p=X(i1,b);ctx.lineTo(p[0],p[1]);}
      ctx.strokeStyle=`rgba(${c},${base*q**1.7*.9})`;ctx.lineWidth=wid*(.3+.7*q);ctx.stroke();
      if(k>=K-Q.glow){ctx.strokeStyle=`rgba(${c},${base*q*q*.14})`;ctx.lineWidth=wid*5;ctx.stroke();}}
    const g=wid*(14+6*s.hl);ctx.globalAlpha=Math.min(1,base);ctx.drawImage(sprite(c),hx-g/2,hy-g/2,g,g);ctx.globalAlpha=1;
    ctx.fillStyle=`rgba(255,255,255,${base})`;ctx.beginPath();ctx.arc(hx,hy,wid*.9,0,7);ctx.fill();}
  return {cx,cy};
}

// ---- the O of ORBIS ----
let oSpin=0,oFast=0,oSpeed=1;
function drawO(dt){if(!ox)return;const OS=oc.clientWidth;if(!OS)return;oSpeed+=((oFast?3.2:1)-oSpeed)*Math.min(1,dt*3);oSpin+=dt*(2*Math.PI/7)*oSpeed;
  ox.setTransform(DPR,0,0,DPR,0,0);ox.clearRect(0,0,OS,OS);const c=OS/2,w=OS*.12,R=c-w*.95,len=Math.PI*2/3*.93,K=26;
  ox.strokeStyle='rgba(255,255,255,.1)';ox.lineWidth=w;ox.beginPath();ox.arc(c,c,R,0,7);ox.stroke();ox.globalCompositeOperation='lighter';
  COLS.forEach((col,i)=>{const hd=oSpin-i*2*Math.PI/3;
    for(let k=0;k<K;k++){const u=(k+1)/K;ox.beginPath();ox.arc(c,c,R,hd-len*(1-k/K),hd-len*(1-(k+1)/K));ox.strokeStyle=`rgba(${col},${u**1.6})`;ox.lineWidth=w*(.45+.55*u);ox.stroke();}
    const hx=c+R*Math.cos(hd),hy=c+R*Math.sin(hd),g=w*3.6;ox.drawImage(sprite(col),hx-g/2,hy-g/2,g,g);ox.fillStyle='#fff';ox.beginPath();ox.arc(hx,hy,w*.62,0,7);ox.fill();});
  ox.globalCompositeOperation='source-over';}

function render(dt){
  if(++frameN%30===0)cardRect();
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height);ctx.setTransform(DPR,0,0,DPR,0,0);ctx.globalCompositeOperation='lighter';ctx.lineCap='round';ctx.lineJoin='round';
  const src=reduce?null:simulate(dt);let best=null;
  for(const s of SYS){const g=drawSystem(s,dt);if(s.hl>.5&&s.state==='live'&&(!best||s.hl>best.s.hl))best={s,...g};}
  SYS=SYS.filter(s=>{if(s.state==='dying'&&s.die>=1){if(s.crunch)flashes.push({x:s.cx,y:s.cy,t:0,R:s.R*.3,small:true});return false;}return true;});
  drawFlashes(dt);drawDust(dt,src);ctx.globalCompositeOperation='source-over';
  if(best){tag.innerHTML='';tag.append(best.s.o.name.toUpperCase());const sm=document.createElement('small');sm.textContent=best.s.o.who;tag.appendChild(sm);
    const tw=tag.offsetWidth,th=tag.offsetHeight;let ty=best.cy+best.s.ey+2;if(ty+th>H-10)ty=best.cy-best.s.ey-th-2;ty=Math.max(10,Math.min(H-th-10,ty));
    tag.style.left=Math.max(tw/2+10,Math.min(W-tw/2-10,best.cx))+'px';tag.style.top=ty+'px';tag.style.opacity=1;}else tag.style.opacity=0;
  if(!reduce)btn.classList.toggle('show',liveN()>0);
  drawO(dt);
}
function staticSky(){SYS=[];for(const [x,y] of phone?[[.3,.14],[.72,.3]]:[[.62,.25],[.78,.62],[.5,.82]]){const p=plan(x*W,y*H,200);
  if(p)SYS.push({...p,cx:p.x,cy:p.y,fx:p.x,fy:p.y,ord:[0,1,2],ph:rnd(0,p.o.T),hist:9,age:9,state:'live',die:0,hl:0,tr:trailOf(p.o)});}
  hint.style.display='none';render(0);}
function loop(t){if(!running)return;if(!ov.classList.contains('open')||!document.body.contains(ov)){running=false;return;}
  const raw=t-last,dt=Math.min(.1,raw/1000);last=t;render(dt);
  // Judge only while there is real work on screen and the tab is visible.
  if(liveN()>=2&&raw<500&&tier<TIERS.length-1){perf.push(raw);if(perf.length>=90){perf.sort((a,b)=>a-b);if(perf[45]>21){tier++;setCanvas();}perf=[];}}
  requestAnimationFrame(loop);}

function start(el){
  if(!el)return;if(!ov)build(el);
  if(running)return;
  // Wait a frame so the overlay is laid out, then size everything and run.
  requestAnimationFrame(t=>{resize();if(reduce){loadData();return;}running=true;last=t;requestAnimationFrame(loop);setTimeout(loadData,600);});
}
function stop(){running=false;}
// Sidebar O + tab icon follow the colours: the static SVGs are drawn in the default
// colours, so swap those three for the chosen ones and hand back a data: URL.
const SVGT={};
async function markSvg(cols,tile){cols=cols||HEX;const f=tile?'img/orbis-icon.svg':'img/orbis-mark.svg';
  if(!SVGT[f])SVGT[f]=fetch(f).then(r=>r.text());let t=await SVGT[f];
  DEFCOLS.forEach((c,i)=>{t=t.split('"'+c+'"').join('"@'+i+'@"');});cols.forEach((c,i)=>{t=t.split('"@'+i+'@"').join('"'+c+'"');});
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(t);}
async function applyMarks(){try{const def=HEX.join()===DEFCOLS.join(),img=document.querySelector('.sb-logo-mark img'),ic=document.querySelector('link[rel="icon"][type="image/svg+xml"]');
  if(img)img.src=def?'img/orbis-mark.svg':await markSvg(HEX);if(ic)ic.href=def?'img/orbis-icon.svg':await markSvg(HEX,true);}catch(e){}}
// keep=false → preview only (nothing remembered on this computer).
function setColours(arr,keep){if(!Array.isArray(arr)||arr.length!==3||!arr.every(okHex))return false;
  HEX=arr.map(x=>x.toLowerCase());COLS=HEX.map(hexRgb);
  if(keep!==false)try{localStorage.setItem(CKEY,JSON.stringify(HEX));}catch(e){}
  applyMarks();return true;}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',applyMarks);else applyMarks();
return {start,stop,crunch,setColours,markSvg,get colours(){return HEX.slice();},defaults:DEFCOLS.slice(),bang:(x,y)=>bang(x,y),get count(){return liveN();},
  get tier(){return tier;},near:(x,y,r)=>dust.filter(d=>Math.hypot(d.x-x,d.y-y)<r).length,setTier(n){tier=Math.max(0,Math.min(TIERS.length-1,n));setCanvas();},boxes:()=>SYS.map(s=>({k:s.o.k,state:s.state,l:Math.round(s.cx-s.ex),t:Math.round(s.cy-s.ey),r:Math.round(s.cx+s.ex),b:Math.round(s.cy+s.ey)}))};
})();
