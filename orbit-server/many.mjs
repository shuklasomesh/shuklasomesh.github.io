// One sentence, many places. The person says a thing once; every place gets words of its own, because the same text pasted everywhere is what
// sites and people take for spam. The person sees all of them together and says yes once. That yes is for exactly these words in exactly these places.
import { SPOTS } from '../site/static/orbit/places.js';
import { claudeJSON, hasAI } from './ai.mjs';
import { aiMany, fail, line, rid, text } from './relay.mjs';
import { eachOf, isWalk, WALK, PLACES, walkTask } from './walk.mjs';
import { lessonsText } from './teach.mjs';
import { craft } from './skills.mjs';
import { brainText } from './mission.mjs';

const KEEP = 6, DAY = 864e5, get = (repo, uid) => repo.getSetting(uid, 'bw_many', []);
const PLAN = { type: 'object', additionalProperties: false, required: ['name', 'kind', 'topic', 'drafts'], properties: {
  name: { type: 'string', description: 'What this is about, two to five words' }, kind: { type: 'string', enum: ['post', 'comment'], description: 'comment: they want to answer under other people\'s posts. post: they want to publish something of their own' },
  topic: { type: 'string', description: 'What to search for to find fitting posts by others, two to four words in English' },
  drafts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['place', 'where', 'title', 'body'], properties: { place: { type: 'string' }, where: { type: 'string', description: 'The community, or empty' }, title: { type: 'string' }, body: { type: 'string' } } } } } };
const cleanItem = (d) => { const p = SPOTS[d?.place]; if (!p) return null; const body = text(d.body, 9000).replace(/\s*—\s*/g, ', ').slice(0, p.most || 9000); return { place: d.place, where: /^r\/\w{2,30}$/.test(String(d.where || '').trim()) ? d.where.trim() : '', title: p.title ? line(d.title, 200).replace(/\s*—\s*/g, ', ') : '', body }; };

export async function planMany(ctx, uid, b) {
  const { repo } = ctx, task = text(b.task, 3000), places = [...new Set((Array.isArray(b.places) ? b.places : []).map(String))].filter((p) => Object.hasOwn(SPOTS, p)).slice(0, 8);
  if (task.length < 8) throw fail(400, 'Say what it should be about.'); if (!places.length) throw fail(400, 'Pick a place first.'); if (!hasAI(ctx.cfg) && !ctx.browseThink) throw fail(501, 'This needs the AI switched on.'); if (await aiMany(ctx, 'bwm:', uid, 20, DAY)) throw fail(429, 'Twenty of these today is the most.');
  const s = await (await import('./mingle.mjs')).settingsOf(ctx, uid), find = seeks(task); const ask = find ? { tier: 'fast', effort: 'low', maxTokens: 400, schema: WHO, system: 'Somebody wants to find people on social sites and talk with them under their posts. Say what to type into the search there so that exactly these people come up.', content: task } : { tier: 'main', effort: 'medium', maxTokens: 16000, schema: PLAN, system: `Someone wants to say one thing in several places. Decide whether they want posts of their own or comments under other people's posts, and write the posts.
About them: ${s.about || (await ctx.profileFor(uid))}${s.product && !b.mission ? `\nTheir product: ${s.product.name}. ${s.product.what} ${s.product.url || ''} Whoever names it says "${s.product.mine}".` : ''}
${await lessonsText(repo, uid)}${b.mission ? '\n' + brainText(b.mission) : ''}${find ? '' : await craft(repo, uid, '', { n: 3, names: ['first-second', 'made-to-be-shared', 'posts-worth-stopping'] })}
Rules: one draft for each place, in the order given. Every draft is its own text: another opening, another angle, the length and tone of that place. Never the same sentence twice. Write in the language they used, unless they say otherwise. Sound like a person: concrete, no slogans, no em dashes, no emoji rows. Use only facts they gave. Never invent numbers, clients, results or experience. A link only when they gave one. For places marked "answers only", and for comments, leave title and body empty: those words are written later, under the real post.`,
    content: `WHAT THEY SAID: ${task}\n\nPLACES:\n${places.map((k) => `- ${k}: ${SPOTS[k].name}. ${SPOTS[k].post ? SPOTS[k].how + (SPOTS[k].title ? ' Needs a title.' : ' No title.') + (SPOTS[k].where ? ' where: ' + SPOTS[k].where + '.' : '') : 'Answers only.'}`).join('\n')}` };
  const o = ctx.browseThink ? await ctx.browseThink(ask) : await claudeJSON(ctx.cfg, ask); if (find) o.kind = 'comment'; const topic = line(o.topic, 80) || line(task, 60);
  const items = places.map((place) => { const d = cleanItem(o.drafts?.find((x) => x.place === place) || { place }); return o.kind === 'post' && SPOTS[place].post ? (d.body ? { ...d, kind: 'post' } : null) : isWalk(place) ? { place, kind: 'comment', topic, where: '', title: '', body: '' } : null; }).filter(Boolean); if (!items.length) throw fail(422, 'Nothing fits these places. Say it in another way.');
  const m = { id: rid(4), task, name: line(o.name, 60) || line(task, 60), at: new Date().toISOString(), state: 'draft', items }; await repo.setSetting(uid, 'bw_many', [m, ...(await get(repo, uid))].slice(0, KEEP)); return m;
}

/* "find people who ..." asks for people, not for something to be published. What comes first in the sentence decides */
const FIND = /\b(find|search|look(ing)? (for|up)|discover|get me|who (is|are|wants?|needs?)|talk (to|with)|conversations?|discussions?|pitch|reach|answer|reply|respond|comment|join|dh?(oo|u)n?dh?\w*|khoj\w*|jawab|baat kar\w*)\b|ढू[ंँ]?ढ|खोज|तलाश|जवाब|कमेंट|कॉमेंट|बात कर|बातचीत|कन्वर्[सज]ेशन|पिच/i, TELL = /\b(post|publish|share|tweet|announce|tell|say|write|launch|likh\w*|daa?l\w*|batao|bata d\w+)\b|पोस्ट|शेयर|लिख|डाल|बता|कह/i;
export const seeks = (say) => { const f = FIND.exec(say), t = TELL.exec(say); return !!f && (!t || f.index < t.index); };
const WHO = { type: 'object', additionalProperties: false, required: ['name', 'topic'], properties: { name: PLAN.properties.name, topic: PLAN.properties.topic } };

/* the yes: each place becomes a job of its own, and they run side by side */
export async function goMany(ctx, uid, id, b, make) {
  const { repo } = ctx, list = await get(repo, uid), m = list.find((x) => x.id === id); if (!m) throw fail(404, 'That is gone.');
  if (b.drop) { await repo.setSetting(uid, 'bw_many', list.filter((x) => x.id !== id)); return null; } if (m.state !== 'draft') throw fail(409, 'It is on its way already.');
  if (Array.isArray(b.items)) m.items = m.items.map((x) => { const n = b.items.find((y) => y?.place === x.place); if (!n) return null; if (x.kind === 'comment') return x; const c = cleanItem({ ...x, title: n.title ?? x.title, body: n.body ?? x.body, where: n.where ?? x.where }); return c.body ? { ...x, ...c } : null; }).filter(Boolean); if (!m.items.length) throw fail(400, 'Keep at least one place.');
  const s = await (await import('./mingle.mjs')).settingsOf(ctx, uid); for (const x of m.items) { const n = Math.min(WALK, eachOf(s, x.place)); x.job = (await make(x.kind === 'comment'
    ? { task: walkTask(x.place, x.topic, s, `What they want to get across, where it fits: "${line(m.task, 500)}"\n${await lessonsText(repo, uid)}`, n), name: `${SPOTS[x.place].name}: ${m.name}`, url: PLACES[x.place].find(x.topic), walk: x.place, each: n, many: m.id }
    : { task: postTask(x), name: `${SPOTS[x.place].name}: ${m.name}`, url: x.where ? `https://www.reddit.com/${x.where}/` : SPOTS[x.place].post, given: { title: x.title, body: x.body, site: SPOTS[x.place].site }, many: m.id })).id; }
  m.state = 'going'; await repo.setSetting(uid, 'bw_many', list); return m;
}
const postTask = (x) => `Publish one post on ${SPOTS[x.place].name}${x.where ? ` in ${x.where}` : ''}. ${SPOTS[x.place].do}
The words are decided and approved. Never change them. To put them in, use the act "type" with exactly {{BODY}}${x.title ? ' for the text and {{TITLE}} for the title' : ''} as your text: they are filled in for you.${x.title ? `\nTITLE: ${x.title}` : ''}
BODY begins: ${line(x.body, 160)}
Done as soon as the post is out: give its address. Publish it once only. No likes, no follows, no answers.`;

/* is this press the one they said yes to? Only their words are in the boxes, on that site, and not again and again */
const letters = (s) => String(s || '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
export const fill = (job, s) => (job.given ? String(s).replaceAll('{{BODY}}', job.given.body).replaceAll('{{TITLE}}', job.given.title) : s);
/* an offer goes out only as it was approved: these words, this amount, these days, nothing bought on top, and once */
export function bidWrong(job, page, full, log) {
  const host = siteName(page.url), body = letters(job.given.body), words = full.filter((x) => letters(x.value).length > 30), nums = full.map((x) => String(x.value).replace(/[,\s]/g, '')).filter((v) => /^\d+(\.\d+)?$/.test(v)).map(Number);
  if (!(host === job.given.site || host.endsWith('.' + job.given.site))) return 'not pressed: this is another site'; if (log.some((x) => x.job === job.id && x.seen !== 'failed')) return 'not pressed: the offer is out already. Finish';
  if (words.length !== 1 || letters(words[0].value) !== body) return 'not pressed: the proposal has to be exactly {{BODY}}, and nothing else'; if (!nums.includes(job.bid.amount) || nums.some((n) => n !== job.bid.amount && n !== job.bid.days)) return `not pressed: the amount has to be ${job.bid.amount} and the days ${job.bid.days}`;
  return page.els.some((e) => ['checkbox', 'radio', 'switch'].includes(e.role) && e.value === 'on' && /sponsor|highlight|sealed|upgrade|recruiter|nda/i.test(e.name)) ? 'not pressed: take the paid upgrade out first' : '';
}
const siteName = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
export function agreed(job, kind, site, full, log) {
  const g = job.given; if (!g || kind !== 'post' && kind !== 'comment' && kind !== 'message' && kind !== 'save' || !(site === g.site || site.endsWith('.' + g.site))) return false;
  const [body, title] = [letters(g.body), letters(g.title)], clean = (v) => { let t = letters(v); const had = [body, title].filter((w) => w && t.includes(w)); for (const w of had) t = t.replace(w, ''); return t.length <= (had.length ? 0 : 30); }; // a box of its own may hold a few tags
  if (!full.every((x) => clean(x.value)) || !(job.typed || []).some((t) => letters(t).includes(body))) return false; return log.filter((x) => x.job === job.id && x.seen !== 'failed').length < 3;
}
