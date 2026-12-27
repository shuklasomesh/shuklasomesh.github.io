// Forums that run on Discourse (n8n, Bubble) have an official door: the person opens a page there, allows this app once, and from then on
// an answer they said yes to can be posted from their own account. Nothing to register, no password seen here.
//   - only forums whose own rules do not forbid AI-written answers are in the list. Make's community forbids them, so it is not here and must not be added.
//   - an answer goes out only after a yes to its words, a few an hour at most, never two under one topic.
import { call, isConnected, readConn, saveConn } from './connect.mjs';
import { seal, unseal } from './vault.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status }); const line = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const FORUMS = { n8n: { host: 'community.n8n.io', name: 'n8n community' }, bubble: { host: 'forum.bubble.io', name: 'Bubble forum' } };
export const forumOf = (url) => { try { const h = new URL(url).hostname; return Object.keys(FORUMS).find((k) => FORUMS[k].host === h) || ''; } catch { return ''; } };
const topicOf = (url) => Number((/^\/t\/(?:[^/]+\/)?(\d+)/.exec(new URL(url).pathname) || [])[1]) || 0;
const json = (o, more = {}) => ({ method: 'POST', headers: { 'content-type': 'application/json', ...more }, body: JSON.stringify(o) });
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))), un64 = (s) => Uint8Array.from(atob(String(s).replace(/\s/g, '')), (c) => c.charCodeAt(0));
const RSA = { name: 'RSA-OAEP', hash: 'SHA-1' }; const pend = (id) => 'forum_wait:' + id;
const why = (r, name) => line(r.j.errors?.join?.(' ') || r.j.error || r.j.message, 220) || `${name} said ${r.status}.`;

/* step one: ask the forum for a page where the person allows this app */
export async function forumStart(ctx, uid, id) {
  const f = FORUMS[id]; if (!f) throw fail(404, 'not found'); const k = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
  const pem = `-----BEGIN PUBLIC KEY-----\n${b64(await crypto.subtle.exportKey('spki', k.publicKey)).match(/.{1,64}/g).join('\n')}\n-----END PUBLIC KEY-----\n`, nonce = crypto.randomUUID().replaceAll('-', '').slice(0, 20);
  const r = await call(ctx.cfg, `https://${f.host}/user-api-key/device.json`, json({ nonce, scopes: 'write', client_id: 'aicoworkerr-' + crypto.randomUUID(), application_name: 'aicoworkerr', public_key: pem, padding: 'oaep' }));
  if (!r.j.device_code) throw fail(502, `${f.name} did not open the door: ${why(r, f.name)}`); const url = String(r.j.verification_uri_with_request || r.j.verification_uri || ''); if (!url.startsWith(`https://${f.host}/`)) throw fail(502, `${f.name} gave an address that is not its own.`);
  const box = await seal(ctx, uid, JSON.stringify({ code: r.j.device_code, nonce, key: await crypto.subtle.exportKey('jwk', k.privateKey) })); await ctx.repo.setSetting(uid, pend(id), { box, until: Date.now() + (Number(r.j.expires_in) || 600) * 1000 }); return { url, code: line(r.j.user_code, 20) };
}
/* step two: did they allow it? */
export async function forumCheck(ctx, uid, id) {
  const { repo } = ctx, f = FORUMS[id]; if (!f) throw fail(404, 'not found'); const w = await repo.getSetting(uid, pend(id), null); if (!w) return { state: (await isConnected(repo, uid, 'forum-' + id)) ? 'on' : 'none' }; if (w.until < Date.now()) { await repo.delSetting(uid, pend(id)); return { state: 'late' }; }
  const s = JSON.parse(await unseal(ctx, uid, w.box)); const r = await call(ctx.cfg, `https://${f.host}/user-api-key/device/poll.json`, json({ device_code: s.code }));
  if (!r.j.payload) { if (/denied|expired/.test(r.j.status || '')) { await repo.delSetting(uid, pend(id)); return { state: /denied/.test(r.j.status) ? 'no' : 'late' }; } return { state: 'wait' }; }
  const key = await crypto.subtle.importKey('jwk', s.key, RSA, false, ['decrypt']); const p = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, key, un64(r.j.payload)))); await repo.delSetting(uid, pend(id)); if (p.nonce !== s.nonce || !p.key) throw fail(502, 'That answer was not for this request. Press Connect again.');
  const me = await call(ctx.cfg, `https://${f.host}/session/current.json`, { headers: { 'user-api-key': p.key } }); const who = line(me.j.current_user?.username, 60); await saveConn(ctx, uid, 'forum-' + id, { who, renews: true, secret: { key: p.key } }); return { state: 'on', who };
}
export async function forumBye(ctx, uid, id) { const c = await readConn(ctx, uid, 'forum-' + id); if (c) await call(ctx.cfg, `https://${FORUMS[id].host}/user-api-key/revoke.json`, json({}, { 'user-api-key': c.secret.key })).catch(() => {}); await ctx.repo.delSetting(uid, 'conn:forum-' + id); }
export const forumsOn = async (ctx, uid) => Object.fromEntries(await Promise.all(Object.keys(FORUMS).map(async (id) => { const c = await ctx.repo.getSetting(uid, 'conn:forum-' + id, null); return [id, { name: FORUMS[id].name, on: !!c?.box && !c.broken, who: c?.who || '', broken: c?.broken || '' }]; })));

/* one answer under one topic, from the person's own account */
export async function forumReply(ctx, uid, url, raw) {
  const id = forumOf(url), f = FORUMS[id], topic = f && topicOf(url); if (!topic) throw fail(400, 'That place has no door for this.'); const c = await readConn(ctx, uid, 'forum-' + id); if (!c || c.broken) throw fail(409, `Connect the ${f.name} first.`);
  const r = await call(ctx.cfg, `https://${f.host}/posts.json`, json({ topic_id: topic, raw }, { 'user-api-key': c.secret.key }));
  if (r.status === 403 && !r.j.errors?.length) { await ctx.repo.setSetting(uid, 'conn:forum-' + id, { ...(await ctx.repo.getSetting(uid, 'conn:forum-' + id, {})), broken: 'It does not let us in any more. Connect it again.' }); throw fail(409, `${f.name} does not let us in any more. Connect it again.`); }
  if (!r.ok) throw Object.assign(fail(r.status === 429 ? 429 : 422, why(r, f.name)), { later: r.status === 429 }); const p = r.j.post || r.j;
  return { url: p.post_number ? `https://${f.host}/t/${topic}/${p.post_number}` : url, n: p.post_number || 0, held: r.j.action === 'enqueued' };
}
/* did anyone write after us? Read without the key: topics are public */
export async function forumAfter(ctx, url, n) { const id = forumOf(url), t = id && topicOf(url); if (!t || !n) return false; const r = await call(ctx.cfg, `https://${FORUMS[id].host}/t/${t}.json`); return Number(r.j.highest_post_number) > n; }
