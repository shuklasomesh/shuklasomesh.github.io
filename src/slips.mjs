// A slip is one piece of work in one sentence. It goes from coworker to coworker, and from person to person.
// /slip/ shows the ready ones, and any slip somebody passes on: the sentence travels in the part of the address after #, which is
// never sent to a server. So nothing is stored here, and nobody but the two people sees it.
import { brandPage } from './brand.mjs';
import { esc } from './markdown.mjs';
import { bot, PAL } from '../site/static/orbit/bots.js';
import { work, WORK_CSS } from './works.mjs';

/* job: what a person can really say today. who: the coworkers it goes through, in order */
export const SLIPS = [
  { job: 'Tell people on Reddit, X and LinkedIn about my tiffin counter', who: ['writer', 'browser'], end: 'A different text for each place, posted from your accounts' },
  { job: 'Find people who need a website for their restaurant', who: ['radar', 'browser', 'inbox'], end: 'Real posts, each with an answer that helps first' },
  { job: 'Promote mywebsite.com every day', who: ['chief', 'mingle', 'browser'], end: 'A few good answers a day, every one with its link' },
  { job: 'Win projects on my freelance sites', who: ['radar', 'chief', 'browser'], end: 'Offers with price and days. You say yes, they go out' },
  { job: 'Find hackathons that fit me and build the project', who: ['chief', 'builder', 'browser'], end: 'A working page to hand in' },
  { job: 'Check mywebsite.com and repair what keeps visitors away', who: ['patch', 'writer'], end: 'What is broken, worst first, with the repair' },
  { job: 'Backend jobs in Indore or remote, up to 2 years', who: ['orbit', 'inbox'], end: 'Jobs that fit, with the application ready' },
  { job: 'A page where my customers order tomorrow’s lunch', who: ['builder', 'relay'], end: 'A page with its own link, today' },
];
const NAMES = { chief: 'Chief', radar: 'Radar', browser: 'Browser', writer: 'Writer', mingle: 'Mingle', builder: 'Builder', patch: 'Patch', orbit: 'Orbit', inbox: 'Inbox', relay: 'Relay', penny: 'Penny', bridge: 'Bridge' };
export const slipUrl = (s) => `/slip/#j=${encodeURIComponent(s.job)}&w=${s.who.join(',')}`;
const face = (id) => `<span class="bot" title="${NAMES[id]}">${bot(id)}</span>`;
export const slipCards = (list = SLIPS) => list.map((s) => `<li class="sl"><a style="--c:${PAL[s.who[0]].c}" href="${slipUrl(s)}"><p>${esc(s.job)}</p><span class="sl-w"><em>${s.who.map((w) => NAMES[w]).join(', ')}</em></span></a></li>`).join('\n');

/* the first page: one piece of work on its way. Said under each one is what it did */

/* the cards on the first page: what each one leaves on the table */
const CREW = [['browser', 'Posts and answers on every site you use.', 'find show', 2], ['radar', 'Finds people who want what you sell.', 'find'], ['writer', 'Articles people find on Google.', 'show'], ['builder', 'Your idea, as a page people can open.', 'make'], ['patch', 'Fixes your website and code.', 'make'], ['mingle', 'Joins the talks your customers have.', 'find show', 2], ['relay', 'Answers your customers, day and night.', 'answer', 2], ['inbox', 'Your day, your mails, your reminders.', 'answer'], ['penny', 'Finds unpaid money in your chats.', 'answer'], ['orbit', 'New jobs every morning, application ready.', 'jobs'], ['bridge', 'Finds companies that still work on paper.', 'find'], ['chief', 'Runs the whole team for you.', 'find show make answer jobs', 2]];
const tint = (id) => `--c:${PAL[id].c};--d:${PAL[id].d}`;
export const roster = () => CREW.map(([id, t, w, wide]) => `<li data-for="${w}"${wide ? ' class="wide"' : ''}><a class="lean" data-who="${id}" style="${tint(id)}" href="/coworkers/${id}/"><b class="nm">${NAMES[id]}</b><span class="t">${esc(t)}</span>${work(id)}</a></li>`).join('\n');
export const stage = () => `<span class="bot" id="st-b">${bot('radar')}</span><div class="st-c" id="st-c" style="${tint('radar')}"><p id="say"><b>Radar</b><span>I find people who are asking for it right now.</span></p><div id="st-w">${work('radar')}</div></div><template id="st-new">${work('custom')}</template>`;
const MOVES = [['browser', 'Somebody asks for a tiffin near Vijay Nagar', 'Two hours ago', 'Answer'], ['writer', 'Your rival now shows a weekly menu', 'You do not', 'Write mine'], ['patch', 'The order button does nothing on a phone', 'On your front page', 'Fix it']];
export const moves = () => MOVES.map(([id, b, t, go], i) => `<li style="--i:${i};${tint(id)}"><div><b>${b}</b><small>${t}</small></div><em>${go}</em></li>`).join('');
/* one line goes through five hands: every step puts one more thing on the table */
const HANDS = [['', 'You say one line.'], ['builder', 'Builder makes the page.'], ['writer', 'Writer writes about it.'], ['radar', 'Radar finds who asks.'], ['browser', 'Browser answers them.'], ['inbox', 'Inbox brings the order.']];
export const hands = () => `<div class="hs-t">${HANDS.map(([id, t], i) => `<h3 data-at="${i}" style="--c:${id ? PAL[id].c : '#8A8D99'};--d:${id ? PAL[id].d : '#16171D'}">${t}</h3>`).join('')}<ol class="hs-b" aria-hidden="true">${HANDS.map((_, i) => `<li data-at="${i}"></li>`).join('')}</ol></div>
<div class="hs-s" aria-hidden="true">
<div class="pc p0" data-at="0">A page where offices order lunch</div>
<div class="pc p1" data-at="1"><i></i><b>Lunch for your office</b><s></s><s></s><s></s><em>Order for Friday</em></div>
<div class="pc p2" data-at="2"><b>How many boxes should an office order?</b><u></u><u></u><u></u><u></u></div>
<div class="pc p3" data-at="3">Who brings lunch to Vijay Nagar?<small>12 minutes ago</small></div>
<div class="pc p4" data-at="4">We cook there every day. Here is Friday’s menu.<small>Posted</small></div>
<div class="pc p5" data-at="5"><b>New order</b>12 boxes, Friday, 1 pm</div></div>`;

/* paper with a torn edge, used on the first page and here */
export const SLIP_CSS = WORK_CSS + `.slips{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px}.sl a{display:flex;flex-direction:column;height:100%;min-height:228px;padding:22px 20px 30px;background:color-mix(in srgb,var(--c,#8A8D99) 22%,#fff);color:#16171D;text-decoration:none;border-radius:14px 14px 0 0;-webkit-mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) 50%/16px 100%;mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) 50%/16px 100%;transition:transform .18s}.sl a:hover{transform:translateY(-5px)}.sl p{margin:0 0 20px;font-size:20px;line-height:1.3;font-weight:650;letter-spacing:-.02em;text-wrap:balance}.sl-w{margin-top:auto;display:flex;flex-wrap:wrap;align-items:end}.sl-w .bot{width:42px;margin-right:-4px}.sl-w em{flex:1 0 100%;font-style:normal;font-size:15px;margin-top:6px;color:#3C3E48}@media(max-width:1020px){.slips{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:560px){.slips{grid-template-columns:minmax(0,1fr)}.sl a{min-height:0}}@media(prefers-reduced-motion:reduce){.sl a{transition:none}}`;

const CSS = `<link rel="stylesheet" href="/orbit/bots.css"><style>${SLIP_CSS}
.sp{padding:56px 0 0;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:36px 72px;align-items:center}.sp h1{font-size:clamp(36px,5vw,60px);line-height:1.05;margin:0 0 18px}.sp-l{margin:0;font-size:19px;color:var(--ink2);max-width:28em}
.sp-p{background:#DDEBF1;color:#16171D;border-radius:18px 18px 0 0;padding:28px 28px 46px;-webkit-mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) 50%/20px 100%;mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) 50%/20px 100%}.sp-p label{display:block;font-weight:600;margin:0 0 8px}.sp-p textarea{display:block;width:100%;min-height:150px;resize:vertical;border:0;border-radius:12px;background:#fff;color:#16171D;padding:16px 18px;font:600 22px/1.35 var(--sans);letter-spacing:-.015em}
.sp-w{display:flex;flex-wrap:wrap;gap:4px 14px;margin:18px 0 20px;padding:0;list-style:none}.sp-w li{text-align:center;font-size:15px;font-weight:600}.sp-w .bot{width:64px;margin:0 auto}.sp-w[hidden]{display:none}.sp-b{display:flex;flex-wrap:wrap;gap:10px}.sp-b .btn{background:transparent;border-color:#16171D}.sp-b .btn.dark{background:#16171D;color:#fff}.sp-s{min-height:1.6em;margin:12px 0 0;font-weight:600}
.sp-m{margin-top:84px}.sp-m h2{margin:0 0 26px;font-size:clamp(28px,3.4vw,40px);line-height:1.12}@media(max-width:900px){.sp{grid-template-columns:minmax(0,1fr);padding-top:36px}}@media(max-width:560px){.sp-p{padding:22px 18px 40px}}</style>`;
const SCRIPT = `
import { bot, wakeBots } from '/orbit/bots.js';
const N = ${JSON.stringify(NAMES)}, $ = (s) => document.querySelector(s), t = $('#sp-t'), who = $('#sp-w'), say = $('#sp-s'); let w = [];
function read() {
  const h = new URLSearchParams(location.hash.slice(1)), q = new URLSearchParams(location.search), job = (h.get('j') || q.get('j') || '').slice(0, 400); if (q.has('j')) history.replaceState(null, '', '/slip/#j=' + encodeURIComponent(job));
  w = (h.get('w') || '').split(',').filter((x) => Object.hasOwn(N, x)).slice(0, 5); if (job) t.value = job; $('#sp-h').textContent = h.has('from') ? 'Somebody passed you a job.' : job ? 'This one is ready to go.' : 'Write a job. Pass it on.';
  who.hidden = !w.length; who.replaceChildren(...w.map((x) => { const li = document.createElement('li'), b = document.createElement('span'); b.className = 'bot'; b.innerHTML = bot(x); li.append(b, N[x]); return li; })); scrollTo({ top: 0 });
}
const link = () => location.origin + '/slip/#j=' + encodeURIComponent(t.value.trim()) + (w.length ? '&w=' + w.join(',') : '') + '&from=1';
const need = () => { if (t.value.trim().length >= 8) return true; say.textContent = 'Write the job in one sentence first.'; t.focus(); return false; };
$('#sp-go').onclick = () => { if (need()) location.href = '/orbit/browser.html#job=' + encodeURIComponent(t.value.trim()); };
$('#sp-pass').onclick = async () => { if (!need()) return; const url = link(); if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: 'A job for your AI team', text: t.value.trim(), url }); return; } catch (e) { if (e.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(url); say.textContent = 'Link copied. Send it to anyone.'; } catch { history.replaceState(null, '', url); say.textContent = 'Copy the address of this page and send it.'; } };
addEventListener('hashchange', read); read(); wakeBots();`;
export const slipPage = (cfg) => brandPage(cfg, { path: '/slip/', title: 'Ready jobs for your AI team, and a way to pass them on', ogTitle: 'A job for your AI team', description: 'Pick a job that works, change a word and give it to your AI coworkers. Or send the job to a friend as a link.', head: CSS, script: SCRIPT,
  ld: [{ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Ready jobs for AI coworkers', itemListElement: SLIPS.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.job })) }],
  body: `<div class="sp"><div><h1 id="sp-h">Write a job. Pass it on.</h1><p class="sp-l">One sentence is enough. Your team does it, and whoever gets the link can give the same job to theirs.</p></div>
<div class="sp-p"><label for="sp-t">The job</label><textarea id="sp-t" maxlength="400" placeholder="Tell people about my tiffin counter"></textarea><ul class="sp-w" id="sp-w" aria-label="Who works on it" hidden></ul><div class="sp-b"><button type="button" class="btn dark" id="sp-go">Give it to my team</button><button type="button" class="btn" id="sp-pass">Pass it on</button></div><p class="sp-s" id="sp-s" role="status"></p></div></div>
<section class="sp-m" aria-labelledby="sp-r"><h2 class="s" id="sp-r">Ready to use</h2><ul class="slips">${slipCards()}</ul></section>` });
