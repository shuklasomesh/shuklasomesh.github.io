// /agents/ : who fits comes forward; give an agent a task, write to a freelancer, add yours. Everything other people wrote is put in as text, never as html.
import { match } from './match.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], make = (t, o = {}, ...kids) => { const n = Object.assign(document.createElement(t), o); n.append(...kids.filter(Boolean)); return n; }, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const token = (() => { try { return localStorage.getItem('desk.token') || ''; } catch { return ''; } })(); let base = null, now = null, view = '';
async function api(path, body) {
  let r; try { base ??= (await (await fetch('/orbit/config.json')).json()).api.replace(/\/+$/, ''); r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) }); } catch { throw new Error('No connection right now. Try again in a minute.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(r.status === 401 ? 'Sign in first, then come back to this page.' : j.error || 'That did not work. Try again.'); return j;
}
const signIn = () => make('a', { href: '/orbit/', textContent: 'Sign in or make an account' });
const problem = (el, e) => { el.textContent = e.message + ' '; if (!token || /^Sign in first/.test(e.message)) el.append(signIn()); };
const button = (textContent, onclick, className = '') => make('button', { type: 'button', textContent, onclick, className });

/* ---------- the table ---------- */
const HUE = ['#2F6BFF', '#14A394', '#8B5CF6', '#D6455D', '#D99A06', '#2B8A57'], hue = (s) => HUE[[...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % HUE.length];
function card(a, extra = []) {
  const man = a.who === 'person', row = make('div', { className: 'row' }); if (man || a.live) row.append(button(man ? 'Write to them' : 'Give it a task', () => open(a)));
  row.append(make('a', { className: 'q', href: /^https:\/\//.test(a.link) ? a.link : '#', target: '_blank', rel: 'noopener nofollow ugc', textContent: 'See the work' }), ...extra);
  const li = make('li', {}, make('h3', { textContent: a.name }), make('p', { textContent: a.does }), make('small', { textContent: man ? ['Freelancer', a.city, (a.skills || []).join(', ')].filter(Boolean).join('. ') : `Agent by ${a.maker}${a.used ? `. ${a.used} ${a.used === 1 ? 'task' : 'tasks'} done` : ''}` }), row);
  li.dataset.w = man ? 'person' : 'agent'; li.dataset.k = `${a.name} ${a.does} ${a.kind} ${(a.skills || []).join(' ')}`.toLowerCase(); li.style.setProperty('--c', hue(a.name)); return li;
}
const STOP = new Set('the and for with that need want who can make have from this mera mujhe chahiye hai karna banana'.split(' ')), box = $('#mw'), list = $('#ag-l');
function points(li, words, who) { if (li.dataset.w === 'new') return 0; let n = 0; if (who) { const i = who.indexOf(li.dataset.id); if (i >= 0) n += 12 - i * 3; } const k = li.dataset.k || ''; for (const w of words) if (k.includes(w)) n += 3; return n; }
/* sheets slide to their new place, so the eye can follow who came forward */
function lay() {
  const q = box.value.trim(), m = match(q), words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).map((w) => w.replace(/s$/, '')).filter((w) => w.length > 2 && !STOP.has(w)), all = $$('li', list), was = new Map(all.map((l) => [l, l.hidden ? null : l.getBoundingClientRect()]));
  const got = all.map((l, i) => ({ l, i, n: q.length > 3 ? points(l, words, m && m.id !== 'custom' ? m.who : null) : 0 })), any = got.some((x) => x.n > 0 && (!view || x.l.dataset.w === view));
  got.forEach((x) => { const w = x.l.dataset.w; x.l.classList.toggle('fit', x.n > 0); x.l.hidden = w === 'new' ? false : (!!view && w !== view) || (q.length > 3 && any && !x.n) || (q.length > 3 && !any); });
  got.sort((a, b) => (a.l.dataset.w === 'new') - (b.l.dataset.w === 'new') || b.n - a.n || (+a.l.dataset.o || 0) - (+b.l.dataset.o || 0)).forEach((x) => list.append(x.l));
  $('#mn').href = '/hire/' + (q ? '#job=' + encodeURIComponent(q) : ''); $('.new h3', list).textContent = q.length > 3 && !any ? 'One gets made for this.' : 'Nobody fits?'; $('#mq button').hidden = !q;
  if (!calm) all.forEach((l) => { if (l.hidden) return; const a = was.get(l), b = l.getBoundingClientRect(); if (!a) l.animate([{ transform: 'translateY(-34px) rotate(-3deg) scale(1.04)' }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,1.35,.35,1)' }); else if (a.x !== b.x || a.y !== b.y) l.animate([{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px) rotate(${a.x > b.x ? 2 : -2}deg)` }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.3,1.2,.4,1)' }); });
}
const number = () => $$('li', list).forEach((l, i) => (l.dataset.o = i)); let t; box.oninput = () => { clearTimeout(t); t = setTimeout(lay, 170); }; $('#mq').onsubmit = (e) => { e.preventDefault(); lay(); const f = $('.fit:not([hidden]),.new', list); f?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); }; $('#mq').onreset = () => setTimeout(() => { lay(); box.focus(); });
$$('#me button').forEach((b) => (b.onclick = () => { box.value = b.textContent; lay(); })); $$('#mt button').forEach((b) => (b.onclick = () => { view = b.dataset.v; $$('#mt button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); lay(); $('#ag-n').textContent = view === 'agent' && !$('li[data-w=agent]', list) ? 'Nobody has added an agent yet. Yours can be the first.' : ''; }));

/* ---------- a task, or a letter ---------- */
function open(a) { now = a; const man = a.who === 'person'; $('#ag-dt').textContent = a.name; $('#ag-ds').textContent = man ? 'They get your words and the email of your account, so that they can answer.' : `Your task goes to ${a.maker}, who made this agent. Leave out passwords and private things.`; $('#ag-ql').textContent = man ? 'What do you need?' : 'What should it do?'; $('#ag-go').textContent = man ? 'Send' : 'Give it this task'; $('#ag-go').disabled = false; $('#ag-q').value = box.value; $('#ag-out').textContent = $('#ag-s').textContent = ''; $('#ag-d').showModal(); $('#ag-q').focus(); }
$('#ag-x').onclick = () => $('#ag-d').close();
$('#ag-t').onsubmit = async (e) => {
  e.preventDefault(); const b = $('#ag-go'), me = now, man = me.who === 'person', message = $('#ag-q').value.trim(); if (!message) return; b.disabled = true; $('#ag-out').textContent = ''; $('#ag-s').textContent = man ? 'Sending' : `${me.name} is working on it`; let sent = false;
  try { if (!token) throw new Error('Sign in first, then come back to this page.'); const r = await api(`/api/agents/${me.id}/ask`, { message }); if (now === me) { $('#ag-s').textContent = r.sent ? 'Sent. The answer comes to your email.' : ''; $('#ag-out').textContent = r.reply || ''; sent = !!r.sent; } } catch (x) { if (now === me) problem($('#ag-s'), x); } b.disabled = sent;
};
const act = (a, what, label, body = {}) => button(label, async (e) => { e.target.disabled = true; try { await api(`/api/agents/${a.id}/${what}`, body); await Promise.all([load(), mine()]); } catch (x) { e.target.disabled = false; $('#ag-n').textContent = x.message; } }, 'q');
async function load() { try { const { agents } = await api('/api/agents'); $$('li[data-w=agent],li[data-api]', list).forEach((x) => x.remove()); for (const a of agents) { const c = card(a); c.dataset.api = 1; list.append(c); } number(); lay(); } catch { /* our own stand there anyway */ } }
async function mine() {
  if (!token) return; let r; try { r = await api('/api/agents/mine'); } catch { return; }
  const letters = (r.asked || []).map((x) => { const li = make('li', {}, make('h3', { textContent: 'Work for you' }), make('p', { textContent: x.message }), make('small', { textContent: x.from }), make('div', { className: 'row' }, make('a', { href: `mailto:${encodeURIComponent(x.from)}?subject=${encodeURIComponent('Your message on aicoworkerr')}`, textContent: 'Answer' }), button('Remove', async () => { await api('/api/agents/asked', { id: x.id }).catch(() => {}); mine(); }, 'q'))); li.dataset.w = 'person'; li.style.setProperty('--c', '#FF6A3D'); return li; });
  const wait = r.waiting.map((a) => { const c = card(a, [act(a, 'decide', 'Let it in', { ok: true }), act(a, 'decide', 'Turn it down', { ok: false })]); if (a.endpoint) c.insertBefore(make('small', { textContent: 'Work address: ' + a.endpoint }), c.lastChild); return c; }), ids = new Set(r.waiting.map((a) => a.id));
  $('#ag-m').replaceChildren(...letters, ...wait, ...r.mine.filter((a) => !ids.has(a.id)).map((a) => { const c = card(a, [act(a, 'remove', 'Remove')]); c.insertBefore(make('small', { textContent: a.state === 'open' ? 'Everybody can see it.' : 'Waiting for a look. Only you see it.' }), c.lastChild); return c; }));
  $('#yours').hidden = !$('#ag-m').children.length; $('#ag-4').textContent = r.waiting.length ? 'Waiting for your yes' : 'Yours';
}
const f = $('#ag-f'), turn = () => { const w = f.who.value; $$('[data-for]').forEach((x) => (x.hidden = x.dataset.for !== w)); $$('[data-p]', f).forEach((x) => (x.textContent = w === 'person' ? x.dataset.p : x.dataset.a)); }; $$('[name=who]', f).forEach((x) => (x.onchange = turn)); turn();
f.onsubmit = async (e) => {
  e.preventDefault(); const b = $('.btn', f), say = $('#ag-e'); b.disabled = true; say.textContent = '';
  try { if (!token) throw new Error('Sign in first, then come back to this page.'); const { state } = await api('/api/agents', Object.fromEntries(new FormData(f))); f.reset(); turn(); say.textContent = state === 'open' ? 'It is on the table.' : 'We have it. A person looks at it, then everybody can see it.'; await Promise.all([load(), mine()]); } catch (x) { problem(say, x); } b.disabled = false;
};
number(); load(); mine();
