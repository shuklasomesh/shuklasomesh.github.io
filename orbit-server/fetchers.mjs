// Reading links: a guarded fetch (public internet only) and one reader per kind of site.
// No Node-only imports: this file runs on Node (orbit-server) and on Cloudflare Workers.

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
export const PREVIEW_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'; // what link previews send

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const isIp = (h) => IPV4.test(h) || h.includes(':');
export function isPrivateIp(ip) {
  if (ip.includes(':')) {
    const l = ip.toLowerCase();
    if (l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80')) return true;
    const m = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return m ? isPrivateIp(m[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/* fetch() for user-supplied links: http(s) only, public addresses only, every redirect re-checked, size capped.
   resolveHost (Node passes a DNS lookup) also checks what a name points to; Workers cannot reach private networks anyway.
   stream: true returns the response body unread (for passing a video straight on without holding it). */
export async function safeFetch(raw, { ua = BROWSER_UA, accept = 'text/html,*/*', maxBytes = 3_000_000, timeout = 15000, fetchImpl = fetch, allowPrivate = false, resolveHost = null, stream = false } = {}) {
  let url = new URL(raw);
  for (let hop = 0; hop < 5; hop++) {
    if (!/^https?:$/.test(url.protocol)) throw new Error('only http and https links');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!allowPrivate) {
      if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) throw new Error('internal address');
      const addrs = isIp(host) ? [host] : resolveHost ? await resolveHost(host) : [];
      if ((isIp(host) || resolveHost) && (!addrs.length || addrs.some(isPrivateIp))) throw new Error('internal address');
    }
    const r = await fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(timeout), headers: { 'user-agent': ua, accept, 'accept-language': 'en-IN,en;q=0.9' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), url); continue; }
    if (stream) {
      const len = Number(r.headers.get('content-length') || 0);
      if (len > maxBytes) { r.body?.cancel(); throw new Error('too large'); }
      return { status: r.status, ok: r.ok, headers: r.headers, url: url.href, body: r.body, size: len };
    }
    const reader = r.body?.getReader(); const chunks = []; let n = 0;
    if (reader) for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > maxBytes) { reader.cancel(); throw new Error('too large'); } chunks.push(value); }
    const buf = new Uint8Array(n); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
    return { status: r.status, ok: r.ok, headers: r.headers, url: url.href, buf, text: () => new TextDecoder().decode(buf) };
  }
  throw new Error('too many redirects');
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
export const decode = (s = '') => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
  if (e[0] === '#') { const c = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(c) ? String.fromCodePoint(c) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
const meta = (html, name) => decode(html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)`, 'i'))?.[1]
  ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, 'i'))?.[1] ?? '');
export const htmlToText = (html) => decode(html.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|li|div|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' '))
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

/* ---------------- one reader per site ---------------- */
export function platformOf(url) {
  let u; try { u = new URL(url); } catch { return null; }
  const h = u.hostname.replace(/^www\.|^m\./, '');
  if (h === 'mail.google.com') return 'gmail';
  if (h === 'instagram.com' && /^\/(reel|reels|p|tv)\/[\w-]+/.test(u.pathname)) return 'instagram';
  if (h === 'youtu.be' || (h.endsWith('youtube.com') && /^\/(watch|shorts|live|embed)/.test(u.pathname))) return 'youtube';
  if ((h === 'x.com' || h === 'twitter.com') && /\/status\/\d+/.test(u.pathname)) return 'x';
  if (h.endsWith('linkedin.com') && /^\/jobs\/view\/|currentJobId=/.test(u.pathname + u.search)) return 'linkedin-job';
  if (h.endsWith('linkedin.com') && /^\/(posts|feed\/update)\//.test(u.pathname)) return 'linkedin-post';
  return 'web';
}

const unescapeJs = (u) => u.replace(/\\+\//g, '/').replace(/\\+u0026/g, '&').replace(/&amp;/g, '&');
const stripTags = (h) => String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

const shortNumber = (s) => { const m = String(s).replace(/[,\s]/g, '').match(/^([\d.]+)([KMB]?)$/i); return m ? Math.round(parseFloat(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase()] || 1)) : undefined; };

/* Instagram often shows servers a login wall, and which page answers changes from day to day.
   So: the public page (caption, author, thumbnail), then the two embed pages (caption and the video file).
   blocked = nothing came back at all; no_video = caption only, so the reel cannot be transcribed. */
export async function readInstagram(url, opts = {}) {
  const code = new URL(url).pathname.match(/^\/(?:reel|reels|p|tv)\/([\w-]+)/)[1];
  const out = { platform: 'instagram', code, embed: `https://www.instagram.com/reel/${code}/embed/` };
  try {
    const html = (await safeFetch(`https://www.instagram.com/reel/${code}/`, { ...opts, ua: PREVIEW_UA })).text();
    out.thumb = meta(html, 'og:image');
    const desc = meta(html, 'og:description');
    // "848 likes, 64 comments - sayed.developer on March 22, 2026: "caption"."
    const m = desc.match(/^[\s\S]*? - ([\w.]+) on ([^:]+):\s*"([\s\S]*)"\.?\s*$/);
    const n = desc.match(/^([\d.,]+\s?[KMB]?) likes?, ([\d.,]+\s?[KMB]?) comments? - /i); if (n) { out.likes = shortNumber(n[1]); out.comments = shortNumber(n[2]); }
    if (m) { out.author = m[1]; out.posted = m[2]; out.caption = m[3].trim(); }
    else { out.caption = desc; out.author = (meta(html, 'og:title').match(/^(.*?) on Instagram/) || [])[1] || ''; }
  } catch { /* try the embed pages */ }
  // a full browser user agent gets the heavy app page without the video link; a short one gets the light embed page
  for (const path of ['embed/captioned/', 'embed/']) {
    if (out.video_url && out.caption && (out.views != null || path === 'embed/')) break;
    try {
      const em = (await safeFetch(`https://www.instagram.com/reel/${code}/${path}`, { ...opts, ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/131' })).text();
      const v = em.match(/video_url\\*"\s*:\s*\\*"(https:[^"]+?)\\*"/) || em.match(/video_versions\\*"\s*:\s*\[\s*\{[^\]]*?\\*"url\\*"\s*:\s*\\*"(https:[^"]+?)\\*"/);
      if (v && !out.video_url) out.video_url = unescapeJs(v[1]);
      // the numbers anyone sees on the public embed; an owner can hide them, and then they stay unknown
      const seen = (re) => { const x = em.match(re); return x ? Number(x[1]) : null; };
      out.views ??= seen(/video_(?:play|view)_count\\*"\s*:\s*(\d+)/) ?? undefined; out.likes ??= seen(/edge_(?:liked_by|media_preview_like)\\*"\s*:\s*\{\s*\\*"count\\*"\s*:\s*(\d+)/) ?? undefined; out.comments ??= seen(/edge_media_to_(?:parent_)?comment\\*"\s*:\s*\{\s*\\*"count\\*"\s*:\s*(\d+)/) ?? undefined;
      if (!out.caption) {
        const c = em.match(/<div class="Caption">([\s\S]*?)<div class="CaptionComments/) || em.match(/<div class="Caption">([\s\S]*?)<\/div>/);
        if (c) out.caption = stripTags(c[1]).replace(/^\S+\s*/, '').trim(); // the caption starts with the username
        const who = em.match(/class="UsernameText"[^>]*>([^<]+)</); if (who && !out.author) out.author = who[1].trim();
      }
      if (!out.thumb) { const t = em.match(/class="EmbeddedMediaImage"[^>]*src="([^"]+)"/); if (t) out.thumb = t[1].replace(/&amp;/g, '&'); }
    } catch { /* the next page */ }
  }
  out.title = out.caption ? out.caption.split('\n')[0].slice(0, 120) : 'Instagram reel';
  if (!out.caption && !out.video_url) out.blocked = true;
  else if (!out.video_url && !new URL(url).pathname.startsWith('/p/')) out.no_video = true; // photo posts have no video
  return out;
}

export function youtubeId(url) {
  const u = new URL(url);
  if (u.hostname === 'youtu.be') return u.pathname.slice(1).split('/')[0];
  return u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{6,})/) || [])[1];
}
export async function readYouTube(url, opts = {}) {
  const id = youtubeId(url);
  const out = { platform: 'youtube', code: id, embed: `https://www.youtube-nocookie.com/embed/${id}`, watch_url: `https://www.youtube.com/watch?v=${id}`, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  try {
    const r = await safeFetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(out.watch_url)}`, { ...opts, accept: 'application/json' });
    if (r.ok) { const j = JSON.parse(r.text()); out.title = j.title; out.author = j.author_name; }
  } catch { /* title stays empty */ }
  return out;
}

export async function readX(url, opts = {}) {
  const r = await safeFetch(`https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(url)}`, { ...opts, accept: 'application/json' });
  const j = JSON.parse(r.text());
  const text = htmlToText((j.html || '').replace(/<a [^>]*>(pic\.twitter\.com[^<]*)<\/a>/g, ''));
  return { platform: 'x', author: j.author_name, caption: text, title: text.split('\n')[0].slice(0, 120) };
}

export async function readLinkedInPost(url, opts = {}) {
  const html = (await safeFetch(url, { ...opts, ua: PREVIEW_UA })).text();
  const body = html.match(/attributed-text-segment-list__content[^>]*>([\s\S]*?)<\/p>/);
  const text = body ? htmlToText(body[1]) : meta(html, 'og:description');
  const author = (meta(html, 'og:title').match(/^(.*?) on LinkedIn/) || [])[1] || '';
  return { platform: 'linkedin', author, caption: text, page_text: text, title: text.split('\n')[0].slice(0, 120) };
}

export async function readLinkedInJob(url, opts = {}) {
  const u = new URL(url);
  const id = u.searchParams.get('currentJobId') || (u.pathname.match(/(\d{6,})\/?$/) || [])[1];
  if (!id) throw new Error('no job id in the link');
  const r = await safeFetch(`https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id}`, opts);
  if (r.status === 429) throw new Error('LinkedIn is limiting requests; paste the job text instead');
  if (!r.ok) throw new Error('LinkedIn returned ' + r.status + '; the job may be closed');
  const html = r.text();
  const pick = (re) => htmlToText((html.match(re) || [])[1] || '');
  return {
    platform: 'linkedin-job',
    title: pick(/<h2[^>]*top-card-layout__title[^>]*>([\s\S]*?)<\/h2>/),
    author: pick(/topcard__org-name-link[^>]*>([\s\S]*?)<\/a>/),
    location: pick(/topcard__flavor--bullet[^>]*>([\s\S]*?)<\/span>/),
    page_text: pick(/show-more-less-html__markup[^>]*>([\s\S]*?)<\/div>/).slice(0, 15000),
  };
}

export async function readWeb(url, opts = {}) {
  const r = await safeFetch(url, opts);
  if (!r.ok) throw new Error('the page returned ' + r.status);
  if (!(r.headers.get('content-type') || '').includes('html')) return { platform: 'web', title: url };
  const html = r.text();
  return {
    platform: 'web',
    title: meta(html, 'og:title') || decode((html.match(/<title[^>]*>([^<]{1,300})<\/title>/i) || [])[1] || ''),
    description: meta(html, 'og:description') || meta(html, 'description'),
    thumb: meta(html, 'og:image'),
    page_text: htmlToText(html.match(/<(main|article)[\s\S]*?<\/\1>/i)?.[0] || html).slice(0, 15000),
  };
}

export async function readLink(url, opts = {}) {
  switch (platformOf(url)) {
    case 'instagram': return readInstagram(url, opts);
    case 'youtube': return readYouTube(url, opts);
    case 'x': return readX(url, opts);
    case 'linkedin-post': return readLinkedInPost(url, opts);
    case 'linkedin-job': return readLinkedInJob(url, opts);
    case 'gmail': return { platform: 'gmail' }; // needs the owner's login; the email text came with the item
    default: return readWeb(url, opts);
  }
}
