// Where a bot can live, and how it gets there. The person presses one button and allows it on the other side:
//   Discord   the shared app joins their server (OAuth with PKCE). Answers /ask by webhook; @mentions come through relay-gate.mjs
//   Telegram  our manager bot makes a new bot for them (Bot API 9.6, "managed bots"), or they paste a BotFather token
//   Slack     "Add to Slack"
//   WhatsApp  the business number that is already connected for sending (owner only for now)
//   Website   an address and one line of script; nothing to allow
import { appOf, saveApp, ticket, check, call, form, said, back } from './connect.mjs';
import { seal, unseal } from './vault.mjs';
import { isOwner } from './pipeline.mjs';
import { GRAPH } from './creators.mjs';
import { transcribeVoice } from './ai.mjs';
import { fail, line, text, rid, tooMany, PLACES, SIZE, botOf, botsOf, placesOf, placeOf, savePlace, mapGet, mapSet, converse, relayRecord } from './relay.mjs';
import { assistant, parts } from './chief-bot.mjs';

const te = new TextEncoder(); const JSONH = { 'content-type': 'application/json' };
const later = (ctx, p) => { const q = p.catch((e) => ctx.log?.('relay: ' + e.message)); return ctx.wait ? ctx.wait(q) : q; };
const same = (a, b) => { a = String(a || ''); b = String(b || ''); if (!a || a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
const unhex = (h) => Uint8Array.from(String(h).match(/../g) || [], (x) => parseInt(x, 16));
const secretOf = async (ctx, uid, x) => (x.box ? unseal(ctx, uid, x.box) : '');

/* ================= Discord ================= */
const DC = 'https://discord.com/api/v10', DC_UA = 'DiscordBot (https://aicoworkerr.si, 1)';
export const DC_BITS = { members: 1 << 15, content: 1 << 19 };
// see channels, send, embed links, read history, change its own name, answer in threads
const DC_CAN = String((1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n) | (1n << 26n) | (1n << 38n));
export async function dc(ctx, token, path, init = {}) { return call(ctx.cfg, DC + path, { ...init, headers: { ...(token ? { authorization: 'Bot ' + token } : {}), 'user-agent': DC_UA, ...(init.body && typeof init.body === 'string' ? JSONH : {}), ...init.headers } }); }
const dcSay = (o) => JSON.stringify({ allowed_mentions: { parse: [], replied_user: true }, ...o });
const COMMANDS = [
  { name: 'ask', type: 1, description: 'Ask the helper of this server', integration_types: [0], contexts: [0, 1], options: [{ type: 3, name: 'question', description: 'What do you want to know?', required: true, max_length: 1500 }] },
  { name: 'Answer this', type: 3, integration_types: [0], contexts: [0] },
];
/* /check is for everybody: a person adds it once and has it in every server and private chat, and the room sees the answer */
export const CHECK = { name: 'check', type: 1, description: 'See what keeps visitors away from a website', integration_types: [0, 1], contexts: [0, 1, 2], options: [{ type: 3, name: 'site', description: 'The address, like example.com', required: true, max_length: 300 }] };
/* in a server that added the bot: whoever manages it picks the channels where websites are looked at without being asked */
const WATCH = { name: 'watch', type: 1, description: 'Look at every website people post in this channel', integration_types: [0], contexts: [0], default_member_permissions: '32', options: [{ type: 3, name: 'mode', description: 'On or off in this channel', required: true, choices: [{ name: 'on', value: 'on' }, { name: 'off', value: 'off' }] }] };
/* somebody wants something made: a small form opens, and the order lands with the owner */
const BUILD = { name: 'build', type: 1, description: 'Have an AI agent, a website or an app built for you', integration_types: [0, 1], contexts: [0, 1, 2] };
// see channels, send, embed links, read history, answer in threads. Nothing that could change a server
export const DC_JOIN = String((1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n) | (1n << 38n));
const dcCommands = (ctx, a, guild) => dc(ctx, a.token, `/applications/${a.id}/guilds/${guild}/commands`, { method: 'PUT', body: '[]' }).catch(() => {}); // the shared commands are enough; an old one of the server's own would show twice
const tgCommands = (bot) => (bot.job === 'me' ? [{ command: 'today', description: 'What is on today' }, { command: 'next', description: 'The next answer that is ready' }, { command: 'replies', description: 'Who wrote back' }, { command: 'freelance', description: 'Profiles and offers' }, { command: 'ask', description: 'Search what you saved' }, { command: 'help', description: 'All I can do' }] : bot.job === 'check' ? [{ command: 'check', description: 'Look at a website, like /check example.com' }] : [{ command: 'ask', description: 'Ask a question' }, { command: 'help', description: 'What this bot can do' }]);
async function dcSetup(ctx, uid, b, origin) {
  const token = String(b.token || '').trim(); if (!/^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/.test(token)) throw fail(400, 'That does not look like a bot token. In Discord press Reset Token on the Bot page, then copy it.');
  const me = await dc(ctx, token, '/applications/@me'); if (!me.ok) throw fail(400, me.status === 401 ? 'Discord does not know this token. Press Reset Token and copy the new one.' : 'Discord said: ' + said(me));
  const redirect = back(origin, 'discord'); if (Array.isArray(me.j.redirect_uris) && !me.j.redirect_uris.includes(redirect)) throw fail(400, 'The address is not saved in Discord yet. Open OAuth2, add it under Redirects and press Save Changes.', { step: 'redirect' });
  if (me.j.bot_public === false) throw fail(400, 'Turn on "Public Bot" on the Bot page in Discord. Without it only you could add the bot.');
  await saveApp(ctx, uid, 'discord', { id: me.j.id, key: me.j.verify_key, name: line(me.j.name, 60), secret: JSON.stringify({ token, client: String(b.client_secret || '').trim() }) });
  const cmds = await dc(ctx, token, `/applications/${me.j.id}/commands`, { method: 'PUT', body: JSON.stringify([...COMMANDS, CHECK, WATCH, BUILD]) }); if (!cmds.ok) throw fail(502, 'Discord did not take the commands: ' + said(cmds)); await dcForAll(ctx, token);
  // Discord checks our address while it saves it, so this also proves the whole way works. A local test server cannot be reached
  if (/^https:/.test(origin)) { const h = await dc(ctx, token, '/applications/@me', { method: 'PATCH', body: JSON.stringify({ interactions_endpoint_url: origin + '/api/relay/discord' }) }); if (!h.ok) throw fail(502, 'Discord could not reach the bot: ' + said(h)); }
  // reading a chosen channel and greeting new people need these two switches. Without them /ask and @mentions still work
  const f = await dc(ctx, token, '/applications/@me', { method: 'PATCH', body: JSON.stringify({ flags: (Number(me.j.flags) || 0) | DC_BITS.members | DC_BITS.content }) });
  await ctx.repo.setSetting(uid, 'dc_gate', null); await ctx.wakeGate?.(true); await relayRecord(ctx.repo, uid, 'Discord is ready'); return { ok: true, name: me.j.name, limited: !f.ok };
}
const FOR_ALL = { description: 'Somebody shares a website, the room sees what keeps visitors away and how to repair it. Type /check example.com. For a feedback channel: /watch on. Want an AI agent or a website built? /build\nhttps://aicoworkerr.si/discord/', tags: ['website', 'seo', 'feedback', 'startup', 'makers'], integration_types_config: { 0: { oauth2_install_params: { scopes: ['applications.commands', 'bot'], permissions: DC_JOIN } }, 1: { oauth2_install_params: { scopes: ['applications.commands'], permissions: '0' } } } };
const dcForAll = (ctx, token) => dc(ctx, token, '/applications/@me', { method: 'PATCH', body: JSON.stringify(FOR_ALL) });
/* once after an update the commands are handed in again; once a day Discord says how many servers and people have added them */
const OPEN = 3;
export async function dcReach(ctx, uid, now = new Date()) {
  const { repo } = ctx, was = await repo.getSetting(uid, 'dc_reach', {}); if (now - Date.parse(was.tried || 0) < (was.open === OPEN && !was.problem ? 6 : 1) * 3600e3) return was; const a = await dcApp(ctx); if (!a) return was; const s = { ...was, tried: now.toISOString(), problem: '' };
  if (s.open !== OPEN) { const p = await dcForAll(ctx, a.token), c = p.ok ? await dc(ctx, a.token, `/applications/${a.id}/commands`, { method: 'PUT', body: JSON.stringify([...COMMANDS, CHECK, WATCH, BUILD]) }) : p; if (c.ok) { s.open = OPEN; for (const m of (await repo.settingsLike(uid, 'botmap:discord:')).slice(0, 20)) await dcCommands(ctx, a, m.key.slice(15)); } else s.problem = said(c); }
  const me = await dc(ctx, a.token, '/applications/@me'); if (me.ok) { s.servers = me.j.approximate_guild_count || 0; s.people = me.j.approximate_user_install_count || 0; s.at = now.toISOString(); } await repo.setSetting(uid, 'dc_reach', s); return s;
}
const pkce = async (ctx, state) => (await ctx.sign('pkce:' + state)).replace(/[^\w-]/g, '').slice(0, 43).padEnd(43, 'a');
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function dcApp(ctx) { const a = await appOf(ctx, 'discord'); if (!a) return null; const s = JSON.parse(a.secret); return { id: a.id, key: a.key, name: a.name, token: s.token, client: s.client }; }
async function dcStart(ctx, uid, bot, origin) {
  const a = await dcApp(ctx); if (!a) throw fail(501, 'Discord is not set up yet.', { setup: true }); const state = await ticket(ctx, uid, 'discord', { bot: bot.id }); const ch = b64u(await crypto.subtle.digest('SHA-256', te.encode(await pkce(ctx, state))));
  return { url: 'https://discord.com/oauth2/authorize?' + new URLSearchParams({ client_id: a.id, response_type: 'code', redirect_uri: back(origin, 'discord'), scope: 'bot applications.commands identify', permissions: DC_CAN, integration_type: '0', state, code_challenge: ch, code_challenge_method: 'S256' }) };
}
async function dcFinish(ctx, uid, b, t, origin) {
  const a = await dcApp(ctx); if (!a) throw fail(501, 'Discord is not set up yet.'); const r = await call(ctx.cfg, DC + '/oauth2/token', { ...form({ client_id: a.id, ...(a.client ? { client_secret: a.client } : {}), grant_type: 'authorization_code', code: String(b.code || ''), redirect_uri: back(origin, 'discord'), code_verifier: await pkce(ctx, b.state) }), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': DC_UA } });
  if (!r.j.access_token) throw fail(502, r.j.error === 'invalid_client' ? 'Discord also wants the Client Secret. Add it in the Discord setup.' : 'Discord did not finish: ' + said(r)); const g = r.j.guild; if (!g?.id) throw fail(400, 'No server was chosen. Press Add to Discord again and pick your server.');
  const who = await call(ctx.cfg, DC + '/users/@me', { headers: { authorization: 'Bearer ' + r.j.access_token, 'user-agent': DC_UA } }); const bot = await botOf(ctx.repo, uid, t.bot); if (!bot) throw fail(404, 'That bot is gone.');
  await take(ctx, uid, bot, 'discord', g.id); await savePlace(ctx.repo, uid, { bot: bot.id, place: 'discord', ext: g.id, name: line(g.name, 80), link: `https://discord.com/channels/${g.id}`, me: who.j.id || '', listen: [], at: new Date().toISOString() });
  await dc(ctx, a.token, `/guilds/${g.id}/members/@me`, { method: 'PATCH', body: JSON.stringify({ nick: bot.name }) }).catch(() => {}); await dcCommands(ctx, a, g.id, bot); await ctx.wakeGate?.(); await relayRecord(ctx.repo, uid, `${bot.name} joined ${line(g.name, 80)} on Discord`); return { ok: true, place: 'discord', bot: bot.id, name: g.name, where: `Type ${bot.job === 'check' ? '/check example.com' : '/ask'} in ${line(g.name, 60)}, or mention the bot.` };
}
/* one server (or team) has one bot. Whoever may manage it can move it to another bot */
async function take(ctx, uid, bot, place, ext) {
  const had = await mapGet(ctx.repo, `${place}:${ext}`); if (had && (String(had.uid) !== String(uid) || had.bot !== bot.id)) { await ctx.repo.delSetting(had.uid, `botat:${had.bot}:${place}:${ext}`); if (String(had.uid) !== String(uid)) await ctx.notify?.(ctx, had.uid, { title: `Your bot left a ${PLACES[place]} ${place === 'slack' ? 'team' : 'server'}`, body: 'Another manager there connected a different bot.', url: '/orbit/#relay', tag: 'bot-left' }); }
  await mapSet(ctx.repo, `${place}:${ext}`, { uid, bot: bot.id });
}
const whose = async (ctx, k) => { const m = await mapGet(ctx.repo, k); if (!m) return null; const bot = await botOf(ctx.repo, m.uid, m.bot); return bot ? { uid: m.uid, bot, at: await placeOf(ctx.repo, m.uid, m.bot, k.split(':')[0], k.slice(k.indexOf(':') + 1)) } : null; };
/* a private message has no server: it belongs to the assistant linked to this person, or to the only server there is */
async function dcPrivate(ctx, user) {
  const o = await ctx.repo.firstUserId(); const maps = (await ctx.repo.settingsLike(o, 'botmap:discord:')).map((x) => ({ k: x.key.slice(7), ...x.value })); let only = null;
  for (const m of maps.slice(0, 40)) { const w = await whose(ctx, m.k); if (!w) continue; if (w.bot.job === 'me' && w.at?.me === user) return w; if (w.bot.job !== 'me') only = maps.length === 1 ? w : null; } return only;
}
async function dcAnswer(ctx, w, m) {
  if (w.bot.job === 'me') return w.at?.me && w.at.me === m.user ? (([first, ...more]) => ({ text: first, more: more.slice(0, 4) }))(parts((await assistant(ctx, w.uid, m.text, m.voice)).texts.join('\n\n'), SIZE.discord)) : m.listening ? null : { text: 'This is a private assistant. It only answers its owner.' };
  return converse(ctx, w.uid, w.bot, { place: 'discord', ext: w.at?.ext, chat: `${m.channel}.${m.user}`, who: m.who, text: m.text, group: !!m.guild, listening: m.listening, to: { channel: m.guild ? m.channel : '', message: m.message || '', user: m.user } });
}
/* the website check, for everybody: works in a server where nobody ever heard of us, and everybody there sees the card */
async function dcCheck(ctx, a, i, u, now) {
  const { linkIn, ASK_LINK, card } = await import('./relay-check.mjs'), { checkSite, siteUrl } = await import('./sitecheck.mjs'); const site = linkIn(i.data.options?.find((x) => x.name === 'site')?.value); if (!site) return now(ASK_LINK);
  try { siteUrl(site); } catch (e) { return now(line(e.message, 300)); } if ((await tooMany(ctx, 'dccheck:' + u.id, 15, 3600e3)) || (await tooMany(ctx, 'dccheck-all', 800, 86400e3))) return now('That is a lot of websites. Try again in an hour.');
  later(ctx, (async () => {
    await book_({ user: u.id, guild: i.guild_id, what: 'check' }, ctx); let b; try { b = card(await checkSite(ctx.cfg, site), a.id); await (await import('./site.mjs')).count(ctx.repo, await ctx.repo.firstUserId(), 'discord', new Date()); } catch (e) { if (!e.status) ctx.log?.('discord check: ' + e.message); b = { content: e.status ? line(e.message, 400) : 'I could not look at that one. Please try again in a minute.' }; }
    await dc(ctx, '', `/webhooks/${a.id}/${i.token}/messages/@original`, { method: 'PATCH', body: JSON.stringify({ ...b, allowed_mentions: { parse: [] } }) });
  })()); return { status: 200, body: { type: 5 } };
}
/* Discord calls this for /ask and for "Answer this". Every call is signed; an unsigned one gets 401, which Discord itself tests */
export async function discordHook(ctx, raw, sig, stamp) {
  const a = await dcApp(ctx); if (!a) return { status: 404, body: { error: 'not found' } }; let good = false;
  try { const k = await crypto.subtle.importKey('raw', unhex(a.key), { name: 'Ed25519' }, false, ['verify']); const msg = new Uint8Array([...te.encode(String(stamp || '')), ...raw]); good = /^[0-9a-f]{128}$/i.test(sig || '') && (await crypto.subtle.verify({ name: 'Ed25519' }, k, unhex(sig), msg)); } catch { good = false; }
  if (!good) return { status: 401, body: { error: 'bad signature' } }; const i = JSON.parse(new TextDecoder().decode(raw)); if (i.type === 1) return { status: 200, body: { type: 1 } }; if (i.type === 5 && /^build/.test(i.data?.custom_id || '')) return dcOrder(ctx, i); if (i.type === 3 && /^build/.test(i.data?.custom_id || '')) return buildForm(i.data.custom_id.slice(6)); if (i.type !== 2) return { status: 200, body: { type: 6 } }; if (i.data?.name === 'build') return buildForm();
  const now = (content) => ({ status: 200, body: { type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } } }); const u = i.member?.user || i.user || {}; if (i.data?.name === 'check') return dcCheck(ctx, a, i, u, now); if (i.data?.name === 'watch') return dcWatch(ctx, a, i, now); const w = i.guild_id ? await whose(ctx, 'discord:' + i.guild_id) : await dcPrivate(ctx, u.id);
  if (!w) return now(i.guild_id ? 'This server has no helper of its own yet. You can still use /check with the address of a website.' : 'Ask me in the server where you met me.'); if (!w.bot.on) return now(`${w.bot.name} is switched off right now.`);
  const target = i.data.resolved?.messages?.[i.data.target_id]; const q = target ? target.content : i.data.options?.find((x) => ['question', 'site'].includes(x.name))?.value; if (!text(q)) return now('There are no words in that message.');
  later(ctx, (async () => {
    let out = null; try { out = await dcAnswer(ctx, w, { guild: i.guild_id, channel: i.channel_id || i.channel?.id, user: u.id, who: u.global_name || u.username, text: q }); } catch (e) { ctx.log?.('discord: ' + e.message); }
    await dc(ctx, '', `/webhooks/${a.id}/${i.token}/messages/@original`, { method: 'PATCH', body: dcSay({ content: `${target || i.data.name === 'check' ? '' : `> ${line(q, 200)}\n`}${out?.text || 'I could not answer that. Please try again in a minute.'}`.slice(0, 2000), allowed_mentions: { parse: [] } }) });
    for (const t of out?.more || []) await dc(ctx, '', `/webhooks/${a.id}/${i.token}`, { method: 'POST', body: dcSay({ content: t, flags: 64, allowed_mentions: { parse: [] } }) });
  })()); return { status: 200, body: { type: 5, data: w.bot.job === 'me' ? { flags: 64 } : {} } };
}
/* ---------- servers of other people: the bot was added with one press, nobody there has an account with us ---------- */
const field = (custom_id, label, o) => ({ type: 1, components: [{ type: 4, custom_id, label, style: 1, ...o }] });
const buildForm = (site = '') => ({ status: 200, body: { type: 9, data: { custom_id: 'build:' + line(site, 80), title: site ? 'Have it repaired' : 'Have it built', components: [
  field('what', 'What do you need?', { style: 2, min_length: 10, max_length: 1500, required: true, placeholder: 'An AI agent that answers our customers, a website from front to back, ...', ...(site ? { value: `Repair ${line(site, 80)}: ` } : {}) }),
  field('when', 'By when, and roughly what budget?', { max_length: 120, required: false }), field('contact', 'Email, if you prefer that to Discord', { max_length: 120, required: false })] } } });
async function dcOrder(ctx, i) {
  const now = (content) => ({ status: 200, body: { type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } } }), u = i.member?.user || i.user || {}, v = Object.fromEntries((i.data.components || []).flatMap((r) => r.components || [r.component]).filter(Boolean).map((c) => [c.custom_id, c.value]));
  const what = text(v.what, 1500), mail = line(v.contact, 120), when = line(v.when, 120), { repo } = ctx, o = await repo.firstUserId(); if (what.length < 10) return now('Say in a sentence what you need.'); if (await tooMany(ctx, 'dcorder:' + u.id, 3, 86400e3)) return now('We have your orders of today. You will hear from us.');
  const name = line(u.global_name || u.username, 60) || 'Somebody', at = `@${line(u.username, 40)} on Discord`, room = i.guild_id ? line((await repo.getSetting(o, roomKey(i.guild_id), null))?.name, 60) : '';
  const id = crypto.randomUUID(); await repo.insertServer(o, { id, kind: 'task', source: 'hire', status: 'inbox', priority: 1, stage: null, tags: ['client-request', 'discord'], done_steps: [], created_at: new Date().toISOString(), title: `${name} wants something built (Discord)`, next_action: `Reply to ${name} at ${mail || at}`, actions: [], summary: what.slice(0, 280), text: [`From: ${name}`, `Contact: ${[mail, at].filter(Boolean).join(', ')}`, `Job: ${what}`, when && `When and budget: ${when}`, room && `Server: ${room}`].filter(Boolean).join('\n') });
  await (await import('./discord-book.mjs')).ordered(ctx, { id, name }); await book_({ user: u.id, guild: i.guild_id, what: 'order' }, ctx);
  await ctx.notify?.(ctx, o, { title: `An order from Discord: ${name}`, body: what.slice(0, 160), url: '/orbit/#today', tag: 'order-' + i.id }); return now(`Thank you. Somesh from aicoworkerr has it and writes to you ${mail ? 'at ' + mail : 'here on Discord'}. Nothing is agreed or charged before you both say yes.`);
}
const book_ = async (x, ctx) => (await import('./discord-book.mjs')).used(ctx, x);
const roomKey = (g) => 'dcroom:' + g;
async function dcWatch(ctx, a, i, now) {
  if (!i.guild_id) return now('Use this in a server.'); if (!(BigInt(i.member?.permissions || 0) & 0x28n)) return now('Only somebody who manages this server can switch that.');
  const { repo } = ctx, o = await repo.firstUserId(), on = i.data.options?.find((x) => x.name === 'mode')?.value !== 'off', ch = String(i.channel_id || i.channel?.id || '');
  if (on) { const c = await dc(ctx, a.token, `/channels/${ch}`); if (!c.ok) return now('I cannot see this channel. Add me to the server as a bot first, or let me into this channel: https://aicoworkerr.si/discord/'); if (i.app_permissions && !(BigInt(i.app_permissions) & 0x808n)) return now('I may not write in this channel. Allow me to send messages here, then try again.'); }
  const r = (await repo.getSetting(o, roomKey(i.guild_id), null)) || { at: new Date().toISOString() }; r.watch = [...(r.watch || []).filter((x) => x !== ch), ...(on ? [ch] : [])].slice(-20); await repo.setSetting(o, roomKey(i.guild_id), r);
  return { status: 200, body: { type: 4, data: { content: on ? 'From now on I look at every website posted here and say what keeps its visitors away. Post a link that starts with https:// to try it. `/watch off` ends it.' : 'I am quiet here now. `/check` still works.', allowed_mentions: { parse: [] } } } };
}
/* the bot came into a server: one hello, once, with what it can do. The owner hears of it */
async function dcJoined(ctx, d) {
  if (d.unavailable) return; const { repo } = ctx, o = await repo.firstUserId(); if (await repo.getSetting(o, roomKey(d.id), null)) return; await repo.setSetting(o, roomKey(d.id), { name: line(d.name, 80), people: d.member_count || 0, at: d.joined_at || new Date().toISOString() }); await (await import('./discord-book.mjs')).moved(ctx, d.id, d.name, true);
  if (Date.now() - Date.parse(d.joined_at || 0) > 10 * 60e3) return; await new Promise((r) => setTimeout(r, ctx.cfg.joinWait ?? 4000)); if (await mapGet(repo, 'discord:' + d.id)) return; // a bot somebody made with us says its own hello
  const a = await dcApp(ctx), rooms = [d.system_channel_id, ...(d.channels || []).filter((c) => c.type === 0).sort((x, y) => x.position - y.position).map((c) => c.id)].filter((x, k, l) => x && l.indexOf(x) === k).slice(0, 3);
  for (const c of rooms) { const r = await dc(ctx, a.token, `/channels/${c}/messages`, { method: 'POST', body: dcSay({ content: '**Thanks for having me.** Somebody shares a website, I show what keeps its visitors away and how to repair it.\n\n- `/check example.com` looks at one website, anybody can use it\n- `/watch on` in your feedback channel looks at every website posted there (for people who manage this server)\n- `/build` is for when you want something made: an AI agent, a website, an app\n- or mention me with a link\n\nI only look at links in channels you switch on, and at messages that mention me.' }) }); if (r.ok) break; }
  await relayRecord(repo, o, `The Discord bot was added to ${line(d.name, 60)}, ${d.member_count || 0} people`); await ctx.notify?.(ctx, o, { title: `Your bot is in a new server: ${line(d.name, 60)}`, body: `${d.member_count || 0} people can use it now.`, url: '/orbit/#relay', tag: 'dc-' + d.id });
}
const NOT_THEIRS = /(^|\.)(discord\.(com|gg)|discordapp\.(com|net)|youtu\.be|youtube\.com|x\.com|twitter\.com|tenor\.com|giphy\.com|github\.com|google\.com|reddit\.com|linkedin\.com|instagram\.com|tiktok\.com|facebook\.com|imgur\.com|figma\.com|loom\.com|medium\.com|wikipedia\.org|spotify\.com|twitch\.tv|aicoworkerr\.si)$/i;
async function dcGuest(ctx, d, me, called) {
  const { linkIn, ASK_LINK, card } = await import('./relay-check.mjs'), { checkSite, siteUrl } = await import('./sitecheck.mjs'), a = await dcApp(ctx), said_ = String(d.content || '').replace(new RegExp(`<@!?${me}>`, 'g'), ' ');
  const send = async (o) => { const r = await dc(ctx, a.token, `/channels/${d.channel_id}/messages`, { method: 'POST', body: dcSay({ ...o, message_reference: { message_id: d.id, fail_if_not_exists: false }, allowed_mentions: { parse: [], replied_user: called } }) }); if (!r.ok) ctx.log?.(`discord guest: ${r.status} ${said(r)}`); };
  const site = called ? linkIn(said_) : linkIn((/https?:\/\/\S+/i.exec(said_) || [''])[0]); if (!site) { if (called && !(await tooMany(ctx, 'dchint:' + d.channel_id, 6, 3600e3))) await send({ content: ASK_LINK }); return; }
  let host = ''; try { host = siteUrl(site).url.hostname; } catch (e) { if (called) await send({ content: line(e.message, 300) }); return; }
  if (!called && (NOT_THEIRS.test(host) || (await tooMany(ctx, `dcseen:${d.guild_id}:${host}`, 1, 86400e3)) || (await tooMany(ctx, 'dcwatch:' + d.guild_id, 40, 86400e3)))) return;
  if ((await tooMany(ctx, 'dccheck:' + d.author.id, 15, 3600e3)) || (await tooMany(ctx, 'dccheck-all', 800, 86400e3))) { if (called) await send({ content: 'That is a lot of websites. Try again in an hour.' }); return; }
  try { const r = await checkSite(ctx.cfg, site); if (!called && !r.problems.length) return; await send(card(r, a.id)); await book_({ user: d.author.id, guild: d.guild_id, what: 'check' }, ctx); await (await import('./site.mjs')).count(ctx.repo, await ctx.repo.firstUserId(), 'discord', new Date()); } catch (e) { if (!e.status) ctx.log?.('discord guest: ' + e.message); if (called) await send({ content: e.status ? line(e.message, 400) : 'I could not look at that one. Please try again in a minute.' }); }
}
/* what the always-open line brings: mentions, private messages, chosen channels, new members */
export async function discordEvent(ctx, type, d, me) {
  if (type === 'GUILD_CREATE') return dcJoined(ctx, d);
  if (type === 'GUILD_DELETE' && !d.unavailable) { const o = await ctx.repo.firstUserId(), had = await ctx.repo.getSetting(o, roomKey(d.id), null); await ctx.repo.delSetting(o, roomKey(d.id)); await (await import('./discord-book.mjs')).moved(ctx, d.id, '', false); if (had?.name) await ctx.notify?.(ctx, o, { title: `Your bot left ${had.name}`, body: 'Somebody there took it off.', url: '/orbit/#chief', tag: 'dc-left-' + d.id }); const m = await mapGet(ctx.repo, 'discord:' + d.id); if (m) { await ctx.repo.delSetting(m.uid, `botat:${m.bot}:discord:${d.id}`); await mapSet(ctx.repo, 'discord:' + d.id, null); } return; }
  if (type === 'GUILD_MEMBER_ADD') { if (d.user?.bot) return; const w = await whose(ctx, 'discord:' + d.guild_id); const hi = w?.at?.welcome; if (!w?.bot.on || !hi?.channel || !hi.text || (await tooMany(ctx, 'dcwel:' + d.guild_id, 30, 3600e3))) return; const a = await dcApp(ctx); await dc(ctx, a.token, `/channels/${hi.channel}/messages`, { method: 'POST', body: JSON.stringify({ content: hi.text.replace(/\{name\}/gi, `<@${d.user.id}>`).slice(0, 1900), allowed_mentions: { users: [d.user.id] } }) }); return; }
  if (type !== 'MESSAGE_CREATE' || d.author?.bot || d.webhook_id || ![0, 19].includes(d.type ?? 0)) return;
  const called = !d.guild_id || (d.mentions || []).some((x) => x.id === me) || (!!me && d.referenced_message?.author?.id === me); const w = d.guild_id ? await whose(ctx, 'discord:' + d.guild_id) : await dcPrivate(ctx, d.author.id);
  if (d.guild_id && (called ? !w : ((await ctx.repo.getSetting(await ctx.repo.firstUserId(), roomKey(d.guild_id), null))?.watch || []).includes(d.channel_id) && !(w?.at?.listen || []).includes(d.channel_id))) return dcGuest(ctx, d, me, called); if (!w?.bot.on) return;
  const listening = !called && (w.at?.listen || []).includes(d.channel_id); if (!called && !listening) return; const said_ = text(String(d.content || '').replace(new RegExp(`<@!?${me}>`, 'g'), ' ')); const a = await dcApp(ctx), note = !d.guild_id && w.bot.job === 'me' && w.at?.me === d.author.id ? (d.attachments || []).find((x) => /^audio\//.test(x.content_type || '') && x.size < 8e6 && /^https:\/\/(cdn|media)\.discordapp\.(com|net)\//.test(x.url || '')) : null; if (!said_ && !note && !called) return;
  if (await tooMany(ctx, 'dcmsg:' + (d.guild_id || d.author.id), 60, 10 * 60e3)) return; if (called) await dc(ctx, a.token, `/channels/${d.channel_id}/typing`, { method: 'POST' }).catch(() => {});
  let voice = null; if (note) try { const f = await (ctx.cfg.fetchImpl || fetch)(note.url, { signal: AbortSignal.timeout(20000) }); if (f.ok) voice = { bytes: new Uint8Array(await f.arrayBuffer()), mime: note.content_type.split(';')[0] }; } catch (e) { ctx.log?.('discord voice: ' + e.message); } // a voice note from the owner: heard, not kept
  const out = await dcAnswer(ctx, w, { guild: d.guild_id, channel: d.channel_id, user: d.author.id, who: d.member?.nick || d.author.global_name || d.author.username, voice, text: said_ || (voice ? '' : '/help'), message: d.id, listening }); if (!out?.text) return;
  const r = await dc(ctx, a.token, `/channels/${d.channel_id}/messages`, { method: 'POST', body: dcSay({ content: out.text, message_reference: { message_id: d.id, fail_if_not_exists: false } }) }); if (!r.ok) ctx.log?.(`discord send: ${r.status} ${said(r)}`);
  for (const t of (r.ok && out.more) || []) await dc(ctx, a.token, `/channels/${d.channel_id}/messages`, { method: 'POST', body: dcSay({ content: t }) });
}
/* is there anything the open line is needed for? */
export async function discordBusy(ctx) { const o = await ctx.repo.firstUserId(); return o != null && !!(await appOf(ctx, 'discord')); } // open as soon as there is a bot: strangers add it at any hour

/* ================= Telegram ================= */
async function tg(ctx, token, method, body = {}) {
  const r = await call(ctx.cfg, `${ctx.cfg.telegramBase || 'https://api.telegram.org'}/bot${token}/${method}`, { method: 'POST', headers: JSONH, body: JSON.stringify(body) }); if (!r.j.ok) throw fail(r.status === 401 || r.status === 404 ? 400 : 502, r.status === 401 || r.status === 404 ? 'Telegram does not know this token. Copy it again from BotFather.' : 'Telegram said: ' + line(r.j.description || r.status, 160)); return r.j.result;
}
export const tgSay = async (ctx, uid, at, chat, text) => tg(ctx, await secretOf(ctx, uid, at), 'sendMessage', { chat_id: chat, text });
const tgToken = (s) => { const t = String(s || '').trim(); if (!/^\d{6,12}:[\w-]{30,}$/.test(t)) throw fail(400, 'That does not look like a bot token. BotFather sends it in one message, like 123456:ABC...'); return t; };
async function tgSetup(ctx, uid, b, origin) {
  const token = tgToken(b.token); const me = await tg(ctx, token, 'getMe'); if (!me.can_manage_bots) throw fail(400, `@${me.username} may not make bots yet. In BotFather open its settings and switch on Bot Management Mode.`, { step: 'manage' });
  await saveApp(ctx, uid, 'telegram', { id: me.username, secret: token }); await tg(ctx, token, 'setWebhook', { url: origin + '/api/relay/telegram', secret_token: await tgmKey(ctx), allowed_updates: ['message', 'managed_bot'] }); await relayRecord(ctx.repo, uid, 'Telegram is ready'); return { ok: true, name: '@' + me.username };
}
const tgmKey = async (ctx) => (await ctx.sign('tg-manager')).replace(/[^\w-]/g, '').slice(0, 40);
const slug = (s) => String(s).normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '').slice(0, 16) || 'Helper';
async function tgStart(ctx, uid, bot, b, origin) {
  if (b.token) return attachTelegram(ctx, uid, bot, tgToken(b.token), '', origin); const a = await appOf(ctx, 'telegram'); if (!a) throw fail(501, 'Telegram is not set up yet.', { setup: true });
  const code = rid(12); await mapSet(ctx.repo, 'tgcode:' + code, { uid, bot: bot.id, exp: Date.now() + 3600e3 }); return { url: `https://t.me/${a.id}?start=${code}`, wait: true };
}
/* our manager bot: "Start" says who this is, then Telegram asks them to confirm the new bot */
export async function telegramManager(ctx, u, key, origin) {
  if (!same(key, await tgmKey(ctx))) return false; const a = await appOf(ctx, 'telegram'); if (!a) return false; const say = (chat_id, t, more) => tg(ctx, a.secret, 'sendMessage', { chat_id, text: t, ...more }); const { repo } = ctx;
  const start = /^\/start ([0-9a-f]{24})$/.exec(u.message?.text || '');
  if (start && u.message.chat.type === 'private') {
    const c = await mapGet(repo, 'tgcode:' + start[1]); await mapSet(repo, 'tgcode:' + start[1], null); const bot = c && c.exp > Date.now() ? await botOf(repo, c.uid, c.bot) : null; if (!bot) { await say(u.message.chat.id, 'That link is too old. Press Make my Telegram bot in aicoworkerr again.'); return true; }
    await mapSet(repo, 'tguser:' + u.message.from.id, c); await say(u.message.chat.id, `Press the button below and confirm. "${bot.name}" is then live.`, { reply_markup: { keyboard: [[{ text: `Make ${bot.name}`, request_managed_bot: { request_id: 1, suggested_name: bot.name, suggested_username: `${slug(bot.name)}${parseInt(rid(2), 16) % 9000 + 1000}Bot` } }]], resize_keyboard: true, one_time_keyboard: true } }); return true;
  }
  if (u.managed_bot?.bot?.id) {
    const { user, bot: nb } = u.managed_bot; const c = (await mapGet(repo, 'tguser:' + user.id)) || null; const had = await mapGet(repo, 'tgbot:' + nb.id); const w = had || (c && c.exp > Date.now() ? c : null); if (!w) { await say(user.id, 'Open aicoworkerr and press Make my Telegram bot first.'); return true; }
    const bot = await botOf(repo, w.uid, w.bot); if (!bot) return true; const token = await tg(ctx, a.secret, 'getManagedBotToken', { user_id: nb.id }); await mapSet(repo, 'tgbot:' + nb.id, { uid: w.uid, bot: w.bot }); await mapSet(repo, 'tguser:' + user.id, null); const r = await attachTelegram(ctx, w.uid, bot, token, String(user.id), origin);
    if (!had) await say(user.id, `Done. ${r.name} is live: ${r.link}`, { reply_markup: { remove_keyboard: true } }); return true;
  }
  if (u.message?.chat?.type === 'private' && !u.message.managed_bot_created) await say(u.message.chat.id, 'I make bots for people who use aicoworkerr. Open it, choose your bot and press Make my Telegram bot.'); return true;
}
async function attachTelegram(ctx, uid, bot, token, me, origin) {
  const i = await tg(ctx, token, 'getMe'); const hook = rid(20); const ext = String(i.id); const other = await mapGet(ctx.repo, 'tg:' + ext); if (other && (String(other.uid) !== String(uid) || other.bot !== bot.id)) { await ctx.repo.delSetting(other.uid, `botat:${other.bot}:telegram:${ext}`); }
  await mapSet(ctx.repo, 'tg:' + ext, { uid, bot: bot.id }); const code = bot.job === 'me' && !me ? rid(8) : ''; const link = 'https://t.me/' + i.username; const had = await placeOf(ctx.repo, uid, bot.id, 'telegram', ext);
  await savePlace(ctx.repo, uid, { bot: bot.id, place: 'telegram', ext, name: '@' + i.username, link: code ? `${link}?start=me_${code}` : link, me: me || had?.me || '', ...(code ? { code } : {}), hook, box: await seal(ctx, uid, token), at: new Date().toISOString() });
  await tg(ctx, token, 'setWebhook', { url: `${origin}/api/relay/telegram/${ext}`, secret_token: hook, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true }); await tg(ctx, token, 'setMyCommands', { commands: tgCommands(bot) }).catch(() => {});
  if (bot.about && bot.job !== 'me') await tg(ctx, token, 'setMyDescription', { description: bot.job === 'check' ? 'Send me the address of a website. I say what keeps its visitors away. Add me to a group and everybody can use /check.' : `The automated helper of ${bot.about}. Ask a question.`.slice(0, 500) }).catch(() => {});
  await relayRecord(ctx.repo, uid, `${bot.name} is live on Telegram as @${i.username}`); return { ok: true, place: 'telegram', name: '@' + i.username, link: code ? `${link}?start=me_${code}` : link };
}
const keysOf = (rows) => ({ inline_keyboard: rows.map((r) => r.map(([text, data]) => ({ text, callback_data: data.slice(0, 64) }))) });
/* a button under a message from Chief does the same as the button on a notification */
async function tapIn(ctx, uid, data) { const [, kind, id, act, n] = data.split(':'); const { tapToken, tapped } = await import('./free.mjs'); return tapped(ctx, await tapToken(ctx, uid, { kind, id, act, ...(n ? { n: Number(n) } : {}) })); }
/* what is new goes to the person's own bot as well, wherever it is linked to them: at once when it matters, else in the two messages of the day (quiet.mjs) */
export async function tellMe(ctx, uid, msg) {
  if (!(await linked(ctx.repo, uid))) return 0; const { pass } = await import('./quiet.mjs'); return pass(ctx, uid, msg, (m) => tellNow(ctx, uid, m));
}
const linked = async (repo, uid) => { for (const b of await botsOf(repo, uid)) if (b.job === 'me' && b.on && (await placesOf(repo, uid, b.id)).some((x) => x.me && !x.code)) return true; return false; };
export async function tellNow(ctx, uid, msg) {
  let n = 0; const { repo } = ctx; const bots = (await botsOf(repo, uid)).filter((b) => b.job === 'me' && b.on); if (!bots.length) return 0; const words = [msg.title, msg.body, msg.url ? new URL(msg.url, 'https://aicoworkerr.si').href : ''].filter(Boolean).join('\n');
  const keys = (msg.act || []).filter((a) => a.kind && a.id).map((a) => [a.label, ['tap', a.kind, a.id, a.act || '', a.n ?? ''].join(':')]).filter(([, d]) => d.length <= 64); const told = new Set();
  for (const b of bots) for (const x of await placesOf(repo, uid, b.id)) { if (!x.me || x.code || told.has(x.place + x.me)) continue; told.add(x.place + x.me);
    try { if (x.place === 'telegram') { await tg(ctx, await secretOf(ctx, uid, x), 'sendMessage', { chat_id: x.me, text: words.slice(0, 4096), link_preview_options: { is_disabled: true }, ...(keys.length ? { reply_markup: keysOf([keys]) } : {}) }); n++; } else if (x.place === 'discord') { const a = await dcApp(ctx); const d = await dc(ctx, a.token, '/users/@me/channels', { method: 'POST', body: JSON.stringify({ recipient_id: x.me }) }); const r = await dc(ctx, a.token, `/channels/${d.j.id}/messages`, { method: 'POST', body: dcSay({ content: words.slice(0, 1990), flags: 4 }) }); if (r.ok) n++; } } catch (e) { ctx.log?.(`tell me, ${x.place}: ${e.message}`); } }
  return n;
}
export async function telegramHook(ctx, ext, u, key) {
  const m = await mapGet(ctx.repo, 'tg:' + ext); if (!m) return false; const { uid } = m; const at = await placeOf(ctx.repo, uid, m.bot, 'telegram', ext); if (!at || !same(key, at.hook)) return false; const bot = await botOf(ctx.repo, uid, m.bot); const tap = u.callback_query, x = tap ? { chat: tap.message?.chat, from: tap.from, text: String(tap.data || '') } : u.message; if (!x?.chat || x.from?.is_bot || !bot) return true;
  if (await tooMany(ctx, `tgu:${ext}:${u.update_id}`, 1, 3600e3)) return true; // Telegram repeats what it thinks got lost
  const token = await secretOf(ctx, uid, at); const chat = x.chat.id, group = x.chat.type !== 'private'; const reply = (t) => tg(ctx, token, 'sendMessage', { chat_id: chat, text: t.slice(0, 4096), link_preview_options: { is_disabled: true }, ...(group ? { reply_parameters: { message_id: x.message_id, allow_sending_without_reply: true } } : {}) });
  let t = String(x.text || x.caption || ''); const handle = at.name; if (group) { const called = t.toLowerCase().includes(handle.toLowerCase()) || String(x.reply_to_message?.from?.id) === ext || /^\/(ask|help|check)\b/.test(t); if (!called) return true; } t = t.replace(new RegExp(handle, 'gi'), ' ').trim();
  if (tap) await tg(ctx, token, 'answerCallbackQuery', { callback_query_id: tap.id }).catch(() => {}); if (tap && bot.job !== 'me') return true; const send = async (o) => { for (const [i, w] of o.texts.entries()) await tg(ctx, token, 'sendMessage', { chat_id: chat, text: w.slice(0, 4096), link_preview_options: { is_disabled: true }, ...(o.keys && i === o.texts.length - 1 ? { reply_markup: keysOf(o.keys) } : {}) }); };
  if (bot.job === 'me') {
    const code = /^\/start me_([0-9a-f]{16})$/.exec(t); if (code && at.code && same(code[1], at.code)) { const { code: _, ...rest } = at; await savePlace(ctx.repo, uid, { ...rest, me: String(x.from.id), link: 'https://t.me/' + handle.slice(1) }); await reply('Linked. This bot now belongs to you alone.'); await send(await assistant(ctx, uid, '/help')); return true; }
    if (!at.me || String(x.from.id) !== at.me || group) { await reply('This is a private assistant. It only answers its owner.'); return true; } if (!bot.on) return true; await tg(ctx, token, 'sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {});
    if (tap && t.startsWith('tap:')) { try { await reply(await tapIn(ctx, uid, t)); } catch (e) { await reply(e.status ? e.message : 'That did not work. Open the app.'); } return true; }
    const v = x.voice || x.audio || x.video_note; let voice; if (v) { if (v.file_size > 12e6) { await reply('That recording is too long. Keep it under ten minutes.'); return true; } const f = await tg(ctx, token, 'getFile', { file_id: v.file_id }); const r = await (ctx.cfg.connectFetch || fetch)(`${ctx.cfg.telegramBase || 'https://api.telegram.org'}/file/bot${token}/${f.file_path}`, { signal: AbortSignal.timeout(20000) }); voice = { bytes: Buffer.from(await r.arrayBuffer()), mime: v.mime_type || (x.video_note ? 'video/mp4' : 'audio/ogg') }; }
    try { await send(await assistant(ctx, uid, t, voice)); } catch (e) { ctx.log?.('assistant: ' + e.message); await reply('That did not work. Please send it again in a minute.'); } return true;
  }
  t = t.replace(/^\/(ask|check)\b\s*/i, ''); if (!t) { if (x.voice || x.photo || x.sticker) await reply('I can only read text for now. Please type your question.'); else if (group || bot.job === 'check') await reply(bot.job === 'check' ? 'Write the address behind it, like /check example.com' : 'Ask your question after /ask.'); return true; } if (!bot.on) return true;
  await tg(ctx, token, 'sendChatAction', { chat_id: chat, action: 'typing' }).catch(() => {}); const out = await converse(ctx, uid, bot, { place: 'telegram', ext, chat: group ? `${chat}.${x.from.id}` : String(chat), who: [x.from.first_name, x.from.last_name].filter(Boolean).join(' '), text: t, group, to: { chat, message: group ? x.message_id : 0 } }); if (out?.text) await reply(out.text); return true;
}

/* ================= Slack ================= */
const SLACK_CAN = 'app_mentions:read,chat:write,im:history';
const slackManifest = (origin) => ({ display_information: { name: 'aicoworkerr' }, features: { app_home: { home_tab_enabled: false, messages_tab_enabled: true, messages_tab_read_only_enabled: false }, bot_user: { display_name: 'aicoworkerr', always_online: true } }, oauth_config: { redirect_urls: [back(origin, 'slack')], scopes: { bot: SLACK_CAN.split(',') } }, settings: { event_subscriptions: { request_url: origin + '/api/relay/slack', bot_events: ['app_mention', 'message.im'] }, org_deploy_enabled: false, socket_mode_enabled: false, token_rotation_enabled: false } });
const slackApp = async (ctx) => { const a = await appOf(ctx, 'slack'); return a ? { id: a.id, ...JSON.parse(a.secret) } : null; };
async function slackSetup(ctx, uid, b) {
  const id = line(b.client_id, 80), client = String(b.client_secret || '').trim(), signing = String(b.signing_secret || '').trim(); if (!/^\d+\.\d+$/.test(id)) throw fail(400, 'The Client ID is two numbers with a dot between them.'); if (!/^[0-9a-f]{32}$/i.test(client) || !/^[0-9a-f]{32}$/i.test(signing)) throw fail(400, 'Both secrets are 32 letters and digits. Copy them again.');
  await saveApp(ctx, uid, 'slack', { id, secret: JSON.stringify({ client, signing }) }); await relayRecord(ctx.repo, uid, 'Slack is ready'); return { ok: true };
}
async function slackStart(ctx, uid, bot, origin) { const a = await slackApp(ctx); if (!a) throw fail(501, 'Slack is not set up yet.', { setup: true }); return { url: 'https://slack.com/oauth/v2/authorize?' + new URLSearchParams({ client_id: a.id, scope: SLACK_CAN, redirect_uri: back(origin, 'slack'), state: await ticket(ctx, uid, 'slack', { bot: bot.id }) }) }; }
async function slackFinish(ctx, uid, b, t, origin) {
  const a = await slackApp(ctx); if (!a) throw fail(501, 'Slack is not set up yet.'); const r = await call(ctx.cfg, 'https://slack.com/api/oauth.v2.access', form({ client_id: a.id, client_secret: a.client, code: String(b.code || ''), redirect_uri: back(origin, 'slack') })); if (!r.j.ok || !r.j.access_token || !r.j.team?.id) throw fail(502, 'Slack did not finish: ' + said(r)); const bot = await botOf(ctx.repo, uid, t.bot); if (!bot) throw fail(404, 'That bot is gone.');
  await take(ctx, uid, bot, 'slack', r.j.team.id); await savePlace(ctx.repo, uid, { bot: bot.id, place: 'slack', ext: r.j.team.id, name: line(r.j.team.name, 80), link: `https://app.slack.com/client/${r.j.team.id}`, me: r.j.bot_user_id, box: await seal(ctx, uid, r.j.access_token), at: new Date().toISOString() }); await relayRecord(ctx.repo, uid, `${bot.name} joined ${line(r.j.team.name, 80)} on Slack`);
  return { ok: true, place: 'slack', bot: bot.id, name: r.j.team.name, where: `Mention it in a channel, or write to it under Apps in ${line(r.j.team.name, 60)}.` };
}
const slackSay = async (ctx, token, o) => { const r = await call(ctx.cfg, 'https://slack.com/api/chat.postMessage', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8', authorization: 'Bearer ' + token }, body: JSON.stringify({ unfurl_links: false, ...o }) }); if (!r.j.ok) throw fail(502, 'Slack said: ' + said(r)); };
export async function slackHook(ctx, raw, sig, stamp) {
  let j; try { j = JSON.parse(new TextDecoder().decode(raw)); } catch { return { status: 400, body: { error: 'bad json' } }; } const a = await slackApp(ctx);
  if (!a) return j.type === 'url_verification' ? { status: 200, body: { challenge: line(j.challenge, 200) } } : { status: 404, body: { error: 'not found' } }; // Slack asks this while the app is being made, before we have its secret
  if (!(Math.abs(Date.now() / 1000 - Number(stamp)) < 300)) return { status: 401, body: { error: 'too old' } }; const k = await crypto.subtle.importKey('raw', te.encode(a.signing), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']); const h = /^v0=([0-9a-f]{64})$/.exec(sig || '');
  if (!h || !(await crypto.subtle.verify('HMAC', k, unhex(h[1]), new Uint8Array([...te.encode(`v0:${stamp}:`), ...raw])))) return { status: 401, body: { error: 'bad signature' } }; if (j.type === 'url_verification') return { status: 200, body: { challenge: line(j.challenge, 200) } };
  const e = j.event || {}; const ok = { status: 200, body: { ok: true } }; const im = e.type === 'message' && e.channel_type === 'im'; if (!(e.type === 'app_mention' || im) || e.bot_id || e.subtype || !e.user || (await tooMany(ctx, 'slk:' + j.event_id, 1, 3600e3))) return ok; const w = await whose(ctx, 'slack:' + j.team_id); if (!w?.bot.on || !w.at || w.bot.job === 'me') return ok;
  later(ctx, (async () => { const q = text(String(e.text || '').replace(new RegExp(`<@${w.at.me}>`, 'g'), ' ')) || '/help'; const thread = im ? undefined : e.thread_ts || e.ts; const out = await converse(ctx, w.uid, w.bot, { place: 'slack', ext: w.at.ext, chat: im ? e.channel : `${e.channel}.${e.user}`, who: 'Someone in ' + w.at.name, text: q, group: !im, to: { channel: e.channel, thread } }); if (out?.text) await slackSay(ctx, await secretOf(ctx, w.uid, w.at), { channel: e.channel, text: out.text, ...(thread ? { thread_ts: thread } : {}) }); })()); return ok;
}

/* ================= WhatsApp: the number that is already connected for sending ================= */
async function waConnect(ctx, uid, bot, origin) {
  if (!(await isOwner(ctx.repo, uid))) throw fail(403, 'WhatsApp is not open to everyone yet.'); if (bot.job === 'me') throw fail(409, 'Meta does not allow general assistants on WhatsApp. Use Telegram or Discord for this one.'); const w = await ctx.repo.getSetting(uid, 'wa', null); if (!w) throw fail(409, 'Connect your WhatsApp number first.', { step: 'wa' }); if (!w.secret) throw fail(409, 'Connect the number again and add the app secret. Without it nobody can prove that a message really comes from Meta.', { step: 'wa' });
  const r = await call(ctx.cfg, `${GRAPH}/${w.waba_id}/subscribed_apps`, { method: 'POST', headers: { ...JSONH, authorization: 'Bearer ' + (await unseal(ctx, uid, w.token)) }, body: JSON.stringify({ override_callback_uri: `${origin}/api/wa-hook/${uid}/${w.hook}`, verify_token: w.hook }) }); if (!r.ok || r.j.success === false) throw fail(502, 'Meta said: ' + said(r));
  for (const x of await placesOf(ctx.repo, uid)) if (x.place === 'whatsapp') await ctx.repo.delSetting(uid, `botat:${x.bot}:whatsapp:${x.ext}`); await savePlace(ctx.repo, uid, { bot: bot.id, place: 'whatsapp', ext: w.phone_id, name: w.phone || 'Your number', link: w.phone ? 'https://wa.me/' + w.phone.replace(/\D/g, '') : '', at: new Date().toISOString() }); await relayRecord(ctx.repo, uid, `${bot.name} answers on WhatsApp`); return { ok: true, place: 'whatsapp', name: w.phone, link: w.phone ? 'https://wa.me/' + w.phone.replace(/\D/g, '') : '' };
}
const waSay = async (ctx, uid, to, body) => { const w = await ctx.repo.getSetting(uid, 'wa', null); if (!w) throw fail(409, 'The WhatsApp number is not connected any more.'); const r = await call(ctx.cfg, `${GRAPH}/${w.phone_id}/messages`, { method: 'POST', headers: { ...JSONH, authorization: 'Bearer ' + (await unseal(ctx, uid, w.token)) }, body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body, preview_url: false } }) }); if (!r.ok) throw fail(502, r.j.error?.code === 131047 ? 'More than 24 hours have passed, so WhatsApp only allows an approved template now.' : 'Meta said: ' + said(r)); };
/* broadcast.mjs has already checked that the message comes from Meta */
export async function waMessages(ctx, uid, list) {
  const at = (await placesOf(ctx.repo, uid)).find((x) => x.place === 'whatsapp'); const bot = at && (await botOf(ctx.repo, uid, at.bot)); if (!bot?.on) return;
  for (const x of list.slice(0, 5)) { if (!/^\d{8,15}$/.test(x.n) || (await tooMany(ctx, 'wam:' + x.id, 1, DAY2))) continue; if (!text(x.t)) { await waSay(ctx, uid, x.n, 'I can only read text for now. Please type your question.'); continue; } const out = await converse(ctx, uid, bot, { place: 'whatsapp', ext: at.ext, chat: x.n, who: x.name || 'Someone', text: x.t, to: { n: x.n } }); if (out?.text) await waSay(ctx, uid, x.n, out.text); }
}
const DAY2 = 2 * 864e5;

/* ================= Your website ================= */
async function webConnect(ctx, uid, bot, origin) {
  if (bot.job === 'me') throw fail(409, 'Your own assistant is private, so it has no public page.'); const had = (await placesOf(ctx.repo, uid, bot.id)).find((x) => x.place === 'web'); if (had) return { ok: true, place: 'web', name: had.name, link: had.link };
  const pub = rid(9); const link = `${origin}/b/${pub}`; await mapSet(ctx.repo, 'web:' + pub, { uid, bot: bot.id }); await savePlace(ctx.repo, uid, { bot: bot.id, place: 'web', ext: pub, name: 'Your chat page', link, at: new Date().toISOString() }); await relayRecord(ctx.repo, uid, `${bot.name} has its own chat page`); return { ok: true, place: 'web', name: 'Your chat page', link };
}
export const webBot = (ctx, pub) => whose(ctx, 'web:' + pub);
export async function webTalk(ctx, pub, M, b, ip) {
  const w = await webBot(ctx, pub); if (!w) return { status: 404, body: { error: 'This chat is closed.' } }; const chat = String(b.chat || ''); if (!/^[\w-]{20,60}$/.test(chat)) return { status: 400, body: { error: 'Reload the page.' } }; const box = `botweb:${w.bot.id}:${chat}`;
  if (M === 'GET') { const out = await ctx.repo.getSetting(w.uid, box, []); if (out.length) await ctx.repo.delSetting(w.uid, box); return { status: 200, body: { out } }; }
  if (!w.bot.on) return { status: 200, body: { text: `${w.bot.name} is switched off right now.` } }; if (await tooMany(ctx, 'botweb:' + ip, 40, 10 * 60e3)) return { status: 429, body: { error: 'Too many messages. Try again in ten minutes.' } };
  let said = b.text, heard = ''; if (b.audio) { // spoken in the page: written down first, the recording is not kept
    const mime = String(b.mime || '').split(';')[0]; if (!/^audio\/(webm|mp4|ogg|mpeg|wav)$/.test(mime) || typeof b.audio !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(b.audio)) return { status: 400, body: { error: 'That recording could not be read.' } };
    try { heard = String((await transcribeVoice(ctx.cfg, { bytes: Buffer.from(b.audio, 'base64'), mime })).text || '').trim().slice(0, 2000); } catch (e) { ctx.log?.('web voice: ' + e.message); return { status: 503, body: { error: 'I cannot listen right now. Please type it.' } }; } if (!heard) return { status: 200, body: { text: 'Sorry, I did not catch that.' } }; said = heard; }
  const out = await converse(ctx, w.uid, w.bot, { place: 'web', ext: pub, chat, who: 'A visitor', text: said, to: { chat } }); return { status: 200, body: { text: out?.text || '', ...(heard ? { heard } : {}) } };
}

/* ================= the same for every place ================= */
/* a person's answer goes back into the chat it came from */
export async function sendTo(ctx, uid, x, say) {
  const at = await placeOf(ctx.repo, uid, x.bot, x.place, x.ext); if (!at) throw fail(409, `This bot is not on ${PLACES[x.place]} any more.`); const to = x.to || {};
  if (x.place === 'web') { const k = `botweb:${x.bot}:${to.chat}`; return ctx.repo.setSetting(uid, k, [...(await ctx.repo.getSetting(uid, k, [])), say].slice(-10)); } if (x.place === 'whatsapp') return waSay(ctx, uid, to.n, say); if (x.place === 'slack') return slackSay(ctx, await secretOf(ctx, uid, at), { channel: to.channel, text: say, ...(to.thread ? { thread_ts: to.thread } : {}) });
  if (x.place === 'telegram') return tg(ctx, await secretOf(ctx, uid, at), 'sendMessage', { chat_id: to.chat, text: say, ...(to.message ? { reply_parameters: { message_id: to.message, allow_sending_without_reply: true } } : {}) });
  const a = await dcApp(ctx); let channel = to.channel; if (!channel) { const d = await dc(ctx, a.token, '/users/@me/channels', { method: 'POST', body: JSON.stringify({ recipient_id: to.user }) }); channel = d.j.id; }
  const r = await dc(ctx, a.token, `/channels/${channel}/messages`, { method: 'POST', body: JSON.stringify({ content: `${to.channel && !to.message ? `<@${to.user}> ` : ''}${say}`.slice(0, 2000), allowed_mentions: { users: [to.user] }, ...(to.message ? { message_reference: { message_id: to.message, fail_if_not_exists: false } } : {}) }) }); if (!r.ok) throw fail(502, r.status === 403 ? 'The bot may not write in that Discord channel. Let it see the channel, then try again.' : 'Discord said: ' + said(r));
}
export async function connect(ctx, uid, bot, b, origin) {
  if (await tooMany(ctx, 'botcon:' + uid, 40, 3600e3)) throw fail(429, 'Too many tries. Wait an hour.'); if (b.place === 'discord') return dcStart(ctx, uid, bot, origin); if (b.place === 'telegram') return tgStart(ctx, uid, bot, b, origin); if (b.place === 'whatsapp') return waConnect(ctx, uid, bot, origin); if (b.place === 'web') return webConnect(ctx, uid, bot, origin);
  if (b.place === 'slack') { if (bot.job === 'me') throw fail(409, 'Use Telegram or Discord for your own assistant.'); return slackStart(ctx, uid, bot, origin); } throw fail(400, 'Choose where the bot should live.');
}
export async function finish(ctx, uid, id, b, origin) { if (b.error) throw fail(400, /denied|cancel/i.test(b.error) ? 'Not connected: you pressed Cancel.' : 'Not connected: ' + line(b.error)); const t = await check(ctx, uid, id, b.state); if (!b.code) throw fail(400, 'Nothing came back. Try again.'); return id === 'discord' ? dcFinish(ctx, uid, b, t, origin) : slackFinish(ctx, uid, b, t, origin); }
export const setup = (ctx, uid, id, b, origin) => ({ discord: dcSetup, telegram: tgSetup, slack: slackSetup }[id](ctx, uid, b, origin));
export const openPlaces = async (ctx) => Object.fromEntries(await Promise.all(['discord', 'telegram', 'slack'].map(async (x) => [x, !!(await appOf(ctx, x))])));
/* the buttons this person sees. Never one that cannot work: what the owner has not set up is shown to the owner only */
export async function offered(ctx, uid, origin) {
  const owner = await isOwner(ctx.repo, uid); const [d, t, s] = await Promise.all(['discord', 'telegram', 'slack'].map((x) => appOf(ctx, x))); const gate = d ? await ctx.repo.getSetting(await ctx.repo.firstUserId(), 'dc_gate', null) : null;
  return [
    { id: 'discord', name: 'Discord', ready: !!d, does: 'Add it to your server. People type /ask or mention it.', ...(gate?.why ? { problem: gate.why } : {}), setup: { portal: 'https://discord.com/developers/applications', address: back(origin, 'discord') } },
    { id: 'telegram', name: 'Telegram', ready: !!t || owner, one: !!t, does: 'A bot with its own name. Works in private chats and groups.', setup: { portal: 'https://t.me/BotFather' } },
    { id: 'web', name: 'Your website', ready: true, does: 'A chat page you can share, or a chat button on your site.' },
    { id: 'whatsapp', name: 'WhatsApp', ready: owner, does: 'Answers on the business number you connected.' },
    { id: 'slack', name: 'Slack', ready: !!s, does: 'Add it to your team. People mention it or write to it.', setup: { portal: 'https://api.slack.com/apps?new_app=1&manifest_json=' + encodeURIComponent(JSON.stringify(slackManifest(origin))) } },
  ].filter((x) => x.ready || owner).map(({ setup: st, ...x }) => ({ ...x, ...(owner && st ? { setup: st } : {}), owner }));
}
/* channels to choose from */
export async function look(ctx, uid, x) {
  if (x.place !== 'discord') return { channels: [] }; const a = await dcApp(ctx); const r = await dc(ctx, a.token, `/guilds/${x.ext}/channels`); if (!r.ok) throw fail(502, 'Discord said: ' + said(r)); return { channels: r.j.filter((c) => [0, 5].includes(c.type)).sort((p, q) => p.position - q.position).map((c) => ({ id: c.id, name: c.name })).slice(0, 200), listen: x.listen || [], welcome: x.welcome || null };
}
export async function tune(ctx, uid, x, b) {
  if (x.place !== 'discord') throw fail(404, 'not found'); const { channels } = await look(ctx, uid, x); const has = new Set(channels.map((c) => c.id)); if ('listen' in b) x.listen = [].concat(b.listen || []).filter((c) => has.has(c)).slice(0, 10); if ('welcome' in b) x.welcome = b.welcome?.channel && has.has(b.welcome.channel) && text(b.welcome.text) ? { channel: b.welcome.channel, text: text(b.welcome.text, 1000) } : null;
  await savePlace(ctx.repo, uid, x); await ctx.wakeGate?.(); return { ok: true, listen: x.listen, welcome: x.welcome };
}
export async function renamed(ctx, uid, bot) { const a = await dcApp(ctx); for (const x of await placesOf(ctx.repo, uid, bot.id)) { if (x.place === 'discord' && a) await dcCommands(ctx, a, x.ext, bot); if (x.place === 'telegram') await tg(ctx, await secretOf(ctx, uid, x), 'setMyCommands', { commands: tgCommands(bot) }).catch(() => {}); if (x.place === 'discord' && a) await dc(ctx, a.token, `/guilds/${x.ext}/members/@me`, { method: 'PATCH', body: JSON.stringify({ nick: bot.name }) }).catch(() => {}); if (x.place === 'telegram') await tg(ctx, await secretOf(ctx, uid, x), 'setMyName', { name: bot.name }).catch(() => {}); } }
export async function leave(ctx, uid, x) {
  try { if (x.place === 'discord') { const a = await dcApp(ctx); if (a) await dc(ctx, a.token, `/users/@me/guilds/${x.ext}`, { method: 'DELETE' }); } if (x.place === 'telegram') await tg(ctx, await secretOf(ctx, uid, x), 'deleteWebhook'); if (x.place === 'slack') await call(ctx.cfg, 'https://slack.com/api/auth.revoke', { method: 'POST', headers: { authorization: 'Bearer ' + (await secretOf(ctx, uid, x)) } }); } catch (e) { ctx.log?.('leave: ' + e.message); }
  if (x.place !== 'whatsapp') await mapSet(ctx.repo, `${{ telegram: 'tg' }[x.place] || x.place}:${x.ext}`, null); await ctx.repo.delSetting(uid, `botat:${x.bot}:${x.place}:${x.ext}`);
}

/* ---------------- the doors other companies knock on. No login here: every one proves itself in its own way ---------------- */
export async function relayDoor(ctx, { p, M, raw, h, query, origin, ip }) {
  if (p === '/api/relay/discord' && M === 'POST') return discordHook(ctx, await raw(), h('x-signature-ed25519'), h('x-signature-timestamp')); if (p === '/api/relay/slack' && M === 'POST') return slackHook(ctx, await raw(), h('x-slack-signature'), h('x-slack-request-timestamp'));
  const m = /^\/api\/relay\/telegram(?:\/(\d{5,15}))?$/.exec(p); if (m && M === 'POST') { let u; try { u = JSON.parse(new TextDecoder().decode(await raw())); } catch { return { status: 400, body: { error: 'bad json' } }; } const key = h('x-telegram-bot-api-secret-token'); if (!key) return { status: 403, body: { error: 'forbidden' } }; later(ctx, m[1] ? telegramHook(ctx, m[1], u, key) : telegramManager(ctx, u, key, origin)); return { status: 200, body: { ok: true } }; }
  const w = /^\/api\/relay\/web\/([0-9a-f]{18})$/.exec(p); if (w && M === 'GET') return webTalk(ctx, w[1], M, { chat: query.get('chat') }, ip); if (w && M === 'POST') { let b; try { b = JSON.parse(new TextDecoder().decode(await raw())); } catch { return { status: 400, body: { error: 'bad json' } }; } return webTalk(ctx, w[1], M, b, ip); }
  return null;
}
