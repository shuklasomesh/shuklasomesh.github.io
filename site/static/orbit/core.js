// Chief's room: a living core in the middle, everybody of the team around it, and light that runs to whoever worked today.
import { bot } from './bots.js';
const TINT = {};
let voice = { s: '', loud: 0 }; addEventListener('acw-voice', (e) => { voice = e.detail; });
export function mountCore(host, team, go) {
  if (!host || host.dataset.on) return; host.dataset.on = 1; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.setAttribute('aria-hidden', 'true'); host.append(cv);
  const xs = team.slice(0, 10), at = xs.map((_, i) => (i / xs.length) * Math.PI * 2 - Math.PI / 2); const nodes = xs.map((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'co-n' + (c.busy ? ' busy' : ''); b.innerHTML = bot(c.face || c.key); const t = document.createElement('span'); t.textContent = c.name; b.append(t); if (c.text) b.title = c.text; b.onclick = () => go(c); b.style.setProperty('--d', `${0.25 + i * 0.07}s`); host.append(b); return b; });
  const dots = Array.from({ length: 260 }, (_, i) => { const y = 1 - (i / 259) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
  let W = 0, R = 0, raf = 0, seen = true, amp = 0, born = performance.now(); const sparks = [];
  const size = () => { const w = host.clientWidth; if (!w || w === W) return; W = w; const q = Math.min(2, devicePixelRatio || 1); cv.width = cv.height = w * q; g.setTransform(q, 0, 0, q, 0, 0); R = w * 0.4; nodes.forEach((b, i) => { b.style.left = `${w / 2 + Math.cos(at[i]) * R}px`; b.style.top = `${w / 2 + Math.sin(at[i]) * R}px`; }); };
  const arc = (r, a, b, w, c) => { g.beginPath(); g.arc(0, 0, r, a, b); g.lineWidth = w; g.strokeStyle = c; g.stroke(); };
  function frame(now) {
    size(); if (!W) return; const t = Math.max(0, now - born) / 1000, up = calm ? 1 : Math.min(1, t / 1.4), grow = 1 - (1 - up) ** 3, live = voice.s === 'listening' || voice.s === 'speaking', want = voice.s === 'listening' ? 0.25 + voice.loud : voice.s === 'speaking' ? 0.45 + 0.35 * Math.abs(Math.sin(t * 9) * Math.sin(t * 5.3)) : voice.s ? 0.3 : 0; amp += (want - amp) * 0.16; const spin = t * (voice.s === 'thinking' || voice.s === 'connecting' ? 2.2 : 0.5), core = W * 0.135 * grow * (1 + amp * 0.22), hot = voice.s === 'listening' ? '255,216,77' : voice.s === 'thinking' ? '196,140,255' : '96,176,255';
    g.clearRect(0, 0, W, W); g.save(); g.translate(W / 2, W / 2); const glow = g.createRadialGradient(0, 0, 0, 0, 0, W * (0.3 + amp * 0.1)); glow.addColorStop(0, `rgba(${hot},.5)`); glow.addColorStop(0.45, `rgba(${hot},.13)`); glow.addColorStop(1, `rgba(${hot},0)`); g.fillStyle = glow; g.fillRect(-W / 2, -W / 2, W, W);
    /* the cables, and what runs along them */
    xs.forEach((c, i) => { const x = Math.cos(at[i]) * R * grow, y = Math.sin(at[i]) * R * grow; g.beginPath(); g.moveTo(0, 0); g.lineTo(x, y); g.lineWidth = 1.2; g.strokeStyle = `rgba(180,210,255,${c.busy ? 0.34 : 0.13})`; g.stroke(); });
    if (!calm && up === 1 && Math.random() < 0.05) { const w = xs.map((c, i) => (c.busy ? [i, i, i, i] : [i])).flat(); if (w.length) sparks.push({ i: w[(Math.random() * w.length) | 0], p: 0, out: Math.random() < 0.5 }); }
    for (let n = sparks.length - 1; n >= 0; n--) { const s = sparks[n]; s.p += 0.014; if (s.p >= 1) { if (s.out) { const b = nodes[s.i]; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); } sparks.splice(n, 1); continue; } const e = s.out ? s.p : 1 - s.p, a = at[s.i], col = TINT[xs[s.i].key] || '#9CC4FF'; for (let k = 0; k < 9; k++) { const q = Math.max(0, Math.min(1, e + (s.out ? -k : k) * 0.012)); g.beginPath(); g.arc(Math.cos(a) * R * q, Math.sin(a) * R * q, 4 - k * 0.38, 0, 7); g.globalAlpha = 1 - k / 9; g.fillStyle = col; g.fill(); } g.globalAlpha = 1; }
    /* rings: ticks, two arcs that turn against each other */
    const tick = core * 1.95; g.save(); g.rotate(-spin * 0.22); for (let k = 0; k < 72; k++) { g.rotate(Math.PI / 36); g.fillStyle = `rgba(200,225,255,${k % 6 ? 0.22 : 0.7})`; g.fillRect(tick, -0.7, k % 6 ? 5 : 11, 1.4); } g.restore();
    arc(core * 1.66, spin, spin + 1.9, 3, `rgba(${hot},.95)`); arc(core * 1.66, spin + Math.PI, spin + Math.PI + 1.1, 3, `rgba(${hot},.5)`); arc(core * 1.44, -spin * 1.5, -spin * 1.5 + 2.7, 1.5, 'rgba(255,255,255,.6)');
    /* the core: a ball of points that swells with the voice */
    const ca = Math.cos(spin * 0.7), sa = Math.sin(spin * 0.7), cb = Math.cos(0.42), sb = Math.sin(0.42); for (const [x, y, z] of dots) { const x1 = x * ca + z * sa, z1 = z * ca - x * sa, y1 = y * cb - z1 * sb, z2 = y * sb + z1 * cb, wob = 1 + (live ? amp * 0.34 * Math.sin(y * 7 + t * 8) : 0.03 * Math.sin(y * 5 + t * 1.6)), f = (z2 + 1.5) / 2.5; g.beginPath(); g.arc(x1 * core * wob, y1 * core * wob, 0.7 + f * 1.7, 0, 7); g.fillStyle = z2 > 0.35 ? `rgba(255,255,255,${0.35 + f * 0.6})` : `rgba(${hot},${0.2 + f * 0.5})`; g.fill(); }
    g.restore();
  }
  const loop = (now) => { raf = 0; if (!host.isConnected) { seen = false; io.disconnect(); return; } frame(now); if (seen && !document.hidden && !calm) raf = requestAnimationFrame(loop); }; const wake = () => { if (!raf) raf = requestAnimationFrame(loop); };
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }); io.observe(host); document.addEventListener('visibilitychange', wake); new ResizeObserver(wake).observe(host); host.wake = () => { io.observe(host); wake(); }; wake();
}
