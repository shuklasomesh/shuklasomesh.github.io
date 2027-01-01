// The browser is what all coworkers work with: an order becomes the right job, signing in lets it go on, and what came of it is said where it was asked for.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { browseRoute, make, next, take } from '../browse.mjs'; import { seeks } from '../many.mjs'; import { aiMany } from '../relay.mjs'; import { decide } from '../chief-mind.mjs';
function world(moves = [], more = {}) {
  const s = new Map(), k = (u, x) => u + '|' + x, asked = []; const repo = { getSetting: async (u, x, d) => structuredClone(s.get(k(u, x)) ?? d), setSetting: async (u, x, v) => { s.set(k(u, x), structuredClone(v)); }, delSetting: async (u, x) => { s.delete(k(u, x)); }, settingsLike: async (u, p) => [...s].filter(([x]) => x.startsWith(k(u, p))).map(([x, value]) => ({ key: x.split('|')[1], value: structuredClone(value) })), limited: async () => false, firstUserId: async () => 1, list: async () => [], ...more };
  return { s, asked, repo, cfg: {}, profileFor: async () => 'Asha, builds small apps', notify: async () => {}, browseThink: async (a) => { asked.push(a); return { say: 'Going on', ref: 0, text: '', goes_out: false, ...moves.shift() }; } };
}
const api = async (ctx, p, body, M = 'POST') => browseRoute(ctx, { p: '/api/browse' + p, M, uid: 1, json: async () => body }), job = (ctx, id) => ctx.s.get('1|bw:' + id);
const page = (els, url = 'https://www.linkedin.com/feed/') => ({ url, title: 'Page', text: 'x'.repeat(600), els }), box = (value) => ({ ref: 1, role: 'textbox', name: 'Add a comment', value }), btn = (name) => ({ ref: 9, role: 'button', name });
const SAID = 'find people who are intrested to talk about ai agents';
test('looking for people is not a post, in any of the words people use', () => {
  for (const t of [SAID, 'Find founders and comment on their posts', 'search for people who write about hiring', 'log dhundo jo AI ke baare me post karte hai', 'लोग ढूंढो जो ऐप बनवाना चाहते हैं', 'reply to people asking for an app']) assert.ok(seeks(t), t);
  for (const t of ['Tell people about my tiffin counter', 'Post this on X: find out how we count', 'write about my search for a kitchen', 'मेरे ऐप के बारे में पोस्ट कर दो', 'Share my new page']) assert.ok(!seeks(t), t);
});
test('found people are answered under their posts, nothing is published', async () => {
  const ctx = world([{ name: 'AI agents', topic: 'building ai agents', kind: 'post' }]); await api(ctx, '/rules', { free: true }, 'PUT'); const h = (await api(ctx, '/many', { task: SAID, places: ['linkedin', 'x'] })).body;
  assert.deepEqual(h.many[0].items.map((x) => x.kind), ['comment', 'comment']); for (const j of h.jobs) { assert.ok(!job(ctx, j.id).given); assert.ok(job(ctx, j.id).walk); }
});
test('a post that came from such a sentence before is ended, and a real one goes on', async () => {
  const ctx = world(); await ctx.repo.setSetting(1, 'bw_many', [{ id: 'a1', task: SAID }, { id: 'b2', task: 'Tell people about my counter' }]); const given = { title: '', body: 'AI agents are great', site: 'x.com' };
  const bad = await make(ctx.repo, 1, { task: 'Publish one post', url: 'https://x.com/', given, many: 'a1' }), good = await make(ctx.repo, 1, { task: 'Publish one post', url: 'https://www.reddit.com/', given, many: 'b2' });
  assert.equal((await take(ctx, 1, 'pc')).job.id, good.id); assert.equal(job(ctx, bad.id).state, 'stopped'); assert.match(job(ctx, bad.id).why, /Nothing was posted/);
});
test('signed in once, and the job goes on without another press; the cloud leaves alone what only this computer may open', async () => {
  const ctx = world([{ act: 'signin' }]); const j = await make(ctx.repo, 1, { task: 'Read my messages', url: 'https://www.linkedin.com/messaging/' }); await take(ctx, 1, 'pc', new Date(), [], []); await next(ctx, 1, j.id, { page: page([btn('Sign in')]) }); assert.equal(job(ctx, j.id).state, 'signin');
  assert.equal((await take(ctx, 1, 'pc', new Date(), [], ['google.com'])).job, null); const r = await take(ctx, 1, 'pc', new Date(), [], ['linkedin.com']); assert.equal(r.job.id, j.id); assert.equal(r.job.state, 'running');
  const c = world(); await c.repo.setSetting(1, 'bw_pc', { open: ['linkedin.com'] }); await make(c.repo, 1, { task: 'Read my messages', url: 'https://www.linkedin.com/messaging/' }); assert.equal((await take(c, 1, 'cloud')).job, null); await make(c.repo, 1, { task: 'Read the news', url: 'https://example.com/' }); assert.match((await take(c, 1, 'cloud')).job.task, /news/);
});
test('a page asked for on the website opens in the window on the computer, once', async () => {
  const ctx = world(); assert.equal((await api(ctx, '/open', { url: 'https://www.instagram.com/accounts/login/' })).status, 200); assert.equal((await api(ctx, '/open', { url: 'http://192.168.1.1/' })).status, 400);
  assert.deepEqual((await take(ctx, 1, 'pc')).open, [{ url: 'https://www.instagram.com/accounts/login/' }]); assert.equal((await take(ctx, 1, 'pc')).open, undefined);
});
test('coworkers comment by themselves where that was chosen; private messages and what Chief thinks up alone are asked', async () => {
  for (const [by, button, url, state] of [['crew', 'Comment', 'https://www.linkedin.com/feed/', 'running'], ['owner', 'Comment', 'https://www.linkedin.com/feed/', 'running'], ['orbit', 'Submit application', 'https://www.linkedin.com/jobs/', 'running'], ['crew', 'Send', 'https://www.linkedin.com/messaging/thread/1/', 'asks'], ['chief', 'Comment', 'https://www.linkedin.com/feed/', 'asks']]) {
    const ctx = world([{ act: 'click', ref: 9, goes_out: true }]); await api(ctx, '/rules', { free: true }, 'PUT'); const j = await make(ctx.repo, 1, { task: 'Do it', url, by }); await take(ctx, 1, 'pc'); const r = await next(ctx, 1, j.id, { page: page([box('Ravi, what did you build it with?'), btn(button)], url) }); assert.equal(r.job.state, state, by + ' ' + button);
  }
});
test('the AI has no daily number for the owner or for a key of their own; for others the shared key is kept safe', async () => {
  const ctx = world([], { limited: async () => true }); assert.equal(await aiMany(ctx, 'bw:', 1, 1, 1), false); assert.equal(await aiMany(ctx, 'bw:', 2, 1, 1), true); assert.equal(await aiMany({ ...ctx, cfg: { ownGemini: true } }, 'bw:', 2, 1, 1), false);
});
test('Chief: an order for the browser comes back into the talk; what cannot start is said as it is', async () => {
  const ctx = world([{ act: 'done', text: 'Ravi and Meena wrote about it.' }]), plans = [{ do: [{ what: 'browser', who: '', text: 'Look who wrote to me on LinkedIn' }], say: 'I look.' }], saw = []; ctx.mindThink = async (o) => { saw.push(o.content); return plans.shift() || { do: [], say: 'Sign in on Naukri once, then Orbit applies.' }; };
  await api(ctx, '/rules', { free: true }, 'PUT'); await take(ctx, 1, 'pc'); let r = await decide(ctx, 1, 'Look who wrote to me on LinkedIn'); assert.match(r.did[0], /browser is open and takes it now/); const id = (await take(ctx, 1, 'pc')).job.id; await next(ctx, 1, id, { page: page([]) });
  assert.match(ctx.s.get('1|chief_chat').said.at(-1).t, /Ravi and Meena/); plans.push({ do: [{ what: 'apply_jobs', who: '', text: 'Backend jobs in Indore, 5' }], say: 'I have applied for five jobs.' }); saw.length = 0;
  r = await decide(ctx, 1, 'apply for 5 backend jobs'); assert.match(saw[1], /STARTED JUST NOW\ndid not start: nobody is signed in/); assert.match(r.say, /Sign in on Naukri/);
  await ctx.repo.setSetting(1, 'bw_pc', { open: ['naukri.com'] }); plans.push({ do: [{ what: 'apply_jobs', who: '', text: 'Backend jobs in Indore, 5' }], say: 'Orbit applies now.' }); r = await decide(ctx, 1, 'apply for 5 backend jobs'); const j = [...ctx.s.values()].find((x) => x?.by === 'orbit'); assert.match(j.task, /up to 5/); assert.match(j.task, /Indore/); assert.equal(j.talk, true);
});
test('Chief: "send 5 offers" sends the offers that are ready, and says what is missing', async () => {
  const ctx = world(), offer = (n, more = {}) => ({ id: 'o' + n, title: 'Project ' + n, url: 'https://www.freelancer.com/projects/' + n, amount: 300, cur: 'USD', days: 7, words: 'I read your project. '.repeat(8), state: 'new', at: new Date().toISOString(), ...more }); await ctx.repo.setSetting(1, 'missions', [{ id: 'm1', on: true, say: 'x', brain: { kind: 'freelance', name: 'Projects', topics: [] }, offers: [offer(1), offer(2), offer(3, { words: 'short' })], last: {}, done: [], count: {} }]);
  const say = []; ctx.mindThink = async (o) => (/STARTED/.test(o.content) ? (say.push(o.content), { do: [], say: 'ok' }) : { do: [{ what: 'send_offers', who: '', text: '5' }], say: 'I send 5 offers now.' });
  await decide(ctx, 1, 'Send 5 offers to people who pay'); assert.match(say[0], /no offer went out.*freelancer\.com/); await ctx.repo.setSetting(1, 'bw_pc', { open: ['freelancer.com'] }); const r = await decide(ctx, 1, 'Send 5 offers to people who pay'); assert.match(r.did[0], /^2 offers go out/); assert.equal([...ctx.s.values()].filter((x) => x?.by === 'offer').length, 2);
  assert.match((await decide(ctx, 1, 'Send 5 offers to people who pay')).did[0], /no offer went out/); ctx.mindThink = async () => ({ do: [{ what: 'send_offers', who: '', text: '5' }], say: 'x' }); assert.equal((await decide(ctx, 1, 'how are you?')).did.length, 0);
});
