// Freelance platforms on one page: where a profile stands, what is still missing there, and what came of every offer.
// None of these places lets an app send offers for a person, so nothing is sent from here: it writes the profile, points to the right page and keeps count.
// Offers to projects Radar found are counted by themselves (chief.mjs marks them); the rest takes one press.
import { claudeJSON } from './ai.mjs';
import { withBrain } from './keys.mjs';
import { factsOf, settingsOf } from './mailroom.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status }); const DAY = 864e5; const K = 'freelance';
const line = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n); const tidy = (s, n) => { const t = String(s ?? '').replace(/\r\n?/g, '\n').replace(/\s*[—–]\s*/g, ', ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); if (t.length <= n) return t; const cut = t.slice(0, n), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n')); return (end > n * 0.5 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' '))).trim(); };

/* head and about: how long we make them, kept under what the places take */
export const PLACES = [
  { key: 'upwork', name: 'Upwork', url: 'https://www.upwork.com/freelancers/settings/profile', work: 'https://www.upwork.com/nx/find-work/', head: 70, about: 2000 },
  { key: 'freelancer', name: 'Freelancer', url: 'https://www.freelancer.com/dashboard', work: 'https://www.freelancer.com/search/projects', head: 50, about: 1000, match: /freelancer/i },
  { key: 'contra', name: 'Contra', url: 'https://contra.com/home', work: 'https://contra.com/opportunities', head: 70, about: 600 },
  { key: 'fiverr', name: 'Fiverr', url: 'https://www.fiverr.com/', work: 'https://www.fiverr.com/', head: 70, about: 600 },
  { key: 'pph', name: 'PeoplePerHour', url: 'https://www.peopleperhour.com/', work: 'https://www.peopleperhour.com/freelance-jobs', head: 60, about: 1000 },
  { key: 'guru', name: 'Guru', url: 'https://www.guru.com/', work: 'https://www.guru.com/d/jobs/', head: 60, about: 1000 },
  { key: 'malt', name: 'Malt', url: 'https://www.malt.com/', work: 'https://www.malt.com/', head: 70, about: 1000 },
  { key: 'truelancer', name: 'Truelancer', url: 'https://www.truelancer.com/', work: 'https://www.truelancer.com/freelance-jobs', head: 60, about: 1000 },
  { key: 'wellfound', name: 'Wellfound', url: 'https://wellfound.com/profile/edit', work: 'https://wellfound.com/jobs', head: 70, about: 160 },
  { key: 'peerlist', name: 'Peerlist', url: 'https://peerlist.io/', work: 'https://peerlist.io/jobs', head: 60, about: 120 },
];
export const STATES = { none: 'No profile yet', signin: 'Sign in once', fix: 'Something is missing', live: 'Profile is live' };
const of = (key) => PLACES.find((p) => p.key === key); const load = (repo, uid) => repo.getSetting(uid, K, {});
const save = async (repo, uid, key, more) => { const all = await load(repo, uid); const was = all[key] || {}; await repo.setSetting(uid, K, { ...all, [key]: { ...was, ...more } }); };

/* Chief's own queue already knows what went to a place it reads */
const fromQueue = (q, p) => (p.match ? Object.values(q).filter((x) => x.s === 'done' && p.match.test(x.place || '')) : []);
export function rowsOf(all, q = {}, now = new Date()) {
  return PLACES.map((p) => { const x = all[p.key] || {}, sent = fromQueue(q, p), log = x.log || [], n = (w) => log.filter((l) => l.w === w).length; const last = [...log.map((l) => l.at), ...sent.map((s) => s.done_at)].filter(Boolean).sort().at(-1) || '';
    const state = STATES[x.state] ? x.state : 'none', stale = state === 'live' && now - Date.parse(x.seen || x.at || 0) > 14 * DAY;
    return { key: p.key, name: p.name, url: /^https:\/\//.test(x.url || '') ? x.url : p.url, work: p.work, state, says: STATES[state], note: line(x.note, 200), sent: n('sent') + sent.length, answered: n('answered') + sent.filter((s) => s.answered).length, won: n('won'), last, stale, head: x.head || '', about: x.about || '', made: x.made || '' }; });
}
export async function freelanceOf(repo, uid, q, now = new Date()) {
  const rows = rowsOf(await load(repo, uid), q, now); const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  return { rows, live: rows.filter((r) => r.state === 'live').length, sent: sum('sent'), answered: sum('answered'), won: sum('won'), next: nextOf(rows) };
}
/* the one step that is worth most: a profile that is nearly there, then a new one, then offers where the profile is live */
export function nextOf(rows) {
  const r = rows.find((x) => x.state === 'fix') || rows.find((x) => x.state === 'signin') || rows.find((x) => x.stale); if (r) return { key: r.key, title: r.state === 'signin' ? `Sign in at ${r.name} once` : r.state === 'fix' ? `Finish your profile on ${r.name}` : `Look at your ${r.name} profile again`, why: r.note || (r.state === 'signin' ? 'The profile text is written for you here, ready to paste.' : 'Places show profiles higher that were changed lately.') };
  const none = rows.find((x) => x.state === 'none'); return none ? { key: none.key, title: `Open a profile on ${none.name}`, why: 'The text is written for you here, ready to paste.' } : null;
}

export async function note(ctx, uid, b = {}, now = new Date()) {
  const { repo } = ctx, p = of(b.key); if (!p) throw fail(404, 'That place is not on the list.'); const at = now.toISOString(), x = (await load(repo, uid))[p.key] || {};
  if (b.act === 'state') { if (!STATES[b.state]) throw fail(400, 'Unknown.'); return save(repo, uid, p.key, { state: b.state, at, seen: at, ...(b.note != null ? { note: line(b.note, 200) } : b.state === 'live' ? { note: '' } : {}) }); }
  if (b.act === 'url') { const u = line(b.url, 300); if (u && !/^https:\/\/[^\s]+\.[^\s]+/.test(u)) throw fail(400, 'Paste the whole address, with https.'); return save(repo, uid, p.key, { url: u, at }); }
  if (b.act === 'seen') return save(repo, uid, p.key, { seen: at });
  if (['sent', 'answered', 'won'].includes(b.act)) return save(repo, uid, p.key, { log: [...(x.log || []), { at, w: b.act }].slice(-500) });
  if (b.act === 'undo') return save(repo, uid, p.key, { log: (x.log || []).slice(0, -1) }); throw fail(400, 'Unknown.');
}

const WORDS = { type: 'object', additionalProperties: false, required: ['head', 'about'], properties: { head: { type: 'string' }, about: { type: 'string' } } };
export async function write(ctx, uid, key, now = new Date()) {
  const p = of(key); if (!p) throw fail(404, 'That place is not on the list.'); const facts = factsOf(await settingsOf(ctx.repo, uid)); const c = await withBrain(ctx, uid);
  const o = await claudeJSON(c.cfg, { tier: 'fast', effort: 'low', schema: WORDS, system: `You write a freelancer's profile for ${p.name}. Use only the facts given: never invent a client, a number, a year or a result. Plain English a busy buyer understands, first person, sure of the work and never boastful. No em dashes, no emojis, no "passionate", no "expert", no prices, no email address and no phone number (these places forbid contact details in the text).
head: the title under the name, at most ${p.head} characters: what he makes and for whom.
about: at most ${p.about} characters. ${p.about < 200 ? 'One or two sentences: what he builds, and the best proof.' : 'First sentence: the problem he takes away. Then two or three things he really built, one line each. Then how he works. Last: one easy question that invites a message.'}`, content: `Facts:\n${facts}` });
  const strip = (s) => String(s || '').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '').replace(/\+?\d[\d ()-]{8,}\d/g, ''); const head = tidy(line(strip(o.head), 300), p.head), about = tidy(strip(o.about), p.about); if (head.length < 8 || about.length < 40) throw fail(502, 'That text did not turn out well. Press it again.');
  await save(ctx.repo, uid, p.key, { head, about, made: now.toISOString() });
}
/* once a day the clock writes one text that is still missing, so it is there when the person opens the place */
export async function writeNext(ctx, uid, now = new Date()) { const all = await load(ctx.repo, uid); const p = PLACES.find((x) => !all[x.key]?.about && all[x.key]?.state !== 'live'); if (!p) return ''; await write(ctx, uid, p.key, now); return p.name; }
