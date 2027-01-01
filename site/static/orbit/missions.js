// The goals that go on every day, on one small board. Used by the browser's panel and by Chief's page, on a phone and on a computer.
import { SIGNS } from './signs.js';
import { SPOTS } from './places.js';

const NS = 'http://www.w3.org/2000/svg', el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null && k !== '')); return e; };
const svg = (tag, at, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...kids); return e; };
const STATE = { new: 'New', joining: 'Joining', joined: 'Joined', building: 'Building', ready: 'Ready to hand in', sending: 'Handing in', sent: 'Handed in' }, NEXT = { new: ['join', 'Join'], joined: ['build', 'Build it'], ready: ['send', 'Hand it in'] };
const app = (p) => { const site = p.site || SPOTS[p.id].site, i = el('i', { className: 'a-i' }); i.dataset.s = site; if (SIGNS[site]) i.append(svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: SIGNS[site] }))); else i.textContent = p.name[0]; return i; };
/* one place: its sign, and round it how much of today's number is done */
function ring(p, onSign, note) {
  const part = p.of ? Math.min(1, p.n / p.of) : p.n ? 1 : 0;
  const b = el('button', { type: 'button', className: 'ms-ring' + (p.open ? '' : ' shut') + (p.live ? ' live' : ''), title: p.open ? p.name : `Sign in to ${p.name}`, onclick: () => (p.open ? null : onSign?.(p)) }, el('span', { className: 'ms-mid' }, svg('svg', { viewBox: '0 0 52 52', class: 'ms-circle', 'aria-hidden': 'true' }, svg('rect', { x: 2, y: 2, width: 48, height: 48, rx: 15 }), svg('rect', { x: 2, y: 2, width: 48, height: 48, rx: 15, pathLength: 100, 'stroke-dasharray': `${part * 100} 100`, class: 'far' })), app(p), note ? el('em', { textContent: note }) : ''), el('small', { textContent: p.open ? (p.of ? `${p.n}/${p.of}` : String(p.n)) : 'Sign in' }));
  b.setAttribute('aria-label', p.open ? `${p.name}: ${p.n}${p.of ? ' of ' + p.of : ''}` : `Sign in to ${p.name}`); if (p.open) b.disabled = true; return b;
}
const lines = (label, v, rows, max) => { const id = 'ms-' + Math.random().toString(36).slice(2), t = el('textarea', { id, rows, maxLength: max, value: Array.isArray(v) ? v.join('\n') : v }); return [el('label', { htmlFor: id, textContent: label }), t]; };

/* box: where it goes. api(path, body, method) answers with the whole home. onSign(place): open the sign-in. */
export function makeMissions(box, { api, onSign, onHome }) {
  let sig = '', opened = '';
  const go = (b, err, path, body, method) => async () => { b.disabled = true; err.textContent = ''; try { const h = await api('/api/browse/missions/' + path, body, method); sig = ''; onHome(h); } catch (e) { err.textContent = e.message; b.disabled = false; } };
  const press = (text, cls, err, path, body, method = 'PUT') => { const b = el('button', { type: 'button', className: cls, textContent: text }); b.onclick = () => go(b, err, path, body, method)(); return b; };
  function find(m, x, err) {
    const n = NEXT[x.state]; return el('li', {}, el('div', { className: 'ms-find' }, el('b', {}, el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', textContent: x.name })), el('small', { textContent: [STATE[x.state], x.left, x.prize && !/^\D*0$/.test(x.prize) ? x.prize : ''].filter(Boolean).join(', ') }), el('p', {}, el('b', { textContent: x.project }), ' ', x.pitch), x.note ? el('small', { textContent: x.note }) : '',
      el('div', { className: 'row' }, x.app ? el('a', { className: 'btn', href: x.app, target: '_blank', rel: 'noopener', textContent: 'Open it' }) : '', n ? press(n[1], 'do', err, m.id, { find: x.id, act: n[0] }) : '', ['new', 'joined'].includes(x.state) ? press('Not this one', '', err, m.id, { find: x.id, act: 'drop' }) : '')));
  }
  /* an offer for a project: the price and the days can be changed, the words are read before the yes */
  function offers(m, err) {
    const mine = m.offers || [], fresh = mine.filter((x) => x.state === 'new'), rest = mine.filter((x) => x.state !== 'new'), got = [];
    const rows = fresh.map((x) => { const id = 'of-' + x.id, amount = el('input', { id: id + 'a', type: 'number', min: 1, inputMode: 'decimal', value: x.amount }), days = el('input', { id: id + 'd', type: 'number', min: 1, max: 365, inputMode: 'numeric', value: x.days }), words = el('textarea', { rows: 9, maxLength: 1500, value: x.words, ariaLabel: 'The offer' }); const now = () => ({ id: x.id, amount: Number(amount.value), days: Number(days.value), words: words.value }); got.push(now);
      const yes = el('button', { type: 'button', className: 'do', textContent: 'Send' }); yes.onclick = () => go(yes, err, m.id, { offers: [now()] }, 'PUT')();
      return el('li', {}, el('div', { className: 'ms-find' }, el('b', {}, el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', textContent: x.title })), el('small', { textContent: [{ 'peopleperhour.com': 'PeoplePerHour', 'guru.com': 'Guru' }[x.site] || 'Freelancer', x.budget].filter(Boolean).join(', ') }), el('div', { className: 'ms-num' }, el('label', { htmlFor: amount.id, textContent: `Price${x.cur ? ', ' + x.cur : ''}${x.hourly ? ' an hour' : ''}` }), amount, el('label', { htmlFor: days.id, textContent: 'Days' }), days), el('details', {}, el('summary', { textContent: 'Read the offer' }), words), el('div', { className: 'row' }, yes, press('Not this one', '', err, m.id, { offers: [x.id], drop: true })))); });
    const all = el('button', { type: 'button', className: 'do ms-all', textContent: `Send all ${fresh.length}` }); all.onclick = () => go(all, err, m.id, { offers: got.map((f) => f()) }, 'PUT')();
    const SAY = (x) => ({ going: m.signed || x.site ? 'On its way' : 'Goes out after you sign in', sent: 'Sent', back: 'Not sent' })[x.state];
    return [m.signed ? '' : el('div', { className: 'ms-rings' }, ring({ site: 'freelancer.com', name: 'Freelancer', open: false }, onSign)), fresh.length > 1 ? all : '', rows.length ? el('ul', { className: 'ms-finds' }, ...rows) : '', rest.length ? el('ul', { className: 'ms-said' }, ...rest.slice(0, 5).map((x) => el('li', {}, el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', textContent: x.title }), ' ', el('small', { textContent: SAY(x) + (x.state === 'back' && x.note ? ': ' + x.note : '') })))) : '', fresh.length ? '' : el('div', { className: 'row' }, press('Look now', '', err, m.id, { offers: true, pick: true }))];
  }
  function card(m) {
    const err = el('p', { className: 'err' }), b = m.brain, sw = press('', 'ms-sw', err, m.id, { on: !m.on }); err.setAttribute('role', 'alert'); sw.setAttribute('role', 'switch'); sw.setAttribute('aria-checked', m.on); sw.setAttribute('aria-label', `${b.name}, every day`); sw.append(el('i'));
    const finds = (m.finds || []).filter((x) => x.state !== 'dropped'), f = {}, field = (k, ...a) => { const [l, t] = lines(...a); f[k] = t; return [l, t]; }, keep = el('button', { type: 'button', className: 'do', textContent: 'Keep' });
    keep.onclick = () => go(keep, err, m.id, { brain: { what: f.what.value, who: f.who.value, ...Object.fromEntries(['facts', 'help', 'avoid', 'topics'].map((k) => [k, f[k].value.split('\n').filter((x) => x.trim())])) } }, 'PUT')();
    const more = el('details', { open: opened === m.id, ontoggle: (e) => { if (e.target === more) { if (more.open) opened = m.id; else if (opened === m.id) opened = ''; } } }, el('summary', { textContent: 'What it knows' }),
      ...field('what', 'What it is', b.what, 2, 260), ...field('who', 'For whom', b.who, 1, 160), ...field('facts', 'True about it', b.facts, 5, 2600), ...field('help', 'Advice it gives', b.help, 4, 1600), ...field('avoid', 'Never', b.avoid, 2, 1300), ...field('topics', 'It looks for', b.topics.map((t) => t.t), 5, 640),
      el('ul', { className: 'ms-tops' }, ...b.topics.filter((t) => t.runs).map((t) => el('li', { className: t.dry ? 'dry' : '' }, t.t, ' ', el('b', { textContent: t.out })))),
      el('div', { className: 'row' }, keep, m.url ? press('Read the website again', '', err, m.id, { again: true }) : '', press('Delete', 'bad', err, m.id, null, 'DELETE')));
    return el('article', { className: 'ms' + (m.on ? '' : ' off') }, el('header', {}, el('div', {}, el('h3', { textContent: b.name }), el('p', { textContent: m.on ? (m.today ? `${m.today} went out today` : m.places.length && !m.places.some((p) => p.open) ? 'Sign in once, then it starts' : 'On it, every day') : 'Paused' })), sw),
      ...(b.kind === 'freelance' ? offers(m, err) : []), m.places.length ? el('div', { className: 'ms-rings' }, ...m.places.map((p) => ring(p, onSign))) : '', finds.length ? el('ul', { className: 'ms-finds' }, ...finds.slice(0, 4).map((x) => find(m, x, err))) : '',
      m.recent.length ? el('ul', { className: 'ms-said' }, ...m.recent.slice(0, 3).map((x) => el('li', {}, /^https:/.test(x.url || '') ? el('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', textContent: x.words }) : x.words))) : '', more, err);
  }
  /* answers Radar found a place for: they leave as soon as the account is open */
  const lying = (l) => el('article', { className: 'ms ms-lie' }, el('header', {}, el('div', {}, el('h3', { textContent: `${l.reduce((n, x) => n + x.count, 0)} answers are ready` }), el('p', { textContent: 'Sign in once and they go out by themselves.' }))), el('div', { className: 'ms-rings' }, ...l.map((x) => ring({ ...x, open: false }, onSign, String(x.count)))));
  return (list = [], ready = []) => { const s = JSON.stringify([list, ready]); if (s === sig) return; if (box.contains(document.activeElement) && ['TEXTAREA', 'INPUT'].includes(document.activeElement.tagName)) return; sig = s; box.hidden = !list.length && !ready.length; box.replaceChildren(...(ready.length ? [lying(ready)] : []), ...list.map(card)); };
}
