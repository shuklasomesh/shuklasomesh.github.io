// What is new in AI, and what is open right now: the material for the post of the day.
// Only public feeds and lists made for reading by programs. Every item keeps its own address, so a post can always name its source.
import { decode, htmlToText, readWeb } from './fetchers.mjs';

const DAY = 864e5; const line = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const FEEDS = [
  ['OpenAI', 'https://openai.com/news/rss.xml'], ['Google DeepMind', 'https://deepmind.google/blog/rss.xml'], ['Google', 'https://blog.google/technology/ai/rss/'],
  ['Hugging Face', 'https://huggingface.co/blog/feed.xml'], ['GitHub', 'https://github.blog/ai-and-ml/feed/'], ['AWS', 'https://aws.amazon.com/blogs/machine-learning/feed/'],
  ['TechCrunch', 'https://techcrunch.com/category/artificial-intelligence/feed/'], ['Simon Willison', 'https://simonwillison.net/atom/entries/'],
];
const HN = 'https://hn.algolia.com/api/v1/search', DEVPOST = 'https://devpost.com/api/hackathons?status[]=open&challenge_type[]=online&themes[]=Machine%20Learning%2FAI';
const get = async (cfg, url) => { const r = await (cfg.fetchImpl || fetch)(url, { signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'aicoworkerr/1.0 (+https://aicoworkerr.si)', accept: '*/*' } }); if (!r.ok) throw new Error(String(r.status)); return r.text(); };
const inside = (s, tag) => (s.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`)) || [])[1] || '';
const plain = (s, n) => line(htmlToText(decode(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'))), n);

/* RSS and Atom, read without a library: title, address, date, and the first words */
export function readFeed(xml, from) {
  const parts = []; for (const m of String(xml).slice(0, 500_000).matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)) { parts.push(m[0].slice(0, 9000)); if (parts.length === 25) break; } // the newest are first: a feed of a megabyte is not read to its end
  return parts.map((x) => {
    const url = line(decode((plain(inside(x, 'link'), 500) || (x.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/) || x.match(/<link[^>]*href="([^"]+)"/) || [])[1] || '')), 500);
    return { from, title: plain(inside(x, 'title'), 200), url, at: Date.parse(plain(inside(x, 'pubDate') || inside(x, 'published') || inside(x, 'updated'), 60)) || 0, sum: plain(inside(x, 'description') || inside(x, 'summary') || inside(x, 'content'), 400) };
  }).filter((x) => x.title && /^https:\/\//.test(x.url));
}
const key = (u) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/+$/, ''); } catch { return ''; } };

/* new things, newest and most talked about first */
export async function latest(cfg, now = Date.now(), days = 5, more = []) {
  const out = [], errors = []; const since = +now - days * DAY;
  await Promise.all([
    ...[...FEEDS, ...more].map(async ([from, url]) => { try { out.push(...readFeed(await get(cfg, url), from).filter((x) => x.at > since && x.at < +now + DAY)); } catch (e) { errors.push(`${from}: ${line(e.message, 80)}`); } }),
    (async () => { try { const j = JSON.parse(await get(cfg, `${HN}?tags=story&query=AI&numericFilters=${encodeURIComponent(`created_at_i>${Math.floor(since / 1000)},points>100`)}&hitsPerPage=20`)); for (const h of j.hits || []) if (/^https:\/\//.test(h.url || '')) out.push({ from: 'Hacker News', title: line(h.title), url: h.url, at: Date.parse(h.created_at) || 0, sum: '', points: h.points }); } catch (e) { errors.push(`Hacker News: ${line(e.message, 80)}`); } })(),
  ]);
  const once = new Map(); for (const x of out) { const k = key(x.url), had = once.get(k); if (!had) once.set(k, x); else { had.points ||= x.points; had.sum ||= x.sum; } }
  const n = {}; return { items: [...once.values()].sort((a, b) => (b.points || 0) / 100 - (a.points || 0) / 100 || b.at - a.at).filter((x) => (n[x.from] = (n[x.from] || 0) + 1) <= 6).slice(0, 36), errors };
}
/* the whole page behind one item, so the post says what it says and not what its headline sounds like */
export async function whole(cfg, x) { try { const r = await readWeb(x.url, { fetchImpl: cfg.fetchImpl || fetch, allowPrivate: cfg.allowPrivateFetch }); return String(r.page_text || r.description || '').slice(0, 9000); } catch { return ''; } }

/* open to anyone today: online hackathons with a date, and remote jobs from companies' own career pages */
const AI_JOB = /\b(ai|ml|llm|agents?|machine learning|forward deployed|founding engineer|solutions engineer|gtm engineer|product engineer|automation)\b/i, SENIOR = /\b(director|head of|vp|vice president|principal|staff|distinguished|manager|lead)\b/i;
export async function open(ctx, now = Date.now()) {
  const { cfg, repo } = ctx; const out = [], errors = [];
  try { for (const h of JSON.parse(await get(cfg, DEVPOST)).hackathons || []) { if (h.open_state !== 'open' || h.invite_only || /\b(hour|minute|1 day)/.test(h.time_left_to_submission || '') || !/^https:\/\/[\w-]+\.devpost\.com\//.test(h.url || '')) continue; out.push({ kind: 'hackathon', title: line(h.title, 120), by: line(h.organization_name, 80), url: h.url, facts: [`Online hackathon`, h.submission_period_dates && `runs ${line(h.submission_period_dates, 60)}`, h.time_left_to_submission && line(h.time_left_to_submission, 40), /[1-9]/.test(plain(h.prize_amount || '', 40)) && `prizes ${plain(h.prize_amount, 40).replace(/(\D)\s+(?=\d)/, '$1')}`, h.registrations_count && `${h.registrations_count} registered`].filter(Boolean).join(', ') }); if (out.length >= 9) break; } } catch (e) { errors.push('Devpost: ' + line(e.message, 80)); }
  try {
    const seen = {}; const jobs = repo.jobPoolSince ? await repo.jobPoolSince(new Date(+now - 7 * DAY).toISOString(), 1500) : [];
    for (const j of jobs) { if (!j.remote || !AI_JOB.test(j.title) || SENIOR.test(j.title) || (seen[j.company] = (seen[j.company] || 0) + 1) > 2) continue; out.push({ kind: 'job', title: line(j.title, 120), by: line(j.company, 80), url: j.url, facts: [`Remote job`, j.location && line(j.location, 80), `posted ${String(j.posted_at).slice(0, 10)}`].filter(Boolean).join(', ') }); if (out.length >= 26) break; }
  } catch (e) { errors.push('Jobs: ' + line(e.message, 80)); }
  return { items: out, errors };
}
