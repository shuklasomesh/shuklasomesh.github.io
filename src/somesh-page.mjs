// The portfolio's first page (/somesh/, also somesh.aicoworkerr.si). Short on purpose: what he does, three products, one story, how to reach him.
// The long page with every project, the job-post matcher and the questions is src/index.template.html, at /somesh/details/.
// Every line must stand in site/facts.json or be visible at its link. No praise, no photo.
import { esc } from './markdown.mjs';
import { layout } from './templates.mjs';
import { FIT } from './fit-pages.mjs';

const PRODUCTS = [
  { name: 'aicoworkerr', what: 'My own product', url: 'https://aicoworkerr.si/', host: 'aicoworkerr.si', img: 'aicoworkerr', h: 720, alt: 'aicoworkerr home page: It does the work. You say yes.',
    text: 'AI coworkers that each do one job: repair a website, write about it, find the people who are asking for it. They prepare the work, and nothing leaves until you say yes.',
    proof: 'If the connection drops while a mail is going out, it never sends that mail twice.' },
  { name: 'ShikshaSync', what: 'My own product', url: 'https://shikshasync.in', host: 'shikshasync.in', img: 'shikshasync', h: 705, alt: 'ShikshaSync home page: Every child counted. Every parent told. Every lesson ready.',
    text: 'A school platform in Hindi and English. A child puts a finger on the machine at the gate, and the parent gets a message on WhatsApp.',
    proof: 'In use at a government school with over 200 students. I run it and answer when something breaks.' },
  { name: 'AcuNexa', what: 'Built for a client, Saffroot Technologies', url: 'https://acunexa.com', host: 'acunexa.com', img: 'acunexa', w: 1440, h: 810, alt: 'AcuNexa home page: One partner. Every training capability you need.',
    text: 'A marketplace where companies and colleges book trainers. It matches them, holds the dates and takes the payment.',
    proof: '671 backend tests. A payment message that arrives twice can never book twice.' },
];
const HELP = [
  ['Add AI to a product you already have', 'Agents that use your tools and data, ask when they are unsure, and can be checked afterwards.', 'ai-agent-developer'],
  ['Build the backend', 'Payments, bookings, permissions and private data. Java and Spring Boot, Node.js, PostgreSQL, AWS.', 'software-engineer'],
  ['Take an idea to its first users', 'I plan it, design it, build it, put it online and stay while people start using it.', 'product-owner'],
];
const SMALL = [
  ['DharmSetu', 'https://dharmsetu.org.in', 'Backend for a community site, delivered on the agreed date with 25% faster queries.'],
  ['saffroot.com', 'https://saffroot.com', 'Redesign of a company website, page by page.'],
  ['Teamvow', 'https://teamvow.embarko.app', 'Five AI agents that check a team\'s daily reports against the real work.'],
  ['Photoalbum', 'https://github.com/shuklasomesh/photoalbum', 'Open source. Guests upload photos without an app, and the album arranges itself.'],
];
const CSS = `
.sp{overflow-x:clip}.sp section{margin-top:clamp(84px,12vw,140px)}.sp h2{font-family:var(--f-display);font-weight:800;letter-spacing:-.035em;line-height:1.04;font-size:clamp(1.9rem,4.4vw,3rem);margin:0;text-wrap:balance}.sp a{text-underline-offset:4px}
.sp-top{padding-block:clamp(48px,7vw,84px) 0}.sp h1{font-family:var(--f-display);font-weight:800;letter-spacing:-.05em;line-height:.95;font-size:clamp(2.8rem,8vw,5.5rem);margin:0;max-width:11em;text-wrap:balance}
.sp-top .lede{font-size:clamp(1.18rem,2.3vw,1.45rem);line-height:1.5;color:var(--ink-2);margin:28px 0 0;max-width:31em;text-wrap:pretty}.sp-go{display:flex;flex-wrap:wrap;gap:12px;margin-top:34px}.sp-go .btn{min-height:50px;padding-inline:24px;font-size:1rem}.sp-go .btn.b{color:var(--ink);border-color:var(--line-strong)}
.sp #work{margin-top:clamp(64px,7vw,92px)}.sp-p{display:grid;gap:24px clamp(32px,5vw,72px);align-items:center}.sp-p+.sp-p{margin-top:clamp(64px,9vw,112px)}@media(min-width:900px){.sp-p{grid-template-columns:minmax(0,7fr) minmax(0,5fr)}.sp-p:nth-child(even) .sp-i{order:2}.sp-p:nth-child(even){grid-template-columns:minmax(0,5fr) minmax(0,7fr)}}
.sp-i{display:block;border-radius:16px;overflow:hidden;border:1px solid var(--line-strong);background:var(--surface);box-shadow:0 30px 60px -36px rgba(12,15,22,.45)}.sp-i img{display:block;width:100%;height:auto;transition:transform .6s cubic-bezier(.2,.8,.2,1)}.sp-i:hover img{transform:scale(1.02)}
.sp-w{margin:0 0 10px;color:var(--muted);font-size:.98rem}.sp-p p{margin:16px 0 0;font-size:1.1rem;line-height:1.55;color:var(--ink-2);text-wrap:pretty}.sp-p p.sp-w{margin:0 0 10px;font-size:.98rem;color:var(--muted)}.sp-p p.sp-proof{color:var(--ink);font-weight:600}.sp-p .sp-l{display:inline-block;padding:14px 0 6px;margin-top:6px;color:var(--accent);font-weight:600}
.sp-s{padding:clamp(28px,6vw,72px);border-radius:28px;background:var(--surface);border:1px solid var(--line)}.sp-s p{margin:22px 0 0;font-size:clamp(1.1rem,2vw,1.28rem);line-height:1.6;max-width:36em;color:var(--ink-2);text-wrap:pretty}.sp-s a{display:inline-block;padding:14px 0 0;color:var(--accent);font-weight:600}
.sp-h{list-style:none;margin:34px 0 0;padding:0;border-top:2px solid var(--ink)}.sp-h li{display:grid;gap:8px 48px;padding:26px 0;border-bottom:1px solid var(--line-strong)}@media(min-width:800px){.sp-h li{grid-template-columns:minmax(0,5fr) minmax(0,7fr)}}.sp-h h3{font-family:var(--f-display);font-weight:800;letter-spacing:-.025em;font-size:1.4rem;line-height:1.16;margin:0;text-wrap:balance}.sp-h p{margin:0;font-size:1.06rem;line-height:1.6;color:var(--ink-2)}.sp-h a{display:inline-block;padding:10px 0 4px;color:var(--accent);font-weight:600}
.sp-r{margin:22px 0 0;color:var(--ink-2);line-height:2.3}.sp-r a{color:var(--ink);padding:10px 0;white-space:nowrap}
.sp-m{margin:30px 0 0;padding:0;list-style:none;display:grid;gap:26px 48px}@media(min-width:800px){.sp-m{grid-template-columns:1fr 1fr}}.sp-m a{display:inline-block;padding:8px 0;color:var(--ink);font-weight:600;font-size:1.12rem}.sp-m p{margin:0;color:var(--ink-2);line-height:1.55}
.sp-a{display:grid;gap:24px 72px}@media(min-width:900px){.sp-a{grid-template-columns:minmax(0,5fr) minmax(0,7fr)}}.sp-a p{margin:0 0 18px;font-size:1.1rem;line-height:1.65;color:var(--ink-2);max-width:38em}.sp-a a{color:var(--accent)}
.sp-c h2{font-size:clamp(2.2rem,6vw,4.2rem)}.sp-c p{margin:20px 0 0;font-size:1.14rem;line-height:1.55;color:var(--ink-2);max-width:34em}.sp-c .sp-e{display:inline-block;margin-top:26px;padding:10px 0;font-size:clamp(1.12rem,3.4vw,1.9rem);font-weight:700;color:var(--accent);overflow-wrap:anywhere}
@media(prefers-reduced-motion:reduce){.sp-i:hover img{transform:none}}
`;
export function someshPage(cfg, ld) {
  const x = ' target="_blank" rel="noopener"', mail = `mailto:${esc(cfg.email)}`;
  const body = `<main class="sp" id="top"><div class="wrap">
<div class="sp-top"><h1>I build AI products and the backends behind them.</h1><p class="lede">I'm Somesh, a developer in Indore, India. I plan, code, launch and look after the whole thing. One of my products is used by a government school.</p><div class="sp-go"><a class="btn a" href="#work">See what I built</a><a class="btn b" href="#contact">Write to me</a></div></div>
<section id="work" aria-label="Three products">${PRODUCTS.map((p, n) => `<article class="sp-p"><a class="sp-i" href="${p.url}"${x} tabindex="-1" aria-hidden="true"><img src="/img/${p.img}.jpg" alt="${esc(p.alt)}" width="${p.w || 1280}" height="${p.h}"${n ? ' loading="lazy"' : ''} decoding="async"></a><div><p class="sp-w">${esc(p.what)}</p><h2>${esc(p.name)}</h2><p>${esc(p.text)}</p><p class="sp-proof">${esc(p.proof)}</p><a class="sp-l" href="${p.url}"${x}>Open ${esc(p.host)}</a></div></article>`).join('')}</section>
<section class="sp-s" aria-labelledby="sp-s"><h2 id="sp-s">The machine that never sent a packet</h2><p>The school bought a fingerprint machine. Its screen said it was set up, my server heard nothing, and the manual had no answer. So I stopped reading the screen and read the network traffic. Its Wi-Fi page had no field for DNS, which means it could never look up my address.</p><p>I gave it a number instead of a name, and changed my server to listen the way the machine speaks. That is how I work: look until the cause is clear, then fix that.</p><a href="/blog/essl-k30-adms-not-connecting-to-server/">Read how it was fixed</a></section>
<section aria-labelledby="sp-h"><h2 id="sp-h">What I can do for you</h2><ul class="sp-h">${HELP.map(([h, t, s]) => `<li><h3>${esc(h)}</h3><div><p>${esc(t)}</p><a href="/fit/${s}/">See the proof</a></div></li>`).join('')}</ul><p class="sp-r">Hiring for a role? ${FIT.map((f) => `<a href="/fit/${f.slug}/">${esc(f.name)}</a>`).join(', ')}</p></section>
<section aria-labelledby="sp-m"><h2 id="sp-m">Smaller work</h2><ul class="sp-m">${SMALL.map(([n, u, t]) => `<li><a href="${u}"${x}>${esc(n)}</a><p>${esc(t)}</p></li>`).join('')}</ul></section>
<section class="sp-a" id="about" aria-labelledby="sp-a"><h2 id="sp-a">About me</h2><div><p>I work as a software engineer at Walkover in Indore and build my own products beside it. I finished my B.Tech in computer science in 2026, so I am early in my career. That is why this page shows things you can open.</p><p>My code is on <a href="https://github.com/shuklasomesh"${x}>GitHub</a>, and I write down what I learn in <a href="/somesh/writing/">short articles</a>. Every project, my skills and a matcher for your job post are on the <a href="/somesh/details/">detailed page</a>.</p></div></section>
<section class="sp-c" id="contact" aria-labelledby="sp-c"><h2 id="sp-c">What are you stuck on?</h2><p>Two lines are enough. I read every mail myself and answer within a day. Before any work starts you get the scope and the price in writing.</p><a class="sp-e" href="${mail}">${esc(cfg.email)}</a></section>
</div></main>`;
  return layout(cfg, { title: `${cfg.name}: AI products and backends, built and looked after`, ogTitle: `${cfg.name} builds AI products and the backends behind them`, description: 'Developer in Indore, India, working remotely. aicoworkerr, ShikshaSync and AcuNexa: three live products you can open, and what each one proves.', path: '/somesh/', body, ld }).replace('</head>', `<style>${CSS}</style></head>`);
}
