// The marketplace: nothing shows before the owner's yes, only the maker or the owner removes, and an agent gets the task and nothing else.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { marketRoute, marketOpenRoute, openUrl } from '../market.mjs';
function world(fetchImpl) {
  const s = new Map(), k = (u, x) => u + '|' + x, told = [];
  return { told, s, repo: { firstUserId: async () => 1, getSetting: async (u, x, d) => s.get(k(u, x)) ?? d, setSetting: async (u, x, v) => { s.set(k(u, x), structuredClone(v)); }, delSetting: async (u, x) => { s.delete(k(u, x)); }, limited: async () => false }, cfg: { fetchImpl }, marketTell: async (_, u, m) => told.push([u, m]) };
}
const go = (ctx, uid, p, body, M = 'POST') => marketRoute(ctx, { p: '/api/agents' + p, M, uid, json: async () => body });
const mine = { name: 'Shorty', does: 'Writes short subject lines for mails.', maker: 'Asha', kind: 'Writing', link: 'https://shorty.example.com/', endpoint: 'https://shorty.example.com/work' };
const shown = async (ctx) => (await marketOpenRoute(ctx, { p: '/api/agents', M: 'GET' })).body.agents;
test('only https addresses on the open internet', () => {
  for (const bad of ['http://a.com', 'https://localhost/x', 'https://127.0.0.1/', 'https://10.0.0.2', 'https://[::1]/', 'https://a.internal', 'https://u:p@a.com', 'https://a.com:8080', 'javascript:alert(1)', '', null]) assert.equal(openUrl(bad), null, String(bad));
  assert.equal(openUrl('https://a.com/x'), 'https://a.com/x');
});
test('waits for the owner, is shown after the yes without its work address, and can be removed by its maker only', async () => {
  const ctx = world(); const { id, state } = (await go(ctx, 2, '', mine)).body; assert.equal(state, 'waiting'); assert.equal(ctx.told[0][0], 1); assert.ok(ctx.told[0][1].title.includes('Shorty')); assert.deepEqual(await shown(ctx), []);
  assert.equal((await go(ctx, 3, `/${id}/ask`, { message: 'x' })).status, 404); assert.equal((await go(ctx, 2, `/${id}/decide`, { ok: true })).status, 403);
  assert.equal((await go(ctx, 1, '/mine', null, 'GET')).body.waiting.length, 1); assert.equal((await go(ctx, 2, '/mine', null, 'GET')).body.waiting.length, 0);
  await go(ctx, 1, `/${id}/decide`, { ok: true }); const [a] = await shown(ctx); assert.equal(a.live, true); assert.ok(!('endpoint' in a) && !('uid' in a));
  assert.equal((await go(ctx, 3, '', mine)).status, 409); assert.equal((await go(ctx, 3, `/${id}/remove`, {})).status, 403); await go(ctx, 2, `/${id}/remove`, {}); assert.deepEqual(await shown(ctx), []);
});
test('a task reaches the agent alone, the answer comes back as text, a bad answer is said plainly', async () => {
  let got, answer = () => Response.json({ reply: '<b>hi</b>' }); const ctx = world(async (u, o) => { got = { u, o }; return answer(); }); const { id } = (await go(ctx, 1, '', mine)).body;
  assert.equal((await go(ctx, 5, `/${id}/ask`, { message: 'one' })).body.reply, '<b>hi</b>'); assert.deepEqual(JSON.parse(got.o.body), { message: 'one' }); assert.equal(got.o.redirect, 'manual'); assert.equal((await shown(ctx))[0].used, 1);
  answer = () => new Response('nope'); assert.equal((await go(ctx, 5, `/${id}/ask`, { message: 'x' })).status, 502); answer = () => new Response(null, { status: 302, headers: { location: 'https://x.com' } }); assert.equal((await go(ctx, 5, `/${id}/ask`, { message: 'x' })).status, 502);
});
test('a name on the internet that points inside is refused', async () => {
  let n = 0; const ctx = world(async () => { n++; return Response.json({ reply: 'x' }); }); ctx.cfg.resolveHost = async () => ['10.0.0.5']; const { id } = (await go(ctx, 1, '', mine)).body; assert.equal((await go(ctx, 1, `/${id}/ask`, { message: 'x' })).status, 502); assert.equal(n, 0);
});
test('a freelancer: one card each, open after the yes, and a letter reaches only that person', async () => {
  const ctx = world(), told = []; ctx.notify = async (c, u, m) => told.push([u, m]); ctx.repo.userById = async (u) => ({ id: u, email: `u${u}@example.com` }); const card = { who: 'person', name: 'Meena', does: 'Edits short videos for small shops.', skills: 'Reels, Canva, Canva', city: 'Indore', link: 'https://meena.example.com' };
  assert.equal((await go(ctx, 2, '', { ...card, skills: '' })).status, 400); const { id, state } = (await go(ctx, 2, '', card)).body; assert.equal(state, 'waiting'); assert.deepEqual(await shown(ctx), []); assert.equal((await go(ctx, 3, `/${id}/ask`, { message: 'Please edit three reels' })).status, 404); await go(ctx, 1, `/${id}/decide`, { ok: true });
  const [a] = await shown(ctx); assert.deepEqual([a.who, a.skills, a.city], ['person', ['Reels', 'Canva'], 'Indore']); assert.doesNotMatch(JSON.stringify(a), /@/); assert.equal((await go(ctx, 3, `/${id}/ask`, { message: 'hi' })).status, 400); assert.equal((await go(ctx, 2, `/${id}/ask`, { message: 'Please edit three reels' })).status, 409);
  const r = await go(ctx, 3, `/${id}/ask`, { message: 'Please edit three reels' }); assert.deepEqual(r.body, { sent: true }); assert.equal(told[0][0], 2); let m = (await go(ctx, 2, '/mine', null, 'GET')).body; assert.equal(m.asked[0].from, 'u3@example.com'); assert.deepEqual((await go(ctx, 1, '/mine', null, 'GET')).body.asked, []); await go(ctx, 2, '/asked', { id: m.asked[0].id }); assert.deepEqual((await go(ctx, 2, '/mine', null, 'GET')).body.asked, []);
  assert.equal((await go(ctx, 2, '', { ...card, city: 'Bhopal' })).body.id, id, 'a second card replaces the first'); assert.deepEqual(await shown(ctx), [], 'and is looked at again');
});
