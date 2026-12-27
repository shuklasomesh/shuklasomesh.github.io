// /build/ : for someone who wants a thing made. The form comes first; what they send lands in the app as a task on top.
// Also reached as somesh.aicoworkerr.si/build/ (the Worker serves the same page under that name).
import { layout } from './templates.mjs';
import { esc } from './markdown.mjs';

const CSS = `
.bp{padding-block:44px 0}.bp-top{display:grid;gap:36px 64px;align-items:start}@media(min-width:940px){.bp-top{grid-template-columns:minmax(0,1fr) 440px}}
.bp-me{width:104px;height:104px;border-radius:26px;display:block;margin:0 0 20px}
.bp h1{font-family:var(--f-display);font-weight:800;letter-spacing:-.045em;line-height:.98;font-size:clamp(2.6rem,6.4vw,4.5rem);margin:0 0 20px;text-wrap:balance}
.bp .lede{font-size:1.16rem;color:var(--ink-2);margin:0 0 28px;max-width:33em;text-wrap:pretty}
.bp-what{list-style:none;margin:0;padding:0;border-top:1px solid var(--line-strong)}.bp-what li{padding:16px 0;border-bottom:1px solid var(--line-strong);display:grid;gap:2px}.bp-what b{font-family:var(--f-display);font-size:1.16rem;letter-spacing:-.015em}.bp-what span{color:var(--ink-2)}
.bp form{border:1px solid var(--line-strong);background:var(--surface);border-radius:22px;padding:26px;display:grid;gap:16px}.bp form h2{font-family:var(--f-display);font-weight:800;letter-spacing:-.025em;font-size:1.5rem;line-height:1.1;margin:0}
.bp label{display:block;font-weight:600;font-size:1rem}.bp label span{display:block;margin-bottom:5px}.bp :is(input,textarea,select){width:100%;min-height:48px;padding:10px 13px;border:1px solid var(--muted);border-radius:12px;background:var(--bg);color:var(--ink);font:400 1rem/1.5 var(--f-body)}.bp textarea{min-height:132px;resize:vertical}
.bp .two{display:grid;gap:16px}@media(min-width:460px){.bp .two{grid-template-columns:1fr 1fr}}
.bp form .btn{min-height:50px;justify-content:center;font-size:1.02rem;cursor:pointer}.bp form .btn:disabled{opacity:.65;cursor:progress}.bp .err{margin:0;color:var(--ink);font-weight:600;border-left:4px solid var(--warn);padding-left:10px}.bp .err:empty{display:none}.bp form small{color:var(--muted);font-size:.94rem;line-height:1.5}.trap{position:absolute;left:-9999px}
.bp h2.s{font-family:var(--f-display);font-weight:800;letter-spacing:-.035em;line-height:1.05;font-size:clamp(1.8rem,4vw,2.7rem);margin:0 0 26px;text-wrap:balance}.bp section{margin-top:84px}
.sm{list-style:none;margin:0;padding:0;border-top:1px solid var(--line-strong)}.sm li{display:grid;gap:10px 40px;align-items:center;padding:20px 0;border-bottom:1px solid var(--line-strong)}@media(min-width:700px){.sm li{grid-template-columns:minmax(0,1fr) auto}}.sm h3{font-family:var(--f-display);font-weight:800;letter-spacing:-.02em;font-size:1.3rem;line-height:1.2;margin:0 0 4px}.sm p{margin:0;color:var(--ink-2);max-width:42em}.sm button{justify-self:start;min-height:46px;padding:0 18px;border:1px solid var(--muted);border-radius:12px;background:transparent;color:var(--ink);font:600 1rem/1 var(--f-body);cursor:pointer}.sm button:hover{border-color:var(--ink)}.sm-n{margin:18px 0 0;color:var(--ink-2)}.sm-n a{color:var(--accent);text-underline-offset:3px;display:inline-block;padding:6px 0}.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.pf{display:grid;gap:44px}.pf article{display:grid;gap:14px 40px;align-items:center}@media(min-width:800px){.pf article{grid-template-columns:1.25fr 1fr}.pf article:nth-child(even) a.sh{order:2}}
.pf a.sh{display:block;border:1px solid var(--line-strong);border-radius:16px;overflow:hidden;line-height:0}.pf img{width:100%;height:auto}.pf h3{font-family:var(--f-display);font-weight:800;letter-spacing:-.025em;font-size:1.5rem;line-height:1.15;margin:0 0 8px}.pf p{margin:0 0 10px;color:var(--ink-2)}.pf p a{color:var(--accent);text-underline-offset:3px;display:inline-block;padding:4px 0}
.go{list-style:none;counter-reset:g;margin:0;padding:0;display:grid;gap:26px 36px}@media(min-width:800px){.go{grid-template-columns:repeat(4,1fr)}}.go li{counter-increment:g;border-top:3px solid var(--ink);padding-top:14px}.go b{display:block;font-family:var(--f-display);font-size:1.12rem;letter-spacing:-.015em;margin-bottom:4px}.go b::before{content:counter(g) ". "}.go span{color:var(--ink-2)}
`;
// small things with a clear end. A press fills the form, so nobody starts from an empty box
const SMALL = [
  ['Take payments with Razorpay', 'Order, checkout, and a check on the server before anything unlocks. Tested with a real small payment before you go live.', 'I need Razorpay payments added to my site. It is built with '],
  ['Fix the bug nobody could fix', 'I make it happen again, find out why, repair it and add a test so it stays repaired.', 'Something on my site or app is broken. What happens: '],
  ['Connect two tools you copy between', 'A form, a mailbox, a sheet, a CRM. When a step fails you get a message, so nothing goes missing quietly.', 'I copy data by hand from one tool to another. From: '],
  ['A chat that answers from your own pages', 'It answers from what you give it. When it does not know, it says so and passes the person to you.', 'I want a chat on my site that answers questions about '],
  ['Repair what keeps people off your site', 'Look at your site first, free. I do the list and we look again together.', 'Please repair my website. The address is '],
];
const PROOF = [
  ['teamvow', 690, 'https://teamvow.embarko.app', 'Five agents that check a team\'s day', 'Teamvow compares each daily report with the real commits, tasks and meetings, then says who is blocked. The demo is open: ask it something.', 'Open Teamvow'],
  ['shikshasync', 800, 'https://shikshasync.in', 'A school that tells parents by WhatsApp', 'ShikshaSync takes attendance, messages parents and helps students study, in Hindi and English. A government school with 200+ students uses it every school day.', 'Open ShikshaSync'],
  ['automation-galaxy', 810, 'https://automation-galaxy-by-som-three.vercel.app/', 'Automations you can press', 'Working n8n flows for recruitment, education, online shops and voice. The recruitment one runs from start to finish while you watch.', 'Try the automations'],
];
export function buildPage(cfg) {
  const body = `<main class="bp"><div class="wrap"><div class="bp-top"><div>
<h1>Tell me what you want built.</h1>
<img class="bp-me" src="/img/somesh.jpg" alt="Somesh Shukla" width="640" height="640"><p class="lede">I'm Somesh. I build AI agents, automations and the software around them, and I run my own products on the same code. You talk to the person who writes it.</p>
<ul class="bp-what"><li><b>Agents that finish a job</b><span>They read, decide and prepare the work. A person still approves what goes out.</span></li>
<li><b>Automations between your tools</b><span>WhatsApp, Gmail, Sheets, your CRM, n8n. The copying and pasting stops.</span></li>
<li><b>Web apps and backends</b><span>Java, Spring Boot, React. Logins, payments that never charge twice, reports.</span></li></ul></div>
<form id="req" novalidate aria-labelledby="req-t"><h2 id="req-t">What do you need?</h2>
<label><span>The work, in your own words</span><textarea name="job" maxlength="1500" required placeholder="We get 60 enquiries a day on WhatsApp and answer each one by hand…"></textarea></label>
<label><span>What it must connect to (optional)</span><input name="note" maxlength="600" placeholder="Google Sheets, Tally, Shopify"></label>
<div class="two"><label><span>Budget (optional)</span><input name="budget" maxlength="60" placeholder="If you have one in mind"></label>
<label><span>When</span><select name="when"><option>No hurry</option><option>This month</option><option>This week</option></select></label></div>
<div class="two"><label><span>Your name</span><input name="name" maxlength="80" autocomplete="name" required></label><label><span>Email or phone</span><input name="contact" maxlength="120" autocomplete="email" required></label></div>
<label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
<p class="err" role="alert"></p><button class="btn a">Send it to Somesh</button><small>It goes to me only. No newsletter, no sales team.</small></form></div>
<section aria-labelledby="sm-t"><h2 class="s" id="sm-t">Start with something small</h2><ul class="sm">${SMALL.map(([t, p, s]) => `<li><div><h3>${esc(t)}</h3><p>${esc(p)}</p></div><button type="button" data-start="${esc(s)}">Ask for this<span class="vh">: ${esc(t)}</span></button></li>`).join('')}</ul><p class="sm-n">Not sure what is wrong with your site? <a href="https://aicoworkerr.si/check/">Look at it now</a>, no account.</p></section>
<section aria-labelledby="pf-t"><h2 class="s" id="pf-t">Made by me, running now</h2><div class="pf">${PROOF.map(([img, h, url, t, p, go]) => `<article><a class="sh" href="${url}" target="_blank" rel="noopener" aria-label="${esc(go)}"><img src="/img/${img}.jpg" alt="${esc(t)}" width="1440" height="${h}" loading="lazy"></a><div><h3>${esc(t)}</h3><p>${esc(p)}</p><p><a href="${url}" target="_blank" rel="noopener">${esc(go)} ↗</a></p></div></article>`).join('')}</div></section>
<section aria-labelledby="go-t"><h2 class="s" id="go-t">How it goes</h2><ol class="go"><li><b>You describe it</b><span>Use the form. Rough is fine.</span></li><li><b>I ask what is missing</b><span>Where the data lives, who checks it, what must never happen.</span></li><li><b>You get it in writing</b><span>What I will build, what I won't, and the price. Then you decide.</span></li><li><b>You use a small version first</b><span>One real case working end to end, before the rest is built.</span></li></ol></section>
<section class="cta" aria-labelledby="ct"><h2 id="ct">Rather look around first?</h2><p>The portfolio has the code, the live sites and how I work.</p><div class="row"><a class="btn a" href="/somesh/">See the portfolio</a><a class="btn b" href="mailto:${esc(cfg.email)}?subject=${encodeURIComponent('I want something built')}">Email me instead</a></div></section>
</div></main><script type="module">
for (const x of document.querySelectorAll('[data-start]')) x.onclick = () => { const t = document.querySelector('#req [name=job]'); if (!t) return; if (!t.value.trim() || [...document.querySelectorAll('[data-start]')].some((y) => y.dataset.start.trim() === t.value.trim())) t.value = x.dataset.start; t.scrollIntoView({ block: 'center' }); t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); };
const f = document.querySelector('#req'), err = f.querySelector('.err'), b = f.querySelector('button');
try { const j = sessionStorage.getItem('job'); if (j && !f.elements.job.value) { f.elements.job.value = j.slice(0, 1500); sessionStorage.removeItem('job'); f.scrollIntoView({ block: 'start' }); f.elements.name.focus({ preventScroll: true }); } } catch {}
f.onsubmit = async (e) => {
  e.preventDefault(); err.textContent = ''; const v = Object.fromEntries(new FormData(f)); const miss = !v.job.trim() ? 'job' : !v.name.trim() ? 'name' : !v.contact.trim() ? 'contact' : '';
  if (miss) { err.textContent = { job: 'Say what you need, even one line.', name: 'Add your name.', contact: 'Add an email or phone number, so I can answer.' }[miss]; return f.elements[miss].focus(); }
  b.disabled = true; b.textContent = 'Sending';
  try {
    const base = (await (await fetch('/orbit/config.json')).json()).api.replace(/\\/+$/, '');
    const r = await fetch(base + '/api/hire/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...v, from: 'build' }) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error);
    const d = document.createElement('div'); d.setAttribute('role', 'status'); d.tabIndex = -1; const h = document.createElement('h2'); h.textContent = 'I have it.'; const p = document.createElement('p'); p.textContent = 'I will read it myself and reply to ' + v.contact + '.'; d.append(h, p); f.replaceChildren(d); d.focus();
  } catch (x) { err.textContent = x.message && !/fetch|JSON|network/i.test(x.message) ? x.message : 'That did not go through. Try again, or use the email link further down.'; b.disabled = false; b.textContent = 'Send it to Somesh'; }
};
</script>`;
  const U = cfg.url; const ld = [{ '@context': 'https://schema.org', '@type': 'Service', name: 'AI agents, automations and web apps, built to order', url: U + '/build/', provider: { '@type': 'Person', '@id': U + '/somesh/#person', name: cfg.name, url: U + '/somesh/' }, areaServed: 'Worldwide', serviceType: 'Custom software development' }];
  return layout(cfg, { title: 'Get an AI agent, automation or app built · ' + cfg.name, ogTitle: 'Tell me what you want built.', description: 'Somesh Shukla builds AI agents, automations and web apps for small teams. Describe the work and get a written plan with a price before anything starts.', path: '/build/', body, ld }).replace('</head>', `<style>${CSS}</style></head>`);
}
