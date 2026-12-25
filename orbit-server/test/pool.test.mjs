// Coworkers keep working when the free AI is used up: used-up models are left alone, the backup answers,
// and half-done things come back at the right time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextReset, outUntil, fit, answerText, backupJSON } from '../ai-pool.mjs';
import { geminiJSON, transcribeVoice } from '../ai.mjs';
import { retryAt, makeSteps, MAX_RETRIES } from '../pipeline.mjs';

const schema = { type: 'OBJECT', properties: { kind: { type: 'STRING', enum: ['job', 'read'] }, title: { type: 'STRING' }, tags: { type: 'ARRAY', items: { type: 'STRING' } }, priority: { type: 'INTEGER' } }, required: ['kind', 'title', 'tags', 'priority'] };
const good = { kind: 'job', title: 'T', tags: ['a'], priority: 1 };
const withGemini = async (answer, fn) => {
  const real = globalThis.fetch; const asked = [];
  globalThis.fetch = async (u) => { const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s }); u = String(u);
    if (u.includes('/models?')) return J({ models: ['gemini-9-pro', 'gemini-9-flash', 'gemini-9-flash-lite'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) });
    const m = /models\/([^:]+):/.exec(u)[1]; asked.push(m); const a = answer(m); return a === 'day' ? J({ error: { message: 'You exceeded your current quota', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }, 429) : J({ candidates: [{ content: { parts: [{ text: JSON.stringify(a) }] } }] }); };
  try { return await fn(asked); } finally { globalThis.fetch = real; }
};
const store = () => { const m = new Map(); return { m, out: async () => [...m].map(([model, until]) => ({ model, until })), mark: async (k, v) => m.set(k, v) }; };

test('the day ends at midnight Pacific, summer and winter', () => {
  assert.equal(new Date(nextReset(Date.parse('2026-12-23T16:00:00Z'))).toISOString(), '2026-12-24T08:00:00.000Z');
  assert.equal(new Date(nextReset(Date.parse('2026-07-01T16:00:00Z'))).toISOString(), '2026-07-02T07:00:00.000Z');
  const now = Date.parse('2026-12-23T16:00:00Z'); const v = (quotaId, retryDelay) => ({ error: { details: [{ violations: [{ quotaId }] }, { retryDelay }] } });
  assert.equal(outUntil(v('RequestsPerMinute', '40s'), now), now + 42_000); assert.ok(outUntil(v('RequestsPerDay'), now) > now + 15 * 3600e3); assert.equal(outUntil({}, now), now + 15 * 60_000);
});

test('Gemini used up: the backup answers, and the next request does not ask Gemini again, not even from a fresh server', async () => {
  const aiStore = store(); const ran = []; const cfAI = { run: async (m, i) => { ran.push([m, i]); return { response: good }; } };
  await withGemini(() => 'day', async (asked) => {
    assert.deepEqual(await geminiJSON({ geminiKey: 'k', aiStore, cfAI }, [{ text: 'x' }], schema, { family: 'pro', system: 'S' }), good); assert.equal(asked.length, 3); assert.match(ran[0][0], /gpt-oss-120b/); assert.match(ran[0][1].messages[0].content, /"kind"/);
    assert.deepEqual(await geminiJSON({ geminiKey: 'k', aiStore, cfAI }, [{ text: 'x' }], schema), good); assert.equal(asked.length, 3, 'nothing wasted'); assert.match(ran[1][0], /gemma/);
    await assert.rejects(geminiJSON({ geminiKey: 'k', aiStore }, [{ text: 'x' }], schema), (e) => e.quota && e.status === 429);
  });
});

test('background work leaves the good models for people', async () => {
  await withGemini(() => good, async (asked) => { const cfg = Object.assign(Object.create({ geminiKey: 'k', cfAI: { run: async () => ({ response: good }) } }), { background: true }); await geminiJSON(cfg, [{ text: 'x' }], schema, { family: 'pro' }); assert.deepEqual(asked, ['gemini-9-flash-lite']); });
  await withGemini((m) => (/lite/.test(m) ? 'day' : good), async (asked) => { let ran = 0; await geminiJSON({ geminiKey: 'k', background: true, cfAI: { run: async () => { ran++; return { response: good }; } } }, [{ text: 'x' }], schema); assert.deepEqual([asked, ran], [['gemini-9-flash-lite'], 1]); });
});

test('the backup: every answer shape is read, small slips are repaired, nonsense goes to the next model, its own limit is remembered', async () => {
  assert.equal(answerText({ choices: [{ message: { content: 'a' } }] }), 'a'); assert.equal(answerText({ output: [{ type: 'reasoning', content: [{ text: 'no' }] }, { type: 'message', content: [{ text: 'yes' }] }] }), 'yes');
  const s = { type: 'object', required: ['kind', 'title', 'tags', 'priority'], properties: { kind: { type: 'string', enum: ['job', 'read'] }, title: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } }, priority: { type: 'integer' } } };
  assert.deepEqual(fit({ kind: 'JOB', title: 'T', priority: '2', extra: 1 }, s), { kind: 'job', title: 'T', tags: [], priority: 2 }); assert.throws(() => fit({ kind: 'cat', title: 'T', priority: 1 }, s)); assert.throws(() => fit({}, { type: 'object', required: ['a'], properties: { a: { type: 'string' } } }));
  const seen = []; const cfg = { cfAI: { run: async (m) => { seen.push(m); return seen.length === 1 ? { response: 'Sorry, no.' } : { choices: [{ message: { content: '<think>hm {</think>```json\n' + JSON.stringify(good) + '\n```' } }] }; } } };
  assert.deepEqual(await backupJSON(cfg, [{ text: 'x' }], schema), good); assert.equal(seen.length, 2);
  let n = 0; const dry = { aiStore: store(), cfAI: { run: async () => { n++; throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } } };
  await assert.rejects(backupJSON(dry, [{ text: 'x' }], schema)); await assert.rejects(backupJSON(dry, [{ text: 'x' }], schema)); assert.equal(n, 1, 'asked once');
});

test('voice notes have a backup too; a video does not, and says so', async () => {
  const cfAI = { run: async (m) => (/whisper/.test(m) ? { text: ' kal subah call karna ' } : { response: good }) };
  await withGemini(() => 'day', async () => { assert.equal((await transcribeVoice({ geminiKey: 'k', cfAI }, { bytes: Buffer.from('x'), mime: 'audio/mp4' })).text, 'kal subah call karna'); await assert.rejects(geminiJSON({ geminiKey: 'k', cfAI }, [{ file_data: { file_uri: 'x' } }, { text: 'x' }], schema), (e) => e.quota); });
});

test('when to try again: soon for a hiccup, after the reset for a limit, never for ever', () => {
  const now = Date.parse('2026-12-23T16:00:00Z'); const at = (e, n) => { const r = retryAt([e], n, now); return r && (Date.parse(r) - now) / 60_000; };
  assert.equal(at('Plan: Too many subrequests by single Worker invocation'), 10); assert.equal(at('AI: Gemini: 524', 1), 45); assert.equal(at('AI: Daily AI limit reached (free Gemini plan). Retrying later.', 0), 60);
  const d = at('AI: Daily AI limit reached (free Gemini plan). Retrying later.', 1); assert.ok(d >= 16 * 60 + 5 && d <= 16 * 60 + 30, String(d)); assert.equal(at('Video not shared yet. Retrying.', MAX_RETRIES), null); assert.equal(at('Review: add your master resume first'), null);
});

test('a second run does only what was missing, and ends quietly', async () => {
  const item = { id: 'item-0001', url: 'https://www.instagram.com/reel/abc/', kind: 'learn', title: 't', created_at: new Date().toISOString(), shared: true, enrich: { platform: 'instagram', transcript: 'words', ai: { kind: 'learn', title: 'Four tools', next_action: 'Try one', watched: true }, key_points: ['a'], errors: ['Plan: busy'], status: 'partial', retries: 1 } };
  const repo = { get: async () => structuredClone(item), getResume: async () => null, firstUserId: async () => 1, patchServer: async (u, i, p) => { for (const [k, v] of Object.entries(p)) item[k] = k === 'enrich' ? { ...item.enrich, ...v } : v; return structuredClone(item); } };
  const told = []; const none = () => { throw new Error('nothing should be read or asked again'); };
  const steps = makeSteps({ repo, cfg: { geminiKey: 'k', fetchImpl: none, _gemList: null }, tell: async (u, m) => told.push(m) });
  const info = await steps.read(1, item.id); assert.ok(info.have); assert.deepEqual(await steps.transcribe(1, item.id, info), []); assert.deepEqual(await steps.file(1, item.id), { review: false, errors: [] });
  await steps.finish(1, item.id, ['Plan: Gemini is busy']); assert.equal(item.enrich.status, 'partial'); assert.ok(item.enrich.retry_at); assert.deepEqual(told.map((m) => m.title), ['Ready: Four tools']); assert.equal(told[0].url, '/orbit/?open=item-0001');
  item.enrich.retries = MAX_RETRIES; await steps.finish(1, item.id, ['Video not shared yet. Retrying.']); assert.equal(item.enrich.status, 'done'); assert.deepEqual(item.enrich.errors, []); assert.equal(told.length, 1, 'told once');
});
