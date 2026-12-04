// Desk server: accounts, a SQLite database and an optional Claude triage agent.
// Node 22.13+ only. No dependencies, except @anthropic-ai/sdk if you turn the AI agent on.
//
//   node desk-server/server.mjs
//   open http://localhost:8787/desk/
//
// Environment (all optional):
//   PORT              default 8787
//   DESK_DATA         folder for desk.db and secret.key, default ./desk-server/data
//   DESK_SECRET       token signing secret; default: generated once into DESK_DATA/secret.key
//   DESK_ORIGINS      comma list of sites allowed to call the API from a browser,
//                     default https://aicoworkerr.si,http://localhost:4321
//   ALLOW_SIGNUP      "true" lets anyone register. Default: only the first account can be created.
//   TRUST_PROXY       "1" if you run behind Nginx or a platform proxy (uses X-Forwarded-For for rate limits)
//   ANTHROPIC_API_KEY turns on the Claude triage agent
//   DESK_MODEL        default claude-opus-5-5 (claude-haiku-5-5 is cheaper)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { triage } from '../site/static/desk/triage.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const deskDir = path.join(here, '..', 'site', 'static', 'desk');
const KINDS = ['job', 'lead', 'learn', 'read', 'tool', 'person', 'meeting', 'doc', 'task', 'idea', 'decision', 'note'];
const MAX_BODY = 256 * 1024;
const MAX_ITEM = 64 * 1024;
const MAX_ITEMS = 5000;

/* ---------------- helpers ---------------- */
const b64u = (b) => Buffer.from(b).toString('base64url');
const hmac = (secret, s) => crypto.createHmac('sha256', secret).update(s).digest('base64url');
const safeEq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return 'scrypt$' + salt.toString('base64') + '$' + crypto.scryptSync(pw, salt, 64).toString('base64');
}
function checkPassword(pw, stored) {
  const [kind, salt, hash] = String(stored).split('$');
  if (kind !== 'scrypt') return false;
  const got = crypto.scryptSync(pw, Buffer.from(salt, 'base64'), 64);
  const want = Buffer.from(hash, 'base64');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80')) return true;
    const m = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return m ? isPrivateIp(m[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/* Fetch a public web page for the AI agent: http(s) only, never internal addresses, redirects re-checked. */
async function readPage(raw, fetchImpl = fetch) {
  let url;
  try { url = new URL(raw); } catch { return ''; }
  for (let hop = 0; hop < 4; hop++) {
    if (!/^https?:$/.test(url.protocol)) return '';
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return '';
    try {
      const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
      if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) return '';
      const r = await fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; DeskTriage/1.0)', accept: 'text/html' } });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), url); continue; }
      if (!r.ok || !(r.headers.get('content-type') || '').includes('html')) return '';
      const html = (await r.text()).slice(0, 250_000);
      const meta = (n) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]+content=["']([^"']+)`, 'i'))?.[1] ?? '';
      const title = html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1] ?? '';
      const body = html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&amp;|&#\d+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 3000);
      return `Page title: ${meta('og:title') || title}\nDescription: ${meta('og:description') || meta('description')}\nText: ${body}`;
    } catch { return ''; }
  }
  return '';
}

const SYSTEM = `You are the triage agent inside "Desk", the private task system of Somesh Shukla.
Somesh is a full-stack software developer in Indore, India: Java and Spring Boot backends, React front ends, PostgreSQL, Docker and AWS, plus AI agents and automations (Spring AI, Gemini, Claude, n8n, Python). About one year of professional experience. He is open to remote full-time roles, contracts and freelance projects, and he runs ShikshaSync, a school platform.

He forwards you things he saved: job links, LinkedIn posts, Instagram reels, YouTube videos, GitHub repos, articles, WhatsApp forwards, and plain notes, decisions or ideas.
For each one, decide:
- kind: job (a specific role to apply to), lead (a post or message about hiring where he should reach out), learn (a video or reel worth learning from), read (an article), tool (a repo or product to try), person (a profile to connect with), meeting, doc, task, idea, decision (a decision or opinion he is recording), note.
- next_action: the single next physical action, starting with a verb, under 90 characters, concrete enough to do in one sitting.
- actions: 2 to 5 short follow-up steps in order.
- priority: 1 (today), 2 (this week) or 3 (someday).
- due_in_days: when the next action should happen, in days from today; -1 if there is no date.
- stage: for job and lead use "saved"; otherwise "none".
- fit_score and fit_reason: only for job and lead. Score 0 to 100 for how well the role matches his skills and experience level, and one honest sentence why. Use 0 and "" for anything else.
- title: a clean human title (role and company for jobs). summary: one sentence on what it is.
- tags: up to 4 short lowercase tags.
- why: one short sentence explaining the call.

Be honest: if a role needs 5+ years or a stack he does not use, say so in fit_reason and lower the score. If the page could not be read, work from the URL and the text. Never invent company names or details that are not in the input.`;

const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['kind', 'title', 'summary', 'next_action', 'actions', 'priority', 'due_in_days', 'stage', 'fit_score', 'fit_reason', 'tags', 'why'],
  properties: {
    kind: { type: 'string', enum: KINDS }, title: { type: 'string' }, summary: { type: 'string' }, next_action: { type: 'string' },
    actions: { type: 'array', items: { type: 'string' } }, priority: { type: 'integer', enum: [1, 2, 3] }, due_in_days: { type: 'integer' },
    stage: { type: 'string', enum: ['saved', 'applied', 'interview', 'offer', 'closed', 'none'] },
    fit_score: { type: 'integer' }, fit_reason: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } }, why: { type: 'string' },
  },
};

async function claudeTriage({ text, url, hint }, cfg) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: cfg.anthropicKey });
  const page = url ? await readPage(url, cfg.fetchImpl) : '';
  const input = [
    `Today: ${new Date().toISOString().slice(0, 10)}`,
    url ? `URL: ${url}` : 'No URL.',
    `What he saved or wrote:\n${text}`,
    page ? `\nWhat the page says:\n${page}` : url ? '\nThe page could not be read.' : '',
    hint?.kind ? `\nThe rule-based first guess was "${hint.kind}": ${hint.next_action ?? ''}` : '',
  ].join('\n');
  const res = await client.beta.messages.create({
    model: cfg.model, max_tokens: 4096,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: input }],
  });
  if (res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') throw Object.assign(new Error('model stopped: ' + res.stop_reason), { status: 422 });
  const block = res.content.find((b) => b.type === 'text');
  if (!block) throw Object.assign(new Error('no answer'), { status: 502 });
  const out = JSON.parse(block.text);
  if (!KINDS.includes(out.kind)) throw Object.assign(new Error('bad kind'), { status: 502 });
  const due = Number.isInteger(out.due_in_days) && out.due_in_days >= 0 && out.due_in_days < 366 ? new Date(Date.now() + out.due_in_days * 864e5).toISOString().slice(0, 10) : null;
  const isJob = out.kind === 'job' || out.kind === 'lead';
  const clip = (s, n) => String(s ?? '').slice(0, n);
  return {
    kind: out.kind, title: clip(out.title, 140), summary: clip(out.summary, 300), next_action: clip(out.next_action, 140),
    actions: (out.actions || []).slice(0, 5).map((s) => clip(s, 140)),
    priority: [1, 2, 3].includes(out.priority) ? out.priority : 2, due, stage: isJob ? 'saved' : null,
    fit: isJob ? { score: Math.max(0, Math.min(100, out.fit_score | 0)), reason: clip(out.fit_reason, 240) } : null,
    tags: (out.tags || []).slice(0, 4).map((t) => clip(t, 24).toLowerCase()), why: clip(out.why, 200), model: res.model,
  };
}

/* ---------------- the server ---------------- */
export function createDesk(opts = {}) {
  const cfg = {
    dataDir: opts.dataDir ?? process.env.DESK_DATA ?? path.join(here, 'data'),
    origins: [].concat(opts.origins ?? process.env.DESK_ORIGINS ?? 'https://aicoworkerr.si,http://localhost:4321').join(',').split(',').map((s) => s.trim()).filter(Boolean),
    allowSignup: (opts.allowSignup ?? process.env.ALLOW_SIGNUP) === true || (opts.allowSignup ?? process.env.ALLOW_SIGNUP) === 'true',
    trustProxy: (opts.trustProxy ?? process.env.TRUST_PROXY) === '1',
    anthropicKey: opts.anthropicKey ?? process.env.ANTHROPIC_API_KEY ?? '',
    model: opts.model ?? process.env.DESK_MODEL ?? 'claude-opus-5-5',
    fetchImpl: opts.fetchImpl ?? fetch,
  };
  fs.mkdirSync(cfg.dataDir, { recursive: true });

  let secret = opts.secret ?? process.env.DESK_SECRET;
  if (!secret) {
    const f = path.join(cfg.dataDir, 'secret.key');
    if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(48).toString('base64'), { mode: 0o600 });
    secret = fs.readFileSync(f, 'utf8').trim();
  }

  const db = new DatabaseSync(path.join(cfg.dataDir, 'desk.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      pass_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS items_user_created ON items (user_id, created_at DESC);
  `);
  const q = {
    userCount: db.prepare('SELECT COUNT(*) AS n FROM users'),
    userByEmail: db.prepare('SELECT id, pass_hash FROM users WHERE email = ?'),
    addUser: db.prepare('INSERT INTO users (email, pass_hash) VALUES (?, ?)'),
    list: db.prepare('SELECT id, data FROM items WHERE user_id = ? ORDER BY created_at DESC, rowid DESC'),
    count: db.prepare('SELECT COUNT(*) AS n FROM items WHERE user_id = ?'),
    upsert: db.prepare(`INSERT INTO items (id, user_id, data) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE items.user_id = excluded.user_id`),
    del: db.prepare('DELETE FROM items WHERE id = ? AND user_id = ?'),
  };

  const signToken = (uid) => { const p = b64u(JSON.stringify({ sub: uid, exp: Date.now() + 30 * 864e5 })); return p + '.' + hmac(secret, p); };
  function readToken(req) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''); if (!m) return null;
    const [p, sig] = m[1].split('.'); if (!p || !sig || !safeEq(sig, hmac(secret, p))) return null;
    try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.exp > Date.now() ? d.sub : null; } catch { return null; }
  }

  const hits = new Map();
  function limited(req, bucket, max, windowMs) {
    const ip = (cfg.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
    const key = bucket + ':' + ip, now = Date.now(); let h = hits.get(key);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    h.n++;
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return h.n > max;
  }

  const send = (res, status, body, extra = {}) => {
    const s = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(s);
  };
  const fail = (res, status, error) => send(res, status, { error });
  async function readJson(req) {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > MAX_BODY) throw Object.assign(new Error('body too large'), { status: 413 }); chunks.push(c); }
    try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; } catch { throw Object.assign(new Error('bad json'), { status: 400 }); }
  }

  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  function serveStatic(req, res, pathname) {
    const rel = pathname.replace(/^\/desk\/?/, '') || 'index.html';
    const file = path.join(deskDir, path.normalize(rel));
    if (!file.startsWith(deskDir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return fail(res, 404, 'not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(fs.readFileSync(file));
  }

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && cfg.origins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const url = new URL(req.url, 'http://x'); const p = url.pathname;
    try {
      if (!p.startsWith('/api/')) {
        if (p === '/') { res.writeHead(302, { Location: '/desk/' }); return res.end(); }
        if (p.startsWith('/desk') && req.method === 'GET') return serveStatic(req, res, p);
        return fail(res, 404, 'not found');
      }

      if (p === '/api/health' && req.method === 'GET') {
        return send(res, 200, { desk: true, signup: cfg.allowSignup || q.userCount.get().n === 0, ai: !!cfg.anthropicKey });
      }

      if ((p === '/api/signup' || p === '/api/login') && req.method === 'POST') {
        if (limited(req, 'auth', 10, 10 * 60_000)) return fail(res, 429, 'too many attempts, wait a few minutes');
        const { email: raw, password } = await readJson(req);
        const email = String(raw || '').trim().toLowerCase(); const pw = String(password || '');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return fail(res, 400, 'enter a valid email');
        if (p === '/api/signup') {
          if (!cfg.allowSignup && q.userCount.get().n > 0) return fail(res, 403, 'sign-ups are closed');
          if (pw.length < 8 || pw.length > 200) return fail(res, 400, 'password must be at least 8 characters');
          if (q.userByEmail.get(email)) return fail(res, 409, 'that email already has an account');
          const r = q.addUser.run(email, hashPassword(pw));
          return send(res, 201, { token: signToken(Number(r.lastInsertRowid)), email });
        }
        const u = q.userByEmail.get(email);
        // run the hash either way so timing does not reveal which emails exist
        const ok = checkPassword(pw, u ? u.pass_hash : 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64'));
        if (!u || !ok) return fail(res, 401, 'wrong email or password');
        return send(res, 200, { token: signToken(u.id), email });
      }

      const uid = readToken(req);
      if (!uid) return fail(res, 401, 'sign in first');

      if (p === '/api/items' && req.method === 'GET') {
        return send(res, 200, q.list.all(uid).map((r) => ({ ...JSON.parse(r.data), id: r.id })));
      }
      const m = /^\/api\/items\/([\w-]{8,64})$/.exec(p);
      if (m && req.method === 'PUT') {
        const body = await readJson(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(res, 400, 'item must be an object');
        const text = JSON.stringify({ ...body, id: m[1] });
        if (text.length > MAX_ITEM) return fail(res, 413, 'item too large');
        if (q.count.get(uid).n >= MAX_ITEMS) return fail(res, 409, 'item limit reached');
        const r = q.upsert.run(m[1], uid, text);
        if (!r.changes) return fail(res, 409, 'id is taken');
        return send(res, 200, { ok: true });
      }
      if (m && req.method === 'DELETE') { q.del.run(m[1], uid); return send(res, 200, { ok: true }); }

      if (p === '/api/triage' && req.method === 'POST') {
        if (!cfg.anthropicKey) return fail(res, 501, 'the AI agent is not switched on (no ANTHROPIC_API_KEY)');
        if (limited(req, 'ai', 60, 60 * 60_000)) return fail(res, 429, 'AI limit reached for this hour');
        const b = await readJson(req);
        const text = String(b.text ?? '').slice(0, 4000), link = String(b.url ?? '').slice(0, 2000);
        if (!text && !link) return fail(res, 400, 'empty');
        try { return send(res, 200, await claudeTriage({ text, url: link, hint: b.hint }, cfg)); }
        catch (e) { return fail(res, e.status && e.status < 600 ? (e.status === 401 ? 500 : e.status) : 502, e.status === 401 ? 'ANTHROPIC_API_KEY is wrong' : 'triage failed: ' + (e.message || 'unknown')); }
      }
      // rule-based triage on the server too, so other clients can use it
      if (p === '/api/triage/rules' && req.method === 'POST') { const b = await readJson(req); return send(res, 200, triage(String(b.text ?? '').slice(0, 4000))); }

      return fail(res, 404, 'not found');
    } catch (e) {
      if (e.status) return fail(res, e.status, e.message);
      console.error(e);
      return fail(res, 500, 'server error');
    }
  });

  return { server, db, cfg, close: () => new Promise((r) => { server.close(() => { db.close(); r(); }); server.closeAllConnections(); }) };
}

/* run directly: node desk-server/server.mjs */
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT) || 8787;
  const { server, cfg } = createDesk();
  server.listen(port, () => {
    console.log(`Desk server on http://localhost:${port}/desk/`);
    console.log(`  data: ${cfg.dataDir}`);
    console.log(`  sign-ups: ${cfg.allowSignup ? 'open' : 'first account only'} · AI agent: ${cfg.anthropicKey ? cfg.model : 'off'}`);
    console.log(`  browser origins allowed: ${cfg.origins.join(', ')}`);
  });
}
