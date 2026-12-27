// The website check and what the coworkers do with a website, through the Cloudflare Worker, with stand-in websites.
// node --import ./orbit-server/test/shim/register.mjs --test orbit-server/test/sitecheck.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './shim/d1.mjs';
import { checkSite, judge, priceOf, readPage, shutOut, siteUrl, UA } from '../sitecheck.mjs';

const WORDS = 'We bake birthday cakes in Indore and bring them to your door the same day. Choose a size, tell us the name to write, and pay when it arrives. '.repeat(4);
const page = (o = {}) => `<html><head>${o.title === null ? '' : `<title>${o.title ?? 'Birthday cakes in Indore, same day'}</title>`}<meta name="viewport" content="width=device-width">${o.head ?? '<meta name="description" content="Fresh cakes at your door today."><meta property="og:image" content="/c.png">'}</head><body>${o.body ?? `<h1>Cakes today</h1><p>${WORDS}</p><a href="/order">Order</a><a href="/about">About</a>`}</body></html>`;
const html = (s, status = 200, h = {}) => new Response(s, { status, headers: { 'content-type': 'text/html', ...h } });
/* a stand-in web: address -> answer. Anything not named is a 404 page */
const web = (map, seen = []) => async (u, init) => { u = String(u); seen.push({ u, ua: new Headers(init?.headers).get('user-agent') }); const v = map[u] ?? map[u.replace(/\/$/, '')]; if (v === 'down') throw new Error('fetch failed'); if (typeof v === 'function') return v(); if (v == null) return html('<title>Not found</title>', 404); return typeof v === 'string' ? html(v) : v; };
const good = (h = 'cakes.example') => ({ [`https://${h}`]: page(), [`https://${h}/order`]: page({ title: 'Order a cake' }), [`https://${h}/about`]: page({ title: 'Who bakes' }), [`https://www.${h}`]: page(), [`https://${h}/c.png`]: () => new Response('x', { headers: { 'content-type': 'image/png' } }), [`https://${h}/robots.txt`]: () => new Response(`User-agent: *\nDisallow: /admin\nSitemap: https://${h}/sitemap.xml`), [`https://${h}/sitemap.xml`]: () => new Response(`<urlset><url><loc>https://${h}/</loc></url><url><loc>https://${h}/order</loc></url></urlset>`) });
const pub = async () => ['93.184.216.34']; const look = (map, u = 'cakes.example', seen) => checkSite({ fetchImpl: web(map, seen), resolveHost: pub }, u); const ids = (r) => r.problems.map((p) => p.id);

test('a healthy site gets no complaints, and the reader says who it is', async () => {
  const seen = []; const r = await look(good(), 'cakes.example', seen); assert.deepEqual(ids(r), []); assert.equal(r.host, 'cakes.example'); assert.equal(r.count, 3); assert.equal(r.picture, 'https://cakes.example/c.png'); assert.equal(priceOf(r.problems), 0);
  assert.ok(seen.every((x) => x.ua === UA)); assert.match(UA, /aicoworkerr-check/); assert.ok(seen.length <= 16, 'asks for little: ' + seen.length);
});
test('what keeps Google out is found and comes first', async () => {
  const m = good(); m['https://cakes.example'] = page({ title: 'Vite + React', head: '<meta name="robots" content="noindex, nofollow"><link rel="canonical" href="http://localhost:3000/">' }); m['https://cakes.example/robots.txt'] = () => new Response('User-agent: *\nDisallow: /'); m['https://cakes.example/about'] = undefined;
  const r = await look(m); assert.deepEqual(ids(r).slice(0, 3).sort(), ['canonical', 'noindex', 'robots']); for (const x of ['title', 'description', 'dead', 'image']) assert.ok(ids(r).includes(x), x); const lv = r.problems.map((p) => ({ stop: 0, hurts: 1, small: 2 })[p.level]); assert.deepEqual(lv, [...lv].sort()); assert.match(r.problems.find((p) => p.id === 'dead').saw, /\/about answers 404/);
  m['https://cakes.example'] = () => html(page(), 200, { 'x-robots-tag': 'noindex' }); assert.ok(ids(await look(m)).includes('noindex'), 'the header counts too');
});
test('robots.txt: only a real shut door counts', () => {
  assert.equal(shutOut('User-agent: *\nDisallow: /'), true); assert.equal(shutOut('User-agent: *\nDisallow:'), false); assert.equal(shutOut('User-agent: *\nDisallow: /admin'), false); assert.equal(shutOut('User-agent: BadBot\nDisallow: /'), false); assert.equal(shutOut('User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /'), false); assert.equal(shutOut('User-agent: googlebot\nUser-agent: bingbot\nDisallow: / # all'), true); assert.equal(shutOut(''), false);
});
test('an app that is empty without its code is told so; a short plain page is not', async () => {
  const m = good(); m['https://cakes.example'] = page({ body: '<div id="root"></div><script src="/a.js"></script>' }); const r = await look(m); assert.equal(r.problems[0].id, 'empty'); assert.equal(priceOf(r.problems), 5000); assert.ok(!ids(r).includes('act'), 'an empty page is not also blamed for having no button');
  m['https://cakes.example'] = page({ body: '<h1>Cakes</h1><p>We bake cakes for birthdays in Indore. Call us on the phone today please, thank you.</p><script src="/count.js"></script>' }); assert.ok(!ids(await look(m)).includes('empty'));
});
test('www, http, a parked page, twins, a wrong sitemap and a missing picture', async () => {
  let m = good(); m['https://www.cakes.example'] = 'down'; assert.ok(!ids(await look({ ...m, 'http://www.cakes.example': page() })).includes('nothing')); const w = (await look(m)).problems.find((p) => p.id === 'www'); assert.match(w.title, /www\.cakes\.example/);
  m = good(); m['https://cakes.example'] = 'down'; m['http://cakes.example'] = page(); assert.ok(ids(await look(m)).includes('http'));
  assert.equal((await look({ 'https://cakes.example': page({ title: 'cakes.example', body: '<p>This domain is parked. Buy this domain.</p>' }) })).problems[0].id, 'parked');
  m = good(); m['https://cakes.example/order'] = page(); m['https://cakes.example/about'] = page(); m['https://cakes.example/sitemap.xml'] = () => new Response('<urlset><url><loc>https://old.example/</loc></url></urlset>'); m['https://cakes.example/c.png'] = undefined; const r = await look(m); for (const x of ['twins', 'sitemap', 'image']) assert.ok(ids(r).includes(x), x); assert.match(r.problems.find((p) => p.id === 'image').title, /does not open/);
});
test('it says why it could not look, and never opens a private address', async () => {
  const no = async (map, u, re, status) => assert.rejects(look(map, u), (e) => { assert.match(e.message, re); assert.equal(e.status, status); return true; });
  await no({ 'https://cakes.example': () => html('no', 403) }, undefined, /turned our reader away/, 422); await no({ 'https://cakes.example': () => html('no', 500) }, undefined, /error \(500\)/, 422); await no({ 'https://cakes.example': 'down', 'http://cakes.example': 'down' }, undefined, /did not open/, 422);
  await no({}, 'https://instagram.com/me', /your own website/, 400); await no({}, 'hello there', /address of your website/, 400); await no({}, 'https://a:b@cakes.example', /name and password/, 400); await no({}, 'file:///etc/passwd', /not a web address/, 400);
  const seen = []; await assert.rejects(checkSite({ fetchImpl: web({}, seen), resolveHost: async () => ['10.0.0.4'] }, 'inside.example'), /public internet/); assert.equal(seen.length, 0); await assert.rejects(checkSite({ fetchImpl: web({}, seen), resolveHost: pub }, 'http://127.0.0.1:8787/'), /public internet/); assert.equal(seen.length, 0);
  assert.equal(siteUrl(' example.com/shop#x ').url.href, 'https://example.com/shop');
});
test('reading a page: hidden comments do not count, and odd quoting is understood', () => {
  const p = readPage(`<!-- <title>Old</title><meta name=robots content=noindex> --><title>\n Tea &amp; more </title><meta content='Good tea' name='description'><meta name=viewport content=width=device-width><a href='/x#y'>x</a>`, 'https://t.example/', new Headers()); assert.equal(p.title, 'Tea & more'); assert.equal(p.description, 'Good tea'); assert.equal(p.noindex, false); assert.equal(p.phone, true); assert.deepEqual(p.links, ['https://t.example/x#y']);
  assert.ok(judge({ home: { ...p, words: 100, text: '' }, pages: [], dead: [], robots: {}, count: 1, map: 'none' }).some((x) => x.id === 'one' && x.who === 'writer'));
});

/* ---------------- the routes, and the four coworkers ---------------- */
const here = path.dirname(fileURLToPath(import.meta.url)), realFetch = globalThis.fetch, O = 'https://orbit.test'; const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
let env, dir, db, worker, owner, other; const net = { aiDown: false, map: {} }, seen = { ai: [], web: [], out: [] };
const READ = { name: 'Indore Cakes', what: 'Birthday cakes brought to your door the same day in Indore.', who: 'Parents in Indore', clear: false, unclear: 'It does not say what a cake costs.', questions: [{ ask: 'same day birthday cake indore', title: 'How to get a birthday cake today in Indore' }, { ask: 'eggless cake near me', title: 'Where to find an eggless cake' }], searches: ['birthday cake delivery', 'same day cake'] };
const call = async (M, p, body, token = owner, ip = '1.1.1.1') => { const w = []; const r = await worker.fetch(new Request(O + p, { method: M, headers: { 'cf-connecting-ip': ip, 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, { waitUntil: (x) => w.push(x), passThroughOnException() {} }); await Promise.allSettled(w); return { status: r.status, body: await r.json().catch(() => null) }; };
before(async () => {
  globalThis.fetch = async (input, init = {}) => {
    const u = input instanceof Request ? input.url : String(input);
    if (u.includes('/models?')) return J({ models: [{ name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] }] });
    if (u.includes(':generateContent')) {
      if (net.aiDown) return J({ error: { message: 'quota', code: 429 } }, 429); const b = JSON.parse(init.body); const sys = b.systemInstruction?.parts?.[0]?.text || '', q = b.contents.at(-1).parts.map((x) => x.text).join(''); seen.ai.push({ sys, q });
      const say = (o) => J({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] }, finishReason: 'STOP' }] });
      if (b.tools?.some((t) => t.google_search)) return J({ candidates: [{ groundingMetadata: { groundingChunks: [{ web: { uri: 'https://forum.example/t/1' } }, { web: { uri: 'https://shop.example/' } }] }, content: { parts: [{ text: '[{"url":"https://forum.example/t/1","title":"Any baker for tonight?","text":"I need a cake in Indore tonight.","where":"Indore forum"},{"url":"https://shop.example/","title":"We sell cakes","text":"Buy ours","where":"Shop"},{"url":"https://invented.example/9","title":"Need cake","text":"x","where":"y"}]' }] } }] });
      if (/front page of a website as a stranger/.test(sys)) return say(READ); if (/right now, the problem/.test(sys)) return say({ fits: [{ index: 0, why: 'Needs a cake tonight.' }, { index: 77, why: 'made up' }, { index: 0, why: 'twice' }] });
      return say({ title: 'How to get a birthday cake today in Indore', description: 'A short guide.', tags: ['cakes'], home: 'product', slug: 'cake-today', series: 'product', body: 'Ask before noon.', picks: [], people: [], leads: [], comments: [] });
    }
    if (/hn\.algolia/.test(u)) return J({ hits: [] }); if (/dns/i.test(u) && !/example/.test(new URL(u).hostname)) return J({ Status: 0, Answer: [{ type: 1, data: '93.184.216.34' }] });
    if (u.startsWith('https://api.github.com/app-manifests/')) return J({ client_id: 'Iv1.app', client_secret: 'ghs', slug: 'aico' }, 201); if (u === 'https://github.com/login/oauth/access_token') return J({ access_token: 'ghu_1' }); if (u === 'https://api.github.com/user') return J({ login: 'me' }); if (u === 'https://api.github.com/user/installations') return J({ installations: [{ id: 1, app_slug: 'aico' }] });
    if (/\.example/.test(new URL(u).hostname)) { seen.web.push(u); return web({ 'https://forum.example/t/1': page(), 'https://shop.example/': page(), ...net.map })(u, init); } seen.out.push(u); return J({}, 404);
  };
  ({ default: worker } = await import('../worker.mjs')); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-site-')); db = fakeD1(path.join(dir, 'd1.sqlite'), path.join(here, '..', 'migrations'));
  env = { DB: db, ORBIT_SECRET: 'test-secret-0123456789abcdef', ORBIT_SIGNUP: 'open', ORBIT_ORIGINS: 'https://aicoworkerr.si', ORBIT_JOB_BOARDS: 'off', GEMINI_API_KEY: 'g', ENRICH: { create: async () => ({ id: 'wf' }) } };
  const up = async (email) => (await call('POST', '/api/signup', { email, password: 'long-enough-pass-1' }, null)).body.token; owner = await up('owner@example.com'); other = await up('friend@example.com'); net.map = { ...good(), 'https://cakes.example': page({ head: '' }) };
});
after(() => { globalThis.fetch = realFetch; db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('anyone can have a website looked at, without an account and without AI', async () => {
  const n = seen.ai.length; const { status, body } = await call('POST', '/api/site/check', { url: 'cakes.example' }, null); assert.equal(status, 200, JSON.stringify(body)); assert.deepEqual(body.report.problems.map((p) => p.id), ['description', 'image']); assert.equal(body.report.price, undefined, 'no price is shown for now'); assert.equal(body.report.hands, false); assert.equal(body.report.text, undefined, 'the page text stays on the server'); assert.equal(seen.ai.length, n);
  assert.equal((await call('POST', '/api/site/check', { url: '' }, null)).status, 400); let last; for (let i = 0; i < 13; i++) last = await call('POST', '/api/site/check', { url: 'cakes.example' }, null, '9.9.9.9'); assert.equal(last.status, 429);
});
test('another AI can use the check as a tool: one read-only tool, plain answers, no account', async () => {
  const ask = (m, ip = '7.7.7.7') => call('POST', '/api/mcp', { jsonrpc: '2.0', ...m }, null, ip); let r = await ask({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }); assert.equal(r.status, 200); assert.equal(r.body.result.protocolVersion, '2025-06-18'); assert.ok(r.body.result.capabilities.tools);
  assert.equal((await ask({ method: 'notifications/initialized' })).status, 202); r = await ask({ id: 2, method: 'tools/list' }); assert.deepEqual(r.body.result.tools.map((t) => t.name), ['check_website']); assert.equal(r.body.result.tools[0].annotations.readOnlyHint, true);
  r = await ask({ id: 3, method: 'tools/call', params: { name: 'check_website', arguments: { url: 'cakes.example' } } }); const t = r.body.result.content[0].text; assert.match(t, /There is no description/); assert.match(t, /Fix: /); assert.match(t, /aicoworkerr\.si\/check\/\?u=cakes\.example/); assert.ok(!r.body.result.isError);
  r = await ask({ id: 4, method: 'tools/call', params: { name: 'check_website', arguments: { url: 'http://127.0.0.1/' } } }); assert.equal(r.body.result.isError, true); assert.equal((await ask({ id: 5, method: 'tools/call', params: { name: 'other' } })).body.error.code, -32602); assert.equal((await ask({ id: 6, method: 'resources/list' })).body.error.code, -32601);
  let last; for (let i = 0; i < 61; i++) last = await ask({ id: 7, method: 'tools/call', params: { name: 'check_website', arguments: { url: 'cakes.example' } } }, '8.8.4.4'); assert.match(last.body.result.content[0].text, /in an hour/);
});
test('the seven marks: the worst thing wins in each place, and every rule has a place', async () => {
  const { marks, dots } = await import('../../site/static/orbit/sitecard.js'), src = fs.readFileSync(new URL('../sitecheck.mjs', import.meta.url), 'utf8'); assert.equal(dots(marks({ problems: [] })), '🟩🟩🟩🟩🟩🟩🟩');
  const ids = [...new Set([...src.matchAll(/add\('([a-z0-9]+)'/g)].map((m) => m[1]))]; assert.ok(ids.length > 14); for (const id of ids) assert.equal(marks({ problems: [{ id, level: 'hurts' }] }).filter((m) => m.level === 'hurts').length, 1, id + ' has no place');
  assert.equal(marks({ problems: [{ id: 'image', level: 'small' }, { id: 'www', level: 'hurts' }, { id: 'http', level: 'stop' }] })[0].level, 'stop');
});
test('what customers search comes once a day per site', async () => {
  let r = await call('POST', '/api/site/read', { url: 'cakes.example' }, null, '2.2.2.2');
  assert.equal(r.body.read.name, 'Indore Cakes'); assert.deepEqual(r.body.people.map((p) => p.url), ['https://forum.example/t/1'], 'made-up numbers and doubles are left out'); const n = seen.ai.length; r = await call('POST', '/api/site/read', { url: 'https://www.cakes.example/' }, null, '3.3.3.3'); assert.equal(seen.ai.length, n, 'the second time costs nothing'); assert.equal(r.body.read.name, 'Indore Cakes');
});
test('asking for the paid repair makes a task for the owner; the trap field does not', async () => {
  const r = await call('POST', '/api/hire/request', { from: 'site', name: 'Asha', contact: 'asha@cakes.example', budget: '₹3,500', job: 'Repair https://cakes.example:\n- There is no description' }, null); assert.ok(r.status < 300, JSON.stringify(r.body)); const list = (await call('GET', '/api/items')).body; const all = Array.isArray(list) ? list : list.items; assert.ok(all.some((i) => /website fixed/.test(i.title) && JSON.stringify(i).includes('3,500')), JSON.stringify(all.map((i) => i.title)));
});
test('one press puts four coworkers on it: each takes one turn, and nothing leaves by itself', async () => {
  let { status, body } = await call('POST', '/api/sites', { url: 'cakes.example', start: true }, other); assert.equal(status, 200, JSON.stringify(body)); const id = body.site.id; assert.equal(body.site.on, true); assert.equal(body.site.team.read.state, 'waiting'); let s = body.site;
  for (let i = 0; i < 8; i++) s = (await call('POST', `/api/sites/${id}/step`, {}, other)).body.site; assert.equal(s.team.read.state, 'done', JSON.stringify(s.team)); assert.equal(s.read.name, 'Indore Cakes'); assert.equal(s.team.patch.state, 'connect', 'code needs GitHub'); assert.equal(s.team.writer.state, 'done', JSON.stringify(s.team.writer)); assert.equal(s.wrote.length, 1); assert.equal(s.wrote[0].ask, READ.questions[0].ask); assert.equal(s.team.radar.state, 'done', JSON.stringify(s.team.radar)); assert.equal(s.team.mingle.state, 'done', JSON.stringify(s.team.mingle));
  const items = (await call('GET', '/api/items', undefined, other)).body; const art = (Array.isArray(items) ? items : items.items).find((i) => i.id === s.wrote[0].item); assert.equal(art.blog.status, 'draft'); assert.equal(art.site.url, 'https://cakes.example/'); const w = seen.ai.find((x) => /website of Indore Cakes/.test(x.sys)); assert.ok(w, 'the article is for the site, not for the owner of the app'); assert.deepEqual(seen.out, [], 'nothing was sent anywhere');
  const pl = await call('POST', '/api/sites/article', { item: art.id }, other); assert.equal(pl.status, 409); assert.equal(pl.body.github, undefined, 'no button that cannot work'); assert.match(pl.body.error, /yourself/); assert.equal(s.code, false); assert.equal((await call('POST', `/api/items/${art.id}/publish`, {}, other)).status, 403);
  assert.equal((await call('POST', `/api/sites/${id}/step`, {}, owner)).status, 404, 'nobody else can touch it'); assert.equal((await call('GET', '/api/sites')).body.sites.length, 0);
});
test('with GitHub connected, Patch takes the list, and an article goes onto the site as a job of its own', async () => {
  const back = async (id, q) => { const r = await worker.fetch(new Request(O + `/api/connect/${id}/callback?` + new URLSearchParams(q)), env, { waitUntil() {}, passThroughOnException() {} }); return Object.fromEntries(new URLSearchParams(r.headers.get('location').split('#')[1])); };
  const st = (await call('POST', '/api/connect/github/start', {})).body; const n = (await call('POST', '/api/connect/github-app/finish', await back('github-app', { code: 'm', state: new URL(st.post).searchParams.get('state') }))).body; const f = await call('POST', '/api/connect/github/finish', { code: 'c', installation_id: '1', state: new URL(n.next || n.url).searchParams.get('state') }); assert.equal(f.status, 200, JSON.stringify([n, f.body]));
  assert.equal((await call('GET', '/api/sites', undefined, other)).body.sites[0].code, true, 'opened once by the owner, everyone has the button'); assert.equal((await call('POST', '/api/site/check', { url: 'cakes.example' }, null, '5.5.5.5')).body.report.hands, true);
  let s = (await call('POST', '/api/sites', { url: 'cakes.example', start: true })).body.site; for (let i = 0; i < 6; i++) s = (await call('POST', `/api/sites/${s.id}/step`, {})).body.site; assert.equal(s.team.patch.state, 'done', JSON.stringify(s.team.patch)); assert.equal(s.team.patch.n, 2);
  const job = (await call('GET', '/api/patch')).body.jobs.find((j) => j.id === s.team.patch.job); assert.match(job.ask, /https:\/\/cakes\.example\//); assert.match(job.ask, /one pull request/); assert.match(job.ask, /There is no description/);
  const pl = await call('POST', '/api/sites/article', { item: s.wrote[0].item }); assert.equal(pl.status, 200, JSON.stringify(pl.body)); const j2 = (await call('GET', '/api/patch')).body.jobs.find((j) => j.id === pl.body.job); assert.match(j2.ask, /Put this article on my website/); assert.match(j2.ask, /Ask before noon/);
  assert.equal((await call('POST', `/api/items/${s.wrote[0].item}/publish`, {})).status, 409, 'a customer article never lands on the blog of the app'); await call('DELETE', `/api/sites/${s.id}`);
});
test('looking again shows what was repaired; stop stops; the clock looks again after a week', async () => {
  net.map = good(); const s0 = (await call('GET', '/api/sites', undefined, other)).body.sites[0]; let s = (await call('POST', `/api/sites/${s0.id}/look`, {}, other)).body.site; assert.deepEqual(s.check.problems, []); assert.deepEqual(s.fixed.map((x) => x.id).sort(), ['description', 'image']);
  s = (await call('POST', `/api/sites/${s0.id}/stop`, {}, other)).body.site; assert.equal(s.on, false); const own = () => seen.web.filter((u) => new URL(u).hostname === s.host).length, n = own(); /* Radar looks elsewhere in the daytime */ const tick = async (at) => { const w = []; await worker.scheduled({ scheduledTime: at, cron: '*/5 * * * *' }, env, { waitUntil: (x) => w.push(x) }); await Promise.allSettled(w); }; await tick(Date.now()); assert.equal(own(), n, 'a stopped one is left alone');
  await call('POST', `/api/sites/${s0.id}/start`, {}, other); const { siteTick } = await import('../site.mjs'); assert.equal(typeof siteTick, 'function');
  assert.equal((await call('DELETE', `/api/sites/${s0.id}`, undefined, other)).status, 200); assert.equal((await call('GET', '/api/sites', undefined, other)).body.sites.length, 0);
});
test('the weekly look, by hand on the clock: new faults are told once and Writer starts the next round', async () => {
  const { siteTick } = await import('../site.mjs'); const box = new Map(); const repo = { getSetting: async (u, k, d) => structuredClone(box.get(k) ?? d), setSetting: async (u, k, v) => { box.set(k, structuredClone(v)); }, settingsLike: async (u, p) => [...box].filter(([k]) => k.startsWith(p)).map(([key, value]) => ({ key, value: structuredClone(value) })), delSetting: async (u, k) => box.delete(k) };
  const said = []; const m = good(); const ctx = { repo, cfg: { fetchImpl: web(m), resolveHost: pub }, log() {} }; const old = new Date(Date.now() - 8 * 864e5).toISOString(); box.set('site:aaaaaaaaaaaa', { id: 'aaaaaaaaaaaa', url: 'https://cakes.example/', host: 'cakes.example', made: old, week: old, on: true, busy: 0, read: READ, wrote: [], fixed: [], check: { at: old, problems: [] }, team: { read: { state: 'done' }, patch: { state: 'done' }, writer: { state: 'done', n: 1 }, radar: { state: 'yours' }, mingle: { state: 'stuck' } } });
  m['https://cakes.example'] = page({ head: '<meta name="robots" content="noindex">' }); assert.equal(await siteTick(ctx, 1, new Date(), async (c, u, n) => said.push(n)), 'site:looked'); assert.equal(said.length, 1); assert.match(said[0].title, /asks Google to stay away/); const s = box.get('site:aaaaaaaaaaaa'); assert.equal(s.team.writer.state, 'waiting'); assert.equal(s.team.writer.n, 1); assert.equal(s.team.patch.state, 'waiting'); assert.equal(s.team.radar.state, 'yours'); assert.equal(await siteTick(ctx, 1, new Date(), async (c, u, n) => said.push(n)), ''); assert.equal(said.length, 1, 'not told twice');
});
test('our own website is the first customer: it starts by itself once, writes for our own blog, and publishes only with the switch on', async () => {
  const { homeOn, siteTick } = await import('../site.mjs'), { TOPICS, realLinks } = await import('../topics.mjs'); const box = new Map(), items = new Map(), key = (u, k) => u + '|' + k;
  const repo = { firstUserId: async () => 1, getSetting: async (u, k, d) => structuredClone(box.get(key(u, k)) ?? d), setSetting: async (u, k, v) => { box.set(key(u, k), structuredClone(v)); }, settingsLike: async (u, p) => [...box].filter(([k]) => k.startsWith(key(u, p))).map(([k, value]) => ({ key: k.split('|')[1], value: structuredClone(value) })), delSetting: async (u, k) => box.delete(key(u, k)),
    get: async (u, id) => structuredClone(items.get(id)), list: async () => [...items.values()].map((x) => structuredClone(x)), insertServer: async (u, i) => { items.set(i.id, structuredClone(i)); }, patchServer: async (u, id, p) => { items.set(id, { ...items.get(id), ...structuredClone(p) }); }, del: async (u, id) => items.delete(id), userById: async () => ({}) };
  const U = 'https://aicoworkerr.si', LL = `# aicoworkerr\n- [Nobody visits](${U}/blog/nobody-visits-my-website/): x`; const m = { [U]: page(), [U + '/about']: page({ title: 'a' }), [U + '/order']: page({ title: 'b' }), [U + '/c.png']: () => new Response('x', { headers: { 'content-type': 'image/png' } }), [U + '/llms.txt']: () => new Response(LL), 'https://www.aicoworkerr.si': page() }; const asked = [], told = [];
  const body = 'Look at the picture tag first. Read [this](/blog/nobody-visits-my-website/), not [that](/blog/made-up/), then [check](https://aicoworkerr.si/check/). ' + 'It takes a minute and you see at once what is missing. '.repeat(12);
  const cfAI = { run: async (_, q) => { const sys = JSON.stringify(q); asked.push(sys); return { response: /last reader/.test(sys) ? { fine: true, why: '' } : /practical blog post/.test(sys) ? { title: 'No picture on WhatsApp', description: 'Fix it.', tags: ['preview'], home: 'personal', slug: 'no-picture', series: 'product', body } : READ }; } };
  const ctx = { repo, cfg: { cfAI, ownSite: true, githubToken: 't', portfolioUrl: U, fetchImpl: web(m), resolveHost: pub }, profileFor: async () => 'a developer', notify: async (c, u, n) => told.push(n), log() {} }; const tick = (d = 0, uid = 1) => siteTick(ctx, uid, new Date(Date.now() + d), async () => {});
  assert.equal(await tick(0, 2), '', 'nobody else gets it'); assert.equal(await siteTick({ ...ctx, cfg: { ...ctx.cfg, ownSite: false } }, 1, new Date(), async () => {}), '', 'off unless the server says so'); assert.equal(await tick(), 'site:own'); const site = () => [...box].find(([k]) => k.startsWith('1|site:'))?.[1]; assert.equal(site().on, true); assert.equal(await homeOn(ctx, 1), true);
  const { goOn } = await import('../site.mjs'); site().team = { read: { state: 'done' }, patch: { state: 'none' }, writer: { state: 'waiting' }, radar: { state: 'yours' }, mingle: { state: 'yours' } }; site().read = READ; let s = await goOn(ctx, 1, site().id);
  assert.equal(s.team.writer.state, 'done', JSON.stringify(s.team.writer)); assert.equal(s.wrote[0].ask, TOPICS[0].ask); assert.match(s.team.writer.note, /ready/); assert.match(told[0].title, /Article ready/); const it = items.get(s.wrote[0].item); assert.equal(it.site, undefined, 'it belongs on our own blog'); assert.ok(!/for: somesh/.test(it.blog.markdown));
  assert.match(it.blog.markdown, /\[this\]\(\/blog\/nobody-visits-my-website\/\), not that, then \[check\]\(\/check\/\)/, 'only links that exist'); const w = asked.find((x) => /practical blog post/.test(x)); assert.match(w, /claim nothing else about it, and no price/); assert.match(w, /nobody-visits-my-website/);
  assert.ok(![...box.keys()].some((k) => k.startsWith('1|hf:')), 'the switch is off: nothing is lined up'); box.set('1|hands', { on: true, publish: true }); site().team.writer = { state: 'waiting', n: 1 }; s = await goOn(ctx, 1, site().id); assert.equal(s.wrote.length, 1, 'one unread article at a time'); assert.match(s.team.writer.note, /by itself/); assert.equal([...box.keys()].filter((k) => k.startsWith('1|hf:')).length, 1);
  const hf = () => [...box].find(([k]) => k.startsWith('1|hf:'))[1]; hf().state = 'stopped'; items.get(s.wrote[0].item).created_at = new Date(Date.now() - 4 * 864e5).toISOString(); box.set('1|hands', { on: false }); const n0 = items.size; for (let i = 0; i < 4; i++) { site().team.writer = { state: 'waiting', n: 1 }; await goOn(ctx, 1, site().id); for (const x of items.values()) x.created_at = new Date(Date.now() - 4 * 864e5).toISOString(); }
  assert.equal(items.size, n0 + 2, 'a stopped article does not keep the next ones from being written, and never more than three wait unread'); site().team.writer = { state: 'done', n: 1, at: new Date().toISOString() }; await tick(864e5); assert.equal(site().team.writer.state, 'done', 'not before three days'); const w3 = site(); w3.week = new Date(Date.now() + 2 * 864e5).toISOString(); for (const x of items.values()) if (x.blog) x.blog.status = 'published'; await tick(3.1 * 864e5); assert.equal(site().wrote.length, 4, 'and then the next one');
  site().wrote = site().wrote.slice(0, 1); items.get(site().wrote[0].item).blog.status = 'published'; site().team.writer = { state: 'waiting', n: 1 }; s = await goOn(ctx, 1, site().id); assert.equal(s.wrote[1].ask, TOPICS[1].ask, 'the next question'); box.delete(key(1, 'site:' + s.id)); assert.equal(await tick(), '', 'taken away, it stays away'); assert.equal(await homeOn(ctx, 1), false);
  assert.equal(realLinks('![p](/x.png) [a](https://else.example/y)', [], U), '![p](/x.png) [a](https://else.example/y)'); assert.equal(new Set(TOPICS.map((t) => t.ask)).size, TOPICS.length);
});
test('when the AI is used up: the public page says so, and the three who need the reading wait for it instead of giving up', async () => {
  net.aiDown = true; net.map = { ...net.map, ...good('tea.example') }; assert.deepEqual((await call('POST', '/api/site/read', { url: 'tea.example' }, null, '4.4.4.4')).body, { read: null, busy: true });
  let s = (await call('POST', '/api/sites', { url: 'tea.example', start: true }, other)).body.site; for (let i = 0; i < 5; i++) s = (await call('POST', `/api/sites/${s.id}/step`, {}, other)).body.site;
  assert.equal(s.team.read.state, 'waiting'); assert.ok(s.team.read.later > Date.now()); assert.equal(s.team.patch.state, 'none'); for (const w of ['writer', 'radar', 'mingle']) assert.equal(s.team[w].state, 'waiting', w);
});
test('a slow AI: the page hears that it is slow, and the answer is kept for the next time it asks', async () => {
  const { siteOpenRoute } = await import('../site.mjs'); const kept = {}; const behind = []; let runs = 0;
  const repo = { firstUserId: async () => 1, getSetting: async (_, k, d) => kept[k] ?? d, setSetting: async (_, k, v) => { kept[k] = v; }, settingsLike: async () => [], delSetting: async () => {} };
  const cfAI = { run: async () => { runs++; await new Promise((r) => setTimeout(r, 60)); return { response: { name: 'Indore Cakes', what: 'Cakes for today', who: 'people in Indore', clear: true, unclear: '', questions: [{ ask: 'same day cake', title: 'Same day cake' }], searches: [] } }; } };
  const ctx = { repo, cfg: { cfAI, siteWait: 20, fetchImpl: web(good()), resolveHost: pub }, wait: (x) => behind.push(x), log() {} }; const ask = () => siteOpenRoute(ctx, { p: '/api/site/read', M: 'POST', json: async () => ({ url: 'cakes.example' }), limit: async () => false });
  assert.deepEqual((await ask()).body, { read: null, busy: true, slow: true }); await Promise.all(behind);
  const r = (await ask()).body; assert.equal(r.read.name, 'Indore Cakes'); assert.deepEqual(r.people, []); assert.equal(runs, 1);
});
test('a page we serve ourselves is read from here, every other page over the network', async () => {
  const { ownPages } = await import('../worker.mjs'); const asked = []; const real = globalThis.fetch; globalThis.fetch = async (u) => { asked.push(String(u)); return new Response('<title>Somesh</title>', { headers: { 'content-type': 'text/html' } }); };
  try {
    const repo = { userByPageHandle: async () => null }; const f = ownPages({ repo, cfg: { pageDomain: 'aicoworkerr.si', portfolioUrl: 'https://aicoworkerr.si', pageProxy: { somesh: 'https://aicoworkerr.si/somesh/' } } });
    assert.match(await (await f('https://somesh.aicoworkerr.si/')).text(), /Somesh/); await f(new URL('https://aicoworkerr.si/blog/')); await f('https://cakes.example/'); await f('https://api.aicoworkerr.si/api/health');
    assert.deepEqual(asked, ['https://aicoworkerr.si/somesh/', 'https://aicoworkerr.si/blog/', 'https://cakes.example/', 'https://api.aicoworkerr.si/api/health']);
    assert.equal((await f('https://nobody-here.aicoworkerr.si/')).status, 404); assert.equal(asked.length, 4);
  } finally { globalThis.fetch = real; }
});
