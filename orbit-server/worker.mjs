// Orbit on Cloudflare: the same API as server.mjs, running as a Worker with D1 (SQLite),
// Workflows for the long steps (reading links, transcribing reels, Claude), a cron for reminders,
// and a webhook for Telegram. The app itself stays on aicoworkerr.si/orbit/ and calls this.
import { WorkflowEntrypoint } from 'cloudflare:workers';
import { makeD1Repo } from './d1.mjs';
import { retryAt, makeSteps, resumeOf } from './pipeline.mjs';
import { ask } from './brain.mjs';
import { importResume, normalizeResume, tailorResume, newVersionId } from './resume.mjs';
import { runRadar, DEFAULT_RADAR } from './radar.mjs';
import { reachRoute } from './reach.mjs';
import { createTelegram, createReminders } from './telegram.mjs';
import { transcribeVoice, speakText, explainAIError, hasAI } from './ai.mjs';
import { triage } from '../site/static/orbit/triage.js';
import { mailRoute, mailIn } from './mail-in.mjs';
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
import { gateClass } from './relay-gate.mjs';
import { roomClass, cloudWaker } from './cloud.mjs';
import { brainKeys } from './keys.mjs';
import { studioRoute, autoApplyPack, runIntent } from './studio.mjs';
import { outreachRoute } from './outreach.mjs';
import { jobsRoute } from './jobs.mjs';
import { crewRoute, hireRoute } from './crew.mjs';
import { helloPage, helloRoute, helloOwn } from './hello.mjs';
import { builderRoute, serveVersion, makeVersion, visitSites, wantsVisit, VERSION_HEADERS } from './builder.mjs';
import { workRoute, workTurn } from './work.mjs';
import { labRoute } from './lab.mjs';
import { squadRoute } from './squad.mjs';
import { growRoute } from './grow.mjs';
import { mailroomRoute } from './mailroom.mjs';
import { chiefRoute } from './chief.mjs';
import { waRoute, waHook, sendBatch } from './broadcast.mjs';
import { appPage, isHost, ourOrigin, sessionRoute } from './hosts.mjs';
import { pageRoute, servePage, handleFromHost, pageDomain, RESERVED, PAGE_HEADERS } from './pages.mjs';

const MAX_BODY = 256 * 1024, BIG_BODY = 12 * 1024 * 1024, MAX_ITEM = 96 * 1024, MAX_ITEMS = 20000;

function cfgFrom(env) {
  return {
    anthropicKey: env.ANTHROPIC_API_KEY || '', anthropicBase: env.ANTHROPIC_BASE_URL || '',
    model: env.ORBIT_MODEL || 'claude-opus-5-5', fastModel: env.ORBIT_FAST_MODEL || 'claude-haiku-5-5',
    cloudFor: env.ORBIT_CLOUD_FOR || 'owner', cloudMinutes: env.ORBIT_CLOUD_MINUTES || 10,
    geminiKey: env.GEMINI_API_KEY || '', geminiPaid: env.ORBIT_GEMINI_PAID === '1', // set this once billing is on: Google then no longer learns from what is sent
    geminiModel: env.GEMINI_MODEL || '', geminiMainModel: env.GEMINI_MAIN_MODEL || '', geminiBase: env.GEMINI_BASE_URL || '', geminiUpload: true,
    cfAI: env.AI || null, log: console.log, // Cloudflare's own AI: takes over when the free Gemini questions are used up
    telegramToken: env.TELEGRAM_BOT_TOKEN || '', telegramOwner: env.TELEGRAM_OWNER_ID || '', telegramBase: env.TELEGRAM_BASE_URL || '', joinWait: env.JOIN_WAIT == null ? 4000 : Number(env.JOIN_WAIT),
    redditId: env.REDDIT_CLIENT_ID || '', redditSecret: env.REDDIT_CLIENT_SECRET || '', redditSkipPublic: true,
    ownSite: env.ORBIT_OWN_SITE === 'on', portfolioUrl: env.ORBIT_PORTFOLIO_URL || 'https://aicoworkerr.si', connectOpen: env.ORBIT_CONNECT_OPEN || '', socialWait: env.ORBIT_SOCIAL_WAIT ? Number(env.ORBIT_SOCIAL_WAIT) : undefined, museModel: env.MUSE_MODEL || '',
    pageDomain: env.ORBIT_PAGE_DOMAIN || 'aicoworkerr.si',
    jobBoards: env.ORBIT_JOB_BOARDS || '', // 'off', or 'gh:slug:Company,lv:slug:Company' to replace the default list
    // ₹ to publish a page (once); Razorpay keys turn the checkout on. RAZORPAY_KEY_SECRET is a secret, never a var
    pagePrice: Math.round(Number(env.ORBIT_PAGE_PRICE ?? 100) * 100), razorpayKeyId: env.RAZORPAY_KEY_ID || '', razorpaySecret: env.RAZORPAY_KEY_SECRET || '',
    pagesLive: env.ORBIT_PAGES_LIVE === '1', // set once *.aicoworkerr.si points at this Worker
    // handles served from another site, e.g. "somesh=https://aicoworkerr.si/somesh/" (comma separated)
    pageProxy: Object.fromEntries(String(env.ORBIT_PAGE_PROXY || '').split(',').map((x) => x.trim().split('=')).filter(([h, u]) => h && /^https:\/\//.test(u || '')).map(([h, u]) => [h.toLowerCase(), u])),
    googleId: env.GOOGLE_CLIENT_ID || '', googleSecret: env.GOOGLE_CLIENT_SECRET || '', googleChecked: env.ORBIT_GOOGLE_CHECKED === '1', googleRead: env.ORBIT_GOOGLE_READ === '1', // set this once Google has allowed reading for everybody
    mailDomain: String(env.ORBIT_MAIL_DOMAIN || '').trim(), // set this once Email Routing sends todo@<domain> here
    apiOrigin: String(env.ORBIT_API_ORIGIN || '').replace(/\/+$/, ''), // the one address every platform sends people back to
    githubToken: env.GITHUB_TOKEN || '', githubRepo: env.GITHUB_REPO || 'shuklasomesh/shuklasomesh.github.io',
    fetchImpl: (...a) => fetch(...a), allowPrivateFetch: env.ALLOW_PRIVATE_FETCH === '1', resolveHost: null,
    // whole jobs (work.mjs): the owner's own Claude key, used for the owner's jobs only, never for other people who sign up
    ownerClaudeKey: env.OWNER_ANTHROPIC_API_KEY || '', agentModel: env.ORBIT_AGENT_MODEL || 'claude-opus-5-6', workFor: env.ORBIT_WORK_FOR || 'owner', youtubeKey: env.YOUTUBE_API_KEY || '',
    turnFetches: Number(env.ORBIT_TURN_FETCHES) || 40, // Cloudflare's free plan allows about 50 outside requests in one run; the paid plan 10,000
    owner: String(env.ORBIT_OWNER_EMAIL || '').trim().toLowerCase(),
    openSignup: env.ORBIT_SIGNUP === 'open', // anyone can create an account; the owner keeps the owner-only parts
    origins: String(env.ORBIT_ORIGINS || 'https://aicoworkerr.si').split(',').map((s) => s.trim()).filter(Boolean),
  };
}

/* ---------------- small crypto helpers (Web Crypto; cheap on CPU) ---------------- */
const enc = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
const sameText = (a, b) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
/* Passwords: HMAC with a server-only secret (ORBIT_SECRET) and a per-user salt. A leaked database alone
   cannot be cracked without the secret, and guessing online is rate limited. Slow hashes do not fit the
   free plan's 10 ms CPU budget, which is why it is a keyed hash instead. */
const hashPassword = async (secret, pw) => { const salt = b64u(crypto.getRandomValues(new Uint8Array(16))); return `hmac$${salt}$${await hmac(secret, salt + ':' + pw)}`; };
const checkPassword = async (secret, pw, stored) => { const [kind, salt, h] = String(stored).split('$'); return kind === 'hmac' && sameText(await hmac(secret, salt + ':' + pw), h); };

/* ---------------- request helpers ---------------- */
/* A handle whose page lives on another site (the owner's hand-made portfolio): "/" maps to that page,
   anything else (images, blog, feeds) to the same path on that site. */
async function proxyPage(base, path, search) {
  const b = new URL(base);
  const target = path === '/' ? b.href : /^\/(details|services)\/?$/.test(path) ? b.href + path.replace(/\//g, '') + '/' : b.origin + path + (search || '');
  const r = await fetch(target, { redirect: 'manual', cf: { cacheTtl: 60 } });
  const h = new Headers();
  for (const k of ['content-type', 'cache-control', 'last-modified', 'etag']) { const v = r.headers.get(k); if (v) h.set(k, v); }
  if (/html/.test(h.get('content-type') || '')) h.set('cache-control', 'public, max-age=60, must-revalidate'); // a new version of the page must show at once, not after hours
  const loc = r.headers.get('location');
  if (loc) { const l = new URL(loc, target); h.set('location', l.origin === b.origin ? l.pathname + l.search : l.href); }
  h.set('x-content-type-options', 'nosniff');
  return new Response(r.body, { status: r.status, headers: h });
}
const json = (status, body, cors) => new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...cors } });
async function readBody(req, limit = MAX_BODY) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > limit) throw Object.assign(new Error('request too large'), { status: 413 });
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length > limit) throw Object.assign(new Error('request too large'), { status: 413 });
  return buf;
}
async function readJson(req, limit) {
  const b = await readBody(req, limit);
  try { return b.length ? JSON.parse(new TextDecoder().decode(b)) : {}; } catch { throw Object.assign(new Error('bad json'), { status: 400 }); }
}

/* Cloudflare does not let a Worker reach its own addresses over the network (it gets a 522). A page we serve ourselves is read from here instead. */
export function ownPages(app, base = (u, o) => fetch(u, o)) {
  return async (input, init) => {
    const u = new URL(input.url || input); const sub = handleFromHost(u.host, pageDomain(app.cfg)); if (!sub || RESERVED.has(sub)) return base(input, init);
    if (app.cfg.pageProxy[sub]) return proxyPage(app.cfg.pageProxy[sub], u.pathname, u.search);
    if (u.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } }); if (u.pathname !== '/') return Response.redirect(u.origin + '/', 302);
    const r = await servePage(app, sub, { url: u.origin + '/' }); return new Response(r.html, { status: r.status, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
}
function setup(env) {
  if (!env.ORBIT_SECRET) throw new Error('ORBIT_SECRET is not set');
  const cfg = cfgFrom(env);
  const repo = makeD1Repo(env.DB);
  cfg.fetchImpl = ownPages({ cfg, repo });
  cfg.aiStore = { out: () => repo.aiOut(), mark: (m, until) => repo.markAiOut(m, until) };
  const steps = makeSteps({ repo, cfg, tell: (uid, msg) => notify(agent, uid, msg) });
  const enqueue = (uid, id) => env.ENRICH.create({ params: { uid, id } });
  const profileFor = async (uid) => { const r = await repo.getResume(uid); return r?.summary ? `${r.name}, ${r.headline}. ${r.summary}` : String(uid) === String(await repo.firstUserId()) ? 'a full-stack developer (Java, Spring Boot, React, AI agents and automations) in India' : 'a person who uses Orbit to keep their links, ideas, learning and job search in one place'; };
  async function capture(uid, raw, source) {
    const out = [];
    for (const t of triage(raw)) {
      const item = { id: crypto.randomUUID(), ...t, source: source === 'voice' || t.source === 'manual' ? source : t.source, ...(source === 'shortcut' ? { shared: true } : {}), status: 'inbox', done_steps: [], created_at: new Date().toISOString() };
      await repo.insertServer(uid, item);
      if (item.url || (hasAI(cfg) && String(item.text || '').trim().length > 12)) await enqueue(uid, item.id);
      out.push(item);
    }
    return out;
  }
  const telegram = cfg.telegramToken && cfg.telegramOwner
    ? createTelegram({ cfg, repo, capture, ask: async (q) => ask(cfg, repo, await repo.firstUserId(), q), talk: async (uid, t) => { const r = await (await import('./grow.mjs')).hear(agent, uid, t); return r.say || 'Noted.'; }, log: console.log })
    : null;
  const agent = { cfg, repo, capture, profileFor, telegram, enqueue, sign: (t) => hmac(env.ORBIT_SECRET, t), log: console.log, notify, startWork: (uid, run) => env.ENRICH.create({ params: { uid, run } }), startSend: (uid, send) => env.ENRICH.create({ params: { uid, send } }), review: (uid, id, jd) => steps.review(uid, id, jd), plan: (uid, id) => steps.plan(uid, id, { force: true }), aiLimited: async (uid) => repo.limited('ai:' + uid, String(uid) === String(await repo.firstUserId()) ? 150 : 60, 60 * 60_000) };
  // the open line to Discord lives in one Durable Object; waking it twice does no harm
  agent.wakeGate = async (again) => { if (env.GATE) await env.GATE.get(env.GATE.idFromName('discord')).fetch('https://gate/' + (again ? 'again' : 'wake')).catch((e) => console.log('discord line: ' + e.message)); };
  if (env.ROOM && env.BROWSER) agent.wakeCloud = cloudWaker(env.ROOM);
  const reminders = createReminders({ repo, telegram, notify: (uid, msg) => notify(agent, uid, msg), log: console.log });
  return { cfg, repo, steps, enqueue, profileFor, capture, telegram, reminders, agent };
}

/* ---------------- the background work: one durable step at a time ---------------- */
export class EnrichFlow extends WorkflowEntrypoint {
  async run(event, step) {
    const { uid, id, run, send } = event.payload;
    const { steps, agent, repo, cfg } = setup(this.env); Object.assign(cfg, await brainKeys(agent, uid).catch(() => ({}))); // this person's own Claude or Muse
    // a long job is a chain: every step runs in a fresh instance, so it never meets the limits of one run
    if (run || send) {
      const more = await step.do('do the next part', { retries: { limit: 1, delay: '20 seconds' }, timeout: '30 minutes' }, () => (run ? workTurn(agent, uid, run) : sendBatch(agent, uid, send)));
      if (more) await step.do('carry on', async () => { await (run ? agent.startWork(uid, run) : agent.startSend(uid, send)); return true; });
      return;
    }
    // the free plan allows 50 outside requests in one run, so each part is a run of its own: one hungry site cannot starve the rest
    const next = (part, more) => step.do('hand over', async () => { await this.env.ENRICH.create({ params: { uid, id, part, ...more } }); return true; });
    const { part = 1, errors: before = [] } = event.payload;
    if (part === 1) {
      const info = await step.do('read the link', () => steps.read(uid, id));
      if (!info) return;
      const tErr = await step.do('transcribe', { retries: { limit: 1, delay: '15 seconds' }, timeout: '6 minutes' }, () => steps.transcribe(uid, id, info));
      const f = await step.do('file it', { retries: { limit: 1, delay: '10 seconds' }, timeout: '7 minutes' }, () => steps.file(uid, id, [...info.errors, ...tErr]));
      return void await next(f.review ? 2 : 3, { errors: [...info.errors, ...tErr, ...f.errors].slice(0, 8) });
    }
    if (part === 2) {
      const rErr = await step.do('review the job', { retries: { limit: 0, delay: '1 second' }, timeout: '5 minutes' }, async () => { try { await steps.review(uid, id); return []; } catch (e) { return ['Review: ' + e.message]; } });
      await step.do('make the apply pack', { retries: { limit: 0, delay: '1 second' }, timeout: '5 minutes' }, async () => { try { await autoApplyPack(agent, uid, id); } catch (e) { console.log('apply pack: ' + e.message); } return true; });
      return void await next(3, { errors: [...before, ...rErr] });
    }
    if (part === 3) {
      await step.do('do what they asked', { retries: { limit: 0, delay: '1 second' }, timeout: '5 minutes' }, async () => { const it = await repo.get(uid, id); if (it?.intent && !it.studio && !it.build && !it.found) { if (['build', 'use'].includes(it.intent)) await repo.patchServer(uid, id, { enrich: { status: it.intent === 'build' ? 'making' : 'visiting' } }); try { await (it.intent === 'build' ? makeVersion(agent, uid, id) : it.intent === 'use' ? visitSites(agent, uid, id).catch(() => runIntent(agent, uid, id, 'use')) : runIntent(agent, uid, id, it.intent)); } catch (e) { console.log('intent: ' + e.message); } } return true; });
      // a reel or tool that names websites: go and read them; a plan of links is only the fallback
      const went = await step.do('visit the websites', { retries: { limit: 0, delay: '1 second' }, timeout: '5 minutes' }, async () => { const it = await repo.get(uid, id); if (it?.found) return true; if (!wantsVisit(it)) return false; await repo.patchServer(uid, id, { enrich: { status: 'visiting' } }); try { await visitSites(agent, uid, id); return true; } catch (e) { console.log('visit: ' + e.message); return false; } });
      return void await next(4, { errors: before, went });
    }
    const pErr = event.payload.went ? [] : await step.do('plan the next steps', { retries: { limit: 0, delay: '1 second' }, timeout: '5 minutes' }, async () => { try { await steps.plan(uid, id); return []; } catch (e) { return ['Plan: ' + e.message]; } });
    await step.do('finish', () => steps.finish(uid, id, [...before, ...pErr]));
  }
}

export const DiscordGate = gateClass(setup);
export const CloudRoom = roomClass(setup); // one person's browser in the cloud

export default {
  async scheduled(controller, env, ctx) {
    const { reminders, repo, enqueue, agent } = setup(env); agent.wait = (x) => ctx.waitUntil(x);
    ctx.waitUntil((async () => { const { discordBusy } = await import('./relay-places.mjs'); if (await discordBusy(agent)) await agent.wakeGate(); })().catch((e) => console.log('discord line: ' + e.message)));
    ctx.waitUntil(reminders.tick().catch((e) => console.log('reminders: ' + e.message)));
    ctx.waitUntil(agentTick(agent, new Date(controller?.scheduledTime || Date.now())).then((d) => d.length && console.log('agent: ' + d.join(', '))).catch((e) => console.log('agent: ' + e.message)));
    // items the AI or a site could not finish come back when their time has come (pipeline.mjs decides when)
    ctx.waitUntil((async () => {
      for (const r of await repo.unscheduled()) await repo.patchServer(r.user_id, r.id, { enrich: { retry_at: retryAt(JSON.parse(r.errors || '[]'), 0) && new Date().toISOString() } });
      for (const r of await repo.retryable()) {
        await repo.patchServer(r.user_id, r.id, { enrich: { retries: (r.retries || 0) + 1, status: 'reading', at: new Date().toISOString() } });
        await enqueue(r.user_id, r.id);
      }
    })().catch((e) => console.log('retry: ' + e.message)));
  },

  /* an email somebody forwarded to their private address (mail-in.mjs) */
  async email(message, env, ctx) {
    const { agent, enqueue } = setup(env); agent.wait = (x) => ctx.waitUntil(x);
    const id = await mailIn(agent, message, { enqueue }); if (id) console.log('mail in: ' + id);
  },

  async fetch(req, env, ctx) {
    let app;
    try { app = setup(env); } catch (e) { return json(500, { error: e.message }); }
    const { cfg, repo, steps, enqueue, profileFor, capture, telegram, agent } = app; agent.wait = (x) => ctx.waitUntil(x);
    const origin = req.headers.get('origin');
    // the person's own name (somesh.aicoworkerr.si) serves the same pages, so its request form may talk to us; nothing else may
    const ownName = origin && /^\/api\/hire\//.test(new URL(req.url).pathname) && Object.keys(cfg.pageProxy || {}).some((h) => origin === `https://${h}.${pageDomain(cfg)}`);
    const ours = origin && ourOrigin(origin, cfg, pageDomain(cfg)), session = new URL(req.url).pathname === '/api/session';
    const cors = origin && (ours || ownName)
      ? { 'access-control-allow-origin': origin, vary: 'Origin', 'access-control-allow-headers': 'authorization, content-type, x-orbit-key', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-max-age': '86400', ...(ours && session ? { 'access-control-allow-credentials': 'true' } : {}) }
      : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const send = (status, body) => json(status, body, cors);
    const fail = (status, error) => send(status, { error });
    const aiCall = async (fn) => { try { return send(200, await fn()); } catch (e) { const x = explainAIError(e); return fail(x.status, x.error); } };
    const url = new URL(req.url); const p = url.pathname; const M = req.method; const here = cfg.apiOrigin || url.origin;
    const ip = req.headers.get('cf-connecting-ip') || '?';
    try {
      /* public pages: <handle>.aicoworkerr.si, and /p/<handle> as a preview on any host */
      const sub = handleFromHost(req.headers.get('host') || url.host, pageDomain(cfg));
      if (p.startsWith('/s/') && (!sub || sub === 'bridge')) { if (await repo.limited('sample:' + ip, 120, 60 * 60_000)) return fail(429, 'slow down'); const r = await (await import('./bridge.mjs')).sampleRoute(agent, { p, M }); if (r) return r; }
      if (sub && isHost(sub)) return M === 'GET' || M === 'HEAD' ? appPage(sub, p, url.search, { site: cfg.portfolioUrl || 'https://aicoworkerr.si', get: (u) => fetch(u, { cf: { cacheTtl: 60 } }) }) : new Response('method not allowed', { status: 405 });
      if (sub && !RESERVED.has(sub)) {
        if (M !== 'GET' && M !== 'HEAD') return new Response('method not allowed', { status: 405 });
        if (cfg.pageProxy[sub] && p.startsWith('/hi/')) { // a link with a name in it: the same page, already saying hello
          const page = await proxyPage(cfg.pageProxy[sub], '/', ''); const html = page.ok && M === 'GET' && (await helloPage(repo, p.slice(4).replace(/\/$/, ''), await page.text()));
          return html ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } }) : Response.redirect(url.origin + '/', 302);
        }
        if (cfg.pageProxy[sub]) return proxyPage(cfg.pageProxy[sub], p, url.search);
        if (p === '/robots.txt') return new Response(`User-agent: *\nAllow: /\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
        if (p !== '/') return Response.redirect(url.origin + '/', 302);
        const r = await servePage(app, sub, { url: `https://${sub}.${pageDomain(cfg)}/`, via: url.searchParams.get('via') || '', ua: M === 'GET' ? req.headers.get('user-agent') || '' : '' });
        return new Response(M === 'HEAD' ? null : r.html, { status: r.status, headers: PAGE_HEADERS });
      }
      const pm = /^\/p\/([a-z0-9-]{1,40})\/?$/.exec(p);
      if (pm && (M === 'GET' || M === 'HEAD')) {
        const r = await servePage(app, pm[1], { via: url.searchParams.get('via') || '', ua: M === 'GET' ? req.headers.get('user-agent') || '' : '' });
        return new Response(M === 'HEAD' ? null : r.html, { status: r.status, headers: { ...PAGE_HEADERS, 'x-robots-tag': 'noindex' } });
      }
      if (M === 'GET' && p.startsWith('/v/')) { const v = await serveVersion(app.agent, p, { ua: req.headers.get('user-agent'), own: new URL(req.url).searchParams.has('me') }); if (v) return new Response(v.html, { status: v.status, headers: VERSION_HEADERS }); }
      if (M === 'GET' && p.startsWith('/b/')) { const f = await webFile(agent, p, here); if (f) return new Response(f.body, { status: f.status, headers: f.headers }); }
      if (!p.startsWith('/api/')) return Response.redirect(cfg.portfolioUrl + '/orbit/', 302);

      if (p === '/api/health' && M === 'GET') {
        const owner = cfg.owner ? await repo.userByEmail(cfg.owner) : null;
        return send(200, { orbit: true, signup: cfg.openSignup || (cfg.owner ? !owner : (await repo.userCount()) === 0), ai: hasAI(cfg), transcribe: !!cfg.geminiKey, telegram: !!telegram, reddit: !!(cfg.redditId && cfg.redditSecret), push: true, publish: !!cfg.githubToken, google: googleReady(cfg) });
      }

      /* Telegram calls this; the secret path and header make sure it is Telegram */
      if (p.startsWith('/api/telegram/hook/') && M === 'POST') {
        if (!telegram) return fail(404, 'not found');
        const expect = await hmac(env.ORBIT_SECRET, 'telegram-hook');
        if (!sameText(p.slice('/api/telegram/hook/'.length), expect.slice(0, 32)) || req.headers.get('x-telegram-bot-api-secret-token') !== expect.slice(0, 32)) return fail(403, 'forbidden');
        const update = await readJson(req);
        ctx.waitUntil(telegram.handle(update.message).catch((e) => console.log('telegram: ' + e.message)));
        return send(200, { ok: true });
      }

      /* Meta calls this when somebody answers a WhatsApp message */
      if (p.startsWith('/api/wa-hook/') && (M === 'GET' || M === 'POST')) {
        if (await repo.limited('wahook', 6000, 60 * 60_000)) return fail(429, 'slow down');
        const r = await waHook(agent, { p, M, query: url.searchParams, raw: M === 'POST' ? await readBody(req) : null, signature: req.headers.get('x-hub-signature-256') });
        return r ? new Response(r.text, { status: r.status, headers: { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' } }) : fail(404, 'not found');
      }

      if (p === '/api/tap' && M === 'POST') { // a button on a notification: signed, for one thing, for one day
        if (await repo.limited('tap:' + ip, 60, 60 * 60_000)) return fail(429, 'slow down');
        try { return send(200, { said: await tapped(agent, (await readJson(req, 4096)).t) }); } catch (e) { return fail(e.status || 500, e.status ? e.message : 'That did not work. Open the app.'); }
      }

      /* Discord, Telegram, Slack and the chat page on somebody's website: each proves itself in its own way */
      if (p.startsWith('/api/relay/')) { const r = await relayDoor(agent, { p, M, raw: () => readBody(req), h: (k) => req.headers.get(k) || '', query: url.searchParams, origin: here, ip }); return r ? send(r.status, r.body) : fail(404, 'not found'); }


      /* Google, GitHub, LinkedIn and the others send the browser back here after "Allow" */
      const home = M === 'GET' && connectBack(cfg, p, url.searchParams); if (home) return new Response(null, { status: 302, headers: { location: home, 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' } });
      if (p === '/api/tools/client.json' && M === 'GET') return new Response(JSON.stringify(toolClient(here)), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });
      if (p === '/api/connect/bluesky/client.json' && M === 'GET') return new Response(JSON.stringify(await bskyClient(agent, here)), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' } });

      /* Shortcuts, Siri and anything else that holds the owner's key: save without opening the app */
      const inKey = /^\/api\/in(?:\/(ok_[0-9a-f]{48}))?$/.exec(p); // the key in the address: an iPhone shortcut then needs nothing else
      if (inKey && M === 'POST') {
        if (await repo.limited('in:' + ip, 120, 60 * 60_000)) return fail(429, 'slow down');
        const type = req.headers.get('content-type') || '';
        const r = await keyedCapture(agent, { key: inKey[1] || req.headers.get('x-orbit-key'), type, bytes: await readBody(req, /^(audio|video)\//.test(type) ? BIG_BODY : 64 * 1024) });
        return send(r.status, r.body);
      }

      if (session) {
        if (await repo.limited('session:' + ip, 240, 10 * 60_000)) return fail(429, 'slow down');
        const valid = (t) => readToken(env, new Request('https://x/', { headers: { authorization: 'Bearer ' + t } }), repo, cfg); const r = await sessionRoute({ M, ours, bearer: /^Bearer ([\w.-]+)$/.exec(req.headers.get('authorization') || '')?.[1], cookies: req.headers.get('cookie'), valid, body: M === 'POST' ? await readJson(req, 1024) : null });
        const out = send(r.status, r.body); if (r.cookie) out.headers.append('set-cookie', r.cookie); return out;
      }

      if ((p === '/api/signup' || p === '/api/login') && M === 'POST') {
        if (await repo.limited('auth:' + ip, 10, 10 * 60_000)) return fail(429, 'too many attempts, wait a few minutes');
        const { email: raw, password } = await readJson(req);
        const email = String(raw || '').trim().toLowerCase(); const pw = String(password || '');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return fail(400, 'enter a valid email');
        if (cfg.owner && !cfg.openSignup && email !== cfg.owner) return fail(p === '/api/signup' ? 403 : 401, p === '/api/signup' ? 'This Orbit is private.' : 'wrong email or password');
        if (p === '/api/signup') {
          if (await repo.limited('signup:' + ip, 5, 60 * 60_000)) return fail(429, 'too many new accounts from here; try again in an hour');
          if (await repo.userByEmail(email)) return fail(409, 'that email already has an account; sign in instead');
          if (!cfg.owner && !cfg.openSignup && (await repo.userCount()) > 0) return fail(403, 'sign-ups are closed');
          if (pw.length < 8 || pw.length > 200) return fail(400, 'password must be at least 8 characters');
          const uid = await repo.addUser(email, await hashPassword(env.ORBIT_SECRET, pw));
          return send(201, { token: await signToken(env, uid), email });
        }
        const u = await repo.userByEmail(email);
        if (!u || !(await checkPassword(env.ORBIT_SECRET, pw, u.pass_hash))) return fail(401, 'wrong email or password');
        return send(200, { token: await signToken(env, u.id), email });
      }

      /* anyone may draft a coworker, or ask for one to be built, before making an account */
      const hi = await helloRoute(agent, { p, M, limit: (b, n, ms) => repo.limited(b + ':' + ip, n, ms), notify }); if (hi) return new Response(null, { status: 204, headers: cors });
      const hr = await hireRoute(agent, { p, M, json: () => readJson(req, 32 * 1024), limit: (b, n, ms, all) => repo.limited(all ? b : b + ':' + ip, n, ms), notify });
      if (hr) return send(hr.status, hr.body);
      const mc = await mcpRoute(agent, { p, M, json: () => readJson(req, 32 * 1024), limit: (b, n, ms, all) => repo.limited(all ? b : b + ':' + ip, n, ms) }); if (mc) return send(mc.status, mc.body); // another AI asks
      const so = await siteOpenRoute(agent, { p, M, json: () => readJson(req, 4 * 1024), limit: (b, n, ms, all) => repo.limited(all ? b : b + ':' + ip, n, ms) }); // or have a website looked at
      if (so) return send(so.status, so.body);
      const mm = await mateMcp(agent, { p, M, auth: req.headers.get('authorization') || '', json: () => readJson(req, 32 * 1024) }); if (mm) return send(mm.status, mm.body); // the person's own agents, each with its own address
      const mo = await marketOpenRoute(agent, { p, M }); // the marketplace is open to everybody
      if (mo) return send(mo.status, mo.body);

      const uid = await readToken(env, req, repo, cfg);
      if (!uid) return fail(401, 'sign in first');
      ctx.waitUntil((async () => { const ls = await repo.getSetting(uid, 'last_seen', null); if (!ls || Date.now() - Date.parse(ls) > 15 * 60_000) await repo.setSetting(uid, 'last_seen', new Date().toISOString()); })().catch(() => {}));
      const aiLimited = async () => String(uid) !== String(await repo.firstUserId()) && !(await brainKeys(agent, uid)).ownGemini && repo.limited('ai:' + uid, 60, 60 * 60_000); // others share the owner's Gemini key

      Object.assign(cfg, await brainKeys(agent, uid).catch(() => ({}))); // these settings live for this one request: this person's own Claude or Muse, when they connected one
      const cn = await connectRoute(agent, { p, M, uid, json: () => readJson(req, 16 * 1024), origin: here });
      if (cn) return send(cn.status, cn.body);
      const ma = await mailRoute(agent, { p, M, uid });
      if (ma) return send(ma.status, ma.body);
      const mg = await mingleRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024) });
      if (mg) return send(mg.status, mg.body);
      const rl = await relayRoute(agent, { p, M, uid, json: () => readJson(req, 128 * 1024), origin: here });
      if (rl) return send(rl.status, rl.body);
      const pn = await pennyRoute(agent, { p, M, uid, json: () => readJson(req, 1024 * 1024) }); // a year of chat is long, and Hindi letters take three bytes each
      if (pn) return send(pn.status, pn.body);
      const pk = await profileRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024) });
      if (pk) return send(pk.status, pk.body);
      const sk = await skillsRoute(agent, { p, M, uid, json: () => readJson(req, 8 * 1024) }); if (sk) return send(sk.status, sk.body);
      const mk = await marketRoute(agent, { p, M, uid, json: () => readJson(req, 32 * 1024) });
      if (mk) return send(mk.status, mk.body);
      const it = await insightRoute(agent, { p, M, uid, json: () => readJson(req, 16 * 1024) });
      if (it) return send(it.status, it.body);
      const bw = await browseRoute(agent, { p, M, uid, json: () => readJson(req, 768 * 1024) });
      if (bw) return send(bw.status, bw.body);
      const mr = await matesRoute(agent, { p, M, uid, json: () => readJson(req, 32 * 1024), origin: here });
      if (mr) return send(mr.status, mr.body);
      const pt = await patchRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024), origin: here });
      if (pt) return send(pt.status, pt.body);
      const st = await siteRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024) });
      if (st) return send(st.status, st.body);
      const id = await ideaRoute(agent, { p, M, uid, json: () => readJson(req, 32 * 1024) });
      if (id) return send(id.status, id.body);
      const ys = (await yesRoute(agent, { p, M, uid, json: () => readJson(req, 1024) })) || (await consoleRoute(agent, { p, M, uid, json: () => readJson(req, 1024) })); if (ys) return send(ys.status, ys.body);
      const fr = await freeRoute(agent, { p, M, uid, json: () => readJson(req, 8 * 1024) });
      if (fr) return send(fr.status, fr.body);
      const sr = await studioRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024), explain: explainAIError });
      if (sr) return send(sr.status, sr.body);
      const re = await reachRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024) });
      if (re) return send(re.status, re.body);
      const or = await outreachRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024), explain: explainAIError });
      if (or) return send(or.status, or.body);
      const pr = await pageRoute(agent, { p, M, uid, json: () => readJson(req, 16 * 1024) });
      if (pr) return send(pr.status, pr.body);
      const jr = await jobsRoute(agent, { p, M, uid, json: () => readJson(req, 16 * 1024) });
      if (jr) return send(jr.status, jr.body);
      const br = await builderRoute(agent, { p, M, uid, json: () => readJson(req, 16 * 1024) });
      if (br) return send(br.status, br.body);
      const cr = await crewRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024), origin: here });
      if (cr) return send(cr.status, cr.body);
      const wr = (await growRoute(agent, { p, M, uid, json: () => readJson(req, 256 * 1024) })) || (await helloOwn(agent, { p, M, uid, json: () => readJson(req, 4 * 1024) })) || (await mailroomRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024) })) || (await chiefRoute(agent, { p, M, uid, json: () => readJson(req, 64 * 1024) })) || (await workRoute(agent, { p, M, uid, json: (max = 64 * 1024) => readJson(req, max), origin: here })) || (await squadRoute(agent, { p, M, uid, json: () => readJson(req, 16 * 1024) })) || (await labRoute(agent, { p, M, uid, json: () => readJson(req, 16 * 1024) })) || (await waRoute(agent, { p, M, uid, json: () => readJson(req, 512 * 1024), origin: here }));
      if (wr) return send(wr.status, wr.body);
      const ar = await agentRoute(agent, { p, M, uid, json: () => readJson(req, 128 * 1024), origin: here });
      if (ar) return send(ar.status, ar.body);

      /* ---- items ---- */
      if (p === '/api/items' && M === 'GET') return send(200, await repo.list(uid));
      let m = /^\/api\/items\/([\w-]{8,64})(?:\/(enrich|review|blog|plan))?$/.exec(p);
      if (m && !m[2] && M === 'PUT') {
        const body = await readJson(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'item must be an object');
        if (JSON.stringify(body).length > MAX_ITEM) return fail(413, 'item too large');
        if (!(await repo.get(uid, m[1])) && (await repo.count(uid)) >= MAX_ITEMS) return fail(409, 'item limit reached');
        const r = await repo.putFromClient(uid, m[1], body);
        if (!r.ok) return fail(r.status, 'id is taken');
        if (r.created && (r.data.url || (hasAI(cfg) && String(r.data.text || '').trim().length > 12))) await enqueue(uid, m[1]);
        return send(200, { ok: true, item: r.data });
      }
      if (m && !m[2] && M === 'GET') { const it = await repo.get(uid, m[1]); return it ? send(200, it) : fail(404, 'not found'); }
      if (m && !m[2] && M === 'DELETE') { await repo.del(uid, m[1]); return send(200, { ok: true }); }
      if (m && m[2] === 'enrich' && M === 'POST') { if (!(await repo.get(uid, m[1]))) return fail(404, 'not found'); await repo.patchServer(uid, m[1], { enrich: { retries: 0, repairs: 0, status: 'reading', at: new Date().toISOString() } }); await enqueue(uid, m[1]); return send(202, { ok: true }); }
      if (m && m[2] === 'review' && M === 'POST') {
        if (await aiLimited()) return fail(429, 'AI limit reached for this hour');
        const { jd_text } = await readJson(req, 64 * 1024);
        if (!(await repo.get(uid, m[1]))) return fail(404, 'not found');
        return aiCall(async () => ({ review: await steps.review(uid, m[1], jd_text) }));
      }
      if (m && m[2] === 'plan' && M === 'POST') {
        if (await aiLimited()) return fail(429, 'AI limit reached for this hour');
        if (!(await repo.get(uid, m[1]))) return fail(404, 'not found');
        return aiCall(async () => ({ plan: await steps.plan(uid, m[1], { force: true }) }));
      }

      /* ---- search and ask ---- */
      if (p === '/api/search' && M === 'GET') {
        const words = [url.searchParams.get('q') || ''];
        let r = await repo.search(uid, words, { any: false, limit: 50 });
        if (!r.length) r = await repo.search(uid, words, { any: true, limit: 50 });
        return send(200, r.map(({ id, snip }) => ({ id, snip })));
      }
      if (p === '/api/ask' && M === 'POST') {
        if (await aiLimited()) return fail(429, 'AI limit reached for this hour');
        const { question } = await readJson(req);
        if (!String(question || '').trim()) return fail(400, 'ask something');
        return aiCall(() => ask(cfg, repo, uid, question));
      }
      if (p === '/api/say' && M === 'POST') { // Chief speaks: text in, sound out
        const b = await readJson(req, 8 * 1024), t = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 900); if (!t) return fail(400, 'nothing to say'); if (await repo.limited('say:' + uid, 60, 60 * 60_000)) return fail(429, 'The voice rests for a while');
        return aiCall(() => speakText(cfg, t, b.voice));
      }
      if (p === '/api/voice' && M === 'POST') {
        if (await aiLimited()) return fail(429, 'AI limit reached for this hour');
        const mime = String(req.headers.get('content-type') || 'audio/webm').split(';')[0];
        if (!/^(audio|video)\//.test(mime)) return fail(415, 'send audio');
        const bytes = await readBody(req, BIG_BODY);
        return aiCall(() => transcribeVoice(cfg, { bytes, mime }));
      }

      /* ---- resume ---- */
      if (p === '/api/resume' && M === 'GET') return send(200, { resume: await repo.getResume(uid), owner: String(uid) === String(await repo.firstUserId()) });
      if (p === '/api/resume' && M === 'PUT') {
        const { resume } = await readJson(req); const n = normalizeResume(resume);
        if (!n.name) return fail(400, 'the resume needs a name');
        await repo.setResume(uid, n); return send(200, { resume: n });
      }
      if (p === '/api/resume/import' && M === 'POST') {
        if (await aiLimited()) return fail(429, 'AI limit reached for this hour');
        const { pdf_base64, text } = await readJson(req, BIG_BODY);
        if (!pdf_base64 && !String(text || '').trim()) return fail(400, 'send a PDF or the resume text');
        return aiCall(async () => ({ resume: await importResume(cfg, { pdfBase64: pdf_base64, text }) }));
      }
      if (p === '/api/resume/versions' && M === 'GET') return send(200, await repo.listVersions(uid));
      if (p === '/api/resume/versions' && M === 'POST') {
        if (await aiLimited()) return fail(429, 'AI limit reached for this hour');
        const { item_id, instructions, jd_text } = await readJson(req, 64 * 1024);
        const master = await resumeOf(repo, uid);
        const item = item_id ? await repo.get(uid, item_id) : null; const en = item?.enrich || {};
        const jd = jd_text || [en.title, en.author, en.caption, en.page_text, item?.text].filter(Boolean).join('\n\n');
        if (!jd.trim()) return fail(400, 'no job text to tailor for');
        return aiCall(async () => {
          const { updated_at, ...mst } = master;
          const t = await tailorResume(cfg, { master: mst, jd, review: item?.review, instructions });
          const label = [item?.review?.role, item?.review?.company].filter(Boolean).join(' · ') || item?.title || 'Tailored';
          return repo.addVersion(uid, { id: newVersionId(), item_id: item?.id, label, data: t.resume, notes: [...t.notes, ...t.warnings.map((w) => '⚠ ' + w)] });
        });
      }
      m = /^\/api\/resume\/versions\/(v[0-9a-f]{12})(?:\/(revise))?$/.exec(p);
      if (m && !m[2] && M === 'GET') { const v = await repo.getVersion(uid, m[1]); return v ? send(200, v) : fail(404, 'not found'); }
      if (m && !m[2] && M === 'PUT') {
        const v = await repo.getVersion(uid, m[1]); if (!v) return fail(404, 'not found');
        const { resume, label } = await readJson(req);
        await repo.setVersion(uid, m[1], normalizeResume(resume), v.notes, String(label || v.label).slice(0, 120));
        return send(200, await repo.getVersion(uid, m[1]));
      }
      if (m && !m[2] && M === 'DELETE') { await repo.delVersion(uid, m[1]); return send(200, { ok: true }); }
      if (m && m[2] === 'revise' && M === 'POST') {
        if (await aiLimited()) return fail(429, 'AI limit reached for this hour');
        const v = await repo.getVersion(uid, m[1]); if (!v) return fail(404, 'not found');
        const { instructions } = await readJson(req);
        if (!String(instructions || '').trim()) return fail(400, 'say what to change');
        const master = await resumeOf(repo, uid);
        const { updated_at, ...mst } = master;
        const item = v.item_id ? await repo.get(uid, v.item_id) : null; const en = item?.enrich || {};
        const jd = [en.title, en.author, en.caption, en.page_text, item?.text].filter(Boolean).join('\n\n');
        return aiCall(async () => {
          const t = await tailorResume(cfg, { master: mst, current: v.data, jd, review: item?.review, instructions });
          await repo.setVersion(uid, m[1], t.resume, [...t.notes, ...t.warnings.map((w) => '⚠ ' + w)], v.label);
          return repo.getVersion(uid, m[1]);
        });
      }

      /* ---- radar ---- */
      if (p === '/api/radar/settings' && M === 'GET') return send(200, { ...DEFAULT_RADAR, ...(await repo.getSetting(uid, 'radar', {})) });
      if (p === '/api/radar/settings' && M === 'PUT') {
        const b = await readJson(req); const list = (x, n) => [].concat(x || []).map((s) => String(s).trim()).filter(Boolean).slice(0, n);
        const s = { subreddits: list(b.subreddits, 15).map((x) => x.replace(/^r\//, '')), queries: list(b.queries, 15), hn_queries: list(b.hn_queries, 8), days: Math.min(30, Math.max(1, b.days | 0 || 7)) };
        await repo.setSetting(uid, 'radar', s); return send(200, s);
      }
      if (p === '/api/radar/scan' && M === 'POST') {
        if (await repo.limited('radar:' + uid, 6, 60 * 60_000)) return fail(429, 'radar limit reached for this hour');
        return aiCall(async () => {
          const r = await runRadar(agent, uid);
          return { added: r.added.length, clients: r.clients.length, checked: r.checked, errors: r.errors, by_source: r.bySource, places: r.places };
        });
      }

      /* ---- connect Telegram: points the bot's webhook at this Worker ---- */
      if (p === '/api/telegram/connect' && M === 'POST') {
        if (!telegram) return fail(501, 'set TELEGRAM_BOT_TOKEN and TELEGRAM_OWNER_ID first');
        const s = (await hmac(env.ORBIT_SECRET, 'telegram-hook')).slice(0, 32);
        const r = await fetch(`${cfg.telegramBase || 'https://api.telegram.org'}/bot${cfg.telegramToken}/setWebhook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: `${here}/api/telegram/hook/${s}`, secret_token: s, allowed_updates: ['message'] }) });
        const j = await r.json();
        return j.ok ? send(200, { ok: true }) : fail(502, 'Telegram said: ' + (j.description || r.status));
      }

      if (p === '/api/triage/rules' && M === 'POST') { const b = await readJson(req); return send(200, triage(String(b.text ?? '').slice(0, 4000))); }
      return fail(404, 'not found');
    } catch (e) {
      if (e.status) return fail(e.status, e.message);
      console.log('error: ' + (e.stack || e.message));
      return fail(500, 'server error');
    }
  },
};

async function signToken(env, uid) { const p = b64u(enc.encode(JSON.stringify({ sub: uid, exp: Date.now() + 30 * 864e5 }))); return p + '.' + (await hmac(env.ORBIT_SECRET, p)); }
async function readToken(env, req, repo, cfg) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('authorization') || ''); if (!m) return null;
  const [p, sig] = m[1].split('.'); if (!p || !sig || !sameText(sig, await hmac(env.ORBIT_SECRET, p))) return null;
  let d; try { d = JSON.parse(new TextDecoder().decode(fromB64u(p))); } catch { return null; }
  if (!(d.exp > Date.now())) return null;
  const u = await repo.userById(d.sub); if (!u) return null;
  if (cfg.owner && !cfg.openSignup && u.email !== cfg.owner) return null;
  return d.sub;
}
