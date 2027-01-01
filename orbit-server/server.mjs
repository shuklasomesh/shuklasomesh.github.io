// Orbit server: accounts, a SQLite database, link reading, transcription, job reviews,
// tailored resumes, "ask my second brain", reminders over Telegram, and the pain-point radar.
// Node 22.13+. The only package is the optional Anthropic SDK.
//
//   npm run orbit            (from the repo root)
//   open http://localhost:8787/orbit/
//
// Environment, all optional (see docs/ORBIT.md):
//   PORT, ORBIT_DATA, ORBIT_SECRET, ORBIT_ORIGINS, ALLOW_SIGNUP, TRUST_PROXY, TZ
//   ANTHROPIC_API_KEY                       Claude
//   ORBIT_MODEL (claude-opus-5-5)           job reviews, tailored resumes, resume import, blog drafts
//   ORBIT_FAST_MODEL (claude-haiku-5-5)     filing links and reels, Ask, radar scans
//   GEMINI_API_KEY, GEMINI_MODEL            transcribing reels, YouTube and voice notes
//   TELEGRAM_BOT_TOKEN, TELEGRAM_OWNER_ID   capture from your phone + reminders
//   REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET  Reddit for the radar (Hacker News needs nothing)

import http from 'node:http';
import fs from 'node:fs';
import dns from 'node:dns/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDb, makeRepo } from './db.mjs';
import { createPipeline, resumeOf } from './pipeline.mjs';
import { ask } from './brain.mjs';
import { importResume, normalizeResume, tailorResume, newVersionId } from './resume.mjs';
import { runRadar, DEFAULT_RADAR } from './radar.mjs';
import { reachRoute } from './reach.mjs';
import { createTelegram, createReminders } from './telegram.mjs';
import { transcribeVoice, explainAIError, hasAI } from './ai.mjs';
import { triage } from '../site/static/orbit/triage.js';
import { mailRoute } from './mail-in.mjs';
import { agentRoute, agentTick, keyedCapture, notify } from './agent.mjs';
import { googleReady } from './google.mjs';
import { connectBack, connectRoute, bskyClient } from './connect.mjs';
import { mingleRoute } from './mingle.mjs';
import { relayRoute } from './relay.mjs';
import { relayDoor } from './relay-places.mjs';
import { pennyRoute } from './penny.mjs';
import { patchRoute } from './patch.mjs';
import { profileRoute } from './profile-kit.mjs';
import { marketOpenRoute, marketRoute } from './market.mjs';
import { skillsRoute } from './skills.mjs';
import { browseRoute } from './browse.mjs';
import { insightRoute } from './insight.mjs';
import { mateMcp, matesRoute } from './mates.mjs';
import { siteOpenRoute, siteRoute } from './site.mjs';
import { mcpRoute } from './mcp.mjs';
import { ideaRoute } from './idea.mjs';
import { freeRoute, tapped } from './free.mjs';
import { yesRoute } from './yes.mjs';
import { consoleRoute } from './console.mjs';
import { toolClient } from './tools.mjs';
import { webFile } from './relay-web.mjs';
import { localGate } from './relay-gate.mjs';
import { localCloud } from './cloud.mjs';
import { withBrain } from './keys.mjs';
import { studioRoute } from './studio.mjs';
import { outreachRoute } from './outreach.mjs';
import { jobsRoute } from './jobs.mjs';
import { crewRoute, hireRoute } from './crew.mjs';
import { helloRoute, helloOwn } from './hello.mjs';
import { builderRoute, serveVersion, VERSION_HEADERS } from './builder.mjs';
import { workRoute, workTurn } from './work.mjs';
import { labRoute } from './lab.mjs';
import { squadRoute } from './squad.mjs';
import { growRoute } from './grow.mjs';
import { mailroomRoute } from './mailroom.mjs';
import { chiefRoute } from './chief.mjs';
import { waRoute, waHook, sendBatch } from './broadcast.mjs';
import { ourOrigin, sessionRoute } from './hosts.mjs';
import { pageRoute, servePage, PAGE_HEADERS } from './pages.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(here, '..', 'site', 'static', 'orbit');
const MAX_BODY = 256 * 1024, BIG_BODY = 12 * 1024 * 1024, MAX_ITEM = 96 * 1024, MAX_ITEMS = 20000;

const b64u = (b) => Buffer.from(b).toString('base64url');
const hmac = (secret, s) => crypto.createHmac('sha256', secret).update(s).digest('base64url');
const safeEq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const hashPassword = (pw) => { const salt = crypto.randomBytes(16); return 'scrypt$' + salt.toString('base64') + '$' + crypto.scryptSync(pw, salt, 64).toString('base64'); };
function checkPassword(pw, stored) {
  const [kind, salt, hash] = String(stored).split('$'); if (kind !== 'scrypt') return false;
  const got = crypto.scryptSync(pw, Buffer.from(salt, 'base64'), 64), want = Buffer.from(hash, 'base64');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
const env = (k, d) => (process.env[k] ?? d);
const truthy = (v) => v === true || v === 'true' || v === '1';

export function createOrbit(opts = {}) {
  const cfg = {
    dataDir: opts.dataDir ?? env('ORBIT_DATA', path.join(here, 'data')),
    origins: [].concat(opts.origins ?? env('ORBIT_ORIGINS', 'https://aicoworkerr.si,http://localhost:4321')).join(',').split(',').map((s) => s.trim()).filter(Boolean),
    allowSignup: truthy(opts.allowSignup ?? env('ALLOW_SIGNUP')),
    trustProxy: truthy(opts.trustProxy ?? env('TRUST_PROXY')),
    anthropicKey: opts.anthropicKey ?? env('ANTHROPIC_API_KEY', ''),
    ownerClaudeKey: opts.ownerClaudeKey ?? env('OWNER_ANTHROPIC_API_KEY', ''), agentModel: env('ORBIT_AGENT_MODEL', 'claude-opus-5-6'), workFor: opts.workFor ?? env('ORBIT_WORK_FOR', 'owner'), youtubeKey: opts.youtubeKey ?? env('YOUTUBE_API_KEY', ''),
    model: opts.model ?? env('ORBIT_MODEL', 'claude-opus-5-5'),
    fastModel: opts.fastModel ?? env('ORBIT_FAST_MODEL', 'claude-haiku-5-5'),
    cloudFor: opts.cloudFor || 'owner', cloudMinutes: opts.cloudMinutes || 10,
    geminiKey: opts.geminiKey ?? env('GEMINI_API_KEY', ''), geminiPaid: env('ORBIT_GEMINI_PAID', '') === '1',
    geminiModel: opts.geminiModel ?? env('GEMINI_MODEL', ''),
    geminiMainModel: opts.geminiMainModel ?? env('GEMINI_MAIN_MODEL', ''),
    geminiBase: opts.geminiBase ?? env('GEMINI_BASE_URL', ''),
    telegramToken: opts.telegramToken ?? env('TELEGRAM_BOT_TOKEN', ''),
    telegramOwner: opts.telegramOwner ?? env('TELEGRAM_OWNER_ID', ''),
    telegramBase: opts.telegramBase ?? env('TELEGRAM_BASE_URL', ''),
    redditId: opts.redditId ?? env('REDDIT_CLIENT_ID', ''),
    redditSecret: opts.redditSecret ?? env('REDDIT_CLIENT_SECRET', ''),
    ownSite: opts.ownSite ?? env('ORBIT_OWN_SITE', '') === 'on', portfolioUrl: opts.portfolioUrl ?? env('ORBIT_PORTFOLIO_URL', 'https://aicoworkerr.si'), connectOpen: opts.connectOpen ?? env('ORBIT_CONNECT_OPEN', ''), connectFetch: opts.connectFetch, socialWait: opts.socialWait, museBase: opts.museBase ?? env('MUSE_BASE_URL', ''),
    jobBoards: opts.jobBoards ?? env('ORBIT_JOB_BOARDS', ''),
    pagePrice: Math.round(Number(opts.pagePrice ?? env('ORBIT_PAGE_PRICE', '100')) * 100), razorpayKeyId: opts.razorpayKeyId ?? env('RAZORPAY_KEY_ID', ''), razorpaySecret: opts.razorpaySecret ?? env('RAZORPAY_KEY_SECRET', ''),
    googleId: opts.googleId ?? env('GOOGLE_CLIENT_ID', ''), googleSecret: opts.googleSecret ?? env('GOOGLE_CLIENT_SECRET', ''), googleChecked: truthy(opts.googleChecked ?? env('ORBIT_GOOGLE_CHECKED')), googleRead: truthy(opts.googleRead ?? env('ORBIT_GOOGLE_READ')), mailDomain: opts.mailDomain ?? env('ORBIT_MAIL_DOMAIN', ''),
    githubToken: opts.githubToken ?? env('GITHUB_TOKEN', ''), githubRepo: opts.githubRepo ?? env('GITHUB_REPO', 'shuklasomesh/shuklasomesh.github.io'),
    fetchImpl: opts.fetchImpl ?? fetch,
    resolveHost: async (host) => (await dns.lookup(host, { all: true })).map((x) => x.address), // what a link's name really points to
    allowPrivateFetch: !!opts.allowPrivateFetch, // tests only
    ...(opts.extra || {}),
  };
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  let secret = opts.secret ?? process.env.ORBIT_SECRET;
  if (!secret) {
    const f = path.join(cfg.dataDir, 'secret.key');
    if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString('base64'), { mode: 0o600 });
    secret = fs.readFileSync(f, 'utf8').trim();
  }
  const log = opts.log ?? ((m) => console.log(new Date().toISOString().slice(11, 19), m));
  const db = openDb(path.join(cfg.dataDir, 'orbit.db'));
  const repo = makeRepo(db);
  const pipeline = createPipeline({ repo, cfg, log, tell: (uid, msg) => notify(agent, uid, msg) });

  const profileFor = (uid) => { const r = repo.getResume(uid); return r?.summary ? `${r.name}, ${r.headline}. ${r.summary}` : 'a full-stack developer (Java, Spring Boot, React, AI agents and automations) in India'; };

  /* Server-side capture (Telegram): same rules as the app, then the pipeline. */
  function capture(uid, raw, source) {
    return triage(raw).map((t) => {
      const item = { id: crypto.randomUUID(), ...t, source: source === 'voice' || t.source === 'manual' ? source : t.source, ...(source === 'shortcut' ? { shared: true } : {}), status: 'inbox', done_steps: [], created_at: new Date().toISOString() };
      repo.insertServer(uid, item);
      if (item.url) pipeline.enqueue(uid, item.id);
      return item;
    });
  }
  const telegram = cfg.telegramToken && cfg.telegramOwner
    ? createTelegram({ cfg, repo, capture, ask: (q) => ask(cfg, repo, repo.firstUserId(), q), log })
    : null;
  // long jobs run here in the background, one step after another; the clock picks up what a restart cut off
  let closed = false; const chain = (what, turn) => async (uid, id) => { setImmediate(async () => { try { while (!closed && (await turn(agent, uid, id))); } catch (e) { if (!closed) log(what + ': ' + e.message); } }); };
  const agent = { cfg, repo, capture, profileFor, telegram, log, notify, startWork: chain('job', workTurn), startSend: chain('whatsapp', sendBatch), enqueue: async (u, i) => pipeline.enqueue(u, i), sign: (t) => hmac(secret, t), review: (uid, id, jd) => pipeline.runReview(uid, id, jd), plan: (uid, id) => pipeline.runPlan(uid, id, { force: true }) };
  const gate = localGate(agent); agent.wakeGate = (again) => gate.wake(again); // the open line to Discord
  const cloud = opts.cloudBin ? localCloud(agent, opts.cloudBin) : null; if (cloud) agent.wakeCloud = cloud.wake;
  const reminders = createReminders({ repo, telegram, notify: (uid, msg) => notify(agent, uid, msg), log });
  let agentTimer = null;

  const signToken = (uid) => { const p = b64u(JSON.stringify({ sub: uid, exp: Date.now() + 30 * 864e5 })); return p + '.' + hmac(secret, p); };
  function readToken(req) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''); if (!m) return null;
    const [p, sig] = m[1].split('.'); if (!p || !sig || !safeEq(sig, hmac(secret, p))) return null;
    try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.exp > Date.now() && db.prepare('SELECT 1 FROM users WHERE id = ?').get(d.sub) ? d.sub : null; } catch { return null; }
  }
  const hits = new Map();
  function limited(req, bucket, max, windowMs, everyone = false) {
    const ip = everyone ? 'all' : (cfg.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
    const key = bucket + ':' + ip, now = Date.now(); let h = hits.get(key);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    h.n++;
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return h.n > max;
  }

  const send = (res, status, body, extra = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };
  const fail = (res, status, error) => send(res, status, { error });
  async function readBody(req, limit = MAX_BODY) {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error('request too large'), { status: 413 }); chunks.push(c); }
    return Buffer.concat(chunks);
  }
  async function readJson(req, limit) {
    const b = await readBody(req, limit);
    try { return b.length ? JSON.parse(b.toString()) : {}; } catch { throw Object.assign(new Error('bad json'), { status: 400 }); }
  }

  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.css': 'text/css' };
  function serveStatic(res, pathname) {
    const rel = pathname.replace(/^\/orbit\/?/, '') || 'index.html';
    const file = path.join(appDir, path.normalize(rel));
    if (!file.startsWith(appDir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return fail(res, 404, 'not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(fs.readFileSync(file));
  }

  /* Run an AI-backed handler and turn failures into clear messages. */
  const aiCall = async (res, fn) => {
    try { return send(res, 200, await fn()); }
    catch (e) { const x = explainAIError(e); return fail(res, x.status, x.error); }
  };

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && cfg.origins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, x-orbit-key'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const url = new URL(req.url, 'http://x'); const p = url.pathname; const M = req.method;
    try {
      const pm = /^\/p\/([a-z0-9-]{1,40})\/?$/.exec(p);
      if (pm && M === 'GET') { const r = await servePage(agent, pm[1], { via: url.searchParams.get('via') || '', ua: req.headers['user-agent'] || '' }); res.writeHead(r.status, { ...PAGE_HEADERS, 'X-Robots-Tag': 'noindex' }); return res.end(r.html); }
      if (p.startsWith('/v/') && M === 'GET') { const v = await serveVersion(agent, p, { ua: req.headers['user-agent'], own: /[?&]me\b/.test(req.url) }); if (v) { res.writeHead(v.status, VERSION_HEADERS); return res.end(v.html); } }
      if (M === 'GET' && p.startsWith('/b/')) { const f = await webFile(agent, p, (cfg.trustProxy ? 'https://' : 'http://') + (req.headers.host || 'localhost:8787')); if (f) { res.writeHead(f.status, f.headers); return res.end(f.body); } }
      if (p.startsWith('/s/')) { if (limited(req, 'sample', 120, 60 * 60_000)) return fail(res, 429, 'slow down'); const r = await (await import('./bridge.mjs')).sampleRoute(agent, { p, M }); if (r) { res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(await r.text()); } }
      if (!p.startsWith('/api/')) {
        if (p === '/' || p.startsWith('/desk')) { res.writeHead(302, { Location: '/orbit/' + url.search }); return res.end(); }
        if (p.startsWith('/orbit') && M === 'GET') return serveStatic(res, p);
        return fail(res, 404, 'not found');
      }

      if (p === '/api/health' && M === 'GET') {
        return send(res, 200, { orbit: true, desk: true, signup: cfg.allowSignup || repo.userCount() === 0, ai: hasAI(cfg), transcribe: !!cfg.geminiKey, telegram: !!telegram, reddit: !!(cfg.redditId && cfg.redditSecret), push: true, publish: !!cfg.githubToken, google: googleReady(cfg) });
      }

      if (p.startsWith('/api/wa-hook/') && (M === 'GET' || M === 'POST')) {
        if (limited(req, 'wahook', 6000, 60 * 60_000)) return fail(res, 429, 'slow down');
        const r = await waHook(agent, { p, M, query: url.searchParams, raw: M === 'POST' ? await readBody(req) : null, signature: req.headers['x-hub-signature-256'] });
        if (!r) return fail(res, 404, 'not found'); res.writeHead(r.status, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' }); return res.end(r.text);
      }

      if (p === '/api/tap' && M === 'POST') { // a button on a notification: signed, for one thing, for one day
        if (limited(req, 'tap', 60, 60 * 60_000)) return fail(res, 429, 'slow down');
        try { return send(res, 200, { said: await tapped(agent, (await readJson(req, 4096)).t) }); } catch (e) { return fail(res, e.status || 500, e.status ? e.message : 'That did not work. Open the app.'); }
      }
      if (p.startsWith('/api/relay/')) {
        const r = await relayDoor(agent, { p, M, raw: () => readBody(req), h: (k) => String(req.headers[k] || ''), query: url.searchParams, origin: (cfg.trustProxy ? 'https://' : 'http://') + (req.headers.host || 'localhost:8787'), ip: (cfg.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?' });
        return r ? send(res, r.status, r.body) : fail(res, 404, 'not found');
      }


      /* Google sends the browser back here after "Allow" */
      const home = M === 'GET' && connectBack(cfg, p, url.searchParams); if (home) { res.writeHead(302, { Location: home, 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' }); return res.end(); }
      if (p === '/api/tools/client.json' && M === 'GET') return send(res, 200, toolClient((cfg.trustProxy ? 'https://' : 'http://') + (req.headers.host || 'localhost:8787')));
      if (p === '/api/connect/bluesky/client.json' && M === 'GET') return send(res, 200, await bskyClient(agent, (cfg.trustProxy ? 'https://' : 'http://') + (req.headers.host || 'localhost:8787')));

      /* Shortcuts, Siri and anything else that holds the owner's key: save without opening the app */
      const inKey = /^\/api\/in(?:\/(ok_[0-9a-f]{48}))?$/.exec(p);
      if (inKey && M === 'POST') {
        if (limited(req, 'in', 120, 60 * 60_000)) return fail(res, 429, 'slow down');
        const type = String(req.headers['content-type'] || '');
        const r = await keyedCapture(agent, { key: inKey[1] || req.headers['x-orbit-key'], type, bytes: await readBody(req, /^(audio|video)\//.test(type) ? BIG_BODY : 64 * 1024) });
        return send(res, r.status, r.body);
      }

      if (p === '/api/session') {
        if (limited(req, 'session', 240, 10 * 60_000)) return fail(res, 429, 'slow down');
        const r = await sessionRoute({ M, ours: !req.headers.origin || ourOrigin(req.headers.origin, cfg, 'aicoworkerr.si'), bearer: /^Bearer ([\w.-]+)$/.exec(req.headers.authorization || '')?.[1], cookies: req.headers.cookie, valid: (t) => readToken({ headers: { authorization: 'Bearer ' + t } }), body: M === 'POST' ? await readJson(req) : null });
        return send(res, r.status, r.body, r.cookie ? { 'set-cookie': r.cookie } : {});
      }

      if ((p === '/api/signup' || p === '/api/login') && M === 'POST') {
        if (limited(req, 'auth', 10, 10 * 60_000)) return fail(res, 429, 'too many attempts, wait a few minutes');
        const { email: raw, password } = await readJson(req);
        const email = String(raw || '').trim().toLowerCase(); const pw = String(password || '');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return fail(res, 400, 'enter a valid email');
        if (p === '/api/signup') {
          if (!cfg.allowSignup && repo.userCount() > 0) return fail(res, 403, 'sign-ups are closed');
          if (pw.length < 8 || pw.length > 200) return fail(res, 400, 'password must be at least 8 characters');
          if (repo.q.userByEmail.get(email)) return fail(res, 409, 'that email already has an account');
          const r = repo.q.addUser.run(email, hashPassword(pw));
          return send(res, 201, { token: signToken(Number(r.lastInsertRowid)), email });
        }
        const u = repo.q.userByEmail.get(email);
        // hash either way so the timing does not reveal which emails exist
        const ok = checkPassword(pw, u ? u.pass_hash : 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64'));
        if (!u || !ok) return fail(res, 401, 'wrong email or password');
        return send(res, 200, { token: signToken(u.id), email });
      }

      /* anyone may draft a coworker, or ask for one to be built, before making an account */
      const hi = await helloRoute(agent, { p, M, limit: (b, n, ms) => limited(req, b, n, ms), notify }); if (hi) return (res.writeHead(204), res.end());
      const hr = await hireRoute(agent, { p, M, json: () => readJson(req, 32 * 1024), limit: (b, n, ms, all) => limited(req, b, n, ms, all), notify });
      if (hr) return send(res, hr.status, hr.body);
      const mc = await mcpRoute(agent, { p, M, json: () => readJson(req, 32 * 1024), limit: (b, n, ms, all) => limited(req, b, n, ms, all) }); if (mc) return mc.body === undefined ? (res.writeHead(mc.status), res.end()) : send(res, mc.status, mc.body); // another AI asks
      const so = await siteOpenRoute(agent, { p, M, json: () => readJson(req, 4 * 1024), limit: (b, n, ms, all) => limited(req, b, n, ms, all) }); // or have a website looked at
      if (so) return send(res, so.status, so.body);
      const mm = await mateMcp(agent, { p, M, auth: req.headers.authorization || '', json: () => readJson(req, 32 * 1024) }); if (mm) return mm.body === undefined ? (res.writeHead(mm.status), res.end()) : send(res, mm.status, mm.body); // the person's own agents, each with its own address
      const mo = await marketOpenRoute(agent, { p, M }); // the marketplace is open to everybody
      if (mo) return send(res, mo.status, mo.body);

      const uid = readToken(req);
      if (!uid) return fail(res, 401, 'sign in first');
      { const ls = repo.getSetting(uid, 'last_seen', null); if (!ls || Date.now() - Date.parse(ls) > 15 * 60_000) repo.setSetting(uid, 'last_seen', new Date().toISOString()); }
      const aiLimited = () => String(uid) !== String(repo.firstUserId()) && limited(req, 'ai', 150, 60 * 60_000);

      const here = (cfg.trustProxy ? 'https://' : 'http://') + (req.headers.host || 'localhost:8787');
      const own = await withBrain(agent, uid); // this person's own Claude or Muse, when they connected one
      const cn = await connectRoute(own, { p, M, uid, json: () => readJson(req, 16 * 1024), origin: here });
      if (cn) return send(res, cn.status, cn.body);
      const ma = await mailRoute(own, { p, M, uid });
      if (ma) return send(res, ma.status, ma.body);
      const mg = await mingleRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 64 * 1024) });
      if (mg) return send(res, mg.status, mg.body);
      const rl = await relayRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 128 * 1024), origin: here });
      if (rl) return send(res, rl.status, rl.body);
      const pn = await pennyRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 1024 * 1024) });
      if (pn) return send(res, pn.status, pn.body);
      const pk = await profileRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 64 * 1024) });
      if (pk) return send(res, pk.status, pk.body);
      const sk = await skillsRoute(own, { p, M, uid, json: () => readJson(req, 8 * 1024) }); if (sk) return send(res, sk.status, sk.body);
      const mk = await marketRoute(own, { p, M, uid, json: () => readJson(req, 32 * 1024) });
      if (mk) return send(res, mk.status, mk.body);
      const it = await insightRoute(own, { p, M, uid, json: () => readJson(req, 16 * 1024) });
      if (it) return send(res, it.status, it.body);
      const bw = await browseRoute(own, { p, M, uid, json: () => readJson(req, 768 * 1024) });
      if (bw) return send(res, bw.status, bw.body);
      const mr = await matesRoute(own, { p, M, uid, json: () => readJson(req, 32 * 1024), origin: here });
      if (mr) return send(res, mr.status, mr.body);
      const pt = await patchRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 64 * 1024), origin: here });
      if (pt) return send(res, pt.status, pt.body);
      const st = await siteRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 64 * 1024) });
      if (st) return send(res, st.status, st.body);
      const id = await ideaRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 32 * 1024) });
      if (id) return send(res, id.status, id.body);
      const ys = (await yesRoute(own, { p, M, uid, json: () => readJson(req, 1024) })) || (await consoleRoute(own, { p, M, uid, json: () => readJson(req, 1024) })); if (ys) return send(res, ys.status, ys.body);
      const fr = await freeRoute(own, { p, M, uid, json: () => readJson(req, 8 * 1024) });
      if (fr) return send(res, fr.status, fr.body);
      const sr = await studioRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 64 * 1024), explain: explainAIError });
      if (sr) return send(res, sr.status, sr.body);
      const re = await reachRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 64 * 1024) });
      if (re) return send(res, re.status, re.body);
      const or = await outreachRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 64 * 1024), explain: explainAIError });
      if (or) return send(res, or.status, or.body);
      const pr = await pageRoute(own, { p, M, uid, json: () => readJson(req, 16 * 1024) });
      if (pr) return send(res, pr.status, pr.body);
      const jr = await jobsRoute(own, { p, M, uid, json: () => readJson(req, 16 * 1024) });
      if (jr) return send(res, jr.status, jr.body);
      const br = await builderRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 16 * 1024) });
      if (br) return send(res, br.status, br.body);
      const cr = await crewRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 64 * 1024), origin: here });
      if (cr) return send(res, cr.status, cr.body);
      const wctx = { ...own, aiLimited: () => aiLimited() };
      const wr = (await growRoute(wctx, { p, M, uid, json: () => readJson(req, 256 * 1024) })) || (await helloOwn(wctx, { p, M, uid, json: () => readJson(req, 4 * 1024) })) || (await mailroomRoute(wctx, { p, M, uid, json: () => readJson(req, 64 * 1024) })) || (await chiefRoute(wctx, { p, M, uid, json: () => readJson(req, 64 * 1024) })) || (await workRoute(wctx, { p, M, uid, json: (max = 64 * 1024) => readJson(req, max), origin: here })) || (await squadRoute(wctx, { p, M, uid, json: () => readJson(req, 16 * 1024) })) || (await labRoute(wctx, { p, M, uid, json: () => readJson(req, 16 * 1024) })) || (await waRoute(wctx, { p, M, uid, json: () => readJson(req, 512 * 1024), origin: here }));
      if (wr) return send(res, wr.status, wr.body);
      const ar = await agentRoute({ ...own, aiLimited: () => aiLimited() }, { p, M, uid, json: () => readJson(req, 128 * 1024), origin: here });
      if (ar) return send(res, ar.status, ar.body);

      /* ---- items ---- */
      if (p === '/api/items' && M === 'GET') return send(res, 200, repo.list(uid));
      let m = /^\/api\/items\/([\w-]{8,64})(?:\/(enrich|review|blog|plan))?$/.exec(p);
      if (m && !m[2] && M === 'PUT') {
        const body = await readJson(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(res, 400, 'item must be an object');
        if (JSON.stringify(body).length > MAX_ITEM) return fail(res, 413, 'item too large');
        if (!repo.get(uid, m[1]) && repo.count(uid) >= MAX_ITEMS) return fail(res, 409, 'item limit reached');
        const r = repo.putFromClient(uid, m[1], body);
        if (!r.ok) return fail(res, r.status, 'id is taken');
        if (r.created && r.data.url) pipeline.enqueue(uid, m[1]);
        return send(res, 200, { ok: true, item: r.data });
      }
      if (m && !m[2] && M === 'GET') { const it = repo.get(uid, m[1]); return it ? send(res, 200, it) : fail(res, 404, 'not found'); }
      if (m && !m[2] && M === 'DELETE') { repo.del(uid, m[1]); return send(res, 200, { ok: true }); }
      if (m && m[2] === 'enrich' && M === 'POST') {
        if (!repo.get(uid, m[1])) return fail(res, 404, 'not found');
        repo.patchServer(uid, m[1], { enrich: { retries: 0, repairs: 0, status: 'reading', at: new Date().toISOString() } });
        pipeline.enqueue(uid, m[1]); return send(res, 202, { ok: true });
      }
      if (m && m[2] === 'review' && M === 'POST') {
        if (aiLimited()) return fail(res, 429, 'AI limit reached for this hour');
        const { jd_text } = await readJson(req, 64 * 1024);
        if (!repo.get(uid, m[1])) return fail(res, 404, 'not found');
        return aiCall(res, async () => ({ review: await pipeline.runReview(uid, m[1], jd_text) }));
      }
      if (m && m[2] === 'plan' && M === 'POST') {
        if (aiLimited()) return fail(res, 429, 'AI limit reached for this hour');
        if (!repo.get(uid, m[1])) return fail(res, 404, 'not found');
        return aiCall(res, async () => ({ plan: await pipeline.runPlan(uid, m[1], { force: true }) }));
      }

      /* ---- search and ask ---- */
      if (p === '/api/search' && M === 'GET') {
        const words = [url.searchParams.get('q') || ''];
        let r = repo.search(uid, words, { any: false, limit: 50 });
        if (!r.length) r = repo.search(uid, words, { any: true, limit: 50 });
        return send(res, 200, r.map(({ id, snip }) => ({ id, snip })));
      }
      if (p === '/api/ask' && M === 'POST') {
        if (aiLimited()) return fail(res, 429, 'AI limit reached for this hour');
        const { question } = await readJson(req);
        if (!String(question || '').trim()) return fail(res, 400, 'ask something');
        return aiCall(res, () => ask(own.cfg, repo, uid, question));
      }

      /* ---- voice notes from the app ---- */
      if (p === '/api/voice' && M === 'POST') {
        if (aiLimited()) return fail(res, 429, 'AI limit reached for this hour');
        const mime = String(req.headers['content-type'] || 'audio/webm').split(';')[0];
        if (!/^(audio|video)\//.test(mime)) return fail(res, 415, 'send audio');
        const bytes = await readBody(req, BIG_BODY);
        return aiCall(res, () => transcribeVoice(own.cfg, { bytes, mime }));
      }

      /* ---- resume ---- */
      if (p === '/api/resume' && M === 'GET') return send(res, 200, { resume: repo.getResume(uid), owner: String(uid) === String(repo.firstUserId()) });
      if (p === '/api/resume' && M === 'PUT') {
        const { resume } = await readJson(req); const n = normalizeResume(resume);
        if (!n.name) return fail(res, 400, 'the resume needs a name');
        repo.setResume(uid, n); return send(res, 200, { resume: n });
      }
      if (p === '/api/resume/import' && M === 'POST') {
        if (aiLimited()) return fail(res, 429, 'AI limit reached for this hour');
        const { pdf_base64, text } = await readJson(req, BIG_BODY);
        if (!pdf_base64 && !String(text || '').trim()) return fail(res, 400, 'send a PDF or the resume text');
        return aiCall(res, async () => ({ resume: await importResume(own.cfg, { pdfBase64: pdf_base64, text }) }));
      }
      if (p === '/api/resume/versions' && M === 'GET') return send(res, 200, repo.listVersions(uid));
      if (p === '/api/resume/versions' && M === 'POST') {
        if (aiLimited()) return fail(res, 429, 'AI limit reached for this hour');
        const { item_id, instructions, jd_text } = await readJson(req, 64 * 1024);
        const master = await resumeOf(repo, uid);
        const item = item_id ? repo.get(uid, item_id) : null;
        const en = item?.enrich || {};
        const jd = jd_text || [en.title, en.author, en.caption, en.page_text, item?.text].filter(Boolean).join('\n\n');
        if (!jd.trim()) return fail(res, 400, 'no job text to tailor for');
        return aiCall(res, async () => {
          const { updated_at, ...mst } = master;
          const t = await tailorResume(own.cfg, { master: mst, jd, review: item?.review, instructions });
          const label = [item?.review?.role, item?.review?.company].filter(Boolean).join(' · ') || item?.title || 'Tailored';
          return repo.addVersion(uid, { id: newVersionId(), item_id: item?.id, label, data: t.resume, notes: [...t.notes, ...t.warnings.map((w) => '⚠ ' + w)] });
        });
      }
      m = /^\/api\/resume\/versions\/(v[0-9a-f]{12})(?:\/(revise))?$/.exec(p);
      if (m && !m[2] && M === 'GET') { const v = repo.getVersion(uid, m[1]); return v ? send(res, 200, v) : fail(res, 404, 'not found'); }
      if (m && !m[2] && M === 'PUT') {
        const v = repo.getVersion(uid, m[1]); if (!v) return fail(res, 404, 'not found');
        const { resume, label } = await readJson(req);
        repo.setVersion(uid, m[1], normalizeResume(resume), v.notes, String(label || v.label).slice(0, 120));
        return send(res, 200, repo.getVersion(uid, m[1]));
      }
      if (m && !m[2] && M === 'DELETE') { repo.delVersion(uid, m[1]); return send(res, 200, { ok: true }); }
      if (m && m[2] === 'revise' && M === 'POST') {
        if (aiLimited()) return fail(res, 429, 'AI limit reached for this hour');
        const v = repo.getVersion(uid, m[1]); if (!v) return fail(res, 404, 'not found');
        const { instructions } = await readJson(req);
        if (!String(instructions || '').trim()) return fail(res, 400, 'say what to change');
        const master = await resumeOf(repo, uid);
        const { updated_at, ...mst } = master;
        const item = v.item_id ? repo.get(uid, v.item_id) : null; const en = item?.enrich || {};
        const jd = [en.title, en.author, en.caption, en.page_text, item?.text].filter(Boolean).join('\n\n');
        return aiCall(res, async () => {
          const t = await tailorResume(own.cfg, { master: mst, current: v.data, jd, review: item?.review, instructions });
          repo.setVersion(uid, m[1], t.resume, [...t.notes, ...t.warnings.map((w) => '⚠ ' + w)], v.label);
          return repo.getVersion(uid, m[1]);
        });
      }

      /* ---- radar ---- */
      if (p === '/api/radar/settings' && M === 'GET') return send(res, 200, { ...DEFAULT_RADAR, ...repo.getSetting(uid, 'radar', {}) });
      if (p === '/api/radar/settings' && M === 'PUT') {
        const b = await readJson(req); const list = (x, n) => [].concat(x || []).map((s) => String(s).trim()).filter(Boolean).slice(0, n);
        const s = { subreddits: list(b.subreddits, 15).map((x) => x.replace(/^r\//, '')), queries: list(b.queries, 15), hn_queries: list(b.hn_queries, 8), days: Math.min(30, Math.max(1, b.days | 0 || 7)) };
        repo.setSetting(uid, 'radar', s); return send(res, 200, s);
      }
      if (p === '/api/radar/scan' && M === 'POST') {
        if (limited(req, 'radar', 6, 60 * 60_000)) return fail(res, 429, 'radar limit reached for this hour');
        return aiCall(res, async () => {
          const r = await runRadar(own, uid);
          return { added: r.added.length, clients: r.clients.length, checked: r.checked, errors: r.errors, by_source: r.bySource, places: r.places };
        });
      }

      if (p === '/api/triage/rules' && M === 'POST') { const b = await readJson(req); return send(res, 200, triage(String(b.text ?? '').slice(0, 4000))); }
      return fail(res, 404, 'not found');
    } catch (e) {
      if (e.status) return fail(res, e.status, e.message);
      log('error: ' + (e.stack || e.message));
      return fail(res, 500, 'server error');
    }
  });

  return {
    server, db, repo, cfg, pipeline, telegram, reminders, capture, agent,
    start() {
      if (telegram) telegram.start();
      reminders.start(); gate.wake();
      agentTimer = setInterval(() => agentTick(agent).then((d) => d.length && log('agent: ' + d.join(', '))).catch((e) => log('agent: ' + e.message)), 5 * 60_000);
    },
    close: () => new Promise((r) => { closed = true; telegram?.stop(); reminders.stop(); gate.stop(); cloud?.stop(); clearInterval(agentTimer); server.close(() => { db.close(); r(); }); server.closeAllConnections(); }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT) || 8787;
  const orbit = createOrbit();
  orbit.server.listen(port, () => {
    const c = orbit.cfg;
    console.log(`Orbit on http://localhost:${port}/orbit/`);
    console.log(`  data: ${c.dataDir}`);
    console.log(`  sign-ups: ${c.allowSignup ? 'open' : 'first account only'}`);
    console.log(`  AI: ${c.anthropicKey ? 'Claude (' + c.fastModel + ' / ' + c.model + ') + Gemini for video' : c.geminiKey ? 'Gemini for everything' : 'off'} · transcription: ${c.geminiKey ? 'Gemini' : 'off'} · Telegram: ${orbit.telegram ? 'on' : 'off'} · Reddit: ${c.redditId ? 'signed in' : 'public pages only'}`);
    orbit.start();
  });
}
