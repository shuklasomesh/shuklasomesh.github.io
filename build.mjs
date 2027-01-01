#!/usr/bin/env node
// Builds the whole site into _site/. No dependencies.
//
//   node build.mjs                      build (published posts only)
//   node build.mjs --drafts             build including draft posts (marked noindex)
//   node build.mjs new "Post title" --series backend|ai|product --for somesh|aicoworkerr|both
//
// One folder of posts, two front doors. `for:` in a post decides where it is listed:
//   somesh (default)  the portfolio, /somesh/writing/
//   aicoworkerr       the product blog, /blog/, in the product's look
//   both              listed in both; the page keeps the portfolio's look
// Every post lives at /blog/<slug>/ whatever it says, so moving one never breaks a link.
//   node build.mjs --out some/dir       choose the output folder
//
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { md, esc, slugify } from './src/markdown.mjs';
import * as T from './src/templates.mjs';
import * as B from './src/brand.mjs';
import { buildPage } from './src/build-page.mjs';
import { FIT, fitPage } from './src/fit-pages.mjs';
import { someshPage } from './src/somesh-page.mjs';
import { checkPage } from './src/check-page.mjs';
import { discordPage } from './src/discord-page.mjs';
import { agentsPage } from './src/agents-page.mjs';
import { designPage } from './src/design-page.mjs';
import { fdePage } from './src/fde-page.mjs';
import { SLIPS, SLIP_CSS, slipCards, slipPage, stage, hands, roster, moves } from './src/slips.mjs';
import { TEAM as COWORKERS, coworkerPage, coworkersPage } from './src/coworkers.mjs';
import { zip } from './src/zip.mjs';
import { privacyPage, termsPage } from './src/legal.mjs';
import { pageLlms, postLlms, productLlms } from './src/llms.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'site', f), 'utf8'));
const today = new Date().toISOString().slice(0, 10);
// when a page last really changed: the last commit of what it is made from. A date that moves on every build tells search engines nothing
const changed = (...files) => { try { return execFileSync('git', ['log', '-1', '--format=%cs', '--', ...files], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || today; } catch { return today; } };

/* ---------- `new` command ---------- */
if (args[0] === 'new') {
  const title = args[1];
  const si = args.indexOf('--series'); const series = si > -1 ? args[si + 1] : 'backend';
  if (!title || !['backend', 'ai', 'product'].includes(series)) { console.error('Usage: node build.mjs new "Post title" --series backend|ai|product'); process.exit(1); }
  const fi = args.indexOf('--for'); const site = fi > -1 ? args[fi + 1] : 'somesh';
  if (!['somesh', 'aicoworkerr', 'both'].includes(site)) { console.error('--for must be somesh, aicoworkerr or both'); process.exit(1); }
  const slug = slugify(title);
  const file = path.join(root, 'site/posts', slug + '.md');
  if (fs.existsSync(file)) { console.error('Already exists: ' + file); process.exit(1); }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `---
title: ${title}
description: One sentence (120-160 characters) that says what the reader will be able to do after reading.
date: ${today}
series: ${series}
for: ${site}
tags: spring boot, java
draft: true
---

Start with the answer in two or three sentences. Search and AI answer engines quote this part first.

## The problem

Describe a real situation from your work, with a number or a name where you can.

## The solution

Show the code, the diagram and the decision you made. Say what you rejected and why.

\`\`\`java
// code goes here
\`\`\`

## What can go wrong

How you would test it, and what fails in production.

## FAQ

### A question people actually search?

A short, complete answer in two or three sentences.

### A second question?

Another short, complete answer.
`);
  console.log('Created ' + path.relative(root, file) + '\nSet "draft: false" when you are ready to publish, then push to main.');
  process.exit(0);
}

const withDrafts = args.includes('--drafts');
const oi = args.indexOf('--out');
const out = path.resolve(root, oi > -1 ? args[oi + 1] : '_site');

const roles = read('roles.json');
const cfg = read('config.json'), profiles = read('profiles.json'), plan = read('blog-plan.json'), facts = read('facts.json');
if (process.env.SITE_URL) cfg.url = process.env.SITE_URL;   // for dry runs: SITE_URL=https://example.com node build.mjs --out dry
cfg.url = cfg.url.replace(/\/$/, '');
const U = cfg.url;

/* ---------- posts ---------- */
function parsePost(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const name = path.basename(file);
  if (!m) throw new Error(`${name}: missing front matter (--- ... ---) at the top`);
  const fm = {};
  for (const line of m[1].split('\n')) { const k = line.match(/^([A-Za-z_]+):\s*(.*)$/); if (k) fm[k[1]] = k[2].trim().replace(/^["']|["']$/g, ''); }
  for (const key of ['title', 'description', 'date', 'series']) if (!fm[key]) throw new Error(`${name}: front matter is missing "${key}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fm.date)) throw new Error(`${name}: date must look like 2026-12-31`);
  if (!cfg.seriesLabels[fm.series]) throw new Error(`${name}: series must be backend, ai or product`);
  if (fm.for && !['somesh', 'aicoworkerr', 'both'].includes(fm.for)) throw new Error(`${name}: for must be somesh, aicoworkerr or both`);
  if (fm.description.length > 175) console.warn(`  warning: ${name}: description is ${fm.description.length} characters; search engines cut it near 160`);
  const body = md(m[2]);
  return {
    slug: fm.slug || path.basename(file, '.md'), title: fm.title, description: fm.description, date: fm.date, updated: fm.updated || '',
    series: fm.series, site: fm.for || 'somesh', tags: (fm.tags || '').split(',').map(t => t.trim()).filter(Boolean), draft: /^true$/i.test(fm.draft || ''), rank: Number(fm.rank) || 50, // rank: which comes first among posts of one day
    html: body.html, toc: body.toc, faq: body.faq, words: body.words, minutes: Math.max(1, Math.round(body.words / 200)), markdown: m[2].trim()
  };
}
const postsDir = path.join(root, 'site/posts');
const allPosts = fs.existsSync(postsDir)
  ? fs.readdirSync(postsDir).filter(f => f.endsWith('.md') && !f.startsWith('_')).map(f => parsePost(path.join(postsDir, f)))
  : [];
const posts = allPosts.filter(p => withDrafts || !p.draft).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.rank - b.rank || a.slug.localeCompare(b.slug)));
const published = posts.filter(p => !p.draft);
const mine = posts.filter(p => p.site !== 'aicoworkerr'), brand = posts.filter(p => p.site !== 'somesh'); // portfolio list, product list
const slugs = new Set(); for (const p of posts) { if (slugs.has(p.slug)) throw new Error('Duplicate post slug: ' + p.slug); slugs.add(p.slug); }

/* ---------- output helpers ---------- */
fs.rmSync(out, { recursive: true, force: true });
const write = (rel, content) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };
const copyDir = (from, to) => { if (!fs.existsSync(from)) return; for (const e of fs.readdirSync(from, { withFileTypes: true })) { const s = path.join(from, e.name), d = path.join(to, e.name); if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); copyDir(s, d); } else { fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(s, d); } } };
const fmtDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const liveProfiles = profiles.filter(p => p.url);

/* ---------- home page ---------- */
function renderWriting() {
  return ['backend', 'ai', 'product'].map(series => {
    const lab = cfg.seriesLabels[series];
    const planned = plan[series] || [];
    const items = planned.map(it => ({ ...it, post: posts.find(p => p.slug === it.slug) }));
    for (const p of mine.filter(p => p.series === series && !planned.some(it => it.slug === p.slug))) items.push({ slug: p.slug, title: p.title, post: p });
    const lis = items.map(it => {
      const cls = 'post' + (it.pillar ? ' pillar' : '');
      if (it.post) return `<li class="${cls}"><a href="/blog/${it.slug}/"><b>${esc(it.post.title)}</b><span class="pill">${it.post.draft ? 'Draft' : 'Read · ' + it.post.minutes + ' min'}</span></a></li>`;
      return `<li class="${cls}"><b>${esc(it.title)}</b><span class="pill">${it.pillar ? 'Coming soon' : 'Planned'}</span></li>`;
    }).join('\n            ');
    return `<article class="cluster" style="${lab.style}">
          <span class="tag">${esc(lab.tag)}</span>
          <h3>${esc(lab.title)}</h3>
          <ul class="posts">
            ${lis}
          </ul>
        </article>`;
  }).join('\n        ') + (mine.some(p => !p.draft) ? `\n        <p class="label" style="grid-column:1/-1;margin:6px 0 0"><a class="link-out" href="/somesh/writing/">All articles →</a> &nbsp; <a class="link-out" href="/rss.xml">RSS</a></p>` : '');
}

function renderProfiles() {
  const groups = [['hire', 'Hire me'], ['developer', 'Code and writing'], ['community', 'Conversation']];
  const card = (p) => `<a class="prof" href="${esc(p.url)}" target="_blank" rel="me noopener"><span class="mono" aria-hidden="true">${esc(p.mono || p.name.slice(0, 2))}</span><span class="pt"><b>${esc(p.name)}</b><small>${esc(p.note)}</small></span><span class="go" aria-hidden="true">↗</span></a>`;
  // With only a few live profiles one row reads better; group them once there are enough.
  const blocks = liveProfiles.length <= 6
    ? `<div class="pgroup"><div class="pgrid">${liveProfiles.map(card).join('')}</div></div>`
    : groups.map(([g, label]) => {
      const live = liveProfiles.filter(p => p.group === g);
      return live.length ? `<div class="pgroup"><p class="label">${label}</p><div class="pgrid">${live.map(card).join('')}</div></div>` : '';
    }).join('');
  const soon = profiles.filter(p => !p.url);
  const next = soon.length ? `<div class="nextup"><p class="label">Coming next</p><div class="chips">${soon.map(p => `<span class="chip">${esc(p.name)}</span>`).join('')}</div></div>` : '';
  return `<div class="pgroups">${blocks}${next}</div>`;
}

/* The owner's photo: put somesh.jpg (square), somesh-tall.jpg (4:5) and somesh-share.jpg (1200x630) into site/static/img and it shows; take them away and every trace of it goes. */
const PHOTO = ['somesh.jpg', 'somesh-tall.jpg', 'somesh-share.jpg'].every((f) => fs.existsSync(path.join(root, 'site/static/img', f)));
const withPhoto = (html) => PHOTO ? html : html.replace(/[ \t]*<img [^>]*src="\/img\/somesh(-tall)?\.jpg"[^>]*>\n?/g, '').replace(/[ \t]*<meta property="og:image" content="[^"]*somesh-share\.jpg">[^\n]*\n/, '');

function homeGraph(questions) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'ProfilePage', '@id': U + '/somesh/#page', url: U + '/somesh/', name: cfg.name, description: cfg.description, inLanguage: 'en', mainEntity: { '@id': U + '/somesh/#person' } },
      { '@type': 'Person', '@id': U + '/somesh/#person', name: cfg.name, jobTitle: cfg.jobTitle, url: U + '/somesh/', email: 'mailto:' + cfg.email, description: cfg.summary,
        address: { '@type': 'PostalAddress', addressLocality: 'Indore', addressCountry: 'IN' },
        alumniOf: { '@type': 'CollegeOrUniversity', name: 'Acropolis Institute of Technology and Research' },
        worksFor: { '@type': 'Organization', name: 'Walkover' }, ...(PHOTO ? { image: U + '/img/somesh.jpg' } : {}),
        knowsAbout: ['Java', 'Spring Boot', 'Spring Data JPA', 'Spring AI', 'Microservices', 'Redis', 'Kubernetes', 'PostgreSQL', 'AWS', 'LangChain', 'LangGraph', 'Retrieval-augmented generation', 'AI agents', 'Workflow automation', 'n8n', 'viaSocket', 'Deployment', 'Product ownership', 'SEO', 'Go-to-market'],
        sameAs: liveProfiles.map(p => p.url) },
      ...(questions ? [{ '@type': 'FAQPage', '@id': U + '/somesh/#questions', mainEntity: facts.asked.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : [])
    ]
  };
}

function renderRoles() {
  const block = (key) => {
    const r = roles[key];
    return `<div class="roles-block only-${key}">
      <div class="sec-head"><h2 id="roles-${key}">${esc(r.title)}</h2><p>${esc(r.intro)}</p></div>
      <ol class="work-list">${r.work.map(w => `<li><b>${esc(w.problem)}</b><span>${esc(w.proof)}</span></li>`).join('')}</ol>
      <p class="industries"><span class="hand">so far:</span> ${r.industries.map(esc).join(' · ')}</p>
    </div>`;
  };
  return `<section class="section" id="roles" aria-label="Problems I solve">
    <div class="wrap">${['backend', 'ai', 'product'].map(block).join('')}<p class="industries"><span class="hand">hiring for:</span> ${FIT.map((f) => `<a href="/fit/${f.slug}/">${esc(f.name)}</a>`).join(' · ')}</p></div>
  </section>`;
}

let home = fs.readFileSync(path.join(root, 'src/index.template.html'), 'utf8');
// the chat assistant: engine source and a slim copy of the facts it answers from
const botEngine = fs.readFileSync(path.join(root, 'src/bot-engine.cjs'), 'utf8').replace(/\/\*![\s\S]*?\*\//, '');
const botData = JSON.stringify({ availability: facts.availability, menu: facts.menu, projects: facts.projects, experience: facts.experience, skills: facts.skills }).replace(/</g, '\\u003c');
home = home.replace('/*__BOT_ENGINE__*/', () => botEngine).replace('__BOT_DATA__', () => botData);
home = home.replace('__JSONLD__', () => JSON.stringify(homeGraph(true)).replace(/</g, '\\u003c')).replace('<!--WRITING-->', () => renderWriting()).replace('<!--PROFILES-->', () => renderProfiles()).replace('<!--ROLES-->', () => renderRoles()).replace('<!--ASKED-->', () => facts.asked.map((f, i) => `<details${i ? '' : ' open'}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n      ')).replace('__ROLES_JSON__', () => JSON.stringify(roles).replace(/</g, '\\u003c')).split('__SITE_URL__').join(U);
write('somesh/details/index.html', withPhoto(home)); for (const [page, to] of [['first', 'somesh/index.html'], ['services', 'somesh/services/index.html']]) write(to, someshPage(cfg, withPhoto(home), { posts: published, asked: [...facts.asked, ...facts.faq], root, page }));

/* ---------- Orbit: the product home at / ---------- */
const landing = fs.readFileSync(path.join(root, 'src/landing.template.html'), 'utf8').split('__SITE_URL__').join(U).split('__YEAR__').join(String(new Date(Date.now() + 198e5).getUTCFullYear())).replace('__STAGE__', stage).replace('__HANDS__', hands).replace('__ROSTER__', roster).replace('__MOVES__', moves).replace('__SLIPS__', () => slipCards(SLIPS.slice(0, 4))).replace('/*SLIP_CSS*/', SLIP_CSS);
write('index.html', landing);
write('hire/index.html', B.hirePage(cfg));
write('build/index.html', withPhoto(buildPage(cfg)));
for (const f of FIT) write(`fit/${f.slug}/index.html`, withPhoto(fitPage(cfg, f)));
write('check/index.html', checkPage(cfg)); write('discord/index.html', discordPage(cfg)); write('agents/index.html', agentsPage(cfg)); write('design/index.html', designPage(cfg)); write('fde/index.html', fdePage(cfg));
write('slip/index.html', slipPage(cfg)); write('coworkers/index.html', coworkersPage(cfg)); for (const p of posts) p.mate = COWORKERS.map((x) => [x.guides.indexOf(p.slug), x]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0]?.[1];
for (const x of COWORKERS) write(`coworkers/${x.id}/index.html`, coworkerPage(cfg, x, posts));
write('aicoworkerr-helper.zip', zip(fs.readdirSync(path.join(root, 'extension')).sort().map((f) => ['aicoworkerr-helper/' + f, fs.readFileSync(path.join(root, 'extension', f))])));
write('aicoworkerr-browser.zip', zip(fs.readdirSync(path.join(root, 'browser/app')).sort().map((f) => ['aicoworkerr-browser/' + f, fs.readFileSync(path.join(root, 'browser/app', f))])));
write('privacy/index.html', privacyPage(cfg)); write('terms/index.html', termsPage(cfg));

/* ---------- blog ---------- */
for (const p of posts) {
  if (p.site === 'aicoworkerr') { write(`blog/${p.slug}/index.html`, B.brandPost(cfg, p, brand)); continue; }
  const related = mine.filter(x => x.series === p.series && x.slug !== p.slug && !x.draft).slice(0, 3);
  write(`blog/${p.slug}/index.html`, T.postPage(cfg, p, { related }));
}
write('somesh/writing/index.html', T.blogIndex(cfg, mine));
write('blog/index.html', B.brandBlog(cfg, brand));
write('404.html', T.notFound(cfg));

/* ---------- feeds and crawler files ---------- */
const rssDate = (d) => new Date(d + 'T06:00:00Z').toUTCString();
write('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(cfg.name)}: writing</title>
<link>${U}/blog/</link>
<description>Backend correctness, production AI agents and building SaaS for Indian schools.</description>
<language>en</language>
<atom:link href="${U}/rss.xml" rel="self" type="application/rss+xml"/>
${published.map(p => `<item><title>${esc(p.title)}</title><link>${U}/blog/${p.slug}/</link><guid isPermaLink="true">${U}/blog/${p.slug}/</guid><pubDate>${rssDate(p.date)}</pubDate><description>${esc(p.description)}</description></item>`).join('\n')}
</channel>
</rss>
`);

const urls = [{ loc: U + '/', lastmod: changed('src/landing.template.html'), priority: '1.0' }, { loc: U + '/fde/', lastmod: changed('src/fde-page.mjs'), priority: '0.9' }, { loc: U + '/hire/', lastmod: changed('src/brand.mjs'), priority: '0.9' }, { loc: U + '/build/', lastmod: changed('src/build-page.mjs'), priority: '0.9' }, { loc: U + '/slip/', lastmod: changed('src/slips.mjs'), priority: '0.9' }, { loc: U + '/check/', lastmod: changed('src/check-page.mjs'), priority: '0.9' }, { loc: U + '/discord/', lastmod: changed('src/discord-page.mjs'), priority: '0.9' }, { loc: U + '/agents/', lastmod: changed('src/agents-page.mjs'), priority: '0.9' }, { loc: U + '/somesh/services/', lastmod: changed('src/somesh-page.mjs'), priority: '0.8' }, { loc: U + '/design/', lastmod: changed('src/design-page.mjs'), priority: '0.8' }, { loc: U + '/somesh/', lastmod: changed('src/index.template.html', 'site/facts.json', 'site/roles.json'), priority: '0.9' }, { loc: U + '/privacy/', lastmod: changed('src/legal.mjs'), priority: '0.3' }, { loc: U + '/terms/', lastmod: changed('src/legal.mjs'), priority: '0.3' }];
for (const [loc, list] of [['/blog/', brand], ['/somesh/writing/', mine]]) { const l = list.filter(p => !p.draft)[0]; if (l) urls.push({ loc: U + loc, lastmod: l.updated || l.date, priority: '0.8' }); }
for (const p of ['', ...COWORKERS.map((x) => x.id + '/')]) urls.push({ loc: `${U}/coworkers/${p}`, lastmod: changed('src/coworkers.mjs'), priority: '0.9' });
for (const f of FIT) urls.push({ loc: `${U}/fit/${f.slug}/`, lastmod: changed('src/fit-pages.mjs'), priority: '0.8' });
for (const p of published) urls.push({ loc: `${U}/blog/${p.slug}/`, lastmod: p.updated || p.date, priority: '0.7' });
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `<url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`);

const bots = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-Web', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'CCBot'];
write('robots.txt', `# Everyone is welcome, including AI search and answer engines. /orbit/ is a private tool.
User-agent: *
Allow: /
Disallow: /desk/
Disallow: /orbit/

${bots.map(b => `User-agent: ${b}\nAllow: /\nDisallow: /desk/\nDisallow: /orbit/`).join('\n\n')}

Sitemap: ${U}/sitemap.xml
`);

/* ---------- llms.txt: the product at the root, Somesh under /somesh/, and one beside every page ---------- */
const postLine = (p) => `- [${p.title}](${U}/blog/${p.slug}/): ${p.description}`;
const profLine = (p) => `- [${p.name}](${p.url}): ${p.note}`;
const projLine = (p) => `- [${p.name}](${p.url}): ${p.summary}`;

write('llms.txt', productLlms(cfg, brand.filter(p => !p.draft)));
write('llms-full.txt', [productLlms(cfg, brand.filter(p => !p.draft)), ...brand.filter(p => !p.draft).map(p => postLlms(cfg, p))].join('\n\n---\n\n'));
for (const u of urls.map(x => x.loc.slice(U.length))) {
  const p = published.find(x => `/blog/${x.slug}/` === u); if (u === '/somesh/') continue;
  write(u === '/' ? 'home/llms.txt' : u.slice(1) + 'llms.txt', p ? postLlms(cfg, p) : pageLlms(cfg, u, fs.readFileSync(path.join(out, u.slice(1), 'index.html'), 'utf8')));
}

write('somesh/llms.txt', `# ${cfg.name}

> ${cfg.summary}

${facts.availability}

## Start here
- [aicoworkerr](${U}/): the product he builds and runs. Write an idea in one line and coworkers start on it; you approve what leaves. Details: ${U}/llms.txt
- [Hire a coworker made for your work](${U}/hire/): describe a repeated task and see its job description, its limits and a first try.
- [Get something built](${U}/build/): Somesh builds AI agents, automations and web apps to order; describe the work and get a written plan first.
- [Portfolio](${U}/somesh/): how he builds, improves and sells AI products, with live work, articles and every profile.
- [Every project in detail](${U}/somesh/details/): backend, AI and product views, a job-description matcher and a profile assistant.
${FIT.map((f) => `- [${f.name}](${U}/fit/${f.slug}/): what Somesh has built that fits this role, with links to open.`).join('\n')}
- [Full profile for LLMs](${U}/somesh/llms-full.txt): projects, skills with honest levels, experience, FAQ and every article in one file.
- [Contact](${U}/somesh/#contact): email ${cfg.email}.

## Roles

${Object.values(roles).flatMap(r => r.titles).map(x => '- ' + x).join('\n')}

## Industries

${[...new Set(Object.values(roles).flatMap(r => r.industries))].map(n => '- ' + n).join('\n')}

## Services
${facts.menu.map(m => `- ${m.name} (${m.level.toLowerCase()}): ${m.text}`).join('\n')}

## Work
${facts.projects.map(projLine).join('\n')}

## Writing
${published.length ? published.map(postLine).join('\n') : '- No articles published yet. Planned series: correctness in Spring Boot, production AI agents and RAG, building SaaS for Indian schools.'}

## Find me online
${liveProfiles.map(profLine).join('\n')}

## Optional
- [Sitemap](${U}/sitemap.xml)
- [RSS feed](${U}/rss.xml)
`);

const full = [];
full.push(`# ${cfg.name}\n\n> ${cfg.summary}\n\nLast built: ${today}. Portfolio: ${U}/somesh/ . Contact: ${cfg.email}.`);
full.push(`## Availability and how to hire\n\n${facts.availability}`);
full.push(`## What he does\n\n${facts.services.map(s => `**${s.lens}.** ${s.text}`).join('\n\n')}`);
full.push(`## Services\n\nThe first three are his daily work. The rest are offered on request or as extras; the ones marked "on request" have no public case study yet.\n\n${facts.menu.map(m => `- **${m.name}** (${m.level.toLowerCase()}): ${m.text}`).join('\n')}`);
full.push(`## Projects\n\n` + facts.projects.map(p => `### ${p.name}\n\n- URL: ${p.url}\n- Role: ${p.role}\n- Status: ${p.status}\n- Stack: ${p.stack.join(', ')}\n\n${p.summary}\n${p.details.length ? '\n' + p.details.map(d => '- ' + d).join('\n') : ''}`).join('\n\n'));
full.push(`## Skills\n\nThree honest levels: used in production, hands-on, and not shipped yet (with what transfers).\n\n` + facts.skills.map(g => `### ${g.group}\n\n${g.items.map(i => '- ' + i).join('\n')}`).join('\n\n'));
full.push(`## Experience\n\n${facts.experience.map(e => `- **${e.title}**, ${e.org} (${e.when}): ${e.text}`).join('\n')}\n\nEducation: ${facts.education}\n\nCertifications: ${facts.certifications.join('; ')}.`);
full.push(`## Frequently asked questions\n\n${facts.faq.map(f => `**${f.q}**\n${f.a}`).join('\n\n')}`);
full.push(`## Find me online\n\n${liveProfiles.map(profLine).join('\n')}`);
if (published.length) full.push(`## Articles\n\n` + published.map(p => `### ${p.title}\n\nURL: ${U}/blog/${p.slug}/\nPublished: ${p.date}${p.updated ? ' (updated ' + p.updated + ')' : ''}\nSeries: ${cfg.seriesLabels[p.series].title}\n\n${p.markdown}`).join('\n\n---\n\n'));
write('somesh/llms-full.txt', full.join('\n\n') + '\n');

/* ---------- static files ---------- */
copyDir(path.join(root, 'site/static'), out);
{ // one style file instead of twenty-three, and every part of a page named at the top: the browser asks for all of it at once, not for one after the other
  const dir = path.join(out, 'orbit'), deps = (f, seen = new Set()) => { if (seen.has(f) || !fs.existsSync(path.join(dir, f))) return seen; seen.add(f); for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/^\s*(?:import|export)\b[^'"\n]*?(?:from\s*)?['"]\.\/([\w\/-]+\.js)['"]/gm)) deps(m[1], seen); return seen; };
  const links = /(?:<link rel="stylesheet" href="\/orbit\/[\w-]+\.css">\s*){2,}/, p = path.join(dir, 'index.html'); let h = fs.readFileSync(p, 'utf8'); const own = h.match(links)[0], names = [...own.matchAll(/\/orbit\/([\w-]+\.css)/g)].map((m) => m[1]);
  fs.writeFileSync(path.join(dir, 'all.css'), names.map((n) => fs.readFileSync(path.join(dir, n), 'utf8')).join('\n')); h = h.replace(own, '<link rel="stylesheet" href="/orbit/all.css">\n'); fs.writeFileSync(p, h);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) { const at = path.join(dir, f), was = fs.readFileSync(at, 'utf8'), main = was.match(/<script type="module" src="\/orbit\/([\w-]+\.js)">/)?.[1]; if (main) fs.writeFileSync(at, was.replace('</head>', [...deps(main)].map((d) => `<link rel="modulepreload" href="/orbit/${d}">`).join('\n') + '\n</head>')); }
  const sw = path.join(dir, 'sw.js'), all = [...deps('app.js')].map((d) => '/orbit/' + d); let s = fs.readFileSync(sw, 'utf8'); const extra = ['/orbit/all.css', ...all].filter((u) => !s.includes(`'${u}'`)); s = s.replace("const SHELL = ['/orbit/', ", `const SHELL = ['/orbit/', ${extra.map((u) => `'${u}', `).join('')}`); fs.writeFileSync(sw, s);
}
{ // the app's service worker keeps one matching set of files per build: its name is what is inside them
  const dir = path.join(out, 'orbit'), h = createHash('sha256'); for (const f of fs.readdirSync(dir).sort()) if (f !== 'config.json' && fs.statSync(path.join(dir, f)).isFile()) h.update(f).update(fs.readFileSync(path.join(dir, f)));
  const sw = path.join(dir, 'sw.js'), was = fs.readFileSync(sw, 'utf8'), v = h.digest('hex').slice(0, 12), now = was.replace(/const CACHE = '[^']+'/, `const CACHE = 'orbit-${v}'`).replace(/const V = '[^']*'/, `const V = '${v}'`); if (!now.includes(`CACHE = 'orbit-${v}'`) || !now.includes(`V = '${v}'`)) throw new Error('sw.js: CACHE or V not found'); fs.writeFileSync(sw, now);
  // the browser's panel and its first page run without the service worker: their files carry the build in the address, so a new page never meets old styles
  for (const f of ['browser.html', 'start.html']) { const p = path.join(dir, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/((?:href|src)="\/orbit\/[\w-]+\.(?:css|js))"/g, `$1?v=${v}"`)); }
  for (const f of ['browser.js', 'start.js', 'missions.js', 'eyes.js']) { const p = path.join(dir, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/( from '\.\/[\w-]+\.js)'/g, `$1?v=${v}'`)); }
}

console.log(`Built ${path.relative(root, out) || '.'}/`);
console.log(`  home, /hire/, portfolio (/somesh/), two blog lists, 404, ${posts.length} post page${posts.length === 1 ? '' : 's'}${withDrafts ? ' (drafts included)' : ''}`);
console.log(`  rss.xml, sitemap.xml (${urls.length} urls), robots.txt, llms.txt for the site and for ${urls.length} pages`);
console.log(`  profiles live: ${liveProfiles.map(p => p.name).join(', ')}; coming: ${profiles.length - liveProfiles.length}`);
