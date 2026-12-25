// The front of the app: write an idea, and the coworkers pass it on. This file shows the box, the line and what each one made.
// The work is on the server (orbit-server/idea.mjs) and goes on when this page is closed.
import { extractUrls, parseDue, parseRemind } from './triage.js';
const STEPS = [['site', 'patch', 'Patch', 'your website'], ['make', 'builder', 'Builder', 'first version'], ['people', 'radar', 'Radar', 'people who need it'], ['creators', 'radar', 'Radar', 'creators'], ['job', 'orbit', 'Orbit', 'jobs'], ['words', 'writer', 'Writer', 'messages and posts']];
const TRY = ['Find creators for my website: ', 'An app where a tiffin owner counts tomorrow\'s boxes. Get me users', 'Mujhe backend developer ki job chahiye'];
const POST = /(linkedin\.com|lnkd\.in|instagram\.com|youtube\.com|youtu\.be|threads\.|x\.com|twitter\.com|facebook\.com|greenhouse|lever\.co|ashbyhq|smartrecruiters)/i;

const words = (t) => extractUrls(t).reduce((s, u) => s.replace(u, ' '), t).split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
/* a wish for something new, in English or Hinglish. "An app that counts tomorrow's boxes" names a day and is still no reminder */
const WISH = /\b(apps?|websites?|sites?|pages?|tools?|bots?|games?|idea|start ?up|business|creators?|influencers?|users|customers|clients|followers|job|internship|build|launch|sell|banan[aei]|bana(?: ?do| ?de)?|chahiye|dhoo?nd\w*)\b/i;
const TODO = /^\s*(remind|remember|call|phone|ring|text|message|email|mail|reply|meet|pay|buy|submit|apply|send|yaad)\b/i;
export function isIdea(t) {
  const u = extractUrls(t); if (words(t) < 3 || u.length > 1 || POST.test(u[0] || '') || TODO.test(t)) return false;
  return WISH.test(t) || (!parseRemind(t) && !parseDue(t));
}

export function makeIdea(k) {
  const { $, $$, esc, api, toast, ago } = k; let d = null, at = 0, sel = '', typed = '', busy = '', err = '', all = {}, open = ''; const going = new Set();
  const face = (b) => `<span class="bot" data-bot="${b}" aria-hidden="true"></span>`, here = () => ['idea', 'team'].includes(k.current()), post = (p, body) => api(p, { method: 'POST', body: JSON.stringify(body || {}) }), wait = (ms) => new Promise((r) => setTimeout(r, ms)), many = (n, w, m = w + 's') => `${n.toLocaleString('en-IN')} ${n === 1 ? w : m}`;
  const big = (n) => (n == null ? '' : n >= 1e7 ? (n / 1e7).toFixed(1).replace('.0', '') + ' crore' : n >= 1e5 ? (n / 1e5).toFixed(1).replace('.0', '') + ' lakh' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n.toLocaleString('en-IN'));
  const ideas = () => d?.ideas || [], one = () => ideas().find((s) => s.id === sel) || ideas()[0] || null, redraw = () => { if (here() && !document.activeElement?.closest?.('#id-f, #id-l')) k.soon(); };
  const put = (s) => { d ||= { ideas: [] }; const i = d.ideas.findIndex((x) => x.id === s.id); if (i < 0) d.ideas.unshift(s); else d.ideas[i] = s; k.keep('ideas', d); return s; };
  async function load(force) {
    if (!k.remote() || (!force && Date.now() - at < 20_000)) return; at = Date.now();
    try { const n = await api('/api/ideas'); const same = JSON.stringify(n) === JSON.stringify(d); d = n; if (!same) { k.keep('ideas', d); redraw(); } } catch (x) { if (!d && k.current() === 'idea') toast(x.message); } for (const s of ideas()) drive(s.id);
  }
  /* each call is one coworker's turn; the server takes over when this page is closed */
  async function drive(id) {
    if (going.has(id)) return; going.add(id); let bad = 0, made = false;
    try { for (;;) { const s = ideas().find((x) => x.id === id); if (!s?.on || (!s.now && !s.busy)) break; try { const r = await post(`/api/ideas/${id}/step`); bad = 0; if (r.idea.build && !s.build) made = true; put(r.idea); redraw(); if (r.idea.busy) await wait(4000); } catch (x) { if (x.status === 404) { d.ideas = d.ideas.filter((y) => y.id !== id); redraw(); break; } if (x.status === 429 || ++bad > 2) break; await wait(3000 * bad); } } } finally { going.delete(id); }
    if (made) k.changed();
  }
  /* an idea, or something for the drawer: a post, a link on its own, a reminder */
  const wants = (t) => k.remote() && k.ai() && isIdea(t);
  async function start(t) {
    busy = 'new'; err = ''; typed = t; k.render(); let s = null; try { s = (await post('/api/ideas', { text: t })).idea; } catch (x) { err = x.message; }
    busy = ''; if (s) { put(s); sel = s.id; typed = ''; k.select('idea'); scrollTo(0, 0); drive(s.id); } else k.render(); return s;
  }

  /* ---------- the box ---------- */
  const hint = (t) => (!t.trim() ? '' : wants(t) ? 'Your team starts on this now.' : k.route(t));
  function box() {
    if (!k.remote()) return ''; const none = !ideas().length;
    return `<section class="id-top"><h2>Write an idea. Work starts.</h2><form id="id-f" novalidate><label class="sr" for="id-t">What do you want to happen?</label><textarea id="id-t" rows="3" maxlength="3000" placeholder="What do you want to happen? Write it the way you would say it." ${busy ? 'disabled' : ''}>${esc(typed)}</textarea>
      <div class="id-r"><span id="id-h" role="status">${busy === 'new' ? '' : esc(hint(typed))}</span><button class="btn accent" ${busy ? 'disabled' : ''}>${busy === 'new' ? '<span class="thinking">Starting</span>' : 'Start'}</button></div>${err ? `<p class="bad" role="alert">${esc(err)}</p>` : ''}</form>
      ${none ? `<ul class="id-try" aria-label="Examples">${TRY.map((t, i) => `<li><button type="button" data-idt="${i}">${esc(t.replace(/: $/, ''))}</button></li>`).join('')}</ul>` : ''}<p class="id-n">You never have to pick a coworker. Links, reels and reminders go in here too. Nobody gets a message until you tap.</p></section>${list()}`;
  }
  const fresh = (s) => [...s.creators, ...s.people].filter((x) => x.say && !x.mark).length;
  const weekly = (s) => !!(s.team.people || s.team.creators);
  const stand = (s) => { const c = STEPS.find(([w]) => w === s.now), late = STEPS.find(([w]) => s.team[w]?.later > Date.now()); if (!s.on) return s.paused ? 'Paused. Nobody looked for three weeks.' : 'Stopped.'; if (s.now === 'read') return 'Reading your idea'; if (c) return `${c[2]} is on it`; if (s.busy) return 'Working'; if (late) return `${late[2]} tries again ${k.clock(new Date(s.team[late[0]].later).toISOString())}`; const n = fresh(s); return n ? `${many(n, 'message')} ready to send` : s.team.job?.state === 'yours' ? 'Orbit needs your resume' : weekly(s) ? 'Done. They look again every week.' : 'Done.'; };
  const list = () => (ideas().length ? `<ul class="id-li" aria-label="Your ideas">${ideas().slice(0, 6).map((s) => `<li><button data-idea="${s.id}"><span class="fs">${[...new Set(STEPS.filter(([w]) => s.team[w]).map((x) => x[1]))].map(face).join('') || face('inbox')}</span><span><b>${esc(s.plan?.title || s.text.slice(0, 90))}</b><em class="${s.on && (s.now || s.busy) ? 'thinking' : ''}">${esc(stand(s))}</em></span><i aria-hidden="true">→</i></button></li>`).join('')}</ul>` : '');
  function wireBox(root) {
    load(); const f = $('#id-f', root), t = $('#id-t', root); if (f) {
      t.oninput = () => { typed = t.value; $('#id-h', root).textContent = hint(typed); }; t.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); f.requestSubmit(); } };
      f.onsubmit = (e) => { e.preventDefault(); const v = t.value.trim(); if (!v) return t.focus(); t.blur(); if (wants(v)) return start(v); typed = ''; t.value = ''; k.capture(v); };
      $$('[data-idt]', root).forEach((b) => (b.onclick = () => { typed = t.value = TRY[+b.dataset.idt]; $('#id-h', root).textContent = hint(typed); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }));
    }
    $$('[data-idea]', root).forEach((b) => (b.onclick = () => { sel = b.dataset.idea; k.select('idea'); scrollTo(0, 0); }));
  }

  /* ---------- one idea ---------- */
  const link = (s) => (s.url ? s.url : s.build?.path ? k.base() + s.build.path : ''), fill = (s, t) => { const u = link(s); return u ? t.replaceAll('[link]', u) : t.replace(/[,:]?\s*(with |at |here:? ?)?\[link\]/gi, ''); };
  function step(s, [w, bot, name, what]) {
    const t = s.team[w]; if (!t) return ''; const now = s.now === w, n = t.n || 0; let say = '', btn = '';
    if (t.state === 'waiting') say = !s.on ? 'Not started.' : t.later > Date.now() ? `Tries again ${k.clock(new Date(t.later).toISOString())}. ${t.note || ''}` : now ? (s.looked ? `Looking at channels: ${s.looked.seen} real so far, ${s.looked.left} to go` : { site: 'Looking at your website', make: 'Making a first version', people: 'Looking for people who need this', creators: 'Looking for creators', job: 'Looking for roles', words: 'Writing' }[w]) : { words: 'Writes when the others have handed over.' }[w] || 'Next in line.';
    else if (t.state === 'stuck') { say = `Could not go on. ${t.note || ''}`; btn = '<button class="btn small line" data-id="start">Try again</button>'; }
    else if (t.state === 'yours') { say = t.note; btn = '<a class="btn small accent" href="/orbit/resume.html">Add your resume</a>'; } else if (t.state === 'none') say = t.note || 'Nothing to do.';
    else if (w === 'site') { say = n ? `${many(n, 'thing')} in the way on your website. First: ${t.note}` : 'Nothing is in the way on your website.'; btn = '<button class="btn small line" data-id="site">See your website</button>'; }
    else if (w === 'make') { say = s.build ? `Made ${s.build.name}.${s.build.path ? (s.build.seen ? ` Opened ${many(s.build.seen, 'time')}.` : ' Only people you give the link to can open it.') : ' The link is closed.'}` : 'The first version was deleted.'; if (s.build?.path) btn = `<a class="btn small accent" href="${esc(k.base() + s.build.path)}?me" target="_blank" rel="noopener">Open it</a>`; else if (s.build) btn = '<button class="btn small line" data-id="builder">Open Builder</button>'; }
    else if (w === 'people') say = s.people.length ? `${many(s.people.length, 'person', 'people')} asked about this.${n && s.round > 1 ? ` ${n} new this week.` : ''}` : 'Nobody turned up asking for this yet. Looks again every week.';
    else if (w === 'creators') say = s.creators.length ? `${many(s.creators.length, 'creator')} whose viewers fit.${n && s.round > 1 ? ` ${n} new this week.` : ''}` : 'No fitting creator found yet. Looks again every week.';
    else if (w === 'job') { say = n ? `${many(n, 'role')} fit you.` : 'No fitting role today. Looks again every morning.'; btn = '<button class="btn small line" data-id="jobs">See the roles</button>'; }
    else say = n ? `${many(n, 'message')}${s.pieces?.length ? ' and a post' : ''} ready. Nothing is sent until you tap.` : s.pieces?.length ? 'A text is ready to use.' : 'Nothing to write this time.';
    return `<li class="${now ? 'on' : t.state === 'done' ? 'ok' : ''}">${face(bot)}<div><b>${name} <em>${what}</em></b><span class="s${now ? ' thinking' : ''}">${esc(say)}</span></div>${btn}</li>`;
  }
  const chip = (href, a, b) => `<a href="${esc(href)}" target="_blank" rel="noopener nofollow"><small>${a}</small>${esc(b)}</a>`;
  const doors = (x) => [x.email && ['mail', 'Email'], x.instagram && ['ig', 'Instagram'], x.linkedin && ['li', 'LinkedIn'], x.platform === 'youtube' && ['yt', 'YouTube']].filter(Boolean);
  const note = (s, x, btns) => (x.mark === 'sent' ? `<p class="id-sent">✓ Written to. <button class="linkish" data-mark="" data-row="${x.id}">Undo</button></p>` : `${x.say ? `<details class="id-m" data-m="${x.id}" ${open === x.id ? 'open' : ''}><summary>Read the message</summary><textarea rows="6" data-say="${x.id}" aria-label="Message">${esc(fill(s, x.say))}</textarea></details>` : ''}<div class="id-b">${btns}<button class="linkish" data-mark="no" data-row="${x.id}">Not this one</button></div>`);
  function creator(s, x) {
    const ds = doors(x), first = ds[0]; const how = { mail: 'Write the email', ig: 'Copy, open Instagram', li: 'Copy, open LinkedIn', yt: 'Copy, open the channel' };
    return `<li class="${x.mark || ''}"><h4>${esc(x.name)}</h4><p class="id-c">${x.platform === 'youtube' ? chip(x.url, 'YouTube', x.handle || 'Channel') : ''}${x.instagram ? chip(`https://www.instagram.com/${x.instagram}/`, 'Instagram', '@' + x.instagram) : ''}${x.linkedin ? chip(`https://www.linkedin.com/${x.linkedin}`, 'LinkedIn', x.linkedin.split('/')[1]) : ''}${x.email ? chip('mailto:' + x.email, 'Email', x.email) : ''}</p>
      <p class="id-k">${x.views != null ? `<b>${big(Math.round(x.views))}</b> people watch a normal video` : 'Views cannot be seen from outside'}${x.followers ? `, ${big(x.followers)} followers` : ''}${x.per_month ? `, ${many(x.per_month, 'video')} last month` : ''}.${x.flags?.length ? ` <i>Careful: ${esc(x.flags.join(', '))}.</i>` : ''}</p><p>${esc(x.why || '')}</p>${note(s, x, x.say && first ? `<button class="btn small accent" data-out="${first[0]}" data-row="${x.id}">${how[first[0]]}</button>` : '')}</li>`;
  }
  const person = (s, x) => `<li class="${x.mark || ''}"><h4><a href="${esc(x.url)}" target="_blank" rel="noopener nofollow">${esc(x.title)}</a></h4><p>${esc([x.where, x.why].filter(Boolean).join('. '))}</p>${note(s, x, x.say ? `<button class="btn small accent" data-out="post" data-row="${x.id}">Copy, open the post</button>` : '')}</li>`;
  const part = (s, key, title, xs, row, sub = '') => { const ys = xs.filter((x) => x.mark !== 'no'), n = all[key + s.id] ? ys.length : 5; return ys.length ? `<section class="st-s"><h3>${title}</h3>${sub ? `<p class="id-sub">${sub}</p>` : ''}<ul class="id-x">${ys.slice(0, n).map((x) => row(s, x)).join('')}</ul>${ys.length > n ? `<button class="btn line" data-all="${key}">Show all ${ys.length}</button>` : ''}</section>` : ''; };
  const delta = (l) => { const h = l.stats.history || [], f = h[0], key = l.stats.views != null ? 'views' : 'likes'; return h.length > 1 && f[key] != null && l.stats[key] > f[key] ? `${big(l.stats[key] - f[key])} more ${key} since you added it` : ''; };
  const counts = (s) => `<section class="st-s"><h3>Did people see it?</h3><p class="id-sub">Posted it somewhere? Paste the link of the post. It is counted every day${weekly(s) ? ', and next week Writer goes in the direction of what worked' : ''}.</p><form class="id-l" id="id-l" novalidate><label class="sr" for="id-u">Link of your post</label><input id="id-u" inputmode="url" autocapitalize="off" spellcheck="false" maxlength="400" placeholder="LinkedIn, Instagram or YouTube link"><button class="btn line" ${busy === 'link' ? 'disabled' : ''}>${busy === 'link' ? '<span class="thinking">Counting</span>' : 'Count it'}</button></form>
    ${s.links?.length ? `<ul class="id-x id-q">${s.links.map((l) => `<li><h4><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.stats?.title || l.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60))}</a></h4><p class="id-k">${l.stats ? [['views', 'views'], ['likes', 'likes'], ['comments', 'comments']].filter(([f]) => l.stats[f] != null).map(([f, w]) => `<b>${big(l.stats[f])}</b> ${w}`).join(', ') + `. Counted ${esc(ago(l.stats.at))}.${delta(l) ? ' ' + delta(l) + '.' : ''}` : esc(l.note || 'Not counted yet.')}${/linkedin|lnkd/.test(l.url) && l.stats ? ' LinkedIn shows views only to you.' : ''}</p><button class="linkish" data-gone="${l.id}">Take away</button></li>`).join('')}</ul>` : ''}</section>`;
  function view() {
    const s = one(), top = '<button class="linkish" data-seg="team">← Your team</button>'; if (!s) return `${top}${d ? box() : '<p class="thinking">Opening</p>'}`;
    const t = s.pieces?.[0], done = !s.now && !s.busy; return `${top}<section class="floor-top"><h2>${esc(s.plan?.title || 'Reading your idea')}</h2><p class="id-w">“${esc(s.text)}”</p></section>
      ${s.plan ? `<ol class="st-w id-line" aria-live="polite">${STEPS.map((x) => step(s, x)).join('')}</ol>` : `<p class="${s.on && s.now ? 'thinking' : 'st-r'}">${s.team.read?.note && !s.now ? esc(`${s.team.read.note} It tries again by itself.`) : s.on ? 'Deciding who has to do what' : 'Stopped.'}</p>`}
      ${s.team.creators ? part(s, 'c', 'Creators', s.creators, creator, 'Each channel was opened and its videos were read before it came into this list.') : ''}${part(s, 'p', 'People who asked', s.people, person)}
      ${t ? `<section class="st-s"><h3>${esc(t.title)}</h3><pre class="id-p">${esc(fill(s, t.text))}</pre><div class="id-b"><button class="btn accent" data-copy="0">Copy it</button><button class="btn line" data-li>Copy, open LinkedIn</button></div>${s.pieces.length > 1 ? `<details class="id-m"><summary>Earlier ones</summary>${s.pieces.slice(1).map((p, i) => `<h4>${esc(p.title)}</h4><pre class="id-p">${esc(fill(s, p.text))}</pre><button class="btn small line" data-copy="${i + 1}">Copy it</button>`).join('')}</details>` : ''}</section>` : ''}
      ${s.plan && done ? counts(s) : ''}<div class="st-h">${s.on ? '<button class="btn line" data-id="stop">Stop them</button>' : '<button class="btn accent" data-id="start">Go on</button>'}<button class="btn line" data-id="new">Write another idea</button><button class="linkish" data-id="gone">Take it away</button></div>`;
  }
  const MARKED = { sent: 'Marked as written to.', no: 'Gone from the list.', '': 'Back in the list.' };
  function wire(root) {
    const s = one(); wireBox(root); $$('[data-seg]', root).forEach((b) => (b.onclick = () => k.select(b.dataset.seg))); if (!s) return;
    const mark = async (row, m, quiet) => { try { put((await post(`/api/ideas/${s.id}/mark`, { row, mark: m })).idea); if (!quiet) toast(MARKED[m]); k.render(); } catch (x) { toast(x.message); } }, said = (id) => $(`[data-say="${id}"]`, root)?.value || fill(s, [...s.people, ...s.creators].find((x) => x.id === id)?.say || ''), copy = (t) => navigator.clipboard?.writeText(t).then(() => true, () => false);
    $$('[data-mark]', root).forEach((b) => (b.onclick = () => mark(b.dataset.row, b.dataset.mark))); $$('[data-all]', root).forEach((b) => (b.onclick = () => { all[b.dataset.all + s.id] = 1; k.render(); })); $$('[data-m]', root).forEach((e) => (e.ontoggle = () => { if (e.open) open = e.dataset.m; else if (open === e.dataset.m) open = ''; }));
    $$('[data-out]', root).forEach((b) => (b.onclick = () => {
      const x = [...s.people, ...s.creators].find((y) => y.id === b.dataset.row), t = said(x.id), to = b.dataset.out; if (to === 'mail') location.href = `mailto:${x.email}?subject=${encodeURIComponent('A video together')}&body=${encodeURIComponent(t)}`; else { copy(t); window.open(to === 'ig' ? `https://ig.me/m/${x.instagram}` : to === 'li' ? `https://www.linkedin.com/${x.linkedin}` : x.url, '_blank', 'noopener'); toast('Copied. Paste it there.'); } mark(x.id, 'sent', true);
    }));
    const text = (i) => fill(s, s.pieces[i].text); $$('[data-copy]', root).forEach((b) => (b.onclick = async () => toast((await copy(text(+b.dataset.copy))) ? 'Copied.' : 'Press and hold the text to copy it.'))); const li = $('[data-li]', root); if (li) li.onclick = () => { copy(text(0)); window.open('https://www.linkedin.com/feed/?shareActive=true&text=' + encodeURIComponent(text(0)), '_blank', 'noopener'); toast('Copied. Paste it if the box is empty.'); };
    const f = $('#id-l', root); if (f) f.onsubmit = async (e) => { e.preventDefault(); const u = $('#id-u', f), v = u.value.trim(); if (!v) return u.focus(); busy = 'link'; const b = $('button', f); b.disabled = true; b.innerHTML = '<span class="thinking">Counting</span>'; try { const r = put((await post(`/api/ideas/${s.id}/link`, { url: v })).idea); busy = ''; const l = r.links[0]; toast(l.stats ? 'Counted. It is counted again every day.' : l.note || 'It is in the list.'); k.render(); } catch (x) { busy = ''; toast(x.message); b.disabled = false; b.textContent = 'Count it'; } };
    $$('[data-gone]', root).forEach((b) => (b.onclick = async () => { try { put((await post(`/api/ideas/${s.id}/link`, { gone: b.dataset.gone })).idea); k.render(); } catch (x) { toast(x.message); } }));
    $$('[data-id]', root).forEach((b) => (b.onclick = async () => {
      const a = b.dataset.id; if (a === 'site') return k.select('site'); if (a === 'jobs') return k.select('jobs'); if (a === 'builder') return k.select('ideas'); if (a === 'new') { k.select('team'); scrollTo(0, 0); return $('#id-t')?.focus(); }
      if (a === 'gone') { if (!confirm('Take this idea away? The people and texts found for it go too. A first version stays with Builder.')) return; try { await api(`/api/ideas/${s.id}`, { method: 'DELETE' }); d.ideas = d.ideas.filter((x) => x.id !== s.id); sel = ''; k.keep('ideas', d); k.select('team'); } catch (x) { toast(x.message); } return; }
      b.disabled = true; try { put((await post(`/api/ideas/${s.id}/${a}`)).idea); drive(s.id); } catch (x) { toast(x.message); } k.render();
    }));
  }
  return { box, wireBox, view, wire, load, wants, start, any: () => ideas().length > 0, count: () => ideas().reduce((n, s) => n + fresh(s), 0), warm: (w) => { d ||= w; } };
}
