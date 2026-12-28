// The book of the Discord work: how many people really use the bot and where, and with which server somebody has to talk again, and when.
//   - a person is a keyed fingerprint that cannot be turned back into a Discord number, kept for sixty days. The owner's own tries are not counted.
//   - nothing is sent from here. In servers of other people the owner writes; this says when, and has the words ready.
import { fail, line, rid } from './relay.mjs';
const DAY = 864e5, KEY = 'dc_book', ORDERS = 'dc_orders', iso = (n) => new Date(n).toISOString();
export const STATES = { joined: 'Joined', asked: 'Asked', talking: 'They answered', live: 'Bot is in', quiet: 'No answer', no: 'They said no' };
const WAIT = [3, 7]; // days after the first message, then after the reminder. After that it is left alone
const WORDS = [
  'Hi, a short reminder about the aicoworkerr bot. Would you like to try it in your server? If it does not fit, that is fine, a short no helps me too.',
  'Hi, this is my last message about the bot, so I do not take more of your time. If you want to try it later, it is here: https://aicoworkerr.si/discord/',
];
const bookOf = (repo, uid) => repo.getSetting(uid, KEY, []), keep = (repo, uid, xs) => repo.setSetting(uid, KEY, xs.slice(0, 200));
const print = async (ctx, user) => (await ctx.sign('dcuser:' + user)).replace(/[^\w-]/g, '').slice(0, 20);

/* somebody used the bot: what = check or order */
export async function used(ctx, { user, guild, what }, now = Date.now()) {
  try {
    const { repo } = ctx, o = await repo.firstUserId(); if (o == null || !user) return; if ((await repo.settingsLike(o, 'botat:')).some((x) => x.value?.place === 'discord' && x.value.me === String(user))) return;
    const at = iso(now), k = 'dcu:' + (await print(ctx, user)), was = await repo.getSetting(o, k, null); await repo.setSetting(o, k, { first: was?.first || at, last: at, n: (was?.n || 0) + 1, days: (was?.days || 0) + (was?.last?.slice(0, 10) === at.slice(0, 10) ? 0 : 1) });
    const g = 'dcg:' + (guild || 'private'), w = await repo.getSetting(o, g, {}); await repo.setSetting(o, g, { ...w, last: at, [what]: (w[what] || 0) + 1 });
  } catch (e) { ctx.log?.('discord book: ' + e.message); } // a count never costs anybody their answer
}
export async function ordered(ctx, { id, name }, now = Date.now()) { const { repo } = ctx, o = await repo.firstUserId(); await repo.setSetting(o, ORDERS, [{ id, name: line(name, 60), at: iso(now) }, ...(await repo.getSetting(o, ORDERS, []))].slice(0, 100)); }

const OPEN = (s) => !['done', 'archived'].includes(s);
async function ordersOf(repo, uid) { const xs = await repo.getSetting(uid, ORDERS, []), out = []; for (const x of xs.slice(0, 12)) { const it = await repo.get(uid, x.id); if (it) out.push({ ...x, open: OPEN(it.status), summary: line(it.summary, 160), next: line(it.next_action, 160) }); } return { all: xs.length, list: out }; }
export async function book(ctx, uid, now = Date.now()) {
  const { repo } = ctx, [xs, people, places, rooms, orders] = await Promise.all([bookOf(repo, uid), repo.settingsLike(uid, 'dcu:'), repo.settingsLike(uid, 'dcg:'), repo.settingsLike(uid, 'dcroom:'), ordersOf(repo, uid)]);
  const use = Object.fromEntries(places.map((x) => [x.key.slice(4), x.value])), room = Object.fromEntries(rooms.map((x) => [x.key.slice(7), x.value])), week = people.filter((x) => now - Date.parse(x.value.last) < 7 * DAY);
  const row = (x) => ({ ...x, due: !!x.next && Date.parse(x.next) <= now, words: x.state === 'asked' ? WORDS[Math.min(x.times || 0, 1)] : '', checks: use[x.gid]?.check || 0, orders: use[x.gid]?.order || 0, watching: (room[x.gid]?.watch || []).length });
  const known = new Set(xs.map((x) => x.gid).filter(Boolean)), more = [...new Set([...Object.keys(use), ...Object.keys(room).filter((g) => room[g].name)])].filter((g) => g !== 'private' && !known.has(g)).map((g) => ({ gid: g, name: room[g]?.name || 'A server without a name yet', people: room[g]?.people || 0, in: !!room[g]?.name, checks: use[g]?.check || 0, orders: use[g]?.order || 0 }));
  const rows = xs.map(row).sort((a, b) => b.due - a.due || (a.next || '9').localeCompare(b.next || '9'));
  return { people: { week: week.length, all: people.length, back: people.filter((x) => x.value.days > 1).length }, orders, rows, more: more.slice(0, 20), states: STATES, due: rows.filter((x) => x.due).length };
}
const step = (x, state, now) => ({ ...x, state, at: iso(now), next: state === 'asked' ? iso(now + WAIT[Math.min(x.times || 0, 1)] * DAY) : '', told: '' });
export async function bookAct(ctx, uid, b, now = Date.now()) {
  const { repo } = ctx, xs = await bookOf(repo, uid), i = xs.findIndex((x) => x.id === b.id);
  if (b.op === 'add') {
    const name = line(b.name, 60), url = line(b.url, 200); if (!name) throw fail(400, 'Which server is it?'); if (url && !/^https:\/\/(discord\.com|discord\.gg)\//.test(url)) throw fail(400, 'The link starts with https://discord.com/ or https://discord.gg/'); if (xs.length >= 200) throw fail(400, 'The list is full.');
    const gid = /^https:\/\/discord\.com\/channels\/(\d{5,25})/.exec(url)?.[1] || ''; if (xs.some((x) => (gid && x.gid === gid) || x.name.toLowerCase() === name.toLowerCase())) throw fail(409, 'That server is on the list already.');
    const x = { id: rid(4), name, url, gid, rule: line(b.rule, 200), note: line(b.note, 300), times: 0 }; await keep(repo, uid, [step(x, STATES[b.state] ? b.state : 'joined', now), ...xs]); return;
  }
  if (i < 0) throw fail(404, 'That server is not on the list.'); const x = xs[i];
  if (b.op === 'state') { if (!STATES[b.state]) throw fail(400, 'Unknown.'); xs[i] = step({ ...x, times: 0 }, b.state, now); }
  else if (b.op === 'again') { if (x.state !== 'asked') throw fail(400, 'Nothing was asked there yet.'); const times = (x.times || 0) + 1; xs[i] = times >= WAIT.length ? step({ ...x, times }, 'quiet', now) : step({ ...x, times }, 'asked', now); }
  else if (b.op === 'note') xs[i] = { ...x, note: line(b.note, 300) };
  else if (b.op === 'remove') xs.splice(i, 1); else throw fail(400, 'Unknown.');
  await keep(repo, uid, xs);
}
/* the bot came into a server, or left it: the book knows by itself */
export async function moved(ctx, gid, name, on, now = Date.now()) {
  const { repo } = ctx, o = await repo.firstUserId(), xs = await bookOf(repo, o), i = xs.findIndex((x) => x.gid === String(gid) || (!x.gid && name && x.name.toLowerCase() === line(name, 60).toLowerCase())); if (i < 0) return;
  xs[i] = { ...step(xs[i], on ? 'live' : 'joined', now), gid: String(gid) }; await keep(repo, o, xs);
}
/* once a day: who has to be asked again, and which order still waits for an answer */
export async function bookTick(ctx, uid, now = Date.now()) {
  const { repo } = ctx, xs = await bookOf(repo, uid), due = xs.filter((x) => x.next && Date.parse(x.next) <= now && x.told !== x.next), orders = await repo.getSetting(uid, ORDERS, []), late = [];
  for (const x of orders) if (!x.told && now - Date.parse(x.at) > DAY) { x.told = true; const it = await repo.get(uid, x.id); if (it && OPEN(it.status)) late.push(x); else x.over = true; }
  if (due.length) { for (const x of due) x.told = x.next; await keep(repo, uid, xs); } if (orders.some((x) => x.told)) await repo.setSetting(uid, ORDERS, orders);
  for (const p of await repo.settingsLike(uid, 'dcu:')) if (now - Date.parse(p.value.last) > 60 * DAY) await repo.delSetting(uid, p.key);
  if (late.length) await ctx.notify?.(ctx, uid, { title: late.length === 1 ? `${late[0].name} still waits for your answer` : `${late.length} orders from Discord still wait`, body: 'The order came more than a day ago.', url: '/orbit/#today', tag: 'dc-late' });
  if (due.length) await ctx.notify?.(ctx, uid, { title: due.length === 1 ? `Ask again in ${due[0].name}` : `Ask again in ${due.length} Discord servers`, body: 'The words are ready in Chief, under Show, Discord.', url: '/orbit/#chief', tag: 'dc-book' });
  return { due: due.length, late: late.length };
}
