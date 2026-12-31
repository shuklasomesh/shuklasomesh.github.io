// From Radar's list into the browser. Radar finds the post, Chief writes the answer, and here the browser takes it there: into the
// conversation itself, in the account the person is signed in to. Until now such an answer lay on Chief's page until somebody copied it.
//   - comments: only where "by itself" was chosen, only good ones, one at a time on each site, never more a day than the person allows.
//   - offers on freelance sites carry a price and a date, so each one needs a yes. One press can say it for all of today's offers.
//   - the words are not written again on the way: the browser puts in exactly these, and presses only when nothing else stands there.
import { claudeJSON, hasAI } from './ai.mjs';
import { htmlToText, safeFetch } from './fetchers.mjs';
import { line, rid, text } from './relay.mjs';

const MIN = 60e3, DAY = 864e5, OVER = ['done', 'stuck', 'stopped'], ROOM = 25 * MIN;
const TALK = ['dev.to', 'github.com', 'reddit.com', 'x.com', 'linkedin.com', 'quora.com', 'medium.com'], NAME = { 'dev.to': 'DEV', 'github.com': 'GitHub', 'reddit.com': 'Reddit', 'x.com': 'X', 'linkedin.com': 'LinkedIn', 'quora.com': 'Quora', 'medium.com': 'Medium', 'freelancer.com': 'Freelancer' };
export const OFFERS = 'freelancer.com', EACH_DAY = 5;
const host = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
export const talkSite = (u) => { const h = host(u); return TALK.find((s) => h === s || h.endsWith('.' + s)) || ''; };
const isOffer = (u) => { const h = host(u); return h === OFFERS || h.endsWith('.' + OFFERS); };
export const openSites = async (repo, uid) => { const [c, p] = await Promise.all([repo.getSetting(uid, 'bw_cloud', {}), repo.getSetting(uid, 'bw_pc', {})]); return [...new Set([...(c.on === false ? [] : c.open || []), ...(p.open || [])])]; };
const sentBy = (log, id) => log.find((l) => l.job === id && l.seen !== 'failed');

export const answerTask = (x) => `Open this post and leave exactly one answer under it. The words are decided: never change them. Put them in with the act "type" and exactly {{BODY}} as your text, they are filled in for you. Then press the button that posts the answer.
BODY begins: ${line(x.words, 160)}
If answers are closed, the post is gone, or this account answered there already, finish without answering and say which it was. Answer the post itself, not somebody below it. No likes, no follows, nothing else.`;
/* one round: what came back, then the next answer that may go */
export async function carryTick(ctx, uid, { now, hm }) {
  const { repo } = ctx, { queueOf, put, rank } = await import('./chief.mjs'), { rulesOf, make } = await import('./browse.mjs'); const q = await queueOf(repo, uid), ids = Object.keys(q); if (!ids.length) return '';
  const log = await repo.getSetting(uid, 'bw_log', []), set = {};
  for (const id of ids) { const x = q[id]; if (!x.bw || x.s !== 'sending') continue; const j = await repo.getSetting(uid, 'bw:' + x.bw, null); if (j && !OVER.includes(j.state)) continue;
    const went = sentBy(log, x.bw), { bw, ...rest } = x; set[id] = went ? { ...rest, s: 'done', done_at: now.toISOString(), url: /^https:/.test(went.after || '') ? went.after : undefined, by: 'browser' } : j?.state === 'done' ? { ...rest, s: 'closed', why: line(j.why, 200) || 'No answer was possible there.', done_at: now.toISOString() } : { ...rest, s: 'press', bad: 'The browser did not get it in: ' + (line(j?.why, 150) || 'the job is gone') }; }
  if (Object.keys(set).length) { await put(repo, uid, set); return 'carry:back=' + Object.keys(set).length; }
  const rules = await rulesOf(repo, uid); if (!rules.on || rules.free !== true || hm < '08:30' || hm > '22:00') return ''; const open = await openSites(repo, uid); if (!open.length) return '';
  const st = await repo.getSetting(uid, 'carry', {}), jobs = (await repo.settingsLike(uid, 'bw:')).map((x) => x.value).filter((j) => !OVER.includes(j.state)), items = new Map((await repo.list(uid)).map((i) => [i.id, i]));
  const free = (s) => open.includes(s) && now - Date.parse(st[s] || 0) > ROOM && !jobs.some((j) => talkSite(j.url) === s) && log.filter((l) => l.site === s && !l.walk && l.seen !== 'failed' && now - Date.parse(l.at) < DAY).length < rules.cap;
  const next = ids.map((id) => ({ id, x: q[id], i: items.get(id) })).filter(({ x, i }) => x.s === 'press' && x.words && !x.bad && !x.again && !x.kept && i && i.enrich?.radar?.ask !== 'build' && talkSite(i.url) && free(talkSite(i.url))).sort((a, b) => !!a.x.low - !!b.x.low || rank(b.x, b.i, now) - rank(a.x, a.i, now))[0]; if (!next) return '';
  const site = talkSite(next.i.url), j = await make(repo, uid, { name: `Radar: an answer on ${NAME[site]}`, by: 'radar', url: next.i.url, task: answerTask(next.x), given: { title: '', body: next.x.words, site } });
  await repo.setSetting(uid, 'carry', { ...st, [site]: now.toISOString() }); await put(repo, uid, { [next.id]: { ...next.x, s: 'sending', bw: j.id, place: NAME[site] } }); return 'carry=' + site;
}
/* how many answers wait only for a sign-in: this is what the board says */
export async function waiting(repo, uid, open) {
  const { queueOf } = await import('./chief.mjs'), q = await queueOf(repo, uid), ids = Object.keys(q).filter((id) => q[id].s === 'press' && q[id].words && !q[id].bad); if (!ids.length) return []; const items = new Map((await repo.list(uid)).map((i) => [i.id, i])), n = {};
  for (const id of ids) { const i = items.get(id), s = i && i.enrich?.radar?.ask !== 'build' && talkSite(i.url); if (s && !open.includes(s)) n[s] = (n[s] || 0) + 1; } return Object.entries(n).map(([site, count]) => ({ site, name: NAME[site], count }));
}

export const readyOf = async (repo, uid) => (await waiting(repo, uid, await openSites(repo, uid)).catch(() => [])).filter((x) => x.count);

/* ---------------- the freelance channel ---------------- */
const money = (s) => { const m = /(?:([A-Z]{3}) )?(\d[\d,.]*)/.exec(String(s || '')); return m ? { cur: m[1] || '', amount: Number(m[2].replace(/,/g, '')) } : null; };
/* other places that show their projects openly. Radar reads Freelancer; these are read here, once a day, a page each */
export const ELSEWHERE = [
  { site: 'peopleperhour.com', name: 'PeoplePerHour', list: 'https://www.peopleperhour.com/freelance-jobs/technology-programming', job: /href="(https:\/\/www\.peopleperhour\.com\/freelance-jobs\/[a-z0-9-]+\/[a-z0-9-]+\/([a-z0-9-]+?)-(\d{6,}))"/g },
  { site: 'guru.com', name: 'Guru', list: 'https://www.guru.com/d/jobs/c/programming-development/', job: /href="(\/jobs\/([a-z0-9-]+)\/(\d{6,}))/g }];
const siteName = (s) => ELSEWHERE.find((p) => p.site === s)?.name || 'Freelancer';
export const jobsIn = (p, html) => [...new Map([...String(html).matchAll(p.job)].map((m) => [m[3], { key: p.site + ':' + m[3], url: new URL(m[1], p.list).href, title: m[2].replace(/-/g, ' ') }])).values()].slice(0, 30);
const CUR = { '£': 'GBP', '$': 'USD', '€': 'EUR', '₹': 'INR' };
export function budgetIn(t) { const m = /([£$€₹])\s?(\d[\d,]*(?:\.\d+)?)(k)?(?:\s?(?:-|–|to)\s?[£$€₹]?\s?(\d[\d,]*(?:\.\d+)?)(k)?)?/i.exec(String(t).slice(0, 2500)); if (!m) return ''; const n = (v, k) => Math.round(Number(v.replace(/,/g, '')) * (k ? 1000 : 1)), hi = m[4] ? n(m[4], m[5]) : n(m[2], m[3]), lo = n(m[2], m[3] || (m[5] && Number(m[2]) < 100)); return lo >= 5 && hi >= lo ? `${CUR[m[1]]} ${lo} to ${hi}` : ''; }
const CHOOSE = { type: 'object', additionalProperties: false, required: ['fit'], properties: { fit: { type: 'array', items: { type: 'integer' }, description: 'index of the projects that fit, best first, at most 4' } } };
export async function elsewhere(ctx, uid, m, now) {
  if (!hasAI(ctx.cfg)) return 0; const o = { fetchImpl: ctx.cfg.fetchImpl || fetch, allowPrivate: ctx.cfg.allowPrivateFetch, resolveHost: ctx.cfg.resolveHost, maxBytes: 1_500_000, timeout: 12_000 }, read = async (u) => { const r = await safeFetch(u, o); if (!r.ok) throw new Error(u + ': ' + r.status); return r.text(); };
  const seen = new Set(m.looked || []), found = (await Promise.all(ELSEWHERE.map((p) => read(p.list).then((h) => jobsIn(p, h).map((j) => ({ ...j, site: p.site }))).catch((e) => { ctx.log?.('freelance: ' + e.message); return []; })))).flat().filter((j) => !seen.has(j.key)); if (!found.length) return 0;
  const pickd = await claudeJSON(ctx.cfg, { tier: 'fast', effort: 'low', maxTokens: 500, schema: CHOOSE, system: 'Choose the projects this developer can really do alone and would enjoy: web apps, backends, AI agents, automations, integrations. Leave out design only, WordPress themes, writing, tutoring, on-site work and whole jobs. None is a fine answer.', content: JSON.stringify({ developer: line(await ctx.profileFor(uid), 600), projects: found.map((j, index) => ({ index, title: j.title })) }) }); m.looked = [...found.map((j) => j.key), ...seen].slice(0, 400);
  const { nearWork, startBid, writeOffer } = await import('./chief.mjs'); let n = 0;
  for (const j of (pickd.fit || []).map((i) => found[i]).filter(Boolean).slice(0, 3)) { const t = await read(j.url).then((h) => htmlToText(h).replace(/\s+/g, ' ').slice(0, 6000)).catch(() => ''); if (t.length < 300 || /no longer (accepting|open|available)|job (is )?closed/i.test(t)) continue; const title = j.title[0].toUpperCase() + j.title.slice(1), budget = budgetIn(t), w = await writeOffer(ctx.cfg, { url: j.url, title, enrich: { page_text: t } }, nearWork(title + '\n' + t), { budget }); if (!w?.words || w.bad) continue;
    m.offers = [{ id: rid(4), site: j.site, title: line(title, 120), url: j.url, budget, ...(money(startBid(budget)) || { cur: CUR[/[£$€₹]/.exec(t)?.[0]] || 'USD', amount: 0 }), hourly: false, days: Math.max(3, Math.min(90, w.days || 7)), words: text(w.words, 1500), state: 'new', at: now.toISOString() }, ...(m.offers || [])].slice(0, 40); n++; }
  return n;
}
export const offerTask = (x) => `Place one offer (a bid, a proposal, a quote) on this project on ${siteName(x.site)}. If the project is closed or this account has an offer there already, finish and say so.
Put in the amount ${x.amount}${x.cur ? ' ' + x.cur : ''}${x.hourly ? ' an hour' : ''}, and ${x.hourly ? 'leave the hours a week as they are' : `deliver in ${x.days} days`}. For the proposal use the act "type" with exactly {{BODY}} as your text: it is filled in for you. The words, the amount and the days were approved by the person: never change them. If there is a list of milestones, use one milestone with the whole amount.
Take no upgrade: not sponsored, not sealed, not highlighted. When the page wants money, a test or an agreement to be signed, stop and say what it wants. Then press the button that places the bid, once.
BODY begins: ${line(x.words, 160)}`;
/* today's best, taken from what Radar found and Chief wrote */
export async function pickOffers(ctx, uid, m, now) {
  const { repo } = ctx, { queueOf, rank } = await import('./chief.mjs'), q = await queueOf(repo, uid), items = new Map((await repo.list(uid)).map((i) => [i.id, i])); const keep = (m.offers || []).filter((x) => x.state === 'going' || (x.state === 'new' ? now - Date.parse(x.at) < 2 * DAY && (!x.item || q[x.item]?.s === 'press') : now - Date.parse(x.at) < 21 * DAY)), had = new Set(keep.map((x) => x.item)), room = EACH_DAY - keep.filter((x) => x.state === 'new' && x.item).length;
  const fresh = Object.keys(q).map((id) => ({ id, x: q[id], i: items.get(id) })).filter(({ id, x, i }) => !had.has(id) && x.s === 'press' && x.words && !x.bad && !x.again && i && isOffer(i.url) && money(x.start)).sort((a, b) => !!a.x.low - !!b.x.low || rank(b.x, b.i, now) - rank(a.x, a.i, now)).slice(0, Math.max(0, room));
  const made = fresh.map(({ id, x, i }) => ({ id: rid(4), item: id, title: line(i.title, 120), url: i.url, budget: line(i.enrich?.radar?.budget, 60), ...money(x.start), hourly: / an hour/.test(x.start), days: x.days || 7, words: text(x.words, 1500), state: 'new', at: now.toISOString() }));
  m.offers = [...made, ...keep].slice(0, 40); return made.length;
}
export async function actOffers(ctx, uid, m, b, now = new Date()) {
  const { repo } = ctx, { make, rulesOf } = await import('./browse.mjs'), { queueOf, put } = await import('./chief.mjs'), { fail } = await import('./relay.mjs'); const list = (m.offers || []).filter((x) => x.state === 'new' && (b.offers === true || (Array.isArray(b.offers) && b.offers.some((o) => (o?.id || o) === x.id)))); if (!list.length) throw fail(404, 'These are gone.');
  if (b.drop) { const q = await queueOf(repo, uid); for (const x of list) { x.state = 'dropped'; if (x.item && q[x.item]?.s === 'press') await put(repo, uid, { [x.item]: { ...q[x.item], s: 'closed', why: 'Not for you.', done_at: now.toISOString() } }); } return 0; }
  if (!(await rulesOf(repo, uid)).on) throw fail(409, 'Everything is stopped in the browser. Switch it on first.');
  for (const x of list) { const o = Array.isArray(b.offers) ? b.offers.find((y) => y?.id === x.id) : null; if (o) { if (o.words != null) x.words = text(o.words, 1500); if (o.amount != null) x.amount = Number(o.amount); if (o.days != null) x.days = Math.round(Number(o.days)); } if (!(x.amount > 0 && x.amount < 1e8) || !(x.days >= 1 && x.days <= 365)) throw fail(400, `Check the amount and the days of "${line(x.title, 60)}".`); if (x.words.length < 100) throw fail(400, `The offer for "${line(x.title, 60)}" is too short: the site wants at least 100 characters.`); }
  const q = await queueOf(repo, uid), set = {}; for (const x of list) { const j = await make(repo, uid, { name: 'Offer: ' + line(x.title, 30), by: 'offer', url: x.url, task: offerTask(x), mission: m.id, given: { title: '', body: x.words, site: x.site || OFFERS }, bid: { amount: x.amount, days: x.days } }); x.job = j.id; x.state = 'going'; x.at = now.toISOString(); if (q[x.item]) set[x.item] = { ...q[x.item], s: 'sending', bw: j.id, words: x.words, place: 'Freelancer' }; }
  await put(repo, uid, set); return list.length;
}
export async function followOffers(ctx, uid, m) {
  const log = await ctx.repo.getSetting(uid, 'bw_log', []); let changed = false; for (const x of m.offers || []) if (x.state === 'going') { const j = await ctx.repo.getSetting(uid, 'bw:' + x.job, null); if (j && !OVER.includes(j.state)) continue; x.state = sentBy(log, x.job) ? 'sent' : 'back'; x.note = line(j?.why, 240) || 'The job is gone.'; changed = true; } return changed;
}
export async function freelanceTick(ctx, uid, m, { now, day, hm, open }) {
  if (await followOffers(ctx, uid, m)) return ['followed', day];
  if (hm >= '08:30' && m.last.offers !== day) { const n = (await pickOffers(ctx, uid, m, now)) + (await elsewhere(ctx, uid, m, now).catch((e) => { ctx.log?.('freelance: ' + e.message); return 0; })); if (n) await ctx.notify?.(ctx, uid, { title: `${n} offer${n === 1 ? '' : 's'} ready to send`, body: m.offers.filter((x) => x.state === 'new').map((x) => `${x.title}: ${x.amount} ${x.cur}, ${x.days} days`).join('\n'), url: '/orbit/browser.html#daily', tag: 'offers' })?.catch?.(() => {}); return ['offers', day]; }
  if (hm >= '16:30' && m.last.inbox !== day && open.includes(OFFERS) && (m.offers || []).some((x) => x.state === 'sent')) { const { queueJob } = await import('./browse.mjs'); await queueJob(ctx, uid, { name: 'Answers on Freelancer', by: 'mission', mission: m.id, url: 'https://www.freelancer.com/messages', task: 'Read the new messages and the notifications on Freelancer. Answer nobody and press nothing that sends. At the end say who wrote, about which project and what they want, with the link of the project, so the person can answer today. If there is nothing new, say so in one sentence.' }); return ['inbox', day]; }
  return null;
}
