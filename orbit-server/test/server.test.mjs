import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createOrbit } from '../server.mjs';
import { safeFetch } from '../fetchers.mjs';
import { applyTailor, normalizeResume } from '../resume.mjs';

/* ---------- fakes: Claude, Gemini, Telegram, Hacker News, Reddit, and "the internet" ---------- */
const seen = { claude: [], gemini: [], telegram: [] };
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const readAll = (req) => new Promise((r) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => r(s)); });
const json = (res, obj, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

function claudeAnswer(body) {
  const sys = String(body.system); const user = typeof body.messages[0].content === 'string' ? body.messages[0].content : JSON.stringify(body.messages[0].content);
  if (sys.includes('filing agent')) {
    const job = /hiring/i.test(user);
    return job
      ? { kind: 'lead', title: 'Founding backend engineer at Acme', summary: 'Acme is hiring a founding backend engineer, Java and Postgres.', next_action: 'Message the founder today', actions: ['Tailor resume', 'Send DM'], priority: 1, due_in_days: 0, tags: ['job', 'java'], why: 'Hiring post' }
      : { kind: 'learn', title: '4 Antigravity extensions for AI coding', summary: 'A reel listing four Antigravity extensions: Prettier, GitLens, Error Lens and Thunder Client.', next_action: 'Install the two you do not have', actions: ['Install', 'Try for a day'], priority: 3, due_in_days: 3, tags: ['antigravity', 'extensions'], why: 'Tool list reel' };
  }
  if (sys.includes('search keywords')) return { terms: ['antigravity', 'extension', 'extensions', 'plugin'] };
  if (sys.includes('answer questions about')) {
    const ids = [...user.matchAll(/"id":"([\w-]+)"/g)].map((m) => m[1]);
    return { found: true, answer: 'Yes: a reel with 4 Antigravity extensions (Prettier, GitLens, Error Lens, Thunder Client).', item_ids: ids.slice(0, 1) };
  }
  if (sys.includes('convert a resume')) return { name: 'Test Person', headline: 'Backend Developer', contact: ['Indore'], summary: 'Builds Spring Boot APIs.', skills: [{ label: 'Backend', items: 'Java, Spring Boot' }], experience: [{ role: 'Engineer', org: 'Acme', when: '2026', bullets: ['Built APIs'] }], projects: [{ name: 'P1', text: 'A project' }], education: [{ degree: 'B.Tech', school: 'X', when: '2026' }], certs: '' };
  if (sys.includes('career coach')) return { role: 'Founding Backend Engineer', company: 'Acme', location: 'Remote', work_mode: 'remote', seniority: 'mid', must_have: ['Java', 'PostgreSQL'], nice_to_have: ['Kubernetes'], fit_score: 140, verdict: 'apply', verdict_reason: 'Java and payments match.', matched: [{ requirement: 'Java', evidence: 'AcuNexa backend' }], gaps: [{ requirement: 'Kubernetes', how_to_handle: 'Mention Docker; learning K8s' }], what_to_submit: ['Tailored resume', 'GitHub link'], resume_changes: [{ where: 'Summary', change: 'Lead with payments', why: 'JD stresses payments' }], cover_note: 'Hi Acme...', outreach_message: 'Hi, saw your post...', questions_to_expect: ['Idempotency?'], red_flags: [], jd_was_complete: true };
  if (sys.includes('tailor a developer')) return {
    headline: 'Backend Engineer for payments', summary: 'Backend developer who shipped Razorpay payments with 671 tests and cut latency by 40%.',
    skills: [{ label: 'Backend', items: 'Spring Boot, Java, Kubernetes' }],
    experience: [{ id: 'e1', bullets: ['Built Razorpay payments with idempotent webhooks', 'Wrote 671 backend tests', 'Extra bullet that must be dropped'] }],
    project_order: ['p2', 'p1', 'p3'], projects: [{ id: 'p2', text: 'Semantic search for photos' }],
    notes: ['Moved payments first'],
  };
  if (sys.includes('business problems')) {
    const posts = JSON.parse(user);
    return { results: posts.map((p) => ({ index: p.index, relevant: /invoice/i.test(p.title), pain: 'Chasing unpaid invoices by hand every week', who: 'small agency owners', severity: 3, how_i_would_solve: 'A small service that reads the ledger and sends WhatsApp reminders.', blog_title: 'How to automate invoice reminders on WhatsApp', blog_outline: ['The problem', 'The approach'], helpful_reply: 'Start by exporting unpaid invoices...', tags: ['automation'] })) };
  }
  if (sys.includes('practical blog post')) return { title: 'How to automate invoice reminders on WhatsApp', description: 'A practical guide.', slug: 'Automate Invoice Reminders!', series: 'backend', tags: ['automation', 'whatsapp'], body: 'Intro paragraph.\n\n## FAQ\n\n### Is it hard?\n\nNo.' };
  return { error: 'unknown prompt' };
}

let fakeBase, fake, dir, orbit, base;
const VIDEO = Buffer.from('fake-mp4-bytes');
const INSTA_PAGE = '<html><head><meta property="og:image" content="https://cdn.example/thumb.jpg"><meta property="og:description" content="848 likes, 64 comments - tools.dev on March 22, 2026: &quot;4 extensions you need. Comment &#x201c;ag&#x201d; for the list&quot;."></head></html>';
const INSTA_EMBED = '<script>{"video_url\\":\\"https:\\\\\\/\\\\\\/cdn.example\\\\\\/v.mp4?x=1\\\\u0026y=2\\"}</script>';
const LI_POST = '<html><head><meta property="og:title" content="Founder on LinkedIn: Hiring"></head><body><p class="attributed-text-segment-list__content">We are hiring a founding backend engineer. Java, Spring Boot, PostgreSQL. Remote in India. DM me.</p></body></html>';

const fakeFetch = async (url) => {
  const u = String(url);
  const html = (s) => new Response(s, { headers: { 'content-type': 'text/html' } });
  if (u.includes('instagram.com/reel/TOOLS123/embed')) return html(INSTA_EMBED);
  if (u.includes('instagram.com/reel/TOOLS123')) return html(INSTA_PAGE);
  if (u.startsWith('https://cdn.example/v.mp4')) { assert.ok(u.includes('x=1&y=2'), 'video link decoded'); return new Response(VIDEO, { headers: { 'content-type': 'video/mp4' } }); }
  if (u.includes('linkedin.com/posts/')) return html(LI_POST);
  return new Response('nope', { status: 404 });
};

before(async () => {
  fake = http.createServer(async (req, res) => {
    const body = await readAll(req);
    if (req.url.startsWith('/v1/messages')) {
      const b = JSON.parse(body); seen.claude.push(b);
      return json(res, { id: 'msg', type: 'message', role: 'assistant', model: b.model, stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(claudeAnswer(b)) }] });
    }
    if (req.url.startsWith('/v1beta/models?')) return json(res, { models: [
      { name: 'models/gemini-9.1-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-9.1-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-9.0-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-9.1-flash-preview', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding-9', supportedGenerationMethods: ['embedContent'] },
    ] });
    if (req.url.includes(':generateContent')) {
      const b = JSON.parse(body); seen.gemini.push({ url: req.url, body: b });
      if (b.tools) return json(res, { candidates: [{ content: { parts: [{ text: '[]' }] } }] }); // Google search: nothing found
      const isVoice = /voice note/.test(b.contents[0].parts[1].text);
      const out = isVoice
        ? { text: 'idea: ek WhatsApp bot jo school fees remind kare', language: 'hinglish' }
        : { transcript: 'Here are four Antigravity extensions', on_screen_text: '1. Prettier 2. GitLens 3. Error Lens 4. Thunder Client', summary: 'Four extensions for the Antigravity editor.', key_points: ['Prettier', 'GitLens', 'Error Lens', 'Thunder Client'], language: 'en' };
      return json(res, { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] });
    }
    if (req.url.startsWith('/bot')) { const b = body ? JSON.parse(body) : {}; seen.telegram.push({ method: req.url.split('/').pop(), body: b }); return json(res, { ok: true, result: req.url.endsWith('getFile') ? { file_path: 'voice/1.ogg' } : { message_id: 1 } }); }
    if (req.url.startsWith('/file/bot')) { res.writeHead(200, { 'content-type': 'audio/ogg' }); return res.end('ogg-bytes'); }
    if (req.url.startsWith('/api/v1/search_by_date')) return json(res, { hits: [{ objectID: '101', title: 'Ask HN: how do you chase unpaid invoices?', story_text: 'We spend hours every week chasing invoices', points: 50, num_comments: 40, created_at: '2026-12-01T00:00:00Z' }, { objectID: '102', title: 'Show HN: my game', story_text: '', points: 5, num_comments: 2, created_at: '2026-12-01T00:00:00Z' }] });
    if (req.url.startsWith('/r/')) return json(res, { data: { children: [{ data: { permalink: '/r/smallbusiness/comments/abc/invoice_hell/', title: 'Invoice reminders are killing me', selftext: 'Every Friday I message 30 clients by hand', score: 80, num_comments: 55, created_utc: 1764800000 } }] } });
    json(res, { error: 'not found' }, 404);
  });
  fakeBase = await listen(fake);
  process.env.ANTHROPIC_BASE_URL = fakeBase;

  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-test-'));
  orbit = createOrbit({
    dataDir: dir, origins: ['https://aicoworkerr.si'], log: () => {},
    anthropicKey: 'test', geminiKey: 'test', geminiBase: fakeBase,
    telegramToken: 'TOKEN', telegramOwner: '777', telegramBase: fakeBase,
    fetchImpl: fakeFetch, allowPrivateFetch: true,
    extra: { hnBase: fakeBase, redditPublicBase: fakeBase, stackBase: fakeBase, devBase: fakeBase, bskyBase: fakeBase, githubApiBase: fakeBase, lobstersBase: fakeBase, freelancerBase: fakeBase, boards: [] },
  });
  base = await listen(orbit.server);
});
after(async () => { await orbit.close(); fake.closeAllConnections(); fake.close(); fs.rmSync(dir, { recursive: true, force: true }); });

let token;
const call = async (method, p, body, t = token, headers = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  const text = await r.text(); let b = null; try { b = text ? JSON.parse(text) : null; } catch { b = text; }
  return { status: r.status, body: b, headers: r.headers };
};
const put = (item) => call('PUT', '/api/items/' + item.id, item);

/* ---------------- accounts ---------------- */
test('health shows what is switched on', async () => {
  const r = await call('GET', '/api/health', undefined, null);
  assert.deepEqual(r.body, { orbit: true, desk: true, signup: true, ai: true, transcribe: true, telegram: true, reddit: false, push: true, publish: false, google: false });
});

test('first account can sign up, then sign-ups close; login works; passwords are hashed', async () => {
  assert.equal((await call('POST', '/api/signup', { email: 'me@example.com', password: 'short' }, null)).status, 400);
  const r = await call('POST', '/api/signup', { email: 'Me@Example.com', password: 'correct horse battery' }, null);
  assert.equal(r.status, 201); token = r.body.token;
  assert.equal((await call('POST', '/api/signup', { email: 'x@example.com', password: 'another long pw' }, null)).status, 403);
  assert.equal((await call('POST', '/api/login', { email: 'me@example.com', password: 'wrong wrong wrong' }, null)).status, 401);
  assert.equal((await call('POST', '/api/login', { email: 'ME@example.com', password: 'correct horse battery' }, null)).status, 200);
  assert.match(orbit.db.prepare('SELECT pass_hash FROM users').get().pass_hash, /^scrypt\$/);
});

test('requests without a valid token are refused', async () => {
  assert.equal((await call('GET', '/api/items', undefined, null)).status, 401);
  const forged = Buffer.from(JSON.stringify({ sub: 1, exp: Date.now() + 1e9 })).toString('base64url') + '.' + token.split('.')[1];
  assert.equal((await call('GET', '/api/items', undefined, forged)).status, 401);
});

/* ---------------- items ---------------- */
test('items: create, update, delete; the browser cannot overwrite server fields', async () => {
  await put({ id: 'note-0001', text: 'hello', title: 'hello', kind: 'note', created_at: new Date().toISOString() });
  orbit.repo.patchServer(1, 'note-0001', { enrich: { summary: 'server wrote this' } });
  await put({ id: 'note-0001', text: 'hello again', title: 'hello again', kind: 'note', enrich: { summary: 'browser tried this' } });
  const it = (await call('GET', '/api/items/note-0001')).body;
  assert.equal(it.title, 'hello again'); assert.equal(it.enrich.summary, 'server wrote this');
  await call('DELETE', '/api/items/note-0001');
  assert.equal((await call('GET', '/api/items/note-0001')).status, 404);
  assert.equal((await call('PUT', '/api/items/valid-id-1', { big: 'x'.repeat(100_000) })).status, 413);
});

/* ---------------- part 2: reels become searchable knowledge ---------------- */
test('a saved reel is read, transcribed, filed by Claude, and becomes searchable', async () => {
  const r = await put({ id: 'reel-0001', url: 'https://www.instagram.com/reel/TOOLS123/', text: 'https://www.instagram.com/reel/TOOLS123/', title: 'Instagram reel', kind: 'learn', by: 'rules', created_at: new Date().toISOString() });
  assert.equal(r.status, 200);
  await orbit.pipeline.idle();
  const it = (await call('GET', '/api/items/reel-0001')).body;
  const e = it.enrich;
  assert.equal(e.status, 'done', JSON.stringify(e.errors));
  assert.equal(e.author, 'tools.dev');
  assert.equal(e.caption, '4 extensions you need. Comment “ag” for the list');
  assert.equal(e.embed, 'https://www.instagram.com/reel/TOOLS123/embed/');
  assert.deepEqual(e.key_points, ['Prettier', 'GitLens', 'Error Lens', 'Thunder Client']);
  assert.equal(e.ai.title, '4 Antigravity extensions for AI coding');
  const g = seen.gemini.find((x) => x.body.contents[0].parts[0].inline_data);
  assert.equal(Buffer.from(g.body.contents[0].parts[0].inline_data.data, 'base64').toString(), 'fake-mp4-bytes', 'the reel video went to Gemini');
  assert.match(g.url, /gemini-9\.1-flash:generateContent/, 'picked the newest stable Flash model');
  // found later by words that only appear in the video
  const s = (await call('GET', '/api/search?q=thunder client')).body;
  assert.equal(s[0].id, 'reel-0001');
});

/* ---------------- part 3: second brain ---------------- */
test('ask: "have I saved any antigravity extensions?" answers from saved items', async () => {
  const r = await call('POST', '/api/ask', { question: 'koi antigravity extensions wali reel save ki thi kya?' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.found, true);
  assert.match(r.body.answer, /Antigravity/);
  assert.equal(r.body.items[0].id, 'reel-0001');
});

test('voice notes from the app are transcribed', async () => {
  const r = await call('POST', '/api/voice', Buffer.from('webm-audio'), token, { 'content-type': 'audio/webm' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.text, /WhatsApp bot/);
  assert.equal((await call('POST', '/api/voice', 'x', token, { 'content-type': 'text/plain' })).status, 415);
});

test('Telegram: the owner can save links, thoughts and voice notes; strangers are turned away', async () => {
  seen.telegram.length = 0;
  await orbit.telegram.handle({ from: { id: 999 }, chat: { id: 999 }, text: 'hi' });
  assert.match(seen.telegram.at(-1).body.text, /private/);
  const before = orbit.repo.list(1).length;
  await orbit.telegram.handle({ from: { id: 777 }, chat: { id: 777 }, text: 'remind me tomorrow 9am to follow up with Acme' });
  const made = orbit.repo.list(1)[0];
  assert.equal(orbit.repo.list(1).length, before + 1);
  assert.equal(made.kind, 'task'); assert.ok(made.remind_at); assert.equal(made.source, 'telegram');
  assert.match(seen.telegram.at(-1).body.text, /Saved as task/);
  await orbit.telegram.handle({ from: { id: 777 }, chat: { id: 777 }, voice: { file_id: 'F1', mime_type: 'audio/ogg' } });
  assert.match(orbit.repo.list(1)[0].text, /WhatsApp bot/);
  assert.equal(orbit.repo.list(1)[0].source, 'voice');
});

test('reminders fire once, and again if moved to a new time', async () => {
  const id = 'remind-0001';
  await put({ id, title: 'Call Rahul', kind: 'task', next_action: 'Call Rahul', status: 'next', remind_at: new Date(Date.now() - 60000).toISOString(), created_at: new Date().toISOString() });
  seen.telegram.length = 0;
  assert.ok((await orbit.reminders.tick()) >= 1);
  assert.ok(seen.telegram.some((t) => /Call Rahul/.test(t.body.text)));
  assert.equal(await orbit.reminders.tick(), 0, 'not twice');
  const it = (await call('GET', '/api/items/' + id)).body;
  await put({ ...it, remind_at: new Date(Date.now() - 1000).toISOString() });
  assert.equal(await orbit.reminders.tick(), 1, 'moved reminder fires again');
});

/* ---------------- part 1: job assistant ---------------- */
const MASTER = {
  name: 'Somesh Shukla', headline: 'Full-Stack Developer', contact: ['Indore, India', 'github.com/shuklasomesh'],
  summary: 'Full-stack developer. Razorpay payments, 671 backend tests.',
  skills: [{ label: 'Backend', items: 'Java, Spring Boot, PostgreSQL' }, { label: 'AI', items: 'RAG, Spring AI' }],
  experience: [{ id: 'e1', role: 'Software Engineer', org: 'Saffroot', when: 'May 2026 - Present', bullets: ['Built Razorpay payments', 'Wrote 671 backend tests'] }],
  projects: [{ id: 'p1', name: 'Teamvow', text: 'Five AI agents' }, { id: 'p2', name: 'Photoalbum', text: 'Semantic search' }, { id: 'p3', name: 'somesh-bot', text: 'Grounded bot' }],
  education: [{ degree: 'B.Tech CSE', school: 'Acropolis', when: '2022 - 2026' }], certs: 'OCI AI Foundations',
};

test('resume: import from text, then save the master', async () => {
  const imp = await call('POST', '/api/resume/import', { text: 'Test Person, Backend Developer...' });
  assert.equal(imp.status, 200); assert.equal(imp.body.resume.experience[0].id, 'e1');
  const r = await call('PUT', '/api/resume', { resume: MASTER });
  assert.equal(r.status, 200); assert.equal((await call('GET', '/api/resume')).body.resume.name, 'Somesh Shukla');
});

test('a saved LinkedIn hiring post gets a full review against the resume', async () => {
  const url = 'https://www.linkedin.com/posts/founder_hiring-activity-1';
  await put({ id: 'job-00001', url, text: url, title: 'LinkedIn post', kind: 'read', by: 'rules', created_at: new Date().toISOString() });
  await orbit.pipeline.idle();
  const it = (await call('GET', '/api/items/job-00001')).body;
  assert.equal(it.enrich.ai.kind, 'lead');
  assert.match(it.enrich.page_text, /founding backend engineer/);
  assert.equal(it.review.verdict, 'apply'); assert.equal(it.review.fit_score, 100, 'score clamped to 100');
  assert.ok(it.review.cover_note && it.review.outreach_message);
  const reviewCall = seen.claude.find((b) => String(b.system).includes('career coach'));
  assert.match(JSON.stringify(reviewCall.messages), /Razorpay/, 'the resume went into the review');
  // pasting the full JD re-runs the review
  const again = await call('POST', '/api/items/job-00001/review', { jd_text: 'Full JD: Java 17, Spring Boot 3, Kafka, 2+ years' });
  assert.equal(again.status, 200); assert.equal(again.body.review.company, 'Acme');
});

test('a tailored resume keeps the layout and refuses invented facts', async () => {
  const r = await call('POST', '/api/resume/versions', { item_id: 'job-00001' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const v = r.body.data;
  assert.equal(r.body.label, 'Founding Backend Engineer · Acme');
  assert.equal(v.name, 'Somesh Shukla'); assert.deepEqual(v.contact, MASTER.contact); assert.deepEqual(v.education, MASTER.education);
  assert.equal(v.experience[0].role, 'Software Engineer'); assert.equal(v.experience[0].when, 'May 2026 - Present');
  assert.equal(v.experience[0].bullets.length, 2, 'never more bullets than the master');
  assert.equal(v.summary, MASTER.summary, 'summary with an invented 40% was rejected');
  assert.equal(v.skills[0].items, 'Spring Boot, Java', 'Kubernetes is not in the master, so it was left out');
  assert.equal(v.skills.length, 1);
  assert.deepEqual(v.projects.map((p) => p.name), ['Photoalbum', 'Teamvow', 'somesh-bot']);
  assert.equal(v.projects[0].text, 'Semantic search for photos');
  assert.ok(r.body.notes.some((n) => /Kubernetes/.test(n)) && r.body.notes.some((n) => /number/.test(n)));
  // guide a change by hand
  const rev = await call('POST', `/api/resume/versions/${r.body.id}/revise`, { instructions: 'put payments first' });
  assert.equal(rev.status, 200); assert.equal(rev.body.id, r.body.id);
  assert.equal((await call('GET', '/api/resume/versions')).body.length, 1);
});

test('applyTailor: no master, no new facts (unit)', () => {
  const m = normalizeResume(MASTER);
  const out = applyTailor(m, m, { headline: 'Led a team of 12', summary: '', skills: [], experience: [{ id: 'e1', bullets: ['Built Razorpay payments for 3 products'] }], project_order: ['p9'], projects: [], notes: [] });
  assert.equal(out.resume.headline, m.headline);
  assert.equal(out.resume.experience[0].bullets[0], 'Built Razorpay payments');
  assert.deepEqual(out.resume.projects.map((p) => p.id), ['p1', 'p2', 'p3'], 'unknown project ids ignored');
});

/* ---------------- part 4: radar ---------------- */
test('radar finds solvable pains on Reddit and HN and drafts a blog post', async () => {
  const r = await call('POST', '/api/radar/scan');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.added, 2, 'the invoice posts, not the game');
  const pains = orbit.repo.list(1).filter((i) => i.kind === 'pain');
  assert.equal(pains.length, 2);
  assert.ok(pains.every((p) => p.enrich.radar.helpful_reply));
  assert.equal((await call('POST', '/api/radar/scan')).body.added, 0, 'no duplicates on the next scan');
  const blog = await call('POST', `/api/items/${pains[0].id}/blog`);
  assert.equal(blog.status, 200);
  assert.equal(blog.body.filename, 'automate-invoice-reminders.md');
  assert.match(blog.body.markdown, /^---\ntitle: How to automate/);
  assert.match(blog.body.markdown, /draft: true/);
  const s = await call('PUT', '/api/radar/settings', { subreddits: ['r/SaaS', 'freelance'], queries: ['need a dev'], hn_queries: [], days: 99 });
  assert.deepEqual(s.body, { subreddits: ['SaaS', 'freelance'], queries: ['need a dev'], hn_queries: [], days: 30 });
});

/* ---------------- safety ---------------- */
test('link reading refuses internal addresses', async () => {
  for (const u of ['http://127.0.0.1/', 'http://localhost:8080/', 'http://169.254.169.254/latest/meta-data/', 'http://10.1.2.3/', 'http://[::1]/', 'file:///etc/passwd']) {
    await assert.rejects(safeFetch(u, { fetchImpl: async () => { throw new Error('should not fetch'); } }), /internal|only http/);
  }
});

test('items are private between accounts', async () => {
  const d = createOrbit({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-t2-')), allowSignup: true, log: () => {} });
  const b = await listen(d.server);
  const c = (method, p, body, t) => fetch(b + p, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
  const a = (await c('POST', '/api/signup', { email: 'a@example.com', password: 'password-a-long' })).body.token;
  const z = (await c('POST', '/api/signup', { email: 'b@example.com', password: 'password-b-long' })).body.token;
  await c('PUT', '/api/items/shared-0001', { title: 'A secret' }, a);
  assert.deepEqual((await c('GET', '/api/items', undefined, z)).body, []);
  assert.equal((await c('PUT', '/api/items/shared-0001', { title: 'hijack' }, z)).status, 409);
  assert.deepEqual((await c('GET', '/api/search?q=secret', undefined, z)).body, []);
  await d.close();
});

test('serves the app, redirects the old /desk/ address, CORS allow-list', async () => {
  const r = await fetch(base + '/orbit/'); assert.equal(r.status, 200); assert.match(await r.text(), /<title>aicoworkerr<\/title>/);
  const d = await fetch(base + '/desk/?url=x', { redirect: 'manual' }); assert.equal(d.headers.get('location'), '/orbit/?url=x');
  assert.equal((await fetch(base + '/orbit/../server.mjs')).status, 404);
  assert.equal((await call('GET', '/api/health', undefined, null, { origin: 'https://aicoworkerr.si' })).headers.get('access-control-allow-origin'), 'https://aicoworkerr.si');
  assert.equal((await call('GET', '/api/health', undefined, null, { origin: 'https://evil.example' })).headers.get('access-control-allow-origin'), null);
});

test('Patch and Penny work on the Node server too', async () => {
  const j = await call('POST', '/api/patch', { ask: 'Check my website: example.com' }); assert.equal(j.status, 200, JSON.stringify(j.body)); assert.equal(j.body.job.state, 'working'); const s = await call('POST', `/api/patch/${j.body.job.id}/step`, {}); assert.equal(s.status, 200, JSON.stringify(s.body)); const r = await call('POST', `/api/patch/${j.body.job.id}/reply`, { stop: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal((await call('DELETE', '/api/patch/' + j.body.job.id)).status, 200);
  assert.equal((await call('GET', '/api/tools')).body.tools.length > 20, true); assert.equal((await call('GET', '/api/tools/client.json', undefined, null)).body.token_endpoint_auth_method, 'none'); assert.equal((await call('GET', '/api/penny')).body.items.length, 0); assert.equal((await call('POST', '/api/penny/read', { who: 'X', messages: [] })).status, 400);
});
test('Hands-free works on the Node server too', async () => {
  assert.equal((await call('GET', '/api/hands', undefined, null)).status, 401); assert.equal((await call('GET', '/api/hands')).body.on, false); const r = await call('PUT', '/api/hands', { on: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.on, true); assert.equal(r.body.merge, false); assert.equal((await call('POST', '/api/hands/abcdef12', { act: 'stop' })).status, 404); assert.equal((await call('POST', '/api/tap', { t: 'x.y' }, null)).status, 403); await call('PUT', '/api/hands', { on: false });
});
test('login is rate limited', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await call('POST', '/api/login', { email: 'me@example.com', password: 'nope-' + i + '-nope' }, null);
  assert.equal(last.status, 429);
});

test('cheap model files links; the strong model handles jobs and resumes', () => {
  const filing = seen.claude.filter((b) => String(b.system).includes('filing agent'));
  const jobs = seen.claude.filter((b) => /career coach|tailor a developer/.test(String(b.system)));
  assert.ok(filing.length && jobs.length);
  assert.ok(filing.every((b) => b.model === 'claude-haiku-5-5' && !b.fallbacks), 'filing on Haiku, no fallback param');
  assert.ok(jobs.every((b) => b.model === 'claude-opus-5-5' && b.fallbacks === 'default'), 'jobs on Opus with refusal fallback');
});

test('outreach works on the Node server too: profile, stats, hand-logged steps, opt-out (unit)', async () => {
  assert.equal((await call('POST', '/api/outreach/find')).status, 409, 'needs a profile first');
  const p = await call('PUT', '/api/outreach/profile', { name: 'MSG91', offering: 'OTP, SMS and WhatsApp APIs that deliver', website: 'https://msg91.com', daily_cap: 999 });
  assert.equal(p.status, 200); assert.equal(p.body.profile.daily_cap, 50, 'capped at 50'); assert.equal(p.body.profile.disclosure, 'Full disclosure: I work on MSG91.');
  const s = (await call('GET', '/api/outreach/stats')).body;
  assert.equal(s.profile, true); assert.equal(s.total, 0); assert.equal(s.can_send, false);
  assert.equal((await call('POST', '/api/outreach/nope')).status, 404);
  const { applyEvent } = await import('../outreach.mjs');
  let o = applyEvent({ stage: 'found', person: {} }, { event: 'sent', step: 'open', channel: 'comment' });
  assert.equal(o.stage, 'contacted'); assert.equal(o.contact_channel, 'comment');
  o = applyEvent(o, { event: 'replied', text: 'Interesting, how does it handle retries?' }); assert.equal(o.stage, 'replied');
  o = applyEvent(o, { event: 'sent', step: 'recommend', channel: 'comment' }); assert.equal(o.stage, 'recommended');
  assert.equal(applyEvent(o, { event: 'replied', text: 'Not interested, thanks' }).stage, 'closed');
  assert.throws(() => applyEvent(o, { event: 'spam' }), /event is/);
});
