// Real numbers for creators, so nobody has to trust a follower count.
//   YouTube:   the channel's public feed carries views and likes for its latest videos, no key needed.
//              With YOUTUBE_API_KEY the official API adds comments.
//   Instagram: only through Meta's own Business Discovery API, with the owner's connected professional account.
//              Pages are not scraped: Meta's terms do not allow it, and it breaks without warning.
import { safeFetch } from './fetchers.mjs';
import { unseal } from './vault.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
export const GRAPH = 'https://graph.facebook.com/v27.0';
const DAY = 864e5;
export const median = (xs) => { const a = xs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
export const count = (s) => { const m = String(s || '').replace(/,/g, '').match(/([\d.]+)\s*([KMB]|lakh|crore)?/i); return m ? Math.round(parseFloat(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9, lakh: 1e5, crore: 1e7 }[(m[2] || '').toLowerCase()] || 1)) : null; };

/* Judge a creator by a normal post, not by the best one or by followers.
   posts: [{views, likes, comments, at}] newest first. */
export function judge({ followers, posts }, now = Date.now()) {
  // a post from today has not had its views yet
  const settled = posts.filter((p) => !p.at || now - Date.parse(p.at) > 2 * DAY); const use = settled.length >= 3 ? settled : posts;
  const views = median(use.map((p) => p.views)), likes = median(use.map((p) => p.likes)), comments = median(use.map((p) => p.comments));
  const acts = median(use.map((p) => (Number.isFinite(p.likes) || Number.isFinite(p.comments) ? (p.likes || 0) + (p.comments || 0) : NaN)));
  const base = views || followers || 0; const engaged = base && acts != null ? acts / base : null;
  const steady = views ? use.filter((p) => p.views >= views / 2).length / use.length : null;
  const dates = posts.map((p) => Date.parse(p.at)).filter(Number.isFinite); const last = dates.length ? Math.max(...dates) : null;
  const month = dates.filter((d) => now - d < 30 * DAY).length;
  const reach = views && followers ? views / followers : null;
  const part = (x, full, w) => (x == null ? w * 0.4 : Math.min(1, x / full) * w); // an unknown counts as below average, not as zero
  const score = Math.round(part(reach, 0.3, 35) + part(engaged, views ? 0.05 : 0.04, 30) + part(steady, 0.9, 20) + (last == null ? 6 : now - last < 14 * DAY ? 15 : now - last < 45 * DAY ? 7 : 0));
  const flags = [];
  if (posts.length < 5) flags.push('few posts to judge by');
  if (reach != null && reach < 0.01) flags.push('views are tiny next to the followers');
  if (steady != null && steady < 0.5) flags.push('a few hits, most posts far below');
  if (last != null && now - last > 45 * DAY) flags.push('has gone quiet');
  if (engaged != null && views && engaged > 0.25) flags.push('unusually high likes, check they are real');
  return { views, likes, comments, engaged, steady, per_month: month, last: last ? new Date(last).toISOString().slice(0, 10) : null, score, flags, posts: use.length };
}

const handleOf = (s) => {
  const t = String(s || '').trim(); let m = t.match(/(UC[\w-]{22})/); if (m) return { id: m[1] };
  m = t.match(/youtube\.com\/(?:@|c\/|user\/)([^/?#\s]+)/i) || t.match(/^@?([\p{L}\p{N}._-]{2,60})$/u); return m ? { handle: decodeURIComponent(m[1]) } : null;
};
async function youtube(cfg, name) {
  const h = handleOf(name); if (!h) throw new Error('not a YouTube handle or channel link');
  const net = { fetchImpl: cfg.fetchImpl || fetch, allowPrivate: cfg.allowPrivateFetch, resolveHost: cfg.resolveHost }; const base = cfg.youtubeBase || 'https://www.youtube.com';
  let id = h.id, title = '', followers = null;
  const page = await safeFetch(h.id ? `${base}/channel/${h.id}` : `${base}/@${encodeURIComponent(h.handle)}`, { ...net, maxBytes: 4_000_000 });
  if (page.ok) {
    const t = page.text(); id ||= (t.match(/channel_id=(UC[\w-]{22})/) || t.match(/"externalId":"(UC[\w-]{22})/) || [])[1];
    title = (t.match(/<meta property="og:title" content="([^"]+)/) || [])[1] || ''; 
    // the page lists other channels too, each with its own count: take only the number that stands next to this channel's handle
    const own = String(h.handle || (t.match(/"canonicalBaseUrl":"\/@([^"\/]+)"/) || [])[1] || '').toLowerCase(); let mine = '';
    for (const m of t.matchAll(/@([\p{L}\p{N}._-]+)[^\p{L}\p{N}"]{1,12}([\d.,]+\s?(?:[KMB]|lakh|crore)?) subscribers/giu)) if (own && m[1].toLowerCase() === own) { mine = m[2]; break; }
    followers = count(mine) || null;
  }
  if (!id) throw new Error('no such channel');
  const feed = await safeFetch(`${base}/feeds/videos.xml?channel_id=${id}`, { ...net, accept: 'application/xml' }); if (!feed.ok) throw new Error('YouTube did not share this channel\'s videos');
  const posts = feed.text().split('<entry>').slice(1).map((e) => ({ id: (e.match(/<yt:videoId>([^<]+)/) || [])[1], title: (e.match(/<title>([^<]*)/) || [])[1] || '', at: (e.match(/<published>([^<]+)/) || [])[1], views: Number((e.match(/statistics views="(\d+)/) || [])[1] ?? NaN), likes: Number((e.match(/starRating count="(\d+)/) || [])[1] ?? NaN), comments: NaN }));
  if (cfg.youtubeKey && posts.length) {
    try {
      const r = await (cfg.fetchImpl || fetch)(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${posts.map((p) => p.id).join(',')}`, { headers: { 'x-goog-api-key': cfg.youtubeKey }, signal: AbortSignal.timeout(15000) });
      for (const v of (await r.json()).items || []) { const p = posts.find((x) => x.id === v.id); if (p) { p.views = Number(v.statistics.viewCount); p.likes = Number(v.statistics.likeCount ?? NaN); p.comments = Number(v.statistics.commentCount ?? NaN); } }
    } catch { /* the feed's numbers stand */ }
  }
  return { platform: 'youtube', name: title || h.handle || id, url: h.handle ? `https://www.youtube.com/@${h.handle}` : `https://www.youtube.com/channel/${id}`, followers, recent: posts.slice(0, 4).map((p) => p.title), ...judge({ followers, posts }) };
}

/* ---- Instagram, through the owner's own connected account ---- */
export async function saveInstagram(ctx, uid, { ig_id, token }) {
  const { seal } = await import('./vault.mjs'); ig_id = String(ig_id || '').trim(); token = String(token || '').trim();
  if (!/^\d{8,25}$/.test(ig_id)) throw fail(400, 'The Instagram account ID is a long number. Copy it again.');
  if (token.length < 40) throw fail(400, 'That access token looks too short. Copy it again.');
  const r = await (ctx.cfg.fetchImpl || fetch)(`${GRAPH}/${ig_id}?fields=username`, { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000) }); const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(400, 'Instagram said no: ' + (j.error?.message || r.status));
  await ctx.repo.setSetting(uid, 'ig', { ig_id, token: await seal(ctx, uid, token), username: j.username || '', at: new Date().toISOString() });
  return { username: j.username || '' };
}
async function instagram(ctx, uid, name) {
  const c = await ctx.repo.getSetting(uid, 'ig', null); if (!c) throw new Error('Instagram is not connected, so its numbers cannot be read');
  const user = (String(name).match(/instagram\.com\/([\w.]+)/) || String(name).match(/^@?([\w.]{1,30})$/) || [])[1]; if (!user) throw new Error('not an Instagram username');
  const f = `business_discovery.username(${user}){username,name,biography,followers_count,media_count,media.limit(24){like_count,comments_count,view_count,timestamp,caption}}`;
  const r = await (ctx.cfg.fetchImpl || fetch)(`${GRAPH}/${c.ig_id}?fields=${encodeURIComponent(f)}`, { headers: { authorization: 'Bearer ' + (await unseal(ctx, uid, c.token)) }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({})); const b = j.business_discovery;
  if (!r.ok || !b) throw new Error(j.error?.code === 190 ? 'the Instagram connection has expired, connect it again' : 'Instagram shares numbers only for business and creator accounts: ' + (j.error?.error_user_msg || j.error?.message || r.status));
  const posts = (b.media?.data || []).map((p) => ({ views: Number(p.view_count ?? NaN), likes: Number(p.like_count ?? NaN), comments: Number(p.comments_count ?? NaN), at: p.timestamp, title: String(p.caption || '').split('\n')[0].slice(0, 90) }));
  return { platform: 'instagram', name: b.name || b.username, url: `https://www.instagram.com/${b.username}/`, about: String(b.biography || '').slice(0, 200), followers: b.followers_count ?? null, recent: posts.slice(0, 4).map((p) => p.title), ...judge({ followers: b.followers_count, posts }) };
}
export async function creatorNumbers(ctx, uid, platform, names) {
  const list = [...new Set([].concat(names || []).map((x) => String(x).trim()).filter(Boolean))].slice(0, 8);
  return Promise.all(list.map(async (n) => { try { return await (platform === 'instagram' ? instagram(ctx, uid, n) : youtube(ctx.cfg, n)); } catch (e) { return { platform, name: n, error: e.message }; } }));
}
