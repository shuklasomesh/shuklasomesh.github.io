// The portfolio: /somesh/ (also somesh.aicoworkerr.si) says who he is, what is on his desk and how he works (src/desk.mjs);
// /somesh/services/ is what he can take over for somebody. Both are made here, from one frame.
// It keeps the original page's design (paper, serif headings, one ink underline, live frames, the assistant). The original is src/index.template.html:
// all of it stays at /somesh/details/, and this page takes its frame, hero, live sites, job match, profiles and contact, and puts the interactive parts between them.
// Every claim must stand in site/facts.json or be visible at its link. The lunch box shop on the stage is an example and says so. No praise, no photo.
import { esc } from './markdown.mjs';
import { FIT } from './fit-pages.mjs';
import { CSS, JS } from './somesh-look.mjs';
import { hero, middle, working, DESK_CSS, DESK_JS } from './desk.mjs';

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
<div class="sd s2"><h3>The server, live</h3><ol class="log" id="st-log"><li><b>201</b> order saved</li><li><b>200</b> payment received</li><li class="twice" hidden><b>200</b> same payment again, ignored</li></ol><button type="button" class="btn sb" id="st-twice">Send the payment twice</button></div>
<div class="sd s3"><h3>Screens that work</h3><ul class="tick"><li>Opens fast on a slow phone</li><li>Hindi and English</li><li>Works with a keyboard and a screen reader</li></ul></div>
<div class="sd s4"><h3>A customer asks</h3><p class="bub in">12 boxes on Friday, no onion in three. Possible?</p><p class="bub out">Yes. 12 boxes on Friday at 12:45, three without onion. Shall I send the payment link?</p><button type="button" class="btn sb" id="st-yes">Yes, send it</button></div>
<div class="sd s5"><h3>Somebody searches</h3><p class="q">office lunch delivery indore no onion</p><div class="res"><b>Office lunch without onion, delivered in Indore</b><span>dabbaday.example</span><p>Which boxes come without onion and garlic, and how to order for a team.</p></div></div>
<div class="sd s6"><h3>First order</h3><p class="won">12 lunch boxes</p><p>Friday, 12:45. Paid online. Came from the page about lunch without onion.</p></div>
</div></div>
<div class="st-ctl"><button type="button" class="btn btn-ghost st-play" id="st-play" aria-pressed="false">Play</button><div class="st-r"><input type="range" id="st-range" min="1" max="6" step="1" value="6" aria-label="From idea to first customer" aria-valuetext="Sold"><div class="st-names">${STEPS.map(([n], i) => `<button type="button" data-go="${i + 1}">${n}</button>`).join('')}</div></div></div></div>`;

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


const head = (id, t, p) => `<div class="sec-head"><h2 id="${id}">${t}</h2>${p ? `<p>${p}</p>` : ''}</div>`;
const tabs = (k, label, names, panels, on = 0, extra = '') => `<div class="p-tabs ${k}" data-tabs><div class="p-tl" role="tablist" aria-label="${label}">${names.map((n, i) => `<button type="button" role="tab" id="${k}t${i}" aria-controls="${k}p${i}" aria-selected="${i === on}" style="--i:${i}">${esc(n)}</button>`).join('')}${extra}</div><div class="p-tp">${names.map((n, i) => `<div role="tabpanel" id="${k}p${i}" aria-labelledby="${k}t${i}"><h3 class="nojs">${esc(n)}</h3>${panels[i]}</div>`).join('')}${k === 'loopy' ? '<button type="button" class="btn btn-ghost" data-next>Next step</button>' : ''}</div></div>`;
const sec = (id, h, inner, hue = '') => `<section class="section so" id="${id}" aria-labelledby="h-${id}"${hue ? ` style="--accent:var(--lens-${hue});--accent-soft:var(--lens-${hue}-soft)"` : ''}><div class="wrap">${h}${inner}</div></section>`;

function parts(cfg, posts, asked) {
  const write = (s, b) => `mailto:${cfg.email}?subject=${encodeURIComponent(s)}&body=${encodeURIComponent(b)}`;
  return {
    top: sec('stage-s', head('h-stage-s', 'Watch a product grow up', ''), stage),
    three: sec('build', head('h-build', 'I build the whole product', 'Not a demo with a chat box. Pick a layer to see what I have already put into use.'), tabs('layers', 'Layers of a product', LAYERS.map((l) => l[0]), LAYERS.map(([, a, b, ...l]) => `<p class="big">${esc(a)}</p><p>${esc(b)}</p><p class="lks">${l.map((q) => link(q)).join('')}</p>`), 4), 'backend')
      + sec('power', head('h-power', 'I power up the one you have', 'I look at how your product and your team really work, find where the time goes, and put AI only where it helps. What do you run?'), tabs('pick', 'Kind of business', SPOTS.map((l) => l[0]), SPOTS.map(([, a, b, c]) => `<dl><div><dt>Automate it</dt><dd>${esc(a)}</dd></div><div><dt>Give it to an agent</dt><dd>${esc(b)}</dd></div><div><dt>Keep it with a person</dt><dd>${esc(c)}</dd></div></dl>`))
        + `<form class="p-look" action="/check/"><label for="so-u">Or start with your website. A free check says what keeps visitors out.</label><div><input id="so-u" name="u" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="url" placeholder="yourwebsite.com" maxlength="300" required><button class="btn btn-primary">Check my website</button></div></form>`, 'ai')
      + sec('grow', head('h-grow', 'Then I help it sell', 'SEO, launch plan and the first customers are one loop, not three departments. I run it for my own products first. Go around it once.'), tabs('loopy', 'The growth loop', LOOP.map((l) => l[0]), LOOP.map(([, a, b, l]) => `<p class="big">${esc(a)}</p><p>${esc(b)}</p><p class="lks">${link(l)}</p>`), 0, '<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="78"/><circle class="run" cx="100" cy="100" r="78" pathLength="6"/></svg>'), 'product'),
    after: sec('work', head('h-work', 'What is inside them', 'Open a product to see what I built. <a href="/somesh/details/#work">The long version</a> has problems, fixes and every small project.'),
      `<div class="asked p-in">${WORK.map((p, i) => `<details${i ? '' : ' open'}><summary><span><b>${esc(p.name)}</b> <small>${esc(p.tag)}</small></span></summary><p>${esc(p.text)}</p><ul>${p.pts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><p class="sk">${esc(p.stack)}</p><p class="lks">${link([p.go, p.url])}</p></details>`).join('')}</div>
<ul class="p-mo">${MORE.map(([n, u, , t, d]) => `<li><p class="hand">${n === 'Automation Galaxy' ? '<i class="spinning" aria-hidden="true"></i>' : ''}${esc(t)}</p><h3><a href="${u}"${x}>${esc(n)}</a></h3><p>${esc(d)}</p></li>`).join('')}</ul>`)
      + `<section class="section so" id="teamvow" aria-labelledby="h-t"><div class="wrap"><div class="p-tv"><div><p class="hand">For teams, designed and built by me</p><h2 id="h-t">Teamvow: did it really get done?</h2><p>People speak their day in 30 seconds. Five AI agents compare it with the real code, tasks and meetings, chase what is stuck, and write the morning report. No status meeting.</p><div class="p-go"><a class="btn btn-primary" href="https://teamvow.embarko.app/#demo"${x}>Try the live demo</a><a class="btn btn-ghost" href="https://teamvow.embarko.app/login?tab=up"${x}>Create a workspace</a></div><p class="sm">For a whole company, <a href="${esc(write('Teamvow for our team', 'Hello Somesh,\n\nour team has   people. We use these tools:  \n\n'))}">write to me</a> and I set it up with you.</p></div>
<div class="p-rep" id="rep"><p class="rh">Kabir's day, spoken in 30 seconds</p><ul>${REPORTS.map(([a, b, ok]) => `<li data-ok="${ok}"><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul><button type="button" class="btn btn-primary" id="rep-go">Check it against the real work</button><p class="sm" id="rep-say" aria-live="polite">An example with an invented person.</p></div></div></div></section>`
      + sec('agent', head('h-agent', 'Your own AI agent, first version in 24 hours', 'Describe one job that comes back every day. The clock starts when I have your answers and access to the tools it needs. You try it on your own cases before it meets a customer.'),
        `<div class="p-agg"><form class="p-mk" action="/build/"><label for="so-j">What should it do?</label><textarea id="so-j" maxlength="1500" rows="4" required placeholder="We get 60 enquiries a day on WhatsApp and answer each one by hand"></textarea><div class="p-ch">${JOBS.map((j) => `<button type="button" data-job="${esc(j)}">${esc(j)}</button>`).join('')}</div><button class="btn btn-primary">Plan my agent</button></form>
<div class="p-vo" id="voice"><h3>Voice agents</h3><p>An agent can also speak. Ask this page something and listen. It answers only from what I wrote down, and says so when it does not know.</p><div class="p-wave" id="vo-wave" aria-hidden="true">${'<i></i>'.repeat(28)}</div><p class="heard" id="vo-out" aria-live="polite">Pick a question.</p><div class="p-ch" id="vo-q">${asked.slice(0, 5).map((q, i) => `<button type="button" data-q="${i}">${esc(q.q)}</button>`).join('')}</div><div class="p-go"><button type="button" class="btn btn-primary" id="vo-mic" hidden>Ask with your voice</button><button type="button" class="btn btn-ghost" id="vo-stop" hidden>Stop</button></div><p class="sm">The voice is your browser's own, and if you speak, your browser's maker may turn it into text on its servers. On customer websites this already works with your notes: <a href="/blog/website-chat-customers-can-talk-to/">how it works</a>. Agents that answer the phone are what I am building next.</p></div></div>
<script type="application/json" id="so-qa">${JSON.stringify(asked.map((q) => [q.q, q.a])).replace(/</g, '\\u003c')}</script>`, 'ai'),
    writing: sec('writing', head('h-writing', 'Written down', ''), `<div class="p-ch" id="wr-f" role="group" aria-label="Choose a topic"><button type="button" aria-pressed="true" data-f="">All ${posts.length}</button>${Object.entries(TOPIC).filter(([k]) => posts.some((p) => p.series === k)).map(([k, n]) => `<button type="button" aria-pressed="false" data-f="${k}">${n}</button>`).join('')}</div>
<ol class="p-wr" id="wr">${posts.map((p, i) => `<li data-s="${p.series}"${i > 5 ? ' class="late"' : ''}><a href="/blog/${p.slug}/"><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p><span>${esc(TOPIC[p.series] || '')}, ${p.minutes} min</span></a></li>`).join('')}</ol><p class="p-go"><button type="button" class="btn btn-ghost" id="wr-all" hidden>Show all ${posts.length} articles</button></p>`)
      + sec('about', head('h-about', 'Where I work', ''), `<ol class="p-pa">${PATH.map(([w, t, d]) => `<li><span>${esc(w)}</span><div><h3>${esc(t)}</h3><p>${esc(d)}</p></div></li>`).join('')}</ol><p class="lks">${link(['My resume (PDF)', '/resume/Somesh-Shukla-Resume.pdf'])}${link(['Every project and skill', '/somesh/details/'])}</p>
<p class="p-fit">Hiring? See what I can show as a ${FIT.map((f, i) => `${i ? (i === FIT.length - 1 ? ' or ' : ', ') : ''}<a href="/fit/${f.slug}/">${esc(/^(GTM|AI)/.test(f.name) ? f.name : f.name.toLowerCase())}</a>`).join('')}.</p>`),
  };
}

const LENS = { backend: ['Build it', 'Build it, at a glance', 'I build whole AI products: the database, the backend, the screens, the agents, the payments and the server they run on. Four of them are further down, live.', [['Live', 'aicoworkerr, ShikshaSync, AcuNexa, Teamvow'], ['Backend', 'Java, Spring Boot, Node.js, PostgreSQL'], ['Front', 'React, Next.js, Hindi and English'], ['Proof', '671 backend tests on AcuNexa']]],
  ai: ['Power it up', 'Power it up, at a glance', 'You already have a product. I look at how it and your team work, find where an automation or an AI agent saves real time, and build it in, like an engineer on your own team.', [['First', 'Watch the work, count the hours'], ['Then', 'Automations, agents, answers from your own data'], ['Always', 'A person says yes before anything goes out'], ['Proof', 'Five agents in Teamvow, Gemini in a live school app']]],
  product: ['Get it sold', 'Get it sold, at a glance', 'A finished product is half the work. I run SEO, the launch plan and the search for the first customers as one loop, and I run it for my own products first.', [['Found', 'SEO, and pages AI assistants can quote'], ['Asked', 'People who describe the problem today'], ['Won', 'A demo to try, a price in writing'], ['Proof', 'ShikshaSync, in daily use at a government school']]] };

/* `full` is the finished original page. A piece that is not found stops the build, so the two can never drift apart unseen */
const ONLY = { first: ['stage', 'tabs', 'writing'], services: ['tabs', 'teamvow', 'agent job', 'voice'] };
export function someshPage(cfg, full, { posts = [], asked = [], root = '.', page = 'first' } = {}) {
  let h = full; const first = page === 'first', path = first ? '/somesh/' : '/somesh/services/'; const P = parts(cfg, posts, asked);
  const sub = (re, to) => { if (!re.test(h)) throw new Error('portfolio: not found in the original page: ' + String(re).slice(0, 90)); h = h.replace(re, () => to); };
  const cut = (id, to = '') => sub(new RegExp(`<section class="[^"]*" id="${id}"[\\s\\S]*?</section>`), to);
  for (const id of ['roles', 'agents', 'notes', 'coworkers', 'menu', 'build', 'stack', 'hire', 'questions', 'about']) cut(id);
  cut('work', first ? working : P.after); cut('blog', first ? P.writing : ''); if (!first) { cut('live'); cut('match'); } sub(/<div class="marquee"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/, '');
  sub(/<section class="proof"[\s\S]*?<\/section>/, first ? '' : P.three); sub(/<section class="wordmark-band"[\s\S]*?<\/section>/, '');
  sub(/<section class="hero"[\s\S]*?<\/section>/, first ? hero + middle(root) + P.top : `<section class="hero dk-h sv" aria-labelledby="hero-title"><div class="wrap"><h1 class="display" id="hero-title">What can I take off your hands?</h1><canvas id="net" aria-hidden="true" hidden></canvas><p class="sv-l"><a href="#build">Build it</a><a href="#power">Power it up</a><a href="#grow">Get it sold</a><a href="#teamvow">Teamvow</a><a href="#agent">An agent in 24 hours</a></p></div></section>`);
  for (const [k, [name, g, lede, rows]] of Object.entries(LENS)) {
    sub(new RegExp(`<button type="button" data-lens-btn="${k}" aria-pressed="(true|false)">[^<]*<`), `<button type="button" data-lens-btn="${k}" aria-pressed="${k === 'backend'}">${name}<`);
  }
  sub(/<nav class="nav" aria-label="Sections">[\s\S]*?<\/nav>/, first ? '<nav class="nav" aria-label="Sections"><a href="#now">On my desk</a><a href="#beliefs">What I believe</a><a href="#live">Live sites</a><a href="/somesh/services/">For you</a><a href="#writing">Writing</a><a href="#contact">Contact</a></nav>' : '<nav class="nav" aria-label="Sections"><a href="/somesh/">Portfolio</a><a href="#build">Build</a><a href="#power">Power up</a><a href="#grow">Sell</a><a href="#agent">Agents</a><a href="#contact">Contact</a></nav>');
  // live sites: my own products first; the client's community site moves to the short list below
  if (first) sub(/<div class="live-grid">[\s\S]*?<\/article>\s*<\/div>\s*<\/div>\s*(?=<\/section>)/, (() => {
    const c = [...h.slice(h.indexOf('<div class="live-grid">'), h.indexOf('</section>', h.indexOf('<div class="live-grid">'))).matchAll(/<article class="site-card"[\s\S]*?<\/article>/g)].map((m) => m[0]);
    const by = (k) => { const r = c.find((q) => q.includes(`<img src="/img/${k}.jpg"`)); if (!r) throw new Error('portfolio: no live card for ' + k); return r; };
    const own = by('teamvow').split('https://teamvow.embarko.app').join('https://aicoworkerr.si').split('teamvow.embarko.app').join('aicoworkerr.si').replace(/<img [^>]*>/, '<img src="/img/aicoworkerr.jpg" alt="aicoworkerr home page" loading="lazy" width="1440" height="810">')
      .replace(/<div class="site-info">[\s\S]*<\/article>/, '<div class="site-info"><div class="top"><h3>aicoworkerr</h3><span class="role">My product</span></div><p>AI coworkers that each do one job and wait for your yes. Tell me the one you need, and the first version is ready in 24 hours.</p></div></article>');
    return `<div class="live-grid">${[own, ...['shikshasync', 'teamvow', 'acunexa', 'saffroot', 'automation-galaxy'].map(by)].join('')}</div></div>`;
  })());

  sub(/\{ t: 'View as Backend Engineer'/, "{ t: 'Build it: whole products'"); sub(/\{ t: 'View as AI Engineer'/, "{ t: 'Power it up: AI in your product'"); sub(/\{ t: 'View as Product Owner'/, "{ t: 'Get it sold: SEO, launch, customers'");
  sub(/\{ t: 'Go to the build menu[^\n]*/, "{ t: 'Get an AI agent in 24 hours', g: 'Go', k: 'agent voice menu services hire', run: () => (location.href = '/somesh/services/#agent') },"); sub(/\{ t: 'Go to how I build'[^\n]*/, "{ t: 'Go to what I build', g: 'Go', k: 'build layers', run: () => (location.href = '/somesh/services/#build') },");
  sub(/\{ t: 'Go to the stack'[^\n]*/, "{ t: 'Teamvow for your team', g: 'Go', k: 'teamvow team reports demo', run: () => (location.href = '/somesh/services/#teamvow') },"); sub(/goTo\('#blog'\)/, "goTo('#writing')");
  if (!first) sub(/href="\/somesh\/llms\.txt"/, 'href="/somesh/services/llms.txt"');
  // the page of its own for search engines
  sub(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${cfg.url}${path}">`); sub(/<meta name="robots" content="[^"]*">/, '<meta name="robots" content="index, follow, max-image-preview:large">');
  sub(/<title>[^<]*/, `<title>${first ? `${esc(cfg.name)}: SDE, FDE, AI builder, product owner` : `What ${esc(cfg.name)} can build, power up and sell for you`}`);
  sub(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${first ? 'SDE, FDE, AI agent builder and product owner in one person. What Somesh Shukla is building today, what he believes and how he works.' : 'Whole AI products from database to screen, AI added to the product you have, the first customers, and your own AI agent with a first version in 24 hours.'}">`);
  sub(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${first ? 'SDE, FDE, AI builder, product owner' : 'What can I take off your hands?'}">`); sub(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="What Somesh Shukla is building today, and how he works.">');
  // the original script looks for parts that are only on the long page: there it gets an empty box instead of nothing
  sub(/const \$ = \(s, el = document\) => el\.querySelector\(s\);/, "const $ = (s, el = document) => el.querySelector(s) || (el === document && /^#[\\w-]+$/.test(s) ? document.createElement('div') : null);");
  sub(/const LENS_NAME = \{[^}]*\}/, "const LENS_NAME = { backend: 'Build it', ai: 'Power it up', product: 'Get it sold' }");
  // a script block runs only on the page that has its section
  const [open, ...blocks] = JS.split(/\n(?=\/\* [a-z ]+ \*\/\n)/), end = '})();', js = open + '\n' + blocks.map((b) => b.replace(/\n?\}\)\(\);\s*$/, (m, at) => (at > b.length - 12 && b === blocks.at(-1) ? '' : m))).filter((b) => ONLY[page].includes(/^\/\* ([a-z ]+) \*\//.exec(b)[1])).join('\n') + (first ? DESK_JS : '') + end;
  // addresses that used to be on the first page
  const moved = first ? "var mv={build:1,power:1,grow:1,agent:1,teamvow:1,work:1}[location.hash.slice(1)];if(mv)location.replace('/somesh/services/'+location.hash);" : '';
  sub(/<\/style>/, CSS + DESK_CSS + '</style>'); sub(/<main id="top">/, `<main id="top" class="${page}">`); const at = h.lastIndexOf('</body>'); return `${h.slice(0, at)}<script>${moved}${js.replace('__STEPS__', () => JSON.stringify(STEPS))}</script>${h.slice(at)}`;
}
