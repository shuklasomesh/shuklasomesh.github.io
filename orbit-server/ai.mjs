// AI helpers. Claude does the thinking (triage, job reviews, resume tailoring, search answers, radar).
// Gemini only turns video and voice into text, because Claude does not take audio or video.

export class NoAI extends Error { constructor(what) { super(what + ' is not switched on'); this.status = 501; } }

let AnthropicMod = null;
async function anthropic(cfg) {
  if (!cfg.anthropicKey) throw new NoAI('The Claude agent (ANTHROPIC_API_KEY)');
  AnthropicMod ??= (await import('@anthropic-ai/sdk')).default;
  cfg._claude ??= new AnthropicMod({ apiKey: cfg.anthropicKey, ...(cfg.anthropicBase ? { baseURL: cfg.anthropicBase } : {}) });
  return cfg._claude;
}

/* One Claude call that must return JSON matching `schema`. `content` may be a string or content blocks.
   tier "fast" (filing links, search, radar) uses cfg.fastModel; tier "main" (jobs, resumes, blog posts) uses cfg.model. */
export async function claudeJSON(cfg, { system, content, schema, effort = 'low', maxTokens = 16000, tier = 'main' }) {
  const client = await anthropic(cfg);
  const model = tier === 'fast' ? (cfg.fastModel || cfg.model) : cfg.model;
  const body = { model, max_tokens: maxTokens, system, output_config: { effort, format: { type: 'json_schema', schema } }, messages: [{ role: 'user', content }] };
  // Haiku has no server-side refusal fallback; the larger models get it
  const res = /haiku/.test(model)
    ? await client.messages.create(body)
    : await client.beta.messages.create({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  if (res.stop_reason === 'refusal') throw Object.assign(new Error('Claude declined this request'), { status: 422 });
  if (res.stop_reason === 'max_tokens') throw Object.assign(new Error('the answer was cut off'), { status: 502 });
  const block = res.content.find((b) => b.type === 'text');
  if (!block) throw Object.assign(new Error('no answer from Claude'), { status: 502 });
  try { return JSON.parse(block.text); } catch { throw Object.assign(new Error('Claude did not return valid JSON'), { status: 502 }); }
}

/* Map Anthropic SDK errors to something a person can act on. */
export function explainAIError(e) {
  const name = e?.constructor?.name || '';
  if (e instanceof NoAI) return { status: 501, error: e.message };
  if (name === 'AuthenticationError' || e?.status === 401) return { status: 500, error: 'The API key was rejected' };
  if (name === 'RateLimitError' || e?.status === 429) return { status: 429, error: 'The AI is rate limited, try again in a minute' };
  return { status: e?.status && e.status >= 400 && e.status < 600 ? e.status : 502, error: e?.message || 'AI request failed' };
}

/* ---------------- Gemini ---------------- */
const G = (cfg) => cfg.geminiBase || 'https://generativelanguage.googleapis.com';

/* The model list changes often, so unless GEMINI_MODEL is set, ask the API for its newest Flash model. */
export async function geminiModel(cfg) {
  if (cfg.geminiModel) return cfg.geminiModel;
  if (cfg._gemModel) return cfg._gemModel;
  const r = await fetch(`${G(cfg)}/v1beta/models?pageSize=200`, { headers: { 'x-goog-api-key': cfg.geminiKey }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Object.assign(new Error('Gemini model list failed: ' + r.status), { status: 502 });
  const { models = [] } = await r.json();
  const ver = (n) => (n.match(/\d+(\.\d+)?/) || ['0'])[0].split('.').map(Number);
  const ok = models.filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /flash/.test(n) && !/lite|tts|image|live|audio|embed|thinking-exp|8b/.test(n));
  ok.sort((a, b) => {
    const [x, y] = [ver(a), ver(b)];
    for (let i = 0; i < 2; i++) if ((y[i] || 0) !== (x[i] || 0)) return (y[i] || 0) - (x[i] || 0);
    return (/preview|exp/.test(a) ? 1 : 0) - (/preview|exp/.test(b) ? 1 : 0); // stable before preview
  });
  if (!ok.length) throw Object.assign(new Error('no Gemini Flash model available'), { status: 502 });
  cfg._gemModel = ok[0];
  return ok[0];
}

export async function geminiJSON(cfg, parts, schema) {
  if (!cfg.geminiKey) throw new NoAI('Transcription (GEMINI_API_KEY)');
  const model = await geminiModel(cfg);
  const r = await fetch(`${G(cfg)}/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.geminiKey },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', responseSchema: schema } }),
    signal: AbortSignal.timeout(180000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('Gemini: ' + (j.error?.message || r.status)), { status: 502 });
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  try { return JSON.parse(text); } catch { throw Object.assign(new Error('Gemini did not return valid JSON'), { status: 502 }); }
}

const MEDIA_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING', description: 'Everything spoken, word for word, in the original language (keep Hinglish as spoken).' },
    on_screen_text: { type: 'STRING', description: 'All text shown on screen, in order, including every list item, tool name, command or URL.' },
    summary: { type: 'STRING', description: 'Two sentences in English: what this video teaches or shows.' },
    key_points: { type: 'ARRAY', items: { type: 'STRING' }, description: 'The concrete takeaways: each named tool, extension, project, step or tip, one per entry.' },
    language: { type: 'STRING' },
  },
  required: ['transcript', 'on_screen_text', 'summary', 'key_points', 'language'],
};
const MEDIA_PROMPT = 'This is a short video someone saved to their personal knowledge base so they can find it later by searching. Transcribe the speech, copy every piece of on-screen text (lists, tool names, commands, links), and list the concrete takeaways. Be complete: if the video lists 10 items, include all 10. Do not invent anything that is not in the video.';

/* Upload bytes with the Gemini Files API (no base64 in our process: light on CPU, used on Cloudflare). */
export async function geminiUpload(cfg, bytes, mime) {
  const start = await fetch(`${G(cfg)}/upload/v1beta/files`, {
    method: 'POST',
    headers: { 'x-goog-api-key': cfg.geminiKey, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start', 'X-Goog-Upload-Header-Content-Length': String(bytes.byteLength), 'X-Goog-Upload-Header-Content-Type': mime, 'content-type': 'application/json' },
    body: JSON.stringify({ file: { display_name: 'orbit-media' } }),
  });
  const upUrl = start.headers.get('x-goog-upload-url');
  if (!start.ok || !upUrl) throw Object.assign(new Error('Gemini upload could not start: ' + start.status), { status: 502 });
  const up = await fetch(upUrl, { method: 'POST', headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' }, body: bytes });
  let { file } = await up.json().catch(() => ({}));
  if (!file?.uri) throw Object.assign(new Error('Gemini upload failed: ' + up.status), { status: 502 });
  for (let i = 0; i < 30 && file.state && file.state !== 'ACTIVE'; i++) { // videos are processed before they can be used
    if (file.state === 'FAILED') throw Object.assign(new Error('Gemini could not process the video'), { status: 502 });
    await new Promise((r) => setTimeout(r, 2000));
    file = await (await fetch(`${G(cfg)}/v1beta/${file.name}`, { headers: { 'x-goog-api-key': cfg.geminiKey } })).json();
  }
  return { file_uri: file.uri, mime_type: file.mimeType || mime };
}

/* Video bytes (Instagram) or a YouTube link -> transcript, on-screen text, summary, key points. */
export async function transcribeVideo(cfg, { bytes, mime = 'video/mp4', youtubeUrl }) {
  const media = youtubeUrl ? { file_data: { file_uri: youtubeUrl, mime_type: 'video/*' } }
    : cfg.geminiUpload ? { file_data: await geminiUpload(cfg, bytes, mime) }
    : { inline_data: { mime_type: mime, data: Buffer.from(bytes).toString('base64') } };
  return geminiJSON(cfg, [media, { text: MEDIA_PROMPT }], MEDIA_SCHEMA);
}

const VOICE_SCHEMA = { type: 'OBJECT', properties: { text: { type: 'STRING' }, language: { type: 'STRING' } }, required: ['text', 'language'] };
/* A voice note -> text, exactly as said (Hindi, English or a mix). */
export async function transcribeVoice(cfg, { bytes, mime }) {
  return geminiJSON(cfg, [
    { inline_data: { mime_type: mime, data: Buffer.from(bytes).toString('base64') } },
    { text: 'Transcribe this voice note exactly as spoken. Keep the original language; write Hindi words in Latin script as the speaker would type them in Hinglish. No commentary.' },
  ], VOICE_SCHEMA);
}
