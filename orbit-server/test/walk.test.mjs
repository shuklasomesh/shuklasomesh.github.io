// Mingle's walk: one place at a time, only answers, and the promises hold in code whatever the AI writes.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { next, queueJob, take } from '../browse.mjs'; import { walkNow, mingleTick, cleanSettings } from '../mingle.mjs'; import { PLACES, placesOf, walkTask, eachOf } from '../walk.mjs';
const T = new Date('2026-12-31T06:00:00Z');
function world(moves = [], mingle = {}) {
  const s = new Map(), repo = { getSetting: async (u, x, d) => structuredClone(s.get(x) ?? d), setSetting: async (u, x, v) => { s.set(x, structuredClone(v)); }, delSetting: async (u, x) => { s.delete(x); }, settingsLike: async (u, p) => [...s].filter(([x]) => x.startsWith(p)).map(([key, value]) => ({ key, value: structuredClone(value) })), limited: async () => false };
  s.set('mingle', { topics: ['too many mails', 'finding customers'], about: 'builds small apps', product: { name: 'Zed', what: 'Sorts mail.', mine: 'I work on Zed' }, go: true, places: ['reddit', 'x'], ...mingle }); s.set('bw_rules', { on: true, free: true, cap: 10, never: [] });
  return { s, repo, cfg: { geminiKey: 'k' }, profileFor: async () => 'Asha', notify: async () => {}, browseThink: async () => ({ say: 'Going on', ref: 0, text: '', goes_out: false, ...moves.shift() }) };
}
const url = 'https://www.reddit.com/r/smallbiz/comments/abc/mail/', page = (words, u = url, button = 'Comment', text = '') => ({ url: u, title: 'Drowning in mail', text, els: [{ ref: 1, role: 'textbox', name: 'Add a comment', value: words }, { ref: 2, role: 'button', name: button }] });
const click = { act: 'click', ref: 2, goes_out: true };
async function start(ctx) { const j = await queueJob(ctx, 1, { name: 'Mingle', by: 'mingle', walk: 'reddit', each: 3, url: PLACES.reddit.find('mail'), task: 'Find people and answer them' }); await take(ctx, 1, 'pc', T); return j.id; }
const press = async (ctx, id, words, u, button) => next(ctx, 1, id, { page: page(words, u, button) }, T), note = (r) => r.job.steps.at(-1).note || '';
test('the places: chosen, or wherever the person is signed in; every search address opens and the job fits', () => {
  assert.deepEqual(placesOf({ places: null }, ['google.com', 'linkedin.com', 'github.com']), ['linkedin', 'youtube']); assert.deepEqual(placesOf({ places: [] }, ['x.com']), []); assert.deepEqual(cleanSettings({ places: ['x', 'x', 'constructor', 'hn'] }).places, ['x']);
  for (const p of Object.keys(PLACES)) { assert.equal(new URL(PLACES[p].find('क & b')).protocol, 'https:'); assert.ok(walkTask(p, 'a'.repeat(60), { about: 'b'.repeat(400), product: { name: 'n'.repeat(60), what: 'w'.repeat(300), mine: 'm'.repeat(80) } }, 'v'.repeat(560)).length <= 2000, p); }
});
test('an answer goes out alone after the one yes, and asks before it', async () => {
  const a = world([click]); let r = await press(a, await start(a), 'We hit this too. What did you do with the invoices?'); assert.equal(r.move.act, 'click'); assert.equal(a.s.get('bw_log')[0].walk, 'reddit');
  const b = world([click], { go: false }); r = await press(b, await start(b), 'We hit this too. What did you do with the invoices?'); assert.equal(r.job.state, 'asks'); assert.equal(b.s.get('bw_log'), undefined);
});
test('what does not belong is not pressed', async () => {
  for (const [words, button, why] of [['', 'Follow', /only answers/], ['Hello', 'Send', /only answers/], ['Great post!', 'Comment', /only praise/], ['Look at https://zed.example for this', 'Comment', /link/], ['Zed sorts exactly this kind of mail for you', 'Comment', /I work on Zed/]]) { const c = world([click]), r = await press(c, await start(c), words, url, button); assert.equal(r.move.act, 'wait', words + button); assert.match(note(r), why); assert.equal(c.s.get('bw_log'), undefined); }
  const c = world([click]), r = await press(c, await start(c), 'Zed sorts exactly this kind of mail (I work on Zed)'); assert.equal(r.move.act, 'click');
});
test('Enter under a post is an answer; one under each post; three and it is finished', async () => {
  const c = world([{ act: 'press', ref: 1, text: 'Enter' }, click, click, click]), id = await start(c); const go = (n, u) => press(c, id, `A real answer number ${n} about the invoices`, u);
  assert.equal((await go(1)).move.act, 'press'); assert.match(note(await go(2)), /answer already/); assert.equal((await go(3, url.replace('abc', 'abd'))).move.act, 'click'); assert.equal((await go(4, url.replace('abc', 'abe'))).move.act, 'click');
  const r = await next(c, 1, id, { page: page('') }, T); assert.equal(r.job.state, 'done'); assert.equal(c.s.get('bw_log').length, 3);
});
test('Facebook keeps the post in the address: two posts are two, the same one is one; a page that is off limits is not used', async () => {
  const fb = 'https://www.facebook.com/permalink.php?story_fbid=', c = world([click, click, click, { act: 'type', ref: 1, text: 'Hello there' }]), id = await start(c); const go = (n, x) => press(c, id, `A real answer number ${n} about the invoices`, fb + x);
  assert.equal((await go(1, 'a1')).move.act, 'click'); assert.equal((await go(2, 'b2')).move.act, 'click'); assert.match(note(await go(3, 'a1')), /answer already/);
  c.s.set('bw_rules', { on: true, free: true, cap: 10, never: ['OtherCo'] }); const p = page('', fb + 'c3'); p.els[0].name = 'Comment as OtherCo'; const r = await next(c, 1, id, { page: p }, T); assert.equal(r.job.state, 'stopped'); assert.match(r.job.why, /leave alone/);
});
test('one place after the other, two at a time, and what went out is in the book once', async () => {
  const c = world(); const w = await walkNow(c, 1, T); assert.ok(['Reddit', 'X'].includes(w.place)); const both = world(), b1 = await walkNow(both, 1, T), b2 = await walkNow(both, 1, T, b1); assert.notEqual(b1.place, b2.place); assert.equal(await walkNow(both, 1, T, b2), null); const j = [...c.s].find(([k]) => k.startsWith('bw:')); assert.match(j[1].url, /search/); assert.ok(j[1].walk);
  c.s.set(j[0], { ...j[1], state: 'signin' }); const w2 = await walkNow(c, 1, T, w); assert.notEqual(w2.place, w.place); const k = [...c.s].filter(([x]) => x.startsWith('bw:')).at(-1); c.s.set(k[0], { ...k[1], state: 'done' }); assert.equal((await walkNow(c, 1, T, w2)).place, w2.place); const k3 = [...c.s].filter(([x]) => x.startsWith('bw:')).at(-1); c.s.set(k3[0], { ...k3[1], state: 'done' }); assert.equal(await walkNow(c, 1, T, { ...w2, done: [...w2.done, w2.done[1]] }), null); // nothing found twice: enough for today
  c.s.set('bw_log', [{ id: 'l1', at: T.toISOString(), site: 'reddit.com', url, kind: 'comment', words: 'An answer', who: 'alone', job: 'j', walk: 'reddit', title: 'Drowning in mail', seen: 'seen', after: url }]); c.s.set('mingle_state', { score_at: T.toISOString(), walk: w2, day: 'd' });
  for (let i = 0; i < 2; i++) await mingleTick(c, 1, { now: T, day: 'd', hm: '11:30', on: true }, async () => {}); const book = [...c.s].filter(([x]) => x.startsWith('mg:')); assert.equal(book.length, 1); assert.equal(book[0][1].state, 'posted'); assert.equal(book[0][1].place, 'reddit');
  const n = world([], { places: null }); assert.equal(await walkNow(n, 1, T), null);
});
test('the person chooses how many: up to 40 a day on each place, in walks of ten', async () => {
  assert.equal(cleanSettings({ each: 12 }).each, 12); assert.equal(cleanSettings({ each: 900 }).each, 40); assert.equal(cleanSettings({ each: 'x' }).each, 3); assert.equal(cleanSettings({}).each, 3);
  const out = (n) => Array.from({ length: n }, (_, i) => ({ id: 'l' + i, at: T.toISOString(), site: 'reddit.com', url: url + i, kind: 'comment', words: 'w' + i, job: 'old', walk: 'reddit', seen: 'seen' }));
  const c = world([], { places: ['reddit'], each: 12 }); await walkNow(c, 1, T); const job = () => [...c.s].filter(([k]) => k.startsWith('bw:')).at(-1); assert.equal(job()[1].each, 10); assert.match(job()[1].task, /up to 10 of them/);
  assert.equal(eachOf({ each: 3 }, 'instagram'), 15); assert.equal(eachOf({ each: 3 }, 'x'), 3); assert.equal(eachOf({ each: 12 }, 'instagram'), 12); assert.equal(eachOf(cleanSettings({ much: { instagram: 90, x: 7, constructor: 5 } }), 'instagram'), 40); assert.deepEqual(cleanSettings({ much: { x: 7, constructor: 5 } }).much, { x: 7 });
  c.s.set(job()[0], { ...job()[1], state: 'done' }); c.s.set('bw_log', out(10)); assert.equal((await walkNow(c, 1, T, { day: '2026-12-31', done: ['reddit', 'reddit'] })).place, 'Reddit'); assert.equal(job()[1].each, 2);
  const over = world([click], { each: 12 }); over.s.set('bw_log', out(11)); let r = await press(over, await start(over), 'We hit this too. What did you do with the invoices?'); assert.equal(r.move.act, 'click'); // past the browser's ten, because they chose twelve
  const full = world([click], { each: 12 }); full.s.set('bw_log', out(12)); r = await press(full, await start(full), 'We hit this too. What did you do with the invoices?'); assert.equal(r.job.state, 'done'); assert.match(r.job.why, /number you chose/);
});
