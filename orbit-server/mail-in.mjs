// Mail in, without any permission: every person has a private address. Whatever they forward to it, from Gmail, Outlook
// or anything else, becomes a task. Cloudflare Email Routing hands the message to the Worker (one rule for the one
// address todo@<ORBIT_MAIL_DOMAIN>, with plus addressing on); the part after the + says whose it is.
// Until ORBIT_MAIL_DOMAIN is set nobody is shown an address.
import { emailItem } from './gmail.mjs';
import { triage } from '../site/static/orbit/triage.js';

const READ = 1024 * 1024, A_DAY = 60; // the words of a mail come before its attachments: the first megabyte is enough
const td = (cs, u8) => { try { return new TextDecoder(cs || 'utf-8').decode(u8); } catch { return new TextDecoder().decode(u8); } };
const bytes = (bin) => Uint8Array.from(bin, (c) => c.charCodeAt(0) & 255);
const bin = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return s; };
const unB64 = (s) => { const c = s.replace(/[^A-Za-z0-9+/]/g, ''); try { return bytes(atob(c.slice(0, c.length - (c.length % 4 === 1 ? 1 : 0)))); } catch { return new Uint8Array(); } };
const unQP = (s) => bytes(s.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));

/* a header as a person reads it: =?UTF-8?B?...?= and the plain kind */
const word = (s) => { const t = String(s || '').replace(/(\?=)\s+(=\?)/g, '$1$2').replace(/=\?([^?*]+)(?:\*[^?]*)?\?([BbQq])\?([^?]*)\?=/g, (_, cs, k, x) => bin(new TextEncoder().encode(td(cs, /b/i.test(k) ? unB64(x) : unQP(x.replace(/_/g, ' ')))))); return td('utf-8', bytes(t)).trim(); };
function split(raw) {
  const m = /\r?\n\r?\n/.exec(raw); const head = m ? raw.slice(0, m.index) : raw, body = m ? raw.slice(m.index + m[0].length) : ''; const h = {};
  for (const l of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim().toLowerCase()] ??= l.slice(i + 1).trim(); } return { h, body };
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (html) => html.replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|div|tr|h\d|li)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e) => (e[0] === '#' ? (() => { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1)); try { return String.fromCodePoint(n); } catch { return ' '; } })() : ENT[e.toLowerCase()] ?? all)).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n');
function words(raw, depth = 0) {
  const { h, body } = split(raw); const type = h['content-type'] || 'text/plain'; if (/^attachment/i.test(h['content-disposition'] || '')) return {};
  if (/^multipart\//i.test(type)) {
    const b = /boundary="?([^";]+)"?/i.exec(type)?.[1]?.trim(); if (!b || depth > 5) return {}; const out = {};
    for (const p of ('\n' + body).split('\n--' + b).slice(1, 30)) { if (p.startsWith('--')) break; const r = words(p.replace(/^[^\n]*\n/, ''), depth + 1); out.text ||= r.text; out.html ||= r.html; } return out;
  }
  if (/^message\/rfc822/i.test(type) && depth <= 5) return words(body, depth + 1); // forwarded as an attachment
  if (!/^text\/(plain|html)/i.test(type)) return {}; const enc = (h['content-transfer-encoding'] || '').toLowerCase(); const u8 = enc === 'base64' ? unB64(body) : enc === 'quoted-printable' ? unQP(body) : bytes(body);
  const s = td(/charset="?([\w-]+)/i.exec(type)?.[1], u8); return /html/i.test(type.slice(0, 10)) ? { html: s } : { text: s };
}
export function readMail(u8) {
  const raw = bin(u8); const { h } = split(raw); const w = words(raw); const text = (w.text?.trim() || plain(w.html || '')).replace(/\r/g, '').trim();
  const out = { from: word(h.from), subject: word(h.subject).replace(/^((fwd?|wg|tr)\s*:\s*)+/i, ''), date: h.date || '', id: h['message-id'] || '', body: text };
  // forwarded: the person who matters is the one who wrote it first, not the one who forwarded it
  const f = /(?:-{5,}\s*(?:Forwarded message|Original Message)\s*-{5,}|Begin forwarded message:|_{20,})\s*([\s\S]{0,1500})/i.exec(text); const who = f && /^[*\s>]*From:\s*\*?\s*(.+)$/im.exec(f[1])?.[1]; if (who) { out.by = out.from; out.from = who.replace(/[*]/g, '').replace(/<mailto:[^>]+>/gi, '').trim().slice(0, 200); } return out;
}

const fresh = () => { const A = 'abcdefghijkmnpqrstuvwxyz23456789'; return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => A[b % 32]).join(''); };
export async function mailAddress(ctx, uid, { rotate = false } = {}) {
  if (!ctx.cfg.mailDomain) return { address: '' }; let k = rotate ? null : await ctx.repo.getSetting(uid, 'mail_key', null); if (!k) { k = fresh(); await ctx.repo.setSetting(uid, 'mail_key', k); }
  return { address: `todo+${k}@${ctx.cfg.mailDomain}`, last: await ctx.repo.getSetting(uid, 'mail_last', null) };
}
async function firstPart(stream, max = READ) {
  const parts = []; let n = 0; const r = stream.getReader(); while (n < max) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; } r.cancel().catch(() => {});
  const all = new Uint8Array(Math.min(n, max)); let at = 0; for (const p of parts) { const q = p.subarray(0, all.length - at); all.set(q, at); at += q.length; } return all;
}
/* one message from Cloudflare. A wrong address is refused, so the sender learns it did not arrive. */
export async function mailIn(ctx, message, { enqueue } = {}) {
  const { repo, cfg } = ctx; const m = /^todo\+([a-z2-9]{16})@(.+)$/i.exec(String(message.to || '').trim()); const uid = cfg.mailDomain && m && m[2].toLowerCase() === cfg.mailDomain.toLowerCase() ? await repo.userByMailKey(m[1].toLowerCase()) : null;
  if (uid == null) { message.setReject('This address does not exist.'); return null; }
  if (await repo.limited?.('mail:' + uid, A_DAY, 864e5)) { message.setReject('Too many messages today. Try again tomorrow.'); return null; }
  const got = readMail(await firstPart(message.raw)); if (!got.body && !got.subject) return null;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(got.id || `${got.from}|${got.subject}|${got.body}`)); const thread_id = 'mail:' + Array.from(new Uint8Array(hash).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
  const old = (await repo.list(uid)).find((i) => i.email?.thread_id === thread_id); if (old) return old.id; const when = Date.parse(got.date);
  const e = emailItem({ thread_id, subject: got.subject, from: got.from, date: when ? new Date(when).toISOString() : '', body: got.body }); const rules = triage(`${e.email.subject}\n${e.email.from}`)[0] || {};
  const item = { ...rules, ...e, source: 'email', id: crypto.randomUUID(), kind: rules.kind || 'task', status: 'inbox', done_steps: [], created_at: new Date().toISOString(), by: 'rules' };
  await repo.insertServer(uid, item); await repo.setSetting(uid, 'mail_last', new Date().toISOString()); await enqueue?.(uid, item.id); return item.id;
}
export async function mailRoute(ctx, { p, M, uid }) {
  if (p !== '/api/mail/address' || !['GET', 'POST'].includes(M)) return null; if (M === 'POST' && (await ctx.repo.limited?.('mailkey:' + uid, 10, 3600e3))) return { status: 429, body: { error: 'Too many new addresses. Wait an hour.' } }; return { status: 200, body: await mailAddress(ctx, uid, { rotate: M === 'POST' }) };
}
