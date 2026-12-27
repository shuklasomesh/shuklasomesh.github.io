// The material for the post of the day, and the autopilot that puts it out. Stand-ins for every website and the AI.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readFeed, latest, open } from '../news.mjs'; import { saveConn } from '../connect.mjs'; import { growTick, hold, themeOf, cleanSettings } from '../grow.mjs';

const J = (o, status = 200, headers = {}) => new Response(typeof o === 'string' ? o : JSON.stringify(o), { status, headers }); const now = new Date('2026-12-28T03:00:00Z'), DAY = 864e5; const iso = (d) => new Date(+now - d * DAY).toUTCString();
const rss = `<rss><channel><item><title><![CDATA[A model that &amp; reads]]></title><link>https://lab.example/new-model</link><pubDate>${iso(1)}</pubDate><description><![CDATA[<p>It reads <b>long</b> files.</p>]]></description></item><item><title>Old</title><link>https://lab.example/old</link><pubDate>${iso(40)}</pubDate></item><item><title>Bad</title><link>javascript:alert(1)</link><pubDate>${iso(1)}</pubDate></item></channel></rss>`;
const atom = `<feed><entry><title>Atom one</title><link href="https://a.example/1" rel="alternate"/><updated>2026-12-27T00:00:00Z</updated><summary>Words</summary></entry></feed>`;
const hack = (o) => ({ open_state: 'open', title: 'Voice Hack', organization_name: 'Org', url: 'https://voice.devpost.com/', submission_period_dates: 'Dec 01, 2026 - Jan 25, 2027', time_left_to_submission: '28 days left', prize_amount: '$<span data-currency-value>30,000</span>', registrations_count: 10, ...o });

test('feeds are read: both kinds, plain words, safe addresses only', () => {
  const x = readFeed(rss, 'Lab'); assert.equal(x.length, 2); assert.equal(x[0].title, 'A model that & reads'); assert.equal(x[0].sum, 'It reads long files.'); assert.equal(readFeed(atom, 'S')[0].url, 'https://a.example/1'); assert.deepEqual(readFeed('<html>no</html>', 'x'), []);
});
test('only fresh news, nothing twice, and one dead feed does not stop the rest', async () => {
  const cfg = { fetchImpl: async (u) => (u.includes('openai.com') ? J('', 500) : u.includes('hn.algolia') ? J({ hits: [{ title: 'Same', url: 'https://www.lab.example/new-model/', created_at: iso(1), points: 400 }, { title: 'No address', url: null }] }) : J(rss)) };
  const r = await latest(cfg, now); assert.equal(r.items.length, 1); assert.equal(r.items[0].points, 400); assert.match(r.errors[0], /^OpenAI/);
});
test('opportunities: open ones with time left, no invented prize, and jobs that are remote and not for bosses', async () => {
  const list = [hack({}), hack({ url: 'https://late.devpost.com/', time_left_to_submission: 'about 9 hours left' }), hack({ url: 'https://evil.example/' }), hack({ url: 'https://free.devpost.com/', prize_amount: '$<span>0</span>' })];
  const jobs = [{ title: 'Forward Deployed Engineer', company: 'Acme', location: 'India', remote: 1, url: 'https://jobs.example/1', posted_at: '2026-12-27' }, { title: 'Director of AI', company: 'Acme', remote: 1, url: 'https://jobs.example/2', posted_at: '2026-12-27' }, { title: 'AI Engineer', company: 'B', remote: 0, url: 'https://jobs.example/3', posted_at: '2026-12-27' }];
  const { items } = await open({ cfg: { fetchImpl: async () => J({ hackathons: list }) }, repo: { jobPoolSince: async () => jobs } }, now); assert.deepEqual(items.map((x) => x.url), ['https://voice.devpost.com/', 'https://free.devpost.com/', 'https://jobs.example/1']); assert.match(items[0].facts, /prizes \$30,000/); assert.doesNotMatch(items[1].facts, /prizes/);
});
test('no day of the week is about the person\'s own products, and the hour stays inside the day', () => {
  const days = [...Array(7)].map((_, i) => themeOf(`2026-12-${27 + i > 31 ? '0' + (27 + i - 31) : 27 + i}`.replace('12-0', '12-0'))); assert.equal(days.filter((x) => x.from === 'news').length + days.filter((x) => x.from === 'open').length, 5); for (const x of days) assert.doesNotMatch(x.name + x.how, /you built|your product/i);
  assert.equal(cleanSettings({ at: '03:00' }, { at: '10:00', looking: [] }).at, '10:00'); assert.equal(cleanSettings({ at: '18:30', auto: true }, { at: '10:00', looking: [] }).at, '18:30'); assert.equal(cleanSettings({ auto: 'yes' }, { looking: [] }).auto, false);
});

/* ---------- the autopilot, from the morning to LinkedIn ---------- */
function room({ fine = [true], strong = true, places = ['linkedin'], broken = false } = {}) {
  const mem = new Map([['grow', { on: true, auto: true, at: '10:00', looking: ['AI agents'], about: 'Engineer in Indore', facts: '', goal: 100 }], ['grow_state', { people: '2026-12-28' }]]); const sent = [], told = [], asked = []; let n = 0;
  const repo = { getSetting: async (_, k, d) => (mem.has(k) ? structuredClone(mem.get(k)) : d), setSetting: async (_, k, v) => void mem.set(k, structuredClone(v)), delSetting: async (_, k) => void mem.delete(k), settingsLike: async (_, p) => [...mem].filter(([k]) => k.startsWith(p)).map(([key, value]) => ({ key, value })), isOwner: async () => true, list: async () => [], hit: async () => 1, firstUserId: async () => 1 };
  const page = `<html><body><main>${'The new model reads files of up to 900 pages. It is free until March. '.repeat(20)}</main></body></html>`;
  const site = async (u) => (/lab\.example/.test(u) ? J(page, 200, { 'content-type': 'text/html' }) : /hn\.algolia/.test(u) ? J({ hits: [] }) : J(rss));
  const say = (o) => J({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] }, finishReason: 'STOP' }] });
  const ai = async (u, init) => { if (String(u).includes('/models?')) return J({ models: [{ name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] }] }); const b = JSON.parse(init.body), sys = b.systemInstruction?.parts?.[0]?.text || '', q = b.contents.at(-1).parts.map((x) => x.text || '').join(''); asked.push({ sys, q });
    if (/Choose the one item/.test(sys)) return say({ index: 0, why: 'useful' }); if (/You are the last reader/.test(sys)) return say({ fine: fine[Math.min(n++, fine.length - 1)], strong, why: 'It says 1,000 pages. The page says 900.' });
    return say({ idea: 'A model for long files', linkedin: 'Your longest file fits now.\n\nIt reads 900 pages, see https://fake.example/x today.\n\n#AI #Agents', x: 'It reads 900 pages.', reddit_place: 'r/AI_Agents', reddit_title: 'Long files', reddit: 'It reads 900 pages.', ask: 'Which file?', sources: [0, 7] }); };
  return { mem, sent, told, asked, repo, site, ai, places, broken };
}
async function run(r, hms) {
  const real = globalThis.fetch; globalThis.fetch = async (u, init) => (/generativelanguage/.test(String(u)) ? r.ai(u, init) : r.site(String(u)));
  const cfg = { geminiKey: 'g', allowPrivateFetch: true, fetchImpl: (u) => r.site(String(u)), connectFetch: async (u, init) => { r.sent.push({ u: String(u), body: init?.body }); return r.broken ? J({ message: 'no' }, 500) : J({}, 201, { 'x-restli-id': 'urn:li:share:9' }); } };
  const ctx = { repo: r.repo, cfg, profileFor: async () => 'Engineer', sign: async (x) => 'signed:' + x, log: (m) => r.told.push({ log: m }) }; const out = []; if (!r.ctx) for (const p of r.places) await saveConn(ctx, 1, p, { id: 'me', who: 'Me', exp: Date.now() + 40 * DAY, secret: { token: 't' } }); try { for (const hm of hms) out.push(await growTick(ctx, 1, { now, day: '2026-12-28', hm }, async (_, __, m) => void r.told.push(m))); } finally { globalThis.fetch = real; } r.ctx = ctx; return out;
}
test('without an account the autopilot writes the post and sends nothing', async () => {
  const r = room({ places: [] }); const out = await run(r, ['07:15', '10:00']); assert.equal(out[0], 'grow:post'); assert.equal(r.sent.length, 0); const p = r.mem.get('gp:2026-12-28'); assert.equal(p.auto, undefined);
  assert.equal(p.sources.length, 1, 'only material that was really given'); assert.doesNotMatch(p.linkedin, /fake\.example/, 'an address that is not in the material goes'); assert.match(p.linkedin, /Source: https:\/\/lab\.example\/new-model\n\n#ArtificialIntelligence #AIAgents #Founders #aicoworkerr$/); assert.match(r.asked.find((a) => /write today's post/.test(a.sys)).q, /900 pages/); assert.match(r.asked.find((a) => /write today's post/.test(a.sys)).sys, /Do not mention the writer's own products/);
});
test('with LinkedIn connected it says when it goes out, waits for the hour, and posts once', async () => {
  const r = room(); const out = await run(r, ['07:15', '09:55', '10:00', '10:05', '11:00']); assert.deepEqual(out, ['grow:post', '', 'grow:sent=1', '', '']); assert.equal(r.sent.length, 1); assert.match(r.sent[0].u, /api\.linkedin\.com/); assert.match(JSON.parse(r.sent[0].body).specificContent['com.linkedin.ugc.ShareContent'].shareCommentary.text, /^Your longest file fits now/);
  const n = r.told.find((x) => x.title); assert.match(n.title, /^Goes out at 10:00/); assert.deepEqual(n.act, [{ label: 'Stop it', kind: 'gp', id: '2026-12-28', act: 'stop' }]); const p = r.mem.get('gp:2026-12-28'); assert.equal(p.auto.state, 'sent'); assert.match(p.used.linkedin.url, /urn:li:share:9/); assert.match(r.mem.get('hands_log')[0].text, /^Posted "A model for long files" on LinkedIn/);
});
test('his own profile gets only the strong ones and none too close together; other places get each one', async () => {
  let r = room({ strong: false }); assert.deepEqual(await run(r, ['07:15', '10:00', '12:00']), ['grow:post', '', '']); assert.equal(r.sent.length, 0); assert.ok(r.told.some((x) => /for the aicoworkerr page is ready/.test(x.title)));
  r = room(); r.mem.set('gp:2026-12-27', { day: '2026-12-27', theme: 'x', linkedin: 'y', used: { linkedin: { at: 'x' } } }); await run(r, ['07:15', '10:00']); assert.equal(r.sent.length, 0, 'one was there yesterday');
  r = room(); r.mem.set('gp:2026-12-25', { day: '2026-12-25', theme: 'x', linkedin: 'y', used: { linkedin: { at: 'x' } } }); await run(r, ['07:15', '10:00']); assert.equal(r.sent.length, 1);
});
test('Stop means it does not go out, and it can be sent after all', async () => {
  const r = room(); await run(r, ['07:15']); await hold(r.ctx, 1, '2026-12-28', 'stop'); assert.deepEqual(await run(r, ['10:00', '12:00']), ['', '']); assert.equal(r.sent.length, 0); await assert.rejects(hold(r.ctx, 1, '2026-12-28', 'stop'), /stopped already/); await hold(r.ctx, 1, '2026-12-28', 'go'); assert.deepEqual(await run(r, ['12:05']), ['grow:sent=1']); await assert.rejects(hold(r.ctx, 1, '2026-12-28', 'stop'), /gone out/);
});
test('connected in the middle of the day, or written again: the post of today still goes out, once', async () => {
  const r = room({ places: [] }); await run(r, ['07:15', '10:00']); assert.equal(r.sent.length, 0); await saveConn(r.ctx, 1, 'linkedin', { id: 'me', who: 'Me', exp: Date.now() + 40 * DAY, secret: { token: 't' } }); assert.deepEqual(await run(r, ['14:00', '14:25', '14:30', '14:35']), ['grow:lined', '', 'grow:sent=1', '']); assert.equal(r.sent.length, 1);
  const q = room(); await run(q, ['07:15']); const { auto, ...again } = q.mem.get('gp:2026-12-28'); assert.equal(auto.state, 'waiting'); q.mem.set('gp:2026-12-28', { ...again, at: 'later', linkedin: 'New words.' }); assert.deepEqual(await run(q, ['10:00', '10:30']), ['grow:lined', 'grow:sent=1']); assert.match(q.sent[0].body, /New words/);
});
test('a post the second reader stops is written again once; stopped twice, it waits for the person', async () => {
  let r = room({ fine: [false, true] }); await run(r, ['07:15']); assert.equal(r.mem.get('gp:2026-12-28').auto.state, 'waiting'); assert.match(r.asked.filter((a) => /write today's post/.test(a.sys))[1].q, /careful reader stopped[\s\S]*The page says 900/); assert.match(r.asked.filter((a) => /write today's post/.test(a.sys))[1].q, /900 pages/, 'the second try has the same material');
  r = room({ fine: [false] }); assert.deepEqual(await run(r, ['07:15', '10:00', '12:00']), ['grow:post', '', '']); assert.equal(r.sent.length, 0); assert.equal(r.mem.get('gp:2026-12-28').auto.state, 'held'); assert.ok(r.told.some((x) => /needs your eyes/.test(x.title)));
});
test('when LinkedIn refuses, it says so, does not try again by itself, and does not claim a post', async () => {
  const r = room({ broken: true }); assert.deepEqual(await run(r, ['07:15', '10:00', '10:05']), ['grow:post', 'grow:sent=0', '']); assert.equal(r.sent.length, 1); const p = r.mem.get('gp:2026-12-28'); assert.equal(p.auto.state, 'failed'); assert.equal(p.used.linkedin, undefined); assert.ok(r.told.some((x) => /did not go out/.test(x.title)));
});
