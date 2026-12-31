// Chief is one press away on every page: say it or type it. The same talk goes on in Discord and in Telegram.
const MARK = '<path fill="currentColor" fill-rule="evenodd" d="M25 18a20 20 0 1 0 14.500 33.780V52a6.500 6.500 0 0 0 13 0V25a6.500 6.500 0 0 0-13 0v-.780A20 20 0 0 0 25 18Zm-8.600 12.300 11.400-1.600 7.200 5.200 1.300 9.400a2.600 2.600 0 0 1-2.200 2.900l-13.600 1.900a2.600 2.600 0 0 1-2.900-2.200l-1.900-13.200a2.200 2.200 0 0 1 .700-2.400Z"/><circle class="nod" cx="46" cy="9.500" r="6.700"/>';
const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const TRY = ['What should I do now?', 'Find ten clients for me', 'Write a mail to a bakery'];

export function makeDock(k, grow) {
  const { esc, api, toast } = k; let said = null, busy = false, page = 'talk', skills = null, learning = false, last = null;
  const box = document.createElement('div'); box.id = 'dock'; box.innerHTML = `<button class="dk-b" type="button" aria-expanded="false" aria-controls="dk-p" aria-label="Talk to Chief"><svg viewBox="0 0 64 64" aria-hidden="true">${MARK}</svg><span>Chief</span><i aria-hidden="true"><b></b><b></b><b></b></i></button>
<section class="dk-p" id="dk-p" role="dialog" aria-label="Chief" hidden><header><h2>Chief</h2><button type="button" data-dk="clear" hidden>Clear</button><button type="button" data-dk="skills"></button><button type="button" class="dk-x" data-dk="shut" aria-label="Close">×</button></header><div class="dk-l" id="dk-l" aria-live="polite"></div>
<form id="dk-f"><label class="sr" for="dk-w">Tell Chief</label><textarea id="dk-w" rows="1" maxlength="4000" placeholder="Tell Chief"></textarea><button type="button" class="dk-m" data-dk="talk" aria-label="Speak with Chief">${MIC}</button><button class="dk-s" aria-label="Send"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></form></section>`;
  const q = (s) => box.querySelector(s), btn = q('.dk-b'), pane = q('.dk-p'), list = q('#dk-l'), w = q('#dk-w');
  const words = (t) => esc(t).replace(/https?:\/\/[^\s<]+[^\s<.,)]/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 44)}</a>`).replace(/\n/g, '<br>');
  const row = (x, fresh) => `<div class="${x.me ? 'dk-c' : 'dk-y'}${fresh ? ' m-put' : ''}"><p>${words(x.t)}</p>${x.me && x.t.length > 240 ? `<button type="button" data-copy="${esc(x.t)}">Copy</button>` : ''}${x.go ? `<button type="button" data-go="${esc(x.go)}">Open it</button>` : ''}</div>`;
  function draw(fresh = 0) {
    q('[data-dk="skills"]').textContent = page === 'talk' ? 'Skills' : 'Back to the talk'; q('[data-dk="clear"]').hidden = page !== 'talk' || !said?.length; q('#dk-f').hidden = page !== 'talk';
    if (page === 'skills') {
      const card = (s, mine) => `<details class="dk-k"><summary>${esc(s.title)}</summary><ul>${s.how.split('\n').map((l) => `<li>${esc(l.replace(/^- /, ''))}</li>`).join('')}</ul>${/https?:\/\/\S+/.test(s.from) ? `<a href="${esc(/https?:\/\/[^\s)]+/.exec(s.from)[0])}" target="_blank" rel="noopener">Where it comes from</a>` : ''}${mine ? `<button type="button" data-un="${esc(s.id)}">Forget</button>` : ''}</details>`;
      list.innerHTML = skills ? `<form id="dk-n"><label for="dk-u">Teach a new one</label><div><input id="dk-u" inputmode="url" maxlength="400" required placeholder="github.com/.../SKILL.md"><button ${learning ? 'disabled' : ''}>${learning ? 'Reading' : 'Learn'}</button></div></form>${skills.mine.map((s) => card(s, 1)).join('')}${skills.all.map((s) => card(s)).join('')}` : '<p class="dk-w3"><i></i><i></i><i></i></p>'; return;
    }
    const xs = said || []; list.innerHTML = !said ? '<p class="dk-w3"><i></i><i></i><i></i></p>' : xs.length || busy ? xs.map((x, i) => row(x, i >= xs.length - fresh)).join('') + (busy ? '<p class="dk-w3" role="status"><span class="sr">Chief is thinking</span><i></i><i></i><i></i></p>' : '') : `<div class="dk-t">${TRY.map((t) => `<button type="button" data-try="${t}">${t}</button>`).join('')}</div>`;
    list.scrollTop = list.scrollHeight;
  }
  async function load(quiet) { try { const r = await api('/api/grow/talk'); if (busy) return true; const n = r.said.length - (said?.length || 0), same = JSON.stringify(r.said) === JSON.stringify(last); last = r.said; if (!same || !quiet) { said = r.said.map((x) => ({ me: x.me, t: x.t })); if (!pane.hidden) draw(quiet && n > 0 && n < 5 ? n : 0); } return true; } catch { said ||= []; return false; } }
  async function ask(t) {
    if (!t || busy) return; page = 'talk'; said ||= []; said.push({ me: false, t }); busy = true; w.value = ''; fit(); draw(1);
    try { const r = await api('/api/grow/talk', { method: 'POST', body: JSON.stringify({ text: t, spoken: false }) }); said.push({ me: true, t: r.say, go: r.go }); } catch (e) { said.pop(); w.value = t; fit(); toast(e.message); }
    busy = false; draw(1); w.focus({ preventScroll: true });
  }
  const fit = () => { w.style.height = 'auto'; w.style.height = Math.min(w.scrollHeight, 150) + 'px'; };
  function show(on) { pane.hidden = !on; btn.setAttribute('aria-expanded', String(on)); box.classList.toggle('on', on); if (on) { draw(); load(); if (matchMedia('(min-width: 761px)').matches) w.focus(); } else btn.focus({ preventScroll: true }); }
  btn.onclick = () => show(pane.hidden); w.oninput = fit; w.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(w.value.trim()); } };
  q('#dk-f').onsubmit = (e) => { e.preventDefault(); ask(w.value.trim()); }; box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pane.hidden) { e.stopPropagation(); show(false); } });
  box.addEventListener('submit', async (e) => { if (e.target.id !== 'dk-n') return; e.preventDefault(); const url = q('#dk-u').value.trim(); if (!url || learning) return; learning = true; draw(); try { skills = await api('/api/skills', { method: 'POST', body: JSON.stringify({ url }) }); toast('Learned: ' + skills.mine[0].title); } catch (x) { toast(x.message); } learning = false; draw(); });
  box.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; const o = b.dataset;
    if (o.dk === 'shut') show(false); else if (o.dk === 'talk') grow.call(); else if (o.try) ask(o.try); else if (o.copy) k.copy(o.copy, 'Copied'); else if (o.go) { show(false); k.select(o.go); }
    else if (o.un) { try { skills = await api('/api/skills/' + o.un, { method: 'DELETE' }); draw(); } catch (x) { toast(x.message); } }
    else if (o.dk === 'clear') { if (!confirm('Clear this talk? Chief forgets what was said. Your rules and skills stay.')) return; try { await api('/api/grow/talk', { method: 'DELETE' }); said = []; last = null; draw(); } catch (x) { toast(x.message); } }
    else if (o.dk === 'skills') { page = page === 'talk' ? 'skills' : 'talk'; draw(); if (page === 'skills' && !skills) try { skills = await api('/api/skills'); draw(); } catch (x) { toast(x.message); page = 'talk'; draw(); } } });
  addEventListener('acw-voice', (e) => { const s = e.detail.s; box.dataset.voice = s || ''; if (!s && !pane.hidden) setTimeout(() => load(true), 600); });
  setInterval(() => { if (!pane.hidden && !document.hidden && page === 'talk' && !busy) load(true); }, 20_000); // what was said in Discord shows up here too
  return { async start() { if (await load()) document.body.append(box); }, open: () => show(true) };
}
