// Orbit: the app. Works alone in the browser (rules only), or with your Orbit server for
// sign-in, transcripts, job reviews, tailored resumes, Ask, reminders and the radar.
import { triage, playbookFor, KINDS, sameLink } from './triage.js';
import { makeShare } from './share.js';
import { makeRooms, roomOf, takerOf, LOOP, ROOMS } from './rooms.js';
import { CHIEF_VIEW } from './chief.js';
import { makeDesk } from './desk.js';
import { bot, mountBots, wakeBots } from './bots.js';
import { rolling } from './roll.js';
import { makeReach } from './reach.js';
import { makeConnect } from './connect.js';
import { makeMingle } from './mingle.js';
import { makeRelay } from './relay.js';
import { makePenny } from './penny.js';
import { makePatch } from './patch.js';
import { makeSite } from './site.js';
import { makeIdea } from './idea.js';
import { makeFree } from './free.js';
import { keep as keepSession, known, leave as leaveSession } from './door.js';
import { makeSolo, addressOf, nameOf, ONLY } from './solo.js';

/* ================= helpers ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => ymd(new Date());
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let toastT;
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); };
const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const copy = async (text, what = 'Copied') => { try { await navigator.clipboard.writeText(text); toast(what + '.'); } catch { toast('Copy was blocked; select the text and copy it.'); } };
const when = (iso) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const localInput = (iso) => { const d = iso ? new Date(iso) : new Date(Date.now() + 3600e3); return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/* ================= config + storage ================= */
let cfg = LS.get('desk.cfg', {});   // { api, ai } or {} for this browser only (keys kept from the Desk days)
let items = [];
let server = null;                  // { signup, ai, transcribe, telegram, reddit }
const useApi = () => typeof cfg.api === 'string';
const token = () => localStorage.getItem('desk.token');
const aiOn = () => useApi() && !!server?.ai && cfg.ai !== false;

async function api(path, opts = {}) {
  const r = await fetch(cfg.api + path, { ...opts, headers: { 'content-type': 'application/json', ...(token() ? { authorization: 'Bearer ' + token() } : {}), ...(opts.headers || {}) } });
  const text = await r.text(); let body = null; try { body = text ? JSON.parse(text) : null; } catch {}
  if (r.status === 401 && path !== '/api/login' && path !== '/api/signup') { localStorage.removeItem('desk.token'); warm.clear(); showGate(); throw new Error('Signed out'); }
  if (!r.ok) throw Object.assign(new Error(body?.error || 'The server said ' + r.status), { body });
  return body;
}
async function probe(base, ms = 5000) {
  try { const r = await fetch(base + '/api/health', { signal: AbortSignal.timeout(ms) }); const j = await r.json(); return j && (j.orbit || j.desk) ? j : null; } catch { return null; }
}

/* What the screen showed last time, kept on this device while you are signed in: the app opens at once, also with no signal. */
const warm = {
  data: {}, t: null, on: 'caches' in window,
  who: () => (token() || '').slice(-16),
  async load() { try { const r = await (await caches.open('orbit-data')).match('/orbit/last.json'); const d = r ? await r.json() : null; warm.data = d && d.who === warm.who() ? d : {}; } catch { warm.data = {}; } return warm.data; },
  set(k, v) { if (!warm.on || !token()) return; warm.data[k] = v; clearTimeout(warm.t); warm.t = setTimeout(warm.save, 1200); },
  async save() { if (!token()) return; try { await (await caches.open('orbit-data')).put('/orbit/last.json', new Response(JSON.stringify({ ...warm.data, who: warm.who() }, (k, v) => (k[0] === '_' ? undefined : v)))); } catch { /* no room: it simply loads the usual way */ } },
  clear() { clearTimeout(warm.t); warm.data = {}; if (warm.on) caches.delete('orbit-data').catch(() => {}); },
};

/* No signal? Writes wait in this browser (the outbox) and go out as soon as the server is reachable. */
const offline = (e) => e instanceof TypeError || /failed to fetch|load failed|networkerror|network request failed/i.test(e?.message || '');
const outbox = { get: () => LS.get('desk.outbox', {}), set: (o) => { LS.set('desk.outbox', o); syncPill(); } };
function syncPill() {
  const n = Object.keys(outbox.get()).length; const p = $('#mode-pill'); if (!p || !useApi()) return;
  p.textContent = n ? `${n} waiting to sync` : 'synced'; p.classList.toggle('on', !n); p.classList.toggle('wait', !!n);
}
let flushing = false;
async function flushOutbox() {
  if (flushing || !useApi() || !token()) return; const box = outbox.get(); const ids = Object.keys(box); if (!ids.length) return;
  flushing = true; let sent = 0;
  try {
    for (const id of ids) {
      const op = box[id];
      try {
        if (op.del) await api('/api/items/' + encodeURIComponent(id), { method: 'DELETE' });
        else await api('/api/items/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(op.item) });
        const b = outbox.get(); delete b[id]; outbox.set(b); sent++;
      } catch (e) { if (offline(e)) break; if (e.message === 'Signed out') break; const b = outbox.get(); delete b[id]; outbox.set(b); toast('Could not sync one item: ' + e.message); }
    }
  } finally { flushing = false; }
  if (sent) { toast(`Synced ${sent} item${sent > 1 ? 's' : ''} saved while offline.`); if (items.some(working)) watch(); }
}
const store = {
  async list() { return useApi() ? api('/api/items') : LS.get('desk.items', []); },
  async put(item) {
    item.updated_at = new Date().toISOString();
    if (!useApi()) return LS.set('desk.items', items);
    warm.set('items', items);
    try { await api('/api/items/' + encodeURIComponent(item.id), { method: 'PUT', body: JSON.stringify(item, (k, v) => (k[0] === '_' ? undefined : v)) }); } // _busy and friends are only for this screen
    catch (e) {
      if (offline(e)) { const b = outbox.get(); b[item.id] = { item }; outbox.set(b); }
      else if (e.message !== 'Signed out') toast('Not saved: ' + e.message);
    }
  },
  async del(id) {
    if (!useApi()) return LS.set('desk.items', items);
    try { await api('/api/items/' + encodeURIComponent(id), { method: 'DELETE' }); }
    catch (e) { if (offline(e)) { const b = outbox.get(); b[id] = { del: true }; outbox.set(b); } else if (e.message !== 'Signed out') toast('Not deleted: ' + e.message); }
  },
};
window.addEventListener('online', () => flushOutbox());
const byId = (id) => items.find((x) => x.id === id);

/* ================= sign in: email + password ================= */
// With no server, the password is checked on this device: it is stored only as a PBKDF2 hash
// in this browser, never in the site's code.
const pbkdf2 = async (pw, salt, iter = 210000) => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: iter }, key, 256);
  return [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, '0')).join('');
};
const localLock = () => { const l = LS.get('desk.lock', null); return l && l.v === 2 ? l : null; }; // older passcode locks are ignored
let gateMode = 'in';
function showGate() {
  $('#app').hidden = true; $('#gate').hidden = false;
  const remote = useApi(), lock = localLock(), canSignUp = remote ? !!server?.signup : true;
  if (!remote) gateMode = lock ? 'in' : 'up';
  if (remote && canSignUp && !LS.get('desk.seen', false)) gateMode = 'up';
  if (remote && !canSignUp) gateMode = 'in';
  const waiting = localStorage.getItem('acw.draft'), siteWaits = localStorage.getItem('acw.site'), sent = share.waiting(); if (siteWaits) $('.gate-crew').innerHTML = ['patch', 'writer', 'radar', 'mingle'].map((b) => `<span class="bot" data-bot="${b}"></span>`).join(''); mountBots($('#gate'));
  $('#gate-mode').textContent = remote ? (server ? '' : 'Cannot reach the server right now') : gateMode === 'up' ? 'First sign-in on this device' : 'Sign in';
  $('#gate h1').textContent = waiting ? 'Your coworker is ready.' : siteWaits ? 'Four coworkers are ready.' : gateMode === 'up' ? 'Meet your team.' : 'Welcome back.';
  $('#g-settings').hidden = remote && !!server;
  $('#gate-tabs').hidden = !(remote && canSignUp);
  $$('#gate-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.gm === gateMode)));
  $('#f-email').hidden = false; $('#f-pass2').hidden = gateMode !== 'up';
  $('#g-pass-label').textContent = gateMode === 'up' ? 'Choose your password' : 'Password';
  $('#g-pass').autocomplete = gateMode === 'up' ? 'new-password' : 'current-password';
  $('#g-pass').minLength = 8;
  $('#g-submit').textContent = gateMode === 'up' ? (remote ? 'Create my account' : 'Set password and sign in') : 'Sign in';
  $('#g-switch').textContent = gateMode === 'up' ? 'I already have an account' : remote ? 'Create an account instead' : 'Forgot password? Reset it on this device';
  $('#g-switch').hidden = remote ? true : !lock; // on the server the two tabs do this
  $('#gate-lede').textContent = gateMode === 'up' && !remote
    ? 'First time on this device: enter your email and choose a password. Next time, sign in with them.'
    : siteWaits ? `${gateMode === 'up' ? 'Make an account' : 'Sign in'} and they start on ${siteWaits.replace(/^https?:\/\/|\/$/g, '').slice(0, 60)}. Nothing goes out without your OK.`
    : waiting ? 'Make an account and it joins your team. Nothing goes out without your OK.'
    : sent ? `What you shared is kept safe. ${gateMode === 'up' ? 'Make an account' : 'Sign in'} and your team starts on it.`
    : gateMode === 'up' ? 'Coworkers with one job each. They show you what they did, and ask before anything goes out. Free during early access.' : 'Your coworkers kept going while you were away.';
  solo?.door(gateMode === 'up'); $('#g-err').textContent = '';
  if (!$('#g-email').value && !remote) $('#g-email').value = lock?.email || '';
  setTimeout(() => ($('#g-email').value ? $('#g-pass') : $('#g-email')).focus(), 50);
}
$('#g-switch').onclick = () => {
  if (!useApi() && gateMode === 'in') {
    if (!confirm('Reset the password on this device? Your saved items stay here; you will choose a new password.')) return;
    localStorage.removeItem('desk.lock'); localStorage.removeItem('desk.open');
  }
  gateMode = gateMode === 'up' ? 'in' : 'up'; showGate();
};
$('#g-settings').onclick = openSettings;
$$('#gate-tabs button').forEach((b) => (b.onclick = () => { gateMode = b.dataset.gm; LS.set('desk.seen', true); showGate(); }));
$('#gate-form').onsubmit = async (e) => {
  e.preventDefault();
  const pass = $('#g-pass').value, pass2 = $('#g-pass2').value, email = $('#g-email').value.trim().toLowerCase();
  const err = (m) => { $('#g-err').textContent = m; $('.gate-card').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 300 }); };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err('Enter your email.');
  if (gateMode === 'up' && pass.length < 8) return err('Use at least 8 characters.');
  if (gateMode === 'up' && pass !== pass2) return err("The passwords don't match.");
  if (!useApi()) {
    const btn = $('#g-submit'); btn.disabled = true;
    try {
      if (gateMode === 'up') {
        const salt = uid();
        LS.set('desk.lock', { v: 2, email, salt, hash: await pbkdf2(pass, salt) });
        LS.set('desk.open', true); return enter();
      }
      const lock = localLock();
      if (lock && lock.email === email && (await pbkdf2(pass, lock.salt)) === lock.hash) { LS.set('desk.open', true); return enter(); }
      return err('Wrong email or password.');
    } finally { btn.disabled = false; }
  }
  try {
    const r = await api(gateMode === 'up' ? '/api/signup' : '/api/login', { method: 'POST', body: JSON.stringify({ email, password: pass }) });
    localStorage.setItem('desk.token', r.token); LS.set('desk.seen', true); LS.set('desk.kept', ymd(new Date())); keepSession(cfg.api, r.token); enter();
  } catch (x) { err(x.message === 'Failed to fetch' ? 'Could not reach the server. Check your connection and try again.' : x.message); }
};
const signOut = () => { if (useApi()) leaveSession(cfg.api); localStorage.removeItem('desk.token'); localStorage.removeItem('desk.kept'); warm.clear(); if ('caches' in window) caches.delete('orbit-shared').catch(() => {}); // chats shared but not opened yet must not wait for the next person
 localStorage.removeItem('desk.open'); sessionStorage.removeItem('desk.open'); gateMode = 'in'; $('#g-pass').value = ''; showGate(); };

/* ================= capture ================= */
let freshIds = new Set();
async function capture(raw, o = {}) {
  const all = triage(raw);
  if (!all.length) return;
  const known = new Map(items.filter((i) => i.url).map((i) => [sameLink(i.url), i]));
  const dups = all.filter((t) => t.url && known.has(sameLink(t.url))).map((t) => known.get(sameLink(t.url)));
  const made = all.filter((t) => !(t.url && known.has(sameLink(t.url))));
  if (!made.length) {
    const d = dups[0];
    toast(`Already saved${d.created_at ? ' on ' + new Date(d.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}: ${d.title}`);
    return jump(d.id);
  }
  const fresh = [];
  for (const t of made) {
    const item = { id: uid(), ...t, ...(capIntent ? { intent: capIntent } : {}), ...(o.shared ? { shared: true } : {}), status: 'inbox', done_steps: [], created_at: new Date().toISOString() };
    items.unshift(item); fresh.push(item.id);
    await store.put(item);
  }
  const asked = capIntent; capIntent = null; $$('#cap-intents [data-int]').forEach((x) => x.classList.remove('on'));
  freshIds = new Set(fresh);
  // in the room of the coworker who takes it: it just appears. Anywhere else: the floor shows who took it and how far they are.
  if (made.every((m) => takerOf(m.kind) === roomOf(current)) && !rooms.owns(current)) render(); else { rooms.hand(fresh); select('team'); scrollTo({ top: 0 }); }
  if (asked && aiOn()) for (const id of fresh) { const it = byId(id); if (it && !it.url) { if (asked === 'build') rooms.make(it); else studioRun(it, 'intent', { intent: asked }, (r) => (it.studio = r)); } } // links: done after reading
  $('#capture').classList.remove('flash'); void $('#capture').offsetWidth; $('#capture').classList.add('flash');
  const r = made.find((m) => m.remind_at);
  const queued = useApi() && fresh.some((id) => outbox.get()[id]);
  if (queued) toast('No connection: saved on this device. It will sync by itself.');
  else if (r) toast(`Reminder set for ${when(r.remind_at)}.`);
  else if (dups.length) toast(`${dups.length} already saved, skipped.`);
  if (made.some((m) => m.remind_at)) askNotify();
  if (useApi() && made.some((m) => m.url)) watch();
}
$('#capture').onsubmit = (e) => { e.preventDefault(); const v = $('#cap-text').value; if (!v.trim()) return; $('#cap-text').value = ''; $('#cap-hint').textContent = ''; closeCapture(); if (!capIntent && ['team', 'idea'].includes(current) && idea.wants(v)) return idea.start(v); capture(v); };
$('#cap-text').addEventListener('input', (e) => { const v = e.target.value.trim(); $('#cap-hint').textContent = v.length > 5 && useApi() ? rooms.route(v, triage(v)) : ''; });
$('#cap-text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#capture').requestSubmit(); } });

/* ---- voice: server transcription (best for Hinglish), else the browser's own speech recognition ---- */
let rec = null, chunks = [], speech = null;
$('#mic').onclick = async () => {
  const mic = $('#mic'), box = $('#cap-text'), label = $('#cap-thinking');
  const append = (t) => { box.value = (box.value ? box.value.trimEnd() + ' ' : '') + t.trim(); box.focus(); };
  if (rec) { rec.stop(); return; }
  if (speech) { speech.stop(); return; }
  if (useApi() && server?.transcribe && navigator.mediaDevices && window.MediaRecorder) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks = []; rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); mic.classList.remove('on'); rec = null;
        label.textContent = 'writing it down'; label.hidden = false;
        try {
          const blob = new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' });
          const r = await fetch(cfg.api + '/api/voice', { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': blob.type.split(';')[0] }, body: blob });
          const j = await r.json(); if (!r.ok) throw new Error(j.error); append(j.text);
        } catch (e) { toast('Could not transcribe: ' + e.message); }
        label.hidden = true;
      };
      rec.start(); mic.classList.add('on'); label.textContent = 'listening, tap to stop'; label.hidden = false;
    } catch { toast('Microphone permission is needed.'); }
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('Voice needs Chrome, or your Orbit server with transcription on.');
  speech = new SR(); speech.lang = LS.get('desk.voiceLang', 'en-IN'); speech.interimResults = false; speech.continuous = true;
  speech.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) append(e.results[i][0].transcript); };
  speech.onend = () => { speech = null; mic.classList.remove('on'); label.hidden = true; };
  speech.onerror = (e) => toast('Voice: ' + e.error);
  speech.start(); mic.classList.add('on'); label.textContent = 'listening, tap to stop'; label.hidden = false;
};

/* ================= the server's work shows up as it finishes ================= */
const WORKING = ['reading', 'transcribing', 'thinking', 'reviewing', 'visiting', 'making', 'planning'];
const FROM_SERVER = ['enrich', 'review', 'kit', 'resume_version', 'build', 'found', 'studio', 'plan']; // what coworkers add to an item while it is open here
const seenOf = (i) => JSON.stringify(FROM_SERVER.map((k) => i[k]));
const takeServer = (i, f) => { for (const k of FROM_SERVER) if (f[k] !== undefined) i[k] = f[k]; };
const working = (i) => useApi() && i.url && (!i.enrich || WORKING.includes(i.enrich.status)) && Date.now() - Date.parse(i.created_at || 0) < 15 * 60e3;
const STATUS = { reading: 'reading the link', transcribing: 'watching the video', thinking: 'filing it', reviewing: 'reviewing the job', visiting: 'reading the websites', making: 'making a first version', planning: 'planning' };

/* The AI's filing goes into the visible fields once, unless you already changed them yourself. */
function applyAI(i) {
  const ai = i.enrich?.ai; if (!ai || i.ai_applied === ai.at) return false;
  if (i.by === 'me') { if (!i.summary) i.summary = ai.summary; }
  else {
    Object.assign(i, { kind: KINDS.includes(ai.kind) ? ai.kind : i.kind, title: ai.title || i.title, summary: ai.summary || i.summary, next_action: ai.next_action || i.next_action, actions: ai.actions?.length ? ai.actions : i.actions, priority: ai.priority || i.priority, due: ai.due ?? i.due, tags: ai.tags?.length ? ai.tags : i.tags, by: 'claude' });
    if ((i.kind === 'job' || i.kind === 'lead') && !i.stage) i.stage = 'saved';
    if (!(i.kind === 'job' || i.kind === 'lead')) i.stage = null;
  }
  i.ai_applied = ai.at; i.done_steps = i.by === 'claude' ? [] : i.done_steps;
  return true;
}
let watching = false;
async function watch() {
  if (watching) return; watching = true;
  try {
    for (let round = 0; round < 120; round++) {
      const pending = items.filter(working).slice(0, 12);
      if (!pending.length) break;
      await sleep(round < 5 ? 2500 : 5000);
      for (const p of pending) {
        let fresh; try { fresh = await api('/api/items/' + encodeURIComponent(p.id)); } catch { continue; }
        const idx = items.findIndex((x) => x.id === p.id); if (idx < 0) continue;
        const it = items[idx]; const before = seenOf(it); takeServer(it, fresh);
        const changed = applyAI(it);
        if (changed) await store.put(it);
        if (changed || before !== seenOf(it)) { refreshCard(it.id); rooms.refreshHand(it.id); painted.html = ''; warm.set('items', items); }
      }
    }
  } finally { watching = false; render(true); }
}

/* ================= views ================= */
/* the tabs are rooms: one per coworker; each opens on its first view */
/* [key, what it is, first view, face, only the owner has it]. The name of the coworker stands beside it in small letters */
const TOP = [['chief', 'Chief', 'chief', 'chief', 1], ['team', 'New work', 'team']];
const PLACES = {
  make: [['builder', 'First versions', 'ideas', 'builder'], ['patch', 'Website and code', 'patch', 'patch'], ['tasks', 'Whole jobs', 'tasks', 'mkt', 1], ['lab', 'Ideas', 'lab', 'custom', 1]],
  show: [['writer', 'Articles', 'writer', 'writer'], ['grow', 'Daily post', 'grow', 'spark', 1]],
  find: [['people', 'Mails', 'people', 'ping', 1], ['bridge', 'Companies', 'bridge', 'bridge', 1], ['radar', 'People who ask', 'radar', 'radar'], ['mingle', 'Conversations', 'mingle', 'mingle'], ['jobs', 'Jobs', 'jobs', 'orbit']],
  answer: [['relay', 'Chat bots', 'relay', 'relay'], ['inbox', 'Inbox', 'today', 'inbox'], ['penny', 'Open in chats', 'penny', 'penny'], ['wa', 'WhatsApp', 'wa', 'knot', 1]],
};
const allowed = (x) => !x[4] || server?.owner;
const placeOf = (v) => (/^run_/.test(v) ? 'tasks' : ['tasks', 'people', 'bridge', 'grow', 'lab', 'wa'].includes(v) ? v : { crew: 'team', hire: 'team' }[roomOf(v)] || roomOf(v));
const STAGES = [['saved', 'Saved'], ['applied', 'Applied'], ['interview', 'Interview'], ['offer', 'Offer'], ['closed', 'Closed']];
const open = (i) => !['done', 'archived'].includes(i.status);
const isJob = (i) => i.kind === 'job' || i.kind === 'lead';
const FILTERS = {
  today: (i) => open(i) && i.kind !== 'pain' && i.kind !== 'outreach' && ((i.status !== 'kept' && ((i.due && i.due <= todayISO()) || i.priority === 1)) || (i.remind_at && i.remind_at.slice(0, 10) <= todayISO())) && !(i.stage && ['offer', 'closed'].includes(i.stage)),
  inbox: (i) => i.status === 'inbox' && i.kind !== 'pain' && i.kind !== 'outreach',
  jobs: (i) => isJob(i) && i.status !== 'archived',
  library: (i) => ['learn', 'read', 'tool'].includes(i.kind) && i.status !== 'archived',
  ideas: (i) => ['idea', 'note'].includes(i.kind) && open(i),
  decisions: (i) => i.kind === 'decision' && i.status !== 'archived',
  radar: (i) => i.kind === 'pain' && i.status !== 'archived',
  outreach: (i) => i.kind === 'outreach' && !!i.outreach && i.status !== 'archived',
  all: () => true,
};
const viewFrom = (h) => { const k = { learn: 'library', builder: 'ideas', orbit: 'jobs', outreach: 'radar' }[h] || h; return FILTERS[k] || ['team', 'writer', 'mingle', 'relay', 'penny', 'patch', 'site', 'idea', 'hire'].includes(k) || /^c_/.test(k) || CHIEF_VIEW.test(k) ? k : 'team'; };
let current = viewFrom(location.hash.slice(1));
if (current === 'builder') current = 'ideas';
/* Radar has two modes: problems your skills can solve, and people your product can help (Outreach) */
let radarMode = (() => { try { return localStorage.getItem('desk.radarMode') || 'skills'; } catch { return 'skills'; } })();
if (current === 'outreach') { current = 'radar'; radarMode = 'product'; }
const viewKey = () => (current === 'radar' && radarMode === 'product' ? 'outreach' : current);
function radarModes() {
  return `<div class="rmodes" role="tablist" aria-label="Radar mode"><button role="tab" aria-selected="${radarMode === 'skills'}" data-rmode="skills">For my skills<em>work I could do, posts to write</em></button><button role="tab" aria-selected="${radarMode === 'product'}" data-rmode="product">For my product<em>people my product can help</em></button></div>`;
}
function wireRadarModes() { $$('[data-rmode]').forEach((b) => (b.onclick = () => { radarMode = b.dataset.rmode; try { localStorage.setItem('desk.radarMode', radarMode); } catch { /* private mode */ } render(); })); }
if (!FILTERS[current] && !CHIEF_VIEW.test(current) && !/^(team|writer|mingle|relay|penny|patch|site|idea|hire|c_[0-9a-f]+)$/.test(current)) current = 'team';
let query = '', serverHits = null;

const ICON = {"team":"<circle cx=\"9\" cy=\"8.5\" r=\"3.2\"/><path d=\"M3.5 19c.3-3.3 2.6-5 5.5-5s5.200 1.700 5.500 5\"/><path d=\"M15.500 5.700a3 3 0 0 1 0 5.700M17 14.300c2 .5 3.300 2.100 3.500 4.700\"/>","today":"<path d=\"M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4\"/><circle cx=\"12\" cy=\"12\" r=\"3.2\"/>","inbox":"<path d=\"M4 13l2.5-7h11L20 13v5H4z\"/><path d=\"M4 13h4.5l1 2h5l1-2H20\"/>","jobs":"<rect x=\"4\" y=\"8\" width=\"16\" height=\"11\" rx=\"2\"/><path d=\"M9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2\"/>","library":"<path d=\"M5 5h4v14H5zM10 5h4v14h-4z\"/><path d=\"M15.5 5.5l3.4-.8 2.6 13.6-3.4.8z\"/>","radar":"<circle cx=\"12\" cy=\"12\" r=\"8\"/><circle cx=\"12\" cy=\"12\" r=\"3.5\"/><path d=\"M12 12l5.5-5.5\"/>","outreach":"<path d=\"M20.5 3.5L10 14\"/><path d=\"M20.5 3.5l-6.6 17-3.9-6.5-6.5-3.9z\"/>","more":"<circle cx=\"6\" cy=\"12\" r=\"1.3\"/><circle cx=\"12\" cy=\"12\" r=\"1.3\"/><circle cx=\"18\" cy=\"12\" r=\"1.3\"/>"};
const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ICON.more}</svg>`;
/* on a computer everything stands at the side, grouped; on a phone the four that matter most stand at the bottom */
function buildTabs() {
  if (solo) return solo.bar();
  const nav = $('#tabs'); nav.replaceChildren(); const bar = server?.owner ? ['chief', 'people', 'team', 'more'] : ['team', 'radar', 'builder', 'more'];
  const add = ([k, label, view, face]) => {
    const b = document.createElement('button'), name = ROOMS[k]?.name; b.role = 'tab'; b.dataset.k = k;
    b.innerHTML = `<i class="ti">${face ? `<span class="bot">${bot(face)}</span>` : svg(k)}</i><span class="tl">${label}</span>${name && name !== label ? `<em class="tn">${name}</em>` : ''}<span class="n"></span>`;
    const at = bar.indexOf(k); if (at >= 0) { b.classList.add('bar'); b.style.setProperty('--o', at < 2 ? at : at + 1); } b.onclick = () => (k === 'more' ? openMore() : select(view)); nav.append(b);
  };
  const title = (t) => { const s = document.createElement('span'); s.className = 'tabpart'; s.role = 'presentation'; s.textContent = t; nav.append(s); };
  TOP.filter(allowed).forEach(add); LOOP.forEach(([id, name]) => { title(name); PLACES[id].filter(allowed).forEach(add); }); add(['more', 'Menu']);
  const g = document.createElement('span'); g.className = 'gap'; g.setAttribute('aria-hidden', 'true'); nav.append(g); mark();
}
function mark() { if (solo) return; const at = placeOf(current); $$('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === at || (b.dataset.k === 'more' && !$(`#tabs .bar[data-k="${at}"]`) && isPhone())))); }
function openMore() {
  if (solo) return solo.others();
  const acct = useApi() && server ? [['phone', 'Share from any app'], ['num', 'Count views and likes'], ['hands', 'Hands-free'], ['auto', 'When they work'], ['conn', 'Your accounts'], ['page', 'My page'], ...(server.owner ? [['users', 'Users']] : [])] : [];
  const n = (k) => rooms.countFor(k) || '';
  const line = ([k, label, view]) => `<button data-go="${view}"><span>${label}${ROOMS[k] && ROOMS[k].name !== label ? ` <small>${ROOMS[k].name}</small>` : ''}</span><b>${n(k)}</b></button>`;
  openSheet(`<div class="sheet-list">${isPhone() ? TOP.filter(allowed).map(line).join('') + LOOP.map(([id, name]) => `<h4 class="sl-h">${name}</h4>${PLACES[id].filter(allowed).map(line).join('')}`).join('') + rooms.crew().map((c) => `<button data-go="${esc(c.id)}"><span>${esc(c.name)}</span><b></b></button>`).join('') : ''}<button data-go="hire"><span>Hire someone new</span></button></div>
    <div class="sheet-list sl2"><button data-go="all"><span>Everything you saved</span><b>${items.length || ''}</b></button><button data-m="resume"><span>Your resume</span></button><button data-m="profile"><span>LinkedIn and GitHub profile</span></button><button data-m="market"><span>Add your agent</span></button><button data-m="browser"><span>Work in my browser</span></button>${acct.map(([k, l]) => `<button data-m="${k}"><span>${l}</span></button>`).join('')}<button data-m="settings"><span>Settings</span></button><button data-m="lock" class="danger"><span>Sign out</span></button></div>`, (body) => {
    $$('[data-go]', body).forEach((b) => (b.onclick = () => { closeSheet(); select(b.dataset.go); }));
    $$('[data-m]', body).forEach((b) => (b.onclick = () => { closeSheet(); ({ resume: () => (location.href = '/orbit/resume.html'), profile: () => (location.href = '/orbit/profile.html'), market: () => (location.href = '/agents/'), browser: () => (location.href = '/orbit/browser.html'), page: openMyPage, conn: openConnections, phone: () => setTimeout(share.sheet, 0), num: () => setTimeout(reach.numbersSheet, 0), auto: openAutopilot, hands: free.sheet, users: openUsers, settings: openSettings, lock: signOut })[b.dataset.m](); }));
  });
}
function badges() {
  if (solo) return;
  $$('#tabs button').forEach((b) => { const k = b.dataset.k; b.querySelector('.n').textContent = (k === 'team' ? rooms.countFor('crew') : k === 'more' ? 0 : rooms.countFor(k)) || ''; });
}
function select(k) {
  if (solo && !solo.mine(k)) return solo.go(k);
  if (location.hash.slice(1) !== k) history[location.hash ? 'pushState' : 'replaceState'](null, '', '#' + k); // so the phone's Back goes to the last room
  current = k;
  const room = roomOf(k); document.documentElement.dataset.room = room;
  mark();
  $('#search-wrap').hidden = !['all', 'library'].includes(k) || items.filter(FILTERS[k]).length < 4; // nothing much to search yet
  $('#search').placeholder = k === 'library' ? 'Search reels, videos, articles and tools (words in the video count too)' : 'Search everything you saved';
  render();
}

function dueChip(i) {
  if (!i.due) return '';
  const t = todayISO(); const cls = i.due < t ? 'late' : i.due === t ? 'today' : '';
  const label = i.due < t ? 'overdue ' + i.due : i.due === t ? 'today' : i.due === addDays(1) ? 'tomorrow' : i.due;
  return `<span class="due ${cls}">${esc(label)}</span>`;
}

function mediaBlock(i) {
  const e = i.enrich || {}; if (!e.embed) return e.thumb && i.kind !== 'pain' ? `<div class="media yt" style="aspect-ratio:1.91/1;max-width:420px"><img src="${esc(e.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>` : '';
  const yt = e.platform === 'youtube';
  return `<div class="media ${yt ? 'yt' : 'ig'}" data-embed="${esc(e.embed)}">
    ${e.thumb ? `<img src="${esc(e.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
    <button class="play" data-act="play" aria-label="Play here"></button></div>`;
}

/* "Do it": the plan Orbit made, as steps you tap to carry out */
function planBlock(i) {
  const p = i.plan; if (!p?.steps?.length) return '';
  const done = new Set(i.plan_done || []);
  const act = (s, n) => {
    if (s.type === 'open_link' && s.url) return `<a class="pact" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" data-act="pstep-open" data-i="${n}">Open<span aria-hidden="true">↗</span></a>${s.checked === 'replaced' ? '<em class="pwarn">link was dead: searching instead</em>' : ''}`;
    if (s.type === 'copy_text' && s.text) return `<button class="pact" data-act="pcopy" data-i="${n}">Copy text</button><blockquote class="ptext">${esc(s.text)}</blockquote>`;
    if (s.type === 'email_draft') return `<button class="pact" data-act="pdraft" data-i="${n}">${server?.drafts ? 'Put in Gmail drafts' : server?.sends && s.to ? 'Send it' : 'Open as email'}</button><blockquote class="ptext">${s.to ? `<b>To:</b> ${esc(s.to)}<br>` : ''}<b>${esc(s.subject)}</b><br>${esc(s.body).replace(/\n/g, '<br>')}</blockquote>`;
    if (s.type === 'reminder') return `<button class="pact" data-act="premind" data-i="${n}">Remind me ${s.in_days > 0 ? 'in ' + s.in_days + ' day' + (s.in_days > 1 ? 's' : '') : 'today'}</button>`;
    return '';
  };
  return `<details class="plan"${done.size ? ' open' : ''}>
    <summary><span class="plabel">Plan</span><span class="pgoal">${esc(p.goal)}</span><span class="pcount">${done.size}/${p.steps.length}</span></summary>
    <ol>${p.steps.map((s, n) => `<li class="${done.has(n) ? 'done' : ''}">
      <label class="pcheck"><input type="checkbox" data-act="pdone" data-i="${n}" ${done.has(n) ? 'checked' : ''}><span></span></label>
      <div class="pbody"><div class="ptitle">${esc(s.title)}</div>${s.detail ? `<div class="pdetail">${esc(s.detail)}</div>` : ''}<div class="pacts">${act(s, n)}</div></div></li>`).join('')}</ol>
    ${p.note ? `<p class="pnote">${esc(p.note)}</p>` : ''}
  </details>`;
}

function card(i, idx, mode = 'list') {
  if (i.kind === 'pain' && i.enrich?.radar && mode !== 'board') return radarCard(i, idx);
  if (i.kind === 'outreach' && i.outreach) return outreachCard(i, idx);
  if (isPhone() && (mode === 'list' || mode === 'lib') && expandedId !== i.id) return rowCard(i, idx);
  const e = i.enrich || {}; const compact = mode === 'board';
  const kindSel = `<select class="kind" data-act="kind" aria-label="Type" style="--k:var(--k-${i.kind})">${KINDS.map((k) => `<option ${k === i.kind ? 'selected' : ''}>${k}</option>`).join('')}</select>`;
  const title = i.url ? `<a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>` : esc(i.title);
  const steps = (i.actions || []).map((s, n) => `<li><label><input type="checkbox" data-act="step" data-n="${n}" ${i.done_steps?.includes(n) ? 'checked' : ''}><span class="t">${esc(s)}</span></label></li>`).join('');
  const stageSel = isJob(i) ? `<select class="btn ghost small" data-act="stage" aria-label="Stage">${STAGES.map(([k, l]) => `<option value="${k}" ${k === i.stage ? 'selected' : ''}>${l}</option>`).join('')}</select>` : '';
  const rv = i.review;
  const verdict = rv ? `<div class="verdict"><span class="v v-${rv.verdict}">${esc(rv.verdict)}</span><span>fit ${rv.fit_score}</span><span class="fit"><i style="width:${rv.fit_score}%"></i></span></div>${compact ? '' : `<p class="summary">${esc(rv.verdict_reason)}</p>`}` : '';
  const rad = e.radar;
  const radarBody = rad ? `<p class="summary"><span class="sev">${'●'.repeat(rad.severity)}${'○'.repeat(3 - rad.severity)} ${esc(rad.where)}${rad.comments != null ? ` · ${rad.comments} comments` : ''}</span></p>
    <p class="summary"><b>Who:</b> ${esc(rad.who)}</p><p class="summary"><b>How I'd solve it:</b> ${esc(rad.how_i_would_solve)}</p>
    <details class="more"><summary>Blog outline and a helpful reply</summary><pre>${esc((rad.blog_outline || []).map((x, n) => `${n + 1}. ${x}`).join('\n'))}\n\nReply:\n${esc(rad.helpful_reply)}</pre></details>` : '';
  const kp = !compact && e.key_points?.length ? `<ul class="kp">${e.key_points.slice(0, 14).map((k, n) => `<li style="animation-delay:${n * 0.03}s">${esc(k)}</li>`).join('')}</ul>` : '';
  const more = !compact && (e.transcript || e.on_screen_text || e.caption) && i.kind !== 'pain'
    ? `<details class="more"><summary>${e.transcript ? 'Transcript, on-screen text and caption' : 'Caption'}</summary><pre>${esc([e.on_screen_text && 'On screen:\n' + e.on_screen_text, e.transcript && 'Said:\n' + e.transcript, e.caption && 'Caption:\n' + e.caption].filter(Boolean).join('\n\n'))}</pre></details>` : '';
  const summary = i.summary || e.ai?.summary || e.summary || '';
  const work = working(i) ? `<span class="work">${esc(STATUS[i.enrich?.status] || 'reading the link')}</span>` : '';
  const problems = !compact && !work && waitLine(i) ? `<p class="problems">${esc(waitLine(i))}</p>` : '';
  const names = ['tool', 'learn', 'read'].includes(i.kind); // Builder can open the websites it talks about
  const canPlan = aiOn() && !['decision', 'idea'].includes(i.kind) && !names;
  const visitBtn = aiOn() && names && !i._visiting && !work && !compact ? `<button class="btn small ${i.found ? 'ghost' : 'do'}" data-act="f-visit">${i.found ? 'Read them again' : 'Visit the websites'}</button>` : '';
  const doIt = canPlan && !compact && !isJob(i) ? `<button class="btn small ${i.plan ? 'ghost' : 'do'}" data-act="plan">${i.plan ? 'New plan' : 'Do it'}</button>` : '';
  const jobBtns = isJob(i) ? `${aiOn() && i.stage === 'interview' ? `<button class="btn small accent" data-act="prep">${i.prep ? 'Interview prep' : 'Prepare me'}</button>` : ''}${aiOn() && i.stage !== 'interview' ? `<button class="btn small accent" data-act="kit">${i.kit ? 'Open application' : 'Get it ready'}</button>` : ''}<button class="btn small ${rv || aiOn() ? 'ghost' : 'accent'}" data-act="open-review">${rv ? 'Review' : 'Review & track'}</button>${e.apply_url && !compact ? `<a class="btn small ghost" href="${esc(e.apply_url)}" target="_blank" rel="noopener noreferrer">Apply on their site ↗</a>` : ''}` : '';
  const radarBtns = rad ? `${i.blog ? '' : '<button class="btn small" data-act="blog">Draft blog post</button>'}<button class="btn ghost small" data-act="copy-reply">Copy reply</button>` : '';
  const stepsDone = (i.done_steps || []).length;
  return `<article class="card ${freshIds.has(i.id) ? 'fresh' : ''}" data-id="${i.id}" style="--k:var(--k-${i.kind}); --d:${Math.min(idx, 8) * 0.04}s" ${compact ? 'draggable="true"' : ''}>
    ${i.status === 'inbox' && mode === 'list' ? `<span class="stamp">${esc(i.kind)}</span>` : ''}
    <div class="meta">${isPhone() && expandedId === i.id ? '<button class="row-x" data-act="collapse" aria-label="Close"></button>' : ''}${kindSel}${e.author || (i.source && i.source !== 'manual') ? `<span class="src">${esc(e.author ? '@' + e.author.replace(/^@/, '') : i.source)}</span>` : ''}${dueChip(i)}${i.remind_at ? `<span class="rem">${esc(when(i.remind_at))}</span>` : ''}${work}</div>
    <h3>${title}</h3>
    ${verdict}
    ${summary ? `<p class="summary">${esc(summary)}</p>` : ''}
    ${isJob(i) && i.page_views?.length ? `<p class="pviews"><span aria-hidden="true">●</span> Your page was opened ${i.page_views.length === 1 ? 'once' : i.page_views.length + ' times'} from this application · last ${esc(ago(i.page_views[0]))}</p>` : ''}
    ${radarBody}
    ${mode !== 'board' ? mediaBlock(i) + reach.statsBlock(i) : ''}
    ${compact ? '' : rooms.foundBlock(i)}${kp}${followBlock(i)}${compact ? '' : rooms.buildBlock(i) + prepBlock(i) + planBlock(i) + studioBlock(i) + blogBlock(i)}${more}${problems}
    <div class="next"><span class="arrow">→</span><span class="txt" contenteditable="true" spellcheck="false" data-act="next">${esc(i.next_action)}</span></div>
    ${compact || mode === 'lib' || !steps ? '' : `<details class="checklist"${stepsDone ? ' open' : ''}><summary>${(i.actions || []).length} small steps${stepsDone ? ` · ${stepsDone} done` : ''}</summary><ul class="steps">${steps}</ul></details>`}
    <div class="bar">
      <div class="primary">
        ${i.status === 'inbox' ? '<button class="btn small ghost" data-act="accept">Keep</button>' : ''}
        ${visitBtn}${doIt}${jobBtns}${radarBtns}${stageSel}
      </div>
      <div class="secondary">
        <button class="btn ghost small" data-act="done">${i.kind === 'decision' ? 'Settled' : 'Done'}</button>
        <button class="btn ghost small" data-act="snooze" title="Push 3 days">+3d</button>
        <button class="btn ghost small" data-act="remind" title="Remind me" aria-label="Remind me"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3M6.38 18.7 4 21M17.64 18.67 20 21"/></svg></button>
        <span class="sp"></span>
        ${(i.tags || []).slice(0, 4).map((t) => `<span class="tag">#${esc(t)}</span>`).join(' ')}
        ${useApi() && i.url ? '<button class="linkish" data-act="enrich" title="Read the link again">refresh</button>' : ''}
        ${aiOn() && !compact ? '<button class="linkish" data-act="blog" title="Write a blog post about this">blog</button>' : ''}
        <button class="linkish" data-act="archive">archive</button>
        <button class="linkish" data-act="delete">delete</button>
      </div>
      <button class="more-btn" data-act="more" aria-label="More actions">${svg('more')}</button>
    </div>
  </article>`;
}
function refreshCard(id) {
  const el = $(`.card[data-id="${CSS.escape(id)}"]`); const i = byId(id);
  if (!el || !i) return;
  if (el.querySelector('iframe')) return; // never interrupt a playing video
  painted.html = '';
  const mode = el.closest('.board') ? 'board' : el.closest('.lib') ? 'lib' : 'list';
  const tmp = document.createElement('div'); tmp.innerHTML = card(i, 0, mode);
  const next = tmp.firstElementChild; next.style.animation = 'none'; el.replaceWith(next);
  if (mode === 'board') wireBoard();
}

const EMPTY = {
  today: ['Nothing for today.', 'Type "call Ravi tomorrow 5pm" above and Inbox reminds you.'],
  inbox: ['Nothing new.', 'Things you hand over and nobody has filed yet wait here.'],
  jobs: ['No applications yet.', 'Paste a job link above, or share one from LinkedIn. Orbit gets it ready.'],
  library: ['No reels or links yet.', 'Share a reel that lists tools. Builder opens each website and tells you which one to use.'],
  ideas: ['No ideas yet.', 'Type one above, for example: "an app where tiffin owners count tomorrow\'s boxes". Builder makes a first version you can open.'],
  decisions: ['No decisions yet.', 'Write one down above, with the reason. You get asked about it later.'],
  radar: ['Nobody found yet.', 'Say what you offer, then press Scan now.'],
  outreach: ['No people yet.', 'Set it up for the product, then press Find people.'],
  all: ['Nothing saved yet.', ''],
};

/* One place draws the screen. News that arrives by itself (quiet) redraws only when something changed, and a screen you are
   already on keeps its place: no second entrance, and what you had opened stays open. */
const painted = { html: '' };
function paint(view, html, quiet) {
  const same = view.dataset.v === current && view.childElementCount > 0;
  if (quiet && same && painted.html === html) return false;
  const opened = same ? new Set($$('details[open] > summary', view).map((s) => s.textContent.trim())) : new Set();
  view.classList.toggle('still', same); view.dataset.v = current; painted.html = html; view.innerHTML = html;
  if (opened.size) $$('details:not([open]) > summary', view).forEach((s) => { if (opened.has(s.textContent.trim())) s.parentElement.open = true; });
  return true;
}
/* in the whole team every room says where its own page is; on that page it gets its own dress */
const HOME = { jobs: 'orbit', radar: 'radar', builder: 'builder', writer: 'writer', patch: 'patch', mingle: 'mingle', relay: 'relay', penny: 'penny', inbox: 'inbox' };
function render(quiet) {
  if (solo?.ownerOnly && server?.owner === false) { $('#view').innerHTML = solo.shut(); return; }
  draw(quiet); const view = $('#view'); if (solo) return solo.dress(view);
  const w = ['grow', 'bridge'].includes(current) ? current : HOME[roomOf(current)], head = $('.room', view); if (w && useApi() && head && !$('.own-go', head)) { const a = document.createElement('a'); a.className = 'own-go'; a.href = addressOf(w); a.textContent = nameOf(w); a.title = 'Its own page'; $('.rm-t', head)?.append(a); }
}
/* one question, once: after this nobody asks again */
async function once() {
  if (LS.get('desk.yes', '')) return; let y; try { y = (await api('/api/yes')).yes; } catch { return; } if (y) return LS.set('desk.yes', y); if (!$('#sheet').hidden || document.activeElement?.matches?.('textarea, input')) return;
  openSheet(`<div class="once"><span class="bot" data-bot="${solo ? ONLY : 'chief'}"></span><h2>May your team send and post for you?</h2><button class="btn accent" data-y="all">Yes, always</button><button class="btn line" data-y="ask">No, show me first</button><p>Never money, passwords or deleting.</p></div>`, (b) => { mountBots(b); $$('[data-y]', b).forEach((x) => (x.onclick = async () => { x.disabled = true; try { await api('/api/yes', { method: 'PUT', body: JSON.stringify({ yes: x.dataset.y }) }); LS.set('desk.yes', x.dataset.y); closeSheet(); toast(x.dataset.y === 'all' ? 'Your team is on it.' : 'You see everything first.'); rooms.load(true); render(true); } catch (e) { toast(e.message); x.disabled = false; } })); });
}
let soonT; const renderSoon = () => { clearTimeout(soonT); soonT = setTimeout(() => { if (!$('#app').hidden) render(true); }, 80); }; // several answers at once: one redraw
function draw(quiet) {
  quiet = quiet === true; const view = $('#view'); badges();
  if (rooms.owns(current)) {
    // never redraw over something being typed
    const same = view.dataset.v === current; const at = document.activeElement;
    if (same && ((current === 'hire' && $('#hire-box', view)?.childElementCount) || (view.contains(at) && at.matches('textarea, input:not([type="checkbox"])')))) return;
    if (paint(view, rooms.view(current), quiet)) rooms.wire(current, view); freshIds = new Set(); return;
  }
  const top = rooms.head(current);
  let list = items.filter(FILTERS[viewKey()]);
  if (current === 'today') list = [...items.filter((i) => FILTERS.inbox(i) && !FILTERS.today(i)), ...list]; // new things live on Today
  if (['all', 'library'].includes(current) && query) {
    if (serverHits) { const order = new Map(serverHits.map((h, n) => [h.id, n])); list = list.filter((i) => order.has(i.id)).sort((a, b) => order.get(a.id) - order.get(b.id)); }
    else { const q = query.toLowerCase(); list = list.filter((i) => [i.title, i.text, i.summary, i.next_action, i.kind, ...(i.tags || []), i.enrich?.caption, i.enrich?.transcript, i.enrich?.on_screen_text, ...(i.enrich?.key_points || [])].join(' ').toLowerCase().includes(q)); }
  }
  if (current === 'today') { const neu = list.filter((i) => i.status === 'inbox'); list = [...neu, ...list.filter((i) => i.status !== 'inbox').sort((a, b) => (a.remind_at || a.due || '9').localeCompare(b.remind_at || b.due || '9') || a.priority - b.priority)]; }
  const finds = list; const raTop = viewKey() === 'radar' ? reach.radarTop(finds) : '';
  if (viewKey() === 'radar') list = reach.sortFinds(list);
  if (viewKey() === 'outreach') list = outreachList(list);

  if (current === 'library' && libFilter !== 'all') list = list.filter(LIB_FILTERS[libFilter] || ((i) => (i.tags || []).includes(libFilter.slice(4))));
  if (current === 'jobs' && isPhone()) {
    const inStage = list.filter((i) => (i.stage || 'saved') === jobStage);
    const html = top + jobFeedBlock() + `<div class="chips">${STAGES.map(([k, l]) => `<button class="chip ${k === jobStage ? 'on' : ''}" data-stage-pick="${k}">${l} <b>${list.filter((i) => (i.stage || 'saved') === k).length}</b></button>`).join('')}</div>`
      + (inStage.length ? `<div class="list">${inStage.map((i, n) => card(i, n, 'list')).join('')}</div>` : `<div class="empty"><span class="note-hand">Nothing here.</span>${EMPTY.jobs[1]}</div>`);
    if (!paint(view, html, quiet)) return;
    $$('[data-stage-pick]', view).forEach((b) => (b.onclick = () => { jobStage = b.dataset.stagePick; render(); }));
    wireJobFeed();
  } else if (current === 'jobs') {
    const html = top + jobFeedBlock() + `<div class="board">${STAGES.map(([k, l]) => {
      const col = list.filter((i) => (i.stage || 'saved') === k);
      return `<section class="col" data-stage="${k}"><h4>${l}<span>${col.length}</span></h4><div class="list">${col.map((i, n) => card(i, n, 'board')).join('')}</div></section>`;
    }).join('')}</div>`;
    if (!paint(view, html, quiet)) return;
    wireBoard(); wireJobFeed();
  } else {
    const head = current === 'inbox' ? inboxHead(list.length) : current === 'decisions' ? decisionForm() : current === 'radar' ? radarModes() + (viewKey() === 'outreach' ? outreachHead() : radarHead() + raTop) : current === 'today' ? aiBanner() + todayBrief() + inboxHead(items.filter(FILTERS.inbox).length) : current === 'library' ? libChips() : '';
    const body = list.length
      ? `<div class="${current === 'library' ? 'lib' : 'list'}">${list.map((i, n) => card(i, n, current === 'library' ? 'lib' : 'list')).join('')}</div>`
      : `<div class="empty"><span class="note-hand">${(viewKey() === 'radar' ? reach.none() : EMPTY[viewKey()])[0]}</span>${(viewKey() === 'radar' ? reach.none() : EMPTY[viewKey()])[1]}</div>`;
    if (!paint(view, top + head + body, quiet)) return;
    if (current === 'decisions') wireDecisionForm();
    if (current === 'radar') { wireRadarModes(); if (viewKey() === 'outreach') wireOutreach(); else { wireRadar(); reach.wireRadar(view); } }
    if ($('#tri-go')) $('#tri-go').onclick = openTriage;
    if (current === 'library') $$('[data-lib]', view).forEach((b) => (b.onclick = () => { libFilter = b.dataset.lib; render(); }));
  }
  mountBots(view); rooms.wireHead(view);
  freshIds = new Set();
}

/* ---- Today: one line that says what the day looks like ---- */
function todayBrief() {
  const t = todayISO(), live = items.filter(open);
  const due = live.filter((i) => i.status !== 'kept' && i.due === t).length;
  const late = live.filter((i) => i.due && i.due < t).length;
  const follow = live.filter((i) => isJob(i) && ['applied'].includes(i.stage) && i.due && i.due <= t).length;
  const interviews = live.filter((i) => isJob(i) && i.stage === 'interview').length;
  const rems = live.filter((i) => i.remind_at && i.remind_at.slice(0, 10) === t).length;
  const bits = [[due, 'due today'], [late, 'overdue'], [follow, 'follow-up' + (follow === 1 ? '' : 's') + ' to send'], [interviews, 'interview' + (interviews === 1 ? '' : 's') + ' to prepare'], [rems, 'reminder' + (rems === 1 ? '' : 's') + ' today']].filter(([n]) => n);
  return bits.length ? `<div class="brief">${bits.map(([n, l]) => `<b>${n}</b> ${l}`).join(', ')}</div>` : '';
}
/* ---- Orbit, the job coworker: new roles from company career pages, checked against the resume ---- */
let jobFeed = null, jobFeedBusy = false;
const BAND = { strong: 'Strong match', good: 'Good match', stretch: 'Stretch', weak: 'Weak match', blocked: 'Blocked' };
function loadJobFeed() {
  if (jobFeedBusy || !useApi()) return; jobFeedBusy = true;
  api('/api/jobs/today').then((d) => { jobFeed = d; }).catch((x) => { jobFeed = { jobs: [], error: x.message }; }).finally(() => { jobFeedBusy = false; if (current === 'jobs') renderSoon(); });
}
function jobCard(j) {
  const chips = [...(j.have || []).map((s) => `<span class="jk ok">✓ ${esc(s)}</span>`), ...(j.missing || []).map((s) => `<span class="jk no">${esc(s)}</span>`)].join('');
  const tip = j.mirror?.[0] ? `<p class="jc-tip">Tip: write "${esc(j.mirror[0].job_says)}" like the job does (you wrote "${esc(j.mirror[0].you_say)}").</p>` : '';
  return `<article class="jcard" data-jid="${esc(j.id)}">
    <div class="jc-top"><button class="jc-score b-${esc(j.band)}" data-j="why" aria-label="ATS check ${j.score} of 100, ${esc(BAND[j.band] || '')}. See why"><b>${j.score}</b><span>${esc(BAND[j.band] || '')}</span></button>
      <div class="jc-what"><h3><a href="${esc(j.url)}" target="_blank" rel="noopener noreferrer">${esc(j.title)}</a></h3>
      <p class="jc-meta"><b>${esc(j.company)}</b> · ${esc(j.location || 'Location not given')}${j.remote ? ' · remote' : ''} · ${esc(ago(j.posted_at))}${j.new ? ' · <span class="jc-new">new</span>' : ''}</p></div></div>
    ${chips ? `<div class="jc-skills">${chips}</div>` : ''}${tip}
    ${(j.knockouts || []).length ? `<p class="jc-warn">${esc(j.knockouts.join('; '))}</p>` : ''}
    <div class="jc-acts"><button class="btn small accent" data-j="save">Save &amp; prepare</button><a class="btn small ghost" href="${esc(j.apply_url || j.url)}" target="_blank" rel="noopener noreferrer">Apply on their site ↗</a><button class="btn small ghost" data-j="why">Why ${j.score}?</button><span class="sp"></span><button class="linkish" data-j="no">Not for me</button></div>
  </article>`;
}
function jobFeedBlock() {
  if (!useApi() || !server) return '';
  if (jobFeed === null) { loadJobFeed(); return '<section class="jfeed"><div class="jf-head"><div><h2>New roles for you</h2></div></div><p class="muted">Loading…</p></section>'; }
  const f = jobFeed; const jobs = f.jobs || [];
  const meta = f.at ? `Checked ${esc(ago(f.at))} · ${f.boards?.ready || 0} company career pages · ${f.checked || 0} fresh roles read` : 'Orbit reads company career pages every morning at 7.';
  const body = f.need_resume ? '<p class="jf-empty">Add your resume first. Orbit matches every role against it. <a href="/orbit/resume.html">Add resume</a></p>'
    : !f.at ? '<p class="jf-empty">Nothing checked yet. Press <b>Check now</b> to look today.</p>'
    : jobs.length ? `<div class="jlist">${jobs.map(jobCard).join('')}</div>${f.more_coming ? '<p class="muted jf-more">More roles are being read; they appear on the next check.</p>' : ''}`
    : '<p class="jf-empty">Nothing new fits today.</p>';
  return `<section class="jfeed" aria-labelledby="jf-h"><div class="jf-head"><div><h2 id="jf-h">New roles for you${jobs.length ? ` <span class="jf-n">${jobs.length}</span>` : ''}</h2><p class="jf-meta">${meta}</p></div>
    <div class="jf-acts"><button class="btn small accent" id="jf-check">Check now</button><button class="btn small ghost" id="jf-prefs">What I want</button><button class="btn small ghost" id="jf-cos">Companies</button><button class="btn small ghost" id="jf-ans">Form answers</button></div></div>
    ${f.error ? `<p class="jc-warn">${esc(f.error)}</p>` : ''}${body}
    <p class="jf-rule">You press Submit.</p></section>`;
}
function wireJobFeed() {
  if (!$('#jf-check')) return;
  $('#jf-check').onclick = async () => {
    const b = $('#jf-check'); b.disabled = true; b.innerHTML = '<span class="thinking">Checking</span>';
    try { const r = await api('/api/jobs/refresh', { method: 'POST' }); jobFeed = { ...jobFeed, ...r }; loadJobFeed(); toast(r.jobs?.length ? `${r.jobs.length} role${r.jobs.length > 1 ? 's' : ''} fit you.` : 'Nothing new above your bar.'); }
    catch (x) { toast(x.message); const s = $('#jf-check'); if (s) { s.disabled = false; s.textContent = 'Check now'; } }
  };
  $('#jf-prefs').onclick = openJobPrefs; $('#jf-cos').onclick = openJobCompanies; $('#jf-ans').onclick = openApplyAnswers;
  $$('.jcard [data-j]').forEach((el) => (el.onclick = async () => {
    const card = el.closest('.jcard'); const id = card.dataset.jid; const what = el.dataset.j;
    if (what === 'why') return openAtsCheck(id);
    if (what === 'no') { card.classList.add('leaving'); try { await api(`/api/jobs/${encodeURIComponent(id)}/dismiss`, { method: 'POST' }); } catch { /* still hide it */ } jobFeed.jobs = jobFeed.jobs.filter((j) => j.id !== id); return setTimeout(render, 250); }
    if (what === 'save') {
      el.disabled = true; el.innerHTML = '<span class="thinking">Saving</span>';
      try {
        const r = await api(`/api/jobs/${encodeURIComponent(id)}/save`, { method: 'POST' });
        jobFeed.jobs = jobFeed.jobs.filter((j) => j.id !== id); items = await store.list(); freshIds = new Set([r.item_id]); jobStage = 'saved'; render();
        const it = byId(r.item_id);
        if (it && aiOn()) { toast('Saved. Making your tailored resume…'); openKit(it); } else toast('Saved to your board.');
      } catch (x) { toast(x.message); el.disabled = false; el.textContent = 'Save & prepare'; }
    }
  }));
}
async function openAtsCheck(id) {
  let d; try { d = await api(`/api/jobs/${encodeURIComponent(id)}/ats`); } catch (x) { return toast(x.message); }
  const a = d.ats; const j = d.job;
  const bar = (p) => p.of ? `<div class="ats-row"><span class="ats-n">${esc(p.name)}</span><span class="ats-bar"><i style="width:${Math.max(0, Math.round((p.got / p.of) * 100))}%"></i></span><span class="ats-v">${p.got}/${p.of}</span><span class="ats-note">${esc(p.note)}</span></div>`
    : `<div class="ats-row bad"><span class="ats-n">${esc(p.name)}</span><span class="ats-v">${p.got}</span><span class="ats-note">${esc(p.note)}</span></div>`;
  const li = (xs, f) => xs.length ? `<ul>${xs.map(f).join('')}</ul>` : '<p class="muted">None.</p>';
  openSheet(`<h3 class="sheet-title">ATS check: ${a.score}/100 · ${esc(BAND[a.band] || a.band)}</h3>
    <p class="sheet-note"><b>${esc(j.title)}</b> at ${esc(j.company)}. A rule-based check of what hiring software and recruiters screen for: must-have skills, their exact words, years, knockout questions and a readable resume. It is not the company's own score.</p>
    <div class="ats-parts">${a.parts.map(bar).join('')}</div>
    <div class="ats-cols"><div><h4>In your resume</h4>${li(a.must.have, (x) => `<li><b>${esc(x.skill)}</b> <span class="muted">${esc(x.where)}</span></li>`)}</div>
      <div><h4>Missing</h4>${li(a.must.missing, (x) => `<li>${esc(x.skill)}</li>`)}${a.must.missing.length ? '<p class="muted">Add one only if it is true.</p>' : ''}</div></div>
    ${a.fixes.length ? `<h4>What to change</h4><ol class="ats-fix">${a.fixes.map((f) => `<li>${esc(f)}</li>`).join('')}</ol>` : ''}
    ${a.knockouts.length ? `<h4>Knockouts</h4><ul class="ats-ko">${a.knockouts.map((k) => `<li>${esc(k.text)}</li>`).join('')}</ul>` : ''}
    <details class="more"><summary>Readable-resume checks</summary><ul class="ats-fmt">${a.format.map((f) => `<li class="${f.ok ? 'ok' : 'no'}">${f.ok ? '✓' : '✗'} ${esc(f.text)}</li>`).join('')}</ul></details>
    <div class="row"><a class="btn small" href="${esc(j.apply_url || j.url)}" target="_blank" rel="noopener noreferrer">Open the job ↗</a></div>`);
}
async function openJobPrefs() {
  let d; try { d = await api('/api/jobs/prefs'); } catch (x) { return toast(x.message); }
  const p = d.prefs;
  openSheet(`<h3 class="sheet-title">What Orbit looks for</h3>
    ${d.guessed ? '<p class="sheet-note">Guessed from your resume. Change anything.</p>' : ''}
    <div class="field"><label for="jp-roles">Roles (comma separated)</label><input id="jp-roles" value="${esc(p.roles.join(', '))}" placeholder="Backend Engineer, Java Developer"></div>
    <div class="field"><label for="jp-places">Places (comma separated; "India" means any Indian city)</label><input id="jp-places" value="${esc(p.places.join(', '))}" placeholder="Bengaluru, Pune, India"></div>
    <div class="field"><label for="jp-ex">Never show titles with</label><input id="jp-ex" value="${esc(p.exclude.join(', '))}" placeholder="sales, intern"></div>
    <div class="field"><label for="jp-min">Show roles scoring at least</label><select id="jp-min">${[40, 50, 60, 70].map((n) => `<option ${n === p.min_score ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="toggles"><label class="tg"><input type="checkbox" id="jp-remote" ${p.remote ? 'checked' : ''}><span><b>Remote roles too</b><em>from anywhere they hire</em></span></label>
      <label class="tg"><input type="checkbox" id="jp-on" ${p.on ? 'checked' : ''}><span><b>Check every morning</b><em>at 7, with a notification</em></span></label></div>
    <div class="row"><button class="btn" id="jp-save">Save</button></div>`, (b) => {
    $('#jp-save', b).onclick = async () => {
      const body = { roles: $('#jp-roles', b).value, places: $('#jp-places', b).value, exclude: $('#jp-ex', b).value, min_score: +$('#jp-min', b).value, remote: $('#jp-remote', b).checked, on: $('#jp-on', b).checked };
      try { await api('/api/jobs/prefs', { method: 'PUT', body: JSON.stringify(body) }); closeSheet(); toast('Saved. Press Check now to use it.'); } catch (x) { toast(x.message); }
    };
  });
}
async function openJobCompanies() {
  let d; try { d = await api('/api/jobs/boards'); } catch (x) { return toast(x.message); }
  const rows = d.boards.map((b) => `<li><b>${esc(b.company || b.key)}</b> <span class="muted">${b.fetched_at ? (b.ok ? `${b.n} recent roles` : 'could not read') : 'waiting'}${b.mine ? ' · added by you' : ''}</span></li>`).join('');
  openSheet(`<h3 class="sheet-title">Companies Orbit reads</h3>
    
    <div class="field"><label for="jc-url">Add a company: paste its careers link</label><input id="jc-url" placeholder="jobs.lever.co/company, boards.greenhouse.io/company, jobs.ashbyhq.com/company"></div>
    <div class="row"><button class="btn small" id="jc-add">Add</button></div>
    <ul class="jc-list">${rows}</ul>`, (b) => {
    $('#jc-add', b).onclick = async () => {
      const url = $('#jc-url', b).value.trim(); if (!url) return;
      try { const r = await api('/api/jobs/boards', { method: 'POST', body: JSON.stringify({ url: /^https?:/.test(url) ? url : 'https://' + url }) }); closeSheet(); toast(`Added ${r.company}: ${r.open_roles} open roles. Press Check now.`); } catch (x) { toast(x.message); }
    };
  });
}
async function openApplyAnswers(job) {
  let d; try { d = await api('/api/jobs/profile'); } catch (x) { return toast(x.message); }
  const p = d.profile;
  // for one application: a link to your page that tells this card when someone opens it
  let link = null;
  if (job?.id) { try { link = await api('/api/page/link', { method: 'POST', body: JSON.stringify({ item_id: job.id }) }); } catch (x) { link = { error: x.message }; } }
  const full = (u) => (u && u.startsWith('/') ? (cfg.api || location.origin) + u : u);
  const linkRow = !job?.id ? '' : link?.url
    ? `<div class="ans-link"><b>Your page, for this application</b><code>${esc(full(link.url))}</code><button class="btn small" id="an-link">Copy</button><small>Put it in the portfolio or website box. When someone opens it, this job card says so.</small></div>`
    : `<div class="ans-link"><b>Your page, for this application</b><small>${esc(link?.error || '')} <button class="linkish" id="an-page">Open My page</button></small></div>`;
  openSheet(`<h3 class="sheet-title">Form answers</h3>
    ${linkRow}
    <p class="sheet-note">The same boxes every application form asks for. Fill them once, then copy each one into the form.${d.guessed ? ' Some are filled from your resume.' : ''}</p>
    <div class="ans">${d.fields.map(([k, l]) => `<div class="ans-row"><label for="an-${k}">${esc(l)}</label><input id="an-${k}" data-k="${k}" value="${esc(p[k] || '')}"><button class="btn ghost small" data-copy="${k}" aria-label="Copy ${esc(l)}">Copy</button></div>`).join('')}</div>
    <div class="row"><button class="btn" id="an-save">Save</button></div>`, (b) => {
    $$('[data-copy]', b).forEach((x) => (x.onclick = () => copy($(`#an-${x.dataset.copy}`, b).value, 'Copied')));
    if ($('#an-link', b)) $('#an-link', b).onclick = () => copy(full(link.url), 'Link copied');
    if ($('#an-page', b)) $('#an-page', b).onclick = () => { closeSheet(); setTimeout(openMyPage, 260); };
    $('#an-save', b).onclick = async () => {
      const body = {}; $$('[data-k]', b).forEach((x) => (body[x.dataset.k] = x.value.trim()));
      try { await api('/api/jobs/profile', { method: 'PUT', body: JSON.stringify(body) }); toast('Saved.'); } catch (x) { toast(x.message); }
    };
  });
}

/* ---- Library: filter by kind or tag ---- */
let libFilter = 'all';
let jobStage = 'saved';
const LIB_FILTERS = {
  all: () => true,
  video: (i) => ['instagram', 'youtube', 'x'].includes(i.enrich?.platform) || /instagram\.com|youtu/.test(i.url || ''),
  read: (i) => i.kind === 'read',
  tool: (i) => i.kind === 'tool',
};
function libChips() {
  const lib = items.filter(FILTERS.library);
  const counts = new Map(); lib.forEach((i) => (i.tags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const tags = [...counts].filter(([t]) => !['learn', 'read', 'tool'].includes(t)).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => ['tag:' + t, '#' + t]);
  const chips = [['all', 'All'], ['video', 'Reels & videos'], ['read', 'Articles'], ['tool', 'Tools'], ...tags];
  return `<div class="chips">${chips.map(([k, l]) => `<button class="chip ${libFilter === k ? 'on' : ''}" data-lib="${esc(k)}">${esc(l)}</button>`).join('')}</div>`;
}

/* ---- decisions ---- */
function decisionForm() {
  return `<form class="decision-form" id="dform">
    <div class="field" style="margin:0"><label for="d-what">I decided / my view</label><input id="d-what" required placeholder="e.g. Apply only to remote roles with Java or AI in the stack"></div>
    <div class="two">
      <div class="field" style="margin:0"><label for="d-why">Because</label><input id="d-why" placeholder="the one-line reason"></div>
      <div class="field" style="margin:0"><label for="d-flip">What would change my mind</label><input id="d-flip" placeholder="optional"></div>
    </div>
    <div style="display:flex; gap:8px; align-items:center"><label class="muted" for="d-when" style="font-size:.85rem">Revisit on</label><input id="d-when" type="date" value="${addDays(30)}" style="padding:6px; border:1px solid var(--line-strong); border-radius:4px; background:var(--bg)"><span style="flex:1"></span><button class="btn small">Log it</button></div>
  </form>`;
}
function wireDecisionForm() {
  $('#dform').onsubmit = async (e) => {
    e.preventDefault();
    const what = $('#d-what').value.trim(), why = $('#d-why').value.trim(), flip = $('#d-flip').value.trim();
    const item = { id: uid(), url: '', text: what, title: what, kind: 'decision', source: 'manual', summary: why ? 'Because ' + why : '',
      next_action: flip ? 'Revisit if: ' + flip : 'Revisit: was this right?', actions: ['Write the reason in one line', 'Note what would change my mind', 'Revisit on the date'],
      priority: 2, due: $('#d-when').value || addDays(30), stage: null, status: 'kept', tags: ['decision'], by: 'me', done_steps: [0, ...(flip ? [1] : [])], created_at: new Date().toISOString() };
    items.unshift(item); freshIds = new Set([item.id]); await store.put(item); render(); toast('Logged.');
  };
}

/* ---- radar ---- */
function radarHead() {
  if (!aiOn()) return `<div class="radar-head"><p>The radar needs the AI switched on (a Gemini key on the backend). It searches Reddit and Hacker News for problems people describe, keeps the ones you could solve, and drafts blog posts that answer them.</p></div>`;
  return `<div class="radar-head"><button class="rfor" id="r-setup">${radarProfile?.offering ? 'For: ' + esc(radarProfile.name || radarProfile.offering.slice(0, 40)) : 'Set up for your work'} ›</button><button class="btn accent" id="scan">Scan now</button></div>`;
}
async function wireRadar() {
  if (!$('#scan')) return;
  $('#scan').onclick = async () => {
    const b = $('#scan'); b.disabled = true; b.innerHTML = '<span class="thinking">Scanning</span>';
    try {
      const r = await api('/api/radar/scan', { method: 'POST' });
      items = await store.list(); render();
      reach.stale(); const n = r.clients || 0;
      toast(r.added ? `${n ? `${n} ${n === 1 ? 'person wants' : 'people want'} something built. ` : ''}${r.added - n ? `${r.added - n} asked a question you can answer.` : ''}`.trim() : r.checked ? `Read ${r.checked} new posts. None were worth your time.` : 'Nothing new since last time.');
    } catch (e) { toast(e.message); } finally { const s = $('#scan'); if (s) { s.disabled = false; s.textContent = 'Scan now'; } }
  };
  $('#r-setup').onclick = openRadarSetup;
  if (radarProfile === null) api('/api/radar/profile').then((d) => { radarProfile = d.profile || false; if (current === 'radar' && d.profile?.offering) renderSoon(); }).catch(() => {});
}

/* ================= card actions ================= */
rolling($('#view'));
$('#view').addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const c = el.closest('.card'); if (!c) return;
  const i = byId(c.dataset.id); if (!i) return;
  const act = el.dataset.act;
  if (/^[bf]-/.test(act)) return rooms.builderAct(act, i, el);
  if (/^r-/.test(act)) return reach.act(act, i, el);
  const leave = async (fn, msg) => { c.classList.add('leaving'); await sleep(300); await fn(); render(); if (msg) toast(msg); };
  if (act === 'accept') return leave(async () => { i.status = ['note', 'idea', 'decision'].includes(i.kind) ? 'kept' : 'next'; await store.put(i); }, 'Kept. Next: ' + i.next_action);
  if (act === 'done') return leave(async () => { i.status = 'done'; i.done_at = new Date().toISOString(); await store.put(i); }, 'Done. One less thing.');
  if (act === 'snooze') { const d = new Date((i.due && i.due > todayISO() ? i.due : todayISO()) + 'T00:00'); d.setDate(d.getDate() + 3); i.due = ymd(d); if (i.status === 'inbox') i.status = 'next'; await store.put(i); return render(); }
  if (act === 'archive') return leave(async () => { i.status = 'archived'; await store.put(i); }, 'Archived.');
  if (act === 'delete') { if (!confirm('Delete this for good?')) return; return leave(async () => { items = items.filter((x) => x !== i); await store.del(i.id); }, 'Deleted.'); }
  if (act === 'play') {
    const m = el.closest('.media'); m.classList.add('playing');
    m.innerHTML = `<iframe src="${esc(m.dataset.embed)}${m.classList.contains('yt') ? '?autoplay=1' : ''}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy" title="${esc(i.title)}"></iframe>`;
    return;
  }
  if (act === 'remind') {
    const old = c.querySelector('.pop'); if (old) return old.remove();
    c.querySelector('.bar').insertAdjacentHTML('afterend', `<div class="pop"><input type="datetime-local" value="${localInput(i.remind_at)}"><button class="btn small" data-act="remind-set">Set</button>${i.remind_at ? '<button class="btn ghost small" data-act="remind-clear">Clear</button>' : ''}<span class="muted" style="font-size:.8rem">${server?.telegram ? 'Arrives on Telegram' : 'Shows here, and as a notification while Orbit is open'}</span></div>`);
    return;
  }
  if (act === 'remind-set') { const v = c.querySelector('.pop input').value; if (!v) return; i.remind_at = new Date(v).toISOString(); i.due = i.remind_at.slice(0, 10) < (i.due || '9') ? ymd(new Date(v)) : i.due; if (i.status === 'inbox') i.status = 'next'; await store.put(i); askNotify(); render(); return toast('Reminder set for ' + when(i.remind_at)); }
  if (act === 'remind-clear') { delete i.remind_at; await store.put(i); render(); return toast('Reminder cleared.'); }
  if (act === 'enrich') { try { await api(`/api/items/${i.id}/enrich`, { method: 'POST' }); i.enrich = { ...(i.enrich || {}), status: 'reading' }; i.created_at = i.created_at; i._rewatch = Date.now(); refreshCard(i.id); watchOne(i.id); toast('Reading it again.'); } catch (x) { toast(x.message); } return; }
  if (act === 'open-review') return openReview(i);
  if (act === 'plan') {
    el.disabled = true; el.innerHTML = '<span class="thinking">Planning</span>';
    try { const r = await api(`/api/items/${i.id}/plan`, { method: 'POST' }); i.plan = r.plan; i.plan_done = []; await store.put(i); refreshCard(i.id); toast('Plan ready: ' + (r.plan.goal || r.plan.steps.length + ' steps')); }
    catch (x) { toast(x.message); el.disabled = false; el.textContent = 'Do it'; }
    return;
  }
  if (act === 'pcopy') { const s = i.plan.steps[+el.dataset.i]; await copy(s.text, 'Copied. Paste it where it goes'); return markStep(i, +el.dataset.i); }
  if (act === 'pstep-open') { return setTimeout(() => markStep(i, +el.dataset.i), 300); }
  if (act === 'premind') { const s = i.plan.steps[+el.dataset.i]; const d = new Date(); d.setDate(d.getDate() + Math.max(0, s.in_days)); d.setHours(10, 0, 0, 0); if (d < new Date()) d.setTime(Date.now() + 3600e3); i.remind_at = d.toISOString(); askNotify(); await markStep(i, +el.dataset.i); return toast('Reminder set for ' + when(i.remind_at)); }
  if (act === 'pdraft') {
    const s = i.plan.steps[+el.dataset.i];
    if (server?.drafts) {
      try { await api('/api/gmail/draft', { method: 'POST', body: JSON.stringify({ to: s.to, subject: s.subject, body: s.body, item_id: i.id }) }); toast('Saved in your Gmail drafts.'); await markStep(i, +el.dataset.i); } catch (x) { toast(x.message); }
    } else if (server?.sends && s.to) { if (await sendMail(s)) await markStep(i, +el.dataset.i); }
    else { location.href = mailto(s); await markStep(i, +el.dataset.i); }
    return;
  }
  if (act === 'collapse') { expandedId = null; return render(); }
  if (act === 'reply') return openReply(i);
  if (act === 'prep') return i.prep ? (expandedId = i.id, render()) : runPrep(i, el);
  if (act === 'kit') return openKit(i);
  if (act === 'fu-copy') return copy(`Subject: ${i.followup.subject}\n\n${i.followup.body}`, 'Follow-up copied');
  if (act === 'fu-mail') { location.href = mailto(i.followup); return; }
  if (act === 'fu-send') { el.disabled = true; if (await sendMail(i.followup)) return logEvent(i, 'followed'); el.disabled = false; return; }
  if (act === 'fu-sent') return logEvent(i, 'followed');
  if (act === 'blog-open') return openBlog(i);
  if (act === 'more') return moreSheet(i, c);
  if (act === 'blog') return draftBlog(i, el);
  if (act === 'win') return rooms.chief.from(i);
  if (act === 'copy-reply') return copy(i.enrich?.radar?.helpful_reply || '', 'Reply copied; post it in the thread');
  if (act.startsWith('out-') || act === 'to-lead') return outreachAct(act, i, el);
});
async function markStep(i, n, on = true) {
  const s = new Set(i.plan_done || []); on ? s.add(n) : s.delete(n); i.plan_done = [...s];
  if (i.status === 'inbox') i.status = 'next';
  await store.put(i); refreshCard(i.id);
}
/* phones: the secondary actions live in a sheet */
function moreSheet(i, c) {
  const acts = [...(server?.owner && i.enrich?.radar ? [['win', 'Win this one: Chief does the whole job']] : []), ['done', i.kind === 'decision' ? 'Settled' : 'Done'], ['snooze', 'Push 3 days'], ['remind', 'Remind me…'], ...(useApi() && i.url ? [['enrich', 'Read the link again']] : []), ...(aiOn() ? [['write-blog', i.blog ? 'Open the blog post' : 'Write a blog post about this']] : []), ['archive', 'Archive'], ['delete', 'Delete']];
  openSheet(`<h3 class="sheet-title">${esc(i.title)}</h3>
    <label class="sheet-field">Type <select id="sh-kind">${KINDS.map((k) => `<option ${k === i.kind ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    <div class="sheet-list">${acts.map(([a, l]) => `<button data-do="${a}" class="${a === 'delete' ? 'danger' : ''}"><span>${l}</span></button>`).join('')}</div>`, (body) => {
    $$('[data-do]', body).forEach((b) => (b.onclick = () => { closeSheet(); if (b.dataset.do === 'write-blog') return openBlog(i); if (b.dataset.do === 'win') return rooms.chief.from(i); const t = c.querySelector(`.secondary [data-act="${b.dataset.do}"]`); if (t) t.click(); }));
    $('#sh-kind', body).onchange = (e) => { closeSheet(); const s = c.querySelector('select[data-act="kind"]'); s.value = e.target.value; s.dispatchEvent(new Event('change', { bubbles: true })); };
  });
}

$('#view').addEventListener('change', async (e) => {
  const el = e.target; const c = el.closest('.card'); if (!c) return;
  const i = byId(c.dataset.id); if (!i) return;
  if (el.dataset.act === 'pdone') return markStep(i, +el.dataset.i, el.checked);
  if (el.dataset.act === 'step') {
    const n = +el.dataset.n; i.done_steps = i.done_steps || [];
    i.done_steps = el.checked ? [...new Set([...i.done_steps, n])] : i.done_steps.filter((x) => x !== n);
    if (i.status === 'inbox') i.status = 'next';
    await store.put(i);
  }
  if (el.dataset.act === 'kind') {
    i.kind = el.value; const pb = playbookFor(i.kind);
    if (pb.next_action) i.next_action = pb.next_action;
    i.actions = pb.actions; i.priority = pb.priority; i.done_steps = []; i.by = 'me';
    i.stage = isJob(i) ? (i.stage || 'saved') : null;
    await store.put(i); render();
  }
  if (el.dataset.act === 'stage') await logEvent(i, el.value === 'saved' ? null : el.value, { stageOnly: el.value });
});
$('#view').addEventListener('focusout', async (e) => {
  const el = e.target; if (el.dataset?.act !== 'next') return;
  const i = byId(el.closest('.card').dataset.id); if (!i) return;
  const v = el.textContent.trim(); if (v && v !== i.next_action) { i.next_action = v; i.by = 'me'; await store.put(i); toast('Next action updated.'); }
});
$('#view').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return; const a = e.target.dataset?.act;
  if (a === 'next') { e.preventDefault(); e.target.blur(); }
  if (a === 'b-want') { e.preventDefault(); $('[data-act="b-change"]', e.target.parentElement).click(); }
});

async function watchOne(id) { for (let n = 0; n < 60; n++) { await sleep(n < 5 ? 2500 : 5000); let f; try { f = await api('/api/items/' + id); } catch { return; } const i = byId(id); if (!i) return; takeServer(i, f); i.ai_applied = null; if (applyAI(i)) await store.put(i); refreshCard(id); if (!WORKING.includes(f.enrich?.status)) return; } }

/* ---- the jobs board ---- */
function wireBoard() {
  let dragId = null;
  $$('.board .card').forEach((c) => {
    c.addEventListener('dragstart', (e) => { dragId = c.dataset.id; e.dataTransfer.effectAllowed = 'move'; c.style.opacity = '.5'; });
    c.addEventListener('dragend', () => { c.style.opacity = ''; });
  });
  $$('.board .col').forEach((col) => {
    const l = col.querySelector('.list');
    col.ondragover = (e) => { e.preventDefault(); l.classList.add('over'); };
    col.ondragleave = () => l.classList.remove('over');
    col.ondrop = async (e) => { e.preventDefault(); l.classList.remove('over'); const i = byId(dragId); if (i && i.stage !== col.dataset.stage) await logEvent(i, col.dataset.stage === 'saved' ? null : col.dataset.stage, { stageOnly: col.dataset.stage }); };
  });
}

/* ================= job tracking: every step leaves a trace ================= */
const EVENTS = {
  applied: { label: 'I applied', stage: 'applied', next: 'Follow up if there is no reply by the due date', due: 5, remind: 5 },
  messaged: { label: 'I messaged them', next: 'Wait for a reply; follow up once if silent', due: 4, remind: 4 },
  followed: { label: 'I followed up', next: 'Last follow-up sent; move on if silent', due: 7, remind: 7 },
  replied: { label: 'They replied', next: 'Reply within 24 hours', due: 0 },
  interview: { label: 'Interview set', stage: 'interview', next: 'Prepare: 3 stories, 2 questions, their product', due: 1 },
  offer: { label: 'Offer', stage: 'offer', next: 'Compare against my target and reply within 48 hours', due: 2 },
  rejected: { label: 'Rejected / closed', stage: 'closed', next: 'Note one lesson and move on', due: null },
};
const STAGE_EVENT = { applied: 'applied', interview: 'interview', offer: 'offer', closed: 'rejected' };
async function logEvent(i, type, { note, stageOnly } = {}) {
  if (stageOnly !== undefined && !type) { i.stage = 'saved'; i.status = 'next'; await store.put(i); render(); return; }
  type = STAGE_EVENT[type] || type;
  const ev = EVENTS[type]; if (!ev) return;
  i.timeline = [...(i.timeline || []), { at: new Date().toISOString(), type, note: note || '' }];
  if (ev.stage) i.stage = ev.stage;
  if (type === 'interview' && aiOn() && !i.prep) setTimeout(() => runPrep(i), 50);
  i.next_action = ev.next; i.by = 'me';
  i.due = ev.due == null ? null : addDays(ev.due);
  if (type === 'applied') i.applied_at = i.applied_at || new Date().toISOString();
  if (ev.remind) { const d = new Date(); d.setDate(d.getDate() + ev.remind); d.setHours(10, 0, 0, 0); i.remind_at = d.toISOString(); }
  else if (['replied', 'interview', 'offer', 'rejected'].includes(type)) delete i.remind_at; // they answered: no nagging
  if (ev.stage === 'closed') { i.status = 'done'; i.done_at = new Date().toISOString(); } else i.status = 'next';
  await store.put(i); render(); toast(`${ev.label}. Next: ${ev.next}${ev.remind ? ` · reminder on ${when(i.remind_at)}` : ''}`);
  if ($('#review').open && $('#review').dataset.id === i.id) openReview(i);
}

/* ================= review dialog ================= */
const li = (xs, f = (x) => esc(x)) => (xs || []).map((x) => `<li>${f(x)}</li>`).join('');
function openReview(i) {
  const d = $('#review'); d.dataset.id = i.id;
  const rv = i.review; const tl = i.timeline || [];
  const canAI = aiOn();
  const head = `<h2>${esc(rv ? `${rv.role}${rv.company ? ' · ' + rv.company : ''}` : i.title)}</h2>
    <p class="muted" style="margin:0 0 8px">${esc([rv?.location, rv?.work_mode !== 'unknown' && rv?.work_mode, rv?.seniority].filter(Boolean).join(' · '))}${i.url ? ` · <a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">open the post</a>` : ''}</p>`;
  const verdict = rv ? `<div class="verdict" style="font-size:.85rem"><span class="v v-${rv.verdict}">${esc(rv.verdict)}</span><span>fit ${rv.fit_score}/100</span><span class="fit" style="width:120px"><i style="width:${rv.fit_score}%"></i></span></div>
    <p style="margin:6px 0">${esc(rv.verdict_reason)}</p>${rv.jd_was_complete ? '' : '<p class="problems">Paste the full job text for a better check.</p>'}` : '';
  const noReview = !rv ? `<p class="muted">${!useApi() ? 'Connect your Orbit server for a review of this job against your resume.' : !server?.ai ? 'Add your Gemini key on the backend (GEMINI_API_KEY) to get reviews.' : i.enrich && WORKING.includes(i.enrich.status) ? 'The review is being written…' : 'No review yet. Add your resume, then press "Review this job". If the link could not be read, paste the job text below.'}</p>` : '';
  const body = rv ? `
    <div class="rv-grid">
      <div class="rv-sec"><h3>What to submit</h3><ul>${li(rv.what_to_submit)}</ul></div>
      <div class="rv-sec"><h3>Change on your resume</h3><ul>${li(rv.resume_changes, (c) => `<b>${esc(c.where)}:</b> ${esc(c.change)} <span class="muted">(${esc(c.why)})</span>`)}</ul></div>
      <div class="rv-sec"><h3>You match</h3><ul class="ok">${li(rv.matched, (m) => `${esc(m.requirement)} <span class="muted">· ${esc(m.evidence)}</span>`)}</ul></div>
      <div class="rv-sec"><h3>Gaps, and how to handle them</h3><ul class="gap">${li(rv.gaps, (g) => `${esc(g.requirement)} <span class="muted">· ${esc(g.how_to_handle)}</span>`)}</ul></div>
    </div>
    <div class="rv-grid">
      <div class="rv-sec copybox"><h3>Cover note</h3><textarea id="rv-cover">${esc(rv.cover_note)}</textarea><button class="btn ghost small" data-copy="#rv-cover">Copy</button></div>
      <div class="rv-sec copybox"><h3>Message to the founder or recruiter</h3><textarea id="rv-dm">${esc(rv.outreach_message)}</textarea><button class="btn ghost small" data-copy="#rv-dm">Copy</button></div>
    </div>
    <div class="rv-grid">
      <div class="rv-sec"><h3>Questions to expect</h3><ul>${li(rv.questions_to_expect)}</ul></div>
      <div class="rv-sec"><h3>Must have · nice to have</h3><p style="margin:0">${esc((rv.must_have || []).join(', '))}</p><p class="muted" style="margin:4px 0 0">${esc((rv.nice_to_have || []).join(', '))}</p>${rv.red_flags?.length ? `<h3 style="margin-top:10px;color:var(--bad)">Red flags</h3><ul>${li(rv.red_flags)}</ul>` : ''}</div>
    </div>` : '';
  const actions = `<div class="rv-sec"><h3>Resume for this job</h3><div class="row" style="justify-content:flex-start">
      ${canAI ? `<button class="btn accent" id="rv-tailor">${i.resume_version ? 'Make a fresh tailored copy' : 'Tailor my resume'}</button>` : ''}
      ${i.resume_version ? `<a class="btn ghost" href="/orbit/resume.html?v=${esc(i.resume_version)}" target="_blank">Open my tailored resume</a>` : ''}
      <a class="btn ghost" href="/orbit/resume.html" target="_blank">Master resume</a></div>
      <p class="muted" style="font-size:.82rem;margin:6px 0 0">Same layout. Nothing invented.</p></div>
    ${canAI ? `<div class="rv-sec"><h3>${rv ? 'Paste the full job description (optional)' : 'Job description'}</h3><textarea id="rv-jd" rows="4" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:4px;background:var(--bg)" placeholder="Paste the job text here if the link was thin or could not be read"></textarea>
      <div class="row" style="justify-content:flex-start"><button class="btn" id="rv-run">${rv ? 'Review again' : 'Review this job'}</button></div></div>` : ''}
    <div class="rv-sec"><h3>Tracking</h3>${tl.length ? `<ul class="timeline">${tl.map((t) => `<li><time>${esc(when(t.at))}</time>${esc(EVENTS[t.type]?.label || t.type)}${t.note ? ' · ' + esc(t.note) : ''}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0 0 8px">Nothing logged yet.</p>'}
      <div class="row" style="justify-content:flex-start">${Object.entries(EVENTS).map(([k, v]) => `<button class="btn ghost small" data-ev="${k}">${v.label}</button>`).join('')}</div></div>`;
  $('#review-body').innerHTML = head + verdict + noReview + body + actions;
  if (!d.open) d.showModal();
  $$('[data-copy]', d).forEach((b) => (b.onclick = () => copy($(b.dataset.copy).value)));
  $$('[data-ev]', d).forEach((b) => (b.onclick = () => logEvent(i, b.dataset.ev)));
  if ($('#rv-run')) $('#rv-run').onclick = async () => {
    const b = $('#rv-run'); b.disabled = true; b.innerHTML = '<span class="thinking">Reviewing</span>';
    try { const r = await api(`/api/items/${i.id}/review`, { method: 'POST', body: JSON.stringify({ jd_text: $('#rv-jd').value.trim() || undefined }) }); i.review = r.review; refreshCard(i.id); openReview(i); toast('Review ready.'); }
    catch (x) { toast(x.message); b.disabled = false; b.textContent = rv ? 'Review again' : 'Review this job'; }
  };
  if ($('#rv-tailor')) $('#rv-tailor').onclick = async () => {
    const b = $('#rv-tailor'); b.disabled = true; b.innerHTML = '<span class="thinking">Tailoring</span>';
    const w = window.open('about:blank', '_blank'); // opened now so pop-up blockers allow it
    try {
      const jd = $('#rv-jd')?.value.trim();
      const v = await api('/api/resume/versions', { method: 'POST', body: JSON.stringify({ item_id: i.id, jd_text: jd || undefined }) });
      i.resume_version = v.id; await store.put(i);
      if (w) w.location.href = '/orbit/resume.html?v=' + v.id; else location.href = '/orbit/resume.html?v=' + v.id;
      openReview(i);
    } catch (x) { w?.close(); toast(x.message === 'add your master resume first' ? 'Add your master resume first (Resume, top right).' : x.message); b.disabled = false; b.textContent = 'Tailor my resume'; }
  };
}
$$('dialog [data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));

/* ================= sheets (phones) ================= */
let sheetT;
function openSheet(html, wire) {
  const s = $('#sheet'); clearTimeout(sheetT); $('#sheet-body').innerHTML = html; s.hidden = false;
  requestAnimationFrame(() => s.classList.add('on'));
  wire?.($('#sheet-body'));
}
function closeSheet() { const s = $('#sheet'); s.classList.remove('on'); clearTimeout(sheetT); sheetT = setTimeout(() => (s.hidden = true), 250); }
$('#sheet').addEventListener('click', (e) => { if (e.target.closest('[data-close-sheet]')) closeSheet(); });
const isPhone = () => matchMedia('(max-width: 760px)').matches;
/* open the box where things are handed over, with words already in it if we have them */
function write(text = '', intent = '') {
  const box = $('#cap-text'); if (text) { box.value = text; box.dispatchEvent(new Event('input')); }
  if (intent && capIntent !== intent) $(`#cap-intents [data-int="${intent}"]`)?.click();
  if (isPhone() || solo) openCapture(); else { scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => box.focus(), 250); }
}
/* the keyboard covers the bottom of the screen on phones: sheets sit on top of it, and the bar steps aside */
if (window.visualViewport) {
  const vv = window.visualViewport; const lift = () => document.documentElement.style.setProperty('--kb', (Math.abs(vv.scale - 1) < 0.05 ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0) + 'px');
  vv.addEventListener('resize', lift); vv.addEventListener('scroll', lift);
}
const types = (el) => el?.matches?.('textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="button"])');
document.addEventListener('focusin', (e) => document.body.classList.toggle('typing', !!types(e.target)));
document.addEventListener('focusout', () => setTimeout(() => document.body.classList.toggle('typing', !!types(document.activeElement)), 120));
const openCapture = () => { document.body.classList.add('capture-open'); setTimeout(() => $('#cap-text').focus(), 120); };
const closeCapture = () => document.body.classList.remove('capture-open');
$('#cap-back').onclick = closeCapture;
const closeAsk = () => { document.body.classList.remove('ask-open'); $('#answer').innerHTML = ''; $('#ask-q').value = ''; };
const openAsk = () => { document.body.classList.add('ask-open'); setTimeout(() => $('#ask-q').focus(), 60); };
$('#m-ask').onclick = () => (document.body.classList.contains('ask-open') ? closeAsk() : openAsk());
$('#ask-x').onclick = closeAsk;
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('ask-open')) closeAsk();
  else if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
  if (e.key === '/' && !e.target.closest('input, textarea, select, [contenteditable]') && !$('#m-ask').hidden && !$('#app').hidden) { e.preventDefault(); openAsk(); }
});
$('#m-menu').onclick = () => openMore();
$('#home').onclick = () => select('team');

/* swipe a card right for Done, left for Archive (phones) */
(function swipe() {
  let el = null, x0 = 0, y0 = 0, dx = 0, locked = null;
  const view = $('#view');
  view.addEventListener('touchstart', (e) => {
    const c = e.target.closest('.list > .card'); if (!c || e.target.closest('a, button, input, select, textarea, [contenteditable], .media, details')) return;
    el = c; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; locked = null;
  }, { passive: true });
  view.addEventListener('touchmove', (e) => {
    if (!el) return;
    const x = e.touches[0].clientX - x0, y = e.touches[0].clientY - y0;
    if (locked === null && (Math.abs(x) > 10 || Math.abs(y) > 10)) locked = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
    if (locked !== 'x') return;
    dx = x; el.style.transition = 'none'; el.style.transform = `translateX(${dx}px) rotate(${dx / 60}deg)`;
    el.dataset.swipe = dx > 40 ? 'done' : dx < -40 ? 'archive' : '';
  }, { passive: true });
  view.addEventListener('touchend', () => {
    if (!el) return; const c = el; el = null;
    c.style.transition = ''; c.style.transform = ''; const what = c.dataset.swipe; c.dataset.swipe = '';
    if (locked === 'x' && Math.abs(dx) > 90 && what) { const b = c.querySelector(`.secondary [data-act="${what}"]`); if (b) b.click(); }
  });
})();

/* ================= search and ask ================= */
let searchT;
$('#search').addEventListener('input', (e) => {
  query = e.target.value.trim(); clearTimeout(searchT);
  if (!useApi() || !query) { serverHits = null; return render(); }
  searchT = setTimeout(async () => { try { serverHits = await api('/api/search?q=' + encodeURIComponent(query)); } catch { serverHits = null; } render(); }, 250);
});
$('#ask').onsubmit = async (e) => {
  e.preventDefault(); const q = $('#ask-q').value.trim(); if (!q) return;
  const out = $('#answer'); out.innerHTML = '<div class="answer"><span class="thinking">Looking through everything you saved</span></div>';
  try {
    const r = await api('/api/ask', { method: 'POST', body: JSON.stringify({ question: q }) });
    out.innerHTML = `<div class="answer"><p>${esc(r.answer || (r.found ? 'These match:' : 'Nothing saved matches that yet.'))}</p>
      <div class="hits">${r.items.map((h) => `<button data-jump="${esc(h.id)}">${esc(h.title)}</button>`).join('')}</div>
      <p style="margin:6px 0 0"><button class="linkish" id="ans-x">close</button></p></div>`;
    $$('[data-jump]', out).forEach((b) => (b.onclick = () => jump(b.dataset.jump)));
    $('#ans-x').onclick = closeAsk;
  } catch (x) { out.innerHTML = `<div class="answer"><p>${esc(x.message)}</p></div>`; }
};
function jump(id) {
  query = ''; serverHits = null; $('#search').value = '';
  if (!$(`.card[data-id="${CSS.escape(id)}"]`)) select('all');
  if (isPhone() && expandedId !== id) { expandedId = id; render(); } // open it, not only point at it
  const el = $(`.card[data-id="${CSS.escape(id)}"]`); if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('spot'); void el.offsetWidth; el.classList.add('spot');
}

/* ================= reminders while the app is open ================= */
function askNotify() { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); }
function checkReminders() {
  const seen = LS.get('desk.notified', {}); const now = new Date().toISOString(); let changed = false;
  for (const i of items) {
    if (!i.remind_at || i.remind_at > now || !open(i)) continue;
    const key = i.id + '|' + i.remind_at; if (seen[key]) continue;
    seen[key] = 1; changed = true;
    toast('Now: ' + i.title);
    if ('Notification' in window && Notification.permission === 'granted' && !server?.telegram && !LS.get('desk.push', false)) new Notification('Orbit: ' + i.title, { body: i.next_action || '', icon: '/orbit/icon-192.png', tag: key });
  }
  if (changed) { LS.set('desk.notified', seen); render(); }
}

/* ================= settings, export, import ================= */
const bookmarklet = () => `javascript:(()=>{location.href='${location.origin}/orbit/?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title)})()`;
function openSettings() {
  $('#s-gmail').hidden = $('#s-bye').hidden = !(useApi() && token()); if (server?.owner) $('#s-bye').hidden = true; $('#s-adv').open = !(useApi() && token());
  $('#s-api').value = cfg.api || ''; $('#s-ai').checked = cfg.ai !== false;
  $('#s-status').textContent = server ? `Server: AI ${server.ai ? 'on' : 'off'} · transcription ${server.transcribe ? 'on' : 'off'} · Telegram ${server.telegram ? 'on' : 'off'} · Reddit ${server.reddit ? 'signed in' : 'public only'}` : useApi() ? 'The server is not reachable right now.' : '';
  $('#bm').href = bookmarklet();
  $('#s-tg').hidden = !(useApi() && server?.telegram && token());
  $('#settings').showModal();
}
$('#s-bye').onclick = () => { $('#settings').close(); openSheet(`<h3 class="sheet-title">Delete my account</h3><p class="sheet-note">Your list, resume, coworkers, connections and pages are removed at once. Nobody can bring them back. Export everything first if you want a copy.</p><form id="by-f"><label class="by-l" for="by-e">Type the email address of this account</label><input id="by-e" class="ac-i" type="email" autocomplete="off" autocapitalize="none" required><p class="key-e" role="alert"></p><div class="row by-r"><button class="btn line" type="button" id="by-no">Keep it</button><button class="btn do danger">Delete everything</button></div></form>`, (b) => {
  $('#by-no', b).onclick = closeSheet; $('#by-f', b).onsubmit = async (e) => { e.preventDefault(); const x = $('.btn.do', b); x.disabled = true; try { await api('/api/account/delete', { method: 'POST', body: JSON.stringify({ email: $('#by-e', b).value }) }); localStorage.removeItem('desk.token'); await warm.clear(); location.href = '/'; } catch (y) { $('.key-e', b).textContent = y.message; x.disabled = false; } };
}); };
$('#s-gmail').onclick = () => { $('#settings').close(); openGmail(); };
$('#s-tg').onclick = async () => {
  try { await api('/api/telegram/connect', { method: 'POST' }); toast('Telegram connected. Send your bot a link or a voice note.'); }
  catch (x) { toast(x.message); }
};
$('#s-close').onclick = () => $('#settings').close();
$('#s-save').onclick = () => {
  const a = $('#s-api').value.trim().replace(/\/+$/, '');
  if (a && !/^https?:\/\/[^\s/]+(:\d+)?(\/.*)?$/i.test(a)) { toast('That does not look like a web address.'); return; }
  cfg = a ? { api: a, ai: $('#s-ai').checked } : { local: true };
  LS.set('desk.cfg', cfg); localStorage.removeItem('desk.token'); $('#settings').close(); toast('Saved. Reloading.');
  setTimeout(() => location.reload(), 600);
};
$('#s-clear').onclick = () => { if (!confirm('Go back to this browser only? Items on your server stay there.')) return; LS.set('desk.cfg', { local: true }); localStorage.removeItem('desk.token'); location.reload(); };
$('#b-export').onclick = () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ exported_at: new Date().toISOString(), items }, null, 2)], { type: 'application/json' }));
  a.download = `orbit-${todayISO()}.json`; a.click(); URL.revokeObjectURL(a.href);
};
$('#s-import').onclick = () => $('#s-file').click();
$('#s-file').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text()); const incoming = Array.isArray(data) ? data : data.items;
    const have = new Set(items.map((i) => i.id)); let n = 0;
    for (const it of incoming) { if (!it || !it.id || have.has(it.id)) continue; items.push(it); n++; await store.put(it); }
    items.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    $('#settings').close(); render(); toast(`Imported ${n} items.`);
  } catch { toast('That file is not an Orbit export.'); }
};

/* ================= share target + bookmarklet ================= */
/* share.js: the share menu, one-tap paste, the iPhone shortcut, and what a new person can try first */
const share = makeShare({
  $, $$, esc, api, toast, copy, openSheet, closeSheet, LS, capture, write, render: () => render(), soon: () => current === 'team' && renderSoon(),
  select: (v) => select(v), radarSetup: () => openRadarSetup(), isPhone: () => isPhone(), ios: () => ios(), standalone: () => standalone(), remote: () => useApi() && !!server,
  signedOut: () => useApi() && !token(), bookmarklet: () => bookmarklet(), async reload() { items = await store.list(); if (items.some(working)) watch(); renderSoon(); },
});

/* ================= the agent: what Orbit does for you ================= */
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const lastEv = (i) => (i.timeline || []).reduce((a, e) => (!a || String(e.at) > String(a.at) ? e : a), null);
const fuReady = (i) => !!i.followup && lastEv(i)?.at === i.followup.for;
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/* ---- follow-up and blog blocks on cards ---- */
function followBlock(i) {
  if (!fuReady(i)) return '';
  const f = i.followup; if (f.sent_at) return `<section class="agent-block fu"><header><span class="plabel">Follow-up sent by itself</span></header><blockquote class="ptext"><b>To:</b> ${esc(f.to)}<br>${esc(f.body).replace(/\n/g, '<br>')}</blockquote></section>`;
  return `<section class="agent-block fu"><header><span class="plabel">Follow-up ready</span>${f.drafted ? '<span class="aflag">in Gmail drafts</span>' : ''}</header>
    <blockquote class="ptext">${f.to ? `<b>To:</b> ${esc(f.to)}<br>` : ''}<b>${esc(f.subject)}</b><br>${esc(f.body).replace(/\n/g, '<br>')}</blockquote>
    <div class="pacts"><button class="pact" data-act="fu-copy">Copy</button>${f.drafted ? '<a class="pact" href="https://mail.google.com/mail/u/0/#drafts" target="_blank" rel="noopener">Open Gmail drafts ↗</a>' : server?.sends && f.to ? '<button class="pact" data-act="fu-send">Send it</button>' : '<button class="pact" data-act="fu-mail">Open as email</button>'}<button class="pact" data-act="fu-sent">I sent it</button></div></section>`;
}
function blogBlock(i) {
  const b = i.blog; if (!b) return '';
  return b.status === 'published'
    ? `<section class="agent-block blogb"><header><span class="plabel">On your site</span><span class="pgoal">${esc(b.title)}</span></header><div class="pacts"><a class="pact" href="${esc(b.url)}" target="_blank" rel="noopener">Read it ↗</a><button class="pact" data-act="blog-open">Edit</button></div></section>`
    : `<section class="agent-block blogb"><header><span class="plabel">Blog draft</span><span class="pgoal">${esc(b.title)}</span></header><div class="pacts"><button class="pact" data-act="blog-open">Read, edit and publish</button></div></section>`;
}

/* ---- the application desk (desk.js): worth it? what you send, send it ---- */
const openKit = (i, o) => desk.open(i, o);

/* ---- blog: write, edit, publish to the Writing page ---- */
async function draftBlog(i, btn) { return i.blog ? openBlog(i) : writeBlogNow(i, btn); }
async function writeBlogNow(i, btn, instructions) {
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="thinking">Writing</span>'; } else toast('Writing the post. About a minute.');
  try {
    i.blog = await api(`/api/items/${i.id}/blog`, { method: 'POST', body: JSON.stringify({ instructions: instructions || undefined }) });
    if (i.enrich?.radar && !i.done_steps?.includes(2)) { i.done_steps = [...(i.done_steps || []), 2]; await store.put(i); }
    refreshCard(i.id); openBlog(i);
  } catch (x) { toast(x.message); } finally { if (btn) { btn.disabled = false; btn.textContent = label; } }
}
function openBlog(i) {
  const b = i.blog; if (!b) return writeBlogNow(i);
  const words = (s) => (s.replace(/^---[\s\S]*?\n---/, '').match(/\S+/g) || []).length;
  const pub = b.status === 'published';
  $('#blog-body').innerHTML = `<h2>${pub ? 'Your post' : 'Blog draft'}</h2>
    <p class="muted" style="margin:0 0 12px">${pub ? `Live at <a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.url.replace(/^https?:\/\//, ''))}</a>. Edit and publish again to update it.` : i.site ? `For ${esc(i.site.url.replace(/^https?:\/\/|\/$/g, ''))}. Change anything you would say differently. Patch then makes the page, and you see it before it goes in.` : 'Read it the way a client would. Change anything that is not how you would say it, then publish. It is live about a minute later.'}</p>
    ${reach.blogExtra(i)}
    <textarea id="blog-md" class="blog-md" spellcheck="true">${esc(b.markdown)}</textarea>
    <p class="muted" id="blog-wc" style="font-size:.8rem;margin:4px 0 10px"></p>
    <div class="blog-redo"><input id="blog-ins" placeholder="Rewrite it: shorter, simpler words, add an example"><button class="btn ghost small" id="blog-rewrite">Rewrite</button></div>
    <div class="row"><button class="btn ghost" id="blog-copy">Copy</button><button class="btn ghost" id="blog-save">Save draft</button>${i.site ? `<button class="btn accent" id="blog-place">${i.site.placed ? 'Put it on again' : 'Put it on my website'}</button>` : server?.publish ? `<button class="btn accent" id="blog-pub">${pub ? 'Update on my site' : 'Publish to my site'}</button>` : ''}</div>`;
  if (!$('#blog').open) $('#blog').showModal();
  const ta = $('#blog-md'); const wc = () => ($('#blog-wc').textContent = words(ta.value) + ' words'); ta.oninput = wc; wc(); reach.wireBlog(i, ta);
  $('#blog-copy').onclick = () => copy(ta.value);
  $('#blog-save').onclick = async () => { try { i.blog = await api(`/api/items/${i.id}/blog`, { method: 'PUT', body: JSON.stringify({ markdown: ta.value }) }); toast('Draft saved.'); } catch (x) { toast(x.message); } };
  $('#blog-rewrite').onclick = async () => { const ins = $('#blog-ins').value.trim(); if (!ins) return $('#blog-ins').focus(); $('#blog').close(); await writeBlogNow(i, null, ins); };
  if ($('#blog-place')) $('#blog-place').onclick = async (e) => { const btn = e.currentTarget; btn.disabled = true; if (await site.place(i, ta.value)) { i.site.placed = true; $('#blog').close(); toast('Patch makes the page. You see it before it goes in.'); } else btn.disabled = false; };
  if ($('#blog-pub')) $('#blog-pub').onclick = async () => {
    const t = (ta.value.match(/^title:\s*(.+)$/m) || [])[1] || 'this post';
    if (!confirm(`Publish "${t}" on ${reach.siteOf(ta.value)}? Anyone can read it about a minute later.`)) return;
    const btn = $('#blog-pub'); btn.disabled = true; btn.innerHTML = '<span class="thinking">Publishing</span>';
    try { const r = await api(`/api/items/${i.id}/publish`, { method: 'POST', body: JSON.stringify({ markdown: ta.value }) }); i.blog = r.blog; refreshCard(i.id); openBlog(i); toast('Published. Live in about a minute.'); }
    catch (x) { toast(x.message); btn.disabled = false; btn.textContent = pub ? 'Update on my site' : 'Publish to my site'; }
  };
}

/* ---- Gmail: Continue with Google → Allow → connected ---- */
const G_LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
const mailFlags = (g) => { if (server) Object.assign(server, { gmail: !!g.connected, drafts: !!(g.connected && g.drafts), sends: !!(g.connected && g.sends) }); };
const mailto = (m) => `mailto:${encodeURIComponent(m.to || '')}?subject=${encodeURIComponent(m.subject || '')}&body=${encodeURIComponent(m.body || '')}`;
/* one email, after they have read it and pressed Send */
async function sendMail(m) {
  if (!confirm(`Send this email to ${m.to} now?`)) return false;
  try { await api('/api/gmail/send', { method: 'POST', body: JSON.stringify({ to: m.to, subject: m.subject, body: m.body }) }); toast(`Sent to ${m.to}.`); return true; } catch (x) { toast(x.message); return false; }
}
async function openGmail() {
  if (!useApi()) return toast('Gmail needs an account. Sign in first.');
  let g; try { [g] = await Promise.all([api('/api/google/status'), connect.load()]); } catch (x) { return toast(x.message); }
  mailFlags(g); const body = $('#gmail-body'); const apiBase = cfg.api || location.origin; const mine = connect.isOwner();
  const forward = connect.hasMail() ? '<p class="gm-fw">Want an email to become a task? <button class="linkish" id="gm-fw">Forward it to your own address</button></p>' : '';
  if (g.connected) body.innerHTML = `<h2>Gmail is connected</h2><p class="muted" style="margin-top:0">${esc(g.email)}${g.reads && g.last_sync ? ' · last checked ' + esc(when(g.last_sync)) : ''}</p>
    <ul class="howto">${g.reads ? '<li><b>Star</b> an email and it becomes a task within 10 minutes.</li>' : ''}<li>${g.drafts ? 'Emails your team writes go into your <b>Drafts</b>.' : 'Your team writes the email. You read it and press <b>Send</b>.'}</li><li>${g.reads ? 'Nothing is sent without your yes, unless you switched it on in Hands-free.' : 'It cannot read your mail. Nothing is sent without your yes.'}</li></ul>${forward}
    <div class="row"><button class="btn ghost" id="gm-off">Disconnect</button>${g.reads ? '<button class="btn" id="gm-sync">Check Gmail now</button>' : ''}</div>`;
  else if (g.ready) body.innerHTML = `<h2>Connect Gmail</h2><p class="muted" style="margin-top:0">Sign in with Google and press Allow.${g.asks === 'send' ? ' It asks for one thing: sending the emails you say yes to. It cannot read your mail.' : ''}</p>
    ${g.problem ? `<p class="problems">${esc(g.problem)}</p>` : ''}
    <button class="gbtn" id="gm-go">${G_LOGO}<span>Continue with Google</span></button>
    ${g.checked ? '' : '<p class="muted" style="font-size:.9rem;margin-top:14px">Google has not finished checking this app yet, so it may show a warning first. <b>Advanced</b>, then <b>Go to aicoworkerr</b> leads on.</p>'}${forward}`;
  else if (!mine) body.innerHTML = `<h2>Gmail is not open yet</h2><p class="muted" style="margin-top:0">Until then every email your team writes has an <b>Open as email</b> button. It opens in your own mail app, ready to send.</p>${forward}`;
  else body.innerHTML = `<h2>Open Gmail for everybody</h2>
    <p class="muted" style="margin-top:0">You do this once, best on a laptop. After it, you and every user only press <b>Continue with Google</b>.</p>
    <ol class="howto">
      <li><a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Make a project</a> named <b>aicoworkerr</b>, then <a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" target="_blank" rel="noopener">switch on the Gmail API</a>.</li>
      <li><a href="https://console.cloud.google.com/auth/branding" target="_blank" rel="noopener">Branding</a>: name <b>aicoworkerr</b>, home page <b>https://aicoworkerr.si/</b>, privacy page <b>https://aicoworkerr.si/privacy/</b>, terms <b>https://aicoworkerr.si/terms/</b>.</li>
      <li><a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noopener">Audience</a>: <b>External</b>, then <b>Publish app</b>. Without this Google signs people out every 7 days.</li>
      <li><a href="https://console.cloud.google.com/auth/scopes" target="_blank" rel="noopener">Data access</a>: add only <b>gmail.send</b>. More than that makes Google ask for a paid security check every year.</li>
      <li><a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener">Clients</a>: create a <b>Web application</b> with this redirect address, then paste its ID and secret here.<div class="kv"><code>${esc(connect.find('google')?.setup?.address || apiBase + '/api/google/callback')}</code><button class="pact" id="gm-uri">Copy</button></div></li>
    </ol>
    <form id="gm-client" class="gm-client">
      <input id="gm-id" aria-label="Client ID" placeholder="Client ID (…apps.googleusercontent.com)" autocomplete="off" spellcheck="false">
      <input id="gm-secret" aria-label="Client secret" placeholder="Client secret" autocomplete="off" spellcheck="false" type="password">
      <div class="row" style="justify-content:flex-start"><button class="btn" type="submit">Save and continue</button><label class="btn ghost small" style="cursor:pointer">Upload JSON file<input type="file" id="gm-file" accept="application/json,.json" hidden></label></div>
    </form>
    <p class="muted" style="font-size:.9rem">Last, under <b>Verification</b>, ask Google to check the app. It wants a short video of the Connect button. Until it says yes, people see a warning and only 100 can connect.</p>`;
  if (!$('#gmail').open) $('#gmail').showModal();
  if ($('#gm-go')) $('#gm-go').onclick = (e) => connect.start('google', { sheet: 1 }, e.currentTarget);
  if ($('#gm-fw')) $('#gm-fw').onclick = () => { $('#gmail').close(); connect.mailSheet(); };
  if ($('#gm-uri')) $('#gm-uri').onclick = () => copy($('#gmail-body .kv code').textContent, 'Address copied');
  const saveClient = async (b) => { try { await api('/api/google/client', { method: 'POST', body: JSON.stringify(b) }); await connect.load(); toast('Saved. Now press Continue with Google.'); openGmail(); } catch (x) { toast(x.message); } };
  if ($('#gm-client')) $('#gm-client').onsubmit = (e) => { e.preventDefault(); saveClient({ client_id: $('#gm-id').value.trim(), client_secret: $('#gm-secret').value.trim() }); };
  if ($('#gm-file')) $('#gm-file').onchange = async (e) => { const f = e.target.files[0]; if (f) saveClient({ json: await f.text() }); };
  if ($('#gm-sync')) $('#gm-sync').onclick = async () => { try { const r = await api('/api/google/sync', { method: 'POST' }); toast(r.added ? `${r.added} new email${r.added > 1 ? 's' : ''} saved.` : 'Nothing new. Star an email to send it here.'); if (r.added) { items = await store.list(); render(); } openGmail(); } catch (x) { toast(x.message); } };
  if ($('#gm-off')) $('#gm-off').onclick = async () => { if (!confirm('Disconnect Gmail?')) return; await api('/api/google/disconnect', { method: 'POST' }); mailFlags({}); openGmail(); };
}

/* ---- notifications: reminders, the 9am brief, follow-ups, even with Orbit closed ---- */
const canPush = () => useApi() && !!server && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission === 'default' && (!ios() || standalone());
async function enablePush() {
  if (ios() && !standalone()) return toast('On iPhone: Share → Add to Home Screen, open it from there, then turn on notifications.');
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return toast('This browser cannot get notifications.');
  if ((await Notification.requestPermission()) !== 'granted') return toast('Notifications are blocked. Allow them for Orbit in Settings.');
  try {
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api('/api/push/key');
    let sub = await reg.pushManager.getSubscription();
    if (sub && btoa(String.fromCharCode(...new Uint8Array(sub.options?.applicationServerKey || []))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key) });
    await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON(), label: ios() ? 'iPhone' : /android/i.test(navigator.userAgent) ? 'Android' : 'Computer' }) });
    LS.set('desk.push', true);
    const t = await api('/api/push/test', { method: 'POST' });
    toast(t.sent ? 'Notifications on. A test is on its way.' : 'Saved, but the test did not arrive. Try again in a minute.');
  } catch (x) { toast('Could not turn on notifications: ' + x.message); }
}

/* ---- autopilot: what runs on its own ---- */
async function openAutopilot() {
  if (!useApi()) return toast('Autopilot needs your Orbit server.');
  let s; try { s = await api('/api/agent/settings'); } catch (x) { return toast(x.message); }
  const tg = (k, title, sub) => `<label class="tg"><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}><span><b>${title}</b><em>${sub}</em></span></label>`;
  openSheet(`<h3 class="sheet-title">When they work</h3>
    <div class="toggles">
      <label class="tg"><input type="checkbox" data-k="brief_on" ${s.brief_on ? 'checked' : ''}><span><b>Morning brief</b><em>at <input type="time" id="ap-time" value="${esc(s.brief_time)}"></em></span></label>
      <label class="tg"><input type="checkbox" checked disabled><span><b>Follow-up drafts</b><em>after <select id="ap-fu">${[3, 4, 5, 7, 10].map((n) => `<option ${n === s.followup_days ? 'selected' : ''}>${n}</option>`).join('')}</select> quiet days</em></span></label>
      ${tg('radar_auto', 'Radar scans', 'twice a week')}
      ${tg('blog_auto', 'Weekly blog draft', 'you publish it, or Hands-free does')}
    </div>
    <div class="row"><button class="btn small" id="ap-push">${s.push_devices ? 'Notifications on ✓' : 'Turn on notifications'}</button><button class="btn ghost small" id="ap-brief">Brief me now</button><button class="btn ghost small" id="ap-fu-now">Check follow-ups</button></div>
    <div id="ap-check" class="checks"></div>
    <div class="row"><button class="btn ghost small" id="ap-run">Check everything</button></div>`, (b) => {
    const show = (r) => {
      if (!r?.results?.length) return;
      const groups = {}; for (const x of r.results) (groups[x.area] ||= []).push(x);
      const bad = r.results.filter((x) => !x.ok).length;
      $('#ap-check', b).innerHTML = `<p class="sheet-note">${bad ? `<b>${bad} to fix</b> · ` : '<b>All good</b> · '}checked ${esc(when(r.at))}</p>` + Object.entries(groups).map(([g, xs]) => `<div class="chk-g"><b>${esc(g)}</b>${xs.map((x) => `<div class="chk ${x.ok ? 'ok' : 'bad'}"><span class="chk-i">${x.ok ? '✓' : '!'}</span><span><span class="chk-n">${esc(x.name)}</span> <span class="chk-d">${esc(x.detail)}</span>${x.fix ? `<span class="chk-f">${esc(x.fix)}</span>` : ''}</span></div>`).join('')}</div>`).join('');
    };
    api('/api/selfcheck').then(show).catch(() => {});
    $('#ap-run', b).onclick = async () => {
      const btn = $('#ap-run', b); btn.disabled = true; btn.innerHTML = '<span class="thinking">Checking</span>';
      try { show(await api('/api/selfcheck', { method: 'POST' })); } catch (x) { toast(x.message); } finally { btn.disabled = false; btn.textContent = 'Check everything'; }
    };
    const save = async () => {
      const body = { brief_time: $('#ap-time', b).value || '09:00', followup_days: +$('#ap-fu', b).value, tz_minutes: -new Date().getTimezoneOffset() };
      $$('[data-k]', b).forEach((x) => (body[x.dataset.k] = x.checked));
      try { await api('/api/agent/settings', { method: 'PUT', body: JSON.stringify(body) }); toast('Saved.'); } catch (x) { toast(x.message); }
    };
    $$('[data-k]', b).forEach((x) => (x.onchange = save));
    $('#ap-time', b).onchange = save; $('#ap-fu', b).onchange = save;
    $('#ap-push', b).onclick = enablePush;
    $('#ap-brief', b).onclick = async () => { try { const r = await api('/api/agent/run', { method: 'POST', body: JSON.stringify({ job: 'brief' }) }); toast(r.sent ? 'Brief sent to your devices.' : r.brief.title + '. ' + r.brief.body.split('\n')[0]); } catch (x) { toast(x.message); } };
    $('#ap-fu-now', b).onclick = async () => { try { const r = await api('/api/agent/run', { method: 'POST', body: JSON.stringify({ job: 'followups' }) }); toast(r.drafted ? `${r.drafted} follow-up${r.drafted > 1 ? 's' : ''} ready.` : 'No application is waiting for a follow-up.'); if (r.drafted) { items = await store.list(); render(); } } catch (x) { toast(x.message); } };
  });
}

/* ---- inbox triage: one card at a time, swipe to sort ---- */
function inboxHead(n) {
  return n >= 2 ? `<div class="tri-open"><button class="btn small ghost" id="tri-go">Sort ${n}, one by one →</button></div>` : '';
}
function openTriage() {
  const queue = items.filter(FILTERS.inbox); if (!queue.length) return toast('Inbox zero already.');
  const total = queue.length; let n = 0; const box = $('#triage');
  box.hidden = false; document.body.classList.add('triage-open');
  const show = () => {
    const i = queue[n];
    if (!i) { box.innerHTML = `<div class="tri-done"><span class="note-hand">Inbox zero.</span><p class="muted">${total} sorted.</p><button class="btn" data-t="close">Back to Orbit</button></div>`; return; }
    const e = i.enrich || {}; const sum = i.summary || e.ai?.summary || e.summary || '';
    box.innerHTML = `<div class="tri-top"><span class="tri-count">${n + 1} of ${total}</span><span class="tri-bar"><i style="width:${(n / total) * 100}%"></i></span><button class="ask-x" data-t="close" aria-label="Close">×</button></div>
      <article class="tri-card" style="--k:var(--k-${esc(i.kind)})"><span class="kind" style="--k:var(--k-${esc(i.kind)})">${esc(i.kind)}</span>
        <h3>${esc(i.title)}</h3>${sum ? `<p>${esc(sum)}</p>` : ''}
        ${i.review ? `<p class="muted">${esc(i.review.verdict)} · fit ${i.review.fit_score}</p>` : ''}
        <div class="next"><span class="arrow">→</span><span class="txt">${esc(i.next_action || '')}</span></div>
        ${i.url ? `<a class="linkish" href="${esc(i.url)}" target="_blank" rel="noopener">open the link ↗</a>` : ''}</article>
      <div class="tri-acts"><button class="btn ghost" data-t="archive">Archive</button><button class="btn ghost" data-t="later">In 3 days</button>${aiOn() ? '<button class="btn ghost" data-t="do">Do it</button>' : ''}<button class="btn do" data-t="keep">Keep</button></div>
      <p class="tri-hint">${isPhone() ? 'Swipe right to keep, left to archive' : 'Keys: → keep · ← archive · ↑ do it · ↓ in 3 days'}</p>`;
  };
  const act = async (t) => {
    if (t === 'close') return close();
    const i = queue[n]; if (!i) return close();
    const cardEl = $('.tri-card', box); if (cardEl) cardEl.classList.add(t === 'archive' ? 'out-l' : 'out-r');
    if (t === 'archive') i.status = 'archived';
    if (t === 'keep') i.status = ['note', 'idea', 'decision'].includes(i.kind) ? 'kept' : 'next';
    if (t === 'later') { i.status = 'next'; i.due = addDays(3); }
    if (t === 'do') { i.status = 'next'; api(`/api/items/${i.id}/plan`, { method: 'POST' }).then((r) => { i.plan = r.plan; toast('Plan ready: ' + i.title); }).catch((x) => toast(x.message)); }
    await store.put(i); await sleep(200); n++; show();
  };
  const key = (e) => { const m = { ArrowLeft: 'archive', ArrowRight: 'keep', ArrowUp: 'do', ArrowDown: 'later', Escape: 'close' }[e.key]; if (m) { e.preventDefault(); act(m); } };
  const close = () => { box.hidden = true; box.innerHTML = ''; document.body.classList.remove('triage-open'); document.removeEventListener('keydown', key); render(); };
  box.onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) act(b.dataset.t); };
  let x0 = null, dx = 0;
  box.ontouchstart = (e) => { if (e.target.closest('.tri-card')) { x0 = e.touches[0].clientX; dx = 0; } };
  box.ontouchmove = (e) => { if (x0 === null) return; dx = e.touches[0].clientX - x0; const c = $('.tri-card', box); if (c) c.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`; };
  box.ontouchend = () => { if (x0 === null) return; x0 = null; const c = $('.tri-card', box); if (Math.abs(dx) > 90) act(dx > 0 ? 'keep' : 'archive'); else if (c) c.style.transform = ''; };
  document.addEventListener('keydown', key);
  show();
}

/* ---- hold + to talk: release to save the voice note straight away ---- */
(function holdToTalk() {
  const fab = $('#fab'), ov = $('#hold'); if (!fab || !ov) return;
  let timer = null, holding = false, rec2 = null, parts = [], cancelled = false, y0 = 0;
  const say = (t) => (ov.querySelector('.hold-t').textContent = t);
  const can = () => useApi() && server?.transcribe && navigator.mediaDevices && window.MediaRecorder;
  fab.addEventListener('pointerdown', (e) => { if (!can()) return; y0 = e.clientY; cancelled = false; timer = setTimeout(start, 380); });
  async function start() {
    holding = true; ov.hidden = false; ov.classList.remove('cancel'); say('Listening… let go to save'); navigator.vibrate?.(15);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!holding) { stream.getTracks().forEach((t) => t.stop()); finish(); return; }
      parts = []; rec2 = new MediaRecorder(stream);
      rec2.ondataavailable = (e) => parts.push(e.data);
      rec2.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); rec2 = null;
        if (cancelled || !parts.length) { ov.hidden = true; return toast('Voice note cancelled.'); }
        say('Writing it down…');
        try {
          const blob = new Blob(parts, { type: parts[0]?.type || 'audio/webm' });
          const r = await fetch(cfg.api + '/api/voice', { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': blob.type.split(';')[0] }, body: blob });
          const j = await r.json(); if (!r.ok) throw new Error(j.error);
          if (!String(j.text || '').trim()) throw new Error('nothing was heard');
          ov.hidden = true; await capture(j.text);
        } catch (x) { ov.hidden = true; toast('Could not save the voice note: ' + x.message); }
      };
      rec2.start();
    } catch { holding = false; ov.hidden = true; toast('Microphone permission is needed.'); }
  }
  function finish() { holding = false; if (rec2 && rec2.state !== 'inactive') rec2.stop(); else ov.hidden = true; }
  const end = (e) => { clearTimeout(timer); if (!holding) return; fab.dataset.held = '1'; if (e.type === 'pointercancel') cancelled = true; finish(); };
  fab.addEventListener('pointerup', end); fab.addEventListener('pointercancel', end);
  fab.addEventListener('pointermove', (e) => { if (holding) { const c = y0 - e.clientY > 70; if (c !== cancelled) { cancelled = c; ov.classList.toggle('cancel', c); say(c ? 'Let go to cancel' : 'Listening… let go to save'); } } });
  fab.addEventListener('contextmenu', (e) => e.preventDefault());
  fab.addEventListener('click', (e) => { if (fab.dataset.held) { delete fab.dataset.held; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
})();

/* ---- links from notifications, home-screen shortcuts and Google's return trip ---- */
function takeIntent() {
  const p = new URLSearchParams(location.search); const o = {};
  const h = new URLSearchParams(location.hash.slice(1)); if (h.get('connect')) { o.connect = Object.fromEntries(h); history.replaceState(null, '', location.pathname + location.search); } // back from "Allow": the one-time answer leaves the address at once
  for (const k of ['do', 'item', 'blog', 'hands']) if (p.get(k)) o[k] = p.get(k);
  if (p.get('open')) o.item = p.get('open'); // from the "Ready" notification
  if (Object.keys(o).length) sessionStorage.setItem('desk.intent', JSON.stringify(o));
}
function runIntent() {
  const o = JSON.parse(sessionStorage.getItem('desk.intent') || 'null'); sessionStorage.removeItem('desk.intent');
  if (!o) {
    if (useApi() && server?.transcribe && isPhone() && items.length > 3 && !LS.get('desk.holdTip', false)) { LS.set('desk.holdTip', true); setTimeout(() => toast('Tip: hold the + button to record a voice note.'), 5000); }
    return;
  }
  if (o.connect) connect.finish(o.connect);
  if (o.hands) setTimeout(free.sheet, 350);
  if (o.item) { const i = byId(o.item); if (i) setTimeout(() => { jump(i.id); if (o.blog && i.blog) openBlog(i); }, 350); }
  if (o.do === 'note' || o.do === 'voice') { if (isPhone()) openCapture(); else $('#cap-text').focus(); if (o.do === 'voice') toast('Tap the mic, or hold + to talk.'); }
  if (o.do === 'ask') openAsk();
}

/* ================= radar: open the thread, write your reply, blog only if you want ================= */
const ago = (iso) => {
  const t = Date.parse(iso); if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 60 ? `${Math.max(1, m)}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : m < 43200 ? `${Math.round(m / 1440)}d ago` : new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
function radarCard(i, idx) {
  const r = i.enrich.radar; const replied = !!i.replied_at;
  return `<article class="card rcard ${replied ? 'is-replied' : ''}" data-id="${i.id}" style="--k:var(--k-pain); --d:${Math.min(idx, 8) * 0.04}s">
    <div class="meta"><span class="rsrc">${esc(r.where || i.source || '')}</span>${r.posted ? `<span class="src">${esc(ago(r.posted))}</span>` : ''}${r.comments != null ? `<span class="src">${r.comments} comments</span>` : ''}${replied ? '<span class="rdone">Replied</span>' : ''}${i.blog ? `<span class="rdone">${i.blog.status === 'published' ? 'Blog live' : 'Blog draft'}</span>` : ''}</div>
    <h3><a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.text || i.title)}</a></h3>
    <p class="summary">${esc(r.pain || i.summary || '')}</p>${reach.facts(r)}
    ${r.how_i_would_solve ? `<details class="more"><summary>How you could help</summary><p class="summary">${esc(r.how_i_would_solve)}</p></details>` : ''}
    <div class="bar">
      <div class="primary">
        <a class="btn small ghost" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a>
        <button class="btn small ${replied ? 'ghost' : 'do'}" data-act="reply">${replied ? 'Edit reply' : 'Reply'}</button>
        ${aiOn() && (reach.ask(i) === 'question' || i.blog) ? `<button class="btn small ghost" data-act="blog">${i.blog ? 'Your article' : 'Write the article'}</button>` : ''}
        ${server?.owner ? '<button class="btn small ghost" data-act="win">Win this one</button>' : ''}
      </div>
      <div class="secondary">
        <button hidden data-act="done"></button><button hidden data-act="snooze"></button><button hidden data-act="remind"></button>
        <span class="sp"></span>${aiOn() ? '<button class="linkish" data-act="to-lead">make a lead</button>' : ''}<button class="linkish" data-act="archive">dismiss</button><button class="linkish" data-act="delete">delete</button>
      </div>
      <button class="more-btn" data-act="more" aria-label="More">${svg('more')}</button>
    </div>
  </article>`;
}
function openReply(i) {
  const r = i.enrich?.radar || {};
  openSheet(`<h3 class="sheet-title">${esc(i.text || i.title)}</h3>
    <p class="sheet-note">${esc(r.where || '')}${r.pain ? ' · ' + esc(r.pain) : ''}</p>
    ${reach.facts(r)}<textarea id="rp-text" class="rp-text" placeholder="Write your reply">${esc(i.reply_draft ?? r.helpful_reply ?? '')}</textarea>
    ${reach.replyExtra(i)}
    ${aiOn() ? '<div class="rp-door" id="rp-door" hidden><label for="rp-to">Last line leads to</label><select id="rp-to"></select></div><button class="linkish rp-ai" id="rp-ai">Read the thread and rewrite</button>' : ''}
    <div class="row"><button class="btn ghost" id="rp-done">${i.replied_at ? 'Replied ✓' : 'Mark replied'}</button><button class="btn do" id="rp-go">Copy & open thread</button></div>`, (b) => {
    if ($('#rp-ai', b)) $('#rp-ai', b).onclick = async () => { const x = $('#rp-ai', b); x.disabled = true; x.innerHTML = '<span class="thinking">Reading the thread</span>'; try { const r = await api(`/api/items/${i.id}/reply`, { method: 'POST', body: JSON.stringify({ draft: $('#rp-text', b).value, door: $('#rp-to', b)?.value || '' }) }); $('#rp-text', b).value = r.reply; i.reply_draft = r.reply; store.put(i); x.disabled = false; x.textContent = 'Rewrite again'; toast(r.no_door ? 'It would look like an advert here, so no link was added.' : r.angle || 'Rewritten'); } catch (e) { toast(e.message); x.disabled = false; x.textContent = 'Read the thread and rewrite'; } };
    // where the answer may lead; "nowhere" is the start, because many forums remove links
    if (aiOn() && useApi()) api('/api/radar/doors').then(({ doors }) => { if (!doors.length || !$('#rp-to', b)) return; const last = LS.get('desk.door', ''); $('#rp-to', b).innerHTML = `<option value="">Nowhere, just help</option>${doors.map((d) => `<option value="${esc(d.id)}" ${d.id === last ? 'selected' : ''}>${esc(d.name)} (${esc(d.url.replace(/^https:\/\/(www\.)?/, ''))})</option>`).join('')}`; $('#rp-to', b).onchange = (e) => LS.set('desk.door', e.target.value); $('#rp-door', b).hidden = false; }).catch(() => {});
    const ta = $('#rp-text', b); let t;
    const keep =() => { i.reply_draft = ta.value; return store.put(i); };
    ta.oninput = () => { clearTimeout(t); t = setTimeout(keep, 700); }; reach.wireReply(i, b, ta);
    $('#rp-go', b).onclick = () => { // copy and open in the same tap, so phones allow both
      navigator.clipboard?.writeText(ta.value).catch(() => {});
      window.open(i.url, '_blank', 'noopener'); toast('Copied. Paste it in the thread.'); keep();
    };
    $('#rp-done', b).onclick = async () => { i.replied_at = i.replied_at || new Date().toISOString(); if (i.status === 'inbox') i.status = 'kept'; reach.sent(i, ta.value); await keep(); closeSheet(); render(); };
  });
}

/* ================= users (owner only): counts and activity, never what people saved ================= */
async function openUsers() {
  let d; try { d = await api('/api/admin/users'); } catch (x) { return toast(x.message); }
  const total = d.users.reduce((n, u) => n + u.items, 0);
  openSheet(`<h3 class="sheet-title">Users</h3>
    <div class="ustats"><div><b>${d.users.length}</b><span>accounts</span></div><div><b>${d.active_week}</b><span>active this week</span></div><div><b>${total}</b><span>items saved</span></div></div>
    <div class="ulist">${d.users.map((u) => `<button class="urow" data-u="${u.id}"><span class="u-mail">${esc(u.email)}${u.owner ? '<em>you</em>' : ''}</span><span class="u-meta">joined ${esc(ago(u.created_at))} · seen ${esc(u.last_seen ? ago(u.last_seen) : 'never')}</span><span class="u-n"><b>${u.items}</b> saved · ${u.week} this week</span></button>`).join('')}</div>`,
    (b) => $$('[data-u]', b).forEach((x) => (x.onclick = () => openUser(d.users.find((u) => String(u.id) === x.dataset.u)))));
}
async function openUser(u) {
  let a; try { a = await api(`/api/admin/users/${u.id}/activity`); } catch (x) { return toast(x.message); }
  const days = {}; for (const r of a.days) (days[r.day] ||= []).push(r);
  openSheet(`<h3 class="sheet-title">${esc(u.email)}</h3>
    <div class="ustats"><div><b>${u.items}</b><span>saved</span></div><div><b>${u.resume ? 'Yes' : 'No'}</b><span>resume</span></div><div><b>${u.push ? 'On' : 'Off'}</b><span>notifications</span></div></div>
    <p class="sheet-note">Joined ${esc(new Date(u.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }))} · last seen ${esc(u.last_seen ? ago(u.last_seen) : 'never')}</p>
    <div>${Object.keys(days).length ? Object.entries(days).map(([day, rs]) => `<div class="uday"><span>${esc(new Date(day + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }))}</span><span>${rs.map((r) => `${r.n} ${esc(r.kind || 'item')}`).join(' · ')}</span></div>`).join('') : '<p class="sheet-note">No activity in the last 60 days.</p>'}</div>
    <div class="row"><button class="btn ghost small" id="u-back">All users</button></div>`, (b) => ($('#u-back', b).onclick = openUsers));
}

/* ================= phones: compact rows, tap to open ================= */
let expandedId = null;
function rowCard(i, idx) {
  const e = i.enrich || {}; const inbox = i.status === 'inbox';
  const sub = i.next_action || i.summary || e.ai?.summary || '';
  const thumb = e.thumb && ['instagram', 'youtube'].includes(e.platform) ? `<img class="row-img" src="${esc(e.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '';
  const bits = [
    dueChip(i), i.remind_at ? `<span class="rem">${esc(when(i.remind_at))}</span>` : '',
    working(i) ? `<span class="work">${esc(STATUS[e.status] || 'reading')}</span>` : e.status === 'partial' && e.retry_at ? `<span class="src">continues ${esc(clock(e.retry_at))}</span>` : '',
    fuReady(i) ? '<span class="rflag">follow-up ready</span>' : '',
    i.review ? `<span class="src">fit ${i.review.fit_score}</span>` : '',
    i.plan?.steps?.length ? `<span class="src">plan ${(i.plan_done || []).length}/${i.plan.steps.length}</span>` : '',
    i.blog ? '<span class="src">blog</span>' : '',
    i.prep ? '<span class="rflag">prep ready</span>' : i.kit ? '<span class="rflag">application ready</span>' : '',
    i._making ? '<span class="work">making a first version</span>' : i.build ? '<span class="rflag">first version ready</span>' : '',
    i._visiting ? '<span class="work">reading the websites</span>' : i.found?.pick ? `<span class="rflag">start with ${esc(i.found.pick)}</span>` : '',
    i.studio ? `<span class="rflag">${esc(i.studio.intent === 'idea' ? 'idea: ' + i.studio.verdict : i.studio.ask)}</span>` : '',
  ].join('');
  return `<article class="card row" data-id="${i.id}" style="--k:var(--k-${i.kind}); --d:${Math.min(idx, 8) * 0.03}s">
    ${thumb}
    <div class="row-main"><div class="row-t">${esc(i.title)}</div>${sub ? `<div class="row-s">${esc(sub)}</div>` : ''}<div class="row-m"><span class="row-k">${esc(i.kind)}</span>${bits}</div></div>
    <button class="row-do ${inbox ? 'keep' : ''}" data-act="${inbox ? 'accept' : 'done'}" aria-label="${inbox ? 'Keep' : 'Done'}">${inbox ? 'Keep' : ''}</button>
    <div class="secondary" hidden><button data-act="done"></button><button data-act="archive"></button></div>
  </article>`;
}
$('#view').addEventListener('click', (e) => {
  const row = e.target.closest('.card.row'); if (!row || e.target.closest('[data-act], a, button, input, select, summary')) return;
  expandedId = row.dataset.id; render();
  requestAnimationFrame(() => $(`.card[data-id="${CSS.escape(expandedId)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
});

/* ================= studio: say what you want to do with anything you saved ================= */
let capIntent = null;
const INTENT_CHIPS = [['build', 'Build it'], ['learn', 'Learn it'], ['use', 'Use it'], ['post', 'Post about it']];
function studioBlock(i) {
  if (!aiOn() || isJob(i) || i.kind === 'pain' || i.kind === 'decision') return '';
  const st = i.studio;
  if (st?.intent === 'idea') return ideaBlock(i, st);
  if (st) return `<section class="agent-block studio"><header><span class="plabel">${esc(st.ask)}</span><span class="pgoal">${esc(st.title)}</span></header>
    <pre class="sout">${esc(st.output)}</pre>${st.steps?.length ? `<ol class="ssteps">${st.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
    <div class="pacts"><button class="pact" data-act="scopy">Copy</button><button class="pact" data-act="sredo">Something else</button></div></section>`;
  if (i._busy) return `<section class="agent-block studio"><span class="thinking">Working on it</span></section>`;
  if (i.kind === 'idea') return `<section class="intent-row"><button class="pact" data-act="idea">Is it a good idea? Check who else does it</button></section>`;
  return `<section class="intent-row">${INTENT_CHIPS.filter(([k]) => k !== 'use' || !i.found).map(([k, l]) => `<button class="pact" data-act="intent" data-int="${k}">${l}</button>`).join('')}
    <input class="int-own" data-act="intent-own" placeholder="Or say what you want…" enterkeyhint="go"></section>`;
}
function ideaBlock(i, st) {
  const v = { go: 'Go', 'test first': 'Test first', rethink: 'Rethink' }[st.verdict] || st.verdict;
  return `<section class="agent-block studio idea"><header><span class="plabel">Idea</span><span class="iv iv-${esc(String(st.verdict).replace(/\s/g, '-'))}">${esc(v)}</span></header>
    <p class="sp1">${esc(st.verdict_reason)}</p>
    <div class="ig"><div><b>Problem</b><p>${esc(st.problem)}</p></div><div><b>For</b><p>${esc(st.who)}</p></div></div>
    <b class="ih">First version</b><ul class="ssteps">${(st.mvp || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <b class="ih">This week</b><ol class="ssteps">${(st.first_steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    ${st.similar?.length ? `<b class="ih">Already out there</b><ul class="ssim">${st.similar.map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.name)}</a> <span>${esc(x.note)}</span></li>`).join('')}</ul>` : ''}
    <p class="ipitch">“${esc(st.pitch)}”</p>
    <div class="pacts"><button class="pact" data-act="scopy-pitch">Copy pitch</button><button class="pact strong" data-act="idea-people">Find people who need it</button></div></section>`;
}
async function studioRun(i, path, body, done) {
  i._busy = true; refreshCard(i.id);
  try { const r = await api(`/api/items/${i.id}/${path}`, { method: 'POST', body: JSON.stringify(body || {}) }); done(r); }
  catch (x) { toast(x.message); } finally { i._busy = false; refreshCard(i.id); }
}
$('#view').addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]'); const c = el?.closest('.card'); if (!c) return;
  const i = byId(c.dataset.id); if (!i) return; const a = el.dataset.act;
  if (a === 'intent' && el.dataset.int === 'build') return rooms.make(i);
  if (a === 'intent') return studioRun(i, 'intent', { intent: el.dataset.int }, (r) => (i.studio = r));
  if (a === 'idea') return studioRun(i, 'idea', {}, (r) => (i.studio = r));
  if (a === 'idea-people') { el.disabled = true; el.innerHTML = '<span class="thinking">Looking</span>'; try { const r = await api(`/api/items/${i.id}/idea-people`, { method: 'POST' }); items = await store.list(); toast(r.added ? `${r.added} people with this problem: see Radar` : 'Nobody found this time. Try again later.'); render(); } catch (x) { toast(x.message); } return; }
  if (a === 'scopy') return copy(i.studio.output, 'Copied');
  if (a === 'scopy-pitch') return copy(i.studio.pitch, 'Pitch copied');
  if (a === 'sredo') { i.studio = null; return refreshCard(i.id); }
});
$('#view').addEventListener('keydown', (e) => {
  if (e.target.dataset?.act !== 'intent-own' || e.key !== 'Enter') return;
  e.preventDefault(); const v = e.target.value.trim(); if (!v) return;
  const i = byId(e.target.closest('.card')?.dataset.id); if (i) studioRun(i, 'intent', { intent: v }, (r) => (i.studio = r));
});
$$('#cap-intents [data-int]').forEach((b) => (b.onclick = () => {
  capIntent = capIntent === b.dataset.int ? null : b.dataset.int;
  $$('#cap-intents [data-int]').forEach((x) => x.classList.toggle('on', x.dataset.int === capIntent));
}));

/* ================= radar: set up for what you (or your company) solve ================= */
let radarProfile = null;
async function openRadarSetup() {
  let d; try { d = await api('/api/radar/profile'); } catch (x) { return toast(x.message); }
  const p = d.profile || {}; const chosen = new Set(p.categories || []);
  openSheet(`<h3 class="sheet-title">Your radar</h3>
    <div class="rs-site"><input id="rs-web" placeholder="your website (optional)" value="${esc(p.website || '')}" inputmode="url"><button class="btn small" id="rs-read">Read it</button></div>
    <label class="rs-l">What you offer</label><textarea id="rs-off" rows="2" placeholder="e.g. We automate WhatsApp orders for small shops">${esc(p.offering || '')}</textarea>
    <label class="rs-l">Problems you solve</label><div class="chips rs-cats">${d.categories.map((c) => `<button type="button" class="chip ${chosen.has(c) ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <label class="rs-l">Words people use (one per line)</label><textarea id="rs-ph" rows="4">${esc((p.phrases || []).join('\n'))}</textarea>
    <label class="rs-l">Subreddits</label><input id="rs-sub" value="${esc((p.subreddits || []).join(', '))}" placeholder="smallbusiness, ecommerce">
    <div class="row"><button class="btn ghost small" id="rs-clear">Use my resume instead</button><button class="btn do" id="rs-save">Save</button></div>`, (b) => {
    $$('[data-cat]', b).forEach((x) => (x.onclick = () => { x.classList.toggle('on'); }));
    $('#rs-read', b).onclick = async () => {
      const w = $('#rs-web', b).value.trim(); if (!w) return $('#rs-web', b).focus();
      const btn = $('#rs-read', b); btn.disabled = true; btn.innerHTML = '<span class="thinking">Reading</span>';
      try {
        const s = await api('/api/radar/profile/from-site', { method: 'POST', body: JSON.stringify({ website: w }) });
        $('#rs-web', b).value = s.website; $('#rs-off', b).value = s.offering; $('#rs-ph', b).value = s.phrases.join('\n'); $('#rs-sub', b).value = s.subreddits.join(', ');
        $$('[data-cat]', b).forEach((x) => x.classList.toggle('on', s.categories.includes(x.dataset.cat))); b.dataset.name = s.name; b.dataset.aud = s.audience;
      } catch (x) { toast(x.message); } finally { btn.disabled = false; btn.textContent = 'Read it'; }
    };
    $('#rs-save', b).onclick = async () => {
      const body = { website: $('#rs-web', b).value.trim(), name: b.dataset.name || p.name || '', audience: b.dataset.aud || p.audience || '', offering: $('#rs-off', b).value.trim(),
        categories: $$('[data-cat].on', b).map((x) => x.dataset.cat), phrases: $('#rs-ph', b).value.split('\n').map((x) => x.trim()).filter(Boolean), subreddits: $('#rs-sub', b).value.split(',').map((x) => x.trim()).filter(Boolean) };
      if (!body.offering) return $('#rs-off', b).focus();
      try { radarProfile = (await api('/api/radar/profile', { method: 'PUT', body: JSON.stringify(body) })).profile; closeSheet(); render(); toast('Saved. Press Scan now.'); } catch (x) { toast(x.message); }
    };
    $('#rs-clear', b).onclick = async () => { await api('/api/radar/profile', { method: 'PUT', body: '{}' }); radarProfile = null; closeSheet(); render(); };
  });
}

/* ================= outreach: people a product helps; a real conversation first, the product only after they reply =================
   Orbit writes, the owner sends: comments and DMs are copied and opened, never posted by Orbit. Email goes out only on Send. */
let outProfile = null, outStats = null, outFilter = 'open';
const OUT_STAGES = [['open', 'Open'], ['found', 'Found'], ['contacted', 'Contacted'], ['replied', 'Replied'], ['recommended', 'Recommended'], ['won', 'Won'], ['closed', 'Closed']];
const OUT_LABEL = { found: 'Found', contacted: 'Contacted', replied: 'Replied', recommended: 'Recommended', won: 'Won', closed: 'Closed' };
const OUT_ORDER = { replied: 0, found: 1, contacted: 2, recommended: 3, won: 4, closed: 5 };
const CH_LABEL = { linkedin: 'LinkedIn', x: 'X', reddit: 'Reddit', hn: 'Hacker News', github: 'GitHub', bluesky: 'Bluesky', web: 'Web' };
const outOpen = (i) => !['won', 'closed'].includes(i.outreach.stage);
function outreachList(list) {
  const keep = outFilter === 'open' ? outOpen : (i) => i.outreach.stage === outFilter;
  return list.filter(keep).sort((a, b) => (OUT_ORDER[a.outreach.stage] ?? 9) - (OUT_ORDER[b.outreach.stage] ?? 9) || (b.outreach.fit || 0) - (a.outreach.fit || 0) || String(b.created_at).localeCompare(String(a.created_at)));
}
/* from the first look to a customer */
const pipe = (s) => { const b = s.by_stage || {}, xs = [['Found', s.total], ['Written to', ['contacted', 'replied', 'recommended', 'won'].reduce((n, x) => n + (b[x] || 0), 0)], ['Answered', ['replied', 'recommended', 'won'].reduce((n, x) => n + (b[x] || 0), 0)], ['Offer sent', (b.recommended || 0) + (b.won || 0)], ['Won', b.won || 0]]; return `<ol class="pipe" aria-label="From found to won">${xs.map(([l, n], i) => `<li style="--n:${i}"><b>${n}</b><span>${l}</span></li>`).join('')}</ol>`; };
function outreachHead() {
  if (!useApi()) return '<div class="radar-head"><p>Outreach needs your Orbit server.</p></div>';
  const all = items.filter(FILTERS.outreach);
  const count = (k) => (k === 'open' ? all.filter(outOpen) : all.filter((i) => i.outreach.stage === k)).length;
  return `<div class="radar-head"><button class="rfor" id="o-setup">${outProfile?.offering ? 'For: ' + esc(outProfile.name || outProfile.offering.slice(0, 40)) : 'Set up for a product'} ›</button>
    ${aiOn() ? '<button class="btn accent" id="o-find">Find people</button>' : ''}<button class="btn ghost" id="o-add">Add a post</button>
    ${outStats?.profile ? `<span class="o-sent">${outStats.sent_today}/${outStats.cap} emails today</span>` : ''}</div>
    ${outStats?.profile ? pipe(outStats) : ''}
    <div class="chips">${OUT_STAGES.map(([k, l]) => `<button class="chip ${k === outFilter ? 'on' : ''}" data-ostage="${k}">${l} <b>${count(k) || ''}</b></button>`).join('')}</div>`;
}
const refreshOutStats = (rerender = false) => api('/api/outreach/stats').then((s) => { const first = !outStats; outStats = s; if ((first || rerender) && viewKey() === 'outreach') render(); }).catch(() => {});
function wireOutreach() {
  $$('[data-ostage]').forEach((b) => (b.onclick = () => { outFilter = b.dataset.ostage; render(); }));
  if ($('#o-setup')) $('#o-setup').onclick = openOutreachSetup;
  if ($('#o-add')) $('#o-add').onclick = openOutreachAdd;
  if ($('#o-find')) $('#o-find').onclick = async () => {
    if (!outProfile?.offering) return openOutreachSetup();
    const b = $('#o-find'); b.disabled = true; b.innerHTML = '<span class="thinking">Searching</span>';
    try {
      const r = await api('/api/outreach/find', { method: 'POST' });
      items = await store.list(); outFilter = 'open'; render(); refreshOutStats(true);
      toast(r.added ? `Found ${r.added} ${r.added > 1 ? 'people' : 'person'} with this problem (read ${r.checked}).` : 'No new people this round.' + (r.errors?.length ? ' ' + r.errors[0] : ''));
    } catch (e) { toast(e.message); } finally { const s = $('#o-find'); if (s) { s.disabled = false; s.textContent = 'Find people'; } }
  };
  if (!useApi()) return;
  if (outProfile === null) api('/api/outreach/profile').then((d) => { outProfile = d.profile || false; if (viewKey() === 'outreach') render(); }).catch(() => {});
  if (!outStats) refreshOutStats();
}
function outreachCard(i, idx) {
  const o = i.outreach; const p = o.person || {}; const who = p.name || p.handle || 'Someone'; const fit = Math.min(3, Math.max(1, o.fit || 1));
  const btn = (act, label, cls = 'ghost') => `<button class="btn small ${cls}" data-act="${act}">${label}</button>`;
  const fuReady = Object.keys(o.drafts || {}).some((k) => k.startsWith('followup:')) && !o.followup_sent_at;
  const main = {
    found: btn('out-start', 'Start the conversation', 'do'),
    contacted: btn('out-replied', 'They replied', 'do') + (fuReady ? btn('out-fu', 'Follow-up ready') : ''),
    replied: btn('out-rec', 'Answer and recommend', 'do'),
    recommended: btn('out-won', 'Won', 'do') + btn('out-replied', 'They replied again'),
    won: btn('out-reopen', 'Reopen'), closed: o.opted_out ? '' : btn('out-reopen', 'Reopen'),
  }[o.stage] || '';
  return `<article class="card rcard ocard" data-id="${i.id}" style="--k:var(--k-outreach); --d:${Math.min(idx, 8) * 0.04}s">
    <div class="meta"><span class="rsrc o-ch">${esc(CH_LABEL[o.channel] || o.where || 'Web')}</span><span class="o-who">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(who)}</a>` : esc(who)}</span>${p.handle && p.name ? `<span class="src">${esc(p.handle)}</span>` : ''}<span class="o-fit" title="Fit ${fit} of 3" aria-label="Fit ${fit} of 3">${'●'.repeat(fit)}${'○'.repeat(3 - fit)}</span><span class="o-stage o-${esc(o.stage)}">${OUT_LABEL[o.stage] || esc(o.stage)}</span>${p.email ? '<span class="src">has email</span>' : ''}</div>
    <h3><a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(o.pain || i.title)}</a></h3>
    ${o.post_text ? `<p class="summary o-post">“${esc(o.post_text.slice(0, 260))}${o.post_text.length > 260 ? '…' : ''}”</p>` : ''}
    ${o.why ? `<details class="more"><summary>Why it fits</summary><p class="summary">${esc(o.why)}</p></details>` : ''}
    ${o.their_reply ? `<blockquote class="o-reply"><b>They said:</b> ${esc(o.their_reply.slice(0, 400))}</blockquote>` : ''}
    ${o.opted_out ? '<p class="pwarn">Asked not to be contacted. Orbit will not write to them again.</p>' : ''}
    <div class="bar">
      <div class="primary"><a class="btn small ghost" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">Post ↗</a>${main}</div>
      <div class="secondary"><span class="sp"></span>${outOpen(i) ? '<button class="linkish" data-act="out-no">not interested</button>' : ''}<button class="linkish" data-act="archive">dismiss</button><button class="linkish" data-act="delete">delete</button></div>
    </div>
  </article>`;
}
/* a sync can replace the items list while a sheet is open: update the copy on screen too */
function setOut(i, o) { i.outreach = o; const cur = byId(i.id); if (cur && cur !== i) cur.outreach = o; }
async function outLog(i, body, msg) {
  try { setOut(i, await api(`/api/items/${i.id}/outreach/log`, { method: 'POST', body: JSON.stringify(body) })); render(); if (msg) toast(msg); return true; }
  catch (e) { toast(e.message); return false; }
}
async function outreachAct(act, i, el) {
  if (act === 'to-lead') {
    el.disabled = true;
    try {
      if (!outProfile) outProfile = (await api('/api/outreach/profile')).profile || false;
      if (!outProfile?.offering) { toast('Set up product mode first.'); radarMode = 'product'; select('radar'); return openOutreachSetup(); }
      const r = await api(`/api/items/${i.id}/outreach`, { method: 'POST' });
      if (!r.existing) items.unshift(r.item);
      render(); toast(r.existing ? 'Already a lead in Outreach.' : 'Added to Outreach.');
    } catch (e) { toast(e.message); } finally { el.disabled = false; }
    return;
  }
  if (act === 'out-start') return openMessage(i, 'open');
  if (act === 'out-rec') return openMessage(i, 'recommend');
  if (act === 'out-fu') return openMessage(i, 'followup');
  if (act === 'out-replied') return openTheyReplied(i);
  const ev = { 'out-won': 'won', 'out-no': 'not_interested', 'out-reopen': 'reopen' }[act]; if (!ev) return;
  if (ev === 'not_interested' && !confirm('Mark as not interested? Orbit will never write to this person again.')) return;
  await outLog(i, { event: ev }, { won: 'Marked as won.', not_interested: 'Closed. They are on the do-not-contact list.', reopen: 'Reopened.' }[ev]);
}
function openTheyReplied(i) {
  const o = i.outreach;
  openSheet(`<h3 class="sheet-title">What did ${esc(o.person?.first_name || o.person?.name || 'they')} say?</h3>
    <p class="sheet-note">Paste their reply. Orbit then writes an answer that recommends ${esc(outProfile?.name || 'the product')}, with a line saying you work on it.</p>
    <textarea id="or-text" class="rp-text" placeholder="Their reply"></textarea>
    <div class="row"><button class="btn do" id="or-go">Save and write the answer</button></div>`, (b) => {
    $('#or-go', b).onclick = async () => {
      const text = $('#or-text', b).value.trim(); if (!text) return $('#or-text', b).focus();
      if (!(await outLog(i, { event: 'replied', text }))) return;
      closeSheet();
      if (i.outreach.stage === 'closed') return toast('They asked not to be contacted. Closed, and Orbit will not write to them again.');
      setTimeout(() => openMessage(i, 'recommend'), 260);
    };
  });
}
function openMessage(i, step) {
  const o = i.outreach; const p = o.person || {};
  let ch = step !== 'open' && o.contact_channel ? o.contact_channel : p.email ? 'email' : 'dm';
  if (step === 'recommend' && o.email?.thread_id) ch = 'email';
  const title = { open: 'Start the conversation', recommend: 'Answer and recommend', followup: 'One short follow-up' }[step];
  const note = { open: 'No product, no link. Help with their problem and ask one real question.', recommend: `Answers what they said, then suggests ${esc(outProfile?.name || 'the product')} and says you work on it.`, followup: 'One nudge with one more useful idea. Only once.' }[step];
  openSheet(`<h3 class="sheet-title">${title}</h3><p class="sheet-note">${esc(o.pain || i.title || '')}</p><p class="sheet-note">${note}</p>
    ${step === 'recommend' ? `<label class="rs-l" for="om-reply">They said</label><textarea id="om-reply" class="o-in" rows="3">${esc(o.their_reply || '')}</textarea>` : ''}
    <div class="chips om-ch" role="group" aria-label="Where to send it">${[['comment', 'Comment'], ['dm', 'DM'], ['email', 'Email']].map(([k, l]) => `<button type="button" class="chip" data-ch="${k}">${l}</button>`).join('')}</div>
    <div id="om-mail" hidden><label class="rs-l" for="om-to">To</label><input id="om-to" class="o-in" value="${esc(p.email || '')}" placeholder="their email" inputmode="email"><label class="rs-l" for="om-subj">Subject</label><input id="om-subj" class="o-in"></div>
    <textarea id="om-text" class="rp-text o-msg" placeholder="Press Write it, or type your own" aria-label="Message"></textarea>
    <p class="pwarn" id="om-warn" hidden></p>
    <button class="linkish rp-ai" id="om-ai"></button>
    <div class="row" id="om-acts"></div>`, (b) => {
    const draftOf = (c) => o.drafts?.[`${step}:${c}`];
    const text = () => $('#om-text', b).value.trim();
    const gmail = () => outStats?.gmail ?? !!server?.gmail;
    const mail = async (mode) => {
      const to = $('#om-to', b).value.trim(); const subject = $('#om-subj', b).value.trim();
      if (!to) return $('#om-to', b).focus(); if (!text()) return $('#om-text', b).focus();
      if (mode === 'send' && !confirm(`Send this email to ${to} now?`)) return;
      const btn = $(mode === 'send' ? '#om-send' : '#om-draft', b); btn.disabled = true;
      try {
        if (to.toLowerCase() !== String(i.outreach.person?.email || '').toLowerCase()) setOut(i, await api(`/api/items/${i.id}/outreach/person`, { method: 'POST', body: JSON.stringify({ email: to }) }));
        const r = await api(`/api/items/${i.id}/outreach/email`, { method: 'POST', body: JSON.stringify({ step, mode, to, subject, body: text() }) });
        setOut(i, r.outreach); closeSheet(); render(); refreshOutStats(true);
        toast(mode === 'send' ? `Sent to ${to}. ${r.sent_today}/${r.cap} today.` : 'Saved in your Gmail drafts. After you send it there, press I sent it.');
      } catch (e) { toast(e.message); btn.disabled = false; }
    };
    const fill = () => {
      $$('[data-ch]', b).forEach((x) => { x.classList.toggle('on', x.dataset.ch === ch); x.setAttribute('aria-pressed', String(x.dataset.ch === ch)); });
      const d = draftOf(ch);
      $('#om-text', b).value = d?.message || '';
      $('#om-subj', b).value = d?.subject || (step !== 'open' && o.email?.subject ? 'Re: ' + o.email.subject.replace(/^re:\s*/i, '') : '');
      $('#om-mail', b).hidden = ch !== 'email';
      const w = d?.warnings || []; $('#om-warn', b).hidden = !w.length; $('#om-warn', b).textContent = w.join(' ');
      $('#om-ai', b).hidden = !aiOn(); $('#om-ai', b).textContent = d ? 'Rewrite' : 'Write it';
      const canSend = !!outStats?.can_send;
      $('#om-acts', b).innerHTML = ch === 'email'
        ? `${outStats?.can_draft ? '<button class="btn ghost" id="om-draft">Save to Gmail drafts</button>' : ''}<button class="btn ghost" id="om-sent">I sent it</button><button class="btn do" id="om-send" ${canSend ? '' : 'disabled'}>Send</button>
           <p class="sheet-note o-why">${!gmail() ? 'Connect Gmail first (More → Your accounts).' : canSend ? `Sent from your Gmail. ${outStats.sent_today}/${outStats.cap} cold emails today.` : 'To send from here, connect Gmail again once (More → Your accounts).'}</p>`
        : `<button class="btn ghost" id="om-sent">I sent it</button><button class="btn do" id="om-go">Copy & open ${ch === 'comment' ? 'the post' : 'their profile'}</button>`;
      const go = $('#om-go', b); if (go) go.onclick = () => { if (!text()) return $('#om-text', b).focus(); navigator.clipboard?.writeText(text()).catch(() => {}); window.open(ch === 'comment' ? i.url : p.url || i.url, '_blank', 'noopener'); toast('Copied. Paste it, send it, then press I sent it.'); };
      $('#om-sent', b).onclick = async () => { if (!text()) return $('#om-text', b).focus(); if (await outLog(i, { event: 'sent', step, channel: ch, text: text() }, step === 'recommend' ? 'Logged. Now it is their move.' : 'Logged as sent.')) closeSheet(); };
      if ($('#om-draft', b)) $('#om-draft', b).onclick = () => mail('draft');
      if ($('#om-send', b)) $('#om-send', b).onclick = () => mail('send');
    };
    $('#om-ai', b).onclick = async () => {
      const x = $('#om-ai', b); const body = { step, channel: ch };
      if (step === 'recommend') { body.their_reply = $('#om-reply', b).value.trim(); if (!body.their_reply) return $('#om-reply', b).focus(); }
      x.disabled = true; x.innerHTML = '<span class="thinking">Reading their post</span>';
      try { const d = await api(`/api/items/${i.id}/outreach/draft`, { method: 'POST', body: JSON.stringify(body) }); o.drafts = { ...(o.drafts || {}), [`${step}:${ch}`]: d }; if (body.their_reply) o.their_reply = body.their_reply; setOut(i, o); fill(); }
      catch (e) { toast(e.message); x.textContent = draftOf(ch) ? 'Rewrite' : 'Write it'; } finally { x.disabled = false; }
    };
    $$('[data-ch]', b).forEach((x) => (x.onclick = () => { ch = x.dataset.ch; fill(); }));
    fill();
    if (!draftOf(ch) && aiOn() && (step !== 'recommend' || o.their_reply)) $('#om-ai', b).click();
  });
}
function openOutreachAdd() {
  if (!outProfile?.offering) return openOutreachSetup();
  openSheet(`<h3 class="sheet-title">Add a post</h3>
    <label class="rs-l" for="oa-url">Link</label><input id="oa-url" class="o-in" placeholder="https://www.linkedin.com/posts/…" inputmode="url">
    <label class="rs-l" for="oa-name">Their name (optional)</label><input id="oa-name" class="o-in">
    <label class="rs-l" for="oa-mail">Their email, if you have it (optional)</label><input id="oa-mail" class="o-in" inputmode="email">
    <div class="row"><button class="btn do" id="oa-go">Add</button></div>`, (b) => {
    $('#oa-go', b).onclick = async () => {
      const url = $('#oa-url', b).value.trim(); if (!url) return $('#oa-url', b).focus();
      const x = $('#oa-go', b); x.disabled = true; x.innerHTML = '<span class="thinking">Reading</span>';
      try {
        const r = await api('/api/outreach/add', { method: 'POST', body: JSON.stringify({ url, name: $('#oa-name', b).value.trim(), email: $('#oa-mail', b).value.trim() }) });
        if (!r.existing) items.unshift(r.item); closeSheet(); outFilter = 'open'; render(); refreshOutStats(true);
        toast(r.existing ? 'Already in Outreach.' : 'Added. Press Start the conversation.');
      } catch (e) { toast(e.message); x.disabled = false; x.textContent = 'Add'; }
    };
  });
}
async function openOutreachSetup() {
  let d; try { d = await api('/api/outreach/profile'); } catch (x) { return toast(x.message); }
  const p = d.profile || {}; const df = d.defaults || {};
  const f = (id, label, v, ph = '', rows = 0, mode = '') => `<label class="rs-l" for="${id}">${label}</label>${rows ? `<textarea id="${id}" class="o-in" rows="${rows}" placeholder="${esc(ph)}">${esc(v ?? '')}</textarea>` : `<input id="${id}" class="o-in" value="${esc(v ?? '')}" placeholder="${esc(ph)}"${mode ? ` inputmode="${mode}"` : ''}>`}`;
  openSheet(`<h3 class="sheet-title">Outreach</h3>
    <div class="rs-site"><input id="os-web" placeholder="product website" value="${esc(p.website || '')}" inputmode="url" aria-label="Product website"><button class="btn small" id="os-read">Read it</button></div>
    ${f('os-name', 'Product name', p.name, 'e.g. Acme SMS')}
    ${f('os-off', 'What it solves', p.offering, 'e.g. OTP and WhatsApp messages that reach users', 2)}
    ${f('os-aud', 'Who has the problem', p.audience, 'e.g. product teams at apps that send OTPs')}
    ${f('os-ph', 'Words people use when they have it (one per line)', (p.phrases || []).join('\n'), 'e.g. OTP not delivered', 4)}
    ${f('os-sn', 'Your name', p.sender_name)}
    ${f('os-sr', 'Your role', p.sender_role, 'e.g. product team at Acme SMS')}
    ${f('os-dis', 'Disclosure, added to every recommendation', p.disclosure, 'Full disclosure: I work on Acme SMS.')}
    ${f('os-sig', 'Email signature', p.signature, '', 3)}
    ${f('os-opt', 'Opt-out line for cold emails', p.opt_out ?? df.opt_out)}
    ${f('os-cap', 'Most cold emails per day (1 to 50)', p.daily_cap ?? df.daily_cap ?? 20, '', 0, 'numeric')}
    <div class="row"><button class="btn do" id="os-save">Save</button></div>`, (b) => {
    $('#os-read', b).onclick = async () => {
      const w = $('#os-web', b).value.trim(); if (!w) return $('#os-web', b).focus();
      const btn = $('#os-read', b); btn.disabled = true; btn.innerHTML = '<span class="thinking">Reading</span>';
      try {
        const s = await api('/api/outreach/profile/from-site', { method: 'POST', body: JSON.stringify({ website: w }) });
        $('#os-web', b).value = s.website; $('#os-name', b).value = s.name; $('#os-off', b).value = s.offering; $('#os-aud', b).value = s.audience; $('#os-ph', b).value = s.phrases.join('\n');
        if (!$('#os-dis', b).value.trim()) $('#os-dis', b).value = s.disclosure;
      } catch (x) { toast(x.message); } finally { btn.disabled = false; btn.textContent = 'Read it'; }
    };
    $('#os-save', b).onclick = async () => {
      const v = (id) => $('#' + id, b).value.trim();
      const body = { website: v('os-web'), name: v('os-name'), offering: v('os-off'), audience: v('os-aud'), phrases: v('os-ph').split('\n').map((x) => x.trim()).filter(Boolean), sender_name: v('os-sn'), sender_role: v('os-sr'), disclosure: v('os-dis'), signature: v('os-sig'), opt_out: v('os-opt'), daily_cap: v('os-cap') };
      if (!body.offering) return $('#os-off', b).focus();
      try { outProfile = (await api('/api/outreach/profile', { method: 'PUT', body: JSON.stringify(body) })).profile; outStats = null; closeSheet(); radarMode = 'product'; if (current !== 'radar') select('radar'); else render(); toast('Saved. Press Find people.'); }
      catch (x) { toast(x.message); }
    };
  });
}

/* ================= my page: a public portfolio at <handle>.aicoworkerr.si, built from the resume ================= */
async function openMyPage() {
  if (!useApi()) return toast('Your page needs your Orbit server.');
  let d; try { d = await api('/api/page'); } catch (x) { return toast(x.message); }
  const pg = d.page; const apiBase = cfg.api || location.origin;
  const link = (h) => (d.live ? `https://${h}.${d.domain}` : `${apiBase}/p/${h}`);
  const tick = (id, label, on, note = '') => `<label class="pg-tick"><input type="checkbox" id="${id}"${on ? ' checked' : ''}><span>${label}${note ? `<small>${note}</small>` : ''}</span></label>`;
  const pay = d.pay || { paid: true };
  const workRows = (w = {}) => `<div class="pg-w"><input class="o-in" data-w="title" value="${esc(w.title || '')}" placeholder="Title, e.g. Shop app" maxlength="80" aria-label="Work title"><input class="o-in" data-w="url" value="${esc(w.url || '')}" placeholder="Link (optional)" aria-label="Work link"><input class="o-in" data-w="text" value="${esc(w.text || '')}" placeholder="One line about it" maxlength="240" aria-label="One line about it"><input class="o-in" data-w="image" value="${esc(w.image || '')}" placeholder="Picture link, https (optional)" aria-label="Picture link"></div>`;
  openSheet(`<h3 class="sheet-title">My page</h3>
    <p class="sheet-note">A portfolio page made from your resume, at your own address. Phone numbers never show, and your email only if you say so.${pay.paid ? '' : ` Putting it live is paid for once; you see the amount before you pay.`}</p>
    ${pg.published ? `<p class="pg-stat">${d.views_30d || 0} visit${d.views_30d === 1 ? '' : 's'} in the last 30 days</p>` : ''}
    ${d.resume ? '' : '<p class="sheet-note o-why">Add your resume first (Resume → Import). The page is built from it.</p>'}
    <label class="rs-l" for="pg-h">Your address</label>
    <div class="pg-addr"><input id="pg-h" class="o-in" value="${esc(pg.handle)}" placeholder="yourname" autocapitalize="none" autocomplete="off" spellcheck="false" maxlength="30"><span>.${esc(d.domain)}</span></div>
    <label class="rs-l" for="pg-bio">About you (leave empty to use your resume summary)</label>
    <textarea id="pg-bio" class="o-in" rows="3" maxlength="600">${esc(pg.bio)}</textarea>
    <label class="rs-l" for="pg-links">More links, one per line (your resume links are added already)</label>
    <textarea id="pg-links" class="o-in" rows="2" placeholder="https://dribbble.com/you">${esc(pg.links.join('\n'))}</textarea>
    <label class="rs-l" for="pg-photo">Your photo (a picture link starting with https; optional)</label>
    <input id="pg-photo" class="o-in" value="${esc(pg.photo || '')}" placeholder="https://…/me.jpg">
    <p class="rs-l">Selected work (up to 6; shown above your experience)</p>
    <div id="pg-work">${(pg.work?.length ? pg.work : [{}]).map(workRows).join('')}</div>
    <button class="btn ghost small" id="pg-add-w" type="button">Add another</button>
    ${tick('pg-open', 'Open to work', pg.open_to_work, 'Shows a badge and the roles you set in Jobs → What I want.')}
    ${tick('pg-show', 'Show my email', pg.show_email)}
    <input id="pg-mail" class="o-in" type="email" value="${esc(pg.email)}" placeholder="email people can write to" aria-label="Email to show"${pg.show_email ? '' : ' hidden'}>
    ${tick('pg-ink', 'Dark page', pg.theme === 'ink')}
    ${tick('pg-pub', 'Published', pg.published, pay.paid ? 'Anyone with the address can see it.' : 'Use the button below to put it live.')}
    <p class="sheet-note" id="pg-at">${pg.handle && pg.published ? `Live at <a href="${esc(link(pg.handle))}" target="_blank" rel="noopener">${esc(pg.handle)}.${esc(d.domain)}</a>` : ''}</p>
    <div class="row"><button class="btn ${pay.paid ? 'do' : 'ghost'}" id="pg-save">Save</button>${pay.paid ? '' : `<button class="btn do" id="pg-buy">Put it live</button>`}</div>`, (b) => {
    $('#pg-h', b).oninput = (e) => { e.target.value = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); };
    $('#pg-show', b).onchange = (e) => { $('#pg-mail', b).hidden = !e.target.checked; if (e.target.checked) $('#pg-mail', b).focus(); };
    $('#pg-add-w', b).onclick = () => { if ($$('.pg-w', b).length >= 6) return toast('Six is the most a page shows.'); $('#pg-work', b).insertAdjacentHTML('beforeend', workRows()); $$('.pg-w', b).at(-1).querySelector('input').focus(); };
    const bodyOf = (publish) => ({ handle: $('#pg-h', b).value.trim(), bio: $('#pg-bio', b).value.trim(), links: $('#pg-links', b).value.split('\n').map((x) => x.trim()).filter(Boolean),
      photo: $('#pg-photo', b).value.trim(), work: $$('.pg-w', b).map((row) => Object.fromEntries($$('[data-w]', row).map((x) => [x.dataset.w, x.value.trim()]))).filter((w) => w.title),
      open_to_work: $('#pg-open', b).checked, show_email: $('#pg-show', b).checked, email: $('#pg-mail', b).value.trim(), theme: $('#pg-ink', b).checked ? 'ink' : 'paper', published: publish ?? $('#pg-pub', b).checked });
    const shown = (r) => {
      $('#pg-at', b).innerHTML = r.page.published ? `Live at <a href="${esc(link(r.page.handle))}" target="_blank" rel="noopener">${esc(r.page.handle)}.${esc(d.domain)}</a>` : 'Saved. Not published, so nobody can see it.';
      $('#pg-pub', b).checked = r.page.published;
    };
    const save = async (publish) => {
      const body = bodyOf(publish);
      if (!body.handle) { $('#pg-h', b).focus(); return null; }
      const r = await api('/api/page', { method: 'PUT', body: JSON.stringify(body) }); d.live = r.live; shown(r); return r;
    };
    $('#pg-save', b).onclick = async () => {
      const x = $('#pg-save', b); x.disabled = true;
      try { const r = await save(); if (r) toast(r.page.published ? 'Your page is live.' : 'Saved.'); }
      catch (e) { toast(e.message); if (/costs ₹/.test(e.message)) $('#pg-pub', b).checked = false; } finally { x.disabled = false; }
    };
    if ($('#pg-buy', b)) $('#pg-buy', b).onclick = async () => {
      const x = $('#pg-buy', b); x.disabled = true; x.innerHTML = '<span class="thinking">Opening payment</span>';
      const done = () => { x.disabled = false; x.textContent = 'Put it live'; };
      try {
        if (!(await save(false))) return done(); // keep their changes, and the name, before paying
        const o = await api('/api/page/order', { method: 'POST' });
        if (!o.paid) {
          await loadRazorpay();
          const res = await new Promise((resolve, reject) => {
            const rz = new window.Razorpay({ key: o.key_id, order_id: o.order_id, amount: o.amount, currency: o.currency, name: o.name, description: o.description, prefill: { email: o.email },
              theme: { color: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2F5BEA' },
              handler: resolve, modal: { ondismiss: () => reject(new Error('Payment closed. Nothing was charged.')) } });
            rz.on('payment.failed', (e) => reject(new Error(e?.error?.description || 'The payment did not go through.')));
            rz.open();
          });
          await api('/api/page/pay', { method: 'POST', body: JSON.stringify(res) });
        }
        pay.paid = true; const r = await save(true);
        if (r?.page.published) { x.remove(); toast('Paid. Your page is live.'); }
      } catch (e) { toast(e.message); done(); }
    };
  });
}
/* Razorpay's checkout script, only when someone presses Publish */
let rzpLoading = null;
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return (rzpLoading ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = ok; s.onerror = () => { rzpLoading = null; no(new Error('Could not load the payment window. Check your connection.')); }; document.head.appendChild(s); }));
}

/* ================= connections: everything Orbit plugs into, in one place ================= */
const openConnections = () => (useApi() ? connect.sheet() : toast('Connections need your Orbit server.'));
const connect = makeConnect({
  $, $$, esc, api, toast, copy, openSheet, closeSheet, clock: (x) => clock(x), byId, select, server: () => server, remote: () => useApi() && !!server, gmail: openGmail, reach: () => reach, relay: () => relay, patch: () => patch, openBlog: (i) => openBlog(i),
  changed: () => { reach.stale(); reach.loadMoves(true); mingle.load(true); renderSoon(); }, ios, shortcut: () => share.sheet(), mailState: () => api('/api/google/status').then(mailFlags).catch(() => {}),
  others: () => [['Notifications', LS.get('desk.push', false) ? 'On' : 'Turn on', LS.get('desk.push', false), enablePush], ['Share from phone', 'Set up', false, () => setTimeout(share.sheet, 0)], ['Job form filler', 'Get it', false, openAutofill], ...(connect.isOwner() ? [['Any other app', 'Webhook', false, openWebhook]] : []), ...(connect.hasMail() ? [['Forward an email', 'Your address', false, () => setTimeout(connect.mailSheet, 0)]] : []),
    ...(server?.owner && server?.telegram ? [['Telegram', 'Connect', false, () => $('#s-tg').click()]] : [])],
});
const mingle = makeMingle({ $, $$, esc, api, toast, ago: (x) => ago(x), copy, openSheet, closeSheet, soon: renderSoon, badges, render: () => render(), keep: (k, v) => warm.set(k, v), current: () => current, remote: () => useApi() && !!server, connect: () => connect });
const penny = makePenny({ $, $$, esc, api, toast, ownAI: (then) => reach.keySheet('claude', then), openSheet, closeSheet, soon: renderSoon, badges, render: () => render(), keep: (k, v) => warm.set(k, v), current: () => current, remote: () => useApi() && !!server });
const patch = makePatch({ $, $$, esc, api, toast, ago: (x) => ago(x), openSheet, closeSheet, select, soon: renderSoon, badges, render: () => render(), keep: (k, v) => warm.set(k, v), current: () => current, remote: () => useApi() && !!server, connect: () => connect });
const free = makeFree({ $, $$, esc, api, toast, ago: (x) => ago(x), openSheet, soon: renderSoon, keep: (k, v) => warm.set(k, v), current: () => current, remote: () => useApi() && !!server, connect: () => connect, gmail: openGmail, times: () => openAutopilot(), enablePush, pushOn: () => LS.get('desk.push', false) });
const relay = makeRelay({ $, $$, esc, api, toast, ago: (x) => ago(x), copy, openSheet, closeSheet, select, soon: renderSoon, badges, render: () => render(), keep: (k, v) => warm.set(k, v), current: () => current, remote: () => useApi() && !!server });
async function openWebhook() {
  let s; try { s = await api('/api/capture/setup'); } catch (x) { return toast(x.message); }
  const curl = `curl -X POST ${s.endpoint} -H "x-orbit-key: ${s.key}" -H "content-type: application/json" -d '{"text":"https://example.com/job"}'`;
  openSheet(`<h3 class="sheet-title">Any app</h3>
    <p class="sheet-note">Works with Zapier, Make and n8n.</p>
    <div class="kv"><span>URL</span><code>${esc(s.endpoint)}</code><button class="pact" data-c="endpoint">Copy</button></div>
    <div class="kv"><span>Header</span><code>x-orbit-key</code><button class="pact" data-c="key">Copy key</button></div>
    <div class="kv"><span>Body</span><code>{"text": "…"}</code></div>
    <div class="row"><button class="btn ghost small" id="wh-curl">Copy example</button></div>`, (b) => {
    $$('[data-c]', b).forEach((x) => (x.onclick = () => copy(s[x.dataset.c], 'Copied')));
    $('#wh-curl', b).onclick = () => copy(curl, 'Example copied');
  });
}
/* a bookmarklet that fills job application forms with your details (it never submits) */
function contactFrom(r) {
  const all = (r?.contact || []).join(' | ');
  const m = (re) => (all.match(re) || [])[0] || '';
  const linkedin = m(/(https?:\/\/)?(www\.)?linkedin\.com\/[^\s|]+/i), github = m(/(https?:\/\/)?(www\.)?github\.com\/[^\s|]+/i);
  const site = (r?.contact || []).find((c) => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(c.trim()) && !/linkedin|github|@/i.test(c)) || '';
  const location = (r?.contact || []).find((c) => !/[@\d]|https?:|\.\w{2,}\//i.test(c) && c.trim().length > 2) || '';
  const name = String(r?.name || '').trim(); const parts = name.split(/\s+/);
  const url = (u) => (u && !/^https?:/i.test(u) ? 'https://' + u : u);
  return { name, first: parts[0] || '', last: parts.slice(1).join(' '), email: m(/[\w.+-]+@[\w-]+(\.[\w-]+)+/), phone: m(/\+?\d[\d\s-]{8,}\d/), linkedin: url(linkedin), github: url(github), site: url(site.trim()), location: location.trim() };
}
async function openAutofill() {
  let r; try { r = (await api('/api/resume')).resume; } catch (x) { return toast(x.message); }
  if (!r?.name) return toast('Save your resume first (More → Resume).');
  const D = contactFrom(r);
  const code = `javascript:(()=>{const D=${JSON.stringify(D)};const M=[[/first.?name|given.?name/i,D.first],[/last.?name|family.?name|surname/i,D.last],[/full.?name|^\\s*name\\s*$|your.?name|candidate.?name|legal.?name/i,D.name],[/e-?mail/i,D.email],[/phone|mobile|tel/i,D.phone],[/linkedin/i,D.linkedin],[/github/i,D.github],[/portfolio|website|personal.?site|blog/i,D.site],[/city|location|current.?address/i,D.location]];let n=0;const set=(el,v)=>{const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value');d&&d.set?d.set.call(el,v):(el.value=v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));n++;};document.querySelectorAll('input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]):not([type=submit]),textarea').forEach(el=>{if(el.value)return;const lab=(el.labels&&el.labels[0]&&el.labels[0].innerText)||el.closest('label,div')?.querySelector('label')?.innerText||'';const k=[el.name,el.id,el.placeholder,el.getAttribute('aria-label'),el.autocomplete,lab].join(' ');for(const[re,v]of M){if(v&&re.test(k)){set(el,v);break;}}});const t=document.createElement('div');t.textContent='Orbit filled '+n+' fields. Check them, attach your resume, then submit.';t.style.cssText='position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#15171C;color:#fff;padding:10px 16px;border-radius:12px;font:14px system-ui;z-index:2147483647;box-shadow:0 8px 24px rgba(0,0,0,.3)';document.body.appendChild(t);setTimeout(()=>t.remove(),5000);})()`;
  openSheet(`<h3 class="sheet-title">Job form filler</h3>
    <p class="sheet-note">Fills in your details. You press Submit.</p>
    <div class="ff-who">${esc(D.name)}${D.email ? ' · ' + esc(D.email) : ''}${D.phone ? ' · ' + esc(D.phone) : ''}</div>
    ${isPhone() ? '<ol class="howto"><li>Copy it</li><li>Bookmark any page, then edit the bookmark: name it <b>Fill with Orbit</b>, paste into the address</li><li>On a job form, open bookmarks → Fill with Orbit</li></ol>' : '<p class="sheet-note">Drag this to your bookmarks bar:</p><p><a class="bm" id="ff-bm" href="#">Fill with Orbit</a></p>'}
    <div class="row"><button class="btn do small" id="ff-copy">Copy</button></div>`, (b) => {
    $('#ff-copy', b).onclick = () => copy(code, 'Copied');
    const bm = $('#ff-bm', b); if (bm) bm.setAttribute('href', code);
  });
}

/* ================= small helpers: limits, first run, interview prep ================= */
/* what is still open and when it goes on, in words: never the raw error of a machine */
const clock = (iso) => { const d = new Date(iso); if (d - Date.now() < 6 * 60e3) return 'in a few minutes'; const t = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? `at ${t}` : d.toDateString() === new Date(Date.now() + 864e5).toDateString() ? `tomorrow at ${t}` : when(iso); };
const noAI = (i) => i.enrich?.status === 'partial' && /quota|limit reached|daily|busy|demand|overloaded/i.test((i.enrich.errors || []).join(' '));
function waitLine(i) {
  const e = i.enrich || {};
  if (e.status === 'partial') return e.retry_at ? `${noAI(i) ? 'The AI is full right now.' : 'Not everything could be read yet.'} It continues ${clock(e.retry_at)} by itself.` : 'This could not be read. Press refresh to try again, or paste its text.';
  return e.status === 'done' && e.from ? `Read from ${e.from}. The video itself did not open.` : '';
}
function aiBanner() {
  const w = items.filter((i) => open(i) && noAI(i) && i.enrich.retry_at); if (!w.length) return '';
  const next = w.map((i) => i.enrich.retry_at).sort()[0];
  return `<div class="aiban">${w.length === 1 ? 'One thing is' : w.length + ' things are'} waiting for the AI, which is full right now. ${w.length === 1 ? 'It continues' : 'They continue'} ${clock(next)}. You do not need to do anything.${server?.owner ? ' <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Turn on billing</a> to remove the limit.' : ''}</div>`;
}
function prepBlock(i) {
  const p = i.prep; if (!p) return i._prepBusy ? '<section class="agent-block"><span class="thinking">Researching the company and preparing answers</span></section>' : '';
  return `<details class="agent-block prep" open><summary><span class="plabel">Interview prep</span></summary>
    ${p.company?.length ? `<b class="ih">The company</b><ul class="ssteps">${p.company.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <b class="ih">Likely questions</b>${p.questions.map((q) => `<details class="pq"><summary>${esc(q.q)}</summary><p>${esc(q.answer)}</p></details>`).join('')}
    <b class="ih">Ask them</b><ul class="ssteps">${p.ask_them.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${p.watch_out?.length ? `<b class="ih">Be ready for</b><ul class="ssteps">${p.watch_out.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <b class="ih">Day before</b><ul class="ssteps">${p.day_before.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${p.sources?.length ? `<p class="src">Sources: ${p.sources.map(esc).join(', ')}</p>` : ''}</details>`;
}
async function runPrep(i, btn) {
  i._prepBusy = true; expandedId = i.id; render();
  try { i.prep = await api(`/api/items/${i.id}/prep`, { method: 'POST' }); toast('Interview prep ready.'); }
  catch (x) { toast(x.message); } finally { i._prepBusy = false; render(); }
}

/* ================= the team floor, each coworker's room, the application desk ================= */
const reach = makeReach({ connect: () => connect, mingle: () => mingle, soon: renderSoon, keep: (k, v) => warm.set(k, v),
  $, $$, esc, api, toast, ago, copy, openSheet, closeSheet, render, byId, jump, select, openBlog, openReply, refreshCard, ai: aiOn, current: () => current, server: () => server, remote: () => useApi() && !!server,
  radarSetup: openRadarSetup, openDesk: (i) => desk.open(i), writeBlog: (i) => writeBlogNow(i).then(render), async reload() { items = await store.list(); render(); },
});
const site = makeSite({ $, $$, esc, api, toast, ago: (x) => ago(x), clock: (x) => clock(x), select, soon: renderSoon, render: () => render(), keep: (k, v) => warm.set(k, v), current: () => current, remote: () => useApi() && !!server, connect: () => connect, patch: () => patch, people: () => { radarMode = 'product'; select('radar'); }, changed: async () => { items = await store.list(); mingle.load(true); patch.load(true); renderSoon(); } });
const idea = makeIdea({ $, $$, esc, api, toast, ago: (x) => ago(x), clock: (x) => clock(x), select, soon: renderSoon, render: () => render(), keep: (k, v) => warm.set(k, v), current: () => current, remote: () => useApi() && !!server, ai: aiOn, base: () => cfg.api || location.origin, capture: (t) => capture(t), route: (t) => rooms.route(t, triage(t)), changed: async () => { items = await store.list(); renderSoon(); } });
const rooms = makeRooms({ gmailSetup: () => openGmail(), link: (id, b) => connect.start(id, { view: 'chief' }, b), accounts: (b) => connect.start('linkedin', { view: 'grow' }, b), reach, mingle, relay, penny, patch, site, idea, free, share, soon: renderSoon, alone: !!ONLY, keep: (k, v) => warm.set(k, v), waitLine, canPush, enablePush, put: (i) => store.put(i),
  $, $$, esc, api, toast, ago, copy, openSheet, closeSheet, render, badges, byId, isJob, fuReady, jump, select, openBlog, working, refreshCard,
  isOpen: open, items: () => items, current: () => current, server: () => server, ai: aiOn, async voice(blob) { let r; try { r = await fetch(cfg.api + '/api/voice', { method: 'POST', headers: { authorization: 'Bearer ' + token(), 'content-type': blob.type }, body: blob }); } catch { throw new Error('No connection.'); } const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'I could not hear that.'); return j; }, remote: () => useApi() && !!server, base: () => cfg.api || location.origin,
  dueNow: (i) => FILTERS.today(i) || FILTERS.inbox(i), openDesk: (i) => desk.open(i), radarSetup: openRadarSetup, focusCapture: () => (isPhone() || solo ? openCapture() : $('#cap-text').focus()),
  async newItem(text, kind, tags) { const i = { id: uid(), ...triage(text)[0], kind, tags, by: 'me', stage: null, status: 'kept', done_steps: [], created_at: new Date().toISOString() }; items.unshift(i); await store.put(i); return i; },
  writeBlog: (i, btn) => writeBlogNow(i, btn).then(render),
});
const solo = makeSolo({ $, $$, esc, ago, roomOf, rooms: () => rooms, current: () => current, chiefView: (v) => CHIEF_VIEW.test(v) && !['grow', 'bridge'].includes(v), owner: () => !!server?.owner, openSheet, closeSheet, auto: () => openAutopilot(), accounts: () => openConnections(), settings: () => openSettings(), signOut });
if (solo && !solo.mine(current)) current = solo.home;
const desk = makeDesk({ $, $$, esc, api, toast, copy, store, refreshCard, logEvent, answers: openApplyAnswers, base: () => cfg.api || location.origin });

/* ================= boot ================= */
/* what this device still has to send belongs in the list too */
const withOutbox = (list) => { const box = outbox.get(); const ids = Object.keys(box); if (!ids.length) return list; const have = new Set(list.map((i) => i.id)); return [...ids.filter((id) => box[id].item && !have.has(id)).map((id) => box[id].item), ...list.filter((i) => !box[i.id]?.del).map((i) => box[i.id]?.item ? { ...i, ...box[i.id].item } : i)]; };
/* opened from what this device remembers: ask the server and put its answer on the screen when it comes */
async function freshen() {
  const t0 = Date.now(); const s = (await probe(cfg.api, 6000)) || (await probe(cfg.api, 12000));
  if (!s) {
    try { const c = await (await fetch('/orbit/config.json', { cache: 'no-store' })).json(); if (cfg.api && c.api && !LS.get('desk.cfg', {}).api && c.api.replace(/\/+$/, '') !== cfg.api) { warm.clear(); return location.reload(); } } catch { /* no signal */ }
    toast('No connection. This is what your team had last time.'); return false;
  }
  server = { ...s, owner: server?.owner, publish: server?.publish, gmail: server?.gmail, drafts: server?.drafts, sends: server?.sends }; warm.set('server', server);
  let list; try { list = withOutbox(await store.list()); } catch (x) { return x.message === 'Signed out' ? null : false; }
  const have = new Set(list.map((i) => i.id)); items = [...items.filter((i) => !have.has(i.id) && Date.parse(i.created_at) >= t0 - 1500), ...list]; // handed over while we were asking
  warm.set('items', items); return true;
}
async function enter(later) {
  if (!later) {
    try { items = withOutbox(await store.list()); warm.set('items', items); } catch (x) { if (x.message === 'Signed out') return; toast('Could not load: ' + x.message); items = []; }
    if (useApi() && server) { warm.set('cfg', cfg); warm.set('server', server); }
  }
  if (useApi() && !later) {
    const local = LS.get('desk.items', []);
    if (local.length && !LS.get('desk.migrated', false)) {
      const have = new Set(items.map((i) => i.id)); let n = 0;
      for (const it of local) if (!have.has(it.id)) { items.push(it); n++; await store.put(it); }
      items.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      LS.set('desk.migrated', true); if (n) toast('Moved ' + n + ' items from this browser to your server.');
    }
    for (const i of items) if (applyAI(i)) store.put(i);
  }
  $('#gate').hidden = true; $('#app').hidden = false;
  $('#ask').hidden = !aiOn(); $('#m-ask').hidden = !aiOn(); $('#cap-intents').hidden = !aiOn();
  if (useApi() && token() && LS.get('desk.kept', '') !== todayISO()) { LS.set('desk.kept', todayISO()); keepSession(cfg.api, token()); } // the coworkers' own pages know it too
  $('#fab').hidden = false; buildTabs(); select(current); $('#fab').onclick = () => write();
  if (!later) rooms.load(true);
  await share.drain(); // first: whoever pressed Share is looking at the screen right now
  if (later) { const ok = await later; if (ok === null || !token()) return; if (ok) { for (const i of items) if (applyAI(i)) store.put(i); $('#ask').hidden = !aiOn(); $('#m-ask').hidden = !aiOn(); $('#cap-intents').hidden = !aiOn(); render(true); rooms.load(true); } }
  await rooms.adopt(); site.adopt();
  if (items.some(working)) watch();
  if (useApi() && server) api('/api/agent/settings').then((s) => { server.publish = !!s.publish; const was = !!server.owner; server.owner = !!s.owner; warm.set('server', server); once(); if (server.owner !== was || solo?.ownerOnly) { buildTabs(); if (solo) render(true); } if (server.owner) { rooms.chief.load(); if (current === 'team') renderSoon(); badges(); } }).catch(() => {});
  if (useApi() && server) api('/api/google/status').then(mailFlags).catch(() => {});
  runIntent();
  checkReminders(); setInterval(checkReminders, 30000);
  syncPill(); flushOutbox(); setInterval(flushOutbox, 30000);
  // iPhone: Safari has no install button, so say how once
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && !navigator.standalone && !LS.get('desk.iosTip', false)) { LS.set('desk.iosTip', true); setTimeout(() => toast('Keep it on your phone: tap Share, then "Add to Home Screen".'), 1500); }
}

takeIntent();
share.take();
if (location.search && sessionStorage.getItem('desk.intent')) history.replaceState(null, '', location.pathname + location.hash);
if ('serviceWorker' in navigator && !ONLY) {
  // a new build arrived while the old one was on the screen: show the new one at once, unless somebody is already writing
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (performance.now() < 20000 && !$$('textarea, input:not([type=hidden])').some((x) => x === document.activeElement && x.value)) location.reload(); }, { once: true });
  navigator.serviceWorker.register('/orbit/sw.js', { scope: '/orbit/' }).catch(() => {});
}
window.addEventListener('resize', mark);
window.addEventListener('hashchange', () => { const k = viewFrom(location.hash.slice(1)); if (k !== current && !$('#app').hidden) select(k); });
wakeBots();
(async () => {
  // Which backend? 1) one you chose in Settings, 2) the Orbit server that served this page, 3) the site's own (orbit/config.json).
  // "This browser only" in Settings turns all of that off.
  if (token() && !cfg.local && warm.on) { // signed in and been here before: open at once, then catch up
    const w = await warm.load(); if (w.items && w.server && typeof w.cfg?.api === 'string' && (!useApi() || cfg.api === w.cfg.api)) { cfg = w.cfg; server = w.server; items = w.items; rooms.warm(w); return enter(freshen()); }
  }
  if (!useApi() && !cfg.local) {
    const here = /(^|\.)aicoworkerr\.si$/.test(location.hostname) ? null : await probe('', 1500); // our own addresses never have a server of their own: do not wait for one
    if (here) { cfg = { ...cfg, api: '' }; server = here; }
    else { try { const c = await (await fetch('/orbit/config.json', { cache: 'no-store' })).json(); if (c.api) cfg = { api: c.api.replace(/\/+$/, ''), ai: true }; } catch { /* no config: this browser only */ } }
  }
  if (useApi() && !server) server = await probe(cfg.api) || (token() ? await probe(cfg.api, 8000) : null); // signed in: one slow reply must not look like signed out
  if (useApi()) {
    if (!server) toast('Cannot reach the server right now.');
    if (server && (solo || !token())) { const t = await known(cfg.api); if (t) localStorage.setItem('desk.token', t); else if (t === '' && solo) localStorage.removeItem('desk.token'); } // signed in at one address is signed in at all of them
    if (token() && server) return enter();
    return showGate();
  }
  if (LS.get('desk.open', false) === true && localLock()) return enter(); // stays signed in until Sign out
  showGate();
})();
