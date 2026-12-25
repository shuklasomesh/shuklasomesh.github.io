// Keys, clients, articles that travel, and counting posts, through the Cloudflare Worker.
// node --import ./orbit-server/test/shim/register.mjs --test orbit-server/test/reach.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './shim/d1.mjs';
import { readBoard } from '../jobs.mjs';
import { SELLS } from '../radar.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)); const realFetch = globalThis.fetch;
const seen = { auth: [], left: [], dev: [], ai: [] }; const net = { views: 120, badKey: false, rss: '', aiDown: false }; let env, dir, db, worker, owner, other;
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const BLOG = { title: 'Read invoices without typing them', description: 'Steps', slug: 'read-invoices', series: 'ai', tags: ['n8n', 'invoices'], home: 'personal', body: 'Start with one folder. ' + 'It works like this in plain words. '.repeat(20) + '\n\n![x](/img/a.png)' };
const answer = (sys, user) => {
  if (sys.includes('look for business problems')) return { results: JSON.parse(user).map((p) => ({ index: p.index, relevant: !/ignore/.test(p.title), ask: p.work_offered ? 'build' : 'question', pain: 'Pain', who: 'x', severity: 2, how_i_would_solve: 'y', blog_title: 'T', blog_outline: [], helpful_reply: 'You want invoices filed by themselves.', tags: ['ai'], budget: '', deadline: 'Friday' })) };
  if (sys.includes('practical blog post')) return BLOG; if (sys.includes('three short posts')) return { linkedin: 'Typing invoices again?', x: 'Stop typing invoices', threads: 'One folder is enough' };
  if (sys.includes('You write the first message')) return { reply: 'You want a clinic bot.', angle: 'a', door_fits: true, door_line: 'I build this kind of thing, and you can reach me at' };
  if (sys.includes('reply to an online thread')) return { reply: 'Do this first.', angle: 'a', door_fits: false, door_line: '' }; return {};
};
const call = async (M, p, body, token = owner) => { const waits = []; const r = await worker.fetch(new Request('https://orbit.test' + p, { method: M, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: (x) => waits.push(x) }); await Promise.all(waits); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, body: j }; };

before(async () => {
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input instanceof Request ? input.url : input); const h = init.headers || {};
    if (u.includes('/models?') || u.endsWith('/models')) return J({ models: [{ name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] }] });
    if (u.includes(':generateContent')) { const b = JSON.parse(init.body); if (b.tools) return J({ candidates: [{ content: { parts: [{ text: '[]' }] } }] }); if (net.aiDown) return J({ error: { message: 'exceeded quota' } }, 429); const sys = b.systemInstruction?.parts?.[0]?.text || ''; seen.ai.push(sys); return J({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(answer(sys, b.contents[0].parts[0].text)) }] } }] }); }
    if (u.includes('community.n8n.io/c/jobs/13')) return new Response(net.rss); if (/\/c\/.*\.rss$/.test(u)) return new Response('<rss></rss>');
    if (u.startsWith('https://api.github.com/rate_limit')) return net.badKey ? J({}, 401) : J({ ok: 1 });
    if (u.startsWith('https://api.github.com/repos/')) { seen.auth.push(h.authorization); return init.method === 'PUT' ? J({ commit: { sha: 'c' } }, 201) : J({}, 404); }
    if (u.startsWith('https://bsky.social/xrpc/com.atproto.server.createSession')) return J({ accessJwt: 'jwt-1' });
    if (u.startsWith('https://bsky.social/xrpc/app.bsky.feed.searchPosts')) { seen.auth.push(h.authorization); return J({ posts: [] }); }
    if (u === 'https://dev.to/api/users/me') return J({ username: 'somebody' }); if (u.startsWith('https://dev.to/api/articles?')) return J([]);
    if (u.startsWith('https://dev.to/api/articles')) { seen.dev.push({ u, method: init.method, key: h['api-key'], a: JSON.parse(init.body).article }); return J({ id: 77 }, 201); }
    if (u.includes('instagram.com/reel/PUBLIC11/embed')) return new Response(`<div class="Caption"><a>maker</a> hello</div><script>{\\"video_view_count\\":${net.views},\\"video_url\\":\\"https:\\/\\/cdn.example\\/v.mp4\\"}</script>`);
    if (u.includes('instagram.com/reel/PUBLIC11')) return new Response('<meta property="og:description" content="1,204 likes, 3.1K comments - maker on May 1, 2026: &quot;hello&quot;.">');
    if (u.includes('instagram.com/reel/HIDDEN11')) return new Response('<html></html>');
    if (u.startsWith('https://www.youtube.com/watch')) return new Response('"videoDetails":{"videoId":"abcdefghijk","title":"A \\"good\\" one","viewCount":"5000"} "ownerChannelName":"Chan" "likeCount":"40"');
    if (u.includes('weworkremotely.com')) return new Response(`<rss><item><title>Acme: Java Developer</title><region>Anywhere in the World</region><link>https://weworkremotely.com/remote-jobs/acme-java?utm=1</link><pubDate>${new Date().toUTCString()}</pubDate><description>&lt;p&gt;Spring Boot&lt;/p&gt;</description></item><item><title>Old: Thing</title><link>https://weworkremotely.com/remote-jobs/old</link><pubDate>Sun, 16 Jun 2024 10:00:00 +0000</pubDate></item></rss>`);
    if (/dns/i.test(u)) return J({ Status: 0, Answer: [{ type: 1, data: '93.184.216.34' }] }); seen.left.push(u); return J({}, 404);
  };
  ({ default: worker } = await import('../worker.mjs')); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-reach-')); db = fakeD1(path.join(dir, 'd1.sqlite'), path.join(here, '..', 'migrations'));
  env = { DB: db, ORBIT_SECRET: 'test-secret-0123456789abcdef', ORBIT_SIGNUP: 'open', ORBIT_ORIGINS: 'https://aicoworkerr.si', ORBIT_JOB_BOARDS: 'off', ORBIT_PAGE_PROXY: 'somesh=https://aicoworkerr.si/somesh/', GEMINI_API_KEY: 'g', ENRICH: { create: async () => ({ id: 'wf' }) } };
  const up = async (email) => (await call('POST', '/api/signup', { email, password: 'long-enough-pass-1' }, null)).body.token; owner = await up('owner@example.com'); other = await up('friend@example.com'); assert.ok(owner && other);
  net.rss = ['Need an invoice agent', 'I can build your workflow', 'please ignore this'].map((t, n) => `<item><title>${t}</title><link>https://community.n8n.io/t/x/${n + 1}</link><pubDate>${new Date().toUTCString()}</pubDate><description><![CDATA[<p>Our clinic types 40 invoices a day.</p>]]></description></item>`).join('');
});
after(() => { globalThis.fetch = realFetch; db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('keys: tried before they are kept, stored sealed, never sent back, and each person has their own', async () => {
  net.badKey = true; assert.equal((await call('PUT', '/api/keys/github', { token: 'ghp_secretsecret' })).status, 400); net.badKey = false;
  assert.equal((await call('PUT', '/api/keys/github', { token: 'two words' })).status, 400); assert.equal((await call('PUT', '/api/keys/constructor', { token: 'x' })).status, 404);
  assert.equal((await call('PUT', '/api/keys/bluesky', { handle: 'me.bsky.social', password: 'my-real-password' })).status, 400, 'a main password is refused');
  assert.equal((await call('PUT', '/api/keys/github', { token: 'ghp_secretsecret' })).status, 200); assert.equal((await call('PUT', '/api/keys/bluesky', { handle: '@me.bsky.social', password: 'abcd-efgh-ijkl-mnop' })).status, 200);
  const l = await call('GET', '/api/keys'); assert.ok(l.body.keys.find((k) => k.id === 'github').on); assert.doesNotMatch(JSON.stringify(l.body), /ghp_|abcd-efgh/);
  const raw = await db.prepare("SELECT value FROM settings WHERE key='keys'").first(); assert.doesNotMatch(raw.value, /ghp_|abcd-efgh/);
  assert.ok((await call('GET', '/api/keys', undefined, other)).body.keys.every((k) => !k.on)); assert.equal((await call('GET', '/api/keys', undefined, null)).status, 401);
});

let client, question;
test('Radar: a request to build is a client, with the answer and the address ready; sellers are dropped; a failed look is not remembered', async () => {
  for (const s of ['[For Hire] dev', 'I can build your workflow', 'Freelancer available for n8n']) assert.match(s, SELLS); for (const s of ['Looking for an n8n expert', 'Need help building an agent', 'Hiring: automation builder']) assert.doesNotMatch(s, SELLS);
  net.aiDown = true; assert.notEqual((await call('POST', '/api/radar/scan')).status, 200, 'says so when the AI could not read'); net.aiDown = false; await db.prepare("DELETE FROM hits WHERE key LIKE 'aiout:%'").run();
  const r = await call('POST', '/api/radar/scan'); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.clients, 1); assert.ok(seen.auth.includes('Bearer jwt-1'), 'Bluesky is searched signed in');
  client = (await call('GET', '/api/items')).body.find((i) => i.tags?.includes('client')); assert.equal(client.title, 'Need an invoice agent'); assert.match(client.enrich.radar.helpful_reply, /connect with me directly at somesh\.aicoworkerr\.si$/); assert.equal(client.enrich.radar.deadline, 'Friday');
  assert.equal((await call('POST', '/api/radar/scan')).body.checked, 0);
  const rw = await call('POST', `/api/items/${client.id}/reply`, { door: 'page' }); assert.match(rw.body.reply, /reach me at https:\/\/somesh\.aicoworkerr\.si$/); assert.match(seen.ai.at(-1), /never invent past clients/i);
});

test('a question becomes an article, goes live under the right name, and its link goes back to the person', async () => {
  question = 'question-0001'; await call('PUT', '/api/items/' + question, { id: question, kind: 'pain', title: 'How do I read invoices?', text: 'How do I read invoices?', url: 'https://community.n8n.io/t/q/50', status: 'inbox' });
  const uid = (await db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').first()).id; const row = await db.prepare('SELECT data FROM items WHERE id=?').bind(question).first(); await db.prepare('UPDATE items SET data=? WHERE id=? AND user_id=?').bind(JSON.stringify({ ...JSON.parse(row.data), enrich: { radar: { ask: 'question', pain: 'types invoices', where: 'n8n Help', severity: 3 } } }), question, uid).run();
  assert.ok((await call('GET', '/api/next')).body.moves.some((m) => m.key === 'write'));
  const d = await call('POST', `/api/items/${question}/blog`, {}); assert.match(d.body.markdown, /\nfor: somesh\n/); assert.match(seen.ai.at(-1), /What else you can do/); assert.match(seen.ai.at(-1), /never name them/);
  assert.equal((await call('POST', `/api/items/${question}/spread`, {})).status, 409, 'nothing to spread before it is live');
  const p = await call('POST', `/api/items/${question}/publish`, {}); assert.equal(p.status, 200, JSON.stringify(p.body)); assert.equal(p.body.url, 'https://somesh.aicoworkerr.si/blog/read-invoices/'); assert.ok(seen.auth.includes('Bearer ghp_secretsecret'), 'with the key given in the app');
  const n = (await call('GET', '/api/next')).body.moves; assert.equal(n[0].key, 'client', 'a possible client comes first'); assert.ok(n.some((m) => m.key === 'tell') && n.some((m) => m.key === 'spread'));
  assert.match((await call('POST', `/api/items/${question}/reply`, { door: 'article' })).body.reply, /^Do this first\.\n\nI wrote the full steps down here: https:\/\/somesh\.aicoworkerr\.si\/blog\/read-invoices\/$/);
  assert.equal((await call('POST', `/api/items/${question}/publish`, {}, other)).status, 403);
});

test('spreading: every copy points home; DEV gets a draft, never a published post; nothing else is contacted', async () => {
  const left = seen.left.length; const s = (await call('POST', `/api/items/${question}/spread`, {})).body; const by = Object.fromEntries(s.places.map((x) => [x.key, x])); const home = 'https://somesh.aicoworkerr.si/blog/read-invoices/';
  assert.equal(by.medium.text, home); assert.match(by.dev.text, new RegExp(`canonical_url: ${home}`)); assert.match(by.dev.text, /published: false/); assert.match(by.hashnode.text, /!\[x\]\(https:\/\/somesh\.aicoworkerr\.si\/img\/a\.png\)/, 'pictures keep working elsewhere'); assert.ok(by.x.text.endsWith(home)); assert.equal(s.dev_ready, false);
  assert.equal((await call('POST', `/api/items/${question}/spread`, { act: 'dev' })).status, 409); await call('PUT', '/api/keys/dev', { token: 'devkey123' });
  await call('POST', `/api/items/${question}/spread`, { act: 'dev' }); await call('POST', `/api/items/${question}/spread`, { act: 'dev' }); assert.deepEqual(seen.dev.map((d) => [d.method, d.a.published, d.a.canonical_url]), [['POST', false, home], ['PUT', undefined, home]], 'the second time updates the same draft');
  const m = await call('POST', `/api/items/${question}/spread`, { act: 'mark', place: 'medium', url: 'https://medium.com/@x/1' }); assert.equal(m.body.blog.shared.medium.url, 'https://medium.com/@x/1'); assert.equal((await call('POST', `/api/items/${question}/spread`, { act: 'mark', place: 'myspace' })).status, 400);
  assert.equal(seen.left.length, left); assert.equal((await call('POST', `/api/items/${question}/spread`, {}, other)).status, 404);
});

test('counting: views, likes and comments of any public post; what is hidden stays empty; growth is kept', async () => {
  const r = (await call('POST', '/api/numbers', { urls: ['https://www.instagram.com/reel/PUBLIC11/', 'youtube.com/watch?v=abcdefghijk', 'https://www.instagram.com/reel/HIDDEN11/', 'http://127.0.0.1/x'] }, other)).body;
  assert.deepEqual([r.rows[0].views, r.rows[0].likes, r.rows[0].comments, r.rows[0].author], [120, 1204, 3100, 'maker']); assert.deepEqual([r.rows[1].views, r.rows[1].likes, r.rows[1].comments, r.rows[1].title], [5000, 40, null, 'A "good" one']); assert.ok(r.rows[2].error && r.rows[3].error); assert.deepEqual(r.total, { views: 5120, likes: 1244, comments: 3100 });
  await call('PUT', '/api/items/reel-0001', { id: 'reel-0001', kind: 'read', title: 'Reel', url: 'https://www.instagram.com/reel/PUBLIC11/', status: 'kept' });
  let st = (await call('POST', '/api/items/reel-0001/numbers', { follow: true })).body.stats; assert.equal(st.views, 120); assert.ok(Date.parse(st.until) > Date.now()); net.views = 300;
  const { numbersTick } = await import('../numbers.mjs'); const { makeD1Repo } = await import('../d1.mjs'); const repo = makeD1Repo(db); const uid = await repo.firstUserId(); const ctx = { repo, cfg: {} };
  assert.equal(await numbersTick(ctx, uid, new Date()), null, 'not twice in a day'); assert.equal(await numbersTick(ctx, uid, new Date(Date.now() + 23 * 3600e3)), 'numbers:1'); st = (await call('GET', '/api/items/reel-0001')).body.stats; assert.equal(st.views, 300);
});

test('a client who fills the form on the build page lands on top, with budget and date; Orbit reads one more job site', async () => {
  assert.equal((await call('POST', '/api/hire/request', { from: 'build', name: 'Asha', contact: 'asha@clinic.example', job: 'A WhatsApp agent that books appointments', budget: '₹50,000 to ₹2 lakh', when: 'This month' }, null)).status, 201);
  const it = (await call('GET', '/api/items')).body.find((i) => i.tags?.includes('client-request')); assert.match(it.title, /^Asha wants something built/); assert.match(it.text, /Budget: ₹50,000 to ₹2 lakh/); assert.equal((await call('GET', '/api/next')).body.moves[0].key, 'asked');
  const pre = async (o, p) => (await worker.fetch(new Request('https://orbit.test' + p, { method: 'OPTIONS', headers: { origin: o } }), env, { waitUntil() {} })).headers.get('access-control-allow-origin'); assert.equal(await pre('https://somesh.aicoworkerr.si', '/api/hire/request'), 'https://somesh.aicoworkerr.si'); assert.equal(await pre('https://somesh.aicoworkerr.si', '/api/items'), null); assert.equal(await pre('https://evil.aicoworkerr.si', '/api/hire/request'), null);
  const jobs = await readBoard('ww:remote-back-end-programming-jobs'); assert.equal(jobs.length, 1, 'old roles are left out'); assert.deepEqual([jobs[0].company, jobs[0].title, jobs[0].remote, jobs[0].id], ['Acme', 'Java Developer', true, 'ww:remote-back-end-programming-jobs:acme-java']); assert.match(jobs[0].text, /Spring Boot/);
});
