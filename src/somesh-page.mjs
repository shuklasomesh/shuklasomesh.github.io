// The portfolio's first page (/somesh/, also somesh.aicoworkerr.si). One thought: from the first line of code to the first customer.
// Three parts carry it, each with its own colour: build (blue), power up (marigold), get it sold (green). Everything can be tried, and everything is readable without scripts.
// The long page with the job-post matcher and the assistant is src/index.template.html, at /somesh/details/.
// Every claim must stand in site/facts.json or be visible at its link. The lunch box shop on the stage is an example and says so. No praise, no photo.
import { esc } from './markdown.mjs';
import { layout } from './templates.mjs';
import { FIT } from './fit-pages.mjs';
import { CSS, JS } from './somesh-look.mjs';

const x = ' target="_blank" rel="noopener"'; const ext = (u) => (/^https?:/.test(u) ? x : '');
const link = ([t, u], c = 'lk') => `<a class="${c}" href="${esc(u)}"${ext(u)}>${esc(t)}</a>`;
const K30 = '/blog/essl-k30-adms-not-connecting-to-server/';

/* ---------- the stage: one small product, from idea to its first order ---------- */
const STEPS = [
  ['Idea', 'Who is it for, and what is the one thing it must do? I draw that before I write code.'],
  ['Backend', 'Orders, payments, accounts. If the bank tells us twice, the customer still pays once. Try it.'],
  ['Screen', 'The part people touch. Fast on a cheap phone, clear without a manual.'],
  ['Agent', 'An AI agent reads the question and prepares the answer. It leaves only when you say yes. Press it.'],
  ['Found', 'Pages that answer what people type into Google and ask ChatGPT.'],
  ['Sold', 'Somebody you have never met places an order. That is what the first five steps were for.'],
];
const stage = `<div class="st" id="stage" data-step="6"><div class="st-top"><p class="st-ex">Example: a lunch box shop</p><p class="st-say" id="st-say" aria-live="polite">${esc(STEPS[5][1])}</p></div>
<div class="st-in"><div class="st-app" aria-hidden="true"><div class="st-bar"><i></i><i></i><i></i><span>dabbaday.example</span></div><div class="st-page"><b class="w st-h">Lunch from a home kitchen, at your desk by one.</b><p class="w st-p">Order before ten. Pay online.</p><div class="st-dish"><span class="w pic d1"></span><span class="w pic d2"></span><span class="w pic d3"></span><em class="w">Dal and rice</em><em class="w">Paneer box</em><em class="w">Poha box</em></div><span class="w st-buy">Order lunch</span></div></div>
<div class="st-side">
<div class="sd s1"><h3>One page of paper</h3><ul class="hand"><li>For offices in Indore</li><li>Problem: canteen food, long queue</li><li>First version: order, pay, deliver</li><li>Not now: app, points, twenty cities</li></ul></div>
<div class="sd s2"><h3>The server, live</h3><ol class="log" id="st-log"><li><b>201</b> order saved</li><li><b>200</b> payment received</li><li class="twice" hidden><b>200</b> same payment again, ignored</li></ol><button type="button" class="sb" id="st-twice">Send the payment twice</button></div>
<div class="sd s3"><h3>Screens that work</h3><ul class="tick"><li>Opens fast on a slow phone</li><li>Hindi and English</li><li>Works with a keyboard and a screen reader</li></ul></div>
<div class="sd s4"><h3>A customer asks</h3><p class="bub in">12 boxes on Friday, no onion in three. Possible?</p><p class="bub out">Yes. 12 boxes on Friday at 12:45, three without onion. Shall I send the payment link?</p><button type="button" class="sb" id="st-yes">Yes, send it</button></div>
<div class="sd s5"><h3>Somebody searches</h3><p class="q">office lunch delivery indore no onion</p><div class="res"><b>Office lunch without onion, delivered in Indore</b><span>dabbaday.example</span><p>Which boxes come without onion and garlic, and how to order for a team.</p></div></div>
<div class="sd s6"><h3>First order</h3><p class="won">12 lunch boxes</p><p>Friday, 12:45. Paid online. Came from the page about lunch without onion.</p></div>
</div></div>
<div class="st-ctl"><button type="button" class="st-play" id="st-play" aria-pressed="false">Play</button><div class="st-r"><input type="range" id="st-range" min="1" max="6" step="1" value="6" aria-label="From idea to first customer" aria-valuetext="Sold"><div class="st-names">${STEPS.map(([n], i) => `<button type="button" data-go="${i + 1}">${n}</button>`).join('')}</div></div></div></div>`;

/* ---------- build ---------- */
const LAYERS = [
  ['Screens', 'React and Next.js. Hindi and English, phone first, dark and light.', 'ShikshaSync is used by teachers, parents and children, so every screen has to explain itself. For Saffroot I redesigned the whole company site on a new design system.', ['See shikshasync.in', 'https://shikshasync.in'], ['See saffroot.com', 'https://saffroot.com']],
  ['Backend', 'Java and Spring Boot, Node.js, Python. APIs, roles, private data.', 'ShikshaSync runs on about 50 REST controllers. On AcuNexa, tests fail the moment a trainer\'s name could leak to the wrong side.', ['See acunexa.com', 'https://acunexa.com']],
  ['Payments', 'Razorpay, with prices set on the server and signatures checked.', 'Payment messages can arrive twice, late or in the wrong order. A booking on AcuNexa still happens exactly once.', ['How it is done', '/blog/idempotent-razorpay-webhooks-spring-boot/']],
  ['Data and search', 'PostgreSQL, Redis, search by meaning with pgvector.', 'DharmSetu got 25% faster queries through better indexes. Photoalbum finds a picture from a sentence.', ['See the code', 'https://github.com/shuklasomesh/photoalbum']],
  ['AI agents', 'Agents with tools, memory and limits. Answers from your own data.', 'Teamvow has five agents, and one of them only checks the others. In aicoworkerr nothing leaves until a person says yes.', ['How the checking works', '/blog/ai-agents-that-verify-daily-work/']],
  ['Machines and messages', 'WhatsApp, Gmail, Slack, LinkedIn, and a fingerprint machine at a school gate.', 'The machine never sent a packet and its manual had no answer. I read the network traffic, found that it could not look up names, and gave it a number.', ['The whole story', K30]],
  ['Tests and going live', 'Docker, Nginx, AWS, and tests that run before every release.', 'AcuNexa has 671 backend tests and 97 frontend tests. I also answer when something breaks on a school day.', ['Every project in detail', '/somesh/details/']],
];
/* ---------- power up ---------- */
const SPOTS = [
  ['Online shop', 'Send the invoice, stock warning and tracking link without anyone typing.', 'Answer "where is my order" and "do you have it in blue" from your real stock and orders.', 'Refunds over a limit, and the angry customer.'],
  ['School or coaching', 'Attendance, fee reminders and notices on WhatsApp, in Hindi and English.', 'Practice questions from the chapter of the day, and a first answer to a doubt.', 'Marks, and every talk with a parent that matters.'],
  ['Clinic', 'Reminders, free slots offered to the waiting list, reports filed.', 'Take the call after hours, ask why the person is calling, and offer a time.', 'Everything medical. The agent books, it never advises.'],
  ['Agency', 'Weekly reports collected from five tools into one page.', 'Turn a call into a brief with open questions and a first estimate.', 'The price, and the promise.'],
  ['Software company', 'Release notes, tickets and alerts that find the right person.', 'An assistant inside your app that does the task for the user, with their rights and an undo.', 'What to build next.'],
  ['Hiring team', 'Interview times, reminders and status mails.', 'Read applications against the job and show the line that proves each point.', 'Who gets the job.'],
];
/* ---------- grow ---------- */
const LOOP = [
  ['Listen', 'Find people who are asking for it today.', 'Radar, which I built into aicoworkerr, reads public posts where somebody describes the problem.', ['The method', '/blog/find-people-asking-for-what-you-sell/']],
  ['Answer', 'Help first, in their words.', 'A useful answer, a mail with a reason, a call. One reminder, then silence. No blasting.', ['Launched, and no users?', '/blog/launched-my-app-no-users/']],
  ['Write', 'Turn a question many people have into a page.', 'If five people ask it, it deserves an article that answers in the first lines.', ['Read the articles', '#writing']],
  ['Get found', 'SEO for Google, and pages AI assistants can quote.', 'Structured data, sitemaps, pages that open without scripts, and an llms.txt for every page.', ['Why sites stay invisible', '/blog/lovable-react-website-not-showing-on-google/']],
  ['Win', 'A page that makes the next step easy.', 'Clear words, a demo that can be tried, a price in writing before work starts.', ['Finding creators who fit', '/blog/find-youtube-creators-for-your-product/']],
  ['Learn', 'Count what came of it, and change the product.', 'What people asked and where they stopped goes back into the next version. Then the loop starts again.', ['What 227 new sites got wrong', '/blog/nobody-visits-my-website/']],
];
/* ---------- the products ---------- */
const WORK = [
  { id: 'aicoworkerr', name: 'aicoworkerr', tag: 'My product', img: 'aicoworkerr', w: 1280, h: 720, alt: 'aicoworkerr home page', url: 'https://aicoworkerr.si/', go: 'Open aicoworkerr.si',
    text: 'AI coworkers that each do one job. Orbit finds and prepares job applications, Radar finds people who are asking, Writer writes, Patch repairs websites, and Chief keeps the whole day together.',
    pts: ['Every coworker prepares the work and waits for a yes', 'A mail is written down before it goes out, so a lost connection never sends it twice', 'Signs in to Gmail, LinkedIn and GitHub, and speaks MCP', 'Website chat that customers can talk to with their voice'], stack: 'Cloudflare Workers, SQL, OAuth2, MCP, Gemini' },
  { id: 'shikshasync', name: 'ShikshaSync', tag: 'My product', img: 'shikshasync', w: 1280, h: 705, alt: 'ShikshaSync home page', url: 'https://shikshasync.in', go: 'Open shikshasync.in',
    text: 'A school platform in Hindi and English. A child puts a finger on the machine at the gate, and the parent gets a message on WhatsApp. A government school with over 200 students uses it.',
    pts: ['Attendance from a fingerprint machine, straight into the server', 'Notices and alerts to parents on WhatsApp', 'Timetables, class tests, reports for the government, study help with AI', 'I run it, and I answer when something breaks'], stack: 'Java, Spring Boot, PostgreSQL, Next.js, WhatsApp API, Gemini, AWS' },
  { id: 'acunexa', name: 'AcuNexa', tag: 'Built for Saffroot Technologies', img: 'acunexa', w: 1440, h: 810, alt: 'AcuNexa home page', url: 'https://acunexa.com', go: 'Open acunexa.com',
    text: 'A marketplace where companies and colleges book trainers. It matches them, holds the dates, takes the payment and keeps the paperwork. It also has a hiring side for certified freshers, with AI interviews.',
    pts: ['Matching with hard rules first, then scores across ten dimensions', 'Dates that are free, held, booked or blocked, never two at once', 'Payments that can never book twice', '671 backend tests and 97 frontend tests'], stack: 'Java, Spring Boot, PostgreSQL, Razorpay, Next.js, Docker, AWS' },
  { id: 'saffroot', name: 'saffroot.com', tag: 'Built for Saffroot Technologies', img: 'saffroot', w: 1440, h: 810, alt: 'Saffroot Technologies home page', url: 'https://saffroot.com', go: 'Open saffroot.com',
    text: 'The company website, redesigned from the home page to the last inner page, with clearer words and a plan for being found.',
    pts: ['A new design system for every page', 'Contact and career forms connected to the AcuNexa backend', 'A check of SEO and of how AI assistants read the site, with a plan for articles'], stack: 'Next.js, React, design system, SEO' },
];
const MORE = [
  ['Automation Galaxy', 'https://automation-galaxy-by-som-three.vercel.app/', 'automation-galaxy', 'Updating itself now', 'Automations you can press: recruitment, education, online shops, voice. I am rebuilding it. The version online today still runs, so have a look.'],
  ['DharmSetu', 'https://dharmsetu.org.in', 'dharmsetu', 'For a client', 'Backend for a community site in Hindi and English, delivered on the agreed date, with 25% faster queries.'],
  ['Photoalbum', 'https://github.com/shuklasomesh/photoalbum', '', 'Open source', 'Guests upload photos without an app. The album sorts out the blurry ones, picks the best and lays itself out.'],
];
const REPORTS = [['Finished the welcome email', 'Published at 11:20', 1], ['Fixed the signup bug', 'Code change merged', 1], ['Three help articles done', 'Only two are published', 0]];
const PATH = [
  ['Now', 'Software Engineer, Walkover', 'Product engineering at a software company in Indore.'],
  ['Now', 'Founder, ShikshaSync and aicoworkerr', 'Two products of my own. ShikshaSync is a registered MSME.'],
  ['2026', 'Freelance developer, Saffroot Technologies', 'acunexa.com from start to finish, and the new saffroot.com. Before that, the backend of DharmSetu.'],
  ['2025', 'Web Developer Intern, ProtonsHub', 'Features for web applications in a team, among them a team task manager.'],
  ['2022 to 2026', 'B.Tech in Computer Science, Acropolis, Indore', 'Chaired the CSI student chapter and led 30 volunteers. Second place at the Admivo hackathon, and a published paper.'],
];
const JOBS = ['Answer price enquiries from my price list', 'Call back people who missed us', 'Read invoices from Gmail into a sheet', 'Prepare my sales mails every morning'];
const TOPIC = { ai: 'AI agents', backend: 'Backend', product: 'Getting found' };

export function someshPage(cfg, ld, { posts = [], profiles = [], asked = [] } = {}) {
  const mail = `mailto:${esc(cfg.email)}`, write = (s, b = '') => `mailto:${cfg.email}?subject=${encodeURIComponent(s)}${b ? '&body=' + encodeURIComponent(b) : ''}`;
  const groups = [['hire', 'Hire me on'], ['developer', 'Read my code and writing'], ['community', 'Talk to me']];
  const body = `<main class="so" id="top">
<section class="hero"><div class="wrap"><h1>From the first line of code <span>to the first customer.</span></h1><div class="hl"><p>I'm Somesh, a software engineer in Indore, India. I build AI products from the backend to the last button, add AI to products that already exist, and help them get found and sold.</p><div class="go"><a class="bt" href="#work">See what I built</a><a class="bt ln" href="#contact">Tell me what you need</a></div></div>${stage}</div></section>

<section class="band blue" id="build" aria-labelledby="h-b"><div class="wrap"><div class="bh"><h2 id="h-b">I build the whole product</h2><p>Not a demo with a chat box. Pick a layer to see what I have already put into use.</p></div>
<div class="tabs" data-tabs><div class="tl" role="tablist" aria-label="Layers of a product">${LAYERS.map(([n], i) => `<button type="button" role="tab" id="la${i}" aria-controls="lp${i}" aria-selected="${i === 4}">${esc(n)}</button>`).join('')}</div><div class="tp">${LAYERS.map(([n, a, b, ...l], i) => `<div role="tabpanel" id="lp${i}" aria-labelledby="la${i}"><h3 class="nojs">${esc(n)}</h3><p class="big">${esc(a)}</p><p>${esc(b)}</p><p class="lks">${l.map((q) => link(q)).join('')}</p></div>`).join('')}</div></div></div></section>

<section class="band gold" id="power" aria-labelledby="h-p"><div class="wrap"><div class="bh"><h2 id="h-p">I power up the one you have</h2><p>I look at how your product and your team really work, find where the time goes, and put AI only where it helps. Some things should stay with a person. What do you run?</p></div>
<div class="tabs pick" data-tabs><div class="tl" role="tablist" aria-label="Kind of business">${SPOTS.map(([n], i) => `<button type="button" role="tab" id="sa${i}" aria-controls="sp${i}" aria-selected="${!i}">${esc(n)}</button>`).join('')}</div><div class="tp">${SPOTS.map(([n, a, b, c], i) => `<div role="tabpanel" id="sp${i}" aria-labelledby="sa${i}"><h3 class="nojs">${esc(n)}</h3><dl><div><dt>Automate it</dt><dd>${esc(a)}</dd></div><div><dt>Give it to an agent</dt><dd>${esc(b)}</dd></div><div><dt>Keep it with a person</dt><dd>${esc(c)}</dd></div></dl></div>`).join('')}</div></div>
<form class="look" action="/check/"><label for="so-u">Or start with your website. A free check says what keeps visitors out.</label><div><input id="so-u" name="u" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="url" placeholder="yourwebsite.com" maxlength="300" required><button class="bt">Check my website</button></div></form></div></section>

<section class="band green" id="grow" aria-labelledby="h-g"><div class="wrap"><div class="bh"><h2 id="h-g">Then I help it sell</h2><p>SEO, launch plan and the first customers are one loop, not three departments. I run it for my own products first. Go around it once.</p></div>
<div class="tabs loop" data-tabs><div class="tl" role="tablist" aria-label="The growth loop">${LOOP.map(([n], i) => `<button type="button" role="tab" id="ga${i}" aria-controls="gp${i}" aria-selected="${!i}" style="--i:${i}">${esc(n)}</button>`).join('')}<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="78"/><circle class="run" cx="100" cy="100" r="78" pathLength="6"/></svg></div><div class="tp">${LOOP.map(([n, a, b, l], i) => `<div role="tabpanel" id="gp${i}" aria-labelledby="ga${i}"><h3 class="nojs">${esc(n)}</h3><p class="big">${esc(a)}</p><p>${esc(b)}</p><p class="lks">${link(l)}</p></div>`).join('')}<button type="button" class="next" data-next>Next step</button></div></div></div></section>

<section class="wrap work" id="work" aria-labelledby="h-w"><h2 id="h-w">Open them, they are live</h2>${WORK.map((p) => `<article class="pr" id="p-${p.id}"><a class="shot" href="${p.url}"${x} tabindex="-1" aria-hidden="true"><img src="/img/${p.img}.jpg" alt="${esc(p.alt)}" width="${p.w}" height="${p.h}" loading="lazy" decoding="async"></a><div><p class="tag">${esc(p.tag)}</p><h3>${esc(p.name)}</h3><p>${esc(p.text)}</p><details><summary>What I built</summary><ul>${p.pts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><p class="sk">${esc(p.stack)}</p></details>${link([p.go, p.url])}</div></article>`).join('')}
<ul class="mo">${MORE.map(([n, u, i, t, d]) => `<li><p class="tag">${n === 'Automation Galaxy' ? '<i class="spin" aria-hidden="true"></i>' : ''}${esc(t)}</p><h3><a href="${u}"${x}>${esc(n)}</a></h3><p>${esc(d)}</p></li>`).join('')}</ul></section>

<section class="wrap" aria-labelledby="h-t"><div class="tv"><div><p class="tag">Designed and built by me, for teams</p><h2 id="h-t">Teamvow: did it really get done?</h2><p>People speak their day in 30 seconds. Five AI agents compare it with the real code, tasks and meetings, chase what is stuck, and write the morning report. No status meeting.</p><div class="go"><a class="bt" href="https://teamvow.embarko.app/#demo"${x}>Try the live demo</a><a class="bt ln" href="https://teamvow.embarko.app/login?tab=up"${x}>Create a workspace</a></div><p class="sm">For a whole company, <a href="${esc(write('Teamvow for our team', 'Hello Somesh,\n\nour team has   people. We use these tools:  \n\n'))}">write to me</a> and I set it up with you.</p></div>
<div class="rep" id="rep"><p class="rh">Kabir's day, spoken in 30 seconds</p><ul>${REPORTS.map(([a, b, ok]) => `<li data-ok="${ok}"><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul><button type="button" class="bt" id="rep-go">Check it against the real work</button><p class="sm" id="rep-say" aria-live="polite">An example with an invented person.</p></div></div></section>

<section class="wrap ag" id="agent" aria-labelledby="h-a"><div class="agh"><h2 id="h-a">Your own AI agent, first version in 24 hours</h2><p>Describe one job that comes back every day. The clock starts when I have your answers and access to the tools it needs. You try it on your own cases before it meets a customer.</p></div>
<div class="agg"><form class="mk" action="/build/"><label for="so-j">What should it do?</label><textarea id="so-j" maxlength="1500" rows="4" required placeholder="We get 60 enquiries a day on WhatsApp and answer each one by hand"></textarea><div class="ch">${JOBS.map((j) => `<button type="button" data-job="${esc(j)}">${esc(j)}</button>`).join('')}</div><button class="bt">Plan my agent</button></form>
<div class="vo" id="voice"><h3>Voice agents</h3><p>An agent can also speak. Ask this page something and listen. It answers only from what I wrote down, and says so when it does not know.</p><div class="wave" id="vo-wave" aria-hidden="true">${'<i></i>'.repeat(28)}</div><p class="heard" id="vo-out" aria-live="polite">Pick a question.</p><div class="ch" id="vo-q">${asked.slice(0, 5).map((q, i) => `<button type="button" data-q="${i}">${esc(q.q)}</button>`).join('')}</div><div class="go"><button type="button" class="bt" id="vo-mic" hidden>Ask with your voice</button><button type="button" class="bt ln" id="vo-stop" hidden>Stop</button></div><p class="sm">The voice is your browser's own, and if you speak, your browser's maker may turn it into text on its servers. On customer websites this already works with your notes: <a href="/blog/website-chat-customers-can-talk-to/">how it works</a>. Agents that answer the phone are what I am building next.</p></div></div>
<script type="application/json" id="so-qa">${JSON.stringify(asked.map((q) => [q.q, q.a])).replace(/</g, '\\u003c')}</script></section>

<section class="wrap" id="writing" aria-labelledby="h-r"><div class="wh"><h2 id="h-r">What I learned, written down</h2><div class="ch" id="wr-f" role="group" aria-label="Choose a topic"><button type="button" aria-pressed="true" data-f="">All ${posts.length}</button>${Object.entries(TOPIC).filter(([k]) => posts.some((p) => p.series === k)).map(([k, n]) => `<button type="button" aria-pressed="false" data-f="${k}">${n}</button>`).join('')}</div></div>
<ol class="wr" id="wr">${posts.map((p, i) => `<li data-s="${p.series}"${i > 6 ? ' class="late"' : ''}><a href="/blog/${p.slug}/"><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p><span>${esc(TOPIC[p.series] || '')}, ${p.minutes} min</span></a></li>`).join('')}</ol><p class="go"><button type="button" class="bt ln" id="wr-all" hidden>Show all ${posts.length} articles</button></p></section>

<section class="wrap me" id="about" aria-labelledby="h-m"><div><h2 id="h-m">Where I work</h2><p>I finished my degree in 2026, so I am early in my career. That is why this page is full of things you can open.</p><p class="lks">${link(['My resume (PDF)', '/resume/Somesh-Shukla-Resume.pdf'])}${link(['Match me with your job post', '/somesh/details/#match'])}${link(['Every project and skill', '/somesh/details/'])}</p></div><ol class="pa">${PATH.map(([w, t, d]) => `<li><span>${esc(w)}</span><div><h3>${esc(t)}</h3><p>${esc(d)}</p></div></li>`).join('')}</ol>
<p class="fit">Hiring? See what I can show as a ${FIT.map((f, i) => `${i ? (i === FIT.length - 1 ? ' or ' : ', ') : ''}<a href="/fit/${f.slug}/">${esc(f.name.charAt(0).toLowerCase() === 'g' || f.slug.startsWith('ai') ? f.name : f.name.toLowerCase())}</a>`).join('')}.</p></section>

<section class="band ink" id="contact" aria-labelledby="h-c"><div class="wrap"><h2 id="h-c">What should we build, fix or sell?</h2><p class="cp">Two lines are enough. I read every mail myself and answer within a day. You get the scope and the price in writing before any work starts.</p>
<div class="em"><a href="${mail}">${esc(cfg.email)}</a><button type="button" class="bt" id="cp" data-copy="${esc(cfg.email)}" hidden>Copy</button></div>
<div class="go">${[['Build a product', 'I want to build something'], ['Power up my product', 'My product needs AI'], ['Help me sell it', 'My product needs customers'], ['I am hiring', 'A role for you']].map(([t, s]) => `<a class="bt ln" href="${esc(write(s, 'Hello Somesh,\n\n'))}">${t}</a>`).join('')}</div>
<div class="pf">${groups.map(([g, t]) => `<div><h3>${t}</h3><ul>${profiles.filter((p) => p.url && p.group === g).map((p) => `<li><a href="${esc(p.url)}" target="_blank" rel="me noopener">${esc(p.name)}</a></li>`).join('')}</ul></div>`).join('')}</div></div></section>
</main><script>${JS.replace('__STEPS__', () => JSON.stringify(STEPS))}</script>`;
  return layout(cfg, { title: `${cfg.name}: AI products, from the first line of code to the first customer`, ogTitle: `${cfg.name} builds AI products and helps them sell`, description: 'Software engineer in Indore, India. I build AI products and agents from backend to screen, add AI to existing products, and help them get found and sold. Try it on the page.', path: '/somesh/', body, ld })
    .replace('</head>', `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap"><style>${CSS}</style></head>`);
}
