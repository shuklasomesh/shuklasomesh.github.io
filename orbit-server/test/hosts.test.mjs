// Every coworker at its own address: the right page, only our own origins, and a sign-in that is handed on safely.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { HOSTS, appPage, dress, isHost, ourOrigin, sessionRoute } from '../hosts.mjs';
const cfg = { origins: ['https://aicoworkerr.si'] }, ours = (o) => !!ourOrigin(o, cfg, 'aicoworkerr.si');
test('only the coworkers have such an address, and only our own pages may talk to the server', () => {
  for (const x of Object.keys(HOSTS)) { assert.equal(isHost(x), true); assert.equal(ours(`https://${x}.aicoworkerr.si`), true); } for (const x of ['somesh', 'constructor', '__proto__', 'api', '']) assert.equal(isHost(x), false, x);
  assert.equal(ours('https://aicoworkerr.si'), true); for (const o of ['https://somesh.aicoworkerr.si', 'https://orbit.aicoworkerr.si.evil.test', 'http://orbit.aicoworkerr.si', 'https://evil.test', 'https://constructor.aicoworkerr.si', '', null]) assert.equal(ours(o), false, String(o));
});
test('the page is the app with the name of the coworker; everything else goes home', async () => {
  const html = '<!doctype html><html lang="en"><head><title>x</title><link rel="manifest" href="/orbit/manifest.webmanifest"></head></html>', asked = [], o = { site: 'https://aicoworkerr.si', get: async (u) => { asked.push(u); return new Response(html, { headers: { 'content-type': 'text/html' } }); } };
  const r = await appPage('orbit', '/', '', o), t = await r.text(); assert.equal(asked[0], 'https://aicoworkerr.si/orbit/'); assert.match(t, /data-only="orbit"/); assert.match(t, /<title>Orbit/); assert.equal(r.headers.get('x-frame-options'), 'DENY'); assert.equal((await (await appPage('radar', '/app.webmanifest', '', o)).json()).name, 'Radar');
  assert.equal((await appPage('orbit', '/blog/', '', o)).headers.get('location'), 'https://aicoworkerr.si/blog/'); assert.match(dress(html, 'browser'), /Browser/);
});
test('signed in once: the cookie is for our pages only, a bad token never gets one, signing out ends it', async () => {
  const valid = async (t) => t === 'good', go = (x) => sessionRoute({ M: 'POST', ours: true, valid, ...x });
  assert.equal((await go({ ours: false, cookies: 'acw_s=good' })).status, 403); assert.equal((await go({ bearer: 'bad', body: { keep: true } })).status, 401); const k = await go({ bearer: 'good', body: { keep: true } }); assert.match(k.cookie, /HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await go({ cookies: 'a=1; acw_s=good', body: {} })).body.token, 'good'); assert.equal((await go({ cookies: 'acw_s=bad', body: {} })).body.token, null); assert.match((await go({ M: 'DELETE' })).cookie, /Max-Age=0/);
});
