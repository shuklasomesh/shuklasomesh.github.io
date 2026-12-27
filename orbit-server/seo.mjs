// What an article must have before it may go out on our own blog without being read. Counted, not guessed:
// each line is something a search engine or a reader really uses, and each comes back in words Writer can act on.
const SMALL = new Set('a an and any are as at be but by can do does for from get have how i if in into is it its me my not of on one or our should so that the their them they this to up vs was we what when where which who why will with without you your'.split(' '));
const stem = (w) => w.replace(/(ing|ies|es|ed|s)$/, '').slice(0, 7); const wordsOf = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
export const keysOf = (ask) => [...new Set(wordsOf(ask).filter((w) => w.length > 1 && !SMALL.has(w)).map(stem))];
const has = (s, keys) => { const w = new Set(wordsOf(s).map(stem)); return keys.filter((k) => w.has(k)).length / (keys.length || 1); };
export function seoFaults(markdown, { ask = '', titles = [] } = {}) {
  const [, head = '', body = ''] = String(markdown || '').replace(/\r\n?/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) || []; const fm = (k) => (head.match(new RegExp(`^${k}:[ \\t]*(.*)$`, 'm')) || [])[1]?.trim().replace(/^["']|["']$/g, '') || '';
  const out = [], title = fm('title'), about = fm('description'), text = body.replace(/```[\s\S]*?```/g, ' ').trim(), keys = keysOf(ask);
  if (title.length < 25 || title.length > 70) out.push(`The title has ${title.length} characters. Google shows about 60: make it 25 to 70.`);
  if (about.length < 90 || about.length > 158) out.push(`The description has ${about.length} characters. Make it 90 to 155, and end it with a full sentence.`);
  const first = (text.split(/\n\s*\n/).find((p) => p.trim() && !/^[#|>\-*\d]/.test(p.trim())) || '').trim(), open = wordsOf(first).length;
  if (keys.length) {
    if (has(title, keys) < 0.5) out.push(`The title misses the words people type: "${ask}".`);
    if (has(about, keys) < 0.4) out.push(`The description misses the words people type: "${ask}".`);
    if (has(first, keys) < 0.5) out.push(`The first paragraph does not answer "${ask}" in those words.`);
    const same = text.toLowerCase().split(ask.toLowerCase()).length - 1; if (same > 5) out.push(`"${ask}" stands ${same} times word for word. That reads like a trick: say it in other ways.`);
  }
  if (open < 20 || open > 110) out.push(`The first paragraph has ${open} words. Give the whole answer in 25 to 90.`);
  if (/\\n(\\n|#|-|\d)/.test(text)) out.push('Line breaks are written as \\n in the text. Use real line breaks.');
  const n = wordsOf(text).length; if (n < 700) out.push(`The article has ${n} words. Cover what the reader still has to know: at least 800.`);
  if (/^# /m.test(text)) out.push('The body has a second main heading (#). Use ## for sections.');
  const [main, faq] = text.split(/^## (?:FAQ|Frequently asked[^\n]*)\s*$/im); if ((main.match(/^## /gm) || []).length < 3) out.push('Fewer than three sections with ## headings.');
  if (((faq || '').match(/^### /gm) || []).length < 2) out.push('The "## FAQ" section with at least two "### question" entries is missing.');
  const links = [...text.matchAll(/(?<!!)\[[^\]]+\]\(([^)\s]+)\)/g)].map((m) => m[1]); if (!links.some((u) => /^\/blog\/[\w-]+/.test(u))) out.push('No link to another article of ours (/blog/...) that helps this reader.');
  const plain = (s) => wordsOf(s).join(' '); if (titles.some((t) => plain(t) === plain(title))) out.push('Another article already has this title.');
  return out;
}
