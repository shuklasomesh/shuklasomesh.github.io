// Reads the file WhatsApp makes when you press "Export chat" (.txt on Android, .zip on iPhone). It happens on the person's
// own device: photos and voice notes in the file are never opened, and nothing here talks to the internet.
const HEAD = [/^\[(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([^\]\d]{0,14})\]\s*(.*)$/u, /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([^\d\s-][^\d-]{0,12}?)?\s+-\s(.*)$/u];
const GONE = /^(this message was deleted|you deleted this message|waiting for this message|messages and calls are end-to-end|यह मैसेज (डिलीट|मिटा)|null$)/i;
const VOICE = /^(audio omitted|(\S.*\.(opus|m4a|mp3|aac|ogg))( \([^)]*\))?|<attached: .*\.(opus|m4a|mp3|aac|ogg)>)$/i;
const FILE = /^(<[^>]*(omitted|media|मीडिया)[^>]*>|(image|video|sticker|gif|document|contact card|video note) omitted|<attached: [^>]+>|\S.*\.(jpe?g|png|webp|mp4|pdf|vcf|docx?|xlsx?|gif|3gp|heic) \([^)]*\))$/i;
const pad = (n) => String(n).padStart(2, '0');

function hour(h, half) {
  const s = String(half || '').toLowerCase().replace(/[.\s]/g, ''); if (/^(pm|अपराह्न|दोपहर|शाम)/.test(s)) return h < 12 ? h + 12 : h; if (/^(am|पूर्वाह्न)/.test(s)) return h === 12 ? 0 : h; return h;
}
/* 03/04/26 can be March or April. The order that never goes back in time, and never into the future, is the right one */
function orderOf(rows, today) {
  if (rows.some((r) => r.d[0] > 31)) return (d) => d;
  const full = (y) => (y < 100 ? 2000 + y : y); const ways = [(d) => [full(d[2]), d[1], d[0]], (d) => [full(d[2]), d[0], d[1]]];
  const bad = ways.map((w) => { let n = 0, was = 0; for (const r of rows) { const [y, m, d] = w(r.d); if (m > 12 || d > 31 || !m || !d) n += 1000; const v = y * 10000 + m * 100 + d; if (v < was) n += 10; if (v > today) n += 5; was = v; } return n; });
  return ways[bad[1] < bad[0] ? 1 : 0];
}
export function parseChat(raw, now = new Date()) {
  const rows = []; let cur = null;
  for (const l of String(raw || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[\u202f\u00a0]/g, ' ').split(/\r\n?|\n/)) {
    const m = HEAD[0].exec(l) || HEAD[1].exec(l);
    if (m) { cur = { d: [+m[1], +m[2], +m[3]], h: hour(+m[4], m[6]), min: +m[5], body: m[7] }; rows.push(cur); } else if (cur) cur.body += '\n' + l;
  }
  const when = orderOf(rows, now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate()); const msgs = []; let voice = 0, media = 0;
  for (const r of rows) {
    const m = /^([^:\n]{1,80}): ?([\s\S]*)$/.exec(r.body); if (!m) continue; // "You changed the group name" has no sender
    let x = m[2].replace(/<this message was edited>/i, '').trim(); if (!x || GONE.test(x)) continue; if (VOICE.test(x)) { voice++; x = '[voice note]'; } else if (FILE.test(x)) { media++; x = '[photo or file]'; }
    const [y, mo, d] = when(r.d); msgs.push({ t: `${y}-${pad(mo)}-${pad(d)}T${pad(r.h)}:${pad(r.min)}`, by: m[1].trim(), x: x.slice(0, 1500) });
  }
  return { msgs, people: [...new Set(msgs.map((x) => x.by))], voice, media };
}

/* only the list of contents and the text file are read, so a big export with videos opens at once */
async function unzip(file) {
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer()); const v = new DataView(tail.buffer); let e = tail.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('This zip file does not open.');
  const at = v.getUint32(e + 16, true), size = v.getUint32(e + 12, true); const dir = new Uint8Array(await file.slice(at, at + size).arrayBuffer()); const d = new DataView(dir.buffer); const out = []; let p = 0;
  while (p + 46 <= dir.length && d.getUint32(p, true) === 0x02014b50) {
    const how = d.getUint16(p + 10, true), packed = d.getUint32(p + 20, true), n = d.getUint16(p + 28, true), skip = n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true), from = d.getUint32(p + 42, true); const name = new TextDecoder().decode(dir.slice(p + 46, p + 46 + n)); p += 46 + skip;
    if (!/\.txt$/i.test(name) || packed > 30e6 || out.length > 40) continue;
    const h = new DataView(await file.slice(from, from + 30).arrayBuffer()); const body = file.slice(from + 30 + h.getUint16(26, true) + h.getUint16(28, true)).slice(0, packed);
    out.push({ name, text: await new Response(how === 8 ? body.stream().pipeThrough(new DecompressionStream('deflate-raw')) : body).text() });
  }
  return out;
}
const titleOf = (name) => { const s = String(name).split('/').pop().replace(/\.(txt|zip)$/i, '').replace(/\s*\(\d+\)$/, ''); return (/^WhatsApp (?:Business )?Chat (?:with|-) (.+)$/i.exec(s)?.[1] || s).trim(); };
/* one file in, chats out: { title, msgs, people, group, voice, media } */
export async function readChatFile(file, now) {
  const zip = new Uint8Array(await file.slice(0, 4).arrayBuffer()); const parts = zip[0] === 0x50 && zip[1] === 0x4b ? await unzip(file) : [{ name: file.name, text: await file.text() }]; const out = [];
  for (const p of parts) { const c = parseChat(p.text, now); if (!c.msgs.length) continue; const t = titleOf(/^_?chat\.txt$/i.test(p.name.split('/').pop()) ? file.name : p.name); out.push({ ...c, title: c.people.includes(t) ? t : c.people.find((x) => t.includes(x)) || t, group: c.people.length > 2 }); }
  if (!out.length) throw new Error(`${file.name}: this is not a WhatsApp chat export.`); return out;
}
/* somebody wrote and you never answered: only their name is in the chat, so there is nobody to choose */
export const onlyThem = (c) => c.people.length === 1 && c.people[0] === c.title;
/* which of the two is you: the name you gave before, the name in every chat, or the one the chat is not called after */
export function whoAmI(chats, known) {
  const two = chats.filter((c) => !c.group && !onlyThem(c)); if (known && two.every((c) => c.people.includes(known))) return known;
  const n = new Map(); for (const c of two) for (const p of c.people) n.set(p, (n.get(p) || 0) + 1); const all = [...n].filter(([, x]) => x === two.length).map(([p]) => p); if (two.length > 1 && all.length === 1) return all[0];
  const left = new Set(two.flatMap((c) => (c.people.includes(c.title) ? c.people.filter((p) => p !== c.title) : []))); return left.size === 1 ? [...left][0] : '';
}
