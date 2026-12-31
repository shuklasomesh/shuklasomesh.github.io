// The panel of the browser coworker. On a phone or in any browser it gives jobs and answers questions.
import { makeEyes } from './eyes.js';
import { SIGNS } from './signs.js';
import { SPOTS, spotsIn } from './places.js';
import { peek as atDoor } from './peek.js';
import { makeMissions } from './missions.js';
import { makeInsights } from './insights.js';
// Inside the aicoworkerr browser it also does the work: look at the page, ask the server for the next move, make it, look again.
const $ = (s) => document.querySelector(s), wv = window.chrome?.webview, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null && k !== '')); return e; };
let base = JSON.parse(localStorage.getItem('desk.cfg') || '{}').api; if (typeof base !== 'string') base = (await (await fetch('/orbit/config.json')).json()).api || '';
const token = () => localStorage.getItem('desk.token');
async function api(path, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(base + path, { method, headers: { ...(token() ? { authorization: 'Bearer ' + token() } : {}), 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login' && path !== '/api/signup') { localStorage.removeItem('desk.token'); gate(); } if (!r.ok) throw Object.assign(new Error(j.error || 'The server said ' + r.status), { status: r.status }); return j;
}
const words = (e) => (e.message === 'Failed to fetch' ? 'No connection. Try again in a moment.' : e.message);
const busy = async (b, out, f) => { b.disabled = true; out.textContent = ''; try { await f(); } catch (e) { out.textContent = words(e); } finally { b.disabled = false; } };
const when = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const morning = makeInsights($('#insight'), { api, onJob: () => { if (home) load().catch(() => {}); nudge(); } });
/* a job written on the first page comes along in the address, through the sign-in, into the box */
{ const j = new URLSearchParams(location.hash.slice(1)).get('job'); if (j) { sessionStorage.setItem('bw.job', j.slice(0, 2000)); history.replaceState(null, '', location.pathname); } }
function handIn() { const j = sessionStorage.getItem('bw.job'); if (!j) return; sessionStorage.removeItem('bw.job'); const t = $('#task'); t.value = j; t.oninput(); t.focus(); }

/* ---------- the pages: a list at the side, on a phone at the bottom ---------- */
const VIEWS = [...document.querySelectorAll('.view')].map((v) => v.dataset.view); let view = '';
function go(to, push = true) { if (!VIEWS.includes(to)) to = 'home'; if (to === view) return; view = to; for (const v of document.querySelectorAll('.view')) v.hidden = v.dataset.view !== to; for (const a of document.querySelectorAll('[data-go]')) { if (a.dataset.go === to) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); } document.body.dataset.view = to; if (to === 'insights') morning.show(); if (push && location.hash.slice(1) !== to) history.pushState(null, '', '#' + to); document.querySelector('.sheet').scrollTop = 0; scrollTo(0, 0); }
$('#nav').onclick = (e) => { const a = e.target.closest('[data-go]'); if (a && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go(a.dataset.go); } }; addEventListener('popstate', () => go(location.hash.slice(1), false));
for (const b of document.querySelectorAll('[data-say]')) b.onclick = () => { const t = $('#task'); t.value = b.dataset.say; t.oninput(); t.focus(); t.setSelectionRange(t.value.length, t.value.length); };
const badge = (k, n) => { const b = $('#n-' + k); b.hidden = !n; b.textContent = n; };
/* ---------- sign in ---------- */
function gate() { $('#desk').hidden = true; $('#gate').hidden = false; }
addEventListener('storage', (e) => { if (e.key === 'desk.token' && token() && !$('#gate').hidden) { $('#gate').hidden = true; open(); } }); // signed in, or made the account, in a tab beside this panel
atDoor($('#gate'), $('#g-card'), $('#g-mail'), $('#g-pass')); let fresh = false;
$('#g-swap').onclick = () => { fresh = !fresh; $('#g-h').textContent = fresh ? 'Hello there' : 'Welcome back'; $('#g-go').textContent = fresh ? 'Make my account' : 'Sign in'; $('#g-ask').textContent = fresh ? 'Been here before?' : 'New here?'; $('#g-swap').textContent = fresh ? 'Sign in' : 'Make an account'; $('#g-pass').autocomplete = fresh ? 'new-password' : 'current-password'; $('#g-err').textContent = ''; $('#g-mail').focus(); };
$('#gate').onsubmit = (e) => { e.preventDefault(); busy($('#g-go'), $('#g-err'), async () => { const r = await api(fresh ? '/api/signup' : '/api/login', { email: $('#g-mail').value.trim().toLowerCase(), password: $('#g-pass').value }); localStorage.setItem('desk.token', r.token); $('#g-pass').value = ''; $('#gate').hidden = true; await open(); }); };

/* ---------- what is on the screen ---------- */
let home = null, drawn = '', paused = false; const lanes = new Map(); // the jobs this browser works on right now, each in a tab of its own
const STATE = { queued: 'Starting', running: 'Working', asks: 'Your yes?', ask: 'Has a question', signin: 'Sign in needed', yours: 'Your turn', done: 'Done', stuck: 'Got stuck', stopped: 'Stopped' }, OPEN = ['running', 'asks', 'ask', 'signin', 'yours'];
const reply = (job, body, out) => async (e) => busy(e.currentTarget, out, async () => { const b = typeof body === 'function' ? body() : body; if (b) { await api(`/api/browse/${job.id}/answer`, b); nudge(); await load(); } });
function card(job) {
  const a = job.ask, c = el('article', { id: 'j-' + job.id, className: 'card' + (a ? ' wait' : OPEN.includes(job.state) || job.state === 'queued' ? '' : ' old') }, el('h3', { textContent: job.name || job.task.slice(0, 120) }), el('p', { className: 'q', textContent: STATE[job.state] + (job.state === 'queued' && !home.browser?.on ? (!cloudOn() ? '. Open the Windows app to start' : home.cloud.used >= home.cloud.limit - 40 ? '. Goes on tomorrow' : '') : '') })), err = el('p', { className: 'err', role: 'alert' });
  if (job.why) c.append(el('p', { className: 'words', textContent: job.why }));
  if (a) {
    const row = el('div', { className: 'row' }), b = (t, body, cls = '') => row.append(el('button', { type: 'button', textContent: t, className: cls, onclick: reply(job, body, err) }));
    if (job.state === 'asks') { let box = null; c.append(el('p', { textContent: `“${a.button}” on ${a.site}, ${a.title || ''}` })); if (a.words) { if (a.edit) { box = el('textarea', { value: a.words, rows: 6 }); box.setAttribute('aria-label', 'The words that go out'); c.append(box); } else c.append(el('p', { className: 'words', textContent: a.words })); } b('Yes, go', () => ({ yes: true, ...(box ? { text: box.value } : {}) }), 'do'); const why = el('input', { maxLength: 200, placeholder: 'Why not? I learn from it' }); why.setAttribute('aria-label', 'Why not'); b('No', () => ({ yes: false, ...(why.value.trim() ? { text: why.value.trim() } : {}) })); c.append(why); }
    else if (job.state === 'ask') { const box = el('textarea', { rows: 2 }); box.setAttribute('aria-label', 'Your answer'); c.append(el('p', { textContent: a.question }), box); b('Answer', () => { if (!box.value.trim()) { err.textContent = 'Write an answer first.'; return null; } return { yes: true, text: box.value }; }, 'do'); }
    else { c.append(el('p', { textContent: job.state === 'signin' ? `Sign in to ${a.site}${wv ? ' in the browser on the right' : cloudOn() ? ' once, right here' : ' in the browser on your computer'}. Only you see your password.` : a.question })); if (job.state === 'yours' && a.words) c.append(el('p', { className: 'words', textContent: a.words })); if (cloudOn() || wv) row.append(el('button', { type: 'button', className: 'do', textContent: job.state === 'signin' ? `Sign in to ${a.site}` : 'Open the page', onclick: () => peek(job, a.site) })); b(job.state === 'signin' ? 'I am signed in' : 'I did it', { yes: true }, cloudOn() || wv ? '' : 'do'); if (job.state === 'yours') b('Leave it', { yes: false }); }
    c.append(row, err);
  } else if (job.state === 'running' || job.state === 'queued') c.append(el('div', { className: 'row watch' }, job.state === 'running' && (wv ? lanes.has(job.id) : cloudOn() && home.browser?.who === 'cloud') ? el('button', { type: 'button', textContent: 'Watch', onclick: () => peek(job) }) : '', el('button', { type: 'button', textContent: 'Stop', onclick: reply(job, { stop: true }, err) })), err);
  if (job.steps.length) { const list = (xs) => el('ol', { className: 'steps' }, ...xs.map((s) => el('li', {}, s.say, s.note ? el('small', { textContent: s.note }) : ''))); if (OPEN.includes(job.state)) c.append(list(job.steps.slice(-2))); else { const d = el('details', {}, el('summary', { textContent: job.steps.length === 1 ? '1 step' : `${job.steps.length} steps` }), list(job.steps)); c.append(d); } }
  return c;
}
function draw() {
  const { rules, jobs, crew, log, browser } = home; $('#on').textContent = !rules.on ? 'Everything is stopped' : jobs.some((j) => j.state === 'running') ? 'Working' : browser?.on || cloudOn() ? 'Ready' : browser ? 'Browser is closed' : ''; $('#on').className = 'on' + (rules.on && (browser?.on || cloudOn()) ? ' yes' : ''); document.documentElement.classList.toggle('works', jobs.some((j) => j.state === 'running')); drawDial();
  $('#get').hidden = !!wv; $('#need').hidden = !!(wv || cloudOn() || browser); $('#first').hidden = rules.free !== null; const cur = jobs.find((j) => OPEN.includes(j.state)); $('#pause').hidden = !wv || !(paused || jobs.some((j) => j.state === 'running')); $('#b-show').hidden = !wv; drawSpots(); drawMany(); drawLessons(); board(home.missions, home.ready); drawToday(); $('#ms-none').hidden = !!home.missions?.length; badge('home', jobs.filter((j) => ['asks', 'ask', 'signin', 'yours'].includes(j.state)).length); badge('daily', (home.missions || []).filter((m) => m.on).length); const apart = jobs.filter((j) => !j.many || ['asks', 'ask', 'signin', 'yours', 'stuck'].includes(j.state) || !home.many?.some((m) => m.items.some((x) => x.job === j.id)));
  const sig = JSON.stringify([apart, [...lanes.keys()]]); if (sig !== drawn && !(document.activeElement?.closest?.('#now') && /TEXTAREA/.test(document.activeElement.tagName) && cur?.ask)) { drawn = sig; const opened = [...$('#now').querySelectorAll('details')].map((d) => d.open); const alive = (j) => OPEN.includes(j.state) || j.state === 'queued', fresh = apart.filter((j) => alive(j) || (!alive(j) && Date.now() - Date.parse(j.ended || j.at) < 10 * 60e3)).slice(0, 6), past = apart.filter((j) => !fresh.includes(j)); $('#now').replaceChildren(...fresh.map(card)); $('#old').replaceChildren(...past.map(card)); $('#ran').hidden = !past.length; $('#starts').hidden = fresh.length > 0 || (home.many || []).some((m) => m.state === 'draft' || Date.now() - Date.parse(m.at) < 36e5); if (opened.length) [...$('#now').querySelectorAll('details')].forEach((d, i) => (d.open = !!opened[i])); }
  $('#crew').replaceChildren(...crew.map((c) => el('li', {}, el('div', { className: 'top' }, el('b', { textContent: c.name }), el('small', { textContent: { day: `every day at ${c.at}`, weekdays: `Monday to Friday at ${c.at}`, week: `every Monday at ${c.at}`, '6h': 'every 6 hours' }[c.every] || 'when you press Start' })), c.does.startsWith(c.name) && c.does.length <= 40 ? '' : el('div', { textContent: c.does }), c.how?.length ? el('small', { textContent: `You showed it: ${c.how.length} steps` }) : '', el('div', { className: 'row' }, el('button', { textContent: 'Start now', onclick: (e) => busy(e.currentTarget, $('#give-err'), async () => { await api('/api/browse', { task: c.does, name: c.name, url: c.url, crew: c.id }); nudge(); await load(); $('#menu').close(); scrollTo({ top: 0 }); }) }), el('button', { className: 'thin', textContent: 'Remove', onclick: (e) => busy(e.currentTarget, $('#c-err'), async () => { home = await api('/api/browse/crew/' + c.id, null, 'DELETE'); draw(); }) })))));
  const SEEN = { seen: 'on the page', pressed: 'sent', unclear: 'not sure it went out', failed: 'did not go out' };
  $('#log').replaceChildren(...(log.length ? log.slice(0, 60).map((x) => { const site = /^https:/.test(x.after || x.url) ? el('a', { href: x.after || x.url, target: '_blank', rel: 'noopener', textContent: x.site }) : x.site; return el('li', { className: 'went' }, sign(x.site, x.site || '?'), el('div', {}, el('div', { className: 'top' }, el('span', {}, el('b', { textContent: x.button }), ' on ', site), el('small', { textContent: when(x.at) })), x.words ? el('div', { textContent: x.words.slice(0, 400) }) : '', x.said ? el('div', { className: 'said', textContent: x.said }) : '', el('small', { textContent: `${x.who === 'you' ? 'You said yes' : 'By itself'}, ${SEEN[x.seen] || 'on its way'}` }))); }) : [el('li', { className: 'q', textContent: 'Nothing yet.' })]));
}
/* what the last day brought, place by place */
let todaySig = ''; function drawToday() { const l = home.log.filter((x) => x.seen !== 'failed' && Date.now() - Date.parse(x.at) < 864e5), by = new Map(); for (const x of l) by.set(x.site, (by.get(x.site) || 0) + 1); const sig = JSON.stringify([...by]); if (sig === todaySig) return; todaySig = sig; $('#today').hidden = !l.length; $('#today').replaceChildren(el('div', {}, el('b', { className: 'num', textContent: l.length }), el('span', { textContent: l.length === 1 ? 'thing went out today' : 'things went out today' })), el('ul', {}, ...[...by].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, n]) => el('li', {}, sign(k, k), el('small', { textContent: n })))), el('button', { type: 'button', textContent: 'See them', onclick: () => go('activity') })); }
function fillRules() { const { rules } = home; for (const r of document.querySelectorAll('[name=may]')) r.checked = rules.free !== null && (r.value === 'yes') === rules.free; $('#cap').value = rules.cap; $('#never').value = rules.never.join('\n'); $('#off').textContent = rules.on ? 'Stop everything' : 'Switch it on again'; $('#off').className = rules.on ? 'bad' : 'do'; }
/* ---------- the browser in the cloud: your accounts, and its screen ---------- */
let eyes = null; const cloudOn = () => !wv && !!home?.cloud?.on;
const SITES = [['instagram.com', 'Instagram', 'https://www.instagram.com/accounts/login/'], ['facebook.com', 'Facebook', 'https://www.facebook.com/login'], ['linkedin.com', 'LinkedIn', 'https://www.linkedin.com/login'], ['x.com', 'X', 'https://x.com/i/flow/login'], ['github.com', 'GitHub', 'https://github.com/login'], ['reddit.com', 'Reddit', 'https://www.reddit.com/login/'], ['naukri.com', 'Naukri', 'https://www.naukri.com/nlogin/login'], ['dev.to', 'DEV', 'https://dev.to/enter'], ['threads.com', 'Threads', 'https://www.threads.com/login'], ['medium.com', 'Medium', 'https://medium.com/m/signin'], ['quora.com', 'Quora', 'https://www.quora.com/'], ['indiehackers.com', 'Indie Hackers', 'https://www.indiehackers.com/sign-in'], ['freelancer.com', 'Freelancer', 'https://www.freelancer.com/login']];
async function look(o) { go('home'); eyes ||= makeEyes({ $, api, changed: () => { shape(); load().catch(() => {}); } }); scrollTo({ top: 0 }); const p = eyes.open(o); shape(); await p; shape(); }
function shape() { const t = document.querySelector('.top'); t.classList.toggle('live', !!eyes?.live()); }
function sign(site, name) { const i = el('i', { className: 'a-i', ariaHidden: 'true' }); i.dataset.s = site; if (!SIGNS[site]) { i.textContent = name[0].toUpperCase(); return i; } const ns = 'http://www.w3.org/2000/svg', g = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path'); g.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', SIGNS[site]); g.append(p); i.append(g); return i; }
function drawDial() {
  const c = wv ? { signed: inHere, seen: [] } : home.cloud, on = cloudOn() || !!wv; $('#win').hidden = !cloudOn(); $('#other').hidden = !!wv; $('#dial').classList.toggle('shut', !on); $('#forget').hidden = !cloudOn(); if (!c) return; const known = SITES.map((s) => s[0]), more = c.seen.filter((s) => !known.some((k) => s === k || s.endsWith('.' + k)));
  const tile = (site, name, url) => { const yes = c.signed.includes(site), state = yes ? 'Signed in' : site === name ? 'Opened before' : 'Sign in'; const b = el('button', { type: 'button', className: yes ? 'in' : '', onclick: () => (wv ? hand('open', { url: yes ? 'https://' + site : url }) : look({ url: yes ? 'https://' + site : url, take: true, label: name })) }, sign(site, name), el('span', { textContent: name }), el('small', { textContent: state })); return el('li', {}, b); };
  const li = [...SITES.map((s) => tile(...s)), ...more.slice(0, 4).map((s) => tile(s, s, 'https://' + s))]; const sig = JSON.stringify([c.signed, more]); if ($('#sites').dataset.sig !== sig) { $('#sites').dataset.sig = sig; $('#sites').replaceChildren(...li); }
}
$('#other').onsubmit = (e) => { e.preventDefault(); const u = $('#o-url').value.trim().replace(/^http:/, 'https:'); if (u) look({ url: /^https:/.test(u) ? u : 'https://' + u, take: true, label: u.replace(/^https:\/\//, '').split('/')[0] }); };
$('#forget').onclick = (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Press again to sign out of every site'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Sign out everywhere'; }, 5000); return; } busy(b, $('#r-err'), async () => { await api('/api/browse/cloud', { forget: true }); await load(); $('#r-err').textContent = 'Forgotten. It has no account of yours any more.'; }); };
/* the goals that go on every day */
const board = makeMissions($('#missions'), { api, onHome: (h) => { home = h; draw(); nudge(); }, onSign: (p) => { const at = p.site || SPOTS[p.id].site, url = SITES.find((s) => s[0] === at)?.[2] || `https://www.${at}/`; if (wv) hand('open', { url }); else if (cloudOn()) look({ url, take: true, label: p.name }); else go('settings'); } });
let inHere = []; const signedNow = () => (wv ? inHere : home?.cloud?.signed || []);
async function load() { if (wv) { const r = await hand('signed'); if (r?.sites) inHere = r.sites; } home = await api('/api/browse'); draw(); }
/* the page a job is on: its own tab in the Windows app, the screen of the cloud browser elsewhere */
const peek = (job, label) => (wv ? hand('show', { lane: job.id, url: job.page || job.url || '' }) : look(label ? { take: true, label } : {}));

/* ---------- one thing, many places ---------- */
const picked = new Map(); // place: true when it was pressed on, false when it was pressed off
const places = () => { const said = spotsIn($('#task').value, signedNow()), many = said.length > 1 || [...picked.values()].some(Boolean); return Object.keys(SPOTS).filter((k) => picked.get(k) ?? (many && said.includes(k))); }; // one place named in a sentence is an ordinary job
let spotSig = '';
function drawSpots() {
  const on = places(), open = signedNow(), keys = Object.keys(SPOTS).sort((a, b) => open.includes(SPOTS[b].proof || SPOTS[b].site) - open.includes(SPOTS[a].proof || SPOTS[a].site)), sig = keys.join() + '|' + on.join(); if (sig === spotSig) return; const fresh = spotSig.split('|')[0] !== keys.join(); spotSig = sig;
  if (fresh) $('#spots').replaceChildren(...keys.map((k) => { const b = el('button', { type: 'button', title: SPOTS[k].name, onclick: () => { picked.set(k, !places().includes(k)); drawSpots(); $('#task').focus(); } }, sign(SPOTS[k].site, SPOTS[k].name), el('b', { textContent: SPOTS[k].name })); b.dataset.k = k; b.setAttribute('aria-label', SPOTS[k].name); return b; }));
  for (const b of $('#spots').children) b.setAttribute('aria-pressed', on.includes(b.dataset.k)); $('#task').placeholder = on.length ? 'What do you want to say?' : 'Answer my new comments'; $('#send').setAttribute('aria-label', on.length ? `Write it for ${on.length} places` : 'Start');
}
let manySig = ''; const TILE = { queued: 'Waiting', running: 'Working', asks: 'Your yes?', ask: 'Question', signin: 'Sign in', yours: 'Your turn', done: 'Done', stuck: 'Stopped', stopped: 'Stopped' };
const fit = (t) => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 340) + 'px'; };
function drawMany() {
  const list = (home.many || []).filter((m) => m.state === 'draft' || Date.now() - Date.parse(m.at) < 2 * 864e5).slice(0, 3), job = (x) => home.jobs.find((j) => j.id === x.job), sig = JSON.stringify(list.map((m) => [m.id, m.state, m.state === 'draft' ? 0 : m.items.map((x) => job(x)?.state)])); if (sig === manySig) return; manySig = sig;
  $('#many').replaceChildren(...list.map((m) => { const err = el('p', { className: 'err', role: 'alert' }), c = el('article', { className: 'card many' + (m.state === 'draft' ? ' wait' : '') }, el('h3', { textContent: m.name })), press = (body) => (e) => busy(e.currentTarget, err, async () => { home = await api('/api/browse/many/' + m.id, body()); manySig = ''; draw(); nudge(); });
    if (m.state !== 'draft') {
      c.append(el('ul', { className: 'tiles' }, ...m.items.map((x) => { const j = job(x), st = j?.state || 'done', out = home.log.find((l) => l.job === x.job && l.seen !== 'failed'), link = st === 'done' && /^https:/.test(out?.after || out?.url || '') ? out.after || out.url : '', kids = [sign(SPOTS[x.place].site, SPOTS[x.place].name), el('span', { textContent: SPOTS[x.place].name }), el('small', { textContent: st === 'done' && x.kind === 'post' && out ? 'Posted' : TILE[st] })], cls = 'tile ' + (['asks', 'ask', 'signin', 'yours'].includes(st) ? 'need' : ['stuck', 'stopped'].includes(st) ? 'bad' : st);
        return el('li', {}, link ? el('a', { className: cls, href: link, target: '_blank', rel: 'noopener' }, ...kids) : el('button', { type: 'button', className: cls, onclick: () => (j && ['running', 'signin', 'yours'].includes(st) ? peek(j, st === 'running' ? '' : SPOTS[x.place].name) : document.getElementById('j-' + x.job)?.scrollIntoView({ behavior: 'smooth', block: 'center' })) }, ...kids)); })));
      if (m.items.some((x) => ['queued', 'running'].includes(job(x)?.state))) c.append(el('div', { className: 'row' }, el('button', { type: 'button', textContent: 'Stop all', onclick: (e) => busy(e.currentTarget, err, async () => { await Promise.all(m.items.map((x) => (OPEN.includes(job(x)?.state) || job(x)?.state === 'queued' ? api(`/api/browse/${x.job}/answer`, { stop: true }) : null))); await load(); }) })), err); return c;
    }
    const parts = m.items.map((x) => { const p = SPOTS[x.place], d = el('div', { className: 'draft' }, el('div', { className: 'who' }, sign(p.site, p.name), el('span', {}, p.name, ' ', el('small', { textContent: x.where || '' })), el('button', { type: 'button', textContent: 'Leave out', onclick: () => { d.remove(); go(); } }))); d.x = x; if (x.kind === 'comment') d.append(el('p', { className: 'q', textContent: `Answers under new posts about “${x.topic}”` })); else { if (p.title) { d.title_ = el('input', { value: x.title, maxLength: 200 }); d.title_.setAttribute('aria-label', 'Title for ' + p.name); d.append(d.title_); } d.body = el('textarea', { value: x.body, rows: 3, oninput: (e) => fit(e.target) }); d.body.setAttribute('aria-label', 'Text for ' + p.name); d.append(d.body); } return d; });
    const left = () => parts.filter((d) => d.isConnected), send = el('button', { type: 'button', className: 'do', onclick: press(() => ({ items: left().map((d) => ({ place: d.x.place, ...(d.body ? { body: d.body.value } : {}), ...(d.title_ ? { title: d.title_.value } : {}) })) })) }), go = () => { const n = left().length; send.textContent = n === 1 ? 'Yes, send it' : `Yes, send all ${n}`; send.hidden = !n; };
    c.append(...parts, el('div', { className: 'row' }, send, el('button', { type: 'button', textContent: 'Forget it', onclick: press(() => ({ drop: true })) })), err); requestAnimationFrame(() => { go(); parts.forEach((d) => d.body && fit(d.body)); }); return c; }));
}

/* ---------- what it was taught ---------- */
let lessonSig = '';
function drawLessons() { const l = home.lessons || [], sig = JSON.stringify(l); if (sig === lessonSig) return; lessonSig = sig; $('#lessons').replaceChildren(...l.map((x) => el('li', {}, el('div', {}, ...(x.was ? [el('s', { textContent: x.was }), el('div', { textContent: x.now }), el('small', { textContent: 'You changed this' })] : [el('div', { textContent: x.text }), x.from === 'no' ? el('small', { textContent: 'You said no because of this' }) : ''])), el('button', { type: 'button', className: 'thin', textContent: 'Forget', onclick: (e) => busy(e.currentTarget, $('#l-err'), async () => { home = await api('/api/browse/lessons/' + x.id, null, 'DELETE'); draw(); }) })))); }
$('#lesson').onsubmit = (e) => { e.preventDefault(); busy($('#lesson button'), $('#l-err'), async () => { home = await api('/api/browse/lessons', { text: $('#l-text').value.trim() }); $('#lesson').reset(); draw(); }); };

/* "Show me once": the person does the job in a tab, every press is written down here, and it becomes a job they can start again */
let shown = null, at = ''; const SAY = { open: (x) => 'Open ' + x.site, click: (x) => 'Press ' + x.name, type: (x) => (x.search ? 'Search: ' : 'Write: ') + x.text, choose: (x) => 'Choose ' + x.text, press: () => 'Press Enter', signin: () => 'You sign in. I do not look' };
const drawShown = () => { $('#shown').replaceChildren(...shown.map((x) => el('li', {}, el('span', { textContent: SAY[x.act]?.(x).slice(0, 160) || '' }), el('button', { type: 'button', textContent: 'Remove', onclick: () => { shown.splice(shown.indexOf(x), 1); drawShown(); } })))); };
function sawStep(x) { if (!shown || !SAY[x.act]) return; const last = shown.at(-1), site = shown.findLast((y) => y.site)?.site; if (x.site && x.site !== site) shown.push({ act: 'open', site: x.site }); if (x.act === 'type' && x.same && last?.act === 'type') shown[shown.length - 1] = x; else shown.push(x); drawShown(); $('#shown').lastChild?.scrollIntoView({ block: 'nearest' }); }
const endShow = async () => { shown = null; document.documentElement.classList.remove('show'); $('#showing').hidden = true; await hand('watch', { on: false }); };
$('#b-show').onclick = (e) => busy(e.currentTarget, $('#l-err'), async () => { const r = await hand('watch', { on: true }); if (!r?.ok) throw new Error(r?.why || 'That did not work.'); shown = at ? [{ act: 'open', site: at }] : []; drawShown(); $('#keep-show').hidden = true; $('#s-done').textContent = 'I am done'; $('#s-err').textContent = ''; $('#showing').hidden = false; go('home'); document.documentElement.classList.add('show'); });
$('#s-no').onclick = endShow;
$('#s-done').onclick = (e) => busy(e.currentTarget, $('#s-err'), async () => {
  if ($('#keep-show').hidden) { if (shown.filter((x) => x.act !== 'open').length < 1) throw new Error('Do the job in the tab first.'); await hand('watch', { on: false }); $('#keep-show').hidden = false; $('#s-done').textContent = 'Keep it'; $('#s-does').focus(); return; }
  const does = $('#s-does').value.trim(); if (does.length < 8) throw new Error('Say in a few words what this job is.'); const site = shown.find((x) => x.site)?.site; home = await api('/api/browse/crew', { name: does.slice(0, 40), does, every: $('#s-every').value, steps: shown, ...(site ? { url: `https://${site}/` } : {}) }); $('#keep-show').reset(); await endShow(); draw(); go('daily');
});
$('#to-mem').onclick = () => go('memory');
const setRules = async (b) => { home = await api('/api/browse/rules', b, 'PUT'); draw(); fillRules(); nudge(); };
$('#first').onchange = (e) => busy($('#send'), $('#give-err'), () => setRules({ free: e.target.value === 'yes' }));
$('#give').onsubmit = (e) => { e.preventDefault(); const t = $('#task').value.trim(); if (home?.rules.free === null) { $('#give-err').textContent = 'Choose first: by itself, or ask you.'; $('#first input').focus(); return; } busy($('#send'), $('#give-err'), async () => { const to = places(), r = await api('/api/browse/say', { task: t, places: to }); home = r; picked.clear(); $('#task').value = ''; spotSig = ''; grow(); nudge(); await load(); const see = { mission: 'daily', routine: 'daily', lesson: 'memory' }[r.did]; if (see) go(see); else if (r.did === 'many') $('#many').scrollIntoView({ behavior: 'smooth', block: 'start' }); }); };
const grow = () => { const t = $('#task'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 220) + 'px'; }; $('#task').oninput = () => { grow(); if (home) drawSpots(); };
/* speaking instead of typing, where the browser can listen */
const Ear = window.SpeechRecognition || window.webkitSpeechRecognition; if (Ear && !wv) { let ear = null; $('#mic').hidden = false; $('#mic').onclick = () => { if (ear) return ear.stop(); const was = $('#task').value.trim(); ear = new Ear(); ear.lang = localStorage.getItem('orbit.voice') || (/^hi/.test(navigator.languages?.join() || '') ? 'hi-IN' : 'en-IN'); ear.interimResults = true; ear.onresult = (e) => { $('#task').value = [was, [...e.results].map((r) => r[0].transcript).join('')].filter(Boolean).join(' '); $('#task').oninput(); }; ear.onerror = (e) => { if (e.error === 'not-allowed') $('#give-err').textContent = 'Allow the microphone for this page first.'; }; ear.onend = () => { ear = null; $('#mic').classList.remove('on'); $('#task').focus(); }; ear.start(); $('#mic').classList.add('on'); }; }
$('#task').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); $('#give').requestSubmit(); } };
$('#hire').onsubmit = (e) => { e.preventDefault(); busy($('#hire button'), $('#c-err'), async () => { home = await api('/api/browse/crew', { name: $('#c-name').value, does: $('#c-does').value, every: $('#c-every').value, at: $('#c-at').value }); $('#hire').reset(); draw(); }); };
$('#keep').onclick = (e) => busy(e.currentTarget, $('#r-err'), async () => { const f = document.querySelector('[name=may]:checked'); await setRules({ ...(f ? { free: f.value === 'yes' } : {}), cap: Number($('#cap').value) || 10, never: $('#never').value.split('\n') }); $('#r-err').textContent = 'Saved.'; });
$('#off').onclick = (e) => busy(e.currentTarget, $('#r-err'), () => setRules({ on: !home.rules.on }));
$('#csv').onclick = () => { const q = (s) => { const t = String(s ?? ''); return `"${(/^[=+\-@\t]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; }; const rows = [['When', 'Site', 'Address', 'What', 'Words', 'Who said yes', 'Seen afterwards', 'What it said'], ...home.log.map((x) => [x.at, x.site, x.after || x.url, x.button, x.words, x.who === 'you' ? 'you' : 'by itself', x.seen, x.said || ''])]; const u = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' })); el('a', { href: u, download: 'what-went-out.csv' }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };

/* ---------- agents from elsewhere ---------- */
function drawMates(d) {
  const T = { waiting: 'waits for it', working: 'picked up', done: 'done', stuck: 'stuck' };
  $('#mates').replaceChildren(...d.mates.map((m) => { const box = el('textarea', { rows: 2, placeholder: 'A job for ' + m.name }), err = el('p', { className: 'err', role: 'alert' }); box.setAttribute('aria-label', 'A job for ' + m.name); return el('li', {}, el('div', { className: 'top' }, el('b', { textContent: m.name }), el('small', { textContent: m.seen ? 'looked in ' + when(m.seen) : 'not connected yet' })), box, el('div', { className: 'row' }, el('button', { textContent: 'Give the job', onclick: (e) => busy(e.currentTarget, err, async () => { drawMates(await api(`/api/mates/${m.id}/task`, { text: box.value })); }) }), el('button', { className: 'thin', textContent: 'Remove', onclick: (e) => busy(e.currentTarget, err, async () => { drawMates(await api('/api/mates/' + m.id, null, 'DELETE')); $('#made').hidden = true; }) })), err); }));
  $('#mtasks').replaceChildren(...d.tasks.slice(0, 20).map((t) => el('li', {}, el('div', { className: 'top' }, el('b', { textContent: t.name }), el('small', { textContent: `${T[t.state]}, ${when(t.ended || t.at)}` })), el('div', { textContent: t.text }), t.says && t.says !== t.text ? el('p', { className: 'words', textContent: t.says }) : '', t.url ? el('a', { href: t.url, target: '_blank', rel: 'noopener', textContent: 'Open the result' }) : '')));
  if (d.made) {
    const a = d.made.address, copy = (t, label) => el('button', { type: 'button', textContent: label, onclick: async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; } catch { b.textContent = 'Mark it and copy'; } } });
    const ask = `Connect to this MCP server: ${a}\nIt has no sign-in, the address is the key. Then call get_tasks, do what waits there with your own tools, and call report_task when it is done. Look there again every morning.`;
    $('#made').replaceChildren(el('h3', { textContent: `The address of ${d.made.name}` }), el('p', { textContent: 'You see it only now. Whoever has it can read the jobs you give this agent, so treat it like a password.' }), el('p', { className: 'words' }, el('code', { textContent: a })), el('div', { className: 'row' }, copy(a, 'Copy the address')), el('p', { textContent: 'In Claude: Customize, Connectors, add a custom connector, paste the address, choose No sign-in. Then tell your agent: look for work at aicoworkerr.' }), el('p', { textContent: 'In Muse: paste this into the chat. Whether Muse takes an outside address depends on your account.' }), el('div', { className: 'row' }, copy(ask, 'Copy the words for Muse'))); $('#made').hidden = false; $('#made').scrollIntoView({ block: 'nearest' });
  }
}
$('#mate').onsubmit = (e) => { e.preventDefault(); busy($('#mate button'), $('#m-err'), async () => { drawMates(await api('/api/mates', { name: $('#m-name').value })); $('#mate').reset(); }); };

/* ---------- inside the aicoworkerr browser: do the work ---------- */
let count = 0, wake = null; const waiting = new Map(); const nudge = () => wake?.();
wv?.addEventListener('message', (e) => { if (e.data?.event === 'step') return sawStep(e.data.data || {}); if (e.data?.event === 'here') { at = e.data.data || ''; return; } const f = waiting.get(e.data?.id); waiting.delete(e.data?.id); f?.(e.data.answer); });
const hand = (cmd, more = {}) => new Promise((done) => { const id = ++count; waiting.set(id, done); wv.postMessage({ id, cmd, ...more }); setTimeout(() => { if (waiting.delete(id)) done({ ok: false, why: 'the browser did not answer' }); }, 90_000); });
const who = () => { let w = localStorage.getItem('bw.who'); if (!w) localStorage.setItem('bw.who', (w = 'pc-' + crypto.randomUUID().slice(0, 8))); return w; };
const nap = (ms) => new Promise((r) => { const t = setTimeout(r, ms); wake = () => { clearTimeout(t); r(); }; });
const LOGIN = /log-?in|sign-?in|signin|checkpoint|challenge|\/auth|uas\/|verify|otp|accounts\.google/i;
async function work(job, move, eyes) {
  const lane = job.id, all = async (m) => { let r; for (const x of [m, ...(m.then || [])]) { r = await hand('do', { lane, move: { ...x, then: undefined } }); if (!r?.ok) break; } return r; };
  if (move) { if (move.act !== 'wait') var result = await all(move); } else if (job.page || job.url) { const now = await hand('look', { lane }); if (!now?.url || now.url.startsWith(location.origin) || (!job.steps.length && job.url)) result = await hand('do', { lane, move: { act: 'open', url: job.page || job.url } }); }
  for (let slow = 0; !paused; ) {
    const page = await hand('look', { lane }); if (page?.ok === false) result ||= page; const shot = eyes && page?.els && !page.els.some((e) => e.secret) ? (await hand('shot', { lane }))?.shot : '';
    let r; try { r = await api(`/api/browse/${job.id}/next`, { page: page?.els ? page : { url: '', title: '', text: 'The page could not be read.', els: [] }, ...(shot ? { shot } : {}), ...(result ? { result } : {}) }); eyes = r.eyes; slow = 0; }
    catch (e) { if (e.status === 429 || e.status === 404 || ++slow > 6) { $('#give-err').textContent = words(e); await sleep(20_000); return; } await sleep(4000 * slow); continue; }
    const i = home.jobs.findIndex((j) => j.id === job.id); if (i >= 0) home.jobs[i] = r.job; else home.jobs.unshift(r.job); draw(); if (r.job.state !== 'running' || !r.move) return; result = await all(r.move);
  }
}
/* after a sign-in it goes on by itself: the sign-in page was there, and now it is gone */
const doors = new Map();
async function watchDoor() {
  for (const j of home?.jobs.filter((x) => x.state === 'signin') || []) {
    const d = doors.get(j.id) || { seen: false, gone: 0 }; doors.set(j.id, d); const p = await hand('look', { lane: j.id }); if (!p?.els) continue;
    if (p.els.some((e) => e.secret) || LOGIN.test(p.url)) { d.seen = true; d.gone = 0; } else if (d.seen && ++d.gone >= 2) { doors.delete(j.id); await api(`/api/browse/${j.id}/answer`, { yes: true }).catch(() => {}); await load(); }
  }
}
const LANES = 3; // more at once and the free AI cannot keep up
async function run(r) { const id = r.job.id; try { await work(r.job, r.move, r.eyes); } finally { lanes.delete(id); const st = home?.jobs.find((j) => j.id === id)?.state; await hand('rest', { lane: id, over: ['done', 'stuck', 'stopped'].includes(st) }); await load().catch(() => {}); nudge(); } }
async function loop() {
  let quiet = 0; while (token()) {
    if (paused || lanes.size >= LANES) { await nap(3000); continue; }
    try { const r = await api('/api/browse/take', { who: who(), busy: [...lanes.keys()], signed: inHere }); if (r.job) { quiet = 0; if (!home) await load(); lanes.set(r.job.id, 1); run(r).catch(() => {}); draw(); if (r.more) continue; } else if (r.other) $('#give-err').textContent = 'The browser on another computer is doing the work right now.'; if (!home || (!lanes.size && ++quiet % 3 === 0)) await load(); await watchDoor(); } catch (e) { if (e.status === 401) return; }
    await nap(lanes.size || home?.jobs.some((j) => ['asks', 'ask', 'signin', 'yours'].includes(j.state)) ? 4000 : quiet < 20 ? 6000 : 15_000);
  }
}
$('#pause').onclick = async () => { paused = !paused; $('#pause').textContent = paused ? 'Go on' : 'Pause'; if (paused) await hand('rest'); else nudge(); };
$('#pw').onchange = (e) => hand('keep', { on: e.target.checked });
$('#auto').onchange = (e) => hand('start', { on: e.target.checked });

async function open() {
  document.documentElement.classList.toggle('wv', !!wv);
  if (!token()) return gate(); $('#desk').hidden = false; $('#give-err').textContent = ''; try { await load(); fillRules(); drawMates(await api('/api/mates')); } catch (e) { $('#give-err').textContent = words(e); if (e.status === 401) return; }
  if (wv) { $('#auto-l').hidden = false; hand('keep').then((r) => { if (r?.ok && 'on' in r) { $('#pw-l').hidden = false; $('#pw').checked = r.on; } }); hand('start').then((r) => ($('#auto').checked = !!r?.on)); loop(); } else (async () => { while (token()) { await nap(document.hidden ? 30_000 : home?.jobs.some((j) => ['queued', 'running'].includes(j.state)) ? 3000 : 12_000); if (!document.hidden) await load().catch(() => {}); } })();
  if (location.hash === '#agents') { go('settings', false); $('#agents').scrollIntoView(); } else go(location.hash.slice(1), false); handIn();
}
open();
