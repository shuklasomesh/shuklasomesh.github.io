// Resume: one master resume as data, a fixed template in the browser, and per-job tailored copies.
// Tailoring may only change wording and order. Code (not the prompt) enforces that:
// names, companies, roles, dates, links and education never change, no skill appears that the master
// does not have, and no number appears that the master does not contain.
import crypto from 'node:crypto';
import { claudeJSON } from './ai.mjs';

/* ---------------- shape ---------------- */
const str = (s, n = 2000) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const id = (p, i) => `${p}${i + 1}`;

export function normalizeResume(r = {}) {
  return {
    name: str(r.name, 80),
    headline: str(r.headline, 160),
    contact: (r.contact || []).map((c) => str(c, 120)).filter(Boolean).slice(0, 6),
    summary: str(r.summary, 900),
    skills: (r.skills || []).map((s) => ({ label: str(s.label, 40), items: str(s.items, 400) })).filter((s) => s.label && s.items).slice(0, 10),
    experience: (r.experience || []).map((e, i) => ({
      id: str(e.id, 20) || id('e', i), role: str(e.role, 120), org: str(e.org, 140), when: str(e.when, 60),
      bullets: (e.bullets || []).map((b) => str(b, 400)).filter(Boolean).slice(0, 8),
    })).slice(0, 8),
    projects: (r.projects || []).map((p, i) => ({ id: str(p.id, 20) || id('p', i), name: str(p.name, 120), text: str(p.text, 500) })).filter((p) => p.name).slice(0, 10),
    education: (r.education || []).map((e) => ({ degree: str(e.degree, 140), school: str(e.school, 160), when: str(e.when, 60) })).slice(0, 4),
    certs: str(r.certs, 500),
  };
}

const RESUME_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['name', 'headline', 'contact', 'summary', 'skills', 'experience', 'projects', 'education', 'certs'],
  properties: {
    name: { type: 'string' }, headline: { type: 'string' }, contact: { type: 'array', items: { type: 'string' } }, summary: { type: 'string' },
    skills: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label', 'items'], properties: { label: { type: 'string' }, items: { type: 'string' } } } },
    experience: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['role', 'org', 'when', 'bullets'], properties: { role: { type: 'string' }, org: { type: 'string' }, when: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } } } } },
    projects: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'text'], properties: { name: { type: 'string' }, text: { type: 'string' } } } },
    education: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['degree', 'school', 'when'], properties: { degree: { type: 'string' }, school: { type: 'string' }, when: { type: 'string' } } } },
    certs: { type: 'string' },
  },
};

/* A PDF (base64) or pasted text -> master resume data. Copies the content; does not improve it. */
export async function importResume(cfg, { pdfBase64, text }) {
  const content = pdfBase64
    ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 } }, { type: 'text', text: 'Convert this resume into the JSON structure.' }]
    : `Convert this resume into the JSON structure.\n\n${String(text).slice(0, 30000)}`;
  const out = await claudeJSON(cfg, {
    system: 'You convert a resume into structured data. Copy the wording exactly; do not rewrite, improve, shorten or add anything. Put phone, email, location and profile links in contact. Skills: keep the groups the resume uses (label = group name, items = comma-separated list as written). Every experience entry keeps all its bullets. Projects: name plus one line of text. certs: all certifications on one line.',
    content, schema: RESUME_SCHEMA, effort: 'low',
  });
  return normalizeResume(out);
}

/* ---------------- job review ---------------- */
const REVIEW_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['role', 'company', 'location', 'work_mode', 'seniority', 'must_have', 'nice_to_have', 'fit_score', 'verdict', 'verdict_reason', 'matched', 'gaps', 'what_to_submit', 'resume_changes', 'cover_note', 'outreach_message', 'questions_to_expect', 'red_flags', 'jd_was_complete'],
  properties: {
    role: { type: 'string' }, company: { type: 'string' }, location: { type: 'string' }, work_mode: { type: 'string', enum: ['remote', 'hybrid', 'onsite', 'unknown'] }, seniority: { type: 'string' },
    must_have: { type: 'array', items: { type: 'string' } }, nice_to_have: { type: 'array', items: { type: 'string' } },
    fit_score: { type: 'integer' }, verdict: { type: 'string', enum: ['apply', 'stretch', 'skip'] }, verdict_reason: { type: 'string' },
    matched: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['requirement', 'evidence'], properties: { requirement: { type: 'string' }, evidence: { type: 'string' } } } },
    gaps: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['requirement', 'how_to_handle'], properties: { requirement: { type: 'string' }, how_to_handle: { type: 'string' } } } },
    what_to_submit: { type: 'array', items: { type: 'string' } },
    resume_changes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['where', 'change', 'why'], properties: { where: { type: 'string' }, change: { type: 'string' }, why: { type: 'string' } } } },
    cover_note: { type: 'string' }, outreach_message: { type: 'string' },
    questions_to_expect: { type: 'array', items: { type: 'string' } }, red_flags: { type: 'array', items: { type: 'string' } },
    jd_was_complete: { type: 'boolean' },
  },
};

const HONEST = 'Never invent experience, skills, employers, numbers or results. Use only what is in the candidate resume. If a requirement is missing, say it is a gap and how to handle it honestly (a related project, learning it, or addressing it in the note).';

export async function reviewJob(cfg, { resume, jd, url, source }) {
  const out = await claudeJSON(cfg, {
    system: `You are a blunt, practical career coach helping a developer decide whether to apply to a job and how to win it.
${HONEST}
Scoring: fit_score 0-100 for real chances of getting an interview. verdict "apply" (good fit), "stretch" (worth it, with a plan for the gaps) or "skip" (wrong level, stack or location; say why).
what_to_submit: the concrete list for this application (resume version, cover note or not, portfolio links that matter, answers to their questions, GitHub repos to point at).
resume_changes: specific edits to the candidate's real resume for this job (which bullet to lead with, which wording to mirror from the JD, which project to move up). Only rewordings and reorderings of true content.
cover_note: 120-180 words, first person, specific to this company, no clichés, ends with a simple ask.
outreach_message: a short direct message (under 70 words) to the founder or hiring manager who posted it.
questions_to_expect: likely interview questions for this role.
red_flags: anything worrying in the post (unpaid trial work, vague pay, unrealistic scope). Empty if none.
jd_was_complete: false if the job text is too short to judge properly.`,
    content: `JOB POST${url ? ` (${url})` : ''}${source ? ` from ${source}` : ''}:\n${String(jd).slice(0, 15000)}\n\nCANDIDATE RESUME (JSON):\n${JSON.stringify(resume)}`,
    schema: REVIEW_SCHEMA, effort: 'medium',
  });
  out.fit_score = Math.max(0, Math.min(100, out.fit_score | 0));
  out.reviewed_at = new Date().toISOString();
  return out;
}

/* ---------------- tailoring ---------------- */
const TAILOR_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['headline', 'summary', 'skills', 'experience', 'project_order', 'projects', 'notes'],
  properties: {
    headline: { type: 'string' }, summary: { type: 'string' },
    skills: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label', 'items'], properties: { label: { type: 'string' }, items: { type: 'string' } } } },
    experience: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'bullets'], properties: { id: { type: 'string' }, bullets: { type: 'array', items: { type: 'string' } } } } },
    project_order: { type: 'array', items: { type: 'string' } },
    projects: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'text'], properties: { id: { type: 'string' }, text: { type: 'string' } } } },
    notes: { type: 'array', items: { type: 'string' } },
  },
};

export async function tailorResume(cfg, { master, current, jd, review, instructions }) {
  const base = current || master;
  const edits = await claudeJSON(cfg, {
    system: `You tailor a developer's resume to one job. The layout is fixed, so you only change wording and order.
${HONEST}
Rules:
- headline and summary: rewrite to match the job, using only true content.
- skills: same labels; within each label, put the skills this job asks for first. You may drop irrelevant ones. Never add a skill the resume does not list.
- experience: for each id, rewrite bullets to mirror the job's language where true; put the most relevant bullet first. Same number of bullets or fewer. Keep every number exactly as written.
- project_order: project ids, most relevant first; you may leave out weak ones but keep at least 3 when there are 3 or more.
- projects: rewritten one-line text per id, true content only.
- Keep the total length the same or shorter, so it still fits one page.
- notes: short notes to the candidate on what you changed and anything they should do by hand.
${instructions ? `The candidate's own instruction (follow it unless it breaks the rules above): ${instructions}` : ''}`,
    content: `JOB:\n${String(jd || '').slice(0, 12000)}\n\n${review ? `REVIEW OF THIS JOB:\n${JSON.stringify({ must_have: review.must_have, resume_changes: review.resume_changes })}\n\n` : ''}CURRENT RESUME (JSON, ids are fixed):\n${JSON.stringify(base)}`,
    schema: TAILOR_SCHEMA, effort: 'medium',
  });
  return applyTailor(master, base, edits);
}

/* Apply edits on top of `base`, checked against the `master` facts. Returns { resume, warnings, notes }. */
export function applyTailor(master, base, edits) {
  const warnings = [];
  const out = structuredClone(base);
  // every number in new text must be a whole number that the master already contains (ids excluded)
  const num = (s) => (String(s).match(/\d[\d,.]*\+?%?/g) || []).map((n) => n.replace(/[.,]+$/, '').replace(/,/g, ''));
  const { experience: mx, projects: mp, ...rest } = master;
  const masterNumbers = new Set(num(JSON.stringify([rest, mx.map(({ id: _i, ...e }) => e), mp.map(({ id: _i, ...p }) => p)])));
  const numbersOk = (s) => num(s).every((n) => masterNumbers.has(n) || masterNumbers.has(n.replace(/[+%]$/, '')));
  const keep = (label, next, prev) => {
    if (!next || !next.trim()) return prev;
    if (!numbersOk(next)) { warnings.push(`${label}: kept the original, the new text had a number that is not in your resume`); return prev; }
    return str(next, 900);
  };

  out.headline = keep('Headline', edits.headline, base.headline);
  out.summary = keep('Summary', edits.summary, base.summary);

  // skills: only items that exist in the master, under the same label
  const masterItems = new Map(master.skills.map((s) => [s.label.toLowerCase(), new Set(s.items.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))]));
  const allMaster = new Set([...masterItems.values()].flatMap((s) => [...s]));
  const newSkills = [];
  for (const s of edits.skills || []) {
    const known = masterItems.get(String(s.label).toLowerCase()); if (!known) continue;
    const items = String(s.items).split(',').map((x) => x.trim()).filter(Boolean);
    const okItems = items.filter((x) => known.has(x.toLowerCase()) || allMaster.has(x.toLowerCase()));
    const dropped = items.filter((x) => !okItems.includes(x));
    if (dropped.length) warnings.push(`Skills: left out ${dropped.join(', ')} (not in your master resume)`);
    if (okItems.length) newSkills.push({ label: master.skills.find((m) => m.label.toLowerCase() === String(s.label).toLowerCase()).label, items: okItems.join(', ') });
  }
  if (newSkills.length) out.skills = newSkills;

  // experience: same entries, locked role/org/when, bullet count never grows
  for (const e of out.experience) {
    const m = master.experience.find((x) => x.id === e.id);
    if (m) { e.role = m.role; e.org = m.org; e.when = m.when; }
    const ed = (edits.experience || []).find((x) => x.id === e.id);
    if (!ed || !ed.bullets?.length) continue;
    const limit = Math.max(1, (m || e).bullets.length);
    e.bullets = ed.bullets.slice(0, limit).map((b, i) => keep(`${e.org} bullet ${i + 1}`, b, e.bullets[i] ?? (m?.bullets[i] || ''))).filter(Boolean);
  }

  // projects: order and text; names locked to the master
  const byId = new Map(master.projects.map((p) => [p.id, p]));
  const order = (edits.project_order || []).filter((pid, i, a) => byId.has(pid) && a.indexOf(pid) === i);
  const minKeep = Math.min(3, master.projects.length);
  if (order.length >= minKeep) {
    out.projects = order.map((pid) => {
      const cur = base.projects.find((p) => p.id === pid) || byId.get(pid);
      const ed = (edits.projects || []).find((x) => x.id === pid);
      return { id: pid, name: byId.get(pid).name, text: ed ? keep(`Project ${byId.get(pid).name}`, ed.text, cur.text) : cur.text };
    });
  }

  // never changed
  out.name = master.name; out.contact = master.contact; out.education = master.education; out.certs = master.certs;
  return { resume: normalizeResume(out), warnings, notes: (edits.notes || []).map((n) => str(n, 300)).slice(0, 8) };
}

export const newVersionId = () => 'v' + crypto.randomBytes(6).toString('hex');
