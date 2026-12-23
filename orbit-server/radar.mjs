// Pain-point radar: find problems people describe online that the owner can solve, then turn one into a blog post draft.
// Sources: Reddit, Hacker News, Stack Exchange, DEV, Bluesky, GitHub issues, Lobsters, and the wider web through Google search.
// Nothing is ever posted automatically. Sized for Cloudflare's free plan (about 50 outside requests per scan).
import crypto from 'node:crypto';
import { claudeJSON, geminiSearch } from './ai.mjs';

export const DEFAULT_RADAR = {
  subreddits: ['smallbusiness', 'Entrepreneur', 'SaaS', 'startups', 'ecommerce', 'shopify', 'Bookkeeping', 'sweatystartup', 'nocode', 'automation', 'IndianStartups', 'freelance'],
  queries: ['looking for a developer', 'how do I automate', 'is there a tool', 'need help building', 'anyone built', 'spreadsheet', 'WhatsApp', 'AI agent for', 'manually every', 'wasting hours'],
  hn_queries: ['Ask HN how do you', 'Ask HN tool for', 'looking for a developer'],
  stack_sites: ['softwarerecs', 'webapps', 'superuser'],
  dev_tags: ['discuss', 'help'],
  bluesky: true, github: true, lobsters: true,
  days: 7,
};

const UA = 'web:orbit-radar:1.0 (personal research tool)';

async function redditToken(cfg) {
  if (!cfg.redditId || !cfg.redditSecret) return null;
  if (cfg._reddit && cfg._reddit.exp > Date.now()) return cfg._reddit.token;
  const r = await fetch(`${cfg.redditAuthBase || 'https://www.reddit.com'}/api/v1/access_token`, {
    method: 'POST', body: 'grant_type=client_credentials',
    headers: { authorization: 'Basic ' + Buffer.from(cfg.redditId + ':' + cfg.redditSecret).toString('base64'), 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA },
  });
  if (!r.ok) throw new Error('Reddit login failed: ' + r.status);
  const j = await r.json(); cfg._reddit = { token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return j.access_token;
}

async function fromReddit(cfg, s) {
  const token = await redditToken(cfg);
  if (!token && cfg.redditSkipPublic) return { posts: [], errors: [] }; // servers without the app key get 403s; web search covers Reddit
  const base = token ? (cfg.redditApiBase || 'https://oauth.reddit.com') : (cfg.redditPublicBase || 'https://www.reddit.com');
  const posts = [], errors = [];
  for (const sub of s.subreddits.slice(0, 12)) {
    const q = s.queries.map((x) => `"${x}"`).join(' OR ');
    const url = `${base}/r/${encodeURIComponent(sub)}/search${token ? '' : '.json'}?q=${encodeURIComponent(q)}&restrict_sr=1&sort=new&t=${s.days <= 7 ? 'week' : 'month'}&limit=25&raw_json=1`;
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, ...(token ? { authorization: 'Bearer ' + token } : {}) }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { errors.push(`r/${sub}: ${r.status}${!token && r.status === 403 ? ' (add REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET)' : ''}`); continue; }
      const j = await r.json();
      for (const c of j.data?.children || []) {
        const d = c.data;
        posts.push({ source: 'reddit', where: 'r/' + sub, url: 'https://www.reddit.com' + d.permalink, title: d.title, text: String(d.selftext || '').slice(0, 1500), score: d.score, comments: d.num_comments, created: new Date(d.created_utc * 1000).toISOString() });
      }
    } catch (e) { errors.push(`r/${sub}: ${e.message}`); }
  }
  return { posts, errors };
}

/* Reddit, Indie Hackers, Quora and other forums through Google search. Only threads Google actually returned are kept. */
export const normUrl = (u) => { try { const x = new URL(u); return (x.hostname.replace(/^(www|old|np|m)\./, '') + x.pathname.replace(/\/+$/, '')).toLowerCase(); } catch { return ''; } };
/* Ask Gemini (with Google Search) for a JSON array of things that each have a url, and keep only the entries
   whose address Google actually returned. Model-made addresses are dropped, so every kept url is a real page. */
export async function groundedList(cfg, prompt, { max = 12 } = {}) {
  const { text, chunks } = await geminiSearch(cfg, prompt);
  const real = new Map();
  await Promise.all(chunks.slice(0, max).map(async (c) => {
    try { const r = await fetch(c.uri, { redirect: 'manual', signal: AbortSignal.timeout(10000) }); const loc = r.headers.get('location') || (r.ok ? c.uri : ''); if (loc && !/vertexaisearch|google\.com/.test(new URL(loc).hostname)) real.set(normUrl(loc), loc); } catch { /* skip */ }
  }));
  let arr = [], unreadable = false;
  try { arr = JSON.parse((text.match(/\[[\s\S]*\]/) || ['[]'])[0]); } catch { unreadable = true; }
  if (!Array.isArray(arr)) arr = [];
  const list = [];
  for (const p of arr) {
    const k = normUrl(String(p?.url || ''));
    const hit = k && (real.get(k) || [...real.entries()].find(([rk]) => rk.startsWith(k) || k.startsWith(rk))?.[1]);
    if (!hit || list.some((x) => x.url === hit)) continue;
    list.push({ ...p, url: hit });
  }
  return { list, found: arr.length, unreadable };
}
export async function fromWebSearch(cfg, s) {
  if (!cfg.geminiKey || cfg.webSearch === false) return { posts: [], errors: [] };
  const posts = [], errors = [];
  try {
    const subs = s.subreddits.slice(0, 8).map((x) => 'r/' + x).join(', ');
    const { list, found, unreadable } = await groundedList(cfg, `Use Google Search to find 10 to 15 recent posts (the last ${Math.max(7, s.days)} days if possible, otherwise the last few months) on Reddit (${subs}), Indie Hackers, Quora, Stack Overflow, X (Twitter), LinkedIn, Product Hunt discussions or similar forums where one person describes a real problem in their business or work that custom software, an integration, an automation or an AI agent could solve. Phrases that signal this: ${s.queries.slice(0, 8).map((x) => '"' + x + '"').join(', ')}. For each post give url (the exact thread address), title, where (for example r/smallbusiness) and text (2 to 4 sentences of what the person wrote, in their words where possible). Reply with only a JSON array.`);
    if (unreadable) errors.push('Web search: the answer could not be read');
    for (const p of list) posts.push({ source: 'web', where: String(p.where || new URL(p.url).hostname).slice(0, 60), url: p.url, title: String(p.title || '').slice(0, 200), text: String(p.text || '').slice(0, 1500), score: null, comments: null, created: '' });
    if (!posts.length) errors.push(`Web search: ${found ? 'none of the threads could be confirmed' : 'nothing found'}`);
  } catch (e) { errors.push('Web search: ' + e.message); }
  return { posts, errors };
}

/* Bluesky: public post search (people describing problems in their own words) */
export async function fromBluesky(cfg, s) {
  const posts = [], errors = [];
  if (s.bluesky === false) return { posts, errors };
  const since = new Date(Date.now() - s.days * 864e5).toISOString();
  for (const q of (s.queries || []).slice(0, 3)) {
    try {
      const r = await fetch(`${cfg.bskyBase || 'https://public.api.bsky.app'}/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(q)}&limit=25&sort=latest&since=${encodeURIComponent(since)}`, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) { errors.push(`Bluesky "${q}": ${r.status}`); if (r.status === 401 || r.status === 403) break; continue; }
      for (const p of (await r.json()).posts || []) {
        const rkey = String(p.uri || '').split('/').pop(); const handle = p.author?.handle; if (!rkey || !handle) continue;
        posts.push({ source: 'bluesky', where: 'Bluesky @' + handle, url: `https://bsky.app/profile/${handle}/post/${rkey}`, title: String(p.record?.text || '').split('\n')[0].slice(0, 140), text: String(p.record?.text || '').slice(0, 1200), score: p.likeCount, comments: p.replyCount, created: p.indexedAt });
      }
    } catch (e) { errors.push(`Bluesky "${q}": ${e.message}`); }
  }
  return { posts, errors };
}

/* GitHub issues: people asking for a tool, an integration or a fix */
export async function fromGitHub(cfg, s) {
  const posts = [], errors = [];
  if (s.github === false) return { posts, errors };
  const day = new Date(Date.now() - Math.max(s.days, 7) * 864e5).toISOString().slice(0, 10);
  for (const q of (s.queries || []).slice(0, 2)) {
    try {
      const r = await fetch(`${cfg.githubApiBase || 'https://api.github.com'}/search/issues?q=${encodeURIComponent(`"${q}" is:issue is:open created:>${day}`)}&sort=created&per_page=15`, { headers: { 'user-agent': 'orbit-radar', accept: 'application/vnd.github+json', ...(cfg.githubToken ? { authorization: 'Bearer ' + cfg.githubToken } : {}) }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) { errors.push(`GitHub "${q}": ${r.status}`); continue; }
      for (const it of (await r.json()).items || []) {
        const repo = String(it.repository_url || '').split('/').slice(-2).join('/');
        posts.push({ source: 'github', where: 'GitHub ' + repo, url: it.html_url, title: it.title, text: String(it.body || '').slice(0, 1200), score: it.reactions?.total_count, comments: it.comments, created: it.created_at });
      }
    } catch (e) { errors.push(`GitHub "${q}": ${e.message}`); }
  }
  return { posts, errors };
}

/* Lobsters: "ask" threads */
export async function fromLobsters(cfg, s) {
  const posts = [], errors = [];
  if (s.lobsters === false) return { posts, errors };
  try {
    const r = await fetch(`${cfg.lobstersBase || 'https://lobste.rs'}/t/ask.json`, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) errors.push('Lobsters: ' + r.status);
    else for (const it of (await r.json()).slice(0, 20)) {
      if (Date.parse(it.created_at) < Date.now() - Math.max(s.days, 14) * 864e5) continue;
      posts.push({ source: 'lobsters', where: 'Lobsters', url: it.comments_url || it.short_id_url, title: it.title, text: String(it.description_plain || it.description || '').replace(/<[^>]+>/g, ' ').slice(0, 1200), score: it.score, comments: it.comment_count, created: it.created_at });
    }
  } catch (e) { errors.push('Lobsters: ' + e.message); }
  return { posts, errors };
}

export async function fromHN(cfg, s) {
  const since = Math.floor(Date.now() / 1000) - s.days * 86400;
  const posts = [], errors = [];
  for (const q of s.hn_queries.slice(0, 6)) {
    try {
      const r = await fetch(`${cfg.hnBase || 'https://hn.algolia.com'}/api/v1/search_by_date?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=20&numericFilters=created_at_i>${since}`, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) { errors.push(`HN "${q}": ${r.status}`); continue; }
      for (const h of (await r.json()).hits || []) {
        posts.push({ source: 'hn', where: 'Hacker News', url: `https://news.ycombinator.com/item?id=${h.objectID}`, title: h.title, text: String(h.story_text || '').replace(/<[^>]+>/g, ' ').slice(0, 1500), score: h.points, comments: h.num_comments, created: h.created_at });
      }
    } catch (e) { errors.push(`HN "${q}": ${e.message}`); }
  }
  return { posts, errors };
}

/* Stack Exchange: Software Recommendations is people describing exactly the tool they wish existed. */
export async function fromStackExchange(cfg, s) {
  const since = Math.floor(Date.now() / 1000) - s.days * 86400;
  const posts = [], errors = [];
  for (const site of (s.stack_sites || []).slice(0, 4)) {
    const q = site === 'softwarerecs' ? '' : '&q=' + encodeURIComponent('automate');
    try {
      const r = await fetch(`${cfg.stackBase || 'https://api.stackexchange.com'}/2.3/search/advanced?order=desc&sort=creation&site=${encodeURIComponent(site)}&fromdate=${since}&pagesize=20&filter=withbody${q}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { errors.push(`Stack Exchange ${site}: ${r.status}`); continue; }
      for (const it of (await r.json()).items || []) {
        posts.push({ source: 'stackexchange', where: site + '.stackexchange', url: it.link, title: decodeEntities(it.title), text: String(it.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 1500), score: it.score, comments: it.answer_count, created: new Date(it.creation_date * 1000).toISOString() });
      }
    } catch (e) { errors.push(`Stack Exchange ${site}: ${e.message}`); }
  }
  return { posts, errors };
}

/* DEV Community: "discuss" and "help" posts, often about tooling pain. */
async function fromDev(cfg, s) {
  const posts = [], errors = [], since = Date.now() - s.days * 864e5;
  for (const tag of (s.dev_tags || []).slice(0, 3)) {
    try {
      const r = await fetch(`${cfg.devBase || 'https://dev.to'}/api/articles?tag=${encodeURIComponent(tag)}&per_page=25`, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { errors.push(`DEV #${tag}: ${r.status}`); continue; }
      for (const a of await r.json()) {
        if (Date.parse(a.published_at) < since) continue;
        posts.push({ source: 'dev', where: 'DEV #' + tag, url: a.url, title: a.title, text: String(a.description || '').slice(0, 800), score: a.public_reactions_count, comments: a.comments_count, created: a.published_at });
      }
    } catch (e) { errors.push(`DEV #${tag}: ${e.message}`); }
  }
  return { posts, errors };
}

const decodeEntities = (s = '') => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const ANALYSIS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['results'],
  properties: {
    results: {
      type: 'array', items: {
        type: 'object', additionalProperties: false,
        required: ['index', 'relevant', 'pain', 'who', 'severity', 'how_i_would_solve', 'blog_title', 'blog_outline', 'helpful_reply', 'tags'],
        properties: {
          index: { type: 'integer' }, relevant: { type: 'boolean' }, pain: { type: 'string' }, who: { type: 'string' }, severity: { type: 'integer', enum: [1, 2, 3] },
          how_i_would_solve: { type: 'string' }, blog_title: { type: 'string' }, blog_outline: { type: 'array', items: { type: 'string' } },
          helpful_reply: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
};

export async function scanRadar({ cfg, repo, uid, profile, settings }) {
  const s = { ...DEFAULT_RADAR, ...(settings || {}) };
  const results = await Promise.all([fromReddit(cfg, s), fromHN(cfg, s), fromStackExchange(cfg, s), fromDev(cfg, s), fromWebSearch(cfg, s), fromBluesky(cfg, s), fromGitHub(cfg, s), fromLobsters(cfg, s)]);
  const seen = new Set((await repo.list(uid)).map((i) => i.url).filter(Boolean));
  const all = results.flatMap((r) => r.posts);
  const bySource = {}; for (const p of all) bySource[p.source] = (bySource[p.source] || 0) + 1;
  // the most discussed first, but keep every source in the mix
  const fresh = all.filter((p, i, a) => p.url && !seen.has(p.url) && a.findIndex((x) => x.url === p.url) === i)
    .sort((a, b) => (b.comments ?? 40) - (a.comments ?? 40)); // web finds have no count; keep them in the mix
  const picked = []; const per = {};
  for (const p of fresh) { if (picked.length >= 60) break; if ((per[p.source] = (per[p.source] || 0) + 1) <= 25) picked.push(p); }
  const errors = results.flatMap((r) => r.errors);
  if (!picked.length) { await repo.setSetting(uid, 'radar_last', { at: new Date().toISOString(), checked: 0, added: 0, by_source: bySource, errors: errors.slice(0, 12) }); return { added: [], checked: 0, errors, bySource }; }

  // read in batches of 20, two at a time
  const batches = []; for (let i = 0; i < picked.length; i += 20) batches.push(picked.slice(i, i + 20));
  const analyse = (batch) => claudeJSON(cfg, { tier: 'fast',
    system: `You look for business problems that ${profile} could solve for a client: custom software, backends, integrations, automations, AI agents, internal tools.
For each post decide if it describes a real, specific pain (relevant) that this person could plausibly solve. Skip promotion, vague musings and jobs that need other skills.
For relevant posts: pain (one sentence, concrete), who has it, severity (3 = costing them money or hours every week), how_i_would_solve (a practical approach in 2-3 sentences, honest about effort), blog_title (a title the person with this pain would search for), blog_outline (5-7 section headings), helpful_reply (an answer to post in the thread that a tired beginner understands on first read, in the language they wrote in: first line = the answer itself, then 2-4 short steps, then one tiny example with their own case. Everyday words, explain any term in brackets. No sales pitch, no links, no made-up experience), tags.
Return one result per post, using its index. For irrelevant posts set relevant false and leave the other fields short.`,
    content: JSON.stringify(batch.map((p, i) => ({ index: i, where: p.where, title: p.title, text: p.text }))),
    schema: ANALYSIS_SCHEMA, effort: 'medium',
  }).then((out) => (out.results || []).map((r) => ({ ...r, post: batch[r.index] }))).catch((e) => { errors.push('Analysis: ' + e.message); return []; });
  const analysed = [];
  for (let i = 0; i < batches.length; i += 2) analysed.push(...(await Promise.all(batches.slice(i, i + 2).map(analyse))).flat());

  const added = [];
  for (const r of analysed) {
    const p = r.post; if (!p || !r.relevant) continue;
    const item = {
      id: 'r' + crypto.randomBytes(8).toString('hex'), url: p.url, text: p.title, title: r.blog_title || r.pain, kind: 'pain', source: p.source,
      summary: r.pain, next_action: 'Read the thread, post the helpful reply, then decide whether to write the post',
      actions: ['Read the thread and comments', 'Post a helpful reply (no pitch)', 'Draft the blog post', 'Publish and share it where the question was asked'],
      priority: r.severity === 3 ? 1 : 2, due: null, stage: null, status: 'inbox', tags: (r.tags || []).slice(0, 5).map((t) => String(t).toLowerCase()),
      by: 'radar', done_steps: [], created_at: new Date().toISOString(),
      enrich: { status: 'done', at: new Date().toISOString(), platform: p.source, author: p.where, caption: p.text, radar: { ...Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'post')), where: p.where, score: p.score, comments: p.comments, posted: p.created } },
    };
    await repo.insertServer(uid, item); added.push(item);
  }
  await repo.setSetting(uid, 'radar_last', { at: new Date().toISOString(), checked: picked.length, added: added.length, by_source: bySource, errors: errors.slice(0, 12) });
  return { added, checked: picked.length, errors, bySource };
}

const BLOG_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'description', 'slug', 'series', 'tags', 'body'],
  properties: { title: { type: 'string' }, description: { type: 'string' }, slug: { type: 'string' }, series: { type: 'string', enum: ['backend', 'ai', 'product'] }, tags: { type: 'array', items: { type: 'string' } }, body: { type: 'string' } },
};

/* Turn a saved item into a Markdown post in the portfolio's format. A radar find becomes "how to solve this";
   anything else (a reel, an article, an idea) becomes a practical write-up of the topic in the owner's voice. */
export async function draftBlog({ cfg, item, profile, portfolioUrl, instructions }) {
  const rad = item.enrich?.radar || {}; const en = item.enrich || {};
  const source = rad.pain
    ? { pain: rad.pain, who: rad.who, how_i_would_solve: rad.how_i_would_solve, blog_title: rad.blog_title, outline: rad.blog_outline, thread_title: item.text, thread_excerpt: String(en.caption || '').slice(0, 1200) }
    : { topic: item.title, summary: item.summary || en.summary, key_points: en.key_points, notes: String(item.text || '').slice(0, 1500), transcript: String(en.transcript || en.page_text || '').slice(0, 3000), tags: item.tags };
  const out = await claudeJSON(cfg, {
    system: `You write a practical blog post for ${profile}, in their voice: first person, plain English, short paragraphs, concrete steps, no hype, no clichés.
The reader has this problem (or wants to learn this topic) and searched for it. Teach them how to solve it: the approach, the steps, the tools, the trade-offs, a small code sample or config if it helps. 900-1400 words.
Never claim a client story, metric, employer or result that is not given to you, and never say you built something unless the input says so. You may say "this is how I would build it". Follow owner_instructions when given.
End with a short section offering help: they can get in touch through ${portfolioUrl}. Include a "## FAQ" with 2-3 "### question" entries.
body: Markdown without the title heading. description: under 155 characters. slug: lowercase-with-hyphens.`,
    content: JSON.stringify({ ...source, owner_instructions: instructions ? String(instructions).slice(0, 600) : undefined }),
    schema: BLOG_SCHEMA, effort: 'medium',
  });
  const slug = String(out.slug).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'draft';
  const fm = ['---', `title: ${out.title.replace(/\n/g, ' ')}`, `description: ${out.description.replace(/\n/g, ' ').slice(0, 160)}`, `date: ${new Date().toISOString().slice(0, 10)}`, `series: ${out.series}`, `tags: ${out.tags.slice(0, 6).join(', ')}`, 'draft: true', '---', ''].join('\n');
  return { slug, filename: `${slug}.md`, markdown: fm + '\n' + out.body.trim() + '\n' };
}
