// aicoworkerr's own pages besides the home page: /hire/ and the product blog. The portfolio keeps src/templates.mjs.
import { esc } from './markdown.mjs';
import { jsonLd } from './templates.mjs';
const FONTS = 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Noto+Sans+Devanagari:wght@400;600&display=swap';
const LOGO = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#16171D"/><path d="M41.500 17.300A18 18 0 1 0 41.500 46.700" fill="none" stroke="#fff" stroke-width="9.500" stroke-linecap="round"/><circle cx="43" cy="32" r="9.500" fill="#FF7A3D"/><ellipse cx="40.300" cy="31.300" rx="1.700" ry="2.700" fill="#16171D"/><ellipse cx="45.900" cy="31.300" rx="1.700" ry="2.700" fill="#16171D"/></svg>';
const fmtDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function brandPage(cfg, o) {
  const url = cfg.url + o.path; const cur = (p) => (o.path === p ? ' aria-current="page"' : '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="${o.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}">
<meta property="og:site_name" content="aicoworkerr"><meta property="og:type" content="${o.ogType || 'website'}">
<meta property="og:title" content="${esc(o.ogTitle || o.title)}"><meta property="og:description" content="${esc(o.description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${cfg.url}/brand/icon-512.png">
<meta name="twitter:card" content="summary"><meta name="theme-color" content="#F4F2EE">
<link rel="icon" href="/brand/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="Writing" href="/rss.xml"><link rel="alternate" type="text/plain" title="llms.txt" href="${o.path}llms.txt">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="/brand/site.css">${o.head || ''}
${(o.ld || []).map(jsonLd).join('\n')}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site"><div class="wrap"><a class="logo" href="/" aria-label="aicoworkerr home">${LOGO}<span>aicoworke<span class="rr">rr</span></span></a>
<nav aria-label="Site"><a href="/coworkers/"${cur('/coworkers/')}>Coworkers</a><a href="/blog/"${cur('/blog/')}>Blog</a><a class="keep" href="/hire/"${cur('/hire/')}>Hire</a><a class="keep" href="/orbit/">Sign in</a></nav></div></header>
<main id="main"><div class="wrap">
${o.body}
</div></main>
<footer class="foot"><div class="wrap"><span>© ${new Date().getUTCFullYear()} aicoworkerr. Built by <a href="/somesh/">Somesh Shukla</a>.</span><nav aria-label="Footer"><a href="/orbit/">Open the app</a><a href="/hire/">Hire a coworker</a><a href="/check/">Check your website</a><a href="/design/">Design</a><a href="/discord/">For Discord</a><a href="/coworkers/">All coworkers</a><a href="/agents/">Add your agent</a><a href="/blog/">Blog</a><a href="/somesh/#contact">Contact</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="${o.path}llms.txt">llms.txt</a></nav></div></footer>
${o.script ? `<script type="module">${o.script}</script>` : ''}
</body>
</html>
`;
}

export function hirePage(cfg) {
  const body = `<div class="hirep"><h1>Say the work. Meet who does it.</h1>
<div id="hire"><noscript>This page needs JavaScript to draw up a coworker. You can also <a href="/somesh/#contact">send the job as a message</a>.</noscript></div>
<ul class="promise" aria-label="What every coworker comes with">
<li><b>It drafts. You send.</b>A coworker made here sends, posts and pays nothing by itself.</li>
<li><b>It keeps a record.</b>What you gave it, what it read, what it made, and who approved it.</li>
<li><b>Its stop button is tested.</b>The minute it joins, it is stopped and handed work, to check it refuses.</li>
<li><b>Gaps, not guesses.</b>A fact it was not given is left in [brackets] for you to fill.</li></ul></div>
<section class="built" id="built" aria-labelledby="built-t"><div><h2 class="s" id="built-t">Needs your own systems?</h2><p>A coworker that must read your orders, your CRM or your phone line has to be connected first. Somesh builds those by hand, for your team only.</p><p>Say what repeats, where it lives and who checks it today.</p></div>
<form id="req" novalidate><label><span>The work</span><textarea name="job" rows="4" maxlength="1500" required></textarea></label><label><span>What it must connect to (optional)</span><input name="note" maxlength="600" placeholder="Shopify, Tally, a Google Sheet…"></label><label><span>Your name</span><input name="name" maxlength="80" autocomplete="name" required></label><label><span>Email or phone</span><input name="contact" maxlength="120" required></label><label><span>Company (optional)</span><input name="company" maxlength="120" autocomplete="organization"></label><label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><p class="err" role="alert"></p><button class="btn" type="submit">Ask for this coworker</button><small>Goes to Somesh, and is used only to reply to you.</small></form></section>`;
  const script = `
import { mountHire } from '/orbit/hire.js';
import { wakeBots } from '/orbit/bots.js';
wakeBots();
let base = null; const S = (f) => { try { return f(); } catch { return null; } };
async function api(path, body) {
  try { base ??= (await (await fetch('/orbit/config.json')).json()).api.replace(/\\/+$/, ''); } catch { throw new Error('No connection right now. Try again in a minute.'); }
  let r; try { r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('No connection right now. Try again in a minute.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That did not work. Try again.'); return j;
}
const start = S(() => sessionStorage.getItem('acw.job')) || ''; S(() => sessionStorage.removeItem('acw.job'));
const f = document.querySelector('#req'); let draft = null;
mountHire(document.querySelector('#hire'), { api, start,
  hire: async (d) => { localStorage.setItem('acw.draft', JSON.stringify(d)); location.href = '/orbit/#hire'; },
  ask: (d, job) => { draft = d; f.job.value = job; f.scrollIntoView({ block: 'center' }); f.name.focus({ preventScroll: true }); } });
f.onsubmit = async (e) => {
  e.preventDefault(); const b = f.querySelector('button'), err = f.querySelector('.err'); err.textContent = ''; b.disabled = true;
  const v = Object.fromEntries(new FormData(f));
  try { await api('/api/hire/request', { ...v, draft }); f.outerHTML = '<div role="status" tabindex="-1" id="sent"><h2 class="s">Sent.</h2><p>Somesh has it and will reply to ' + v.contact.replace(/[&<>"]/g, '') + '.</p></div>'; document.querySelector('#sent').focus(); }
  catch (x) { err.textContent = x.message; b.disabled = false; }
};`;
  return brandPage(cfg, { title: 'Hire a coworker made for your work · aicoworkerr', ogTitle: 'Say the work. Meet who does it.', description: 'Describe a task you repeat, in English or Hindi. See the AI coworker who would do it: its job description, what it will never do, and a first try.', path: '/hire/', body, script,
    head: '<link rel="stylesheet" href="/orbit/bots.css"><link rel="stylesheet" href="/orbit/hire.css">' });
}

/* what to read next: posts that share the most tags, in the order of the blog among equals */
const next3 = (p, all) => all.filter((x) => !x.draft && x.slug !== p.slug).map((x) => [x.tags.filter((t) => p.tags.includes(t)).length + (p.markdown.includes(`/blog/${x.slug}/`) ? 3 : 0), x]).sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]);
/* ticks stay ticked on this device; Copy copies */
const POST_JS = `const k='acw.tick:'+location.pathname,t=[...document.querySelectorAll('.b-tick input')];try{const s=JSON.parse(localStorage.getItem(k)||'[]');t.forEach((c,i)=>{c.checked=!!s[i]})}catch{}t.forEach(c=>c.onchange=()=>{try{localStorage.setItem(k,JSON.stringify(t.map(x=>x.checked)))}catch{}});document.querySelectorAll('.b-cp').forEach(b=>b.onclick=async()=>{const c=b.previousElementSibling;try{await navigator.clipboard.writeText(c.innerText);b.textContent='Copied'}catch{const r=document.createRange();r.selectNodeContents(c);const s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Selected, now copy it'}setTimeout(()=>{b.textContent='Copy'},2500)});`;
/* what aicoworkerr has for the reader of this article: the page the article itself points to, and somebody who builds it for them */
const OFFER = [['/check/', 'See it on your own site', 'Paste your link. In about ten seconds you know what keeps people out. Free, no account.', 'Look at my site'], ['/hire/', 'Give this work to a coworker', 'Say what the work is. It prepares it, and waits for your yes.', 'Hire a coworker'], ['/orbit/', 'Let a coworker do this with you', 'Hand it over in one line. The work comes back ready, and you decide what goes out.', 'Hand it over']];
export function endOf(p) { const [url, h, t, b] = OFFER.find(([u]) => p.html.includes(`href="${u}`)) || OFFER[2]; return `<aside class="endc"><h2>${h}</h2><p>${t}</p><a class="btn dark" href="${url}">${b}</a><p class="endb">Need something of your own instead? <a href="/build/">Tell Somesh what to build</a>.</p></aside>`; }
export function brandPost(cfg, p, all = []) {
  const url = `${cfg.url}/blog/${p.slug}/`; const me = { '@type': 'Person', '@id': cfg.url + '/somesh/#person', name: cfg.name, url: cfg.url + '/somesh/' }; const more = next3(p, all);
  const ld = [{ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: p.description, image: cfg.url + '/brand/icon-512.png', datePublished: p.date, dateModified: p.updated || p.date, inLanguage: 'en', url, mainEntityOfPage: url, author: me, publisher: { '@type': 'Organization', name: 'aicoworkerr', url: cfg.url + '/', logo: { '@type': 'ImageObject', url: cfg.url + '/brand/icon-512.png' } }, keywords: p.tags.join(', '), wordCount: p.words },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Blog', item: cfg.url + '/blog/' }, { '@type': 'ListItem', position: 2, name: p.title, item: url }] }];
  if (p.faq.length) ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: p.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
  const toc = p.toc.length > 3 ? `<nav class="ptoc" aria-label="In this article"><b>In this article</b><ol>${p.toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol></nav>` : '';
  const body = `<article class="post"><a class="crumb" href="/blog/">Blog</a>${p.draft ? ' <span class="draftm">Draft, not published</span>' : ''}
<h1>${esc(p.title)}</h1><p class="pmeta"><span>By <a href="/somesh/">${esc(cfg.name)}</a></span><time datetime="${p.updated || p.date}">${p.updated ? 'Updated ' : ''}${fmtDate(p.updated || p.date)}</time><span>${p.minutes} min read</span></p>
<div class="prose">${toc && p.html.includes('<h2') ? p.html.replace('<h2', () => toc + '\n<h2') : p.html}</div>
${more.length ? `<nav class="pnext" aria-label="Read next"><h2>Read next</h2><ul class="blist">${more.map((x) => `<li><a href="/blog/${x.slug}/"><h3>${esc(x.title)}</h3></a></li>`).join('')}</ul></nav>` : ''}
${p.mate ? `<p class="pmate"><a href="/coworkers/${p.mate.id}/">${p.mate.name} does this work for you. See how</a></p>` : ''}
${endOf(p)}</article>`;
  return brandPage(cfg, { title: p.title.length > 48 ? p.title : p.title + ' · aicoworkerr', ogTitle: p.title, description: p.description, path: `/blog/${p.slug}/`, body, ld, noindex: p.draft, ogType: 'article', script: POST_JS });
}

export function brandBlog(cfg, posts) {
  const live = posts.filter((p) => !p.draft);
  const body = `<div class="blogp"><h1>From an idea to people who use it</h1><p class="lede">Start it, open it to the world, and find the people it is for. Each article answers one question.</p>
${posts.length ? `<ul class="blist">${posts.map((p) => `<li><a href="/blog/${p.slug}/"><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p><small>${p.draft ? 'Draft · ' : ''}${fmtDate(p.date)} · ${p.minutes} min read</small></a></li>`).join('')}</ul>` : '<p>The first posts are being written. <a href="/rss.xml">Follow by RSS</a>.</p>'}
<p class="crumb" style="border-top:1px solid var(--line2);padding-top:20px">Somesh's own engineering notes are on <a href="/somesh/writing/">the portfolio</a>.</p></div>`;
  const ld = [{ '@context': 'https://schema.org', '@type': 'Blog', name: 'aicoworkerr blog', url: cfg.url + '/blog/', inLanguage: 'en', blogPost: live.map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: `${cfg.url}/blog/${p.slug}/`, datePublished: p.date })) }];
  return brandPage(cfg, { title: 'Blog: from an idea to people who use it · aicoworkerr', description: 'Practical guides for people who make things: start an idea, fix a website nobody visits, find first users and creators, and hand work to AI safely.', path: '/blog/', body, ld, noindex: !live.length });
}
