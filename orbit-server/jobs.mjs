// Daily jobs: fresh roles read straight from company career boards (Greenhouse, Lever, Ashby,
// SmartRecruiters: public, read-only APIs), matched to the person's resume with the ATS check in ats.mjs.
//
// Why company boards and not job sites: applications sent on a company's own careers page get more
// interviews than ones sent through job boards, and a role seen on the day it is posted is seen early.
// Orbit never applies for anyone. It finds, checks and prepares; the person presses Submit.
import crypto from 'node:crypto';
import { decode, htmlToText } from './fetchers.mjs';
import { atsCheck, titleFit, levelOf, resumeYears } from './ats.mjs';
import { resumeOf } from './pipeline.mjs';

const DAY = 86400e3, KEEP_DAYS = 30;
const fail = (status, message) => Object.assign(new Error(message), { status });

/* Companies whose boards answer today (checked 2026-12-11). People add more from any careers link. */
export const DEFAULT_BOARDS = [
  ['gh', 'razorpaysoftwareprivatelimited', 'Razorpay'], ['gh', 'groww', 'Groww'], ['lv', 'cred', 'CRED'], ['lv', 'paytm', 'Paytm'],
  ['sr', 'swiggy', 'Swiggy'], ['sr', 'freshworks', 'Freshworks'], ['gh', 'inmobi', 'InMobi'], ['gh', 'hackerrank', 'HackerRank'],
  ['ab', 'sarvam', 'Sarvam AI'], ['ab', 'atlan', 'Atlan'], ['lv', 'zeta', 'Zeta'], ['ab', 'spotdraft', 'SpotDraft'], ['gh', 'druva', 'Druva'],
  ['gh', 'mongodb', 'MongoDB'], ['gh', 'databricks', 'Databricks'], ['gh', 'stripe', 'Stripe'], ['gh', 'cloudflare', 'Cloudflare'], ['gh', 'gitlab', 'GitLab'],
  ['gh', 'elastic', 'Elastic'], ['gh', 'twilio', 'Twilio'], ['gh', 'coinbase', 'Coinbase'], ['gh', 'airbnb', 'Airbnb'], ['gh', 'figma', 'Figma'],
  ['ab', 'notion', 'Notion'], ['ab', 'ramp', 'Ramp'], ['gh', 'vercel', 'Vercel'], ['ab', 'supabase', 'Supabase'], ['ab', 'linear', 'Linear'],
  // remote job sites with an open feed; each role links back to the site it came from
  ['ww', 'remote-programming-jobs', 'We Work Remotely'], ['ww', 'remote-back-end-programming-jobs', 'We Work Remotely'], ['ww', 'remote-full-stack-programming-jobs', 'We Work Remotely'], ['rm', 'software-dev', 'Remotive'],
].map(([ats, slug, company]) => ({ key: `${ats}:${slug}`, company }));
const ATS_NAME = { gh: 'Greenhouse', lv: 'Lever', ab: 'Ashby', sr: 'SmartRecruiters', ww: 'We Work Remotely', rm: 'Remotive' };
const SITES = ['ww', 'rm']; // many companies on one site, so the company is read from each role

/* a careers link -> which board it is */
export function boardFromUrl(raw) {
  let u; try { u = new URL(String(raw).trim()); } catch { return null; }
  const host = u.hostname.toLowerCase(); const seg = u.pathname.split('/').filter(Boolean);
  const slug = (seg[0] || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!slug) {
    const q = u.searchParams.get('for'); // boards.greenhouse.io/embed/job_board?for=acme
    return q && /greenhouse\.io$/.test(host) ? { ats: 'gh', slug: q.toLowerCase() } : null;
  }
  if (/(^|\.)greenhouse\.io$/.test(host)) return { ats: 'gh', slug: slug === 'embed' ? (u.searchParams.get('for') || '').toLowerCase() : slug };
  if (/^jobs(\.eu)?\.lever\.co$/.test(host)) return { ats: 'lv', slug };
  if (host === 'jobs.ashbyhq.com') return { ats: 'ab', slug };
  if (/^(jobs|careers)\.smartrecruiters\.com$/.test(host)) return { ats: 'sr', slug };
  return null;
}

/* ---------------- reading a board ---------------- */
const API = {
  gh: (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`,
  lv: (s) => `https://api.lever.co/v0/postings/${s}?mode=json`,
  ab: (s) => `https://api.ashbyhq.com/posting-api/job-board/${s}`,
  sr: (s) => `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=100`,
  ww: (s) => `https://weworkremotely.com/categories/${s}.rss`,
  rm: (s) => `https://remotive.com/api/remote-jobs?category=${s}&limit=50`,
};
const iso = (v) => { const d = new Date(typeof v === 'string' && /^\d+$/.test(v) ? +v : v); return isNaN(d) ? null : d.toISOString(); };
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const plain = (html) => htmlToText(decode(String(html || ''))).replace(/\n{3,}/g, '\n\n').trim();
const remoteWords = (s) => /\bremote\b|work from home|wfh|anywhere/i.test(String(s || ''));

function normalize(ats, slug, company, x) {
  const board = `${ats}:${slug}`;
  if (ats === 'gh') {
    const loc = clip(x.location?.name, 160);
    return { id: `${board}:${x.id}`, board, company: clip(x.company_name || company, 80), title: clip(x.title, 160), location: loc, remote: remoteWords(loc),
      url: x.absolute_url || '', apply_url: x.absolute_url || '', posted_at: iso(x.first_published || x.updated_at), text: '' };
  }
  if (ats === 'lv') {
    const c = x.categories || {}; const loc = clip([c.location, ...(c.allLocations || []).filter((l) => l !== c.location)].filter(Boolean).join(' · '), 160);
    const text = [x.descriptionPlain, ...(x.lists || []).map((l) => `${l.text}\n${plain(l.content)}`), x.additionalPlain].filter(Boolean).join('\n\n');
    return { id: `${board}:${x.id}`, board, company: clip(company, 80), title: clip(x.text, 160), location: loc, remote: x.workplaceType === 'remote' || remoteWords(loc),
      url: x.hostedUrl || '', apply_url: x.applyUrl || x.hostedUrl || '', posted_at: iso(x.createdAt), text: text.slice(0, 20000) };
  }
  if (ats === 'ab') {
    const loc = clip([x.location, ...(x.secondaryLocations || []).map((s) => s.location)].filter(Boolean).join(' · '), 160);
    return { id: `${board}:${x.id}`, board, company: clip(company, 80), title: clip(x.title, 160), location: loc, remote: !!x.isRemote || /remote/i.test(x.workplaceType || ''),
      url: x.jobUrl || '', apply_url: x.applyUrl || x.jobUrl || '', posted_at: iso(x.publishedAt), text: String(x.descriptionPlain || '').slice(0, 20000), listed: x.isListed !== false };
  }
  if (ats === 'rm') {
    const loc = clip(x.candidate_required_location, 160); return { id: `${board}:${x.id}`, board, company: clip(x.company_name, 80), title: clip(x.title, 160), location: loc ? 'Remote, ' + loc : 'Remote', remote: true, url: x.url || '', apply_url: x.url || '', posted_at: iso(x.publication_date + 'Z'), text: plain(x.description).slice(0, 12000) };
  }
  if (ats === 'ww') {
    const t = (n) => decode((x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`)) || [])[1] || '').replace(/^<!\[CDATA\[|\]\]>$/g, '').trim(); const [who, ...role] = t('title').split(': '); const link = (t('link') || t('guid')).split('?')[0]; const loc = clip(t('region'), 160);
    return { id: `${board}:${link.split('/').pop().slice(0, 120)}`, board, company: clip(role.length ? who : company, 80), title: clip(role.join(': ') || who, 160), location: loc ? 'Remote, ' + loc : 'Remote', remote: true, url: link, apply_url: link, posted_at: iso(t('pubDate')), text: plain(t('description')).slice(0, 12000) };
  }
  // SmartRecruiters
  const loc = clip(x.location?.fullLocation || [x.location?.city, x.location?.country].filter(Boolean).join(', '), 160);
  const url = `https://jobs.smartrecruiters.com/${x.company?.identifier || slug}/${x.id}`;
  return { id: `${board}:${x.id}`, board, company: clip(x.company?.name && x.company.name !== x.company.name.toUpperCase() ? x.company.name : company, 80), title: clip(x.name, 160),
    location: loc, remote: !!x.location?.remote, url, apply_url: url, posted_at: iso(x.releasedDate), text: '' };
}

async function getJSON(fetchImpl, url) {
  const r = await fetchImpl(url, { headers: { accept: 'application/json', 'user-agent': 'Orbit job finder (+https://aicoworkerr.si/orbit/)' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw fail(r.status, `${new URL(url).hostname} answered ${r.status}`);
  return /\.rss$/.test(url) ? { jobs: (await r.text()).split('<item>').slice(1).filter((x) => Date.parse((x.match(/<pubDate>([^<]+)/) || [])[1]) > Date.now() - KEEP_DAYS * DAY).slice(0, 40) } : r.json();
}

export async function readBoard(key, { fetchImpl = fetch, company = '' } = {}) {
  const [ats, slug] = key.split(':');
  if (!API[ats] || !slug) throw fail(400, 'unknown board ' + key);
  let data;
  try { data = await getJSON(fetchImpl, API[ats](slug)); }
  catch (e) { if (ats === 'lv' && e.status === 404) data = await getJSON(fetchImpl, `https://api.eu.lever.co/v0/postings/${slug}?mode=json`); else throw e; }
  const list = ats === 'lv' ? data : ats === 'sr' ? data.content : data.jobs;
  if (!Array.isArray(list)) throw fail(502, `${ATS_NAME[ats]} sent something unexpected`);
  const name = SITES.includes(ats) ? '' : company || (ats === 'gh' ? list[0]?.company_name : '') || slug;
  return list.map((x) => normalize(ats, slug, name, x)).filter((j) => j.title && j.posted_at && j.listed !== false);
}

/* the full text of one posting (Greenhouse and SmartRecruiters lists leave it out) */
export async function readPosting(job, { fetchImpl = fetch } = {}) {
  if (job.text) return job.text;
  const [ats, slug, ...rest] = job.id.split(':'); const id = rest.join(':');
  if (ats === 'gh') { const d = await getJSON(fetchImpl, `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${id}`); return plain(d.content).slice(0, 20000); }
  if (ats === 'sr') {
    const d = await getJSON(fetchImpl, `https://api.smartrecruiters.com/v1/companies/${slug}/postings/${id}`);
    const s = d.jobAd?.sections || {};
    return ['companyDescription', 'jobDescription', 'qualifications', 'additionalInformation'].map((k) => s[k] && `${s[k].title || ''}\n${plain(s[k].text)}`).filter(Boolean).join('\n\n').slice(0, 20000);
  }
  return '';
}

/* ---------------- keeping the shared pool fresh ---------------- */
const REFRESH_HOURS = 6;
function boardsFor(cfg) {
  if (cfg.jobBoards === 'off') return [];
  if (cfg.jobBoards) return String(cfg.jobBoards).split(',').map((s) => s.trim().split(':')).filter((p) => p.length >= 2).map(([a, s, ...c]) => ({ key: `${a}:${s}`, company: c.join(':') || s }));
  return DEFAULT_BOARDS;
}
export async function refreshBoards(ctx, now = new Date(), { limit = 3 } = {}) {
  const { repo, cfg } = ctx; const want = boardsFor(cfg);
  if (!repo.jobBoards || !want.length) return [];
  const have = await repo.jobBoards();
  if (have.length < want.length || want.some((b) => !have.find((h) => h.key === b.key))) await repo.jobBoardsAdd(want);
  const due = await repo.jobBoardsDue(new Date(now - REFRESH_HOURS * 3600e3).toISOString(), limit);
  const out = []; const since = new Date(now - KEEP_DAYS * DAY).toISOString();
  for (const b of due) {
    try {
      const jobs = (await readBoard(b.key, { fetchImpl: cfg.fetchImpl || fetch, company: b.company })).filter((j) => j.posted_at >= since);
      await repo.jobPoolAdd(jobs);
      await repo.jobBoardMark(b.key, { at: now.toISOString(), ok: true, n: jobs.length, company: b.company || jobs[0]?.company });
      out.push(`${b.key}:${jobs.length}`);
    } catch (e) {
      await repo.jobBoardMark(b.key, { at: now.toISOString(), ok: false, n: 0, error: clip(e.message, 200) });
      out.push(`${b.key}:error`);
    }
  }
  if (out.length && now.getUTCHours() === 3) await repo.jobPoolPrune(since);
  return out;
}

/* ---------------- what this person wants ---------------- */
export const JOB_PREFS = { on: true, roles: [], places: [], remote: true, exclude: [], min_score: 50, levels: [] };
const INDIA = ['india', 'bengaluru', 'bangalore', 'mumbai', 'pune', 'hyderabad', 'gurugram', 'gurgaon', 'noida', 'delhi', 'chennai', 'kolkata', 'ahmedabad', 'jaipur', 'indore', 'kochi', 'chandigarh', 'coimbatore', 'trivandrum', 'mohali'];
const PLACE_SYN = { bangalore: 'bengaluru', gurgaon: 'gurugram', bombay: 'mumbai', 'new delhi': 'delhi', ncr: 'delhi', 'delhi ncr': 'delhi' };
const placeKey = (s) => { const t = String(s).toLowerCase().trim(); return PLACE_SYN[t] || t; };
/* "Software Engineer (intern, then full-time)" is one role. Cut at its comma it became two that no job has. */
const plainRole = (r) => String(r || '').replace(/\([^()]*\)/g, ' ').replace(/\b(intern|trainee)\b/gi, ' ').replace(/\s+/g, ' ').trim();
export const goodRoles = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').replace(/\([^()]*\)/g, ' ').split(',')).map(plainRole).map((r) => (r.includes(')') && !r.includes('(') ? '' : r.replace(/\(.*$/, '').trim())).filter((r) => r.length > 1).map((r) => clip(r, 60)))];
export function cleanPrefs(b = {}) {
  const list = (v, n, len = 60) => (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => clip(x, len)).filter(Boolean).slice(0, n);
  return {
    on: b.on !== false, roles: goodRoles(b.roles).slice(0, 6), places: list(b.places, 8), remote: b.remote !== false, exclude: list(b.exclude, 12, 40),
    min_score: Math.max(30, Math.min(85, Number(b.min_score) || 50)), levels: list(b.levels, 4, 12).filter((l) => ['intern', 'junior', 'mid', 'senior', 'staff'].includes(l)),
  };
}
/* sensible first guesses from the resume, so the feed works before anyone opens settings */
export function guessPrefs(resume = {}) {
  const head = String(resume.headline || '').split(/[|,·•]/)[0].trim();
  const roles = goodRoles([head, ...(resume.experience || []).slice(0, 3).map((e) => e.role)]).slice(0, 4);
  const where = (resume.contact || []).join(' ').toLowerCase();
  const places = INDIA.some((c) => where.includes(c)) ? ['India'] : [];
  return { ...JOB_PREFS, roles, places };
}
export async function prefsFor(repo, uid, resume) {
  const saved = await repo.getSetting(uid, 'job_prefs', null);
  return saved ? { ...JOB_PREFS, ...saved, roles: goodRoles(saved.roles) } : guessPrefs(resume);
}

const ANYWHERE = /\b(anywhere|worldwide|global|globally|apac|asia)\b/;
function placeOk(job, p) {
  if (!p.places.length) return true;
  const loc = String(job.location).toLowerCase().replace(/bangalore/g, 'bengaluru').replace(/gurgaon/g, 'gurugram');
  const inMine = () => p.places.some((x) => { const k = placeKey(x); if (k === 'remote') return false; if (k === 'india') return INDIA.some((c) => loc.includes(c)); return loc.includes(k); });
  if (inMine()) return true;
  // "Remote - Colombia" or "Remote, US" is remote for that country only; plain "Remote" or "Remote, APAC" is fine
  const wantsRemote = p.remote || p.places.some((x) => placeKey(x) === 'remote');
  if (!job.remote || !wantsRemote) return false;
  const rest = loc.replace(/\b(remote|hybrid|work from home|wfh|distributed|fully)\b/g, '').replace(/[^a-z]+/g, ' ').trim();
  return !rest || ANYWHERE.test(loc);
}
function levelOk(title, years, p) {
  const l = levelOf(title);
  if (p.levels.length) return p.levels.includes(l);
  if (l === 'intern') return years < 1;
  if (l === 'staff') return years >= 6;
  if (l === 'senior') return years >= 2.5;
  return true;
}

/* ---------------- matching ---------------- */
const compact = (j, a) => ({
  id: j.id, company: j.company, title: j.title, location: j.location, remote: !!j.remote, url: j.url, apply_url: j.apply_url, posted_at: j.posted_at,
  ats: ATS_NAME[j.board.split(':')[0]] || '', score: a.score, band: a.band, confidence: a.confidence,
  have: a.must.have.slice(0, 6).map((x) => x.skill), missing: a.must.missing.slice(0, 5).map((x) => x.skill),
  mirror: a.mirror.slice(0, 3), knockouts: a.knockouts.map((k) => k.text), years: a.years,
});
export async function findMatches(ctx, uid, now = new Date(), { detailLimit = 12 } = {}) {
  const { repo, cfg } = ctx;
  let resume; try { resume = await resumeOf(repo, uid); } catch { return { need_resume: true, jobs: [] }; }
  const p = await prefsFor(repo, uid, resume);
  const state = await repo.getSetting(uid, 'job_state', { dismissed: [], saved: {} });
  const hide = new Set([...(state.dismissed || []), ...Object.keys(state.saved || {})]);
  const years = resumeYears(resume, now);
  const roles = p.roles.length ? p.roles : guessPrefs(resume).roles;
  const ex = p.exclude.map((w) => w.toLowerCase());
  const pool = await repo.jobPoolSince(new Date(now - 14 * DAY).toISOString(), 4000);

  const seen = new Set(); const once = (j) => { const k = `${j.company}|${j.title}|${j.location}`.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }; // the same role posted twice
  const near = pool.filter((j) => !hide.has(j.id) && placeOk(j, p) && levelOk(j.title, years, p) && !ex.some((w) => j.title.toLowerCase().includes(w)))
    .map((j) => ({ j, t: titleFit(j.title, roles) })).filter((x) => x.t >= 0.34)
    .sort((a, b) => b.t - a.t || b.j.posted_at.localeCompare(a.j.posted_at)).filter((x) => once(x.j)).slice(0, 40);

  const scored = []; let fetched = 0;
  for (const { j } of near) {
    let text = j.has_text ? (await repo.jobPoolGet(j.id))?.text || '' : '';
    if (!j.has_text) {
      if (fetched >= detailLimit) continue;
      fetched++;
      try { text = await readPosting(j, { fetchImpl: cfg.fetchImpl || fetch }); await repo.jobPoolSetText(j.id, text || ' '); } catch { continue; }
    }
    if (!text.trim()) continue;
    scored.push(compact(j, atsCheck({ resume, jd: text, title: j.title, location: j.location, prefs: p, now })));
  }
  const keep = scored.filter((x) => x.band !== 'blocked').sort((a, b) => b.score - a.score || b.posted_at.localeCompare(a.posted_at));
  const good = keep.filter((x) => x.score >= p.min_score);
  const jobs = (good.length >= 3 ? good : keep.slice(0, 5)).slice(0, 15);
  const prev = await repo.getSetting(uid, 'job_matches', null);
  const seenBefore = new Set((prev?.jobs || []).map((x) => x.id));
  for (const x of jobs) x.new = !seenBefore.has(x.id);
  const out = { at: now.toISOString(), checked: pool.length, near: near.length, read: fetched, prefs: p, jobs, more_coming: near.length > scored.length };
  await repo.setSetting(uid, 'job_matches', out);
  return out;
}

/* ---------------- the person's answers for application forms ---------------- */
export const APPLY_FIELDS = [
  ['full_name', 'Full name'], ['email', 'Email'], ['phone', 'Phone'], ['city', 'Current city'], ['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['portfolio', 'Portfolio'],
  ['years', 'Years of experience'], ['notice', 'Notice period'], ['current_ctc', 'Current CTC'], ['expected_ctc', 'Expected CTC'],
  ['work_auth', 'Work authorisation'], ['relocate', 'Open to relocate'], ['pronouns', 'Pronouns'],
];
export function guessProfile(resume = {}, now = new Date()) {
  const c = resume.contact || []; const find = (re) => c.find((x) => re.test(x)) || '';
  return {
    full_name: resume.name || '', email: find(/@/), phone: find(/\+?\d[\d\s-]{7,}/), city: find(/india|bengaluru|bangalore|mumbai|pune|delhi|hyderabad|indore|chennai|noida|gurugram/i).replace(/\s*\(.*\)\s*/, ''),
    linkedin: find(/linkedin\.com/i), github: find(/github\.com/i), portfolio: c.find((x) => /^(https?:\/\/)?[\w-]+\.[\w.-]+(\/\S*)?$/i.test(x) && !/linkedin|github|@/i.test(x)) || '',
    years: String(resumeYears(resume, now) || ''), notice: '', current_ctc: '', expected_ctc: '', work_auth: '', relocate: '', pronouns: '',
  };
}
const cleanProfile = (b = {}) => Object.fromEntries(APPLY_FIELDS.map(([k]) => [k, clip(b[k], 200)]));

/* ---------------- routes ---------------- */
const run = async (fn) => {
  try { return { status: 200, body: await fn() }; }
  catch (e) { return { status: e.status && e.status < 600 ? e.status : 500, body: { error: e.message } }; }
};
export async function jobsRoute(ctx, { p, M, uid, json }) {
  const { repo, cfg } = ctx;
  if (!p.startsWith('/api/jobs/')) return null;

  if (p === '/api/jobs/today' && M === 'GET') return run(async () => {
    const m = await repo.getSetting(uid, 'job_matches', null);
    const boards = repo.jobBoards ? await repo.jobBoards() : [];
    return { ...(m || { jobs: [] }), boards: { total: boards.length, ready: boards.filter((b) => b.fetched_at && b.ok).length } };
  });
  if (p === '/api/jobs/refresh' && M === 'POST') return run(async () => {
    const st = await repo.getSetting(uid, 'job_state', { dismissed: [], saved: {} });
    if (st.refreshed && Date.now() - Date.parse(st.refreshed) < 2 * 60_000) throw fail(429, 'Checked a minute ago. Try again in a couple of minutes.');
    await repo.setSetting(uid, 'job_state', { ...st, refreshed: new Date().toISOString() });
    await refreshBoards(ctx, new Date(), { limit: 4 });
    return findMatches(ctx, uid);
  });
  if (p === '/api/jobs/prefs' && M === 'GET') return run(async () => {
    let resume = null; try { resume = await resumeOf(repo, uid); } catch { /* no resume yet */ }
    return { prefs: await prefsFor(repo, uid, resume || {}), guessed: !(await repo.getSetting(uid, 'job_prefs', null)) };
  });
  if (p === '/api/jobs/prefs' && M === 'PUT') return run(async () => { const v = cleanPrefs(await json()); await repo.setSetting(uid, 'job_prefs', v); return { prefs: v }; });

  if (p === '/api/jobs/boards' && M === 'GET') return run(async () => ({ boards: (await repo.jobBoards()).map((b) => ({ key: b.key, company: b.company, ok: !!b.ok, n: b.n, fetched_at: b.fetched_at, error: b.error, mine: b.added_by === uid })) }));
  if (p === '/api/jobs/boards' && M === 'POST') return run(async () => {
    const b = await json(); const where = boardFromUrl(b.url);
    if (!where?.slug) throw fail(400, 'Paste a careers link from Greenhouse, Lever, Ashby or SmartRecruiters (for example jobs.lever.co/company).');
    const key = `${where.ats}:${where.slug}`;
    const jobs = await readBoard(key, { fetchImpl: cfg.fetchImpl || fetch, company: clip(b.company, 80) });
    const company = clip(b.company, 80) || jobs[0]?.company || where.slug;
    await repo.jobBoardsAdd([{ key, company, added_by: uid }]);
    const since = new Date(Date.now() - KEEP_DAYS * DAY).toISOString();
    const recent = jobs.filter((j) => j.posted_at >= since).map((j) => ({ ...j, company }));
    await repo.jobPoolAdd(recent);
    await repo.jobBoardMark(key, { at: new Date().toISOString(), ok: true, n: recent.length, company });
    return { key, company, open_roles: jobs.length, recent: recent.length };
  });

  if (p === '/api/jobs/profile' && M === 'GET') return run(async () => {
    let resume = {}; try { resume = await resumeOf(repo, uid); } catch { /* none yet */ }
    const saved = await repo.getSetting(uid, 'apply_profile', null);
    const profile = { ...guessProfile(resume), ...(saved || {}) };
    // your published page is your portfolio link on every form
    const pg = await repo.getSetting(uid, 'page', null);
    const page = pg?.published && pg.handle ? (cfg.pagesLive ? `https://${pg.handle}.${cfg.pageDomain || 'aicoworkerr.si'}` : '') : '';
    if (page && !profile.portfolio) profile.portfolio = page;
    return { fields: APPLY_FIELDS, profile, guessed: !saved, page };
  });
  if (p === '/api/jobs/profile' && M === 'PUT') return run(async () => { const v = cleanProfile(await json()); await repo.setSetting(uid, 'apply_profile', v); return { profile: v }; });

  let dp = p; try { dp = decodeURIComponent(p); } catch { /* keep as sent */ }
  const m = dp.match(/^\/api\/jobs\/([a-z]{2}:[\w.-]+:[\w-]+)\/(ats|save|dismiss)$/);
  if (m && M === 'GET' && m[2] === 'ats') return run(async () => {
    const j = await repo.jobPoolGet(m[1]); if (!j) throw fail(404, 'That job is no longer listed.');
    let text = j.text; if (!text?.trim()) { text = await readPosting({ ...j, text: '' }, { fetchImpl: cfg.fetchImpl || fetch }); await repo.jobPoolSetText(j.id, text || ' '); }
    const resume = await resumeOf(repo, uid);
    return { job: { id: j.id, company: j.company, title: j.title, location: j.location, url: j.url, apply_url: j.apply_url, posted_at: j.posted_at }, ats: atsCheck({ resume, jd: text, title: j.title, location: j.location, prefs: await prefsFor(repo, uid, resume) }) };
  });
  if (m && M === 'POST' && m[2] === 'dismiss') return run(async () => {
    const st = await repo.getSetting(uid, 'job_state', { dismissed: [], saved: {} });
    st.dismissed = [...new Set([m[1], ...(st.dismissed || [])])].slice(0, 2000);
    await repo.setSetting(uid, 'job_state', st);
    const mm = await repo.getSetting(uid, 'job_matches', null);
    if (mm) { mm.jobs = mm.jobs.filter((x) => x.id !== m[1]); await repo.setSetting(uid, 'job_matches', mm); }
    return { ok: true };
  });
  /* Save: the job becomes a normal Orbit job card (with the full posting), ready for the apply kit */
  if (m && M === 'POST' && m[2] === 'save') return run(async () => {
    const st = await repo.getSetting(uid, 'job_state', { dismissed: [], saved: {} });
    if (st.saved?.[m[1]] && (await repo.get(uid, st.saved[m[1]]))) return { item_id: st.saved[m[1]], existed: true };
    const j = await repo.jobPoolGet(m[1]); if (!j) throw fail(404, 'That job is no longer listed.');
    let text = j.text; if (!text?.trim()) text = await readPosting({ ...j, text: '' }, { fetchImpl: cfg.fetchImpl || fetch });
    const mm = await repo.getSetting(uid, 'job_matches', null); const hit = mm?.jobs?.find((x) => x.id === j.id);
    const now = new Date().toISOString();
    const item = {
      id: 'j' + crypto.randomBytes(8).toString('hex'), url: j.url, text: `${j.title} at ${j.company}`, title: `${j.title} · ${j.company}`, kind: 'job', source: 'daily jobs',
      summary: [j.location, hit ? `ATS check ${hit.score}/100` : ''].filter(Boolean).join(' · '),
      next_action: 'Open the apply kit, check the tailored resume, then apply on the company site',
      actions: ['Open the apply kit', 'Check the tailored resume', 'Apply on the company site', 'Send the note to the hiring manager', 'Mark it applied'],
      priority: hit && hit.score >= 75 ? 1 : 2, due: now.slice(0, 10), stage: 'saved', status: 'kept', tags: ['job'], by: 'jobs', done_steps: [], created_at: now,
      enrich: { status: 'done', at: now, platform: 'careers', author: j.company, title: j.title, page_text: String(text || '').slice(0, 20000), apply_url: j.apply_url, job_id: j.id, ats_score: hit?.score ?? null },
    };
    await repo.insertServer(uid, item);
    st.saved = { ...(st.saved || {}), [j.id]: item.id };
    await repo.setSetting(uid, 'job_state', st);
    if (mm) { mm.jobs = mm.jobs.filter((x) => x.id !== j.id); await repo.setSetting(uid, 'job_matches', mm); }
    return { item_id: item.id, item };
  });
  return null;
}

/* ---------------- once a day, per person ---------------- */
export async function dailyJobs(ctx, uid, now, notify) {
  const p = await ctx.repo.getSetting(uid, 'job_prefs', null);
  if (p && p.on === false) return 'jobs:off';
  const r = await findMatches(ctx, uid, now);
  if (r.need_resume) return 'jobs:no-resume';
  const fresh = r.jobs.filter((x) => x.new);
  if (fresh.length) {
    const best = fresh[0];
    await notify(ctx, uid, { title: `${fresh.length} new job${fresh.length > 1 ? 's' : ''} you fit`, body: fresh.slice(0, 3).map((x) => `• ${x.title} · ${x.company} (${x.score})`).join('\n') || `${best.title} at ${best.company}`, url: '/orbit/#jobs', tag: 'jobs' });
  }
  return 'jobs:' + fresh.length;
}
