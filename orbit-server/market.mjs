// The marketplace: freelancers add themselves, and people add an agent they built; the owner looks at it, and then everybody can find it and give it work.
// An entry lives with the person who added it (so it goes when their account goes); the owner's list only says where to look.
import { isPrivateIp } from './fetchers.mjs';
const fail = (status, message) => Object.assign(new Error(message), { status });
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const KINDS = ['Marketing', 'Sales', 'Support', 'Writing', 'Code', 'Research', 'Jobs', 'Study', 'Other'];
const INDEX = 'market', KEY = 'agent:';

/* an address on the open internet, over https */
export function openUrl(raw) {
  let u; try { u = new URL(String(raw ?? '').trim()); } catch { return null; }
  const h = u.hostname; if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
  return !h.includes('.') || /^[\d.]+$/.test(h) || h.startsWith('[') || /\.(local|internal|localhost|test)$/.test(h) || u.href.length > 400 ? null : u.href;
}
const seen = (a) => ({ id: a.id, name: a.name, does: a.does, kind: a.kind, maker: a.maker, link: a.link, live: !!a.endpoint, used: a.used || 0, ...(a.who === 'person' ? { who: 'person', skills: a.skills || [], city: a.city || '' } : {}) });
async function all(ctx) {
  const owner = await ctx.repo.firstUserId(); if (owner == null) return [];
  const list = await ctx.repo.getSetting(owner, INDEX, []);
  return (await Promise.all(list.map(async ({ uid, id }) => { const a = await ctx.repo.getSetting(uid, KEY + id, null); return a && { ...a, uid }; }))).filter(Boolean);
}
const index = async (ctx, change) => { const owner = await ctx.repo.firstUserId(); await ctx.repo.setSetting(owner, INDEX, change(await ctx.repo.getSetting(owner, INDEX, []))); };

export async function marketOpenRoute(ctx, { p, M }) {
  if (p !== '/api/agents' || M !== 'GET') return null;
  return { status: 200, body: { agents: (await all(ctx)).filter((a) => a.state === 'open').sort((a, b) => (b.used || 0) - (a.used || 0)).map(seen) } };
}

/* what the agent gets is {"message": "..."} and nothing about the person; what it says back is shown as plain text */
async function hand(ctx, a, message) {
  const { cfg } = ctx, host = new URL(a.endpoint).hostname;
  if (cfg.resolveHost && !cfg.allowPrivateFetch) { const ips = await cfg.resolveHost(host).catch(() => []); if (!ips.length || ips.some(isPrivateIp)) throw fail(502, `${a.name} cannot be reached.`); }
  let r; try { r = await (cfg.fetchImpl || fetch)(a.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(40_000), headers: { 'content-type': 'application/json', 'user-agent': 'aicoworkerr' }, body: JSON.stringify({ message }) }); } catch { throw fail(502, `${a.name} did not answer. Try again later.`); }
  if (!r.ok) { r.body?.cancel?.().catch?.(() => {}); throw fail(502, `${a.name} could not do this right now.`); }
  let text = ''; const reader = r.body?.getReader(), dec = new TextDecoder(); if (reader) for (;;) { const { done, value } = await reader.read(); if (done) break; text += dec.decode(value, { stream: true }); if (text.length > 100_000) { reader.cancel().catch(() => {}); break; } }
  let reply; try { reply = JSON.parse(text).reply; } catch { reply = null; }
  if (typeof reply !== 'string' || !reply.trim()) throw fail(502, `${a.name} gave an answer we cannot read.`);
  return reply.trim().slice(0, 20_000);
}

/* a freelancer: one card for each account, seen by the owner before anybody else sees it */
const ASKED = 'agent_asked';
async function look(ctx, a) { const tell = ctx.marketTell || (await import('./relay-places.mjs')).tellMe; await Promise.resolve(tell(ctx, await ctx.repo.firstUserId(), { title: `${a.who === 'person' ? 'A freelancer wants to join' : 'A new agent'}: ${a.name}`, body: a.does, url: '/agents/' })).catch((e) => ctx.log?.('market: ' + e.message)); }
async function joinIn(ctx, uid, b, owner) {
  const skills = [...new Set((Array.isArray(b.skills) ? b.skills : String(b.skills || '').split(',')).map((x) => clip(x, 24)).filter((x) => x.length > 1))].slice(0, 6), a = { who: 'person', name: clip(b.name, 40), does: clip(b.does, 220), kind: KINDS.includes(b.kind) ? b.kind : 'Other', maker: '', link: openUrl(b.link), endpoint: '', skills, city: clip(b.city, 40) };
  if (a.name.length < 2 || a.does.length < 15 || !skills.length) throw fail(400, 'Fill in your name, one line about what you do, and at least one skill.'); if (!a.link) throw fail(400, 'The link to your work has to start with https:// and open for everybody.');
  const list = await all(ctx), was = list.find((x) => x.who === 'person' && String(x.uid) === String(uid)); if (!was && list.length >= 500) throw fail(503, 'The marketplace is full for now.');
  const id = was?.id || crypto.randomUUID().slice(0, 12), state = owner ? 'open' : 'waiting'; await ctx.repo.setSetting(uid, KEY + id, { id, ...a, state, used: was?.used || 0, at: new Date().toISOString() }); if (!was) await index(ctx, (l) => [...l, { uid, id }]); if (!owner) await look(ctx, a); return { id, state };
}
/* somebody writes to a freelancer: the words and the address to answer to go to that person, and to nobody else */
async function write(ctx, uid, a, raw) {
  const { repo } = ctx, message = String(raw ?? '').trim().slice(0, 2000); if (message.length < 15) throw fail(400, 'Say in a sentence or two what you need.'); if (a.state !== 'open') throw fail(409, 'This card is not open yet.'); if (String(a.uid) === String(uid)) throw fail(409, 'That is your own card.');
  if (repo.limited && (await repo.limited('agent-write:' + uid, 6, 86400e3))) throw fail(429, 'Six people a day is the limit.'); const from = (await repo.userById(uid))?.email; if (!from) throw fail(409, 'Your account has no address to answer to.');
  const old = await repo.getSetting(a.uid, ASKED, []); if (old.some((x) => x.from === from && x.message === message)) return { sent: true }; await repo.setSetting(a.uid, ASKED, [{ id: crypto.randomUUID().slice(0, 12), from, message, at: new Date().toISOString() }, ...old].slice(0, 50));
  const { uid: by, ...entry } = a; await repo.setSetting(by, KEY + a.id, { ...entry, used: (a.used || 0) + 1 }); await Promise.resolve(ctx.notify?.(ctx, by, { title: 'Somebody has work for you', body: message.slice(0, 200), url: '/agents/#yours', tag: 'market' })).catch((e) => ctx.log?.('market: ' + e.message)); return { sent: true };
}

export async function marketRoute(ctx, { p, M, uid, json }) {
  if (!/^\/api\/agents(\/|$)/.test(p)) return null;
  const ok = (body) => ({ status: 200, body }), { repo } = ctx;
  try {
    const owner = String(uid) === String(await repo.firstUserId());
    if (M === 'GET' && p === '/api/agents/mine') {
      const list = await all(ctx), own = (a) => ({ ...seen(a), state: a.state });
      return ok({ owner, asked: await repo.getSetting(uid, ASKED, []), mine: list.filter((a) => String(a.uid) === String(uid)).map(own), waiting: owner ? list.filter((a) => a.state === 'waiting').map((a) => ({ ...own(a), endpoint: a.endpoint })) : [] });
    }
    if (M !== 'POST') return null;
    if (p === '/api/agents') {
      const b = await json(); if (b.who === 'person') return ok(await joinIn(ctx, uid, b, owner));
      const a = { name: clip(b.name, 40), does: clip(b.does, 220), kind: KINDS.includes(b.kind) ? b.kind : 'Other', maker: clip(b.maker, 60), link: openUrl(b.link), endpoint: b.endpoint ? openUrl(b.endpoint) : '' };
      if (a.name.length < 2 || a.does.length < 15 || !a.maker) throw fail(400, 'Fill in the name, who made it, and one line about what it does.');
      if (!a.link) throw fail(400, 'The link has to start with https:// and open for everybody.');
      if (a.endpoint === null) throw fail(400, 'The work address has to start with https:// and be on the open internet.');
      const list = await all(ctx);
      if (list.filter((x) => String(x.uid) === String(uid) && x.who !== 'person').length >= 5) throw fail(409, 'You can have five agents here. Remove one first.');
      if (list.some((x) => x.name.toLowerCase() === a.name.toLowerCase())) throw fail(409, 'This name is taken. Choose another.');
      if (list.length >= 500) throw fail(503, 'The marketplace is full for now.');
      const id = crypto.randomUUID().slice(0, 12); await repo.setSetting(uid, KEY + id, { id, ...a, state: owner ? 'open' : 'waiting', used: 0, at: new Date().toISOString() }); await index(ctx, (l) => [...l, { uid, id }]);
      if (!owner) await look(ctx, a);
      return ok({ id, state: owner ? 'open' : 'waiting' });
    }
    if (p === '/api/agents/asked') { const { id } = await json(); await repo.setSetting(uid, ASKED, (await repo.getSetting(uid, ASKED, [])).filter((x) => x.id !== id)); return ok({ state: 'gone' }); }
    const m = p.match(/^\/api\/agents\/([\w-]{4,40})\/(decide|remove|ask)$/); if (!m) return null;
    const a = (await all(ctx)).find((x) => x.id === m[1]), mine = a && String(a.uid) === String(uid);
    if (!a || (a.state !== 'open' && !mine && !owner)) throw fail(404, 'This agent is not here any more.');
    const { uid: by, ...entry } = a;
    if (m[2] === 'ask' && a.who === 'person') return ok(await write(ctx, uid, a, (await json()).message));
    if (m[2] === 'ask') {
      if (!a.endpoint || (a.state !== 'open' && !owner)) throw fail(409, 'This agent works on its own page.');
      const message = String((await json()).message ?? '').trim().slice(0, 4000); if (!message) throw fail(400, 'Write what it should do.');
      if (repo.limited && (await repo.limited('agent-ask:' + uid, 20, 3600e3))) throw fail(429, 'Twenty tasks an hour is the limit.');
      const reply = await hand(ctx, a, message); await repo.setSetting(by, KEY + a.id, { ...entry, used: (a.used || 0) + 1 }); return ok({ reply });
    }
    if (m[2] === 'decide') { if (!owner) throw fail(403, 'Only the owner decides this.'); if ((await json()).ok === true) { await repo.setSetting(by, KEY + a.id, { ...entry, state: 'open' }); return ok({ state: 'open' }); } }
    else if (!mine && !owner) throw fail(403, 'This is not your agent.');
    await repo.delSetting(by, KEY + a.id); await index(ctx, (l) => l.filter((x) => x.id !== a.id)); return ok({ state: 'gone' });
  } catch (e) { if (e.status) return { status: e.status, body: { error: e.message } }; throw e; }
}
