// Public pages: every Orbit user can publish a portfolio page at <handle>.aicoworkerr.si
// (and at /p/<handle> on the API host, which works before the wildcard DNS exists).
// The page is built from the user's master resume plus a few page-only fields. Nothing is shown
// until the user publishes, phone numbers are never shown, and the email only if they say so.

import crypto from 'node:crypto';
import { isOwner } from './pipeline.mjs';

export const RESERVED = new Set(('www app api orbit admin root mail email smtp imap pop ftp blog docs help support status ' +
  'login signup sign-in account billing pay payments static cdn assets img images dev test staging beta demo ' +
  'about contact jobs hire careers team pricing terms privacy security abuse legal news press store shop market ' +
  'marketplace radar writer builder patch mingle relay penny grow bridge inbox chief browser outreach agents agent coworker coworkers ai p page pages me you somebody null undefined').split(/\s+/));

export const HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
export const PAGE_DEFAULTS = { handle: '', published: false, open_to_work: false, show_email: false, email: '', bio: '', links: [], theme: 'paper', photo: '', work: [] };

const str = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const imgUrl = (u) => { const x = httpUrl(String(u || '').trim()); return x && x.startsWith('https://') ? x : ''; }; // the page only loads https images
const httpUrl = (u) => { try { const x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u); return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? x.href : null; } catch { return null; } };

export function handleError(h) {
  if (!h) return 'Pick a name for your page.';
  if (!HANDLE_RE.test(h)) return 'Use 3 to 30 letters, numbers or dashes, starting and ending with a letter or number.';
  if (h.includes('--')) return 'No double dashes, please.';
  if (RESERVED.has(h)) return 'That name is kept for the site. Try another.';
  return null;
}

export function cleanPage(input = {}, prev = PAGE_DEFAULTS) {
  const v = { ...PAGE_DEFAULTS, ...prev, ...input };
  const email = str(v.email, 200).toLowerCase();
  return {
    handle: str(v.handle, 40).toLowerCase(),
    published: !!v.published,
    open_to_work: !!v.open_to_work,
    show_email: !!v.show_email,
    email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : '',
    bio: String(v.bio ?? '').trim().slice(0, 600),
    links: (Array.isArray(v.links) ? v.links : String(v.links || '').split(/\n/)).map((l) => httpUrl(str(l, 300))).filter(Boolean).slice(0, 6),
    theme: v.theme === 'ink' ? 'ink' : 'paper',
    photo: imgUrl(v.photo),
    // featured work: title, a link, one line, an optional picture
    work: (Array.isArray(v.work) ? v.work : []).map((w) => ({ title: str(w?.title, 80), url: httpUrl(str(w?.url, 300)) || '', text: str(w?.text, 240), image: imgUrl(w?.image) }))
      .filter((w) => w.title).slice(0, 6),
  };
}

export const pageDomain = (cfg) => String(cfg.pageDomain || 'aicoworkerr.si').toLowerCase();
export const pageUrl = (cfg, handle) => `https://${handle}.${pageDomain(cfg)}`;

/* "riya.aicoworkerr.si" -> "riya"; the bare domain and www are not pages */
export function handleFromHost(host, domain) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '');
  if (!h.endsWith('.' + domain)) return null;
  const sub = h.slice(0, -(domain.length + 1));
  if (!sub || sub.includes('.') || sub === 'www') return null;
  return sub;
}

/* the resume's contact lines, sorted into links and plain text; phone numbers are dropped */
function contactBits(resume, page) {
  const links = [], text = [];
  for (const c of resume.contact || []) {
    const s = str(c, 120);
    if (!s) continue;
    if ((s.replace(/\D/g, '').length >= 7 && !/[a-z]{3,}\./i.test(s)) || /^\+?\d[\d\s().-]{6,}$/.test(s)) continue; // phone
    if (/@/.test(s)) continue;                                                                              // email: only via show_email
    const u = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(s) ? httpUrl(s) : null;
    if (u) links.push(u); else text.push(s);
  }
  for (const l of page.links) if (!links.includes(l)) links.push(l);
  return { links: links.slice(0, 8), text: text.slice(0, 3) };
}
const linkLabel = (u) => { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/$/, '')).slice(0, 48); };

export function renderPage(resume, page, { url, home = 'https://aicoworkerr.si/', looking = [] } = {}) {
  const r = resume || {};
  const name = str(r.name, 80) || page.handle;
  const headline = str(r.headline, 160);
  const about = page.bio || str(r.summary, 900);
  const { links, text } = contactBits(r, page);
  const desc = (headline ? headline + '. ' : '') + about;
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'ProfilePage', url, mainEntity: { '@type': 'Person', name, description: headline || undefined, url, sameAs: links.length ? links : undefined } }).replace(/</g, '\\u003c');
  const sec = (title, body) => body ? `<section><h2>${title}</h2>${body}</section>` : '';
  const skills = (r.skills || []).map((s) => `<div class="sk"><b>${esc(s.label)}</b><p>${String(s.items || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</p></div>`).join('');
  const exp = (r.experience || []).map((e) => `<article><header><h3>${esc(e.role)}${e.org ? ` <em>· ${esc(e.org)}</em>` : ''}</h3>${e.when ? `<time>${esc(e.when)}</time>` : ''}</header>${(e.bullets || []).length ? `<ul>${e.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</article>`).join('');
  const proj = (r.projects || []).map((p) => `<article><h3>${esc(p.name)}</h3>${p.text ? `<p>${esc(p.text)}</p>` : ''}</article>`).join('');
  const edu = (r.education || []).filter((e) => e.degree || e.school).map((e) => `<article><header><h3>${esc(e.degree)}${e.school ? ` <em>· ${esc(e.school)}</em>` : ''}</h3>${e.when ? `<time>${esc(e.when)}</time>` : ''}</header></article>`).join('');
  const mail = page.show_email && page.email ? `mailto:${page.email}` : '';
  const work = (page.work || []).map((w) => `<article class="wk">${w.image ? `<img src="${esc(w.image)}" alt="" loading="lazy">` : ''}<div><h3>${w.url ? `<a href="${esc(w.url)}" target="_blank" rel="noopener">${esc(w.title)} ↗</a>` : esc(w.title)}</h3>${w.text ? `<p>${esc(w.text)}</p>` : ''}</div></article>`).join('');
  const seeks = page.open_to_work && looking.length ? `<p class="seek">Looking for ${esc(looking.slice(0, 3).join(', '))} roles</p>` : '';
  return `<!doctype html>
<html lang="en" data-theme="${page.theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}${headline ? ' · ' + esc(headline.slice(0, 60)) : ''}</title>
<meta name="description" content="${esc(desc.slice(0, 160))}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="profile"><meta property="og:title" content="${esc(name)}"><meta property="og:description" content="${esc(desc.slice(0, 200))}"><meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="summary">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap">
<script type="application/ld+json">${ld}</script>
<style>
:root{--bg:#F3EFE6;--card:#FBF8F2;--ink:#1C1A16;--ink2:#3E3A32;--muted:#6B6457;--line:#DDD5C5;--acc:#C2410C;--good:#15803D;
--serif:'Instrument Serif',Georgia,serif;--sans:'IBM Plex Sans',system-ui,sans-serif;--mono:'IBM Plex Mono',ui-monospace,monospace}
[data-theme=ink]{--bg:#15130F;--card:#1E1B16;--ink:#EDE7DA;--ink2:#CFC6B4;--muted:#A79D8A;--line:#2C2820;--acc:#F97316;--good:#4ADE80}
@media (prefers-color-scheme:dark){[data-theme=paper]{--bg:#15130F;--card:#1E1B16;--ink:#EDE7DA;--ink2:#CFC6B4;--muted:#A79D8A;--line:#2C2820;--acc:#F97316;--good:#4ADE80}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:400 16px/1.6 var(--sans)}
a{color:inherit;text-underline-offset:3px}a:focus-visible{outline:2px solid var(--acc);outline-offset:3px;border-radius:4px}
.wrap{max-width:760px;margin:0 auto;padding:56px 22px 40px}
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;font:500 .78rem var(--mono);color:var(--muted);margin-bottom:56px}
.top a{text-decoration:none}.top a:hover{color:var(--ink)}
.badge{display:inline-flex;align-items:center;gap:7px;font:500 .76rem var(--mono);color:var(--good);border:1px solid color-mix(in srgb,var(--good) 40%,var(--line));padding:5px 11px;border-radius:999px;margin-bottom:18px}
.badge i{width:7px;height:7px;border-radius:50%;background:var(--good)}
.hero{display:flex;gap:22px;align-items:flex-start}.hero>div{min-width:0}
.photo{width:96px;height:96px;border-radius:50%;object-fit:cover;border:1px solid var(--line);flex:none;margin-top:6px}
.seek{margin:-8px 0 18px;font-size:.92rem;color:var(--good)}
.wk{display:grid;grid-template-columns:120px 1fr;gap:16px;align-items:start}.wk:not(:has(img)){grid-template-columns:1fr}
.wk img{width:120px;aspect-ratio:4/3;object-fit:cover;border-radius:10px;border:1px solid var(--line)}
.wk h3 a{text-decoration:none}.wk h3 a:hover{text-decoration:underline}
h1{font:400 clamp(2.6rem,8vw,4.2rem)/1 var(--serif);letter-spacing:-.01em;margin:0 0 14px}
.head{font-size:1.12rem;color:var(--ink2);margin:0 0 18px;max-width:60ch}
.meta{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:.9rem;color:var(--muted);margin:0 0 26px}
.links{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
.links a{font:500 .82rem var(--mono);text-decoration:none;border:1px solid var(--line);background:var(--card);padding:8px 12px;border-radius:10px;min-height:36px;display:inline-flex;align-items:center}
.links a:hover{border-color:var(--ink)}.links a.cta{background:var(--ink);color:var(--bg);border-color:var(--ink)}
section{margin-top:52px}
h2{font:500 .74rem var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin:0 0 16px;padding-bottom:10px;border-bottom:1px solid var(--line)}
.about{font-size:1.05rem;color:var(--ink2);white-space:pre-line;margin:0}
article{padding:16px 0;border-bottom:1px solid var(--line)}article:last-child{border-bottom:0}
article header{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline}
h3{font:600 1rem/1.4 var(--sans);margin:0}h3 em{font-style:normal;font-weight:400;color:var(--ink2)}
time{font:400 .8rem var(--mono);color:var(--muted)}
article p{margin:6px 0 0;color:var(--ink2)}
ul{margin:8px 0 0;padding-left:18px;color:var(--ink2)}li{margin:4px 0}
.sk{display:grid;grid-template-columns:150px 1fr;gap:6px 18px;padding:10px 0;border-bottom:1px solid var(--line)}.sk:last-child{border-bottom:0}
.sk b{font-weight:600;font-size:.92rem}.sk p{margin:0;display:flex;flex-wrap:wrap;gap:6px}
.sk span{font-size:.84rem;background:var(--card);border:1px solid var(--line);padding:2px 9px;border-radius:999px}
.certs{color:var(--ink2);margin:0}
footer{margin-top:72px;padding-top:20px;border-top:1px solid var(--line);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:.84rem;color:var(--muted)}
footer a{color:var(--ink)}
@media (max-width:560px){.wrap{padding-top:32px}.top{margin-bottom:36px}.sk{grid-template-columns:1fr}.photo{width:72px;height:72px}.wk{grid-template-columns:88px 1fr}.wk img{width:88px}}
@media print{.top,footer,.links a.cta{display:none}body{background:#fff;color:#000}}
</style>
</head>
<body>
<div class="wrap">
<div class="top"><a href="${esc(home)}">Orbit</a><span>${esc(new URL(url).host)}</span></div>
<main>
<div class="hero">${page.photo ? `<img class="photo" src="${esc(page.photo)}" alt="${esc(name)}">` : ''}<div>
${page.open_to_work ? '<p class="badge"><i></i>Open to work</p>' : ''}
<h1>${esc(name)}</h1>
${headline ? `<p class="head">${esc(headline)}</p>` : ''}
${seeks}</div></div>
${text.length ? `<p class="meta">${text.map((t) => `<span>${esc(t)}</span>`).join('')}</p>` : ''}
${links.length || mail ? `<p class="links">${mail ? `<a class="cta" href="${esc(mail)}">Email ${esc(name.split(' ')[0])}</a>` : ''}${links.map((l) => `<a href="${esc(l)}" rel="me noopener" target="_blank">${esc(linkLabel(l))} ↗</a>`).join('')}</p>` : ''}
${sec('About', about ? `<p class="about">${esc(about)}</p>` : '')}
${sec('Selected work', work)}
${sec('Experience', exp)}
${sec('Projects', proj)}
${sec('Skills', skills)}
${sec('Education', edu)}
${sec('Certifications', r.certs ? `<p class="certs">${esc(r.certs)}</p>` : '')}
</main>
<footer><span>© ${new Date().getUTCFullYear()} ${esc(name)}</span><span>Made with <a href="${esc(home)}">Orbit</a>. Make your own page.</span></footer>
</div>
</body>
</html>`;
}

export const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'public, max-age=300',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

const notFoundHtml = (home) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>No page here yet</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F3EFE6;color:#1C1A16;font:16px/1.6 system-ui,sans-serif;text-align:center;padding:24px}a{color:#C2410C}@media (prefers-color-scheme:dark){body{background:#15130F;color:#EDE7DA}a{color:#F97316}}</style></head>
<body><main><h1 style="font-weight:500">No page here yet</h1><p>This name is free. <a href="${esc(home)}">Make your own page with Orbit</a>.</p></main></body></html>`;

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|slack|skype|embedly|quora|pinterest|vkshare|w3c|lighthouse|headless|curl|wget|python|axios|node-fetch|go-http/i;
const today = () => new Date().toISOString().slice(0, 10);
/* count a real visit; if it came through an application link, put it on that job's card */
async function countView(repo, uid, via, ua) {
  if (!ua || BOT.test(ua)) return;
  const st = await repo.getSetting(uid, 'page_stats', { days: {} });
  const d = today(); st.days = Object.fromEntries(Object.entries({ ...st.days, [d]: (st.days?.[d] || 0) + 1 }).sort().slice(-60));
  await repo.setSetting(uid, 'page_stats', st);
  if (!via) return;
  const refs = await repo.getSetting(uid, 'page_refs', {}); const itemId = refs[String(via).slice(0, 16)];
  if (!itemId) return;
  const it = await repo.get(uid, itemId); if (!it) return;
  const views = Array.isArray(it.page_views) ? it.page_views : [];
  if (views[0] && Date.now() - Date.parse(views[0]) < 30 * 60_000) return; // one visit, not every reload
  await repo.patchServer(uid, itemId, { page_views: [new Date().toISOString(), ...views].slice(0, 50) });
}

/* The public page for a handle: { status, html }. */
export async function servePage({ repo, cfg }, handle, { url, via = '', ua = '' } = {}) {
  const home = String(cfg.portfolioUrl || 'https://aicoworkerr.si').replace(/\/$/, '') + '/';
  const h = String(handle || '').toLowerCase();
  if (handleError(h)) return { status: 404, html: notFoundHtml(home) };
  const uid = await repo.userByPageHandle(h);
  const page = uid != null ? cleanPage(await repo.getSetting(uid, 'page', {})) : null;
  if (!page || !page.published || page.handle !== h) return { status: 404, html: notFoundHtml(home) };
  const resume = await repo.getResume(uid);
  if (!resume?.name) return { status: 404, html: notFoundHtml(home) };
  const prefs = page.open_to_work ? await repo.getSetting(uid, 'job_prefs', null) : null;
  try { await countView(repo, uid, via, ua); } catch { /* a count must never break the page */ }
  return { status: 200, html: renderPage(resume, page, { url: url || pageUrl(cfg, h), home, looking: prefs?.roles || [] }) };
}

/* ---------------- ₹100 once to publish (Razorpay) ---------------- */
export const pagePrice = (cfg) => Math.max(0, Math.round(Number(cfg.pagePrice ?? 10000))); // paise
const payReady = (cfg) => !!(cfg.razorpayKeyId && cfg.razorpaySecret);
const rzp = async (cfg, path, body) => {
  const r = await (cfg.fetchImpl || fetch)('https://api.razorpay.com/v1' + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: 'Basic ' + Buffer.from(`${cfg.razorpayKeyId}:${cfg.razorpaySecret}`).toString('base64'), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('Payment service: ' + (d.error?.description || r.status)); e.status = 502; throw e; }
  return d;
};
const sigOk = (secret, orderId, paymentId, sig) => {
  const want = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  const got = String(sig || '');
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
};
async function paidState(repo, cfg, uid) {
  if (!pagePrice(cfg) || (await isOwner(repo, uid))) return { paid: true, free: true };
  let paid = await repo.getSetting(uid, 'page_paid', null);
  // paid but the tab closed before Orbit heard back: ask Razorpay about the open order
  const open = !paid && payReady(cfg) ? await repo.getSetting(uid, 'page_order', null) : null;
  if (open?.id) {
    try {
      const ps = await rzp(cfg, `/orders/${encodeURIComponent(open.id)}/payments`);
      const ok = (ps.items || []).find((x) => ['captured', 'authorized'].includes(x.status) && x.amount >= open.amount);
      if (ok) { paid = { at: new Date().toISOString(), order_id: open.id, payment_id: ok.id, amount: ok.amount }; await repo.setSetting(uid, 'page_paid', paid); await repo.setSetting(uid, 'page_order', null); }
    } catch { /* try again next time */ }
  }
  return { paid: !!paid, free: false };
}
const viewsOf = (st) => { const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10); return Object.entries(st?.days || {}).filter(([d]) => d >= since).reduce((a, [, n]) => a + n, 0); };

/* /api/page: read and change your own page */
export async function pageRoute({ repo, cfg }, { p, M, uid, json }) {
  if (!p.startsWith('/api/page')) return null;
  const payInfo = async () => ({ ...(await paidState(repo, cfg, uid)), price: pagePrice(cfg) / 100, ready: payReady(cfg) });

  if (p === '/api/page/order' && M === 'POST') {
    const st = await paidState(repo, cfg, uid);
    if (st.paid) return { status: 200, body: { paid: true } };
    if (!payReady(cfg)) return { status: 503, body: { error: 'Payments are not switched on yet. Try again soon.' } };
    const page = cleanPage(await repo.getSetting(uid, 'page', {}));
    try {
      const o = await rzp(cfg, '/orders', { amount: pagePrice(cfg), currency: 'INR', receipt: `page-${uid}-${Date.now()}`.slice(0, 40), notes: { purpose: 'Orbit page', user: String(uid), handle: page.handle } });
      await repo.setSetting(uid, 'page_order', { id: o.id, amount: o.amount, at: new Date().toISOString() });
      const u = await repo.userById(uid);
      return { status: 200, body: { key_id: cfg.razorpayKeyId, order_id: o.id, amount: o.amount, currency: 'INR', name: 'Orbit', description: page.handle ? `Your page at ${page.handle}.${pageDomain(cfg)}` : 'Your Orbit page', email: u?.email || '' } };
    } catch (e) { return { status: e.status || 502, body: { error: e.message } }; }
  }
  if (p === '/api/page/pay' && M === 'POST') {
    const b = await json(); const open = await repo.getSetting(uid, 'page_order', null);
    if (!payReady(cfg)) return { status: 503, body: { error: 'Payments are not switched on yet.' } };
    if (!open?.id || b.razorpay_order_id !== open.id) return { status: 400, body: { error: 'That payment is not for this page. If money was taken, write to us and we will sort it out.' } };
    if (!sigOk(cfg.razorpaySecret, open.id, String(b.razorpay_payment_id || ''), b.razorpay_signature)) return { status: 400, body: { error: 'Could not confirm that payment.' } };
    await repo.setSetting(uid, 'page_paid', { at: new Date().toISOString(), order_id: open.id, payment_id: String(b.razorpay_payment_id), amount: open.amount });
    await repo.setSetting(uid, 'page_order', null);
    return { status: 200, body: { paid: true } };
  }
  /* a link to your page for one application: when someone opens it, that job card says so */
  if (p === '/api/page/link' && M === 'POST') {
    const b = await json(); const it = b.item_id ? await repo.get(uid, String(b.item_id)) : null;
    if (!it) return { status: 404, body: { error: 'not found' } };
    const page = cleanPage(await repo.getSetting(uid, 'page', {}));
    if (!page.handle || !page.published) return { status: 409, body: { error: 'Publish your page first (More → My page).' } };
    const refs = await repo.getSetting(uid, 'page_refs', {});
    let code = Object.keys(refs).find((k) => refs[k] === it.id);
    if (!code) { code = crypto.randomBytes(5).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || String(Date.now() % 1e6); refs[code] = it.id; await repo.setSetting(uid, 'page_refs', Object.fromEntries(Object.entries(refs).slice(-500))); }
    const base = cfg.pagesLive ? pageUrl(cfg, page.handle) : `/p/${page.handle}`;
    return { status: 200, body: { url: `${base}/?via=${code}`, views: (it.page_views || []).length } };
  }
  if (p !== '/api/page') return { status: 404, body: { error: 'not found' } };

  if (M === 'GET') {
    const page = cleanPage(await repo.getSetting(uid, 'page', {}));
    const resume = await repo.getResume(uid);
    return { status: 200, body: { page, url: page.handle ? pageUrl(cfg, page.handle) : null, preview: page.handle ? `/p/${page.handle}` : null, domain: pageDomain(cfg), live: !!cfg.pagesLive, resume: !!resume?.name, pay: await payInfo(), views_30d: viewsOf(await repo.getSetting(uid, 'page_stats', null)) } };
  }
  if (M === 'PUT') {
    const prev = cleanPage(await repo.getSetting(uid, 'page', {}));
    const page = cleanPage(await json(), prev);
    if (page.handle !== prev.handle || page.published) {
      const err = handleError(page.handle);
      if (err) return { status: 400, body: { error: err } };
      const owner = await repo.userByPageHandle(page.handle);
      if (owner != null && String(owner) !== String(uid)) return { status: 409, body: { error: 'Someone already has that name. Try another.' } };
    }
    if (page.published && !(await repo.getResume(uid))?.name) return { status: 400, body: { error: 'Add your resume first (Resume → Import). The page is built from it.' } };
    if (page.show_email && !page.email) return { status: 400, body: { error: 'Add the email to show, or turn off "Show my email".' } };
    if (page.published && !prev.published && !(await paidState(repo, cfg, uid)).paid) {
      await repo.setSetting(uid, 'page', { ...page, published: false });
      await repo.setSetting(uid, 'page_handle', page.handle); // the name is held while they pay
      return { status: 402, body: { error: `Publishing costs ₹${pagePrice(cfg) / 100} once. Your changes are saved.`, need_payment: true } };
    }
    await repo.setSetting(uid, 'page', page);
    await repo.setSetting(uid, 'page_handle', page.handle);
    return { status: 200, body: { page, url: page.handle ? pageUrl(cfg, page.handle) : null, preview: page.handle ? `/p/${page.handle}` : null, domain: pageDomain(cfg), live: !!cfg.pagesLive, pay: await payInfo() } };
  }
  return { status: 405, body: { error: 'method not allowed' } };
}
