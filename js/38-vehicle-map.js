// ─── LAST KNOWN LOCATION ON A MAP ───
// Simon, 14 Dec 2026 ("which third-party map looks best" → Mapbox, then he sent a key).
// A connected car that reports its position gets a map on the record's Summary, drawn
// in ORBIS colours (a Day and a Night look), with the ORBIS ring as the pin.
//   * The key is Mapbox's public kind (pk.…), kept in Shared service keys
//     (covase_app_settings browser_keys.mapbox_key → localStorage covase_mapbox_key).
//     It is never in this repo.  No key, no map: the plain figure and Map link stay.
//   * The look is Mapbox's own light / dark base, recoloured here once the style has
//     loaded (cxmBrand) — no custom style has to be kept in Mapbox Studio.
//   * One map is made per car and position and re-used while the record is re-drawn,
//     so tab changes and quiet refreshes do not count as new map views.
//   * Only the map pictures round the position are asked for.  The street name is NOT
//     looked up (that would send the exact position to Mapbox; to agree with Alan first).
//   * It is the last place the car reported, never a live track (see 37-connected-cars.js).
const CXM_VER='3.37.0';
const CXM_CDN='https://api.mapbox.com/mapbox-gl-js/v'+CXM_VER+'/mapbox-gl';
const CXM_STYLE={day:'mapbox://styles/mapbox/light-v11',night:'mapbox://styles/mapbox/dark-v11'};
const CXM_PAL={
  day:{land:'#eef0f6',land2:'#e9ebf3',park:'#e4f0da',bld:'#dcdeeb',water:'#b3ebe6',case:'#cfd0e2',road:'#bcbdd8',major:'#9a99c8',aRoad:'#4e4c86',label:'#666880',halo:'#eef0f6',waterLabel:'#2f9c94',place:'#2f2d6b',line:'#c5c6d4',aero:'#dfe0ea'},
  night:{land:'#1d1b47',land2:'#201e4d',park:'#1f2c55',bld:'#232159',water:'#1a4f5e',case:'#17163c',road:'#3d3b7c',major:'#5856a6',aRoad:'#0b8e8a',label:'#8f8ec4',halo:'#1d1b47',waterLabel:'#19b3aa',place:'#c9c8f0',line:'#3f3d86',aero:'#29275e'}
};
const CXM_GREEN=['park','pitch','grass','wood','scrub','cemetery','agriculture','golf_course','garden','national_park'];
const CXM_AROAD=['motorway','motorway_link','trunk','trunk_link','primary','primary_link'];
let cxm=null;          // {key, el, map, mode}
let cxmLib=null;       // the library, loading or loaded
let cxmFailed=false;   // the library could not be loaded on this visit

function cxmKey(){try{return (localStorage.getItem('covase_mapbox_key')||'').trim();}catch(e){return '';}}
function cxmMode(){try{return localStorage.getItem('covase_cx_map')==='night'?'night':'day';}catch(e){return 'day';}}
// The car's newest position, as numbers, with its heading when the car sends one.
function cxmLoc(){
  if(typeof vrData==='undefined'||!vrData)return null;
  const L={};cxLatest(vrData.readings||[]).forEach(r=>{L[r.data_point]=r;});
  const r=L.location;if(!r)return null;
  const m=/^\s*(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(r.value_text||'');if(!m)return null;
  const lat=Number(m[1]),lng=Number(m[2]);if(!(Math.abs(lat)<=90&&Math.abs(lng)<=180))return null;
  const h=L.location_heading&&L.location_heading.value_num!=null?Number(L.location_heading.value_num):null;
  return {lat,lng,r,heading:h!=null&&isFinite(h)?((h%360)+360)%360:null};
}
function cxMapOn(){return !!(cxmKey()&&!cxmFailed&&cxmLoc());}
function cxmFacing(h){return 'facing '+['north','north-east','east','south-east','south','south-west','west','north-west'][Math.round(h/45)%8];}

// What the record's Summary draws: a place for the map, and the figure itself underneath.
function cxMapHtml(){
  if(!cxMapOn())return '';
  const p=cxmLoc();
  return `<div class="detail-section-head">Last known location</div>
    <div class="cxm-slot" id="cxm-slot"></div>
    <div class="cxm-under"><span>${cxCue(p.r,esc(cxValue(p.r)))}${p.heading!=null?' · '+cxmFacing(p.heading):''} · the last place the car reported, not a live track</span>${cxMapLink(p.r)}</div>`;
}
function cxmLoad(){
  if(cxmLib)return cxmLib;
  cxmLib=new Promise((res,rej)=>{
    if(window.mapboxgl)return res();
    const css=document.createElement('link');css.rel='stylesheet';css.href=CXM_CDN+'.css';document.head.appendChild(css);
    const s=document.createElement('script');s.src=CXM_CDN+'.js';s.onload=()=>window.mapboxgl?res():rej(new Error('no map library'));s.onerror=()=>rej(new Error('no map library'));document.head.appendChild(s);
  });
  return cxmLib;
}
// Mapbox's light / dark base, turned into ORBIS colours.  Each change is tried on its own:
// a layer the base no longer has, or a property it will not take, is simply left as it is.
function cxmBrand(map,mode){
  const P=CXM_PAL[mode]||CXM_PAL.day;let layers=[];
  try{layers=(map.getStyle()||{}).layers||[];}catch(e){return;}
  layers.forEach(l=>{
    const id=l.id,sl=l['source-layer']||'',t=l.type;
    const paint=(k,v)=>{try{map.setPaintProperty(id,k,v);}catch(e){}};
    const hide=()=>{try{map.setLayoutProperty(id,'visibility','none');}catch(e){}};
    if(t==='background')paint('background-color',P.land);
    else if(t==='fill'){
      if(sl==='water')paint('fill-color',P.water);
      else if(sl==='building'){paint('fill-color',P.bld);paint('fill-outline-color',P.bld);}
      else if(sl==='landuse'||sl==='landuse_overlay')paint('fill-color',['match',['get','class'],CXM_GREEN,P.park,P.land2]);
      else if(sl==='landcover'||/park/.test(id))paint('fill-color',P.park);
      else if(sl==='aeroway')paint('fill-color',P.aero);
      else if(sl==='road')paint('fill-color',P.road);
      else paint('fill-color',P.land);
    }else if(t==='line'){
      if(sl==='waterway')paint('line-color',P.water);
      else if(sl==='road')paint('line-color',/case/.test(id)?P.case:['match',['get','class'],CXM_AROAD,P.aRoad,['secondary','tertiary'],P.major,P.road]);
      else if(sl==='building')paint('line-color',P.bld);
      else if(sl==='aeroway')paint('line-color',P.aero);
      else paint('line-color',P.line);
    }else if(t==='symbol'){
      if(sl==='poi_label'||sl==='airport_label'||sl==='transit_stop_label')return hide();
      paint('text-color',/water/.test(id)||sl==='natural_label'?P.waterLabel:sl==='place_label'?P.place:P.label);
      paint('text-halo-color',P.halo);
    }
  });
}
function cxmPinHtml(p,stale){
  return `<div class="cxm-pin${stale?' stale':''}"><span class="cxm-glow"></span>${p.heading!=null?`<span class="cxm-wedge" style="transform:rotate(${Math.round(p.heading)}deg)"></span>`:''}
    <span class="cxm-disc"><svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="7.2" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.4"/><circle class="b" cx="20.1" cy="9.9" r="3.2"/></svg></span></div>`;
}
function cxmCard(p){return `<div class="cxm-l">Last heard from here</div><div class="cxm-t">${cxCue(p.r,esc(cxWhen(p.r.taken_at)))}</div><div class="cxm-a">${esc(cxAgo(p.r.taken_at))}</div>`;}
function cxmSetMode(mode){
  mode=mode==='night'?'night':'day';
  try{localStorage.setItem('covase_cx_map',mode);}catch(e){}
  if(!cxm)return;
  cxm.el.classList.toggle('night',mode==='night');
  cxm.el.querySelectorAll('.cxm-sw button').forEach(b=>b.classList.toggle('on',b.dataset.m===mode));
  if(cxm.map&&cxm.mode!==mode){cxm.mode=mode;const map=cxm.map;try{map.setStyle(CXM_STYLE[mode],{diff:false});map.once('idle',()=>{if(cxm&&cxm.map===map&&cxm.mode===mode)cxmBrand(map,mode);});}catch(e){}}
}
// Why there is no map, in words, so a screenshot says what to put right.
function cxmFail(el,why){
  const t={key:'Mapbox did not accept the map key. An admin can check it in Settings, under Shared service keys.',
    site:'Mapbox refused the map key. The key may be limited to other web addresses, or the Mapbox account may need attention.',
    gl:'This browser could not draw the map. It needs graphics acceleration, which is switched off or busy here. Closing other tabs or restarting the browser usually brings it back.'}[why]||'The map could not be shown just now.';
  const m=el.querySelector('.cxm-msg span');if(m)m.textContent=t+' The position is below.';
  el.classList.add('err');
}
function cxmDrop(){if(cxm){if(cxm.full)cxmFull(false);try{cxm.map&&cxm.map.remove();}catch(e){}try{cxm.el.remove();}catch(e){}cxm=null;}}
// Full screen: the same map (no new map view) is lifted out of the record to fill the window,
// and put back where it was.  Esc or the Close button leaves it.  While it fills the window the
// wheel zooms without Ctrl, since there is no page behind it to scroll.
function cxmFull(on){
  if(!cxm||!!cxm.full===!!on)return;
  const el=cxm.el,b=el.querySelector('.cxm-fs');
  cxm.full=!!on;el.classList.toggle('full',!!on);
  if(on)document.body.appendChild(el);
  else{const slot=document.getElementById('cxm-slot');if(slot)slot.appendChild(el);else el.remove();}
  document.documentElement.classList.toggle('cxm-fullon',!!on);
  if(b){const t=on?'Close full screen':'Full screen';b.title=t;b.setAttribute('aria-label',t);}
  const map=cxm.map;
  if(map){try{const c=map.getCenter();if(map.setCooperativeGestures)map.setCooperativeGestures(!on);map.resize();map.setCenter(c);}catch(e){}}
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&cxm&&cxm.full){e.preventDefault();e.stopImmediatePropagation();cxmFull(false);}},true);
// Called each time the record is drawn.  Puts the one map we hold into the new page, or makes it.
function cxMapMount(){
  const slot=document.getElementById('cxm-slot');if(!slot)return;
  const p=cxmLoc();if(!p||!cxmKey()){slot.remove();return;}
  const key=[typeof vrId!=='undefined'?vrId:'',p.lat,p.lng,p.heading].join('|');
  const stale=(Date.now()-new Date(p.r.taken_at).getTime())/864e5>CX_STALE_DAYS;
  if(cxm&&cxm.key===key){
    if(!cxm.full)slot.appendChild(cxm.el);cxm.el.querySelector('.cxm-card').innerHTML=cxmCard(p);
    try{cxm.map&&cxm.map.resize();}catch(e){}
    return;
  }
  cxmDrop();
  const mode=cxmMode(),el=document.createElement('div');
  el.className='cxm-box'+(mode==='night'?' night':'');
  el.innerHTML=`<div class="cxm-map"></div><div class="cxm-card">${cxmCard(p)}</div>
    <div class="cxm-ctl"><button type="button" class="cxm-fs" data-fs="1" title="Full screen" aria-label="Full screen"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="o" d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9.4 6.6M2.5 13.5l4.1-4.1"/><path class="c" d="M13.5 6.5h-4v-4M2.5 9.5h4v4M9.5 6.5l4-4M6.5 9.5l-4 4"/></svg><span>Close</span></button><div class="cxm-sw"><button type="button" data-m="day" class="${mode==='day'?'on':''}">Day</button><button type="button" data-m="night" class="${mode==='night'?'on':''}">Night</button></div>
    <div class="cxm-zoom"><button type="button" data-z="1" aria-label="Zoom in">+</button><button type="button" data-z="-1" aria-label="Zoom out">−</button></div></div>
    <div class="cxm-note"></div><div class="cxm-msg"><span></span></div>`;
  el.addEventListener('click',ev=>{
    const b=ev.target.closest('button');if(!b)return;
    if(b.dataset.fs)cxmFull(!(cxm&&cxm.full));
    else if(b.dataset.m)cxmSetMode(b.dataset.m);
    else if(b.dataset.z&&cxm&&cxm.map){try{Number(b.dataset.z)>0?cxm.map.zoomIn():cxm.map.zoomOut();}catch(e){}}
  });
  slot.appendChild(el);
  const mine=cxm={key,el,map:null,mode};
  cxmLoad().then(()=>{
    if(cxm!==mine)return;
    const gl=window.mapboxgl;
    try{
      gl.accessToken=cxmKey();
      const map=new gl.Map({container:el.querySelector('.cxm-map'),style:CXM_STYLE[mine.mode],center:[p.lng,p.lat],zoom:15,minZoom:4,maxZoom:18,
        dragRotate:false,pitchWithRotate:false,cooperativeGestures:true,attributionControl:true});
      mine.map=map;
      try{map.touchZoomRotate.disableRotation();}catch(e){}
      // On a narrow screen the card sits over the middle: show the pin lower down.
      if(el.clientWidth<480){try{map.jumpTo({center:[p.lng,p.lat],padding:{top:90,bottom:0,left:0,right:0}});}catch(e){}}
      map.on('style.load',()=>{mine.drawn=true;cxmBrand(map,mine.mode);});
      // Only a refusal before the map has ever drawn blanks it: one refused picture
      // on a map that is already showing is left alone.
      map.on('error',e=>{const st=e&&e.error&&e.error.status;if(st!==401&&st!==403)return;
        if(!mine.drawn)cxmFail(el,st===401?'key':'site');
        // The frame drew (often from the browser's own saved copy) but the pictures are refused: say so over the blank map.
        else{const n=el.querySelector('.cxm-note');if(n){n.textContent=st===401?'Mapbox is not accepting the map key, so the streets cannot be drawn. An admin can check the key in the Mapbox account.':'Mapbox is refusing the map key, so the streets cannot be drawn. The key may be limited to other web addresses, or the Mapbox account may need attention.';el.classList.add('warn');}}});
      map.on('data',e=>{if(e&&e.dataType==='source'&&e.tile&&el.classList.contains('warn'))el.classList.remove('warn');});
      const pin=document.createElement('div');pin.innerHTML=cxmPinHtml(p,stale);
      new gl.Marker({element:pin.firstElementChild,anchor:'center'}).setLngLat([p.lng,p.lat]).addTo(map);
    }catch(e){cxmFail(el,/webgl/i.test(String(e&&e.message||e))?'gl':'');}
  }).catch(()=>{
    // No library (offline, blocked): say nothing, leave the figure and its Map link.
    cxmFailed=true;cxmLib=null;if(cxm===mine)cxm=null;
    const s=document.getElementById('cxm-slot');if(s)s.remove();
  });
}
