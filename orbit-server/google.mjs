// Gmail through Google sign-in: "Connect Gmail" → choose your Google account → Allow → connected.
// Everybody is asked for one Gmail permission only: sending. Google lets an app offer that after a short check.
// Reading mail and writing drafts are "restricted" at Google: a yearly paid security check for the app. So only the
// owner is asked for those, until ORBIT_GOOGLE_READ=1 says Google has allowed them for all. Without them a draft opens
// as a filled-in Gmail window, and mail comes in by forwarding it (mail-in.mjs).
// An email goes out when its person presses Send, or by a Hands-free rule they switched on (free.mjs).
// Needs one Google OAuth client for the whole app, registered once by the owner; see docs/ORBIT.md.
import { emailItem } from './gmail.mjs';
import { triage } from '../site/static/orbit/triage.js';

const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly', DRAFT_SCOPE = 'https://www.googleapis.com/auth/gmail.compose';
const SEARCH_SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
export const mayRead = async (ctx, uid) => !!ctx.cfg.googleRead || String(uid) === String(await ctx.repo.firstUserId());
const holds = (g, scope) => !!g?.refresh_token && !g.broken && String(g.scope || '').split(/\s+/).includes(scope);
const QUERY = '(is:starred OR label:orbit) newer_than:30d';
const te = new TextEncoder();
const b64u = (bytes) => { let s = ''; for (const x of bytes) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromB64u = (s) => { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))); };
const fail = (status, message, more) => Object.assign(new Error(message), { status, ...more });

export const googleReady = (cfg) => !!(cfg.googleId && cfg.googleSecret);
/* The Google client: the server's secrets, or the one the owner saved in Orbit (Menu → Gmail). */
export async function clientOf(ctx, uid) {
  if (googleReady(ctx.cfg)) return { id: ctx.cfg.googleId, secret: ctx.cfg.googleSecret };
  const own = uid != null ? await ctx.repo.getSetting(uid, 'google_client', null) : null;
  if (own?.id && own?.secret) return own;
  const first = await ctx.repo.firstUserId(); // everyone else uses the owner's Google client
  const c = first != null ? await ctx.repo.getSetting(first, 'google_client', null) : null;
  return c?.id && c?.secret ? c : null;
}
export async function saveClient(ctx, uid, body = {}) {
  let id = String(body.client_id || '').trim(), secret = String(body.client_secret || '').trim();
  if (body.json) {
    let j; try { j = JSON.parse(String(body.json)); } catch { throw fail(400, 'That is not the JSON file Google gave you.'); }
    const w = j.web || j.installed || j; id = String(w.client_id || id).trim(); secret = String(w.client_secret || secret).trim();
  }
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) throw fail(400, 'The Client ID ends with .apps.googleusercontent.com. Copy it again.');
  if (!/^[\w-]{10,100}$/.test(secret)) throw fail(400, 'The client secret looks wrong. Copy it again.');
  await ctx.repo.setSetting(uid, 'google_client', { id, secret, at: new Date().toISOString() });
  return { ok: true };
}
const gfetch = (cfg) => cfg.googleFetch || fetch;
const redirectUri = (origin) => origin + '/api/google/callback';

/* Step 1: where the "Connect Gmail" button sends you. state = uid + expiry, signed with the server secret. */
export async function googleStart(ctx, uid, origin) {
  const c = await clientOf(ctx, uid);
  if (!c) throw fail(501, 'Gmail is not open yet.', { setup: true });
  const payload = b64u(te.encode(JSON.stringify({ uid, exp: Date.now() + 15 * 60_000 })));
  const state = payload + '.' + (await ctx.sign('google:' + payload));
  const q = new URLSearchParams({ client_id: c.id, redirect_uri: redirectUri(origin), response_type: 'code', scope: ['openid', 'email', SEND_SCOPE, ...((await mayRead(ctx, uid)) ? [READ_SCOPE, DRAFT_SCOPE, SEARCH_SCOPE] : [])].join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state });
  return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + q };
}

/* Step 2: the app brings back what Google answered, together with the person's own login (connect.mjs explains why). */
export async function googleFinish(ctx, uid, { code, state } = {}, origin) {
  const again = (why) => fail(400, `Gmail did not connect: ${why}. Press Connect again.`);
  const [payload, sig] = String(state || '').split('.');
  if (!payload || !sig || sig !== (await ctx.sign('google:' + payload))) throw again('that sign-in did not start here');
  const st = JSON.parse(fromB64u(payload));
  if (String(st.uid) !== String(uid)) throw fail(403, 'That sign-in was started from another account. Press Connect again.');
  if (!(st.exp > Date.now())) throw again('it took too long');
  const c = await clientOf(ctx, uid); if (!c) throw fail(501, 'Gmail is not set up yet.');
  const r = await gfetch(ctx.cfg)('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: String(code || ''), client_id: c.id, client_secret: c.secret, redirect_uri: redirectUri(origin), grant_type: 'authorization_code' }),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.refresh_token) { ctx.log?.('google token: ' + r.status + ' ' + (t.error || '')); throw again('Google said no'); }
  if (![SEND_SCOPE, READ_SCOPE].some((x) => String(t.scope || '').split(/\s+/).includes(x))) throw again('the Gmail box was not ticked on Google\'s page');
  let email = '';
  try { email = JSON.parse(fromB64u(String(t.id_token || '').split('.')[1])).email || ''; } catch { /* not needed */ }
  await ctx.repo.setSetting(uid, 'google', { refresh_token: t.refresh_token, email, scope: t.scope || '', at: new Date().toISOString() });
  await ctx.repo.setSetting(uid, 'google_access', { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 - 60_000 });
  return { ok: true, who: email };
}

export const holdsSearch = async (ctx, uid) => holds(await ctx.repo.getSetting(uid, 'google', null), SEARCH_SCOPE) && !!(await clientOf(ctx, uid));
export const googleToken = (ctx, uid) => accessToken(ctx, uid);
async function accessToken(ctx, uid) {
  const g = await ctx.repo.getSetting(uid, 'google', null);
  if (!g?.refresh_token) return null;
  const a = await ctx.repo.getSetting(uid, 'google_access', null);
  if (a?.token && a.exp > Date.now()) return a.token;
  const c = await clientOf(ctx, uid); if (!c) return null;
  const r = await gfetch(ctx.cfg)('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: g.refresh_token, grant_type: 'refresh_token' }),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (t.error === 'invalid_grant') await ctx.repo.setSetting(uid, 'google', { ...g, broken: 'Google access was removed or expired. Connect Gmail again.' });
    throw fail(502, 'Google refused the refresh (' + (t.error || r.status) + ')');
  }
  await ctx.repo.setSetting(uid, 'google_access', { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 - 60_000 });
  return t.access_token;
}
const gmailApi = async (ctx, uid, path, init = {}) => {
  const tok = await accessToken(ctx, uid); if (!tok) throw fail(409, 'Gmail is not connected');
  const r = await gfetch(ctx.cfg)('https://gmail.googleapis.com/gmail/v1/users/me/' + path, { ...init, headers: { authorization: 'Bearer ' + tok, ...(init.body ? { 'content-type': 'application/json' } : {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(502, 'Gmail said ' + r.status + (j.error?.message ? ': ' + j.error.message : ''));
  return j;
};

export async function googleStatus(ctx, uid) {
  const g = await ctx.repo.getSetting(uid, 'google', null);
  return { ready: !!(await clientOf(ctx, uid)), checked: !!ctx.cfg.googleChecked, asks: (await mayRead(ctx, uid)) ? 'read' : 'send', connected: !!g?.refresh_token && !g.broken, email: g?.email || '', problem: g?.broken || '', reads: holds(g, READ_SCOPE), drafts: holds(g, DRAFT_SCOPE), sends: holds(g, SEND_SCOPE), last_sync: await ctx.repo.getSetting(uid, 'google_sync', null) };
}
export async function googleDisconnect(ctx, uid) {
  const g = await ctx.repo.getSetting(uid, 'google', null);
  if (g?.refresh_token) { try { await gfetch(ctx.cfg)('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: g.refresh_token }) }); } catch { /* removed here anyway */ } }
  await ctx.repo.setSetting(uid, 'google', null); await ctx.repo.setSetting(uid, 'google_access', null);
  return { ok: true };
}
/* may their mail be read, and may drafts be put in it? Most people allow sending only */
export const googleReads = async (ctx, uid) => holds(await ctx.repo.getSetting(uid, 'google', null), READ_SCOPE) && !!(await clientOf(ctx, uid));
export const googleDrafts = async (ctx, uid) => holds(await ctx.repo.getSetting(uid, 'google', null), DRAFT_SCOPE) && !!(await clientOf(ctx, uid));
export async function googleConnected(ctx, uid) { const g = await ctx.repo.getSetting(uid, 'google', null); return !!g?.refresh_token && !g.broken && !!(await clientOf(ctx, uid)); }

/* The plain-text body of a Gmail message (walks multipart parts). */
function textOf(part) {
  if (!part) return '';
  if (part.mimeType === 'text/plain' && part.body?.data) return fromB64u(part.body.data);
  for (const p of part.parts || []) { const t = textOf(p); if (t) return t; }
  if (part.mimeType === 'text/html' && part.body?.data) return fromB64u(part.body.data).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  return '';
}

/* Pull new starred / "orbit" emails into Orbit. Up to 10 per run; each Gmail thread only once. */
export async function googleSync(ctx, uid, { enqueue } = {}) {
  if (!(await googleReads(ctx, uid))) return 0;
  const list = await gmailApi(ctx, uid, 'messages?' + new URLSearchParams({ q: QUERY, maxResults: '10' }));
  const done = new Set(await ctx.repo.getSetting(uid, 'google_seen_threads', []));
  let added = 0;
  for (const m of list.messages || []) {
    if (done.has(m.threadId)) continue;
    const full = await gmailApi(ctx, uid, `messages/${m.id}?format=full`);
    const h = Object.fromEntries((full.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
    const e = emailItem({ thread_id: m.threadId, subject: h.subject, from: h.from, date: h.date ? new Date(h.date).toISOString() : '', body: textOf(full.payload) || full.snippet || '', link: 'https://mail.google.com/mail/u/0/#all/' + m.threadId });
    const rules = triage(`${e.email.subject}\n${e.email.from}`)[0] || {};
    const item = { ...rules, ...e, id: crypto.randomUUID(), url: e.url, kind: rules.kind || 'task', status: 'inbox', done_steps: [], created_at: new Date().toISOString(), by: 'rules' };
    await ctx.repo.insertServer(uid, item);
    if (enqueue) await enqueue(uid, item.id);
    done.add(m.threadId); added++;
  }
  await ctx.repo.setSetting(uid, 'google_seen_threads', [...done].slice(-300));
  await ctx.repo.setSetting(uid, 'google_sync', new Date().toISOString());
  return added;
}

/* Find mail with Gmail's own search words. Reads only. */
export async function googleSearch(ctx, uid, q, n = 8) {
  const list = await gmailApi(ctx, uid, 'messages?' + new URLSearchParams({ q, maxResults: String(n) }));
  return Promise.all((list.messages || []).map(async (m) => { const f = await gmailApi(ctx, uid, `messages/${m.id}?format=full`); const h = Object.fromEntries((f.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value])); return { from: h.from || '', to: h.to || '', date: h.date || '', subject: h.subject || '', text: (textOf(f.payload) || f.snippet || '').trim().slice(0, 4000) }; }));
}

/* A plain-text email as Gmail's base64url "raw" message. */
const mimeWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + btoa(String.fromCharCode(...te.encode(s))) + '?=');
const oneLine = (s) => String(s || '').replace(/[\r\n]/g, ' ').trim();
function rawMessage({ to = '', subject = '', body = '', inReplyTo = '', file = null }) {
  const cut = 'aic' + crypto.randomUUID().replace(/-/g, ''), b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s).replace(/.{76}/g, '$&\r\n'); };
  const head = [to && `To: ${oneLine(to)}`, `Subject: ${mimeWord(oneLine(subject))}`, inReplyTo && `In-Reply-To: ${oneLine(inReplyTo)}`, inReplyTo && `References: ${oneLine(inReplyTo)}`, 'MIME-Version: 1.0', file && `Content-Type: multipart/mixed; boundary="${cut}"\r\n\r\n--${cut}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: 8bit'].filter(Boolean).join('\r\n');
  return b64u(te.encode(head + '\r\n\r\n' + String(body).replace(/\r?\n/g, '\r\n') + (file ? `\r\n--${cut}\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="${oneLine(file.name).replace(/[^\w.-]/g, '')}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(file.bytes)}\r\n--${cut}--\r\n` : '')));
}

/* A draft in the owner's Gmail. Never sent. */
export async function googleDraft(ctx, uid, { to = '', subject = '', body = '', threadId = '', inReplyTo = '' }) {
  const message = { raw: rawMessage({ to, subject, body, inReplyTo }), ...(threadId ? { threadId } : {}) };
  const d = await gmailApi(ctx, uid, 'drafts', { method: 'POST', body: JSON.stringify({ message }) });
  return { id: d.id, gmail: true };
}

/* Sending needs the gmail.send permission, which Gmail connections made before Outreach do not have. */
export async function canSend(ctx, uid) {
  return holds(await ctx.repo.getSetting(uid, 'google', null), SEND_SCOPE);
}
/* Sends one email that the owner approved. A reply goes into the same thread. */
export async function googleSend(ctx, uid, { to, subject, body, threadId = '', inReplyTo = '', file = null }) {
  if (!(await canSend(ctx, uid))) throw fail(409, 'Connect Gmail again to allow sending (More → Your accounts). Until then, use Save to drafts.');
  const m = await gmailApi(ctx, uid, 'messages/send', { method: 'POST', body: JSON.stringify({ raw: rawMessage({ to, subject, body, inReplyTo, file }), ...(threadId ? { threadId } : {}) }) });
  let messageId = '';
  if (await googleReads(ctx, uid)) try { const full = await gmailApi(ctx, uid, `messages/${m.id}?format=metadata&metadataHeaders=Message-ID`); messageId = (full.payload?.headers || []).find((h) => /^message-id$/i.test(h.name))?.value || ''; } catch { /* threading by threadId still works */ }
  return { id: m.id, threadId: m.threadId, messageId };
}
/* Did the person write to this address themselves, and has it answered since? Only then may a follow-up go out alone. */
export async function wroteTo(ctx, uid, to, since) {
  if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(to) || !(await googleReads(ctx, uid))) return null; const find = async (q) => (await gmailApi(ctx, uid, 'messages?' + new URLSearchParams({ q, maxResults: '3' }))).messages || [];
  const [mine, theirs] = await Promise.all([find(`in:sent to:${to}`), find(`from:${to} after:${Math.floor(Date.parse(since) / 1000)}`)]); if (!mine.length) return null;
  let messageId = ''; try { const m = await gmailApi(ctx, uid, `messages/${mine[0].id}?format=metadata&metadataHeaders=Message-ID`); messageId = (m.payload?.headers || []).find((h) => /^message-id$/i.test(h.name))?.value || ''; } catch { /* the thread is enough */ } return { answered: theirs.length > 0, threadId: mine[0].threadId, messageId };
}
/* The messages of one thread: who wrote each one, when, and a short snippet. */
export async function googleThread(ctx, uid, threadId) {
  const t = await gmailApi(ctx, uid, `threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=From&metadataHeaders=Message-ID`);
  const me = String((await ctx.repo.getSetting(uid, 'google', null))?.email || '').toLowerCase();
  return (t.messages || []).map((m) => {
    const h = Object.fromEntries((m.payload?.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
    const from = String(h.from || '');
    return { id: m.id, from, mine: !!me && from.toLowerCase().includes(me), at: new Date(Number(m.internalDate) || 0).toISOString(), snippet: String(m.snippet || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'), messageId: h['message-id'] || '' };
  });
}
