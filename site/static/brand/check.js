// /check/ : look at a website, show what is in the way, and hand it on.
import { wakeBots, mountBots } from '/orbit/bots.js';
import { headline, previews, problems, rupees } from '/orbit/sitecard.js';
const $ = (s, r = document) => r.querySelector(s); const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'); const safe = (u) => (/^https?:\/\//.test(u) ? esc(u) : '#');
let base = null, turn = 0; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(path, body) {
  let r; try { base ??= (await (await fetch('/orbit/config.json')).json()).api.replace(/\/+$/, ''); r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('No connection right now. Try again in a minute.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That did not work. Try again.'); return j;
}
const face = (b) => `<span class="bot" data-bot="${b}" aria-hidden="true"></span>`; const bots = (el) => (mountBots || wakeBots)(el);
function back(message = '') { turn++; $('#ck').hidden = false; $('#ck-r').hidden = true; $('#ck-e').textContent = message; history.replaceState(null, '', location.pathname); const i = $('#ck-u'); i.focus(); if (!message) i.value = ''; scrollTo(0, 0); }
const LINES = ['Knocking on the door', 'Reading what it says', 'Trying the links', 'Looking at it the way Google does'];
async function look(raw) {
  const me = ++turn, box = $('#ck-r'); $('#ck-e').textContent = ''; $('#ck').hidden = true; box.hidden = false;
  box.innerHTML = `<div class="ck-wait">${face('patch')}<h2 class="s">${esc(raw.replace(/^https?:\/\//, '').slice(0, 60))}</h2><p id="ck-w" role="status">${LINES[0]}</p></div>`; bots(box); let n = 0; const t = setInterval(() => { const w = $('#ck-w'); if (w && n < LINES.length - 1) w.textContent = LINES[++n]; }, 1500);
  let r; try { [{ report: r }] = await Promise.all([api('/api/site/check', { url: raw }), wait(900)]); } catch (e) { clearInterval(t); if (me === turn) back(e.message); return; } clearInterval(t); if (me !== turn) return; show(r, me);
}
function show(r, me) {
  history.replaceState(null, '', '?u=' + encodeURIComponent(r.url.replace(/^https:\/\//, '').replace(/\/$/, ''))); const box = $('#ck-r'), fix = r.problems.filter((p) => p.who === 'patch').length;
  box.innerHTML = `<section class="cr"><p class="cr-h"><span>${esc(r.host)}, ${r.looked === 1 ? 'one page' : r.looked + ' pages'} looked at just now</span><button class="ln" id="ck-b">Look at another one</button></p><h2 class="s t" id="ck-t" tabindex="-1">${headline(r)}</h2><div class="cr-2${r.problems.length ? '' : ' none'}">${problems(r, esc)}${previews(r, esc)}</div></section>
    <div id="ck-m"><section class="cr-s"><h2 class="s">What your customers search</h2><p role="status">Reading what you offer. This part takes up to a minute.</p></section></div>
    <section class="crew4" aria-labelledby="c4"><h2 class="s" id="c4">Four coworkers can take it from here.</h2><ul>
      <li>${face('patch')}<b>Patch</b><span class="w">${fix && !r.hands ? 'Says what to do for each thing above, looks again every week, and tells you what is repaired.' : fix ? `Repairs ${fix === 1 ? 'this' : `the ${fix} things above`}. You see each change first.` : 'Keeps an eye on it, and tells you when something breaks.'}</span></li>
      <li>${face('writer')}<b>Writer</b><span class="w" id="c4-w">Answers what your customers search, one article at a time.</span></li>
      <li>${face('radar')}<b>Radar</b><span class="w">Finds people who have the problem you solve.</span></li>
      <li>${face('mingle')}<b>Mingle</b><span class="w">Finds conversations about it and writes what you could say.</span></li></ul>
      <button class="btn" id="ck-go">Put them to work, free</button><p>You make an account once. They start by themselves and look again every week. Nothing goes out in your name without your yes, and you can stop them any time.</p></section>
    ${r.price ? `<section class="done4" aria-labelledby="d4"><div><h2 class="s" id="d4">Or have it done for you: ${rupees(r.price)}</h2><p>Every repair on this list, made on your site, then checked again in front of you.</p><p>It is ₹3,500 for up to four repairs, ₹4,000 for five to seven, and ₹5,000 for more, or when the pages have to be built again so they can be read.</p><p>You pay nothing here. You get a message first.</p></div>
      <form id="d4-f" novalidate><label><span>Your name</span><input name="name" maxlength="80" autocomplete="name"></label><label><span>Email or phone</span><input name="contact" maxlength="120"></label><label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><p class="err" role="alert"></p><button class="btn dark">Ask for it</button></form></section>` : ''}`;
  $('#ck-x').innerHTML = `<b>What this cannot tell you.</b> It sees your site from outside, so it does not know how many people visit or where you stand in Google. <a href="https://www.google.com/search?q=${encodeURIComponent('site:' + r.host)}" target="_blank" rel="noopener">See which of your pages Google has</a>. Repairs stop you losing people. They do not bring a crowd by themselves, and nobody can promise you one.`;
  bots(box); $('#ck-b').onclick = () => back(); $('#ck-t').focus({ preventScroll: true }); scrollTo(0, 0);
  $('#ck-go').onclick = () => { try { localStorage.setItem('acw.site', r.url); } catch { /* the app asks for it again */ } location.href = '/orbit/#site'; };
  const f = $('#d4-f'); if (f) f.onsubmit = async (e) => {
    e.preventDefault(); const b = $('button', f), err = $('.err', f), v = Object.fromEntries(new FormData(f)); err.textContent = ''; b.disabled = true;
    try { await api('/api/hire/request', { ...v, from: 'site', budget: rupees(r.price), job: `Repair ${r.url}:\n${r.problems.filter((p) => p.who === 'patch').map((p) => '- ' + p.title).join('\n')}`.slice(0, 1500) }); f.outerHTML = `<div role="status" tabindex="-1" id="d4-s"><h2 class="s">Sent.</h2><p>Somesh has your list and will write to ${esc(v.contact)}.</p></div>`; $('#d4-s').focus(); } catch (x) { err.textContent = x.message; b.disabled = false; }
  };
  const ask = () => api('/api/site/read', { url: r.url }).catch(() => ({ busy: true }));
  ask().then(async (d) => { if (d.slow && me === turn) { const w = $('#ck-m p'); if (w) w.textContent = 'Still reading. The AI is slow right now.'; await wait(20000); if (me === turn) d = await ask(); } if (me === turn) more(d); });
}
function more({ read, people, busy, empty }) {
  const m = $('#ck-m'); if (!m) return;
  if (!read) { m.innerHTML = `<section class="cr-s"><h2 class="s">What your customers search</h2><p>${empty ? 'The page holds too little text to know what you offer. That is the first thing to change.' : 'This part is used up for now. The coworkers do it once you put them to work.'}</p></section>`; return; }
  m.innerHTML = `${read.clear || !read.unclear ? '' : `<section class="cr-s"><h2 class="s">What a stranger does not get</h2><p class="cr-u">${esc(read.unclear)}</p></section>`}
    <section class="cr-s"><h2 class="s">What your customers search</h2><p>Our best guess from your page: ${esc(read.what)}${read.who ? ` For ${esc(read.who.replace(/^for /i, '').replace(/\.$/, ''))}.` : ''} Each of these could be a page of yours.</p><ul class="cr-q">${read.questions.map((q) => `<li>${esc(q.ask)}</li>`).join('')}</ul></section>
    <section class="cr-s"><h2 class="s">Who is asking right now</h2>${people?.length ? `<p>Public posts from the last weeks. Read them before you answer.</p><ul class="cr-a">${people.map((p) => `<li><a href="${safe(p.url)}" target="_blank" rel="noopener nofollow">${esc(p.title)}</a><span>${esc(p.where)}. ${esc(p.why)}</span></li>`).join('')}</ul>` : '<p>Nobody turned up in this quick look. That is common. Radar looks in more places, and looks again every week.</p>'}</section>`;
  if (read.questions[0]) $('#c4-w').textContent = `Starts with "${read.questions[0].ask}", then one more each week.`;
}
$('#ck-f').onsubmit = (e) => { e.preventDefault(); const v = $('#ck-u').value.trim(); if (!v) { $('#ck-e').textContent = 'Paste your link first.'; return $('#ck-u').focus(); } look(v); };
wakeBots(); const q = new URLSearchParams(location.search).get('u'); if (q) { $('#ck-u').value = q; look(q); }
