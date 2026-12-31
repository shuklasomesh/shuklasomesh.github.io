// The link that says hello by name: a random address, the name only on the page, a visit counted once.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { CODE, helloOwn, helloPage, helloRoute, makeHello, withHello } from '../hello.mjs';
const world = () => { const s = new Map(), repo = { firstUserId: async () => 1, getSetting: async (u, k, d) => structuredClone(s.get(k) ?? d), setSetting: async (u, k, v) => { s.set(k, structuredClone(v)); } }; return { s, repo }; };
test('the signature carries the link, and the page says hello and opens on the right work', async () => {
  const { repo } = world(), c = await makeHello(repo, 1, { name: 'Priya Rao', company: 'Tiffly', role: 'fde', person: 'aa' }); assert.match(c, CODE);
  assert.equal(withHello('Hi Priya,\n\nsee somesh.aicoworkerr.si/fit/x\n\nSomesh Shukla\nsomesh.aicoworkerr.si\n\nNot useful?', c), `Hi Priya,\n\nsee somesh.aicoworkerr.si/fit/x\n\nSomesh Shukla\nsomesh.aicoworkerr.si/hi/${c}\n\nNot useful?`);
  assert.equal(withHello('no signature', c), 'no signature'); assert.match(await helloPage(repo, c, '<!doctype html><html lang="en"><body>'), new RegExp(`<html data-hello="Priya" data-role="fde" data-visit="${c}" lang="en">`)); assert.equal(await helloPage(repo, 'zzzzzzzz', '<html>'), null);
});
test('a name cannot bring markup along', async () => { const { repo } = world(), c = await makeHello(repo, 1, { name: '"><script>x' }); assert.doesNotMatch(await helloPage(repo, c, '<html>'), /<script|""/); });
test('a visit goes into the history once, and only the first one is told', async () => {
  const { s, repo } = world(), told = []; s.set('mr:aa', { id: 'aa', log: [] }); const c = await makeHello(repo, 1, { name: 'Priya', person: 'aa' }); const at = (min) => helloRoute({ repo }, { p: '/api/hire/hello/' + c, M: 'POST', notify: async (x, u, m) => told.push(m.title), now: new Date(Date.UTC(2027, 0, 1, 9, min)) });
  assert.equal((await at(0)).status, 204); await at(5); await at(50); assert.equal(s.get('mr:aa').log.length, 2); assert.deepEqual(told, ['Priya is looking at your portfolio']); assert.equal(await helloRoute({ repo }, { p: '/api/hire/draft', M: 'POST' }), null);
});
test('only the owner makes links by hand, and sees who came', async () => {
  const { repo } = world(), go = (M, b, uid = 1) => helloOwn({ repo }, { p: '/api/hello', M, uid, json: async () => b }); assert.equal((await go('POST', { name: 'A' }, 2)).status, 403); assert.equal((await go('POST', {})).status, 400);
  assert.match((await go('POST', { name: 'Asha' })).body.url, /\/hi\/[a-z0-9]{8}$/); assert.deepEqual((await go('GET')).body.links.map((x) => [x.name, x.seen]), [['Asha', 0]]);
});
