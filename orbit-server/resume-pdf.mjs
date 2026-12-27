// A resume as a PDF that people and applicant systems can both read: one column, real text, standard headings, no tables or pictures.
// No library: the fonts are two that every PDF reader has. Fits one page by making the text a little smaller, never below 8.6 points.
const R = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const B = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
const MAP = { '•': 0x95, '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '…': 0x85, '€': 0x80 };
/* the text as the bytes of the font's own alphabet; accents that it lacks are taken off, the rest becomes "?" */
const bytes = (s) => [...String(s ?? '').normalize('NFC')].flatMap((c) => { const n = c.codePointAt(0); if (MAP[c]) return [MAP[c]]; if (n === 9 || n === 10) return [32]; if ((n >= 32 && n < 127) || (n >= 160 && n < 256)) return [n]; const p = c.normalize('NFD').replace(/[̀-ͯ]/g, ''); return p !== c && p.charCodeAt(0) < 127 ? [p.charCodeAt(0)] : [63]; });
const width = (s, size, bold) => bytes(s).reduce((n, b) => n + ((bold ? B : R)[b - 32] ?? (b === 0x95 ? 350 : 556)), 0) * size / 1000;
const lit = (s) => '(' + bytes(s).map((b) => (b === 40 || b === 41 || b === 92 ? '\\' + String.fromCharCode(b) : b < 127 ? String.fromCharCode(b) : '\\' + b.toString(8))).join('') + ')';
const W = 595.28, H = 841.89, X = 42, TOP = 40, END = H - 36;

function lay(r, size) {
  const pages = [[]], lead = size * 1.27; let y = TOP; const put = (op) => pages.at(-1).push(op); const n = (v) => v.toFixed(2);
  const room = (h) => { if (y + h > END) { pages.push([]); y = TOP; } };
  const say = (s, x, at, sz, bold) => put(`BT /${bold ? 'F2' : 'F1'} ${n(sz)} Tf ${n(x)} ${n(H - at)} Td ${lit(s)} Tj ET`);
  /* runs of bold and normal words, broken into lines */
  const para = (runs, { x = X, w = W - X - x, center = false, bullet = false } = {}) => {
    const words = runs.flatMap(([s, bold]) => String(s || '').split(/\s+/).filter(Boolean).map((t) => ({ t, bold: !!bold }))), lines = [[]]; let used = 0; const gap = size * 0.278;
    for (const o of words) { const ww = width(o.t, size, o.bold); if (used && used + gap + ww > w) { lines.push([]); used = 0; } used += (used ? gap : 0) + ww; lines.at(-1).push(o); }
    lines.forEach((l, i) => { room(lead); y += lead; const base = y - size * 0.28; if (bullet && !i) say('•', x - size * 0.95, base, size); let at = x; if (center) at = (W - width(l.map((o) => o.t).join(' '), size)) / 2; for (let k = 0; k < l.length;) { let e = k; while (e < l.length && l[e].bold === l[k].bold) e++; const s = l.slice(k, e).map((o) => o.t).join(' '); say(s + (e < l.length ? ' ' : ''), at, base, size, l[k].bold); at += width(s, size, l[k].bold) + gap; k = e; } });
  };
  const mid = (s, sz, bold) => { y += sz * 1.22; say(s, (W - width(s, sz, bold)) / 2, y - sz * 0.25, sz, bold); };
  const head = (s) => { room(lead * 3); y += size * 0.72; y += lead; say(s.toUpperCase(), X, y - size * 0.28, size * 1.05, true); put(`0.35 w 0.35 G ${X} ${n(H - y - 1)} m ${n(W - X)} ${n(H - y - 1)} l S`); y += 2; };
  const row = (runs, when) => { const w = when ? width(when, size, true) + 14 : 0; room(lead * 2); y += size * 0.18; const at = y, pg = pages.at(-1); para(runs, { w: W - 2 * X - w }); if (when) pg.push(`BT /F2 ${n(size)} Tf ${n(W - X - width(when, size, true))} ${n(H - (at + lead - size * 0.28))} Td ${lit(when)} Tj ET`); };
  mid(r.name || '', size * 1.9, true); if (r.headline) mid(r.headline, size * 1.12, true); if (r.contact?.length) para([[r.contact.join('  |  ')]], { center: true });
  if (r.summary) { head('Summary'); para([[r.summary]]); }
  if (r.skills?.length) { head('Skills'); for (const s of r.skills) para([[s.label + ':', true], [s.items]]); }
  if (r.experience?.length) { head('Experience'); for (const e of r.experience) { row([[e.role + (e.org ? ',' : ''), true], [e.org]], e.when); for (const b of e.bullets || []) para([[b]], { x: X + size * 1.3, w: W - 2 * X - size * 1.3, bullet: true }); } }
  if (r.projects?.length) { head('Projects'); for (const p of r.projects) para([[p.name + ':', true], [p.text]]); }
  if (r.education?.length) { head('Education'); for (const e of r.education) row([[e.degree + (e.school ? ',' : ''), true], [e.school]], e.when); }
  if (r.certs) { head('Certifications'); para([[r.certs]]); }
  return pages;
}

/* resume data -> the bytes of the PDF */
export function resumePdf(r) {
  let pages; for (let s = 10; s >= 8.6; s -= 0.1) { pages = lay(r, s); if (pages.length === 1) break; }
  if (pages.length > 1) pages = lay(r, 9.6); // it needs two pages: then in a size that reads well
  const obj = ['<< /Type /Catalog /Pages 2 0 R /Lang (en) >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>', `<< /Title ${lit(`${r.name} Resume`)} /Author ${lit(r.name)} >>`];
  for (const p of pages) { const s = p.join('\n'); obj.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${obj.length + 2} 0 R >>`); obj.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`); }
  let out = '%PDF-1.4\n'; const at = obj.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }); const x = out.length;
  out += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new TextEncoder().encode(out); // only plain ASCII is in it: everything else is written as an escape
}
export const resumeFileName = (r) => `${String(r.name || 'Resume').normalize('NFD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'My'}-Resume.pdf`;
