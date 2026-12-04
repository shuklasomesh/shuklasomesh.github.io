// What happens after a link is saved: read it, transcribe any video, let Claude file it,
// and if it is a job, review it against the master resume. Results go into item.enrich and item.review;
// the browser applies Claude's suggestions to the visible fields, so it never fights the user's edits.
//
// The work is split into steps (read, transcribe, file, review, finish). On Node they run one after
// another in a small in-memory queue; on Cloudflare each one is a durable Workflow step.
// Every repo call is awaited, so the same code works with node:sqlite (sync) and D1 (async).
import { readLink, safeFetch, platformOf } from './fetchers.mjs';
import { claudeJSON, transcribeVideo, NoAI, hasAI, readCover } from './ai.mjs';
import { reviewJob, normalizeResume } from './resume.mjs';
import { makePlan, wantsPlan } from './plan.mjs';
import STARTER from './starter-resume.mjs';

/* The owner's master resume, or the starter one built from the portfolio until they save their own. */
/* The owner is the first account. Other people start without a resume, and never see the owner's. */
export const isOwner = async (repo, uid) => uid != null && String(uid) === String(await repo.firstUserId());
export async function resumeOf(repo, uid) {
  const r = await repo.getResume(uid);
  if (r) return r;
  if (await isOwner(repo, uid)) return { ...normalizeResume(STARTER), starter: true };
  throw Object.assign(new Error('add your master resume first'), { status: 409 });
}
const OTHER_PROFILE = 'a person who uses Orbit to keep their links, ideas, learning and job search in one place';

const KINDS = ['job', 'lead', 'learn', 'read', 'tool', 'person', 'meeting', 'doc', 'task', 'idea', 'decision', 'note', 'pain'];
const MAX_VIDEO = 18_000_000; // Gemini inline limit is 20 MB per request; uploads stay the same size to keep things quick

const TRIAGE_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['kind', 'title', 'summary', 'next_action', 'actions', 'priority', 'due_in_days', 'tags', 'why'],
  properties: {
    kind: { type: 'string', enum: KINDS }, title: { type: 'string' }, summary: { type: 'string' }, next_action: { type: 'string' },
    actions: { type: 'array', items: { type: 'string' } }, priority: { type: 'integer', enum: [1, 2, 3] }, due_in_days: { type: 'integer' },
    tags: { type: 'array', items: { type: 'string' } }, why: { type: 'string' },
  },
};

const DEFAULT_PROFILE = 'a full-stack software developer in India (Java and Spring Boot backends, React, PostgreSQL, AWS, plus AI agents and automations), about one year of experience, open to remote full-time roles, contracts and freelance projects';

function triagePrompt(profile) {
  return `You are the filing agent inside "Orbit", the private second brain of ${profile}.
They save links and thoughts here: job posts, LinkedIn posts, Instagram reels, YouTube videos, GitHub repos, articles, WhatsApp forwards, voice notes, ideas and decisions.
For each one decide:
- kind: job (a specific role to apply to), lead (a post about hiring where they should reach out), learn (a video or reel to learn from), read (an article), tool (a repo, extension or product to try), person, meeting, doc, task, idea, decision (a decision or opinion being recorded), note.
- title: a clean title someone would search for later (for a reel listing tools, name the topic, e.g. "4 VS Code extensions for AI coding").
- summary: one or two sentences of what it actually contains, including the concrete names (tools, extensions, projects) so it is findable later.
- next_action: one physical next step starting with a verb, under 90 characters.
- actions: 2 to 5 short follow-up steps.
- priority: 1 today, 2 this week, 3 someday. due_in_days: days from today, or -1 for no date.
- tags: up to 5 short lowercase topic tags.
- why: one short sentence on the call.
Never invent details that are not in the input.`;
}

export function makeSteps({ repo, cfg }) {
  const net = () => ({ fetchImpl: cfg.fetchImpl, allowPrivate: cfg.allowPrivateFetch, resolveHost: cfg.resolveHost });
  const set = (uid, id, patch) => repo.patchServer(uid, id, { enrich: { ...patch, at: new Date().toISOString() } });
  const profileFor = async (uid) => {
    const r = await resumeOf(repo, uid).catch(() => null);
    return r?.summary ? `${r.name || 'the owner'}: ${r.headline}. ${r.summary}` : (await isOwner(repo, uid)) ? DEFAULT_PROFILE : OTHER_PROFILE;
  };

  /* 1. read the link. Returns what later steps need (small, serializable). */
  async function read(uid, id) {
    const item = await repo.get(uid, id); if (!item) return null;
    await set(uid, id, { status: 'reading', errors: [] });
    if (!item.url) return { errors: [] };
    try {
      const got = await readLink(item.url, net());
      const { video_url, blocked, no_video, ...keep } = got;
      await set(uid, id, { status: 'reading', ...keep });
      const errors = blocked ? ['Instagram did not let the server read this reel. Orbit tries again over the next hours.']
        : no_video && cfg.geminiKey ? ['Instagram shared the caption but not the video, so the reel is not transcribed yet. Orbit tries again.'] : [];
      return { platform: got.platform, video_url: video_url || null, watch_url: got.watch_url || null, thumb: got.thumb || null, url: item.url, errors };
    } catch (e) {
      return { platform: platformOf(item.url), url: item.url, errors: ['Could not read the link: ' + e.message] };
    }
  }

  /* 2. transcribe a reel (by its video file) or a YouTube video (by its link). */
  async function transcribe(uid, id, info) {
    if (info && cfg.geminiKey && info.platform === 'instagram' && !info.video_url && info.thumb) {
      // no video from Instagram: read the cover, where most reels put their headline
      try {
        const img = await safeFetch(info.thumb, { ...net(), accept: 'image/*', maxBytes: 4_000_000, timeout: 20000 });
        const c = await readCover(cfg, { bytes: img.buf, mime: (img.headers.get('content-type') || 'image/jpeg').split(';')[0] });
        await set(uid, id, { on_screen_text: String(c.on_screen_text || '').slice(0, 8000), summary: String(c.summary || '').slice(0, 600), key_points: (c.key_points || []).slice(0, 30).map((s) => String(s).slice(0, 200)), from_cover: true });
      } catch { /* the caption alone, then */ }
      return [];
    }
    if (!info || !cfg.geminiKey || !(info.video_url || info.platform === 'youtube')) return [];
    await set(uid, id, { status: 'transcribing' });
    try {
      let media;
      if (info.platform === 'youtube') media = await transcribeVideo(cfg, { youtubeUrl: info.watch_url || info.url });
      else {
        const v = await safeFetch(info.video_url, { ...net(), accept: 'video/*', maxBytes: MAX_VIDEO, timeout: 60000 });
        media = await transcribeVideo(cfg, { bytes: v.buf, mime: (v.headers.get('content-type') || 'video/mp4').split(';')[0] });
      }
      await set(uid, id, {
        transcript: String(media.transcript || '').slice(0, 20000), on_screen_text: String(media.on_screen_text || '').slice(0, 8000),
        summary: String(media.summary || '').slice(0, 600), key_points: (media.key_points || []).slice(0, 30).map((s) => String(s).slice(0, 200)), language: media.language || '',
      });
      return [];
    } catch (e) { return [e instanceof NoAI ? e.message : 'Transcription failed: ' + e.message]; }
  }

  /* 3. let Claude file it, using everything known so far. Returns whether a job review should follow. */
  async function file(uid, id, errors = []) {
    if (!hasAI(cfg)) return { review: false, errors: [] };
    await set(uid, id, { status: 'thinking' });
    const now = await repo.get(uid, id); if (!now) return { review: false, errors: [] };
    const en = now.enrich || {};
    try {
      const input = [
        `Today: ${new Date().toISOString().slice(0, 10)}`,
        now.url ? `URL: ${now.url}` : 'No URL.',
        `What they saved or wrote:\n${String(now.text || '').slice(0, 4000)}`,
        en.author ? `Posted by: ${en.author}` : '', en.title ? `Title: ${en.title}` : '',
        en.caption ? `Caption:\n${en.caption.slice(0, 3000)}` : '', en.description ? `Description: ${en.description}` : '',
        en.transcript ? `What the video says:\n${en.transcript.slice(0, 6000)}` : '', en.on_screen_text ? `Text on screen:\n${en.on_screen_text.slice(0, 3000)}` : '',
        en.page_text ? `Page text:\n${en.page_text.slice(0, 6000)}` : '',
        errors.length ? `Problems: ${errors.join('; ')}` : '',
        `The quick rule-based guess was "${now.kind}".`,
      ].filter(Boolean).join('\n\n');
      const ai = await claudeJSON(cfg, { tier: 'fast', system: triagePrompt(await profileFor(uid)), content: input, schema: TRIAGE_SCHEMA, effort: 'low', maxTokens: 4096 });
      if (!KINDS.includes(ai.kind)) ai.kind = now.kind;
      ai.due = Number.isInteger(ai.due_in_days) && ai.due_in_days >= 0 && ai.due_in_days < 366 ? new Date(Date.now() + ai.due_in_days * 864e5).toISOString().slice(0, 10) : null;
      delete ai.due_in_days;
      ai.tags = (ai.tags || []).slice(0, 5).map((t) => String(t).toLowerCase().slice(0, 24));
      ai.at = new Date().toISOString();
      await set(uid, id, { ai });
      const kind = now.by === 'me' ? now.kind : ai.kind;
      return { review: kind === 'job' || kind === 'lead', errors: [] };
    } catch (e) { return { review: false, errors: [e instanceof NoAI ? e.message : 'AI: ' + e.message] }; }
  }

  /* 4. a job gets reviewed against the master resume. Also used directly by "Review this job". */
  async function review(uid, id, jdText) {
    const item = await repo.get(uid, id); const resume = await resumeOf(repo, uid);
    if (jdText) await repo.patchServer(uid, id, { enrich: { page_text: String(jdText).slice(0, 15000), jd_pasted: true } });
    const en = (await repo.get(uid, id)).enrich || {};
    const jd = [en.title, en.author && `Company or poster: ${en.author}`, en.location, en.caption, en.page_text, item.text].filter(Boolean).join('\n\n');
    if (jd.trim().length < 40) throw Object.assign(new Error('not enough job text; paste the job description'), { status: 422 });
    const { updated_at, starter, ...cleanResume } = resume;
    // inside the background run the status moves on by itself; a direct call (Review, Apply kit) puts it back
    const before = en.status; const direct = ['done', 'partial', undefined].includes(before);
    if (!jdText) await set(uid, id, { status: 'reviewing' });
    try {
      const r = await reviewJob(cfg, { resume: cleanResume, jd, url: item.url, source: en.platform });
      return (await repo.patchServer(uid, id, { review: r })).review;
    } finally { if (!jdText && direct) await set(uid, id, { status: before || 'done' }); }
  }

  /* 5. a plan of executable steps (links checked, text ready to paste). force = the owner pressed "Do it". */
  async function plan(uid, id, { force = false } = {}) {
    const item = await repo.get(uid, id); if (!item) return null;
    if (!force && !wantsPlan(item, item.enrich?.ai)) return null;
    if (!force) await set(uid, id, { status: 'planning' });
    const resume = (await resumeOf(repo, uid).catch(() => null)) || {};
    const p = await makePlan(cfg, { item, profile: await profileFor(uid), resume });
    return (await repo.patchServer(uid, id, { plan: p })).plan;
  }

  async function finish(uid, id, errors = []) { await set(uid, id, { status: errors.length ? 'partial' : 'done', errors }); }

  /* all steps in a row (Node) */
  async function runAll(uid, id) {
    const info = await read(uid, id); if (!info) return [];
    const errors = [...info.errors, ...(await transcribe(uid, id, info))];
    const f = await file(uid, id, errors); errors.push(...f.errors);
    if (f.review) { try { await review(uid, id); } catch (e) { errors.push('Review: ' + e.message); } }
    if (hasAI(cfg)) { try { await plan(uid, id); } catch (e) { errors.push('Plan: ' + e.message); } }
    await finish(uid, id, errors);
    return errors;
  }

  return { read, transcribe, file, review, plan, finish, runAll };
}

/* Node: a tiny in-memory queue in front of the steps. */
export function createPipeline({ repo, cfg, log = () => {} }) {
  const steps = makeSteps({ repo, cfg });
  const queue = []; const running = new Set(); let active = 0; let idleWaiters = [];
  function pump() {
    while (active < (cfg.pipelineConcurrency || 2) && queue.length) {
      const [uid, id] = queue.shift(); const key = uid + ':' + id;
      active++; running.add(key);
      steps.runAll(uid, id)
        .then((errs) => log(`enriched ${id}${errs.length ? ' with problems: ' + errs.join('; ') : ''}`))
        .catch((e) => log('pipeline error ' + id + ': ' + e.message))
        .finally(() => {
          active--; running.delete(key);
          if (!active && !queue.length) { idleWaiters.forEach((f) => f()); idleWaiters = []; }
          pump();
        });
    }
  }
  return {
    enqueue(uid, id) { const key = uid + ':' + id; if (running.has(key) || queue.some(([u, i]) => u === uid && i === id)) return; queue.push([uid, id]); pump(); },
    idle: () => (!active && !queue.length ? Promise.resolve() : new Promise((r) => idleWaiters.push(r))),
    run: steps.runAll, runReview: steps.review, runPlan: steps.plan,
  };
}
