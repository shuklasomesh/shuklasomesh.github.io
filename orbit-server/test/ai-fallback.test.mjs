// Gemini fallback: when the main models are out of their daily quota, a lighter model answers;
// when every model is out, the error is short and says Orbit will retry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { geminiJSON } from '../ai.mjs';

function fakeGemini(answering) {
  const calls = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url.startsWith('/v1beta/models?')) return json({ models: ['gemini-9.1-pro', 'gemini-9.1-flash', 'gemini-9.0-flash', 'gemini-9.1-flash-lite', 'gemini-9.1-flash-tts'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) });
      const model = req.url.match(/models\/([^:]+):/)[1]; calls.push(model);
      if (answering(model)) return json({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] });
      json({ error: { code: 429, message: 'You exceeded your current quota. Quota exceeded for metric: generate_content_free_tier_requests, limit: 20' } }, 429);
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, calls, base: `http://127.0.0.1:${srv.address().port}` })));
}
const schema = { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] };

test('out of quota on Pro and Flash: a lighter model answers', async () => {
  const { srv, calls, base } = await fakeGemini((m) => /lite/.test(m));
  try {
    const r = await geminiJSON({ geminiKey: 'k', geminiBase: base, geminiBackoff: 1 }, [{ text: 'ping' }], schema, { family: 'pro' });
    assert.equal(r.ok, true);
    assert.deepEqual(calls, ['gemini-9.1-pro', 'gemini-9.1-flash', 'gemini-9.0-flash', 'gemini-9.1-flash-lite'], 'each model once (429 means next model), lite last, never tts');
  } finally { srv.close(); }
});

test('every model out of quota: a short message that says it will retry', async () => {
  const { srv, base } = await fakeGemini(() => false);
  try {
    await assert.rejects(geminiJSON({ geminiKey: 'k', geminiBase: base, geminiBackoff: 1 }, [{ text: 'ping' }], schema), (e) => {
      assert.equal(e.status, 429); assert.equal(e.quota, true);
      assert.equal(e.message, 'Daily AI limit reached (free Gemini plan). Retrying later.');
      return true;
    });
  } finally { srv.close(); }
});
