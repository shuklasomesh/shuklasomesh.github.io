// Chief and the others on one page: what each coworker did last, who stands still and why, the ads, the voice and the portfolio,
// the way from a first mail to money, and the three things worth the owner's own hands today. It counts and points; it invents nothing.
import { adsState } from './metaads.mjs';
import { googleReads } from './google.mjs';
import { isConnected } from './connect.mjs';
import { diary } from './free.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status }); const DAY = 864e5; export const WATCH = '11:00';
const line = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const n = (x, a, b = a + 's') => `${x} ${x === 1 ? a : b}`; const NOSEARCH = /search|quota|free limit/i;

/* ---------------- everybody Chief works with ---------------- */
export async function crewOf(ctx, uid, now = new Date()) {
  const { repo } = ctx; const get = (k, d = null) => repo.getSetting(uid, k, d); const like = async (k) => (await (async () => repo.settingsLike(uid, k))().catch(() => [])).map((x) => x.value);
  const [items, radar, matches, grow, counts, mingle, agent, log, ads, reads, github, bots, patches, prefs, keys] = await Promise.all([repo.list(uid), get('radar_last'), get('job_matches'), get('grow_last'), get('grow_counts', []), get('mingle_last'), get('agent_state', {}), diary(repo, uid), adsState(repo, uid), googleReads(ctx, uid).catch(() => false), isConnected(repo, uid, 'github'), like('bot:'), like('pt:'), get('job_prefs'), get('keys', {})]);
  const fx = (await like('mr:')).filter((x) => x.group === 'local'), firms = { on: (await get('bridge'))?.on, last: (await get('mailroom_state'))?.bridge, sent: fx.filter((x) => x.sent).length, opened: fx.filter((x) => x.opened).length, replied: fx.filter((x) => x.reply).length };
  const late = (at, d) => !at || now - Date.parse(at) > d * DAY; const errs = (x) => (x?.errors || []).join(' '); const noSearch = (x) => NOSEARCH.test(errs(x)); const more = keys.search ? '' : ' A second free search key ends this.';
  const looked = [radar?.at, radar?.clients_at].filter(Boolean).sort().at(-1); const jobs = matches?.jobs || [], kits = items.filter((i) => i.kind === 'job' && i.kit).length, live = items.filter((i) => i.blog?.status === 'published'), drafts = items.filter((i) => i.blog?.markdown && !i.blog.url).length, built = items.filter((i) => i.build).length, asks = patches.filter((x) => x.state === 'asks').length; const last = [...counts].filter((c) => c.place === 'linkedin').sort((a, b) => b.day.localeCompare(a.day))[0];
  const row = (key, name, does, state, says, url, at = '', run = false) => ({ key, name, does, state, says, url, at, run });
  return [
    row('radar', 'Radar', 'Finds people who need something. Chief writes the answers.', late(looked, 1) ? 'needs' : 'ok', radar ? `${n(radar.added || 0, 'new find')} in the last round, ${radar.checked || 0} read.${noSearch(radar) ? ' The search over the whole web was used up.' + more : ''}` : 'Has not looked yet.', '/orbit/#radar', looked, true),
    row('orbit', 'Orbit', 'Finds jobs and makes the resume. Chief sends the mail.', !jobs.length || late(matches?.at, 2) ? 'needs' : 'ok', `${n(jobs.length, 'job')} that fit${prefs?.roles?.length ? ` (${prefs.roles.slice(0, 3).join(', ')})` : ''}, ${n(kits, 'resume')} made.`, '/orbit/#jobs', matches?.at, true),
    row('writer', 'Writer', 'Writes articles from what people ask in mails and on Radar.', 'ok', `${live.length} live${drafts ? `, ${n(drafts, 'draft')} being checked` : ''}.`, '/orbit/#writer', live.map((i) => i.blog.published_at || '').sort().at(-1)),
    row('grow', 'Grow', 'The post of the day, and people worth talking to.', noSearch(grow) || late(grow?.at, 2) ? 'needs' : 'ok', `${last ? `${last.n} followers on LinkedIn, counted ${last.day}. ` : ''}${grow?.made ? `${n(grow.made, 'person', 'people')} found.` : noSearch(grow) ? 'Found nobody: the free search was used up.' + more : 'Found nobody new.'}`, '/orbit/#grow', grow?.at, true),
    row('bridge', 'Bridge', 'Writes to companies that work by phone and paper, with a sample made for them.', firms.on ? (firms.last && !late(firms.last, 2) ? 'ok' : 'needs') : 'off', firms.on ? `${n(firms.sent, 'company', 'companies')} written to, ${firms.opened} opened the sample, ${firms.replied} answered.` : 'Switched off.', '/orbit/#bridge', firms.last),
    row('mingle', 'Mingle', 'Writes comments for LinkedIn, and sends them itself on Bluesky and Threads.', noSearch(mingle) || late(mingle?.at, 2) ? 'needs' : 'ok', mingle?.made ? `${n(mingle.made, 'comment')} written.` : noSearch(mingle) ? 'Wrote none: the free search was used up.' + more : 'Nothing new to answer.', '/orbit/#mingle', mingle?.at, true),
    row('inbox', 'Inbox', 'Reads the replies all day. Chief answers them.', reads ? 'ok' : 'needs', reads ? 'Every mail Chief sent is looked at each day.' : 'Gmail does not let it read. Connect Gmail again.', '/orbit/#people', agent.gmail_at),
    row('builder', 'Builder', 'Makes the free tool or the sample a client can click.', 'ok', built ? `${n(built, 'thing')} built so far.` : 'Waits for an idea.', '/orbit/#lab'),
    row('patch', 'Patch', 'Repairs code on GitHub, and puts up what Writer wrote.', github ? (asks ? 'needs' : 'ok') : 'needs', !github ? 'GitHub is not connected.' : asks ? `${n(asks, 'question')} for you.` : 'Nothing is broken.', '/orbit/#patch'),
    row('penny', 'Penny', 'Offers, invoices and reminders once a client says yes.', 'ok', 'Starts when somebody in "On the way to money" says yes.', '/orbit/#penny'),
    row('relay', 'Relay', 'Answers visitors in chats, day and night.', bots.some((b) => b.on) ? 'ok' : 'rest', bots.length ? `${n(bots.length, 'chat')}, ${bots.filter((b) => b.on).length} switched on.` : 'No chat is set up yet.', '/orbit/#relay'),
    row('ads', 'Meta ads', 'Chief reads the numbers and says which ad to stop. It never spends.', ads ? 'ok' : 'off', ads ? `Reads ${ads.name}.` : 'Not connected. It needs the number of your own ad account, typed by you.', '/orbit/#tasks'),
    row('voice', 'Voice', 'Talk to Chief instead of typing.', 'ok', 'Works on this page and in your website chat. Phone calls are not built yet.', '/orbit/#chief'),
    row('folio', 'Portfolio', 'Every mail ends with it. Your work and articles prove what the mail says.', 'ok', 'somesh.aicoworkerr.si is made from the same place as aicoworkerr.si, so an article shows up on both.', 'https://somesh.aicoworkerr.si/', log.find((x) => x.who === 'writer')?.at),
  ];
}
/* one press or one look from Chief sets a coworker going */
export async function runMate(ctx, uid, who) {
  const say = (name, text, url) => ({ name, text: line(text), url });
  if (who === 'radar') { const r = await (await import('./radar.mjs')).runRadar(ctx, uid, { only: 'clients' }); return say('Radar', `Looked again: ${n(r.added?.length || 0, 'new find')}`, '/orbit/#radar'); }
  if (who === 'orbit') { const r = await (await import('./jobs.mjs')).findMatches(ctx, uid); return say('Orbit', `Looked again: ${n(r?.jobs?.length || 0, 'job')} that fit`, '/orbit/#jobs'); }
  if (who === 'grow') { const r = await (await import('./grow.mjs')).findPeople(ctx, uid); return say('Grow', `Looked again: ${n(r.made || 0, 'person', 'people')} found`, '/orbit/#grow'); }
  if (who === 'mingle') { const r = await (await import('./mingle.mjs')).find(ctx, uid); return say('Mingle', `Looked again: ${n(r?.made || 0, 'comment')} written`, '/orbit/#mingle'); }
  throw fail(400, 'Nobody by that name can be sent off.');
}

/* ---------------- from a reply to money ---------------- */
export const STAGES = ['talk', 'call', 'offer', 'paid'];
export const stageOf = (x) => x.stage || (x.state === 'won' ? 'offer' : 'talk');
const NEXT = { talk: 'Agree on a short call', call: 'Send the offer after the call', offer: 'Ask for the first half, then start', paid: 'Ask for two sentences about the work' };
export function dealsOf(xs) {
  const on = xs.filter((x) => (x.reply || x.stage) && x.state !== 'closed'); const at = (k) => STAGES.indexOf(k); const reached = (k) => on.filter((x) => at(stageOf(x)) >= at(k)).length;
  return { counts: [['Written to', xs.filter((x) => x.sent).length], ['Answered', xs.filter((x) => x.reply).length], ['Call', reached('call')], ['Offer', reached('offer')], ['Paid', reached('paid')]], people: on.map((x) => ({ id: x.id, name: x.name || x.company, company: x.company, stage: stageOf(x), next: NEXT[stageOf(x)], said: line(x.reply?.text, 160), at: x.stage_at || x.reply?.at || x.sent, goes: x.answer?.go && !x.answer.sent ? x.answer.go : '' })).sort((a, b) => at(b.stage) - at(a.stage) || String(b.at).localeCompare(String(a.at))).slice(0, 30) };
}

/* ---------------- three things for today, the nearest to money first ---------------- */
export async function threeOf(ctx, uid, { xs, deals, forms, post, press }) {
  const { repo } = ctx; const out = [], add = (title, why, go) => out.push({ title, why, go });
  const wait = xs.filter((x) => x.state === 'replied' && !x.answer?.sent && !x.answer?.go); if (wait.length) add(`Answer ${line(wait[0].name || wait[0].company, 60)}${wait.length > 1 ? ` and ${wait.length - 1} more` : ''}`, 'They wrote back. The answer is written, it only needs what you alone can decide.', 'people');
  const hot = deals.people.find((x) => ['call', 'offer'].includes(x.stage)); if (hot) add(`${hot.next}: ${line(hot.name, 60)}`, 'This one is the nearest to money.', 'deals');
  const paid = press.filter((x) => !x.low && x.item?.enrich?.radar?.ask === 'build'); if (paid.length) add(`Send ${n(Math.min(5, paid.length), 'offer')} to people who pay`, `Best first: ${line(paid[0].item.title, 90)}. The words are ready.`, 'chief-q');
  if (forms) add(`Fill in ${n(Math.min(3, forms), 'application form')}`, 'The resume for each is made. Companies want this step from you.', 'desk');
  const hand = xs.filter((x) => x.state === 'hand').length; if (hand) add(`Write to ${n(Math.min(3, hand), 'employer')} yourself`, 'Their posts sort out mails written by AI.', 'people');
  const own = press.length ? 0 : 1; if (own && out.length < 3) add('Comment on three posts of founders', 'Your own name under a good thought brings more followers than a post.', 'grow');
  if (!(await repo.getSetting(uid, 'keys', {})).search && out.length < 3) add('Give Chief a second search', 'Free and without a card. Without it, few new people are found.', 'keys'); return out.slice(0, 3);
}
