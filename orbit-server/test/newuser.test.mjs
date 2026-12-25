// A person who has just made an account: they press Connect and Allow, and never meet a script, a key or a cloud project.
// node --import ./orbit-server/test/shim/register.mjs --test orbit-server/test/newuser.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './shim/d1.mjs';
import { readMail } from '../mail-in.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), real = globalThis.fetch, OLD = 'https://orbit.old.example', API = 'https://api.aicoworkerr.si';
const G = 'https://www.googleapis.com/auth/', SEND = G + 'gmail.send', READ = G + 'gmail.readonly', DRAFT = G + 'gmail.compose';
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const net = { scope: '', installs: [] }, seen = { gmail: [], left: [], queued: [] }; let env, db, dir, worker, owner, user, uid;
const call = async (M, p, body, token = user, base = OLD) => { const w = []; const r = await worker.fetch(new Request(base + p, { method: M, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '2.2.2.2', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: (x) => w.push(x) }); await Promise.allSettled(w); return { status: r.status, body: await r.json().catch(() => null), to: r.headers.get('location') }; };
const mail = async (to, raw) => { const w = []; let no = ''; await worker.email({ from: 'x@y.example', to, raw: new Response(raw).body, rawSize: raw.length, setReject: (s) => { no = s; } }, env, { waitUntil: (x) => w.push(x) }); await Promise.allSettled(w); return no; };
const items = async (t = user) => (await call('GET', '/api/items', undefined, t)).body;

before(async () => {
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input?.url || input);
    if (u === 'https://oauth2.googleapis.com/token') return J({ access_token: 'at', refresh_token: 'rt', expires_in: 3600, scope: net.scope, id_token: 'x.' + Buffer.from('{"email":"new@gmail.example"}').toString('base64url') + '.y' });
    if (u.startsWith('https://oauth2.googleapis.com/revoke')) return J({});
    if (u.startsWith('https://gmail.googleapis.com/')) { seen.gmail.push([init.method || 'GET', u.split('/me/')[1], init.body ? JSON.parse(init.body) : null]); return J({ id: 's1', threadId: 't1' }); }
    if (u === 'https://api.github.com/app-manifests/mcode/conversions') return J({ client_id: 'Iv1.app123', client_secret: 'ghsecretghsecret', slug: 'aico-x' }, 201);
    if (u === 'https://github.com/login/oauth/access_token') return J({ access_token: 'ghu_1', refresh_token: 'ghr_1', expires_in: 28800 }); if (u === 'https://api.github.com/user') return J({ login: 'newdev' }); if (u === 'https://api.github.com/user/installations') return J({ installations: net.installs });
    seen.left.push(u); return J({}, 404);
  };
  ({ default: worker } = await import('../worker.mjs')); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-new-')); db = fakeD1(path.join(dir, 'd1.sqlite'), path.join(here, '..', 'migrations'));
  env = { DB: db, ORBIT_SECRET: 'test-secret-0123456789abcdef', ORBIT_SIGNUP: 'open', ORBIT_JOB_BOARDS: 'off', ORBIT_API_ORIGIN: API + '/', ENRICH: { create: async (x) => { seen.queued.push(x.params); return { id: 'wf' }; } } };
  const up = async (email) => (await call('POST', '/api/signup', { email, password: 'long-enough-pass-1' }, null)).body.token; owner = await up('owner@example.com'); user = await up('new@example.com'); assert.ok(owner && user);
  uid = (await db.prepare("SELECT id FROM users WHERE email = 'new@example.com'").first()).id;
});
after(() => { globalThis.fetch = real; db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('before anything is opened: no setup step, no dead button, and the script way is gone', async () => {
  const c = (await call('GET', '/api/connect')).body, b = (await call('GET', '/api/bots')).body.places, h = (await call('GET', '/api/hands')).body;
  assert.deepEqual(c.accounts.map((a) => a.id), ['bluesky', 'mastodon', 'wordpress']); assert.equal(c.doors, undefined); assert.equal(c.mail, false);
  assert.deepEqual(b.map((p) => p.id), ['web']); assert.doesNotMatch(JSON.stringify([c, b]), /"setup"|portal|secret|BotFather|console\.cloud/);
  assert.equal(h.open.github, false); assert.equal(h.open.mail, false); assert.equal((await call('GET', '/api/mail/address')).body.address, '');
  for (const p of ['/api/gmail/setup', '/api/gmail/drafts']) assert.equal((await call('GET', p)).status, 404, p); assert.equal((await call('POST', '/api/google/start')).status, 501);
});
test('the owner has one list of what is open for everybody', async () => {
  const d = (await call('GET', '/api/connect', undefined, owner)).body.doors; assert.deepEqual(d.map((x) => x.id), ['github', 'google', 'mail', 'discord', 'telegram', 'slack', 'linkedin', 'instagram', 'threads', 'iphone']); assert.ok(d.every((x) => !x.open));
});
test('Gmail: a user is asked for sending only; the owner also for reading; one fixed address for Google', async () => {
  assert.equal((await call('POST', '/api/google/client', { client_id: '1-a.apps.googleusercontent.com', client_secret: 'GOCSPX-test_value' }, owner)).status, 200);
  const url = async (t, base) => new URL((await call('POST', '/api/connect/google/start', {}, t, base)).body.url).searchParams; const u = await url(user, OLD), o = await url(owner, API);
  assert.equal(u.get('scope'), 'openid email ' + SEND); assert.ok(o.get('scope').includes(READ) && o.get('scope').includes(DRAFT)); assert.equal(u.get('redirect_uri'), API + '/api/google/callback'); assert.equal(o.get('redirect_uri'), u.get('redirect_uri'));
  const fin = (scope) => { net.scope = scope; return call('POST', '/api/connect/google/finish', { code: 'c', state: u.get('state') }); };
  const no = await fin('openid email'); assert.equal(no.status, 400); assert.match(no.body.error, /not ticked/);
  assert.equal((await fin('openid email ' + SEND)).body.who, 'new@gmail.example'); const s = (await call('GET', '/api/google/status')).body; assert.deepEqual([s.connected, s.sends, s.reads, s.drafts, s.asks], [true, true, false, false, 'send']);
});
test('with sending only: nothing of their mail is ever read, and one email goes out per press', async () => {
  seen.gmail.length = 0; assert.equal((await call('POST', '/api/google/sync')).body.added, 0); assert.equal((await call('POST', '/api/gmail/draft', { to: 'a@b.example', subject: 's', body: 'b' })).status, 409);
  await worker.scheduled({ scheduledTime: Date.now() }, env, { waitUntil() {} }); assert.equal(seen.gmail.length, 0, 'no call to Gmail without a press');
  for (const bad of [{ to: '', subject: 's', body: 'b' }, { to: 'a@b.example, c@d.example', subject: 's', body: 'b' }, { to: 'a@b.example', subject: '', body: 'b' }]) assert.equal((await call('POST', '/api/gmail/send', bad)).status, 400);
  assert.equal((await call('POST', '/api/gmail/send', { to: 'asha@acme.example', subject: 'Hi\r\nBcc: spy@evil.example', body: 'Tuesday works.' })).status, 200); assert.equal(seen.gmail.length, 1); assert.equal(seen.gmail[0][1], 'messages/send');
  const raw = Buffer.from(seen.gmail[0][2].raw, 'base64url').toString(); assert.match(raw, /^To: asha@acme\.example\r\n/); assert.doesNotMatch(raw, /\r\nBcc:/); assert.equal((await call('POST', '/api/gmail/send', { to: 'a@b.example', subject: 's', body: 'b' }, owner)).status, 409, 'the owner has not connected');
});
test('a quiet application: the follow-up waits with a Send button, not in drafts they cannot have', async () => {
  const at = new Date(Date.now() - 6 * 864e5).toISOString(); await call('PUT', '/api/items/job-new-0001', { text: 'Backend role, write to hiring@acme.example', title: 'Backend Engineer', kind: 'job', stage: 'applied', status: 'next', timeline: [{ at, type: 'applied' }], created_at: at }); seen.gmail.length = 0;
  assert.equal((await call('POST', '/api/agent/run', { job: 'followups' })).body.drafted, 1); const f = (await call('GET', '/api/items/job-new-0001')).body.followup; assert.equal(f.to, 'hiring@acme.example'); assert.equal(f.drafted, false); assert.equal(seen.gmail.length, 0);
});
test('GitHub: after signing in, a new user goes straight on to choose repositories, then is done', async () => {
  const m = (await call('POST', '/api/connect/github/start', {}, owner)).body; assert.equal(JSON.parse(m.fields.manifest).callback_urls[0], API + '/api/connect/github/callback');
  await call('POST', '/api/connect/github-app/finish', { code: 'mcode', state: new URL(m.post).searchParams.get('state') }, owner); assert.ok((await call('GET', '/api/connect')).body.accounts.some((a) => a.id === 'github' && a.ready));
  const st = new URL((await call('POST', '/api/connect/github/start', {})).body.url).searchParams.get('state'); const next = (await call('POST', '/api/connect/github/finish', { code: 'c', state: st })).body.next; assert.match(next, /^https:\/\/github\.com\/apps\/aico-x\/installations\/new\?state=/);
  net.installs = [{ id: 4, app_slug: 'aico-x' }]; const done = await call('POST', '/api/connect/github/finish', { code: 'c', state: new URL(next).searchParams.get('state'), installation_id: '4' }); assert.equal(done.body.who, 'newdev'); assert.equal(done.body.note, '', 'publishing to the owner\'s site is no matter of theirs');
  const again = new URL((await call('POST', '/api/connect/github/start', {})).body.url).searchParams.get('state'); assert.equal((await call('POST', '/api/connect/github/finish', { code: 'c', state: again })).body.next, undefined, 'the second time there is nothing left to choose');
});

/* ---------------- forwarding an email ---------------- */
const crlf = (s) => s.replace(/\r?\n/g, '\r\n'); const b64 = (s) => Buffer.from(s).toString('base64').replace(/(.{76})/g, '$1\n');
test('an email is read the way mail programs write it', () => {
  const r = (s) => readMail(new Uint8Array(Buffer.from(crlf(s), 'latin1')));
  assert.deepEqual([r('From: A <a@b.example>\nSubject: Fwd: Hello\nMessage-ID: <1@x>\n\nPlain words')].map((x) => [x.from, x.subject, x.id, x.body])[0], ['A <a@b.example>', 'Hello', '<1@x>', 'Plain words']);
  const multi = r(`From: =?UTF-8?B?${Buffer.from('आशा').toString('base64')}?= <asha@acme.example>\nSubject: =?utf-8?Q?Caf=C3=A9_?=\n =?utf-8?Q?menu?=\nContent-Type: multipart/mixed; boundary="o"\n\n--o\nContent-Type: multipart/alternative;\n boundary=in\n\n--in\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: base64\n\n${b64('नमस्ते, can you start Monday? ' + 'x'.repeat(80))}\n--in\nContent-Type: text/html\n\n<p>no</p>\n--in--\n--o\nContent-Type: text/plain; name=a.txt\nContent-Disposition: attachment\n\nSECRET FILE\n--o--\n`);
  assert.equal(multi.from, 'आशा <asha@acme.example>'); assert.equal(multi.subject, 'Café menu'); assert.match(multi.body, /^नमस्ते, can you start Monday\? x{80}$/); assert.doesNotMatch(multi.body, /SECRET/);
  const html = r('From: a@b.example\nSubject: x\nContent-Type: text/html; charset=iso-8859-1\nContent-Transfer-Encoding: quoted-printable\n\n<style>p{}</style><p>Caf=E9 &amp; tea</p><p>Long li=\nne &#8377;500</p>'); assert.equal(html.body, 'Café & tea\n Long line ₹500'.replace('\n ', '\n'));
  const fwd = r('From: Me <me@gmail.example>\nSubject: Fwd: Interview\n\nPlease handle\n\n---------- Forwarded message ---------\nFrom: Asha Rao <asha@acme.example>\nDate: Mon\nSubject: Interview\nTo: me\n\nTuesday?'); assert.equal(fwd.from, 'Asha Rao <asha@acme.example>'); assert.equal(fwd.by, 'Me <me@gmail.example>');
  for (const odd of ['', '\n\n', 'Content-Type: multipart/mixed\n\nx', 'Content-Type: multipart/mixed; boundary=a\n\n' + '--a\nContent-Type: multipart/mixed; boundary=a\n\n'.repeat(50), 'Subject: =?x-none?B?////?=\n\n&#99999999999;']) assert.doesNotThrow(() => r(odd));
});
test('every user has a private address; what they forward becomes a task once', async () => {
  assert.match(await mail('todo+aaaaaaaaaaaaaaaa@in.aicoworkerr.si', 'Subject: x\r\n\r\ny'), /does not exist/); env.ORBIT_MAIL_DOMAIN = 'in.aicoworkerr.si'; assert.equal((await call('GET', '/api/connect')).body.mail, true);
  const a = (await call('GET', '/api/mail/address')).body.address, b = (await call('GET', '/api/mail/address', undefined, owner)).body.address; assert.match(a, /^todo\+[a-z2-9]{16}@in\.aicoworkerr\.si$/); assert.notEqual(a, b); assert.equal((await call('GET', '/api/mail/address')).body.address, a);
  const n = (await items()).length, on = (await items(owner)).length, raw = crlf('From: Asha <asha@acme.example>\nSubject: Interview for Backend Engineer\nMessage-ID: <77@acme>\n\nCan we talk Tuesday?'); seen.queued.length = 0;
  assert.equal(await mail(a, raw), ''); assert.equal(await mail(a.toUpperCase(), raw), ''); const l = await items(); assert.equal(l.length, n + 1, 'the same email twice is one task'); assert.equal((await items(owner)).length, on); assert.equal(seen.queued.length, 1);
  const it = l.find((x) => x.source === 'email'); assert.equal(it.title, 'Interview for Backend Engineer'); assert.equal(it.email.from, 'Asha <asha@acme.example>'); assert.match(it.text, /Can we talk Tuesday/); assert.equal(it.status, 'inbox');
  for (const bad of [a.replace('in.aico', 'aico'), 'todo@in.aicoworkerr.si', a.replace(/\+./, '+a').replace(/@/, 'a@')]) assert.match(await mail(bad, raw), /does not exist/);
});
test('a big attachment does no harm, a new address closes the old one, and a flood stops', async () => {
  const a = (await call('GET', '/api/mail/address')).body.address; const big = crlf(`From: a@b.example\nSubject: Photos\nMessage-ID: <big>\nContent-Type: multipart/mixed; boundary=z\n\n--z\nContent-Type: text/plain\n\nTwo photos\n--z\nContent-Type: image/jpeg\nContent-Transfer-Encoding: base64\n\n`) + 'A'.repeat(6e6) + '\r\n--z--';
  assert.equal(await mail(a, big), ''); const p = (await items()).find((x) => x.title === 'Photos'); assert.match(p.text, /Two photos/); assert.ok(p.text.length < 500);
  const b = (await call('POST', '/api/mail/address')).body.address; assert.notEqual(a, b); assert.match(await mail(a, 'Subject: x\r\n\r\ny'), /does not exist/);
  let stopped = 0; for (let i = 0; i < 65; i++) if (/Too many/.test(await mail(b, `Subject: n${i}\r\nMessage-ID: <n${i}>\r\n\r\ny`))) stopped++; assert.ok(stopped >= 4 && stopped < 12, String(stopped)); assert.equal(seen.left.length, 0, seen.left.join(' '));
});
test('deleting the account removes everything of that person and of nobody else', async () => {
  const count = async (t, id) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).bind(id).first()).n; assert.ok((await count('items', uid)) > 0 && (await count('settings', uid)) > 0); const before = (await items(owner)).length;
  assert.equal((await call('POST', '/api/account/delete', { email: 'someone@example.com' })).status, 400); assert.equal((await call('POST', '/api/account/delete', { email: 'owner@example.com' }, owner)).status, 409);
  assert.equal((await call('POST', '/api/account/delete', { email: ' New@example.com ' })).status, 200); for (const t of ['items', 'items_fts', 'settings', 'resumes', 'resume_versions']) assert.equal(await count(t, uid), 0, t);
  assert.equal((await call('GET', '/api/items')).status, 401, 'the old sign-in is dead'); assert.equal((await items(owner)).length, before); assert.equal((await call('POST', '/api/login', { email: 'new@example.com', password: 'long-enough-pass-1' }, null)).status, 401);
});
