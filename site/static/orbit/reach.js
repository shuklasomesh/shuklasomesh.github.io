// Finding people, answering them, writing the article they needed, taking it further, and counting what came back.
// app.js owns the data and the cards; this file adds: what to do next, Radar's two lists, free keys, places to post, numbers.

const MEDIA = /(instagram\.com\/(?:[\w.]+\/)?(?:reels?|p|tv)\/|youtube\.com\/(?:watch|shorts)|youtu\.be\/|linkedin\.com\/(?:posts|feed\/update)\/|lnkd\.in\/p\/)/i;
const LISTS = [['build', 'Want something built'], ['question', 'Asked a question']];

export function makeReach(k) {
  const { $, $$, esc, api, toast, ago, copy, openSheet, closeSheet } = k;
  let list = null, moves = null, at = 0, keys = null, places = [];
  const face = (b) => `<span class="bot" data-bot="${b}" aria-hidden="true"></span>`;
  const big = (n) => (n == null ? '–' : n.toLocaleString('en-IN'));
  const busy = (b, text) => { const was = b.innerHTML; b.disabled = true; b.innerHTML = `<span class="thinking">${esc(text)}</span>`; return () => { b.disabled = false; b.innerHTML = was; }; };
  const ask = (i) => (i.enrich?.radar?.ask === 'build' ? 'build' : 'question');
  const host = (u) => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return u; } };

  /* ---------- what to do next: the first thing on the team page ---------- */
  function loadMoves(force) {
    if (!k.remote() || (!force && Date.now() - at < 20_000)) return; at = Date.now();
    api('/api/next').then((d) => { const same = JSON.stringify(d) === JSON.stringify(moves); moves = d; if (!same && k.current() === 'team' && !document.activeElement?.closest?.('#view textarea, #view input')) k.soon(); if (!same) k.keep('moves', moves); }).catch(() => {});
  }
  function movesBlock(waitHtml, waitN) {
    if (!moves?.moves.length) return '';
    const [one, ...rest] = moves.moves;
    return `<section class="nx" aria-label="What to do next"><button class="nx-1" data-nx="0">${face(one.who)}<span><b>${esc(one.title)}</b><em>${esc(one.why)}</em></span><i aria-hidden="true">→</i></button>
      ${rest.length ? `<ol class="nx-l">${rest.map((m, n) => `<li><button data-nx="${n + 1}">${face(m.who)}<span><b>${esc(m.title)}</b><em>${esc(m.why)}</em></span></button></li>`).join('')}</ol>` : ''}
      ${waitN ? `<details class="nx-w"><summary>Everything waiting for you <b>${waitN}</b></summary>${waitHtml}</details>` : ''}</section>`;
  }
  function wireMoves(root) {
    loadMoves(); $$('[data-nx]', root).forEach((b) => (b.onclick = () => go(moves.moves[+b.dataset.nx].go)));
  }
  async function go(g) {
    if (g.connect) return k.connect().start(g.connect, { view: g.connect === 'bluesky' ? 'mingle' : 'writer' }); if (g.brains) return k.connect().sheet(); if (g.key) return keySheet(g.key); if (g.do === 'radar-setup') { k.select('radar'); return k.radarSetup(); }
    if (g.do === 'scan') { k.select('radar'); return $('#scan')?.click(); } if (g.view) return k.select(g.view);
    let i = k.byId(g.item); if (!i) { await k.reload(); i = k.byId(g.item); } if (!i) return toast('That one is gone already.');
    if (g.act === 'reply') { list = ask(i); k.select('radar'); return k.openReply(i); } if (g.act === 'blog') { k.select('writer'); return k.openBlog(i); }
    if (g.act === 'share') { k.select('writer'); return spread(i); } if (g.act === 'desk') return k.openDesk(i);
    k.select('today'); k.jump(i.id);
  }

  /* ---------- Radar: people who want something built, and people with a question ---------- */
  const inList = (i) => ask(i) === (list || 'build');
  function radarTop(finds) {
    const n = { build: finds.filter((i) => ask(i) === 'build').length }; n.question = finds.length - n.build; list ||= n.build || !n.question ? 'build' : 'question';
    const ok = places.filter((p) => p.state === 'ok' || p.state === 'quiet').length;
    return `<div class="segs ra-segs" role="tablist" aria-label="Who Radar found">${LISTS.map(([v, l]) => `<button role="tab" aria-selected="${v === list}" data-ral="${v}">${l} <b>${n[v]}</b></button>`).join('')}</div>
      ${k.remote() ? `<button class="ra-where" id="ra-where">${places.length ? `Looks in ${ok} of ${places.length} places` : 'Where it looks'}<span aria-hidden="true"> ›</span></button>` : ''}`;
  }
  function wireRadar(root) {
    $$('[data-ral]', root).forEach((b) => (b.onclick = () => { list = b.dataset.ral; k.render(); $(`[data-ral="${list}"]`)?.focus(); })); if ($('#ra-where')) $('#ra-where').onclick = placesSheet;
    if (!keys) loadKeys().then(() => k.current() === 'radar' && k.soon()).catch(() => {});
  }
  const sortFinds = (l) => l.filter(inList).sort((a, b) => !!a.replied_at - !!b.replied_at || (list === 'build' ? String(b.enrich.radar?.posted || '').localeCompare(String(a.enrich.radar?.posted || '')) : (b.enrich.radar?.severity || 0) - (a.enrich.radar?.severity || 0)));
  const none = () => (list === 'build' ? ['Nobody is asking right now.', 'Radar checks the job rooms every few hours and tells you when someone does.'] : ['No questions yet.', 'Say what you offer, then press Scan now.']);
  const facts = (r) => { const f = [r.budget && `Budget: ${r.budget}`, r.deadline && `When: ${r.deadline}`].filter(Boolean); return `${f.length ? `<p class="ra-f">${f.map((x) => `<b>${esc(x)}</b>`).join('')}</p>` : ''}${r.rule ? `<p class="ra-r">${esc(r.rule)}</p>` : ''}`; };

  /* ---------- where it looks, and the free keys that open more ---------- */
  async function loadKeys() { const d = await api('/api/keys'); keys = [...d.keys, ...(d.brain_help || [])]; places = d.places; return d; }
  const SIGN = ['github', 'bluesky', 'threads']; // these connect by signing in, not with a key
  const STATE = { ok: 'Working', quiet: 'Nothing new', problem: 'Could not read', off: 'Closed' };
  async function placesSheet() {
    try { await Promise.all([loadKeys(), k.connect().load()]); } catch (x) { return toast(x.message); }
    const rows = places.length ? places : [];
    openSheet(`<h3 class="sheet-title">Where Radar looks</h3><p class="sheet-note">${rows.length ? 'From its last round. A key is free and stays on your server, locked.' : 'Press Scan now once, and this shows how each place went.'}</p>
      <ul class="pl">${rows.map((p) => { const key = keys.find((x) => x.id === p.fix); const sign = SIGN.includes(p.fix) && k.connect().offered(p.fix); return `<li class="pl-${esc(p.state)}"><span><b>${esc(p.name)}</b><em>${esc(p.why || (p.state === 'ok' ? `Read ${p.read}, kept ${p.kept}` : STATE[p.state] || ''))}</em></span>${sign && p.state !== 'ok' && !k.connect().isOn(p.fix) ? `<button class="btn small line" data-sign="${esc(p.fix)}">Connect</button>` : key && !key.on && p.state !== 'ok' ? `<button class="btn small line" data-key="${esc(key.id)}">Connect</button>` : ''}</li>`; }).join('')}</ul>
      <h4 class="pl-h">Your keys</h4><ul class="pl">${keys.filter((x) => !x.brain).map((x) => `<li class="${x.on ? 'pl-ok' : ''}"><span><b>${esc(x.name)}${x.who ? ` (${esc(x.who)})` : ''}</b><em>${esc(x.gives)}</em></span><button class="btn small line" data-key="${esc(x.id)}">${x.on ? 'Change' : 'Connect'}</button></li>`).join('')}</ul>`, wireKeys);
  }
  const wireKeys = (b) => { $$('[data-key]', b).forEach((x) => (x.onclick = () => keySheet(x.dataset.key))); $$('[data-sign]', b).forEach((x) => (x.onclick = () => k.connect().start(x.dataset.sign, { view: 'radar' }, x))); };
  async function keySheet(id, then) {
    try { if (!keys) await loadKeys(); } catch (x) { return toast(x.message); } const x = keys.find((y) => y.id === id); if (!x) return;
    openSheet(`<h3 class="sheet-title">Connect ${esc(x.name)}</h3><p class="sheet-note">${esc(x.gives)}</p>
      <ol class="key-how">${((open, how) => (x.id === 'claude' ? how + open : open + how))(`<li><a href="${esc(x.where)}" target="_blank" rel="noopener noreferrer">Open ${esc(host(x.where))} ↗</a> and make a key.</li>`, `<li>${esc(x.how)}</li>`)}<li>Paste it here. It is tried once, then locked away. Nobody can read it back, not even this app's AI.</li></ol>
      <form id="key-f">${x.fields.map(([f, l]) => `<label class="rs-l" for="key-${esc(f)}">${esc(l)}</label><input id="key-${esc(f)}" name="${esc(f)}" ${/token|secret|password|key/.test(f) ? 'type="password"' : ''} autocomplete="off" spellcheck="false" required>`).join('')}<p class="key-e" role="alert"></p>
      <div class="row">${x.on ? '<button class="btn ghost" type="button" id="key-off">Disconnect</button>' : ''}<button class="btn do">Try it and save</button></div></form>`, (b) => {
      const f = $('#key-f', b), err = $('.key-e', b);
      f.onsubmit = async (e) => { e.preventDefault(); err.textContent = ''; const undo = busy($('.btn.do', f), 'Trying it');
        try { await api('/api/keys/' + id, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(f))) }); keys = null; moves = null; at = 0; if (id === 'github' && k.server()?.owner) k.server().publish = true; await loadKeys(); closeSheet(); toast(`${x.name} is connected.`); if (then) then(); else k.render(); }
        catch (y) { err.textContent = y.message; undo(); } };
      if ($('#key-off', b)) $('#key-off', b).onclick = async () => { try { await api('/api/keys/' + id, { method: 'DELETE' }); if (id === 'github') k.server().publish = false; keys = null; await loadKeys(); closeSheet(); k.render(); toast(`${x.name} is disconnected.`); } catch (y) { err.textContent = y.message; } };
    });
  }

  /* ---------- the article: whose name it goes under, where it lives, what is next ---------- */
  const forOf = (md) => (/^---[\s\S]*?\n---/.exec(md || '')?.[0].match(/^for:\s*(\w+)/m) || [])[1] || 'somesh';
  const setFor = (md, v) => md.replace(/^---\n([\s\S]*?)\n---/, (_, fm) => `---\n${/^for:/m.test(fm) ? fm.replace(/^for:.*$/m, 'for: ' + v) : fm + '\nfor: ' + v}\n---`);
  const siteOf = (md) => ({ somesh: 'somesh.aicoworkerr.si', aicoworkerr: 'aicoworkerr.si', both: 'both of your sites' })[forOf(md)] || 'your site';
  function blogExtra(i) {
    const b = i.blog; if (!k.remote()) return ''; const live = b.status === 'published' && b.url; const n = Object.keys(b.shared || {}).length;
    return `${k.server()?.owner ? `<div class="bx-for"><label for="bx-to">Goes on</label><select id="bx-to">${[['somesh', 'somesh.aicoworkerr.si, under your name'], ['aicoworkerr', 'aicoworkerr.si, the product'], ['both', 'Both']].map(([v, l]) => `<option value="${v}" ${v === forOf(b.markdown) ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
      ${live ? `<div class="bx-next">${i.enrich?.radar && !i.article_sent_at ? '<button class="btn do" id="bx-tell">Send it to the person who asked</button>' : ''}<button class="btn line" id="bx-more">Take it to more places${n ? ` (${n} done)` : ''}</button></div>`
        : `${k.server()?.owner && !k.server()?.publish ? '<div class="bx-next"><button class="btn do" id="bx-git">Connect GitHub to publish from here</button></div>' : ''}
        ${k.connect().offered('wordpress') ? `<div class="bx-next"><button class="btn line" id="bx-wp">${k.connect().isOn('wordpress') ? 'Put it on my WordPress as a draft' : 'Connect my WordPress'}</button></div>` : ''}
        <details class="bx-home"><summary>I published it somewhere myself</summary><form id="bx-f"><label for="bx-u">Its address</label><div><input id="bx-u" inputmode="url" placeholder="https://…" required><button class="btn small line">Save</button></div></form></details>`}`;
  }
  function wireBlog(i, ta) {
    const D = $('#blog'); if ($('#bx-to')) $('#bx-to').onchange = (e) => { ta.value = setFor(ta.value, e.target.value); };
    if ($('#bx-tell')) $('#bx-tell').onclick = () => { D.close(); k.openReply(i); }; if ($('#bx-more')) $('#bx-more').onclick = () => { D.close(); spread(i); };
    if ($('#bx-git')) $('#bx-git').onclick = () => { k.connect().start('github', { blog: i.id }, $('#bx-git')); };
    if ($('#bx-wp')) $('#bx-wp').onclick = async (e) => { const c = k.connect(), btn = e.currentTarget; if (!c.isOn('wordpress')) return c.start('wordpress', { blog: i.id }, btn); const undo = busy(btn, 'Sending the draft'); try { await api(`/api/items/${i.id}/blog`, { method: 'PUT', body: JSON.stringify({ markdown: ta.value }) }); const r = await api(`/api/items/${i.id}/spread`, { method: 'POST', body: JSON.stringify({ act: 'wordpress' }) }); i.blog = r.blog; btn.outerHTML = `<a class="btn line" href="${esc(r.go)}" target="_blank" rel="noopener">Read it in WordPress and publish</a>`; toast('The draft is on your site.'); } catch (x) { toast(x.message); undo(); } };
    if ($('#bx-f')) $('#bx-f').onsubmit = async (e) => { e.preventDefault(); try { await api(`/api/items/${i.id}/blog`, { method: 'PUT', body: JSON.stringify({ markdown: ta.value }) }); i.blog = (await api(`/api/items/${i.id}/spread`, { method: 'POST', body: JSON.stringify({ act: 'home', url: $('#bx-u').value.trim() }) })).blog; k.refreshCard(i.id); k.openBlog(i); toast('Saved. Now it can travel.'); } catch (x) { toast(x.message); } };
  }

  /* ---------- the same article in more places; the person posts each one ---------- */
  async function spread(i, again) {
    openSheet('<h3 class="sheet-title">Getting each version ready</h3><p class="sheet-note"><span class="thinking">About twenty seconds</span></p>');
    let d; try { [d] = await Promise.all([api(`/api/items/${i.id}/spread`, { method: 'POST', body: JSON.stringify({ again }) }), k.connect().load().catch(() => {})]); } catch (x) { closeSheet(); return toast(x.message); }
    const short = (p) => p.text.length < 900 && p.text !== d.url;
    openSheet(`<h3 class="sheet-title">Take it to more places</h3><p class="sheet-note">Every copy points back to <a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(host(d.url))}</a>, so Google knows yours came first. Nothing goes out until you press.</p>
      <ul class="spr">${d.places.map((p, n) => `<li class="${p.done ? 'on' : ''}"><div class="sp-h"><b>${esc(p.name)}</b>${p.done ? `<em>${p.done.draft ? 'Draft is there' : `Posted ${esc(ago(p.done.at))}`}</em>` : ''}</div><p>${esc(p.how)}</p>${p.direct && !p.done ? `<label class="rs-l" for="sp-${p.key}">This is what goes out</label><textarea class="rp-text" id="sp-${p.key}" rows="5">${esc(p.text)}</textarea>${p.rooms ? `<label class="rs-l" for="sr-${p.key}">Channel</label><select class="ac-i" id="sr-${p.key}">${p.rooms.map((r) => `<option value="${esc(r.id)}" ${r.id === p.room ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>` : p.key === 'telegram' ? `<label class="rs-l" for="sr-telegram">Your channel. Your bot must be an admin there.</label><input class="ac-i" id="sr-telegram" placeholder="@mychannel" autocapitalize="none" spellcheck="false" value="${esc(p.room || '')}">` : ''}` : short(p) ? `<details><summary>Read the post</summary><p class="sp-t">${esc(p.text)}</p></details>` : ''}
        <div class="sp-a">${p.direct && !p.done ? `<button class="btn small do" data-post="${n}">Post on ${esc(p.name)} now</button>` : ''}${p.key === 'wordpress' ? '<button class="btn small do" data-wp>' + (d.wp_ready ? (p.done ? 'Update the draft' : 'Put it there as a draft') : 'Connect WordPress') + '</button>' + (p.done?.url ? `<a class="btn small line" href="${esc(p.done.url)}" target="_blank" rel="noopener">Open it</a>` : '') : `<button class="btn small ${p.done || p.direct ? 'line' : 'do'}" data-go="${n}">Copy and open ${esc(p.name)}</button>`}${p.key === 'dev' ? `<button class="btn small line" data-dev>${d.dev_ready ? 'Put it there as a draft' : 'Connect DEV'}</button>` : ''}<button class="btn small line" data-mark="${n}">${p.done && !p.done.draft ? 'Not posted' : 'I posted it'}</button></div>${p.direct === false && !p.done && k.connect().offered(p.key) ? `<button class="linkish sp-c" data-sign="${p.key}">Connect ${esc(p.name)} and post from here next time</button>` : ''}</li>`).join('')}</ul>
      <button class="linkish sp-re" id="sp-re">Write the short posts again</button>`, (b) => {
      const send = async (body) => { const r = await api(`/api/items/${i.id}/spread`, { method: 'POST', body: JSON.stringify(body) }); if (r.blog) i.blog = r.blog; k.refreshCard(i.id); moves = null; at = 0; return r; };
      $$('[data-go]', b).forEach((x) => (x.onclick = () => { const p = d.places[+x.dataset.go]; navigator.clipboard?.writeText(p.text).catch(() => {}); window.open(p.go, '_blank', 'noopener'); toast('Copied. Paste it there.'); }));
      $$('[data-sign]', b).forEach((x) => (x.onclick = () => k.connect().start(x.dataset.sign, { spread: i.id }, x)));
      $$('[data-post]', b).forEach((x) => (x.onclick = async () => { const p = d.places[+x.dataset.post]; const undo = busy(x, 'Posting'); try { await send({ act: 'post', place: p.key, text: $('#sp-' + p.key, b).value, room: $('#sr-' + p.key, b)?.value }); toast(`It is on ${p.name}.`); spread(i); } catch (y) { toast(y.message); undo(); } }));
      $$('[data-mark]', b).forEach((x) => (x.onclick = async () => { const p = d.places[+x.dataset.mark]; try { await send({ act: 'mark', place: p.key, undo: !!p.done && !p.done.draft }); spread(i); } catch (y) { toast(y.message); } }));
      if ($('[data-dev]', b)) $('[data-dev]', b).onclick = async (e) => { if (!d.dev_ready) return keySheet('dev', () => spread(i)); const undo = busy(e.currentTarget, 'Sending the draft'); try { await send({ act: 'dev' }); toast('It is on DEV as a draft. Read it there, then press Publish.'); spread(i); } catch (y) { toast(y.message); undo(); } };
      if ($('[data-wp]', b)) $('[data-wp]', b).onclick = async (e) => { if (!d.wp_ready) return k.connect().start('wordpress', { spread: i.id }, e.currentTarget); const undo = busy(e.currentTarget, 'Sending the draft'); try { await send({ act: 'wordpress' }); toast('It is on your WordPress as a draft. Read it there, then press Publish.'); spread(i); } catch (y) { toast(y.message); undo(); } };
      $('#sp-re', b).onclick = () => spread(i, true);
    });
  }

  /* ---------- numbers: views, likes, comments of any public post ---------- */
  const countable = (i) => k.remote() && MEDIA.test(i.url || '');
  const TALK = /(linkedin\.com\/(posts|feed|pulse)|instagram\.com\/|threads\.(com|net)\/|(twitter|x)\.com\/\w+\/status|facebook\.com\/)/i; // a post somebody wrote: you can answer it
  const talk = (i) => (k.remote() && k.ai() && TALK.test(i.url || '') && i.kind !== 'job' ? '<p class="stt"><button class="btn small line" data-act="r-comment">Write a comment for this post</button></p>' : '');
  function statsBlock(i) { return stats(i) + talk(i); }
  function stats(i) {
    if (!countable(i)) return ''; const s = i.stats;
    if (!s?.at) return '<p class="stt"><button class="btn small line" data-act="r-count">Count views and likes</button></p>';
    const h = s.history || []; const first = h[0]; const up = first && h.length > 1 && s.views != null && first.views != null ? s.views - first.views : null; const mine = i.source !== 'radar' && i.kind !== 'pain' && i.kind !== 'outreach', on = !(s.miss >= 3) && (s.until ? Date.parse(s.until) > Date.now() : s.until !== null && mine && Date.now() - Date.parse(i.created_at) < 30 * 864e5), li = /linkedin|lnkd\.in/i.test(i.url); // the server counts what you saved by itself for its first month
    return `<div class="stt"><dl>${[['views', 'Views'], ['likes', 'Likes'], ['comments', 'Comments']].map(([f, l]) => `<div><dd>${big(s[f])}</dd><dt>${l}</dt></div>`).join('')}</dl><p>Counted ${esc(ago(s.at))}${up != null ? `, ${up >= 0 ? 'up' : 'down'} ${big(Math.abs(up))} views since ${esc(ago(first.at))}` : ''}${s.views == null ? (li ? '. LinkedIn shows views only to the person who posted' : '. Views are hidden on this post') : ''}.</p>
      <div class="st-a"><button class="btn small line" data-act="r-count">Count again</button>${on ? '<span>Counted every day by itself</span>' : '<button class="btn small line" data-act="r-follow">Count every day for a month</button>'}</div></div>`;
  }
  async function act(a, i, el) {
    if (a === 'r-comment') return k.mingle().three([i.url, i.text || i.summary || ''].join('\n').slice(0, 6000)); if (a === 'r-numbers') return numbersSheet(i.url); const undo = busy(el, 'Counting');
    try { i.stats = (await api(`/api/items/${i.id}/numbers`, { method: 'POST', body: JSON.stringify({ follow: a === 'r-follow' || undefined }) })).stats; k.refreshCard(i.id); if (a === 'r-follow') toast('Builder counts it once a day for 30 days.'); } catch (x) { toast(x.message); undo(); }
  }
  function numbersSheet(first = '') {
    openSheet(`<h3 class="sheet-title">Count any post</h3><p class="sheet-note">Yours or anyone's, as long as it is public. Instagram, YouTube and LinkedIn. LinkedIn shows likes and comments, but keeps views for the person who posted.</p>
      <form id="nu-f"><label class="rs-l" for="nu-u">Links, one per line (up to 10)</label><textarea id="nu-u" class="rp-text" rows="4" placeholder="https://www.instagram.com/reel/…">${esc(first)}</textarea><div class="row"><button class="btn do">Count</button></div></form><div id="nu-r" aria-live="polite"></div>`, (b) => {
      $('#nu-f', b).onsubmit = async (e) => {
        e.preventDefault(); const urls = $('#nu-u', b).value.split(/\s+/).filter(Boolean); if (!urls.length) return $('#nu-u', b).focus(); const undo = busy($('.btn.do', b), 'Counting');
        try {
          const d = await api('/api/numbers', { method: 'POST', body: JSON.stringify({ urls }) });
          $('#nu-r', b).innerHTML = `<div class="nu-w"><table class="nu"><thead><tr><th scope="col">Post</th><th scope="col">Views</th><th scope="col">Likes</th><th scope="col">Comments</th></tr></thead><tbody>${d.rows.map((r) => (r.error ? `<tr><th scope="row">${esc(host(r.url))}</th><td colspan="3" class="nu-x">${esc(r.error)}</td></tr>` : `<tr><th scope="row"><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.author ? '@' + r.author.replace(/^@/, '') : r.title || host(r.url))}</a></th><td>${big(r.views)}</td><td>${big(r.likes)}</td><td>${big(r.comments)}</td></tr>`)).join('')}</tbody>${d.counted > 1 ? `<tfoot><tr><th scope="row">Total</th><td>${big(d.total.views)}</td><td>${big(d.total.likes)}</td><td>${big(d.total.comments)}</td></tr></tfoot>` : ''}</table></div>
            <p class="sheet-note">A dash means the owner hides that number, or the site does not show it.</p>${d.counted ? '<button class="btn small line" id="nu-c">Copy as a table</button>' : ''}`;
          if ($('#nu-c', b)) $('#nu-c', b).onclick = () => copy(['Link\tViews\tLikes\tComments', ...d.rows.filter((r) => !r.error).map((r) => [r.url, r.views ?? '', r.likes ?? '', r.comments ?? ''].join('\t'))].join('\n'), 'Copied. It pastes into a sheet as columns');
        } catch (x) { toast(x.message); } finally { undo(); }
      };
    });
  }

  /* ---------- the reply: add the article in one press ---------- */
  const articleUrl = (i) => (i.blog?.status === 'published' ? i.blog.url : '');
  function replyExtra(i) { return articleUrl(i) ? '<button class="btn small line" id="rp-art" type="button">Add my article\'s link</button>' : ask(i) === 'question' && k.ai() && !i.blog ? '<button class="linkish rp-ai" id="rp-write" type="button">Write an article that answers this first</button>' : ''; }
  function wireReply(i, b, ta) {
    if ($('#rp-art', b)) $('#rp-art', b).onclick = () => { const u = articleUrl(i); if (ta.value.includes(u)) return toast('The link is already in it.'); ta.value = `${ta.value.trimEnd()}\n\nI wrote the full steps down here: ${u}`; ta.dispatchEvent(new Event('input')); ta.focus(); };
    if ($('#rp-write', b)) $('#rp-write', b).onclick = () => { closeSheet(); k.writeBlog(i); };
  }
  function sent(i, text) { const u = articleUrl(i); if (u && text.includes(u)) i.article_sent_at ||= new Date().toISOString(); moves = null; at = 0; }

  return { warm: (m) => { moves ||= m; }, movesBlock, wireMoves, loadMoves, stale: () => { at = 0; }, radarTop, wireRadar, sortFinds, inList, none, facts, ask, keySheet, blogExtra, wireBlog, siteOf, spread, statsBlock, act, numbersSheet, replyExtra, wireReply, sent };
}
