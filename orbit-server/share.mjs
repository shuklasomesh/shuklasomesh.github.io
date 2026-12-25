// One article, taken to more places. The version on the person's own site stays the original: every copy carries a
// link back to it, so Google knows which one came first. Nothing is posted from here. DEV gets a draft, when connected.
//   Medium closed its API to new apps, so its own "Import a story" page is used: it copies the article and sets the link back.
import { claudeJSON, hasAI } from './ai.mjs';
import { keyFor } from './keys.mjs';
import { isConnected } from './connect.mjs';
import { publish, CAN_POST } from './social.mjs';
import { rooms, toRoom, wpDraft } from './more.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const PLACES = [
  ['medium', 'Medium', 'https://medium.com/p/import', 'Paste your article\'s address there. Medium copies it and points back to your site by itself.'],
  ['dev', 'DEV', 'https://dev.to/new', 'Paste it in the editor. The link back to your site is already in it.'],
  ['wordpress', 'WordPress', '', 'It arrives on your site as a draft. You read it there and press Publish.'],
  ['hashnode', 'Hashnode', 'https://hashnode.com/', 'Paste it in a new draft, then in its settings put your address under "Original URL".'],
  ['linkedin', 'LinkedIn', 'https://www.linkedin.com/feed/?shareActive=true', 'A short post. Put the link in the first comment if you want more people to see it.'],
  ['x', 'X', 'https://x.com/intent/post', 'One post with the link.'],
  ['threads', 'Threads', 'https://www.threads.com/intent/post', 'One post with the link.'],
  ['bluesky', 'Bluesky', 'https://bsky.app/intent/compose', 'One post with the link.'],
  ['mastodon', 'Mastodon', 'https://mastodon.social/share', 'One post with the link.'],
  ['facebook', 'Facebook', 'https://www.facebook.com/sharer/sharer.php', 'The link with a few words from you. Good for groups you are part of.'],
  ['whatsapp', 'WhatsApp', 'https://wa.me/', 'To people or groups who would want to read it.'],
  ['telegram', 'Telegram', 'https://t.me/share/url', 'To your channel, or a group you are part of.'],
  ['discord', 'Discord', 'https://discord.com/channels/@me', 'In your own server.'],
  ['reddit', 'Reddit', 'https://www.reddit.com/submit', 'Read the rules of the community first. Many do not allow your own links.'],
  ['hn', 'Hacker News', 'https://news.ycombinator.com/submitlink', 'Only when it teaches something new. The title as it is, no advert.'],
];
const POSTS = { type: 'object', additionalProperties: false, required: ['linkedin', 'x', 'threads'], properties: { linkedin: { type: 'string' }, x: { type: 'string' }, threads: { type: 'string' } } };
const split = (md) => { const m = String(md || '').replace(/\r\n?/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/); const fm = {}; for (const l of (m?.[1] || '').split('\n')) { const k = l.match(/^([A-Za-z_]+):\s*(.*)$/); if (k) fm[k[1]] = k[2].trim().replace(/^["']|["']$/g, ''); } return { fm, body: (m ? m[2] : String(md || '')).trim() }; };
const tagsFor = (fm) => String(fm.tags || '').split(',').map((t) => t.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean).slice(0, 4);
const absolute = (body, url) => { const o = new URL(url).origin; return body.replace(/(\]\(|src="|href=")\/(?!\/)/g, `$1${o}/`); };

/* where the article lives: what the site published, or the address the person gave for their own blog */
const homeOf = (item) => { const u = item?.blog?.url; if (!u) throw fail(409, 'Publish it on your own site first, or paste the address where it is live. The other places point back to it.'); return u; };
async function itemOf(ctx, uid, id) { const i = await ctx.repo.get(uid, id); if (!i?.blog?.markdown) throw fail(404, 'There is no article here yet.'); return i; }

export async function sharePack(ctx, uid, id, { again } = {}) {
  const item = await itemOf(ctx, uid, id); const url = homeOf(item); const { fm, body } = split(item.blog.markdown); let posts = item.blog.posts;
  if ((!posts || again) && hasAI(ctx.cfg)) {
    posts = await claudeJSON(ctx.cfg, { tier: 'fast', effort: 'low', schema: POSTS,
      system: `You turn an article into three short posts for ${await ctx.profileFor(uid)}, in their voice. Each must be useful to someone who never opens the link: give the one most practical idea from the article, plainly.
linkedin: 80-140 words, first line is the problem in the reader's words, short lines, at most 3 hashtags at the end. x: under 230 characters. threads: under 420 characters, relaxed.
No links (they are added), no emojis at line starts, no "I'm excited", no "game changer", nothing the article does not say.`,
      content: JSON.stringify({ title: fm.title, description: fm.description, article: body.slice(0, 7000) }) });
    posts = { linkedin: String(posts.linkedin || '').trim().slice(0, 2500), x: line(posts.x, 240), threads: String(posts.threads || '').trim().slice(0, 440) };
    await patch(ctx, uid, id, { posts });
  }
  posts ||= { linkedin: `${fm.title}\n\n${fm.description || ''}`, x: line(fm.title, 230), threads: `${fm.title}\n\n${fm.description || ''}`.slice(0, 440) };
  const full = absolute(body, url); const head = `---\ntitle: ${fm.title}\npublished: false\ndescription: ${fm.description || ''}\ntags: ${tagsFor(fm).join(', ')}\ncanonical_url: ${url}\n---\n\n`;
  const text = { medium: url, dev: head + full, hashnode: `# ${fm.title}\n\n${full}\n\n*First published at [${new URL(url).hostname}](${url}).*`, linkedin: `${posts.linkedin}\n\n${url}`, x: `${posts.x} ${url}`, bluesky: `${posts.x} ${url}`.length <= 300 ? `${posts.x} ${url}` : `${posts.x.slice(0, 297 - url.length)}… ${url}`, threads: `${posts.threads}\n\n${url}`, hn: url }; const chat = `${posts.x}\n\n${url}`; Object.assign(text, { mastodon: chat, facebook: posts.threads, whatsapp: chat, telegram: chat, discord: chat, reddit: line(fm.title, 300), wordpress: full });
  const q = encodeURIComponent; const open = { linkedin: `&text=${q(text.linkedin)}`, x: `?text=${q(text.x)}`, threads: `?text=${q(text.threads)}`, bluesky: `?text=${q(text.bluesky)}`, hn: `?u=${q(url)}&t=${q(line(fm.title, 80))}`, mastodon: `?text=${q(text.mastodon)}`, facebook: `?u=${q(url)}`, whatsapp: `?text=${q(text.whatsapp)}`, telegram: `?url=${q(url)}&text=${q(posts.x)}`, reddit: `?url=${q(url)}&title=${q(line(fm.title, 300))}` };
  const direct = Object.fromEntries(await Promise.all(CAN_POST.map(async (k) => [k, await isConnected(ctx.repo, uid, k)])));
  const [at, wp] = await Promise.all([rooms(ctx, uid), isConnected(ctx.repo, uid, 'wordpress')]);
  return { url, dev_ready: !!(await keyFor(ctx, uid, 'dev')), wp_ready: wp, places: PLACES.map(([key, name, go, how]) => ({ key, name, how, go: go + (open[key] || ''), text: text[key], ...(key === 'discord' && at.discord.length ? { direct: true, rooms: at.discord, room: at.last } : key === 'telegram' && at.telegram !== null ? { direct: true, room: at.telegram } : {}), ...(key in direct ? { direct: direct[key] } : {}), done: item.blog.shared?.[key] || null })) };
}
async function patch(ctx, uid, id, x) { const cur = await itemOf(ctx, uid, id); const blog = { ...cur.blog, ...x }; await ctx.repo.patchServer(uid, id, { blog }); return blog; }

/* the person says "I posted it", with its address when they have it */
export async function markShared(ctx, uid, id, { place, url, undo }) {
  if (!PLACES.some(([k]) => k === place)) throw fail(400, 'unknown place'); const item = await itemOf(ctx, uid, id); const shared = { ...(item.blog.shared || {}) };
  if (undo) delete shared[place]; else shared[place] = { ...(shared[place] || {}), at: new Date().toISOString(), url: /^https?:\/\//.test(url || '') ? String(url).slice(0, 400) : shared[place]?.url || '', draft: false };
  return { blog: await patch(ctx, uid, id, { shared }) };
}
/* the person read it and pressed Post: it goes out through the platform's own door, once */
export async function postIt(ctx, uid, id, { place, text, room } = {}) {
  const item = await itemOf(ctx, uid, id); const url = homeOf(item); if (item.blog.shared?.[place] && !item.blog.shared[place].draft) throw fail(409, 'It is posted there already.'); if (ctx.repo.limited && (await ctx.repo.limited('post:' + uid, 10, 864e5))) throw fail(429, 'Ten posts today is enough.');
  const r = ['discord', 'telegram'].includes(place) ? await toRoom(ctx, uid, place, String(text || '').trim(), room) : await publish(ctx, uid, place, text, { url: place === 'linkedin' ? url : '', title: split(item.blog.markdown).fm.title }); return { ...(await markShared(ctx, uid, id, { place, url: r.url })), link: r.url };
}
/* a draft on DEV: the person reads it there and presses Publish */
export async function devDraft(ctx, uid, id) {
  const k = await keyFor(ctx, uid, 'dev'); if (!k) throw fail(409, 'Connect DEV first.'); const item = await itemOf(ctx, uid, id); const url = homeOf(item); const { fm, body } = split(item.blog.markdown); const was = item.blog.shared?.dev;
  const r = await (ctx.cfg.fetchImpl || fetch)(`${ctx.cfg.devBase || 'https://dev.to'}/api/articles${was?.id ? '/' + was.id : ''}`, { method: was?.id ? 'PUT' : 'POST', signal: AbortSignal.timeout(20000), headers: { 'api-key': k.token, 'content-type': 'application/json', accept: 'application/vnd.forem.api-v1+json', 'user-agent': 'orbit-writer' },
    body: JSON.stringify({ article: { title: line(fm.title, 120), body_markdown: absolute(body, url), ...(was?.id ? {} : { published: false }), canonical_url: url, description: line(fm.description, 150), tags: tagsFor(fm) } }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw fail(502, `DEV did not take it (${r.status}${j.error ? ': ' + line(j.error, 160) : ''}).`);
  const blog = await patch(ctx, uid, id, { shared: { ...(item.blog.shared || {}), dev: { id: j.id, at: new Date().toISOString(), url: 'https://dev.to/dashboard', draft: !was || was.draft !== false } } });
  return { blog, go: 'https://dev.to/dashboard' };
}
/* the same on their own WordPress. It can also be the first home of an article */
export async function wpPut(ctx, uid, id) {
  const item = await itemOf(ctx, uid, id); const url = item.blog.url || ''; const { fm, body } = split(item.blog.markdown); const was = item.blog.shared?.wordpress;
  const r = await wpDraft(ctx, uid, { title: line(fm.title, 200), description: line(fm.description, 300), body: url ? absolute(body, url) : body, url, was: was?.id }); const blog = await patch(ctx, uid, id, { shared: { ...(item.blog.shared || {}), wordpress: { id: r.id, at: new Date().toISOString(), url: r.go, draft: !was || was.draft !== false } } }); return { blog, go: r.go };
}
/* an article that lives somewhere this app did not publish it */
export async function setHome(ctx, uid, id, raw) {
  let u; try { u = new URL(/^https?:\/\//.test(raw) ? raw : 'https://' + raw); } catch { throw fail(400, 'That is not a web address.'); }
  if (!u.hostname.includes('.')) throw fail(400, 'That is not a web address.');
  return { blog: await patch(ctx, uid, id, { status: 'published', url: u.href, published_at: new Date().toISOString() }) };
}
