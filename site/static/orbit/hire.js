// Hire a coworker: say what the work is, see who turns up, change anything, hire. Shared by the public /hire/ page and the app.
import { mountBots } from './bots.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LOOKS = ['ink', 'cobalt', 'teal', 'violet', 'coral', 'amber', 'pink'];
export const EXAMPLES = [
  ['Quotes', 'Customers message asking for prices. Reply with a quote from my price list and ask for quantity and delivery date.'],
  ['Reviews', 'Reply to new Google reviews for my restaurant. Thank the good ones, calm the bad ones, never offer refunds.'],
  ['Payment reminders', 'I paste a list of unpaid invoices. Write a polite reminder for each person, firmer if it is over 30 days.'],
  ['Watch a page', 'Check a competitor\'s price page every weekday morning and tell me only what changed.'],
  ['Shortlist resumes', 'I paste resumes for a sales job. Sort them by who to call first and say why in one line each.'],
  ['Parent messages', 'हर शुक्रवार मेरी क्लास के लिए parents को एक छोटा message लिखो: इस हफ्ते क्या पढ़ाया और homework क्या है।'],
];
export const whenText = (w) => ({ ask: 'When you hand it work', daily: `Every day at ${w.time}`, weekdays: `Monday to Friday at ${w.time}`, weekly: `Every ${DAYS[w.day]} at ${w.time}` }[w.how] || 'When you hand it work');
const FIT = { ready: ['Can start today', 'ok'], part: ['Can start today, with you in the loop', 'part'], build: ['Needs connecting first', 'build'] };

/* the job description, every line editable */
export function jobForm(d) {
  const list = (k, label, hint) => `<div class="hf"><label for="h-${k}">${label}</label><textarea id="h-${k}" data-list="${k}" rows="${Math.max(3, (d[k] || []).length)}" aria-describedby="h-${k}-h">${esc((d[k] || []).join('\n'))}</textarea><small id="h-${k}-h">${hint}</small></div>`;
  return `<div class="hgrid"><div class="hf"><label for="h-name">Name</label><input id="h-name" data-k="name" maxlength="24" value="${esc(d.name)}"></div>
      <div class="hf"><label for="h-role">Role</label><input id="h-role" data-k="role" maxlength="44" value="${esc(d.role)}"></div></div>
    <div class="hf"><label for="h-job">Its job</label><textarea id="h-job" data-k="job" rows="2">${esc(d.job)}</textarea></div>
    ${list('does', 'What it does', 'One step per line.')}${list('never', 'What it never does', 'One rule per line. It also never sends, posts or pays: that is fixed.')}
    <div class="hf"><label for="h-facts">What it should know</label><textarea id="h-facts" data-k="facts" rows="4" placeholder="Prices, policies, opening hours, how you like to sound…">${esc(d.facts || '')}</textarea><small>It uses only what you write here. When something is missing it asks.</small></div>
    <div class="hgrid"><div class="hf"><label for="h-how">It works</label><select id="h-how" data-w="how">${[['ask', 'When I hand it work'], ['daily', 'Every day'], ['weekdays', 'Monday to Friday'], ['weekly', 'Once a week']].map(([k, l]) => `<option value="${k}" ${k === d.when.how ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="hf" data-when="time"><label for="h-time">At</label><input id="h-time" type="time" data-w="time" value="${esc(d.when.time)}"></div>
      <div class="hf" data-when="day"><label for="h-day">On</label><select id="h-day" data-w="day">${DAYS.map((x, n) => `<option value="${n}" ${n === d.when.day ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
    <div class="hf"><label for="h-watch">Web pages it reads (optional)</label><textarea id="h-watch" data-list="watch" rows="2" placeholder="https://…">${esc((d.watch || []).join('\n'))}</textarea></div>
    <fieldset class="hlooks"><legend>Colour</legend>${LOOKS.map((l) => `<label class="lk lk-${l}"><input type="radio" name="h-look" value="${l}" ${l === d.look ? 'checked' : ''}><span></span><em>${l}</em></label>`).join('')}</fieldset>`;
}
export function wireJobForm(root) {
  const how = root.querySelector('[data-w="how"]'); const show = () => { root.querySelector('[data-when="time"]').hidden = how.value === 'ask'; root.querySelector('[data-when="day"]').hidden = how.value !== 'weekly'; };
  how.addEventListener('change', show); show();
}
export function readJobForm(root, d) {
  const out = { ...d, when: { ...d.when } };
  root.querySelectorAll('[data-k]').forEach((x) => (out[x.dataset.k] = x.value.trim()));
  root.querySelectorAll('[data-list]').forEach((x) => (out[x.dataset.list] = x.value.split('\n').map((s) => s.trim()).filter(Boolean)));
  root.querySelectorAll('[data-w]').forEach((x) => (out.when[x.dataset.w] = x.dataset.w === 'day' ? +x.value : x.value));
  out.look = root.querySelector('[name="h-look"]:checked')?.value || d.look; return out;
}

/* api(path, body) -> json; hire(draft) -> does the hiring; cta: the hire button's words */
export function mountHire(el, { api, hire, cta = 'Hire', start = '', ask = null }) {
  let draft = null, job = start;
  const one = () => {
    el.innerHTML = `<form class="h-ask"><label for="h-work">What work do you want off your plate?</label>
      <textarea id="h-work" rows="4" maxlength="1200" placeholder="Say it the way you would tell a new person on their first day. Hindi, English or both.">${esc(job)}</textarea>
      <div class="h-go"><button class="btn dark" type="submit">See who turns up</button><span class="h-note">About 10 seconds. Nothing starts yet.</span></div>
      <p class="h-err" role="alert"></p>
      <p class="h-ex-l">Or start from one of these</p><div class="h-ex">${EXAMPLES.map(([l], n) => `<button type="button" data-ex="${n}">${esc(l)}</button>`).join('')}</div></form>`;
    const ta = el.querySelector('#h-work');
    el.querySelectorAll('[data-ex]').forEach((b) => (b.onclick = () => { ta.value = EXAMPLES[+b.dataset.ex][1]; ta.focus(); }));
    el.querySelector('form').onsubmit = (e) => { e.preventDefault(); job = ta.value.trim(); if (job.length < 8) { el.querySelector('.h-err').textContent = 'Say a little more: what is the work?'; return ta.focus(); } look(); };
  };
  const look = async () => {
    el.innerHTML = `<div class="h-wait" role="status"><span class="bot" data-bot="custom" data-ghost="1"></span><b>Writing the job description</b><ol><li>Reading what you said</li><li>Working out what it may never do</li><li>Trying the job once</li></ol></div>`;
    mountBots(el);
    try { draft = (await api('/api/hire/draft', { job })).draft; two(); }
    catch (x) { one(); el.querySelector('.h-err').textContent = x.message || 'That did not work. Try again.'; }
  };
  const two = () => {
    const d = draft; const [fit, cls] = FIT[d.fit] || FIT.part;
    el.innerHTML = `<div class="h-card"><div class="h-id"><span class="bot" data-bot="custom" data-look="${esc(d.look)}" data-letter="${esc(d.name[0])}"></span><div><h2 tabindex="-1">${esc(d.name)}</h2><p>${esc(d.role)}</p><span class="h-stamp ${cls}">${fit}</span></div></div>
      <p class="h-job">${esc(d.job)}</p>${d.fit_note ? `<p class="h-fit">${esc(d.fit_note)}</p>` : ''}
      <div class="h-two"><div><h3>Does</h3><ul class="y">${d.does.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div><div><h3>Never</h3><ul class="n">${d.never.map((x) => `<li>${esc(x)}</li>`).join('')}<li>${esc(d.always)}</li></ul></div></div>
      <p class="h-when"><b>Works:</b> ${esc(whenText(d.when))}</p>
      ${d.sample ? `<div class="h-try"><h3>Its first try <span>made-up example</span></h3><p class="in">${esc(d.sample.input)}</p><p class="out">${esc(d.sample.output)}</p></div>` : ''}
      ${d.questions.length ? `<div class="h-qs"><h3>${esc(d.name)} asks before starting</h3>${d.questions.map((q, n) => `<div class="hf"><label for="h-q${n}">${esc(q)}</label><input id="h-q${n}" data-q="${n}" maxlength="400"></div>`).join('')}<small>You can answer later. Until then it leaves gaps in [brackets] and does not guess.</small></div>` : ''}
      <details class="h-edit"><summary>Change the job description</summary><div class="h-form">${jobForm(d)}</div></details>
      <p class="h-err" role="alert"></p>
      <div class="h-go"><button class="btn dark" type="button" data-h="hire">${esc(cta)} ${esc(d.name)}</button><button class="btn line" type="button" data-h="again">Start over</button>${ask ? '<button class="h-link" type="button" data-h="ask">Have it built and connected for me</button>' : ''}</div></div>`;
    mountBots(el); wireJobForm(el.querySelector('.h-form')); el.querySelector('h2').focus({ preventScroll: true });
    const now = () => { const x = readJobForm(el.querySelector('.h-form'), d); const qa = [...el.querySelectorAll('[data-q]')].filter((i) => i.value.trim()).map((i) => `${d.questions[+i.dataset.q]} ${i.value.trim()}`); if (qa.length) x.facts = [x.facts, ...qa].filter(Boolean).join('\n'); return x; };
    el.querySelector('[name="h-look"]:checked')?.closest('fieldset').addEventListener('change', (e) => { const b = el.querySelector('.h-id .bot'); b.dataset.look = e.target.value; b.innerHTML = ''; mountBots(el); });
    el.querySelector('[data-h="again"]').onclick = one;
    if (ask) el.querySelector('[data-h="ask"]').onclick = () => ask(now(), job);
    const go = el.querySelector('[data-h="hire"]');
    go.onclick = async () => { go.disabled = true; try { await hire(now(), job); } catch (x) { go.disabled = false; el.querySelector('.h-err').textContent = x.message; } };
  };
  if (start && start.length >= 8) look(); else one();
}
