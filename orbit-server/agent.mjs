// Orbit's own work, shared by the Cloudflare Worker and the Node server:
//   - saving from an iPhone Shortcut, Siri or any tool with the owner's key (no app needed)
//   - push notifications for reminders, the morning brief and ready follow-ups
//   - the apply kit (review + tailored resume in one go)
//   - follow-up drafts when an application goes quiet
//   - the radar scanning on its own, a weekly blog draft, and publishing posts to the portfolio
// Nothing is sent to another person on its own: email goes to Gmail Drafts, posts go to the owner's own site.
// (Outreach sends one email only when the owner presses Send on it; see outreach.mjs.)
import { claudeJSON, hasAI, transcribeVoice, explainAIError, geminiModel } from './ai.mjs';
import { readLink } from './fetchers.mjs';
import { wantsPlan } from './plan.mjs';
import { draftBlog, runRadar } from './radar.mjs';
import { resumeOf, isOwner } from './pipeline.mjs';
import { tailorResume, newVersionId } from './resume.mjs';
import { ingestKey } from './gmail.mjs';
import { sendPush, saveSubscription, vapidKeys } from './push.mjs';
import { crewTick, crewInbound } from './crew.mjs';
import { workTick } from './work.mjs';
import { squadTick } from './squad.mjs';
import { waTick } from './broadcast.mjs';
import { atsCheck } from './ats.mjs';
import { aloneSince, freeTick, lineUpArticle, lineUpMail, may, tapToken } from './free.mjs';
import { googleStart, googleStatus, googleDisconnect, googleSync, googleDraft, googleDrafts, googleReads, googleSend, googleConnected, saveClient } from './google.mjs';

const DAY = 864e5;
const open = (i) => !['done', 'archived'].includes(i.status);
const isJob = (i) => i.kind === 'job' || i.kind === 'lead';
const fail = (status, message) => Object.assign(new Error(message), { status });
const shift = (now, tz) => new Date(now.getTime() + tz * 60000);
export const localDay = (now, tz = 330) => shift(now, tz).toISOString().slice(0, 10);
const localHM = (now, tz = 330) => shift(now, tz).toISOString().slice(11, 16);
const addHM = (hm, min) => { const [h, m] = hm.split(':').map(Number); const t = Math.min(23 * 60 + 59, h * 60 + m + min); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const lastEvent = (i) => (i.timeline || []).reduce((a, e) => (!a || String(e.at) > String(a.at) ? e : a), null);

/* ---------------- settings ---------------- */
export const AGENT_DEFAULTS = { brief_on: true, brief_time: '09:00', tz_minutes: 330, followup_days: 5, radar_auto: true, blog_auto: true, blog_autopublish: false, mingle_on: true };
export async function agentSettings(repo, uid) { return { ...AGENT_DEFAULTS, ...(await repo.getSetting(uid, 'agent', {})) }; }
function cleanSettings(b = {}) {
  const s = {};
  for (const k of ['brief_on', 'radar_auto', 'blog_auto', 'blog_autopublish', 'mingle_on']) if (k in b) s[k] = !!b[k];
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.brief_time || ''))) s.brief_time = b.brief_time;
  if (Number.isInteger(b.tz_minutes) && Math.abs(b.tz_minutes) <= 840) s.tz_minutes = b.tz_minutes;
  if (Number.isInteger(b.followup_days) && b.followup_days >= 2 && b.followup_days <= 21) s.followup_days = b.followup_days;
  return s;
}

/* ---------------- notifications: push to every device, and Telegram when it is set up ---------------- */
export async function notify(ctx, uid, msg) {
  let n = 0; try { n += await (await import('./relay-places.mjs')).tellMe(ctx, uid, msg); } catch (e) { ctx.log?.('tell me: ' + e.message); }
  if (msg.act && ctx.sign) msg = { ...msg, act: await Promise.all(msg.act.map(async ({ label, ...x }) => ({ label, t: await tapToken(ctx, uid, x) }))) }; else if (msg.act) msg = { ...msg, act: undefined };
  try { n += await sendPush(ctx, uid, msg); } catch (e) { ctx.log?.('push: ' + e.message); }
  if (ctx.telegram && (await isOwner(ctx.repo, uid))) { try { await ctx.telegram.send([msg.title, msg.body].filter(Boolean).join('\n')); n++; } catch (e) { ctx.log?.('telegram: ' + e.message); } }
  return n;
}

/* ---------------- save with the owner's key: iPhone Shortcuts, Siri, Back Tap, anything that can POST ---------------- */
const TAKER = { job: 'Orbit', lead: 'Orbit', pain: 'Radar', idea: 'Builder', tool: 'Builder', learn: 'Builder', read: 'Builder' };
const bare = (u) => { try { const x = new URL(u); return x.hostname.replace(/^(www|m)\./, '') + x.pathname.replace(/^\/reels\//, '/reel/').replace(/\/+$/, '') + (x.searchParams.get('v') || ''); } catch { return u; } };
const flatten = (v) => (Array.isArray(v) ? v.map(flatten).join('\n') : v && typeof v === 'object' ? Object.values(v).map(flatten).join('\n') : String(v ?? ''));
export async function keyedCapture(ctx, { key, type, bytes }) {
  const uid = key && /^ok_[0-9a-f]{48}$/.test(key) ? await ctx.repo.userByIngestKey(key) : null;
  if (!uid) return { status: 401, body: { error: 'bad key', message: 'Orbit did not recognise this key. Copy it again from Orbit → Phone shortcuts.' } };
  const mime = String(type || '').split(';')[0].trim().toLowerCase();
  let text = '', source = 'shortcut';
  if (/^(audio|video)\//.test(mime)) {
    if (!ctx.cfg.geminiKey && !ctx.cfg.cfAI) return { status: 501, body: { error: 'voice needs the Gemini key', message: 'Voice notes need the Gemini key on the server.' } };
    text = (await transcribeVoice(ctx.cfg, { bytes, mime: mime === 'audio/x-m4a' || mime === 'audio/m4a' ? 'audio/mp4' : mime })).text || '';
    source = 'voice';
  } else {
    const raw = new TextDecoder().decode(bytes);
    if (mime === 'application/json') {
      let j; try { j = JSON.parse(raw); } catch { return { status: 400, body: { error: 'bad json', message: 'Orbit could not read that.' } }; }
      const named = j && typeof j === 'object' && !Array.isArray(j) ? [j.text, j.url, j.input].filter((x) => x != null) : [];
      text = flatten(named.length ? named : j);
      if (j?.voice) source = 'voice';
      if (j?.coworker) return crewInbound(ctx, uid, { coworker: j.coworker, text }); // work for one of their own coworkers
    } else if (mime === 'application/x-www-form-urlencoded') {
      const f = new URLSearchParams(raw); text = [f.get('text'), f.get('url'), f.get('input')].filter(Boolean).join('\n');
    } else text = raw;
  }
  text = text.trim().slice(0, 8000);
  if (!text) return { status: 400, body: { error: 'nothing to save', message: 'Nothing came through to save.' } };
  if (source === 'shortcut' && ctx.repo.setSetting) await ctx.repo.setSetting(uid, 'in_last', new Date().toISOString()); // the set-up screen waits for this
  // the same reel shared twice is one thing: say so instead of saving it again
  const had = source === 'shortcut' && /^https?:\/\/\S+$/.test(text) && ctx.repo.list ? (await ctx.repo.list(uid)).find((i) => i.url && bare(i.url) === bare(text)) : null;
  if (had) return { status: 200, body: { ok: true, message: `Your team already has this: ${had.title}`, items: [{ id: had.id, kind: had.kind, title: had.title, next_action: had.next_action }] } };
  const made = await ctx.capture(uid, text, source);
  const message = made.length === 1 ? `${TAKER[made[0].kind] || 'Orbit'} has it: ${made[0].title}` : `Your team has ${made.length} things to work on`;
  return { status: 201, body: { ok: true, message, items: made.map(({ id, kind, title, next_action }) => ({ id, kind, title, next_action })) } };
}

/* ---------------- apply kit: review + tailored resume in one go ---------------- */
export async function tailorFor({ repo, cfg }, uid, item, jdText, instructions) {
  const { updated_at, starter, ...master } = await resumeOf(repo, uid);
  const en = item?.enrich || {};
  const jd = jdText || [en.title, en.author, en.caption, en.page_text, item?.text].filter(Boolean).join('\n\n');
  if (!jd.trim()) throw fail(400, 'no job text to tailor for');
  const t = await tailorResume(cfg, { master, jd, review: item?.review, instructions });
  const label = [item?.review?.role, item?.review?.company].filter(Boolean).join(' · ') || item?.title || 'Tailored';
  return repo.addVersion(uid, { id: newVersionId(), item_id: item?.id, label, data: t.resume, notes: [...t.notes, ...t.warnings.map((w) => '⚠ ' + w)] });
}
export async function applyKit(ctx, uid, id, { jd_text, fresh } = {}) {
  const { repo, cfg } = ctx;
  if (!(await repo.get(uid, id))) throw fail(404, 'not found');
  if (!hasAI(cfg)) throw fail(501, 'The apply kit needs the Gemini key on the server.');
  let item = await repo.get(uid, id);
  const review = !item.review || jd_text ? await ctx.review(uid, id, jd_text) : item.review;
  item = await repo.get(uid, id);
  let version = !fresh && !jd_text && item.kit?.resume_version ? await repo.getVersion(uid, item.kit.resume_version) : null;
  if (!version) version = await tailorFor(ctx, uid, item, jd_text);
  await repo.patchServer(uid, id, { kit: { resume_version: version.id, at: new Date().toISOString() } });
  // the same rule-based check on both resumes, so "tailored" is something you can see and not a claim
  let match = null;
  try {
    const en = item.enrich || {}; const jd = jd_text || [en.caption, en.page_text, en.description, item.text].filter(Boolean).join('\n\n');
    if (jd.length >= 200) {
      const { updated_at, starter, ...master } = await resumeOf(repo, uid); const on = (resume) => atsCheck({ resume, jd, title: review?.role || item.title });
      const a = on(master), b = on(version.data);
      match = { before: a.score, after: b.score, have: b.must.have.map((x) => x.skill).slice(0, 12), missing: b.must.missing.map((x) => x.skill).slice(0, 8), knockouts: b.knockouts.map((k) => k.text).slice(0, 4), fixes: b.fixes.slice(0, 4) };
    }
  } catch (e) { ctx.log?.('match: ' + e.message); }
  return { review, resume_version: version.id, label: version.label, match, notes: version.notes || [] };
}

/* ---------------- follow-ups when an application goes quiet ---------------- */
const FU_SCHEMA = { type: 'object', additionalProperties: false, required: ['subject', 'body'], properties: { subject: { type: 'string' }, body: { type: 'string' } } };
function emailOf(item) {
  const pick = (s) => (String(s || '').match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []).find((e) => !/no-?reply|donotreply|notifications?@|mailer-daemon/i.test(e)) || '';
  return pick(item.email?.from) || pick(item.text);
}
export function followUpsDue(items, now, days) {
  return items.filter((i) => {
    if (!isJob(i) || !open(i)) return false;
    const last = lastEvent(i);
    return last && ['applied', 'messaged'].includes(last.type) && now - Date.parse(last.at) >= days * DAY && i.followup?.for !== last.at;
  });
}
async function writeFollowUp(ctx, uid, item, last) {
  const r = item.review || {}; const role = r.role || item.title; const company = r.company || '';
  const days = Math.max(1, Math.round((Date.now() - Date.parse(last.at)) / DAY));
  if (hasAI(ctx.cfg)) {
    try {
      return await claudeJSON(ctx.cfg, {
        tier: 'fast', schema: FU_SCHEMA, effort: 'low',
        system: `Write a short, polite follow-up from ${await ctx.profileFor(uid)} about a job they applied for or a message they sent. 50-90 words. Warm, direct, no pressure, no grovelling. Add one line of value from the matched points if any are given. End by asking for a quick reply. Never invent facts, names or numbers. Sign off with just the first name if one is given. subject: short and specific.`,
        content: JSON.stringify({ role, company, days_ago: days, how: last.type === 'messaged' ? 'a direct message' : 'an application', matched: (r.matched || []).slice(0, 2) }),
      });
    } catch (e) { ctx.log?.('follow-up AI: ' + e.message); }
  }
  return { subject: `Following up: ${role}${company ? ' at ' + company : ''}`, body: `Hi,\n\nI ${last.type === 'messaged' ? 'messaged you' : 'applied'} about the ${role} role ${days} days ago and wanted to check in. I'm still keen, and happy to share more about my work or jump on a short call.\n\nThanks for your time.` };
}
export async function runFollowUps(ctx, uid, now = new Date(), { limit = 3 } = {}) {
  const { repo } = ctx;
  const s = await agentSettings(repo, uid);
  const due = followUpsDue(await repo.list(uid), now, s.followup_days).slice(0, limit);
  const [direct, reads] = await Promise.all([googleDrafts(ctx, uid), googleReads(ctx, uid)]);
  for (const item of due) {
    const last = lastEvent(item);
    const out = await writeFollowUp(ctx, uid, item, last);
    const to = emailOf(item); const goes = reads ? await lineUpMail(ctx, uid, item, last, out, to, now).catch((e) => { ctx.log?.('follow-up: ' + e.message); return null; }) : null;
    if (goes) { await repo.patchServer(uid, item.id, { followup: { for: last.at, subject: String(out.subject).slice(0, 200), body: String(out.body).slice(0, 3000), to, drafted: false, alone: true, at: now.toISOString() } }); continue; }
    let drafted = false; if (direct) try { await googleDraft(ctx, uid, { to, subject: out.subject, body: out.body }); drafted = true; } catch (e) { ctx.log?.('gmail draft: ' + e.message); }
    await repo.patchServer(uid, item.id, { followup: { for: last.at, subject: String(out.subject).slice(0, 200), body: String(out.body).slice(0, 3000), to, drafted, at: now.toISOString() } });
    await notify(ctx, uid, { title: `Follow-up ready: ${item.review?.role || item.title}`, body: drafted ? 'It is in your Gmail drafts. Check it and send.' : 'Open it, read it, press Send.', url: `/orbit/?item=${item.id}`, tag: 'fu-' + item.id });
  }
  return due.length;
}

/* ---------------- the morning brief ---------------- */
export async function buildBrief(ctx, uid, now = new Date()) {
  const s = await agentSettings(ctx.repo, uid); const day = localDay(now, s.tz_minutes);
  const live = (await ctx.repo.list(uid)).filter(open);
  const today = live.filter((i) => i.kind !== 'pain' && !['offer', 'closed'].includes(i.stage)
      && ((i.status !== 'kept' && ((i.due && i.due <= day) || i.priority === 1)) || (i.remind_at && localDay(new Date(i.remind_at), s.tz_minutes) <= day)))
    .sort((a, b) => (a.priority || 3) - (b.priority || 3) || String(a.due || '9').localeCompare(String(b.due || '9')));
  const did = await aloneSince(ctx.repo, uid, now - DAY);
  const follow = live.filter((i) => i.followup && !i.followup.alone && lastEvent(i)?.at === i.followup.for);
  const interviews = live.filter((i) => isJob(i) && i.stage === 'interview');
  const radar = live.filter((i) => i.kind === 'pain' && now - Date.parse(i.created_at || 0) < DAY);
  const blogs = live.filter((i) => i.blog?.status === 'draft');
  const inbox = live.filter((i) => i.status === 'inbox').length;
  const jm = await ctx.repo.getSetting(uid, 'job_matches', null);
  const newJobs = jm && localDay(new Date(jm.at), s.tz_minutes) === day ? (jm.jobs || []).filter((x) => x.new).length : 0;
  const bits = [
    today.length && `${today.length} for today`, follow.length && `${follow.length} follow-up${follow.length > 1 ? 's' : ''} ready`,
    interviews.length && `${interviews.length} interview${interviews.length > 1 ? 's' : ''}`, radar.length && `${radar.length} new radar find${radar.length > 1 ? 's' : ''}`,
    newJobs && `${newJobs} new job${newJobs > 1 ? 's' : ''} you fit`, blogs.length && `${blogs.length} blog draft${blogs.length > 1 ? 's' : ''} to publish`, inbox && `${inbox} in the inbox`,
  ].filter(Boolean);
  const lines = today.slice(0, 3).map((i) => `• ${i.title}${i.next_action ? ' → ' + i.next_action : ''}`);
  return {
    at: now.toISOString(), day, title: today.length ? `Good morning. ${today.length} thing${today.length > 1 ? 's' : ''} today` : 'Good morning. A clear day',
    body: [did.length && `Done without you: ${did.slice(0, 3).map((x) => x.text).join('; ')}${did.length > 3 ? `; and ${did.length - 3} more` : ''}`, bits.join(' · ') || 'Nothing pressing. A good day to apply somewhere new.', ...lines].filter(Boolean).join('\n'),
    counts: { jobs: newJobs, today: today.length, followups: follow.length, interviews: interviews.length, radar: radar.length, blogs: blogs.length, inbox, alone: did.length },
    top: today.slice(0, 3).map((i) => i.id),
  };
}

/* ---------------- blog posts: draft, edit, publish to the portfolio ---------------- */
/* the address a reader can reach this person at */
const connectUrl = async (ctx, uid) => (await (await import('./studio.mjs')).doorsFor(ctx, uid)).find((d) => d.id === 'page')?.url || '';
export async function writeBlog(ctx, uid, item, { instructions, own } = {}) {
  const o = { cfg: ctx.cfg, item, profile: await ctx.profileFor(uid), portfolioUrl: ctx.cfg.portfolioUrl, connect: await connectUrl(ctx, uid), choose: !own && !item.site && (await isOwner(ctx.repo, uid)), instructions, product: item.site, own };
  let d = await draftBlog(o), seo; if (own) { // our own blog: counted by seo.mjs, and written once more when something is missing. The better one stays
    const { seoFaults } = await import('./seo.mjs'); const look = (x) => { x.markdown = own.tidy(x.markdown); return seoFaults(x.markdown, own); }; seo = look(d);
    if (seo.length) try { const e = await draftBlog({ ...o, repair: { markdown: d.markdown, faults: seo } }), left = look(e); if (left.length < seo.length) { d = e; seo = left; } } catch (e) { ctx.log?.('second draft: ' + e.message); }
  }
  const title = (d.markdown.match(/^title:\s*(.+)$/m) || [])[1] || item.title;
  const prev = item.blog || {};
  const blog = { status: 'draft', slug: prev.path ? prev.slug : d.slug, title, markdown: d.markdown, ...(seo ? { seo } : {}), at: new Date().toISOString(), ...(prev.path ? { path: prev.path, url: prev.url, published_at: prev.published_at } : {}) };
  await ctx.repo.patchServer(uid, item.id, { blog });
  return { ...blog, filename: d.filename };
}
const SERIES = ['backend', 'ai', 'product'];
export function checkPost(markdown) {
  const raw = String(markdown || '').replace(/\r\n?/g, '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw fail(400, 'The post needs its front matter (the --- block) at the top.');
  const fm = {};
  for (const line of m[1].split('\n')) { const k = line.match(/^([A-Za-z_]+):\s*(.*)$/); if (k) fm[k[1]] = k[2].trim().replace(/^["']|["']$/g, ''); }
  for (const key of ['title', 'description', 'date', 'series']) if (!fm[key]) throw fail(400, `The front matter is missing "${key}".`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fm.date)) throw fail(400, 'date must look like 2026-12-31.');
  if (!SERIES.includes(fm.series)) throw fail(400, 'series must be backend, ai or product.');
  if (m[2].trim().length < 400) throw fail(400, 'The post is too short to publish.');
  return { fm, body: m[2] };
}
export function asPublished(markdown, today) {
  let md = String(markdown).replace(/\r\n?/g, '\n');
  const end = md.indexOf('\n---', 4);
  let head = md.slice(0, end), rest = md.slice(end);
  head = /^draft:/m.test(head) ? head.replace(/^draft:.*$/m, 'draft: false') : head + '\ndraft: false';
  if (!/^date:\s*\d{4}-\d{2}-\d{2}/m.test(head)) head = head.replace(/^date:.*$/m, '') + `\ndate: ${today}`;
  return head.replace(/\n{2,}/g, '\n') + rest;
}
const b64utf8 = (s) => { const b = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(bin); };
const canPublish = async (ctx, uid) => !!ctx.cfg.githubToken || !!(await ctx.repo.getSetting(uid, 'keys', {})).github || (await import('./connect.mjs')).isConnected(ctx.repo, uid, 'github');
export const isOwnerOf = isOwner; export const ready = async (ctx, uid) => (await isOwner(ctx.repo, uid)) && (await canPublish(ctx, uid));
/* the way back for an article: its file leaves the site, the text stays here as a draft */
export async function unpublish(ctx, uid, id) {
  const { repo } = ctx; const { withKeys } = await import('./keys.mjs'); const cfg = await withKeys(ctx, uid); const item = await repo.get(uid, id); if (!(await isOwner(repo, uid)) || !cfg.githubToken || !item?.blog?.path) throw fail(409, 'This article cannot be taken down from here.');
  const at = `https://api.github.com/repos/${cfg.githubRepo || 'shuklasomesh/shuklasomesh.github.io'}/contents/${item.blog.path}`, headers = { authorization: 'Bearer ' + cfg.githubToken, accept: 'application/vnd.github+json', 'user-agent': 'orbit', 'content-type': 'application/json' }, go = cfg.githubFetch || fetch;
  const cur = await go(at + '?ref=main', { headers }); if (cur.status !== 404) { if (!cur.ok) throw fail(502, `GitHub said ${cur.status}.`); const r = await go(at, { method: 'DELETE', headers, body: JSON.stringify({ message: `Blog: take down ${item.blog.title}`, sha: (await cur.json()).sha, branch: 'main' }) }); if (!r.ok) throw fail(502, `GitHub refused to take it down (${r.status}).`); }
  const { path, url, published_at, commit, auto_shared, ...blog } = item.blog; await repo.patchServer(uid, id, { blog: { ...blog, status: 'draft' } });
}
export async function publishPost(ctx, uid, id, { markdown } = {}) {
  const { repo } = ctx; const { withKeys } = await import('./keys.mjs'); const cfg = await withKeys(ctx, uid);
  if (!(await isOwner(repo, uid))) throw fail(403, "Publishing goes to the site owner's blog only. Copy the post and publish it on your own blog.");
  if (!cfg.githubToken) throw fail(501, 'Connect GitHub first. One press, then Allow.');
  const item = await repo.get(uid, id); if (!item) throw fail(404, 'not found'); if (item.site) throw fail(409, `This article belongs on ${item.site.name}'s own website.`);
  const src = markdown || item.blog?.markdown; if (!src) throw fail(400, 'Write the draft first.');
  let md = asPublished(src, new Date().toISOString().slice(0, 10));
  // Writer works for the product blog. "for: somesh" in the draft sends the post to the portfolio instead.
  if (!/^for:/m.test(md.split('\n---')[0])) md = md.replace(/\n---(\n|$)/, '\nfor: aicoworkerr\n---$1');
  const { fm } = checkPost(md);
  const slug = String(fm.slug || item.blog?.slug || fm.title).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  if (!slug) throw fail(400, 'The post needs a title.');
  const path = item.blog?.path || `site/posts/${slug}.md`;
  const repoName = cfg.githubRepo || 'shuklasomesh/shuklasomesh.github.io';
  const gh = (p, init = {}) => (cfg.githubFetch || fetch)(`https://api.github.com/repos/${repoName}/contents/${p}`, {
    ...init, headers: { authorization: 'Bearer ' + cfg.githubToken, accept: 'application/vnd.github+json', 'user-agent': 'orbit', 'x-github-api-version': '2022-11-28', ...(init.body ? { 'content-type': 'application/json' } : {}) },
  });
  const cur = await gh(path + '?ref=main');
  let sha;
  if (cur.status === 200) {
    if (!item.blog?.path) throw fail(409, `Your site already has a post at ${path}. Change the title or add a different "slug:" line.`);
    sha = (await cur.json()).sha;
  } else if (cur.status !== 404) throw fail(502, `GitHub said ${cur.status}${cur.status === 401 ? ': the token is wrong or expired' : cur.status === 403 ? ': the token cannot write to the repository' : ''}.`);
  const put = await gh(path, { method: 'PUT', body: JSON.stringify({ message: `Blog: ${fm.title} (published from Orbit)`, content: b64utf8(md), branch: 'main', ...(sha ? { sha } : {}) }) });
  if (!put.ok) { const j = await put.json().catch(() => ({})); throw fail(502, `GitHub refused the post (${put.status}${j.message ? ': ' + j.message : ''}).`); }
  const j = await put.json();
  const fileSlug = fm.slug || path.split('/').pop().replace(/\.md$/, '');
  // a post for the portfolio is handed out under the portfolio's own address; it is the same page
  const url = `${(fm.for === 'somesh' && (await connectUrl(ctx, uid))) || cfg.portfolioUrl || 'https://aicoworkerr.si'}/blog/${fileSlug}/`;
  const blog = { ...(item.blog || {}), status: 'published', markdown: md, slug: fileSlug, title: fm.title, path, url, published_at: new Date().toISOString(), commit: j.commit?.sha || null };
  await repo.patchServer(uid, id, { blog });
  return { url, blog };
}
export const bestPain = (items) => items.filter((i) => i.kind === 'pain' && open(i) && !i.blog && i.enrich?.radar?.ask !== 'build')
  .sort((a, b) => (a.priority || 3) - (b.priority || 3) || (b.enrich?.radar?.comments || 0) - (a.enrich?.radar?.comments || 0))[0];

/* ---------------- the clock: called every few minutes; does at most one heavy job per call ---------------- */
/* Every account gets the clock. A different account goes first each time, and one heavy job (radar, a blog post,
   Gmail, a repair, follow-ups) per run keeps each run inside the free plan's limits. */
/* ---------------- coworkers: what each one did, in plain words ---------------- */
export const COWORKERS = [
  { key: 'jobs', name: 'Orbit', role: 'Job coworker', does: 'Finds new roles every morning on company career pages, checks each one against your resume, and gets the application ready. You press Submit.' },
  { key: 'radar', name: 'Radar', role: 'Finds people and problems', does: 'Finds people online describing a problem your skills or your product can solve, and drafts a reply that helps first.' },
  { key: 'inbox', name: 'Inbox', role: 'Brief, reminders, Gmail', does: 'Your morning brief, reminders, starred Gmail turned into tasks, and follow-up drafts when an application goes quiet.' },
  { key: 'builder', name: 'Builder', role: 'Makes first versions', does: 'Turns an idea into a page people can try, and visits the websites a reel or link talks about, so you get a decision instead of a list.' },
  { key: 'writer', name: 'Writer', role: 'Blog drafts', does: 'Drafts one blog post a week from what Radar found. You read it and publish it.' },
  { key: 'penny', name: 'Penny', role: 'Finds money in your chats', does: 'Reads WhatsApp chats you export and finds who still owes you, who was never answered and who is due to order again.' },
  { key: 'patch', name: 'Patch', role: 'Does your tech work', does: 'Reads your code, builds, logs and tools, finds the reason, and prepares the change for your yes.' },
  { key: 'relay', name: 'Relay', role: 'Runs your chat bots', does: 'Answers people on Discord, Telegram, WhatsApp, Slack and your website from what you told it, and brings you what it does not know.' },
  { key: 'mingle', name: 'Mingle', role: 'Joins conversations', does: 'Finds posts worth answering, writes the comment, and brings back what people say under your own posts. You say yes.' },
];
const plural = (n, w) => `${n} ${n === 1 ? w : /(ch|sh|s|x)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's'}`;
export function describeRun(tag) {
  const i = tag.indexOf(':'); const k = i < 0 ? tag : tag.slice(0, i); const v = i < 0 ? '' : tag.slice(i + 1); const n = Number(v);
  if (k === 'jobs') return n > 0 ? { who: 'jobs', text: `Found ${plural(n, 'new job')} you fit`, url: '/orbit/#jobs' } : v === '0' ? { who: 'jobs', text: 'Checked today\'s new roles; none above your bar', url: '/orbit/#jobs' } : null;
  if (k === 'brief') return { who: 'inbox', text: 'Sent your morning brief', url: '/orbit/#today' };
  if (k === 'followups' && n > 0) return { who: 'inbox', text: `Drafted ${plural(n, 'follow-up')} for quiet applications`, url: '/orbit/#jobs' };
  if (k === 'gmail' && n > 0) return { who: 'inbox', text: `Saved ${plural(n, 'starred email')} as tasks`, url: '/orbit/#inbox' };
  if (k === 'radar') return { who: 'radar', text: n > 0 ? `Found ${plural(n, 'problem')} you could solve` : 'Scanned; nothing worth your time this round', url: '/orbit/#radar' };
  if (k === 'clients') return n > 0 ? { who: 'radar', text: `Found ${n} ${n === 1 ? 'person who wants' : 'people who want'} something built`, url: '/orbit/#radar' } : null;
  if (k === 'outreach') { const r = v.split(',').filter((x) => x === 'reply').length, f = v.split(',').filter((x) => x === 'followup').length, ml = v.split(',').filter((x) => x === 'mail').length; return r || f || ml ? { who: 'radar', text: [ml && 'Wrote to a new customer', r && `${plural(r, 'reply')} came in`, f && `drafted ${plural(f, 'follow-up')}`].filter(Boolean).join(', '), url: '/orbit/#radar' } : null; }
  if (k === 'mingle') { const f = Number((/^found=(\d+)/.exec(v) || [])[1] || 0), a = Number((/^answers=(\d+)/.exec(v) || [])[1] || 0); return v === 'sent' ? { who: 'mingle', text: 'Joined a conversation', url: '/orbit/#mingle' } : f ? { who: 'mingle', text: `Wrote ${plural(f, 'comment')} for you to check`, url: '/orbit/#mingle' } : a ? { who: 'mingle', text: `Wrote ${plural(a, 'answer')} for people under your posts`, url: '/orbit/#mingle' } : null; }
  if (k === 'blog') return v === 'queued' ? { who: 'writer', text: 'Wrote an article. It goes out by itself unless you stop it', url: '/orbit/?hands=1' } : v === 'published' ? { who: 'writer', text: 'Published a blog post', url: '/orbit/#radar' } : v === 'draft' ? { who: 'writer', text: 'Drafted a blog post for you to read', url: '/orbit/#radar' } : null;
  return null;
}
export async function logActivity(repo, uid, tags, now = new Date()) {
  const add = tags.map(describeRun).filter(Boolean).map((x) => ({ ...x, at: now.toISOString() }));
  if (!add.length) return;
  const cur = await repo.getSetting(uid, 'activity', []);
  await repo.setSetting(uid, 'activity', [...add.reverse(), ...cur].slice(0, 80));
}
async function coworkerStatus(ctx, uid) {
  const { repo } = ctx; const s = await agentSettings(repo, uid);
  const jp = await repo.getSetting(uid, 'job_prefs', null); const jm = await repo.getSetting(uid, 'job_matches', null);
  const rl = await repo.getSetting(uid, 'radar_last', null); const op = await repo.getSetting(uid, 'outreach_profile', null);
  const act = await repo.getSetting(uid, 'activity', []);
  const last = (k) => act.find((a) => a.who === k) || null;
  const gmail = await googleConnected(ctx, uid).catch(() => false); const bots = await repo.settingsLike(uid, 'bot:');
  const on = { jobs: jp?.on !== false, radar: !!s.radar_auto, inbox: !!s.brief_on, writer: !!s.blog_auto, builder: true, mingle: !!s.mingle_on, relay: bots.some((b) => b.value.on), penny: true, patch: true };
  const note = {
    jobs: jm ? `${plural((jm.jobs || []).length, 'match')} waiting` : 'Starts tomorrow morning, or press Run now',
    radar: [rl ? `last scan read ${rl.checked} posts` : 'No scan yet', op?.offering ? `product mode: ${op.name || 'set up'}` : ''].filter(Boolean).join(' · '),
    inbox: [`brief at ${s.brief_time}`, gmail ? 'Gmail connected' : 'Gmail not connected'].join(' · '),
    builder: 'ready for an idea',
    mingle: (await repo.getSetting(uid, 'mingle', {})).go ? 'posts by itself' : 'shows you each comment',
    penny: 'ready for a chat', patch: (await may(repo, uid, 'fix')) ? 'opens pull requests by itself' : 'you say yes to each change',
    relay: bots.length ? plural(bots.length, 'bot') : 'No bot yet',
    writer: (await may(repo, uid, 'publish')) ? 'publishes by itself' : 'shows you first',
  };
  return COWORKERS.map((c) => ({ ...c, on: on[c.key], note: note[c.key], last: last(c.key) }));
}

export async function agentTick(ctx, now = new Date()) {
  const out0 = [];
  try { const { refreshBoards } = await import('./jobs.mjs'); const r = await refreshBoards(ctx, now); if (r.length) out0.push('boards:' + r.join(',')); } catch (e) { ctx.log?.('job boards: ' + e.message); }
  const ids = ctx.repo.userIds ? await ctx.repo.userIds() : [await ctx.repo.firstUserId()].filter((x) => x != null);
  const out = [...out0]; const first = Math.floor(now.getTime() / 300000) % Math.max(1, ids.length);
  for (let k = 0; k < ids.length; k++) {
    const uid = ids[(first + k) % ids.length];
    try {
      const d = await userTick(ctx, uid, now);
      await logActivity(ctx.repo, uid, d.filter((x) => !x.startsWith('jobs:')), now).catch(() => {});
      out.push(...d.map((x) => uid + ':' + x));
      if (d.some((x) => /^(radar|crew|blog|idea|patch|gmail|selfcheck|repair|jobs:[1-9]|followups:[1-9])/.test(x))) break;
    } catch (e) { ctx.log?.(`agent ${uid}: ${e.message}`); }
  }
  return out;
}
async function userTick(ctx, uid, now) {
  ctx = await (await import('./keys.mjs')).withBrain(ctx, uid, { background: true }); // nobody is waiting: leave the best models for people who are
  const { repo, cfg } = ctx;
  try { const { quietTick } = await import('./quiet.mjs'); await quietTick(ctx, uid, now, async (m) => (await import('./relay-places.mjs')).tellNow(ctx, uid, m)); } catch (e) { ctx.log?.('quiet: ' + e.message); }
  if (ctx.wakeCloud) try { const { cloudDue } = await import('./cloud.mjs'); if (await cloudDue(ctx, uid, +now)) await ctx.wakeCloud(uid); } catch (e) { ctx.log?.('cloud: ' + e.message); } // work for the browser runs beside everything else
  const s = await agentSettings(repo, uid);
  const hm = localHM(now, s.tz_minutes), day = localDay(now, s.tz_minutes);
  const st = await repo.getSetting(uid, 'agent_state', {});
  const mark = async (k, v) => { st[k] = v; await repo.setSetting(uid, 'agent_state', st); };
  const ago = (k) => (st[k] ? now - Date.parse(st[k]) : Infinity);

  // new jobs first thing in the morning, so the brief can count them
  const awake = hm >= '07:00' && hm <= '22:00';
  if ((st.jobs_day !== day && awake) || ago('jobs_at') >= 6 * 3600e3) { // and again every six hours, day and night
    if (awake) st.jobs_day = day; await mark('jobs_at', now.toISOString());
    const { dailyJobs } = await import('./jobs.mjs');
    try { const r = await dailyJobs(ctx, uid, now, awake ? notify : async () => {}); await logActivity(repo, uid, [r], now); if (/^jobs:[1-9]/.test(r)) return [r]; } catch (e) { ctx.log?.('daily jobs: ' + e.message); }
  }
  if (s.brief_on && st.brief_day !== day && hm >= s.brief_time && hm < addHM(s.brief_time, 180)) {
    await mark('brief_day', day);
    const b = await buildBrief(ctx, uid, now); await repo.setSetting(uid, 'brief', b);
    await notify(ctx, uid, { title: b.title, body: b.body, url: '/orbit/#today', tag: 'brief' });
    return ['brief'];
  }
  // people worth writing to: found, written, sent, answered. Every tick does one thing, so mails take their turn first when they waited nine minutes; otherwise the others push them aside all day
  const mails = async () => (await import('./mailroom.mjs')).connectTick({ ...ctx, notify }, uid, now).catch((e) => { ctx.log?.('connect: ' + e.message); return ''; });
  const mailed = now - Date.parse((await repo.getSetting(uid, 'mailroom_state', {})).tick || 0) >= 9 * 60_000; if (mailed) { const c = await mails(); if (c) return [c]; }
  // whole jobs: carry on what was waiting, start what repeats; and a WhatsApp round that paused for Meta's daily limit
  if (ctx.startWork) { const w = (await workTick(ctx, uid, { now, day, hm })) || (await squadTick(ctx, uid, { now, hm })) || (await waTick(ctx, uid, now)); if (w) return [w]; }
  // comments that were approved go out one by one; what people said under your posts comes in
  { const { mingleTick } = await import('./mingle.mjs'); const m = await mingleTick(ctx, uid, { now, day, hm, on: s.mingle_on }, notify).catch((e) => { ctx.log?.('mingle: ' + e.message); return ''; }); if (m) return [m]; }
  { const { carryTick } = await import('./carry.mjs'); const m = await carryTick({ ...ctx, notify }, uid, { now, day, hm }).catch((e) => { ctx.log?.('carry: ' + e.message); return ''; }); if (m) return [m]; } // what Radar found and Chief answered goes into the conversation through the browser
  { const { insightTick } = await import('./insight.mjs'); const i = await insightTick({ ...ctx, notify }, uid, { now, day, hm }).catch((e) => { ctx.log?.('insight: ' + e.message); return ''; }); if (i) return [i]; } // the morning look at their business
  { const { driveTick } = await import('./drive.mjs'); const d = await driveTick({ ...ctx, notify, driveWrite: async (u, w) => { const item = { id: crypto.randomUUID(), kind: 'idea', source: 'chief', title: String(w).slice(0, 120), text: w, summary: '', next_action: 'Read the article', status: 'kept', priority: 2, tags: ['post'], by: 'writer', done_steps: [], created_at: new Date().toISOString() }; await repo.insertServer(u, item); await writeBlog(ctx, u, item, {}); } }, uid, { now, day, hm }).catch((e) => { ctx.log?.('drive: ' + e.message); return ''; }); if (d) return [d]; } // each coworker's own goal, plan and next step
  { const { missionTick } = await import('./mission.mjs'); const m = await missionTick({ ...ctx, notify }, uid, { now, day, hm }).catch((e) => { ctx.log?.('mission: ' + e.message); return ''; }); if (m) return [m]; } // the goals that go on every day
  { const { growTick } = await import('./grow.mjs'); const g = await growTick(ctx, uid, { now, day, hm }, notify).catch((e) => { ctx.log?.('grow: ' + e.message); return ''; }); if (g) return [g]; } // the post of the day, and people worth talking to
  { const { chiefTick } = await import('./chief.mjs'); const c = await chiefTick(ctx, uid, { now, day, hm }, notify).catch((e) => { ctx.log?.('chief: ' + e.message); return ''; }); if (c) return [c]; } // the owner's plan of the day
  if (!mailed) { const c = await mails(); if (c) return [c]; }
  { const f = await freeTick(ctx, uid, now).catch((e) => { ctx.log?.('hands: ' + e.message); return ''; }); if (f) return [f]; } // what may go out without a yes
  await import('./relay.mjs').then((m) => m.relayTidy(ctx, uid, now)).catch((e) => ctx.log?.('relay: ' + e.message)); await import('./penny.mjs').then((m) => m.pennyTidy(ctx, uid, now)).catch((e) => ctx.log?.('penny: ' + e.message));
  { const { patchTick } = await import('./patch.mjs'); if (await patchTick(ctx, uid, now, notify).catch((e) => { ctx.log?.('patch: ' + e.message); return 0; })) return ['patch']; } // a job goes on when its page is closed
  { const { ideaTick } = await import('./idea.mjs'); const w = await ideaTick(ctx, uid, now).catch((e) => { ctx.log?.('idea: ' + e.message); return ''; }); if (w) return [w]; } // ideas they wrote down: the next coworker takes its turn
  { const { siteTick } = await import('./site.mjs'); const w = await siteTick(ctx, uid, now, notify).catch((e) => { ctx.log?.('site: ' + e.message); return ''; }); if (w) return [w]; } // their website: what was handed over goes on, and it is looked at again each week
  // the coworkers they made themselves, each on its own schedule
  if (hasAI(cfg)) { const c = await crewTick(ctx, uid, { now, day, hm }, notify); if (c) return [c]; }
  if (await repo.getSetting(uid, 'selfcheck_request', null)) {
    await repo.setSetting(uid, 'selfcheck_request', null);
    const r = await selfCheck(ctx, uid); return ['selfcheck:' + r.results.filter((x) => !x.ok).length + ' problems'];
  }
  if (ago('repair_at') >= 20 * 60_000) {
    await mark('repair_at', now.toISOString());
    const r = await repair(ctx, uid, now); if (r.length) return ['repair:' + r.join(',')];
  }
  if (ago('gmail_at') >= 10 * 60_000 && (await googleReads(ctx, uid))) {
    await mark('gmail_at', now.toISOString());
    const n = await googleSync(ctx, uid, { enqueue: ctx.enqueue });
    if (n) await notify(ctx, uid, { title: `${n} email${n > 1 ? 's' : ''} saved from Gmail`, body: 'Starred or labelled "orbit". Open Orbit to see the next step.', url: '/orbit/#inbox', tag: 'gmail' });
    return ['gmail:' + n];
  }
  if (ago('outreach_at') >= 10 * 60_000 && (await repo.getSetting(uid, 'outreach_profile', null))?.offering) {
    await mark('outreach_at', now.toISOString());
    await (await import('./console.mjs')).consoleTick(ctx, uid, now).catch((e) => ctx.log?.('search console: ' + e.message));
    const { outreachTick } = await import('./outreach.mjs');
    const d = await outreachTick(ctx, uid, now);
    if (d.length) return ['outreach:' + d.join(',')];
  }
  if (ago('numbers_at') >= 30 * 60_000) { // posts someone follows: one count per half hour, each post once a day
    await mark('numbers_at', now.toISOString()); const { numbersTick } = await import('./numbers.mjs'); const t = await numbersTick(ctx, uid, now); if (t) return [t];
    const { renewThreads } = await import('./keys.mjs'); await renewThreads(ctx, uid, now).catch(() => {});
  }
  if (hm >= '08:00' && hm <= '21:00' && ago('fu_at') >= 3 * 3600e3) {
    await mark('fu_at', now.toISOString());
    return ['followups:' + (await runFollowUps(ctx, uid, now))];
  }
  if (!hasAI(cfg)) return [];
  if (s.radar_auto && hm >= '07:00' && hm <= '22:00' && ago('radar_at') >= 3.5 * DAY) {
    await mark('radar_at', now.toISOString());
    await mark('clients_at', now.toISOString());
    const r = await runRadar(ctx, uid);
    if (r.added.length) await notify(ctx, uid, { title: r.clients.length ? `Radar: ${r.clients.length} ${r.clients.length > 1 ? 'people want' : 'person wants'} something built` : `Radar: ${r.added.length} problem${r.added.length > 1 ? 's' : ''} you could solve`, body: r.added.slice(0, 3).map((i) => '• ' + i.title).join('\n'), url: '/orbit/#radar', tag: 'radar' });
    return ['radar:' + r.added.length];
  }
  // work on offer goes to whoever answers first, so those few places are read every three hours (the owner's allowance, so only for the owner)
  if (s.radar_auto && hm >= '07:00' && hm <= '23:00' && ago('clients_at') >= 3 * 3600e3 && (await isOwner(repo, uid))) {
    await mark('clients_at', now.toISOString());
    try {
      const r = await runRadar(ctx, uid, { only: 'clients' });
      if (r.clients.length) await notify(ctx, uid, { title: `${r.clients.length} ${r.clients.length > 1 ? 'people want' : 'person wants'} something built`, body: r.clients.slice(0, 3).map((i) => `• ${i.text}${i.enrich.radar.budget ? ` (${i.enrich.radar.budget})` : ''}`).join('\n') + '\nYour answers are written.', url: '/orbit/#radar', tag: 'clients' });
      if (r.added.length) return ['clients:' + r.clients.length];
    } catch (e) { ctx.log?.('clients: ' + e.message); }
  }
  if (s.blog_auto && hm >= '10:00' && hm <= '22:00' && ago('blog_at') >= 7 * DAY && !(await (await import('./site.mjs')).homeOn(ctx, uid))) { // our own website has Writer already: one article a week, not two
    const pick = bestPain(await repo.list(uid));
    await mark('blog_at', now.toISOString());
    if (!pick) return ['blog:none'];
    const b = await writeBlog(ctx, uid, pick);
    let held = ''; if ((await may(repo, uid, 'publish')) && (await ready(ctx, uid))) {
      try { const q = await lineUpArticle(ctx, uid, pick, now); if (q && !q.held) return ['blog:queued']; held = q?.held || ''; }
      catch (e) { ctx.log?.('article: ' + e.message); }
    }
    await notify(ctx, uid, { title: 'Blog draft ready: ' + b.title, body: held ? `Not sent by itself: ${held}` : 'Read it, edit anything, then publish to your Writing page.', url: `/orbit/?item=${pick.id}&blog=1`, tag: 'blog' });
    return ['blog:draft'];
  }
  if (s.mingle_on !== false && (await isOwner(repo, uid))) { const { seedMissions } = await import('./mission.mjs'); const m = await seedMissions(ctx, uid); if (m) return [m]; } // the owner's first three goals, begun when nothing else is waiting
  return [];
}

/* ---------------- routes ---------------- */
const run = async (fn) => {
  try { return { status: 200, body: await fn() }; }
  catch (e) { if (e.status && e.status < 500 || e.status === 501 || e.status === 502) return { status: e.status, body: { error: e.message } }; const x = explainAIError(e); return { status: x.status, body: { error: x.error } }; }
};
/* Signed-in routes. Returns null when the path is not one of these. */
export async function agentRoute(ctx, { p, M, uid, json, origin }) {
  const { repo, cfg } = ctx;
  const limited = async () => (ctx.aiLimited ? ctx.aiLimited(uid) : false);
  if (p.startsWith('/api/admin/')) {
    if (!(await isOwner(repo, uid))) return { status: 403, body: { error: 'only the owner can see this' } };
    if (p === '/api/admin/users' && M === 'GET') {
      const first = await repo.firstUserId();
      const users = (await repo.adminUsers(new Date(Date.now() - 7 * DAY).toISOString())).map((u) => {
        let push = 0, seen = null; try { push = JSON.parse(u.push || '[]').length; } catch { /* none */ } try { seen = u.last_seen ? JSON.parse(u.last_seen) : null; } catch { /* none */ }
        return { id: u.id, email: u.email, created_at: u.created_at, items: u.items, week: u.week, last_item: u.last_item, last_seen: seen, push, resume: !!u.resume, owner: String(u.id) === String(first) };
      });
      const recent = (u) => (u.last_seen && Date.now() - Date.parse(u.last_seen) < 7 * DAY) || u.week > 0;
      return { status: 200, body: { users, active_week: users.filter(recent).length } };
    }
    const am = /^\/api\/admin\/users\/(\d+)\/activity$/.exec(p);
    if (am && M === 'GET') return { status: 200, body: { days: await repo.adminActivity(+am[1], new Date(Date.now() - 60 * DAY).toISOString()) } };
    return { status: 404, body: { error: 'not found' } };
  }
  if (p === '/api/push/key' && M === 'GET') return { status: 200, body: { key: (await vapidKeys(repo, uid)).pub } };
  if (p === '/api/push/subscribe' && M === 'POST') { const b = await json(); return (await saveSubscription(repo, uid, b.subscription, b.label)) ? { status: 201, body: { ok: true } } : { status: 400, body: { error: 'that is not a push subscription Orbit can use' } }; }
  if (p === '/api/push/test' && M === 'POST') return { status: 200, body: { sent: await sendPush(ctx, uid, { title: 'Orbit is connected', body: 'Reminders, your morning brief and ready follow-ups will arrive here.', url: '/orbit/', tag: 'test' }) } };
  if (p === '/api/capture/setup' && (M === 'GET' || M === 'POST')) {
    const key = await ingestKey(repo, uid, { rotate: M === 'POST' }); const first = await repo.firstUserId();
    return { status: 200, body: { key, endpoint: origin + '/api/in', address: `${origin}/api/in/${key}`, shortcut: await repo.getSetting(first, 'share_shortcut', ''), last: M === 'GET' ? await repo.getSetting(uid, 'in_last', '') : '', owner: String(first) === String(uid) } };
  }
  // the ready-made iPhone shortcut: the owner makes it once on an iPhone and pastes its iCloud link here; everyone else just adds it
  if (p === '/api/capture/shortcut' && M === 'PUT') {
    if (!(await isOwner(repo, uid))) return { status: 403, body: { error: 'owner only' } };
    const link = String((await json()).link || '').trim(); if (link && !/^https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32}\/?$/i.test(link)) return { status: 400, body: { error: 'Paste the link that starts with https://www.icloud.com/shortcuts/' } };
    await repo.setSetting(uid, 'share_shortcut', link); return { status: 200, body: { ok: true, shortcut: link } };
  }
  if (p === '/api/agent/settings' && M === 'GET') return { status: 200, body: { ...(await agentSettings(repo, uid)), owner: await isOwner(repo, uid), publish: (await canPublish(ctx, uid)) && (await isOwner(repo, uid)), push_devices: (await repo.getSetting(uid, 'push_subs', [])).length } };
  if (p === '/api/agent/settings' && M === 'PUT') { const s = { ...(await repo.getSetting(uid, 'agent', {})), ...cleanSettings(await json()) }; await repo.setSetting(uid, 'agent', s); return { status: 200, body: { ...AGENT_DEFAULTS, ...s } }; }
  if (p === '/api/activity' && M === 'GET') return { status: 200, body: { coworkers: await coworkerStatus(ctx, uid), items: await repo.getSetting(uid, 'activity', []) } };
  if (p === '/api/brief' && M === 'GET') return { status: 200, body: await buildBrief(ctx, uid) };
  if (p === '/api/google/status' && M === 'GET') return { status: 200, body: await googleStatus(ctx, uid) };
  if (p === '/api/google/client' && M === 'POST') return run(async () => saveClient(ctx, uid, await json()));
  if (p === '/api/selfcheck' && M === 'POST') {
    if (ctx.aiLimited && (await ctx.aiLimited(uid))) return { status: 429, body: { error: 'AI limit reached for this hour' } };
    return { status: 200, body: await selfCheck(ctx, uid) };
  }
  if (p === '/api/selfcheck' && M === 'GET') return { status: 200, body: (await repo.getSetting(uid, 'selfcheck', null)) || { results: [] } };
  if (p === '/api/google/start' && M === 'POST') return run(() => googleStart(ctx, uid, origin));
  if (p === '/api/google/disconnect' && M === 'POST') return { status: 200, body: await googleDisconnect(ctx, uid) };
  if (p === '/api/google/sync' && M === 'POST') return run(async () => ({ added: await googleSync(ctx, uid, { enqueue: ctx.enqueue }) }));
  if (p === '/api/gmail/draft' && M === 'POST') {
    const b = await json(); if (!(await googleDrafts(ctx, uid))) return { status: 409, body: { error: 'Drafts are not allowed for this Gmail account. Press Send instead.' } };
    if (!String(b?.subject || '').trim() && !String(b?.body || '').trim()) return { status: 400, body: { error: 'the draft is empty' } };
    return run(async () => googleDraft(ctx, uid, { to: String(b.to || '').slice(0, 200), subject: String(b.subject || '').slice(0, 200), body: String(b.body || '').slice(0, 8000) })).then((r) => (r.status === 200 ? { status: 201, body: r.body } : r));
  }
  if (p === '/api/account' && M === 'GET') return { status: 200, body: { email: (await repo.userById(uid))?.email || '' } };
  if (p === '/api/account/delete' && M === 'POST') return run(async () => {
    if (await isOwner(repo, uid)) throw Object.assign(new Error('This account runs the app for everybody, so it cannot be deleted here.'), { status: 409 }); const u = await repo.userById(uid);
    if (String((await json()).email || '').trim().toLowerCase() !== u?.email) throw Object.assign(new Error('That is not the email address of this account.'), { status: 400 });
    // first give the keys back to the other side, as far as they answer; then everything here goes
    const [{ disconnect }, { placesOf }, { leave }] = await Promise.all([import('./connect.mjs'), import('./relay.mjs'), import('./relay-places.mjs')]);
    for (const x of await placesOf(repo, uid)) await leave(ctx, uid, x).catch((e) => ctx.log?.('delete, bot: ' + e.message)); for (const id of ['google', 'bluesky', 'mastodon']) await disconnect(ctx, uid, id).catch((e) => ctx.log?.('delete, account: ' + e.message));
    await repo.delUser(uid); return { ok: true };
  });
  // one email the person has read and pressed Send on
  if (p === '/api/gmail/send' && M === 'POST') return run(async () => {
    const b = await json(); const to = String(b.to || '').trim(), subject = String(b.subject || '').replace(/\s+/g, ' ').trim().slice(0, 200), body = String(b.body || '').trim().slice(0, 8000);
    if (!/^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/.test(to) || to.length > 200) throw Object.assign(new Error('Add the email address first.'), { status: 400 }); if (!subject || !body) throw Object.assign(new Error('The email needs a subject and some words.'), { status: 400 });
    if (repo.limited && (await repo.limited('mailout:' + uid, 50, DAY))) throw Object.assign(new Error('50 emails in one day is the limit. Send more tomorrow.'), { status: 429 });
    await googleSend(ctx, uid, { to, subject, body }); return { ok: true, to };
  });
  if (p === '/api/agent/run' && M === 'POST') {
    const { job } = await json();
    if (job === 'followups') return run(async () => ({ drafted: await runFollowUps(ctx, uid, new Date(), { limit: 5 }) }));
    if (job === 'brief') return run(async () => { const b = await buildBrief(ctx, uid); await repo.setSetting(uid, 'brief', b); return { brief: b, sent: await notify(ctx, uid, { title: b.title, body: b.body, url: '/orbit/#today', tag: 'brief' }) }; });
    return { status: 400, body: { error: 'unknown job' } };
  }
  const m = /^\/api\/items\/([\w-]{8,64})\/(kit|blog|publish)$/.exec(p);
  if (!m) return null;
  const id = m[1];
  if (m[2] === 'kit' && M === 'POST') {
    if (await limited()) return { status: 429, body: { error: 'AI limit reached for this hour' } };
    const b = await json(); return run(() => applyKit(ctx, uid, id, { jd_text: b.jd_text ? String(b.jd_text).slice(0, 30000) : undefined, fresh: !!b.fresh }));
  }
  if (m[2] === 'blog' && M === 'POST') {
    if (await limited()) return { status: 429, body: { error: 'AI limit reached for this hour' } };
    const it = await repo.get(uid, id); if (!it) return { status: 404, body: { error: 'not found' } };
    const b = await json(); return run(() => writeBlog(ctx, uid, it, { instructions: b.instructions }));
  }
  if (m[2] === 'blog' && M === 'PUT') {
    const it = await repo.get(uid, id); if (!it?.blog) return { status: 404, body: { error: 'no draft yet' } };
    const { markdown } = await json(); if (!String(markdown || '').trim()) return { status: 400, body: { error: 'the draft is empty' } };
    const blog = { ...it.blog, markdown: String(markdown).slice(0, 60000), at: new Date().toISOString() };
    await repo.patchServer(uid, id, { blog }); return { status: 200, body: blog };
  }
  if (m[2] === 'publish' && M === 'POST') { const b = await json(); return run(() => publishPost(ctx, uid, id, { markdown: b.markdown ? String(b.markdown).slice(0, 60000) : undefined })); }
  return null;
}

/* ---------------- repair: nothing stays stuck or half-done ---------------- */
const TRANSIENT = ['reading', 'transcribing', 'thinking', 'reviewing', 'planning'];
export async function repair(ctx, uid, now = new Date()) {
  const { repo, cfg } = ctx; const did = [];
  const items = await repo.list(uid);
  // runs the server stopped half-way (a limit hit, a deploy): finish or queue them again, at most twice
  for (const i of items) {
    const e = i.enrich || {};
    if (!TRANSIENT.includes(e.status) || now - Date.parse(e.at || i.created_at || 0) < 20 * 60_000) continue;
    if (e.status === 'reviewing' && i.review) { await repo.patchServer(uid, i.id, { enrich: { status: 'done', at: now.toISOString() } }); did.push('unstuck'); continue; }
    if (i.url && ctx.enqueue && (e.repairs || 0) < 2) {
      await repo.patchServer(uid, i.id, { enrich: { status: 'reading', repairs: (e.repairs || 0) + 1, at: now.toISOString() } });
      await ctx.enqueue(uid, i.id); did.push('requeued'); continue;
    }
    await repo.patchServer(uid, i.id, { enrich: { status: 'partial', errors: [...(e.errors || []), 'This one could not be finished. Press refresh to try again.'], retry_at: null, at: now.toISOString() } });
    did.push('gave-up');
  }
  if (!hasAI(cfg)) return did;
  // a job or lead without its review, or a tool/task without its plan: one per pass
  const open7 = (i) => open(i) && now - Date.parse(i.created_at || 0) < 7 * DAY && ['done', 'partial'].includes(i.enrich?.status || 'done');
  const noReview = items.find((i) => open7(i) && isJob(i) && !i.review && !i.enrich?.review_tried);
  if (noReview && ctx.review) {
    await repo.patchServer(uid, noReview.id, { enrich: { review_tried: true } });
    try { await ctx.review(uid, noReview.id); did.push('reviewed'); } catch (e) { ctx.log?.('repair review: ' + e.message); }
    return did;
  }
  const noPlan = items.find((i) => open7(i) && !i.plan && !i.enrich?.plan_tried && i.enrich?.ai && wantsPlan(i, i.enrich.ai));
  if (noPlan && ctx.plan) {
    await repo.patchServer(uid, noPlan.id, { enrich: { plan_tried: true } });
    try { await ctx.plan(uid, noPlan.id); did.push('planned'); } catch (e) { ctx.log?.('repair plan: ' + e.message); }
  }
  return did;
}

/* ---------------- self-check: every feature, tried for real on this server ---------------- */
const PING = { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } };
export async function selfCheck(ctx, uid) {
  const { cfg, repo } = ctx; const results = [];
  const net = { fetchImpl: cfg.fetchImpl || fetch, allowPrivate: cfg.allowPrivateFetch, resolveHost: cfg.resolveHost };
  const check = async (area, name, fn, fix = '') => {
    const t0 = Date.now();
    try { const r = (await fn()) || {}; results.push({ area, name, ok: r.ok !== false, detail: String(r.detail || '').slice(0, 220), fix: r.ok === false ? r.fix || fix : '', ms: Date.now() - t0 }); }
    catch (e) { results.push({ area, name, ok: false, detail: String(e.message || e).slice(0, 220), fix, ms: Date.now() - t0 }); }
  };
  const items = await repo.list(uid);
  const latest = (re) => items.find((i) => re.test(i.url || ''));

  await check('AI', 'Gemini key and models', async () => {
    if (!hasAI(cfg)) return { ok: false, detail: 'No AI key on the server.', fix: 'Add GEMINI_API_KEY with npx wrangler secret put.' };
    if (!cfg.geminiKey) return { detail: 'Claude key in use' };
    const [f, p] = await Promise.all([geminiModel(cfg, 'flash'), geminiModel(cfg, 'pro').catch(() => '')]);
    return { detail: `fast: ${f || '?'} · main: ${p || f || '?'}` };
  }, 'Check that the Gemini key is valid and has not been revoked.');
  await check('AI', 'Fast model answers', async () => { await claudeJSON(cfg, { tier: 'fast', system: 'Reply with {"ok": true}.', content: 'ping', schema: PING, effort: 'low', maxTokens: 64 }); return { detail: 'filing, Ask, radar' }; }, 'Gemini may be busy; Orbit retries on its own.');
  await check('AI', 'Main model answers', async () => { await claudeJSON(cfg, { system: 'Reply with {"ok": true}.', content: 'ping', schema: PING, effort: 'low', maxTokens: 64 }); return { detail: 'job reviews, resumes, blog posts' }; }, 'Gemini may be busy; Orbit falls back to the fast model.');

  if (cfg.cfAI) await check('AI', 'Backup AI', async () => { const { backupJSON } = await import('./ai-pool.mjs'); const r = {}; for (const tier of ['fast', 'main']) r[tier] = await backupJSON(cfg, [{ text: 'ping' }], PING, { system: 'Reply with {"ok": true}.', tier }); return { ok: r.fast.ok === true && r.main.ok === true, detail: 'takes over when Gemini is used up' }; }, 'The backup has a daily share too; it opens again at 5:30 am India time.');
  await check('Reading links', 'Web pages', async () => { const r = await readLink('https://example.com/', net); return { ok: !!r.title, detail: r.title || 'no title' }; });
  await check('Reading links', 'YouTube', async () => { const r = await readLink('https://www.youtube.com/watch?v=jNQXAC9IVRw', net); return { ok: !!r.title, detail: r.title ? 'title and transcript by link' : 'no title' }; });
  const ig = latest(/instagram\.com\/(reel|reels|p|tv)\//);
  if (ig) await check('Reading links', 'Instagram (your latest reel)', async () => {
    const r = await readLink(ig.url, net);
    return r.blocked ? { ok: false, detail: 'Instagram showed the server nothing for this reel just now.', fix: 'Orbit retries blocked reels on its own; if one keeps failing, paste its caption as a note.' }
      : { ok: !r.no_video, detail: r.no_video ? 'caption read, video not shared, so no transcript' : 'caption and video read', fix: 'Instagram sometimes hides the video from servers; Orbit retries.' };
  });
  const li = latest(/linkedin\.com|lnkd\.in/);
  if (li) await check('Reading links', 'LinkedIn (your latest post)', async () => { const r = await readLink(li.url, net); return { ok: !!(r.page_text || r.description), detail: (r.title || '').slice(0, 80) || 'read' }; });

  const probe = async (url, count, headers = {}) => {
    const r = await (cfg.fetchImpl || fetch)(url, { headers: { 'user-agent': 'web:orbit-radar:1.0 (personal research tool)', accept: 'application/json', ...headers } });
    if (!r.ok) return { ok: false, detail: 'HTTP ' + r.status };
    return { detail: count(await r.json()) + ' posts' };
  };
  await check('Radar', 'Hacker News', () => probe('https://hn.algolia.com/api/v1/search_by_date?tags=ask_hn&hitsPerPage=5', (j) => (j.hits || []).length));
  await check('Radar', 'DEV', () => probe('https://dev.to/api/articles?tag=discuss&per_page=5', (j) => j.length));
  await check('Radar', 'Stack Exchange', () => probe('https://api.stackexchange.com/2.3/questions?order=desc&sort=activity&site=softwarerecs&pagesize=5', (j) => (j.items || []).length), 'Stack Exchange limits shared servers; it comes back later.');
  if (cfg.redditId) await check('Radar', 'Reddit (direct)', () => probe('https://oauth.reddit.com/r/smallbusiness/new?limit=5', (j) => (j.data?.children || []).length), 'Reddit refused the app key.');
  await check('Radar', 'Reddit and forums (Google search)', async () => {
    const { fromWebSearch } = await import('./radar.mjs');
    const r = await fromWebSearch(cfg, { subreddits: ['smallbusiness', 'Entrepreneur'], queries: ['is there a tool', 'spending hours', 'automate'], days: 30 });
    return { ok: r.posts.length > 0, detail: r.posts.length ? `${r.posts.length} real threads, e.g. ${r.posts[0].where}` : r.errors.join('; ') };
  }, 'Google search found nothing this time; the radar still uses Hacker News and DEV.');
  const rl = await repo.getSetting(uid, 'radar_last', null);
  if (rl) results.push({ area: 'Radar', name: 'Last scan', ok: true, detail: `${rl.checked} posts read, ${rl.added} kept · ${Object.entries(rl.by_source || {}).map(([k, v]) => k + ' ' + v).join(', ') || 'no sources answered'}`, fix: '', ms: 0 });

  await check('Phone', 'Notifications', async () => {
    const subs = await repo.getSetting(uid, 'push_subs', []); const log = await repo.getSetting(uid, 'push_log', null);
    if (!subs.length) return { ok: false, detail: 'No device has notifications on.', fix: 'On your iPhone: open Orbit from the Home Screen → Menu → Autopilot → Turn on notifications.' };
    const bad = (log?.results || []).filter((x) => !(x.status >= 200 && x.status < 300));
    return { ok: !bad.length, detail: `${subs.length} device${subs.length > 1 ? 's' : ''}${log ? ' · last: ' + (log.results || []).map((x) => x.host.split('.').slice(-3).join('.') + ' ' + x.status).join(', ') : ''}`, fix: bad.length ? 'Turn notifications off and on again on that device.' : '' };
  });
  await check('Phone', 'Save from other apps (key)', async () => ({ ok: !!(await repo.getSetting(uid, 'ingest_key', null)), detail: 'key made', fix: 'Open Menu → Phone shortcuts once to make the key.' }));
  await check('Gmail', 'Gmail', async () => {
    const g = await googleStatus(ctx, uid);
    if (g.connected) return { detail: `connected as ${g.email}${g.last_sync ? ' · checked ' + g.last_sync.slice(11, 16) + ' UTC' : ''}` };
    return { ok: false, detail: g.problem || (g.ready ? 'Not connected yet.' : 'Not open yet.'), fix: g.ready ? 'More → Your accounts → Gmail → Connect.' : (await isOwner(repo, uid)) ? 'More → Your accounts: open Gmail once, for everybody.' : '' };
  });
  await check('Blog', 'Publishing to your site', async () => {
    if (!cfg.githubToken) return { ok: false, detail: 'No GitHub token on the server.', fix: 'Add GITHUB_TOKEN (Contents: read and write, this repository only).' };
    const r = await (cfg.githubFetch || fetch)(`https://api.github.com/repos/${cfg.githubRepo}`, { headers: { authorization: 'Bearer ' + cfg.githubToken, accept: 'application/vnd.github+json', 'user-agent': 'orbit' } });
    if (!r.ok) return { ok: false, detail: 'GitHub said ' + r.status, fix: 'Make a new token and add it again.' };
    const j = await r.json(); return { ok: j.permissions?.push !== false, detail: j.permissions?.push === false ? 'token cannot write' : 'can publish', fix: 'Give the token Contents: read and write.' };
  });
  await check('Resume', 'Master resume', async () => { const r = await repo.getResume(uid); return { ok: !!r?.name, detail: r?.name ? 'saved' : 'using the starter resume', fix: 'Open Resume and save your own master resume; every tailored copy starts from it.' }; });
  const st = await repo.getSetting(uid, 'agent_state', {}); const brief = await repo.getSetting(uid, 'brief', null);
  results.push({ area: 'Autopilot', name: 'Clock', ok: true, detail: [brief && 'brief ' + brief.day, st.radar_at && 'radar ' + st.radar_at.slice(0, 10), st.blog_at && 'blog ' + st.blog_at.slice(0, 10), st.fu_at && 'follow-ups ' + st.fu_at.slice(11, 16) + ' UTC'].filter(Boolean).join(' · ') || 'not run yet', fix: '', ms: 0 });

  const out = { at: new Date().toISOString(), results };
  await repo.setSetting(uid, 'selfcheck', out);
  return out;
}
