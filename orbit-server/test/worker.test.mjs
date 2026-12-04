// Runs the Cloudflare Worker (worker.mjs) under Node: a D1 stand-in on node:sqlite, Workflows run in-process,
// and fake Claude / Gemini / Telegram / web servers. Start with: node --import ./test/shim/register.mjs --test test/worker.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './shim/d1.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const readAll = (req) => new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
const send = (res, obj, status = 200, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };
const seen = { claude: [], uploads: 0, telegram: [] };

function claude(b) {
  const sys = String(b.system); const user = JSON.stringify(b.messages[0].content);
  if (sys.includes('filing agent')) return /hiring/i.test(user)
    ? { kind: 'lead', title: 'Backend engineer at Acme', summary: 'Acme is hiring.', next_action: 'Message the founder', actions: ['Tailor', 'DM'], priority: 1, due_in_days: 0, tags: ['job'], why: 'hiring' }
    : { kind: 'learn', title: '4 Antigravity extensions', summary: 'Prettier, GitLens, Error Lens, Thunder Client.', next_action: 'Install them', actions: ['Install'], priority: 3, due_in_days: 2, tags: ['extensions'], why: 'tools reel' };
  if (sys.includes('search keywords')) return { terms: ['antigravity', 'extension'] };
  if (sys.includes('answer questions about')) { const ids = [...user.matchAll(/\\"id\\":\\"([\w-]+)\\"/g)].map((m) => m[1]); return { found: true, answer: 'Yes, the Antigravity extensions reel.', item_ids: ids.slice(0, 1) }; }
  if (sys.includes('career coach')) return { role: 'Backend Engineer', company: 'Acme', location: 'Remote', work_mode: 'remote', seniority: 'mid', must_have: ['Java'], nice_to_have: [], fit_score: 77, verdict: 'apply', verdict_reason: 'Java matches.', matched: [{ requirement: 'Java', evidence: 'Saffroot' }], gaps: [], what_to_submit: ['Resume'], resume_changes: [], cover_note: 'Hi', outreach_message: 'Hi', questions_to_expect: [], red_flags: [], jd_was_complete: true };
  if (sys.includes('executive assistant')) return { goal: 'Profiles live on the right platforms', note: '', steps: [
    { type: 'open_link', title: 'Sign up on GoodPlatform', detail: 'Use your email', url: 'https://good.example/signup', text: '', to: '', subject: '', body: '', in_days: -1 },
    { type: 'open_link', title: 'DeadPlatform', detail: '', url: 'https://dead.example/x', text: '', to: '', subject: '', body: '', in_days: -1 },
    { type: 'copy_text', title: 'Profile bio', detail: '', url: '', text: 'Backend developer, 671 tests.', to: '', subject: '', body: '', in_days: -1 },
    { type: 'email_draft', title: 'Email the founder', detail: '', url: '', text: '', to: 'founder@acme.example', subject: 'Backend role', body: 'Hi,...', in_days: -1 },
  ] };
  if (sys.includes('tailor a developer')) return { headline: 'Backend Engineer', summary: 'Backend developer, 671 tests.', skills: [{ label: 'Backend', items: 'Java' }], experience: [{ id: 'e1', bullets: ['Wrote 671 backend tests'] }], project_order: ['p1'], projects: [], notes: ['ok'] };
  return { error: 'unknown' };
}

let fake, fakeBase, worker, EnrichFlow, env, dir, db, flows = [];
const realFetch = globalThis.fetch;

before(async () => {
  fake = http.createServer(async (req, res) => {
    const body = await readAll(req);
    if (req.url.startsWith('/v1/messages')) { const b = JSON.parse(body); seen.claude.push(b); return send(res, { id: 'm', type: 'message', role: 'assistant', model: b.model, stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(claude(b)) }] }); }
    if (req.url.startsWith('/upload/v1beta/files')) { res.writeHead(200, { 'x-goog-upload-url': fakeBase + '/upload-session' }); return res.end('{}'); }
    if (req.url.startsWith('/upload-session')) { seen.uploads++; assert.equal(body.toString(), 'reel-video-bytes'); return send(res, { file: { name: 'files/1', uri: 'https://g/files/1', mimeType: 'video/mp4', state: 'PROCESSING' } }); }
    if (req.url.startsWith('/v1beta/files/1')) return send(res, { name: 'files/1', uri: 'https://g/files/1', mimeType: 'video/mp4', state: 'ACTIVE' });
    if (req.url.startsWith('/v1beta/models?')) return send(res, { models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] });
    if (req.url.includes(':generateContent')) {
      const b = JSON.parse(body); const part = b.contents[0].parts[0];
      assert.ok(part.file_data?.file_uri === 'https://g/files/1' || part.inline_data, 'video sent as an uploaded file');
      return send(res, { candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript: 'four extensions', on_screen_text: 'Prettier GitLens Error Lens Thunder Client', summary: 's', key_points: ['Prettier', 'GitLens', 'Error Lens', 'Thunder Client'], language: 'en' }) }] } }] });
    }
    if (req.url.startsWith('/botTOKEN/')) { seen.telegram.push({ method: req.url.split('/').pop(), body: body.length ? JSON.parse(body) : {} }); return send(res, { ok: true, result: { message_id: 1 } }); }
    send(res, { error: 'nf' }, 404);
  });
  fakeBase = await listen(fake);

  // the "internet" for link reading
  globalThis.fetch = async (input, init) => {
    const u = String(input instanceof Request ? input.url : input);
    const html = (s) => new Response(s, { headers: { 'content-type': 'text/html' } });
    if (u.includes('instagram.com/reel/TOOLS9/embed')) return html('<script>{"video_url\\":\\"https:\\\\\\/\\\\\\/cdn.example\\\\\\/v.mp4\\"}</script>');
    if (u.includes('instagram.com/reel/TOOLS9')) return html('<meta property="og:description" content="9 likes, 1 comments - tools.dev on May 1, 2026: &quot;4 extensions&quot;.">');
    if (u.startsWith('https://cdn.example/v.mp4')) return new Response('reel-video-bytes', { headers: { 'content-type': 'video/mp4' } });
    if (u.startsWith('https://good.example/')) return html('<title>ok</title>');
    if (u.startsWith('https://dead.example/')) return new Response('gone', { status: 404 });
    if (u.includes('linkedin.com/posts/')) return html('<p class="attributed-text-segment-list__content">We are hiring a backend engineer, Java and Postgres, remote.</p>');
    return realFetch(input, init);
  };

  ({ default: worker, EnrichFlow } = await import('../worker.mjs'));
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-worker-'));
  db = fakeD1(path.join(dir, 'd1.sqlite'), path.join(here, '..', 'migrations'));
  env = {
    DB: db, ORBIT_SECRET: 'test-secret-0123456789abcdef', ORBIT_OWNER_EMAIL: 'owner@example.com', ORBIT_ORIGINS: 'https://aicoworkerr.si',
    ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: fakeBase, GEMINI_API_KEY: 'k', GEMINI_BASE_URL: fakeBase,
    TELEGRAM_BOT_TOKEN: 'TOKEN', TELEGRAM_OWNER_ID: '777', TELEGRAM_BASE_URL: fakeBase,
    ENRICH: { create: async ({ params }) => { const flow = new EnrichFlow({}, env); const step = { do: (name, a, b) => (typeof a === 'function' ? a : b)() }; flows.push(flow.run({ payload: params }, step)); return { id: 'wf' }; } },
  };
});
after(() => { globalThis.fetch = realFetch; db.close(); fake.closeAllConnections(); fake.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
let token;
async function call(method, p, body, t = token, headers = {}) {
  const req = new Request('https://orbit.test' + p, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}), 'cf-connecting-ip': '1.2.3.4', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const r = await worker.fetch(req, env, ctx);
  const text = await r.text(); let b = null; try { b = text ? JSON.parse(text) : null; } catch { b = text; }
  return { status: r.status, body: b, headers: r.headers };
}
const settle = async () => { while (flows.length || waits.length) { const f = flows.splice(0); const w = waits.splice(0); await Promise.all([...f, ...w]); } };

test('only the owner email can sign up and sign in', async () => {
  assert.equal((await call('GET', '/api/health', undefined, null)).body.signup, true);
  assert.equal((await call('POST', '/api/signup', { email: 'someone@else.com', password: 'long enough pw' }, null)).status, 403);
  const r = await call('POST', '/api/signup', { email: 'Owner@Example.com', password: 'correct horse battery' }, null);
  assert.equal(r.status, 201); token = r.body.token;
  assert.equal((await call('GET', '/api/health', undefined, null)).body.signup, false);
  assert.equal((await call('POST', '/api/signup', { email: 'owner@example.com', password: 'another password' }, null)).status, 409);
  assert.equal((await call('POST', '/api/login', { email: 'owner@example.com', password: 'wrong password!' }, null)).status, 401);
  assert.equal((await call('POST', '/api/login', { email: 'someone@else.com', password: 'correct horse battery' }, null)).status, 401);
  assert.equal((await call('POST', '/api/login', { email: 'owner@example.com', password: 'correct horse battery' }, null)).status, 200);
  const h = (await db.prepare('SELECT pass_hash FROM users').first()).pass_hash;
  assert.match(h, /^hmac\$/); assert.ok(!h.includes('correct horse'));
  assert.equal((await call('GET', '/api/items', undefined, 'bad.token')).status, 401);
});

test('a reel: read, uploaded to Gemini, filed by Haiku, searchable, in a Workflow', async () => {
  const r = await call('PUT', '/api/items/reel-00001', { url: 'https://www.instagram.com/reel/TOOLS9/', text: 'https://www.instagram.com/reel/TOOLS9/', title: 'Instagram reel', kind: 'learn', by: 'rules', created_at: new Date().toISOString() });
  assert.equal(r.status, 200);
  await settle();
  const it = (await call('GET', '/api/items/reel-00001')).body;
  assert.equal(it.enrich.status, 'done', JSON.stringify(it.enrich.errors));
  assert.equal(it.enrich.caption, '4 extensions'); assert.equal(it.enrich.author, 'tools.dev');
  assert.deepEqual(it.enrich.key_points, ['Prettier', 'GitLens', 'Error Lens', 'Thunder Client']);
  assert.equal(seen.uploads, 1, 'video went through the Files API');
  assert.equal(it.enrich.ai.title, '4 Antigravity extensions');
  assert.equal(seen.claude.find((b) => String(b.system).includes('filing agent')).model, 'claude-haiku-5-5');
  assert.equal((await call('GET', '/api/search?q=thunder')).body[0].id, 'reel-00001');
  const ask = await call('POST', '/api/ask', { question: 'antigravity extensions?' });
  assert.equal(ask.status, 200); assert.equal(ask.body.items[0].id, 'reel-00001');
});

test('a hiring post gets reviewed by Opus against the resume, and a tailored resume can be made', async () => {
  const master = { name: 'S S', headline: 'Dev', contact: ['Indore'], summary: 'Dev with 671 tests.', skills: [{ label: 'Backend', items: 'Java, Spring Boot' }], experience: [{ id: 'e1', role: 'Engineer', org: 'Saffroot', when: '2026', bullets: ['Wrote 671 backend tests'] }], projects: [{ id: 'p1', name: 'Teamvow', text: 'agents' }], education: [], certs: '' };
  assert.equal((await call('PUT', '/api/resume', { resume: master })).status, 200);
  await call('PUT', '/api/items/job-000001', { url: 'https://www.linkedin.com/posts/acme_hiring-1', text: 'x', title: 'post', kind: 'read', by: 'rules', created_at: new Date().toISOString() });
  await settle();
  const it = (await call('GET', '/api/items/job-000001')).body;
  assert.equal(it.review?.verdict, 'apply', JSON.stringify(it.enrich));
  const rv = seen.claude.find((b) => String(b.system).includes('career coach'));
  assert.equal(rv.model, 'claude-opus-5-5'); assert.equal(rv.fallbacks, 'default');
  const v = await call('POST', '/api/resume/versions', { item_id: 'job-000001' });
  assert.equal(v.status, 200, JSON.stringify(v.body)); assert.equal(v.body.label, 'Backend Engineer · Acme');
  assert.equal(v.body.data.experience[0].role, 'Engineer');
});

test('Telegram webhook: only with the secret, and it saves what the owner sends', async () => {
  assert.equal((await call('POST', '/api/telegram/hook/wrong', { message: {} }, null)).status, 403);
  const c = await call('POST', '/api/telegram/connect');
  assert.equal(c.status, 200);
  const hook = seen.telegram.find((t) => t.method === 'setWebhook').body;
  const pathPart = new URL(hook.url).pathname;
  const r = await call('POST', pathPart, { message: { from: { id: 777 }, chat: { id: 777 }, text: 'remind me tomorrow 9am to call Acme' } }, null, { 'x-telegram-bot-api-secret-token': hook.secret_token });
  assert.equal(r.status, 200);
  await settle();
  const items = (await call('GET', '/api/items')).body;
  const t = items.find((i) => i.kind === 'task');
  assert.ok(t && t.remind_at, 'reminder saved'); assert.equal(t.source, 'telegram');
  assert.match(seen.telegram.at(-1).body.text, /Saved as task/);
});

test('the cron sends due reminders once', async () => {
  await call('PUT', '/api/items/remind-001', { title: 'Call Rahul', kind: 'task', next_action: 'Call', status: 'next', remind_at: new Date(Date.now() - 60000).toISOString(), created_at: new Date().toISOString() });
  seen.telegram.length = 0;
  await worker.scheduled({}, env, ctx); await settle();
  assert.ok(seen.telegram.some((m) => /Call Rahul/.test(m.body.text)));
  seen.telegram.length = 0;
  await worker.scheduled({}, env, ctx); await settle();
  assert.equal(seen.telegram.filter((m) => /Call Rahul/.test(m.body.text)).length, 0);
});

test('CORS allows only aicoworkerr.si; other paths go to the app', async () => {
  assert.equal((await call('GET', '/api/health', undefined, null, { origin: 'https://aicoworkerr.si' })).headers.get('access-control-allow-origin'), 'https://aicoworkerr.si');
  assert.equal((await call('GET', '/api/health', undefined, null, { origin: 'https://evil.example' })).headers.get('access-control-allow-origin'), null);
  const r = await worker.fetch(new Request('https://orbit.test/'), env, ctx);
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://aicoworkerr.si/orbit/');
});

test('sign-in attempts are rate limited (kept in the database)', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await call('POST', '/api/login', { email: 'owner@example.com', password: 'nope-' + i + '-nope' }, null, { 'cf-connecting-ip': '9.9.9.9' });
  assert.equal(last.status, 429);
});

test('a reel that lists things gets a plan automatically; links are checked', async () => {
  const it = (await call('GET', '/api/items/reel-00001')).body;
  assert.ok(it.plan, 'plan made in the background');
  const [good, dead] = it.plan.steps;
  assert.equal(good.checked, 'ok');
  assert.equal(dead.checked, 'replaced'); assert.match(dead.url, /^https:\/\/www\.google\.com\/search\?q=DeadPlatform/);
  assert.equal(it.plan.steps[2].type, 'copy_text');
});

test('"Do it" makes a plan on demand', async () => {
  await call('PUT', '/api/items/note-plan-1', { text: 'call the bank', title: 'call the bank', kind: 'task', created_at: new Date().toISOString() });
  const r = await call('POST', '/api/items/note-plan-1/plan');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.plan.steps.length, 4);
});

test('Gmail: setup gives a script with a key; starred emails come in once; drafts go out', async () => {
  const s = await call('GET', '/api/gmail/setup');
  assert.equal(s.status, 200);
  const key = s.body.script.match(/const KEY = '(ok_[0-9a-f]+)'/)[1];
  assert.match(s.body.script, /const ORBIT = 'https:\/\/orbit\.test'/);
  const send = (p, body, k = key, method = 'POST') => call(method, p, body, null, { 'x-orbit-key': k });
  assert.equal((await send('/api/gmail/in', { subject: 'x' }, 'ok_' + '0'.repeat(48))).status, 401);
  const email = { thread_id: 't-1', subject: 'Interview for Backend Engineer', from: 'Asha <asha@acme.example>', date: '2026-12-05T10:00:00Z', body: 'Can we talk Tuesday?', link: 'https://mail.google.com/mail/u/0/#all/t-1' };
  const a = await send('/api/gmail/in', email);
  assert.equal(a.status, 201);
  assert.equal((await send('/api/gmail/in', email)).body.duplicate, true);
  await settle();
  const it = (await call('GET', '/api/items/' + a.body.id)).body;
  assert.equal(it.source, 'gmail'); assert.equal(it.email.from, 'Asha <asha@acme.example>');
  assert.equal(it.enrich.platform, 'gmail', 'the Gmail page is not fetched');
  assert.equal((await call('POST', '/api/gmail/draft', { to: 'asha@acme.example', subject: 'Re: Interview', body: 'Tuesday works.' })).status, 201);
  const pending = await send('/api/gmail/drafts', undefined, key, 'GET');
  assert.equal(pending.body.length, 1);
  await send('/api/gmail/drafts/ack', { ids: [pending.body[0].id] });
  assert.equal((await send('/api/gmail/drafts', undefined, key, 'GET')).body.length, 0);
  const rotated = await call('POST', '/api/gmail/setup');
  assert.notEqual(rotated.body.script.match(/const KEY = '(ok_[0-9a-f]+)'/)[1], key);
  assert.equal((await send('/api/gmail/drafts', undefined, key, 'GET')).status, 401, 'old key stops working');
});
