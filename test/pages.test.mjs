// The built site: every inner link leads somewhere, every page has its llms.txt, and the article blocks come out right.
// node build.mjs && node --test test/pages.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { md, plainBlocks } from '../src/markdown.mjs';
import { pageText } from '../src/llms.mjs';
import { news } from '../indexnow.mjs';
const out = new URL('../_site/', import.meta.url), at = (p) => new URL(p.replace(/^\//, ''), out), has = (p) => fs.existsSync(at(p.endsWith('/') ? p + 'index.html' : p)) || fs.existsSync(at(p + '/index.html')), read = (p) => fs.readFileSync(at(p), 'utf8');
const urls = [...read('sitemap.xml').matchAll(/<loc>https:\/\/aicoworkerr\.si([^<]*)</g)].map((m) => m[1]);
test('every page in the sitemap exists, has a title and description of its own, and its llms.txt', () => {
  const t = new Set(), d = new Set(); for (const u of urls) { const h = read(u + 'index.html'); const title = /<title>([^<]+)/.exec(h)[1], desc = /name="description" content="([^"]+)/.exec(h)[1]; assert.ok(!t.has(title) && !d.has(desc), u); t.add(title); d.add(desc); assert.ok(h.includes(`rel="canonical" href="https://aicoworkerr.si${u}"`), u);
    const l = u === '/' ? '/home/llms.txt' : u + 'llms.txt'; const x = read(l); assert.ok(x.length > 300 && x.startsWith('# '), l); assert.ok(!/<\/?[a-z]+[\s>]/i.test(x.replace(/```[\s\S]*?```|`[^`]*`/g, '')), l + ' holds html'); assert.ok(h.includes(`${u === '/' ? '/' : u}llms.txt"`), u + ' does not link its llms.txt'); }
});
test('no inner link leads nowhere, in pages and in llms.txt files', () => {
  const bad = []; for (const u of urls) { for (const m of read(u + 'index.html').replace(/<script[\s\S]*?<\/script>/g, '').matchAll(/\bhref="(\/[^"#?]*)/g)) if (!has(m[1])) bad.push(u + ' -> ' + m[1]); }
  for (const u of ['/llms.txt', '/somesh/llms.txt', ...urls.filter((x) => x !== '/').map((x) => x + 'llms.txt')]) for (const m of read(u).matchAll(/https:\/\/aicoworkerr\.si(\/[^\s)#?,`]*)/g)) if (!has(m[1].replace(/\.$/, ''))) bad.push(u + ' -> ' + m[1]); assert.deepEqual(bad, []);
});
test('the root llms.txt is about the product, names every product article and no price', () => {
  const x = read('llms.txt'); assert.match(x, /^# aicoworkerr\n/); assert.ok(!/₹|rupee|\bRs\b/i.test(x + read('somesh/llms.txt'))); const posts = [...read('blog/index.html').matchAll(/href="(\/blog\/[^"/]+\/)"/g)].map((m) => m[1]); assert.ok(posts.length >= 8); for (const p of posts) assert.ok(x.includes(p), p);
});
test('article blocks: bars, ticks, copy, check; the plain form keeps the words; nothing becomes html by accident', () => {
  const src = '```bars\nNo <b>title</b> | 22 | 50 of 227\nToo much | 400\n```\n\n```tick\nOpen [this](/check/)\n```\n\n```copy\nHi [name] <script>\n```\n\n```check\nYour site\n```\n\n```js\nconst a = 1;\n```'; const h = md(src).html;
  assert.match(h, /width:22%/); assert.match(h, /width:100%/); assert.ok(!/<b>title|<script>/.test(h)); assert.match(h, /type="checkbox"><span>Open <a href="\/check\/"/); assert.match(h, /action="\/check\/"/); assert.match(h, /data-lang="js"/);
  const p = plainBlocks(src); assert.match(p, /- No <b>title<\/b>: 50 of 227 \(22%\)/); assert.match(p, /- \[ \] Open/); assert.match(p, /```js\nconst/);
});
test('a page as text: hidden and drawn things are left out, links keep their address', () => {
  assert.equal(pageText('<main><h1>A&amp;B</h1><svg><text>no</text></svg><p>Go <a href="/check/">look</a>.</p><ul><li>One</li></ul></main>', 'https://x.si/'), '# A&B\n\nGo [look](https://x.si/check/).\n\n- One');
});
test('only new and changed pages are told', () => {
  const x = (o) => Object.entries(o).map(([u, d]) => `<url><loc>${u}</loc><lastmod>${d}</lastmod></url>`).join(''); assert.deepEqual(news(x({ a: '1', b: '1' }), x({ a: '1', b: '2', c: '1' })), ['b', 'c']);
});
test('a page for each kind of work: the addresses the mails carry exist, and nothing on them boasts', async () => {
  const { ROLES } = await import('../orbit-server/mailroom.mjs'); const map = fs.readFileSync('_site/sitemap.xml', 'utf8'), home = fs.readFileSync('_site/somesh/index.html', 'utf8');
  for (const r of Object.values(ROLES)) { const p = new URL(r.page).pathname; const h = fs.readFileSync(path.join('_site', p, 'index.html'), 'utf8'); assert.equal((h.match(/<h1/g) || []).length, 1); assert.ok(map.includes(p) && home.includes(`href="${p}"`), p); assert.doesNotMatch(pageText(h, 'https://aicoworkerr.si' + p), /\b(expert|passionate|world-class|best-in-class|guarantee|rockstar|ninja)\b|—/i); }
});
test('every article ends with what there is for its reader', () => {
  for (const d of fs.readdirSync('_site/blog', { withFileTypes: true }).filter((x) => x.isDirectory())) { const h = fs.readFileSync(`_site/blog/${d.name}/index.html`, 'utf8'); assert.match(h, /class="endc"|href="\/hire\/">Or hire an AI coworker/, d.name); }
});
test('the portfolio: every live profile is there, every part can be read without scripts, and its links open', () => {
  const h = fs.readFileSync('_site/somesh/index.html', 'utf8'), t = pageText(h, 'https://aicoworkerr.si/somesh/'); for (const p of JSON.parse(fs.readFileSync('site/profiles.json', 'utf8')).filter((x) => x.url)) assert.ok(h.includes(p.url.replace(/&/g, '&amp;')), p.name);
  for (const w of ['Walkover', 'Teamvow', 'Automation Galaxy', 'AcuNexa', 'saffroot.com']) assert.ok(t.includes(w), w); for (const w of ['SDE', 'FDE', 'AI builder', 'Product owner']) assert.ok(h.includes(`>${w}</button>`), w);
  const sv = pageText(fs.readFileSync('_site/somesh/services/index.html', 'utf8'), 'https://aicoworkerr.si/somesh/services/'); for (const w of ['Voice agents', '24 hours', 'Keep it with a person', 'Get found']) assert.ok(sv.includes(w), w); assert.doesNotMatch(t, /—|₹|\b(expert|passionate|world-class|guarantee)\b/i); assert.ok(!/role="tabpanel"[^>]* hidden/.test(h));
  for (const m of h.matchAll(/href="(\/[^"#?]*)/g)) if (!m[1].endsWith('.xml')) assert.ok(fs.existsSync(path.join('_site', m[1])), m[1]); for (const m of h.matchAll(/href="#([\w-]+)"/g)) assert.ok(h.includes(`id="${m[1]}"`), m[1]);
});
