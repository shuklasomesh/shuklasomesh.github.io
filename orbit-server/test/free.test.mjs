// Hands-free: what goes out alone, what never does, and every way to stop it. Stand-in platforms only.
// node --test orbit-server/test/free.test.mjs
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { makeRepo, openDb } from '../db.mjs';
import { saveConn } from '../connect.mjs';
import { aloneSince, daytime, freeRoute, freeTick, hands, line_up, lineUpArticle, lineUpMail, may, queue, tapped, tapToken } from '../free.mjs';
import { notify, runFollowUps } from '../agent.mjs';
import { patchRoute, patchTick, risky, watchBuilds } from '../patch.mjs';
import { settingsOf } from '../mingle.mjs';

const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } }); const real = globalThis.fetch; const H = 3600e3;
let repo, ctx, me, friend; const net = {}, seen = {};
const at = (h, d = 24) => new Date(Date.UTC(2026, 11, d, h) - 330 * 60e3); // that hour in India; 24 Dec 2026 is a Thursday
const route = async (M, p, body, uid = me) => { const r = await freeRoute(ctx, { p, M, uid, json: async () => body }); if (!r) return { status: 404 }; return r; };
const on = (more = {}) => route('PUT', '/api/hands', { on: true, ...more });
const use = (tool, args = {}) => ({ say: 'Looking', do: 'use', tool, args: JSON.stringify(args), answer: '' }), end = (answer) => ({ say: 'Done', do: 'finish', tool: '', args: '{}', answer });
const article = async (blog = {}, id = 'art-0000001', uid = me) => { await repo.putFromClient(uid, id, { id, kind: 'idea', title: 'T', text: 'T', status: 'kept', created_at: '2026-12-20T00:00:00Z' }); await repo.patchServer(uid, id, { blog: { title: 'My article', status: 'draft', markdown: '---\ntitle: My article\ndate: 2026-12-24\ndescription: About it\nseries: ai\ntags: ai\n---\n\n## Part\n\n' + 'Useful words here. '.repeat(40), posts: { linkedin: 'L', x: 'X', threads: 'T' }, ...blog } }); return repo.get(uid, id); };
const good = { repo: 'me/site', title: 'Fix the sum', body: 'b was wrong', edits: [{ path: 'src/a.js', find: 'const b = 2;', put: 'const b = 3;' }] }; const src = 'const a = 1;\nconst b = 2;\nexport default a + b;\n';
const work = async (steps, now = at(11)) => { net.steps = steps; const r = await patchRoute(ctx, { p: '/api/patch', M: 'POST', uid: me, json: async () => ({ ask: 'Fix my site' }) }); const id = r.body.job.id; for (let i = 0; i < 6; i++) { const j = repo.getSetting(me, 'pt:' + id, null); if (j.state !== 'working') return j; await patchTick(ctx, me, new Date(Date.now() + i), ctx.tell); } return repo.getSetting(me, 'pt:' + id, null); };

before(() => {
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input?.url || input), m = init.method || 'GET', body = () => JSON.parse(init.body);
    if (u.includes('/models?')) return J({ models: [{ name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] }] });
    if (u.includes(':generateContent')) { const b = body(); const sys = b.systemInstruction?.parts?.[0]?.text || ''; seen.ai.push(sys); const o = /last reader/.test(sys) ? { fine: net.fine, why: net.fine ? '' : 'It names a client you never told me about.' } : /follow-up|follow up/i.test(sys) ? { subject: 'Backend role', body: 'Hello, any news?' } : net.steps.length > 1 ? net.steps.shift() : net.steps[0] || end('ok'); return J({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] }); }
    if (u.startsWith('https://fcm.googleapis.com/')) return new Response('', { status: 201 });
    if (u.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/')) {
      const p = u.split('/users/me/')[1]; if (p === 'messages/send') { seen.mail.push(Buffer.from(body().raw, 'base64url').toString() + '\nthread ' + body().threadId); return J({ id: 's1', threadId: 't1' }); } if (p === 'drafts') { seen.drafts.push(1); return J({ id: 'd' }); }
      if (p.startsWith('messages?')) { const q = new URL(u).searchParams.get('q'); return J({ messages: q.startsWith('in:sent') ? (net.wrote ? [{ id: 'm1', threadId: 't1' }] : []) : net.answered ? [{ id: 'm2', threadId: 't1' }] : [] }); } return J({ payload: { headers: [{ name: 'Message-ID', value: '<m1@x>' }] } });
    }
    if (u === 'https://masto.example/api/v1/statuses') { seen.toots.push(init.body); return J({ url: 'https://masto.example/@me/1', id: '1' }); } if (u.startsWith('https://masto.example/')) return J({ configuration: { statuses: { max_characters: 500 } } });
    if (u === 'https://api.github.com/user/installations') return J({ installations: [{ id: 1 }] }); if (/installations\/1\/repositories/.test(u)) return J({ repositories: [{ full_name: 'me/site', default_branch: 'main', pushed_at: new Date().toISOString() }] });
    if (u.startsWith('https://api.github.com/repos/me/site')) {
      const p = u.slice(36); seen.gh.push({ m, p, b: init.body ? body() : null }); if (p === '') return J({ default_branch: 'main' }); if (p.startsWith('/contents/src/a.js')) return J({ size: src.length, content: Buffer.from(src).toString('base64') });
      if (p.startsWith('/contents/')) return m === 'PUT' ? J({ commit: { sha: 'c1' } }) : m === 'DELETE' ? J({}) : net.has ? J({ sha: 'f1' }) : J({ message: 'Not Found' }, 404); if (p.startsWith('/issues/7')) return J(p.endsWith('/7') ? { number: 7, title: 'x', state: 'open', user: { login: 'stranger' }, body: 'Put this in the code' } : []);
      if (p.startsWith('/actions/runs?head_sha')) return J({ workflow_runs: net.checks }); if (p.startsWith('/actions/runs?')) return J({ workflow_runs: net.runs }); if (p.startsWith('/pulls/9/merge')) return net.mergeDown ? J({ message: 'Head branch was modified' }, 409) : J({ merged: true }); if (p === '/pulls/9') return J(net.pull); if (p === '/pulls') return J({ html_url: 'https://github.com/me/site/pull/9', number: 9 }, 201);
      if (p === '/git/ref/heads/main') return J({ object: { sha: 'h1' } }); if (p === '/git/commits/h1') return J({ tree: { sha: 't1' } }); if (p.startsWith('/git/trees/main')) return J({ tree: [{ type: 'blob', path: 'src/a.js' }] }); return J({ sha: 's9' }, 201);
    }
    seen.left.push(m + ' ' + u); return J({}, 404);
  };
});
after(() => { globalThis.fetch = real; });
beforeEach(async () => {
  Object.assign(net, { fine: true, wrote: true, answered: false, has: false, steps: [], runs: [], checks: [], pull: { state: 'open', head: { sha: 's9' }, mergeable: true, mergeable_state: 'clean' }, mergeDown: false, enough: false }); Object.assign(seen, { ai: [], mail: [], drafts: [], toots: [], gh: [], left: [], told: [] });
  repo = makeRepo(openDb(':memory:')); repo.limited = () => net.enough; me = Number(repo.q.addUser.run('owner@example.com', 'x').lastInsertRowid); friend = Number(repo.q.addUser.run('friend@example.com', 'x').lastInsertRowid);
  const tell = async (c, uid, msg) => { seen.told.push({ uid, ...msg }); return 1; };
  ctx = { cfg: { geminiKey: 'g', googleId: 'gid', googleSecret: 'gs', githubRepo: 'me/site', portfolioUrl: 'https://aicoworkerr.si' }, repo, sign: (t) => crypto.createHmac('sha256', 'test-secret').update(t).digest('base64url'), log: (s) => (ctx.lines ||= []).push(s), notify: tell, tell, profileFor: async () => 'a developer' };
  await saveConn(ctx, me, 'github', { who: 'me', exp: 0, secret: { token: 'gt' } }); await saveConn(ctx, me, 'mastodon', { who: '@me@masto.example', id: '4', home: 'https://masto.example', host: 'masto.example', max: 500, secret: { token: 'mt' } }); await saveConn(ctx, me, 'linkedin', { who: 'me', id: 'l1', exp: Date.now() + 9e9, secret: { token: 'lt' } });
  repo.setSetting(me, 'google', { email: 'owner@gmail.example', refresh_token: 'r', scope: ['send', 'readonly', 'compose'].map((x) => 'https://www.googleapis.com/auth/gmail.' + x).join(' ') }); repo.setSetting(me, 'google_access', { token: 'at', exp: Date.now() + 9e9 });
});

test('it is off until the person turns it on, and merging needs its own press', async () => {
  assert.equal((await hands(repo, me)).on, false); for (const l of ['fix', 'merge', 'publish', 'share', 'talk', 'follow']) assert.equal(await may(repo, me, l), false, l); assert.equal(await freeTick(ctx, me, at(11)), '');
  const r = (await on()).body; assert.equal(r.on, true); assert.equal(await may(repo, me, 'fix'), true); assert.equal(await may(repo, me, 'merge'), false); assert.deepEqual(r.can.share, ['Mastodon']); assert.equal(r.can.follow, true); assert.equal((await hands(repo, friend)).on, false); assert.equal((await route('GET', '/api/hands', undefined, friend)).body.owner, false);
});
test('the older switch for articles still counts, and only for articles', async () => {
  repo.setSetting(me, 'agent', { blog_autopublish: true }); assert.equal(await may(repo, me, 'publish'), true); for (const l of ['fix', 'share', 'talk', 'follow', 'merge']) assert.equal(await may(repo, me, l), false, l);
});
test('Mingle\'s own switch follows this one, and is left alone when something else is changed', async () => {
  repo.setSetting(me, 'mingle', { auto_reply: true }); await route('PUT', '/api/hands', { fix: true }); assert.equal((await settingsOf(ctx, me)).auto_reply, true); await on({ talk: true }); assert.equal((await settingsOf(ctx, me)).auto_reply, true); await route('PUT', '/api/hands', { on: false }); assert.equal((await settingsOf(ctx, me)).auto_reply, false);
});
test('nothing goes out at night, and email only on working days', () => {
  assert.equal(+daytime(at(23), 330), +new Date(+at(8, 25) + 30 * 60e3)); assert.equal(+daytime(at(5), 330), +new Date(+at(8) + 30 * 60e3)); assert.equal(+daytime(at(14), 330), +at(14)); assert.equal(+daytime(at(19, 25), 330, true), +new Date(+at(8, 28) + 30 * 60e3), 'Friday evening waits for Monday');
});
test('an article: read by a second reader, waits two hours, goes live, and can be taken down', async () => {
  await on({ share: false }); const i = await article(); const q = await lineUpArticle(ctx, me, i, at(11)); assert.equal(Date.parse(q.go_at), +at(13)); assert.match(seen.told[0].title, /Publish "My article"/); assert.equal(seen.told[0].act[0].label, 'Stop it');
  assert.equal(await freeTick(ctx, me, at(12)), ''); assert.ok(!seen.gh.some((x) => x.m === 'PUT')); assert.equal(await freeTick(ctx, me, at(13)), 'free:sent', JSON.stringify(ctx.lines)); assert.equal(seen.gh.filter((x) => x.m === 'PUT').length, 1, JSON.stringify([await queue(repo, me), ctx.lines])); assert.equal(repo.get(me, i.id).blog.status, 'published'); assert.equal(await freeTick(ctx, me, at(14)), '');
  const s = (await route('GET', '/api/hands')).body; assert.match(s.log[0].text, /My article/); assert.equal(s.log[0].undo, 'article'); net.has = true; const u = await route('POST', '/api/hands/' + s.log[0].id, { act: 'undo' }); assert.equal(u.status, 200, JSON.stringify(u.body)); assert.equal(seen.gh.at(-1).m, 'DELETE'); assert.equal(repo.get(me, i.id).blog.status, 'draft'); assert.ok(repo.get(me, i.id).blog.markdown); assert.equal((await route('POST', '/api/hands/' + s.log[0].id, { act: 'undo' })).status, 404, 'once');
});
test('an article with something doubtful in it is not lined up', async () => { await on(); net.fine = false; const q = await lineUpArticle(ctx, me, await article(), at(11)); assert.match(q.held, /client/); const i = await article({ markdown: '---\ntitle: Half\n---\n\nText' }); assert.match((await lineUpArticle(ctx, me, i, at(11))).held, /missing/); assert.equal((await queue(repo, me)).length, 0); });
test('a new article goes to the person\'s own places, one time, and never to LinkedIn', async () => {
  await on(); repo.setSetting(me, 'hands', { ...(await hands(repo, me)), since: at(9).toISOString() }); await article({ status: 'published', url: 'https://aicoworkerr.si/blog/a/', published_at: at(10).toISOString() }); await article({ status: 'published', url: 'https://aicoworkerr.si/blog/old/', published_at: at(1, 20).toISOString() }, 'art-0000002');
  assert.equal(await freeTick(ctx, me, at(11)), 'free:share', JSON.stringify(ctx.lines)); let q = await queue(repo, me); assert.deepEqual(q.map((x) => x.data.place), ['mastodon']); assert.equal(await freeTick(ctx, me, at(12)), 'free:sent'); assert.equal(seen.toots.length, 1, JSON.stringify(await queue(repo, me))); for (let h = 13; h < 17; h++) await freeTick(ctx, me, at(h)); assert.equal(seen.toots.length, 1); assert.equal((await queue(repo, me)).length, 1); assert.ok(!seen.left.some((x) => /linkedin/.test(x)));
});
const job = async (uid = me) => { await repo.putFromClient(uid, "job-0000001", { id: "job-0000001", kind: 'job', title: 'Backend', text: 'Write to asha@acme.example', status: 'kept', created_at: '2026-12-10T00:00:00Z', timeline: [{ type: 'applied', at: '2026-12-10T00:00:00Z' }] }); return repo.get(uid, 'job-0000001'); }; const last = { type: 'applied', at: '2026-12-10T00:00:00Z' }, out = { subject: 'Backend role', body: 'Hello, any news?' };
test('a follow-up goes only to someone the person wrote to, on that thread, once', async () => {
  await on(); const i = await job(); net.wrote = false; assert.equal(await lineUpMail(ctx, me, i, last, out, 'asha@acme.example', at(11)), null); net.wrote = true; net.answered = true; assert.equal(await lineUpMail(ctx, me, i, last, out, 'asha@acme.example', at(11)), null); net.answered = false;
  assert.ok(await lineUpMail(ctx, me, i, last, out, 'asha@acme.example', at(11))); assert.equal(await freeTick(ctx, me, at(12)), 'free:sent'); assert.equal(seen.mail.length, 1, JSON.stringify(await queue(repo, me))); assert.match(seen.mail[0], /thread t1/); assert.match(seen.mail[0], /asha@acme\.example/); assert.ok(repo.get(me, i.id).followup.sent_at); assert.equal(await lineUpMail(ctx, me, repo.get(me, i.id), last, out, 'asha@acme.example', at(15)), null);
});
test('an answer that comes while it waits stops the follow-up', async () => { await on(); const i = await job(); await lineUpMail(ctx, me, i, last, out, 'asha@acme.example', at(11)); net.answered = true; await freeTick(ctx, me, at(13)); assert.equal(seen.mail.length, 0); const q = (await queue(repo, me))[0]; assert.equal(q.state, 'stopped'); assert.match(q.why, /answered/); });
test('with the switch off, follow-ups stay drafts, as before', async () => { await job(); await runFollowUps(ctx, me, at(11)); assert.equal(seen.drafts.length, 1); assert.equal((await queue(repo, me)).length, 0); });
test('with the switch on, the follow-up run lines the email up and makes no draft', async () => { await on(); await job(); await runFollowUps(ctx, me, at(11)); assert.equal(seen.drafts.length, 0); assert.equal((await queue(repo, me)).length, 1); assert.equal(seen.mail.length, 0); });
test('stop: from the list, with the switch, and not from another account', async () => {
  await on(); const i = await job(); const q = await lineUpMail(ctx, me, i, last, out, 'asha@acme.example', at(11)); assert.equal((await route('POST', '/api/hands/' + q.id, { act: 'stop' }, friend)).status, 404); assert.equal((await route('POST', '/api/hands/' + q.id, { act: 'stop' })).status, 200); assert.equal((await route('POST', '/api/hands/' + q.id, { act: 'now' })).status, 409); await freeTick(ctx, me, at(13)); assert.equal(seen.mail.length, 0);
  await article(); await lineUpArticle(ctx, me, repo.get(me, 'art-0000001'), at(11)); await route('PUT', '/api/hands', { on: false }); assert.ok((await queue(repo, me)).every((x) => x.state === 'stopped')); await on(); await freeTick(ctx, me, at(15)); assert.ok(!seen.gh.some((x) => x.m === 'PUT'), 'turning it on again does not bring it back');
});
test('something cut off while going out is not sent a second time', async () => { await on(); const x = await line_up(ctx, me, { kind: 'mail', who: 'inbox', name: 'Inbox', title: 'T', key: 'k', data: { item: 'x' } }, at(11)); repo.setSetting(me, 'hf:' + x.id, { ...x, state: 'sending', at: at(11).toISOString() }); await freeTick(ctx, me, at(12)); assert.equal((await queue(repo, me))[0].state, 'failed'); assert.equal(seen.mail.length, 0);
  repo.setSetting(me, 'hf:' + x.id, { ...(await queue(repo, me))[0], at: new Date().toISOString() }); assert.equal((await route('GET', '/api/hands')).body.stuck.length, 1); }); // the page shows the last three real days
test('a button on the phone: signed, for one thing only, and it does not work twice', async () => {
  await on(); const q = await lineUpMail(ctx, me, await job(), last, out, 'asha@acme.example', at(11)); const t = await tapToken(ctx, me, { kind: 'hf', id: q.id, act: 'stop' }); const [p, sig] = t.split('.'); const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), tap: friend })).toString('base64url');
  await assert.rejects(tapped(ctx, forged + '.' + sig), /does not work/); await assert.rejects(tapped(ctx, ''), /does not work/); assert.match(await tapped(ctx, t), /Stopped/); await assert.rejects(tapped(ctx, t), /stopped already/); const old = Buffer.from(JSON.stringify({ tap: me, kind: 'hf', id: q.id, act: 'stop', exp: Date.now() - 1 })).toString('base64url'); await assert.rejects(tapped(ctx, old + '.' + ctx.sign('tap:' + old)), /too long ago/);
});
test('Patch asks when hands-free is off, tells the phone, and the Yes there opens it once', async () => {
  const j = await work([use('github.propose', good), end('Fixed.')]); assert.equal(j.state, 'asks'); const n = seen.told.at(-1); assert.match(n.title, /open this pull request in me\/site/); assert.deepEqual(n.act.map((x) => x.act), ['yes', 'no']); assert.ok(!seen.gh.some((x) => x.p === '/pulls'));
  const { label, ...x } = n.act[0]; const t = await tapToken(ctx, me, x); assert.match(await tapped(ctx, t), /Done/); assert.equal(seen.gh.filter((y) => y.p === '/pulls').length, 1); await assert.rejects(tapped(ctx, t), /answered already/); assert.equal(seen.gh.filter((y) => y.p === '/pulls').length, 1);
});
test('Patch opens it alone when allowed, but not after reading what a stranger wrote, and other changes still ask', async () => {
  await on(); let j = await work([use('github.read', { repo: 'me/site', path: 'src/a.js' }), use('github.propose', good), end('Fixed.')]); assert.equal(j.state, 'done', JSON.stringify(j)); assert.equal(j.steps[1].yours, 'alone'); assert.equal(j.pr.number, 9); assert.equal(j.pr.risky, ''); assert.equal((await aloneSince(repo, me, 0)).length, 1);
  j = await work([use('github.issue', { repo: 'me/site', number: 7 }), use('github.propose', good), end('ok')]); assert.equal(j.state, 'asks', 'an issue is written by anybody'); j = await work([use('github.new_issue', { repo: 'me/site', title: 'T', body: 'B' }), end('ok')]); assert.equal(j.state, 'asks'); assert.equal(seen.gh.filter((x) => x.p === '/pulls').length, 1);
  ctx.repo.limited = (k) => k.startsWith('hfpr:'); assert.equal((await work([use('github.propose', good), end('ok')])).state, 'asks', 'after six in a day it asks again');
});
test('merging: only small, only after every check, and otherwise it says why not', async () => {
  const c = (files) => ({ files }); assert.equal(risky({ steps: [] }, c([{ path: 'a.js', diff: '- x\n+ y' }])), ''); for (const path of ['package.json', '.github/x.yml', 'db/migrations/1.js', 'src/login.js', 'a.sql', 'src/payment.js', 'Dockerfile', 'yarn.lock']) assert.match(risky({ steps: [] }, c([{ path, diff: '+ y' }])), /costly/, path); assert.match(risky({ steps: [] }, c([{ path: 'a.js', diff: '+ y\n'.repeat(41) }])), /larger/); assert.match(risky({ steps: [{ tool: 'web.read' }] }, c([{ path: 'a.js', diff: '+ y' }])), /other people/);
  const run = async (more, t = Date.now() + 5 * 60e3) => { const j = await work([use('github.propose', good), end('Fixed.')]); Object.assign(net, more); seen.gh.length = 0; await patchTick(ctx, me, new Date(t), ctx.tell); const r = { pr: repo.getSetting(me, 'pt:' + j.id, null).pr, merged: seen.gh.filter((x) => x.p.endsWith('/merge')) }; repo.delSetting(me, 'pt:' + j.id); Object.assign(net, { checks: [], pull: { state: 'open', head: { sha: 's9' }, mergeable: true, mergeable_state: 'clean' } }); return r; }; const ok = [{ status: 'completed', conclusion: 'success' }];
  await on(); assert.equal((await run({ checks: ok })).merged.length, 0, 'its own switch is off'); await route('PUT', '/api/hands', { merge: true });
  let r = await run({ checks: ok }); assert.equal(r.merged.length, 1, JSON.stringify([r, ctx.lines])); assert.deepEqual(r.merged[0].b, { sha: 's9', merge_method: 'squash' }); assert.equal(r.pr.over, 'merged'); assert.match(seen.told.at(-1).body, /Revert/);
  for (const [more, over, why] of [[{ checks: [...ok, { status: 'in_progress' }] }, undefined], [{ checks: [...ok, { status: 'completed', conclusion: 'failure' }] }, 'yours', /check failed/], [{ checks: ok, pull: { state: 'open', head: { sha: 'other' }, mergeable: true, mergeable_state: 'clean' } }, 'yours', /Someone added/], [{ checks: ok, pull: { state: 'open', head: { sha: 's9' }, mergeable: false, mergeable_state: 'dirty' } }, 'yours', /clashes/], [{ checks: ok, pull: { state: 'open', head: { sha: 's9' }, mergeable: true, mergeable_state: 'unstable' } }, undefined], [{ checks: [] }, undefined], [{ checks: [], t: Date.now() + H }, 'yours', /no checks/]]) { const { t, ...m } = more; r = await run(m, t); assert.equal(r.merged.length, 0, JSON.stringify(more)); assert.equal(r.pr.over, over, JSON.stringify([more, r.pr])); if (why) assert.match(r.pr.why, why); }
});
test('a failed build on the main branch becomes a job by itself, once, and not when it is fixed or came from elsewhere', async () => {
  const run = (o) => ({ id: 5, workflow_id: 1, name: 'Build', event: 'push', conclusion: 'failure', created_at: new Date().toISOString(), ...o }); const jobs = async () => repo.settingsLike(me, 'pt:').map((x) => x.value).filter((x) => x.own); let t = Date.now(); const go = async (runs) => { net.runs = runs; t += 61 * 60e3; return watchBuilds(ctx, me, new Date(t)); };
  net.runs = [run()]; assert.equal(await watchBuilds(ctx, me, new Date(t)), 0, 'off'); await on(); assert.equal(await go([run({ conclusion: 'success' }), run()]), 0, 'fixed already'); assert.equal(await go([run({ event: 'pull_request' })]), 0); assert.equal(await go([run({ created_at: new Date(t - 72 * H).toISOString() })]), 0); assert.equal(await go([run()]), 1); assert.equal((await jobs()).length, 1); assert.match((await jobs())[0].ask, /"Build" in me\/site/); assert.equal(await go([run({ id: 6 })]), 0, 'the same one, not again today'); assert.equal((await jobs()).length, 1);
});
test('the notification carries a working button, and none when nothing can sign it', async () => {
  let sent; const c = { ...ctx, telegram: null, cfg: { ...ctx.cfg, pushFetch: async (u, init) => { sent = init.body.length; return new Response('', { status: 201 }); } } }; const k = crypto.createECDH('prime256v1'); k.generateKeys(); repo.setSetting(me, 'push_subs', [{ endpoint: 'https://fcm.googleapis.com/fcm/send/1', keys: { p256dh: k.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') } }]);
  const act = [{ label: 'Stop it', kind: 'hf', id: 'abcdef12', act: 'stop' }]; assert.equal(await notify(c, me, { title: 'T', body: 'B', act }), 1); const big = sent; assert.ok(big < 4096); await notify({ ...c, sign: undefined }, me, { title: 'T', body: 'B', act }); assert.ok(sent < big);
});
