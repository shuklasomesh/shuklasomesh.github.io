// Mingle's room: people who commented under your posts, conversations worth joining, and "write me a comment for this".
// It goes out by itself once the person said yes to that (yes.mjs); until then with a press.
const PLACE = { bluesky: 'Bluesky', threads: 'Threads', instagram: 'Instagram', linkedin: 'LinkedIn', hn: 'Hacker News', x: 'X', reddit: 'Reddit', facebook: 'Facebook', youtube: 'YouTube', quora: 'Quora' };
const KIND = { help: 'Helps', question: 'Asks', thought: 'Adds a point', product: 'Names your product' };

export function makeMingle(k) {
  const { $, $$, esc, api, toast, ago, openSheet, closeSheet } = k;
  let d = null, at = 0, form = false, busy = '', eachT = 0; const typed = new Map(); // words changed here but not sent yet survive a redraw
  const face = '<span class="bot" data-bot="mingle" aria-hidden="true"></span>'; const plural = (n, w, m) => `${n} ${n === 1 ? w : m || w + 's'}`;
  const post = (path, body) => api('/api/mingle' + path, { method: 'POST', body: JSON.stringify(body || {}) });
  const long = (s) => { try { return [...new Intl.Segmenter().segment(s)].length; } catch { return [...s].length; } };
  const by = (s) => (d?.items || []).filter(s); const waiting = () => by((x) => x.state === 'waiting');
  async function load(force) {
    if (!k.remote() || (!force && Date.now() - at < 15_000)) return; at = Date.now();
    try { const n = await api('/api/mingle'); const same = JSON.stringify(n) === JSON.stringify(d); d = n; if (!same) { k.keep('mingle', d); if (['team', 'mingle'].includes(k.current())) k.soon(); k.badges(); } } catch (x) { if (!d && k.current() === 'mingle') toast(x.message); }
  }
  const redraw = () => { document.activeElement?.closest?.('#view')?.contains(document.activeElement) && document.activeElement.blur(); k.render(); };

  /* ---------- one comment ---------- */
  function card(x) {
    const max = d.limits?.[x.place] || 1000, t = typed.get(x.id) ?? x.draft; const who = x.by ? (x.place === 'linkedin' ? x.by : '@' + x.by.replace(/^@/, '')) : 'Someone';
    return `<li class="mg" data-mg="${x.id}"><p class="mg-w"><b>${esc(who)}</b> ${x.kind === 'answer' ? 'under your post' : 'wrote'} on ${PLACE[x.place]} <a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a></p>
      ${x.kind === 'answer' && x.about ? `<p class="mg-a">Your post: ${esc(x.about.slice(0, 140))}${x.about.length > 140 ? '…' : ''}</p>` : ''}<blockquote>${esc(x.post)}</blockquote>
      <label for="mg-${x.id}">${x.kind === 'answer' ? 'Your answer' : 'Your comment'}${KIND[x.kind] ? ` <em>${KIND[x.kind]}</em>` : ''}</label><textarea id="mg-${x.id}" rows="3">${esc(t)}</textarea><p class="mg-n" ${long(t) > max * 0.85 ? '' : 'hidden'}>${long(t)} of ${max}</p>
      ${x.why && x.kind === 'answer' ? `<p class="mg-y">Read this one yourself: ${esc(x.why)}</p>` : ''}${x.problem ? `<p class="rp-bad">${esc(x.problem)}</p>` : ''}
      <div class="row"><button class="btn small accent" data-mv="${x.direct ? 'post' : 'copied'}">${x.direct ? 'Post it' : `Copy and open ${PLACE[x.place]}`}</button><button class="btn small line" data-mv="skip">Not this one</button></div></li>`;
  }
  function settings() {
    const s = d.settings; const p = s.product || {};
    return `<form class="mg-f" id="mg-f"><label for="mg-t">What do you want to talk about?</label><input id="mg-t" required maxlength="300" placeholder="small app hosting, AI side projects, no-code" value="${esc(s.topics.join(', '))}"><p class="sheet-note">Up to six, with commas between them.</p>
      <label for="mg-b">Who are you, in one line?</label><input id="mg-b" maxlength="400" placeholder="I build small apps for shops" value="${esc(s.about)}">
      <details class="more" ${p.name ? 'open' : ''}><summary>Something of yours to name now and then (optional)</summary><label for="mg-p">Its name</label><input id="mg-p" maxlength="60" value="${esc(p.name || '')}"><label for="mg-pw">What it does</label><input id="mg-pw" maxlength="300" value="${esc(p.what || '')}"><label for="mg-pm">How you say it is yours</label><input id="mg-pm" maxlength="80" placeholder="I work on it" value="${esc(p.mine || '')}"><p class="sheet-note">Named only where someone asks for exactly this.</p></details>
      <div class="row"><button class="btn accent">${s.topics.length ? 'Save' : 'Save and find conversations'}</button>${s.topics.length ? '<button class="btn line" type="button" id="mg-fx">Close</button>' : ''}</div></form>`;
  }
  const nums = () => { const s = d.score || {}; return `<ul class="nums"><li><b>${s.week || 0}</b><span>comments this week</span></li><li><b>${s.replies || 0}</b><span>people answered</span></li><li><b>${s.likes || 0}</b><span>likes</span></li></ul>`; };
  const spots = () => (d.places ? `<fieldset class="mg-pl"><legend>Where should I join in?</legend>${d.places.map((p) => `<label><input type="checkbox" data-spot="${p.id}" ${p.on ? 'checked' : ''}><span>${esc(p.name)}${p.open ? '<i title="Signed in"><em class="sr">, signed in</em></i>' : ''}</span></label>`).join('')}</fieldset><div class="mg-ea"><b>Comments a day</b>${d.places.filter((p) => p.on).map((p) => `<p><span id="mg-n-${p.id}">${esc(p.name)}</span><span role="group" aria-labelledby="mg-n-${p.id}"><button type="button" data-ea="-1" data-at="${p.id}" aria-label="One less" ${p.n <= 1 ? 'disabled' : ''}>−</button><output aria-live="polite">${p.n}</output><button type="button" data-ea="1" data-at="${p.id}" aria-label="One more" ${p.n >= 40 ? 'disabled' : ''}>+</button></span></p>`).join('')}</div>` : '');
  const prod = () => `<form class="mg-one" id="mg-prod"><label for="mg-pl">What should people see?</label><input id="mg-pl" inputmode="url" autocapitalize="off" required maxlength="300" placeholder="yourproduct.com"><button class="btn accent">Get it seen</button></form>`;
  function view() {
    const head = (extra = '') => `<header class="room rm-mingle">${face}<div class="rm-t"><h2>Conversations</h2><p>Gets your product seen.</p></div>${extra}</header>`;
    if (!k.remote()) return head() + '<p class="ms-none">Mingle needs an account. Sign in first.</p>'; if (!d) return head() + '<p class="ms-none">Opening…</p>';
    const one = `<form class="mg-one" id="mg-one"><label for="mg-u">Seen a post you want to comment on?</label><textarea id="mg-u" rows="2" maxlength="6000" placeholder="Paste its link or its words. LinkedIn, Instagram, anywhere."></textarea><button class="btn line">Write me three</button></form>`;
    if (!d.settings.topics.length) return head() + prod() + `<details class="log"><summary>Or choose the topics yourself</summary>${settings()}</details>` + one;
    const answers = by((x) => x.state === 'waiting' && x.kind === 'answer'), join = by((x) => x.state === 'waiting' && x.kind !== 'answer'), read = by((x) => x.state === 'read'), queue = by((x) => ['queued', 'sending', 'web'].includes(x.state)), done = by((x) => ['posted', 'copied'].includes(x.state)); const direct = join.filter((x) => x.direct);
    const empty = !d.last ? 'Press Find now for the first round.' : `Nothing new worth your time. It read ${plural(d.last.read, 'post')} ${ago(d.last.at)} and looks again every morning.`;
    return `${head(`<div class="rm-a"><button class="btn small accent" id="mg-find" ${busy ? 'disabled' : ''}>${busy ? '<span class="thinking">Reading posts</span>' : 'Find now'}</button><button class="btn small line" id="mg-set" aria-expanded="${form}">What it talks about</button></div>`)}
      ${form ? settings() : ''}${d.settings.product ? nums() : prod()}${spots()}
      ${d.on.length ? '' : `<section class="mg-c"><p><b>Connect an account to post from here.</b> Bluesky takes one press. Until then you copy and paste.</p><button class="btn small do" id="mg-ac">Connect</button></section>`}
      ${answers.length ? `<section class="mg-s"><h3>${plural(answers.length, 'person', 'people')} commented under your posts</h3><ul>${answers.map(card).join('')}</ul></section>` : ''}
      <section class="mg-s"><div class="mg-h"><h3>${d.settings.go ? 'Finding the next one' : 'Worth joining'}</h3>${direct.length > 1 ? `<button class="btn small line" id="mg-all">Yes to all ${direct.length} on Bluesky</button>` : ''}</div>${join.length ? `<ul>${join.map(card).join('')}</ul>` : `<p class="ms-none">${esc(empty)}</p>`}</section>
      ${queue.length ? `<section class="mg-s"><h3>Going out, a few minutes apart</h3><ul class="mg-q">${queue.map((x) => `<li data-mg="${x.id}"><span>${esc(x.draft)}<small>${x.auto ? 'By itself, ' : ''}to ${esc(x.by || 'someone')} on ${PLACE[x.place]}</small></span>${x.state === 'queued' ? '<button class="btn small line" data-mv="hold">Stop</button>' : `<small>${x.state === 'web' ? 'The browser is on it' : 'Sending'}</small>`}</li>`).join('')}</ul></section>` : ''}
      ${one}
      ${read.length ? `<section class="mg-s"><h3>Write these in your own words</h3><p class="sheet-note">Hacker News allows no AI comments, so you write this one.</p><ul class="mg-q">${read.map((x) => `<li data-mg="${x.id}"><span><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.post.split('\n')[0])}</a><small>${esc(x.why)}</small></span><button class="btn small line" data-mv="skip">Done</button></li>`).join('')}</ul></section>` : ''}
      <section class="mg-s mg-o"><label class="ck"><input type="checkbox" id="mg-go" ${d.settings.go ? 'checked' : ''}><span><b>Join by itself</b></span></label><label class="ck"><input type="checkbox" id="mg-auto" ${d.settings.auto_reply ? 'checked' : ''}><span><b>Answer simple comments by itself</b></span></label></section>
      ${done.length ? `<details class="log"><summary>What went out <span>${done.length}</span></summary><ul>${done.slice(0, 30).map((x) => `<li><time>${esc(ago(x.done_at))}</time><b>${PLACE[x.place]}${x.likes || x.replies ? ` <small>${x.likes || 0} likes, ${x.replies || 0} answers</small>` : ''}</b><span>${esc(x.draft)} ${x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">See it ↗</a>` : ''}</span></li>`).join('')}</ul></details>` : ''}
      ${d.last?.errors?.length || d.heard?.errors?.length ? `<p class="sheet-note">Could not read: ${esc([...(d.last?.errors || []), ...(d.heard?.errors || [])].join('. '))}</p>` : ''}`;
  }
  async function find(btn) {
    if (busy) return; busy = 'find'; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="thinking">Reading posts</span>'; }
    try { const r = await post('/find'); toast(r.walk ? `The browser is on its way to ${r.walk}.` : r.made ? `${plural(r.made, 'conversation')} worth joining.` : 'Nothing worth your time right now.'); } catch (x) { toast(x.message); } finally { busy = ''; await load(true); if (k.current() === 'mingle') redraw(); }
  }
  const save = async (body) => { const r = await api('/api/mingle', { method: 'PUT', body: JSON.stringify(body) }); d.settings = r.settings; d.places = r.places || d.places; k.keep('mingle', d); };
  function wire(root) {
    load(); if (!d) return;
    if ($('#mg-find', root)) $('#mg-find', root).onclick = (e) => find(e.currentTarget); if ($('#mg-set', root)) $('#mg-set', root).onclick = () => { form = !form; k.render(); (form ? $('#mg-t') : $('#mg-set'))?.focus(); }; if ($('#mg-fx', root)) $('#mg-fx', root).onclick = () => { form = false; redraw(); $('#mg-set')?.focus(); };
    if ($('#mg-ac', root)) $('#mg-ac', root).onclick = () => k.connect().sheet();
    if ($('#mg-f', root)) $('#mg-f', root).onsubmit = async (e) => { e.preventDefault(); const first = !d.settings.topics.length; try { await save({ topics: $('#mg-t', root).value.split(','), about: $('#mg-b', root).value, product: { name: $('#mg-p', root).value, what: $('#mg-pw', root).value, mine: $('#mg-pm', root).value, url: d.settings.product?.url } }); form = false; redraw(); if (first) find($('#mg-find')); else toast('Saved.'); } catch (x) { toast(x.message); } };
    if ($('#mg-go', root)) $('#mg-go', root).onchange = async (e) => { const on = e.target.checked; try { await save({ go: on }); toast(on ? 'On.' : 'Off.'); } catch (x) { e.target.checked = !on; toast(x.message); } };
    $$('[data-ea]', root).forEach((b) => (b.onclick = () => { const p = b.closest('p'), at = b.dataset.at, spot = d.places.find((x) => x.id === at), n = Math.min(40, Math.max(1, spot.n + Number(b.dataset.ea))); spot.n = n; $('output', p).textContent = n; $('[data-ea="-1"]', p).disabled = n <= 1; $('[data-ea="1"]', p).disabled = n >= 40; clearTimeout(eachT); eachT = setTimeout(() => save({ much: Object.fromEntries(d.places.map((x) => [x.id, x.n])) }).catch((x) => toast(x.message)), 500); }));
    $$('[data-spot]', root).forEach((c) => (c.onchange = async () => { try { await save({ places: $$('[data-spot]', root).filter((x) => x.checked).map((x) => x.dataset.spot) }); } catch (x) { c.checked = !c.checked; toast(x.message); } }));
    if ($('#mg-prod', root)) $('#mg-prod', root).onsubmit = async (e) => { e.preventDefault(); const b = $('button', e.target); b.disabled = true; b.innerHTML = '<span class="thinking">Reading it</span>'; try { d.settings = (await post('/product', { url: $('#mg-pl', root).value.trim() })).settings; k.keep('mingle', d); redraw(); find($('#mg-find')); } catch (x) { toast(x.message); b.disabled = false; b.textContent = 'Get it seen'; } };
    if ($('#mg-auto', root)) $('#mg-auto', root).onchange = async (e) => { const on = e.target.checked; try { await save({ auto_reply: on }); toast(on ? 'On.' : 'Off.'); } catch (x) { e.target.checked = !on; toast(x.message); } };
    if ($('#mg-all', root)) $('#mg-all', root).onclick = async (e) => { e.currentTarget.disabled = true; const xs = waiting().filter((x) => x.kind !== 'answer' && x.direct); try { const r = await post('/all', { items: xs.map((x) => ({ id: x.id, text: typed.get(x.id) ?? x.draft })) }); toast(`${plural(r.queued, 'comment')} will go out, one every few minutes. You can stop any of them.`); await load(true); redraw(); } catch (x) { toast(x.message); e.target.disabled = false; } };
    if ($('#mg-one', root)) $('#mg-one', root).onsubmit = (e) => { e.preventDefault(); const t = $('#mg-u', root).value.trim(); if (t.length < 8) return $('#mg-u', root).focus(); three(t); };
    $$('.mg textarea', root).forEach((t) => (t.oninput = () => { const id = t.closest('[data-mg]').dataset.mg, x = d.items.find((y) => y.id === id), max = d.limits[x.place]; typed.set(id, t.value); const n = $('.mg-n', t.closest('.mg')), c = long(t.value); n.hidden = c <= max * 0.85; n.classList.toggle('over', c > max); n.textContent = `${c} of ${max}`; }));
    $$('[data-mv]', root).forEach((b) => (b.onclick = () => move(b)));
  }
  async function move(b) {
    const li = b.closest('[data-mg]'), id = li.dataset.mg, a = b.dataset.mv, x = d.items.find((y) => y.id === id), t = $('textarea', li)?.value ?? x.draft; if (a !== 'skip' && a !== 'hold' && !t.trim()) return $('textarea', li).focus();
    if (a === 'copied') { navigator.clipboard?.writeText(t).catch(() => {}); window.open(x.url, '_blank', 'noopener'); } $$('button', li).forEach((y) => (y.disabled = true)); if (a === 'post') b.innerHTML = '<span class="thinking">Posting</span>';
    try { const r = await post('/' + id, { act: a, ...(a === 'post' || a === 'copied' ? { text: t } : {}) }); Object.assign(x, r.item); typed.delete(id); toast({ post: 'Posted.', copied: 'Copied. Paste it there.', skip: 'Gone from the list.', hold: 'Stopped.' }[a]); redraw(); k.badges(); }
    catch (e) { toast(e.message); $$('button', li).forEach((y) => (y.disabled = false)); if (a === 'post') b.textContent = 'Post it'; }
  }

  /* ---------- three comments for any post ---------- */
  async function three(said) {
    openSheet('<h3 class="sheet-title">Reading the post</h3><p class="sheet-note"><span class="thinking">About ten seconds</span></p>'); let r;
    try { r = await post('/three', { text: said }); } catch (x) {
      const link = /https?:\/\/\S+/.exec(said)?.[0] || ''; if (!/paste/i.test(x.message)) { closeSheet(); return toast(x.message); }
      return openSheet(`<h3 class="sheet-title">Paste its words</h3><p class="sheet-note">${esc(x.message)}</p><form id="mg-p2"><label class="rs-l" for="mg-pt">The post</label><textarea id="mg-pt" class="rp-text" rows="6" required></textarea><div class="row">${link ? `<a class="btn line" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open the post</a>` : ''}<button class="btn do">Write me three</button></div></form>`, (b) => { $('#mg-p2', b).onsubmit = (e) => { e.preventDefault(); three(`${link}\n${$('#mg-pt', b).value}`); }; });
    }
    openSheet(`<h3 class="sheet-title">Pick one</h3><p class="sheet-note">${esc(r.about)}</p><ul class="mg-3">${r.comments.map((c, n) => `<li><label for="mg3-${n}">${KIND[c.kind] || 'Comment'}</label><textarea id="mg3-${n}" rows="3">${esc(c.text)}</textarea><button class="btn small ${n ? 'line' : 'do'}" data-c3="${n}">${r.url ? 'Copy and open the post' : 'Copy'}</button></li>`).join('')}</ul>`, (b) => {
      $$('[data-c3]', b).forEach((x) => (x.onclick = () => { k.copy($(`#mg3-${x.dataset.c3}`, b).value, 'Copied. Paste it there.'); if (r.url) window.open(r.url, '_blank', 'noopener'); }));
    });
  }
  return { view, wire, load, three, warm: (w) => { d ||= w; }, ready: () => (d ? d.settings.topics.length > 0 : null), waiting: () => waiting().length, answers: () => waiting().filter((x) => x.kind === 'answer').length };
}
