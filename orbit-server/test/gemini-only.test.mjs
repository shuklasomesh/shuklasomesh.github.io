// Gemini is the only AI: filing, reviews, tailoring, Ask and transcription all go through it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createOrbit } from '../server.mjs';
import { toGeminiSchema } from '../ai.mjs';

const calls = []; let proFailsNext = false; let busyNext = 0;
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const reply = (res, obj, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

function answer(system, user) {
  if (!system) return { transcript: 'four extensions', on_screen_text: 'Prettier GitLens', summary: 's', key_points: ['Prettier', 'GitLens'], language: 'en' };
  if (system.includes('filing agent')) return /hiring/i.test(user)
    ? { kind: 'lead', title: 'Backend role at Acme', summary: 'Acme hiring', next_action: 'DM the founder', actions: ['DM'], priority: 1, due_in_days: 0, tags: ['job'], why: 'hiring' }
    : { kind: 'learn', title: 'Antigravity extensions', summary: 'Prettier and GitLens', next_action: 'Install', actions: ['Install'], priority: 3, due_in_days: 1, tags: ['tools'], why: 'reel' };
  if (system.includes('career coach')) return { role: 'Backend Engineer', company: 'Acme', location: 'Remote', work_mode: 'remote', seniority: 'mid', must_have: ['Java'], nice_to_have: [], fit_score: 70, verdict: 'apply', verdict_reason: 'fits', matched: [], gaps: [], what_to_submit: ['Resume'], resume_changes: [], cover_note: 'Hi', outreach_message: 'Hi', questions_to_expect: [], red_flags: [], jd_was_complete: true };
  if (system.includes('tailor a developer')) return { headline: 'Backend Engineer', summary: 'Dev with 671 tests.', skills: [{ label: 'Backend', items: 'Java' }], experience: [{ id: 'e1', bullets: ['Wrote 671 backend tests'] }], project_order: ['p1'], projects: [], notes: ['ok'] };
  if (system.includes('search keywords')) return { terms: ['antigravity'] };
  if (system.includes('answer questions about')) { const id = (user.match(/"id":"([\w-]+)"/) || [])[1]; return { found: true, answer: 'Yes, the extensions reel.', item_ids: id ? [id] : [] }; }
  return {};
}

let fake, base, orbit, dir, token;
before(async () => {
  fake = http.createServer((req, res) => {
    let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => {
      if (req.url.startsWith('/v1beta/models?')) return reply(res, { models: ['gemini-9.0-flash', 'gemini-9.1-flash', 'gemini-9.1-pro', 'gemini-9.1-flash-lite'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) });
      if (req.url.includes(':generateContent')) {
        const b = JSON.parse(s); const model = req.url.match(/models\/([^:]+):/)[1];
        const system = b.systemInstruction?.parts?.[0]?.text || ''; const user = b.contents[0].parts.map((p) => p.text || '').join('\n');
        calls.push({ model, system, schema: b.generationConfig.responseSchema });
        if (model.includes('pro') && proFailsNext) { proFailsNext = false; return reply(res, { error: { message: 'quota' } }, 429); }
        if (model.includes('pro') && busyNext > 0) { busyNext--; return reply(res, { error: { message: 'This model is currently experiencing high demand.' } }, 503); }
        return reply(res, { candidates: [{ content: { parts: [{ text: JSON.stringify(answer(system, user)) }] } }] });
      }
      reply(res, {}, 404);
    });
  });
  const fb = await listen(fake); process.env.__GEM_BASE = fb;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-gem-'));
  const page = (s) => new Response(s, { headers: { 'content-type': 'text/html' } });
  orbit = createOrbit({
    dataDir: dir, log: () => {}, anthropicKey: '', geminiKey: 'g', geminiBase: fb, allowPrivateFetch: true,
    fetchImpl: async (u) => String(u).includes('instagram.com/reel/AB/embed') ? page('<p>no video</p>')
      : String(u).includes('instagram.com/reel/AB') ? page('<meta property="og:description" content="1 likes, 0 comments - tools.dev on May 1, 2026: &quot;extensions&quot;.">')
      : String(u).includes('linkedin.com/posts/') ? page('<p class="attributed-text-segment-list__content">We are hiring a backend engineer.</p>')
      : new Response('', { status: 404 }),
  });
  base = await listen(orbit.server);
  const r = await fetch(base + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'me@example.com', password: 'long password 1' }) });
  token = (await r.json()).token;
});
after(async () => { await orbit.close(); fake.closeAllConnections(); fake.close(); fs.rmSync(dir, { recursive: true, force: true }); });
const call = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() }; };

test('health says AI is on with only a Gemini key', async () => {
  assert.equal((await call('GET', '/api/health')).body.ai, true);
});

test('filing a link uses Gemini Flash, with a converted schema', async () => {
  await call('PUT', '/api/items/reel-00001', { url: 'https://www.instagram.com/reel/AB/', text: 'x', title: 'Instagram reel', kind: 'learn', by: 'rules', created_at: new Date().toISOString() });
  await orbit.pipeline.idle();
  const it = (await call('GET', '/api/items/reel-00001')).body;
  // the fake reel shares its caption but not its video: filed anyway, and marked to be read again
  assert.equal(it.enrich.status, 'partial'); assert.match(it.enrich.errors[0], /Video not shared/);
  assert.equal(it.enrich.ai.title, 'Antigravity extensions');
  const filing = calls.find((c) => c.system.includes('filing agent'));
  assert.equal(filing.model, 'gemini-9.1-flash');
  assert.equal(filing.schema.type, 'OBJECT'); assert.equal(filing.schema.properties.priority.type, 'INTEGER');
  assert.equal(filing.schema.additionalProperties, undefined);
});

test('job reviews and tailored resumes use Gemini Pro', async () => {
  const master = { name: 'S', headline: 'Dev', contact: [], summary: 'Dev with 671 tests.', skills: [{ label: 'Backend', items: 'Java' }], experience: [{ id: 'e1', role: 'Engineer', org: 'Saffroot', when: '2026', bullets: ['Wrote 671 backend tests'] }], projects: [{ id: 'p1', name: 'Teamvow', text: 'agents' }], education: [], certs: '' };
  await call('PUT', '/api/resume', { resume: master });
  await call('PUT', '/api/items/job-000001', { url: 'https://www.linkedin.com/posts/acme_hiring-1', text: 'x', title: 'post', kind: 'read', by: 'rules', created_at: new Date().toISOString() });
  await orbit.pipeline.idle();
  const it = (await call('GET', '/api/items/job-000001')).body;
  assert.equal(it.review?.verdict, 'apply', JSON.stringify(it.enrich));
  assert.equal(calls.find((c) => c.system.includes('career coach')).model, 'gemini-9.1-pro');
  const v = await call('POST', '/api/resume/versions', { item_id: 'job-000001' });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.equal(calls.find((c) => c.system.includes('tailor a developer')).model, 'gemini-9.1-pro');
});

test('if Pro is out of quota, the same request finishes on Flash', async () => {
  proFailsNext = true; const before = calls.length;
  const r = await call('POST', '/api/items/job-000001/review', {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const mine = calls.slice(before).filter((c) => c.system.includes('career coach')).map((c) => c.model);
  assert.deepEqual(mine, ['gemini-9.1-pro', 'gemini-9.1-flash']);
});

test('Ask works on Gemini', async () => {
  const r = await call('POST', '/api/ask', { question: 'antigravity?' });
  assert.equal(r.status, 200); assert.equal(r.body.found, true);
});

test('schema conversion keeps what Gemini understands', () => {
  const g = toGeminiSchema({ type: 'object', additionalProperties: false, required: ['a', 'b'], properties: { a: { type: 'string', enum: ['x', 'y'] }, b: { type: 'integer', enum: [1, 2] }, c: { type: 'array', items: { type: 'boolean' } } } });
  assert.deepEqual(g, { type: 'OBJECT', properties: { a: { type: 'STRING', enum: ['x', 'y'] }, b: { type: 'INTEGER' }, c: { type: 'ARRAY', items: { type: 'BOOLEAN' } } }, required: ['a', 'b'], propertyOrdering: ['a', 'b', 'c'] });
});

test('a busy model (503) is retried, then the next model takes over', async () => {
  orbit.cfg.geminiBackoff = 10; orbit.cfg._out.clear(); // Pro was used up in the test above and is left alone until it opens again
  busyNext = 2; const before = calls.length;
  const r = await call('POST', '/api/items/job-000001/review', {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const mine = calls.slice(before).filter((c) => c.system.includes('career coach')).map((c) => c.model);
  assert.deepEqual(mine, ['gemini-9.1-pro', 'gemini-9.1-pro', 'gemini-9.1-pro'], 'two busy answers, third try works');
  busyNext = 9; const b2 = calls.length;
  const r2 = await call('POST', '/api/items/job-000001/review', {});
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  const mine2 = calls.slice(b2).filter((c) => c.system.includes('career coach')).map((c) => c.model);
  assert.deepEqual(mine2, ['gemini-9.1-pro', 'gemini-9.1-pro', 'gemini-9.1-pro', 'gemini-9.1-flash'], 'Pro stays busy: Flash finishes it');
  busyNext = 0;
});

test('tailoring works before a resume is saved (starter resume)', async () => {
  const d = createOrbit({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-gem2-')), log: () => {}, anthropicKey: '', geminiKey: 'g', geminiBase: process.env.__GEM_BASE, allowSignup: true });
  const b = await listen(d.server);
  const tk = (await (await fetch(b + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'x@example.com', password: 'long password 2' }) })).json()).token;
  const r = await fetch(b + '/api/resume/versions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tk }, body: JSON.stringify({ jd_text: 'Backend engineer, Java, Spring Boot, remote' }) });
  const v = await r.json();
  assert.equal(r.status, 200, JSON.stringify(v));
  assert.equal(v.data.name, 'Somesh Shukla');
  await d.close();
});
