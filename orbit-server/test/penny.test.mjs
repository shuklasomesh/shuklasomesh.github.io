// Penny: reading exported chats on the device, and holding what the AI says against the real chat.
// node --import ./orbit-server/test/shim/register.mjs --test orbit-server/test/penny.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './shim/d1.mjs';
import { parseChat, readChatFile, whoAmI } from '../../site/static/orbit/chatfile.js';
import { sumsIn, hide, check, comingOrders, pennyTidy } from '../penny.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)); const realFetch = globalThis.fetch; const O = 'https://orbit.test'; const DAY = 864e5;
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } }); let env, dir, db, worker, owner, other; const net = { ai: null }, seen = [];
const call = async (M, p, body, token = owner) => { const w = []; const r = await worker.fetch(new Request(O + p, { method: M, headers: { 'cf-connecting-ip': '1.1.1.1', 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil: (x) => w.push(x) }); await Promise.all(w); return { status: r.status, body: await r.json().catch(() => null) }; };
const ago = (d, hm = '10:00') => new Date(Date.now() - d * DAY).toISOString().slice(0, 10) + 'T' + hm;
const F = (o) => ({ kind: 'owed', messages: [0], amount: 0, due: '', what: 'Money is open.', sure: true, draft: 'Hi, just checking.', ...o }); const A = (o) => ({ business: true, stop: false, findings: [], orders: [], again: '', ...o });

before(async () => {
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input instanceof Request ? input.url : input); if (u.includes('/models?')) return J({ models: [{ name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] }] });
    if (u.includes(':generateContent')) { const b = JSON.parse(init.body); seen.push({ sys: b.systemInstruction?.parts?.[0]?.text || '', q: b.contents.at(-1).parts.map((x) => x.text).join('') }); return J({ candidates: [{ content: { parts: [{ text: JSON.stringify(net.ai) }] } }] }); } return J({}, 404);
  };
  ({ default: worker } = await import('../worker.mjs')); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-penny-')); db = fakeD1(path.join(dir, 'd1.sqlite'), path.join(here, '..', 'migrations'));
  env = { DB: db, ORBIT_SECRET: 'test-secret-0123456789abcdef', ORBIT_SIGNUP: 'open', ORBIT_ORIGINS: 'https://aicoworkerr.si', ORBIT_JOB_BOARDS: 'off', GEMINI_API_KEY: 'g', ENRICH: { create: async () => ({ id: 'wf' }) } };
  const up = async (email) => (await call('POST', '/api/signup', { email, password: 'long-enough-pass-1' }, null)).body.token; owner = await up('owner@example.com'); other = await up('friend@example.com');
});
after(() => { globalThis.fetch = realFetch; db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('Android export: 12 hour clock, several lines, notices without a sender, deleted and media lines', () => {
  const c = parseChat('13/10/26, 9:05\u202fpm - Messages and calls are end-to-end encrypted.\n13/10/26, 9:06\u202fpm - Asha: Hi\nsecond line: here\n13/10/26, 9:07 pm - Me: This message was deleted\n14/10/26, 12:10 am - Me: <Media omitted>\n14/10/26, 12:11 am - Asha: PTT-1.opus (file attached)\n14/10/26, 11:00 am - Me: ok', new Date(2026, 11, 24));
  assert.deepEqual(c.msgs, [{ t: '2026-10-13T21:06', by: 'Asha', x: 'Hi\nsecond line: here' }, { t: '2026-10-14T00:10', by: 'Me', x: '[photo or file]' }, { t: '2026-10-14T00:11', by: 'Asha', x: '[voice note]' }, { t: '2026-10-14T11:00', by: 'Me', x: 'ok' }]); assert.deepEqual([c.voice, c.media], [1, 1]);
});
test('iPhone export, 24 hour clock, year first, and a Hindi phone', () => {
  const i = parseChat('[2026-10-13, 21:06:11] Asha: Hi\n\u200e[2026-10-13, 21:07:00] Me: \u200eimage omitted'); assert.deepEqual(i.msgs.map((m) => [m.t, m.x]), [['2026-10-13T21:06', 'Hi'], ['2026-10-13T21:07', '[photo or file]']]);
  const u = parseChat('[10/13/26, 9:06:11 PM] Asha: Hi'); assert.equal(u.msgs[0].t, '2026-10-13T21:06'); const h = parseChat('13/10/26, 9:06 pm - आशा: केक चाहिए\n13/10/26, 9:07 अपराह्न - मैं: ज़रूर'); assert.deepEqual(h.msgs.map((m) => [m.by, m.t.slice(11)]), [['आशा', '21:06'], ['मैं', '21:07']]);
});
test('03/04 is March or April: the order that runs forward wins', () => {
  const now = new Date(2026, 11, 24); assert.deepEqual(parseChat('03/04/26, 10:00 - A: x\n12/04/26, 10:00 - B: y\n02/05/26, 10:00 - A: z', now).msgs.map((m) => m.t.slice(0, 10)), ['2026-04-03', '2026-04-12', '2026-05-02']);
  assert.deepEqual(parseChat('3/4/26, 10:00 - A: x\n4/2/26, 10:00 - B: y\n5/1/26, 10:00 - A: z', now).msgs.map((m) => m.t.slice(0, 10)), ['2026-03-04', '2026-04-02', '2026-05-01']);
});
const zip = (name, body, how) => { const n = Buffer.from(name), raw = Buffer.from(body), d = how ? zlib.deflateRawSync(raw) : raw; const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(how ? 8 : 0, 8); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(how ? 8 : 0, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); const at = 30 + n.length + d.length; const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + n.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([l, n, d, c, n, e]); };
test('a zip from an iPhone opens, a file that is no chat says so, and you are recognised', async () => {
  for (const how of [0, 1]) { const [c] = await readChatFile(new File([zip('_chat.txt', '[13/10/26, 21:06:11] Asha Bakes: Hi\n[13/10/26, 21:07:11] Ravi: Hello', how)], 'WhatsApp Chat - Asha Bakes.zip')); assert.equal(c.title, 'Asha Bakes'); assert.equal(c.msgs.length, 2); assert.equal(whoAmI([c]), 'Ravi'); }
  await assert.rejects(readChatFile(new File(['hello'], 'notes.txt')), /not a WhatsApp chat/); const mk = (p, title) => ({ people: p, title, group: false }); assert.equal(whoAmI([mk(['A', 'Me'], 'x'), mk(['B', 'Me'], 'y')]), 'Me'); assert.equal(whoAmI([mk(['A', 'B'], 'x')]), ''); assert.equal(whoAmI([mk(['A', 'B'], 'x')], 'B'), 'B');
});
test('sums are read the way people write them, codes and cards are hidden', () => {
  for (const [s, v] of [['₹4,500 only', 4500], ['4.5k bhej do', 4500], ['1.2 lakh', 120000], ['४५०० रुपये', 4500], ['2 hazar', 2000], ['Rs.900/-', 900], ['1,20,000', 120000]]) assert.ok(sumsIn(s).has(v), s); assert.ok(!sumsIn('4 kg').has(4000));
  assert.doesNotMatch(hide('card 4111 1111 1111 1111 ok'), /1111/); assert.doesNotMatch(hide('OTP is 482913'), /482913/); assert.match(hide('call 9826000000'), /9826000000/);
});
test('the AI is not believed: invented messages, sums, links and settled matters', () => {
  const m = (d, mine, x) => ({ t: ago(d), mine, x }); const msgs = [m(20, true, 'Total is ₹4,500'), m(19, false, 'ok will pay friday'), m(5, false, 'Price for 2 kg?')]; const now = new Date();
  const c = (f, ms = msgs) => check(A({ findings: [F(f)] }), ms, now)[0]; assert.equal(c({ messages: [99] }), undefined); assert.equal(c({ messages: [0], amount: 9000 }).amount, 0); const good = c({ messages: [0, 1], amount: 4500 }); assert.deepEqual([good.amount, good.cur, good.sure], [4500, '₹', true]);
  assert.equal(c({ draft: 'Pay at https://evil.example' }).draft, ''); assert.equal(c({ draft: 'Please pay 9999' }).draft, ''); assert.match(c({ draft: 'Please pay 4,500' }).draft, /4,500/);
  assert.equal(c({ messages: [0], amount: 4500 }, [...msgs, m(2, false, 'Paid by UPI')]).sure, false); assert.equal(c({ kind: 'asked', messages: [2] }).sure, true); assert.equal(c({ kind: 'asked', messages: [2] }, [...msgs, m(1, true, '900')]).sure, false); assert.equal(c({ kind: 'asked', messages: [0] }), undefined);
  assert.equal(c({ messages: [0] }, [m(900, true, 'Total is ₹4,500')]), undefined); assert.equal(check(A({ findings: [F({ messages: [0], amount: 4500 }), F({ messages: [0], amount: 4500, kind: 'quiet' })] }), msgs, now).length, 1);
});
test('repeat orders come from the dates: a usual gap, and the same day next year', () => {
  const now = new Date(); const m = (d) => ({ t: ago(d), mine: false, x: 'cake' }); const r = comingOrders([0, 1, 2, 3].map((i) => ({ message: i, item: 'cake', group: 'cake', yearly: false })), [m(125), m(94), m(65), m(35)], now); assert.equal(r.length, 1); assert.equal(r[0].gap, 30); assert.equal(comingOrders([0, 1].map((i) => ({ message: i, item: 'c', group: 'c' })), [m(60), m(30)], now).length, 0);
  const y = comingOrders([{ message: 0, item: 'birthday cake', group: 'b', yearly: true }], [m(355)], now); assert.equal(y.length, 1); const left = (Date.parse(y[0].due) - now) / DAY; assert.ok(left > 7 && left < 13, String(left));
});
test('a chat is read, counted, kept apart, and never stored', async () => {
  const chat = { who: 'Asha', me: 'Ravi', tz: -330, messages: [[ago(20), 1, 'Total is ₹4,500 for the cake'], [ago(19), 0, 'ok, secretwordalpha'], [ago(6), 0, 'What does a 2 kg cake cost?']] }; net.ai = A({ findings: [F({ messages: [0], amount: 4500 }), F({ kind: 'asked', messages: [2], what: 'Asked for a price.' })] });
  assert.equal((await call('POST', '/api/penny/read', chat, null)).status, 401); const n0 = seen.length; assert.equal((await call('GET', '/api/penny')).body.ask, true); assert.match((await call('POST', '/api/penny/read', chat)).body.error, /Google may read/); assert.equal(seen.length, n0, 'Google saw nothing before the yes'); chat.google = true; const r = await call('POST', '/api/penny/read', chat); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.chat.found, 2); assert.match(seen.at(-1).q, /ME: Total is/); assert.match(seen.at(-1).q, /THEM: ok/);
  const s = (await call('GET', '/api/penny')).body; assert.deepEqual(s.total, { cur: '₹', open: 4500, owed: 4500, people: 1, won: 0, wins: 0 }); assert.equal(s.items.length, 2); assert.equal((await call('GET', '/api/penny', undefined, other)).body.items.length, 0); assert.ok(!JSON.stringify(s).includes('secretwordalpha')); const id = s.items.find((x) => x.kind === 'owed').id; assert.equal((await call('PUT', '/api/penny/' + id, { state: 'won' }, other)).status, 404);
  assert.equal((await call('PUT', '/api/penny/' + id, { state: 'nope' })).status, 400); await call('PUT', '/api/penny/' + id, { state: 'won', got: 4000 }); let t = (await call('GET', '/api/penny')).body.total; assert.deepEqual([t.open, t.won, t.wins], [0, 4000, 1]);
  // a newer export: the paid one stays done, the answered one is gone
  net.ai = A({ findings: [F({ messages: [0], amount: 4500 })] }); await call('POST', '/api/penny/read', { ...chat, messages: [...chat.messages, [ago(1), 1, 'It is 900']] }); const n = (await call('GET', '/api/penny')).body; assert.deepEqual(n.items.map((x) => [x.kind, x.state]), [['owed', 'won']]); assert.equal(n.chats.length, 1); assert.equal(n.me, 'Ravi');
  assert.equal((await call('PUT', '/api/penny/chat/' + n.chats[0].id, { phone: '12' })).status, 400); assert.equal((await call('PUT', '/api/penny/chat/' + n.chats[0].id, { phone: '+91 98260 00000' })).body.chat.phone, '919826000000');
});
test('personal chats and people who said stop give nothing; a chat without you is refused', async () => {
  const chat = { who: 'Mum', messages: [[ago(3), 1, 'Hi 500'], [ago(2), 0, 'Hello']] }; for (const o of [{ business: false }, { stop: true }]) { net.ai = A({ ...o, findings: [F({ messages: [0], amount: 500 })] }); assert.equal((await call('POST', '/api/penny/read', chat)).body.chat.found, 0); }
  assert.equal((await call('POST', '/api/penny/read', { ...chat, messages: [[ago(3), 0, 'a'], [ago(2), 0, 'b']] })).status, 409); assert.equal((await call('POST', '/api/penny/read', { who: 'X', messages: [] })).status, 400);
});
test('a long Hindi chat fits, and deleting removes everything', async () => {
  net.ai = A({}); const long = Array.from({ length: 1500 }, (_, i) => [ago(100 - i / 20), i % 2, 'मुझे अगले हफ़्ते केक चाहिए, कृपया दाम बता दीजिए और समय भी। '.repeat(2)]); const r = await call('POST', '/api/penny/read', { who: 'Long', google: true, messages: long }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.chat.older > 0 && r.body.chat.n + r.body.chat.older === 1500);
  await call('DELETE', '/api/penny'); const s = (await call('GET', '/api/penny')).body; assert.deepEqual([s.items.length, s.chats.length, s.me], [0, 0, '']);
});
test('with their own Claude used up, a chat waits and does not quietly go to Google', async () => {
  const { readChat } = await import('../penny.mjs'); const n = seen.length; const repo = { getSetting: async (_, k, d) => d, setSetting: async () => {}, settingsLike: async () => [], limited: async () => false, firstUserId: async () => 'u' }; await assert.rejects(readChat({ repo, cfg: { anthropicKey: 'bad', ownBrain: 'u', geminiKey: 'g', model: 'm', fastModel: 'm' } }, 'u', { who: 'X', messages: [[ago(3), 1, 'a'], [ago(2), 0, 'b']] })); assert.equal(seen.length, n);
});
test('old words are thrown away by the clock', async () => {
  const m = new Map([['pn:a', { id: 'a', state: 'won', at: new Date(Date.now() - 30 * DAY).toISOString(), proof: [{ x: 'words' }], draft: 'd' }], ['pn:b', { id: 'b', state: 'open', at: new Date(Date.now() - 300 * DAY).toISOString() }]]); const repo = { settingsLike: async (_, p) => [...m].filter(([k]) => k.startsWith(p)).map(([key, value]) => ({ key, value })), getSetting: async (_, k, d) => m.get(k) ?? d, setSetting: async (_, k, v) => void m.set(k, v), delSetting: async (_, k) => void m.delete(k) };
  await pennyTidy({ repo }, 'u'); assert.deepEqual(m.get('pn:a').proof, []); assert.ok(!m.has('pn:b'));
});
