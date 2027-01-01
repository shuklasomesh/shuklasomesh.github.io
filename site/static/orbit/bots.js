// The coworkers as characters: original SVG, used by the home page, /hire/ and the app (one file, so they never drift apart).
/* ---- the coworkers: original SVG characters, drawn once per spot ---- */
export const PAL = {
 chief:{c:'#2B3A5E',d:'#131B30',a:'#F2C14E'},
 builder:{c:'#5B9A1E',d:'#3F6D12',a:'#FFC531'},
 orbit:{c:'#3D6AF2',d:'#2447B8',a:'#F5B83D'}, radar:{c:'#F0662E',d:'#C2410C',a:'#FDE68A'},
 writer:{c:'#8B5CF6',d:'#6D28D9',a:'#F5C451'}, inbox:{c:'#14A394',d:'#0F766E',a:'#FFFFFF'},
 cite:{c:'#1597BB',d:'#0B6480',a:'#FFE08A'}, knot:{c:'#B0703A',d:'#74451F',a:'#FFD9A8'}, spark:{c:'#EC4899',d:'#BE185D',a:'#FBCFE8'}, ping:{c:'#22A45D',d:'#136B3B',a:'#D9FBE6'},
 browser:{c:'#1C86A8',d:'#0B3F52',a:'#FFD25E'},
 bridge:{c:'#2F6BFF',d:'#143FC2',a:'#CFE0FF'},
 mingle:{c:'#D99A06',d:'#8A5A00',a:'#FFF1C2'},
 relay:{c:'#D6455D',d:'#8E1F35',a:'#FFD7DE'},
 penny:{c:'#2B8A57',d:'#12492C',a:'#FFCF4D'}, patch:{c:'#4C5B73',d:'#232E40',a:'#6EE7C8'},
 custom:{c:'#3B3F49',d:'#14161B',a:'#7D9BFF'}, auto:{c:'#F59E0B',d:'#B45309',a:'#FCD34D'}, mkt:{c:'#EC4899',d:'#BE185D',a:'#FBCFE8'}
};
function acc(kind,p){
 switch(kind){
  case 'chief': return `<path d="M28 26 q2 -22 32 -22 q30 0 32 22 Z" fill="${p.d}"/><rect x="26" y="21" width="68" height="9" rx="4" fill="${p.a}"/><path d="M60 7 l1.900 3.900 4.300 .6 -3.100 3 .8 4.300 -3.900 -2 -3.900 2 .8 -4.300 -3.100 -3 4.300 -.6Z" fill="${p.a}"/>`;
  case 'builder': return `<path d="M30 28 a30 25 0 0 1 60 0 Z" fill="${p.a}"/><path d="M54 4 h12 v22 h-12 Z" fill="#E5A60B"/><rect x="22" y="24" width="76" height="7" rx="3.5" fill="#E5A60B"/>`;
  case 'orbit': {
   return `<line x1="60" y1="26" x2="60" y2="12" stroke="${p.d}" stroke-width="3" stroke-linecap="round"/>
   <g transform="rotate(-16 60 9)"><path d="M41 9 a19 5.5 0 1 0 38 0 a19 5.5 0 1 0 -38 0" fill="none" stroke="${p.a}" stroke-width="2.2"/>
   <circle cx="60" cy="9" r="5.5" fill="${p.c}" stroke="${p.d}" stroke-width="1.5"/>
   <circle cx="41" cy="9" r="3" fill="${p.a}"><animateMotion dur="2.8s" begin="indefinite" path="M0 0a19 5.5 0 1 0 38 0a19 5.5 0 1 0 -38 0"/></circle></g>`; }
  case 'browser': return `<path d="M50 -8 v30 l7.5 -7 5 11 6 -2.7 -5 -10.8 h10.5 Z" fill="${p.a}" stroke="${p.d}" stroke-width="2.2" stroke-linejoin="round"/>`;
  case 'radar': return `<line x1="60" y1="26" x2="60" y2="14" stroke="${p.d}" stroke-width="3" stroke-linecap="round"/>
   <path class="sig" d="M46 -2 q14 -10 28 0" fill="none" stroke="${p.c}" stroke-width="2" stroke-linecap="round"/>
   <path class="sig s2" d="M40 -8 q20 -14 40 0" fill="none" stroke="${p.c}" stroke-width="2" stroke-linecap="round"/>
   <g class="dish"><path d="M46 4 q14 16 28 0 Z" fill="${p.a}" stroke="${p.d}" stroke-width="2" stroke-linejoin="round"/><line x1="60" y1="10" x2="60" y2="2" stroke="${p.d}" stroke-width="2"/><circle cx="60" cy="1.5" r="2.2" fill="${p.d}"/></g>`;
  case 'bridge': return `<path d="M34 26 C44 -8 76 -8 86 26" fill="none" stroke="${p.d}" stroke-width="4" stroke-linecap="round"/><path d="M47 9v15M60 1v23M73 9v15" stroke="${p.a}" stroke-width="3.4" stroke-linecap="round"/>`;
  case 'writer': return `<ellipse cx="52" cy="27" rx="30" ry="10" fill="${p.d}"/><circle cx="62" cy="17" r="3.5" fill="${p.d}"/>
   <g><rect x="0" y="96" width="28" height="34" rx="3" fill="#fff" stroke="#DDD6CA"/>
   <line class="line1" x1="5" y1="106" x2="21" y2="106" stroke="#9AA0AE" stroke-width="2" stroke-linecap="round"/>
   <line class="line2" x1="5" y1="113" x2="17" y2="113" stroke="#9AA0AE" stroke-width="2" stroke-linecap="round"/>
   <line x1="5" y1="120" x2="19" y2="120" stroke="#E3DFD7" stroke-width="2" stroke-linecap="round"/></g>`;
  case 'inbox': return `<circle cx="60" cy="20" r="4" fill="${p.d}"/><line x1="60" y1="26" x2="60" y2="22" stroke="${p.d}" stroke-width="3"/>
   <g class="env"><rect x="51" y="0" width="18" height="13" rx="2" fill="#fff" stroke="${p.d}" stroke-width="1.5"/><path d="M51.5 1 l8.5 6.5 l8.5 -6.5" fill="none" stroke="${p.d}" stroke-width="1.5"/></g>`;
  case 'custom': return `<line x1="60" y1="26" x2="60" y2="16" stroke="${p.d}" stroke-width="3"/><path d="M60 2v14M53 9h14" stroke="${p.a}" stroke-width="4" stroke-linecap="round"/>`;
  case 'auto': return `<line x1="60" y1="26" x2="60" y2="18" stroke="${p.d}" stroke-width="3"/>
   <g class="gear"><circle cx="60" cy="11" r="8.5" fill="none" stroke="${p.a}" stroke-width="5" stroke-dasharray="3.4 2.3"/><circle cx="60" cy="11" r="5.5" fill="${p.a}"/><circle cx="60" cy="11" r="2" fill="#1C1E24"/></g>`;
  case 'cite': return `<line x1="60" y1="26" x2="60" y2="18" stroke="${p.d}" stroke-width="3"/><g class="env still"><rect x="42" y="-6" width="36" height="22" rx="8" fill="${p.a}" stroke="${p.d}" stroke-width="2"/><path d="M52 10 q-3 -1 -3 -5 q0 -4 5 -5 M64 10 q-3 -1 -3 -5 q0 -4 5 -5" fill="none" stroke="${p.d}" stroke-width="3" stroke-linecap="round"/></g>`;
  case 'knot': return `<line x1="60" y1="26" x2="60" y2="18" stroke="${p.d}" stroke-width="3"/><g transform="rotate(-18 60 8)" fill="none" stroke-width="4.5"><rect x="38" y="1" width="25" height="14" rx="7" stroke="${p.a}"/><rect x="57" y="1" width="25" height="14" rx="7" stroke="${p.d}"/><path d="M57 1.500 h-1" stroke="${p.a}"/></g>`;
  case 'ping': return `<line x1="60" y1="26" x2="60" y2="18" stroke="${p.d}" stroke-width="3"/><path d="M44 -6 h32 a7 7 0 0 1 7 7 v7 a7 7 0 0 1 -7 7 h-20 l-8 6 v-6 h-4 a7 7 0 0 1 -7 -7 v-7 a7 7 0 0 1 7 -7Z" fill="${p.a}" stroke="${p.d}" stroke-width="2" stroke-linejoin="round"/><g class="dots" fill="${p.d}"><circle cx="50" cy="5" r="2.400"/><circle cx="60" cy="5" r="2.400"/><circle cx="70" cy="5" r="2.400"/></g>`;
  case 'penny': return `<line x1="60" y1="26" x2="60" y2="18" stroke="${p.d}" stroke-width="3"/><g class="env"><circle cx="60" cy="5" r="13" fill="${p.a}" stroke="#A86E00" stroke-width="2.5"/><circle cx="60" cy="5" r="8.500" fill="none" stroke="#A86E00" stroke-width="1.5" opacity=".55"/><path d="M56 1h8M56 4.500h8M57 1c6 0 6 7 0 7l5 4" fill="none" stroke="#7A4F00" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  case 'patch': return `<path d="M28 27 a32 24 0 0 1 64 0 Z" fill="${p.d}"/><path d="M84 25 h22 a4 4 0 0 1 0 7 h-24 Z" fill="${p.a}"/><path class="sig" d="M48 14 l-6 5 6 5 M72 14 l6 5 -6 5 M63 12 l-6 14" fill="none" stroke="${p.a}" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`;
  case 'relay': return `<path d="M15 52 v-10 a45 40 0 0 1 90 0 v10" fill="none" stroke="${p.d}" stroke-width="6" stroke-linecap="round"/><path class="sig" d="M50 -5 q10 -7 20 0" fill="none" stroke="${p.c}" stroke-width="2" stroke-linecap="round"/>`;
  case 'mingle': return `<line x1="60" y1="26" x2="60" y2="19" stroke="${p.d}" stroke-width="3"/><path d="M38 -6 h24 a6 6 0 0 1 6 6 v5 a6 6 0 0 1 -6 6 h-14 l-6 5 v-5 h-4 a6 6 0 0 1 -6 -6 v-5 a6 6 0 0 1 6 -6Z" fill="${p.a}" stroke="${p.d}" stroke-width="2" stroke-linejoin="round"/><g class="talk"><path d="M68 2 h16 a6 6 0 0 1 6 6 v3 a6 6 0 0 1 -6 6 h-1 v5 l-6 -5 h-9 a6 6 0 0 1 -6 -6 v-3 a6 6 0 0 1 6 -6Z" fill="${p.c}" stroke="${p.d}" stroke-width="2" stroke-linejoin="round"/></g><path d="M42 1 h16 M42 6 h9" stroke="${p.d}" stroke-width="2" stroke-linecap="round"/>`;
  case 'spark': case 'mkt': return `<line x1="60" y1="26" x2="60" y2="16" stroke="${p.d}" stroke-width="3"/><path d="M60 6 l2.2 4.6 5 .7 -3.6 3.5 .9 5 -4.5 -2.4 -4.5 2.4 .9 -5 -3.6 -3.5 5 -.7Z" fill="${p.a}"/>`;
 } return '';
}
function front(kind,p){
 if(kind==='relay') return `<rect x="8" y="44" width="14" height="28" rx="7" fill="${p.a}" stroke="${p.d}" stroke-width="2"/><rect x="98" y="44" width="14" height="28" rx="7" fill="${p.a}" stroke="${p.d}" stroke-width="2"/><path d="M105 72 q0 16 -26 15" fill="none" stroke="${p.d}" stroke-width="3" stroke-linecap="round"/><circle cx="77" cy="87" r="4.5" fill="${p.a}" stroke="${p.d}" stroke-width="2"/>`;
 if(kind==='inbox') return `<path d="M30 112 h60 l-7 20 h-46 Z" fill="#fff" stroke="${p.d}" stroke-width="2" stroke-linejoin="round"/><path d="M36 118 h48" stroke="#E3DFD7" stroke-width="2"/>`;
 if(kind==='mkt'||kind==='spark') return `<g><path d="M4 100 l18 -8 v28 l-18 -8 Z" fill="${p.a}" stroke="${p.d}" stroke-width="1.5" stroke-linejoin="round"/>
   <path class="sound" d="M-2 102 q-5 4 0 8" fill="none" stroke="${p.a}" stroke-width="2" stroke-linecap="round"/><path class="sound s2" d="M-7 99 q-8 7 0 14" fill="none" stroke="${p.a}" stroke-width="2" stroke-linecap="round"/></g>`;
 return '';
}
/* the ones you make yourself: the same body, your colour */
const LOOK = { ink:['#3B3F49','#14161B','#7D9BFF'], cobalt:['#3D6AF2','#2447B8','#FFC531'], teal:['#14A394','#0F766E','#FFE08A'], violet:['#8B5CF6','#6D28D9','#A7F3D0'], coral:['#F0662E','#C2410C','#FDE68A'], amber:['#F0A00C','#A65508','#93C5FD'], pink:['#EC4899','#BE185D','#FDE68A'] };
export function bot(kind, ghost, opt = {}){
 const mine = LOOK[opt.look]; const real = mine ? {c:mine[0],d:mine[1],a:mine[2]} : PAL[kind] || PAL.custom; const mark = opt.letter || kind[0];
 const p = ghost ? {c:'#3A3E48',d:'#2C3038',a:real.c} : real;
 const pencil = kind==='writer' ? `<g class="pencil"><rect x="93" y="98" width="5" height="22" rx="1.5" fill="${p.a}" transform="rotate(28 95 110)"/><path d="M101 118 l3 6 -5 -2Z" fill="#14161B" transform="rotate(28 95 110)"/></g>` : '';
 const eye = ghost ? real.c : '#fff';
 return `<svg viewBox="-10 -14 140 166" aria-hidden="true" focusable="false">
  <ellipse class="shadow" cx="60" cy="144" rx="30" ry="4.5" fill="#14161B" opacity="${ghost?'.35':'.13'}"/>
  <g class="bob">
   ${acc(kind,p)}
   <rect x="22" y="92" width="14" height="30" rx="7" fill="${p.d}"/>
   <g class="arm-r"><rect x="84" y="92" width="14" height="30" rx="7" fill="${p.d}"/>${pencil}</g>
   <rect x="32" y="84" width="56" height="52" rx="20" fill="${p.d}"/>
   <rect x="46" y="100" width="28" height="18" rx="6" fill="#fff" opacity="${ghost?'.1':'.92'}"/>
   <text x="60" y="113.5" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-size="10" font-weight="600" fill="${ghost?real.c:p.d}">${ghost?'?':String(mark).toUpperCase().replace(/[^\p{L}\p{N}]/gu,'')}</text>
   <rect x="18" y="24" width="84" height="66" rx="30" fill="${p.c}"/>
   <rect x="22" y="27" width="40" height="10" rx="5" fill="#fff" opacity="${ghost?'.06':'.18'}"/>
   <rect x="28" y="36" width="64" height="40" rx="17" fill="#14161B"/>
   <g class="eyes${ghost?' glow':''}"><ellipse cx="47" cy="55" rx="7" ry="8" fill="${eye}"/><ellipse cx="73" cy="55" rx="7" ry="8" fill="${eye}"/>
    <g class="pupils"><circle cx="47" cy="56" r="3.4" fill="#14161B"/><circle cx="73" cy="56" r="3.4" fill="#14161B"/><circle cx="48.4" cy="54.4" r="1.1" fill="#fff"/><circle cx="74.4" cy="54.4" r="1.1" fill="#fff"/></g></g>
   ${ghost?'':`<path d="M54 67 q6 5 12 0" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="35" cy="66" r="3" fill="#FF8FA3" opacity=".55"/><circle cx="85" cy="66" r="3" fill="#FF8FA3" opacity=".55"/>`}
   ${front(kind,p)}
  </g></svg>`;
}

/* fill every <span class="bot" data-bot="orbit"> inside root */
export function mountBots(root = document){
 root.querySelectorAll('.bot[data-bot]').forEach(el => { if (el.firstElementChild) return; el.innerHTML = bot(el.dataset.bot, el.dataset.ghost === '1', { look: el.dataset.look, letter: el.dataset.letter }); });
}
/* they look at you: call once per page; works for characters added later too */
let woken = false;
export function wakeBots(){
 if (woken) return; woken = true;
 if (matchMedia('(prefers-reduced-motion: reduce)').matches) { document.querySelectorAll('.bot svg').forEach(s => s.pauseAnimations && s.pauseAnimations()); return; }
 let px = 0, py = 0, queued = false, turn = 0;
 const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; };
 const big = () => { for (const b of document.querySelectorAll('.bot:not([data-w])')) { const w = b.getBoundingClientRect().width; if (w) { b.dataset.w = Math.round(w); b.classList.toggle('big', w >= 54 && !b.closest('svg')); } } }; big(); // a small one does not float: nobody sees it, and it would keep the page busy
 const some = () => { const all = [...document.querySelectorAll('.bot.big')].filter(seen); return all[Math.floor(Math.random() * all.length)]; };
 const go = (b, c, ms) => { if (!b) return; b.classList.remove(c); b.classList.add(c); if (c === 'act') b.querySelector('animateMotion')?.beginElement(); setTimeout(() => b.classList.remove(c), ms); };
 const stages = () => { for (const s of document.querySelectorAll('svg.scene, svg.scope, .scope svg')) { const wake = () => { s.acwAt = Date.now(); s.classList.remove('rest'); s.unpauseAnimations(); }; if (!s.acwAt) { wake(); (s.parentElement || s).addEventListener('pointerenter', wake); } else if (Date.now() - s.acwAt > 12_000 && !s.classList.contains('rest')) { s.classList.add('rest'); s.pauseAnimations(); } } }; // a big drawing lives for a while, then rests until the mouse comes
 setInterval(() => { if (document.hidden) return; stages(); big(); go(some(), 'blink', 260); if (++turn % 7 === 2) go(some(), 'act', 3000); }, 1500);
 const look = () => {
  queued = false;
  for (const p of document.querySelectorAll('.bot .pupils')){
   const r = p.ownerSVGElement.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
   const dx = px - (r.left + r.width/2), dy = py - (r.top + r.height*.42), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d/260);
   p.setAttribute('transform', `translate(${(dx/d*3.2*k).toFixed(2)} ${(dy/d*2.6*k).toFixed(2)})`);
  }
 };
 addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; px = e.clientX; py = e.clientY; if (!queued){ queued = true; setTimeout(() => requestAnimationFrame(look), 50); } }, {passive:true});
 if (!matchMedia('(hover: hover)').matches) setInterval(() => { // phones have no mouse: they glance around
  const ps = document.querySelectorAll('.bot .pupils'); const p = ps[Math.floor(Math.random()*ps.length)];
  if (p && !document.hidden) p.setAttribute('transform', `translate(${(Math.random()*6-3).toFixed(1)} ${(Math.random()*4-2).toFixed(1)})`);
 }, 900);
}
