// The browser in the cloud: the same work as in the Windows browser (browse.mjs decides), without a computer that has to be on.
// The person signs in once from any screen. Their phone talks straight to the hosted browser, so what they type never comes past this server.
// What is kept is what every browser keeps: the cookies of the sites they signed in to, sealed with a key of their own. One press forgets them.
// It never hides what it is. A site that does not want a cloud browser says so, and the job says that.
import { answer, anyWork, homeOf, next, rulesOf, siteOf, take, walled } from './browse.mjs';
import { ACW } from './page-script.mjs';
import { withBrain } from './keys.mjs';
import { openUrl } from './market.mjs';
import { fail } from './relay.mjs';
import { seal, unseal } from './vault.mjs';

const MIN = 60e3, SIZE = { width: 1180, height: 820 }, LOGIN = /log-?in|sign-?in|signin|checkpoint|challenge|\/auth|uas\/|verify|otp|accounts\.google/i;
export const LOOKING = 45e3, LONGEST = 5 * MIN, EACH_TURN = 3; // a viewer that says nothing this long is gone; one sign-in takes at most this; moves in one go
const day = (now) => new Date(now).toISOString().slice(0, 10);
export const canCloud = async (ctx, uid) => !!ctx.wakeCloud && (ctx.cfg.cloudFor === 'all' || ((await ctx.repo.firstUserId()) === uid));
export async function used(repo, uid, now = Date.now()) { const u = await repo.getSetting(uid, 'bw_cloud_used', null); return u?.day === day(now) ? u.ms : 0; }
const limitOf = (cfg) => (Number(cfg.cloudMinutes) || 10) * MIN;

/* ---------------- one open browser ---------------- */
export class Hands {
  constructor(ws, { sleep, close }) {
    Object.assign(this, { ws, sleep, end: close, n: 0, wait: new Map(), world: 0, loading: false, moved: 0, dead: false });
    ws.addEventListener('message', (e) => this.hear(JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data)))); const gone = () => { this.dead = true; for (const [, no] of this.wait.values()) no(new Error('the browser closed')); this.wait.clear(); }; ws.addEventListener('close', gone); ws.addEventListener('error', gone);
  }
  hear(m) {
    const w = this.wait.get(m.id); if (w) { this.wait.delete(m.id); clearTimeout(w[2]); return m.error ? w[1](new Error(m.error.message)) : w[0](m.result || {}); } if (m.sessionId !== this.sid) { if (m.method === 'Target.targetCreated' && m.params.targetInfo.type === 'page' && m.params.targetInfo.openerId === this.tid) this.child = m.params.targetInfo; return; }
    if (m.method === 'Page.frameStartedLoading' && m.params.frameId === this.tid) { this.loading = true; this.world = 0; } if (m.method === 'Page.frameStoppedLoading' && m.params.frameId === this.tid) this.loading = false; if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) { this.world = 0; this.moved = Date.now(); }
    if (m.method === 'Page.javascriptDialogOpening') this.cdp('Page.handleJavaScriptDialog', { accept: m.params.type === 'beforeunload' || m.params.type === 'alert' }).catch(() => {});
  }
  cdp(method, params = {}, top, most = 20_000) { if (this.dead) return Promise.reject(new Error('the browser closed')); return new Promise((ok, no) => { const id = ++this.n, t = setTimeout(() => { if (this.wait.delete(id)) no(new Error('the page does not answer')); }, most); this.wait.set(id, [ok, no, t]); this.ws.send(JSON.stringify({ id, method, params, ...(top ? {} : { sessionId: this.sid }) })); }); }
  async start(jar) {
    const all = (await this.cdp('Target.getTargets', {}, true)).targetInfos; this.tid = all.find((x) => x.type === 'page')?.targetId || (await this.cdp('Target.createTarget', { url: 'about:blank' }, true)).targetId;
    if (jar?.length) await this.cdp('Storage.setCookies', { cookies: jar }, true).catch(() => {}); this.sid = (await this.cdp('Target.attachToTarget', { targetId: this.tid, flatten: true }, true)).sessionId; await this.cdp('Target.setDiscoverTargets', { discover: true }, true);
    await this.cdp('Page.enable'); await this.fit(); await this.cdp('Page.setInterceptFileChooserDialog', { enabled: true }).catch(() => {});
  }
  fit() { return this.cdp('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: 1, mobile: false }); } // a phone that looked in left its own shape behind
  async jar() { return (await this.cdp('Storage.getCookies', {}, true)).cookies.map(({ name, value, domain, path, expires, httpOnly, secure, sameSite }) => ({ name, value, domain, path, httpOnly, secure, ...(expires > 0 ? { expires } : {}), ...(sameSite ? { sameSite } : {}) })); }
  async url() { return (await this.cdp('Page.getFrameTree')).frameTree.frame.url; }
  /* our own functions, in a world beside the page's: the page can neither see nor change them */
  async ask(call) {
    try {
      if (!this.world) { this.world = (await this.cdp('Page.createIsolatedWorld', { frameId: this.tid, worldName: 'acw' }, false, 8000)).executionContextId; await this.cdp('Runtime.evaluate', { expression: ACW, contextId: this.world }, false, 8000); }
      const r = await this.cdp('Runtime.evaluate', { expression: call, contextId: this.world, returnByValue: true, awaitPromise: true }, false, 8000); return r.exceptionDetails ? no('the page could not be read') : r.result.value;
    } catch (e) { if (this.dead) throw e; this.world = 0; return no('the page has changed'); }
  }
  async settled() {
    await this.sleep(250); if (this.child) { const c = this.child; this.child = null; if (/^https:/.test(c.url)) { await this.go(c.url); await this.cdp('Target.closeTarget', { targetId: c.targetId }, true).catch(() => {}); } } // a link that opens a new tab opens here instead
    for (let n = 0; this.loading && n < 80; n++) await this.sleep(150); const rest = this.moved + (this.calm ? 350 : 1200) - Date.now(); if (rest > 0) await this.sleep(rest);
  }
  async go(url) { this.loading = true; this.world = 0; this.moved = Date.now(); const r = await this.cdp('Page.navigate', { url }); if (r.errorText) { this.loading = false; return no('that page did not open'); } return OK; }
  async look() {
    const by = Date.now() + 30e3; await this.settled(); if (!/^http/.test(await this.url())) return { url: '', title: 'An empty tab', text: 'Nothing is open yet.', els: [] };
    for (let n = 0; n < 6 && Date.now() < by; n++) {
      const p = await this.ask('acw.look()'), last = n === 5; if (p?.els && WALL.test(p.title + ' ' + p.text.slice(0, 400)) && p.text.length < 900) { if (last) return { ...p, wall: true }; await this.sleep(1300); continue; }
      if (p?.els && (p.text.length > 60 || last)) return p; this.world = 0; await this.sleep(700); }
    const t = (await this.cdp('Target.getTargets', {}, true).catch(() => ({ targetInfos: [] }))).targetInfos.find((x) => x.targetId === this.tid)?.title || ''; return { ...no('the page could not be read'), wall: WALL.test(t) }; // a checking page keeps itself so busy that it cannot be read, but its title can
  }
  /* what the person would see, small; only for pages without a private box */
  async shot() { try { return (await this.cdp('Page.captureScreenshot', { format: 'jpeg', quality: 45, clip: { x: 0, y: 0, ...SIZE, scale: 0.7 } }, false, 8000)).data || ''; } catch (e) { if (this.dead) throw e; return ''; } }
  async do(m) {
    const s = JSON.stringify; let r; this.moved = Date.now(); this.calm = false;
    if (m.act === 'wait') { await this.sleep(1000); return OK; } if (m.act === 'open') return /^https:\/\//.test(m.url) ? this.go(m.url) : no('only https addresses are opened'); if (m.act === 'scroll') return this.ask(`acw.scroll(${s(m.dir)})`);
    if (m.act === 'back') { const h = await this.cdp('Page.getNavigationHistory'); if (h.currentIndex < 1) return no('there is nothing to go back to'); await this.cdp('Page.navigateToHistoryEntry', { entryId: h.entries[h.currentIndex - 1].id }); return OK; }
    if (!(r = await this.ask(`acw.check(${s(m)})`))?.ok) return r; if (m.before && !(r = await this.type(m.before.ref, m.before.text))?.ok) return r;
    if (m.act === 'type') r = await this.type(m.ref, m.text || ''); else if (m.act === 'choose') r = await this.ask(`acw.pick(${+m.ref},${s(m.text)})`); else if (m.act === 'press') { if (!(r = await this.ask(`acw.check(${s({ ref: m.ref })})`))?.ok) return r; await this.key(m.key === 'Escape' ? 'Escape' : 'Enter'); r = OK; } else r = m.act === 'click' ? await this.tap(m.ref) : no('that is not possible');
    this.moved = Date.now(); this.calm = m.act === 'type' || m.act === 'choose'; return r;
  }
  /* several moves out of one thought; the first that fails ends it */
  async all(m) { let r = await this.do(m); for (const x of m.then || []) { if (!r?.ok) break; r = await this.do(x); } return r; }
  async tap(ref) { const p = await this.ask(`acw.spot(${+ref})`); if (!p?.ok) return p; if (!p.free) return this.ask(`acw.push(${+ref})`); for (const [type, more] of [['mouseMoved', {}], ['mousePressed', { button: 'left', clickCount: 1 }], ['mouseReleased', { button: 'left', clickCount: 1 }]]) await this.cdp('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, ...more }); return OK; }
  async type(ref, words) { let r = await this.tap(ref); if (!r?.ok) return r; await this.sleep(200); r = await this.ask(`acw.ready(${+ref})`); if (!r?.ok) return r; if (!r.empty) await this.key('Backspace'); if (words) await this.cdp('Input.insertText', { text: words }); await this.sleep(300); return this.ask(`acw.has(${+ref},${JSON.stringify(words)})`); }
  async key(key) { const code = { Enter: 13, Escape: 27, Backspace: 8 }[key], text = key === 'Enter' ? '\r' : ''; await this.cdp('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code: key, windowsVirtualKeyCode: code, text }); await this.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code }); }
}
/* a site that checks for robots before it lets anybody in: we say so and leave, we do not try to look like something else */
const WALL = /one moment,? please|just a moment|request is being verified|checking (if|your browser)|verify(ing)? (that )?you are (a )?human|attention required|access denied|unusual traffic|are you a robot/i;
/* which accounts are open: these sites keep a cookie that is there only after a sign-in */
const PROOF = { 'linkedin.com': 'li_at', 'github.com': 'user_session', 'instagram.com': 'sessionid', 'x.com': 'auth_token', 'facebook.com': 'c_user', 'reddit.com': 'reddit_session', 'google.com': 'SID', 'dev.to': 'remember_user_token', 'naukri.com': 'nauk_at', 'threads.com': 'sessionid', 'medium.com': 'uid', 'quora.com': 'm-login', 'freelancer.com': 'GETAFREE_AUTH_HASH_V2' };
export const signedIn = (jar, now = Date.now() / 1000) => Object.keys(PROOF).filter((s) => jar.some((c) => c.name === PROOF[s] && c.value && !/^(lo_|0$)/.test(c.value) && (c.domain.replace(/^\./, '') === s || c.domain.endsWith('.' + s)) && (!c.expires || c.expires > now)));
const OK = { ok: true }, no = (why) => ({ ok: false, why });

/* ---------------- one person's browser: opens when there is work or somebody signs in, closes right after ---------------- */
export class CloudRun {
  constructor({ ctx, uid, bin, load, save, sleep }) { Object.assign(this, { ctx, uid, bin, load, save, sleep: sleep || ((ms) => new Promise((r) => setTimeout(r, ms))), h: null, eye: 0, hold: false, door: null, turn: null }); }
  async left(now = Date.now()) { return limitOf(this.ctx.cfg) - (await used(this.ctx.repo, this.uid, now)) - (this.since ? now - this.since : 0); }
  async open(url) {
    if (this.h && !this.h.dead) { if (url) await this.h.go(url); return this.h; } if (this.opening) return this.opening;
    return (this.opening = (async () => {
      if (this.h) await this.shut(false); const old = await this.load(); if (old?.id) { await this.bin.close(old.id).catch(() => {}); await this.save(null); } // left over from before a restart
      const { repo } = this.ctx; if ((await this.left()) < 40e3) throw fail(429, 'The cloud browser has used its minutes for today. It goes on tomorrow. The Windows browser has no limit.');
      let s; try { s = await this.bin.acquire(); } catch (e) { this.ctx.log?.('cloud: ' + e.message); throw fail(503, 'No cloud browser is free right now. Try again in a minute.'); } this.id = s.id; this.since = Date.now(); this.forget = false; await this.save({ id: s.id });
      try { this.h = new Hands(await this.bin.connect(s.id), { sleep: this.sleep }); const box = await repo.getSetting(this.uid, 'bw_jar', ''); let jar = []; try { jar = box ? JSON.parse(await unseal(this.ctx, this.uid, box)) : []; } catch { /* made with another key: sign in again */ } await this.h.start(jar); if (url) await this.h.go(url); return this.h; } catch (e) { await this.shut(false); throw e; }
    })().finally(() => { this.opening = null; }));
  }
  async keep() { if (!this.h || this.h.dead) return; const jar = await this.h.jar(); await this.ctx.repo.setSetting(this.uid, 'bw_jar', await seal(this.ctx, this.uid, JSON.stringify(jar.slice(0, 1500)))); const { repo } = this.ctx, set = await repo.getSetting(this.uid, 'bw_cloud', { on: true }), open = signedIn(jar); if (open.join() !== (set.open || []).join()) await repo.setSetting(this.uid, 'bw_cloud', { ...set, open }); }
  async shut(keep = true) {
    if (keep && !this.forget) await this.keep().catch((e) => this.ctx.log?.('cloud, cookies: ' + e.message)); const id = this.id, t = this.since; this.h = null; this.id = null; this.since = 0; this.eye = 0; this.hold = false; this.door = null; this.after = null; if (!id) return;
    await this.bin.close(id).catch((e) => this.ctx.log?.('cloud, closing: ' + e.message)); await this.save(null); const now = Date.now(); if (t) await this.ctx.repo.setSetting(this.uid, 'bw_cloud_used', { day: day(now), ms: (await used(this.ctx.repo, this.uid, now)) + now - t });
  }
  /* the person looks at it: to sign in, to watch, or to do a step themselves */
  async view({ url, take: mine }) {
    const job = (await homeOf(this.ctx.repo, this.uid)).jobs.find((j) => ['running', 'signin', 'yours', 'ask', 'asks'].includes(j.state)), was = this.h && !this.h.dead; if (mine || url || !job || job.state !== 'running') this.hold = true; this.eye = Date.now(); this.came = Date.now(); this.forget = false;
    const h = await this.open(url || (was ? '' : await this.lastPage(job))); return { view: await this.bin.view(this.id, h.tid), hold: this.hold, left: await this.left() };
  }
  async lastPage(job) { if (!job) return ''; const j = await this.ctx.repo.getSetting(this.uid, 'bw:' + job.id, null); return j?.page || j?.url || ''; }
  async say(b) { // the viewer: still here, take over, give back, finished
    if (!this.h) return { gone: true }; this.eye = Date.now(); if (b.take) this.hold = true; if (b.back || b.end) { await this.keep(); await this.signed(); this.hold = false; } if (b.end) this.eye = 0; return { hold: this.hold, left: await this.left() };
  }
  async signed() { const j = (await homeOf(this.ctx.repo, this.uid)).jobs.find((x) => x.state === 'signin'); if (j) await answer(this.ctx, this.uid, j.id, { yes: true }).catch(() => {}); return !!j; }
  async wipe() { this.forget = true; await this.ctx.repo.delSetting(this.uid, 'bw_jar'); if (this.h) await this.shut(false); await this.ctx.repo.delSetting(this.uid, 'bw_jar'); }
  /* called again and again; says in how many milliseconds it wants to be called next, 0 for never */
  tick() { return (this.turn ||= this.step().then(async (ms) => { if (!ms) await this.gone(); return ms; }).catch(async (e) => {
    this.ctx.log?.('cloud: ' + e.message); await this.shut(this.h && !this.h.dead); await this.gone(); const { repo } = this.ctx, b = await repo.getSetting(this.uid, 'bw_cloud_bad', { n: 0 }); await repo.setSetting(this.uid, 'bw_cloud_bad', { n: Date.now() - Date.parse(b.at || 0) < 60 * MIN ? b.n + 1 : 1, at: new Date().toISOString(), why: e.status ? e.message : '' }); return 0; }).finally(() => { this.turn = null; })); }
  async shutDoor(url) { const { repo } = this.ctx, s = siteOf(url), set = await repo.getSetting(this.uid, 'bw_cloud', { on: true }); if (s && !(set.shut || []).includes(s)) await repo.setSetting(this.uid, 'bw_cloud', { ...set, shut: [...(set.shut || []), s].slice(-40) }); }
  async gone() { const { repo } = this.ctx; if ((await repo.getSetting(this.uid, 'bw_beat', null))?.who === 'cloud') await repo.delSetting(this.uid, 'bw_beat'); } // the Windows browser may take over at once
  async step() {
    const { uid } = this, { repo } = this.ctx, now = Date.now(); if (!(await rulesOf(repo, uid)).on || !(await repo.getSetting(uid, 'bw_cloud', { on: true })).on) { await this.shut(); return 0; }
    if (this.h && (await this.left(now)) < 15e3) { await this.shut(); return 0; } const looks = this.eye && now - this.eye < LOOKING && now - (this.came || now) < LONGEST;
    if (this.hold) {
      if (!looks) { this.hold = false; await this.keep().catch(() => {}); } else { // after a sign-in it goes on by itself: the sign-in page was there, and now it is gone
        const p = this.h && !this.h.dead ? await this.h.look() : null; if (!p) { await this.shut(false); return 0; }
        if (p.wall) await this.shutDoor(p.url); if (p.els) { this.door ||= { seen: false, gone: 0 }; if (p.els.some((e) => e.secret) || LOGIN.test(p.url)) { this.door.seen = true; this.door.gone = 0; } else if (this.door.seen && ++this.door.gone >= 2) { this.door = null; await this.keep(); if (await this.signed()) this.hold = false; } } return 2500;
      }
    }
    const t = await take(this.ctx, uid, 'cloud'); if (!t.job) { if (looks && this.h) return 3000; await this.shut(); return 0; }
    if (this.h && !this.h.dead && this.came && !this.hold) { this.came = 0; await this.h.fit(); }
    const fresh = !this.h || this.h.dead, other = !fresh && this.on !== t.job.id, page = fresh || other ? await this.lastPage(t.job) : '', h = await this.open(page); this.on = t.job.id; if (other) this.after = null; if (fresh) { this.after = null; this.own = await withBrain(this.ctx, uid).catch(() => this.ctx); } const ctx = this.own; let job = t.job, move = t.move, result = this.after; this.after = null;
    if (!page && !job.steps.length && job.url && !move) result = await h.do({ act: 'open', url: job.url });
    for (let n = 0; n < EACH_TURN; n++) {
      if (move && move.act !== 'wait') result = await h.all(move); const p = await h.look(); if (this.hold) return 1000; // they took over while it was looking
      if (p.wall) { await this.shutDoor(p.url || job.page || job.url); await walled(ctx, uid, job.id); return 100; }
      const shot = this.eyes && p.els && !p.els.some((e) => e.secret) ? await h.shot() : ''; const awake = setInterval(() => h.cdp('Browser.getVersion', {}, true).catch(() => {}), 15e3); // a browser nobody talks to closes itself while the AI thinks
      const r = await next(ctx, uid, job.id, { page: p.els ? p : { url: '', title: '', text: 'The page could not be read.', els: [] }, ...(shot ? { shot } : {}), ...(result ? { result } : p.ok === false ? { result: p } : {}) }).finally(() => clearInterval(awake)); job = r.job; move = r.move; this.eyes = !!r.eyes; result = null;
      if (job.state !== 'running' || !move) { await this.keep().catch(() => {}); return 100; }
    }
    if (move.act !== 'wait') this.after = await h.all(move); return 50;
  }
}

/* the clock: is there work, and nobody on a computer doing it? */
export async function cloudDue(ctx, uid, now = Date.now()) {
  const { repo } = ctx; if (!(await canCloud(ctx, uid)) || !(await repo.getSetting(uid, 'bw_cloud', { on: true })).on || !(await rulesOf(repo, uid)).on) return false; const beat = await repo.getSetting(uid, 'bw_beat', null); if (beat && now - Date.parse(beat.at) < 150e3) return false;
  const bad = await repo.getSetting(uid, 'bw_cloud_bad', null); if (bad?.n >= 3 && now - Date.parse(bad.at) < 60 * MIN) return false; if (limitOf(ctx.cfg) - (await used(repo, uid, now)) < 40e3) return false; return anyWork(repo, uid, new Date(now));
}

/* ---------------- what the app asks for ---------------- */
export async function cloudHome(ctx, uid) {
  const { repo } = ctx; if (!(await canCloud(ctx, uid))) return null; const [set, box, ms] = await Promise.all([repo.getSetting(uid, 'bw_cloud', { on: true }), repo.getSetting(uid, 'bw_jar', ''), used(repo, uid)]); return { on: set.on, signed: box ? set.open || [] : [], seen: set.sites || [], shut: set.shut || [], known: !!box, used: Math.round(ms / 1000), limit: limitOf(ctx.cfg) / 1000 };
}
export async function cloudRoute(ctx, uid, b) {
  const { repo } = ctx; if (!(await canCloud(ctx, uid))) throw fail(501, 'The cloud browser is not open for your account yet. The Windows browser does the same work.');
  if (typeof b.on === 'boolean') { await repo.setSetting(uid, 'bw_cloud', { ...(await repo.getSetting(uid, 'bw_cloud', {})), on: b.on }); await ctx.wakeCloud(uid, { tick: true }); return { cloud: await cloudHome(ctx, uid) }; }
  if (b.forget) { await ctx.wakeCloud(uid, { forget: true }); await repo.setSetting(uid, 'bw_cloud', { ...(await repo.getSetting(uid, 'bw_cloud', { on: true })), sites: [], open: [] }); return { cloud: await cloudHome(ctx, uid) }; }
  if (b.open != null) { const url = b.open ? openUrl(b.open) : ''; if (b.open && !url) throw fail(400, 'That address cannot be opened.'); if (!(await rulesOf(repo, uid)).on) throw fail(409, 'Everything is stopped. Switch it on first.');
    const r = await ctx.wakeCloud(uid, { view: { url, take: !!b.take } }); if (url && siteOf(url)) { const set = await repo.getSetting(uid, 'bw_cloud', { on: true }); await repo.setSetting(uid, 'bw_cloud', { ...set, sites: [...new Set([siteOf(url), ...(set.sites || [])])].slice(0, 20) }); } return r; }
  return ctx.wakeCloud(uid, { say: { take: !!b.take, back: !!b.back, end: !!b.end } });
}
/* one message for the room, whoever carries it */
export async function roomDoes(run, m) {
  try { if (m.view) return await run.view(m.view); if (m.say) return await run.say(m.say); if (m.forget) { await run.wipe(); return OK; } return OK; } catch (e) { if (!e.status) run.ctx.log?.('cloud: ' + e.message); return { error: e.status ? e.message : 'The cloud browser did not answer. Try again in a minute.', status: e.status || 502 }; }
}
const unpack = (r) => { if (r?.error) throw fail(r.status || 502, r.error); return r; };

/* On Cloudflare: one Durable Object for each person, the browser from the Browser Run binding */
const hosted = (b) => ({
  async acquire() { const s = await b.acquire({ keepAlive: 60_000 }); return { id: s.sessionId }; },
  async connect(id) { const r = await (await b.connectSession(id)).webSocket.fetch('http://host', { headers: { upgrade: 'websocket' } }); if (!r.webSocket) throw new Error('no line to the browser'); r.webSocket.accept(); return r.webSocket; },
  async view(id, target) { const x = (await b.devtools.listTargets(id, { liveViewUrlExpiresInMs: 120_000 })).find((t) => t.id === target); if (!x?.webSocketDebuggerUrl) throw new Error('no view'); return x.webSocketDebuggerUrl; },
  close: (id) => b.closeSession(id),
});
export const roomClass = (setup) => class CloudRoom {
  constructor(state, env) { this.state = state; this.agent = setup(env).agent; this.agent.wait = (x) => state.waitUntil(x); this.bin = hosted(env.BROWSER); }
  async run(uid) { if (uid != null) await this.state.storage.put('uid', uid); return (this.r ||= new CloudRun({ ctx: this.agent, uid: uid ?? (await this.state.storage.get('uid')), bin: this.bin, load: () => this.state.storage.get('open'), save: (x) => (x ? this.state.storage.put('open', x) : this.state.storage.delete('open')) })); }
  async fetch(req) { const m = await req.json(), run = await this.run(m.uid), r = await roomDoes(run, m); await this.state.storage.setAlarm(Date.now() + 50); return Response.json(r); }
  async alarm() { const ms = await (await this.run()).tick(); if (ms) await this.state.storage.setAlarm(Date.now() + ms); }
};
export const cloudWaker = (space) => async (uid, m = {}) => unpack(await (await space.get(space.idFromName('u' + uid)).fetch('https://room/', { method: 'POST', body: JSON.stringify({ ...m, uid }) })).json());
/* On the local server: the same, on timers. bin says how to start a browser */
export function localCloud(ctx, bin) {
  const runs = new Map(); let stopped = false; const wake = async (uid, m = {}) => { let x = runs.get(uid); if (!x) { let kept = null; runs.set(uid, (x = { run: new CloudRun({ ctx, uid, bin, load: async () => kept, save: async (v) => { kept = v; } }) })); }
    const r = unpack(await roomDoes(x.run, m)); const go = async () => { clearTimeout(x.t); if (stopped) return; const ms = await x.run.tick(); if (ms && !stopped) { clearTimeout(x.t); x.t = setTimeout(go, ms); x.t.unref?.(); } }; clearTimeout(x.t); x.t = setTimeout(go, 20); return r; };
  return { wake, stop: async () => { stopped = true; for (const x of runs.values()) { clearTimeout(x.t); await x.run.shut(false).catch(() => {}); } } };
}
