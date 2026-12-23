// Keys for other services (Meta, connected apps) are stored encrypted, with a key made from the server's own secret.
// They never go back to the browser and are never shown to the AI.
const te = new TextEncoder(), td = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8)); const un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function keyOf(ctx, uid) {
  const raw = await crypto.subtle.digest('SHA-256', te.encode(await ctx.sign('seal:v1:' + uid)));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function seal(ctx, uid, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(ctx, uid), te.encode(String(text))));
  return b64(iv) + '.' + b64(ct);
}
export async function unseal(ctx, uid, sealed) {
  const [iv, ct] = String(sealed || '').split('.'); if (!iv || !ct) return '';
  return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(iv) }, await keyOf(ctx, uid), un64(ct)));
}
