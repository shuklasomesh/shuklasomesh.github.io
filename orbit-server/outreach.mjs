// Outreach: find people who have the problem a product solves, start a genuine conversation, and recommend the
// product only after they reply. Shared by the Worker and the Node server. See docs/OUTREACH.md.
//
// What Orbit never does here: post a comment or send a DM by itself (LinkedIn and X forbid automated messaging),
// write to anyone on the do-not-contact list, send a first email twice to one address, or go over the daily cap.
// An email is sent only when the owner presses Send on that email.
import { claudeJSON, hasAI } from './ai.mjs';
import { readLink } from './fetchers.mjs';
import { groundedList, normUrl } from './radar.mjs';
import { profileFromSite, threadText } from './studio.mjs';
import { notify } from './agent.mjs';
import { daytime } from './free.mjs';
import { googleConnected, googleDraft, googleDrafts, googleReads, googleSend, googleThread, canSend } from './google.mjs';

const DAY = 864e5;
const fail = (status, message) => Object.assign(new Error(message), { status });
const clip = (s, n) => String(s ?? '').slice(0, n);
const nowIso = () => new Date().toISOString();
const newId = () => 'o' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
const EMAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
export const OPT_OUT_RE = /\b(not interested|unsubscribe|stop (emailing|messaging|contacting)|don'?t (email|message|contact)|remove me|no thanks|leave me alone)\b/i;
export const STAGES = ['found', 'contacted', 'replied', 'recommended', 'won', 'closed'];
export const CHANNELS = ['comment', 'dm', 'email'];
export const STEPS = ['open', 'recommend', 'followup'];

export function channelOf(url) {
  let h = ''; try { h = new URL(url).hostname.replace(/^(www|m|old)\./, ''); } catch { return 'web'; }
  if (h.endsWith('linkedin.com') || h === 'lnkd.in') return 'linkedin';
  if (h === 'x.com' || h === 'twitter.com') return 'x';
  if (h.endsWith('reddit.com')) return 'reddit';
  if (h === 'news.ycombinator.com') return 'hn';
  if (h === 'github.com') return 'github';
  if (h === 'bsky.app') return 'bluesky';
  return 'web';
}

/* ---------------- the product profile ---------------- */
export const OUT_DEFAULTS = { daily_cap: 20, followup_days: 5, opt_out: "If this isn't useful, just say so and I won't write again." };
export function cleanOutProfile(b = {}) {
  const list = (x, n, len) => [].concat(x || []).map((s) => clip(String(s).trim(), len)).filter(Boolean).slice(0, n);
  const name = clip(String(b.name || '').trim(), 80);
  const int = (v, lo, hi, d) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  return {
    website: clip(String(b.website || '').trim(), 200), name, offering: clip(String(b.offering || '').trim(), 400), audience: clip(String(b.audience || '').trim(), 200),
    phrases: list(b.phrases, 12, 80),
    sender_name: clip(String(b.sender_name || '').trim(), 80), sender_role: clip(String(b.sender_role || '').trim(), 120),
    disclosure: clip(String(b.disclosure || '').trim(), 200) || (name ? `Full disclosure: I work on ${name}.` : ''),
    signature: clip(String(b.signature || '').trim(), 400), opt_out: clip(String(b.opt_out ?? OUT_DEFAULTS.opt_out).trim(), 200),
    daily_cap: int(b.daily_cap, 1, 50, OUT_DEFAULTS.daily_cap), followup_days: int(b.followup_days, 2, 21, OUT_DEFAULTS.followup_days),
    at: nowIso(),
  };
}
export async function profileOf(repo, uid) { const p = await repo.getSetting(uid, 'outreach_profile', null); return p?.offering ? p : null; }
async function needProfile(repo, uid) { const p = await profileOf(repo, uid); if (!p) throw fail(409, 'Set up Outreach first: the product, what it solves and who you are.'); return p; }
const productLine = (p) => `${p.name || 'the product'}: ${p.offering}${p.audience ? ` (for ${p.audience})` : ''}`;
const senderLine = (p) => [p.sender_name, p.sender_role].filter(Boolean).join(', ') || 'the sender';

export async function outProfileFromSite(ctx, uid, website) {
  const s = await profileFromSite(ctx, uid, website);
  const prev = (await ctx.repo.getSetting(uid, 'outreach_profile', null)) || {};
  return cleanOutProfile({ ...prev, website: s.website, name: s.name, offering: s.offering, audience: s.audience, phrases: s.phrases, disclosure: prev.disclosure && prev.name === s.name ? prev.disclosure : '' });
}

/* ---------------- do-not-contact ---------------- */
const keyOf = (s) => String(s || '').trim().toLowerCase().replace(/\/+$/, '').replace(/^@/, '');
const personKeys = (person = {}) => [person.email, person.handle, person.url].map(keyOf).filter(Boolean);
export async function dncSet(repo, uid) { return new Set(await repo.getSetting(uid, 'outreach_dnc', [])); }
export async function addDnc(repo, uid, person) {
  const set = await dncSet(repo, uid); for (const k of personKeys(person)) set.add(k);
  await repo.setSetting(uid, 'outreach_dnc', [...set].slice(-3000));
}
export const isBlocked = (set, person) => personKeys(person).some((k) => set.has(k));

/* ---------------- judging fit ---------------- */
const FIT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['results'],
  properties: {
    results: {
      type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['index', 'relevant', 'pain', 'why', 'fit', 'first_name'],
        properties: { index: { type: 'integer' }, relevant: { type: 'boolean' }, pain: { type: 'string' }, why: { type: 'string' }, fit: { type: 'integer', enum: [1, 2, 3] }, first_name: { type: 'string' } },
      },
    },
  },
};
async function judge(cfg, prof, posts) {
  const out = await claudeJSON(cfg, {
    tier: 'fast', effort: 'low', schema: FIT_SCHEMA,
    system: `You help ${prof.name || 'a product'} find people who have the problem it solves. ${productLine(prof)}.
For each post decide relevant: true only if the author personally has this problem now (or is choosing a tool for it) and ${prof.name || 'the product'} would genuinely help them. Skip vendors and agencies promoting their own service, competitors, job ads, news, people who already solved it and are happy, and anything only loosely related.
pain: one concrete sentence in plain words. why: one honest sentence on how ${prof.name || 'the product'} helps with exactly this, no hype. fit: 3 = clear match and they are looking now, 2 = good match, 1 = weak. first_name: the author's first name if it is visible, else "".
Return one result per post, using its index.`,
    content: JSON.stringify(posts.map((p, index) => ({ index, where: p.where, author: p.person?.name, text: clip(p.text, 1500) }))),
  });
  return out.results || [];
}

function leadItem(p, a) {
  const at = nowIso(); const channel = channelOf(p.url);
  const person = { ...p.person, first_name: clip(a.first_name || String(p.person?.name || '').split(/\s+/)[0], 40) };
  return {
    id: newId(), url: p.url, text: clip(p.title || p.text, 300), title: clip(a.pain || p.title || p.text, 200), kind: 'outreach', source: channel,
    summary: clip(a.pain, 300), next_action: 'Start the conversation', status: 'inbox', priority: a.fit === 3 ? 1 : 2, tags: ['outreach'], by: 'outreach', done_steps: [], created_at: at,
    outreach: { stage: 'found', channel, where: clip(p.where, 60), person, pain: clip(a.pain, 300), why: clip(a.why, 300), fit: a.fit || 2, post_text: clip(p.text, 1500), history: [{ at, type: 'found' }], drafts: {} },
  };
}
const cleanPerson = (x = {}) => {
  const email = clip(String(x.email || '').trim().toLowerCase(), 200);
  let url = clip(String(x.url || '').trim(), 300); try { if (url && !/^https?:$/.test(new URL(url).protocol)) url = ''; } catch { url = ''; }
  return { name: clip(String(x.name || '').trim(), 100), handle: clip(String(x.handle || '').trim(), 80), url, email: EMAIL_RE.test(email) ? email : '' };
};
export const publicEmail = (text) => (String(text || '').match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []).find((e) => !/no-?reply|example\.(com|org)|@sentry|\.png$|\.jpg$/i.test(e)) || '';

/* ---------------- finding people ---------------- */
export async function findPeople(ctx, uid) {
  const { repo, cfg } = ctx;
  const prof = await needProfile(repo, uid);
  if (!cfg.geminiKey) throw fail(501, 'Finding people needs the Gemini key on the server (it searches through Google).');
  const errors = [];
  const { list, found, unreadable } = await groundedList(cfg, `Use Google Search to find 10 to 15 recent public posts (the last 60 days if possible) by individual people who describe this problem, on LinkedIn (linkedin.com/posts or linkedin.com/feed/update), X (x.com/<user>/status/...), Reddit, Indie Hackers, Hacker News, Stack Overflow or developer forums.
The problem that ${prof.name || 'the product'} solves: ${prof.offering}.${prof.audience ? ` The people: ${prof.audience}.` : ''}
Words they use: ${(prof.phrases || []).slice(0, 8).map((x) => `"${x}"`).join(', ') || 'any'}.
Prefer posts where the person asks for a tool, complains about the one they use, or describes doing the work by hand. Skip posts by companies or agencies promoting a product.
For each post give: url (the exact post address), where (for example LinkedIn, X, r/SaaS), author_name, author_handle (if visible, else ""), author_url (their profile address if visible, else ""), text (2 to 4 sentences of what they wrote, in their words), email (only if they wrote an email address publicly in the post, else ""). Reply with only a JSON array.`);
  if (unreadable) errors.push('Search: the answer could not be read');
  const have = new Set((await repo.list(uid)).filter((i) => i.kind === 'outreach').map((i) => normUrl(i.url)));
  const dnc = await dncSet(repo, uid);
  const posts = list.filter((p) => !have.has(normUrl(p.url)))
    .map((p) => ({ url: p.url, where: clip(p.where || channelOf(p.url), 60), title: '', text: clip(p.text, 1500), person: cleanPerson({ name: p.author_name, handle: p.author_handle, url: p.author_url, email: p.email || publicEmail(p.text) }) }))
    .filter((p) => !isBlocked(dnc, p.person));
  if (!posts.length) { if (!list.length) errors.push(found ? 'Search: none of the posts could be confirmed' : 'Search: nothing found this time'); return { added: 0, checked: 0, errors }; }
  let judged = [];
  try { judged = await judge(cfg, prof, posts); } catch (e) { errors.push('Judging: ' + e.message); }
  let added = 0;
  for (const a of judged) {
    const p = posts[a.index]; if (!p || !a.relevant) continue;
    await repo.insertServer(uid, leadItem(p, a)); added++;
  }
  return { added, checked: posts.length, errors };
}

/* One post the owner found: a LinkedIn post, a tweet, a thread. Saved even if the AI thinks it is a weak fit. */
export async function addLead(ctx, uid, { url, email, name } = {}) {
  const { repo, cfg } = ctx;
  const prof = await needProfile(repo, uid);
  let u; try { u = new URL(String(url || '').trim()); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { throw fail(400, 'Paste the link to the post.'); }
  const items = await repo.list(uid);
  const dup = items.find((i) => i.kind === 'outreach' && normUrl(i.url) === normUrl(u.href));
  if (dup) return { item: dup, existing: true };
  let page = {};
  try { page = await readLink(u.href, { fetchImpl: cfg.fetchImpl || fetch, allowPrivate: cfg.allowPrivateFetch, resolveHost: cfg.resolveHost }); } catch { /* still saved, with what was typed */ }
  const text = clip([page.caption, page.page_text, page.description].find((x) => String(x || '').trim()) || page.title || '', 1500);
  const person = cleanPerson({ name: name || page.author, email: email || publicEmail(text) });
  if (isBlocked(await dncSet(repo, uid), person)) throw fail(409, 'This person asked not to be contacted.');
  const post = { url: u.href, where: { linkedin: 'LinkedIn', x: 'X', reddit: 'Reddit', hn: 'Hacker News', github: 'GitHub', bluesky: 'Bluesky' }[channelOf(u.href)] || u.hostname.replace(/^www\./, ''), title: clip(page.title, 200), text, person };
  let a = { relevant: true, pain: clip(page.title || text, 200), why: '', fit: 2, first_name: '' };
  if (hasAI(cfg) && text) { try { a = { ...a, ...((await judge(cfg, prof, [post]))[0] || {}) }; } catch { /* keep the plain lead */ } }
  const item = leadItem(post, a);
  await repo.insertServer(uid, item);
  return { item, existing: false };
}

/* A radar find becomes a lead (the radar item stays where it is). */
export async function leadFromItem(ctx, uid, id) {
  const { repo, cfg } = ctx;
  const prof = await needProfile(repo, uid);
  const src = await repo.get(uid, id); if (!src) throw fail(404, 'not found');
  if (src.kind === 'outreach') return { item: src, existing: true };
  const dup = (await repo.list(uid)).find((i) => i.kind === 'outreach' && src.url && normUrl(i.url) === normUrl(src.url));
  if (dup) return { item: dup, existing: true };
  const r = src.enrich?.radar || {};
  const text = clip(src.enrich?.caption || src.text, 1500);
  const post = { url: src.url, where: r.where || src.source || '', title: src.text, text, person: cleanPerson({ name: String(r.where || '').replace(/^Bluesky @/, ''), handle: /^Bluesky @/.test(r.where || '') ? r.where.slice(9) : '', email: publicEmail(text) }) };
  let a = { relevant: true, pain: r.pain || src.title, why: '', fit: r.severity === 3 ? 3 : 2, first_name: '' };
  if (hasAI(cfg)) { try { a = { ...a, ...((await judge(cfg, prof, [post]))[0] || {}) }; } catch { /* keep */ } }
  const item = leadItem(post, a);
  await repo.insertServer(uid, item);
  return { item, existing: false };
}

/* ---------------- messages: open, recommend, follow up ---------------- */
const DRAFT_SCHEMA = { type: 'object', additionalProperties: false, required: ['subject', 'message'], properties: { subject: { type: 'string' }, message: { type: 'string' } } };
const CHANNEL_RULES = {
  comment: 'A public comment under their post. 40-90 words. Useful to anyone reading the thread, not only the author. No greeting line, no signature.',
  dm: 'A private message (LinkedIn or X DM). 40-80 words. Say in a few words where you saw their post. Friendly and direct, like a peer. No signature.',
  email: 'A cold email. subject: under 7 words, specific to their problem, no clickbait, no "quick question". Body: 60-120 words, plain text, greet them by first name if it is known, short paragraphs. Do NOT add a sign-off or signature: Orbit adds it.',
};
const STEP_RULES = (p) => ({
  open: `This is the FIRST message to a stranger who posted about a problem. The goal is a genuine conversation, not a sale.
Do NOT mention ${p.name || 'the product'} or any product or company, no links, no "DM me", no "let's hop on a call", no flattery openers ("Great post!").
Show you read their post: refer to one specific detail. Give one concrete, useful idea for their problem, the kind a practitioner would share. End with one short, real question about their situation.`,
  recommend: `They replied to your first message (their_reply). Answer what they said first, specifically. Then suggest ${p.name || 'the product'} as one option that fits their case (why_it_fits), in one or two sentences, as a peer would. Say plainly that you work on it, using this line or close to it: "${p.disclosure || `Full disclosure: I work on ${p.name || 'it'}.`}" Give one link: ${p.website || '(no link)'}. Offer to help them try it or answer questions. No pressure, no discounts, no superlatives, no "game-changer".`,
  followup: `They have not replied to your first message (first_message). Write one short, friendly nudge: 25-50 words, add one more useful thing for their problem, no product, no link, no guilt ("just bumping this").`,
});
const wordsIn = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const draftKey = (step, channel) => `${step}:${channel}`;

export async function draftMessage(ctx, uid, id, { step = 'open', channel = 'dm', their_reply } = {}) {
  const { repo, cfg } = ctx;
  if (!STEPS.includes(step)) throw fail(400, 'step is open, recommend or followup');
  if (!CHANNELS.includes(channel)) throw fail(400, 'channel is comment, dm or email');
  if (!hasAI(cfg)) throw fail(501, 'Writing messages needs the AI key on the server.');
  const prof = await needProfile(repo, uid);
  const item = await repo.get(uid, id); const o = item?.outreach; if (!o) throw fail(404, 'not found');
  if (isBlocked(await dncSet(repo, uid), o.person)) throw fail(409, 'This person asked not to be contacted.');
  const reply = clip(their_reply || o.their_reply, 3000);
  if (step === 'recommend' && !reply) throw fail(400, 'Paste what they replied first, so the recommendation answers it.');
  const thread = step === 'open' ? await threadText(cfg, item.url).catch(() => '') : '';
  const first = (o.sent || []).find((s) => s.step === 'open');
  const out = await claudeJSON(cfg, {
    tier: 'main', effort: 'low', schema: DRAFT_SCHEMA,
    system: `You write one outreach message from ${senderLine(prof)} to ${o.person?.first_name || o.person?.name || 'someone'} who posted online about a problem.
${STEP_RULES(prof)[step]}
Channel: ${CHANNEL_RULES[channel]}
Write in the language of their post (Hindi or Hinglish if they wrote that). Sound like a person, not a marketer: plain words, no emojis unless they used them, no hashtags. Never invent facts, numbers, customers or experiences the sender did not give you.
subject is only for email; for a comment or DM return "".`,
    content: JSON.stringify({ where: o.where, their_post: clip(thread.length > 200 ? thread : o.post_text || item.text, 6000), their_problem: o.pain, why_it_fits: o.why, product: step === 'recommend' ? productLine(prof) : undefined, their_reply: step === 'recommend' ? reply : undefined, first_message: step === 'followup' ? clip(first?.text, 2000) : undefined }),
  });
  let message = String(out.message || '').trim();
  let subject = channel === 'email' ? oneLine(out.subject) : '';
  const warnings = [];
  const product = String(prof.name || '').toLowerCase();
  if (step !== 'recommend') {
    if (product && message.toLowerCase().includes(product)) warnings.push(`Mentions ${prof.name}: the first messages should not name the product.`);
    if (/https?:\/\/|www\./i.test(message)) warnings.push('Has a link: leave links for the recommendation.');
  } else {
    if (prof.disclosure && !/disclosure|i work (on|at|for|with)|i'?m (on|part of|with) the|i (build|built|help build)/i.test(message)) message += '\n\n' + prof.disclosure;
    let host = ''; try { host = new URL(prof.website).hostname.replace(/^www\./, ''); } catch { /* no site */ }
    if (host && !message.toLowerCase().includes(host)) message += (message.endsWith('.') ? ' ' : '\n\n') + prof.website;
  }
  if (channel === 'email') {
    const signoff = prof.signature || prof.sender_name;
    message = [message, signoff, step !== 'recommend' ? prof.opt_out : ''].filter(Boolean).join('\n\n');
    if (step !== 'open' && o.email?.subject) subject = /^re:/i.test(o.email.subject) ? o.email.subject : 'Re: ' + o.email.subject;
  }
  if (channel !== 'email' && wordsIn(message) > 160) warnings.push('Long for a ' + channel + '; consider trimming.');
  const draft = { step, channel, subject: clip(subject, 200), message: clip(message, 4000), warnings, at: nowIso() };
  const fresh = await repo.get(uid, id);
  const next = { ...fresh.outreach, drafts: { ...(fresh.outreach.drafts || {}), [draftKey(step, channel)]: draft }, ...(step === 'recommend' && their_reply ? { their_reply: reply } : {}) };
  await repo.patchServer(uid, id, { outreach: next });
  return draft;
}
const oneLine = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();

/* ---------------- what happened: sent, replied, won, not interested ---------------- */
export function applyEvent(o, { event, step, channel, text }, at = nowIso()) {
  const x = { ...o, history: [...(o.history || [])] };
  if (event === 'sent') {
    x.sent = [...(o.sent || []), { at, step: step || 'open', channel: channel || 'dm', text: clip(text, 3000) }].slice(-20);
    if (step === 'recommend') x.stage = 'recommended';
    else if (step === 'followup') x.followup_sent_at = at;
    else { x.stage = ['replied', 'recommended', 'won', 'closed'].includes(o.stage) ? o.stage : 'contacted'; x.contacted_at = o.contacted_at || at; x.contact_channel = channel || o.contact_channel || 'dm'; }
  } else if (event === 'replied') {
    x.their_reply = clip(text, 3000); x.replied_at = at;
    if (OPT_OUT_RE.test(String(text || ''))) { x.stage = 'closed'; x.opted_out = true; } else if (o.stage !== 'won') x.stage = 'replied';
  } else if (event === 'won') x.stage = 'won';
  else if (event === 'not_interested') { x.stage = 'closed'; x.opted_out = true; }
  else if (event === 'reopen') { x.stage = o.replied_at ? 'replied' : o.contacted_at ? 'contacted' : 'found'; x.opted_out = false; }
  else throw fail(400, 'event is sent, replied, won, not_interested or reopen');
  x.history.push({ at, type: event, ...(step ? { step } : {}), ...(channel ? { channel } : {}) });
  x.history = x.history.slice(-40);
  return x;
}
export async function logOutreach(ctx, uid, id, body = {}) {
  const { repo } = ctx;
  const item = await repo.get(uid, id); if (!item?.outreach) throw fail(404, 'not found');
  const o = applyEvent(item.outreach, body);
  if (o.opted_out) await addDnc(repo, uid, o.person); // "not interested" and opt-out replies: never written to again
  await repo.patchServer(uid, id, { outreach: o });
  return o;
}
export async function setPerson(ctx, uid, id, b = {}) {
  const { repo } = ctx;
  const item = await repo.get(uid, id); if (!item?.outreach) throw fail(404, 'not found');
  const p = item.outreach.person || {};
  const email = String(b.email ?? p.email ?? '').trim().toLowerCase();
  if (email && !EMAIL_RE.test(email)) throw fail(400, 'That email address does not look right.');
  const person = { ...p, ...cleanPerson({ ...p, ...b, email }), first_name: clip(b.first_name ?? p.first_name ?? '', 40) };
  if (isBlocked(await dncSet(repo, uid), person)) throw fail(409, 'This person asked not to be contacted.');
  const o = { ...item.outreach, person };
  await repo.patchServer(uid, id, { outreach: o });
  return o;
}

/* ---------------- email through Gmail: a draft, or sent when the owner presses Send ---------------- */
export async function sentToday(repo, uid, now = Date.now()) { return (await repo.getSetting(uid, 'outreach_sent_log', [])).filter((t) => now - Date.parse(t) < DAY); }
export async function emailLead(ctx, uid, id, { step = 'open', mode = 'draft', to, subject, body } = {}) {
  const { repo } = ctx;
  if (!STEPS.includes(step)) throw fail(400, 'step is open, recommend or followup');
  if (!['draft', 'send'].includes(mode)) throw fail(400, 'mode is draft or send');
  const prof = await needProfile(repo, uid);
  const item = await repo.get(uid, id); const o = item?.outreach; if (!o) throw fail(404, 'not found');
  if (!(await googleConnected(ctx, uid))) throw fail(409, 'Connect Gmail first (More → Your accounts).');
  const addr = String(to || o.person?.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(addr)) throw fail(400, 'No email address for this person yet. Add one first.');
  if (isBlocked(await dncSet(repo, uid), { ...o.person, email: addr })) throw fail(409, 'This person asked not to be contacted.');
  const d = o.drafts?.[draftKey(step, 'email')] || {};
  const subj = oneLine(subject ?? d.subject); const text = String(body ?? d.message ?? '').trim();
  if (!text) throw fail(400, 'Write the email first.');
  if (step === 'open' && !subj) throw fail(400, 'The email needs a subject.');
  const threadId = step !== 'open' ? o.email?.thread_id || '' : ''; const inReplyTo = threadId ? o.email?.last_message_id || '' : '';
  if (mode === 'draft') {
    if (!(await googleDrafts(ctx, uid))) throw fail(409, 'Drafts are not allowed for this Gmail account. Press Send instead.');
    await googleDraft(ctx, uid, { to: addr, subject: subj, body: text, threadId, inReplyTo });
    const x = { ...o, history: [...(o.history || []), { at: nowIso(), type: 'drafted', step, channel: 'email' }].slice(-40) };
    await repo.patchServer(uid, id, { outreach: x });
    return { mode, outreach: x };
  }
  const log = await sentToday(repo, uid);
  if (log.length >= prof.daily_cap) throw fail(429, `Daily limit reached: ${prof.daily_cap} emails in 24 hours. Send more tomorrow, or change the limit in Outreach → Set up.`);
  const emailed = new Set(await repo.getSetting(uid, 'outreach_emailed', []));
  if (step === 'open' && emailed.has(addr)) throw fail(409, 'You already wrote to this address. Orbit sends a first email to each address only once.');
  const r = await googleSend(ctx, uid, { to: addr, subject: subj, body: text, threadId, inReplyTo });
  await repo.setSetting(uid, 'outreach_sent_log', [...log, nowIso()].slice(-200));
  if (step === 'open') { emailed.add(addr); await repo.setSetting(uid, 'outreach_emailed', [...emailed].slice(-5000)); }
  const fresh = (await repo.get(uid, id)).outreach;
  const x = applyEvent({ ...fresh, person: { ...fresh.person, email: addr }, email: { thread_id: r.threadId || fresh.email?.thread_id || '', last_message_id: r.messageId || fresh.email?.last_message_id || '', to: addr, subject: fresh.email?.subject || subj, sent: (fresh.email?.sent || 0) + 1, checked_at: null } }, { event: 'sent', step, channel: 'email', text });
  await repo.patchServer(uid, id, { outreach: x });
  return { mode, outreach: x, sent_today: log.length + 1, cap: prof.daily_cap };
}

/* ---------------- the clock: replies in Gmail, and one follow-up when a lead goes quiet ---------------- */
export async function outreachTick(ctx, uid, now = new Date()) {
  const { repo, cfg } = ctx;
  const prof = await profileOf(repo, uid); if (!prof) return [];
  const leads = (await repo.list(uid)).filter((i) => i.kind === 'outreach' && i.outreach);
  const done = [];
  if (await googleReads(ctx, uid)) {
    const waiting = leads.filter((i) => ['contacted', 'recommended'].includes(i.outreach.stage) && i.outreach.email?.thread_id)
      .sort((a, b) => String(a.outreach.email.checked_at || '').localeCompare(String(b.outreach.email.checked_at || ''))).slice(0, 5);
    for (const lead of waiting) {
      let msgs; try { msgs = await googleThread(ctx, uid, lead.outreach.email.thread_id); } catch (e) { ctx.log?.('outreach thread: ' + e.message); continue; }
      const lastMine = msgs.filter((m) => m.mine).reduce((a, m) => (m.at > a ? m.at : a), '');
      const reply = msgs.filter((m) => !m.mine && m.at > lastMine).pop();
      const o = { ...lead.outreach, email: { ...lead.outreach.email, checked_at: now.toISOString(), ...(reply?.messageId ? { last_message_id: reply.messageId } : {}) } };
      if (!reply) { await repo.patchServer(uid, lead.id, { outreach: o }); continue; }
      const x = applyEvent(o, { event: 'replied', text: reply.snippet }, now.toISOString());
      if (x.opted_out) await addDnc(repo, uid, x.person);
      await repo.patchServer(uid, lead.id, { outreach: x });
      const who = x.person?.first_name || x.person?.name || 'Someone';
      if (!x.opted_out && x.stage === 'replied' && hasAI(cfg)) { try { await draftMessage(ctx, uid, lead.id, { step: 'recommend', channel: 'email' }); } catch (e) { ctx.log?.('outreach recommend: ' + e.message); } }
      await notify(ctx, uid, { title: `${who} replied`, body: x.opted_out ? 'They asked not to be contacted. Orbit will not write to them again.' : 'Your reply with the recommendation is drafted. Check it, then send.', url: '/orbit/#outreach', tag: 'out-' + lead.id });
      done.push('reply');
    }
  }
  if (hasAI(cfg)) {
    const due = leads.filter((i) => i.outreach.stage === 'contacted' && i.outreach.contacted_at && !i.outreach.followup_at && !i.outreach.followup_sent_at
      && now - Date.parse(i.outreach.contacted_at) >= prof.followup_days * DAY).slice(0, 3);
    /* said yes once: a first mail goes to people who wrote their own address under their post. One at a time, working hours, inside the number for a day */
    if ((await repo.getSetting(uid, 'yes', null)) === 'all' && (await canSend(ctx, uid)) && +daytime(now, 330, true) === +now) {
      const last = (await sentToday(repo, uid, +now)).at(-1), wrote = new Set(await repo.getSetting(uid, 'outreach_emailed', [])); const lead = leads.find((i) => i.outreach.stage === 'found' && EMAIL_RE.test(String(i.outreach.person?.email || '')) && !wrote.has(i.outreach.person.email.toLowerCase()) && !(i.outreach.tries >= 2));
      if (lead && !(last && now - Date.parse(last) < 20 * 60e3)) try { await draftMessage(ctx, uid, lead.id, { step: 'open', channel: 'email' }); await emailLead(ctx, uid, lead.id, { step: 'open', mode: 'send' }); done.push('mail'); } catch (e) { ctx.log?.('outreach, first mail: ' + e.message); const f = await repo.get(uid, lead.id); await repo.patchServer(uid, lead.id, { outreach: { ...f.outreach, tries: (f.outreach.tries || 0) + 1 } }); }
    }
    for (const lead of due) {
      try { await draftMessage(ctx, uid, lead.id, { step: 'followup', channel: lead.outreach.contact_channel || 'dm' }); } catch (e) { ctx.log?.('outreach follow-up: ' + e.message); continue; }
      const fresh = await repo.get(uid, lead.id);
      await repo.patchServer(uid, lead.id, { outreach: { ...fresh.outreach, followup_at: now.toISOString() } });
      await notify(ctx, uid, { title: `Follow-up ready for ${lead.outreach.person?.first_name || lead.outreach.person?.name || 'a lead'}`, body: 'No reply for a few days. One short nudge is drafted.', url: '/orbit/#outreach', tag: 'outfu-' + lead.id });
      done.push('followup');
    }
  }
  return done;
}

export async function outreachStats(ctx, uid) {
  const { repo } = ctx;
  const prof = await profileOf(repo, uid);
  const leads = (await repo.list(uid)).filter((i) => i.kind === 'outreach' && i.outreach);
  const by = Object.fromEntries(STAGES.map((s) => [s, 0])); for (const l of leads) by[l.outreach.stage] = (by[l.outreach.stage] || 0) + 1;
  return { by_stage: by, total: leads.length, sent_today: (await sentToday(repo, uid)).length, cap: prof?.daily_cap ?? OUT_DEFAULTS.daily_cap, gmail: await googleConnected(ctx, uid), can_send: await canSend(ctx, uid), can_draft: await googleDrafts(ctx, uid), reads: await googleReads(ctx, uid), profile: !!prof };
}

/* ---------------- routes ---------------- */
const run = async (fn, explain) => { try { return { status: 200, body: await fn() }; } catch (e) { if (e.status && (e.status < 500 || e.status === 501 || e.status === 502)) return { status: e.status, body: { error: e.message } }; const x = explain(e); return { status: x.status, body: { error: x.error } }; } };
export async function outreachRoute(ctx, { p, M, uid, json, explain }) {
  const m = /^\/api\/items\/([\w-]{8,64})\/outreach(?:\/(draft|log|email|person))?$/.exec(p);
  if (!p.startsWith('/api/outreach/') && !m) return null;
  const { repo } = ctx;
  const aiBusy = async () => (ctx.aiLimited ? ctx.aiLimited(uid) : false);
  const busy = { status: 429, body: { error: 'AI limit reached for this hour' } };
  if (p === '/api/outreach/profile' && M === 'GET') return { status: 200, body: { profile: await repo.getSetting(uid, 'outreach_profile', null), defaults: OUT_DEFAULTS } };
  if (p === '/api/outreach/profile' && M === 'PUT') { const b = await json(); const prof = cleanOutProfile(b); if (!prof.offering) return { status: 400, body: { error: 'Say what the product solves.' } }; await repo.setSetting(uid, 'outreach_profile', prof); return { status: 200, body: { profile: prof } }; }
  if (p === '/api/outreach/profile/from-site' && M === 'POST') { if (await aiBusy()) return busy; const { website } = await json(); return run(() => outProfileFromSite(ctx, uid, String(website || '')), explain); }
  if (p === '/api/outreach/stats' && M === 'GET') return { status: 200, body: await outreachStats(ctx, uid) };
  if (p === '/api/outreach/find' && M === 'POST') {
    if (repo.limited && (await repo.limited('outreach-find:' + uid, 6, 60 * 60_000))) return { status: 429, body: { error: 'Search limit reached for this hour (6).' } };
    if (await aiBusy()) return busy;
    return run(() => findPeople(ctx, uid), explain);
  }
  if (p === '/api/outreach/add' && M === 'POST') { if (await aiBusy()) return busy; const b = await json(); return run(() => addLead(ctx, uid, b), explain); }
  if (!m || M !== 'POST') return p.startsWith('/api/outreach/') ? { status: 404, body: { error: 'not found' } } : null;
  if (!m[2]) { if (await aiBusy()) return busy; return run(() => leadFromItem(ctx, uid, m[1]), explain); }
  const b = await json();
  if (m[2] === 'draft') { if (await aiBusy()) return busy; return run(() => draftMessage(ctx, uid, m[1], b), explain); }
  if (m[2] === 'log') return run(() => logOutreach(ctx, uid, m[1], b), explain);
  if (m[2] === 'person') return run(() => setPerson(ctx, uid, m[1], b), explain);
  return run(() => emailLead(ctx, uid, m[1], b), explain);
}
