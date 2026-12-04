// "Have I saved anything about X?" Keyword search over everything, with Claude to widen the
// search terms and answer from what was found (never from its own memory).
import { claudeJSON } from './ai.mjs';

const TERMS_SCHEMA = { type: 'object', additionalProperties: false, required: ['terms'], properties: { terms: { type: 'array', items: { type: 'string' } } } };
const ANSWER_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['found', 'answer', 'item_ids'],
  properties: { found: { type: 'boolean' }, answer: { type: 'string' }, item_ids: { type: 'array', items: { type: 'string' } } },
};

const words = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length > 2 && !STOP.has(w));
const STOP = new Set('the and for with that this have did any anything about what which from was were are you your had has into like kya koi mai maine tha thi hai haan nahi ese esa kuch'.split(' '));

function compact(it) {
  const e = it.enrich || {};
  return {
    id: it.id, kind: it.kind, title: it.title, saved: (it.created_at || '').slice(0, 10), url: it.url || '',
    summary: e.ai?.summary || e.summary || it.summary || '', text: String(it.text || '').slice(0, 400),
    key_points: (e.key_points || []).slice(0, 15), on_screen: String(e.on_screen_text || '').slice(0, 600),
    transcript: String(e.transcript || '').slice(0, 600), caption: String(e.caption || '').slice(0, 400),
  };
}

export async function ask(cfg, repo, uid, question) {
  const q = String(question || '').slice(0, 500);
  let terms = words(q);
  if (cfg.anthropicKey) {
    try {
      const t = await claudeJSON(cfg, { tier: 'fast',
        system: 'Turn a question about someone\'s saved links, notes and ideas into 6 to 15 search keywords: the important words, their synonyms, singular and plural forms, English and Hinglish variants, and likely product or tool names. One or two words each.',
        content: q, schema: TERMS_SCHEMA, effort: 'low', maxTokens: 2048,
      });
      terms = [...new Set([...terms, ...t.terms])];
    } catch { /* plain words still work */ }
  }
  let hits = await repo.search(uid, terms, { any: false, limit: 25 });
  if (hits.length < 5) { const more = await repo.search(uid, terms, { any: true, limit: 25 }); const seen = new Set(hits.map((h) => h.id)); hits = [...hits, ...more.filter((h) => !seen.has(h.id))]; }
  const items = (await Promise.all(hits.map(async (h) => ({ ...(await repo.get(uid, h.id)), snip: h.snip })))).filter((x) => x.id);
  if (!items.length) return { found: false, answer: 'Nothing saved matches that yet.', items: [], terms };
  if (!cfg.anthropicKey) return { found: true, answer: null, items: items.slice(0, 10).map((i) => ({ id: i.id, title: i.title, snip: i.snip })), terms };

  const out = await claudeJSON(cfg, { tier: 'fast',
    system: 'You answer questions about a person\'s own saved items (links, reels, notes, ideas, jobs). Use only the items given. Answer in two to five short sentences in the same language style as the question, naming the specific things (tools, projects, people) and roughly when they were saved. List the ids of the items you used, best first. If none of them answer it, say so and set found to false.',
    content: `QUESTION: ${q}\n\nSAVED ITEMS:\n${JSON.stringify(items.slice(0, 20).map(compact))}`,
    schema: ANSWER_SCHEMA, effort: 'low', maxTokens: 4096,
  });
  const byId = new Map(items.map((i) => [i.id, i]));
  const used = out.item_ids.filter((x) => byId.has(x));
  const rest = items.filter((i) => !used.includes(i.id)).slice(0, 5).map((i) => i.id);
  return { found: out.found, answer: out.answer, items: [...used, ...rest].map((x) => ({ id: x, title: byId.get(x).title, snip: byId.get(x).snip })), terms };
}
