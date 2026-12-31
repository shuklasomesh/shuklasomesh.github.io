// Free keys that make Radar and Writer stronger. The person pastes them inside the app; they are stored
// encrypted, never go back to the browser and are never shown to the AI. Each one is tried once before it is kept.
import { seal, unseal } from './vault.mjs';
import { accountOf, isConnected, bsky } from './connect.mjs';
import { tryBrain, brainId, tavily } from './ai.mjs';
import { layer } from './ai-pool.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
const clean = (s, n = 400) => String(s ?? '').trim().slice(0, n);
export const THREADS = 'https://graph.threads.com/v1.0';
const get = (cfg) => (url, init = {}) => (cfg.fetchImpl || fetch)(url, { ...init, signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'orbit-radar', accept: 'application/json', ...init.headers } });

/* what each key opens, where it comes from, and one harmless question that proves it works */
export const KEYS = {
  claude: {
    name: 'Claude', brain: true, gives: 'Your coworkers think with Claude, and Chief gets its full strength.', where: 'https://platform.claude.com/settings/keys',
    how: 'Claim the free monthly credits: claude.ai, Settings, Billing, API credits. They come with Max, Ultra and Team plans, not with Free or Pro. Keep auto-reload off and nothing is ever charged.', fields: [['key', 'API key, it starts with sk-ant-']],
    test: (cfg, k) => (/^sk-ant-/.test(k.key) ? tryBrain(cfg, 'claude', k.key) : 'A Claude key starts with sk-ant-'),
  },
  muse: {
    name: 'Muse', brain: true, gives: 'Your coworkers think with Meta\'s Muse, as long as your free tokens last.', where: 'https://dev.meta.ai/',
    how: 'Sign in with Meta, then make an API key. Your work is then sent to Meta to think about.', fields: [['key', 'API key, it starts with LLM']],
    test: (cfg, k) => tryBrain(cfg, 'muse', k.key),
  },
  gemini: {
    name: 'Gemini', brain: true, gives: 'Your coworkers think with your own Gemini, with a daily share that is only yours.', where: 'https://aistudio.google.com/apikey',
    how: 'Sign in with Google and press Create API key. The free share needs no card. On the free plan Google may learn from what is sent.', fields: [['key', 'API key']],
    test: async (cfg, k) => { const r = await get(cfg)(`${cfg.geminiBase || 'https://generativelanguage.googleapis.com'}/v1beta/models?pageSize=1`, { headers: { 'x-goog-api-key': k.key } }); return r.ok ? '' : [400, 401, 403].includes(r.status) ? 'Google does not know this key. Copy it again' : `Google answered ${r.status}`; },
  },
  search: {
    name: 'Second web search', gives: 'Finds people, posts and addresses when Google\'s free search is used up. 1,000 searches a month, no card.', where: 'https://app.tavily.com/home',
    how: 'Sign in with Google and copy the key on the first page. What is searched for then goes to Tavily.', fields: [['key', 'API key, it starts with tvly-']],
    test: async (cfg, k) => { if (!/^tvly-/.test(k.key)) return 'A Tavily key starts with tvly-'; const r = await tavily(cfg, k.key, { query: 'aicoworkerr', max_results: 1 }); return r.ok ? '' : r.status === 401 ? 'Tavily does not know this key' : `Tavily answered ${r.status}`; },
  },
  github: {
    name: 'GitHub', gives: 'Publishes your articles from here, and lets Radar search GitHub.', where: 'https://github.com/settings/personal-access-tokens/new',
    how: 'Give it only the repository your site is in, with "Contents: read and write".', fields: [['token', 'Access token']],
    test: async (cfg, k) => { const r = await get(cfg)(`${cfg.githubApiBase || 'https://api.github.com'}/rate_limit`, { headers: { authorization: 'Bearer ' + k.token } }); return r.ok ? '' : `GitHub answered ${r.status}`; },
  },
  dev: {
    name: 'DEV', gives: 'Puts your article on DEV as a draft, with the link back to your site already set.', where: 'https://dev.to/settings/extensions',
    how: 'At the bottom of that page, under "DEV Community API Keys".', fields: [['token', 'API key']],
    test: async (cfg, k) => { const r = await get(cfg)(`${cfg.devBase || 'https://dev.to'}/api/users/me`, { headers: { 'api-key': k.token } }); if (!r.ok) return `DEV answered ${r.status}`; k.who = clean((await r.json().catch(() => ({}))).username, 60); return ''; },
  },
  bluesky: {
    name: 'Bluesky', gives: 'Lets Radar search Bluesky. Without a login Bluesky refuses.', where: 'https://bsky.app/settings/app-passwords',
    how: 'Make an app password. Never use your real one.', fields: [['handle', 'Your handle, like name.bsky.social'], ['password', 'App password']],
    test: async (cfg, k) => { k.handle = k.handle.replace(/^@/, ''); if (!/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i.test(k.password)) return 'That does not look like an app password (xxxx-xxxx-xxxx-xxxx). Please do not use your main password'; const s = await bskySession(cfg, k); return s.error || ''; },
  },
  threads: {
    name: 'Threads', gives: 'Lets Radar search Threads for people asking for a developer.', where: 'https://developers.facebook.com/apps/',
    how: 'Your Meta app needs threads_basic and threads_keyword_search. Until Meta approves the app, it finds only your own posts.', fields: [['token', 'Long-lived access token']],
    test: async (cfg, k) => { const r = await get(cfg)(`${THREADS}/me?fields=username`, { headers: { authorization: 'Bearer ' + k.token } }); const j = await r.json().catch(() => ({})); if (!r.ok) return 'Threads said: ' + (j.error?.message || r.status); k.who = clean(j.username, 60); return ''; },
  },
  reddit: {
    name: 'Reddit', gives: 'Lets Radar read r/forhire and the places you chose.', where: 'https://www.reddit.com/prefs/apps',
    how: 'Reddit has to approve new apps first, which can take a while.', fields: [['id', 'Client ID'], ['secret', 'Client secret']],
    test: async (cfg, k) => { const r = await get(cfg)(`${cfg.redditAuthBase || 'https://www.reddit.com'}/api/v1/access_token`, { method: 'POST', body: 'grant_type=client_credentials', headers: { authorization: 'Basic ' + btoa(k.id + ':' + k.secret), 'content-type': 'application/x-www-form-urlencoded' } }); return r.ok && (await r.json().catch(() => ({}))).access_token ? '' : `Reddit answered ${r.status}`; },
  },
  stack: {
    name: 'Stack Exchange', gives: 'Stops Stack Overflow and its sister sites from turning Radar away.', where: 'https://stackapps.com/apps/oauth/register',
    how: 'Register an app with any name. Copy its "Key".', fields: [['key', 'Key']],
    test: async (cfg, k) => { const r = await get(cfg)(`${cfg.stackBase || 'https://api.stackexchange.com'}/2.3/info?site=stackoverflow&key=${encodeURIComponent(k.key)}`); return r.ok ? '' : `Stack Exchange answered ${r.status}`; },
  },
};

export async function bskySession(cfg, k) {
  const r = await get(cfg)(`${cfg.bskyLogin || 'https://bsky.social'}/xrpc/com.atproto.server.createSession`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: k.handle, password: k.password }) });
  const j = await r.json().catch(() => ({})); return r.ok && j.accessJwt ? { token: j.accessJwt } : { error: 'Bluesky said: ' + clean(j.message || r.status, 160) };
}

const all = (repo, uid) => repo.getSetting(uid, 'keys', {});
export async function keyFor(ctx, uid, name) {
  const k = (await all(ctx.repo, uid))[name]; if (!k) return null;
  try { return JSON.parse(await unseal(ctx, uid, k.box)); } catch { return null; }
}
export async function listKeys(ctx, uid) {
  const have = await all(ctx.repo, uid);
  return Object.entries(KEYS).map(([id, k]) => ({ id, name: k.name, gives: k.gives, where: k.where, how: k.how, brain: !!k.brain, fields: k.fields, on: !!have[id], who: have[id]?.who || '', since: have[id]?.at || '' }));
}
export async function saveKey(ctx, uid, id, body = {}) {
  const def = Object.hasOwn(KEYS, id) && KEYS[id]; if (!def) throw fail(404, 'not found');
  const k = {}; for (const [f, label] of def.fields) { k[f] = clean(body[f]); if (!k[f]) throw fail(400, `Fill in: ${label}.`); if (/\s/.test(k[f])) throw fail(400, `${label} has a space in it. Copy it again.`); }
  let bad; try { bad = await def.test(ctx.cfg, k); } catch { bad = `${def.name} did not answer. Try again in a minute`; }
  if (bad) throw fail(400, bad + '. Nothing was saved.');
  const { who, ...secret } = k;
  await ctx.repo.setSetting(uid, 'keys', { ...(await all(ctx.repo, uid)), [id]: { box: await seal(ctx, uid, JSON.stringify(secret)), who: who || k.handle || '', at: new Date().toISOString() } });
  return { ok: true, who: who || k.handle || '' };
}
/* the person's own Claude and Muse, and how they are doing */
export async function listBrains(ctx, uid) {
  const have = await all(ctx.repo, uid); let out = []; try { out = (await ctx.cfg.aiStore?.out()) || []; } catch { /* only a hint */ }
  return Object.entries(KEYS).filter(([, k]) => k.brain).map(([id, k]) => ({ id, name: k.name, gives: k.gives, on: !!have[id], rests: out.find((x) => x.model === brainId({ ownBrain: uid }, id) && x.until > Date.now() + 5 * 60e3)?.until || 0 }));
}
/* a person's own Gemini has its own daily share: when the server's is used up, theirs is not */
const ownStore = (st, uid) => { if (!st || st.own) return st; const p = `own${uid}:`; return { own: true, out: async () => ((await st.out()) || []).flatMap((r) => (r.model.startsWith(p) ? [{ ...r, model: r.model.slice(p.length) }] : /^gemini/.test(r.model) ? [] : [r])), mark: (m, until) => st.mark(/^gemini/.test(m) ? p + m : m, until) }; };
export async function brainKeys(ctx, uid) {
  if (!ctx.sign || uid == null) return {}; const have = await all(ctx.repo, uid); const [c, m, s, g] = await Promise.all(['claude', 'muse', 'search', 'gemini'].map((id) => (have[id] ? keyFor(ctx, uid, id) : null)));
  return { ...(c || m ? { ownBrain: String(uid) } : {}), ...(c ? { anthropicKey: c.key, _claude: null } : {}), ...(m ? { museKey: m.key } : {}), ...(s ? { searchKey: s.key } : {}), ...(g ? { ownGemini: true, geminiKey: g.key, aiStore: ownStore(ctx.cfg.aiStore, uid), _out: null } : {}) };
}
/* the same person's context, thinking with their own Claude or Muse when they connected one */
export async function withBrain(ctx, uid, more = {}) { const b = await brainKeys(ctx, uid).catch(() => ({})); return Object.keys(b).length || Object.keys(more).length ? { ...ctx, cfg: layer(ctx.cfg, { ...more, ...b }) } : ctx; }
export async function dropKey(ctx, uid, id) { const { [id]: _, ...rest } = await all(ctx.repo, uid); await ctx.repo.setSetting(uid, 'keys', rest); return { ok: true }; }

/* the settings a scan runs with: the server's own, plus whatever this person connected */
export async function withKeys(ctx, uid) {
  const have = await all(ctx.repo, uid); const cfg = layer(ctx.cfg, { _reddit: null }); if (!ctx.sign) return cfg;
  const k = Object.fromEntries(await Promise.all(Object.keys(have).map(async (id) => [id, await keyFor(ctx, uid, id)])));
  if (k.github) cfg.githubToken = k.github.token; if (k.stack) cfg.stackKey = k.stack.key; if (k.threads) cfg.threadsToken = k.threads.token;
  if (k.reddit) { cfg.redditId = k.reddit.id; cfg.redditSecret = k.reddit.secret; } if (k.bluesky) cfg.bskyKey = k.bluesky;
  // an account connected by signing in is newer than a pasted key, so it wins
  const [g, t] = await Promise.all([accountOf(ctx, uid, 'github'), accountOf(ctx, uid, 'threads')].map((p) => p.catch(() => null))); if (g) cfg.githubToken = g.token; if (t) cfg.threadsToken = t.token;
  if (await isConnected(ctx.repo, uid, 'bluesky')) { cfg.bsky = (path) => bsky(ctx, uid, path); cfg.bskyKey ||= 'signed in'; }
  return cfg;
}
/* a Threads token lives 60 days; renew it while it still works */
export async function renewThreads(ctx, uid, now = new Date()) {
  const have = await all(ctx.repo, uid); if (!have.threads || now - Date.parse(have.threads.at) < 25 * 864e5) return false;
  const k = await keyFor(ctx, uid, 'threads'); if (!k) return false;
  const r = await get(ctx.cfg)(`https://graph.threads.com/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(k.token)}`); const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) return false;
  await ctx.repo.setSetting(uid, 'keys', { ...(await all(ctx.repo, uid)), threads: { ...have.threads, box: await seal(ctx, uid, JSON.stringify({ token: j.access_token })), at: now.toISOString() } }); return true;
}
