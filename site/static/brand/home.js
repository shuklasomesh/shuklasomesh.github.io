// The first page. You type a job; whoever can do it steps out of the crowd, and the room takes that coworker's colour.
import { bot, PAL, wakeBots, mountBots } from '/orbit/bots.js';
import { match, placeFor } from './match.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
mountBots(); wakeBots();
const NAME = { chief: 'Chief', custom: 'Someone new' }, nameOf = (id) => NAME[id] || id[0].toUpperCase() + id.slice(1);

/* ---------- the one who takes the job, with the work it leaves on the table ---------- */
const hero = $('.hero'), box = $('#lk-u'), form = $('#give'), st = $('#st'), card = $('#st-c'), face = $('#st-b'), say = $('#say'), put = $('#st-w'); let up = 'radar', turn = 0;
const spring = 'cubic-bezier(.2,1.4,.35,1)';
async function step(m) {
  const id = m?.id; if (!id || id === up) { if (id) $('span', say).textContent = m.line; return; } up = id; const n = ++turn, p = PAL[id] || PAL.custom;
  hero.style.setProperty('--c', p.c); hero.style.setProperty('--d', p.d);
  if (!calm) { face.animate({ transform: ['none', 'translateY(110%) rotate(-8deg)'] }, { duration: 170, easing: 'ease-in', fill: 'forwards' }); await card.animate({ transform: ['none', 'translateY(108%) rotate(5deg)'] }, { duration: 190, easing: 'ease-in', fill: 'forwards' }).finished; if (n !== turn) return; }
  face.innerHTML = bot(id); card.style.cssText = `--c:${p.c};--d:${p.d}`; $('b', say).textContent = nameOf(id); $('span', say).textContent = m.line;
  const w = $(`.lean[data-who="${id}"] .vg`) || $('#st-new').content.firstElementChild; put.replaceChildren(w.cloneNode(true)); put.classList.remove('go'); wakeBots();
  if (calm) return; face.getAnimations().forEach((x) => x.cancel()); card.getAnimations().forEach((x) => x.cancel());
  face.animate({ transform: ['translateY(100%) rotate(10deg)', 'none'] }, { duration: 620, easing: spring }); card.animate({ transform: ['translateY(100%) rotate(-7deg)', 'none'] }, { duration: 560, delay: 60, easing: spring, fill: 'backwards' }); setTimeout(() => n === turn && put.classList.add('go'), 260);
}
/* while nobody types, the box types: real jobs, one after another */
const SHOW = ['Find people who need a website', 'Post about my tiffin counter on Instagram', 'What are my competitors doing?', 'Fix what is broken on mysite.com', 'An app where customers order lunch', 'Sort my mother’s recipes by season', 'Backend jobs in Indore or remote'];
let own = false; const rest = box.placeholder;
box.addEventListener('focus', () => { own = true; box.placeholder = rest; });
box.addEventListener('blur', () => { if (!box.value) own = false; });
let t; box.addEventListener('input', () => { own = true; clearTimeout(t); t = setTimeout(() => step(match(box.value)), 160); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let seen = true;
new IntersectionObserver((e) => { seen = e[0].isIntersecting; }).observe(hero);
put.classList.add('go');
if (!calm) (async () => {
  await wait(700); for (let n = 0; ; n = (n + 1) % SHOW.length) {
    while (own || !seen || document.hidden) await wait(400);
    const s = SHOW[n]; for (let i = 1; i <= s.length && !own; i++) { box.placeholder = s.slice(0, i); await wait(26); }
    if (!own) step(match(s)); for (let i = 0; i < 30 && !own; i++) await wait(100);
  }
})();
form.addEventListener('submit', (e) => { e.preventDefault(); const job = box.value.trim(); if (!job) return box.focus(); const m = match(job); if (!m || m.id === 'custom') { try { sessionStorage.setItem('acw.job', job); } catch { /* private window */ } } location.href = placeFor(m, job); });

/* ---------- one line, five hands: scrolling lays the work on the table ---------- */
{ const h = $('.hs'); if (h && !calm) { const at = $$('[data-at]', h), C = $$('h3', h).map((x) => [x.style.getPropertyValue('--c'), x.style.getPropertyValue('--d')]); let now = -1, asked = false;
  const set = () => { asked = false; const r = h.getBoundingClientRect(), p = Math.min(.999, Math.max(0, -r.top / (r.height - innerHeight))), n = Math.floor(p * C.length); if (n === now) return; now = n; h.dataset.s = n; h.style.setProperty('--c', C[n][0]); h.style.setProperty('--d', C[n][1]);
    for (const x of at) { const k = +x.dataset.at, one = /H3|LI/.test(x.tagName); x.classList.toggle('on', one || k === 0 ? k === n : k <= n); x.classList.toggle('was', k < n); } };
  addEventListener('scroll', () => { if (!asked) { asked = true; requestAnimationFrame(set); } }, { passive: true }); set(); } }

/* headings come up word by word, once. The words are always in the page */
if (!calm) { const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .2 });
  for (const h of $$('section h2:not(.sr)')) { if (h.getBoundingClientRect().top < innerHeight || h.children.length) continue; const w = h.textContent.trim().split(/\s+/); h.setAttribute('aria-label', w.join(' ')); h.replaceChildren(...w.flatMap((x, i) => { const o = document.createElement('span'), n = document.createElement('span'); o.className = 'w1'; o.ariaHidden = 'true'; n.textContent = x; n.style.setProperty('--i', i); o.append(n); return [o, ' ']; })); h.classList.add('rise'); io.observe(h); }
  /* each piece of work is drawn once when its card comes in */
  const seenOnce = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('go'); seenOnce.unobserve(e.target); } }), { threshold: .55 }); $$('.lean').forEach((x) => seenOnce.observe(x)); }
/* the row of ready jobs goes round: a second copy, for the eye only */
{ const u = $('#mv .slips'); if (u && !calm) for (const x of [...u.children]) { const c = x.cloneNode(true); c.ariaHidden = 'true'; $('a', c).tabIndex = -1; u.append(c); } }

/* ---------- the cards: light follows the finger, the card leans to it ---------- */
if (!calm && matchMedia('(hover: hover)').matches) for (const c of $$('.lean')) {
  c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; c.style.setProperty('--mx', x * 100 + '%'); c.style.setProperty('--my', y * 100 + '%'); c.style.setProperty('--ry', (x - .5) * 7 + 'deg'); c.style.setProperty('--rx', (.5 - y) * 7 + 'deg'); });
  c.addEventListener('pointerleave', () => { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); });
}
if (!calm && matchMedia('(hover: hover)').matches) { for (const g of $$('.glow')) g.addEventListener('pointermove', (e) => { const r = g.getBoundingClientRect(); g.style.setProperty('--mx', (e.clientX - r.left) / r.width * 100 + '%'); g.style.setProperty('--my', (e.clientY - r.top) / r.height * 100 + '%'); });
  for (const b of $$('.final .btn, #give .btn')) { b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); b.style.translate = `${(e.clientX - r.left - r.width / 2) * .22}px ${(e.clientY - r.top - r.height / 2) * .3}px`; }); b.addEventListener('pointerleave', () => { b.style.translate = ''; }); } }
$$('.need button').forEach((b) => b.addEventListener('click', () => {
  const n = b.dataset.need, go = () => { $$('.need button').forEach((x) => x.setAttribute('aria-pressed', x === b)); $$('.roster li').forEach((l) => { l.hidden = n !== 'all' && !!l.dataset.for && !l.dataset.for.split(' ').includes(n); }); };
  if (document.startViewTransition && !calm) document.startViewTransition(go); else go();
}));
/* coworkers other people brought */
(async () => { try { const base = (await (await fetch('/orbit/config.json')).json()).api.replace(/\/+$/, ''), { agents } = await (await fetch(base + '/api/agents')).json(); if (!agents?.length) return; const u = $('#guests'); u.append(...agents.slice(0, 6).map((a) => { const li = document.createElement('li'), k = document.createElement('a'), b = document.createElement('b'), s = document.createElement('span'); k.href = '/agents/#find'; b.textContent = a.name; s.textContent = a.does; k.append(b, s); li.append(k); return li; })); $('#guest-w').hidden = false; } catch { /* the page is whole without them */ } })();

/* ---------- once, when it comes into view ---------- */
{ const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; e.target.classList.add('in'); io.unobserve(e.target); if (calm) return; $$('[data-n]', e.target).forEach((b) => { const to = +b.dataset.n, t0 = performance.now(), f = (t) => { const k = Math.min(1, (t - t0) / 900); b.textContent = Math.round(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }); }), { threshold: .35 }); $$('.play').forEach((x) => io.observe(x)); }

/* what do you want: the ways to ask for a new one */
const askT = $('#ask-t'), ask = $('#ask');
ask.addEventListener('submit', () => { try { if (askT.value.trim()) sessionStorage.setItem('acw.job', askT.value.trim()); } catch { /* private window */ } });
askT.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask.requestSubmit(); } });
$$('[data-pick]').forEach((b) => b.addEventListener('click', () => { askT.value = b.dataset.pick; askT.focus(); }));
