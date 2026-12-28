// Pain-point radar: find problems people describe online that the owner can solve, then turn one into a blog post draft.
// Two kinds of finds. "build": someone wants a thing made, so it is a possible client and speed matters.
// "question": someone is stuck, so the answer is a helpful reply, and an article they can read.
// Sources: places where work is offered (n8n, Make and Bubble job boards, Freelancer), Reddit, Hacker News, Stack Exchange,
// DEV, Bluesky, Threads, GitHub issues, Lobsters, and the wider web through Google search.
// Nothing is ever posted automatically. Sized for Cloudflare's free plan (about 50 outside requests per scan).
import crypto from 'node:crypto';
import { claudeJSON, geminiSearch } from './ai.mjs';

export const DEFAULT_RADAR = {
  subreddits: ['smallbusiness', 'Entrepreneur', 'SaaS', 'startups', 'ecommerce', 'shopify', 'Bookkeeping', 'sweatystartup', 'nocode', 'automation', 'IndianStartups', 'freelance'],
  queries: ['looking for a developer', 'how do I automate', 'is there a tool', 'need help building', 'anyone built', 'spreadsheet', 'WhatsApp', 'AI agent for', 'manually every', 'wasting hours'],
  hn_queries: ['Ask HN how do you', 'Ask HN tool for', 'looking for a developer'],
  stack_sites: ['softwarerecs', 'webapps', 'superuser'],
  dev_tags: ['discuss', 'help'],
  bluesky: true, github: true, lobsters: true, threads: true, boards: true, freelancer: true,
  client_queries: ['looking for a developer', 'need someone to build', 'hire a developer'],
  hire_subs: ['forhire', 'freelance_forhire', 'hiring'],
  days: 7,
};

/* forums that have a room for people who want something built. `hire`: posts there are requests, mixed with sellers' adverts */
export const BOARDS = [
  { name: 'n8n Jobs', url: 'https://community.n8n.io/c/jobs/13', hire: true, rule: 'Apply by direct message with one relevant sample of your work. New accounts have to read for a while first.' },
  { name: 'Make, Hire a Pro', url: 'https://community.make.com/c/hire-a-pro/50', hire: true, rule: 'Reply under the post. Many people do, so be early and specific.' },
  { name: 'Bubble Jobs', url: 'https://forum.bubble.io/c/jobs-freelance/13', hire: true, rule: 'Send a direct message to the person who posted.' },
  { name: 'n8n Help', url: 'https://community.n8n.io/c/help-me-build-my-workflow/36', hire: false, rule: 'Help first. Adverts are removed here.' },
];
const SKILLS = /\b(ai|agents?|automat\w*|n8n|zapier|make\.com|chat ?bots?|bots?|api|integrat\w*|scrap\w*|crm|whatsapp|saas|web ?apps?|dashboards?|full.?stack|spring|java|react|next\.?js|node|python|backend|webhooks?|razorpay|stripe)\b/i;
/* people who sell, not people who ask */
export const SELLS = /\[?\bfor hire\b|\b(hire me|available for|open to work|i (can|will) (help|build|create|automate)|my services|our (services|agency)|we (build|offer|help)|offering|portfolio of|seeking work|looking for (work|clients|projects|gigs)|application for|freelancer available|expert available)\b/i;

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
  const posts = [], errors = []; const subs = s.subreddits.slice(0, 12);
  const read = async (names, query, hire) => {
    const url = `${base}/r/${names.map(encodeURIComponent).join('+')}/search${token ? '' : '.json'}?q=${encodeURIComponent(query)}&restrict_sr=1&sort=new&t=${s.days <= 7 ? 'week' : 'month'}&limit=${names.length > 1 ? 60 : 25}&raw_json=1`;
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, ...(token ? { authorization: 'Bearer ' + token } : {}) }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) return errors.push(`r/${names[0]}: ${r.status}${!token && r.status === 403 ? ' (needs a Reddit key)' : ''}`);
      for (const c of (await r.json()).data?.children || []) {
        const d = c.data; posts.push({ source: 'reddit', where: 'r/' + (d.subreddit || names[0]), hire, url: 'https://www.reddit.com' + d.permalink, title: d.title, text: String(d.selftext || '').slice(0, 1500), score: d.score, comments: d.num_comments, created: new Date(d.created_utc * 1000).toISOString() });
      }
    } catch (e) { errors.push(`r/${names[0]}: ${e.message}`); }
  };
  if (token && s.hire_subs?.length) await read(s.hire_subs.slice(0, 5), 'title:hiring', true);
  if (s.only === 'clients') return { posts, errors };
  const q = s.queries.map((x) => `"${x}"`).join(' OR ');
  // with a login one request covers many places; without one, each place is asked on its own
  if (token) for (let i = 0; i < subs.length; i += 6) await read(subs.slice(i, i + 6), q); else for (const sub of subs) await read([sub], q);
  return { posts, errors };
}

/* job boards and help rooms on community forums: one feed each, the newest 25 with their full text */
const unCdata = (x) => String(x || '').replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '');
const tag = (x, t) => unCdata((x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1]).trim();
export async function fromBoards(cfg, s) {
  const posts = [], errors = []; if (s.boards === false) return { posts, errors };
  const since = Date.now() - Math.max(s.days, 14) * 864e5;
  await Promise.all((cfg.boards || BOARDS).filter((b) => b.hire || s.only !== 'clients').map(async (b) => {
    try {
      const r = await fetch(b.url + '.rss', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) }); if (!r.ok) return errors.push(`${b.name}: ${r.status}`);
      for (const x of (await r.text()).split('<item>').slice(1)) {
        const title = decodeEntities(tag(x, 'title')), created = Date.parse(tag(x, 'pubDate')); const url = tag(x, 'link');
        if (!/^https:/.test(url) || !(created > since) || /topicPinned>Yes/i.test(x) || (b.hire && SELLS.test(title))) continue;
        const raw = tag(x, 'description'); const n = Number((raw.match(/>\s*(\d+) posts? -/) || [])[1]);
        const text = decodeEntities(raw.replace(/<p><small>[\s\S]*$/, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
        posts.push({ source: 'boards', where: b.name, hire: b.hire, rule: b.rule, url, title, text: text.slice(0, 1800), score: null, comments: n ? n - 1 : null, created: new Date(created).toISOString() });
      }
    } catch (e) { errors.push(`${b.name}: ${e.message}`); }
  }));
  return { posts, errors };
}

/* Freelancer.com: open projects with their budget, from its public API. Bids are placed there, by the person. */
export async function fromFreelancer(cfg, s) {
  const posts = [], errors = []; if (s.freelancer === false) return { posts, errors };
  // three searches a round, so that in a day all kinds of work he has really done come by. Newest first: an early offer is read
  const LOOK = ['automation n8n', 'AI agent', 'WhatsApp API', 'Spring Boot', 'Razorpay Stripe payment integration', 'Next.js web app', 'booking platform', 'school management', 'API integration', 'RAG chatbot', 'PostgreSQL backend', 'website redesign']; const from = (Math.floor(Date.now() / 36e5) * 3) % LOOK.length;
  for (const q of [0, 1, 2].map((n) => LOOK[(from + n) % LOOK.length])) {
    try {
      const r = await fetch(`${cfg.freelancerBase || 'https://www.freelancer.com'}/api/projects/0.1/projects/active/?query=${encodeURIComponent(q)}&limit=20&sort_field=time_submitted&full_description=true`, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { errors.push('Freelancer: ' + r.status); break; }
      for (const p of (await r.json()).result?.projects || []) {
        if (!SKILLS.test(p.title) || !p.seo_url || p.deleted) continue; const b = p.budget || {}, c = p.currency?.code || '';
        posts.push({ source: 'freelancer', where: 'Freelancer', hire: true, rule: 'You bid on Freelancer itself, with your own account there.', url: `https://www.freelancer.com/projects/${p.seo_url}`, title: String(p.title).slice(0, 200), text: String(p.description || p.preview_description || '').slice(0, 1800),
          budget: b.minimum != null ? `${c} ${Math.round(b.minimum)}${b.maximum ? ' to ' + Math.round(b.maximum) : '+'}${p.type === 'hourly' ? ' an hour' : ''}` : '', score: null, comments: p.bid_stats?.bid_count ?? null, created: new Date((p.time_submitted || p.submitdate) * 1000).toISOString() });
      }
    } catch (e) { errors.push('Freelancer: ' + e.message); }
  }
  return { posts, errors };
}

/* Threads: Meta's own keyword search, with the person's own token */
export async function fromThreads(cfg, s) {
  const posts = [], errors = []; if (!cfg.threadsToken || s.threads === false) return { posts, errors };
  const since = Math.floor(Date.now() / 1000) - s.days * 86400;
  for (const q of [...(s.client_queries || []).slice(0, 2), ...(s.only === 'clients' ? [] : (s.queries || []).slice(1, 3))]) {
    try {
      const r = await fetch(`${cfg.threadsBase || 'https://graph.threads.com/v1.0'}/keyword_search?q=${encodeURIComponent(q)}&search_type=RECENT&since=${since}&limit=25&fields=id,text,permalink,timestamp,username`, { headers: { authorization: 'Bearer ' + cfg.threadsToken }, signal: AbortSignal.timeout(15000) });
      const j = await r.json().catch(() => ({})); if (!r.ok) { errors.push(`Threads: ${r.status} ${String(j.error?.message || '').slice(0, 90)}`); break; }
      for (const p of j.data || []) if (p.permalink && p.text) posts.push({ source: 'threads', where: 'Threads @' + (p.username || ''), url: p.permalink, title: String(p.text).split('\n')[0].slice(0, 140), text: String(p.text).slice(0, 1200), score: null, comments: null, created: p.timestamp });
    } catch (e) { errors.push('Threads: ' + e.message); }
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
    if (c.plain) { real.set(normUrl(c.uri), c.uri); return; } // a real address already, not Google's redirect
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
  const since = new Date(Date.now() - s.days * 864e5).toISOString(); let base = cfg.bskyBase || 'https://public.api.bsky.app', auth = {};
  if (cfg.bskyKey && !cfg.bsky) { const { bskySession } = await import('./keys.mjs'); const k = await bskySession(cfg, cfg.bskyKey).catch((e) => ({ error: 'Bluesky: ' + e.message })); if (k.error) return { posts, errors: [k.error] }; base = cfg.bskyLogin || 'https://bsky.social'; auth = { authorization: 'Bearer ' + k.token }; }
  for (const q of s.only === 'clients' ? (s.client_queries || []) : (s.queries || []).slice(0, 3)) {
    try {
      const path = `app.bsky.feed.searchPosts?q=${encodeURIComponent(q)}&limit=25&sort=latest&since=${encodeURIComponent(since)}`; let j;
      if (cfg.bsky) j = await cfg.bsky(path); else {
        const r = await fetch(`${base}/xrpc/${path}`, { headers: { 'user-agent': UA, accept: 'application/json', ...auth }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) { errors.push(`Bluesky "${q}": ${r.status}`); if (r.status === 401 || r.status === 403) break; continue; } j = await r.json();
      }
      for (const p of j.posts || []) {
        const rkey = String(p.uri || '').split('/').pop(); const handle = p.author?.handle; if (!rkey || !handle) continue;
        posts.push({ source: 'bluesky', where: 'Bluesky @' + handle, ref: { uri: p.uri, cid: p.cid, root: p.record?.reply?.root || null }, by: handle, url: `https://bsky.app/profile/${handle}/post/${rkey}`, title: String(p.record?.text || '').split('\n')[0].slice(0, 140), text: String(p.record?.text || '').slice(0, 1200), score: p.likeCount, comments: p.replyCount, created: p.indexedAt });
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
  // without a key every visitor of our host shares one small allowance, so ask one site a day instead of all
  const sites = (s.stack_sites || []).slice(0, 4); const today = cfg.stackKey || sites.length < 2 ? sites : [sites[Math.floor(Date.now() / 864e5) % sites.length]];
  for (const site of today) {
    const q = site === 'softwarerecs' ? '' : '&q=' + encodeURIComponent('automate');
    try {
      const r = await fetch(`${cfg.stackBase || 'https://api.stackexchange.com'}/2.3/search/advanced?order=desc&sort=creation&site=${encodeURIComponent(site)}&fromdate=${since}&pagesize=20&filter=withbody${q}${cfg.stackKey ? '&key=' + encodeURIComponent(cfg.stackKey) : ''}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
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

const decodeEntities = (s = '') => String(s).replace(/&#(x?)([0-9a-f]+);/gi, (m, h, n) => { const c = parseInt(n, h ? 16 : 10); return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ' '; }).replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const ANALYSIS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['results'],
  properties: {
    results: {
      type: 'array', items: {
        type: 'object', additionalProperties: false,
        required: ['index', 'relevant', 'pain', 'who', 'severity', 'how_i_would_solve', 'blog_title', 'blog_outline', 'helpful_reply', 'tags', 'ask', 'budget', 'deadline'],
        properties: {
          ask: { type: 'string', enum: ['build', 'question'] }, budget: { type: 'string' }, deadline: { type: 'string' },
          index: { type: 'integer' }, relevant: { type: 'boolean' }, pain: { type: 'string' }, who: { type: 'string' }, severity: { type: 'integer', enum: [1, 2, 3] },
          how_i_would_solve: { type: 'string' }, blog_title: { type: 'string' }, blog_outline: { type: 'array', items: { type: 'string' } },
          helpful_reply: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
};

const PLACES = [
  ['boards', 'Job rooms (n8n, Make, Bubble)', fromBoards], ['freelancer', 'Freelancer', fromFreelancer], ['threads', 'Threads', fromThreads, 'threads', 'threadsToken'], ['reddit', 'Reddit', fromReddit, 'reddit', 'redditId'],
  ['bluesky', 'Bluesky', fromBluesky, 'bluesky', 'bskyKey'], ['hn', 'Hacker News', fromHN], ['web', 'The wider web', fromWebSearch], ['github', 'GitHub', fromGitHub, 'github', 'githubToken'],
  ['stackexchange', 'Stack Exchange', fromStackExchange, 'stack', 'stackKey'], ['dev', 'DEV', fromDev], ['lobsters', 'Lobsters', fromLobsters],
];
const CLIENT_PLACES = ['boards', 'freelancer', 'threads', 'reddit', 'bluesky'];
const plainWhy = (e) => (/quota|exceeded|\b429\b/i.test(e) ? 'It has had enough questions for now' : /\b40[13]\b|key/i.test(e) ? 'It wants a login' : /timeout|abort/i.test(e) ? 'It took too long' : 'It did not answer');
const mark = (u) => { let a = 7, b = 11; for (const c of normUrl(u)) { a = (a * 31 + c.charCodeAt(0)) >>> 0; b = (b * 131 + c.charCodeAt(0)) >>> 0; } return a.toString(36) + b.toString(36); };

/* only: 'clients' reads just the places where work is offered, so it is cheap enough to run every few hours */
export async function scanRadar({ cfg, repo, uid, profile, settings, only, connect = '' }) {
  const s = { ...DEFAULT_RADAR, ...(settings || {}), only }; const where = PLACES.filter(([k]) => !only || CLIENT_PLACES.includes(k));
  const results = await Promise.all(where.map(([, , f]) => f(cfg, s).catch((e) => ({ posts: [], errors: [e.message] }))));
  const old = new Set(await repo.getSetting(uid, 'radar_seen', [])); // looked at before and turned down: no second look, no second cost
  const seen = new Set((await repo.list(uid)).map((i) => i.url && normUrl(i.url)).filter(Boolean));
  const all = results.flatMap((r) => r.posts);
  const bySource = {}; for (const p of all) bySource[p.source] = (bySource[p.source] || 0) + 1;
  const once = new Set(); const fresh = all.filter((p) => { const u = p.url && normUrl(p.url); if (!u || seen.has(u) || old.has(mark(p.url)) || once.has(u)) return false; once.add(u); return true; })
    // work on offer first, newest first, because the early answer wins; then the most discussed
    .sort((a, b) => !!b.hire - !!a.hire || (a.hire ? String(b.created).localeCompare(String(a.created)) : (b.comments ?? 40) - (a.comments ?? 40))); // web finds have no count; keep them in the mix
  const picked = []; const per = {}; const most = only ? 40 : 60;
  for (const p of fresh) { if (picked.length >= most) break; if ((per[p.source] = (per[p.source] || 0) + 1) <= 25) picked.push(p); }
  const errors = results.flatMap((r) => r.errors);
  const finish = async (added) => {
    const now = new Date().toISOString(); const last = await repo.getSetting(uid, 'radar_last', {}); const kept = {}; for (const i of added) kept[i.source] = (kept[i.source] || 0) + 1;
    const places = where.map(([key, name, , fix, has], n) => { const { posts, errors: e } = results[n]; const off = !!fix && key !== 'github' && !cfg[has] && !posts.length && !e.length; return { key, name, read: posts.length, kept: kept[key] || 0, state: off ? 'off' : posts.length ? 'ok' : e.length ? 'problem' : 'quiet', why: off ? 'Needs you to connect it' : !posts.length && e.length ? plainWhy(e[0]) : '', fix: fix && !cfg[has] ? fix : '', at: now }; });
    await repo.setSetting(uid, 'radar_last', { ...(only ? last : {}), ...(only ? { clients_at: now } : { at: now, checked: picked.length, added: added.length, by_source: bySource, errors: errors.slice(0, 12) }), places: [...places, ...(last.places || []).filter((x) => !places.some((y) => y.key === x.key))] });
    return { added, checked: picked.length, errors, bySource, places };
  };
  if (!picked.length) return finish([]);

  // read in batches of 20, two at a time
  const batches = []; for (let i = 0; i < picked.length; i += 20) batches.push(picked.slice(i, i + 20));
  const looked = [];
  const analyse = (batch) => claudeJSON(cfg, { tier: 'fast',
    system: `You look for business problems that ${profile} could solve for a client: custom software, backends, integrations, automations, AI agents, internal tools.
For each post decide if it describes a real, specific pain (relevant) that this person could plausibly solve. Skip promotion, people offering their own services, vague musings, full-time employee jobs, unpaid or "equity only" work, and jobs that need other skills.
ask: "build" when the writer wants to hire or pay someone to make something for them. "question" when they want to know how, or are only describing a problem. work_offered true means the post came from a place where people hire; it can still be an advert (then relevant is false).
For relevant posts: pain (one sentence, concrete: what they want or what hurts), who has it, severity (3 = costing them money or hours every week, or a clear paid request), how_i_would_solve (a practical approach in 2-3 sentences, honest about effort), budget and deadline (exactly as the post says, otherwise empty), blog_title (a title the person with this pain would search for), blog_outline (5-7 section headings), helpful_reply, tags.
helpful_reply for a "question": an answer to post in the thread that a tired beginner understands on first read, in the language they wrote in: first line = the answer itself, then 2-4 short steps, then one tiny example with their own case. Everyday words, explain any term in brackets. No sales pitch, no links, no made-up experience.
helpful_reply for a "build": a message to the person who posted. First line: the result they want, in their own terms. Then in 2-3 plain sentences how it would be built and what they would see working first. Then one question that proves the post was read. Calm and specific, 60-110 words. Never invent past clients, numbers or a price, no "Dear Sir", no links and no sign-off (those are added later).
Return one result per post, using its index. For irrelevant posts set relevant false and leave the other fields short.`,
    content: JSON.stringify(batch.map((p, i) => ({ index: i, where: p.where, title: p.title, text: p.text, ...(p.hire ? { work_offered: true, budget: p.budget || undefined } : {}) }))),
    schema: ANALYSIS_SCHEMA, effort: 'medium',
  }).then((out) => { looked.push(...batch); return (out.results || []).map((r) => ({ ...r, post: batch[r.index] })); }).catch((e) => { errors.push('Analysis: ' + e.message); return []; });
  const analysed = [];
  for (let i = 0; i < batches.length; i += 2) analysed.push(...(await Promise.all(batches.slice(i, i + 2).map(analyse))).flat());
  if (!looked.length && !analysed.length) throw Object.assign(new Error(errors.at(-1) || 'The AI could not read the posts'), { status: 502 });

  const added = [];
  for (const { post: p, index: _, ...r } of analysed) {
    if (!p || !r.relevant) continue;
    const build = (r.ask || (p.hire ? 'build' : 'question')) === 'build';
    const reply = build && connect && p.source !== 'freelancer' ? `${String(r.helpful_reply || '').trim()}\n\nI build this kind of thing. For more, you can connect with me directly at ${connect.replace(/^https?:\/\//, '')}` : r.helpful_reply;
    const item = {
      id: 'r' + crypto.randomBytes(8).toString('hex'), url: p.url, text: p.title, title: build ? p.title : r.blog_title || r.pain, kind: 'pain', source: p.source,
      summary: r.pain, next_action: build ? 'Answer today: the first good reply usually wins' : 'Post the helpful reply, then write the article that answers it in full',
      actions: build ? ['Read the whole post', 'Send your answer', 'Follow up after two days'] : ['Read the thread and comments', 'Post a helpful reply (no pitch)', 'Write the article', 'Publish it and send them the link'],
      priority: build || r.severity === 3 ? 1 : 2, due: null, stage: null, status: 'inbox', tags: [...(build ? ['client'] : []), ...(r.tags || []).map((t) => String(t).toLowerCase())].slice(0, 5),
      by: 'radar', done_steps: [], created_at: new Date().toISOString(),
      enrich: { status: 'done', at: new Date().toISOString(), platform: p.source, author: p.where, caption: p.text, radar: { ...r, ask: build ? 'build' : 'question', helpful_reply: reply, budget: String(p.budget || r.budget || '').slice(0, 80), deadline: String(r.deadline || '').slice(0, 80), rule: p.rule || '', where: p.where, score: p.score, comments: p.comments, posted: p.created } },
    };
    await repo.insertServer(uid, item); added.push(item);
  }
  await repo.setSetting(uid, 'radar_seen', [...old, ...looked.map((p) => mark(p.url))].slice(-1500));
  return finish(added);
}

/* one door for every caller: the button, the clock and Chief all scan the same way */
export async function runRadar(ctx, uid, { only } = {}) {
  const { repo } = ctx; const { radarFor, doorsFor } = await import('./studio.mjs'); const { withKeys } = await import('./keys.mjs');
  const rf = await radarFor(repo, uid); const page = (await doorsFor(ctx, uid)).find((d) => d.id === 'page');
  const r = await scanRadar({ cfg: await withKeys(ctx, uid), repo, uid, profile: rf.profile || (await ctx.profileFor(uid)), settings: rf.settings, only, connect: page?.url || '' });
  return { ...r, clients: r.added.filter((i) => i.enrich.radar.ask === 'build') };
}

const BLOG_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'description', 'slug', 'series', 'tags', 'home', 'body'],
  properties: { home: { type: 'string', enum: ['product', 'personal'] }, title: { type: 'string' }, description: { type: 'string' }, slug: { type: 'string' }, series: { type: 'string', enum: ['backend', 'ai', 'product'] }, tags: { type: 'array', items: { type: 'string' } }, body: { type: 'string' } },
};

/* Turn a saved item into a Markdown post in the portfolio's format. A radar find becomes "how to solve this";
   anything else (a reel, an article, an idea) becomes a practical write-up of the topic in the owner's voice. */
export async function draftBlog({ cfg, item, profile, portfolioUrl, connect, choose, instructions, product, own, repair }) {
  const rad = item.enrich?.radar || {}; const en = item.enrich || {};
  const source = rad.pain
    ? { pain: rad.pain, who: rad.who, how_i_would_solve: rad.how_i_would_solve, blog_title: rad.blog_title, outline: rad.blog_outline, thread_title: item.text, thread_excerpt: String(en.caption || '').slice(0, 1200) }
    : { topic: item.title, summary: item.summary || en.summary, key_points: en.key_points, notes: String(item.text || '').slice(0, 1500), transcript: String(en.transcript || en.page_text || '').slice(0, 3000), tags: item.tags?.filter((t) => t !== 'post') };
  const out = await claudeJSON(cfg, {
    system: `You write a practical blog post for ${profile}, in their voice: first person, plain English, short paragraphs, concrete steps, no hype, no clichés.
The reader has this problem (or wants to learn this topic) and searched for it. Teach them how to solve it: the approach, the steps, the tools, the trade-offs, a small code sample or config if it helps. 900-1400 words.
Never claim a client story, metric, employer or result that is not given to you, and never say you built something unless the input says so. You may say "this is how I would build it". Follow owner_instructions when given.
${rad.pain ? `Someone asked this in public, and the article will be sent to them to read. Treat their exact case as the worked example from start to finish, so they feel it was written for them, but never name them, quote them or link to their post. It must be complete on its own: they should be able to finish the job without contacting anyone. Then a short "What else you can do" section: 2-4 next steps that would help them, most useful first.
` : ''}home: "personal" when the article rests on this person's own judgement or craft as a builder (how I would design it, what I would choose, code), "product" when it helps someone get everyday work off their hands.
${own ? `The article is for the blog of aicoworkerr, which the writer makes. It must be worth reading for someone who never signs up: teach the whole job by hand first. Everything you may say about aicoworkerr stands in own_site; claim nothing else about it, and no price. Mention it once, in one or two sentences near the end, as the quicker way, with a link to ${own.page}. Do not cover ${own.not}: another article does. Where one of the articles listed in own_site really helps the reader, link to it once by its path. Titles of sections say what is in them. No limits section, no note about when or how this was written.
Search engines have to understand it at once. Title: 25 to 65 characters, with the words the reader typed near its beginning. description: 90 to 155 characters, those words again, and what the reader will be able to do. First paragraph: the whole answer in 25 to 90 words. Then at least three ## sections, each on one thing people ask next, and link to at least one listed /blog/ article where it helps. Use the reader's words naturally, never as a repeated phrase. Write for someone who runs a business or makes something, not for developers, unless the question itself is about code.${repair ? '\nearlier_draft is your own first version. Keep what is good in it and correct everything in must_fix.' : ''}
Three blocks may be used where they help, each at most twice: \`\`\`copy for a text the reader takes over, \`\`\`tick for steps to tick off (one per line, plain text), and tables.` : product ? `The article is for the website of ${product.name}: ${product.what} (${product.url}). It must be worth reading for someone who never buys. Name ${product.name} at most twice: where it really is one way to do a step, and in one short closing line that says the writer works on it and gives the address.` : `End with one short closing line: for more, the reader can connect with the writer directly at ${connect || portfolioUrl}.`} Include a "## FAQ" with 2-3 "### question" entries.
body: Markdown without the title heading. description: under 155 characters. slug: lowercase-with-hyphens.`,
    content: JSON.stringify({ ...source, own_site: own?.site, ...(repair ? { earlier_draft: repair.markdown, must_fix: repair.faults } : {}), owner_instructions: instructions ? String(instructions).slice(0, 600) : undefined }),
    schema: BLOG_SCHEMA, effort: 'medium',
  });
  if (!/\n/.test(String(out.body).trim()) && /\\n/.test(out.body)) out.body = out.body.replace(/\\n/g, '\n').replace(/\\"/g, '"'); // some models write line breaks as two characters: the whole article becomes one paragraph
  const slug = String(out.slug).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'draft';
  const fm = ['---', `title: ${out.title.replace(/\n/g, ' ')}`, `description: ${out.description.replace(/\n/g, ' ').slice(0, 160)}`, `date: ${new Date().toISOString().slice(0, 10)}`, `series: ${out.series}`, `tags: ${out.tags.slice(0, 6).join(', ')}`, ...(choose && out.home === 'personal' ? ['for: somesh'] : []), 'draft: true', '---', ''].join('\n');
  return { slug, filename: `${slug}.md`, markdown: fm + '\n' + out.body.trim() + '\n' };
}
