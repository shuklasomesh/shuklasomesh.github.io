// Orbit's "do something with it" layer, shared by the Worker and the Node server:
//   - intents on anything saved: build it (a ready prompt for an AI coding tool), learn it, use it, or your own words
//   - the idea studio: who needs it, what already exists (Google search), a first version, a build prompt, a pitch
//   - the radar set up from a website: what you offer, the problems you solve, the words people use
//   - the apply pack made as soon as a job is saved
import { claudeJSON, hasAI, geminiSearch } from './ai.mjs';
import { readLink } from './fetchers.mjs';
import { fromWebSearch } from './radar.mjs';
import { tailorFor, notify } from './agent.mjs';
import { resumeOf } from './pipeline.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
const clip = (s, n) => String(s || '').slice(0, n);
function material(item) {
  const e = item.enrich || {};
  return {
    saved: clip(item.text, 1500), title: item.title, summary: item.summary || e.ai?.summary || e.summary, url: item.url,
    author: e.author, caption: clip(e.caption, 2000), transcript: clip(e.transcript, 6000), on_screen: clip(e.on_screen_text, 2000),
    key_points: e.key_points, page: clip(e.page_text, 5000), kind: item.kind,
  };
}

/* ---------------- intents ---------------- */
export const INTENTS = {
  build: { label: 'Build it', ask: 'They want to BUILD the same thing (or their own version of it). Write a complete prompt they can paste into an AI coding tool (Claude Code, Cursor, Lovable, Bolt) to build it: the goal, who it is for, the features (must-have first), the tech stack (sensible defaults if none is given), data model, screens, edge cases, and how to test it. Then 4-6 steps to ship a first version.' },
  learn: { label: 'Learn it', ask: 'They want to LEARN this. Write a short study plan in output: what to learn in order, a small hands-on exercise for each part, and how they will know they got it. Steps: the first 4-6 sessions, each under an hour.' },
  use: { label: 'Use it', ask: 'They want to START USING this tool or technique. In output, explain in a few lines what it does and where it fits their work. Steps: the exact setup steps, then the first real task to do with it.' },
  post: { label: 'Post about it', ask: 'They want to WRITE A SHORT POST (LinkedIn or X) about this, in their own voice, sharing what they learned. Put the post in output (under 180 words, no hashtag spam, a concrete takeaway, no hype). Steps: when and where to post it.' },
};
const STUDIO_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'output', 'steps'],
  properties: { title: { type: 'string' }, output: { type: 'string' }, steps: { type: 'array', items: { type: 'string' } } },
};
export async function runIntent(ctx, uid, id, intent) {
  const { repo, cfg } = ctx;
  if (!hasAI(cfg)) throw fail(501, 'This needs the AI key on the server.');
  const item = await repo.get(uid, id); if (!item) throw fail(404, 'not found');
  const key = String(intent || '').trim(); if (!key) throw fail(400, 'say what you want to do');
  const preset = INTENTS[key];
  const out = await claudeJSON(cfg, {
    tier: key === 'build' ? 'main' : 'fast', effort: 'low', schema: STUDIO_SCHEMA,
    system: `You are Orbit, a sharp assistant for ${await ctx.profileFor(uid)}. They saved something and said what they want to do with it.
${preset ? preset.ask : `What they want: "${clip(key, 400)}". Do exactly that. Put the main result in output (ready to use or paste), and the next steps in steps.`}
Use only facts from the saved material; where something is unknown, choose a sensible default and say so. Plain, specific language. title: a short name for the result.`,
    content: JSON.stringify(material(item)),
  });
  const studio = { intent: preset ? key : 'custom', ask: preset ? preset.label : clip(key, 200), title: clip(out.title, 140), output: clip(out.output, 20000), steps: (out.steps || []).slice(0, 8).map((s) => clip(s, 300)), at: new Date().toISOString() };
  await repo.patchServer(uid, id, { studio });
  return studio;
}

/* ---------------- the idea studio ---------------- */
const IDEA_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['verdict', 'verdict_reason', 'problem', 'who', 'mvp', 'first_steps', 'build_prompt', 'pitch', 'search_phrases'],
  properties: {
    verdict: { type: 'string', enum: ['go', 'test first', 'rethink'] }, verdict_reason: { type: 'string' },
    problem: { type: 'string' }, who: { type: 'string' }, mvp: { type: 'array', items: { type: 'string' } },
    first_steps: { type: 'array', items: { type: 'string' } }, build_prompt: { type: 'string' }, pitch: { type: 'string' },
    search_phrases: { type: 'array', items: { type: 'string' } },
  },
};
export async function ideaStudio(ctx, uid, id) {
  const { repo, cfg } = ctx;
  if (!hasAI(cfg)) throw fail(501, 'This needs the AI key on the server.');
  const item = await repo.get(uid, id); if (!item) throw fail(404, 'not found');
  const idea = [item.title, item.text, item.summary].filter(Boolean).join('\n');
  // what already exists: Gemini with Google Search, keeping only pages Google actually returned
  let similar = [];
  if (cfg.geminiKey) {
    try {
      const { text, chunks } = await geminiSearch(cfg, `Use Google Search to find up to 6 existing products, apps or open-source projects that already solve this idea, or come close:\n"${clip(idea, 800)}"\nReply with only a JSON array of {name, url, note} where note says in under 15 words how it differs.`);
      const hosts = new Set(chunks.map((c) => String(c.title || '').toLowerCase()).filter(Boolean));
      let arr = []; try { arr = JSON.parse((text.match(/\[[\s\S]*\]/) || ['[]'])[0]); } catch { /* none */ }
      similar = (Array.isArray(arr) ? arr : []).filter((x) => x?.name && /^https?:\/\//.test(String(x.url || ''))).slice(0, 6)
        .map((x) => ({ name: clip(x.name, 60), url: clip(x.url, 300), note: clip(x.note, 140), seen: hosts.has(new URL(x.url).hostname.replace(/^www\./, '')) }));
    } catch (e) { ctx.log?.('idea search: ' + e.message); }
  }
  const out = await claudeJSON(cfg, {
    tier: 'main', effort: 'low', schema: IDEA_SCHEMA,
    system: `You are a blunt, practical product partner for ${await ctx.profileFor(uid)}. Judge the idea honestly and make it actionable.
verdict: go (worth building now), test first (validate before building), rethink (the problem is weak or crowded). verdict_reason: one sentence.
problem and who: specific. mvp: 3-6 features for a first version someone would pay for or use daily. first_steps: 4-6 steps for this week, the first one doable today.
build_prompt: a complete prompt to paste into an AI coding tool to build the MVP (stack, data model, screens, edge cases).
pitch: two sentences a stranger would understand. search_phrases: 4-6 phrases people with this problem would write online.
Never invent numbers or customers.`,
    content: JSON.stringify({ idea: clip(idea, 3000), existing: similar }),
  });
  const studio = { intent: 'idea', ...out, similar, at: new Date().toISOString() };
  await repo.patchServer(uid, id, { studio });
  return studio;
}
/* people who have the idea's problem, right now: radar finds from the web, saved like any radar item */
export async function ideaPeople(ctx, uid, id) {
  const { repo, cfg } = ctx;
  const item = await repo.get(uid, id); if (!item) throw fail(404, 'not found');
  const phrases = item.studio?.search_phrases?.length ? item.studio.search_phrases : [item.title];
  const r = await fromWebSearch(cfg, { subreddits: [], queries: phrases.slice(0, 6), days: 60 });
  const have = new Set((await repo.list(uid)).map((i) => i.url).filter(Boolean));
  const added = [];
  for (const p of r.posts) {
    if (have.has(p.url)) continue;
    const it = {
      id: 'r' + crypto.randomUUID().replace(/-/g, '').slice(0, 16), url: p.url, text: p.title, title: p.title, kind: 'pain', source: p.source, summary: clip(p.text, 300),
      next_action: 'Read it and reply', status: 'inbox', priority: 2, tags: ['idea'], by: 'radar', done_steps: [], created_at: new Date().toISOString(),
      enrich: { status: 'done', at: new Date().toISOString(), platform: p.source, author: p.where, caption: p.text, radar: { pain: clip(p.text, 300), where: p.where, comments: null, posted: '', for_idea: id, helpful_reply: '' } },
    };
    await repo.insertServer(uid, it); added.push(it.id);
  }
  return { added: added.length, errors: r.errors };
}

/* ---------------- the radar set up from a website ---------------- */
export const RADAR_CATEGORIES = ['Automation', 'AI agents', 'Web apps', 'Mobile apps', 'Integrations & APIs', 'Data & spreadsheets', 'E-commerce', 'Payments & invoicing', 'CRM & sales', 'Marketing & SEO', 'Customer support', 'Hiring & HR', 'Finance & accounting', 'Education', 'Healthcare', 'Real estate', 'Logistics', 'DevOps & cloud', 'Design & UX', 'Productivity'];
const PROFILE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['name', 'offering', 'audience', 'categories', 'phrases', 'subreddits'],
  properties: { name: { type: 'string' }, offering: { type: 'string' }, audience: { type: 'string' }, categories: { type: 'array', items: { type: 'string' } }, phrases: { type: 'array', items: { type: 'string' } }, subreddits: { type: 'array', items: { type: 'string' } } },
};
export async function profileFromSite(ctx, uid, website) {
  const { cfg } = ctx;
  if (!hasAI(cfg)) throw fail(501, 'This needs the AI key on the server.');
  let url; try { url = new URL(/^https?:\/\//.test(website) ? website : 'https://' + website).href; } catch { throw fail(400, 'That is not a web address.'); }
  const page = await readLink(url, { fetchImpl: cfg.fetchImpl || fetch, allowPrivate: cfg.allowPrivateFetch, resolveHost: cfg.resolveHost });
  const out = await claudeJSON(cfg, {
    tier: 'fast', effort: 'low', schema: PROFILE_SCHEMA,
    system: `Read this website and describe what the business or person offers, for a radar that finds people online who need it.
offering: one sentence. audience: who buys it. categories: pick 2-5 from this list (exact spelling): ${RADAR_CATEGORIES.join(', ')}.
phrases: 8-12 short phrases a person WITH the problem would write in a forum post ("is there a tool that", "spending hours on", "how do I automate ..."), specific to this offering.
subreddits: 5-8 real subreddit names (no r/) where those people ask for help. name: the business name.`,
    content: JSON.stringify({ url, title: page.title, description: page.description, text: clip(page.page_text, 6000) }),
  });
  return { website: url, name: clip(out.name, 80), offering: clip(out.offering, 300), audience: clip(out.audience, 200), categories: (out.categories || []).filter((c) => RADAR_CATEGORIES.includes(c)).slice(0, 6), phrases: (out.phrases || []).slice(0, 12).map((x) => clip(x, 80)), subreddits: (out.subreddits || []).slice(0, 8).map((x) => clip(String(x).replace(/^r\//, ''), 40)) };
}
export function cleanProfile(b = {}) {
  const list = (x, n, len) => [].concat(x || []).map((s) => clip(String(s).trim(), len)).filter(Boolean).slice(0, n);
  return { website: clip(b.website, 200), name: clip(b.name, 80), offering: clip(b.offering, 300), audience: clip(b.audience, 200), categories: list(b.categories, 8, 40), phrases: list(b.phrases, 12, 80), subreddits: list(b.subreddits, 10, 40).map((x) => x.replace(/^r\//, '')), at: new Date().toISOString() };
}
/* radar settings for a scan: the user's profile, when they made one, steers sources and the analysis */
export async function radarFor(repo, uid, base) {
  const p = await repo.getSetting(uid, 'radar_profile', null);
  const s = { ...(await repo.getSetting(uid, 'radar', {})) };
  if (!p?.offering) return { settings: s, profile: null };
  if (p.phrases?.length) { s.queries = p.phrases; s.hn_queries = p.phrases.slice(0, 4); }
  if (p.subreddits?.length) s.subreddits = p.subreddits;
  return { settings: s, profile: `${p.name ? p.name + ', ' : ''}who offers: ${p.offering}${p.audience ? ' (for ' + p.audience + ')' : ''}${p.categories?.length ? '. Problems they solve: ' + p.categories.join(', ') : ''}` };
}

/* ---------------- the apply pack, made as soon as a job is saved ---------------- */
export async function autoApplyPack(ctx, uid, id) {
  const { repo, cfg } = ctx;
  if (!hasAI(cfg)) return false;
  const item = await repo.get(uid, id);
  if (!item?.review || item.kit || !['job', 'lead'].includes(item.enrich?.ai?.kind || item.kind)) return false;
  try { await resumeOf(repo, uid); } catch { return false; } // no resume yet: the review still helps
  const v = await tailorFor(ctx, uid, item);
  await repo.patchServer(uid, id, { kit: { resume_version: v.id, at: new Date().toISOString(), auto: true } });
  await notify(ctx, uid, { title: 'Apply pack ready: ' + (item.review.role || item.title), body: `Fit ${item.review.fit_score} · tailored resume, DM and cover note are ready.`, url: `/orbit/?item=${id}`, tag: 'kit-' + id });
  return true;
}

/* ---------------- routes ---------------- */
const run = async (fn, explain) => { try { return { status: 200, body: await fn() }; } catch (e) { if (e.status && (e.status < 500 || e.status === 501)) return { status: e.status, body: { error: e.message } }; const x = explain(e); return { status: x.status, body: { error: x.error } }; } };
export async function studioRoute(ctx, { p, M, uid, json, explain }) {
  const { repo } = ctx;
  const limited = async () => (ctx.aiLimited ? ctx.aiLimited(uid) : false);
  if (p === '/api/radar/profile' && M === 'GET') return { status: 200, body: { profile: await repo.getSetting(uid, 'radar_profile', null), categories: RADAR_CATEGORIES } };
  if (p === '/api/radar/profile' && M === 'PUT') { const prof = cleanProfile(await json()); await repo.setSetting(uid, 'radar_profile', prof); return { status: 200, body: { profile: prof } }; }
  if (p === '/api/radar/profile/from-site' && M === 'POST') {
    if (await limited()) return { status: 429, body: { error: 'AI limit reached for this hour' } };
    const { website } = await json(); return run(() => profileFromSite(ctx, uid, String(website || '')), explain);
  }
  const m = /^\/api\/items\/([\w-]{8,64})\/(intent|idea|idea-people)$/.exec(p);
  if (!m || M !== 'POST') return null;
  if (await limited()) return { status: 429, body: { error: 'AI limit reached for this hour' } };
  if (m[2] === 'intent') { const { intent } = await json(); return run(() => runIntent(ctx, uid, m[1], intent), explain); }
  if (m[2] === 'idea') return run(() => ideaStudio(ctx, uid, m[1]), explain);
  return run(() => ideaPeople(ctx, uid, m[1]), explain);
}
