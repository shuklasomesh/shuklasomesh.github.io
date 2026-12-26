// Three more ways out, none of which needs an app registered anywhere by hand:
//   Mastodon:  thousands of separate servers. This introduces itself to the person's own server, once per server.
//   WordPress: a site the person runs. WordPress has its own page to allow an app; an article arrives there as a draft.
//   Channels:  a Discord or Telegram channel, through the person's own Relay bot (relay-places.mjs).
import { appOf, back, call, form, said, saveApp, saveConn, readConn, ticket } from './connect.mjs';
import { dcApp, dc, look, tgSay } from './relay-places.mjs';
import { placesOf } from './relay.mjs';
import { md } from '../src/markdown.mjs';

const fail = (status, message, more) => Object.assign(new Error(message), { status, ...more }); const line = (s, n = 160) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/* an address typed by a person: only a real, public web server */
export function siteOf(raw, what) {
  let x; try { x = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { throw fail(400, what, { ask: 'handle' }); }
  if (x.port || x.username || !/\.[a-z]{2,}$/i.test(x.hostname) || /\.(local|internal|localhost|home|lan|test|invalid)$/i.test(x.hostname)) throw fail(400, what, { ask: 'handle' }); return { host: x.hostname.toLowerCase(), path: x.pathname.replace(/\/+$/, '') };
}

/* ---------------- Mastodon ---------------- */
const MS = 'read:accounts write:statuses';
export async function mastoStart(ctx, uid, origin, handle) {
  if (!handle) throw fail(400, 'Which Mastodon server is yours?', { ask: 'handle' }); const { host } = siteOf(handle.trim().replace(/^@/, '').split('@').pop(), 'Write your full name, like you@mastodon.social.'); const key = 'masto-' + host; let app = await appOf(ctx, key); const redirect = back(origin, 'mastodon');
  if (app?.redirect !== redirect) { const r = await call(ctx.cfg, `https://${host}/api/v1/apps`, form({ client_name: 'aicoworkerr', redirect_uris: redirect, scopes: MS, website: 'https://aicoworkerr.si' })); if (!r.j.client_id) throw fail(400, `${host} does not answer like a Mastodon server. Check the name.`, { ask: 'handle' }); app = { id: r.j.client_id, redirect, secret: r.j.client_secret }; await saveApp(ctx, await ctx.repo.firstUserId(), key, app); }
  return { url: `https://${host}/oauth/authorize?` + new URLSearchParams({ client_id: app.id, response_type: 'code', redirect_uri: redirect, scope: MS, state: await ticket(ctx, uid, 'mastodon', { host }) }) };
}
export async function mastoFinish(ctx, uid, b, t) {
  const app = await appOf(ctx, 'masto-' + t.host); if (!app) throw fail(400, 'Press Connect again.'); const at = `https://${t.host}`; const r = await call(ctx.cfg, at + '/oauth/token', form({ grant_type: 'authorization_code', code: b.code, client_id: app.id, client_secret: app.secret, redirect_uri: app.redirect, scope: MS })); if (!r.j.access_token) throw fail(502, 'Mastodon did not finish: ' + said(r));
  const h = { headers: { authorization: 'Bearer ' + r.j.access_token } }; const [me, inst] = await Promise.all([call(ctx.cfg, at + '/api/v1/accounts/verify_credentials', h), call(ctx.cfg, at + '/api/v2/instance').catch(() => ({ j: {} }))]); if (!me.j.id) throw fail(502, 'Mastodon did not finish: ' + said(me)); const who = `@${line(me.j.username, 60)}@${t.host}`;
  await saveConn(ctx, uid, 'mastodon', { who, id: String(me.j.id), host: t.host, renews: true, max: Math.min(5000, Number(inst.j.configuration?.statuses?.max_characters) || 500), secret: { token: r.j.access_token } }); return { ok: true, who };
}
export async function toot(ctx, uid, text) {
  const c = await readConn(ctx, uid, 'mastodon'); if (!c || c.broken) throw fail(409, 'Connect Mastodon first.'); const n = [...text.replace(/https?:\/\/\S+/g, 'x'.repeat(23))].length; if (n > c.max) throw fail(400, `${n} characters. Your server allows ${c.max}.`); // every link counts as 23 there
  const f = form({ status: text }); const day = new Date().toISOString().slice(0, 10); const key = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(uid + day + text)))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const r = await call(ctx.cfg, `https://${c.host}/api/v1/statuses`, { ...f, headers: { ...f.headers, authorization: 'Bearer ' + c.secret.token, 'idempotency-key': key } }); if (r.status === 401) { const { box: _, secret, ...open } = c; await saveConn(ctx, uid, 'mastodon', { ...open, secret, broken: 'Mastodon asks you to sign in again.' }); throw fail(409, 'Mastodon asks you to sign in again.'); } if (!r.ok) throw fail(502, 'Mastodon said: ' + said(r)); return { url: r.j.url || `https://${c.host}/`, ref: { id: r.j.id } };
}
export async function mastoBye(ctx, uid) { const c = await readConn(ctx, uid, 'mastodon'), app = c && (await appOf(ctx, 'masto-' + c.host)); if (app) await call(ctx.cfg, `https://${c.host}/oauth/revoke`, form({ client_id: app.id, client_secret: app.secret, token: c.secret.token })); }

/* ---------------- WordPress ---------------- */
export async function wpStart(ctx, uid, origin, handle) {
  if (!handle) throw fail(400, 'What is the address of your WordPress site?', { ask: 'handle' }); const { host, path } = siteOf(handle.trim(), 'Write the address of your site, like myshop.com.'); const at = `https://${host}${path.replace(/\/wp-(admin|login).*$/, '')}`; let r = await call(ctx.cfg, at + '/wp-json/'); if (!r.j.namespaces) r = await call(ctx.cfg, at + '/?rest_route=/');
  const go = r.j.authentication?.['application-passwords']?.endpoints?.authorization; if (!r.j.namespaces?.includes('wp/v2')) throw fail(400, `${host} does not answer like a WordPress site. Check the address.`, { ask: 'handle' }); if (!go) throw fail(400, `${host} has application passwords switched off, so no app can post there. WordPress.com allows them only on plans with plugins.`, { ask: 'handle' });
  const g = new URL(go); if (g.protocol !== 'https:' || g.hostname.replace(/^www\./, '') !== host.replace(/^www\./, '')) throw fail(400, 'That site sends its sign-in somewhere else, so it was stopped here.'); const state = await ticket(ctx, uid, 'wordpress', { at }); const home = back(origin, 'wordpress');
  for (const [k, v] of Object.entries({ app_name: 'aicoworkerr', success_url: `${home}?state=${encodeURIComponent(state)}`, reject_url: `${home}?error=denied&state=${encodeURIComponent(state)}` })) g.searchParams.set(k, v); return { url: g.href };
}
const basic = (c) => 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode(`${c.user}:${c.pass}`)));
const wp = (ctx, at, path, auth, body) => call(ctx.cfg, `${at}/?rest_route=/wp/v2${path}`, { ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), headers: { authorization: auth, 'content-type': 'application/json' } });
export async function wpFinish(ctx, uid, b, t) {
  const secret = { user: line(b.user_login, 100), pass: String(b.password || '') }; if (!secret.user || !secret.pass) throw fail(400, 'Nothing came back. Press Connect again.'); const me = await wp(ctx, t.at, '/users/me&context=edit', basic(secret)); if (!me.j.id) throw fail(502, `${new URL(t.at).hostname} did not accept the sign-in: ${said(me)}. Some security plugins block this.`); if (me.j.capabilities && !me.j.capabilities.edit_posts) throw fail(400, 'That user may not write articles there. Sign in with one who may.');
  const who = new URL(t.at).hostname; await saveConn(ctx, uid, 'wordpress', { who, id: String(me.j.id), at_site: t.at, renews: true, secret }); return { ok: true, who };
}
/* always a draft: the person reads it in WordPress and presses Publish there */
export async function wpDraft(ctx, uid, { title, description, body, url, was }) {
  const c = await readConn(ctx, uid, 'wordpress'); if (!c || c.broken) throw fail(409, 'Connect WordPress first.'); const own = url && new URL(url).hostname.replace(/^www\./, '') === new URL(c.at_site).hostname.replace(/^www\./, ''); const html = md(body).html.replace(/<a class="anchor"[^>]*>[^<]*<\/a>/g, '');
  const o = { title, excerpt: description || '', content: html + (url && !own ? `\n<p><em>First published at <a href="${url.replace(/[&"<>]/g, (x) => `&#${x.charCodeAt(0)};`)}">${new URL(url).hostname}</a>.</em></p>` : '') }; let r = was ? await wp(ctx, c.at_site, '/posts/' + was, basic(c.secret), o) : null; if (!r?.ok) r = await wp(ctx, c.at_site, '/posts', basic(c.secret), { ...o, status: 'draft' });
  if (!r.ok) throw fail(502, 'WordPress said: ' + said(r)); return { id: r.j.id, go: `${c.at_site}/wp-admin/post.php?post=${Number(r.j.id)}&action=edit` };
}

/* ---------------- a channel of their own, through their own bot ---------------- */
export async function rooms(ctx, uid) {
  const ps = await placesOf(ctx.repo, uid); const out = []; const last = await ctx.repo.getSetting(uid, 'share_rooms', {});
  await Promise.all(ps.filter((x) => x.place === 'discord').slice(0, 5).map(async (x) => { try { for (const c of (await look(ctx, uid, x)).channels) out.push({ place: 'discord', id: `${x.ext}/${c.id}`, name: `${x.name}, #${c.name}` }); } catch { /* that server does not answer now */ } }));
  return { discord: out, telegram: ps.some((x) => x.place === 'telegram') ? last.telegram || '' : null, last: last.discord || '' };
}
export async function toRoom(ctx, uid, place, text, room) {
  if (!text) throw fail(400, 'There is no text to post.'); const ps = await placesOf(ctx.repo, uid), last = await ctx.repo.getSetting(uid, 'share_rooms', {}); let url;
  if (place === 'discord') {
    if (text.length > 2000) throw fail(400, `${text.length} characters. The most allowed there is 2000.`); const [g, ch] = String(room || '').split('/'); const x = ps.find((p) => p.place === 'discord' && p.ext === g); if (!x || !(await look(ctx, uid, x)).channels.some((c) => c.id === ch)) throw fail(400, 'Choose a channel first.');
    const a = await dcApp(ctx); const r = await dc(ctx, a.token, `/channels/${ch}/messages`, { method: 'POST', body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } }) }); if (!r.ok) throw fail(502, r.status === 403 ? 'Your bot may not write in that channel. Allow it there, then try again.' : 'Discord said: ' + said(r)); url = `https://discord.com/channels/${g}/${ch}/${r.j.id}`;
  } else {
    if (text.length > 4096) throw fail(400, `${text.length} characters. The most allowed there is 4096.`); const name = '@' + String(room || '').trim().replace(/^(https?:\/\/)?t\.me\//, '').replace(/^@/, ''); if (!/^@[A-Za-z]\w{4,31}$/.test(name)) throw fail(400, 'Write the public name of your channel, like @mychannel.'); const x = ps.find((p) => p.place === 'telegram'); if (!x) throw fail(409, 'Make a Telegram bot with Relay first.');
    let m; try { m = await tgSay(ctx, uid, x, name, text); } catch (e) { throw /not found|not enough rights|not a member|forbidden|administrator/i.test(e.message) ? fail(400, `Make ${x.name} an admin of ${name} in Telegram, then try again.`) : e; } url = `https://t.me/${name.slice(1)}/${m.message_id}`; room = name;
  }
  await ctx.repo.setSetting(uid, 'share_rooms', { ...last, [place]: room }); return { url };
}
