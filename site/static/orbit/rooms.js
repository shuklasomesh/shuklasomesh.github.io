// The team floor and each coworker's own room. app.js owns the data and the cards; this file decides who you meet and what their room looks like.
import { mountBots } from './bots.js';
import { makeChief, CHIEF_VIEW } from './chief.js';
import { NEEDS } from './squad.js';
import { mountHire, jobForm, wireJobForm, readJobForm, whenText } from './hire.js';

export const ROOMS = {
  jobs: { key: 'jobs', bot: 'orbit', name: 'Orbit', role: 'Job coworker', views: [['jobs', '']] },
  radar: { key: 'radar', bot: 'radar', name: 'Radar', role: 'Finds people who need you', views: [['radar', '']] },
  builder: { key: 'builder', bot: 'builder', name: 'Builder', role: 'Makes first versions', views: [['ideas', 'Ideas to make'], ['library', 'Reels, links and tools']] },
  mingle: { key: 'mingle', bot: 'mingle', name: 'Mingle', role: 'Joins conversations', views: [['mingle', '']] },
  relay: { key: 'relay', bot: 'relay', name: 'Relay', role: 'Runs your chat bots', views: [['relay', '']] },
  penny: { key: 'penny', bot: 'penny', name: 'Penny', role: 'Finds money in your chats', views: [['penny', '']] },
  patch: { key: 'patch', bot: 'patch', name: 'Patch', role: 'Does your tech work', views: [['patch', '']] },
  writer: { key: 'writer', bot: 'writer', name: 'Writer', role: 'Drafts your posts', views: [['writer', '']] },
  inbox: { key: 'inbox', bot: 'inbox', name: 'Inbox', role: 'Runs your day', views: [['today', 'Today'], ['inbox', 'New'], ['decisions', 'Decisions'], ['all', 'Everything']] },
};
/* one idea, four jobs, each begins with what the one before it made. The menu, the floor and the home page show the same four */
export const LOOP = [['make', 'Make', 'the thing itself', ['builder', 'patch']], ['show', 'Show', 'it to people', ['writer']], ['find', 'Find', 'who needs it', ['radar', 'mingle', 'jobs']], ['answer', 'Answer', 'whoever writes', ['relay', 'inbox', 'penny']]];
export const roomOf = (v) => (v === 'team' || v === 'hire' ? v : v === 'site' || v === 'idea' ? 'team' : CHIEF_VIEW.test(v) ? 'chief' : /^c_/.test(v) ? 'crew' : Object.keys(ROOMS).find((r) => ROOMS[r].views.some(([x]) => x === v)) || 'inbox');
/* who picks up something you hand over */
export const takerOf = (kind) => (['job', 'lead'].includes(kind) ? 'jobs' : ['pain', 'outreach'].includes(kind) ? 'radar' : ['idea', 'learn', 'read', 'tool'].includes(kind) ? 'builder' : 'inbox');
const TAKES = { jobs: 'checks it against your resume and gets the application ready', radar: 'keeps the person and drafts a reply', builder: 'does the work on it', inbox: 'keeps it and reminds you' };
const CSP = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'">';

export function makeRooms(k) {
  const { $, $$, esc, api, toast, ago, copy, openSheet, closeSheet } = k;
  let everyone = false, act = null, crew = null, has = { resume: null, radar: null }, busy = false, at = 0, taking = [], joined = [], need = location.hash === '#marketing' ? 'marketing' : 'all'; // joined: hired while a load was on its way, so its older list must not drop them
  const face = (b, o = {}) => `<span class="bot" data-bot="${b}"${o.look ? ` data-look="${esc(o.look)}"` : ''}${o.letter ? ` data-letter="${esc(o.letter)}"` : ''} aria-hidden="true"></span>`;
  addEventListener('hashchange', () => { if (location.hash === '#marketing') { need = 'marketing'; if (k.current() === 'team') k.render(); } });
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const mine = (id) => (crew || []).find((c) => c.id === id);
  const waitingOf = (c) => c.runs.flatMap((r) => r.items.filter((x) => x.state === 'waiting').map((x) => ({ ...x, run: r })));

  const chief = makeChief(k, { face, plural, openVersion: (i) => openVersion(i), inMarketing: () => need === 'marketing', toMarketing: () => { need = 'marketing'; k.select('team'); } });

  /* ---------- what the floor knows ---------- */
  async function load(force) {
    if (busy || !k.remote() || (!force && Date.now() - at < 20_000)) return; busy = true; joined = [];
    const [a, c, r, p] = await Promise.allSettled([api('/api/activity'), api('/api/crew'), has.resume ? null : api('/api/resume'), has.radar ? null : api('/api/radar/profile')]);
    if (a.value) act = a.value; crew = c.value ? [...c.value.crew, ...joined.filter((j) => !c.value.crew.some((x) => x.id === j.id))] : crew || [];
    if (r.value) has.resume = !!r.value.resume; if (p.value) has.radar = !!p.value.profile?.offering;
    at = Date.now(); busy = false;
    const v = k.current(); if ((v === 'team' || v === 'writer' || /^c_/.test(v) || k.alone) && !document.activeElement?.closest?.('#view textarea, #view input')) k.soon();
    k.badges(); k.keep('team', { act, crew, has });
  }
  /* what this device remembers from last time, until the server answers */
  function warm(w) { if (w.team) { act ||= w.team.act; crew ||= w.team.crew; has = { ...has, ...w.team.has }; } if (w.moves) k.reach.warm(w.moves); if (w.hands) k.free.warm(w.hands); if (w.mingle) k.mingle.warm(w.mingle); if (w.relay) k.relay.warm(w.relay); if (w.penny) k.penny.warm(w.penny); if (w.patch) k.patch.warm(w.patch); if (w.site) k.site.warm(w.site); if (w.ideas) k.idea.warm(w.ideas); if (w.chief) chief.warm(w.chief); }
  /* everything that needs a yes, from everyone, in one list */
  function waiting() {
    const items = k.items(), out = [...chief.waiting()];
    for (const c of crew || []) { const w = waitingOf(c); if (w.length) out.push({ bot: 'custom', look: c.look, letter: c.name[0], who: c.name, text: w.length === 1 ? w[0].title : `${w.length} drafts to check`, go: () => k.select(c.id), n: w.length }); }
    for (const i of items) {
      if (!k.isOpen(i)) continue;
      if (k.isJob(i) && i.kit && (i.stage || 'saved') === 'saved') out.push({ bot: 'orbit', who: 'Orbit', text: `Ready to send: ${i.review?.role || i.title}`, go: () => k.openDesk(i), n: 1 });
      if (k.fuReady(i)) out.push({ bot: 'orbit', who: 'Orbit', text: `Follow-up drafted: ${i.title}`, go: () => { k.select('jobs'); k.jump(i.id); }, n: 1 });
      if (i.blog && i.blog.status !== 'published') out.push({ bot: 'writer', who: 'Writer', text: `Draft to read: ${i.blog.title}`, go: () => k.openBlog(i), n: 1 });
    }
    const people = items.filter((i) => i.kind === 'pain' && i.status === 'inbox' && !i.replied_at).length + items.filter((i) => i.kind === 'outreach' && i.outreach?.stage === 'replied').length;
    if (people) out.push({ bot: 'radar', who: 'Radar', text: `${people} ${people === 1 ? 'person' : 'people'} to look at`, go: () => k.select('radar'), n: people });
    const talk = k.mingle.waiting(), ans = k.mingle.answers(); if (talk) out.push({ bot: 'mingle', who: 'Mingle', text: ans ? `${ans} ${ans === 1 ? 'person' : 'people'} commented under your posts` : `${plural(talk, 'comment')} to check`, go: () => k.select('mingle'), n: talk });
    const chat = k.relay.waiting(); if (chat.length) out.push({ bot: 'relay', who: 'Relay', text: chat.length === 1 ? `${chat[0].kind === 'lead' ? 'New enquiry from' : 'Answer'} ${chat[0].who}` : `${chat.length} people asked something`, go: () => k.select('relay'), n: chat.length });
    const cash = k.penny.waiting(); if (cash) out.push({ bot: 'penny', who: 'Penny', text: cash.text, go: () => k.select('penny'), n: cash.n });
    const fix = k.patch.waiting(); if (fix.length) out.push({ bot: 'patch', who: 'Patch', text: fix.length === 1 ? (fix[0].wait?.kind === 'question' ? `Has a question: ${fix[0].ask.slice(0, 60)}` : `Has a change ready: ${fix[0].wait?.change?.title || fix[0].wait?.name || ''}`) : `${fix.length} jobs have a change ready`, go: () => { if (fix.length === 1) k.patch.open(fix[0].id); k.select('patch'); }, n: fix.length });
    const due = items.filter((i) => k.dueNow(i) && (takerOf(i.kind) === 'inbox' || i.remind_at)).length; // what another coworker holds is theirs, not a chore
    if (due) out.push({ bot: 'inbox', who: 'Inbox', text: `${plural(due, 'thing')} for today`, go: () => k.select('today'), n: due });
    return out;
  }
  const countFor = (room) => waiting().filter((w) => (room === 'jobs' ? w.who === 'Orbit' : room === 'crew' ? w.bot === 'custom' : w.who.toLowerCase() === room)).reduce((n, w) => n + w.n, 0);

  /* ---------- just handed over: you see who took it and where it is ---------- */
  const STEPS = { reading: 'Opening it', transcribing: 'Watching the video', thinking: 'Working out what it is', reviewing: 'Checking it against your resume', visiting: 'Reading the websites it names', making: 'Making a first version', planning: 'Planning the next steps' };
  function hand(ids) { taking = [...ids, ...taking.filter((x) => !ids.includes(x))].slice(0, 4); }
  function handCard(i) {
    const r = ROOMS[takerOf(i.kind)]; const on = k.working(i) || i._making || i._visiting; const st = i._making ? 'making' : i._visiting ? 'visiting' : i.enrich?.status || 'reading';
    const off = on && !navigator.onLine; const wait = !on && i.enrich?.status === 'partial' ? k.waitLine(i) : '';
    const done = wait ? `${i.summary && i.by !== 'rules' ? i.summary + ' ' : ''}${wait}` : i.build ? `First version made: ${i.build.name}` : i.found ? i.found.headline : k.isJob(i) && i.review ? `${i.review.verdict === 'skip' ? 'Skip this one' : 'Worth applying'}, fit ${i.review.fit_score} of 100. ${i.kit ? 'Your application is ready.' : ''}` : i.summary || i.next_action || 'Saved.';
    const go = k.isJob(i) ? ['desk', i.kit ? 'Open the application' : 'Get it ready'] : i.build ? ['open', 'Open it'] : i.kind === 'idea' ? ['make', 'Make a first version'] : !i.found && k.ai() && i.url && takerOf(i.kind) === 'builder' ? ['visit', 'Read the websites for me'] : ['see', 'See it'];
    return `<article class="hand-card r-${r.key}" data-hand="${i.id}">${face(r.bot)}<div><p class="hc-who"><b>${r.name}</b> ${off ? 'gets it when you have signal' : on ? 'is on it' : 'has it'}</p><h3>${esc(i.title)}</h3>
      ${off ? '<p class="hc-go">Kept on this phone. It goes out by itself.</p>' : on ? `<p class="hc-now"><span class="thinking">${esc(STEPS[st] || 'Working')}</span></p>${k.canPush() ? '<button class="btn small line" data-hgo="tell">Tell me when it is ready</button>' : i.shared ? '<p class="hc-go">You can go back. It keeps working.</p>' : ''}` : `<p class="hc-done">${esc(done)}</p><div class="row"><button class="btn small accent" data-hgo="${go[0]}">${go[1]}</button>${k.server()?.owner ? '<button class="btn small line" data-hgo="chief">Give Chief the whole job</button>' : ''}</div>`}</div>
      <button class="hc-x" data-hgo="x" aria-label="Put away">×</button></article>`;
  }
  function wireHands(root) {
    $$('[data-hgo]', root).forEach((b) => (b.onclick = () => {
      const i = k.byId(b.closest('[data-hand]').dataset.hand); const a = b.dataset.hgo; if (a === 'x' || !i) { taking = taking.filter((x) => x !== i?.id); return k.render(); }
      if (a === 'tell') return (async () => { await k.enablePush(); if (!k.canPush()) { i.shared = true; k.put(i); refreshHand(i.id); } })(); // a shared thing sends a "Ready" notification
      if (a === 'chief') return chief.from(i); if (a === 'desk') return k.openDesk(i); if (a === 'open') return openVersion(i); if (a === 'make') return make(i); if (a === 'visit') return visit(i);
      k.select(i.found || takerOf(i.kind) === 'builder' ? 'library' : 'today'); k.jump(i.id);
    }));
  }
  const refreshHand = (id) => { const el = $(`[data-hand="${CSS.escape(id)}"]`); const i = k.byId(id); if (!el || !i) return; const t = document.createElement('div'); t.innerHTML = handCard(i); mountBots(t); el.replaceWith(t.firstElementChild); wireHands($('#view')); };

  /* ---------- the team floor ---------- */
  const START = { jobs: ['Give Orbit your resume', 'has it, it checks new roles every morning'], radar: ['Tell Radar what you offer', ''], builder: ['Give Builder an idea', ''], writer: ['Give Writer a topic', ''], mingle: ['Tell Mingle your topics', ''], relay: ['Make your first bot', ''], penny: ['Give Penny a chat', ''], patch: ['Give Patch a job', ''], inbox: ['Open your day', ''] };
  const ONE = { penny: 'Reads WhatsApp chats you export. Finds who still owes you, who was never answered and who is due to order again.', patch: 'Finds out why a build failed, fixes code, checks websites. Works in GitHub, Vercel, Supabase, Notion and more.', relay: 'Makes bots for Discord, Telegram, WhatsApp, Slack and your website. They answer people from your notes.', mingle: 'Finds posts worth answering, writes the comment, and brings back what people say under yours.', jobs: 'Finds roles you fit, tailors your resume and gets each application ready.', radar: 'Finds people asking for what you do, and drafts a reply that helps first.', builder: 'Turns an idea into something people can open. Reads the websites a reel talks about.', writer: 'Drafts posts in your voice from questions people really ask.', inbox: 'Morning brief, reminders in plain words, starred email turned into tasks.' };
  function teamView() {
    const wait = waiting(); const h = new Date().getHours(); const hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    const fresh = !k.items().length && !(crew || []).length && !wait.length; const hands = taking.map(k.byId).filter(Boolean);
    const who = NEEDS.find((n) => n[0] === need)[2], owner = k.server()?.owner, mkt = need === 'marketing';
    const okList = wait.length ? `<ul class="oks">${wait.slice(0, 7).map((w, n) => `<li><button data-ok="${n}">${face(w.bot, w)}<span><b>${esc(w.who)}</b>${esc(w.text)}</span><i aria-hidden="true">→</i></button></li>`).join('')}</ul>` : ''; const next = mkt || (fresh && !hands.length) ? '' : k.reach.movesBlock(okList, wait.reduce((n, w) => n + w.n, 0));
    const cardOf = (r) => {
      const a = act?.coworkers.find((c) => c.key === r.key); const set = r.key === 'jobs' ? has.resume : r.key === 'radar' ? has.radar : r.key === 'inbox' ? true : r.key === 'mingle' ? k.mingle.ready() : r.key === 'relay' ? k.relay.ready() : r.key === 'penny' ? k.penny.ready() : r.key === 'patch' ? k.patch.ready() : k.items().some((i) => (r.key === 'builder' ? i.build || i.found || i.kind === 'idea' : i.blog));
      const line = a?.last ? `${esc(a.last.text)} <time>${esc(ago(a.last.at))}</time>` : esc(ONE[r.key]);
      return `<article class="mate r-${r.key}"><button class="mate-in" data-mate="${r.key}"><span class="mate-b">${face(r.bot)}</span><span class="mate-t"><b>${r.name}</b><em>${r.role}</em></span><span class="mate-l">${line}</span><span class="mate-go${set === false ? '' : ' plain'}">${set === false ? START[r.key][0] : 'Open'}</span></button>${a && !['builder', 'relay', 'penny', 'patch'].includes(r.key) ? `<label class="cw-sw" title="${a.on ? 'Working' : 'Stopped'}"><input type="checkbox" role="switch" data-on="${r.key}" ${a.on ? 'checked' : ''} aria-label="${r.name} works on its own"><span></span></label>` : ''}</article>`;
    };
    const cards = who ? Object.values(ROOMS).filter((r) => who.includes(r.key)).map(cardOf).join('') : LOOP.map(([, name, what, list]) => `<h3 class="mates-h">${name} <span>${what}</span></h3>${list.map((x) => cardOf(ROOMS[x])).join('')}`).join('') + '<h3 class="mates-h">Your own <span>made for your work</span></h3>';
    const own = (crew || []).map((c) => `<article class="mate r-own lk-${esc(c.look)} ${c.on ? '' : 'off'}"><button class="mate-in" data-mate="${c.id}"><span class="mate-b">${face('custom', { look: c.look, letter: c.name[0] })}</span><span class="mate-t"><b>${esc(c.name)}</b><em>${esc(c.role)}</em></span><span class="mate-l">${c.runs[0] ? `${esc(c.runs[0].summary)} <time>${esc(ago(c.runs[0].at))}</time>` : esc(c.job)}</span><span class="mate-go">${waitingOf(c).length ? plural(waitingOf(c).length, 'draft') + ' ready' : c.on ? 'Give it work' : 'Stopped'}</span></button></article>`).join('');
    const front = k.idea.box(), wide = need !== 'all' || !front || everyone; // the idea box comes first; who does what is there for whoever wants to look
    return `${front || k.share.bar()}${hands.length ? `<section class="hands" aria-label="Just handed over" aria-live="polite">${hands.map(handCard).join('')}</section>` : ''}
      ${mkt || (front && !next && !okList) ? '' : fresh && !hands.length ? k.share.first(face)
        : `<section class="floor-top${front ? ' id-ok' : ''}"><h2>${hello}. ${next ? 'Start here.' : !wait.length ? 'Your team is at work.' : wait.every((w) => w.bot === 'inbox') ? 'Here is today.' : wait.reduce((n, w) => n + w.n, 0) === 1 ? 'One thing is ready.' : 'These are ready.'}</h2></section>
      ${next || okList}
      ${k.free.strip()}`}
      ${mkt || (front && !k.site.any()) ? '' : k.site.card()}
      ${front && !k.idea.any() ? '' : k.share.tip()}
      ${front ? `<details class="id-all" ${wide ? 'open' : ''}><summary><span class="fs">${['orbit', 'radar', 'builder', 'writer', 'patch'].map((b) => face(b)).join('')}</span><span>Everyone on your team</span><span>Go to one of them yourself</span></summary>${mkt || k.site.any() ? '' : k.site.card()}` : ''}
      <section class="floor" aria-label="Your team"><div class="needs" role="group" aria-label="What do you need done?">${NEEDS.map(([v, l]) => `<button data-need="${v}" aria-pressed="${v === need}">${l}</button>`).join('')}</div>${mkt && owner ? chief.marketing() : `${mkt ? '' : ''}<div class="mates">${owner && !who ? chief.card() : ''}${cards}${who ? '' : own}
        <article class="mate r-hire"><button class="mate-in" data-mate="hire"><span class="mate-b">${face('custom')}</span><span class="mate-t"><b>Hire someone new</b><em>Made for your work</em></span><span class="mate-l">Say what you want off your plate, in your own words. It is ready in about a minute.</span><span class="mate-go">Describe the job</span></button></article></div>`}</section>${front ? '</details>' : ''}
      ${act?.items.length ? `<details class="log"><summary>What they did <span>${act.items.length}</span></summary><ul>${act.items.slice(0, 30).map((x) => `<li><time>${esc(ago(x.at))}</time><b>${esc(x.name || act.coworkers.find((c) => c.key === x.who)?.name || '')}</b><span>${esc(x.text)}</span></li>`).join('')}</ul></details>` : ''}
      ${k.remote() ? '' : '<p class="sheet-note">Your team needs an account.</p>'}`;
  }
  function wireTeam(root) {
    load(); k.idea.wireBox(root); $('.id-all', root)?.addEventListener('toggle', (e) => { everyone = e.target.open; }); k.free.wire(root); k.mingle.load(); k.relay.load(); k.penny.load(); k.patch.load(); k.site.wireCard(root); if (k.server()?.owner) { chief.load(); if (need === 'marketing') chief.wireMarketing(root); } $$('[data-need]', root).forEach((b) => (b.onclick = () => { need = b.dataset.need; k.render(); $(`[data-need="${need}"]`)?.focus(); })); wireHands(root); k.reach.wireMoves(root); k.share.wire(root); const wait = waiting();
    $$('[data-ok]', root).forEach((b) => (b.onclick = () => wait[+b.dataset.ok].go()));
    $$('[data-mate]', root).forEach((b) => (b.onclick = () => {
      const w = b.dataset.mate; if (w === 'chief') return k.select('chief'); if (w === 'jobs' && has.resume === false) return (location.href = '/orbit/resume.html');
      if (w === 'radar' && has.radar === false) { k.select('radar'); return k.radarSetup(); }
      k.select({ builder: 'ideas', inbox: 'today' }[w] || w); if (w === 'builder' && !k.items().some((i) => i.kind === 'idea')) k.focusCapture();
    }));
    $$('[data-on]', root).forEach((x) => (x.onchange = () => toggle(x)));
  }
  async function toggle(x) {
    const on = x.checked, w = x.dataset.on;
    try {
      if (w === 'jobs') { const p = (await api('/api/jobs/prefs')).prefs; await api('/api/jobs/prefs', { method: 'PUT', body: JSON.stringify({ ...p, on }) }); }
      else await api('/api/agent/settings', { method: 'PUT', body: JSON.stringify({ [{ radar: 'radar_auto', inbox: 'brief_on', writer: 'blog_auto', mingle: 'mingle_on' }[w]]: on }) });
      const a = act?.coworkers.find((c) => c.key === w); if (a) a.on = on; toast(on ? `${ROOMS[w].name} works on its own again.` : `${ROOMS[w].name} has stopped. It works only when you ask.`);
    } catch (e) { x.checked = !on; toast(e.message); }
  }

  /* ---------- the top of each room ---------- */
  function head(view) {
    const r = ROOMS[roomOf(view)]; if (!r) return ''; const items = k.items();
    const seg = r.views.length > 1 ? `<div class="segs" role="tablist" aria-label="${r.name}">${r.views.map(([v, l]) => `<button role="tab" aria-selected="${v === view}" data-seg="${v}">${l}</button>`).join('')}</div>` : '';
    if (r.key === 'jobs') {
      const jobs = items.filter((i) => k.isJob(i) && i.status !== 'archived'); const n = (s) => jobs.filter((i) => (i.stage || 'saved') === s).length;
      return `<header class="room rm-jobs">${face('orbit')}<div class="rm-t"><h2>Jobs</h2><p>Orbit brings you roles you fit and gets each application ready. You press Submit.</p></div>
        <ol class="track" aria-label="Your applications">${[['saved', 'Ready'], ['applied', 'Applied'], ['interview', 'Interview'], ['offer', 'Offer']].map(([s, l]) => `<li class="${n(s) ? 'on' : ''}"><b>${n(s)}</b><span>${l}</span></li>`).join('')}</ol>
        <div class="rm-a"><a class="btn small line" href="/orbit/resume.html">Your resume</a></div></header>`;
    }
    if (r.key === 'radar') {
      const finds = items.filter((i) => (i.kind === 'pain' || i.kind === 'outreach') && i.status !== 'archived').slice(0, 24);
      const spot = (id, s) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; const a = (h % 360) * Math.PI / 180, d = 26 + (3 - Math.min(3, s || 1)) * 18 + (h >> 9) % 16; return [100 + Math.cos(a) * d, 100 + Math.sin(a) * d]; };
      const dots = finds.map((i) => { const s = i.enrich?.radar?.severity || 2; const [x, y] = spot(i.id, s); return `<circle class="${i.replied_at ? 'old' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${2.4 + s}" data-blip="${esc(i.id)}"><title>${esc(i.text || i.title)}</title></circle>`; }).join('');
      return `<header class="room rm-radar"><svg class="scope" viewBox="0 0 200 200" role="img" aria-label="${finds.length} people on the radar; the closer to the centre, the stronger the need"><defs><linearGradient id="swp" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="1" stop-color="#FFFFFF" stop-opacity=".55"/></linearGradient></defs>
        <g fill="none" stroke="#fff" stroke-opacity=".32"><circle cx="100" cy="100" r="94"/><circle cx="100" cy="100" r="64"/><circle cx="100" cy="100" r="34"/><path d="M6 100h188M100 6v188"/></g><path class="sweep" d="M100 100 L100 6 A94 94 0 0 1 166 33 Z" fill="url(#swp)"/><g class="blips">${dots}</g></svg>
        <div class="rm-t">${face('radar')}<h2>People who ask</h2><p>${finds.length ? `${plural(finds.length, 'person').replace('persons', 'people')} on Radar. Closest to the centre needs help most.` : 'Radar is listening. Tell it what you offer, then scan.'}</p></div></header>`;
    }
    if (r.key === 'builder') return `<header class="room rm-builder">${face('builder')}<div class="rm-t"><h2>First versions</h2><p>${view === 'ideas' ? 'Give Builder an idea in a sentence. It comes back with something people can open and try.' : 'Share a reel or a link. It opens the websites, reads them and tells you which one to use.'}</p></div>${seg}</header>`;
    if (r.key === 'inbox') { const d = new Date(); return `<header class="room rm-inbox"><div class="leaf"><b>${d.getDate()}</b><span>${d.toLocaleDateString('en-IN', { month: 'short' })}</span><em>${d.toLocaleDateString('en-IN', { weekday: 'long' })}</em></div><div class="rm-t"><h2>Your day</h2><p>Inbox keeps track of it. Type "call Ravi tomorrow 5pm" and it reminds you.</p></div>${face('inbox')}${seg}</header>`; }
    return '';
  }
  function wireHead(root) {
    $$('[data-seg]', root).forEach((b) => (b.onclick = () => k.select(b.dataset.seg)));
    $$('[data-blip]', root).forEach((b) => (b.onclick = () => k.jump(b.dataset.blip)));
  }

  /* ---------- Writer's desk ---------- */
  let gsc = null, gscAt = 0; const loadGsc = async (now) => { if (!k.remote() || (!now && Date.now() - gscAt < 60_000)) return; gscAt = Date.now(); try { gsc = await api('/api/console', now ? { method: 'POST', body: '{}' } : undefined); if (k.current() === 'writer') k.soon(); } catch (x) { if (now) toast(x.message); } };
  /* what Google says about the articles */
  function google() {
    if (!gsc || (!gsc.on && !gsc.can)) return ''; if (!gsc.on) return '<section class="gsc"><h3>See what people search</h3><button class="btn accent" id="gs-on">Connect Google Search</button></section>'; if (gsc.bad && !gsc.site) return `<section class="gsc"><h3>Google Search</h3><p class="rp-bad">${esc(gsc.bad)}</p><button class="btn small line" id="gs-now">Try again</button></section>`; if (!gsc.site) return `<section class="gsc"><h3>Google Search</h3><p>${gsc.none ? 'This Google account has no site in Search Console.' : 'Reading the numbers.'}</p><button class="btn small line" id="gs-now">Look now</button></section>`;
    const xs = gsc.days || [], top = Math.max(1, ...xs.map((x) => x[2])), pt = (v, i) => `${((i / Math.max(1, xs.length - 1)) * 600).toFixed(1)} ${(116 - (v / top) * 106).toFixed(1)}`, line = xs.map((x, i) => pt(x[2], i)).join('L');
    return `<section class="gsc"><h3>Google, last 30 days</h3><ul class="nums"><li><b>${gsc.seen}</b><span>times seen</span></li><li><b>${gsc.clicks}</b><span>clicks</span></li><li><b>${(gsc.pages || []).length}</b><span>pages found</span></li></ul>${xs.length > 1 ? `<svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label="Times seen, day by day"><path d="M${line}L600 120L0 120Z" fill="var(--c1, #6D3FE0)" opacity=".14"/><path d="M${line}" fill="none" stroke="var(--c1, #6D3FE0)" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>` : ''}
      ${gsc.chances?.length ? `<table><thead><tr><th>Write about</th><th>Seen</th><th>Place</th><th></th></tr></thead><tbody>${gsc.chances.slice(0, 6).map((c, n) => `<tr><td>${esc(c.q)}</td><td>${c.seen}</td><td>${c.place}</td><td><button class="btn small line" data-gsq="${n}">Write</button></td></tr>`).join('')}</tbody></table>` : ''}</section>`;
  }
  const rank = (b) => { const p = b.url && gsc?.pages?.find((x) => x.url.replace(/\/$/, '') === b.url.replace(/\/$/, '')); return p ? `, ${plural(p.clicks, 'click')} this week, place ${Math.round(p.place)}` : ''; };
  function writerView() {
    const items = k.items(); const posts = items.filter((i) => i.blog && i.status !== 'archived'); const asks = items.filter((i) => i.kind === 'pain' && i.enrich?.radar?.blog_title && !i.blog && i.status !== 'archived').slice(0, 4);
    return `<header class="room rm-writer">${face('writer')}<div class="rm-t"><h2>Articles</h2><p>One idea in. One article out.</p></div>
      <form class="topic" id="w-form"><label for="w-topic">What should it write about?</label><textarea id="w-topic" rows="2" maxlength="600" placeholder="Why I stopped using spreadsheets for orders"></textarea><button class="btn accent" ${k.ai() ? '' : 'disabled'}>Write it</button></form></header>${google()}
      ${posts.length ? `<div class="sheets">${posts.map((i) => { const b = i.blog; const first = (b.markdown || '').replace(/^---[\s\S]*?\n---/, '').replace(/[#*`>_]/g, '').trim().slice(0, 190); return `<button class="ms" data-post="${esc(i.id)}"><em>${b.status === 'published' ? 'Published' + rank(b) : 'Draft'}</em><b>${esc(b.title)}</b><span>${esc(first)}…</span></button>`; }).join('')}</div>${posts.some((i) => i.blog.status === 'published') ? `<section class="w-asks"><h3>Take what is live to more places</h3><ul>${posts.filter((i) => i.blog.status === 'published').slice(0, 6).map((i) => `<li><span>${esc(i.blog.title)}<small>${plural(1 + Object.keys(i.blog.shared || {}).length, 'place')} so far</small></span><button class="btn small line" data-spread="${esc(i.id)}">Medium, DEV and more</button></li>`).join('')}</ul></section>` : ''}` : '<p class="ms-none">No posts yet. The first one takes about a minute.</p>'}
      ${asks.length ? `<section class="w-asks"><h3>Questions people asked this week</h3><ul>${asks.map((i) => `<li><span>${esc(i.enrich.radar.blog_title)}<small>from ${esc(i.enrich.radar.where || i.source || 'Radar')}</small></span><button class="btn small line" data-write="${esc(i.id)}">Write this</button></li>`).join('')}</ul></section>` : ''}`;
  }
  function wireWriter(root) {
    load(); loadGsc(); if ($('#gs-on', root)) $('#gs-on', root).onclick = () => k.gmailSetup(); if ($('#gs-now', root)) $('#gs-now', root).onclick = (e) => { e.currentTarget.disabled = true; loadGsc(true); };
    $$('[data-gsq]', root).forEach((b) => (b.onclick = async () => { const i = await k.newItem(gsc.chances[+b.dataset.gsq].q, 'idea', ['post']); k.writeBlog(i, b); }));
    $('#w-form', root).onsubmit = async (e) => { e.preventDefault(); const v = $('#w-topic', root).value.trim(); if (v.length < 6) return $('#w-topic', root).focus(); const b = $('button', e.target); const i = await k.newItem(v, 'idea', ['post']); k.writeBlog(i, b); };
    $$('[data-post]', root).forEach((b) => (b.onclick = () => k.openBlog(k.byId(b.dataset.post))));
    $$('[data-spread]', root).forEach((b) => (b.onclick = () => k.reach.spread(k.byId(b.dataset.spread))));
    $$('[data-write]', root).forEach((b) => (b.onclick = () => k.writeBlog(k.byId(b.dataset.write), b)));
  }

  /* ---------- the ones they made ---------- */
  const BY = { you: 'you asked', 'the clock': 'on schedule', 'another app': 'another app asked' };
  function draftHtml(x, r) {
    if (x.state !== 'waiting') return `<li class="dr ${x.state}"><p class="dr-s">${x.state === 'approved' ? `You approved this${x.edited ? ', with your changes' : ''}` : 'You turned this down'} ${esc(ago(x.decided_at))}</p><details><summary>${esc(x.title)}</summary><p class="dr-x">${esc(x.text)}</p>${x.state === 'approved' ? `<button class="btn small line" data-dc="${x.id}">Copy again</button>` : ''}</details></li>`;
    return `<li class="dr" data-d="${x.id}" data-r="${r.id}"><label for="t-${x.id}">${esc(x.title)}</label><textarea id="t-${x.id}" rows="${Math.min(14, Math.max(4, Math.ceil(x.text.length / 62) + x.text.split('\n').length - 1))}">${esc(x.text)}</textarea>${x.why ? `<p class="dr-w">Why: ${esc(x.why)}</p>` : ''}
      <div class="row"><button class="btn small accent" data-v="approve">Approve and copy</button>${x.to && k.server()?.drafts ? '<button class="btn small line" data-v="gmail">Approve, put in Gmail drafts</button>' : x.to && k.server()?.sends ? `<button class="btn small line" data-v="send">Approve and send to ${esc(x.to)}</button>` : ''}<button class="btn small line" data-v="reject">Not this</button></div>
      <div class="teach"><label for="l-${x.id}">Teach it something for next time (optional)</label><input id="l-${x.id}" maxlength="240" placeholder="Shorter. Always mention free delivery."></div></li>`;
  }
  function crewView(id) {
    const c = mine(id); if (!c) return `<p class="ms-none">${crew ? 'This coworker is not on your team any more.' : 'Opening…'}</p>`;
    return `<header class="room rm-own lk-${esc(c.look)}">${face('custom', { look: c.look, letter: c.name[0] })}<div class="rm-t"><h2>${esc(c.name)}</h2><p><b>${esc(c.role)}</b>. ${esc(c.job)}</p><p class="own-w">${c.on ? esc(whenText(c.when)) : 'Stopped'}</p></div>
        <button class="stop ${c.on ? '' : 'go'}" data-c="stop">${c.on ? 'Stop' : 'Start again'}</button></header>
      ${c.on ? `<form class="givebox" id="c-work"><label for="c-in">${esc(c.input_hint)}</label><textarea id="c-in" rows="4" maxlength="12000"></textarea><div class="row"><button class="btn accent">Give it to ${esc(c.name)}</button>${c.watch.length ? '<button class="btn line" type="button" data-c="now">Check the pages now</button>' : ''}</div></form>` : ''}
      <section class="runs"><h3>Work record</h3>${c.runs.length ? c.runs.map((r) => `<article class="run"><p class="run-h"><time>${esc(ago(r.at))}</time><span>${esc(BY[r.by] || r.by)}</span></p><p class="run-s">${esc(r.summary)}</p>
        ${r.items.length ? `<ul class="drs">${r.items.map((x) => draftHtml(x, r)).join('')}</ul>` : ''}${r.questions.length ? `<div class="run-q"><b>${esc(c.name)} asks</b><ul>${r.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul><button class="btn small line" data-c="edit">Answer in its notes</button></div>` : ''}
        ${r.read.length || r.input ? `<details class="run-d"><summary>What it was given and read</summary>${r.input ? `<p class="dr-x">${esc(r.input)}</p>` : ''}${r.read.length ? `<ul>${r.read.map((x) => `<li>${x.ok ? `Read ${esc(x.url)}${x.changed ? '' : ' (no change)'}` : `Could not read ${esc(x.url)}: ${esc(x.error)}`}</li>`).join('')}</ul>` : ''}</details>` : ''}</article>`).join('') : `<p class="ms-none">No work yet.</p>`}</section>
      <section class="jd-card"><h3>Job description</h3><div class="h-two"><div><h4>Does</h4><ul class="y">${c.does.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div><div><h4>Never</h4><ul class="n">${c.never.map((x) => `<li>${esc(x)}</li>`).join('')}<li>${esc(c.always)}</li></ul></div></div>
        ${c.rules.length ? `<h4>What you taught it</h4><ul class="y">${c.rules.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        <p class="stop-t">${c.stop_tested_at ? `Stop button tested ${esc(ago(c.stop_tested_at))}: it was given work while stopped, and refused.` : 'Stop button not tested yet.'} <button class="linkish" data-c="test">Test it now</button></p>
        <div class="row"><button class="btn small line" data-c="edit">Change the job</button><button class="btn small line" data-c="hook">Connect another app</button><button class="linkish danger" data-c="bye">Let ${esc(c.name)} go</button></div></section>`;
  }
  function wireCrew(root, id) {
    load(); const c = mine(id); if (!c) return; const url = '/api/crew/' + id; const again = async () => { at = 0; await load(true); k.render(); };
    const work = async (btn, input) => { const was = btn.textContent; btn.disabled = true; btn.innerHTML = '<span class="thinking">Working</span>'; try { const { run } = await api(url + '/run', { method: 'POST', body: JSON.stringify({ input }) }); const ta = $('#c-in', root); if (ta) ta.value = ''; document.activeElement?.blur(); toast(run.items.length ? `${plural(run.items.length, 'draft')} for you to check.` : run.summary); await again(); } catch (x) { toast(x.message); btn.disabled = false; btn.textContent = was; } };
    if ($('#c-work', root)) $('#c-work', root).onsubmit = (e) => { e.preventDefault(); const v = $('#c-in', root).value.trim(); if (!v) return $('#c-in', root).focus(); work($('button', e.target), v); };
    $$('[data-v]', root).forEach((b) => (b.onclick = async () => {
      const li = b.closest('[data-d]'); const txt = $('textarea', li).value; const v = b.dataset.v; const x = c.runs.flatMap((r) => r.items).find((y) => y.id === li.dataset.d);
      if (v === 'send' && !confirm(`Send this email to ${x.to} now?`)) return; if (!['reject', 'send'].includes(v)) copy(txt, 'Approved and copied'); b.disabled = true;
      try {
        await api(`${url}/items/${li.dataset.r}/${li.dataset.d}`, { method: 'POST', body: JSON.stringify({ act: v === 'reject' ? 'reject' : 'approve', text: txt, teach: $('.teach input', li).value.trim() || undefined }) });
        if (v === 'gmail') { await api('/api/gmail/draft', { method: 'POST', body: JSON.stringify({ to: x.to, subject: x.subject || x.title, body: txt }) }); toast('Approved. It is in your Gmail drafts.'); }
        if (v === 'send') { await api('/api/gmail/send', { method: 'POST', body: JSON.stringify({ to: x.to, subject: x.subject || x.title, body: txt }) }); toast(`Sent to ${x.to}.`); }
        document.activeElement?.blur(); await again();
      } catch (e) { toast(e.message); b.disabled = false; }
    }));
    $$('[data-dc]', root).forEach((b) => (b.onclick = () => copy(c.runs.flatMap((r) => r.items).find((y) => y.id === b.dataset.dc).text)));
    $$('[data-c]', root).forEach((b) => (b.onclick = async () => {
      const a = b.dataset.c;
      try {
        if (a === 'now') return work(b, '');
        if (a === 'stop') { await api(url, { method: 'PUT', body: JSON.stringify({ on: !c.on }) }); toast(c.on ? `${c.name} has stopped.` : `${c.name} is back.`); return again(); }
        if (a === 'test') { const r = await api(url + '/stop-test', { method: 'POST' }); toast(r.refused ? `Tested. ${c.name} was given work while stopped and refused.` : 'The test failed. Tell Somesh.'); return again(); }
        if (a === 'bye') { if (!confirm(`Let ${c.name} go? Its work record is deleted too and cannot be brought back.`)) return; await api(url, { method: 'DELETE' }); crew = crew.filter((x) => x.id !== id); k.select('team'); return toast(`${c.name} has left.`); }
        if (a === 'edit') return openSheet(`<h3 class="sheet-title">${esc(c.name)}'s job</h3><div class="h-form">${jobForm(c)}</div><div class="row"><button class="btn accent" id="c-save">Save</button></div>`, (s) => { wireJobForm(s); $('#c-save', s).onclick = async () => { try { const { id: _, runs, on, ...body } = readJobForm(s, c); await api(url, { method: 'PUT', body: JSON.stringify(body) }); closeSheet(); toast('Saved. It works this way from now on.'); await again(); } catch (e) { toast(e.message); } }; });
        if (a === 'hook') { const h = await api(url + '/hook'); const body = JSON.stringify({ coworker: h.coworker, text: 'the work' }); openSheet(`<h3 class="sheet-title">Hand ${esc(c.name)} work from another app</h3><p class="sheet-note">Send a web request with these. The draft lands here.</p>
          <div class="kv"><span>POST to</span><code>${esc(h.endpoint)}</code><button class="pact" data-h="endpoint">Copy</button></div><div class="kv"><span>x-orbit-key</span><code>${esc(h.key.slice(0, 9))}…</code><button class="pact" data-h="key">Copy</button></div><div class="kv"><span>JSON</span><code>${esc(body)}</code><button class="pact" data-h="body">Copy</button></div><p class="sheet-note">Keep it private.</p>`, (s) => $$('[data-h]', s).forEach((y) => (y.onclick = () => copy({ ...h, body }[y.dataset.h])))); }
      } catch (e) { toast(e.message); }
    }));
  }
  const hired = async (draft) => { const r = await api('/api/crew', { method: 'POST', body: JSON.stringify(draft) }); crew = [...(crew || []), r.coworker]; joined.push(r.coworker); at = 0; return r; };
  function hireView() { return `<section class="hire-room"><button class="linkish" data-seg="team">← Your team</button><div id="hire-box"></div></section>`; }
  function wireHire(root) {
    wireHead(root); const start = sessionStorage.getItem('acw.job') || ''; sessionStorage.removeItem('acw.job');
    mountHire($('#hire-box', root), { start, api: (p, b) => api(p, { method: 'POST', body: JSON.stringify(b) }), hire: async (d) => { const r = await hired(d); k.select(r.coworker.id); toast(r.stop_works ? `${r.coworker.name} joined. Its stop button is already tested.` : `${r.coworker.name} joined.`); } });
  }
  /* someone designed a coworker on /hire/ before they had an account */
  async function adopt() { let d; try { d = JSON.parse(localStorage.getItem('acw.draft') || 'null'); } catch { d = null; } if (!d || !k.remote()) return; localStorage.removeItem('acw.draft'); try { const r = await hired(d); k.select(r.coworker.id); toast(`${r.coworker.name} is on your team.`); } catch (e) { toast(e.message); } }

  /* ---------- Builder: made pages and visited websites ---------- */
  function buildBlock(i) {
    if (!k.ai() || (!['idea', 'note'].includes(i.kind) && !i.build && !i._making)) return ''; const b = i.build;
    if (i._making) return `<section class="made busy"><span class="thinking">${b ? 'Changing it' : 'Making a first version'}</span><p>One to two minutes.</p></section>`;
    if (!b) return `<section class="made none"><button class="btn accent" data-act="b-make">Make a first version</button><p>A page people can open and try, not a description of one.</p></section>`;
    return `<section class="made"><div class="made-h"><b>${esc(b.name)}</b><span>version ${b.n}</span></div><div class="row"><button class="btn small accent" data-act="b-open">Open it</button><button class="btn small line" data-act="b-share">${b.open ? 'Copy the link' : 'Share a link'}</button>${b.open ? '<button class="linkish" data-act="b-close">Stop sharing</button>' : ''}</div>
      <div class="made-2"><div><h4>Works</h4><ul class="y">${b.works.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>${b.pretend.length ? `<div><h4>Not real yet</h4><ul class="n">${b.pretend.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>
      ${b.next.length ? `<h4>Next</h4><ol>${b.next.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}<div class="chg"><label for="ch-${i.id}">Change something</label><input id="ch-${i.id}" data-act="b-want" maxlength="800" placeholder="Make it Hindi. Add a total at the bottom."><button class="btn small line" data-act="b-change">Change it</button></div></section>`;
  }
  function foundBlock(i) {
    if (i._visiting) return '<section class="made busy"><span class="thinking">Reading the websites</span><p>About a minute.</p></section>'; const f = i.found; if (!f) return '';
    return `<section class="found"><p class="fd-h">${esc(f.headline)}</p>${f.pick ? `<p class="fd-p"><b>Start with ${esc(f.pick)}.</b> ${esc(f.pick_why)}</p>` : ''}
      <ul class="fd-t">${f.things.map((t) => (t.read ? `<li class="${t.name === f.pick ? 'pick' : ''}"><a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">${esc(t.name)}</a><span>${esc(t.what)}</span><em${/not shown|unknown/i.test(t.cost) ? ' class="nil"' : ''}>${esc(t.cost)}</em>${t.for_you ? `<small>${esc(t.for_you)}</small>` : ''}</li>` : `<li class="un"><b>${esc(t.name)}</b><span>${esc(t.what)}</span><em>Its website did not open for me</em></li>`)).join('')}</ul>
      ${f.made.map((m, n) => `<details class="fd-m" ${n ? '' : 'open'}><summary>${esc(m.title)}</summary><p class="dr-x">${esc(m.text)}</p><button class="btn small line" data-act="f-copy" data-n="${n}">Copy</button></details>`).join('')}
      ${f.steps.length ? `<h4>Your part</h4><ol>${f.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}</section>`;
  }
  const show = (i) => { k.refreshCard(i.id); refreshHand(i.id); mountBots(); };
  async function make(i, change) { if (i._making) return; i._making = true; show(i); try { i.build = await api(`/api/items/${i.id}/make`, { method: 'POST', body: JSON.stringify({ change: change || undefined }) }); i._making = false; show(i); openVersion(i); } catch (x) { i._making = false; show(i); toast(x.message); } }
  async function visit(i) { if (i._visiting) return; i._visiting = true; show(i); try { i.found = await api(`/api/items/${i.id}/visit`, { method: 'POST' }); } catch (x) { toast(x.message); } i._visiting = false; show(i); }
  async function openVersion(i) {
    let v; try { v = await api(`/api/items/${i.id}/version`); } catch (x) { return toast(x.message); }
    const d = $('#maker'); $('#maker-t').textContent = i.build?.name || i.title; const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts allow-modals'); f.title = i.build?.name || 'First version'; f.srcdoc = /<head[^>]*>/i.test(v.html) ? v.html.replace(/<head[^>]*>/i, (h) => h + CSP) : v.html.replace(/<html[^>]*>/i, (h) => h + '<head>' + CSP + '</head>');
    $('#maker-f').replaceChildren(f); $('#maker-share').onclick = () => shareIt(i); if (!d.open) d.showModal();
  }
  async function shareIt(i, open = true) {
    try {
      i.build = await api(`/api/items/${i.id}/share`, { method: 'POST', body: JSON.stringify({ open }) }); show(i); if (!open) return toast('The link is switched off.');
      const url = (k.base() || location.origin) + i.build.path; if (navigator.share && matchMedia('(max-width: 760px)').matches) { try { await navigator.share({ title: i.build.name, url }); return; } catch { /* closed the share sheet: copy instead */ } }
      copy(url, 'Link copied. Anyone who has it can open this');
    } catch (x) { toast(x.message); }
  }
  function builderAct(a, i, el) {
    if (a === 'b-make') return make(i); if (a === 'b-open') return openVersion(i); if (a === 'b-share') return shareIt(i); if (a === 'b-close') return shareIt(i, false); if (a === 'f-visit') return visit(i);
    if (a === 'f-copy') return copy(i.found.made[+el.dataset.n].text);
    if (a === 'b-change') { const t = el.parentElement.querySelector('input'); return t.value.trim() ? make(i, t.value.trim()) : t.focus(); }
  }

  const route = (text, triaged) => { const t = triaged?.[0]; if (!t) return ''; const r = ROOMS[takerOf(t.kind)]; return `${r.name} ${TAKES[r.key]}`; };
  return {
    load, warm, adopt, dock: () => chief.dock(), hand, refreshHand, route, countFor, head, wireHead, buildBlock, foundBlock, builderAct, make, visit,
    crew: () => crew || [], toggle, activity: () => act || { coworkers: [], items: [] }, waits: (room) => waiting().filter((w) => (room === 'jobs' ? w.who === 'Orbit' : w.who.toLowerCase() === room)),
    view(v) { return CHIEF_VIEW.test(v) ? chief.view(v) : v === 'team' ? teamView() : v === 'writer' ? writerView() : v === 'mingle' ? k.mingle.view() : v === 'relay' ? k.relay.view() : v === 'penny' ? k.penny.view() : v === 'patch' ? k.patch.view() : v === 'site' ? k.site.view() : v === 'idea' ? k.idea.view() : v === 'hire' ? hireView() : crewView(v); },
    wire(v, root) { mountBots(root); if (CHIEF_VIEW.test(v)) chief.wire(v, root); else if (v === 'team') wireTeam(root); else if (v === 'writer') wireWriter(root); else if (v === 'mingle') k.mingle.wire(root); else if (v === 'relay') k.relay.wire(root); else if (v === 'penny') k.penny.wire(root); else if (v === 'patch') k.patch.wire(root); else if (v === 'site') k.site.wire(root); else if (v === 'idea') k.idea.wire(root); else if (v === 'hire') wireHire(root); else wireCrew(root, v); },
    chief,
    owns: (v) => CHIEF_VIEW.test(v) || ['team', 'writer', 'mingle', 'relay', 'penny', 'patch', 'site', 'idea', 'hire'].includes(v) || /^c_/.test(v), mount: mountBots,
  };
}
