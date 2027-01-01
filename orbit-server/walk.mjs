// Mingle's walk: the browser goes to one place at a time, uses that place's own search, and answers a few people there.
// No search service is needed for this, and it works wherever the person is signed in.
// The browser chooses posts and words; what is kept in code, so that no wording of the AI can get around it:
//   - only answers under posts: no likes, no follows, no messages, no posts of its own
//   - as many a day on each place as the person chose (1 to 40), ten on one walk, one under each post
//   - no links, no empty praise, and whoever names their own product says that it is theirs
const DAY = 864e5, q = encodeURIComponent;
export const EACH = 3, MOST = 40, WALK = 10; // a day on each place: to begin with, and at most; and on one walk
export const cleanEach = (v) => (Number.isInteger(v) ? Math.min(MOST, Math.max(1, v)) : EACH);
/* the number of one place: chosen for it, or for all of them, or what we begin with. Instagram is where the owner wants most of it */
const BEGIN = { instagram: 15 };
export const eachOf = (s, place) => (Number.isInteger(s?.much?.[place]) ? cleanEach(s.much[place]) : Number.isInteger(s?.each) && s.each !== EACH ? cleanEach(s.each) : BEGIN[place] || EACH);
export const cleanMuch = (v, was = {}) => Object.fromEntries(Object.entries({ ...was, ...(v && typeof v === 'object' ? v : {}) }).filter(([k, n]) => Object.hasOwn(PLACES, k) && Number.isInteger(n)).map(([k, n]) => [k, cleanEach(n)]));
/* Instagram is searched by its tags: one word, and a common one. Of a longer search the first two words make the tag */
export const tagOf = (t) => { const w = String(t).replace(/#/g, '').toLowerCase().split(/[^\p{L}\p{N}\p{M}_]+/u).filter(Boolean); return (w.length > 2 ? w.slice(0, 2) : w).join('').slice(0, 40) || 'aiagents'; };
export const PLACES = {
  linkedin: { name: 'LinkedIn', site: 'linkedin.com', find: (t) => `https://www.linkedin.com/search/results/content/?keywords=${q(t)}&sortBy=%22date_posted%22` },
  x: { name: 'X', site: 'x.com', find: (t) => `https://x.com/search?q=${q(t)}&f=live` },
  reddit: { name: 'Reddit', site: 'reddit.com', find: (t) => `https://www.reddit.com/search/?q=${q(t)}&sort=new&t=week`, note: 'Read the rules of the group beside the post. Where they forbid promotion or AI, never name the product or leave the post out. ' },
  facebook: { name: 'Facebook', site: 'facebook.com', find: (t) => `https://www.facebook.com/search/posts/?q=${q(t)}`, note: 'Answer as the person, never as a page: when the box says it comments as something else, stop. ' },
  instagram: { name: 'Instagram', site: 'instagram.com', find: (t) => `https://www.instagram.com/explore/tags/${q(tagOf(t))}/`, old: 'two months', note: 'The pictures are the posts. Open one, look at it, read what stands beside it, answer, press Post, then press Next for the following post. ' },
  youtube: { name: 'YouTube', site: 'youtube.com', proof: 'google.com', find: (t) => `https://www.youtube.com/results?search_query=${q(t)}&sp=CAI%253D`, note: 'The comments stand below the video: scroll down to them. ' },
  threads: { name: 'Threads', site: 'threads.com', find: (t) => `https://www.threads.com/search?q=${q(t)}&filter=recent` },
  quora: { name: 'Quora', site: 'quora.com', find: (t) => `https://www.quora.com/search?q=${q(t)}&type=question&time=week` },
};
export const cleanPlaces = (v) => (Array.isArray(v) ? [...new Set(v.map(String))].filter((p) => Object.hasOwn(PLACES, p)) : null);
/* chosen by the person; until then, wherever they are signed in */
export const placesOf = (s, open = []) => s.places || Object.keys(PLACES).filter((p) => open.includes(PLACES[p].proof || PLACES[p].site));
export const isWalk = (p) => Object.hasOwn(PLACES, p || '');

export function walkTask(place, topic, s, voice, n = EACH) {
  const p = PLACES[place], own = s.product;
  return `Find people on ${p.name} who talk about "${topic}", or something near to it, and answer up to ${n} of them.
The page that opens is the search. Open one post, read it whole, answer under it, go back, take the next. ${p.note || ''}The writer is ${String(s.about || 'the person').slice(0, 240)}. Answer only where that person can really add something.
${voice}
${s.talk ? 'The aim of this round is that people answer: show in one sentence that you know the matter, then ask one sincere question about how they do it themselves. ' : ''}${own ? `Their product: ${own.name}. ${String(own.what).slice(0, 200)} Name it only where the post asks for exactly this, and then with the words "${own.mine}".` : 'They have nothing to mention.'} No links.
Leave out adverts, grief, politics, religion, medical trouble, posts older than ${p.old || 'two weeks'} and posts this person already answered. No likes, follows, messages or posts of your own. Done after ${n}, or after eight posts in a row where nothing fits.`;
}

const wrote = (log, ok, now, span) => log.filter((x) => ok(x) && x.walk && x.kind === 'comment' && x.seen !== 'failed' && now - Date.parse(x.at) < span);
const path = (u) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/$/, '') + ['v', 'story_fbid', 'fbid', 'multi_permalinks'].map((k) => x.searchParams.get(k) || '').join(''); } catch { return ''; } };
export const walked = (job, log, now) => wrote(log, (x) => x.job === job.id, now, 30 * DAY).length;
export const todayOn = (place, log, now) => wrote(log, (x) => x.walk === place, now, DAY).length;
/* under a post, Enter and nameless buttons send the answer too */
export const asComment = (kind, move, page, words) => (words && !/\/(messages?|messaging|direct|inbox)\b/.test(page.url) && ((kind === 'message' && move.act === 'press') || kind === 'other') ? 'comment' : kind);
/* why this press does not belong to the walk; empty when it does */
export function notHere(job, kind, page, words, log, mg, now) {
  if (kind !== 'comment') return ['delete', 'agree'].includes(kind) ? '' : 'not pressed: only answers under posts belong to this job';
  const { product } = mg, t = String(words || '').trim(); if (!t) return 'not pressed: nothing is written yet';
  if (todayOn(job.walk, log, now) >= eachOf(mg, job.walk)) return 'stop';
  if (path(page.url) !== path(job.url) && wrote(log, (x) => path(x.url) === path(page.url), now, 30 * DAY).length) return 'not pressed: this post has an answer already. Take another one';
  if (/https?:\/\/|\bwww\./i.test(t)) return 'not pressed: take the link out';
  if (t.length < 90 && /^(great|nice|awesome|amazing|love|good|well said|so true|thanks for sharing)\b/i.test(t)) return 'not pressed: that is only praise. Say something about one detail of the post';
  if (product?.name && t.toLowerCase().includes(product.name.toLowerCase())) {
    if (!t.toLowerCase().includes(product.mine.toLowerCase())) return `not pressed: it names ${product.name}, so it has to say "${product.mine}"`;
    if (wrote(log, (x) => String(x.words).toLowerCase().includes(product.name.toLowerCase()), now, DAY).length >= 3) return `not pressed: ${product.name} was named often enough today. Answer without it`;
  } return '';
}
