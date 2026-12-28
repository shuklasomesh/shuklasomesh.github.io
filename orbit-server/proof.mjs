// Which of the owner's works to show to whom. Every mail and every offer gets the one closest to what the reader needs, and only its own true story.
// All of it stands on the public portfolio. A work that does not fit is not given to the writer at all, so it cannot end up in the text.
const line = (s) => String(s ?? '').replace(/\s+/g, ' ');

export const WHO = `Somesh Shukla, software engineer in Indore, India (UTC+5:30). Works at Walkover, a software company in Indore. Early in his career: his first job as a developer was an internship from June to September 2025.`;
export const SKILLS = `Used in things that run: Java, Spring Boot, JavaScript, TypeScript, Node.js, React, Next.js, Python, FastAPI, PostgreSQL, pgvector, SQLite, Docker, AWS, Cloudflare Workers, Razorpay, WhatsApp Business API, Slack, Gmail API, OAuth, Gemini, tool-calling agents, n8n workflows. Tried, not yet in a live product: LangGraph, LangChain, Redis, Kubernetes. Whatever is not in this list or in the works he has not done.`;

/* strong: words that make it the right one. weak: words that only tip the scale. `from` is how many points it needs at least */
export const WORKS = [
  { key: 'aicoworkerr', name: 'aicoworkerr', site: 'aicoworkerr.si', from: 1, cap: 2, // "AI" stands in every second post: it must not drown a closer work
    what: 'his own product: AI coworkers that each do one job, such as finding people who ask for something, writing mails and articles, answering visitors, or looking after a job search. They prepare the work and wait for a yes before anything goes out. Runs on Cloudflare Workers. It also has a public website check at aicoworkerr.si/check with an MCP server.',
    did: ['Before a mail goes out it is written down as leaving. If the connection breaks at that moment it is never sent a second time, it is asked about.', 'The chat that answers visitors works from the notes it was given. When they do not cover a question it says so and passes the person on.', 'Every text is checked by plain rules first (invented numbers, links nobody gave, boasting) and by a second model after that.'],
    strong: /\b(ai agents?|agentic|multi-?agents?|llms?|gen(erative)? ?ai|outreach|outbound|lead gen\w*|leads?|gtm|go-to-market|cold (e?mails?|calls?)|sales automation|crm|chat ?bots?|support (bot|agent)s?|virtual assistant|discord|telegram|mcp|prompt\w*|n8n|zapier|workflow automation|ai automation|forward[- ]deployed|human[- ]in[- ]the[- ]loop|cloudflare)\b/gi, weak: /\b(ai|automat\w*|workflows?|assistants?|typescript|serverless|seo|content|marketing|founders?|startup)\b/gi },
  { key: 'shikshasync', name: 'ShikshaSync', site: 'shikshasync.in', from: 3,
    what: 'his own school platform, used every school day by a government school with 200+ students and 10+ teachers. Spring Boot, PostgreSQL, Next.js, AWS. A fingerprint attendance machine sends straight to the server, parents get WhatsApp messages, and Gemini helps pupils study, in Hindi and English.',
    did: ['When the attendance machine did not talk to his server he read the raw network traffic and found that its Wi-Fi page has no DNS field, so it could never look up the address.', 'Parents do not install another app, so everything reaches them on WhatsApp, in Hindi or English.'],
    strong: /\b(schools?|class ?rooms?|ed-?tech|e-?learning|lms|tuition|coaching (centre|center|institute)s?|tutor\w*|attendance|biometrics?|fingerprint|rfid|iot|embedded|hardware|whats ?app|hindi|hinglish|vernacular|indian languages?|gov-?tech|public sector|syllabus|education(al)?( \w+)? (operations|platforms?|sector|business|compan(y|ies)|apps?|institut\w*|cent(er|re)s?|providers?)|student (records?|data|enrol\w*|apps?|portals?|management)|parents? (updates?|communication|apps?|portals?|messages?))\b/gi, weak: /\b(students?|teachers?|parents?|education\w*|devices?|government|sensors?|bilingual|multilingual|learning)\b/gi },
  { key: 'acunexa', name: 'AcuNexa', site: 'acunexa.com', from: 2,
    what: 'a training marketplace he built as freelance work for Saffroot Technologies: institutions find trainers, are matched, book and pay. Java, Spring Boot, PostgreSQL, Docker, AWS, 671 backend tests.',
    did: ['Razorpay sends some payment events twice. Each one is stored under its own ID first, so a second arrival can never book twice.', 'Visitors, institutions and admins each get their own answer from the server, so a private field never travels to somebody who should not see it.', 'Matching works in two steps: hard rules first, then a score over ten points, so that anybody can see why somebody was suggested.', 'Every day of a trainer is free, blocked, held or booked, so two institutions cannot take the same day.'],
    strong: /\b(payments?|checkout|stripe|razorpay|paypal|billing|invoic\w*|webhooks?|marketplaces?|bookings?|reservations?|scheduling|appointments?|matching|escrow|orders?|shopify|e-?commerce|woo-?commerce|fintech|spring( boot)?|java|multi-?tenan\w*|role-based|rbac|restaurants?|hotels?|clinics?|loyalty|subscriptions?|recruit\w* platform|two-sided)\b/gi, weak: /\b(back-?end|postgres\w*|databases?|apis?|dashboards?|saas|admin|permissions?|privacy|full-?stack|docker|aws|tests?|testing)\b/gi },
  { key: 'photoalbum', name: 'Photoalbum', site: '', from: 3, open: true,
    what: 'his open source project: search over photos by meaning ("cutting the cake"), with image embeddings in PostgreSQL (pgvector), a FastAPI service and a Spring Boot backend.',
    did: ['The limits for good and bad results were fixed before he looked at any result, so a change is measured and not guessed.', 'Its AI jobs can be repeated without doing the work twice, and one that keeps failing is set aside for a person.'],
    strong: /\b(rag|retrieval|embeddings?|vector (search|database|db|store)s?|pgvector|semantic search|computer vision|images?|photos?|knowledge base|document (search|q&a|processing|ai)|ocr|evals?|recommendation\w*)\b/gi, weak: /\b(search|documents?|pdfs?|python|fastapi|model|models|ml|machine learning)\b/gi },
  { key: 'connectors', name: 'connectors between apps', site: '', from: 3,
    what: 'connectors that let one app work with another (HubSpot, Slack, Notion, Zoho), with sign-in by OAuth2 or a key, actions, lists that load by themselves, and regular looks for something new.',
    did: [],
    strong: /\b(integrations?|connectors?|hubspot|salesforce|zoho|notion|airtable|slack|google sheets?|oauth2?|third[- ]party apis?|api integration|sync(ing|hroni[sz]ation)?|erp|quickbooks)\b/gi, weak: /\b(apis?|webhooks?|crm|n8n|zapier|make\.com)\b/gi },
  { key: 'agents', name: 'Python agents', site: '', from: 3,
    what: 'agents in Python that collect data from websites and work through a Gmail inbox by themselves.',
    did: [],
    strong: /\b(scrap(e|er|ers|ing)|crawl\w*|data (extraction|collection|entry)|gmail|inbox|email (automation|parsing|processing)|beautifulsoup|selenium|playwright|puppeteer)\b/gi, weak: /\b(python|scripts?|spreadsheets?|excel|csv|bots?)\b/gi },
  { key: 'dharmsetu', name: 'DharmSetu', site: 'dharmsetu.org.in', from: 3,
    what: 'a freelance backend on Spring Boot and Supabase PostgreSQL, delivered on the agreed day, with 25% lower query latency after his work.',
    did: ['He measured the slow queries first (EXPLAIN), then set indexes on the ones used most, then rewrote joins.'],
    strong: /\b(slow (quer(y|ies)|database|website|site|page|app)s?|latency|performance (tuning|optimi[sz]ation|issues?)|optimi[sz]e (quer|database|sql)\w*|indexing|query optimi[sz]ation|supabase|database (tuning|design|migration))\b/gi, weak: /\b(performance|speed|sql|postgres\w*|mysql|queries|deadline|migration)\b/gi },
  { key: 'saffroot', name: 'saffroot.com', site: 'saffroot.com', from: 3,
    what: 'the redesign of a company website as freelance work, in Next.js, 9 merged pull requests.',
    did: [],
    strong: /\b(website (design|redesign|development|build)|redesign|landing pages?|corporate (web)?site|company website|portfolio (web)?site|ui\/?ux|web design\w*|front-?end|wordpress|webflow|figma|tailwind)\b/gi, weak: /\b(next\.?js|react|css|responsive|website|design|seo|pages?)\b/gi },
  { key: 'teamvow', name: 'Teamvow', site: 'teamvow.embarko.app', from: 5,
    what: 'five tool-calling agents that turn short spoken updates into a team\'s daily report. Node.js, SQLite, Slack, live demo.',
    did: ['An agent can write a sentence that sounds right and is not. So one agent does nothing but check each line against real commits, tasks and meetings.'],
    strong: /\b(stand-?ups?|daily (reports?|updates?)|time ?sheets?|project management|task management|employee (tracking|monitoring)|team productivity|agents? (that )?(check|verify|evaluat\w*)|hallucinat\w*|fact-?check\w*|orchestrat\w*)\b/gi, weak: /\b(multi-?agents?|slack|jira|github|reports?|meetings?)\b/gi },
];
const hits = (re, t) => new Set((t.match(re) || []).map((x) => x.toLowerCase().replace(/s$/, ''))).size;
export const points = (w, t) => Math.min(w.cap || 9, hits(w.strong, t)) * 3 + Math.min(3, hits(w.weak, t));

/* The closest work first. A second one only if it fits by itself. Never empty: his own product, or the marketplace for work without any AI in it. */
export function pick(raw, { prefer = '' } = {}) {
  const t = line(raw).slice(0, 6000); const xs = WORKS.map((w, n) => ({ w, n, p: points(w, t) + (w.key === prefer ? 2 : 0) })).filter((x) => x.p >= x.w.from).sort((a, b) => b.p - a.p || !!a.w.cap - !!b.w.cap || a.n - b.n); // even: the special one before the general one
  if (!xs.length) return [WORKS.find((w) => w.key === (prefer || 'aicoworkerr'))]; const [a, b] = xs; return b && b.p >= 4 && b.p >= a.p * 0.6 ? [a.w, b.w] : [a.w];
}
export const tell = (w, { site = true } = {}) => ({ name: site ? w.name : w.name.replace(/^saffroot\.com$/, 'the Saffroot website'), ...(site && w.site ? { address: w.site } : {}), what: site ? w.what : w.what.replace(/ It also has a public website check at [^.]*\.si\/check with an MCP server\./, ''), what_happened: w.did });
export const asText = (ws) => ws.map((w) => `${w.name}${w.site ? ` (${w.site})` : w.open ? ' (open source)' : ''}: ${w.what} ${w.did.join(' ')}`).join('\n');

/* a work that was not chosen has no business in the text, unless the reader's own words speak of it */
const TOLD = { shikshasync: /shikshasync|\b(government|govt|my|a) school\b|\bfingerprint\b/i, acunexa: /acunexa/i, teamvow: /teamvow/i, photoalbum: /photoalbum/i, dharmsetu: /dharmsetu/i, saffroot: /saffroot\.com/i };
export function strangers(text, chosen, theirs = '') { const ok = new Set(chosen.map((w) => w.key)); return Object.entries(TOLD).filter(([k, re]) => !ok.has(k) && re.test(text) && !re.test(theirs)).map(([k]) => WORKS.find((w) => w.key === k).name); }

/* eight words in a row that already stood in another mail: the sign of a form letter */
const run = (t) => { const w = line(t).toLowerCase().replace(/[^\p{L}\d ]/gu, '').split(' ').filter(Boolean); return w.slice(0, -7).map((_, i) => w.slice(i, i + 8).join(' ')); };
export function repeated(text, earlier) { const had = new Set(earlier.flatMap(run)); return run(text).find((x) => had.has(x)) || ''; }

/* The same works in his own words, for offers. These sentences are put in by code and never by a model: what is said about his past is true by construction. */
const MINE = {
  aicoworkerr: ['I built aicoworkerr{at}, AI coworkers that each do one job and wait for a yes before anything goes out.', ['Before a mail leaves it is written down as leaving, so a broken connection never sends it twice.', 'Its chat answers visitors from the notes it was given, and when they do not cover a question it says so and passes the person on.', 'Every text is checked by plain rules first, for invented numbers or links nobody gave, and by a second model after that.']],
  shikshasync: ['I built ShikshaSync{at}, a school platform that a government school with 200+ students uses every school day.', ['When the attendance machine did not talk to my server, I read the raw network traffic and found that it had no way to look up an address.', 'Parents do not install another app, so everything reaches them on WhatsApp, in Hindi or English.']],
  acunexa: ['I built AcuNexa{at}, a live marketplace where institutions find trainers, book them and pay, with 671 backend tests.', ['The payment service sends some events twice, so each one is stored under its own ID first and a second arrival can never book twice.', 'Visitors, institutions and admins each get their own answer from the server, so a private field never travels to somebody who should not see it.', 'Matching runs in two steps, hard rules first and then a score over ten points, so anybody can see why somebody was suggested.', 'Every day of a trainer is free, blocked, held or booked, so two institutions cannot take the same day.']],
  photoalbum: ['I built Photoalbum, an open source search over photos by meaning, with embeddings in PostgreSQL.', ['I fixed the limits for good and bad results before I looked at any result, so a change is measured and not guessed.', 'Its AI jobs can be repeated without doing the work twice, and one that keeps failing is set aside for a person.']],
  connectors: ['I have built connectors between apps such as HubSpot, Slack, Notion and Zoho, with sign-in by OAuth2 or a key and regular looks for something new.', []],
  agents: ['I have built Python agents that collect data from websites and work through a Gmail inbox by themselves.', []],
  dharmsetu: ['I built the backend of DharmSetu{at} for a client and delivered it on the agreed day.', ['I measured the slow queries first, then set indexes on the ones used most, then rewrote joins. Query latency went down by 25%.']],
  saffroot: ['I redesigned the company website of Saffroot{at} in Next.js, in 9 merged pull requests.', []],
  teamvow: ['I built Teamvow{at}, five agents that turn short spoken updates into the daily report of a team.', ['One of them does nothing but check each line against real commits, tasks and meetings, because a sentence can sound right and be wrong.']],
};
export const stories = (w) => MINE[w.key][1];
export const inMyWords = (w, n = 0, { site = true } = {}) => [MINE[w.key][0].replace('{at}', site && w.site ? ` (${w.site})` : ''), stories(w)[n] || stories(w)[0] || ''].filter(Boolean).join(' ');
