// How a checked website is shown: on /check/ for anyone, and in the app. The same words in both places.
const LEVEL = { stop: 'Keeps people out', hurts: 'Costs you people', small: 'Small, but easy' };
/* seven places we look, always in the same order, so two looks can be laid side by side. Green means we found nothing wrong there, not that it is perfect */
const PLACES = [['Opens', ['parked', 'http', 'empty', 'www']], ['Google', ['noindex', 'robots', 'canonical', 'sitemap', 'twins']], ['Words', ['title', 'description', 'h1']], ['Links', ['dead', 'act']], ['Phone', ['phone', 'slow']], ['Shared', ['image']], ['Pages', ['one']]], WORST = ['stop', 'hurts', 'small'], DOT = { stop: '🟥', hurts: '🟧', small: '🟨', ok: '🟩' };
export const marks = (r) => PLACES.map(([name, ids]) => { const l = r.problems.filter((p) => ids.includes(p.id)).map((p) => p.level); return { name, level: WORST.find((w) => l.includes(w)) || 'ok' }; });
export const dots = (ms) => ms.map((m) => DOT[m.level]).join('');
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s);
export const headline = (r) => { const n = r.problems.length, s = r.problems.filter((p) => p.level === 'stop').length; return !n ? 'Nothing is in the way. People do not know it is there.' : s ? (s === 1 ? 'One thing keeps people out.' : `${s} things keep people out.`) : n === 1 ? 'The door is open. One thing is in the way.' : `The door is open. ${n} things are in the way.`; };
/* what a stranger meets before they ever open the site */
export function previews(r, esc) {
  const t = r.title || r.host, d = r.description;
  return `<div class="sc-p"><figure><figcaption>How it can look in Google</figcaption><div class="sc-g"><span>${esc(r.host)}</span><b>${esc(cut(t, 60))}</b><p>${d ? esc(cut(d, 155)) : '<i>No description, so Google picks any text from the page.</i>'}</p></div></figure>
    <figure><figcaption>How your link looks when it is shared</figcaption><div class="sc-w"><div>${r.picture ? `<img src="${esc(r.picture)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<em>No picture</em>'}<b>${esc(cut(t, 70))}</b>${d ? `<p>${esc(cut(d, 90))}</p>` : ''}<span>${esc(r.host)}</span></div></div></figure></div>`;
}
export function problems(r, esc) {
  if (!r.problems.length) return ''; let last = '';
  return `<div class="sc-l">${r.problems.map((p) => { const h = p.level !== last ? `<h3 class="lv-${p.level}">${LEVEL[p.level]}</h3>` : ''; last = p.level; return `${h}<article><h4>${esc(p.title)}</h4><p>${esc(p.saw)} ${esc(p.why)}</p><details><summary>How to fix it</summary><p>${esc(p.fix)}</p></details></article>`; }).join('')}</div>`;
}
