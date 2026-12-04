import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createDesk } from '../server.mjs';

let desk, base, dir, fake, fakeBase, lastAnthropicBody;

const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const call = async (method, p, body, token, headers = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null, headers: r.headers };
};

before(async () => {
  // a fake Anthropic Messages API, so the AI path is exercised without a key or the network
  fake = http.createServer((req, res) => {
    let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => {
      lastAnthropicBody = JSON.parse(s);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10 },
        content: [{ type: 'text', text: JSON.stringify({ kind: 'job', title: 'Backend Engineer, Acme', summary: 'A Spring Boot role.', next_action: 'Apply with the Razorpay case study', actions: ['Tailor resume', 'Apply'], priority: 1, due_in_days: 0, stage: 'saved', fit_score: 82, fit_reason: 'Java and payments match; wants 2 years.', tags: ['java', 'remote'], why: 'Job board link' }) }],
      }));
    });
  });
  fakeBase = await listen(fake);
  process.env.ANTHROPIC_BASE_URL = fakeBase;

  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-test-'));
  desk = createDesk({ dataDir: dir, anthropicKey: 'test-key', origins: ['https://aicoworkerr.si'] });
  base = await listen(desk.server);
});
after(async () => { await desk.close(); fake.closeAllConnections(); fake.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('health: signup open until the first account exists, AI on', async () => {
  const r = await call('GET', '/api/health');
  assert.deepEqual(r.body, { desk: true, signup: true, ai: true });
});

test('items need a token', async () => {
  assert.equal((await call('GET', '/api/items')).status, 401);
  assert.equal((await call('GET', '/api/items', undefined, 'garbage.token')).status, 401);
});

let token;
test('sign up the owner, then sign-ups close', async () => {
  assert.equal((await call('POST', '/api/signup', { email: 'x', password: 'longenough' })).status, 400);
  assert.equal((await call('POST', '/api/signup', { email: 'me@example.com', password: 'short' })).status, 400);
  const ok = await call('POST', '/api/signup', { email: 'Me@Example.com', password: 'correct horse battery' });
  assert.equal(ok.status, 201); token = ok.body.token; assert.ok(token);
  assert.equal((await call('GET', '/api/health')).body.signup, false);
  assert.equal((await call('POST', '/api/signup', { email: 'two@example.com', password: 'correct horse battery' })).status, 403);
});

test('login: right and wrong password', async () => {
  const bad = await call('POST', '/api/login', { email: 'me@example.com', password: 'nope nope nope' });
  assert.equal(bad.status, 401); assert.equal(bad.body.error, 'wrong email or password');
  assert.equal((await call('POST', '/api/login', { email: 'ghost@example.com', password: 'whatever12' })).status, 401);
  const good = await call('POST', '/api/login', { email: 'ME@example.com', password: 'correct horse battery' });
  assert.equal(good.status, 200); assert.ok(good.body.token);
});

test('passwords are stored hashed, never in clear', () => {
  const row = desk.db.prepare('SELECT pass_hash FROM users').get();
  assert.match(row.pass_hash, /^scrypt\$/); assert.ok(!row.pass_hash.includes('correct horse'));
});

test('items: create, list newest first, update, delete', async () => {
  const id1 = 'aaaaaaaa-0001', id2 = 'aaaaaaaa-0002';
  assert.equal((await call('PUT', '/api/items/' + id1, { title: 'first', kind: 'job' }, token)).status, 200);
  assert.equal((await call('PUT', '/api/items/' + id2, { title: 'second', kind: 'learn' }, token)).status, 200);
  let list = (await call('GET', '/api/items', undefined, token)).body;
  assert.deepEqual(list.map((i) => i.title), ['second', 'first']);
  assert.equal(list[0].id, id2);
  await call('PUT', '/api/items/' + id1, { title: 'first (edited)', kind: 'job', stage: 'applied' }, token);
  list = (await call('GET', '/api/items', undefined, token)).body;
  assert.equal(list.find((i) => i.id === id1).title, 'first (edited)');
  assert.equal(list.length, 2);
  await call('DELETE', '/api/items/' + id2, undefined, token);
  assert.equal((await call('GET', '/api/items', undefined, token)).body.length, 1);
});

test('items are private: another user cannot read, overwrite or delete them', async () => {
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-test2-'));
  const d2 = createDesk({ dataDir: dir2, allowSignup: true });
  const b2 = await listen(d2.server);
  const c = (method, p, body, t) => fetch(b2 + p, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
  const a = (await c('POST', '/api/signup', { email: 'a@example.com', password: 'password-a-long' })).body.token;
  const b = (await c('POST', '/api/signup', { email: 'b@example.com', password: 'password-b-long' })).body.token;
  await c('PUT', '/api/items/shared-id-0001', { title: 'A secret' }, a);
  assert.deepEqual((await c('GET', '/api/items', undefined, b)).body, []);
  assert.equal((await c('PUT', '/api/items/shared-id-0001', { title: 'hijacked' }, b)).status, 409);
  await c('DELETE', '/api/items/shared-id-0001', undefined, b);
  assert.equal((await c('GET', '/api/items', undefined, a)).body[0].title, 'A secret');
  await d2.close(); fs.rmSync(dir2, { recursive: true, force: true });
});

test('a tampered or expired token is rejected', async () => {
  const [p, s] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 1, exp: Date.now() + 1e9 })).toString('base64url') + '.' + s;
  assert.equal((await call('GET', '/api/items', undefined, forged)).status, 401);
  assert.notEqual(forged.split('.')[0], p);
});

test('validation: bad ids and oversized items', async () => {
  assert.equal((await call('PUT', '/api/items/x', { a: 1 }, token)).status, 404);
  assert.equal((await call('PUT', '/api/items/valid-id-0001', { big: 'x'.repeat(70_000) }, token)).status, 413);
  assert.equal((await call('PUT', '/api/items/valid-id-0001', [1, 2], token)).status, 400);
});

test('CORS: allowed origin is echoed, others are not', async () => {
  const ok = await call('GET', '/api/health', undefined, null, { origin: 'https://aicoworkerr.si' });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://aicoworkerr.si');
  const bad = await call('GET', '/api/health', undefined, null, { origin: 'https://evil.example' });
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('AI triage goes to Claude with a JSON schema and returns the clean shape', async () => {
  const r = await call('POST', '/api/triage', { text: 'Spring Boot role, remote', url: '', hint: { kind: 'job', next_action: 'Read the JD' } }, token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.kind, 'job'); assert.equal(r.body.stage, 'saved');
  assert.deepEqual(r.body.fit, { score: 82, reason: 'Java and payments match; wants 2 years.' });
  assert.equal(r.body.due, new Date().toISOString().slice(0, 10));
  assert.equal(lastAnthropicBody.model, 'claude-opus-5-5');
  assert.equal(lastAnthropicBody.output_config.format.type, 'json_schema');
  assert.equal(lastAnthropicBody.max_tokens, 4096);
});

test('AI triage will not read internal addresses', async () => {
  const seen = [];
  const d = createDesk({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'desk-t3-')), anthropicKey: 'k', allowSignup: true, fetchImpl: async (u) => { seen.push(String(u)); return new Response('<title>x</title>', { headers: { 'content-type': 'text/html' } }); } });
  const b3 = await listen(d.server);
  const tk = (await (await fetch(b3 + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'z@example.com', password: 'password-long-1' }) })).json()).token;
  for (const u of ['http://127.0.0.1/admin', 'http://localhost:8080/', 'http://169.254.169.254/latest/meta-data/', 'http://10.0.0.5/', 'http://[::1]/']) {
    await fetch(b3 + '/api/triage', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tk }, body: JSON.stringify({ text: 'x', url: u }) });
  }
  assert.deepEqual(seen, []);
  await d.close();
});

test('AI triage is off without a key', async () => {
  const d = createDesk({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'desk-t4-')), anthropicKey: '', allowSignup: true });
  const b4 = await listen(d.server);
  const tk = (await (await fetch(b4 + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'y@example.com', password: 'password-long-1' }) })).json()).token;
  const r = await fetch(b4 + '/api/triage', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tk }, body: '{"text":"x"}' });
  assert.equal(r.status, 501);
  await d.close();
});

test('serves the Desk app itself', async () => {
  const r = await fetch(base + '/desk/'); assert.equal(r.status, 200);
  assert.match(await r.text(), /<title>Desk<\/title>/);
  assert.equal((await fetch(base + '/desk/../server.mjs')).status, 404);
  assert.equal((await fetch(base + '/desk/triage.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
});

test('login is rate limited', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await call('POST', '/api/login', { email: 'me@example.com', password: 'wrong-' + i + '-pass' });
  assert.equal(last.status, 429);
});
