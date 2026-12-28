// Chief's voice: text goes in, a whole sound file comes back; a model that is used up hands over to the next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speakText } from '../ai.mjs';
test('a clear voice, with the next model when the first is used up, and no key means no voice', async () => {
  const real = globalThis.fetch, asked = []; globalThis.fetch = async (u, o) => { asked.push({ u: String(u), b: JSON.parse(o.body) }); return /flash-tts/.test(u) ? new Response(JSON.stringify({ error: { message: 'busy' } }), { status: 503 }) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { data: 'UklGRg==' } }] } }] })); };
  try { const r = await speakText({ geminiKey: 'k', geminiBase: 'https://g.test' }, 'Three mails went out.', 'calm'); assert.equal(r.audio, 'UklGRg=='); assert.equal(asked.length, 2); assert.equal(asked[1].b.generationConfig.speechConfig.voiceConfig.voice, 'Iapetus'); assert.equal(asked[1].b.contents[0].parts[0].text, 'Three mails went out.'); await assert.rejects(speakText({}, 'x')); } finally { globalThis.fetch = real; }
});
