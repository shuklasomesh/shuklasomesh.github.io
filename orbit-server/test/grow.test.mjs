// The goal, the post of the day, the people, and a chat page that listens. Stand-ins for the AI and every website.
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
import { fakeD1 } from './shim/d1.mjs'; import { pace, bornOf, cleanSettings, doors, themeOf, growTick } from '../grow.mjs';

test('the pace is counted, never guessed', () => {
  const s = { goal: 10000, by: '2027-06-25' }; assert.equal(pace([], s, '2026-12-25'), null);
  const one = pace([{ place: 'linkedin', n: 1485, day: '2026-12-25' }], s, '2026-12-25'); assert.equal(one.left, 8515); assert.equal(one.need, 328); assert.equal(one.had, null, 'one count is no pace');
  const two = pace([{ place: 'linkedin', n: 1485, day: '2026-12-25' }, { place: 'x', n: 9, day: '2027-01-01' }, { place: 'linkedin', n: 1625, day: '2027-01-08' }], s, '2027-01-20'); assert.equal(two.had, 70); assert.equal(two.stale, true);
  assert.equal(pace([{ place: 'linkedin', n: 12000, day: '2027-01-08' }], s, '2027-01-08').need, 0);
});
test('the age of a post is read from its address', () => {
  assert.equal(new Date(bornOf('https://www.linkedin.com/posts/a_b-activity-7480758084487917568-_S-G')).toISOString().slice(0, 10), '2026-07-08'); assert.equal(new Date(bornOf('https://x.com/jack/status/1212092628029698048')).getUTCFullYear(), 2019); assert.equal(bornOf('https://www.reddit.com/r/forhire/comments/abc/x/'), 0);
});
test('settings are kept in bounds, every search is a real address, every day has its own theme', () => {
  const s = cleanSettings({ goal: -4, by: 'soon', looking: [], on: 'yes' }); assert.equal(s.goal, 100); assert.equal(s.by, ''); assert.equal(s.looking.length, 5); assert.equal(s.on, false);
  for (const d of doors(['a "b" & c'])) assert.ok(new URL(d.url).protocol === 'https:' && !/["& ]c/.test(d.url.split('?')[1]?.split('&')[0] || ''), d.url); assert.equal(new Set(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map((d) => themeOf(d).name)).size, 7);
});

const here = path.dirname(fileURLToPath(import.meta.url)), realFetch = globalThis.fetch, O = 'https://orbit.test'; const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
let dir, db, env, worker, owner, other, uid; const net = { down: false, talk: {}, heard: 'What time do you open?' }, seen = { ai: [], posted: [], push: [], pass: [] };
const idOf = (days) => String((BigInt(Date.now() - days * 864e5) << 22n) + 5n); const NEW = `https://www.linkedin.com/posts/asha_x-activity-${idOf(2)}-abcd`, OLD = `https://www.linkedin.com/posts/old_x-activity-${idOf(90)}-abcd`;
const call = async (M, p, body, token = owner) => { const w = []; const r = await worker.fetch(new Request(O + p, { method: M, headers: { 'cf-connecting-ip': '1.1.1.1', 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) }), env, { waitUntil: (x) => w.push(x), passThroughOnException() {} }); await Promise.allSettled(w); const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = t; } return { status: r.status, body: b }; };
const person = (index, name, more = {}) => ({ index, name, role: 'Founder, ' + name, kind: 'hiring', says: 'Looks for an agent builder.', why: 'Hires directly', fit: 90, comment: 'You said the agent must hand over bugs — how do you test that?', note: 'I build agents. Your post about handing over bugs is why I write.', ...more });
before(async () => {
  globalThis.fetch = async (input, init = {}) => {
    const u = input instanceof Request ? input.url : String(input); if (u.includes('/models?')) return J({ models: [{ name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] }] });
    if (u.endsWith('/auth_tokens')) { if (net.nopass) return J({ error: { message: 'busy' } }, 429); seen.pass.push(JSON.parse(init.body)); return J({ name: 'auth_tokens/p1' }); }
    if (u.includes(':generateContent')) {
      if (net.down) return J({ error: { message: 'quota', code: 429 } }, 429); const b = JSON.parse(init.body), sys = b.systemInstruction?.parts?.[0]?.text || '', parts = b.contents.at(-1).parts, q = parts.map((x) => x.text || '').join(''); seen.ai.push({ sys, q }); const say = (o) => J({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] }, finishReason: 'STOP' }] });
      if (/You run the working day/.test(sys)) return say({ do: [], say: 'Your post is ready.', ...net.chief });
      if (parts.some((x) => x.inline_data)) return say({ text: net.heard, language: 'en' });
      if (b.tools?.some((t) => t.google_search)) return J({ candidates: [{ groundingMetadata: { groundingChunks: [NEW, OLD, 'https://news.example/a'].map((uri) => ({ web: { uri } })) }, content: { parts: [{ text: JSON.stringify([{ url: NEW, by: 'Asha', text: 'Looking for someone to build our agents' }, { url: OLD, by: 'Old', text: 'Hiring' }, { url: 'https://news.example/a', by: 'N', text: 'News' }, { url: 'https://www.linkedin.com/posts/made-up', by: 'M', text: 'x' }]) }] } }] });
      if (/write today's post/.test(sys)) return say({ idea: 'Why my agent has a stop button', linkedin: 'My agent has a stop button — and I test it.\n\nHere is how.\n\n#old #tags', page: 'We test the stop button.', details: 'One: press it.', tags: ['AI agents', 'Testing'], x: 'x'.repeat(400), reddit_place: 'https://evil', reddit_title: 'How do you stop yours?', reddit: 'I test the stop button.', ask: 'When did it last go wrong?' });
      if (/article for Medium/.test(sys)) return say({ title: 'Stop buttons', body: '## One\n\nText' }); if (/choose people worth talking to/.test(sys)) return say({ people: [person(0, 'Asha Rao'), person(1, 'Low Fit', { fit: 10 }), person(9, 'Nobody There')] });
      if (/You are Chief/.test(sys)) return say({ do: 'talk', words: '', say: 'Your post is ready.', ...net.talk }); if (/You answer|helper of|chat/i.test(sys)) return say({ answer: 'We open at nine.', known: true, details: [] }); return say({});
    }
    if (u.startsWith('https://api.linkedin.com/')) { seen.posted.push(JSON.parse(init.body)); return new Response('{}', { status: 201, headers: { 'x-restli-id': 'urn:li:share:7' } }); }
    if (/linkedin\.com|news\.example/.test(u)) return new Response('ok'); if (/dns/i.test(u)) return J({ Status: 0, Answer: [{ type: 1, data: '93.184.216.34' }] }); return J({}, 404);
  };
  ({ default: worker } = await import('../worker.mjs')); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-grow-')); db = fakeD1(path.join(dir, 'd1.sqlite'), path.join(here, '..', 'migrations'));
  env = { DB: db, ORBIT_SECRET: 'test-secret-0123456789abcdef', ORBIT_SIGNUP: 'open', ORBIT_ORIGINS: 'https://aicoworkerr.si', ORBIT_JOB_BOARDS: 'off', GEMINI_API_KEY: 'g', ENRICH: { create: async () => ({ id: 'wf' }) } };
  const up = async (email) => (await call('POST', '/api/signup', { email, password: 'long-enough-pass-1' }, null)).body.token; owner = await up('owner@example.com'); other = await up('friend@example.com');
  uid = (await db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').first()).id;
});
after(() => { globalThis.fetch = realFetch; db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('it belongs to the owner', async () => { assert.equal((await call('GET', '/api/grow', undefined, other)).status, 403); assert.equal((await call('POST', '/api/grow/talk', { text: 'hi' }, other)).status, 403); assert.equal((await call('GET', '/api/grow', undefined, null)).status, 401); });
let g;
test('a goal, then one post for every place: short enough, no dashes, a real place, and what they told it is remembered', async () => {
  g = (await call('PUT', '/api/grow', { on: true, now: '1485', goal: 10000, by: '2027-06-25', about: 'Engineer' })).body; assert.equal(g.pace.now, 1485); assert.equal(g.settings.on, true); assert.ok(g.doors.some((d) => /linkedin\.com\/search\/results\/content/.test(d.url)));
  g = (await call('POST', '/api/grow/post', { told: 'The stop button failed on Monday' })).body; const p = g.posts[0]; assert.equal(p.day, g.today); assert.doesNotMatch(p.linkedin, /—/); assert.match(p.linkedin, /Here is how\.\n\n#AIagents #Testing [^\n]*#aicoworkerr$/); assert.doesNotMatch(p.linkedin, /#old/); assert.match(p.page, /^We test/); assert.match(p.page, /#aicoworkerr$/); assert.equal(p.details, 'One: press it.'); assert.ok([...p.x].length <= 280); assert.equal(p.reddit_place, 'r/SaaS'); assert.match(g.settings.facts, /The stop button failed on Monday/); assert.match(seen.ai.at(-1).sys, /Never invent a client/); assert.match(seen.ai.at(-1).q, /stop button failed/);
  g = (await call('POST', `/api/grow/post/${g.today}/medium`, {})).body; assert.equal(g.posts[0].medium.title, 'Stop buttons');
});
test('without a LinkedIn sign-in nothing is posted; with one it goes out once; Reddit is always by hand', async () => {
  const at = '/api/grow/post/' + g.today; assert.equal((await call('POST', at, { place: 'linkedin', send: true })).status, 409); assert.equal((await call('GET', '/api/grow')).body.posts[0].used.linkedin, undefined, 'a post that did not go out is not marked');
  assert.equal((await call('POST', at, { place: 'reddit', send: true })).status, 409); assert.equal((await call('POST', at, { place: 'orkut' })).status, 400); assert.equal(seen.posted.length, 0);
  let r = await call('POST', at, { place: 'reddit', text: 'My own words' }); assert.ok(r.body.posts[0].used.reddit); assert.equal(r.body.posts[0].reddit, 'My own words'); r = await call('POST', at, { place: 'reddit', undo: true }); assert.equal(r.body.posts[0].used.reddit, undefined);
});
test('people: only addresses the search returned, nothing old, nobody twice, and the kept ones teach the next search', async () => {
  let r = await call('POST', '/api/grow/people', {}); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.people.map((x) => x.name), ['Asha Rao']); assert.equal(r.body.last.old, 1); const a = r.body.people[0]; assert.equal(a.url, NEW); assert.ok(a.note.length <= 195); assert.doesNotMatch(a.comment, /—/); assert.ok(Date.now() - a.born < 3 * 864e5);
  assert.equal((await call('POST', '/api/grow/people', {})).body.people.length, 1); r = await call('POST', '/api/grow/p/' + a.id, { act: 'commented' }); assert.equal(r.body.did.commented, 1); assert.equal(r.body.people[0].state, 'saved'); assert.equal((await call('POST', '/api/grow/p/' + a.id, { act: 'follow' })).status, 400);
  assert.equal((await call('POST', '/api/grow/paste', { text: 'short' })).status, 400); r = await call('POST', '/api/grow/paste', { text: 'Feed post\nBina Shah • 2nd\nFounder\nWe need a forward deployed engineer who ships agents. DM me.' }); assert.match(seen.ai.at(-1).sys, /People they kept before[\s\S]*Asha Rao/); assert.ok(r.body.made >= 1); assert.equal(r.body.people.find((x) => !x.url).place, 'linkedin');
});
test('spoken words become the right thing, and it says when the AI is away', async () => {
  let r = await call('POST', '/api/grow/talk', { text: 'What is on today?', before: [] }); assert.equal(r.body.say, 'Your post is ready.'); assert.match(seen.ai.at(-1).sys, /one to three short sentences to be read aloud/); assert.match(seen.ai.at(-1).q, /HOW THINGS STAND/);
  r = await call('GET', '/api/grow/talk'); assert.deepEqual(r.body.said.map((x) => x.t), ['What is on today?', 'Your post is ready.']); await call('POST', '/api/grow/talk', { text: 'Write it out for me', spoken: false }); assert.doesNotMatch(seen.ai.at(-1).sys, /read aloud/); assert.match(seen.ai.at(-1).q, /Chief: Your post is ready/); await call('DELETE', '/api/grow/talk'); assert.deepEqual((await call('GET', '/api/grow/talk')).body.said, []);
  net.chief = { do: [{ what: 'work', who: '', text: 'Find ten coaching centres in Indore' }], say: 'I have started it.' }; r = await call('POST', '/api/grow/talk', { text: 'find ten coaching centres' }); assert.match(r.body.go, /^run_[0-9a-f]{12}$/); net.chief = { do: [{ what: 'save', who: '', text: 'Call Ravi tomorrow' }], say: 'Kept.' }; r = await call('POST', '/api/grow/talk', { text: 'call Ravi tomorrow' }); net.chief = {}; assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok((await call('GET', '/api/items')).body.some((i) => /Ravi/.test(i.title + i.text)));
  net.down = true; r = await call('POST', '/api/grow/talk', { text: 'hello there' }); assert.ok(r.status >= 400 && r.body.error); net.down = false; await db.prepare("DELETE FROM hits WHERE key LIKE 'aiout:%'").run();
});
test('the open line: a pass for one talk, never the key; what is asked for is started', async () => {
  assert.equal((await call('POST', '/api/grow/line', {}, other)).status, 403); let r = await call('POST', '/api/grow/line', { hindi: true }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.pass, 'auth_tokens/p1');
  const b = seen.pass.at(-1); assert.equal(b.uses, 1); assert.deepEqual(b.bidiGenerateContentSetup, r.body.setup); assert.match(r.body.setup.systemInstruction.parts[0].text, /what=chief[\s\S]*Today is/); assert.doesNotMatch(JSON.stringify(r.body), /goog-api-key|"g"/);
  assert.equal((await call('POST', '/api/grow/do', { what: 'chief', words: 'How is it going?' })).body.say, 'Your post is ready.'); assert.match((await call('POST', '/api/grow/do', { what: 'job', words: 'Find ten clinics' })).body.go, /^run_/); assert.equal((await call('POST', '/api/grow/do', { what: 'send', words: 'Mail everybody' })).body.go, ''); net.nopass = true; assert.equal((await call('POST', '/api/grow/line', {})).status, 502); net.nopass = false;
});
test('the clock: off means off; on means one post and one search a day', async () => {
  const mem = new Map([['grow', { on: false }]]); const repo = { getSetting: async (_, k, d) => (mem.has(k) ? mem.get(k) : d), setSetting: async (_, k, v) => void mem.set(k, v) }; const now = new Date(); assert.equal(await growTick({ repo, cfg: { geminiKey: 'g' } }, uid, { now, day: '2026-12-25', hm: '08:00' }, () => {}), ''); assert.equal(mem.size, 1);
});
test('a search that failed in the morning says why, and is tried exactly once more in the afternoon', async () => {
  const mem = new Map([['grow', { on: true }], ['grow_state', { post: 'd1' }]]); const repo = { getSetting: async (_, k, d) => (mem.has(k) ? mem.get(k) : d), setSetting: async (_, k, v) => void mem.set(k, v), settingsLike: async () => [], firstUserId: async () => uid };
  const day = 'd1', at = (hm) => growTick({ repo, cfg: { geminiKey: 'g' }, profileFor: async () => 'Engineer' }, uid, { now: new Date(), day, hm }, async () => {}).then((x) => x, (e) => 'error ' + e.status); net.down = true;
  try { assert.equal(await at('08:05'), 'error 502'); assert.equal(mem.get('grow_last').read, 0); assert.ok(mem.get('grow_last').errors[0]); mem.delete('grow_last'); assert.equal(await at('09:00'), ''); assert.equal(mem.has('grow_last'), false); assert.equal(await at('14:50'), 'error 502'); assert.ok(mem.has('grow_last')); mem.delete('grow_last'); assert.equal(await at('15:30'), ''); assert.equal(mem.has('grow_last'), false); } finally { net.down = false; }
});
test('the chat page on a website listens: text first, then the same answer as typed', async () => {
  const b = (await call('POST', '/api/bots', { name: 'Desk', job: 'answers', about: 'Baker Lane in Indore', facts: 'We open at nine.' })).body; const bot = b.bot || b; const link = (await call('POST', `/api/bots/${bot.id}/connect`, { place: 'web' })).body.link; const pub = link.split('/b/')[1], at = '/api/relay/web/' + pub, chat = 'v'.repeat(32), audio = Buffer.from('sound').toString('base64');
  for (const f of [`/b/${pub}.js`, `/b/${pub}/run.js`]) new vm.Script((await call('GET', f, undefined, null)).body); assert.match((await call('GET', `/b/${pub}.js`, undefined, null)).body, /i\.allow = ['"]microphone/); assert.match((await call('GET', '/b/' + pub, undefined, null)).body, /id="v" type="button"/);
  const r = await call('POST', at, { chat, audio, mime: 'audio/webm' }, null); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.heard, net.heard); assert.ok(r.body.text); assert.equal((await call('POST', at, { chat, audio, mime: 'text/html' }, null)).status, 400); assert.equal((await call('POST', at, { chat, audio: '<x>', mime: 'audio/webm' }, null)).status, 400);
  net.heard = ' '; assert.match((await call('POST', at, { chat, audio, mime: 'audio/webm' }, null)).body.text, /did not catch/); net.down = true; assert.equal((await call('POST', at, { chat, audio, mime: 'audio/webm' }, null)).status, 503); net.down = false;
});
