// HTML templates for the blog pages (posts, index, 404). The home page is src/index.template.html.
import { esc } from './markdown.mjs';

const FONTS = 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&family=Schibsted+Grotesk:wght@500..900&display=swap';
const FAVICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0A0C11"/><text x="32" y="41" font-family="monospace" font-size="24" font-weight="700" fill="#7088FF" text-anchor="middle">ss_</text></svg>');

export const jsonLd = (obj) => '<script type="application/ld+json">' + JSON.stringify(obj).replace(/</g, '\\u003c') + '</script>';

const CSS = `
:root{--bg:#0A0C11;--bg-2:#0D1016;--surface:#12151D;--surface-2:#171B25;--ink:#E9ECF2;--ink-2:#BAC1CF;--muted:#8790A3;--line:#1F2430;--line-strong:#2E3544;--accent:#7088FF;--accent-ink:#0A0C11;--accent-soft:rgba(112,136,255,.14);--ok:#3DD68C;--warn:#F5B84B;
--lens-backend:#7088FF;--lens-ai:#3CD3E6;--lens-product:#F5B84B;--code-bg:#0B0E15;--code-fg:#D5DCE8;--code-muted:#5C6578;--code-k:#8FA2FF;--code-s:#7FDCA8;--code-a:#F5B84B;--code-t:#6FD6E6;--code-f:#F29BC6;--code-n:#F7C86B;
--f-display:"Schibsted Grotesk","Helvetica Neue",Arial,sans-serif;--f-body:"Geist",system-ui,-apple-system,"Segoe UI",sans-serif;--f-mono:"Geist Mono",ui-monospace,Menlo,Consolas,monospace;color-scheme:dark}
@media (prefers-color-scheme:light){:root:not([data-theme=dark]){--bg:#F3F4F7;--bg-2:#ECEEF3;--surface:#FFFFFF;--surface-2:#F5F6F9;--ink:#0C0F16;--ink-2:#333A48;--muted:#5C6475;--line:#DDE1E8;--line-strong:#C4CAD5;--accent:#3352E6;--accent-ink:#FFFFFF;--accent-soft:rgba(51,82,230,.10);--ok:#0E9A60;--warn:#B87407;--lens-backend:#3352E6;--lens-ai:#08788A;--lens-product:#A35F00;color-scheme:light}}
:root[data-theme=light]{--bg:#F3F4F7;--bg-2:#ECEEF3;--surface:#FFFFFF;--surface-2:#F5F6F9;--ink:#0C0F16;--ink-2:#333A48;--muted:#5C6475;--line:#DDE1E8;--line-strong:#C4CAD5;--accent:#3352E6;--accent-ink:#FFFFFF;--accent-soft:rgba(51,82,230,.10);--ok:#0E9A60;--warn:#B87407;--lens-backend:#3352E6;--lens-ai:#08788A;--lens-product:#A35F00;color-scheme:light}
*,*::before,*::after{box-sizing:border-box}[hidden]{display:none!important}
html{scroll-behavior:smooth;scroll-padding-top:84px}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--f-body);font-size:17px;line-height:1.7;-webkit-font-smoothing:antialiased;overflow-x:clip}
a{color:inherit}::selection{background:var(--accent);color:var(--accent-ink)}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:6px}
.wrap{width:100%;max-width:1100px;margin-inline:auto;padding-inline:max(16px,env(safe-area-inset-left,0px))}
@media(min-width:760px){.wrap{padding-inline:32px}}
.top{position:sticky;top:0;z-index:50;border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--bg) 82%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
.top .wrap{display:flex;align-items:center;gap:18px;height:64px}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;font-family:var(--f-display);font-weight:800;letter-spacing:-.02em}
.brand .mark{width:30px;height:30px;border-radius:9px;background:var(--ink);color:var(--bg);display:grid;place-items:center;font:500 .72rem/1 var(--f-mono)}
.top nav{display:flex;gap:2px;margin-left:auto}
.top nav a{font:.8rem/1 var(--f-mono);color:var(--muted);text-decoration:none;padding:8px 10px;border-radius:8px}.top nav a:hover{color:var(--ink);background:var(--surface-2)}
@media(max-width:640px){.top nav a:not(:last-child){display:none}}
.tbtn{width:36px;height:36px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer;display:grid;place-items:center}
.tbtn svg{width:17px;height:17px}.sun{display:none}:root[data-theme=light] .sun{display:block}:root[data-theme=light] .moon{display:none}
@media(prefers-color-scheme:light){:root:not([data-theme=dark]) .sun{display:block}:root:not([data-theme=dark]) .moon{display:none}}
.progress{position:fixed;top:0;left:0;right:0;height:2px;z-index:70;background:var(--accent);transform-origin:0 50%;transform:scaleX(0)}
.art{padding-block:48px 24px}.art .wrap{max-width:760px}
.crumbs{font:.74rem/1.4 var(--f-mono);color:var(--muted);display:flex;flex-wrap:wrap;gap:6px}.crumbs a{text-decoration:none}.crumbs a:hover{color:var(--accent)}
.chip{display:inline-flex;align-items:center;gap:8px;font:500 .72rem/1 var(--f-mono);padding:6px 10px;border-radius:999px;border:1px solid var(--line-strong);color:var(--ink-2);text-decoration:none}
.chip i{width:8px;height:8px;border-radius:50%;background:var(--sw,var(--accent))}
h1.title{font-family:var(--f-display);font-weight:800;letter-spacing:-.04em;line-height:1.02;font-size:clamp(2.1rem,5.6vw,3.6rem);margin:18px 0 16px;text-wrap:balance}
.dek{font-size:1.18rem;color:var(--ink-2);margin:0 0 22px;text-wrap:pretty}
.meta{display:flex;flex-wrap:wrap;gap:6px 18px;font:.78rem/1.4 var(--f-mono);color:var(--muted);padding-block:14px;border-block:1px solid var(--line)}
.draft{display:inline-block;font:600 .72rem/1 var(--f-mono);padding:6px 10px;border-radius:8px;background:var(--warn);color:#0A0C11;margin-bottom:14px}
.toc{margin:26px 0 0;padding:16px 18px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}
.toc b{font:500 .7rem/1 var(--f-mono);text-transform:uppercase;letter-spacing:.1em;color:var(--muted)}
.toc ol{margin:10px 0 0;padding-left:20px;display:grid;gap:4px;font-size:.96rem}.toc a{text-decoration:none;color:var(--ink-2)}.toc a:hover{color:var(--accent)}
.prose{margin-top:34px}
.prose>*:first-child{margin-top:0}
.prose p,.prose ul,.prose ol{margin:0 0 1.15em}
.prose ul,.prose ol{padding-left:1.3em}.prose li{margin:.35em 0}
.prose h2,.prose h3,.prose h4{font-family:var(--f-display);letter-spacing:-.025em;line-height:1.15;position:relative;text-wrap:balance}
.prose h2{font-size:1.9rem;margin:2.1em 0 .6em;font-weight:800}.prose h3{font-size:1.35rem;margin:1.7em 0 .5em;font-weight:700}.prose h4{font-size:1.1rem;margin:1.4em 0 .4em;font-weight:700}
.anchor{position:absolute;left:-1.1em;color:var(--muted);text-decoration:none;font:400 .8em var(--f-mono);opacity:0;transition:opacity .2s}.anchor::before{content:'#'}
.prose h2:hover .anchor,.prose h3:hover .anchor,.anchor:focus{opacity:1}
.prose a{color:var(--accent);text-underline-offset:3px}
.prose strong{font-weight:600;color:var(--ink)}
.prose code{font:.88em var(--f-mono);background:var(--surface-2);border:1px solid var(--line);padding:.1em .35em;border-radius:6px}
pre.code{position:relative;margin:1.4em 0;padding:16px 18px;background:var(--code-bg);border:1px solid var(--line-strong);border-radius:14px;overflow-x:auto;color:var(--code-fg);font:.84rem/1.7 var(--f-mono)}
pre.code code{background:none;border:0;padding:0;font:inherit;color:inherit}
pre.code::before{content:attr(data-lang);position:absolute;top:8px;right:12px;font:.62rem/1 var(--f-mono);text-transform:uppercase;letter-spacing:.1em;color:var(--code-muted)}
.tk-c{color:var(--code-muted);font-style:italic}.tk-s{color:var(--code-s)}.tk-a{color:var(--code-a)}.tk-k{color:var(--code-k)}.tk-t{color:var(--code-t)}.tk-f{color:var(--code-f)}.tk-n{color:var(--code-n)}
blockquote{margin:1.4em 0;padding:4px 0 4px 18px;border-left:3px solid var(--accent);color:var(--ink-2)}blockquote p{margin:.4em 0}
.table-wrap{overflow-x:auto;margin:1.4em 0;border:1px solid var(--line);border-radius:12px}
table{border-collapse:collapse;width:100%;font-size:.94rem}th,td{padding:10px 14px;text-align:left;border-bottom:1px solid var(--line)}th{font:500 .72rem/1.2 var(--f-mono);text-transform:uppercase;letter-spacing:.08em;color:var(--muted);background:var(--surface)}tr:last-child td{border-bottom:0}
figure{margin:1.6em 0}figure img,.prose img{max-width:100%;border-radius:12px;border:1px solid var(--line)}figcaption{font-size:.84rem;color:var(--muted);margin-top:8px}
hr{border:0;border-top:1px solid var(--line);margin:2.2em 0}
.cta{margin:48px 0 0;padding:clamp(22px,4vw,34px);border-radius:22px;background:var(--ink);color:var(--bg);display:grid;gap:14px}
.cta h2{margin:0;font-family:var(--f-display);font-weight:800;font-size:clamp(1.5rem,3.4vw,2.1rem);letter-spacing:-.03em;line-height:1.1}.cta p{margin:0;opacity:.8}
.cta .row{display:flex;flex-wrap:wrap;gap:10px}.btn{display:inline-flex;gap:8px;align-items:center;padding:12px 18px;border-radius:12px;font:600 .94rem/1 var(--f-body);text-decoration:none;border:1px solid transparent}
.btn.a{background:var(--accent);color:var(--accent-ink)}.btn.b{border-color:color-mix(in srgb,var(--bg) 35%,transparent);color:var(--bg)}
.more{margin-top:46px}.more h2{font:500 .72rem/1 var(--f-mono);text-transform:uppercase;letter-spacing:.1em;color:var(--muted);margin:0 0 12px}
.more ul{list-style:none;margin:0;padding:0;display:grid;gap:10px}.more a{display:block;padding:14px 16px;border:1px solid var(--line);border-radius:14px;background:var(--surface);text-decoration:none;font-family:var(--f-display);font-weight:700;letter-spacing:-.01em}.more a:hover{border-color:var(--accent)}
.more small{display:block;font:.72rem/1.4 var(--f-mono);color:var(--muted);font-weight:400;margin-top:4px}
.foot{border-top:1px solid var(--line);margin-top:70px;padding-block:26px;color:var(--muted);font:.74rem/1.5 var(--f-mono)}
.foot .wrap{display:flex;flex-wrap:wrap;gap:10px 24px;justify-content:space-between}.foot a{text-decoration:none;color:var(--ink-2)}.foot a:hover{color:var(--accent)}
.idx{padding-block:56px 20px}.idx h1{font-family:var(--f-display);font-weight:800;letter-spacing:-.045em;font-size:clamp(2.4rem,7vw,4.4rem);line-height:1;margin:14px 0 14px}
.idx .lede{color:var(--ink-2);font-size:1.12rem;max-width:36em;margin:0}
.list{display:grid;gap:14px;margin-top:34px}
.card{display:grid;gap:8px;padding:22px;border:1px solid var(--line);border-radius:18px;background:var(--surface);text-decoration:none;transition:border-color .25s,transform .3s}
.card:hover{border-color:var(--accent);transform:translateY(-2px)}
.card h2{margin:0;font-family:var(--f-display);font-weight:800;letter-spacing:-.025em;font-size:1.5rem;line-height:1.15}.card p{margin:0;color:var(--ink-2);font-size:.98rem}
.card .m{font:.72rem/1.4 var(--f-mono);color:var(--muted);display:flex;flex-wrap:wrap;gap:4px 14px}
.empty{padding:28px;border:1px dashed var(--line-strong);border-radius:18px;color:var(--ink-2)}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{transition:none!important}}
`;

const THEME_JS = `try{var t=localStorage.getItem('ss-theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;
const PAGE_JS = `(function(){var r=document.documentElement,b=document.getElementById('theme');
if(b)b.addEventListener('click',function(){var cur=r.getAttribute('data-theme')||(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');var n=cur==='dark'?'light':'dark';r.setAttribute('data-theme',n);try{localStorage.setItem('ss-theme',n)}catch(e){}});
var bar=document.querySelector('.progress');if(bar){var t=false;addEventListener('scroll',function(){if(t)return;t=true;requestAnimationFrame(function(){var h=document.documentElement.scrollHeight-innerHeight;bar.style.transform='scaleX('+(h>0?Math.min(1,scrollY/h):0)+')';t=false})},{passive:true})}})();`;

const header = () => `<header class="top"><div class="wrap">
<a class="brand" href="/somesh/" aria-label="Somesh Shukla, portfolio"><span class="mark">ss_</span>Somesh Shukla</a>
<nav aria-label="Site"><a href="/somesh/#work">Work</a><a href="/somesh/writing/">Writing</a><a href="/somesh/#find">Find me</a><a href="/somesh/#contact">Contact</a><a href="/">aicoworkerr</a></nav>
<button class="tbtn" id="theme" type="button" aria-label="Switch light or dark theme"><svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
</div></header>`;

const footer = (cfg, path = "/somesh/") => `<footer class="foot"><div class="wrap"><span>© ${new Date().getFullYear()} ${esc(cfg.name)}</span><span><a href="/somesh/">Portfolio</a> · <a href="/">aicoworkerr</a> · <a href="/somesh/writing/">Writing</a> · <a href="/rss.xml">RSS</a> · <a href="${path}llms.txt">llms.txt</a> · <a href="/sitemap.xml">Sitemap</a></span></div></footer>`;

export function layout(cfg, o) {
  const url = cfg.url + o.path;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<link rel="canonical" href="${esc(url)}">
${o.noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<meta property="og:site_name" content="${esc(cfg.name)}">
<meta property="og:title" content="${esc(o.ogTitle || o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:type" content="${o.ogType || 'website'}">
${o.published ? `<meta property="article:published_time" content="${esc(o.published)}">` : ''}${o.modified ? `<meta property="article:modified_time" content="${esc(o.modified)}">` : ''}
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#0A0C11">
<link rel="alternate" type="application/rss+xml" title="${esc(cfg.name)}: writing" href="/rss.xml">
<link rel="alternate" type="text/plain" title="llms.txt" href="${o.noindex ? "/somesh/" : o.path}llms.txt">
<link rel="icon" href="${FAVICON}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<script>${THEME_JS}</script>
<style>${CSS}</style>
${(o.ld || []).map(jsonLd).join('\n')}
</head>
<body>
${o.progress ? '<div class="progress" aria-hidden="true"></div>' : ''}
${header()}
${o.body}
${footer(cfg, o.noindex ? undefined : o.path)}
<script>${PAGE_JS}</script>
</body>
</html>
`;
}

const fmtDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function postPage(cfg, p, ctx) {
  const s = cfg.seriesLabels[p.series] || { tag: 'Writing', title: '', style: '' };
  const toc = p.toc.length >= 3 ? `<nav class="toc" aria-label="On this page"><b>On this page</b><ol>${p.toc.filter(t => !/^faq/i.test(t.text) || true).map(t => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol></nav>` : '';
  const related = ctx.related.length ? `<aside class="more"><h2>More in ${esc(s.title || 'this series')}</h2><ul>${ctx.related.map(r => `<li><a href="/blog/${r.slug}/">${esc(r.title)}<small>${fmtDate(r.date)} · ${r.minutes} min read</small></a></li>`).join('')}</ul></aside>` : '';
  const body = `<main><article class="art"><div class="wrap">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/somesh/">Portfolio</a><span>/</span><a href="/somesh/writing/">Writing</a><span>/</span><span>${esc(p.title)}</span></nav>
<div style="margin-top:22px">${p.draft ? '<span class="draft">DRAFT · not published</span><br>' : ''}<a class="chip" href="/somesh/writing/" style="${esc(s.style)}"><i></i>${esc(s.tag)}</a></div>
<h1 class="title">${esc(p.title)}</h1>
<p class="dek">${esc(p.description)}</p>
<div class="meta"><span>By <a href="/somesh/">${esc(cfg.name)}</a></span><time datetime="${p.date}">${fmtDate(p.date)}</time>${p.updated ? `<span>Updated <time datetime="${p.updated}">${fmtDate(p.updated)}</time></span>` : ''}<span>${p.minutes} min read</span>${p.tags.length ? `<span>${p.tags.map(esc).join(' · ')}</span>` : ''}</div>
${toc}
<div class="prose">${p.html}</div>
<section class="cta" aria-labelledby="cta-t"><h2 id="cta-t">Need this built?</h2><p>I build backends, AI agents and products like the ones in this article. Paste your job description to see exactly where I fit, or email me.</p><div class="row"><a class="btn a" href="/somesh/#match">Match my job description →</a><a class="btn b" href="/build/">Tell me what you need</a><a class="btn b" href="/hire/">Or hire an AI coworker for it</a><a class="btn b" href="mailto:${esc(cfg.email)}?subject=${encodeURIComponent('Re: ' + p.title)}">Email me</a></div></section>
${related}
</div></article></main>`;
  const url = cfg.url + '/blog/' + p.slug + '/';
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.description, datePublished: p.date, dateModified: p.updated || p.date, inLanguage: 'en', url, mainEntityOfPage: { '@type': 'WebPage', '@id': url }, author: { '@type': 'Person', '@id': cfg.url + '/#person', name: cfg.name, url: cfg.url + '/' }, publisher: { '@type': 'Person', '@id': cfg.url + '/#person', name: cfg.name }, keywords: p.tags.join(', '), articleSection: s.title || 'Writing', wordCount: p.words, isPartOf: { '@type': 'Blog', name: cfg.name + ': writing', url: cfg.url + '/somesh/writing/' } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Portfolio', item: cfg.url + '/somesh/' }, { '@type': 'ListItem', position: 2, name: 'Writing', item: cfg.url + '/somesh/writing/' }, { '@type': 'ListItem', position: 3, name: p.title, item: url }] }
  ];
  if (p.faq.length) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: p.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
  return layout(cfg, { title: p.title + ' · ' + cfg.name, ogTitle: p.title, description: p.description, path: '/blog/' + p.slug + '/', body, ld, noindex: p.draft, ogType: 'article', published: p.date, modified: p.updated || p.date, progress: true });
}

export function blogIndex(cfg, posts) {
  const body = `<main><section class="idx"><div class="wrap">
<span class="chip"><i></i>Writing</span>
<h1>Notes from production</h1>
<p class="lede">Backend correctness, production AI agents and building SaaS for Indian schools. Written from work I have shipped.</p>
${posts.length ? `<div class="list">${posts.map(p => { const s = cfg.seriesLabels[p.series] || {}; return `<a class="card" href="/blog/${p.slug}/"><div class="m"><span>${esc(s.tag || 'Writing')}</span><time datetime="${p.date}">${fmtDate(p.date)}</time><span>${p.minutes} min read</span>${p.draft ? '<span>DRAFT</span>' : ''}</div><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p></a>`; }).join('')}</div>` : '<div class="empty list">The first articles are being written. Subscribe via <a href="/rss.xml">RSS</a>, or see what is planned on the <a href="/somesh/#blog">portfolio</a>.</div>'}
</div></section></main>`;
  const ld = [{ '@context': 'https://schema.org', '@type': 'Blog', name: cfg.name + ': writing', url: cfg.url + '/somesh/writing/', inLanguage: 'en', author: { '@type': 'Person', '@id': cfg.url + '/#person', name: cfg.name }, blogPost: posts.filter(p => !p.draft).map(p => ({ '@type': 'BlogPosting', headline: p.title, url: cfg.url + '/blog/' + p.slug + '/', datePublished: p.date })) }];
  return layout(cfg, { title: 'Writing · ' + cfg.name, description: 'Notes from production by ' + cfg.name + ': backend correctness in Spring Boot, production AI agents and RAG, and building SaaS for Indian schools.', path: '/somesh/writing/', body, ld, noindex: !posts.some(p => !p.draft) });
}

export function notFound(cfg) {
  const body = `<main><section class="idx"><div class="wrap"><span class="chip"><i></i>404</span><h1>Page not found</h1><p class="lede">That page doesn't exist. Try <a href="/">aicoworkerr</a>, the <a href="/somesh/">portfolio</a> or the <a href="/blog/">blog</a>.</p></div></section></main>`;
  return layout(cfg, { title: 'Page not found · ' + cfg.name, description: 'Page not found.', path: '/404.html', body, noindex: true });
}
