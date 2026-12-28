// /check/ : look at a website, show what is in the way, and hand it on.
import { wakeBots, mountBots } from '/orbit/bots.js';
import { dots, headline, marks, previews, problems } from '/orbit/sitecard.js';
const $ = (s, r = document) => r.querySelector(s); const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'); const safe = (u) => (/^https?:\/\//.test(u) ? esc(u) : '#');
const FROM = new URLSearchParams(location.search).get('from') === 'discord' ? 'discord' : ''; let base = null, turn = 0; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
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
  let r; try { [{ report: r }] = await Promise.all([api('/api/site/check', { url: raw, from: FROM }), wait(900)]); } catch (e) { clearInterval(t); if (me === turn) back(e.message); return; } clearInterval(t); if (me !== turn) return; show(r, me);
}
/* what this browser saw the last time, so a repair can be shown as before and now. It stays in the browser */
function lastLook(r, ms) {
  try { const all = JSON.parse(localStorage.getItem('acw.looks') || '{}'), now = ms.map((m) => m.level), had = all[r.host], same = had && had.now.join() === now.join(); const was = same ? had.was : had?.now; all[r.host] = { was, now }; localStorage.setItem('acw.looks', JSON.stringify(Object.fromEntries(Object.entries(all).slice(-30))));
    const good = (l) => l.filter((x) => x === 'ok').length; return was?.length === ms.length && good(was) < good(now) ? ms.map((m, i) => ({ name: m.name, level: was[i] })) : null; } catch { return null; }
}
const PAINT = { stop: '#C8321F', hurts: '#E8801A', small: '#F2C230', ok: '#1E8E5A' }, SAYS = { stop: 'keeps people out', hurts: 'costs you people', small: 'small thing to repair', ok: 'nothing wrong found' };
const row = (ms, t) => `<div class="mk-l">${t ? `<b>${t}</b>` : ''}<ul>${ms.map((m) => `<li><i style="background:${PAINT[m.level]}"></i>${m.name}<span class="vh">: ${SAYS[m.level]}</span></li>`).join('')}</ul></div>`;
const linkOf = (r) => 'https://aicoworkerr.si/check/?u=' + encodeURIComponent(r.host);
const saying = (r, ms, was) => `${r.host}\n${was ? `Before ${dots(was)}\nNow    ${dots(ms)}` : dots(ms)}\n${was ? 'Repaired.' : headline(r)} What does yours look like?\n${linkOf(r)}`;
async function picture(r, ms, was) {
  const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 630 }), g = c.getContext('2d'); await document.fonts?.ready; const css = getComputedStyle(document.documentElement), serif = css.getPropertyValue('--serif') || 'serif', sans = css.getPropertyValue('--sans') || 'sans-serif';
  g.fillStyle = '#F4F2EE'; g.fillRect(0, 0, 1200, 630); g.fillStyle = '#14161B'; let px = 84; do g.font = `400 ${px}px ${serif}`; while (g.measureText(r.host).width > 1060 && (px -= 4) > 30); g.fillText(r.host, 70, 134);
  g.font = `400 34px ${sans}`; g.fillStyle = '#4A4E59'; g.fillText(was ? 'Before and after the repair' : headline(r), 70, 192);
  const line = (list, y, h, label) => { if (label) { g.font = `600 28px ${sans}`; g.fillStyle = '#14161B'; g.fillText(label, 70, y - 14); } list.forEach((m, i) => { const x = 70 + i * 152; g.fillStyle = PAINT[m.level]; g.beginPath(); g.roundRect ? g.roundRect(x, y, 138, h, 18) : g.rect(x, y, 138, h); g.fill(); }); };
  if (was) { line(was, 262, 84, 'Before'); line(ms, 412, 84, 'Now'); } else line(ms, 252, 190); g.font = `500 25px ${sans}`; g.fillStyle = '#14161B'; ms.forEach((m, i) => g.fillText(m.name, 74 + i * 152, was ? 532 : 482));
  g.font = `500 28px ${sans}`; g.fillStyle = '#4A4E59'; g.fillText('See yours at aicoworkerr.si/check', 70, 592); return new File([await new Promise((ok) => c.toBlob(ok, 'image/png'))], 'website-check.png', { type: 'image/png' });
}
function shareable(r, ms, was) {
  const said = $('#mk-s'), text = saying(r, ms, was);
  $('#mk-c').onclick = async () => { try { await navigator.clipboard.writeText(text); said.textContent = 'Copied. Paste it in WhatsApp, LinkedIn or a mail.'; } catch { said.textContent = 'Copying did not work here. The address of this page shows the same report.'; } };
  $('#mk-p').onclick = async () => { try { const file = await picture(r, ms, was); if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }).catch(() => {}); return; } const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); said.textContent = 'The picture is saved in your downloads.'; } catch { said.textContent = 'The picture did not work here. Copy the text instead.'; } };
}
function show(r, me) {
  history.replaceState(null, '', '?u=' + encodeURIComponent(r.url.replace(/^https:\/\//, '').replace(/\/$/, ''))); const ms = marks(r), was = lastLook(r, ms), box = $('#ck-r'), fix = r.problems.filter((p) => p.who === 'patch').length;
  box.innerHTML = `<section class="cr"><p class="cr-h"><span>${esc(r.host)}, ${r.looked === 1 ? 'one page' : r.looked + ' pages'} looked at just now</span><button class="ln" id="ck-b">Look at another one</button></p><h2 class="s t" id="ck-t" tabindex="-1">${headline(r)}</h2><div class="mk">${was ? row(was, 'Before') : ''}${row(ms, was ? 'Now' : '')}<p><button class="btn" id="mk-p">Share as a picture</button><button class="ln" id="mk-c">Copy as text</button><a href="/discord/">Do this in Discord with /check</a><span id="mk-s" role="status"></span></p></div><div class="cr-2${r.problems.length ? '' : ' none'}">${problems(r, esc)}${previews(r, esc)}</div></section>
    <div id="ck-m"><section class="cr-s"><h2 class="s">What your customers search</h2><p role="status">Reading what you offer. This part takes up to a minute.</p></section></div>
    <section class="crew4" aria-labelledby="c4"><h2 class="s" id="c4">Four coworkers can take it from here.</h2><ul>
      <li>${face('patch')}<b>Patch</b><span class="w">${fix && !r.hands ? 'Says what to do for each thing above, looks again every week, and tells you what is repaired.' : fix ? `Repairs ${fix === 1 ? 'this' : `the ${fix} things above`}. You see each change first.` : 'Keeps an eye on it, and tells you when something breaks.'}</span></li>
      <li>${face('writer')}<b>Writer</b><span class="w" id="c4-w">Answers what your customers search, one article at a time.</span></li>
      <li>${face('radar')}<b>Radar</b><span class="w">Finds people who have the problem you solve.</span></li>
      <li>${face('mingle')}<b>Mingle</b><span class="w">Finds conversations about it and writes what you could say.</span></li></ul>
      <button class="btn" id="ck-go">Put them to work, free</button><p>You make an account once. They start by themselves and look again every week. Nothing goes out in your name without your yes, and you can stop them any time.</p></section>
    ${fix ? `<section class="done4" aria-labelledby="d4"><div><h2 class="s" id="d4">Or have it done for you.</h2><p>Every repair on this list, made on your site, then checked again in front of you.</p><p>Leave your name and Somesh writes to you. Asking costs nothing.</p></div>
      <form id="d4-f" novalidate><label><span>Your name</span><input name="name" maxlength="80" autocomplete="name"></label><label><span>Email or phone</span><input name="contact" maxlength="120"></label><label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><p class="err" role="alert"></p><button class="btn dark">Ask for it</button></form></section>` : ''}`;
  $('#ck-x').innerHTML = `<b>What this cannot tell you.</b> It sees your site from outside, so it does not know how many people visit or where you stand in Google. <a href="https://www.google.com/search?q=${encodeURIComponent('site:' + r.host)}" target="_blank" rel="noopener">See which of your pages Google has</a>. Repairs stop you losing people. They do not bring a crowd by themselves, and nobody can promise you one.`;
  bots(box); shareable(r, ms, was); $('#ck-b').onclick = () => back(); $('#ck-t').focus({ preventScroll: true }); scrollTo(0, 0);
  $('#ck-go').onclick = () => { try { localStorage.setItem('acw.site', r.url); } catch { /* the app asks for it again */ } location.href = '/orbit/#site'; };
  const f = $('#d4-f'); if (f) f.onsubmit = async (e) => {
    e.preventDefault(); const b = $('button', f), err = $('.err', f), v = Object.fromEntries(new FormData(f)); err.textContent = ''; b.disabled = true;
    try { await api('/api/hire/request', { ...v, from: 'site', job: `Repair ${r.url}:\n${r.problems.filter((p) => p.who === 'patch').map((p) => '- ' + p.title).join('\n')}`.slice(0, 1500) }); f.outerHTML = `<div role="status" tabindex="-1" id="d4-s"><h2 class="s">Sent.</h2><p>Somesh has your list and will write to ${esc(v.contact)}.</p></div>`; $('#d4-s').focus(); } catch (x) { err.textContent = x.message; b.disabled = false; }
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
