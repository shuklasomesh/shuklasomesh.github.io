// The cover image and the profile photo. Everything here happens in this browser: no picture is sent to us.
const BG = 1584, BH = 396;
export const LOOKS = [
  { name: 'Ink', bg: '#14161B', ink: '#FFFFFF', soft: '#B9C0D0', mark: '#7D9BFF', art: 'arcs' },
  { name: 'Paper', bg: '#F4F2EE', ink: '#14161B', soft: '#4A4E59', mark: '#2456E6', art: 'blocks' },
  { name: 'Forest', bg: '#123B33', ink: '#FFFFFF', soft: '#BFE0D4', mark: '#F2C230', art: 'waves' },
  { name: 'Clay', bg: '#C9502E', ink: '#FFFFFF', soft: '#FFE3D8', mark: '#14161B', art: 'dots' },
];
const ART = {
  arcs(g, c) { g.lineWidth = 26; g.strokeStyle = c.mark; for (let i = 0; i < 5; i++) { g.globalAlpha = 1 - i * 0.18; g.beginPath(); g.arc(0, BH, 120 + i * 62, -Math.PI / 2, 0); g.stroke(); } },
  blocks(g, c) { const s = 66; for (let y = 0; y < 6; y++) for (let x = 0; x < 7; x++) if ((x * 7 + y * 5 + x * y) % 3) { g.globalAlpha = 0.16 + ((x * 3 + y * 5) % 5) * 0.17; g.fillStyle = (x + y) % 4 ? c.mark : c.ink; g.fillRect(x * s, y * s, s - 6, s - 6); } },
  waves(g, c) { g.lineWidth = 9; g.strokeStyle = c.mark; for (let i = 0; i < 9; i++) { g.globalAlpha = 0.25 + i * 0.08; g.beginPath(); for (let x = -10; x <= 480; x += 6) g.lineTo(x, 40 + i * 42 + Math.sin(x / 62 + i * 0.7) * 20); g.stroke(); } },
  dots(g, c) { g.fillStyle = c.mark; for (let y = 0; y < 9; y++) for (let x = 0; x < 11; x++) { g.globalAlpha = 0.9 - x * 0.07; g.beginPath(); g.arc(24 + x * 44, 22 + y * 44, 4 + ((x + y * 2) % 5) * 2.6, 0, 7); g.fill(); } },
};
/* LinkedIn lays the round photo over the left of the cover, so the words stand on the right */
export function drawBanner(canvas, look, line, skills) {
  canvas.width = BG; canvas.height = BH; const g = canvas.getContext('2d'); g.fillStyle = look.bg; g.fillRect(0, 0, BG, BH);
  g.save(); ART[look.art](g, look); g.restore();
  const x = 600, room = BG - x - 70, font = '"Geist", system-ui, "Noto Sans Devanagari", sans-serif'; g.textBaseline = 'alphabetic';
  const wrap = () => { const out = ['']; for (const w of String(line).trim().split(/\s+/)) { const t = (out.at(-1) + ' ' + w).trim(); if (g.measureText(t).width > room && out.at(-1)) out.push(w); else out[out.length - 1] = t; } return out; };
  let size = 84, rows; do { size -= 4; g.font = `700 ${size}px ${font}`; rows = wrap(); } while (size > 32 && (rows.length > 2 || rows.some((r) => g.measureText(r).width > room)));
  const list = String(skills).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 5), high = rows.length * size * 1.12 + (list.length ? 66 : 0);
  let y = (BH - high) / 2 + size * 0.88; g.fillStyle = look.ink; for (const r of rows) { g.fillText(r, x, y); y += size * 1.12; }
  if (!list.length) return;
  let s = 34; do g.font = `500 ${--s}px ${font}`; while (s > 18 && g.measureText(list.join('   ')).width > room);
  g.fillStyle = look.soft; g.fillText(list.join('   '), x, y - size * 0.88 + 66);
}

/* ---------------- the photo: the person stays exactly as they are; only the background and the light change ---------------- */
const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21', MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
let cutter;
async function maskOf(img) {
  cutter ??= (async () => { const { FilesetResolver, ImageSegmenter } = await import(LIB + '/vision_bundle.mjs'); return ImageSegmenter.createFromOptions(await FilesetResolver.forVisionTasks(LIB + '/wasm'), { baseOptions: { modelAssetPath: MODEL }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false }); })().catch((e) => { cutter = null; throw e; });
  const r = (await cutter).segment(img), m = r.confidenceMasks.at(-1), v = m.getAsFloat32Array(), c = Object.assign(document.createElement('canvas'), { width: m.width, height: m.height }), g = c.getContext('2d'), d = g.createImageData(m.width, m.height);
  for (let i = 0; i < v.length; i++) d.data[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (v[i] - 0.35) / 0.4));
  g.putImageData(d, 0, 0); r.close(); return c;
}
export async function openPhoto(file) {
  const bmp = await createImageBitmap(file); if (Math.min(bmp.width, bmp.height) < 200) throw new Error('This picture is too small. Choose one of at least 400 by 400.');
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), img = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  img.getContext('2d').drawImage(bmp, 0, 0, img.width, img.height);
  let person = null, start = { zoom: 1.2, x: 0.5, y: 0.2 };
  try { const mask = await maskOf(img); person = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }); const g = person.getContext('2d'); g.drawImage(mask, 0, 0, img.width, img.height); g.globalCompositeOperation = 'source-in'; g.drawImage(img, 0, 0); start = fit(mask, img); } catch { /* without it the photo keeps its background */ }
  return { img, person, start };
}
/* the head in the middle, with a little air above it: found from the outline of the person */
function fit(mask, img) {
  const { width: w, height: h } = mask, a = mask.getContext('2d').getImageData(0, 0, w, h).data, on = (x, y) => a[(y * w + x) * 4 + 3] > 128;
  let top = 0; for (; top < h; top++) { let n = 0; for (let x = 0; x < w; x++) n += on(x, top); if (n > w * 0.03) break; }
  if (top === h) return { zoom: 1.2, x: 0.5, y: 0.2 };
  let sum = 0, n = 0; for (let y = top; y < Math.min(h, top + h * 0.15); y++) for (let x = 0; x < w; x++) if (on(x, y)) { sum += x; n++; }
  const zoom = 1.2, side = Math.min(img.width, img.height) / zoom, at = (want, all) => Math.min(1, Math.max(0, all > side ? want / (all - side) : 0));
  return { zoom, x: at((sum / n / w) * img.width - side / 2, img.width), y: at((top / h) * img.height - side * 0.1, img.height) };
}
export function drawPhoto(canvas, { img, person }, { back = 'keep', zoom = 1, x = 0.5, y = 0.3, light = 1 }) {
  const S = 800, side = Math.min(img.width, img.height) / zoom, sx = (img.width - side) * x, sy = (img.height - side) * y; canvas.width = canvas.height = S; const g = canvas.getContext('2d');
  const put = (c) => g.drawImage(c, sx, sy, side, side, 0, 0, S, S); g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
  if (back === 'keep' || !person) { g.filter = `brightness(${light})`; put(img); g.filter = 'none'; return; }
  if (back === 'blur') { g.filter = 'blur(18px)'; g.drawImage(img, sx, sy, side, side, -30, -30, S + 60, S + 60); }
  else { const r = g.createRadialGradient(S / 2, S * 0.4, 60, S / 2, S / 2, S * 0.75); r.addColorStop(0, back[0]); r.addColorStop(1, back[1]); g.fillStyle = r; g.fillRect(0, 0, S, S); }
  g.filter = `brightness(${light})`; put(person); g.filter = 'none';
}
