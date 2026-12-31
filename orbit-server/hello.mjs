// A link with somebody's name in it: somesh.aicoworkerr.si/hi/<code>. The page says hello by name and opens on the kind of work that person needs.
// The address holds a random code and nothing about the person. When the page has been open for a few seconds it says so once, and that goes into the person's history.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789', key = (c) => 'hello:' + c, line = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>"&]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const CODE = /^[a-hjkmnp-z2-9]{8}$/, HOST = 'somesh.aicoworkerr.si';
const code = () => { const out = []; while (out.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && out.length < 8) out.push(LETTERS[b % 31]); return out.join(''); };
const ROLE = { fde: 'fde', ai: 'ai', gtm: 'product', product: 'product', software: 'software' };

export async function makeHello(repo, uid, { name = '', company = '', role = '', person = '' }, now = new Date()) {
  const c = code(); await repo.setSetting(uid, key(c), { name: line(name, 40), company: line(company, 60), role: ROLE[role] || '', person: String(person).slice(0, 20), at: now.toISOString(), seen: 0 });
  if (!person) { const was = await repo.getSetting(uid, 'hello_made', []); await repo.setSetting(uid, 'hello_made', [{ code: c, name: line(name, 40), at: now.toISOString() }, ...was].slice(0, 60)); }
  return c;
}
/* the signature's plain address becomes the person's own link; nothing else in the mail changes */
export const withHello = (body, c) => { const at = body.lastIndexOf('\n' + HOST); if (at < 0) return body; const end = at + 1 + HOST.length; return /^(\s|$)/.test(body.slice(end)) ? body.slice(0, end) + '/hi/' + c + body.slice(end) : body; };

/* the page itself, with the name already in it */
export async function helloPage(repo, c, page) {
  const h = CODE.test(c) ? await repo.getSetting(await repo.firstUserId(), key(c), null) : null; if (!h) return null;
  const attr = (k, v) => (v ? ` data-${k}="${line(v, 60)}"` : ''); return page.replace(/<html\b/, (m) => m + attr('hello', h.name.split(' ')[0] || h.company) + attr('role', h.role) + attr('visit', c));
}
export async function helloRoute(ctx, { p, M, limit, notify, now = new Date() }) {
  const m = /^\/api\/hire\/hello\/([a-z0-9]{8})$/.exec(p); if (!m || M !== 'POST') return null; const no = { status: 204 };
  if (!CODE.test(m[1]) || (limit && (await limit('hello', 30, 60 * 60_000)))) return no;
  const { repo } = ctx, uid = await repo.firstUserId(), h = uid == null ? null : await repo.getSetting(uid, key(m[1]), null); if (!h) return no;
  if (h.last && now - new Date(h.last) < 30 * 60_000) return no; // the same visit
  h.seen = (h.seen || 0) + 1; h.last = now.toISOString(); await repo.setSetting(uid, key(m[1]), h);
  const who = [h.name, h.company].filter(Boolean).join(', ') || 'Somebody';
  if (h.person) { const { log } = await import('./mailroom.mjs'); const k = 'mr:' + h.person, x = await repo.getSetting(uid, k, null); if (x) { log(x, h.seen === 1 ? 'Opened your portfolio' : `Opened your portfolio again, visit ${h.seen}`, now); x.visits = h.seen; await repo.setSetting(uid, k, x); } }
  if (h.seen === 1 && notify) await Promise.resolve(notify(ctx, uid, { title: `${who} is looking at your portfolio`, body: 'From the link you sent them.', url: '/orbit/#chief' })).catch(() => {});
  return no;
}
/* for a link the owner sends by hand */
export async function helloOwn(ctx, { p, M, uid, json }) {
  if (p !== '/api/hello') return null; const { repo } = ctx; if (String(uid) !== String(await repo.firstUserId())) return { status: 403, body: { error: 'Only for the owner of this address.' } };
  if (M === 'POST') { const b = await json(); if (!line(b.name, 40)) return { status: 400, body: { error: 'Whose name?' } }; const c = await makeHello(repo, uid, { name: b.name, company: b.company, role: b.role }); return { status: 200, body: { url: `https://${HOST}/hi/${c}` } }; }
  const made = await repo.getSetting(uid, 'hello_made', []); return { status: 200, body: { links: await Promise.all(made.slice(0, 20).map(async (x) => ({ name: x.name, url: `https://${HOST}/hi/${x.code}`, seen: (await repo.getSetting(uid, key(x.code), {})).seen || 0 }))) } };
}
