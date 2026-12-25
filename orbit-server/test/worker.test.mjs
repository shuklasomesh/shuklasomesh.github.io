// Runs the Cloudflare Worker (worker.mjs) under Node: a D1 stand-in on node:sqlite, Workflows run in-process,
// and fake Claude / Gemini / Telegram / web servers. Start with: node --import ./test/shim/register.mjs --test test/worker.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './shim/d1.mjs';
import crypto from 'node:crypto';

const here = path.dirname(fileURLToPath(import.meta.url));
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const readAll = (req) => new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
const send = (res, obj, status = 200, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };
const seen = { claude: [], uploads: 0, telegram: [], pushes: [], github: [] };
let githubHas = false;
const google = { tokens: [], drafts: [], sent: [], revoked: 0, scope: '', reply: false };

function claude(b) {
  const sys = String(b.system); const user = JSON.stringify(b.messages[0].content);
  if (sys.includes('filing agent')) return /hiring/i.test(user)
    ? { kind: 'lead', title: 'Backend engineer at Acme', summary: 'Acme is hiring.', next_action: 'Message the founder', actions: ['Tailor', 'DM'], priority: 1, due_in_days: 0, tags: ['job'], why: 'hiring' }
    : { kind: 'learn', title: '4 Antigravity extensions', summary: 'Prettier, GitLens, Error Lens, Thunder Client.', next_action: 'Install them', actions: ['Install'], priority: 3, due_in_days: 2, tags: ['extensions'], why: 'tools reel' };
  if (sys.includes('search keywords')) return { terms: ['antigravity', 'extension'] };
  if (sys.includes('answer questions about')) { const ids = [...user.matchAll(/\\"id\\":\\"([\w-]+)\\"/g)].map((m) => m[1]); return { found: true, answer: 'Yes, the Antigravity extensions reel.', item_ids: ids.slice(0, 1) }; }
  if (sys.includes('career coach')) return { role: 'Backend Engineer', company: 'Acme', location: 'Remote', work_mode: 'remote', seniority: 'mid', must_have: ['Java'], nice_to_have: [], fit_score: 77, verdict: 'apply', verdict_reason: 'Java matches.', matched: [{ requirement: 'Java', evidence: 'Saffroot' }], gaps: [], what_to_submit: ['Resume'], resume_changes: [], cover_note: 'Hi', outreach_message: 'Hi', questions_to_expect: [], red_flags: [], jd_was_complete: true };
  if (sys.includes('executive assistant')) return { goal: 'Profiles live on the right platforms', note: '', steps: [
    { type: 'open_link', title: 'Sign up on GoodPlatform', detail: 'Use your email', url: 'https://good.example/signup', text: '', to: '', subject: '', body: '', in_days: -1 },
    { type: 'open_link', title: 'DeadPlatform', detail: '', url: 'https://dead.example/x', text: '', to: '', subject: '', body: '', in_days: -1 },
    { type: 'copy_text', title: 'Profile bio', detail: '', url: '', text: 'Backend developer, 671 tests.', to: '', subject: '', body: '', in_days: -1 },
    { type: 'email_draft', title: 'Email the founder', detail: '', url: '', text: '', to: 'founder@acme.example', subject: 'Backend role', body: 'Hi,...', in_days: -1 },
  ] };
  if (sys.includes('tailor a developer')) return { headline: 'Backend Engineer', summary: 'Backend developer, 671 tests.', skills: [{ label: 'Backend', items: 'Java' }], experience: [{ id: 'e1', bullets: ['Wrote 671 backend tests'] }], project_order: ['p1'], projects: [], notes: ['ok'] };
  if (sys.includes('interview coach')) return { company: ['Acme builds order tools for shops'], questions: [{ q: 'Tell me about payments work', answer: 'At Saffroot I built...' }], ask_them: ['What does success look like in 90 days?'], watch_out: ['Python depth: point to FastAPI work'], day_before: ['Re-read the job post'] };
  if (sys.includes('Read the whole thread first')) return { reply: user.includes('Use a queue') ? 'Building on the queue idea: add an idempotency key per order...' : 'Generic reply', angle: 'Adds the missing idempotency step' };
  if (sys.includes('They saved something')) return { title: 'Build: graph playlist app', output: 'Build a web app that lists graph database lessons. Stack: Next.js + Postgres. Screens: list, lesson, progress.', steps: ['Create the repo', 'Add the lesson list', 'Ship to Vercel'] };
  if (sys.includes('blunt, practical product partner')) return { verdict: 'test first', verdict_reason: 'Schools already use WhatsApp; prove parents reply first.', problem: 'Parents forget school fees.', who: 'Small private schools in India', mvp: ['Fee list upload', 'WhatsApp reminders', 'Paid / unpaid view'], first_steps: ['Call 3 schools today', 'Mock the reminder message'], build_prompt: 'Build a WhatsApp fee reminder bot...', pitch: 'Fee reminders on WhatsApp, so schools stop chasing parents.', search_phrases: ['school fee reminder', 'parents forget fees'] };
  if (sys.includes('Read this website')) return { name: 'Acme Automations', offering: 'Automates WhatsApp orders into spreadsheets for small shops', audience: 'Small shop owners', categories: ['Automation', 'Data & spreadsheets', 'Not a category'], phrases: ['orders on WhatsApp', 'copying orders into a spreadsheet'], subreddits: ['r/smallbusiness', 'ecommerce'] };
  if (sys.includes('look for business problems')) { const posts = JSON.parse(user.replace(/^"|"$/g, '').replace(/\\"/g, '"')); return { results: posts.map((p) => ({ index: p.index, relevant: true, pain: 'Pain: ' + p.title, who: 'someone', severity: 2, how_i_would_solve: 'automate it', blog_title: 'How to ' + p.title, blog_outline: ['a'], helpful_reply: 'Try this', tags: ['x'] })) }; }
  if (sys.includes('find people who have the problem it solves')) { const posts = JSON.parse(user.replace(/^"|"$/g, '').replace(/\\"/g, '"')); return { results: posts.map((p) => ({ index: p.index, relevant: !/agency/i.test(p.text), pain: 'OTP or WhatsApp delivery is failing for ' + (p.author || 'them'), why: 'It retries OTPs over a second route.', fit: 3, first_name: String(p.author || '').split(' ')[0] })) }; }
  if (sys.includes('You write one outreach message')) {
    if (sys.includes('FIRST message')) return { subject: 'otp delivery drops', message: 'Saw your note about OTPs failing at night. One thing that helped: check the DLT template ids for the night route, they often differ. How many OTPs a day are you sending?' };
    if (sys.includes('They replied')) return { subject: '', message: 'At 50k a day, a second route matters more than price. Acme Automations retries an OTP over another route when the first fails, which fits your night drops.' };
    return { subject: '', message: 'One more idea: log delivery receipts per hour, the drop usually shows up at the same time.' };
  }
  if (sys.includes('polite follow-up')) return { subject: 'Following up on the Backend Engineer role', body: 'Hi, checking in on my application for the Backend Engineer role. Happy to share more.' };
  if (sys.includes('practical blog post')) return { title: 'How to stop double charges from webhook retries', description: 'A practical guide to idempotent payment webhooks.', slug: 'Stop Double Charges!', series: 'backend', tags: ['webhooks', 'payments'], body: '## The problem\n\n' + 'Payment providers retry webhooks. '.repeat(30) + '\n\n## FAQ\n\n### Why do retries happen?\n\nNetworks fail.' };
  return { error: 'unknown' };
}

/* what Google search "returns" for Outreach: two real people, one agency, and one address Google never returned */
const OUT_POSTS = [
  { url: 'https://www.linkedin.com/posts/riya-otp-123', where: 'LinkedIn', author_name: 'Riya Sharma', author_handle: '', author_url: 'https://www.linkedin.com/in/riya', text: 'Our OTP SMS keep failing at night and users cannot log in. Mail me at riya@shop.example if you have ideas.', email: '' },
  { url: 'https://x.com/devmehul/status/1888', where: 'X', author_name: 'Mehul', author_handle: '@devmehul', author_url: 'https://x.com/devmehul', text: 'Is there a WhatsApp API that is not a pain to set up?', email: '' },
  { url: 'https://www.agencyx.example/blog/otp', where: 'Web', author_name: 'Agency X', author_handle: '', author_url: '', text: 'We are an agency offering bulk SMS. Contact us.', email: 'sales@agencyx.example' },
  { url: 'https://made-up.example/thread/1', where: 'Web', author_name: 'Nobody', author_handle: '', author_url: '', text: 'OTP problems', email: '' },
];
const OUT_REDIRECT = { li: OUT_POSTS[0].url, x: OUT_POSTS[1].url, v: OUT_POSTS[2].url };
let fake, fakeBase, worker, EnrichFlow, env, dir, db, flows = [];
const realFetch = globalThis.fetch;

before(async () => {
  fake = http.createServer(async (req, res) => {
    const body = await readAll(req);
    if (req.url.startsWith('/v1/messages')) { const b = JSON.parse(body); seen.claude.push(b); return send(res, { id: 'm', type: 'message', role: 'assistant', model: b.model, stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(claude(b)) }] }); }
    if (req.url.startsWith('/upload/v1beta/files')) { res.writeHead(200, { 'x-goog-upload-url': fakeBase + '/upload-session' }); return res.end('{}'); }
    if (req.url.startsWith('/upload-session')) { seen.uploads++; assert.equal(body.toString(), 'reel-video-bytes'); return send(res, { file: { name: 'files/1', uri: 'https://g/files/1', mimeType: 'video/mp4', state: 'PROCESSING' } }); }
    if (req.url.startsWith('/v1beta/files/1')) return send(res, { name: 'files/1', uri: 'https://g/files/1', mimeType: 'video/mp4', state: 'ACTIVE' });
    if (req.url.startsWith('/v1beta/models?')) return send(res, { models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] });
    if (req.url.includes(':generateContent')) {
      const b = JSON.parse(body);
      if (b.tools && String(b.contents[0].parts[0].text).includes('individual people who describe this problem')) {
        const R = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/';
        return send(res, { candidates: [{ content: { parts: [{ text: 'Here you go:\n' + JSON.stringify(OUT_POSTS) }] }, groundingMetadata: { groundingChunks: [{ web: { uri: R + 'li' } }, { web: { uri: R + 'x' } }, { web: { uri: R + 'v' } }] } }] });
      }
      if (b.tools) return send(res, { candidates: [{ content: { parts: [{ text: '[]' }] } }] }); const part = b.contents[0].parts[0];
      assert.ok(part.file_data?.file_uri === 'https://g/files/1' || part.inline_data, 'video sent as an uploaded file');
      return send(res, { candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript: 'four extensions', on_screen_text: 'Prettier GitLens Error Lens Thunder Client', summary: 's', key_points: ['Prettier', 'GitLens', 'Error Lens', 'Thunder Client'], language: 'en' }) }] } }] });
    }
    if (req.url.startsWith('/botTOKEN/')) { seen.telegram.push({ method: req.url.split('/').pop(), body: body.length ? JSON.parse(body) : {} }); return send(res, { ok: true, result: { message_id: 1 } }); }
    send(res, { error: 'nf' }, 404);
  });
  fakeBase = await listen(fake);

  // the "internet" for link reading
  globalThis.fetch = async (input, init) => {
    const u = String(input instanceof Request ? input.url : input);
    const html = (s) => new Response(s, { headers: { 'content-type': 'text/html' } });
    if (u.includes('instagram.com/reel/TOOLS9/embed')) return html('<script>{"video_url\\":\\"https:\\\\\\/\\\\\\/cdn.example\\\\\\/v.mp4\\"}</script>');
    if (u.includes('instagram.com/reel/TOOLS9')) return html('<meta property="og:description" content="9 likes, 1 comments - tools.dev on May 1, 2026: &quot;4 extensions&quot;.">');
    if (u.startsWith('https://cdn.example/v.mp4')) return new Response('reel-video-bytes', { headers: { 'content-type': 'video/mp4' } });
    if (u.startsWith('https://good.example/')) return html('<title>ok</title>');
    if (u.startsWith('https://dead.example/')) return new Response('gone', { status: 404 });
    if (u === 'https://hn.algolia.com/api/v1/items/4242') return new Response(JSON.stringify({ title: 'Ask HN: orders get booked twice', text: 'Our webhook retries double-book orders', children: [{ text: 'Use a queue', children: [] }] }), { headers: { 'content-type': 'application/json' } });
    if (u === 'https://acme-auto.example/') return html('<title>Acme Automations</title><main>We turn WhatsApp orders into a spreadsheet automatically.</main>');
    if (u.startsWith('https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts')) return new Response(JSON.stringify({ posts: [{ uri: 'at://did:plc:x/app.bsky.feed.post/3kabc', author: { handle: 'shop.bsky.social' }, record: { text: 'I copy every WhatsApp order into a spreadsheet by hand. Is there a tool?' }, likeCount: 3, replyCount: 2, indexedAt: new Date().toISOString() }] }), { headers: { 'content-type': 'application/json' } });
    if (u.startsWith('https://api.github.com/search/issues')) return new Response(JSON.stringify({ items: [{ html_url: 'https://github.com/acme/shop/issues/7', title: 'Import orders from WhatsApp', body: 'We need this', comments: 4, created_at: new Date().toISOString(), repository_url: 'https://api.github.com/repos/acme/shop' }] }), { headers: { 'content-type': 'application/json' } });
    if (/^https:\/\/(community\.n8n\.io|community\.make\.com|forum\.bubble\.io)\/c\/.*\.rss$/.test(u)) return new Response(u.includes('/c/jobs/13') ? `<rss><channel><title>Jobs</title><item><title>About the Jobs category</title><link>https://community.n8n.io/t/about/1</link><pubDate>${new Date().toUTCString()}</pubDate><discourse:topicPinned>Yes</discourse:topicPinned><description><![CDATA[<p>Rules</p>]]></description></item><item><title>Looking for someone to build an invoice agent</title><link>https://community.n8n.io/t/invoice-agent/900</link><pubDate>${new Date().toUTCString()}</pubDate><description><![CDATA[<p>We are a clinic. Budget $800. Need invoices read &amp; filed.</p><p><small>3 posts - 2 participants</small></p>]]></description></item><item><title>[For Hire] n8n expert available</title><link>https://community.n8n.io/t/for-hire/901</link><pubDate>${new Date().toUTCString()}</pubDate><description><![CDATA[<p>I can help</p>]]></description></item></channel></rss>` : '<rss></rss>', { headers: { 'content-type': 'application/rss+xml' } });
    if (u.startsWith('https://www.freelancer.com/api/')) return new Response(JSON.stringify({ result: { projects: [{ title: 'WhatsApp AI agent for a clinic', seo_url: 'ai/whatsapp-agent', type: 'fixed', budget: { minimum: 250, maximum: 750 }, currency: { code: 'USD' }, description: 'Book appointments', time_submitted: Date.now() / 1000 | 0, bid_stats: { bid_count: 4 } }, { title: 'Voice actor wanted', seo_url: 'voice/actor', description: 'Narrate', time_submitted: Date.now() / 1000 | 0 }] } }));
    if (u.startsWith('https://lobste.rs/t/ask.json')) return new Response(JSON.stringify([{ title: 'Ask: how do you track client invoices?', comments_url: 'https://lobste.rs/s/abc/ask', description_plain: 'Spreadsheets are failing me', score: 5, comment_count: 9, created_at: new Date().toISOString() }]), { headers: { 'content-type': 'application/json' } });
    if (u === 'https://example.com/') return html('<title>Example Domain</title><main>Example</main>');
    if (u.startsWith('https://www.youtube.com/oembed')) return new Response(JSON.stringify({ title: 'Me at the zoo', author_name: 'jawed' }), { headers: { 'content-type': 'application/json' } });
    if (u.startsWith('https://hn.algolia.com/')) return new Response(JSON.stringify({ hits: [{}, {}] }), { headers: { 'content-type': 'application/json' } });
    if (u.startsWith('https://dev.to/api/')) return new Response(JSON.stringify([{}, {}, {}]), { headers: { 'content-type': 'application/json' } });
    if (u.startsWith('https://api.stackexchange.com/')) return new Response(JSON.stringify({ error_name: 'throttle_violation' }), { status: 400 });
    if (u.startsWith('https://www.reddit.com/')) return new Response('blocked', { status: 403 });
    if (u.startsWith('https://fcm.googleapis.com/')) { seen.pushes.push({ url: u, headers: init.headers, body: Buffer.from(init.body) }); return new Response('', { status: u.endsWith('/gone') ? 410 : 201 }); }
    if (u === 'https://oauth2.googleapis.com/token') {
      const p = new URLSearchParams(String(init.body)); google.tokens.push(Object.fromEntries(p));
      if (p.get('grant_type') === 'authorization_code' && p.get('code') !== 'good-code') return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      const idt = 'x.' + Buffer.from(JSON.stringify({ email: 'owner@gmail.example' })).toString('base64url') + '.y';
      return new Response(JSON.stringify({ access_token: 'at-' + google.tokens.length, refresh_token: 'rt-1', expires_in: 3600, id_token: idt, scope: google.scope || ['gmail.readonly', 'gmail.compose', 'gmail.send'].map((x) => 'https://www.googleapis.com/auth/' + x).join(' ') }), { status: 200 });
    }
    if (u.startsWith('https://vertexaisearch.cloud.google.com/grounding-api-redirect/')) return new Response(null, { status: 302, headers: { location: OUT_REDIRECT[u.split('/').pop()] } });
    if (u === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send') { google.sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: 's' + google.sent.length, threadId: 'th-out' })); }
    if (/^https:\/\/gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\/s\d+\?format=metadata/.test(u)) return new Response(JSON.stringify({ payload: { headers: [{ name: 'Message-ID', value: '<s1@mail.gmail.com>' }] } }));
    if (u.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/threads/th-out')) {
      const mine = { id: 's1', internalDate: String(Date.parse('2026-12-20T10:00:00Z')), snippet: 'hi', payload: { headers: [{ name: 'From', value: 'Owner <owner@gmail.example>' }] } };
      const theirs = { id: 'r1', internalDate: String(Date.parse('2026-12-20T12:00:00Z')), snippet: 'Thanks! We send about 50k OTPs a day, how would you fix it?', payload: { headers: [{ name: 'From', value: 'Riya <riya@shop.example>' }, { name: 'Message-ID', value: '<r1@shop.example>' }] } };
      return new Response(JSON.stringify({ messages: google.reply ? [mine, theirs] : [mine] }));
    }
    if (u.startsWith('https://oauth2.googleapis.com/revoke')) { google.revoked++; return new Response('{}'); }
    if (u.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/messages?')) {
      assert.match(init.headers.authorization, /^Bearer at-/);
      return new Response(JSON.stringify({ messages: [{ id: 'm1', threadId: 'th-g1' }] }));
    }
    if (u === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/m1?format=full') {
      const body = Buffer.from('Hi, can you start Monday? We loved your payments work.').toString('base64url');
      return new Response(JSON.stringify({ id: 'm1', threadId: 'th-g1', payload: { mimeType: 'multipart/alternative', headers: [{ name: 'Subject', value: 'Offer: Backend Engineer' }, { name: 'From', value: 'Asha <asha@acme.example>' }, { name: 'Date', value: 'Mon, 7 Dec 2026 10:00:00 +0530' }], parts: [{ mimeType: 'text/plain', body: { data: body } }, { mimeType: 'text/html', body: { data: '' } }] } }));
    }
    if (u === 'https://gmail.googleapis.com/gmail/v1/users/me/drafts') { google.drafts.push(JSON.parse(init.body)); return new Response(JSON.stringify({ id: 'r-1' })); }
    if (u.startsWith('https://api.github.com/')) {
      const method = init?.method || 'GET'; seen.github.push({ url: u, method, auth: init.headers.authorization, body: init.body ? JSON.parse(init.body) : null });
      if (method === 'GET') return githubHas ? new Response(JSON.stringify({ sha: 'old-sha' }), { status: 200 }) : new Response('{}', { status: 404 });
      return new Response(JSON.stringify({ commit: { sha: 'c0ffee' } }), { status: 201 });
    }
    // company career boards for daily jobs (Greenhouse, Lever, Ashby): made-up companies
    const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json' } });
    const today = new Date().toISOString();
    if (u === 'https://boards-api.greenhouse.io/v1/boards/acmepay/jobs') return J({ jobs: [
      { id: 101, title: 'Backend Engineer', company_name: 'Acme Pay', location: { name: 'Bengaluru, India' }, absolute_url: 'https://job-boards.greenhouse.io/acmepay/jobs/101', first_published: today },
      { id: 102, title: 'Sales Manager', company_name: 'Acme Pay', location: { name: 'Mumbai, India' }, absolute_url: 'https://job-boards.greenhouse.io/acmepay/jobs/102', first_published: today },
      { id: 103, title: 'Principal Engineer', company_name: 'Acme Pay', location: { name: 'Bengaluru, India' }, absolute_url: 'https://job-boards.greenhouse.io/acmepay/jobs/103', first_published: today },
      { id: 104, title: 'Backend Engineer', company_name: 'Acme Pay', location: { name: 'Berlin, Germany' }, absolute_url: 'https://job-boards.greenhouse.io/acmepay/jobs/104', first_published: today },
      { id: 105, title: 'Backend Engineer (old)', company_name: 'Acme Pay', location: { name: 'Pune, India' }, absolute_url: 'https://x/105', first_published: '2025-01-01T00:00:00Z' }] });
    if (u === 'https://boards-api.greenhouse.io/v1/boards/acmepay/jobs/101') return J({ id: 101, content: '&lt;h3&gt;Requirements&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;1+ years of experience in Java and Spring Boot&lt;/li&gt;&lt;li&gt;Postgres and Redis&lt;/li&gt;&lt;li&gt;Kafka&lt;/li&gt;&lt;/ul&gt;&lt;h3&gt;Nice to have&lt;/h3&gt;&lt;p&gt;Payments, Terraform&lt;/p&gt;' });
    if (u.startsWith('https://boards-api.greenhouse.io/v1/boards/acmepay/jobs/')) return J({ content: '&lt;p&gt;Requirements&lt;/p&gt;&lt;p&gt;Selling&lt;/p&gt;' });
    if (u === 'https://api.lever.co/v0/postings/zing?mode=json') return J([
      { id: 'z1', text: 'Software Engineer, Payments', categories: { location: 'Remote' }, workplaceType: 'remote', hostedUrl: 'https://jobs.lever.co/zing/z1', applyUrl: 'https://jobs.lever.co/zing/z1/apply', createdAt: Date.now(),
        descriptionPlain: 'Zing builds payment tools.', lists: [{ text: 'What you need', content: '<li>React and TypeScript</li><li>Node.js or Java</li><li>Authorized to work in the United States</li>' }] }]);
    if (u === 'https://api.ashbyhq.com/posting-api/job-board/newco') return J({ jobs: [{ id: 'n1', title: 'Full Stack Developer', location: 'Indore', isRemote: false, workplaceType: 'OnSite', jobUrl: 'https://jobs.ashbyhq.com/newco/n1', applyUrl: 'https://jobs.ashbyhq.com/newco/n1/application', publishedAt: today, descriptionPlain: 'Requirements\nReact, Next.js and PostgreSQL\nJava' }] });
    if (u.startsWith('https://api.ashbyhq.com/posting-api/job-board/')) return J({ error: 'not found' }, 404);
    if (u === 'https://api.razorpay.com/v1/orders' && init?.method === 'POST') {
      rzp.calls.push({ auth: (init.headers || {}).authorization, body: JSON.parse(init.body) });
      return J({ id: 'order_T' + rzp.calls.length, entity: 'order', amount: JSON.parse(init.body).amount, currency: 'INR', status: 'created' });
    }
    const rp = /^https:\/\/api\.razorpay\.com\/v1\/orders\/([\w]+)\/payments$/.exec(u);
    if (rp) return J({ entity: 'collection', count: 1, items: rzp.paid[rp[1]] ? [{ id: 'pay_' + rp[1], status: 'captured', amount: 10000 }] : [] });
    if (u.includes('linkedin.com/posts/')) return html('<p class="attributed-text-segment-list__content">We are hiring a backend engineer, Java and Postgres, remote.</p>');
    return realFetch(input, init);
  };

  ({ default: worker, EnrichFlow } = await import('../worker.mjs'));
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-worker-'));
  db = fakeD1(path.join(dir, 'd1.sqlite'), path.join(here, '..', 'migrations'));
  env = {
    DB: db, ORBIT_SECRET: 'test-secret-0123456789abcdef', ORBIT_OWNER_EMAIL: 'owner@example.com', ORBIT_ORIGINS: 'https://aicoworkerr.si',
    ORBIT_JOB_BOARDS: 'gh:acmepay:Acme Pay,lv:zing:Zing',
    ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: fakeBase, GEMINI_API_KEY: 'k', GEMINI_BASE_URL: fakeBase,
    TELEGRAM_BOT_TOKEN: 'TOKEN', TELEGRAM_OWNER_ID: '777', TELEGRAM_BASE_URL: fakeBase,
    ENRICH: { create: async ({ params }) => { const flow = new EnrichFlow({}, env); const step = { do: (name, a, b) => (typeof a === 'function' ? a : b)() }; flows.push(flow.run({ payload: params }, step)); return { id: 'wf' }; } },
  };
});
after(() => { globalThis.fetch = realFetch; db.close(); fake.closeAllConnections(); fake.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const rzp = { calls: [], paid: {} };
const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
let token;
async function call(method, p, body, t = token, headers = {}) {
  const req = new Request('https://orbit.test' + p, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}), 'cf-connecting-ip': '1.2.3.4', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const r = await worker.fetch(req, env, ctx);
  const text = await r.text(); let b = null; try { b = text ? JSON.parse(text) : null; } catch { b = text; }
  return { status: r.status, body: b, headers: r.headers };
}
const settle = async () => { while (flows.length || waits.length) { const f = flows.splice(0); const w = waits.splice(0); await Promise.all([...f, ...w]); } };

test('only the owner email can sign up and sign in', async () => {
  assert.equal((await call('GET', '/api/health', undefined, null)).body.signup, true);
  assert.equal((await call('POST', '/api/signup', { email: 'someone@else.com', password: 'long enough pw' }, null)).status, 403);
  const r = await call('POST', '/api/signup', { email: 'Owner@Example.com', password: 'correct horse battery' }, null);
  assert.equal(r.status, 201); token = r.body.token;
  assert.equal((await call('GET', '/api/health', undefined, null)).body.signup, false);
  assert.equal((await call('POST', '/api/signup', { email: 'owner@example.com', password: 'another password' }, null)).status, 409);
  assert.equal((await call('POST', '/api/login', { email: 'owner@example.com', password: 'wrong password!' }, null)).status, 401);
  assert.equal((await call('POST', '/api/login', { email: 'someone@else.com', password: 'correct horse battery' }, null)).status, 401);
  assert.equal((await call('POST', '/api/login', { email: 'owner@example.com', password: 'correct horse battery' }, null)).status, 200);
  const h = (await db.prepare('SELECT pass_hash FROM users').first()).pass_hash;
  assert.match(h, /^hmac\$/); assert.ok(!h.includes('correct horse'));
  assert.equal((await call('GET', '/api/items', undefined, 'bad.token')).status, 401);
});

test('a reel: read, uploaded to Gemini, filed by Haiku, searchable, in a Workflow', async () => {
  const r = await call('PUT', '/api/items/reel-00001', { url: 'https://www.instagram.com/reel/TOOLS9/', text: 'https://www.instagram.com/reel/TOOLS9/', title: 'Instagram reel', kind: 'learn', by: 'rules', created_at: new Date().toISOString() });
  assert.equal(r.status, 200);
  await settle();
  const it = (await call('GET', '/api/items/reel-00001')).body;
  assert.equal(it.enrich.status, 'done', JSON.stringify(it.enrich.errors));
  assert.equal(it.enrich.caption, '4 extensions'); assert.equal(it.enrich.author, 'tools.dev');
  assert.deepEqual(it.enrich.key_points, ['Prettier', 'GitLens', 'Error Lens', 'Thunder Client']);
  assert.equal(seen.uploads, 1, 'video went through the Files API');
  assert.equal(it.enrich.ai.title, '4 Antigravity extensions');
  assert.equal(seen.claude.find((b) => String(b.system).includes('filing agent')).model, 'claude-haiku-5-5');
  assert.equal((await call('GET', '/api/search?q=thunder')).body[0].id, 'reel-00001');
  const ask = await call('POST', '/api/ask', { question: 'antigravity extensions?' });
  assert.equal(ask.status, 200); assert.equal(ask.body.items[0].id, 'reel-00001');
});

test('a hiring post gets reviewed by Opus against the resume, and a tailored resume can be made', async () => {
  const master = { name: 'S S', headline: 'Dev', contact: ['Indore'], summary: 'Dev with 671 tests.', skills: [{ label: 'Backend', items: 'Java, Spring Boot' }], experience: [{ id: 'e1', role: 'Engineer', org: 'Saffroot', when: '2026', bullets: ['Wrote 671 backend tests'] }], projects: [{ id: 'p1', name: 'Teamvow', text: 'agents' }], education: [], certs: '' };
  assert.equal((await call('PUT', '/api/resume', { resume: master })).status, 200);
  await call('PUT', '/api/items/job-000001', { url: 'https://www.linkedin.com/posts/acme_hiring-1', text: 'x', title: 'post', kind: 'read', by: 'rules', created_at: new Date().toISOString() });
  await settle();
  const it = (await call('GET', '/api/items/job-000001')).body;
  assert.equal(it.review?.verdict, 'apply', JSON.stringify(it.enrich));
  const rv = seen.claude.find((b) => String(b.system).includes('career coach'));
  assert.equal(rv.model, 'claude-opus-5-5'); assert.equal(rv.fallbacks, 'default');
  const v = await call('POST', '/api/resume/versions', { item_id: 'job-000001' });
  assert.equal(v.status, 200, JSON.stringify(v.body)); assert.equal(v.body.label, 'Backend Engineer · Acme');
  assert.equal(v.body.data.experience[0].role, 'Engineer');
});

test('Telegram webhook: only with the secret, and it saves what the owner sends', async () => {
  assert.equal((await call('POST', '/api/telegram/hook/wrong', { message: {} }, null)).status, 403);
  const c = await call('POST', '/api/telegram/connect');
  assert.equal(c.status, 200);
  const hook = seen.telegram.find((t) => t.method === 'setWebhook').body;
  const pathPart = new URL(hook.url).pathname;
  const r = await call('POST', pathPart, { message: { from: { id: 777 }, chat: { id: 777 }, text: 'remind me tomorrow 9am to call Acme' } }, null, { 'x-telegram-bot-api-secret-token': hook.secret_token });
  assert.equal(r.status, 200);
  await settle();
  const items = (await call('GET', '/api/items')).body;
  const t = items.find((i) => i.kind === 'task');
  assert.ok(t && t.remind_at, 'reminder saved'); assert.equal(t.source, 'telegram');
  assert.match(seen.telegram.at(-1).body.text, /Saved as task/);
});

test('the cron sends due reminders once', async () => {
  await call('PUT', '/api/agent/settings', { brief_on: false, radar_auto: false, blog_auto: false });
  await call('PUT', '/api/items/remind-001', { title: 'Call Rahul', kind: 'task', next_action: 'Call', status: 'next', remind_at: new Date(Date.now() - 60000).toISOString(), created_at: new Date().toISOString() });
  seen.telegram.length = 0;
  await worker.scheduled({}, env, ctx); await settle();
  assert.ok(seen.telegram.some((m) => /Call Rahul/.test(m.body.text)));
  seen.telegram.length = 0;
  await worker.scheduled({}, env, ctx); await settle();
  assert.equal(seen.telegram.filter((m) => /Call Rahul/.test(m.body.text)).length, 0);
});

test('CORS allows only aicoworkerr.si; other paths go to the app', async () => {
  assert.equal((await call('GET', '/api/health', undefined, null, { origin: 'https://aicoworkerr.si' })).headers.get('access-control-allow-origin'), 'https://aicoworkerr.si');
  assert.equal((await call('GET', '/api/health', undefined, null, { origin: 'https://evil.example' })).headers.get('access-control-allow-origin'), null);
  const r = await worker.fetch(new Request('https://orbit.test/'), env, ctx);
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://aicoworkerr.si/orbit/');
});

test('sign-in attempts are rate limited (kept in the database)', async () => {
  let last;
  for (let i = 0; i < 12; i++) last = await call('POST', '/api/login', { email: 'owner@example.com', password: 'nope-' + i + '-nope' }, null, { 'cf-connecting-ip': '9.9.9.9' });
  assert.equal(last.status, 429);
});

test('a reel that lists things gets a plan automatically; links are checked', async () => {
  const it = (await call('GET', '/api/items/reel-00001')).body;
  assert.ok(it.plan, 'plan made in the background');
  const [good, dead] = it.plan.steps;
  assert.equal(good.checked, 'ok');
  assert.equal(dead.checked, 'replaced'); assert.match(dead.url, /^https:\/\/www\.google\.com\/search\?q=DeadPlatform/);
  assert.equal(it.plan.steps[2].type, 'copy_text');
});

test('"Do it" makes a plan on demand', async () => {
  await call('PUT', '/api/items/note-plan-1', { text: 'call the bank', title: 'call the bank', kind: 'task', created_at: new Date().toISOString() });
  const r = await call('POST', '/api/items/note-plan-1/plan');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.plan.steps.length, 4);
});

/* ---------------- the agent ---------------- */
const IST = (day, hm) => Date.parse(`${day}T${hm}:00+05:30`);
async function raw(p, body, headers) {
  const r = await worker.fetch(new Request('https://orbit.test' + p, { method: 'POST', headers: { 'cf-connecting-ip': '5.5.5.5', ...headers }, body }), env, ctx);
  return { status: r.status, body: await r.json() };
}

test('phone shortcut: saves with the key (JSON, form or plain text), refuses a bad key', async () => {
  const s = await call('GET', '/api/capture/setup');
  assert.equal(s.body.endpoint, 'https://orbit.test/api/in'); assert.match(s.body.key, /^ok_[0-9a-f]{48}$/);
  const key = s.body.key;
  const a = await raw('/api/in', JSON.stringify({ text: 'idea: WhatsApp bot for school fees' }), { 'content-type': 'application/json', 'x-orbit-key': key });
  assert.equal(a.status, 201); assert.match(a.body.message, /^Builder has it: WhatsApp bot/);
  const plain = await raw(new URL(s.body.address).pathname, JSON.stringify({ text: 'idea: a second one' }), { 'content-type': 'application/json' }); assert.equal(plain.status, 201, 'the address alone is enough');
  assert.ok(Date.parse((await call('GET', '/api/capture/setup')).body.last) > 0, 'the set-up screen sees that the first share arrived');
  assert.equal((await call('PUT', '/api/capture/shortcut', { link: 'https://evil.example/x' })).status, 400);
  assert.equal((await raw('/api/in/ok_' + '1'.repeat(48), '{"text":"x"}', { 'content-type': 'application/json' })).status, 401);
  const b = await raw('/api/in', 'remind me tomorrow 9am to call the CA', { 'content-type': 'text/plain', 'x-orbit-key': key });
  assert.equal(b.status, 201); assert.equal(b.body.items[0].kind, 'task');
  const c = await raw('/api/in', 'text=' + encodeURIComponent('a thought about pricing'), { 'content-type': 'application/x-www-form-urlencoded', 'x-orbit-key': key });
  assert.equal(c.status, 201);
  assert.equal((await raw('/api/in', JSON.stringify({ text: 'x' }), { 'content-type': 'application/json', 'x-orbit-key': 'ok_' + '1'.repeat(48) })).status, 401);
  assert.equal((await raw('/api/in', JSON.stringify({ text: '  ' }), { 'content-type': 'application/json', 'x-orbit-key': key })).status, 400);
  const items = (await call('GET', '/api/items')).body;
  assert.ok(items.some((i) => i.id === a.body.items[0].id));
});

function decryptPush(body, ua, auth) {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const h = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
  const shared = ua.computeSecret(asPub);
  const ikm = h(h(auth, shared), Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPub, Buffer.from([1])]));
  const prk = h(salt, ikm);
  const cek = h(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16), nonce = h(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const out = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(out[out.length - 1], 2, 'last-record delimiter');
  return JSON.parse(out.subarray(0, -1).toString());
}

test('push: only real push services; messages are encrypted and signed so the phone can read them', async () => {
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const sub = (endpoint) => ({ endpoint, keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } });
  assert.equal((await call('POST', '/api/push/subscribe', { subscription: sub('https://evil.example/push') })).status, 400);
  assert.equal((await call('POST', '/api/push/subscribe', { subscription: sub('https://fcm.googleapis.com/fcm/send/phone-1') })).status, 201);
  assert.equal((await call('POST', '/api/push/subscribe', { subscription: sub('https://fcm.googleapis.com/fcm/send/gone') })).status, 201);
  const vapid = (await call('GET', '/api/push/key')).body.key; await settle();
  seen.pushes.length = 0;
  assert.equal((await call('POST', '/api/push/test')).body.sent, 1);
  const p = seen.pushes.findLast((x) => x.url.endsWith('phone-1'));
  assert.equal(p.headers['content-encoding'], 'aes128gcm');
  const msg = decryptPush(p.body, ua, auth);
  assert.equal(msg.title, 'Orbit is connected');
  const [, jwt, k] = p.headers.authorization.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, vapid);
  const [hd, cl, sig] = jwt.split('.');
  assert.equal(JSON.parse(Buffer.from(cl, 'base64url')).aud, 'https://fcm.googleapis.com');
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: Buffer.from(vapid, 'base64url').subarray(1, 33).toString('base64url'), y: Buffer.from(vapid, 'base64url').subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(hd + '.' + cl), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')), 'VAPID signature checks out');
  assert.equal((await call('GET', '/api/agent/settings')).body.push_devices, 1, 'the dead device (410) was dropped');
});

test('apply kit: review and tailored resume in one call, reused after that', async () => {
  await call('PUT', '/api/items/job-kit-001', { url: '', text: 'We are hiring a backend engineer, Java and Postgres, remote.', title: 'Backend engineer at Acme', kind: 'job', stage: 'saved', status: 'next', created_at: new Date().toISOString() });
  await settle(); // the background run may already have made the apply pack
  const a = await call('POST', '/api/items/job-kit-001/kit', {});
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.equal(a.body.review.verdict, 'apply'); assert.match(a.body.resume_version, /^v[0-9a-f]{12}$/);
  const tailors = seen.claude.filter((b) => String(b.system).includes('tailor a developer')).length;
  const b = await call('POST', '/api/items/job-kit-001/kit', {});
  assert.equal(b.body.resume_version, a.body.resume_version);
  assert.equal(seen.claude.filter((x) => String(x.system).includes('tailor a developer')).length, tailors, 'no second tailoring');
  assert.equal((await call('GET', '/api/items/job-kit-001')).body.kit.resume_version, a.body.resume_version);
});

test('follow-ups: a quiet application gets one follow-up and a push', async () => {
  const applied = new Date(Date.now() - 6 * 864e5).toISOString();
  await call('PUT', '/api/items/job-fu-0001', { text: 'Backend role, write to hiring@acme.example', title: 'Backend Engineer at Acme', kind: 'job', stage: 'applied', status: 'next', timeline: [{ at: applied, type: 'applied' }], created_at: applied });
  await call('PUT', '/api/items/job-fu-0002', { title: 'Fresh application', kind: 'job', stage: 'applied', status: 'next', timeline: [{ at: new Date().toISOString(), type: 'applied' }], created_at: new Date().toISOString() });
  seen.pushes.length = 0;
  const r = await call('POST', '/api/agent/run', { job: 'followups' });
  assert.equal(r.body.drafted, 1);
  const it = (await call('GET', '/api/items/job-fu-0001')).body;
  assert.match(it.followup.subject, /Following up/); assert.equal(it.followup.to, 'hiring@acme.example'); assert.equal(it.followup.for, applied);
  assert.equal(it.followup.drafted, false, 'no Gmail connected: it waits in the app');
  assert.ok(seen.pushes.length >= 1);
  assert.equal((await call('POST', '/api/agent/run', { job: 'followups' })).body.drafted, 0, 'once per application');
});

test('the clock: morning brief once a day at 9 (IST), then a weekly blog draft', async () => {
  await call('PUT', '/api/agent/settings', { brief_on: true, brief_time: '09:00', radar_auto: false, blog_auto: true });
  await db.prepare("DELETE FROM settings WHERE key = 'agent_state'").run();
  seen.telegram.length = 0;
  await worker.scheduled({ scheduledTime: IST('2026-12-07', '08:55') }, env, ctx); await settle();
  assert.ok(!seen.telegram.some((m) => /Good morning/.test(m.body.text)), 'not before 9');
  await worker.scheduled({ scheduledTime: IST('2026-12-07', '09:05') }, env, ctx); await settle();
  assert.ok(seen.telegram.some((m) => /Good morning/.test(m.body.text)), 'brief sent');
  assert.match((await call('GET', '/api/brief')).body.title, /^Good morning/);
  seen.telegram.length = 0;
  await worker.scheduled({ scheduledTime: IST('2026-12-07', '09:10') }, env, ctx); await settle(); // follow-up sweep
  await worker.scheduled({ scheduledTime: IST('2026-12-07', '10:30') }, env, ctx); await settle(); // the weekly blog
  assert.ok(!seen.telegram.some((m) => /Good morning/.test(m.body.text)), 'once a day');
  await call('PUT', '/api/items/pain-blog-01', { title: 'Webhooks charge customers twice', kind: 'pain', status: 'inbox', priority: 1, created_at: new Date().toISOString() });
  await db.prepare("UPDATE settings SET value = json_remove(value, '$.blog_at') WHERE key = 'agent_state'").run();
  await worker.scheduled({ scheduledTime: IST('2026-12-07', '10:40') }, env, ctx); await settle();
  const it = (await call('GET', '/api/items/pain-blog-01')).body;
  assert.equal(it.blog?.status, 'draft'); assert.match(it.blog.markdown, /^---\ntitle: How to stop double charges/);
  assert.ok(seen.telegram.some((m) => /Blog draft ready/.test(m.body.text)));
});

test('blog: draft from any item, edit, publish to the site through GitHub (checked first), update in place', async () => {
  assert.equal((await call('POST', '/api/items/pain-blog-01/publish', {})).status, 501, 'needs a GitHub token');
  env.GITHUB_TOKEN = 'github_pat_test';
  await call('PUT', '/api/items/idea-blog-01', { title: 'Idempotency keys', kind: 'idea', text: 'idempotency keys for APIs', status: 'kept', created_at: new Date().toISOString() });
  const d = await call('POST', '/api/items/idea-blog-01/blog', { instructions: 'keep it short' });
  assert.equal(d.status, 200, JSON.stringify(d.body)); assert.match(d.body.markdown, /draft: true/);
  assert.equal((await call('POST', '/api/items/idea-blog-01/publish', { markdown: 'no front matter here' })).status, 400);
  const edited = d.body.markdown.replace('series: backend', 'series: cooking');
  assert.equal((await call('POST', '/api/items/idea-blog-01/publish', { markdown: edited })).status, 400, 'a post the build would reject is refused');
  assert.equal((await call('PUT', '/api/items/idea-blog-01/blog', { markdown: d.body.markdown + '\nOne more line from me.\n' })).status, 200);
  seen.github.length = 0; githubHas = false;
  const p = await call('POST', '/api/items/idea-blog-01/publish', {});
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(p.body.url, 'https://aicoworkerr.si/blog/stop-double-charges/');
  const put = seen.github.find((x) => x.method === 'PUT');
  assert.match(put.url, /\/repos\/shuklasomesh\/shuklasomesh\.github\.io\/contents\/site\/posts\/stop-double-charges\.md$/);
  assert.equal(put.auth, 'Bearer github_pat_test'); assert.equal(put.body.branch, 'main'); assert.equal(put.body.sha, undefined);
  const md = Buffer.from(put.body.content, 'base64').toString();
  assert.match(md, /^---\ntitle: How to stop double charges/); assert.match(md, /\ndraft: false\n/); assert.match(md, /One more line from me/); assert.match(md, /\nfor: aicoworkerr\n---\n/, "Writer posts go to the product blog");
  githubHas = true; seen.github.length = 0;
  assert.equal((await call('POST', '/api/items/idea-blog-01/publish', {})).status, 200);
  assert.equal(seen.github.find((x) => x.method === 'PUT').body.sha, 'old-sha', 'updates the same post');
  await call('PUT', '/api/items/idea-blog-02', { title: 'Another', kind: 'idea', text: 'x', status: 'kept', created_at: new Date().toISOString() });
  await call('POST', '/api/items/idea-blog-02/blog', {});
  assert.equal((await call('POST', '/api/items/idea-blog-02/publish', {})).status, 409, 'never overwrites a post it did not make');
  delete env.GITHUB_TOKEN;
});

test('Gmail by Google sign-in: Connect → Allow → connected; starred mail comes in once; drafts land in Gmail', async () => {
  assert.equal((await call('POST', '/api/google/start')).status, 501, 'needs the Google client first');
  env.GOOGLE_CLIENT_ID = 'cid.apps.googleusercontent.com'; env.GOOGLE_CLIENT_SECRET = 'csecret';
  assert.equal((await call('GET', '/api/health', undefined, null)).body.google, true);
  const start = await call('POST', '/api/google/start');
  const u = new URL(start.body.url);
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(u.searchParams.get('redirect_uri'), 'https://orbit.test/api/google/callback');
  assert.match(u.searchParams.get('scope'), /gmail\.readonly/); assert.match(u.searchParams.get('scope'), /gmail\.compose/);
  assert.equal(u.searchParams.get('access_type'), 'offline');
  const state = u.searchParams.get('state');
  const cb = async (q) => { const r = await worker.fetch(new Request('https://orbit.test/api/google/callback?' + new URLSearchParams(q), { headers: { 'cf-connecting-ip': '6.6.6.6' } }), env, ctx); return r.headers.get('location'); };
  const home = new URL(await cb({ code: 'good-code', state })); assert.equal(home.origin + home.pathname, 'https://aicoworkerr.si/orbit/'); assert.equal(new URLSearchParams(home.hash.slice(1)).get('code'), 'good-code');
  assert.equal((await call('GET', '/api/google/status')).body.connected, false, 'coming back alone connects nothing');
  const fin = (b) => call('POST', '/api/connect/google/finish', b);
  assert.equal((await fin({ code: 'good-code', state: state.slice(0, -2) + 'xx' })).status, 400, 'a forged state is refused');
  assert.match((await fin({ error: 'access_denied', state })).body.error, /pressed Cancel/);
  assert.equal((await fin({ code: 'good-code', state })).body.who, 'owner@gmail.example');
  const st = (await call('GET', '/api/google/status')).body;
  assert.equal(st.connected, true); assert.equal(st.email, 'owner@gmail.example');
  const sync = await call('POST', '/api/google/sync'); await settle();
  assert.equal(sync.body.added, 1);
  assert.equal((await call('POST', '/api/google/sync')).body.added, 0, 'each thread once');
  const it = (await call('GET', '/api/items')).body.find((i) => i.email?.thread_id === 'th-g1');
  assert.equal(it.email.subject, 'Offer: Backend Engineer'); assert.match(it.text, /start Monday/);
  const d = await call('POST', '/api/gmail/draft', { to: 'asha@acme.example', subject: 'Re: Offer — थैंक यू', body: 'Monday works.' });
  assert.equal(d.status, 201); assert.equal(d.body.gmail, true);
  const raw = Buffer.from(google.drafts.at(-1).message.raw, 'base64url').toString();
  assert.match(raw, /^To: asha@acme\.example\r\nSubject: =\?UTF-8\?B\?/); assert.match(raw, /\r\n\r\nMonday works\.$/);
  assert.equal((await call('POST', '/api/google/disconnect')).body.ok, true);
  assert.equal(google.revoked, 1); assert.equal((await call('GET', '/api/google/status')).body.connected, false);
  delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
});

test('repair: a stuck "reviewing" clears; a lead with no review gets one; nothing loops', async () => {
  const old = new Date(Date.now() - 3600e3).toISOString();
  await call('PUT', '/api/items/stuck-rev-01', { title: 'Stuck lead', kind: 'lead', status: 'next', text: 'hiring', created_at: old });
  await call('PUT', '/api/items/no-rev-0001', { title: 'Lead without review', kind: 'lead', status: 'next', text: 'hiring', created_at: new Date().toISOString() });
  await db.prepare("UPDATE items SET data = json_set(data, '$.enrich', json('{\"status\":\"reviewing\",\"at\":\"" + old + "\"}'), '$.review', json('{\"verdict\":\"apply\"}')) WHERE id = 'stuck-rev-01'").run();
  await db.prepare("UPDATE items SET data = json_set(data, '$.enrich', json('{\"status\":\"done\"}')) WHERE id = 'no-rev-0001'").run();
  const { repair } = await import('../agent.mjs');
  const { makeD1Repo } = await import('../d1.mjs');
  const repo = makeD1Repo(db); const uid = await repo.firstUserId();
  const reviewed = [];
  const ctx2 = { repo, cfg: { geminiKey: 'k' }, review: async (u, id) => { reviewed.push(id); await repo.patchServer(u, id, { review: { verdict: 'apply' } }); } };
  const did = await repair(ctx2, uid);
  assert.ok(did.includes('unstuck')); assert.equal((await repo.get(uid, 'stuck-rev-01')).enrich.status, 'done');
  assert.ok(did.includes('reviewed')); assert.ok(reviewed.includes('no-rev-0001'));
  reviewed.length = 0; await repair(ctx2, uid);
  assert.ok(!reviewed.includes('no-rev-0001'), 'tried once only');
});

test('Gmail: the owner can add the Google client inside Orbit (no terminal)', async () => {
  assert.equal((await call('GET', '/api/google/status')).body.ready, false);
  assert.equal((await call('POST', '/api/google/client', { client_id: 'nope', client_secret: 'x' })).status, 400);
  const file = JSON.stringify({ web: { client_id: '123-abc.apps.googleusercontent.com', client_secret: 'GOCSPX-secret_value_123' } });
  assert.equal((await call('POST', '/api/google/client', { json: file })).status, 200);
  assert.equal((await call('GET', '/api/google/status')).body.ready, true);
  const u = new URL((await call('POST', '/api/google/start')).body.url);
  assert.equal(u.searchParams.get('client_id'), '123-abc.apps.googleusercontent.com');
});

test('self-check: tries every feature and says what to fix', async () => {
  const r = await call('POST', '/api/selfcheck');
  assert.equal(r.status, 200);
  const by = Object.fromEntries(r.body.results.map((x) => [x.name, x]));
  assert.equal(by['Web pages'].ok, true); assert.equal(by['YouTube'].ok, true);
  assert.equal(by['Hacker News'].ok, true); assert.equal(by['DEV'].ok, true);
  assert.ok(by['Reddit and forums (Google search)'], 'Reddit is checked through Google search');
  assert.equal(by['Stack Exchange'].ok, false);
  assert.equal(by['Master resume'].ok, true, 'an earlier test saved one');
  assert.equal(by['Fast model answers'].ok, true, by['Fast model answers'].detail);
  assert.equal((await call('GET', '/api/selfcheck')).body.results.length, r.body.results.length, 'kept for later');
});

test('open sign-up: anyone can create an account; each account sees only its own things', async () => {
  env.ORBIT_SIGNUP = 'open';
  try {
    assert.equal((await call('GET', '/api/health', undefined, null)).body.signup, true);
    const a = await call('POST', '/api/signup', { email: 'friend@example.com', password: 'friend password 1' }, null, { 'cf-connecting-ip': '7.7.7.7' });
    assert.equal(a.status, 201); const t2 = a.body.token;
    assert.equal((await call('POST', '/api/signup', { email: 'friend@example.com', password: 'friend password 1' }, null, { 'cf-connecting-ip': '7.7.7.7' })).status, 409);
    assert.equal((await call('POST', '/api/login', { email: 'friend@example.com', password: 'friend password 1' }, null, { 'cf-connecting-ip': '7.7.7.8' })).status, 200);
    // the owner still signs in as before
    assert.equal((await call('POST', '/api/login', { email: 'owner@example.com', password: 'correct horse battery' }, null, { 'cf-connecting-ip': '7.7.7.9' })).status, 200);
    // separate items
    assert.equal((await call('GET', '/api/items', undefined, t2)).body.length, 0, 'no owner items');
    assert.equal((await call('PUT', '/api/items/friend-0001', { title: 'Friend note', kind: 'note', text: 'hello', created_at: new Date().toISOString() }, t2)).status, 200);
    assert.ok(!(await call('GET', '/api/items')).body.some((i) => i.id === 'friend-0001'), 'owner does not see it');
    assert.equal((await call('GET', '/api/items/friend-0001')).status, 404);
    // no owner resume, no owner publishing, no owner Telegram
    const r = await call('GET', '/api/resume', undefined, t2);
    assert.equal(r.body.resume, null); assert.equal(r.body.owner, false);
    assert.equal((await call('GET', '/api/resume')).body.owner, true);
    await call('PUT', '/api/items/friend-job-1', { title: 'A job', kind: 'job', text: 'We are hiring a backend engineer, Java and Postgres, remote, apply now please.', created_at: new Date().toISOString() }, t2);
    const rv = await call('POST', '/api/items/friend-job-1/review', {}, t2);
    assert.equal(rv.status, 409); assert.match(rv.body.error, /master resume/);
    const st = (await call('GET', '/api/agent/settings', undefined, t2)).body;
    assert.equal(st.owner, false); assert.equal(st.publish, false);
    env.GITHUB_TOKEN = 'github_pat_test';
    await call('PUT', '/api/items/friend-idea-1', { title: 'Idea', kind: 'idea', text: 'idempotency', status: 'kept', created_at: new Date().toISOString() }, t2);
    await call('POST', '/api/items/friend-idea-1/blog', {}, t2);
    assert.equal((await call('POST', '/api/items/friend-idea-1/publish', {}, t2)).status, 403);
    delete env.GITHUB_TOKEN;
    seen.telegram.length = 0;
    await call('POST', '/api/agent/run', { job: 'brief' }, t2);
    assert.equal(seen.telegram.length, 0, "a friend's brief never goes to the owner's Telegram");
  } finally { delete env.ORBIT_SIGNUP; }
  // back to owner-only: the friend's token stops working
  assert.equal((await call('POST', '/api/signup', { email: 'other@example.com', password: 'other password 1' }, null, { 'cf-connecting-ip': '7.7.7.10' })).status, 403);
});

test('users page: the owner sees accounts and activity counts; nobody else can', async () => {
  env.ORBIT_SIGNUP = 'open';
  try {
    const r = await call('GET', '/api/admin/users');
    assert.equal(r.status, 200); assert.ok(r.body.users.length >= 2);
    const owner = r.body.users.find((u) => u.owner); assert.ok(owner.items > 0);
    const friend = r.body.users.find((u) => u.email === 'friend@example.com'); assert.ok(friend);
    const a = await call('GET', `/api/admin/users/${friend.id}/activity`);
    assert.ok(a.body.days.every((d) => Object.keys(d).sort().join() === 'day,kind,n'), 'counts only, no content');
    const t2 = (await call('POST', '/api/login', { email: 'friend@example.com', password: 'friend password 1' }, null, { 'cf-connecting-ip': '7.7.8.1' })).body.token;
    assert.equal((await call('GET', '/api/admin/users', undefined, t2)).status, 403);
  } finally { delete env.ORBIT_SIGNUP; }
});

test('intents: "build it" on a saved reel gives a ready prompt and steps', async () => {
  const r = await call('POST', '/api/items/reel-00001/intent', { intent: 'build' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.intent, 'build'); assert.match(r.body.output, /Stack/); assert.equal(r.body.steps.length, 3);
  assert.equal((await call('GET', '/api/items/reel-00001')).body.studio.title, 'Build: graph playlist app');
  const c = await call('POST', '/api/items/reel-00001/intent', { intent: 'turn this into a 30-day plan' });
  assert.equal(c.body.intent, 'custom'); assert.equal(c.body.ask, 'turn this into a 30-day plan');
});

test('idea studio: verdict, MVP, build prompt, pitch', async () => {
  await call('PUT', '/api/items/idea-studio-1', { title: 'WhatsApp bot for school fee reminders', kind: 'idea', text: 'idea: WhatsApp bot that reminds parents about school fees', status: 'kept', created_at: new Date().toISOString() });
  const r = await call('POST', '/api/items/idea-studio-1/idea');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.verdict, 'test first'); assert.equal(r.body.mvp.length, 3); assert.match(r.body.build_prompt, /WhatsApp/);
  assert.ok(Array.isArray(r.body.similar));
});

test('radar: set up from a website; scans Bluesky, GitHub and Lobsters too; finds use the profile', async () => {
  const sug = await call('POST', '/api/radar/profile/from-site', { website: 'acme-auto.example' });
  assert.equal(sug.status, 200, JSON.stringify(sug.body));
  assert.deepEqual(sug.body.categories, ['Automation', 'Data & spreadsheets'], 'only known categories');
  assert.deepEqual(sug.body.subreddits, ['smallbusiness', 'ecommerce']);
  assert.equal((await call('PUT', '/api/radar/profile', sug.body)).status, 200);
  assert.equal((await call('GET', '/api/radar/profile')).body.profile.name, 'Acme Automations');
  const r = await call('POST', '/api/radar/scan');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.by_source.bluesky >= 1 && r.body.by_source.github >= 1 && r.body.by_source.lobsters >= 1, JSON.stringify(r.body.by_source));
  const scan = seen.claude.filter((b) => String(b.system).includes('look for business problems')).at(-1);
  assert.match(String(scan.system), /Automates WhatsApp orders/, 'the analysis is about what this user offers');
  const items = (await call('GET', '/api/items')).body;
  assert.ok(items.some((i) => i.url === 'https://bsky.app/profile/shop.bsky.social/post/3kabc'));
  const c = items.find((i) => i.url === 'https://community.n8n.io/t/invoice-agent/900'); assert.ok(c, 'a job room is read'); assert.equal(c.enrich.radar.ask, 'build'); assert.equal(c.priority, 1); assert.ok(c.tags.includes('client')); assert.match(c.enrich.radar.rule, /direct message/); assert.equal(c.enrich.radar.comments, 2);
  assert.ok(!items.some((i) => /for-hire|about\/1|voice\/actor/.test(i.url || '')), 'adverts, pinned rules and unrelated work are left out');
  assert.equal(items.find((i) => /whatsapp-agent/.test(i.url || '')).enrich.radar.budget, 'USD 250 to 750');
  assert.ok(r.body.places.find((x) => x.key === 'threads').state === 'off' && r.body.places.find((x) => x.key === 'boards').kept === 1);
  const again = await call('POST', '/api/radar/scan'); assert.equal(again.body.added, 0); assert.equal(again.body.checked, 0, 'what was looked at once is not paid for twice');
});

test('jobs: saving a hiring post makes the apply pack on its own', async () => {
  await call('PUT', '/api/items/job-auto-01', { url: 'https://www.linkedin.com/posts/acme-hiring-2', text: 'https://www.linkedin.com/posts/acme-hiring-2', title: 'post', kind: 'lead', created_at: new Date().toISOString() });
  await settle();
  const it = (await call('GET', '/api/items/job-auto-01')).body;
  assert.ok(it.review, 'reviewed'); assert.equal(it.kit?.auto, true, 'apply pack made'); assert.match(it.kit.resume_version, /^v/);
});

test('typed notes get AI filing too (not only links)', async () => {
  await call('PUT', '/api/items/note-ai-0001', { title: 'idea', kind: 'note', text: 'I want to add two things to orbit: radar for companies and a build prompt for reels', created_at: new Date().toISOString() });
  await settle();
  const it = (await call('GET', '/api/items/note-ai-0001')).body;
  assert.ok(it.enrich?.ai, 'filed by the AI'); assert.equal(it.enrich.status, 'done');
});

test('interview prep: questions answered from the resume, things to ask, checklist', async () => {
  const r = await call('POST', '/api/items/job-kit-001/prep');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.questions[0].q, 'Tell me about payments work'); assert.equal(r.body.ask_them.length, 1);
  assert.ok((await call('GET', '/api/items/job-kit-001')).body.prep);
});

test('radar reply: reads the whole thread first, then writes', async () => {
  await call('PUT', '/api/items/hn-thread-01', { url: 'https://news.ycombinator.com/item?id=4242', text: 'Ask HN: orders get booked twice', title: 'x', kind: 'pain', created_at: new Date().toISOString() });
  const r = await call('POST', '/api/items/hn-thread-01/reply', { draft: '' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.reply, /Building on the queue idea/, 'it saw the existing comment'); assert.equal(r.body.read_thread, false, 'short thread flag is honest');
  await settle();
});

test('outreach: set up from a website, find real people (no vendors, no made-up links), help first, recommend with disclosure after a reply, email only on Send, caps, do-not-contact', async () => {
  const sug = await call('POST', '/api/outreach/profile/from-site', { website: 'acme-auto.example' });
  assert.equal(sug.status, 200, JSON.stringify(sug.body));
  assert.equal(sug.body.name, 'Acme Automations'); assert.equal(sug.body.disclosure, 'Full disclosure: I work on Acme Automations.');
  assert.equal((await call('PUT', '/api/outreach/profile', { offering: '' })).status, 400, 'needs what it solves');
  const prof = await call('PUT', '/api/outreach/profile', { ...sug.body, website: 'https://acme-auto.example', sender_name: 'Somesh', sender_role: 'product team', signature: 'Somesh\nAcme Automations', daily_cap: 1 });
  assert.equal(prof.body.profile.daily_cap, 1);

  // find: two real people; the agency and the address Google never returned are left out; no duplicates next time
  const f = await call('POST', '/api/outreach/find');
  assert.equal(f.status, 200, JSON.stringify(f.body)); assert.equal(f.body.added, 2, JSON.stringify(f.body));
  assert.equal((await call('POST', '/api/outreach/find')).body.added, 0, 'the same posts are not added twice');
  let leads = (await call('GET', '/api/items')).body.filter((i) => i.kind === 'outreach');
  assert.equal(leads.length, 2); assert.ok(!leads.some((l) => /agencyx|made-up/.test(l.url)));
  const li = leads.find((l) => l.outreach.channel === 'linkedin'); const xl = leads.find((l) => l.outreach.channel === 'x');
  assert.equal(li.outreach.stage, 'found'); assert.equal(li.outreach.fit, 3);
  assert.equal(li.outreach.person.email, 'riya@shop.example', 'a public email in the post is kept'); assert.equal(li.outreach.person.first_name, 'Riya');
  assert.equal(xl.outreach.person.handle, '@devmehul');

  // the app cannot overwrite the outreach state
  await call('PUT', `/api/items/${li.id}`, { ...li, outreach: { stage: 'won' } });
  assert.equal((await call('GET', `/api/items/${li.id}`)).body.outreach.stage, 'found');

  // the first message helps and does not sell
  const d1 = await call('POST', `/api/items/${li.id}/outreach/draft`, { step: 'open', channel: 'dm' });
  assert.equal(d1.status, 200, JSON.stringify(d1.body));
  assert.doesNotMatch(d1.body.message, /Acme Automations|https?:/); assert.deepEqual(d1.body.warnings, []);
  const sys = String(seen.claude.filter((b) => String(b.system).includes('You write one outreach message')).at(-1).system);
  assert.match(sys, /Do NOT mention Acme Automations/); assert.match(sys, /language of their post/);
  assert.equal((await call('POST', `/api/items/${li.id}/outreach/draft`, { step: 'recommend', channel: 'dm' })).status, 400, 'no recommendation before they reply');
  assert.equal((await call('POST', `/api/items/${li.id}/outreach/draft`, { step: 'open', channel: 'fax' })).status, 400);

  // a cold email gets the signature and the one-line opt-out
  const d2 = await call('POST', `/api/items/${li.id}/outreach/draft`, { step: 'open', channel: 'email' });
  assert.equal(d2.body.subject, 'otp delivery drops');
  assert.match(d2.body.message, /Somesh\nAcme Automations\n\nIf this isn't useful, just say so and I won't write again\.$/);

  // email needs Gmail, and sending needs Gmail's send permission
  assert.equal((await call('POST', `/api/items/${li.id}/outreach/email`, { step: 'open', mode: 'send' })).status, 409);
  env.GOOGLE_CLIENT_ID = 'cid.apps.googleusercontent.com'; env.GOOGLE_CLIENT_SECRET = 'csecret';
  const connect = async () => { const st = new URL((await call('POST', '/api/google/start')).body.url); assert.match(st.searchParams.get('scope'), /gmail\.send/); const f = await call('POST', '/api/connect/google/finish', { code: 'good-code', state: st.searchParams.get('state') }); assert.equal(f.status, 200, JSON.stringify(f.body)); };
  google.scope = 'openid email https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.compose'; await connect();
  const noSend = await call('POST', `/api/items/${li.id}/outreach/email`, { step: 'open', mode: 'send' });
  assert.equal(noSend.status, 409); assert.match(noSend.body.error, /Connect Gmail again/);
  assert.equal(google.sent.length, 0);
  const dr = await call('POST', `/api/items/${li.id}/outreach/email`, { step: 'open', mode: 'draft' });
  assert.equal(dr.status, 200, JSON.stringify(dr.body)); assert.equal(dr.body.outreach.stage, 'found', 'a draft is not a send');
  assert.match(Buffer.from(google.drafts.at(-1).message.raw, 'base64url').toString(), /^To: riya@shop\.example\r\nSubject: otp delivery drops/);

  google.scope += ' https://www.googleapis.com/auth/gmail.send'; await connect();
  assert.equal((await call('GET', '/api/outreach/stats')).body.can_send, true);
  const s1 = await call('POST', `/api/items/${li.id}/outreach/email`, { step: 'open', mode: 'send' });
  assert.equal(s1.status, 200, JSON.stringify(s1.body)); assert.equal(s1.body.outreach.stage, 'contacted'); assert.equal(s1.body.outreach.email.thread_id, 'th-out');
  assert.equal(google.sent.length, 1);
  assert.match(Buffer.from(google.sent[0].raw, 'base64url').toString(), /^To: riya@shop\.example\r\n[\s\S]*won't write again\.$/);

  // the daily cap, and one first email per address
  assert.equal((await call('POST', `/api/items/${xl.id}/outreach/email`, { step: 'open', mode: 'send', subject: 'whatsapp api setup', body: 'Hi Mehul' })).status, 400, 'no address yet');
  assert.equal((await call('POST', `/api/items/${xl.id}/outreach/person`, { email: 'not an email' })).status, 400);
  assert.equal((await call('POST', `/api/items/${xl.id}/outreach/person`, { email: 'mehul@dev.example' })).status, 200);
  const capped = await call('POST', `/api/items/${xl.id}/outreach/email`, { step: 'open', mode: 'send', subject: 'whatsapp api setup', body: 'Hi Mehul' });
  assert.equal(capped.status, 429); assert.match(capped.body.error, /Daily limit reached: 1/);
  await call('PUT', '/api/outreach/profile', { ...prof.body.profile, daily_cap: 5 });
  assert.equal((await call('POST', `/api/items/${li.id}/outreach/email`, { step: 'open', mode: 'send' })).status, 409, 'never a second first email to the same address');
  assert.equal(google.sent.length, 1);

  // the clock notices Riya's reply in Gmail and drafts the recommendation, with the disclosure and the link
  google.reply = true;
  for (let n = 0; n < 8; n++) { // the real cron runs every 5 minutes
    await worker.scheduled({ scheduledTime: Date.parse('2026-12-20T21:30:00Z') + n * 5 * 60_000 }, env, ctx); await settle();
    if ((await call('GET', `/api/items/${li.id}`)).body.outreach.stage === 'replied') break;
  }
  const after = (await call('GET', `/api/items/${li.id}`)).body.outreach;
  assert.equal(after.stage, 'replied'); assert.match(after.their_reply, /50k OTPs a day/);
  const rec = after.drafts['recommend:email'];
  assert.ok(rec, 'recommendation drafted'); assert.equal(rec.subject, 'Re: otp delivery drops');
  assert.match(rec.message, /Acme Automations/); assert.match(rec.message, /Full disclosure: I work on Acme Automations\./); assert.match(rec.message, /https:\/\/acme-auto\.example/);
  assert.doesNotMatch(rec.message, /won't write again/, 'no opt-out line once they are talking');
  assert.ok(seen.telegram.some((t) => /Riya replied/.test(t.body.text || '')), 'the owner is told');
  const s2 = await call('POST', `/api/items/${li.id}/outreach/email`, { step: 'recommend', mode: 'send' });
  assert.equal(s2.status, 200, JSON.stringify(s2.body)); assert.equal(s2.body.outreach.stage, 'recommended');
  assert.equal(google.sent.at(-1).threadId, 'th-out', 'the reply stays in the same thread');
  assert.match(Buffer.from(google.sent.at(-1).raw, 'base64url').toString(), /In-Reply-To: <r1@shop\.example>/);

  // comments and DMs are logged by hand; "not interested" puts them on the do-not-contact list
  assert.equal((await call('POST', `/api/items/${xl.id}/outreach/log`, { event: 'sent', step: 'open', channel: 'dm', text: 'hi' })).body.stage, 'contacted');
  assert.equal((await call('POST', `/api/items/${xl.id}/outreach/log`, { event: 'not_interested' })).body.stage, 'closed');
  assert.equal((await call('POST', `/api/items/${xl.id}/outreach/draft`, { step: 'followup', channel: 'dm' })).status, 409, 'never written to again');
  assert.equal((await call('POST', `/api/items/${xl.id}/outreach/email`, { step: 'followup', mode: 'draft', subject: 's', body: 'b' })).status, 409);
  // an opt-out reply closes the lead on its own
  assert.equal((await call('POST', `/api/items/${li.id}/outreach/log`, { event: 'replied', text: 'Please remove me from your list' })).body.stage, 'closed');
  assert.equal((await call('POST', `/api/outreach/add`, { url: 'https://www.linkedin.com/posts/riya-otp-777', email: 'riya@shop.example' })).status, 409, 'the same person, from another post');

  // a post pasted by hand, and a radar find, become leads
  const add = await call('POST', '/api/outreach/add', { url: 'https://www.linkedin.com/posts/arjun-sms-999', email: 'arjun@bank.example', name: 'Arjun Rao' });
  assert.equal(add.status, 200, JSON.stringify(add.body)); assert.equal(add.body.item.outreach.person.email, 'arjun@bank.example'); assert.equal(add.body.existing, false);
  assert.equal((await call('POST', '/api/outreach/add', { url: 'https://www.linkedin.com/posts/arjun-sms-999' })).body.existing, true);
  assert.equal((await call('POST', '/api/outreach/add', { url: 'javascript:alert(1)' })).status, 400);
  const pain = (await call('GET', '/api/items')).body.find((i) => i.kind === 'pain' && i.url);
  const fromRadar = await call('POST', `/api/items/${pain.id}/outreach`);
  assert.equal(fromRadar.status, 200, JSON.stringify(fromRadar.body)); assert.equal(fromRadar.body.item.kind, 'outreach'); assert.equal(fromRadar.body.item.url, pain.url);

  const stats = (await call('GET', '/api/outreach/stats')).body;
  assert.equal(stats.total, 4); assert.equal(stats.by_stage.closed, 2); assert.equal(stats.sent_today, 2);
  await call('POST', '/api/google/disconnect'); delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET; google.reply = false; google.scope = '';
});

test('pages: publish a portfolio page from the resume at <handle>.aicoworkerr.si; names are unique; nothing private leaks', async () => {
  const raw = async (url, headers = {}) => { const r = await worker.fetch(new Request(url, { headers }), env, ctx); return { status: r.status, text: await r.text(), headers: r.headers }; };
  const master = { name: 'Somesh <b>Shukla</b>', headline: 'Backend and AI engineer', contact: ['Indore, India', '+91 98765 43210', 'github.com/shuklasomesh', 'me@private.example'], summary: 'Builds backends.', skills: [{ label: 'Backend', items: 'Java, Spring Boot' }], experience: [{ id: 'e1', role: 'Engineer', org: 'Saffroot', when: '2026', bullets: ['Wrote 671 tests'] }], projects: [{ id: 'p1', name: 'Teamvow', text: 'agents' }], education: [], certs: '' };
  assert.equal((await call('PUT', '/api/resume', { resume: master })).status, 200);

  let g = await call('GET', '/api/page');
  assert.equal(g.status, 200); assert.equal(g.body.page.published, false); assert.equal(g.body.resume, true); assert.equal(g.body.domain, 'aicoworkerr.si');
  assert.equal((await call('PUT', '/api/page', { handle: 'www', published: true })).status, 400, 'reserved');
  assert.equal((await call('PUT', '/api/page', { handle: 'a', published: true })).status, 400, 'too short');
  assert.equal((await call('PUT', '/api/page', { handle: 'Bad Name!', published: true })).status, 400);
  assert.equal((await call('PUT', '/api/page', { handle: 'riya-s', published: true, show_email: true })).status, 400, 'show email needs an email');

  // not published yet: nothing to see
  await call('PUT', '/api/page', { handle: 'riya-s', published: false });
  assert.equal((await raw('https://riya-s.aicoworkerr.si/')).status, 404);

  const put = await call('PUT', '/api/page', { handle: 'riya-s', published: true, open_to_work: true, bio: '', links: ['https://linkedin.com/in/riya', 'javascript:alert(1)'] });
  assert.equal(put.status, 200, JSON.stringify(put.body)); assert.equal(put.body.url, 'https://riya-s.aicoworkerr.si');
  assert.deepEqual(put.body.page.links, ['https://linkedin.com/in/riya'], 'only http(s) links are kept');

  const page = await raw('https://riya-s.aicoworkerr.si/');
  assert.equal(page.status, 200); assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
  assert.ok(page.text.includes('Somesh &lt;b&gt;Shukla&lt;/b&gt;'), 'everything is escaped');
  assert.ok(!page.text.includes('<b>Shukla</b>'));
  assert.ok(!page.text.includes('98765'), 'phone numbers never show');
  assert.ok(!page.text.includes('me@private.example'), 'email only when they choose');
  assert.ok(page.text.includes('https://github.com/shuklasomesh') && page.text.includes('Open to work') && page.text.includes('Wrote 671 tests'));
  assert.ok(page.text.includes('<link rel="canonical" href="https://riya-s.aicoworkerr.si/">'));
  assert.equal((await raw('https://riya-s.aicoworkerr.si/anything')).status, 302);
  assert.equal((await raw('https://RIYA-S.aicoworkerr.si/')).status, 200, 'host is case-insensitive');

  // the preview path works on the API host, and is not indexed there
  const pv = await raw('https://orbit.test/p/riya-s');
  assert.equal(pv.status, 200); assert.equal(pv.headers.get('x-robots-tag'), 'noindex');
  assert.equal((await raw('https://orbit.test/p/nobody-here')).status, 404);

  // show the email when asked
  await call('PUT', '/api/page', { show_email: true, email: 'hello@riya.example' });
  assert.ok((await raw('https://riya-s.aicoworkerr.si/')).text.includes('mailto:hello@riya.example'));

  // a second person cannot take the same name, but can take another
  env.ORBIT_SIGNUP = 'open'; env.ORBIT_PAGE_PRICE = '0'; // free mode here; the ₹100 checkout has its own test
  try {
    let t2 = (await call('POST', '/api/login', { email: 'friend@example.com', password: 'friend password 1' }, null, { 'cf-connecting-ip': '8.8.8.1' })).body?.token;
    if (!t2) t2 = (await call('POST', '/api/signup', { email: 'friend2@example.com', password: 'friend password 2' }, null, { 'cf-connecting-ip': '8.8.8.2' })).body.token;
    await call('PUT', '/api/resume', { resume: { ...master, name: 'Friend' } }, t2);
    assert.equal((await call('PUT', '/api/page', { handle: 'riya-s', published: true }, t2)).status, 409);
    assert.equal((await call('PUT', '/api/page', { handle: 'friend', published: true }, t2)).status, 200);
    assert.ok((await raw('https://friend.aicoworkerr.si/')).text.includes('<h1>Friend</h1>'));
    assert.ok((await raw('https://riya-s.aicoworkerr.si/')).text.includes('Somesh'), 'the first page is untouched');
  } finally { delete env.ORBIT_SIGNUP; delete env.ORBIT_PAGE_PRICE; }

  // unpublish takes it down; reserved subdomains and the bare domain are not pages
  await call('PUT', '/api/page', { published: false });
  assert.equal((await raw('https://riya-s.aicoworkerr.si/')).status, 404);
  assert.equal((await raw('https://api.aicoworkerr.si/api/health')).status, 200, 'reserved names fall through to the API');
  assert.equal((await raw('https://aicoworkerr.si/api/health')).status, 200);
  assert.equal((await call('GET', '/api/page', undefined, null)).status, 401);
});

test('daily jobs: fresh roles from company boards, matched to the resume with an explained ATS check; save makes a job card; nothing is applied', async () => {
  const master = { name: 'Somesh Shukla', headline: 'Full-Stack Software Developer | Java, React', contact: ['Indore, India', 'github.com/shuklasomesh'], summary: 'Builds backends in Java and Spring Boot.',
    skills: [{ label: 'Backend', items: 'Java, Spring Boot, PostgreSQL, Redis' }, { label: 'Frontend', items: 'React, TypeScript' }],
    experience: [{ id: 'e1', role: 'Software Engineer', org: 'Saffroot', when: 'Jan 2024 - Present', bullets: ['Built order APIs in Spring Boot on PostgreSQL for 40 shops'] }], projects: [], education: [], certs: '' };
  assert.equal((await call('PUT', '/api/resume', { resume: master })).status, 200);
  const r = await call('POST', '/api/jobs/refresh');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const titles = r.body.jobs.map((j) => `${j.title} · ${j.company}`);
  assert.ok(titles.includes('Backend Engineer · Acme Pay'), titles.join(' | '));
  assert.ok(!titles.some((t) => /Sales|Principal|old/.test(t)), 'no wrong role, level or stale post: ' + titles.join(' | '));
  assert.ok(!r.body.jobs.some((j) => /Berlin/.test(j.location)), 'outside the places the person works');
  assert.ok(!r.body.jobs.some((j) => j.company === 'Zing'), 'a US work-permit knockout is not shown as a match');
  const acme = r.body.jobs.find((j) => j.id === 'gh:acmepay:101');
  assert.ok(acme.score > 50 && acme.have.includes('Java') && acme.missing.includes('Kafka'), JSON.stringify(acme));
  assert.ok(acme.mirror.some((m) => m.job_says === 'Postgres' || m.you_say === 'PostgreSQL'), 'the exact-word tip');
  assert.equal(acme.apply_url, 'https://job-boards.greenhouse.io/acmepay/jobs/101');
  assert.equal((await call('GET', '/api/jobs/today')).body.jobs.length, r.body.jobs.length);
  assert.equal((await call('POST', '/api/jobs/refresh')).status, 429, 'not hammered');

  const a = await call('GET', '/api/jobs/gh:acmepay:101/ats');
  assert.equal((await call('GET', '/api/jobs/' + encodeURIComponent('gh:acmepay:101') + '/ats')).status, 200, 'the app sends the id URL-encoded');
  assert.equal(a.status, 200); assert.ok(a.body.ats.parts.find((x) => x.name === 'Must-haves')); assert.ok(a.body.ats.fixes.some((f) => /Kafka/.test(f) && /only if it is true/.test(f)));

  assert.equal((await call('POST', '/api/jobs/boards', { url: 'https://example.com/careers' })).status, 400);
  const add = await call('POST', '/api/jobs/boards', { url: 'https://jobs.ashbyhq.com/newco/n1' });
  assert.equal(add.status, 200, JSON.stringify(add.body)); assert.equal(add.body.key, 'ab:newco'); assert.equal(add.body.recent, 1);
  assert.equal((await call('POST', '/api/jobs/boards', { url: 'https://jobs.ashbyhq.com/nobody' })).status, 404);

  const s1 = await call('POST', '/api/jobs/gh:acmepay:101/save');
  assert.equal(s1.status, 200); const item = (await call('GET', '/api/items/' + s1.body.item_id)).body;
  assert.equal(item.kind, 'job'); assert.match(item.enrich.page_text, /Kafka/); assert.equal(item.enrich.apply_url, acme.apply_url);
  assert.equal((await call('POST', '/api/jobs/gh:acmepay:101/save')).body.existed, true);
  assert.ok(!(await call('GET', '/api/jobs/today')).body.jobs.some((j) => j.id === 'gh:acmepay:101'), 'saved jobs leave the feed');
  const kit = await call('POST', `/api/items/${s1.body.item_id}/kit`, {});
  assert.equal(kit.status, 200, JSON.stringify(kit.body)); assert.ok(kit.body.resume_version);

  const prof = await call('GET', '/api/jobs/profile');
  assert.equal(prof.body.profile.full_name, 'Somesh Shukla'); assert.equal(prof.body.profile.phone, '', 'no phone made up');
  assert.equal((await call('PUT', '/api/jobs/profile', { notice: '30 days', expected_ctc: '12 LPA', junk: 'x' })).body.profile.notice, '30 days');
  const pr = await call('PUT', '/api/jobs/prefs', { roles: 'Backend Engineer, Java Developer', places: ['Bengaluru', 'Remote'], min_score: 5 });
  assert.deepEqual(pr.body.prefs.roles, ['Backend Engineer', 'Java Developer']); assert.equal(pr.body.prefs.min_score, 30);
  assert.equal((await call('POST', '/api/jobs/gh:acmepay:999/dismiss')).status, 200);
  assert.equal((await call('GET', '/api/jobs/today', undefined, null)).status, 401);
});

test('coworkers: plain-words activity for each background run, status per coworker, and the job one is called Orbit', async () => {
  const { describeRun, COWORKERS } = await import('../agent.mjs');
  assert.equal(COWORKERS.find((c) => c.key === 'jobs').name, 'Orbit');
  assert.deepEqual(describeRun('jobs:3'), { who: 'jobs', text: 'Found 3 new jobs you fit', url: '/orbit/#jobs' });
  assert.equal(describeRun('jobs:1').text, 'Found 1 new job you fit');
  assert.equal(describeRun('followups:0'), null, 'nothing done, nothing logged');
  assert.equal(describeRun('outreach:reply,followup').who, 'radar');
  assert.match(describeRun('outreach:reply,reply').text, /^2 replies came in/);
  assert.equal(describeRun('blog:draft').who, 'writer');
  assert.equal(describeRun('weird:1'), null);
  const { logActivity } = await import('../agent.mjs');
  const mem = new Map(); const fake = { getSetting: async (u, k, d) => mem.get(k) ?? d, setSetting: async (u, k, v) => mem.set(k, v) };
  await logActivity(fake, 1, ['brief', 'followups:0', 'jobs:2'], new Date('2026-12-11T03:00:00Z'));
  await logActivity(fake, 1, ['radar:4'], new Date('2026-12-11T05:00:00Z'));
  assert.deepEqual(mem.get('activity').map((x) => x.who), ['radar', 'jobs', 'inbox'], 'newest first, empty runs skipped');
  const r = await call('GET', '/api/activity');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.coworkers.map((c) => c.key), ['jobs', 'radar', 'inbox', 'builder', 'writer', 'penny', 'patch', 'relay', 'mingle']);
  assert.ok(r.body.coworkers.every((c) => typeof c.on === 'boolean' && c.note && c.does));
  assert.ok(Array.isArray(r.body.items));
  assert.equal((await call('GET', '/api/activity', undefined, null)).status, 401);
});

test('pages cost ₹100 once (Razorpay, signature checked; the owner is free); extras show; an application link tells the job card when the page is opened', async () => {
  const raw = async (url, headers = {}) => { const r = await worker.fetch(new Request(url, { headers }), env, ctx); return { status: r.status, text: await r.text() }; };
  const human = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/130' };
  env.ORBIT_SIGNUP = 'open';
  try {
    const t2 = (await call('POST', '/api/login', { email: 'friend@example.com', password: 'friend password 1' }, null, { 'cf-connecting-ip': '8.8.9.1' })).body.token;
    assert.ok(t2);
    await call('PUT', '/api/page', { published: false }, t2);
    // payments not switched on: publishing is refused, nothing is lost
    let g = (await call('GET', '/api/page', undefined, t2)).body;
    assert.deepEqual([g.pay.paid, g.pay.price, g.pay.ready], [false, 100, false]);
    const no = await call('PUT', '/api/page', { handle: 'friend', bio: 'Kept while I pay', published: true }, t2);
    assert.equal(no.status, 402); assert.equal(no.body.need_payment, true);
    assert.equal((await call('GET', '/api/page', undefined, t2)).body.page.bio, 'Kept while I pay', 'changes are saved');
    assert.equal((await raw('https://friend.aicoworkerr.si/')).status, 404, 'not live without paying');
    assert.equal((await call('POST', '/api/page/order', {}, t2)).status, 503);

    env.RAZORPAY_KEY_ID = 'rzp_test_abc'; env.RAZORPAY_KEY_SECRET = 'rzp_secret_xyz';
    // the owner never pays
    assert.equal((await call('GET', '/api/page')).body.pay.paid, true);
    // order: ₹100 in paise, server-side amount, basic auth with the key
    const o = await call('POST', '/api/page/order', {}, t2);
    assert.equal(o.status, 200, JSON.stringify(o.body)); assert.equal(o.body.amount, 10000); assert.equal(o.body.key_id, 'rzp_test_abc');
    assert.equal(rzp.calls.at(-1).auth, 'Basic ' + Buffer.from('rzp_test_abc:rzp_secret_xyz').toString('base64'));
    assert.equal(rzp.calls.at(-1).body.currency, 'INR');
    // a forged or mismatched payment is refused
    assert.equal((await call('POST', '/api/page/pay', { razorpay_order_id: o.body.order_id, razorpay_payment_id: 'pay_1', razorpay_signature: 'f'.repeat(64) }, t2)).status, 400);
    assert.equal((await call('POST', '/api/page/pay', { razorpay_order_id: 'order_other', razorpay_payment_id: 'pay_1', razorpay_signature: 'x' }, t2)).status, 400);
    const sig = crypto.createHmac('sha256', 'rzp_secret_xyz').update(`${o.body.order_id}|pay_1`).digest('hex');
    const paid = await call('POST', '/api/page/pay', { razorpay_order_id: o.body.order_id, razorpay_payment_id: 'pay_1', razorpay_signature: sig }, t2);
    assert.equal(paid.status, 200); assert.equal(paid.body.paid, true);
    assert.equal((await call('POST', '/api/page/order', {}, t2)).body.paid, true, 'never charged twice');

    // extras: photo and featured work (https pictures only), and what they are looking for
    await call('PUT', '/api/jobs/prefs', { roles: 'Frontend Engineer', places: 'India' }, t2);
    const pub = await call('PUT', '/api/page', { published: true, open_to_work: true, photo: 'https://img.example/me.jpg',
      work: [{ title: 'Shop app', url: 'shop.example', text: 'Orders for 40 shops', image: 'http://img.example/insecure.png' }, { title: '' }] }, t2);
    assert.equal(pub.status, 200, JSON.stringify(pub.body));
    assert.equal(pub.body.page.work.length, 1); assert.equal(pub.body.page.work[0].image, '', 'no http images'); assert.equal(pub.body.page.work[0].url, 'https://shop.example/');
    const html = (await raw('https://friend.aicoworkerr.si/', human)).text;
    assert.match(html, /class="photo" src="https:\/\/img\.example\/me\.jpg"/); assert.match(html, /Selected work/); assert.match(html, /Looking for Frontend Engineer roles/);

    // one application, one link; a person opening it shows on that job card (bots and reloads do not)
    const id = 'jobcard-friend-1';
    await call('PUT', '/api/items/' + id, { id, kind: 'job', title: 'Frontend Engineer · Acme', text: 'Frontend Engineer at Acme', status: 'kept', stage: 'applied', created_at: new Date().toISOString() }, t2);
    const l = await call('POST', '/api/page/link', { item_id: id }, t2);
    assert.equal(l.status, 200); assert.match(l.body.url, /^\/p\/friend\/\?via=[a-z0-9]{3,6}$/);
    assert.equal((await call('POST', '/api/page/link', { item_id: id }, t2)).body.url, l.body.url, 'same link every time');
    const via = l.body.url.split('via=')[1];
    await raw(`https://friend.aicoworkerr.si/?via=${via}`, { 'user-agent': 'LinkedInBot/1.0' });
    assert.equal(((await call('GET', '/api/items/' + id, undefined, t2)).body.page_views || []).length, 0, 'link previews are not people');
    await raw(`https://friend.aicoworkerr.si/?via=${via}`, human); await raw(`https://friend.aicoworkerr.si/?via=${via}`, human);
    const card = (await call('GET', '/api/items/' + id, undefined, t2)).body;
    assert.equal(card.page_views.length, 1, 'a reload is not a second visit');
    await call('PUT', '/api/items/' + id, { ...card, page_views: [] }, t2);
    assert.equal((await call('GET', '/api/items/' + id, undefined, t2)).body.page_views.length, 1, 'the app cannot wipe it');
    assert.ok((await call('GET', '/api/page', undefined, t2)).body.views_30d >= 3);
    assert.equal((await call('POST', '/api/page/link', { item_id: 'nope-nope-1' }, t2)).status, 404);
    assert.equal((await call('POST', '/api/page/link', { item_id: id })).status, 404, 'not your card');
    // the published page is the portfolio answer on job forms (once the address is live)
    env.ORBIT_PAGES_LIVE = '1';
    assert.equal((await call('GET', '/api/jobs/profile', undefined, t2)).body.profile.portfolio, 'https://friend.aicoworkerr.si');
    delete env.ORBIT_PAGES_LIVE;

    // paid in Razorpay but the tab closed: Orbit asks Razorpay and unlocks the page
    const t3 = (await call('POST', '/api/signup', { email: 'friend3@example.com', password: 'friend password 3' }, null, { 'cf-connecting-ip': '8.8.9.3' })).body.token;
    await call('PUT', '/api/resume', { resume: { name: 'Third', headline: 'Designer', contact: [], skills: [], experience: [], projects: [], education: [] } }, t3);
    const o3 = await call('POST', '/api/page/order', {}, t3);
    assert.equal((await call('GET', '/api/page', undefined, t3)).body.pay.paid, false);
    rzp.paid[o3.body.order_id] = true;
    assert.equal((await call('GET', '/api/page', undefined, t3)).body.pay.paid, true);
    assert.equal((await call('PUT', '/api/page', { handle: 'third', published: true }, t3)).status, 200);
  } finally { delete env.ORBIT_SIGNUP; delete env.RAZORPAY_KEY_ID; delete env.RAZORPAY_KEY_SECRET; delete env.ORBIT_PAGES_LIVE; }
});
