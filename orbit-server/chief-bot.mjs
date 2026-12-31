// Chief in the owner's pocket: the private bot on Telegram or Discord is the same Chief as in the app. It says what is on today, hands over one ready
// answer after the other, takes a yes, keeps count of offers and sends the coworkers off. The places prove who writes; this file never sees a stranger.
import { mine } from './relay.mjs';
import { transcribeVoice } from './ai.mjs';
import { withBrain } from './keys.mjs';
import { isOwner } from './pipeline.mjs';

const line = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n); const APP = 'https://aicoworkerr.si/orbit/#'; const S = 'chief_chat';
const HELP = `I am Chief. Write or speak to me like to a person: I decide, start the work and tell you what came of it. Three times a day I look for myself what is worth doing.

One word is enough for these:

today: what is on, and the three things worth your time
next: one answer that is ready to go out
replies: who wrote back
freelance: your profiles and offers
team: who stands still
send radar (or orbit, grow, mingle): off they go
ask <question>: search all you saved

A link you send me goes to the right coworker.`;
const MENU = [[['Today', 'today'], ['Next answer', 'next']], [['Replies', 'replies'], ['Freelance', 'freelance']]];

const load = (repo, uid) => repo.getSetting(uid, S, {}); const save = async (repo, uid, more) => repo.setSetting(uid, S, { ...(await load(repo, uid)), ...more });
export async function todayText(ctx, uid, t) {
  const p = (k) => t.plan.find((x) => x.key === k); const n = (x) => `${x.done}${x.of ? ' of ' + x.of : ''}`;
  return [`Mails ${n(p('mails'))}, answers ${n(p('comments'))}, jobs made ready ${p('jobs').done}.`, t.queue.press ? `${t.queue.press} answers are ready.` : '', '', ...(t.three.length ? ['Worth your time today:', ...t.three.map((x, i) => `${i + 1}. ${x.title}\n   ${x.why}`)] : ['Nothing needs you right now.'])].join('\n');
}
async function next(ctx, uid, skip = '') {
  const c = await import('./chief.mjs'); const { repo } = ctx, w = await c.whole(ctx, uid); const list = w.finds.press.filter((x) => x.s === 'press'); if (!list.length) return { texts: ['No answer waits. Everything Radar found is dealt with.'], keys: [[['Today', 'today']]] };
  const x = list[(list.findIndex((y) => y.id === skip) + 1) % list.length]; const door = x.door && w.forums[x.door]?.on; await save(repo, uid, { last: x.id, last_at: new Date().toISOString() });
  return { texts: [`${x.title}\n${x.where}${x.money ? ', ' + x.money : ''}\n${x.why}\n${x.url}\n\n${door ? 'I can post this for you:' : 'This place takes it only from your own hand. Copy the text, open the link, paste it:'}`, x.words], keys: [[...(door ? [['Yes, post it', 'yes:' + x.id]] : []), ['I sent it', 'sent:' + x.id]], [['Not for me', 'drop:' + x.id], ['Next one', 'next']]] };
}
const ACT = { yes: 'yes', sent: 'done', drop: 'drop' };

/* what the owner wrote, said or pressed. Returns { texts, keys } */
/* the browser waits for a word from the person: yes, no, or the answer to its question. Only the person's own word counts here, never what Chief thinks */
async function browserSays(ctx, uid, t, low, st) {
  const { homeOf, answer } = await import('./browse.mjs'); const job = (await homeOf(ctx.repo, uid)).jobs.find((j) => ['asks', 'ask', 'signin', 'yours'].includes(j.state)); if (!job) return '';
  const asked = Date.parse(job.steps.at(-1)?.at || job.at); if (st.last && st.last_at && Date.parse(st.last_at) > asked && Date.now() - Date.parse(st.last_at) < 30 * 60_000) return ''; // the answer shown last is the one meant
  const yes = /^(yes|haan|haa|ha|ok|done|हाँ|हां)$/.test(low), no = /^(no|nahi|nahin|नहीं)$/.test(low);
  if (job.state === 'ask') { if (/^(today|next|answers|replies|team|freelance|plan)$/.test(low) || t.length > 600 || Date.now() - asked > 6 * 3600e3) return ''; await answer(ctx, uid, job.id, { yes: true, text: t }); return 'Good, I go on with that in the browser.'; }
  if (!yes && !no) return ''; if (yes && job.state === 'asks' && String(job.ask.words || '').length > 900) return `That one is long. Read it in full first: https://aicoworkerr.si/orbit/browser.html`;
  await answer(ctx, uid, job.id, { yes }); return yes ? 'Good. It goes on in the browser.' : 'Left out. It goes on without that.';
}
export async function chat(ctx, uid, said, { spoken = false } = {}) {
  const { repo } = ctx, t = String(said || '').trim(), low = t.toLowerCase().replace(/^\//, '').replace(/[.!]+$/, ''); const c = await import('./chief.mjs');
  if (!low || /^(start|help)\b/.test(low)) return { texts: [HELP], keys: MENU }; if (/^ask\b[:\s]+\S/.test(low) || (/https?:\/\//i.test(t) && t.replace(/https?:\/\/\S+/gi, '').trim().length < 8)) return { texts: [await mine(ctx, uid, t)] };
  if (['today', 'plan', 'aaj'].includes(low)) return { texts: [await todayText(ctx, uid, await c.today(ctx, uid))], keys: MENU };
  const st = await load(repo, uid); if (['next', 'answers'].includes(low)) return next(ctx, uid, st.last);
  { const r = await browserSays(ctx, uid, t, low, st); if (r) return { texts: [r] }; }
  const a = /^(yes|sent|drop)(?::([\w-]{1,64}))?$/.exec(low); // without an id it means the one shown last, and only while that is fresh
  if (a && (a[2] || (st.last && Date.now() - Date.parse(st.last_at) < 30 * 60_000))) {
    const id = a[2] || st.last, was = (await c.queueOf(repo, uid))[id]; if (!was || !['press', 'own'].includes(was.s)) return { texts: ['That one is dealt with already.'], keys: [[['Next one', 'next']]] };
    await c.decide(ctx, uid, { id, act: ACT[a[1]] }); await save(repo, uid, { last: id, last_at: '' }); const n = await next(ctx, uid, id); return { ...n, texts: [{ yes: 'Good. It goes out in a few minutes.', sent: 'Counted.', drop: 'Gone from the list.' }[a[1]], ...n.texts] };
  }
  if (low === 'replies') { const { all } = await import('./mailroom.mjs'); const xs = (await all(repo, uid)).filter((x) => x.reply).sort((p, q) => String(q.reply.at).localeCompare(String(p.reply.at))).slice(0, 6); return { texts: [xs.length ? xs.map((x) => `${x.name || x.company}: ${line(x.reply.text, 220)}${x.answer?.sent ? '\nAnswered.' : x.answer?.go ? '\nMy answer is on its way.' : `\nWaits for you: ${APP}people`}`).join('\n\n') : 'Nobody has written back yet. I look all day and tell you at once.'] }; }
  const f = await import('./freelance.mjs'); const q = () => c.queueOf(repo, uid); const list = async () => { const x = await f.freelanceOf(repo, uid, await q()); return { texts: [`${x.sent} offers sent, ${x.answered} answered, ${x.won} won.\n\n${x.rows.map((r) => `${r.name}: ${r.says.toLowerCase()}${r.sent ? `, ${r.sent} sent` : ''}`).join('\n')}${x.next ? `\n\nNext: ${x.next.title}. ${x.next.why}` : ''}\n\nWrite "sent contra", "answered contra" or "won contra" and I count it.`] }; };
  if (low === 'freelance') return list(); const o = /^(sent|answered|won)\s+(.{2,20})$/.exec(low), at = o && f.PLACES.find((p) => p.key === o[2] || p.name.toLowerCase() === o[2]); if (at) { await f.note(ctx, uid, { key: at.key, act: o[1] }); return { texts: [`Counted for ${at.name}.`] }; }
  if (low === 'team') { const { crewOf } = await import('./chief-team.mjs'); const stuck = (await crewOf(ctx, uid)).filter((x) => x.state === 'needs'); return { texts: [stuck.length ? stuck.map((x) => `${x.name}: ${x.says}`).join('\n\n') : 'Everybody works.'], keys: stuck.some((x) => x.run) ? [stuck.filter((x) => x.run).slice(0, 3).map((x) => ['Send ' + x.name, 'send ' + x.key])] : undefined }; }
  const s = /^send\s+(radar|orbit|grow|mingle)$/.exec(low); if (s) { await c.sendOff(ctx, uid, [s[1]]); return { texts: ['Goes off within five minutes. What it finds shows up under "next" and in the app.'] }; }
  if (/AIza[\w-]{20}|\bAQ\.[\w-]{20}|sk-[\w-]{20}|\bgh[pousr]_\w{20}/.test(t)) return { texts: ['That looks like a key. I did not keep it. Delete this message, and put the key into the app under Your accounts, where it is locked away.'] };
  const { decide, keepTalk } = await import('./chief-mind.mjs'); const r = await decide(ctx, uid, t, st.said || [], { spoken }); await keepTalk(ctx, uid, [{ me: false, t }, { me: true, t: r.say }]); return { texts: [r.say], go: r.go };
}
/* a long answer goes out as several messages, cut between two paragraphs or sentences */
export function parts(s, n) { const out = []; let t = String(s || '').trim(); while (t.length > n) { const c = t.slice(0, n), cut = ['\n\n', '\n', '. ', '। ', ' '].map((x) => c.lastIndexOf(x) + 1).find((x) => x > n * 0.4) || n; out.push(t.slice(0, cut).trim()); t = t.slice(cut).trim(); } if (t) out.push(t); return out; }
/* everybody else's private assistant stays what it was; the owner's is Chief */
export async function assistant(ctx, uid, raw, voice, o = {}) {
  if (!(await isOwner(ctx.repo, uid))) return { texts: [await mine(ctx, uid, raw, voice)] }; let said = raw;
  if (voice) { const cc = await withBrain(ctx, uid); const t = await transcribeVoice(cc.cfg, voice); said = [raw, t.text].filter(Boolean).join('\n'); if (!said) return { texts: ['I could not hear anything in that.'] }; }
  try { return await chat(await withBrain(ctx, uid), uid, said, o); } catch (e) { if (!o.strict && e.status && e.status < 500) return { texts: [e.message] }; throw e; }
}

/* ---------------- two bots, ready to be switched on: Chief for the owner, and one for everybody who asks about aicoworkerr ---------------- */
export const FACTS = `aicoworkerr is one AI team for people who build things alone, from making it to selling it. Four steps, each begins with what the one before made: Make, Show, Find, Answer.
It turns an idea into work that starts at once. You write the idea in one line; coworkers make a first version, look for the people it is for, and write the messages. You approve what leaves.
It is a web app that also installs on a phone: https://aicoworkerr.si/orbit/
Made and run by Somesh Shukla, Indore, India. His work: https://somesh.aicoworkerr.si
It is for people with an idea who never get past the notes, makers who launched a website or app and got no visitors, freelancers and service providers who look for clients, and small teams with repeated work.
The coworkers: Orbit finds jobs that fit your resume and prepares the application. Radar finds people who ask in public for what you make. Writer writes articles and posts. Builder makes a first version of an idea as a page. Patch finds what is wrong with a website or its code. Mingle finds conversations worth joining. Relay answers visitors from your own notes. Inbox keeps reminders and sends a morning brief. Penny reads chats you export and lists what is still open.
Free website check, no account: https://aicoworkerr.si/check/ shows what keeps people and search engines out, with the fix for each.
A coworker made for one repeated task: https://aicoworkerr.si/hire/ shows its job description, its limits and a first try.
Get a website, an app or an automation built: https://aicoworkerr.si/build/ gives a written plan first.
Messages to people are drafts until you send them. What may go out by itself is a switch that is off at the start.
It does not promise a place in search results, a number of users or a job.
Prices: they depend on the work. Take their name, what they need and how to reach them; Somesh answers personally.`;
const TWO = { me: { name: 'Chief', job: 'me', about: '' }, help: { name: 'aicoworkerr helper', job: 'leads', about: 'aicoworkerr, AI coworkers hired for one job each', facts: FACTS, ask: ['Name', 'What they need', 'Phone or email'] } };
export async function botsState(ctx, uid) {
  const { botsOf, placesOf } = await import('./relay.mjs'); const { repo } = ctx; const [bots, places, wa] = await Promise.all([botsOf(repo, uid), placesOf(repo, uid), repo.getSetting(uid, 'wa', null)]); const me = bots.find((b) => b.job === 'me'), help = bots.find((b) => b.job !== 'me' && b.job !== 'check' && /aicoworkerr/i.test(b.name + b.about));
  const at = (b, place) => { const x = b && places.find((p) => p.bot === b.id && p.place === place); return { bot: b?.id || '', place, on: !!x && !x.code, half: !!x?.code, link: x?.link || '', name: x?.name || '' }; };
  return { ready: !!(me && help), rows: [{ ...at(me, 'telegram'), who: 'me' }, { ...at(me, 'discord'), who: 'me' }, { ...at(help, 'telegram'), who: 'help' }, { ...at(help, 'discord'), who: 'help' }, { ...at(help, 'whatsapp'), who: 'help', number: !!wa }] };
}
export async function makeTwo(ctx, uid) { const { botOf, cleanBot, rid } = await import('./relay.mjs'); const s = await botsState(ctx, uid); for (const [k, b] of Object.entries(TWO)) if (!s.rows.some((r) => r.who === k && r.bot)) { const x = { id: rid(), on: true, facts: '', qa: [], ...cleanBot(b), at: new Date().toISOString() }; await ctx.repo.setSetting(uid, 'bot:' + x.id, x); if (!(await botOf(ctx.repo, uid, x.id))) throw new Error('not kept'); } return botsState(ctx, uid); }
