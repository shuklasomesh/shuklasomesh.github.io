// The free AI has a small daily limit per model. This file keeps coworkers working anyway:
// 1. a model that is used up is remembered until it opens again, so nobody waits on it (and no request is wasted on it);
// 2. when every Gemini model is used up, Cloudflare's own AI (free with the account, no key) takes the job.

/* Google counts the day in Pacific time: the next midnight there. */
export function nextReset(now = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return now - (now % 1000) + (86400 - (Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second))) * 1000;
}
/* How long a refusal lasts. A per-minute limit passes in a minute; a daily one at the reset. When Google does not say which, ask again in a quarter of an hour. */
export function outUntil(body, now = Date.now()) {
  const d = body?.error?.details || []; const ids = JSON.stringify(d.flatMap((x) => x.violations || []));
  const secs = Number(/^([\d.]+)s$/.exec(d.find((x) => x.retryDelay)?.retryDelay || '')?.[1] || 0);
  if (/PerDay/i.test(ids)) return nextReset(now) + 60_000;
  if (/PerMinute/i.test(ids)) return now + Math.min(300, Math.max(30, secs + 2)) * 1000;
  return now + 15 * 60_000;
}

/* The list of used-up models. Kept in the database when there is one (a Worker forgets everything between requests). */
export async function outList(cfg) {
  if (!cfg._out) { cfg._out = new Map(); try { for (const r of (await cfg.aiStore?.out()) || []) cfg._out.set(r.model, r.until); } catch { /* the memory alone, then */ } }
  return cfg._out;
}
export const isOut = (map, model, now = Date.now()) => (map.get(model) || 0) > now;
export async function markOut(cfg, model, until) { (await outList(cfg)).set(model, until); try { await cfg.aiStore?.mark(model, until); } catch { /* only a hint */ } }

/* ---------------- the second AI ---------------- */
// first one sees pictures and is quick; the others write better for longer work
const QUICK = ['@cf/google/gemma-4-26b-a4b-it', '@cf/openai/gpt-oss-20b', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
const CAREFUL = ['@cf/openai/gpt-oss-120b', '@cf/google/gemma-4-26b-a4b-it', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
const HURRY = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/openai/gpt-oss-20b', '@cf/google/gemma-4-26b-a4b-it']; // somebody waits at the screen: the one that answers without thinking first
const LLAMA_IN = 60_000; // characters: its memory is the shortest

/* the same settings with something changed for one person or one job. A plain copy, so it can be copied again and nothing is lost on the way */
export function layer(cfg, more = {}) { const o = {}; for (const k in cfg) o[k] = cfg[k]; return Object.assign(o, more); }

export const canBackup = (cfg, parts) => !!cfg.cfAI && parts.every((p) => p.text != null || /^image\//.test(p.inline_data?.mime_type || ''));

/* The schema the way ordinary JSON Schema writes it (ours may already be in Gemini's capitals). */
export const plain = (s) => (Array.isArray(s) ? s.map(plain) : s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'propertyOrdering').map(([k, v]) => [k, k === 'type' && typeof v === 'string' ? v.toLowerCase() : k === 'properties' ? Object.fromEntries(Object.entries(v).map(([n, x]) => [n, plain(x)])) : plain(v)])) : s);

/* Smaller models wander from the shape now and then: bring small slips back, and refuse the rest. */
export function fit(v, s, path = 'answer') {
  const bad = () => { throw new Error('the backup AI left out ' + path); };
  switch (s?.type) {
    case 'object': {
      if (typeof v === 'string') { try { v = JSON.parse(v); } catch { bad(); } }
      if (!v || typeof v !== 'object' || Array.isArray(v)) bad();
      const out = {};
      for (const [k, x] of Object.entries(s.properties || {})) {
        if (v[k] == null) { if (!(s.required || []).includes(k)) continue; out[k] = x.type === 'array' ? [] : x.type === 'string' && !x.enum ? '' : fit(v[k], x, path + '.' + k); } else out[k] = fit(v[k], x, path + '.' + k);
      }
      if (Object.keys(s.properties || {}).length && !Object.values(out).some((x) => x !== '' && !(Array.isArray(x) && !x.length))) bad(); // all empty is no answer
      return out;
    }
    case 'array': return (Array.isArray(v) ? v : v == null ? [] : [v]).flatMap((x) => { try { return [fit(x, s.items || {}, path + '[]')]; } catch { return []; } });
    case 'integer': { const n = Math.round(Number(v)); if (!Number.isFinite(n)) bad(); return s.enum && !s.enum.map(Number).includes(n) ? Number(s.enum[Math.floor(s.enum.length / 2)]) : n; }
    case 'number': { const n = Number(v); if (!Number.isFinite(n)) bad(); return n; }
    case 'boolean': return v === true || /^(true|yes|1)$/i.test(String(v));
    case 'string': { const t = v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''); if (!s.enum) return t; const hit = s.enum.find((x) => String(x).toLowerCase() === t.trim().toLowerCase()); if (hit == null) bad(); return hit; }
    default: return v;
  }
}
/* Models answer in three shapes: {response}, chat choices, or a list of output blocks. */
export function answerText(r) {
  if (r?.response != null) return r.response;
  const c = r?.choices?.[0]?.message?.content; if (c != null) return Array.isArray(c) ? c.map((x) => x.text || '').join('') : c;
  if (Array.isArray(r?.output)) return r.output.filter((o) => o.type === 'message' || !o.type).flatMap((o) => o.content || []).map((x) => x.text || '').join('');
  return r?.result != null ? answerText(r.result) : '';
}
export function readJSON(t) {
  if (t && typeof t === 'object') return t;
  const s = String(t || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('the backup AI gave no answer');
  return JSON.parse(s.slice(a, b + 1));
}
const within = (ms, p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('the backup AI took too long')), ms); })]).finally(() => clearTimeout(t)); };

export async function backupJSON(cfg, parts, schema, { system = '', tier = 'fast' } = {}) {
  const shape = plain(schema); const out = await outList(cfg); const picture = parts.some((p) => p.inline_data); let last;
  const sys = `${system}\n\nAnswer with one JSON object and nothing else. It must follow this JSON Schema exactly, with every required field filled:\n${JSON.stringify(shape)}`;
  const text = parts.filter((p) => p.text != null).map((p) => p.text).join('\n\n');
  for (const model of picture ? QUICK.slice(0, 1) : tier === 'main' ? CAREFUL : cfg.hurry ? HURRY : QUICK) {
    if (isOut(out, model)) continue;
    const say = /llama/.test(model) ? text.slice(0, LLAMA_IN) : text.slice(0, 200_000);
    const content = picture ? [{ type: 'text', text: say }, ...parts.filter((p) => p.inline_data).map((p) => ({ type: 'image_url', image_url: { url: `data:${p.inline_data.mime_type};base64,${p.inline_data.data}` } }))] : say;
    const t0 = Date.now();
    try {
      const r = await within(cfg.backupTimeout ?? 80_000, cfg.cfAI.run(model, { messages: [{ role: 'system', content: sys }, { role: 'user', content }], max_tokens: tier === 'main' ? 9000 : 5000, response_format: { type: 'json_schema', json_schema: /llama/.test(model) ? shape : { name: 'answer', schema: shape } } }));
      const answer = fit(readJSON(answerText(r)), shape); cfg.log?.(`backup AI ${model.split('/').pop()}: answered in ${Math.round((Date.now() - t0) / 1000)} s`); return answer;
    } catch (e) {
      last = e; cfg.log?.(`backup AI ${model.split('/').pop()}: ${Math.round((Date.now() - t0) / 1000)} s, ${String(e.message).slice(0, 160)}`);
      // the account's free share for the day is used up: it opens again at midnight UTC, and it is one share for every model
      if (/4006|neurons|daily free allocation/i.test(e.message || '')) { const until = Math.ceil((Date.now() + 1) / 864e5) * 864e5 + 60_000; for (const m of new Set([...QUICK, ...CAREFUL])) await markOut(cfg, m, until); break; }
      if (/\b(3040|429)\b|capacity/i.test(e.message || '')) continue;
      if (/no such model|5007|deprecated|paid/i.test(e.message || '')) await markOut(cfg, model, Date.now() + 864e5);
    }
  }
  throw last || new Error('the backup AI is used up for today');
}
/* A voice note, when Gemini cannot take it. */
export async function backupVoice(cfg, base64) {
  const r = await within(60_000, cfg.cfAI.run('@cf/openai/whisper-large-v3-turbo', { audio: base64, task: 'transcribe' }));
  const text = String(r?.text || '').trim(); if (!text) throw new Error('nothing was heard');
  return { text, language: r.transcription_info?.language || '' };
}
