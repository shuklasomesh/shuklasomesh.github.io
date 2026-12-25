// The platforms people build and work with. Each of them runs its own official address for assistants (the open MCP
// standard), so one piece of code here connects them all: press Connect, sign in on their page, press Allow.
//   - nothing has to be registered by hand anywhere: this server introduces itself to each platform by itself, once.
//   - the login stays with the platform. Here is only a sealed key that the person can take back at any time.
//   - what only reads may run by itself. Everything else is shown first and waits for a yes (patch.mjs).
import { seal, unseal } from './vault.mjs';
import { ticket, check, appOf, saveApp, back } from './connect.mjs';
import { fail, line } from './relay.mjs';

const MIN = 60_000; const te = new TextEncoder(); const b64u = (x) => btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const T = (name, url, kind, gives, more = {}) => ({ name, url, kind, gives, ...more });
export const TOOLS = {
  vercel: T('Vercel', 'https://mcp.vercel.com', 'Hosting', 'Projects, deployments and build logs.'),
  netlify: T('Netlify', 'https://netlify-mcp.netlify.app/mcp', 'Hosting', 'Sites, deploys and settings.'),
  cloudflare: T('Cloudflare', 'https://bindings.mcp.cloudflare.com/mcp', 'Hosting', 'Workers, databases and storage.'),
  cflogs: T('Cloudflare logs', 'https://observability.mcp.cloudflare.com/mcp', 'Errors and numbers', 'Why a Worker fails, from its own logs.'),
  railway: T('Railway', 'https://mcp.railway.com', 'Hosting', 'Services, deploys and logs.'),
  gitlab: T('GitLab', 'https://gitlab.com/api/v4/mcp', 'Code', 'Projects, issues, merge requests and pipelines.'),
  sentry: T('Sentry', 'https://mcp.sentry.dev/mcp', 'Errors and numbers', 'Errors real people hit, with the line of code.'),
  posthog: T('PostHog', 'https://mcp.posthog.com/mcp', 'Errors and numbers', 'What people do in your product.'),
  supabase: T('Supabase', 'https://mcp.supabase.com/mcp', 'Databases', 'Tables, queries and logs.'),
  neon: T('Neon', 'https://mcp.neon.tech/mcp', 'Databases', 'Postgres databases and branches.'),
  prisma: T('Prisma', 'https://mcp.prisma.io/mcp', 'Databases', 'Prisma Postgres databases.'),
  postman: T('Postman', 'https://mcp.postman.com/mcp', 'Code', 'API collections and tests.'),
  huggingface: T('Hugging Face', 'https://huggingface.co/mcp', 'Code', 'Models, datasets and papers.'),
  linear: T('Linear', 'https://mcp.linear.app/mcp', 'Planning', 'Issues and projects.'),
  jira: T('Jira and Confluence', 'https://mcp.atlassian.com/v1/mcp', 'Planning', 'Tickets and team pages.'),
  notion: T('Notion', 'https://mcp.notion.com/mcp', 'Planning', 'Pages and databases.'),
  airtable: T('Airtable', 'https://mcp.airtable.com/mcp', 'Planning', 'Bases and records.'),
  monday: T('monday.com', 'https://mcp.monday.com/mcp', 'Planning', 'Boards and items.'),
  webflow: T('Webflow', 'https://mcp.webflow.com/mcp', 'Websites and design', 'Pages and content.'),
  wix: T('Wix', 'https://mcp.wix.com/mcp', 'Websites and design', 'Your Wix site.'),
  canva: T('Canva', 'https://mcp.canva.com/mcp', 'Websites and design', 'Designs and exports.'),
  stripe: T('Stripe', 'https://mcp.stripe.com', 'Payments', 'Looks at payments. It can never charge or refund.', { look: true }),
  razorpay: T('Razorpay', 'https://mcp.razorpay.com/mcp', 'Payments', 'Looks at payments. It can never charge or refund.', { look: true }),
};
const get = async (cfg, url, init = {}) => { if (!/^https:\/\//.test(url)) throw fail(502, 'That address is not safe.'); const r = await (cfg.connectFetch || fetch)(url, { ...init, signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json', 'user-agent': 'aicoworkerr', ...init.headers } }); return { ok: r.ok, status: r.status, headers: r.headers, j: await r.json().catch(() => ({})) }; };
const form = (o) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o) });
const trim = (s) => String(s).replace(/\/$/, '');

/* where this platform's sign-in lives: it says so itself */
async function doorOf(cfg, id) {
  const { url } = TOOLS[id], u = new URL(url), path = u.pathname === '/' ? '' : trim(u.pathname); const ok = async (x) => { try { const r = await get(cfg, x); return r.ok && typeof r.j === 'object' ? r.j : null; } catch { return null; } };
  const res = (path && (await ok(`${u.origin}/.well-known/oauth-protected-resource${path}`))) || (await ok(`${u.origin}/.well-known/oauth-protected-resource`)) || {}; const as = new URL(res.authorization_servers?.[0] || u.origin); const p = as.pathname === '/' ? '' : trim(as.pathname);
  const d = (await ok(`${as.origin}/.well-known/oauth-authorization-server${p}`)) || (await ok(`${as.origin}${p}/.well-known/openid-configuration`)) || (await ok(`${as.origin}/.well-known/oauth-authorization-server`));
  if (![d?.authorization_endpoint, d?.token_endpoint].every((x) => /^https:\/\//.test(x || ''))) throw fail(502, `${TOOLS[id].name} did not answer. Try again in a minute.`);
  return { issuer: d.issuer || '', auth: d.authorization_endpoint, token: d.token_endpoint, reg: d.registration_endpoint || '', card: d.client_id_metadata_document_supported === true, ways: d.token_endpoint_auth_methods_supported || ['client_secret_basic'], scope: (res.scopes_supported || []).join(' '), resource: res.resource || url };
}
export const toolClient = (origin) => ({ client_id: `${origin}/api/tools/client.json`, client_name: 'aicoworkerr', client_uri: 'https://aicoworkerr.si', redirect_uris: [back(origin, 'tool')], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' });
/* our own introduction to that platform: made on the first Connect, then used for everybody */
async function clientOf(ctx, id, origin) {
  const key = 'tool-' + id, redirect = back(origin, 'tool'); const had = await appOf(ctx, key); if (had?.redirect === redirect) return had; const door = await doorOf(ctx.cfg, id); const o = await ctx.repo.firstUserId();
  const way = ['none', 'client_secret_post', 'client_secret_basic'].find((w) => door.ways.includes(w)) || 'client_secret_post'; let app = null;
  if (door.reg) { const { client_id: _, ...me } = toolClient(origin); const r = await get(ctx.cfg, door.reg, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...me, token_endpoint_auth_method: way }) }); if (r.ok && r.j.client_id) app = { id: r.j.client_id, way: r.j.token_endpoint_auth_method || way, secret: r.j.client_secret || '' }; else if (!door.card) throw fail(502, `${TOOLS[id].name} does not let new apps sign in yet: ${line(r.j.error_description || r.j.error || r.status, 140)}`); }
  if (!app && door.card) app = { id: toolClient(origin).client_id, way: 'none', secret: '' }; if (!app) throw fail(502, `${TOOLS[id].name} has no open sign-in.`); const x = { ...app, door, redirect }; await saveApp(ctx, o, key, x); return x;
}
const pkce = async (ctx, state) => { const v = (await ctx.sign('pkce:' + state)).replace(/[^\w-]/g, '').slice(0, 64).padEnd(43, 'a'); return { v, c: b64u(await crypto.subtle.digest('SHA-256', te.encode(v))) }; };
export async function startTool(ctx, uid, id, origin) {
  if (!Object.hasOwn(TOOLS, id)) throw fail(404, 'not found'); const app = await clientOf(ctx, id, origin); const state = await ticket(ctx, uid, 'tool', { tool: id }); const { c } = await pkce(ctx, state);
  const u = new URL(app.door.auth); for (const [k, v] of Object.entries({ response_type: 'code', client_id: app.id, redirect_uri: app.redirect, state, code_challenge: c, code_challenge_method: 'S256', resource: app.door.resource, ...(app.door.scope ? { scope: app.door.scope } : {}) })) u.searchParams.set(k, v); return { url: u.href };
}
async function tokenFrom(ctx, app, id, more) {
  const f = { ...more, resource: app.door.resource, ...(app.way === 'client_secret_basic' ? {} : { client_id: app.id }), ...(app.way === 'client_secret_post' ? { client_secret: app.secret } : {}) }; const init = form(f); if (app.way === 'client_secret_basic') init.headers.authorization = 'Basic ' + btoa(`${encodeURIComponent(app.id)}:${encodeURIComponent(app.secret)}`);
  const r = await get(ctx.cfg, app.door.token, init); if (!r.j.access_token) throw fail(502, `${TOOLS[id].name} did not finish: ${line(r.j.error_description || r.j.error || r.status, 140)}`); return { token: r.j.access_token, refresh: r.j.refresh_token || more.refresh_token || '', exp: r.j.expires_in ? Date.now() + r.j.expires_in * 1000 : 0 };
}
const keep = async (ctx, uid, id, t, more = {}) => { const x = { at: new Date().toISOString(), ...more, exp: t.exp, broken: '', box: await seal(ctx, uid, JSON.stringify({ token: t.token, refresh: t.refresh })) }; await ctx.repo.setSetting(uid, 'tool:' + id, x); return x; };
export async function finishTool(ctx, uid, b) {
  if (b.error) throw fail(400, /denied|cancel/i.test(b.error) ? 'Not connected: you pressed Cancel.' : 'Not connected: ' + line(b.error, 140)); const t = await check(ctx, uid, 'tool', b.state); const id = t.tool; if (!Object.hasOwn(TOOLS, id) || !b.code) throw fail(400, 'Nothing came back. Press Connect again.');
  const app = await appOf(ctx, 'tool-' + id); if (!app) throw fail(400, 'Press Connect again.'); if (b.iss && app.door.issuer && trim(b.iss) !== trim(app.door.issuer)) throw fail(400, 'That answer came from somebody else. Press Connect again.');
  const { v } = await pkce(ctx, b.state); const got = await tokenFrom(ctx, app, id, { grant_type: 'authorization_code', code: String(b.code), redirect_uri: app.redirect, code_verifier: v }); await keep(ctx, uid, id, got); const list = await learn(ctx, uid, id); return { tool: id, name: TOOLS[id].name, can: list.length };
}
async function keyOf(ctx, uid, id, force) {
  const c = await ctx.repo.getSetting(uid, 'tool:' + id, null); if (!c?.box || c.broken) throw fail(409, `Connect ${TOOLS[id].name} first.`, { tool: id }); const s = JSON.parse(await unseal(ctx, uid, c.box)); if (!force && (!c.exp || c.exp - Date.now() > MIN)) return s.token;
  const lost = async () => { const now = await ctx.repo.getSetting(uid, 'tool:' + id, null); if (now && now.box !== c.box) return JSON.parse(await unseal(ctx, uid, now.box)).token; await ctx.repo.setSetting(uid, 'tool:' + id, { ...c, broken: `${TOOLS[id].name} asks you to sign in again.` }); throw fail(409, `${TOOLS[id].name} asks you to sign in again.`, { tool: id }); };
  if (!s.refresh) return lost(); const app = await appOf(ctx, 'tool-' + id); if (!app) return lost(); try { const t = await tokenFrom(ctx, app, id, { grant_type: 'refresh_token', refresh_token: s.refresh }); await keep(ctx, uid, id, t, { at: c.at }); return t.token; } catch { return lost(); }
}

/* ---------------- talking to the platform: JSON in, JSON or a short stream out ---------------- */
async function answerIn(r, id) {
  if (!/event-stream/.test(r.headers.get('content-type') || '')) return r.json().catch(() => ({})); const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
  for (;;) { const { done, value } = await rd.read(); buf += done ? '\n\n' : dec.decode(value, { stream: true }); buf = buf.replace(/\r\n/g, '\n'); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n'); buf = buf.slice(i + 2); try { const j = JSON.parse(data); if (j.id === id) { rd.cancel().catch(() => {}); return j; } } catch { /* a comment or a ping */ } } if (done) return {}; if (buf.length > 4e6) { rd.cancel().catch(() => {}); throw fail(502, 'That answer was too large.'); } }
}
async function session(ctx, uid, id) {
  let token = await keyOf(ctx, uid, id), sid = '', ver = '2025-06-18', n = 0; const { name, url } = TOOLS[id];
  const rpc = async (method, params, again = true) => {
    const note = method.startsWith('notifications/'), k = note ? undefined : ++n; let r; try { r = await (ctx.cfg.connectFetch || fetch)(url, { method: 'POST', signal: AbortSignal.timeout(45_000), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + token, 'user-agent': 'aicoworkerr', ...(method === 'initialize' ? {} : { 'mcp-protocol-version': ver }), ...(sid ? { 'mcp-session-id': sid } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', ...(note ? {} : { id: k }), method, params }) }); } catch { throw fail(502, `${name} did not answer.`); }
    if (r.status === 401 && again) { token = await keyOf(ctx, uid, id, true); return rpc(method, params, false); } if (note) { r.body?.cancel().catch(() => {}); return null; } if (r.status === 401 || r.status === 403) throw fail(502, `${name} did not allow this.`);
    sid ||= r.headers.get('mcp-session-id') || ''; const j = await answerIn(r, k); if (j.error) throw fail(502, `${name} said: ${line(j.error.message, 200)}`); if (!r.ok || !j.result) throw fail(502, `${name} did not answer (${r.status}).`); return j.result;
  };
  const hi = await rpc('initialize', { protocolVersion: ver, capabilities: {}, clientInfo: { name: 'aicoworkerr', version: '1' } }); ver = hi.protocolVersion || ver; await rpc('notifications/initialized', {}).catch(() => {}); return rpc;
}
const CHANGES = new Set('create update delete remove deploy redeploy publish unpublish send write insert upsert edit modify merge pause restore reset execute exec run apply import upload move rename add set cancel refund capture pay charge invite buy purchase transfer payout post put patch start stop restart rollback promote assign comment reply generate make enable disable install migrate revoke rotate archive duplicate copy commit push close resolve'.split(' ')), READS = new Set('get list search read fetch find view describe query whoami docs show lookup'.split(' '));
/* Does it only read? The platform must say so, or the name must say so and nothing speaks against it */
export function onlyReads(t) {
  const a = t.annotations || {}; const w = String(t.name || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/); if (w.some((x) => CHANGES.has(x))) return false; // whole words: "list_deployments" reads, "deploy" does not
  return a.readOnlyHint === true || (a.readOnlyHint === undefined && a.destructiveHint !== true && w.some((x) => READS.has(x)));
}
async function learn(ctx, uid, id) {
  const rpc = await session(ctx, uid, id); const out = []; let cursor; do { const r = await rpc('tools/list', cursor ? { cursor } : {}); out.push(...(r.tools || [])); cursor = r.nextCursor; } while (cursor && out.length < 200);
  const list = out.map((t) => ({ name: String(t.name).slice(0, 100), desc: line(t.description, 260), takes: shape(t.inputSchema), ro: onlyReads(t) })).filter((t) => !TOOLS[id].look || t.ro).slice(0, 120); await ctx.repo.setSetting(uid, 'tooldef:' + id, list); return list;
}
/* what a tool wants, in one short line a model understands: "repo: string*, limit: integer" */
export function shape(s, deep = 0) {
  if (!s || typeof s !== 'object') return ''; const need = new Set(s.required || []); const type = (v) => (v.enum ? v.enum.slice(0, 12).map((x) => JSON.stringify(x)).join('|') : v.type === 'array' ? `[${type(v.items || {})}]` : v.type === 'object' && v.properties && deep < 2 ? `{${shape(v, deep + 1)}}` : [].concat(v.type || v.anyOf?.map((x) => x.type) || 'any').join('|'));
  return Object.entries(s.properties || {}).slice(0, 24).map(([k, v]) => `${k}: ${type(v || {})}${need.has(k) ? '*' : ''}`).join(', ').slice(0, 700);
}
export async function useTool(ctx, uid, id, name, args) {
  const def = ((await ctx.repo.getSetting(uid, 'tooldef:' + id, null)) || []).find((t) => t.name === name); if (!def) throw fail(404, `${TOOLS[id]?.name || id} has no "${name}".`); if (TOOLS[id].look && !def.ro) throw fail(403, 'Payments can only be looked at.');
  const rpc = await session(ctx, uid, id); const r = await rpc('tools/call', { name, arguments: args || {} }); const said = (r.content || []).map((c) => (c.type === 'text' ? c.text : c.type === 'resource' ? c.resource?.text || c.resource?.uri || '' : `[${c.type}]`)).join('\n') || (r.structuredContent ? JSON.stringify(r.structuredContent) : ''); if (r.isError) throw fail(502, line(said, 600) || 'It did not work.'); return said;
}
export async function toolsOf(ctx, uid) { const on = (await ctx.repo.settingsLike(uid, 'tool:')).filter((x) => !x.value.broken).map((x) => x.key.slice(5)); return (await Promise.all(on.filter((id) => TOOLS[id]).map(async (id) => ((await ctx.repo.getSetting(uid, 'tooldef:' + id, null)) || []).map((t) => ({ ...t, id: `${id}.${t.name}`, place: id }))))).flat(); }
export async function listTools(ctx, uid) {
  const have = Object.fromEntries((await ctx.repo.settingsLike(uid, 'tool:')).map((x) => [x.key.slice(5), x.value]));
  return Object.entries(TOOLS).map(([id, t]) => ({ id, name: t.name, kind: t.kind, gives: t.gives, on: !!have[id] && !have[id].broken, broken: have[id]?.broken || '' }));
}
export async function dropTool(ctx, uid, id) { if (!Object.hasOwn(TOOLS, id)) throw fail(404, 'not found'); await ctx.repo.delSetting(uid, 'tool:' + id); await ctx.repo.delSetting(uid, 'tooldef:' + id); return { ok: true }; }
