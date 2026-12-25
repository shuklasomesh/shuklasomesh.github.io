// An idea is written down and the coworkers pass it on. Stand-ins for the AI and every website.
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { fakeD1 } from './shim/d1.mjs'; import { readChannel, openCreators } from '../creators.mjs'; import { readNumbers, countable } from '../numbers.mjs'; import { rules, nextUp, summary } from '../idea.mjs';

/* ---------------- a channel page ---------------- */
const video = (id, title, views, ago) => `{"lockupViewModel":{"metadata":{"lockupMetadataViewModel":{"title":{"content":"${title}"},"x":[{"accessibilityLabel":"${views} views"},{"accessibilityLabel":"${ago} ago"}]}},"contentId":"${id}"}}`;
const channel = (name, { subs = '41K', about = '', videos, link = '' }) => `<html>{"pageHeaderViewModel":{"x":{"accessibilityLabel":"${subs} subscribers, 90 videos"}},"l":"${link}"}[${videos.join(',')}]"channelMetadataRenderer":{"title":"${name}","description":"${about}"},"externalId":"UCabcdefghijklmnopqrstuv"</html>`;
const five = (t, v = '12K', ago = '5 days') => ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc', 'ddddddddddd', 'eeeeeeeeeee'].map((id, i) => video(id, `${t} ${i + 1}`, v, ago));
test('a channel page gives real numbers, an Instagram name and an address', () => {
  const c = readChannel(channel('Career Didi', { subs: '1.2 lakh', about: 'Work with me: hi@didi.example \\n Say \\"hi\\"', link: 'instagram.com/career.didi', videos: [video('aaaaaaaaaaa', 'My \\"first\\" job', '24 thousand', '17 hours'), video('bbbbbbbbbbb', 'Two', '6.2K', '2 days'), video('ccccccccccc', 'Three', '12 lakh', '3 weeks')] }));
  assert.equal(c.name, 'Career Didi'); assert.equal(c.followers, 120000); assert.deepEqual(c.posts.map((p) => p.views), [24000, 6200, 1200000]); assert.equal(c.posts[0].title, 'My "first" job'); assert.equal(c.instagram, 'career.didi'); assert.equal(c.email, 'hi@didi.example');
  assert.equal(readChannel('<html>nothing</html>').posts.length, 0); assert.equal(readChannel('x instagram.com/reel/abc').instagram, '');
});
const YT = { '@careerdidi': channel('Career Didi', { about: 'Mail hi@didi.example', link: 'instagram.com/career.didi', videos: five('Internship tips') }), '@bigboss': channel('Big Boss', { subs: '9M', videos: five('Resume review', '2M') }), '@cooking': channel('Cooking', { videos: five('Dal recipe') }), '@asleep': channel('Asleep', { videos: five('Old', '9K', '2 years') }) };
const yt = (u) => { const h = decodeURIComponent(u).match(/youtube\.com\/(@[\w.-]+)/)?.[1]?.toLowerCase(); return h && YT[h] ? new Response(YT[h]) : new Response('no', { status: 404 }); };
test('a name nobody has, and a channel that fell asleep, are not shown', async () => {
  const r = await openCreators({ cfg: { fetchImpl: async (u) => yt(String(u)) }, repo: { getSetting: async () => null } }, 1, ['@careerdidi', '@madeup', '@asleep'].map((name) => ({ platform: 'youtube', name, why: '' }))); assert.deepEqual(r.map((x) => x.name), ['Career Didi']); assert.equal(r[0].views, 12000);
});
test('LinkedIn shows likes and comments, never views; a sign-in wall is said', async () => {
  const cfg = { fetchImpl: async (u) => (/posts\/wall/.test(u) ? new Response('', { status: 302, headers: { location: 'https://www.linkedin.com/authwall?x' } }) : new Response('<meta property="og:title" content="We ship today | Asha Rao | 9 comments"><a data-num-reactions="1,280" data-num-comments="69">')) };
  const x = await readNumbers(cfg, 'https://lnkd.in/p/abc'); assert.equal(x.views, null); assert.equal(x.likes, 1280); assert.equal(x.comments, 69); assert.equal(x.author, 'Asha Rao'); await assert.rejects(readNumbers(cfg, 'https://www.linkedin.com/posts/wall-1'), /sign-in/);
  assert.equal(countable('https://lnkd.in/p/abc'), true); assert.equal(countable('https://www.linkedin.com/jobs/view/1'), false); assert.equal(countable('https://a.example'), false); assert.equal(countable('nonsense'), false);
});
test('plain words win over what the model made of them', () => {
  assert.equal(rules('I want to find creators for my website', { genre: 'cakes', creators: false }).creators, true); assert.equal(rules('find influencers', { genre: '' }).creators, false, 'without a topic there is nothing to search'); assert.equal(rules('mujhe job chahiye', { job: true, make: true }).make, false); assert.match(rules('hm', {}).piece, /plan/);
});

/* ---------------- the whole line, on the live server ---------------- */
const here = path.dirname(fileURLToPath(import.meta.url)), realFetch = globalThis.fetch, O = 'https://orbit.test'; const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
let dir, db, env, worker, owner, other; const net = { down: false, plan: {}, likes: 10 }, seen = { ai: [], out: [] };
const PLAN = { title: 'Resume maker for students', name: 'Resumely', what: 'A free tool that turns answers into a resume.', who: 'college students in India', make: true, people: true, creators: true, genre: 'internships for students', place: 'India', job: false, roles: [], piece: 'a launch post for LinkedIn', searches: ['resume help', 'first internship'], language: 'Hinglish' };
const HTML = '<!doctype html><html><head><title>R</title></head><body><button>Go</button></body></html>';
const call = async (M, p, body, token = owner) => { const w = []; const r = await worker.fetch(new Request(O + p, { method: M, headers: { 'cf-connecting-ip': '1.1.1.1', 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) }), env, { waitUntil: (x) => w.push(x), passThroughOnException() {} }); await Promise.allSettled(w); const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = t; } return { status: r.status, body: b }; };
const through = async (id, token, n = 14) => { let s; for (let i = 0; i < n; i++) s = (await call('POST', `/api/ideas/${id}/step`, {}, token)).body.idea; return s; };
before(async () => {
  globalThis.fetch = async (input, init = {}) => {
    const u = input instanceof Request ? input.url : String(input);
    if (u.includes('/models?')) return J({ models: [{ name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] }] });
    if (u.includes(':generateContent')) {
      if (net.down) return J({ error: { message: 'quota', code: 429 } }, 429); const b = JSON.parse(init.body), sys = b.systemInstruction?.parts?.[0]?.text || '', q = b.contents.at(-1).parts.map((x) => x.text).join(''); seen.ai.push({ sys, q }); const say = (o) => J({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] }, finishReason: 'STOP' }] });
      if (b.tools?.some((t) => t.google_search)) return /creators/.test(q) ? J({ candidates: [{ groundingMetadata: { groundingChunks: [{ web: { uri: 'https://www.instagram.com/campus.riya/' } }] }, content: { parts: [{ text: '[{"url":"https://www.instagram.com/campus.riya/","why":"Campus life"},{"url":"https://www.instagram.com/invented/","why":"no"}]' }] } }] }) : J({ candidates: [{ groundingMetadata: { groundingChunks: [{ web: { uri: 'https://forum.example/t/1' } }] }, content: { parts: [{ text: '[{"url":"https://forum.example/t/1","title":"How do I write a first resume?","text":"I have no work to show.","where":"A forum"}]' }] } }] });
      if (/writes down an idea/.test(sys)) return say({ ...PLAN, ...net.plan }); if (/You are Builder/.test(sys)) return say({ name: 'Resumely', html: HTML, works: ['Makes a resume'], pretend: ['Saving'], next: ['Show it'] }); if (/right now, the problem/.test(sys)) return say({ fits: [{ index: 0, why: 'Has no resume yet.' }] });
      if (/You know YouTube creators/.test(sys)) return say({ names: ['@careerdidi', 'https://www.youtube.com/@bigboss', '@cooking', '@madeup', '@asleep', 'two words'].map((handle) => ({ handle, why: 'x' })) });
      if (/Someone wants creators/.test(sys)) return say({ fits: JSON.parse(q).filter((r) => r.name !== 'Cooking').map((r) => ({ index: r.index, why: `Viewers of ${r.name} look for work.` })) });
      if (/^You write for/.test(sys)) { const c = JSON.parse(q); return say({ messages: [...c.people, ...c.creators].map((x) => ({ id: x.id, text: `Hi [your name] — about "${x.name || x.wrote}": see [link] or https://evil.example/x now` })), piece: /piece: leave/.test(sys) ? { title: '', text: '' } : { title: 'Launch post', text: 'Done — read [link]' } }); }
      return say({});
    }
    if (/youtube\.com/.test(u)) return yt(u); if (/hn\.algolia/.test(u)) return J({ hits: [] }); if (/instagram\.com|forum\.example/.test(u)) return new Response('ok'); if (/lnkd\.in/.test(u)) return new Response(`<meta property="og:title" content="We ship | Me"><a data-num-reactions="${net.likes}" data-num-comments="2">`);
    if (/mine\.com/.test(u)) return new Response('<html><head><title>Mine</title></head><body><h1>Resumes</h1></body></html>', { headers: { 'content-type': 'text/html' } }); if (/dns/i.test(u)) return J({ Status: 0, Answer: [{ type: 1, data: '93.184.216.34' }] }); seen.out.push(u); return J({}, 404);
  };
  ({ default: worker } = await import('../worker.mjs')); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-idea-')); db = fakeD1(path.join(dir, 'd1.sqlite'), path.join(here, '..', 'migrations'));
  env = { DB: db, ORBIT_SECRET: 'test-secret-0123456789abcdef', ORBIT_SIGNUP: 'open', ORBIT_ORIGINS: 'https://aicoworkerr.si', ORBIT_JOB_BOARDS: 'off', GEMINI_API_KEY: 'g', ENRICH: { create: async () => ({ id: 'wf' }) } };
  const up = async (email) => (await call('POST', '/api/signup', { email, password: 'long-enough-pass-1' }, null)).body.token; owner = await up('owner@example.com'); other = await up('friend@example.com');
});
after(() => { globalThis.fetch = realFetch; db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

let id;
test('anyone writes an idea, and four coworkers hand it on without a question', async () => {
  const r = await call('POST', '/api/ideas', { text: 'students ke liye free resume banane wala app, users chahiye' }, other); assert.equal(r.status, 200, JSON.stringify(r.body)); id = r.body.idea.id; assert.equal(r.body.idea.now, 'read'); const s = await through(id, other);
  assert.deepEqual(Object.fromEntries(Object.entries(s.team).map(([k, v]) => [k, v.state])), { read: 'done', make: 'done', people: 'done', creators: 'done', words: 'done' }, JSON.stringify(s.team));
  assert.match(s.build.path, /^\/v\//); assert.deepEqual(s.people.map((x) => x.url), ['https://forum.example/t/1']); assert.deepEqual(s.creators.map((x) => x.name).sort(), ['Big Boss', 'Career Didi', 'campus.riya'], 'made-up, sleeping and wrong channels are gone'); const c = s.creators.find((x) => x.name === 'Career Didi'); assert.equal(c.instagram, 'career.didi'); assert.equal(c.email, 'hi@didi.example'); assert.equal(c.views, 12000); assert.equal(c.followers, 41000); assert.equal(s.creators.at(-1).name, 'campus.riya', 'without numbers comes last');
  for (const x of [...s.people, ...s.creators]) { assert.ok(!/evil\.example|your name|—/.test(x.say), x.say); assert.equal(x.say.split('[link]').length, 2, x.say); } assert.equal(s.pieces[0].text, 'Done, read [link]'); assert.equal(s.look, undefined); assert.match(summary(s), /3 creators/); assert.deepEqual(seen.out, []);
  const n = seen.ai.length; await through(id, other, 3); assert.equal(seen.ai.length, n, 'finished means finished');
  const log = JSON.stringify((await call('GET', '/api/activity', undefined, other)).body); assert.match(log, /Found 3 creators/);
});
test('people who open the first version are counted, robots and the maker are not', async () => {
  const s = (await call('GET', '/api/ideas', undefined, other)).body.ideas[0]; const see = (ua, q = '') => worker.fetch(new Request(O + s.build.path + q, { headers: { 'user-agent': ua } }), env, { waitUntil() {}, passThroughOnException() {} }); assert.equal((await see('Mozilla/5.0 Chrome')).status, 200); await see('Mozilla/5.0 Safari'); await see('WhatsApp/2'); await see('Mozilla/5.0', '?me=1'); assert.equal((await call('GET', '/api/ideas', undefined, other)).body.ideas[0].build.seen, 2);
});
test('nobody else sees it or touches it; marks stay', async () => {
  assert.equal((await call('GET', '/api/ideas')).body.ideas.length, 0); assert.equal((await call('POST', `/api/ideas/${id}/step`, {})).status, 404); assert.equal((await call('DELETE', `/api/ideas/${id}`)).status, 404); assert.equal((await call('GET', '/api/ideas', undefined, null)).status, 401);
  let s = (await call('GET', '/api/ideas', undefined, other)).body.ideas[0]; s = (await call('POST', `/api/ideas/${id}/mark`, { row: s.creators[0].id, mark: 'sent' }, other)).body.idea; assert.equal(s.creators[0].mark, 'sent'); assert.equal((await call('POST', `/api/ideas/${id}/mark`, { row: s.creators[0].id, mark: 'paid' }, other)).status, 400); assert.equal((await call('POST', `/api/ideas/${id}/mark`, { row: 'x', mark: 'sent' }, other)).status, 404);
});
test('a posted link is counted at once and then daily; next week is written from what worked', async () => {
  let r = await call('POST', `/api/ideas/${id}/link`, { url: 'lnkd.in/p/abc' }, other); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.idea.links[0].stats.likes, 10); assert.equal((await call('POST', `/api/ideas/${id}/link`, { url: 'https://lnkd.in/p/abc' }, other)).status, 409); assert.equal((await call('POST', `/api/ideas/${id}/link`, { url: 'https://a.example' }, other)).status, 400);
  const { ideaTick } = await import('../idea.mjs'); const { makeD1Repo } = await import('../d1.mjs'); const repo = makeD1Repo(db); const uid = (await repo.userIds())[1]; const ctx = { cfg: { geminiKey: 'g', fetchImpl: globalThis.fetch }, repo, profileFor: async () => 'a maker', log() {} }; net.likes = 55;
  const at = (d) => new Date(Date.now() + d * 864e5); assert.equal(await ideaTick(ctx, uid, new Date()), '', 'nothing to do today'); assert.equal(await ideaTick(ctx, uid, at(1)), 'idea:count'); assert.equal((await call('GET', '/api/ideas', undefined, other)).body.ideas[0].links[0].stats.likes, 55);
  const w = at(8); assert.equal(await ideaTick(ctx, uid, w), 'idea:count'); assert.equal(await ideaTick(ctx, uid, w), 'idea:round'); for (let i = 0; i < 8; i++) await ideaTick(ctx, uid, w); const s = (await call('GET', '/api/ideas', undefined, other)).body.ideas[0]; assert.equal(s.round, 2); assert.equal(s.pieces.length, 2); assert.equal(s.creators.length, 3, 'the same people are not found twice'); const ask = seen.ai.filter((x) => /^You write for/.test(x.sys)).at(-1); assert.match(ask.sys, /looked at most/); assert.match(ask.q, /"likes":55/);
  for (const d of [15, 22, 29, 36, 43]) for (let i = 0; i < 9; i++) await ideaTick(ctx, uid, at(d)); const z = (await call('GET', '/api/ideas', undefined, other)).body.ideas[0]; assert.equal(z.on, false); assert.equal(z.paused, true, 'it does not go on for ever when nobody looks');
});
test('only what was asked is done: a list of creators for a website that exists', async () => {
  net.plan = { make: true, people: false, creators: false, genre: 'resume tips' }; const { body } = await call('POST', '/api/ideas', { text: 'I want to find creators for my website mine.com' }); const s = await through(body.idea.id, owner); assert.equal(s.url, 'https://mine.com/'); assert.equal(s.team.make, undefined, 'it exists already'); assert.equal(s.team.people, undefined); assert.equal(s.team.site.state, 'done'); assert.equal(s.creators.length, 3); assert.equal((await call('GET', '/api/sites')).body.sites[0].on, false, 'nobody starts on the website by itself'); net.plan = {};
});
test('someone who looks for a job gets Orbit, and is told when the resume is missing', async () => {
  net.plan = { make: false, people: false, creators: false, genre: '', job: true, roles: ['Backend developer'], piece: 'a short message to a recruiter' }; const { body } = await call('POST', '/api/ideas', { text: 'mujhe backend ki job chahiye' }, other); const s = await through(body.idea.id, other, 5); assert.equal(s.team.job.state, 'yours'); assert.match(s.team.job.note, /resume/); assert.equal(s.team.words.state, 'done'); net.plan = {};
});
test('no AI for a while: it waits and tries again, and never says nobody was found', async () => {
  net.down = true; const { body } = await call('POST', '/api/ideas', { text: 'ek naya idea, ghar ke khane ka app' }, other); let s = await through(body.idea.id, other, 2); assert.equal(s.team.read.state, 'waiting'); assert.ok(s.team.read.later > Date.now()); assert.equal(s.now, ''); net.down = false; s = (await call('POST', `/api/ideas/${s.id}/start`, {}, other)).body.idea; assert.equal(s.now, 'read');
});
test('stop, start, delete, and a limit on how many run at once', async () => {
  let s = (await call('POST', `/api/ideas/${id}/stop`, {}, other)).body.idea; assert.equal(s.on, false); assert.equal(s.now, ''); assert.equal((await call('POST', '/api/ideas', { text: 'short' }, other)).status, 400);
  const st = []; for (let i = 0; i < 6; i++) st.push((await call('POST', '/api/ideas', { text: 'another idea number ' + i }, owner)).status); assert.deepEqual(st, [200, 200, 200, 200, 409, 409]); assert.equal((await call('DELETE', `/api/ideas/${id}`, undefined, other)).status, 200); assert.equal((await call('POST', `/api/ideas/${id}/step`, {}, other)).status, 404);
});
test('the text waits for the others, but not for one that keeps failing', () => {
  const s = { team: { read: { state: 'done' }, people: { state: 'waiting', later: 50, tries: 1 }, words: { state: 'waiting' } } }; assert.equal(nextUp(s, 10), undefined); s.team.people.tries = 2; assert.equal(nextUp(s, 10), 'words');
});
