// The coworker with its own browser: what goes out alone, what asks, what is the person's, and what is written down.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { browseRoute, kindOf, slot, take, next, answer, MAX_STEPS } from '../browse.mjs';
function world(moves = []) {
  const s = new Map(), k = (u, x) => u + '|' + x, asked = [], told = []; const repo = { getSetting: async (u, x, d) => structuredClone(s.get(k(u, x)) ?? d), setSetting: async (u, x, v) => { s.set(k(u, x), structuredClone(v)); }, delSetting: async (u, x) => { s.delete(k(u, x)); }, settingsLike: async (u, p) => [...s].filter(([x]) => x.startsWith(k(u, p))).map(([x, value]) => ({ key: x.split('|')[1], value: structuredClone(value) })), limited: async () => false };
  return { s, asked, told, repo, cfg: {}, profileFor: async () => 'Asha, builds small apps', notify: async (c, u, m) => { told.push(m); }, browseThink: async (a) => { asked.push(a); return { say: 'Going on', ref: 0, text: '', goes_out: false, ...moves.shift() }; } };
}
const api = async (ctx, p, body, M = 'POST') => browseRoute(ctx, { p: '/api/browse' + p, M, uid: 1, json: async () => body });
const page = (els, url = 'https://www.linkedin.com/feed/', text = '') => ({ url, title: 'Page', text, els });
const box = (value, name = 'Text editor') => ({ ref: 1, role: 'textbox', name, value }), btn = (name, ref = 2, role = 'button') => ({ ref, role, name });
const job = async (ctx, rules = { free: true }) => { await api(ctx, '/rules', rules, 'PUT'); const j = (await api(ctx, '', { task: 'Answer the post by Ravi' })).body.job; assert.equal(j.state, 'queued'); return (await take(ctx, 1, 'pc')).job.id; };
test('which presses go out', () => {
  const k = (name, value = '', more = {}, url) => kindOf({ act: 'click', ref: 2, ...more }, page([box(value), btn(name)], url));
  assert.equal(k('Post', 'hi'), 'post'); assert.equal(k('Post'), ''); assert.equal(k('Comment'), ''); assert.equal(k('Comment', 'nice'), 'comment'); assert.equal(k('Send'), 'message'); assert.equal(k('Connect'), 'connect'); assert.equal(k('Invite Ravi to connect'), 'connect'); assert.equal(k('Save'), 'save'); assert.equal(k('Pay ₹500'), 'pay'); assert.equal(k('Place your order'), 'pay'); assert.equal(k('Delete post'), 'delete'); assert.equal(k('I agree'), 'agree'); assert.equal(k("I'm not a robot"), 'human'); assert.equal(k('Next'), ''); assert.equal(k('Show more'), '');
  assert.equal(k('Post', 'hi', {}, 'https://x.com/a/status/1'), 'comment'); assert.equal(k('Bazinga', '', { goes_out: true }), 'other'); assert.equal(kindOf({ act: 'click', ref: 2 }, page([box('नमस्ते रवि'), btn('भेजें')]), ['नमस्ते रवि']), 'other');
  assert.equal(kindOf({ act: 'click', ref: 2 }, page([btn('Buy a used car: seven things to know first', 2, 'link')])), ''); assert.equal(kindOf({ act: 'press', key: 'Enter', ref: 1 }, page([box('hello')])), 'message'); assert.equal(kindOf({ act: 'press', key: 'Enter', ref: 1 }, page([{ ...box('jobs'), search: true }])), '');
});
test('free: goes out without a question, is written down and checked on the page; the same words do not go out twice', async () => {
  const ctx = world([{ act: 'type', ref: 1, text: 'Good point, Ravi' }, { act: 'click', ref: 2 }, { act: 'done', text: 'Answered' }]); const id = await job(ctx);
  assert.equal((await next(ctx, 1, id, { page: page([box(''), btn('Comment')]) })).move.text, 'Good point, Ravi');
  const r = await next(ctx, 1, id, { page: page([box('Good point, Ravi'), btn('Comment')]), result: { ok: true } }); assert.equal(r.job.state, 'running'); assert.equal(r.move.label, 'Comment'); assert.deepEqual(r.move.hold, [{ ref: 1, value: 'Good point, Ravi' }]);
  const d = await next(ctx, 1, id, { page: page([box('')], undefined, 'Asha: Good point, Ravi'), result: { ok: true } }); assert.equal(d.job.state, 'done'); const h = (await api(ctx, '', null, 'GET')).body; assert.equal(h.log[0].seen, 'seen'); assert.equal(h.log[0].who, 'alone'); assert.ok(ctx.told.at(-1).title.startsWith('Done'));
  const two = world([{ act: 'click', ref: 2 }]); two.s.set('1|bw_log', structuredClone(ctx.s.get('1|bw_log'))); const id2 = await job(two); const x = await next(two, 1, id2, { page: page([box('Good point,  Ravi'), btn('Comment')]) }); assert.equal(x.move.act, 'wait'); assert.match(x.job.steps[0].note, /went out before/);
});
test('ask first: waits with the exact words, the answer from a phone reaches the browser, an edit is typed before the press', async () => {
  const ctx = world([{ act: 'click', ref: 2 }]); const id = await job(ctx, { free: false }); const r = await next(ctx, 1, id, { page: page([box('Hello all'), btn('Post')]) }); assert.equal(r.move, null); assert.equal(r.job.state, 'asks'); assert.equal(r.job.ask.words, 'Hello all'); assert.equal((await take(ctx, 1, 'pc')).job, null);
  await answer(ctx, 1, id, { yes: true, text: 'Hello everyone' }); const t = await take(ctx, 1, 'pc'); assert.equal(t.job.id, id); assert.deepEqual(t.move.before, { ref: 1, text: 'Hello everyone' }); assert.equal((await take(ctx, 1, 'pc')).move, null); assert.equal(ctx.s.get('1|bw_log')[0].words, 'Hello everyone'); await assert.rejects(answer(ctx, 1, id, { yes: true }), { status: 409 });
});
test('nobody chose yet: it asks', async () => { const ctx = world([{ act: 'click', ref: 2 }]); const id = await job(ctx, {}); assert.equal((await next(ctx, 1, id, { page: page([box('x y'), btn('Post')]) })).job.state, 'asks'); });
test('money, human checks, passwords and Hacker News stay with the person, deleting and terms ask, also when free', async () => {
  for (const [els, m, state, url] of [[[btn('Pay now')], { act: 'click', ref: 2 }, 'yours'], [[btn('Verify you are human')], { act: 'click', ref: 2 }, 'yours'], [[btn('Delete')], { act: 'click', ref: 2 }, 'asks'], [[btn('Accept')], { act: 'click', ref: 2 }, 'asks'], [[{ ref: 1, role: 'textbox', name: 'Password', secret: true, value: 'hunter2' }], { act: 'type', ref: 1, text: 'x' }, 'signin'], [[box('hi there'), btn('add comment')], { act: 'click', ref: 2 }, 'yours', 'https://news.ycombinator.com/item?id=1']]) {
    const ctx = world([m]); const id = await job(ctx); const r = await next(ctx, 1, id, { page: page(els, url) }); assert.equal(r.job.state, state, els[0].name); assert.equal(r.move, null); assert.ok(!JSON.stringify([...ctx.s]).includes('hunter2')); assert.equal(ctx.told.length, 1);
  }
});
test('the daily number, words to leave alone, everything stopped, steps', async () => {
  let ctx = world([{ act: 'click', ref: 2 }]); ctx.s.set('1|bw_log', Array.from({ length: 3 }, () => ({ site: 'linkedin.com', at: new Date().toISOString(), seen: 'seen' }))); let id = await job(ctx, { free: true, cap: 3 }); assert.match((await next(ctx, 1, id, { page: page([box('a b'), btn('Post')]) })).job.why, /enough/);
  ctx = world([{ act: 'click', ref: 2 }]); id = await job(ctx, { free: true, never: ['Acme'] }); assert.match((await next(ctx, 1, id, { page: { ...page([btn('Next')]), title: 'ACME ads' } })).job.why, /Acme/);
  ctx = world(); id = await job(ctx); await api(ctx, '/rules', { on: false }, 'PUT'); assert.equal((await next(ctx, 1, id, { page: page([]) })).job.state, 'stopped'); assert.equal((await api(ctx, '', { task: 'something long' })).status, 409); assert.equal((await take(ctx, 1, 'pc')).off, true);
  ctx = world(Array.from({ length: 99 }, (_, n) => ({ act: 'scroll', text: 'down ' + n }))); id = await job(ctx); let r; for (let n = 0; n <= MAX_STEPS; n++) r = await next(ctx, 1, id, { page: page([]) }); assert.equal(r.job.state, 'stuck');
});
test('only addresses on the open internet, and no page can send text away inside an address', async () => {
  for (const [to, ok] of [['https://example.com/a', 1], ['http://example.com', 0], ['https://127.0.0.1/', 0], ['https://evil.com/?q=' + 'x'.repeat(200), 0]]) { const ctx = world([{ act: 'open', text: to }]); const id = await job(ctx); assert.equal((await next(ctx, 1, id, { page: page([]) })).move.act, ok ? 'open' : 'wait', to); }
});
test('one browser at a time, and coworkers that start by the clock', async () => {
  const ctx = world(); await job(ctx); assert.equal((await take(ctx, 1, 'laptop')).other, true); const at = (t) => new Date(t + '+05:30'); const c = { every: 'day', at: '09:00' };
  assert.equal(slot(c, at('2026-12-30T08:59'), 330), ''); assert.equal(slot(c, at('2026-12-30T09:01'), 330), '2026-12-30'); assert.equal(slot({ every: 'weekdays', at: '09:00' }, at('2027-01-02T10:00'), 330), '');
  const w = world(); assert.equal((await api(w, '/crew', { name: 'Morning', does: 'Read my LinkedIn notifications', every: 'day', at: '00:00' })).status, 200); assert.equal((await take(w, 1, 'pc')).job, null); assert.equal((await take(w, 1, 'pc', new Date(Date.now() + 864e5))).job.name, 'Morning');
  assert.equal((await api(w, '/crew', { name: 'x', does: 'short' })).status, 400);
});
