// Views, likes and comments of any public post, from its link. Only a link a person gave is read, one page per
// count, the same page anyone sees without signing in. What the platform does not show stays empty, never guessed.
import { readInstagram, platformOf, safeFetch, youtubeId, PREVIEW_UA } from './fetchers.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
const DAY = 864e5, KEEP = 60;
const num = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const net = (cfg) => ({ fetchImpl: cfg.fetchImpl || fetch, allowPrivate: cfg.allowPrivateFetch, resolveHost: cfg.resolveHost });

async function youtube(cfg, url) {
  const id = youtubeId(url); if (!id) throw fail(400, 'That YouTube link has no video in it.');
  if (cfg.youtubeKey) {
    const r = await (cfg.fetchImpl || fetch)(`https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet&id=${id}`, { headers: { 'x-goog-api-key': cfg.youtubeKey }, signal: AbortSignal.timeout(15000) });
    const v = (await r.json().catch(() => ({}))).items?.[0]; if (v) return { views: num(v.statistics.viewCount), likes: num(v.statistics.likeCount), comments: num(v.statistics.commentCount), author: v.snippet?.channelTitle || '', title: v.snippet?.title || '' };
  }
  const r = await safeFetch(`${cfg.youtubeBase || 'https://www.youtube.com'}/watch?v=${id}&hl=en`, { ...net(cfg), maxBytes: 4_000_000 }); const t = r.ok ? r.text() : ''; const pick = (re) => num((t.match(re) || [])[1]);
  const un = (s) => { try { return JSON.parse(`"${s}"`); } catch { return ''; } };
  return { views: pick(/"viewCount":"(\d+)"/), likes: pick(/"likeCount":"?(\d+)/), comments: null, title: un((t.match(/"videoDetails":\{"videoId":"[^"]+","title":"((?:[^"\\]|\\.)*)"/) || [])[1] || ''), author: un((t.match(/"ownerChannelName":"((?:[^"\\]|\\.)*)"/) || [])[1] || '') };
}

/* a post on LinkedIn: likes and comments stand on its public page. Views are shown to its author only, so they stay empty */
async function linkedin(cfg, url) {
  const r = await safeFetch(url, { ...net(cfg), ua: PREVIEW_UA, maxBytes: 4_000_000 }), t = r.ok && !/\/(signup|login|authwall)/.test(r.url) ? r.text() : ''; const n = (k) => num(((t.match(new RegExp(`data-num-${k}="([\\d,.]+)"`)) || [])[1] || '').replace(/[,.]/g, ''));
  const meta = (k) => (t.match(new RegExp(`<meta property="og:${k}" content="([^"]*)"`)) || [])[1] || ''; if (!t) return null;
  return { views: null, likes: n('reactions'), comments: n('comments'), author: (meta('title').match(/ \| ([^|]{2,60}?)(?: \| [\d,]+ comments?)?$/) || meta('title').match(/^(.*?) on LinkedIn/) || [])[1] || '', title: meta('title').slice(0, 120) };
}
const isLinkedIn = (url, p) => p === 'linkedin-post' || /^https?:\/\/lnkd\.in\/p\//i.test(url);
export const countable = (url) => { try { const p = platformOf(url); return p === 'instagram' || p === 'youtube' || isLinkedIn(url, p); } catch { return false; } };

export async function readNumbers(cfg, url) {
  const p = platformOf(url); const at = new Date().toISOString();
  if (p === 'instagram') {
    const x = await readInstagram(url, net(cfg)); if (x.likes == null && x.views == null && x.comments == null) throw fail(502, x.blocked ? 'Instagram showed no page for this link. It may be private or deleted, or Instagram is not answering right now.' : 'Instagram showed the post but not its numbers. The owner may have hidden them.');
    return { platform: p, url, author: x.author || '', title: x.title || '', posted: x.posted || '', views: x.views ?? null, likes: x.likes ?? null, comments: x.comments ?? null, at };
  }
  if (p === 'youtube') { const x = await youtube(cfg, url); if (x.views == null && x.likes == null) throw fail(502, 'YouTube did not show the numbers for this video.'); return { platform: p, url, ...x, at }; }
  if (isLinkedIn(url, p)) { const x = await linkedin(cfg, url); if (!x || (x.likes == null && x.comments == null)) throw fail(502, x ? 'LinkedIn showed the post but no likes or comments yet.' : 'LinkedIn asks for a sign-in on this post, so its numbers cannot be seen from outside.'); return { platform: 'linkedin', url, ...x, at }; }
  throw fail(400, 'Counting works for Instagram posts and reels, YouTube videos and LinkedIn posts. Paste one of those links.');
}
/* several links at once, for comparing posts or adding up a campaign */
export async function readMany(cfg, urls) {
  const list = [...new Set([].concat(urls || []).map((u) => String(u).trim()).filter(Boolean))].slice(0, 10); if (!list.length) throw fail(400, 'Paste at least one link.');
  const rows = await Promise.all(list.map(async (u) => { try { return await readNumbers(cfg, /^https?:\/\//i.test(u) ? u : 'https://' + u); } catch (e) { return { url: u, error: e.status ? e.message : 'This link could not be read.' }; } }));
  const sum = (k) => { const v = rows.map((r) => r[k]).filter((n) => n != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  return { rows, total: { views: sum('views'), likes: sum('likes'), comments: sum('comments') }, counted: rows.filter((r) => !r.error).length };
}

/* on a saved post: keep each count, so growth can be seen */
export const addCount = (old, x) => {
  const row = { at: x.at, views: x.views, likes: x.likes, comments: x.comments }; const day = (s) => String(s).slice(0, 10);
  return { ...(old || {}), ...row, history: [...(old?.history || []).filter((h) => day(h.at) !== day(x.at)), row].slice(-KEEP) };
};
export async function countItem(ctx, uid, id, { follow } = {}) {
  const item = await ctx.repo.get(uid, id); if (!item?.url) throw fail(404, 'not found');
  const x = await readNumbers(ctx.cfg, item.url); const fresh = await ctx.repo.get(uid, id); const stats = addCount(fresh.stats, x);
  if (follow != null) stats.until = follow ? new Date(Date.now() + 30 * DAY).toISOString() : null;
  await ctx.repo.patchServer(uid, id, { stats }); return { stats };
}
/* the clock: every post a person saved is counted once a day for its first 30 days, and longer when they ask. One per tick.
   A post that shows nothing three times in a row is left alone. */
const mine = (i) => i.source !== 'radar' && i.kind !== 'pain' && i.kind !== 'outreach' && countable(i.url || '');
export async function numbersTick(ctx, uid, now) {
  const age = (s) => now - Date.parse(s || 0); const due = (await ctx.repo.list(uid)).filter((i) => {
    const s = i.stats; if (s?.until === null || s?.miss >= 3 || age(s?.tried || s?.at) < 22 * 3600e3) return false; if (s?.until) return Date.parse(s.until) > now; return mine(i) && (!s?.at || age(i.created_at) < 30 * DAY);
  }).sort((a, b) => Date.parse(a.stats?.tried || a.stats?.at || 0) - Date.parse(b.stats?.tried || b.stats?.at || 0))[0]; if (!due) return null;
  await ctx.repo.patchServer(uid, due.id, { stats: { ...(due.stats || {}), tried: now.toISOString() } }); // marked first, so a refusal waits a day too
  try { await countItem(ctx, uid, due.id); const x = await ctx.repo.get(uid, due.id); if (x?.stats?.miss) await ctx.repo.patchServer(uid, due.id, { stats: { ...x.stats, miss: 0 } }); return 'numbers:1'; } catch (e) { ctx.log?.('numbers: ' + e.message); await ctx.repo.patchServer(uid, due.id, { stats: { ...(due.stats || {}), tried: now.toISOString(), miss: (due.stats?.miss || 0) + 1 } }).catch(() => {}); return 'numbers:0'; }
}
