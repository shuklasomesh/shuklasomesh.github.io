// Agents the person already has elsewhere (Claude, Muse, any that speaks MCP) join the team here.
// Each gets an address of its own. With it the agent can do three things: see what it was given, say how it went, and tell Chief something.
// It cannot read the workspace, and what it writes is a report to look at, never an order to anybody.
import { fail, line, mapGet, mapSet, rid, text, tooMany } from './relay.mjs';

const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mate:' + s)))].map((b) => b.toString(16).padStart(2, '0')).join(''); // only this is kept, never the address itself

const DAY = 864e5, MAX = 12; const at = async (repo, uid, p) => (await repo.settingsLike(uid, p)).map((x) => x.value);
export const matesOf = async (repo, uid) => (await at(repo, uid, 'mate:')).sort((a, b) => a.at.localeCompare(b.at));
export const tasksOf = async (repo, uid) => (await at(repo, uid, 'mt:')).sort((a, b) => b.at.localeCompare(a.at));
const tidy = async (repo, uid) => { for (const t of (await tasksOf(repo, uid)).slice(80)) await repo.delSetting(uid, 'mt:' + t.id); };
export async function give(ctx, uid, who, what, by = 'you') {
  const { repo } = ctx, w = line(who, 40).toLowerCase(), m = (await matesOf(repo, uid)).find((x) => x.id === who || x.name.toLowerCase() === w); if (!m) throw fail(404, 'No agent by that name is connected.');
  const t = { id: rid(4), mate: m.id, name: m.name, text: text(what, 4000), by, state: 'waiting', at: new Date().toISOString(), says: '', url: '' }; if (t.text.length < 8) throw fail(400, 'Say what should be done.'); await tidy(repo, uid); await repo.setSetting(uid, 'mt:' + t.id, t); return t;
}

/* ---------------- what the agent sees ---------------- */
const T = (name, title, description, properties = {}, required = []) => ({ name, title, description, inputSchema: { type: 'object', properties, required, additionalProperties: false } });
const TOOLS = [
  T('get_tasks', 'See my tasks', 'Returns the tasks that wait for you at aicoworkerr, each with its id. Call this first, and again whenever you are asked to look for work.'),
  T('report_task', 'Report on a task', 'Say how a task went. Report when it is done, and when you cannot go on.', { id: { type: 'string', description: 'The id from get_tasks' }, state: { type: 'string', enum: ['working', 'done', 'stuck'] }, words: { type: 'string', description: 'What you did or found, or what stopped you' }, link: { type: 'string', description: 'An https address that shows the result, if there is one' } }, ['id', 'state', 'words']),
  T('tell_chief', 'Tell Chief', 'Write down something you did or noticed that nobody gave you as a task, so it can be followed in one place.', { words: { type: 'string' }, link: { type: 'string' } }, ['words']),
];
const SPEAKS = ['2025-11-25', '2025-06-18', '2025-03-26']; const link = (s) => (/^https:\/\/[^\s"'<>]{4,400}$/.test(s || '') ? s : '');
export async function mateMcp(ctx, { p, M, json, auth = '' }) {
  if (!p.startsWith('/api/mcp/')) return null; if (M !== 'POST') return { status: 405, body: { error: 'Send a POST.' } }; const { repo } = ctx;
  const key = p === '/api/mcp/team' ? /^Bearer\s+([0-9a-f]{40})$/i.exec(auth)?.[1] : /^\/api\/mcp\/([0-9a-f]{40})$/.exec(p)?.[1]; const who = key && (await mapGet(repo, 'mate:' + (await hash(key)))); const me = who && (await repo.getSetting(who.uid, 'mate:' + who.id, null)); if (!me) return { status: 401, body: { error: 'This address is not valid any more.' } };
  let m; try { m = await json(); } catch { return { status: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'That is not JSON.' } } }; }
  const say = (result) => ({ status: 200, body: { jsonrpc: '2.0', id: m.id, result } }), no = (code, message, status = 200) => ({ status, body: { jsonrpc: '2.0', id: m?.id ?? null, error: { code, message } } });
  if (!m || Array.isArray(m) || typeof m.method !== 'string') return no(-32600, 'One request at a time, please.', 400); if (m.id == null) return { status: 202, body: undefined };
  if (m.method === 'initialize') return say({ protocolVersion: SPEAKS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : SPEAKS[1], capabilities: { tools: {} }, serverInfo: { name: 'aicoworkerr', title: 'aicoworkerr team', version: '1.0.0', websiteUrl: 'https://aicoworkerr.si/' }, instructions: `You are ${me.name}, one of this person's agents. Call get_tasks to see what waits for you, do it with your own tools, then call report_task.` });
  if (m.method === 'ping') return say({}); if (m.method === 'tools/list') return say({ tools: TOOLS }); if (m.method !== 'tools/call') return no(-32601, 'Not known here.');
  const out = (t, isError) => say({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) }), a = m.params?.arguments || {}; if (await tooMany(ctx, 'mate:' + me.id, 400, DAY)) return out('That is enough for today.', true); const uid = who.uid, now = new Date().toISOString(); await repo.setSetting(uid, 'mate:' + me.id, { ...me, seen: now });
  if (m.params.name === 'get_tasks') { const ts = (await tasksOf(repo, uid)).filter((t) => t.mate === me.id && ['waiting', 'working'].includes(t.state)).reverse().slice(0, 10); for (const t of ts) if (t.state === 'waiting') await repo.setSetting(uid, 'mt:' + t.id, { ...t, state: 'working', taken: now }); return out(ts.length ? ts.map((t) => `Task ${t.id}:\n${t.text}`).join('\n\n') : 'Nothing waits for you.'); }
  if (m.params.name === 'report_task') {
    const t = await repo.getSetting(uid, 'mt:' + String(a.id || '').replace(/[^0-9a-f]/g, ''), null); if (!t || t.mate !== me.id) return out('There is no task with that id for you.', true); if (!['working', 'done', 'stuck'].includes(a.state)) return out('state is working, done or stuck.', true);
    await repo.setSetting(uid, 'mt:' + t.id, { ...t, state: a.state, says: text(a.words, 4000), url: link(a.link), ended: now }); if (a.state !== 'working') await ctx.notify?.(ctx, uid, { title: `${me.name} ${a.state === 'done' ? 'is done' : 'is stuck'}: ${line(t.text, 60)}`, body: line(a.words, 400), url: '/orbit/browser.html#agents', tag: 'mt-' + t.id }); return out('Written down.');
  }
  if (m.params.name === 'tell_chief') { const w = text(a.words, 4000); if (!w) return out('There are no words in it.', true); await tidy(repo, uid); const id = rid(4); await repo.setSetting(uid, 'mt:' + id, { id, mate: me.id, name: me.name, text: line(w, 160), by: 'itself', state: 'done', at: now, ended: now, says: w, url: link(a.link) }); return out('Written down.'); }
  return no(-32602, 'There is no tool with that name.');
}

/* ---------------- what the person sees ---------------- */
const shown = ({ id, name, at: since, seen }) => ({ id, name, at: since, seen: seen || '' });
const home = async (repo, uid) => ({ mates: (await matesOf(repo, uid)).map(shown), tasks: (await tasksOf(repo, uid)).slice(0, 40) });
export async function matesRoute(ctx, { p, M, uid, json, origin }) {
  const m = /^\/api\/mates(?:\/([0-9a-f]{8}))?(\/task)?$/.exec(p); if (!m) return null; const { repo } = ctx, ok = (body) => ({ status: 200, body });
  try {
    if (!m[1] && M === 'GET') return ok(await home(repo, uid));
    if (!m[1] && M === 'POST') { const name = line((await json()).name, 40), have = await matesOf(repo, uid); if (!name) throw fail(400, 'Give the agent a name.'); if (have.length >= MAX) throw fail(409, 'Twelve is the most.'); if (have.some((x) => x.name.toLowerCase() === name.toLowerCase())) throw fail(409, 'One with that name is here already.');
      const id = rid(4), key = rid(20), h = await hash(key); await repo.setSetting(uid, 'mate:' + id, { id, name, key: h, at: new Date().toISOString() }); await mapSet(repo, 'mate:' + h, { uid, id }); return ok({ ...(await home(repo, uid)), made: { id, name, address: `${origin}/api/mcp/${key}` } }); }
    if (m[1] && m[2] && M === 'POST') { await give(ctx, uid, m[1], (await json()).text); return ok(await home(repo, uid)); }
    if (m[1] && !m[2] && M === 'DELETE') { const x = await repo.getSetting(uid, 'mate:' + m[1], null); if (x) { await mapSet(repo, 'mate:' + x.key, null); await repo.delSetting(uid, 'mate:' + x.id); } return ok(await home(repo, uid)); } return null;
  } catch (e) { if (e.status) return { status: e.status, body: { error: e.message } }; ctx.log?.('mates: ' + e.message); return { status: 500, body: { error: 'That did not work. Try again.' } }; }
}
