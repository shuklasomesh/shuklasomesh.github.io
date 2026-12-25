// Speaking on the person's own accounts, only through each platform's official door (connect.mjs holds the sign-ins).
//   LinkedIn: their own posts.  Threads: their own posts, and answers under them.
//   Mastodon: their own posts.
//   Bluesky:  posts, comments on other people's posts, and answers.  Instagram: answers under their own posts.
// Everything else (comments on other people's LinkedIn, Instagram or Threads posts, and all of Hacker News) has no
// official door for this, or is forbidden, so the person posts those by hand.
import { accountOf, bsky, bskyId, META } from './connect.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
const te = new TextEncoder(), DAY = 864e5;
export const LIMIT = { mastodon: 5000, bluesky: 300, threads: 500, linkedin: 3000, instagram: 1000 };
export const CAN_POST = ['linkedin', 'threads', 'bluesky', 'mastodon'];
export const long = (s) => { try { return [...new Intl.Segmenter().segment(s)].length; } catch { return [...s].length; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function ask(cfg, name, url, init = {}) {
  let r; try { r = await (cfg.connectFetch || fetch)(url, { ...init, signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json', ...init.headers } }); } catch { throw fail(502, `${name} did not answer. Look there before you try again, so nothing is posted twice.`); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw fail(502, `${name} said: ${String(j.error?.message || j.message || r.status).slice(0, 160)}`); return { j, headers: r.headers };
}
const need = async (ctx, uid, id, name) => { const a = await accountOf(ctx, uid, id); if (!a) throw fail(409, `Connect ${name} first.`); return a; };
const meta = (ctx, a, id, path, body) => ask(ctx.cfg, id === 'threads' ? 'Threads' : 'Instagram', `${META[id].base}/${META[id].v}/${path}`, { ...(body ? { method: 'POST', headers: { authorization: 'Bearer ' + a.token, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) } : { headers: { authorization: 'Bearer ' + a.token } }) }).then((x) => x.j);

/* addresses in a Bluesky post are only pressable when their place in the text is given, counted in bytes */
const facets = (text) => [...text.matchAll(/https?:\/\/[^\s<>()]+[^\s<>().,!?;:]/g)].map((m) => { const byteStart = te.encode(text.slice(0, m.index)).length; return { index: { byteStart, byteEnd: byteStart + te.encode(m[0]).length }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: m[0] }] }; });
async function skeet(ctx, uid, text, reply) {
  const f = facets(text); const r = await bsky(ctx, uid, 'com.atproto.repo.createRecord', { repo: await bskyId(ctx.repo, uid), collection: 'app.bsky.feed.post', record: { $type: 'app.bsky.feed.post', text, createdAt: new Date().toISOString(), ...(f.length ? { facets: f } : {}), ...(reply ? { reply } : {}) } });
  const [, , did, , key] = String(r.uri || '').split('/'); return { url: `https://bsky.app/profile/${did}/post/${key}`, ref: { uri: r.uri, cid: r.cid } };
}
async function thread(ctx, uid, text, replyTo) {
  const a = await need(ctx, uid, 'threads', 'Threads'); const box = await meta(ctx, a, 'threads', `${a.id}/threads`, { media_type: 'TEXT', text, ...(replyTo ? { reply_to_id: replyTo } : {}) });
  for (let n = 0; n < 6; n++) { await wait(ctx.cfg.socialWait ?? 3000); const s = await meta(ctx, a, 'threads', `${box.id}?fields=status`); if (s.status === 'FINISHED' || !s.status) break; if (s.status === 'ERROR' || s.status === 'EXPIRED') throw fail(502, 'Threads could not take this text.'); } // it wants a moment before it can go out
  const r = await meta(ctx, a, 'threads', `${a.id}/threads_publish`, { creation_id: box.id }); const link = await meta(ctx, a, 'threads', `${r.id}?fields=permalink`).catch(() => ({})); return { url: link.permalink || 'https://www.threads.com/' + a.who, ref: { id: r.id } };
}
const fits = (place, text) => { const t = String(text || '').trim(); if (!t) throw fail(400, 'There is no text to post.'); const n = long(t), max = LIMIT[place]; if (n > max) throw fail(400, `${n} characters. The most allowed there is ${max}.`); return t; };

/* a post of their own */
export async function publish(ctx, uid, place, raw, { url = '', title = '' } = {}) {
  if (!CAN_POST.includes(place)) throw fail(400, 'That place has no door for this.'); const text = fits(place, raw); if (place === 'bluesky') return skeet(ctx, uid, text); if (place === 'threads') return thread(ctx, uid, text); if (place === 'mastodon') return (await import('./more.mjs')).toot(ctx, uid, text);
  const a = await need(ctx, uid, 'linkedin', 'LinkedIn');
  const { j, headers } = await ask(ctx.cfg, 'LinkedIn', 'https://api.linkedin.com/v2/ugcPosts', { method: 'POST', headers: { authorization: 'Bearer ' + a.token, 'content-type': 'application/json', 'x-restli-protocol-version': '2.0.0' },
    body: JSON.stringify({ author: 'urn:li:person:' + a.id, lifecycleState: 'PUBLISHED', specificContent: { 'com.linkedin.ugc.ShareContent': { shareCommentary: { text }, shareMediaCategory: url ? 'ARTICLE' : 'NONE', ...(url ? { media: [{ status: 'READY', originalUrl: url, ...(title ? { title: { text: title.slice(0, 200) } } : {}) }] } : {}) } }, visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' } }) });
  const urn = headers.get('x-restli-id') || j.id || ''; return { url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : 'https://www.linkedin.com/in/me/recent-activity/all/', ref: { id: urn } };
}
/* a comment under a post, or an answer to a comment. ref says exactly which one. */
export async function answer(ctx, uid, place, ref, raw) {
  const text = fits(place, raw); if (place === 'bluesky') { if (!ref?.uri || !ref.cid) throw fail(400, 'That post cannot be found any more.'); const parent = { uri: ref.uri, cid: ref.cid }; return skeet(ctx, uid, text, { root: ref.root || parent, parent }); }
  if (!/^\d+$/.test(ref?.id || '')) throw fail(400, 'That comment cannot be found any more.'); if (place === 'threads') return thread(ctx, uid, text, ref.id);
  if (place === 'instagram') { const a = await need(ctx, uid, 'instagram', 'Instagram'); const r = await meta(ctx, a, 'instagram', `${ref.id}/replies`, { message: text }); return { url: ref.post || 'https://www.instagram.com/', ref: { id: r.id } }; }
  throw fail(400, 'That place has no door for this.');
}

/* new words from other people under the person's own posts: { key, place, by, text, about, url, at, ref } */
export async function heard(ctx, uid, place, since) {
  const out = []; const fresh = (t) => Date.parse(t) > since;
  if (place === 'bluesky') {
    const me = await bskyId(ctx.repo, uid); const d = await bsky(ctx, uid, 'app.bsky.notification.listNotifications?limit=40&reasons=reply');
    for (const n of d.notifications || []) if (n.reason === 'reply' && fresh(n.indexedAt) && n.author?.did !== me && String(n.reasonSubject || '').includes(me)) out.push({ key: n.uri, place, by: n.author.handle, text: String(n.record?.text || ''), about: '', subject: n.reasonSubject, url: `https://bsky.app/profile/${n.author.handle}/post/${n.uri.split('/').pop()}`, at: n.indexedAt, ref: { uri: n.uri, cid: n.cid, root: n.record?.reply?.root || null } });
    const subs = [...new Set(out.map((x) => x.subject))].slice(0, 20); if (subs.length) { const p = await bsky(ctx, uid, 'app.bsky.feed.getPosts?' + subs.map((u) => 'uris=' + encodeURIComponent(u)).join('&')).catch(() => ({})); for (const x of out) x.about = String((p.posts || []).find((y) => y.uri === x.subject)?.record?.text || ''); }
    return out;
  }
  const a = await accountOf(ctx, uid, place); if (!a) return out;
  if (place === 'threads') {
    const mine = await meta(ctx, a, place, 'me/threads?fields=id,text,permalink,timestamp&limit=6');
    for (const p of (mine.data || []).filter((x) => Date.now() - Date.parse(x.timestamp) < 21 * DAY)) { const r = await meta(ctx, a, place, `${p.id}/replies?fields=id,text,username,timestamp,permalink,is_reply_owned_by_me`); for (const c of r.data || []) if (fresh(c.timestamp) && !c.is_reply_owned_by_me && '@' + c.username !== a.who && c.text) out.push({ key: c.id, place, by: c.username, text: c.text, about: p.text || '', url: c.permalink || p.permalink, at: c.timestamp, ref: { id: c.id } }); }
  }
  if (place === 'instagram') {
    const mine = await meta(ctx, a, place, `${a.id}/media?fields=id,caption,permalink,timestamp,comments_count&limit=8`);
    for (const p of (mine.data || []).filter((x) => x.comments_count > 0 && Date.now() - Date.parse(x.timestamp) < 45 * DAY).slice(0, 6)) { const r = await meta(ctx, a, place, `${p.id}/comments?fields=id,text,username,timestamp&limit=25`); for (const c of r.data || []) if (fresh(c.timestamp) && c.username && '@' + c.username !== a.who && c.text) out.push({ key: c.id, place, by: c.username, text: c.text, about: p.caption || '', url: p.permalink, at: c.timestamp, ref: { id: c.id, post: p.permalink } }); }
  }
  return out;
}
