// A small, dependency-free Markdown converter for blog posts.
// Supports: headings, paragraphs, lists (one nesting level), fenced code with highlighting,
// blockquotes, tables, images, links, bold, italic, inline code, horizontal rules.
// Raw HTML in posts is escaped on purpose.

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const slugify = (s) => String(s).toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-');
const stripTags = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/* ---------- syntax highlighting (small and good enough for blog code) ---------- */
const KW = {
  java: 'public private protected static final void return if else throw throws new var record class interface extends implements this null true false try catch finally import package for while switch case break continue instanceof enum abstract synchronized',
  js: 'const let var function return if else throw new class extends import export from default async await try catch finally for while of in null undefined true false this typeof',
  python: 'def return if elif else for in while import from as class with assert lambda None True False and or not await async yield pass raise try except finally',
  sql: 'select from where insert into values update set delete create table index unique primary key foreign references join left right inner on group by order limit and or not null default constraint alter add drop',
  bash: 'if then else fi for do done while case esac function return export echo cd',
  yaml: '', json: '', text: ''
};
const LANG = { java: 'java', kt: 'java', js: 'js', javascript: 'js', ts: 'js', typescript: 'js', jsx: 'js', tsx: 'js', py: 'python', python: 'python', sql: 'sql', sh: 'bash', bash: 'bash', shell: 'bash', yml: 'yaml', yaml: 'yaml', json: 'json' };

export function highlight(code, langRaw) {
  const lang = LANG[(langRaw || '').toLowerCase()] || 'text';
  if (lang === 'text') return esc(code);
  const kws = new Set((KW[lang] || '').split(' ').filter(Boolean));
  const comment = lang === 'python' || lang === 'bash' || lang === 'yaml' ? '#[^\\n]*' : lang === 'sql' ? '--[^\\n]*' : '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/';
  const re = new RegExp('(' + comment + ')|("""[\\s\\S]*?"""|"(?:[^"\\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\\n]|\\\\.)*\'|`(?:[^`\\\\]|\\\\.)*`)|(@[A-Za-z_]+)|\\b([A-Za-z_][A-Za-z0-9_]*)\\b|\\b(\\d+(?:\\.\\d+)?)\\b', 'g');
  let out = '', last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    if (m[1]) out += '<span class="tk-c">' + esc(m[1]) + '</span>';
    else if (m[2]) out += '<span class="tk-s">' + esc(m[2]) + '</span>';
    else if (m[3]) out += '<span class="tk-a">' + esc(m[3]) + '</span>';
    else if (m[4]) {
      const w = m[4], low = lang === 'sql' ? w.toLowerCase() : w;
      if (kws.has(low)) out += '<span class="tk-k">' + esc(w) + '</span>';
      else if (lang === 'yaml' || lang === 'json') out += esc(w);
      else if (/^[A-Z]/.test(w)) out += '<span class="tk-t">' + esc(w) + '</span>';
      else if (code[re.lastIndex] === '(') out += '<span class="tk-f">' + esc(w) + '</span>';
      else out += esc(w);
    } else if (m[5]) out += '<span class="tk-n">' + m[5] + '</span>';
    last = re.lastIndex;
  }
  return out + esc(code.slice(last));
}

/* ---------- inline ---------- */
const safeUrl = (u) => (/^(https?:|mailto:|\/|#|\.\.?\/)/i.test(u) ? u : '#');
export function inline(src) {
  const stash = [];
  const keep = (html) => '\u0000' + (stash.push(html) - 1) + '\u0000';
  let s = String(src);
  s = s.replace(/`([^`]+)`/g, (_, c) => keep('<code>' + esc(c) + '</code>'));
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, alt, url, t) => keep('<img src="' + esc(safeUrl(url)) + '" alt="' + esc(alt) + '"' + (t ? ' title="' + esc(t) + '"' : '') + ' loading="lazy">'));
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, text, url) => {
    const ext = /^https?:/i.test(url);
    return keep('<a href="' + esc(safeUrl(url)) + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '>' + inlineText(text) + '</a>');
  });
  s = inlineText(s);
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[+i]);
}
function inlineText(s) {
  // escape first, but keep stash markers intact
  let t = esc(s);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  t = t.replace(/(^|[^"'>\w])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, (_, p, u) => p + '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>');
  return t;
}

/* ---------- blocks for articles: ```bars (label | percent | said), ```tick (one line each), ```copy, ```check ---------- */
const BLOCKS = {
  bars: (rows) => '<ul class="b-bars">' + rows.map((r) => { const [label, n, said] = r.split('|').map((x) => x.trim()); const v = Math.max(0, Math.min(100, Number(n) || 0)); return '<li><span class="l">' + esc(label) + '</span><span class="n">' + esc(said || v + '%') + '</span><span class="t" aria-hidden="true"><i style="width:' + v + '%"></i></span></li>'; }).join('') + '</ul>',
  tick: (rows) => '<ul class="b-tick">' + rows.map((r) => '<li><label><input type="checkbox"><span>' + inline(r.trim()) + '</span></label></li>').join('') + '</ul>',
  copy: (_, code) => '<div class="b-copy"><pre><code>' + esc(code) + '</code></pre><button type="button" class="b-cp">Copy</button></div>',
  check: (rows) => '<form class="b-check" action="/check/" method="get"><label><span>' + esc(rows[0] || 'Your website') + '</span><input name="u" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="example.com" maxlength="300" required></label><button class="btn dark" type="submit">Look at it</button></form>'
};
/* the same blocks as plain Markdown, for readers that are not browsers */
export const plainBlocks = (src) => String(src).replace(/^```(bars|tick|copy|check)\n([\s\S]*?)\n```$/gm, (_, k, body) => k === 'check' ? 'Check a website: https://aicoworkerr.si/check/' : k === 'copy' ? '```text\n' + body + '\n```' : body.split('\n').filter((l) => l.trim()).map((l) => { if (k === 'tick') return '- [ ] ' + l.trim(); const [a, n, said] = l.split('|').map((x) => x.trim()); return `- ${a}: ${said || n + '%'}${said && !said.includes('%') ? ` (${n}%)` : ''}`; }).join('\n'));

/* ---------- blocks ---------- */
export function md(source) {
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
  const html = [], toc = [], faq = [];
  const ids = new Set(); let words = 0;
  let inFaq = false, cur = null;
  const uid = (base) => { let id = base || 'section', n = 2; while (ids.has(id)) id = base + '-' + n++; ids.add(id); return id; };
  const push = (h) => html.push(h);
  const addAnswer = (h) => { if (inFaq && cur) cur.a.push(stripTags(h)); };

  let i = 0;
  const isBlank = (l) => /^\s*$/.test(l);
  const isFence = (l) => /^```/.test(l);
  const isHeading = (l) => /^#{1,4}\s+\S/.test(l);
  const isHr = (l) => /^(-{3,}|\*{3,}|_{3,})\s*$/.test(l);
  const isQuote = (l) => /^>\s?/.test(l);
  const isList = (l) => /^(\s*)([-*+]|\d+\.)\s+\S/.test(l);
  const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes('-');
  const startsBlock = (l, next) => isFence(l) || isHeading(l) || isHr(l) || isQuote(l) || isList(l) || (l.includes('|') && next !== undefined && isTableSep(next));

  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) { i++; continue; }

    if (isFence(line)) {
      const lang = line.replace(/^```/, '').trim().split(/\s+/)[0] || '';
      const buf = []; i++;
      while (i < lines.length && !isFence(lines[i])) buf.push(lines[i++]);
      i++;
      const code = buf.join('\n');
      if (BLOCKS[lang]) { words += code.split(/\s+/).filter(Boolean).length; push(BLOCKS[lang](buf.filter((l) => l.trim()), code)); continue; }
      words += code.split(/\s+/).filter(Boolean).length / 3;
      push('<pre class="code" data-lang="' + esc(lang || 'text') + '"><code>' + highlight(code, lang) + '</code></pre>');
      continue;
    }

    if (isHeading(line)) {
      const m = line.match(/^(#{1,4})\s+(.*?)\s*#*\s*$/); const level = Math.max(2, m[1].length); // body starts at h2
      const text = inline(m[2]); const plain = stripTags(text); const id = uid(slugify(plain));
      if (level === 2) { inFaq = /^faq\b|frequently asked/i.test(plain); cur = null; toc.push({ id, text: plain }); }
      if (level === 3 && inFaq) { cur = { q: plain, a: [] }; faq.push(cur); }
      push('<h' + level + ' id="' + id + '"><a class="anchor" href="#' + id + '" aria-label="Link to this section">#</a>' + text + '</h' + level + '>');
      words += plain.split(/\s+/).length; i++; continue;
    }

    if (isHr(line)) { push('<hr>'); i++; continue; }

    if (isQuote(line)) {
      const buf = [];
      while (i < lines.length && isQuote(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      const inner = md(buf.join('\n')); words += inner.words;
      push('<blockquote>' + inner.html + '</blockquote>'); continue;
    }

    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const head = cells(line); const aligns = cells(lines[i + 1]).map(c => (/^:-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : ''));
      i += 2; const rows = [];
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) rows.push(cells(lines[i++]));
      const td = (tag, c, k) => '<' + tag + (aligns[k] ? ' style="text-align:' + aligns[k] + '"' : '') + '>' + inline(c) + '</' + tag + '>';
      push('<div class="table-wrap"><table><thead><tr>' + head.map((c, k) => td('th', c, k)).join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map((c, k) => td('td', c, k)).join('') + '</tr>').join('') + '</tbody></table></div>');
      words += rows.length * head.length; continue;
    }

    if (isList(line)) {
      const items = [];
      while (i < lines.length && (isList(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
        const l = lines[i];
        const m = l.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
        if (m) items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), text: m[3] });
        else items[items.length - 1].text += ' ' + l.trim();
        i++;
      }
      const build = (from, indent) => {
        const ordered = items[from].ordered; let out = '<' + (ordered ? 'ol' : 'ul') + '>'; let k = from;
        while (k < items.length && items[k].indent >= indent) {
          if (items[k].indent > indent) { const [h, nk] = build(k, items[k].indent); out = out.replace(/<\/li>$/, '') + h + '</li>'; k = nk; continue; }
          out += '<li>' + inline(items[k].text) + '</li>'; words += items[k].text.split(/\s+/).length; k++;
        }
        return [out + '</' + (ordered ? 'ol' : 'ul') + '>', k];
      };
      const [h] = build(0, items[0].indent); push(h); addAnswer(items.map(x => x.text).join('. ')); continue;
    }

    // paragraph (or standalone image)
    const buf = [];
    while (i < lines.length && !isBlank(lines[i]) && !(buf.length && startsBlock(lines[i], lines[i + 1]))) buf.push(lines[i++]);
    const text = buf.join(' ').trim();
    const img = text.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/);
    if (img) push('<figure><img src="' + esc(safeUrl(img[2])) + '" alt="' + esc(img[1]) + '" loading="lazy">' + (img[1] ? '<figcaption>' + esc(img[1]) + '</figcaption>' : '') + '</figure>');
    else { const h = inline(text); push('<p>' + h + '</p>'); addAnswer(h); }
    words += text.split(/\s+/).length;
  }
  return { html: html.join('\n'), toc, faq: faq.map(f => ({ q: f.q, a: f.a.join(' ').trim() })).filter(f => f.a), words: Math.round(words) };
}
