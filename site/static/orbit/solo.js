// One coworker, one dashboard: its colour, its picture, what is ready, its week, and its work. Nothing of the others.
import { ONLY, TEAM, addressOf, nameOf } from './door.js';
import { ROOMS } from './rooms.js';
import { bot } from './bots.js';
const FACE = { grow: 'spark' }, KEY = { orbit: 'jobs' };
/* [at the door, one short line below, when nothing is ready] */
const SAYS = {
  orbit: ['Finds your next job', 'New jobs every morning. Application ready.', 'Looking for your next job'], radar: ['Finds your customers', 'People already asking for what you do.', 'Listening for customers'],
  builder: ['Builds your idea', 'One sentence in. A working page out.', 'What should I build?'], writer: ['Writes your articles', 'One idea in. One article out.', 'What should I write?'],
  patch: ['Fixes your site and code', 'Finds the fault. Writes the fix.', 'What should I fix?'], mingle: ['Joins conversations', 'Finds the talk. Joins in.', 'Finding conversations'],
  relay: ['Answers your customers', 'Day and night, in their chats.', 'Ready to answer'], penny: ['Finds unpaid money', 'In your WhatsApp chats.', 'Drop in a chat'],
  inbox: ['Runs your day', 'Reminders, mails, today.', 'Nothing due'], grow: ['Writes your daily post', 'In your words.', 'Your daily post'], bridge: ['Brings companies online', 'From paper to phone.', 'From paper to phone'], chief: ['Runs the whole team', 'Tell Chief. The team does it.', ''],
};
const HAND = { orbit: 'Paste a job link', builder: 'An idea, a reel or a link', inbox: 'Call Ravi tomorrow 5pm' };
/* each one stands in front of a drawing of its own work */
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const SCENE = {
  orbit: () => ring(6, (i) => `<ellipse cx="860" cy="210" rx="${150 + i * 92}" ry="${46 + i * 30}" transform="rotate(-14 860 210)"/>`) + [[640, 176, 9], [1093, 116, 14], [520, 330, 6], [1005, 352, 10]].map(([x, y, r]) => `<circle class="fill" cx="${x}" cy="${y}" r="${r}"/>`).join(''),
  radar: () => ring(7, (i) => `<circle cx="960" cy="210" r="${60 + i * 78}"/>`) + '<path d="M960 210 1260 30M960 210 600 60M960 210 700 470"/><path class="fill soft" d="M960 210 1330 -20 1420 170Z"/>',
  builder: () => ring(26, (i) => `<path d="M${i * 48} 0v420"/>`) + ring(9, (i) => `<path d="M0 ${i * 48 + 18}h1200"/>`) + '<path class="bold" d="M864 354V162l144-96 144 96v192zM960 354V234h96v120"/>',
  writer: () => ring(11, (i) => `<path d="M420 ${40 + i * 34}H1200"/>`) + '<path class="bold" d="M620 300c60-130 110-150 120-90s-70 110-20 90 80-150 130-140-60 150 0 140 90-160 140-150-50 160 20 140 60-60 90-70"/>',
  patch: () => ring(12, (i) => `<path class="${i % 4 === 1 ? 'bold' : ''}" d="M${640 + [0, 40, 40, 80, 80, 40, 0, 40, 80, 40, 40, 0][i]} ${34 + i * 32}h${[260, 330, 180, 400, 250, 140, 300, 390, 210, 320, 160, 240][i]}"/>`) + ring(12, (i) => `<path d="M590 ${34 + i * 32}h14"/>`),
  mingle: () => [[660, 60, 230], [860, 150, 300], [700, 262, 260], [1010, 30, 180]].map(([x, y, w], i) => `<path class="${i === 1 ? 'fill soft' : ''}" d="M${x + 26} ${y}h${w - 52}a26 26 0 0 1 26 26v38a26 26 0 0 1-26 26H${x + 70}l-26 24v-24h-18a26 26 0 0 1-26-26V${y + 26}a26 26 0 0 1 26-26z"/>`).join(''),
  relay: () => ring(6, (i) => `<path d="M560 ${40 + i * 68}C760 ${40 + i * 68} 780 210 960 210S1100 ${380 - i * 68} 1220 ${380 - i * 68}"/><circle class="fill" cx="560" cy="${40 + i * 68}" r="8"/>`) + '<circle class="bold" cx="960" cy="210" r="34"/>',
  penny: () => ring(9, (i) => `<ellipse cx="${760 + (i % 3) * 170}" cy="${330 - Math.floor(i / 3) * 0}" rx="66" ry="20" transform="translate(0 ${-Math.floor(i / 3) * 34})"/>`) + ring(5, (i) => `<ellipse class="${i === 4 ? 'fill soft' : ''}" cx="930" cy="${228 - i * 34}" rx="66" ry="20"/>`) + '<path d="M694 330v24c0 28 132 28 132 0v-24M864 330v24c0 28 132 28 132 0v-24M1034 330v24c0 28 132 28 132 0v-24"/>',
  inbox: () => ring(4, (i) => `<path class="${i ? '' : 'fill soft'}" d="M${700 + i * 54} ${250 - i * 62}h330v170H${700 + i * 54}zl165 92 165-92"/>`),
  grow: () => ring(8, (i) => `<path d="M${600 + i * 82} 440C${600 + i * 82} ${340 - i * 22} ${640 + i * 82} ${300 - i * 30} ${620 + i * 82} ${250 - i * 28}"/><path class="${i % 2 ? 'fill soft' : ''}" d="M${620 + i * 82} ${250 - i * 28}c-46-6-60-40-50-70 34 4 54 30 50 70zM${620 + i * 82} ${250 - i * 28}c40-14 48-46 36-74-30 10-44 40-36 74z"/>`),
};
/* what goes on in it while you look */
const go = (d, dur, r = 7, begin = 0) => `<circle class="go" r="${r}"><animateMotion dur="${dur}s" begin="${begin}s" repeatCount="indefinite" path="${d}"/></circle>`;
const oval = (rx, ry) => { const c = Math.cos(-0.2443), s = Math.sin(-0.2443), a = [860 - rx * c, 210 - rx * s], b = [860 + rx * c, 210 + rx * s]; return `M${a[0].toFixed(1)} ${a[1].toFixed(1)}A${rx} ${ry} -14 1 1 ${b[0].toFixed(1)} ${b[1].toFixed(1)}A${rx} ${ry} -14 1 1 ${a[0].toFixed(1)} ${a[1].toFixed(1)}`; };
const MOVES = {
  orbit: go(oval(242, 76), 9, 10) + go(oval(334, 106), 15, 15, -4) + go(oval(518, 166), 24, 8, -9), radar: '<path class="sweep-s" d="M960 210 1560 210A600 600 0 0 0 1480 -90Z"/>',
  relay: [0, 1, 2, 3, 4, 5].map((i) => go(`M560 ${40 + i * 68}C760 ${40 + i * 68} 780 210 960 210S1100 ${380 - i * 68} 1220 ${380 - i * 68}`, 3.4, 6, -i * 0.7)).join(''), penny: [0, 1, 2].map((i) => `<ellipse class="coin" style="--i:${i}" cx="${760 + i * 170}" cy="60" rx="66" ry="20"/>`).join(''),
};
SCENE.bridge = () => '<path class="bold" d="M440 320C620 40 1000 40 1200 320"/><path d="M400 320H1240"/>' + ring(13, (i) => { const t = (i + 1) / 14, u = 1 - t, x = u ** 3 * 440 + 3 * u * u * t * 620 + 3 * u * t * t * 1000 + t ** 3 * 1200, y = u ** 3 * 320 + 3 * u * u * t * 40 + 3 * u * t * t * 40 + t ** 3 * 320; return `<path d="M${x.toFixed(1)} ${y.toFixed(1)}V320"/>`; }) + '<path class="fill soft" d="M400 320H1240V338H400z"/>'; MOVES.bridge = [0, 1, 2, 3].map((i) => go('M400 310H1240', 7, 8, -i * 1.75)).join('');
SCENE.chief = () => { const at = [[610, 70], [610, 210], [610, 350], [1110, 70], [1110, 210], [1110, 350]]; return at.map(([x, y]) => `<path d="M860 210C${x < 860 ? 740 : 980} 210 ${x < 860 ? 740 : 980} ${y} ${x} ${y}"/>`).join('') + at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="26"/>`).join('') + '<circle class="bold" cx="860" cy="210" r="62"/>'; };
MOVES.chief = [[610, 70], [610, 210], [610, 350], [1110, 70], [1110, 210], [1110, 350]].map(([x, y], i) => go(`M860 210C${x < 860 ? 740 : 980} 210 ${x < 860 ? 740 : 980} ${y} ${x} ${y}`, 2.6, 7, -i * 0.45)).join('');
const sameDay = (a, b) => a.toDateString() === b.toDateString();
export function makeSolo(k) {
  if (!ONLY || ONLY === 'browser') return null; const { $, $$, esc, ago } = k; const key = KEY[ONLY] || ONLY, room = ROOMS[key], name = room?.name || { chief: 'Chief', grow: 'Grow', bridge: 'Bridge' }[ONLY], face = `<span class="bot">${bot(FACE[ONLY] || ONLY)}</span>`; let picked = null, menu = false;
  document.documentElement.dataset.only = ONLY; document.title = `${name} · aicoworkerr`;
  const mine = (v) => (ONLY === 'chief' ? k.chiefView(v) : ['grow', 'bridge'].includes(ONLY) ? v === ONLY : k.roomOf(v) === key);
  /* its own views, in the bar at the top */
  const VIEWS = { orbit: [['jobs', 'Jobs'], ['/orbit/resume.html', 'Resume'], ['/orbit/profile.html', 'LinkedIn and GitHub']], chief: [['chief', 'Today'], ['people', 'Mails'], ['tasks', 'Whole jobs'], ['lab', 'Ideas'], ['wa', 'WhatsApp']], builder: [['ideas', 'Ideas to make'], ['library', 'Reels and links']], inbox: room?.views };
  function bar() {
    $('#home').innerHTML = `${face}<span>${name}</span>`; $('#home').setAttribute('aria-label', name); const nav = $('#tabs'), xs = VIEWS[ONLY] || []; nav.setAttribute('role', 'navigation'); nav.setAttribute('aria-label', `${name}'s pages`); nav.replaceChildren(...xs.map(([v, l]) => { const a = document.createElement('a'); a.textContent = l; a.href = v[0] === '/' ? v : '#' + v; if (v[0] !== '/') a.dataset.v = v; return a; })); mark(); const c = $('#capture'); c.hidden = !HAND[ONLY]; $('#cap-text').placeholder = HAND[ONLY] || ''; $('#fab').hidden = !HAND[ONLY]; $('#fab').dataset.t = { orbit: 'Add a job', builder: 'New idea', inbox: 'Add' }[ONLY] || '';
  }
  function mark() { $$('#tabs a[data-v]').forEach((a) => (a.dataset.v === k.current() ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))); }
  /* the door: who you get, before you sign in */
  function door(up) { const g = $('#gate'), [head, text] = SAYS[ONLY]; if (!$('.sd', g)) { const s = document.createElement('div'); s.className = 'sd'; s.innerHTML = `${scene(1)}<div class="sd-in"><p class="sd-n">${name}</p><h1>${head}</h1><p>${text}</p></div>${face}`; g.prepend(s); } $('.gate-card h1', g).textContent = up ? 'Make your account' : 'Sign in'; $('#gate-lede').textContent = up ? '' : ''; }
  const scene = (door) => { if (!SCENE[ONLY] || (ONLY === 'radar' && !door)) return ''; let n = 0; const art = SCENE[ONLY]().replace(/<(path|ellipse|circle)(?! class="fill")/g, (m) => `${m} pathLength="1" style="--i:${n++}"`); return `<svg class="scene sc-${ONLY}" viewBox="0 0 1200 420" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${art}${MOVES[ONLY] || ''}</svg>`; };

  /* the week: a column for each day, a block for each thing it did; press a day to read it */
  function week() {
    const act = k.rooms().activity(), xs = act.items.filter((x) => x.who === key), c = act.coworkers.find((x) => x.key === key); if (!c && !xs.length) return ''; const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return { d, xs: xs.filter((x) => sameDay(new Date(x.at), d)) }; });
    const n = picked ?? Math.max(0, days.findLastIndex((x) => x.xs.length)), day = days[n], label = n === 6 ? 'Today' : day.d.toLocaleDateString('en-IN', { weekday: 'long' }), sw = c && ['jobs', 'radar', 'inbox', 'writer', 'mingle'].includes(key);
    return `<section class="wk" aria-label="What ${name} did this week"><div class="wk-d" role="group" aria-label="Days">${days.map((x, i) => `<button type="button" data-day="${i}" aria-pressed="${i === n}" aria-label="${x.d.toLocaleDateString('en-IN', { weekday: 'long' })}, ${x.xs.length || 'nothing'} done"><span class="wk-b">${'<i></i>'.repeat(Math.min(6, x.xs.length))}</span><b>${x.d.toLocaleDateString('en-IN', { weekday: 'short' })}</b></button>`).join('')}</div>
      <div class="wk-l"><h3>${label}</h3>${day.xs.length ? `<ul>${day.xs.slice(0, 4).map((x) => `<li><span>${esc(x.text)}</span><time>${esc(new Date(x.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }))}</time></li>`).join('')}</ul>${day.xs.length > 4 ? `<p>and ${day.xs.length - 4} more</p>` : ''}` : `<p>${n === 6 ? 'Nothing yet' : 'Nothing'}</p>`}</div>
      <div class="wk-s">${sw ? `<label class="wk-on"><input type="checkbox" role="switch" data-on="${key}" ${c.on ? 'checked' : ''}><span>${c.on ? 'Works by itself' : 'Stopped'}</span></label>` : ''}<p>${esc((c?.note || '').replace(/^./, (x) => x.toUpperCase()).replace(/ · /g, ', '))}</p>${sw ? '<button type="button" class="btn small line" data-wk="when">When it works</button>' : ''}</div></section>`;
  }
  /* after every drawing: the head speaks for itself, the drawing stands behind it, the week below */
  function dress(view) {
    mark(); const head = $('.room, .hq', view); if (head && !head.dataset.d) {
      head.dataset.d = 1; if (ONLY !== 'chief') head.insertAdjacentHTML('afterbegin', scene()); const w = k.rooms().waits(key), h = $('h2', head); if (ONLY !== 'chief' && h) { h.textContent = w.length ? `${w.reduce((s, x) => s + x.n, 0)} ready` : SAYS[ONLY][2]; if (w.length) { const u = document.createElement('ul'); u.className = 'wt'; w.slice(0, 3).forEach((x) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = x.text; b.onclick = x.go; const l = document.createElement('li'); l.append(b); u.append(l); }); $('.rm-t', head).append(u); } }
    }
    if (ONLY === 'chief') return; const old = $('.wk', view), html = week(); if (!html || (old && old.dataset.h === html)) return; const t = document.createElement('div'); t.innerHTML = html; const s = t.firstElementChild; s.dataset.h = html; old ? old.replaceWith(s) : (head || view.firstElementChild)?.after(s);
    $$('[data-day]', s).forEach((b) => (b.onclick = () => { picked = +b.dataset.day; dress(view); $(`[data-day="${picked}"]`, view)?.focus(); })); const on = $('[data-on]', s); if (on) on.onchange = async () => { await k.rooms().toggle(on); dress(view); }; const when = $('[data-wk]', s); if (when) when.onclick = k.auto;
  }
  /* the others live at their own addresses */
  function others() {
    k.openSheet(`<h2>Your team</h2><div class="ot">${Object.keys(TEAM).filter((w) => k.owner() || !['chief', 'grow', 'bridge'].includes(w)).map((w) => `<a href="${addressOf(w)}" ${w === ONLY ? 'aria-current="page"' : ''}><span class="bot">${bot(FACE[w] || w)}</span><b>${w[0].toUpperCase() + w.slice(1)}</b></a>`).join('')}</div>
      <div class="sheet-list sl2"><a href="${addressOf('')}"><span>Whole team</span></a><button data-m="conn"><span>Your accounts</span></button><button data-m="set"><span>Settings</span></button><button data-m="out" class="danger"><span>Sign out</span></button></div>`, (body) => $$('[data-m]', body).forEach((b) => (b.onclick = () => { k.closeSheet(); ({ conn: k.accounts, set: k.settings, out: k.signOut })[b.dataset.m](); })));
  }
  const shut = () => `<div class="so-no"><h2>${name} opens soon</h2><a class="btn" href="${addressOf('')}">Open your team</a></div>`;
  return { name, home: TEAM[ONLY], mine, bar, door, dress, others, shut, go: (v) => { const r = k.roomOf(v), w = ['grow', 'bridge'].includes(v) ? v : r === 'jobs' ? 'orbit' : r === 'chief' ? 'chief' : Object.hasOwn(TEAM, r) ? r : ''; location.href = w ? addressOf(w) + '#' + v : addressOf('') + '#' + v; }, ownerOnly: ['chief', 'grow', 'bridge'].includes(ONLY) };
}
export { ONLY, addressOf, nameOf };
