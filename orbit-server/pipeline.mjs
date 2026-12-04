// What happens after a link is saved: read it, transcribe any video, let Claude file it,
// and if it is a job, review it against the master resume. Results go into item.enrich and item.review;
// the browser applies Claude's suggestions to the visible fields, so it never fights the user's edits.
import { readLink, safeFetch, platformOf } from './fetchers.mjs';
import { claudeJSON, transcribeVideo, NoAI } from './ai.mjs';
import { reviewJob } from './resume.mjs';

const KINDS = ['job', 'lead', 'learn', 'read', 'tool', 'person', 'meeting', 'doc', 'task', 'idea', 'decision', 'note', 'pain'];
const MAX_INLINE_VIDEO = 18_000_000; // Gemini inline limit is 20 MB per request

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

export function createPipeline({ repo, cfg, log = () => {} }) {
  const queue = []; const running = new Set(); let active = 0; let idleWaiters = [];

  const profileFor = (uid) => {
    const r = repo.getResume(uid);
    return r?.summary ? `${r.name || 'the owner'}: ${r.headline}. ${r.summary}` : DEFAULT_PROFILE;
  };

  async function run(uid, id) {
    const item = repo.get(uid, id); if (!item) return;
    const errors = [];
    const set = (patch) => repo.patchServer(uid, id, { enrich: { ...patch, at: new Date().toISOString() } });
    set({ status: 'reading' });

    // 1. read the link
    let got = {};
    if (item.url) {
      try { got = await readLink(item.url, { fetchImpl: cfg.fetchImpl, allowPrivate: cfg.allowPrivateFetch }); }
      catch (e) { errors.push('Could not read the link: ' + e.message); }
      const { video_url, ...keep } = got;
      set({ status: 'reading', ...keep });
    }

    // 2. transcribe video (Instagram file, or YouTube by link)
    const platform = got.platform || (item.url ? platformOf(item.url) : null);
    if (cfg.geminiKey && (got.video_url || platform === 'youtube')) {
      set({ status: 'transcribing' });
      try {
        let media;
        if (platform === 'youtube') media = await transcribeVideo(cfg, { youtubeUrl: got.watch_url || item.url });
        else {
          const v = await safeFetch(got.video_url, { accept: 'video/*', maxBytes: MAX_INLINE_VIDEO, timeout: 60000, fetchImpl: cfg.fetchImpl, allowPrivate: cfg.allowPrivateFetch });
          media = await transcribeVideo(cfg, { bytes: v.buf, mime: (v.headers.get('content-type') || 'video/mp4').split(';')[0] });
        }
        set({ transcript: String(media.transcript || '').slice(0, 20000), on_screen_text: String(media.on_screen_text || '').slice(0, 8000), summary: String(media.summary || '').slice(0, 600), key_points: (media.key_points || []).slice(0, 30).map((s) => String(s).slice(0, 200)), language: media.language || '' });
      } catch (e) { errors.push(e instanceof NoAI ? e.message : 'Transcription failed: ' + e.message); }
    }

    // 3. let Claude file it, using everything we now know
    const now = repo.get(uid, id); const en = now.enrich || {};
    if (cfg.anthropicKey) {
      set({ status: 'thinking' });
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
        const ai = await claudeJSON(cfg, { tier: 'fast', system: triagePrompt(profileFor(uid)), content: input, schema: TRIAGE_SCHEMA, effort: 'low', maxTokens: 4096 });
        if (!KINDS.includes(ai.kind)) ai.kind = now.kind;
        ai.due = Number.isInteger(ai.due_in_days) && ai.due_in_days >= 0 && ai.due_in_days < 366 ? new Date(Date.now() + ai.due_in_days * 864e5).toISOString().slice(0, 10) : null;
        delete ai.due_in_days;
        ai.tags = (ai.tags || []).slice(0, 5).map((t) => String(t).toLowerCase().slice(0, 24));
        ai.at = new Date().toISOString();
        set({ ai });

        // 4. jobs get a review against the resume
        const kind = now.by === 'me' ? now.kind : ai.kind;
        if ((kind === 'job' || kind === 'lead') && repo.getResume(uid)) {
          set({ status: 'reviewing' });
          await runReview(uid, id);
        }
      } catch (e) { errors.push(e instanceof NoAI ? e.message : 'AI: ' + e.message); }
    }
    set({ status: errors.length ? 'partial' : 'done', errors });
    log(`enriched ${id}${errors.length ? ' with problems: ' + errors.join('; ') : ''}`);
  }

  async function runReview(uid, id, jdText) {
    const item = repo.get(uid, id); const resume = repo.getResume(uid);
    if (!resume) throw Object.assign(new Error('add your resume first'), { status: 409 });
    if (jdText) repo.patchServer(uid, id, { enrich: { page_text: String(jdText).slice(0, 15000), jd_pasted: true } });
    const en = repo.get(uid, id).enrich || {};
    const jd = [en.title, en.author && `Company or poster: ${en.author}`, en.location, en.caption, en.page_text, item.text].filter(Boolean).join('\n\n');
    if (jd.trim().length < 40) throw Object.assign(new Error('not enough job text; paste the job description'), { status: 422 });
    const { updated_at, ...cleanResume } = resume;
    const review = await reviewJob(cfg, { resume: cleanResume, jd, url: item.url, source: en.platform });
    return repo.patchServer(uid, id, { review }).review;
  }

  function pump() {
    while (active < (cfg.pipelineConcurrency || 2) && queue.length) {
      const [uid, id] = queue.shift(); const key = uid + ':' + id;
      active++; running.add(key);
      run(uid, id).catch((e) => log('pipeline error ' + id + ': ' + e.message)).finally(() => {
        active--; running.delete(key);
        if (!active && !queue.length) { idleWaiters.forEach((f) => f()); idleWaiters = []; }
        pump();
      });
    }
  }

  return {
    enqueue(uid, id) { const key = uid + ':' + id; if (running.has(key) || queue.some(([u, i]) => u === uid && i === id)) return; queue.push([uid, id]); pump(); },
    idle: () => (!active && !queue.length ? Promise.resolve() : new Promise((r) => idleWaiters.push(r))),
    run, runReview,
  };
}
