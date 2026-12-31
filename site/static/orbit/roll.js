// Numbers roll to their new value, each once, not on every redraw.
const was = new Map(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let ready = null;
async function roll(view) {
  const all = [...view.querySelectorAll('.nums b')].filter((b) => /^\d{1,7}$/.test(b.textContent)); if (!all.length || calm) return;
  await (ready ||= import('./lib/number-flow.js'));
  for (const b of all) { if (!b.isConnected || !/^\d+$/.test(b.textContent)) continue; const to = Number(b.textContent), key = document.documentElement.dataset.room + ' ' + (b.nextElementSibling?.textContent || ''), n = document.createElement('number-flow'); b.replaceChildren(n); n.update(was.get(key) ?? 0); was.set(key, to); requestAnimationFrame(() => n.update(to)); }
}
export function rolling(view) { let t; const go = () => { clearTimeout(t); t = setTimeout(() => roll(view).catch(() => {}), 30); }; new MutationObserver(go).observe(view, { childList: true }); go(); }
