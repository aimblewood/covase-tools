// ── 48 · Date picker (new look) ─────────────────────────────────────────────────────────────────────────
// Simon, 22 Dec 2026: the browser's own calendar pop-up "visually looks different than the rest of the system".
// Every <input type="date"> keeps its own box and its own typing, but the browser's pop-up is replaced by one
// in Orbis's style, for every login (Simon, same day: "just make it live, no need to link it to the switch").
// Nothing about the boxes themselves changes: same element, same value (YYYY-MM-DD), same
// events — picking a day sets .value and fires input + change, exactly as the browser's pop-up does.
// One shared pop-up for the whole page, found by event delegation, so forms drawn later need nothing.
// Only on desktop Chromium (Edge / Chrome): phones keep their own picker, and other browsers cannot hide theirs.
// Class ok-dp on <html> is what turns it on; without it every date box is the browser's again.
(function(){
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],LONG=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const ZONE=34;   // px at the right of the box that act as the calendar button
const CH_L='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>';
const CH_R='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
function pad(n){return(n<10?'0':'')+n;}
function iso(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
function fromIso(s){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');if(!m)return null;const d=new Date(+m[1],m[2]-1,+m[3]);return d.getMonth()===m[2]-1?d:null;}
function el(tag,cls,html){const e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e;}

function dpCapable(){
  try{
    // A touch-screen laptop can report its main pointer as a finger even with a mouse attached (Simon, 22 Dec 2026:
    // "it hasnt changed"), so ask whether ANY mouse / trackpad is there, and rule phones and tablets out by name.
    const ua=navigator.userAgent||'';
    if(!/Chrome\/|Firefox\//.test(ua)||/Android|Mobile|iPhone|iPad/.test(ua))return false;
    if(window.matchMedia&&!window.matchMedia('(any-pointer:fine)').matches)return false;
    return true;
  }catch(e){return false;}
}
// Firefox (Simon's own browser, 22 Dec 2026) cannot hide its calendar button, so there the button stays Firefox's
// and only what it opens is ours: class ok-dp-ff drops our drawn icon, and the click is kept from Firefox's pop-up.
const FF=/Firefox\//.test(navigator.userAgent||'');
function dpRefresh(){const on=dpCapable();const h=document.documentElement;h.classList.toggle('ok-dp',on);h.classList.toggle('ok-dp-ff',on&&FF);if(!on)close();}

let pop=null,inp=null,view=null,focus=null;
function usable(i){return i&&i.matches&&i.matches('input[type="date"]')&&!i.disabled&&!i.readOnly;}
function inRange(d){if(!inp)return true;const s=iso(d);if(inp.min&&s<inp.min)return false;if(inp.max&&s>inp.max)return false;return true;}
function close(back){
  if(!pop)return;const i=inp;pop.remove();pop=null;inp=null;
  if(i)i.classList.remove('ok-dp-open');
  if(back&&i&&document.contains(i))i.focus();
}
function pick(d){
  const i=inp;if(!i)return;
  if(d&&!inRange(d))return;
  const v=d?iso(d):'';
  if(i.value!==v){i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));}
  close(true);
}
function place(){
  if(!pop||!inp)return;
  if(!document.contains(inp)||!inp.getClientRects().length){close();return;}
  const r=inp.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight,vw=window.innerWidth,vh=window.innerHeight;
  let left=Math.min(r.left,vw-w-8);if(left<8)left=8;
  let top=r.bottom+6;
  if(top+h>vh-8){top=r.top-h-6>=8?r.top-h-6:Math.max(8,vh-h-8);}
  pop.style.left=left+'px';pop.style.top=top+'px';
}
function draw(keep){
  const sel=fromIso(inp.value),today=new Date(),y=view.getFullYear(),m=view.getMonth();
  pop.innerHTML='';
  const head=el('div','ok-cal-head'),prev=el('button','ok-cal-nav',CH_L),next=el('button','ok-cal-nav',CH_R),mid=el('div','ok-cal-mid');
  prev.type=next.type='button';prev.setAttribute('aria-label','Previous month');next.setAttribute('aria-label','Next month');
  const ms=el('select','ok-cal-sel'),ys=el('select','ok-cal-sel');ms.setAttribute('aria-label','Month');ys.setAttribute('aria-label','Year');
  MONTHS.forEach(function(n,i){const o=el('option',null,n);o.value=i;if(i===m)o.selected=true;ms.appendChild(o);});
  const y0=Math.min(y,today.getFullYear()-10),y1=Math.max(y,today.getFullYear()+10);
  for(let yy=y0;yy<=y1;yy++){const o=el('option',null,yy);o.value=yy;if(yy===y)o.selected=true;ys.appendChild(o);}
  mid.appendChild(ms);mid.appendChild(ys);head.appendChild(prev);head.appendChild(mid);head.appendChild(next);pop.appendChild(head);
  const grid=el('div','ok-cal-grid');grid.setAttribute('role','grid');
  DAYS.forEach(function(d){grid.appendChild(el('div','ok-cal-wd',d));});
  const first=new Date(y,m,1),start=new Date(y,m,1-((first.getDay()+6)%7));
  for(let i=0;i<42;i++){
    const d=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i),b=el('button','ok-cal-day'+(d.getMonth()!==m?' is-out':''),d.getDate());
    b.type='button';b.dataset.iso=iso(d);b.tabIndex=iso(d)===iso(focus)?0:-1;
    b.setAttribute('aria-label',LONG[d.getDay()]+' '+d.getDate()+' '+MONTHS[d.getMonth()]+' '+d.getFullYear());
    b.setAttribute('aria-pressed',sel&&iso(sel)===iso(d)?'true':'false');
    if(iso(d)===iso(today))b.setAttribute('aria-current','date');
    if(!inRange(d))b.disabled=true;
    grid.appendChild(b);
  }
  pop.appendChild(grid);
  const foot=el('div','ok-cal-foot'),t=el('button','ok-cal-quiet','Today'),c=el('button','ok-cal-quiet','Clear');t.type=c.type='button';
  if(!inRange(today))t.disabled=true;
  foot.appendChild(t);foot.appendChild(c);pop.appendChild(foot);
  prev.onclick=function(){go(new Date(y,m-1,1),'prev');};next.onclick=function(){go(new Date(y,m+1,1),'next');};
  ms.onchange=function(){go(new Date(y,+ms.value,1),'ms');};ys.onchange=function(){go(new Date(+ys.value,m,1),'ys');};
  t.onclick=function(){pick(new Date());};c.onclick=function(){pick(null);};
  if(keep==='prev')prev.focus();else if(keep==='next')next.focus();else if(keep==='ms')ms.focus();else if(keep==='ys')ys.focus();
  else if(keep==='day'){const f=pop.querySelector('.ok-cal-day[tabindex="0"]');if(f)f.focus();}
  place();
}
function go(firstOfMonth,keep){view=firstOfMonth;const last=new Date(view.getFullYear(),view.getMonth()+1,0).getDate();focus=new Date(view.getFullYear(),view.getMonth(),Math.min(focus.getDate(),last));draw(keep);}
function move(days){focus=new Date(focus.getFullYear(),focus.getMonth(),focus.getDate()+days);view=new Date(focus.getFullYear(),focus.getMonth(),1);draw('day');}
function open(i,byKey){
  if(pop)close();
  if(!usable(i))return;
  inp=i;focus=fromIso(i.value)||new Date();
  if(!inRange(focus)){const lim=fromIso(i.min&&iso(focus)<i.min?i.min:i.max);if(lim)focus=lim;}
  view=new Date(focus.getFullYear(),focus.getMonth(),1);
  pop=el('div','ok-cal no-ico');pop.setAttribute('role','dialog');pop.setAttribute('aria-label','Choose a date');
  document.body.appendChild(pop);i.classList.add('ok-dp-open');
  pop.addEventListener('click',function(e){const b=e.target.closest('.ok-cal-day');if(b&&!b.disabled)pick(fromIso(b.dataset.iso));});
  pop.addEventListener('keydown',function(e){
    if(e.key==='Tab'){   // keep Tab inside the pop-up
      const f=[].slice.call(pop.querySelectorAll('button:not([disabled]):not([tabindex="-1"]),select'));if(!f.length)return;
      const at=f.indexOf(document.activeElement);e.preventDefault();f[(at+(e.shiftKey?-1:1)+f.length)%f.length].focus();return;}
    if(!e.target.classList.contains('ok-cal-day'))return;
    const k={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
    if(k){e.preventDefault();move(k);}
    else if(e.key==='Home'){e.preventDefault();move(-((focus.getDay()+6)%7));}
    else if(e.key==='End'){e.preventDefault();move(6-((focus.getDay()+6)%7));}
    else if(e.key==='PageUp'||e.key==='PageDown'){e.preventDefault();const s=e.key==='PageUp'?-1:1,t=new Date(focus.getFullYear(),focus.getMonth()+s,1),last=new Date(t.getFullYear(),t.getMonth()+1,0).getDate();focus=new Date(t.getFullYear(),t.getMonth(),Math.min(focus.getDate(),last));view=t;draw('day');}
  });
  draw(byKey?'day':null);
}
function inZone(i,e){const r=i.getBoundingClientRect();return e.clientX>=r.right-ZONE&&e.clientX<=r.right;}

// the calendar end of the box is the button
document.addEventListener('mousedown',function(e){
  if(pop&&!pop.contains(e.target)&&e.target!==inp){
    // a click on the dimmed backdrop only closes the calendar — it must not also close the window behind it
    if(e.target.classList&&e.target.classList.contains('modal-overlay')){
      const eat=function(ev){ev.stopPropagation();ev.preventDefault();};
      document.addEventListener('click',eat,{capture:true,once:true});setTimeout(function(){document.removeEventListener('click',eat,true);},600);
    }
    close();
  }
  if(!document.documentElement.classList.contains('ok-dp'))return;
  const i=e.target;if(e.button!==0||!usable(i)||!inZone(i,e))return;
  e.preventDefault();
  if(pop&&inp===i){close(true);return;}
  i.focus();open(i,false);
},true);
document.addEventListener('click',function(e){
  if(!FF||!document.documentElement.classList.contains('ok-dp'))return;
  const i=e.target;if(!usable(i)||!inZone(i,e))return;
  e.preventDefault();e.stopPropagation();   // capture phase: Firefox's own button never hears the click
},true);
document.addEventListener('mousemove',function(e){
  if(!document.documentElement.classList.contains('ok-dp'))return;
  const i=e.target;if(!i||!i.matches||!i.matches('input[type="date"]'))return;
  i.style.cursor=usable(i)&&inZone(i,e)?'pointer':'';
},true);
// keyboard: Alt+Down or F4 in the box opens it (the browser's own shortcut for its pop-up); Escape closes
document.addEventListener('keydown',function(e){
  if(pop&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}   // capture phase: the window behind stays open
  if(!document.documentElement.classList.contains('ok-dp'))return;
  const i=e.target;if(!usable(i))return;
  if((e.key==='ArrowDown'&&e.altKey)||e.key==='F4'||(e.key===' '&&!e.ctrlKey&&!e.metaKey)){e.preventDefault();if(pop&&inp===i)close(true);else open(i,true);}
  else if(pop&&inp===i&&e.key==='Tab')close();
},true);
// typing in the box while the pop-up is open: follow it
document.addEventListener('input',function(e){if(pop&&e.target===inp&&e.isTrusted){const d=fromIso(inp.value);if(d){focus=d;view=new Date(d.getFullYear(),d.getMonth(),1);draw(null);}}},true);
window.addEventListener('resize',function(){if(pop)place();});
document.addEventListener('scroll',function(e){if(pop&&!pop.contains(e.target))place();},true);

window.dpRefresh=dpRefresh;window.dpOpen=function(i){open(i,false);};window.dpClose=function(){close();};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',dpRefresh);else dpRefresh();
})();
