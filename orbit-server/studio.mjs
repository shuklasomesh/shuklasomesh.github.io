// Orbit's "do something with it" layer, shared by the Worker and the Node server:
//   - intents on anything saved: build it (a ready prompt for an AI coding tool), learn it, use it, or your own words
//   - the idea studio: who needs it, what already exists (Google search), a first version, a build prompt, a pitch
//   - the radar set up from a website: what you offer, the problems you solve, the words people use
//   - the apply pack made as soon as a job is saved
import { claudeJSON, hasAI, geminiSearch } from './ai.mjs';
import { readLink } from './fetchers.mjs';
import { fromWebSearch } from './radar.mjs';
import { tailorFor, notify } from './agent.mjs';
import { resumeOf, isOwner } from './pipeline.mjs';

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
  if (p === '/api/radar/doors' && M === 'GET') return { status: 200, body: { doors: (await doorsFor(ctx, uid)).map(({ id, name, url }) => ({ id, name, url })) } };
  if (p === '/api/radar/profile' && M === 'GET') return { status: 200, body: { profile: await repo.getSetting(uid, 'radar_profile', null), categories: RADAR_CATEGORIES } };
  if (p === '/api/radar/profile' && M === 'PUT') { const prof = cleanProfile(await json()); await repo.setSetting(uid, 'radar_profile', prof); await repo.setSetting(uid, 'radar_seen', []); /* a new offer: everything deserves a fresh look */ return { status: 200, body: { profile: prof } }; }
  if (p === '/api/radar/profile/from-site' && M === 'POST') {
    if (await limited()) return { status: 429, body: { error: 'AI limit reached for this hour' } };
    const { website } = await json(); return run(() => profileFromSite(ctx, uid, String(website || '')), explain);
  }
  const m = /^\/api\/items\/([\w-]{8,64})\/(intent|idea|idea-people|prep|reply)$/.exec(p);
  if (!m || M !== 'POST') return null;
  if (await limited()) return { status: 429, body: { error: 'AI limit reached for this hour' } };
  if (m[2] === 'intent') { const { intent } = await json(); return run(() => runIntent(ctx, uid, m[1], intent), explain); }
  if (m[2] === 'idea') return run(() => ideaStudio(ctx, uid, m[1]), explain);
  if (m[2] === 'prep') return run(() => interviewPrep(ctx, uid, m[1]), explain);
  if (m[2] === 'reply') { const { draft, door } = await json(); return run(() => draftReply(ctx, uid, m[1], { draft, door: String(door || '') }), explain); }
  return run(() => ideaPeople(ctx, uid, m[1]), explain);
}

/* ---------------- interview prep: company research (Google), likely questions answered from your resume ---------------- */
const PREP_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['company', 'questions', 'ask_them', 'watch_out', 'day_before'],
  properties: {
    company: { type: 'array', items: { type: 'string' } },
    questions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['q', 'answer'], properties: { q: { type: 'string' }, answer: { type: 'string' } } } },
    ask_them: { type: 'array', items: { type: 'string' } }, watch_out: { type: 'array', items: { type: 'string' } }, day_before: { type: 'array', items: { type: 'string' } },
  },
};
export async function interviewPrep(ctx, uid, id) {
  const { repo, cfg } = ctx;
  if (!hasAI(cfg)) throw fail(501, 'This needs the AI key on the server.');
  const item = await repo.get(uid, id); if (!item) throw fail(404, 'not found');
  const rv = item.review || {}; const role = rv.role || item.title; const company = rv.company || item.enrich?.author || '';
  let research = '', sources = [];
  if (cfg.geminiKey && company) {
    try {
      const r = await geminiSearch(cfg, `Use Google Search. For a candidate interviewing for "${role}" at "${company}": what the company does, its size and funding, its main product and customers, news from the last six months, its tech stack, and anything public about its interview process. 8-12 short factual lines. Say "unknown" rather than guess.`);
      research = clip(r.text, 4000); sources = [...new Set(r.chunks.map((c) => c.title).filter(Boolean))].slice(0, 6);
    } catch (e) { ctx.log?.('prep search: ' + e.message); }
  }
  const resume = await resumeOf(repo, uid).catch(() => null);
  const out = await claudeJSON(cfg, {
    tier: 'main', effort: 'low', schema: PREP_SCHEMA,
    system: `You are an interview coach. Prepare the candidate for this interview.
company: 4-8 lines worth knowing, only from the research given (none if there is none).
questions: the 8 most likely questions for this role and company, each with an answer in the candidate's voice built ONLY from facts in their resume (STAR shape for behavioural ones; say what to emphasise if the resume is thin). Never invent experience.
ask_them: 4 sharp questions to ask the interviewer. watch_out: gaps or red flags to be ready for, with how to handle each. day_before: a short checklist.`,
    content: JSON.stringify({ role, company, job: clip([item.enrich?.page_text, item.enrich?.caption, item.text].filter(Boolean).join('\n'), 5000), review: rv, research, resume: resume ? { headline: resume.headline, summary: resume.summary, skills: resume.skills, experience: resume.experience, projects: resume.projects } : null }),
  });
  const prep = { ...out, sources, at: new Date().toISOString() };
  await repo.patchServer(uid, id, { prep });
  return prep;
}

/* ---------------- radar replies written after reading the whole thread ---------------- */
export async function threadText(cfg, url) {
  const u = new URL(url); const get = (x, h = {}) => fetch(x, { headers: { 'user-agent': 'orbit', accept: 'application/json', ...h }, signal: AbortSignal.timeout(15000) }).then((r) => (r.ok ? r.json() : null));
  const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  if (u.hostname === 'news.ycombinator.com') {
    const j = await get(`https://hn.algolia.com/api/v1/items/${u.searchParams.get('id')}`); if (!j) return '';
    const flat = []; const walk = (n, d = 0) => { for (const c of n.children || []) { if (flat.length >= 20) return; if (c.text) flat.push(`${'  '.repeat(d)}- ${strip(c.text).slice(0, 500)}`); walk(c, d + 1); } }; walk(j);
    return `${j.title}\n${strip(j.text)}\n\nReplies:\n${flat.join('\n')}`;
  }
  const gh = u.hostname === 'github.com' && u.pathname.match(/^\/([^/]+)\/([^/]+)\/issues\/(\d+)/);
  if (gh) {
    const h = cfg.githubToken ? { authorization: 'Bearer ' + cfg.githubToken } : {};
    const [is, cs] = await Promise.all([get(`https://api.github.com/repos/${gh[1]}/${gh[2]}/issues/${gh[3]}`, h), get(`https://api.github.com/repos/${gh[1]}/${gh[2]}/issues/${gh[3]}/comments?per_page=15`, h)]);
    return is ? `${is.title}\n${clip(is.body, 2500)}\n\nComments:\n${(cs || []).map((c) => '- ' + clip(c.body, 500)).join('\n')}` : '';
  }
  if (u.hostname === 'lobste.rs') {
    const j = await get(url.replace(/\/?$/, '.json')); if (!j) return '';
    return `${j.title}\n${strip(j.description)}\n\nComments:\n${(j.comments || []).slice(0, 20).map((c) => '- ' + clip(c.comment_plain || strip(c.comment), 500)).join('\n')}`;
  }
  const bs = u.hostname === 'bsky.app' && u.pathname.match(/^\/profile\/([^/]+)\/post\/([\w]+)/);
  if (bs) {
    const j = await get(`https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(`at://${bs[1]}/app.bsky.feed.post/${bs[2]}`)}&depth=2`); const t = j?.thread; if (!t) return '';
    return `${t.post?.record?.text || ''}\n\nReplies:\n${(t.replies || []).slice(0, 15).map((r) => '- ' + clip(r.post?.record?.text, 400)).join('\n')}`;
  }
  const page = await readLink(url, { fetchImpl: cfg.fetchImpl || fetch, allowPrivate: cfg.allowPrivateFetch, resolveHost: cfg.resolveHost });
  return clip([page.title, page.description, page.page_text].filter(Boolean).join('\n'), 8000);
}
/* Where an answer may lead, when its writer wants that: their page, or a product of theirs. It is always said openly that it is theirs. */
export async function doorsFor(ctx, uid) {
  const { repo, cfg } = ctx; const { productsOf } = await import('./work.mjs'); const page = await repo.getSetting(uid, 'page', null); const dom = cfg.pageDomain || 'aicoworkerr.si';
  const own = Object.keys(cfg.pageProxy || {}); const handle = (await isOwner(repo, uid)) && own[0] ? own[0] : page?.published && page.handle;
  return [...(handle ? [{ id: 'page', name: 'My page', url: `https://${handle}.${dom}`, what: `the personal page of the person writing, with their work` }] : []), ...(await productsOf(repo, uid)).filter((p) => p.url).map((p) => ({ id: p.id, name: p.name, url: p.url, what: `${p.what} For: ${p.who} ${p.never}` }))];
}
const REPLY_SCHEMA = { type: 'object', additionalProperties: false, required: ['reply', 'angle', 'door_fits', 'door_line'], properties: { reply: { type: 'string' }, angle: { type: 'string' }, door_fits: { type: 'boolean' }, door_line: { type: 'string' } } };
export async function draftReply(ctx, uid, id, { draft, door } = {}) {
  const { repo, cfg } = ctx;
  if (!hasAI(cfg)) throw fail(501, 'This needs the AI key on the server.');
  const item = await repo.get(uid, id); if (!item?.url) throw fail(404, 'not found');
  const build = item.enrich?.radar?.ask === 'build'; const article = door === 'article' && item.blog?.status === 'published' && item.blog.url;
  const way = article ? { id: 'article', name: item.blog.title, url: item.blog.url, what: 'an article the writer wrote that answers exactly this question, step by step, free to read' } : door ? (await doorsFor(ctx, uid)).find((d) => d.id === door) : null;
  const thread = await threadText(cfg, item.url).catch(() => '') || clip(item.enrich?.caption || item.text, 3000);
  const who = (await radarFor(repo, uid)).profile || (await ctx.profileFor(uid));
  const out = await claudeJSON(cfg, {
    tier: 'main', effort: 'low', schema: REPLY_SCHEMA,
    system: build ? `You write the first message from ${who} to someone who wants something built. Read their whole post first.
First line: the result they want, in their own terms. Then in 2-3 plain sentences how it would be built and what they would see working first. Then one question that proves the post was read. Answer anything they asked applicants to answer, but leave [your answer] where only the writer knows it. Calm, specific, 60-130 words, in their language. Never invent past clients, experience, numbers or a price. No "Dear Sir", no links, no sign-off.
If they wrote a draft, improve it and keep their voice. angle: one line on why this message stands out.
${way ? `door_fits: true. door_line: one honest line that the writer builds this kind of thing and can be reached at the address that follows. End it with "at". No link.` : 'door_fits: false. door_line: empty.'}` : `You write a reply to an online thread for ${who}. Read the whole thread first.
Make it the easiest answer in the thread to understand. The first line is the answer itself, in one plain sentence. Then 2 to 4 short numbered steps the person can do today, each starting with a verb. Then one tiny example using their own case. Explain any technical word in a few plain words, or do not use it. Write in the language and script the person used (Hindi, Hinglish or English).
Do not repeat what others already said; add what is missing. Sound like someone who has done this, but never invent an experience, a client or a number. No pitch, no links, no "DM me" in the reply itself. Match the place (Hacker News: terse and technical; Reddit and forums: friendly; GitHub: precise). 60-140 words.
If they wrote a draft, improve it and keep their voice. angle: one line on why this reply stands out in the thread.
${way ? `The writer may add one last line that points to: ${way.what} (called "${way.name}"). door_fits: true only if this person, with this problem, would be glad to know about it. door_line: that one line, honest and calm, saying openly that it is the writer's own ("I make...", "I built..."), what they would get there, and no link (it is added later). Under 30 words.` : 'door_fits: false. door_line: empty.'}`,
    content: JSON.stringify({ where: item.enrich?.radar?.where || item.source, title: item.text || item.title, thread: clip(thread, 9000), their_draft: clip(draft, 2000) }),
  });
  const line = way && (out.door_fits || article) && (clip(out.door_line, 300) || (article ? 'I wrote the full steps down here:' : ''));
  return { reply: clip(out.reply, 3000) + (line ? `\n\n${line} ${way.url}` : ''), angle: clip(out.angle, 200), door: line ? way.id : '', no_door: !!way && !line, read_thread: thread.length > 200 };
}
