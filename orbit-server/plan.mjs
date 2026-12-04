// "Do it": turn a saved item into steps the owner can execute in a minute each.
// Links are checked before they are shown; nothing is ever done in the owner's name.
import { claudeJSON } from './ai.mjs';
import { safeFetch } from './fetchers.mjs';

const STEP_TYPES = ['open_link', 'copy_text', 'email_draft', 'reminder', 'todo'];
const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['goal', 'steps', 'note'],
  properties: {
    goal: { type: 'string' },
    note: { type: 'string' },
    steps: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['type', 'title', 'detail', 'url', 'text', 'to', 'subject', 'body', 'in_days'],
        properties: {
          type: { type: 'string', enum: STEP_TYPES }, title: { type: 'string' }, detail: { type: 'string' },
          url: { type: 'string' }, text: { type: 'string' }, to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' },
          in_days: { type: 'integer' },
        },
      },
    },
  },
};

const SYSTEM = (profile) => `You are Orbit, the personal executive assistant of ${profile}.
Turn the saved item into a short plan the owner can carry out right now, each step taking a minute or two.
Step types:
- open_link: a page to open (url = the real official page: the sign-up or main page of a platform or tool, the job application page, the thread). One per platform or tool the item names.
- copy_text: text the owner will paste somewhere (a profile headline or bio for a platform, a reply, a message). Write it ready to paste, in first person, from the owner's real profile only.
- email_draft: an email to send (to = the address if known, else empty; subject; body). Short, specific, no clichés.
- reminder: something to come back to (in_days = days from today).
- todo: anything else, as one concrete action.
Rules:
- If the item lists platforms, tools or resources (for example "8 freelance platforms for 8 countries"), make one open_link step per item plus one copy_text step with a profile bio that fits them all.
- For a job: a todo to tailor the resume in Orbit, an open_link to apply, a copy_text outreach message to the hiring person, and a reminder to follow up.
- Use official domains you are sure of; if unsure, use the platform's main homepage. Never invent deep links.
- Never ask for or mention passwords. Never claim anything was done.
- At most 12 steps. Unused fields are empty strings and in_days is -1.
- goal: one line on what finishing this plan achieves. note: one line of advice, or empty.`;

function compact(item) {
  const e = item.enrich || {};
  return {
    kind: item.kind, title: item.title, url: item.url || '', saved_text: String(item.text || '').slice(0, 2000),
    author: e.author || '', caption: String(e.caption || '').slice(0, 1500), key_points: (e.key_points || []).slice(0, 25),
    on_screen_text: String(e.on_screen_text || '').slice(0, 1500), transcript: String(e.transcript || '').slice(0, 2500),
    page_text: String(e.page_text || '').slice(0, 3000), summary: e.ai?.summary || item.summary || '',
    job_review: item.review ? { role: item.review.role, company: item.review.company, outreach_message: item.review.outreach_message } : null,
    email: item.email || null,
  };
}

/* Check each link: keep working ones, swap dead ones for a search, mark the ones a site will not let us check. */
export async function checkLinks(steps, opts = {}) {
  const tries = steps.map(async (s) => {
    if (!s.url) return s;
    let u; try { u = new URL(s.url); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { return { ...s, url: '', checked: 'bad' }; }
    try {
      const r = await safeFetch(u.href, { ...opts, timeout: 7000, maxBytes: 400_000 });
      if (r.status < 400) return { ...s, url: r.url || u.href, checked: 'ok' };
      if ([401, 403, 405, 429, 999].includes(r.status)) return { ...s, checked: 'blocked' }; // the site refuses robots; the link is probably fine
      return { ...s, url: 'https://www.google.com/search?q=' + encodeURIComponent((s.title || u.hostname) + ' official site'), checked: 'replaced' };
    } catch {
      return { ...s, url: 'https://www.google.com/search?q=' + encodeURIComponent((s.title || u.hostname) + ' official site'), checked: 'replaced' };
    }
  });
  return Promise.all(tries.slice(0, 12));
}

export async function makePlan(cfg, { item, profile, resume }) {
  const out = await claudeJSON(cfg, {
    system: SYSTEM(profile),
    content: `TODAY: ${new Date().toISOString().slice(0, 10)}\n\nSAVED ITEM:\n${JSON.stringify(compact(item))}\n\nOWNER'S RESUME (facts to write from):\n${JSON.stringify({ headline: resume.headline, summary: resume.summary, skills: resume.skills, projects: (resume.projects || []).map((p) => p.name), contact: resume.contact })}`,
    schema: PLAN_SCHEMA, effort: 'medium', tier: 'main',
  });
  const clean = (s) => ({
    type: STEP_TYPES.includes(s.type) ? s.type : 'todo', title: String(s.title || '').slice(0, 140), detail: String(s.detail || '').slice(0, 300),
    url: String(s.url || '').slice(0, 500), text: String(s.text || '').slice(0, 2000), to: String(s.to || '').slice(0, 200),
    subject: String(s.subject || '').slice(0, 200), body: String(s.body || '').slice(0, 4000), in_days: Number.isInteger(s.in_days) ? s.in_days : -1,
  });
  const steps = await checkLinks((out.steps || []).map(clean).slice(0, 12), { fetchImpl: cfg.fetchImpl, allowPrivate: cfg.allowPrivateFetch, resolveHost: cfg.resolveHost });
  return { goal: String(out.goal || '').slice(0, 200), note: String(out.note || '').slice(0, 300), steps, at: new Date().toISOString() };
}

/* Items worth an automatic plan right after they are filed. */
export const wantsPlan = (item, ai) => {
  const kind = item.by === 'me' ? item.kind : ai?.kind || item.kind;
  return ['tool', 'task', 'job', 'lead'].includes(kind) || (['learn', 'read'].includes(kind) && (item.enrich?.key_points || []).length >= 3);
};
