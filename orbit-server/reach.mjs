// Routes for keys, counting, taking an article further, and "what should I do next".
import { listKeys, listBrains, saveKey, dropKey } from './keys.mjs';
import { isConnected } from './connect.mjs';
import { readMany, countItem } from './numbers.mjs';
import { sharePack, markShared, devDraft, wpPut, postIt, setHome, PLACES } from './share.mjs';
import { hasAI, explainAIError } from './ai.mjs';

const HOUR = 3600e3; const open = (i) => !['done', 'archived'].includes(i.status);
const isOwner = async (repo, uid) => String(uid) === String(await repo.firstUserId());
const some = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
const since = (iso, now) => { const h = Math.max(0, Math.round((now - Date.parse(iso)) / HOUR)); return !Number.isFinite(h) ? '' : h < 1 ? 'just now' : h < 36 ? some(h, 'hour') + ' ago' : some(Math.round(h / 24), 'day') + ' ago'; };

/* What to do next, in order of what it is worth. Plain rules over their own data, so it is instant, free and never invents. */
export async function nextMoves(ctx, uid, now = new Date()) {
  const { repo, cfg } = ctx; const items = (await repo.list(uid)).filter(open); const owner = await isOwner(repo, uid); const out = [];
  const add = (key, who, title, why, go) => out.push({ key, who, title, why, go });
  const finds = items.filter((i) => i.enrich?.radar && !i.replied_at); const clients = finds.filter((i) => i.enrich.radar.ask === 'build').sort((a, b) => String(b.enrich.radar.posted).localeCompare(String(a.enrich.radar.posted)));
  const asked = items.filter((i) => (i.tags || []).includes('client-request') && i.status === 'inbox');
  if (asked[0]) add('asked', 'inbox', asked[0].title, 'They came to you. Answer within the hour if you can.', { item: asked[0].id });
  if (clients[0]) { const r = clients[0].enrich.radar; add('client', 'radar', `Answer: ${clients[0].text || clients[0].title}`, [`Posted ${since(r.posted, now)} on ${r.where}`, r.budget && `budget ${r.budget}`, 'your answer is written'].filter(Boolean).join(', ') + '.', { item: clients[0].id, act: 'reply' }); }
  const live = items.filter((i) => i.blog?.status === 'published' && i.blog.url);
  const tell = live.find((i) => i.enrich?.radar && !i.article_sent_at); if (tell) add('tell', 'radar', `Send your article to the person who asked`, `"${tell.blog.title}" is live and answers their question.`, { item: tell.id, act: 'reply' });
  const draft = items.find((i) => i.blog && i.blog.status !== 'published'); if (draft) add('draft', 'writer', `Read and publish: ${draft.blog.title}`, 'The draft is waiting for you.', { item: draft.id, act: 'blog' });
  const alone = live.find((i) => Object.keys(i.blog.shared || {}).length < 2); if (alone) add('spread', 'writer', `Take "${alone.blog.title}" to more places`, `It is on ${some(1 + Object.keys(alone.blog.shared || {}).length, 'place')} of ${PLACES.length + 1}. The text for each is ready to paste.`, { item: alone.id, act: 'share' });
  const question = finds.filter((i) => i.enrich.radar.ask !== 'build' && !i.blog).sort((a, b) => (b.enrich.radar.severity || 0) - (a.enrich.radar.severity || 0) || (b.enrich.radar.comments || 0) - (a.enrich.radar.comments || 0))[0];
  if (question && hasAI(cfg)) add('write', 'writer', `Write: ${question.enrich.radar.blog_title || question.title}`, `Someone asked this on ${question.enrich.radar.where}. Answer it once, send it to many.`, { item: question.id, act: 'blog' });
  const talk = (await repo.settingsLike(uid, 'mg:')).map((x) => x.value).filter((x) => x.state === 'waiting'); const ans = talk.filter((x) => x.kind === 'answer').length; if (talk.length) add('talk', 'mingle', ans ? `Answer ${some(ans, 'person', 'people')} under your posts` : `Join ${some(talk.length, 'conversation')}`, 'The words are written. Read them and say yes.', { view: 'mingle' });
  const job = items.find((i) => i.kit && ['job', 'lead'].includes(i.kind) && (i.stage || 'saved') === 'saved'); if (job) add('job', 'orbit', `Send your application: ${job.review?.role || job.title}`, `Resume and note are ready${job.review?.fit_score ? `, fit ${job.review.fit_score} of 100` : ''}.`, { item: job.id, act: 'desk' });
  const today = new Date(+now + 330 * 60_000).toISOString().slice(0, 10); const late = items.filter((i) => i.due && i.due < today && i.status !== 'kept'); if (late.length) add('late', 'inbox', `${some(late.length, 'thing')} past the date`, 'Do it, move it or drop it.', { view: 'today' });
  // what is missing, most useful first; one at a time, so it never becomes a wall of settings
  const keys = Object.fromEntries((await listKeys(ctx, uid)).map((k) => [k.id, k.on])); for (const id of ['github', 'bluesky']) keys[id] ||= await isConnected(repo, uid, id); const last = await repo.getSetting(uid, 'radar_last', {}); const profile = await repo.getSetting(uid, 'radar_profile', null); const missing = [], sells = !!(await repo.getSetting(uid, 'outreach_profile', null))?.offering; // Radar already looks for people for their product
  if (!profile?.offering && !sells) missing.push(['offer', 'Tell Radar what you offer', 'It takes a minute, and everything it finds gets closer to your work.', { do: 'radar-setup' }]);
  if (owner && !cfg.ownerClaudeKey && !keys.claude) missing.push(['brain', 'Give your team its own brain', 'With your free Claude or Muse credits nobody waits for the shared allowance.', { brains: true }]);
  if (owner && !cfg.githubToken && !keys.github) missing.push(['github', 'Connect GitHub', 'Then you publish an article with one press, and Radar can send people its link.', { connect: 'github' }]);
  if (!keys.bluesky) missing.push(['bluesky', 'Connect Bluesky', 'Sign in and allow. Mingle finds conversations there and posts what you approve.', { connect: 'bluesky' }]);
  if (!keys.dev && live.length) missing.push(['dev', 'Connect DEV', 'Your articles land there as drafts, ready to publish.', { key: 'dev' }]);
  if (missing[0]) { const [k, t, w, go] = missing[0]; add('set-' + k, { offer: 'radar', bluesky: 'mingle', brain: 'chief', github: 'writer', dev: 'writer' }[k], t, w, go); }
  if (!finds.length && !(sells && !last.at) && (!last.at || now - Date.parse(last.at) > 24 * HOUR)) add('scan', 'radar', 'Send Radar out', last.at ? `Last looked ${since(last.at, now)}.` : 'It has not looked yet.', { do: 'scan' });
  return { moves: out.slice(0, 6), missing: missing.length, clients: clients.length };
}

export async function reachRoute(ctx, { p, M, uid, json }) {
  const ok = (body, status = 200) => ({ status, body }); const { repo } = ctx;
  const run = async (fn) => { try { return ok(await fn()); } catch (e) { if (e.status && (e.status < 500 || e.status === 502)) return ok({ error: e.message }, e.status); const x = explainAIError(e); return ok({ error: x.error }, x.status); } };
  const limited = async () => { if (ctx.aiLimited && (await ctx.aiLimited(uid))) throw Object.assign(new Error('AI limit reached for this hour'), { status: 429 }); };
  if (p === '/api/next' && M === 'GET') return run(() => nextMoves(ctx, uid));
  if (p === '/api/keys' && M === 'GET') return run(async () => ({ keys: (await listKeys(ctx, uid)).filter((k) => !k.brain && (k.on || !['github', 'bluesky', 'threads'].includes(k.id))), brains: await listBrains(ctx, uid), brain_help: (await listKeys(ctx, uid)).filter((k) => k.brain), places: (await repo.getSetting(uid, 'radar_last', {})).places || [] }));
  const k = /^\/api\/keys\/([a-z]+)$/.exec(p); if (k && M === 'PUT') return run(async () => saveKey(ctx, uid, k[1], await json())); if (k && M === 'DELETE') return run(() => dropKey(ctx, uid, k[1]));
  if (p === '/api/numbers' && M === 'POST') return run(async () => { if (repo.limited && (await repo.limited('numbers:' + uid, 40, HOUR))) throw Object.assign(new Error('That is a lot of counting. Try again in an hour.'), { status: 429 }); return readMany(ctx.cfg, (await json()).urls); });
  const m = /^\/api\/items\/([\w-]{8,64})\/(numbers|spread)$/.exec(p); if (!m || M !== 'POST') return null;
  return run(async () => {
    const b = await json(); if (m[2] === 'numbers') { if (repo.limited && (await repo.limited('numbers:' + uid, 40, HOUR))) throw Object.assign(new Error('That is a lot of counting. Try again in an hour.'), { status: 429 }); return countItem(ctx, uid, m[1], { follow: b.follow }); }
    if (b.act === 'mark') return markShared(ctx, uid, m[1], b); if (b.act === 'post') return postIt(ctx, uid, m[1], b); if (b.act === 'dev') return devDraft(ctx, uid, m[1]); if (b.act === 'wordpress') return wpPut(ctx, uid, m[1]); if (b.act === 'home') return setHome(ctx, uid, m[1], String(b.url || ''));
    if (b.again || !(await repo.get(uid, m[1]))?.blog?.posts) await limited(); return sharePack(ctx, uid, m[1], { again: !!b.again });
  });
}
