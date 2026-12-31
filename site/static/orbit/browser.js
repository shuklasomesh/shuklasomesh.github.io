// The panel of the browser coworker. On a phone or in any browser it gives jobs and answers questions.
import { makeEyes } from './eyes.js';
import { SIGNS } from './signs.js';
// Inside the aicoworkerr browser it also does the work: look at the page, ask the server for the next move, make it, look again.
const $ = (s) => document.querySelector(s), wv = window.chrome?.webview, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null && k !== '')); return e; };
let base = JSON.parse(localStorage.getItem('desk.cfg') || '{}').api; if (typeof base !== 'string') base = (await (await fetch('/orbit/config.json')).json()).api || '';
const token = () => localStorage.getItem('desk.token');
async function api(path, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(base + path, { method, headers: { ...(token() ? { authorization: 'Bearer ' + token() } : {}), 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/api/login') { localStorage.removeItem('desk.token'); gate(); } if (!r.ok) throw Object.assign(new Error(j.error || 'The server said ' + r.status), { status: r.status }); return j;
}
const words = (e) => (e.message === 'Failed to fetch' ? 'No connection. Try again in a moment.' : e.message);
const busy = async (b, out, f) => { b.disabled = true; out.textContent = ''; try { await f(); } catch (e) { out.textContent = words(e); } finally { b.disabled = false; } };
const when = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/* ---------- sign in ---------- */
function gate() { $('#desk').hidden = true; $('#m-open').hidden = true; $('#gate').hidden = false; }
$('#gate').onsubmit = (e) => { e.preventDefault(); busy($('#gate button'), $('#g-err'), async () => { const r = await api('/api/login', { email: $('#g-mail').value.trim(), password: $('#g-pass').value }); localStorage.setItem('desk.token', r.token); $('#g-pass').value = ''; $('#gate').hidden = true; await open(); }); };

/* ---------- what is on the screen ---------- */
let home = null, drawn = '';
const STATE = { queued: 'Starting', running: 'Working', asks: 'Your yes?', ask: 'Has a question', signin: 'Sign in needed', yours: 'Your turn', done: 'Done', stuck: 'Got stuck', stopped: 'Stopped' }, OPEN = ['running', 'asks', 'ask', 'signin', 'yours'];
const reply = (job, body, out) => async (e) => busy(e.currentTarget, out, async () => { const b = typeof body === 'function' ? body() : body; if (b) { await api(`/api/browse/${job.id}/answer`, b); nudge(); await load(); } });
function card(job) {
  const a = job.ask, c = el('article', { className: 'card' + (a ? ' wait' : OPEN.includes(job.state) || job.state === 'queued' ? '' : ' old') }, el('h3', { textContent: job.name || job.task.slice(0, 120) }), el('p', { className: 'q', textContent: STATE[job.state] + (job.state === 'queued' && !home.browser?.on ? (!cloudOn() ? '. Open the Windows app to start' : home.cloud.used >= home.cloud.limit - 40 ? '. Goes on tomorrow' : '') : '') })), err = el('p', { className: 'err', role: 'alert' });
  if (job.why) c.append(el('p', { className: 'words', textContent: job.why }));
  if (a) {
    const row = el('div', { className: 'row' }), b = (t, body, cls = '') => row.append(el('button', { type: 'button', textContent: t, className: cls, onclick: reply(job, body, err) }));
    if (job.state === 'asks') { let box = null; c.append(el('p', { textContent: `“${a.button}” on ${a.site}, ${a.title || ''}` })); if (a.words) { if (a.edit) { box = el('textarea', { value: a.words, rows: 6 }); box.setAttribute('aria-label', 'The words that go out'); c.append(box); } else c.append(el('p', { className: 'words', textContent: a.words })); } b('Yes, go', () => ({ yes: true, ...(box ? { text: box.value } : {}) }), 'do'); b('No', { yes: false }); }
    else if (job.state === 'ask') { const box = el('textarea', { rows: 2 }); box.setAttribute('aria-label', 'Your answer'); c.append(el('p', { textContent: a.question }), box); b('Answer', () => { if (!box.value.trim()) { err.textContent = 'Write an answer first.'; return null; } return { yes: true, text: box.value }; }, 'do'); }
    else { c.append(el('p', { textContent: job.state === 'signin' ? `Sign in to ${a.site}${wv ? ' in the browser on the right' : cloudOn() ? ' once, right here' : ' in the browser on your computer'}. Only you see your password.` : a.question })); if (job.state === 'yours' && a.words) c.append(el('p', { className: 'words', textContent: a.words })); if (cloudOn()) row.append(el('button', { type: 'button', className: 'do', textContent: job.state === 'signin' ? `Sign in to ${a.site}` : 'Open the page', onclick: () => look({ take: true, label: a.site }) })); b(job.state === 'signin' ? 'I am signed in' : 'I did it', { yes: true }, cloudOn() ? '' : 'do'); if (job.state === 'yours') b('Leave it', { yes: false }); }
    c.append(row, err);
  } else if (job.state === 'running' && cloudOn() && home.browser?.who === 'cloud') c.append(el('div', { className: 'row watch' }, el('button', { type: 'button', textContent: 'Watch it work', onclick: () => look({}) })));
  if (job.steps.length) { const list = (xs) => el('ol', { className: 'steps' }, ...xs.map((s) => el('li', {}, s.say, s.note ? el('small', { textContent: s.note }) : ''))); if (OPEN.includes(job.state)) c.append(list(job.steps.slice(-5))); else { const d = el('details', {}, el('summary', { textContent: job.steps.length === 1 ? '1 step' : `${job.steps.length} steps` }), list(job.steps)); c.append(d); } }
  return c;
}
function draw() {
  const { rules, jobs, crew, log, browser } = home; $('#on').textContent = !rules.on ? 'Everything is stopped' : browser?.on && (!cloudOn() || jobs.some((j) => j.state === 'running')) ? 'Working' : cloudOn() ? 'Ready' : browser ? 'Browser is closed' : ''; $('#on').className = 'on' + (rules.on && (browser?.on || cloudOn()) ? ' yes' : ''); drawDial();
  $('#get').hidden = !!wv; $('#need').hidden = !!(wv || cloudOn() || browser); $('#first').hidden = rules.free !== null; const cur = jobs.find((j) => OPEN.includes(j.state)); $('#stop').hidden = !cur; $('#stop').onclick = cur && reply(cur, { stop: true }, $('#give-err')); $('#pause').hidden = !wv;
  const sig = JSON.stringify(jobs); if (sig !== drawn && !(document.activeElement?.closest?.('#now') && /TEXTAREA/.test(document.activeElement.tagName) && cur?.ask)) { drawn = sig; const opened = [...$('#now').querySelectorAll('details')].map((d) => d.open); $('#now').replaceChildren(...jobs.slice(0, 6).map(card)); if (opened.length) [...$('#now').querySelectorAll('details')].forEach((d, i) => (d.open = !!opened[i])); }
  $('#crew').replaceChildren(...crew.map((c) => el('li', {}, el('div', { className: 'top' }, el('b', { textContent: c.name }), el('small', { textContent: { day: `every day at ${c.at}`, weekdays: `Monday to Friday at ${c.at}`, week: `every Monday at ${c.at}`, '6h': 'every 6 hours' }[c.every] || 'when you press Start' })), el('div', { textContent: c.does }), el('div', { className: 'row' }, el('button', { textContent: 'Start now', onclick: (e) => busy(e.currentTarget, $('#give-err'), async () => { await api('/api/browse', { task: c.does, name: c.name, url: c.url }); nudge(); await load(); $('#menu').close(); scrollTo({ top: 0 }); }) }), el('button', { className: 'thin', textContent: 'Remove', onclick: (e) => busy(e.currentTarget, $('#c-err'), async () => { home = await api('/api/browse/crew/' + c.id, null, 'DELETE'); draw(); }) })))));
  const SEEN = { seen: 'on the page', pressed: 'sent', unclear: 'not sure it went out', failed: 'did not go out' };
  $('#log').replaceChildren(...(log.length ? log.slice(0, 60).map((x) => { const site = /^https:/.test(x.after || x.url) ? el('a', { href: x.after || x.url, target: '_blank', rel: 'noopener', textContent: x.site }) : x.site; return el('li', {}, el('div', { className: 'top' }, el('span', {}, el('b', { textContent: x.button }), ' on ', site), el('small', { textContent: when(x.at) })), x.words ? el('div', { textContent: x.words.slice(0, 400) }) : '', x.said ? el('div', { className: 'said', textContent: x.said }) : '', el('small', { textContent: `${x.who === 'you' ? 'You said yes' : 'By itself'}, ${SEEN[x.seen] || 'on its way'}` })); }) : [el('li', { className: 'q', textContent: 'Nothing yet.' })]));
}
function fillRules() { const { rules } = home; for (const r of document.querySelectorAll('[name=may]')) r.checked = rules.free !== null && (r.value === 'yes') === rules.free; $('#cap').value = rules.cap; $('#never').value = rules.never.join('\n'); $('#off').textContent = rules.on ? 'Stop everything' : 'Switch it on again'; $('#off').className = rules.on ? 'bad' : 'do'; }
/* ---------- the browser in the cloud: your accounts, and its screen ---------- */
let eyes = null; let glow = null, was = ''; const cloudOn = () => !wv && !!home?.cloud?.on;
const SITES = [['linkedin.com', 'LinkedIn', 'https://www.linkedin.com/login'], ['github.com', 'GitHub', 'https://github.com/login'], ['instagram.com', 'Instagram', 'https://www.instagram.com/accounts/login/'], ['x.com', 'X', 'https://x.com/i/flow/login'], ['facebook.com', 'Facebook', 'https://www.facebook.com/login'], ['reddit.com', 'Reddit', 'https://www.reddit.com/login/'], ['naukri.com', 'Naukri', 'https://www.naukri.com/nlogin/login'], ['dev.to', 'DEV', 'https://dev.to/enter']];
async function look(o) { eyes ||= makeEyes({ $, api, changed: () => { shape(); load().catch(() => {}); } }); scrollTo({ top: 0 }); const p = eyes.open(o); shape(); await p; shape(); }
function shape() { const t = document.querySelector('.top'); t.classList.toggle('live', !!eyes?.live()); }
/* the whole window lights up while it works, also when you do not look in */
function shine() { const s = home.jobs.some((j) => j.state === 'running' || (j.state === 'queued' && cloudOn() && home.rules.on)) ? 'work' : ''; document.documentElement.classList.toggle('works', !!s); if (!glow) import('./aura.js').then((m) => { glow = m.makeAura(); shine(); }); else if (s !== was) { glow(s ? 'wake' : was && home.jobs[0]?.state === 'done' ? 'done' : ''); if (s) setTimeout(() => was === 'work' && glow('work'), 1200); was = s; } }
function sign(site, name) { const i = el('i', { ariaHidden: 'true' }); if (!SIGNS[site]) { i.textContent = name[0].toUpperCase(); return i; } const ns = 'http://www.w3.org/2000/svg', g = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path'); g.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', SIGNS[site]); g.append(p); i.append(g); return i; }
function drawDial() {
  shine();
  const c = home.cloud, on = cloudOn(); $('#win').hidden = !on; const t = document.querySelector('.top'); t.classList.toggle('solo', !on); $('#forget').hidden = !on; if (!on) return; const known = SITES.map((s) => s[0]), more = c.seen.filter((s) => !known.some((k) => s === k || s.endsWith('.' + k)));
  t.classList.toggle('fresh', !c.signed.length && !more.length && !home.jobs.length); const tile = (site, name, url) => { const yes = c.signed.includes(site), state = yes ? 'Signed in' : site === name ? 'Opened before' : 'Sign in'; const b = el('button', { type: 'button', className: yes ? 'in' : '', onclick: () => look({ url: yes ? 'https://' + site : url, take: true, label: name }) }, sign(site, name), el('span', { textContent: name }), el('small', { textContent: state })); return el('li', {}, b); };
  const li = [...SITES.map((s) => tile(...s)), ...more.slice(0, 4).map((s) => tile(s, s, 'https://' + s))]; const sig = JSON.stringify([c.signed, more]); if ($('#sites').dataset.sig !== sig) { $('#sites').dataset.sig = sig; $('#sites').replaceChildren(...li); }
}
$('#other').onsubmit = (e) => { e.preventDefault(); const u = $('#o-url').value.trim().replace(/^http:/, 'https:'); if (u) look({ url: /^https:/.test(u) ? u : 'https://' + u, take: true, label: u.replace(/^https:\/\//, '').split('/')[0] }); };
$('#forget').onclick = (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Press again to sign out of every site'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Sign out everywhere'; }, 5000); return; } busy(b, $('#r-err'), async () => { await api('/api/browse/cloud', { forget: true }); await load(); $('#r-err').textContent = 'Forgotten. It has no account of yours any more.'; }); };
async function load() { home = await api('/api/browse'); draw(); }
const setRules = async (b) => { home = await api('/api/browse/rules', b, 'PUT'); draw(); fillRules(); nudge(); };
$('#first').onchange = (e) => busy($('#give .do'), $('#give-err'), () => setRules({ free: e.target.value === 'yes' }));
$('#give').onsubmit = (e) => { e.preventDefault(); const t = $('#task').value.trim(); if (home?.rules.free === null) { $('#give-err').textContent = 'Choose first: by itself, or ask you.'; $('#first input').focus(); return; } busy($('#give .do'), $('#give-err'), async () => { await api('/api/browse', { task: t }); $('#task').value = ''; grow(); nudge(); await load(); }); };
const grow = () => { const t = $('#task'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 220) + 'px'; }; $('#task').oninput = grow;
$('#task').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); $('#give').requestSubmit(); } };
$('#m-open').onclick = () => $('#menu').showModal(); $('#m-x').onclick = () => $('#menu').close(); $('#menu').onclick = (e) => { if (e.target === $('#menu')) $('#menu').close(); };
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
let count = 0, paused = false, wake = null; const waiting = new Map(); const nudge = () => wake?.();
wv?.addEventListener('message', (e) => { const f = waiting.get(e.data?.id); waiting.delete(e.data?.id); f?.(e.data.answer); });
const hand = (cmd, more = {}) => new Promise((done) => { const id = ++count; waiting.set(id, done); wv.postMessage({ id, cmd, ...more }); setTimeout(() => { if (waiting.delete(id)) done({ ok: false, why: 'the browser did not answer' }); }, 90_000); });
const who = () => { let w = localStorage.getItem('bw.who'); if (!w) localStorage.setItem('bw.who', (w = 'pc-' + crypto.randomUUID().slice(0, 8))); return w; };
const nap = (ms) => new Promise((r) => { const t = setTimeout(r, ms); wake = () => { clearTimeout(t); r(); }; });
const LOGIN = /log-?in|sign-?in|signin|checkpoint|challenge|\/auth|uas\/|verify|otp|accounts\.google/i;
async function work(job, move) {
  if (move) { if (move.act !== 'wait') var result = await hand('do', { move }); } else if (!job.steps.length && job.url) result = await hand('do', { move: { act: 'open', url: job.url } });
  for (let slow = 0; !paused; ) {
    const page = await hand('look'); if (page?.ok === false) result ||= page;
    let r; try { r = await api(`/api/browse/${job.id}/next`, { page: page?.els ? page : { url: '', title: '', text: 'The page could not be read.', els: [] }, ...(result ? { result } : {}) }); slow = 0; }
    catch (e) { if (e.status === 429 || e.status === 404 || ++slow > 6) { $('#give-err').textContent = words(e); await sleep(20_000); return; } await sleep(4000 * slow); continue; }
    const i = home.jobs.findIndex((j) => j.id === job.id); if (i >= 0) home.jobs[i] = r.job; else home.jobs.unshift(r.job); draw(); if (r.job.state !== 'running' || !r.move) return; result = await hand('do', { move: r.move });
  }
}
/* after a sign-in it goes on by itself: the sign-in page was there, and now it is gone */
let door = null;
async function watchDoor() {
  const j = home?.jobs.find((x) => x.state === 'signin'); if (!j) { door = null; return; } if (door?.id !== j.id) door = { id: j.id, seen: false, gone: 0 };
  const p = await hand('look'); if (!p?.els) return; if (p.els.some((e) => e.secret) || LOGIN.test(p.url)) { door.seen = true; door.gone = 0; } else if (door.seen && ++door.gone >= 2) { door = null; await api(`/api/browse/${j.id}/answer`, { yes: true }).catch(() => {}); await load(); }
}
async function loop() {
  let quiet = 0; while (token()) {
    if (paused) { await nap(3000); continue; }
    try { const r = await api('/api/browse/take', { who: who() }); if (r.job) { quiet = 0; if (!home) await load(); await work(r.job, r.move); await hand('rest'); await load(); continue; } if (r.other) $('#give-err').textContent = 'The browser on another computer is doing the work right now.'; if (!home || ++quiet % 3 === 0) await load(); await watchDoor(); } catch (e) { if (e.status === 401) return; }
    await nap(home?.jobs.some((j) => ['asks', 'ask', 'signin', 'yours'].includes(j.state)) ? 4000 : quiet < 20 ? 6000 : 15_000);
  }
}
$('#pause').onclick = async () => { paused = !paused; $('#pause').textContent = paused ? 'Go on working' : 'Let me use the browser'; if (paused) await hand('rest'); else nudge(); };
$('#auto').onchange = (e) => hand('start', { on: e.target.checked });

async function open() {
  if (!token()) return gate(); $('#desk').hidden = false; $('#m-open').hidden = false; try { await load(); fillRules(); drawMates(await api('/api/mates')); } catch (e) { $('#give-err').textContent = words(e); if (e.status === 401) return; }
  if (wv) { $('#home').hidden = true; $('#auto-l').hidden = false; hand('start').then((r) => ($('#auto').checked = !!r?.on)); loop(); } else (async () => { while (token()) { await nap(document.hidden ? 30_000 : home?.jobs.some((j) => ['queued', 'running'].includes(j.state)) ? 3000 : 12_000); if (!document.hidden) await load().catch(() => {}); } })();
  if (location.hash === '#agents') { $('#menu').showModal(); $('#agents').scrollIntoView(); }
}
open();
