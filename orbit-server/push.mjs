// Web Push with no outside service: VAPID (RFC 8292) and aes128gcm payload encryption (RFC 8291),
// written on Web Crypto so the same code runs on Cloudflare Workers and on Node.
// Works for Orbit installed on an iPhone home screen (iOS 16.4+), Android, and desktop browsers.

const te = new TextEncoder();
export const b64u = (buf) => { let s = ''; for (const x of new Uint8Array(buf)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = (s) => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const concat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

/* Push services Orbit will talk to. Anything else is refused, so a subscription cannot point the server at other hosts. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/, /^push\.services\.mozilla\.com$/];
export function validSubscription(s) {
  try {
    const u = new URL(s?.endpoint);
    if (u.protocol !== 'https:' || !PUSH_HOSTS.some((r) => r.test(u.hostname))) return false;
    return unb64u(s.keys?.p256dh).length === 65 && unb64u(s.keys?.auth).length === 16;
  } catch { return false; }
}

/* One VAPID key pair per owner, made on first use and kept in settings. */
export async function vapidKeys(repo, uid) {
  let v = await repo.getSetting(uid, 'vapid', null);
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    v = { jwk: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)) };
    await repo.setSetting(uid, 'vapid', v);
  }
  return v;
}

async function vapidHeader(v, endpoint, subject) {
  const head = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(te.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 55 * 60, sub: subject })));
  const { key_ops, ext, ...jwk } = v.jwk;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(head + '.' + claims));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${v.pub}`;
}

/* RFC 8291: encrypt one message for one subscription (a single aes128gcm record). */
export async function encryptPayload(sub, text) {
  const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hmac(await hmac(auth, shared), concat(te.encode('WebPush: info\0'), ua, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, te.encode('Content-Encoding: aes128gcm\0\x01'))).slice(0, 16);
  const nonce = (await hmac(prk, te.encode('Content-Encoding: nonce\0\x01'))).slice(0, 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(te.encode(text), new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 0x10, 0]), new Uint8Array([65]), asPub, ct);
}

export async function saveSubscription(repo, uid, sub, label = '') {
  if (!validSubscription(sub)) return false;
  const subs = (await repo.getSetting(uid, 'push_subs', [])).filter((s) => s.endpoint !== sub.endpoint);
  subs.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, label: String(label).slice(0, 60), at: new Date().toISOString() });
  await repo.setSetting(uid, 'push_subs', subs.slice(-6));
  return true;
}

/* Send { title, body, url, tag } to every device the owner turned notifications on for. Returns how many took it. */
export async function sendPush({ repo, cfg }, uid, msg) {
  const subs = await repo.getSetting(uid, 'push_subs', []);
  if (!subs.length) return 0;
  const v = await vapidKeys(repo, uid);
  const text = JSON.stringify({ title: String(msg.title || 'Orbit').slice(0, 120), body: String(msg.body || '').slice(0, 600), url: msg.url || '/orbit/', tag: msg.tag || undefined, act: msg.act?.length ? msg.act.slice(0, 2) : undefined });
  const doFetch = cfg.pushFetch || fetch;
  let sent = 0; const dead = []; const log = [];
  for (const s of subs) {
    try {
      const r = await doFetch(s.endpoint, {
        method: 'POST',
        headers: { authorization: await vapidHeader(v, s.endpoint, cfg.portfolioUrl || 'https://aicoworkerr.si'), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: msg.urgent ? 'high' : 'normal' },
        body: await encryptPayload(s, text),
      });
      log.push({ host: new URL(s.endpoint).hostname, status: r.status, why: r.ok ? '' : (await r.text().catch(() => '')).slice(0, 160) });
      if (r.status === 404 || r.status === 410) dead.push(s.endpoint); else if (r.ok) sent++;
    } catch (e) { log.push({ host: new URL(s.endpoint).hostname, status: 0, why: String(e.message).slice(0, 160) }); }
  }
  if (dead.length) await repo.setSetting(uid, 'push_subs', subs.filter((s) => !dead.includes(s.endpoint)));
  await repo.setSetting(uid, 'push_log', { at: new Date().toISOString(), title: String(msg.title || '').slice(0, 80), results: log });
  return sent;
}
