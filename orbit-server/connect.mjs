// "Sign in and allow" for every account a coworker can work with. The person presses one button, signs in on the
// other side and presses Allow. They never see a key.
//   1. POST /api/connect/<id>/start    -> the address to open (signed, and tied to this person)
//   2. the other side sends the browser to /api/connect/<id>/callback, which only hands the answer to the app
//   3. POST /api/connect/<id>/finish   -> the app gives the answer back WITH the person's own login. An address somebody
//      else started can therefore never tie your account to theirs.
// Google, LinkedIn, Threads and Instagram want the app itself registered once, by the owner. GitHub registers itself in
// one press. Bluesky, Mastodon and WordPress (more.mjs) need nothing at all.
import { seal, unseal } from './vault.mjs';
import { googleStart, googleFinish, googleStatus, googleDisconnect, saveClient } from './google.mjs';

const fail = (status, message, more) => Object.assign(new Error(message), { status, ...more });
const te = new TextEncoder(), MIN = 60_000, DAY = 864e5;
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64u = (s) => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
const rand = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => b64u(await crypto.subtle.digest('SHA-256', te.encode(s)));
const clip = (s, n = 160) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const isOwner = async (repo, uid) => String(uid) === String(await repo.firstUserId());
export const call = async (cfg, url, init = {}) => {
  let r; try { r = await (cfg.connectFetch || fetch)(url, { ...init, signal: AbortSignal.timeout(15_000), headers: { accept: 'application/json', 'user-agent': 'aicoworkerr', ...init.headers } }); } catch { throw fail(502, `${new URL(url).hostname} did not answer. Try again in a minute.`); }
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { /* empty or a page */ } return { ok: r.ok, status: r.status, headers: r.headers, j };
};
export const form = (o) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o) });
export const said = (r) => clip(r.j.error_description || r.j.error_message || r.j.error?.message || r.j.message || (typeof r.j.error === 'string' && r.j.error) || r.status);

/* what each account is for, said in the words of the person who connects it */
export const ACCOUNTS = {
  google: { name: 'Gmail', gives: 'Sends the emails you say yes to, from your own address.' },
  github: { name: 'GitHub', gives: 'Patch works on your code. Your articles are published there.' },
  linkedin: { name: 'LinkedIn', gives: 'Puts your posts on your profile: those you approve, and the daily one if you switch it on.', portal: 'https://www.linkedin.com/developers/apps/new',
    steps: ['Create an app. It asks for a LinkedIn company page: use your own, or make one there.', 'Under Products, add "Share on LinkedIn" and "Sign In with LinkedIn using OpenID Connect". Both are given at once.', 'Under Auth, add this address to the redirect URLs, then copy the Client ID and the secret.'] },
  instagram: { name: 'Instagram', gives: 'Brings comments on your posts here, with an answer ready.', needs: 'It must be a creator or business account. Switching is free in Instagram.', portal: 'https://developers.facebook.com/apps/creation/',
    steps: ['Create an app and choose "Manage messaging and content on Instagram".', 'Under "API setup with Instagram login", add your Instagram account. Your own account works without a review by Meta.', 'Under "Set up Instagram business login", paste this address, then copy the Instagram app ID and secret.'] },
  threads: { name: 'Threads', gives: 'Posts what you approved, and brings the answers to it here.', portal: 'https://developers.facebook.com/apps/creation/',
    steps: ['Create an app and choose "Access the Threads API".', 'In that use case add threads_content_publish, threads_read_replies and threads_manage_replies, and add yourself as a Threads tester.', 'In its settings paste this address, then copy the Threads app ID and secret.'] },
  bluesky: { name: 'Bluesky', gives: 'Finds conversations, posts your answers after your yes, and brings the replies.' },
  mastodon: { name: 'Mastodon', gives: 'Posts what you approved, on your own server.' },
  wordpress: { name: 'WordPress', gives: 'Puts your articles on your site as drafts.' },
};
const FREE = new Set(['bluesky', 'mastodon', 'wordpress']); // these need nothing registered by the owner
const META_OPEN = (cfg, id) => !['instagram', 'threads'].includes(id) || String(cfg.connectOpen || '').split(',').includes(id); // until Meta reviews the app, only the owner's own accounts work
export const back = (origin, id) => (id === 'google' ? `${origin}/api/google/callback` : `${origin}/api/connect/${id}/callback`);

/* ---------------- what is stored ---------------- */
export const saveConn = async (ctx, uid, id, { secret, ...open }) => ctx.repo.setSetting(uid, 'conn:' + id, { ...open, box: await seal(ctx, uid, JSON.stringify(secret)), at: open.at || new Date().toISOString() });
export const readConn = async (ctx, uid, id) => { const c = await ctx.repo.getSetting(uid, 'conn:' + id, null); if (!c?.box) return null; try { return { ...c, secret: JSON.parse(await unseal(ctx, uid, c.box)) }; } catch { return null; } };
export const isConnected = async (repo, uid, id) => { const c = await repo.getSetting(uid, 'conn:' + id, null); return !!c?.box && !c.broken; };
const broke = async (ctx, uid, id, why) => { const c = await ctx.repo.getSetting(uid, 'conn:' + id, null); if (c) await ctx.repo.setSetting(uid, 'conn:' + id, { ...c, broken: why }); };
/* the app's own registration: made once by the owner, used by everyone */
export async function appOf(ctx, id) { const o = await ctx.repo.firstUserId(); const a = o == null ? null : await ctx.repo.getSetting(o, 'conn_app:' + id, null); if (!a) return null; try { return { ...a, ...JSON.parse(await unseal(ctx, o, a.box)) }; } catch { return null; } }
export async function saveApp(ctx, uid, id, { secret, ...open }) { await ctx.repo.setSetting(uid, 'conn_app:' + id, { ...open, box: await seal(ctx, uid, JSON.stringify({ secret })), at: new Date().toISOString() }); }

export async function listAccounts(ctx, uid, origin) {
  const { repo, cfg } = ctx; const owner = await isOwner(repo, uid); const have = Object.fromEntries((await repo.settingsLike(uid, 'conn:')).map((x) => [x.key.slice(5), x.value])); const g = await googleStatus(ctx, uid); const out = [];
  for (const [id, a] of Object.entries(ACCOUNTS)) {
    const c = id === 'google' ? { on: g.connected, who: g.email, broken: g.problem } : { on: !!have[id]?.box && !have[id].broken, who: have[id]?.who || '', broken: have[id]?.broken || '', until: have[id]?.renews ? '' : have[id]?.exp ? new Date(have[id].exp).toISOString() : '', note: have[id]?.note || '' };
    const ready = id === 'google' ? g.ready : FREE.has(id) || !!(await appOf(ctx, id));
    if (!owner && !c.on && (!ready || !META_OPEN(cfg, id))) continue; // never a button that cannot work
    out.push({ id, name: a.name, gives: a.gives, needs: a.needs || '', ready, ...c, ...(owner && !ready && a.steps ? { setup: { portal: a.portal, steps: a.steps, address: back(origin, id) } } : {}), ...(owner && !ready && id === 'google' ? { setup: { address: back(origin, id) } } : {}) });
  }
  return { accounts: out, owner, mail: !!cfg.mailDomain, ...(owner ? { doors: await doors(ctx, uid, g) } : {}) };
}
/* what each platform wants from the owner, one time, before every user has the button. In the order worth doing them */
async function doors(ctx, uid, g) {
  const { repo, cfg } = ctx; const app = async (id) => !!(await appOf(ctx, id)); const bots = await import('./relay-places.mjs').then((r) => r.openPlaces(ctx)); const meta = (id) => (META_OPEN(cfg, id) ? '' : 'Only your own account, until Meta has reviewed the app.');
  return [
    { id: 'github', open: await app('github') }, { id: 'google', open: g.ready, note: cfg.googleChecked ? '' : 'Google still shows a warning, and allows 100 people, until it has checked the app.' }, { id: 'mail', open: !!cfg.mailDomain },
    { id: 'discord', open: bots.discord }, { id: 'telegram', open: bots.telegram }, { id: 'slack', open: bots.slack }, { id: 'linkedin', open: await app('linkedin') },
    { id: 'instagram', open: await app('instagram'), note: meta('instagram') }, { id: 'threads', open: await app('threads'), note: meta('threads') }, { id: 'iphone', open: !!(await repo.getSetting(uid, 'share_shortcut', '')) },
  ].map(({ note, ...x }) => ({ ...x, ...(x.open && note ? { note } : {}) }));
}
/* the owner pastes these once, inside the app */
async function putApp(ctx, uid, id, b) {
  if (!(await isOwner(ctx.repo, uid))) throw fail(403, 'Only the owner can do this.'); if (id === 'google') return saveClient(ctx, uid, b);
  const cid = clip(b.client_id, 200), secret = clip(b.client_secret, 300); if (!ACCOUNTS[id]?.steps) throw fail(404, 'not found');
  if (!/^[\w.-]{6,}$/.test(cid)) throw fail(400, 'That ID does not look right. Copy it again.'); if (!/^\S{10,}$/.test(secret)) throw fail(400, 'That secret does not look right. Copy it again.');
  await saveApp(ctx, uid, id, { id: cid, secret }); return { ok: true };
}

/* ---------------- the ticket that goes out and must come back with the same person ---------------- */
export async function ticket(ctx, uid, id, more = {}) { const p = b64u(te.encode(JSON.stringify({ uid, id, exp: Date.now() + 20 * MIN, ...more }))); return p + '.' + (await ctx.sign('connect:' + p)); }
export async function check(ctx, uid, id, state) {
  const [p, sig] = String(state || '').split('.'); if (!p || !sig || sig !== (await ctx.sign('connect:' + p))) throw fail(400, 'That sign-in did not start here. Press Connect again.');
  const t = JSON.parse(un64u(p)); if (t.id !== id) throw fail(400, 'That sign-in did not start here. Press Connect again.'); if (String(t.uid) !== String(uid)) throw fail(403, 'That sign-in was started from another account. Press Connect again.');
  if (!(t.exp > Date.now())) throw fail(400, 'That took too long. Press Connect again.'); return t;
}

export async function start(ctx, uid, id, origin, b = {}) {
  if (!Object.hasOwn(ACCOUNTS, id)) throw fail(404, 'not found'); if (id === 'google') return googleStart(ctx, uid, origin); if (id === 'bluesky') return bskyStart(ctx, uid, origin, clip(b.handle, 100)); if (id === 'mastodon') return (await import('./more.mjs')).mastoStart(ctx, uid, origin, clip(b.handle, 200)); if (id === 'wordpress') return (await import('./more.mjs')).wpStart(ctx, uid, origin, clip(b.handle, 300));
  const app = await appOf(ctx, id); const owner = await isOwner(ctx.repo, uid); if (!META_OPEN(ctx.cfg, id) && !owner) throw fail(403, 'This is not open yet.'); const redirect_uri = back(origin, id);
  if (id === 'github' && !app) {
    if (!owner) throw fail(501, 'This is not set up yet.'); const site = ctx.cfg.portfolioUrl || 'https://aicoworkerr.si';
    // GitHub makes the app from this and sends its keys straight to the server: nothing to copy
    const manifest = { name: 'aicoworkerr', url: site, hook_attributes: { url: origin + '/api/health', active: false }, redirect_url: `${origin}/api/connect/github-app/callback`, callback_urls: [redirect_uri], public: true, request_oauth_on_install: true, default_permissions: { contents: 'write', metadata: 'read', pull_requests: 'write', issues: 'write', actions: 'read' } };
    return { post: 'https://github.com/settings/apps/new?state=' + encodeURIComponent(await ticket(ctx, uid, 'github-app')), fields: { manifest: JSON.stringify(manifest) } };
  }
  if (!app) throw fail(501, 'This is not set up yet.', { setup: true });
  const q = { client_id: app.id, redirect_uri, response_type: 'code', state: await ticket(ctx, uid, id) };
  const [where, scope] = { github: ['https://github.com/login/oauth/authorize'], linkedin: ['https://www.linkedin.com/oauth/v2/authorization', 'openid profile w_member_social'], threads: ['https://threads.com/oauth/authorize', 'threads_basic,threads_content_publish,threads_read_replies,threads_manage_replies'], instagram: ['https://www.instagram.com/oauth/authorize', 'instagram_business_basic,instagram_business_manage_comments'] }[id];
  return { url: where + '?' + new URLSearchParams({ ...q, ...(scope ? { scope } : {}) }) };
}

/* ---------------- after Allow ---------------- */
export async function finish(ctx, uid, id, b, origin) {
  if (b.error) throw fail(400, /denied|cancel/i.test(b.error) ? 'Not connected: you pressed Cancel.' : 'Not connected: ' + clip(b.error)); if (id === 'google') return googleFinish(ctx, uid, b, origin);
  if (id !== 'github-app' && !Object.hasOwn(ACCOUNTS, id)) throw fail(404, 'not found'); const t = await check(ctx, uid, id, b.state); if (id === 'wordpress') return (await import('./more.mjs')).wpFinish(ctx, uid, b, t); const code = String(b.code || '').replace(/#_$/, ''); if (!code) throw fail(400, 'Nothing came back. Press Connect again.');
  const { cfg } = ctx; const redirect_uri = back(origin, id);
  if (id === 'github-app') {
    if (!(await isOwner(ctx.repo, uid))) throw fail(403, 'Only the owner can do this.'); const r = await call(cfg, `https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`, { method: 'POST' });
    if (!r.ok || !r.j.client_secret) throw fail(502, 'GitHub did not finish: ' + said(r)); await saveApp(ctx, uid, 'github', { id: r.j.client_id, slug: r.j.slug, secret: r.j.client_secret });
    return { next: await installAt(ctx, uid, r.j.slug) };
  }
  if (id === 'mastodon') return (await import('./more.mjs')).mastoFinish(ctx, uid, { ...b, code }, t);
  if (id === 'bluesky') return bskyFinish(ctx, uid, { ...b, code }, t, origin); const app = await appOf(ctx, id); if (!app) throw fail(501, 'This is not set up yet.');
  const auth = { client_id: app.id, client_secret: app.secret, redirect_uri, code, grant_type: 'authorization_code' }; const bad = (r) => fail(502, `${ACCOUNTS[id].name} did not finish: ${said(r)}`);
  if (id === 'github') {
    const r = await call(cfg, 'https://github.com/login/oauth/access_token', form({ client_id: app.id, client_secret: app.secret, code, redirect_uri })); if (!r.j.access_token) throw bad(r); const h = { headers: { authorization: 'Bearer ' + r.j.access_token } };
    const me = await call(cfg, 'https://api.github.com/user', h); let note = '';
    const ins = await call(cfg, 'https://api.github.com/user/installations', h); const mine = (ins.j.installations || []).filter((x) => String(x.app_slug || app.slug) === app.slug);
    // signing in alone shows no code: GitHub also asks which repositories. The person goes straight on to that page
    if (!mine.length && ins.ok && !b.installation_id) { await keepGitHub(ctx, uid, r.j, me.j.login, 'No repository chosen yet.'); return { next: await installAt(ctx, uid, app.slug) }; }
    if (await isOwner(ctx.repo, uid)) { // the owner publishes, so one repository must be among them
      const want = String(cfg.githubRepo || '').toLowerCase(); let has = false;
      for (const x of mine) { const rs = await call(cfg, `https://api.github.com/user/installations/${x.id}/repositories?per_page=100`, h); has ||= (rs.j.repositories || []).some((y) => String(y.full_name).toLowerCase() === want); }
      if (!has) note = `Publishing needs the repository ${want.split('/')[1]}. Choose it on GitHub.`;
    }
    await keepGitHub(ctx, uid, r.j, me.j.login, note); return { ok: true, who: me.j.login || '', note };
  }
  if (id === 'linkedin') {
    const r = await call(cfg, 'https://www.linkedin.com/oauth/v2/accessToken', form(auth)); if (!r.j.access_token) throw bad(r); const me = await call(cfg, 'https://api.linkedin.com/v2/userinfo', { headers: { authorization: 'Bearer ' + r.j.access_token } }); if (!me.j.sub) throw bad(me);
    await saveConn(ctx, uid, id, { who: clip(me.j.name, 80), id: me.j.sub, exp: Date.now() + (r.j.expires_in || 5184000) * 1000, secret: { token: r.j.access_token } }); return { ok: true, who: me.j.name || '' };
  }
  const M = META[id]; const r = await call(cfg, M.token, form(auth)); const got = r.j.data?.[0] || r.j; if (!got.access_token) throw bad(r);
  const long = await call(cfg, `${M.base}/access_token?${new URLSearchParams({ grant_type: M.long, client_secret: app.secret, access_token: got.access_token })}`); if (!long.j.access_token) throw bad(long);
  const me = await call(cfg, `${M.base}/${M.v}/me?fields=${M.me}`, { headers: { authorization: 'Bearer ' + long.j.access_token } }); if (!me.ok) throw bad(me);
  await saveConn(ctx, uid, id, { who: '@' + (me.j.username || ''), id: String(me.j.user_id || me.j.id || got.user_id), renews: true, exp: Date.now() + (long.j.expires_in || 5184000) * 1000, secret: { token: long.j.access_token } }); return { ok: true, who: '@' + (me.j.username || '') };
}
export const META = {
  threads: { base: 'https://graph.threads.com', v: 'v1.0', token: 'https://graph.threads.com/oauth/access_token', long: 'th_exchange_token', renew: 'th_refresh_token', me: 'id,username' },
  instagram: { base: 'https://graph.instagram.com', v: 'v27.0', token: 'https://api.instagram.com/oauth/access_token', long: 'ig_exchange_token', renew: 'ig_refresh_token', me: 'user_id,username' },
};
const installAt = async (ctx, uid, slug) => `https://github.com/apps/${slug}/installations/new?state=${encodeURIComponent(await ticket(ctx, uid, 'github'))}`;
const keepGitHub = (ctx, uid, t, who, note) => saveConn(ctx, uid, 'github', { who: clip(who, 60), note, renews: !!t.refresh_token, exp: t.expires_in ? Date.now() + t.expires_in * 1000 : 0, secret: { token: t.access_token, refresh: t.refresh_token || '' } });

/* The account, with a token that works right now. Renews it when it is about to end. null = not connected. */
export async function accountOf(ctx, uid, id) {
  const c = await readConn(ctx, uid, id); if (!c || c.broken) return null; const left = c.exp ? c.exp - Date.now() : Infinity; const out = { id: c.id, who: c.who, token: c.secret.token };
  if (id === 'linkedin') { if (left > 0) return out; await broke(ctx, uid, id, 'LinkedIn asks you to sign in again every two months.'); return null; }
  if (id === 'github') {
    if (left > 5 * MIN) return out; const app = await appOf(ctx, id); if (!app || !c.secret.refresh) return null;
    const r = await call(ctx.cfg, 'https://github.com/login/oauth/access_token', form({ client_id: app.id, client_secret: app.secret, grant_type: 'refresh_token', refresh_token: c.secret.refresh })).catch(() => null);
    if (r?.j.access_token) { await keepGitHub(ctx, uid, r.j, c.who, c.note); return { ...out, token: r.j.access_token }; } const now = await readConn(ctx, uid, id); if (now && now.secret.token !== c.secret.token) return { ...out, token: now.secret.token }; // another request renewed it first
    if (r?.j.error) await broke(ctx, uid, id, 'GitHub asks you to sign in again.'); return null;
  }
  const M = META[id]; if (!M) return out; if (left <= 0) { await broke(ctx, uid, id, `${ACCOUNTS[id].name} asks you to sign in again.`); return null; }
  if (left < 30 * DAY && Date.now() - Date.parse(c.at) > DAY) { const r = await call(ctx.cfg, `${M.base}/refresh_access_token?${new URLSearchParams({ grant_type: M.renew, access_token: c.secret.token })}`).catch(() => null); if (r?.j.access_token) { await saveConn(ctx, uid, id, { who: c.who, id: c.id, renews: true, exp: Date.now() + (r.j.expires_in || 5184000) * 1000, secret: { token: r.j.access_token } }); out.token = r.j.access_token; } }
  return out;
}
export async function disconnect(ctx, uid, id) { if (id === 'google') return googleDisconnect(ctx, uid); if (!Object.hasOwn(ACCOUNTS, id)) throw fail(404, 'not found'); if (id === 'bluesky') await bskyRevoke(ctx, uid).catch(() => {}); if (id === 'mastodon') await (await import('./more.mjs')).mastoBye(ctx, uid).catch(() => {}); await ctx.repo.delSetting(uid, 'conn:' + id); return { ok: true }; }

/* ---------------- Bluesky: the open standard, so any app may ask. Every request is signed with a key of its own (DPoP) ---------------- */
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };
const newKey = async () => { const k = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']); const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', k.privateKey); return { kty, crv, x, y, d }; };
const pub = ({ kty, crv, x, y }) => ({ kty, crv, x, y });
async function jws(jwk, head, body) { const k = await crypto.subtle.importKey('jwk', jwk, EC, false, ['sign']); const s = b64u(te.encode(JSON.stringify({ alg: 'ES256', ...head }))) + '.' + b64u(te.encode(JSON.stringify(body))); return s + '.' + b64u(await crypto.subtle.sign(SIG, k, te.encode(s))); }
async function serverKey(ctx) {
  const o = await ctx.repo.firstUserId(); if (o == null) throw fail(501, 'not ready'); const get = async () => { const b = await ctx.repo.getSetting(o, 'conn_key', null); return b ? JSON.parse(await unseal(ctx, o, b)) : null; };
  const had = await get(); if (had) return had; await ctx.repo.setSetting(o, 'conn_key', await seal(ctx, o, JSON.stringify({ ...(await newKey()), kid: rand(8) }))); return get();
}
const clientId = (origin) => origin + '/api/connect/bluesky/client.json'; const SCOPE = 'atproto transition:generic';
export async function bskyClient(ctx, origin) {
  const k = await serverKey(ctx); return { client_id: clientId(origin), client_name: 'aicoworkerr', application_type: 'web', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPE, redirect_uris: [back(origin, 'bluesky')], token_endpoint_auth_method: 'private_key_jwt', token_endpoint_auth_signing_alg: 'ES256', dpop_bound_access_tokens: true, jwks: { keys: [{ ...pub(k), kid: k.kid, use: 'sig', alg: 'ES256' }] } };
}
/* addresses that come from someone's profile: only real, public web servers */
const web = (u) => { let x; try { x = new URL(u); } catch { throw fail(502, 'That Bluesky account has no address we can use.'); } if (x.protocol !== 'https:' || x.port || !/\.[a-z]{2,}$/i.test(x.hostname) || /\.(local|internal|localhost|home|lan)$/i.test(x.hostname)) throw fail(502, 'That Bluesky account has no address we can use.'); return x.origin; };
const nonces = new Map();
async function dpop(cfg, key, url, init = {}, token = '') {
  const u = new URL(url), htu = u.origin + u.pathname; const ath = token ? await sha(token) : undefined; let r;
  for (let n = 0; n < 2; n++) {
    const nonce = nonces.get(u.origin); const proof = await jws(key, { typ: 'dpop+jwt', jwk: pub(key) }, { jti: rand(16), htm: init.method || 'GET', htu, iat: Math.floor(Date.now() / 1000), ...(nonce ? { nonce } : {}), ...(ath ? { ath } : {}) });
    r = await call(cfg, url, { ...init, headers: { ...init.headers, dpop: proof, ...(token ? { authorization: 'DPoP ' + token } : {}) } }); const fresh = r.headers.get('dpop-nonce'); if (fresh) nonces.set(u.origin, fresh);
    if (!fresh || r.ok || !(r.j.error === 'use_dpop_nonce' || /use_dpop_nonce/.test(r.headers.get('www-authenticate') || ''))) break; // first contact: the server names the number it wants
  }
  return r;
}
const didDoc = async (cfg, did) => { const r = await call(cfg, did.startsWith('did:web:') ? web('https://' + did.slice(8)) + '/.well-known/did.json' : 'https://plc.directory/' + did); const pds = (r.j.service || []).find((s) => String(s.id).endsWith('#atproto_pds'))?.serviceEndpoint; return { pds: web(pds), handle: String((r.j.alsoKnownAs || []).find((x) => x.startsWith('at://')) || '').slice(5) }; };
const issuerOf = async (cfg, pds) => web((await call(cfg, pds + '/.well-known/oauth-protected-resource')).j.authorization_servers?.[0]);
const server = async (cfg, iss) => { const r = await call(cfg, iss + '/.well-known/oauth-authorization-server'); if (r.j.issuer !== iss) throw fail(502, 'Bluesky\'s sign-in did not answer. Try again in a minute.'); return r.j; };
async function proveClient(ctx, origin, iss) { const k = await serverKey(ctx); const id = clientId(origin); const now = Math.floor(Date.now() / 1000); return { client_id: id, client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: await jws(k, { kid: k.kid }, { iss: id, sub: id, aud: iss, jti: rand(16), iat: now, exp: now + 60 }) }; }

async function bskyStart(ctx, uid, origin, handle) {
  const { cfg } = ctx; let iss = 'https://bsky.social', did = '';
  if (handle) { const r = await call(cfg, 'https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=' + encodeURIComponent(handle.replace(/^@/, ''))); if (!/^did:(plc|web):/.test(r.j.did || '')) throw fail(400, 'Bluesky does not know that name. It looks like name.bsky.social.'); did = r.j.did; iss = await issuerOf(cfg, (await didDoc(cfg, did)).pds); }
  const s = await server(cfg, iss); const key = await newKey(), verifier = rand(48), n = rand(12);
  const r = await dpop(cfg, key, s.pushed_authorization_request_endpoint, form({ ...(await proveClient(ctx, origin, iss)), response_type: 'code', redirect_uri: back(origin, 'bluesky'), scope: SCOPE, state: await ticket(ctx, uid, 'bluesky', { n }), code_challenge: await sha(verifier), code_challenge_method: 'S256', ...(handle ? { login_hint: handle.replace(/^@/, '') } : {}) }));
  if (!r.j.request_uri) throw fail(502, 'Bluesky said: ' + said(r), { ask: handle ? undefined : 'handle' });
  await ctx.repo.setSetting(uid, 'conn_flow', await seal(ctx, uid, JSON.stringify({ n, key, verifier, iss, did }))); return { url: s.authorization_endpoint + '?' + new URLSearchParams({ client_id: clientId(origin), request_uri: r.j.request_uri }) };
}
async function bskyFinish(ctx, uid, b, t, origin) {
  const { cfg } = ctx; let f = null; try { f = JSON.parse(await unseal(ctx, uid, await ctx.repo.getSetting(uid, 'conn_flow', ''))); } catch { /* none */ } if (!f || f.n !== t.n || b.iss !== f.iss) throw fail(400, 'That sign-in is not the latest one. Press Connect again.'); await ctx.repo.delSetting(uid, 'conn_flow');
  const s = await server(cfg, f.iss); const r = await dpop(cfg, f.key, s.token_endpoint, form({ ...(await proveClient(ctx, origin, f.iss)), grant_type: 'authorization_code', code: b.code, redirect_uri: back(origin, 'bluesky'), code_verifier: f.verifier })); const did = r.j.sub; if (!r.j.access_token || !/^did:/.test(did || '')) throw fail(502, 'Bluesky did not finish: ' + said(r));
  if (f.did && f.did !== did) throw fail(400, 'You signed in with a different Bluesky account. Press Connect again.'); const doc = await didDoc(cfg, did); if ((await issuerOf(cfg, doc.pds)) !== f.iss) throw fail(400, 'Bluesky could not prove that account. Press Connect again.'); // the account itself must name this sign-in server
  await saveConn(ctx, uid, 'bluesky', { who: '@' + doc.handle, id: did, renews: true, secret: { ...keepBsky(r.j), key: f.key, iss: f.iss, pds: doc.pds, origin } }); return { ok: true, who: '@' + doc.handle };
}
const keepBsky = (j) => ({ token: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 600) * 1000 });
async function bskyRenew(ctx, uid, c) {
  const s = c.secret; const srv = await server(ctx.cfg, s.iss); const r = await dpop(ctx.cfg, s.key, srv.token_endpoint, form({ ...(await proveClient(ctx, s.origin, s.iss)), grant_type: 'refresh_token', refresh_token: s.refresh }));
  if (r.j.access_token) { const n = { ...c, secret: { ...s, ...keepBsky(r.j) } }; const { box, ...open } = n; await saveConn(ctx, uid, 'bluesky', open); return n; }
  const now = await readConn(ctx, uid, 'bluesky'); if (now && now.secret.refresh !== s.refresh) return now; // another request renewed it first: a renewal works only once
  if (r.status < 500) await broke(ctx, uid, 'bluesky', 'Bluesky asks you to sign in again.'); throw fail(409, 'Bluesky asks you to sign in again.');
}
/* one signed request to the person's own Bluesky server */
export async function bsky(ctx, uid, path, body) {
  let c = await readConn(ctx, uid, 'bluesky'); if (!c || c.broken) throw fail(409, 'Connect Bluesky first.'); if (c.secret.exp < Date.now() + MIN) c = await bskyRenew(ctx, uid, c);
  const go = () => dpop(ctx.cfg, c.secret.key, `${c.secret.pds}/xrpc/${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}, c.secret.token);
  let r = await go(); if (r.status === 401) { c = await bskyRenew(ctx, uid, c); r = await go(); } if (!r.ok) throw fail(502, 'Bluesky said: ' + said(r)); return r.j;
}
export const bskyId = async (repo, uid) => (await repo.getSetting(uid, 'conn:bluesky', null))?.id || '';
async function bskyRevoke(ctx, uid) { const c = await readConn(ctx, uid, 'bluesky'); if (!c) return; const s = await server(ctx.cfg, c.secret.iss); if (s.revocation_endpoint) await dpop(ctx.cfg, c.secret.key, s.revocation_endpoint, form({ ...(await proveClient(ctx, c.secret.origin, c.secret.iss)), token: c.secret.refresh })); }

/* ---------------- routes ---------------- */
/* The other side sends the browser here. No login travels with that, so nothing is stored: the app takes it from here. */
export function connectBack(cfg, p, q) {
  const m = p === '/api/google/callback' ? [0, 'google'] : /^\/api\/connect\/([a-z-]+)\/callback$/.exec(p); if (!m) return null;
  const keep = new URLSearchParams({ connect: m[1] }); for (const k of ['code', 'state', 'iss', 'error', 'installation_id', ...(m[1] === 'wordpress' ? ['user_login', 'password'] : [])]) if (q.get(k)) keep.set(k, q.get(k).slice(0, 4000)); return `${cfg.portfolioUrl || 'https://aicoworkerr.si'}/orbit/#${keep}`;
}
export async function connectRoute(ctx, { p, M, uid, json, origin }) {
  const m = /^\/api\/connect(?:\/([a-z-]+)(?:\/(start|finish|app))?)?$/.exec(p); if (!m) return null; const [, id, act] = m;
  try {
    if (!id) return M === 'GET' ? { status: 200, body: await listAccounts(ctx, uid, origin) } : null; if (ctx.repo.limited && (await ctx.repo.limited('connect:' + uid, 40, 3600e3))) throw fail(429, 'Too many tries. Wait an hour.');
    if (act === 'start' && M === 'POST') return { status: 200, body: await start(ctx, uid, id, origin, await json()) }; if (act === 'finish' && M === 'POST') return { status: 200, body: await finish(ctx, uid, id, await json(), origin) };
    if (act === 'app' && M === 'PUT') return { status: 200, body: await putApp(ctx, uid, id, await json()) }; if (!act && M === 'DELETE') return { status: 200, body: await disconnect(ctx, uid, id) }; return null;
  } catch (e) { if (!e.status) { ctx.log?.('connect ' + id + ': ' + e.message); return { status: 502, body: { error: 'That did not work. Press Connect again.' } }; } return { status: e.status, body: { error: e.message, ...(e.ask ? { ask: e.ask } : {}), ...(e.setup ? { setup: true } : {}) } }; }
}
