// Relay's room: make a chat bot, try it, put it on Discord, Telegram, a website, WhatsApp or Slack, and answer what it could not.
const MARK = { discord: 'D', telegram: 'T', web: 'www', whatsapp: 'W', slack: 'S' };
const SAY = { discord: 'Discord', telegram: 'Telegram', web: 'Your website', whatsapp: 'WhatsApp', slack: 'Slack' };
const PRIVATE = ['telegram', 'discord']; // where "my own assistant" may live

export function makeRelay(k) {
  const { $, $$, esc, api, toast, ago, copy, openSheet, closeSheet } = k;
  let d = null, at = 0, sel = '', form = '', draft = {}, talk = [], chats = null, busy = '', watch = 0; const typed = new Map();
  const face = '<span class="bot" data-bot="relay" aria-hidden="true"></span>';
  const post = (path, body, method = 'POST') => api('/api/bots' + path, { method, body: JSON.stringify(body || {}) });
  const bots = () => d?.bots || [], one = () => bots().find((b) => b.id === sel) || bots()[0], place = (id) => d.places.find((p) => p.id === id);
  async function load(force) {
    if (!k.remote() || (!force && Date.now() - at < 15_000)) return; at = Date.now();
    try { const n = await api('/api/bots'); const same = JSON.stringify(n) === JSON.stringify(d); d = n; if (!same) { k.keep('relay', d); if (['team', 'relay'].includes(k.current())) k.soon(); k.badges(); } } catch (x) { if (!d && k.current() === 'relay') toast(x.message); }
  }
  const redraw = () => { document.activeElement?.closest?.('#view')?.contains(document.activeElement) && document.activeElement.blur(); k.render(); };
  const doing = async (b, words, fn) => { const was = b.innerHTML; b.disabled = true; b.innerHTML = `<span class="thinking">${words}</span>`; try { return await fn(); } catch (x) { toast(x.message); } finally { b.disabled = false; b.innerHTML = was; } };

  /* ---------- what waits for you ---------- */
  const WHY = { lead: 'New enquiry', person: 'Wants a person', unknown: 'The bot did not know', busy: 'The bot could not answer' };
  function askCard(a) {
    const b = bots().find((x) => x.id === a.bot);
    return `<li class="mg" data-ask="${a.id}"><p class="mg-w"><b>${esc(a.who)}</b> on ${a.place === 'web' ? 'your website' : SAY[a.place]} <time>${esc(ago(a.at))}</time></p><p class="mg-a">${WHY[a.kind]}${bots().length > 1 && b ? `, ${esc(b.name)}` : ''}</p>
      ${a.kind === 'lead' ? `<dl class="rl-d">${a.details.map((x) => `<dt>${esc(x.field)}</dt><dd>${esc(x.value)}</dd>`).join('')}</dl>` : `<blockquote>${esc([a.q, ...(a.more || [])].join('\n'))}</blockquote>`}
      <label for="rl-${a.id}">Your answer</label><textarea id="rl-${a.id}" rows="2">${esc(typed.get(a.id) || '')}</textarea>
      ${['unknown', 'busy'].includes(a.kind) ? `<label class="ck rl-t"><input type="checkbox" ${a.kind === 'unknown' ? 'checked' : ''}><span>The bot may answer this itself from now on</span></label>` : ''}
      <div class="row"><button class="btn small accent" data-as="send">Send to ${SAY[a.place] === 'Your website' ? 'them' : SAY[a.place]}</button><button class="btn small line" data-as="done">Done, no answer</button></div></li>`;
  }

  /* ---------- make or change a bot ---------- */
  function editor(b) {
    const v = { job: 'answers', name: '', about: '', facts: '', ask: ['Name', 'What they need', 'Phone or email'], ...b, ...draft }; const me = v.job === 'me' || v.job === 'check';
    return `<form class="mg-f rl-f" id="rl-f"><fieldset><legend>What should it do?</legend>${Object.entries(d.jobs).map(([id, j]) => `<label class="rl-j"><input type="radio" name="job" value="${id}" ${id === v.job ? 'checked' : ''}><span><b>${esc(j.name)}</b>${esc(j.does)}</span></label>`).join('')}</fieldset>
      <label for="rl-n">Its name</label><input id="rl-n" required maxlength="32" placeholder="${v.job === 'check' ? 'Site doctor' : me ? 'My assistant' : 'Help desk'}" value="${esc(v.name)}">
      ${me ? '' : `<label for="rl-a">Who does it work for?</label><input id="rl-a" required maxlength="200" placeholder="Baker Lane, a bakery in Indore" value="${esc(v.about)}">
      <label for="rl-k">What should it know?</label><textarea id="rl-k" rows="7" maxlength="12000" placeholder="Prices, timings, address, how to order, rules. One line each is fine.">${esc(v.facts)}</textarea><p class="sheet-note">It answers only from this. What is not here comes to you.</p>
      <div class="rl-r"><label for="rl-u">Or let it read your website</label><div><input id="rl-u" inputmode="url" autocapitalize="none" placeholder="yourshop.in" ><button class="btn line" type="button" id="rl-read">Read it</button></div></div>
      ${v.job === 'leads' ? `<label for="rl-q">What should it ask people for?</label><input id="rl-q" maxlength="240" value="${esc([].concat(v.ask).join(', '))}"><p class="sheet-note">Up to six, with commas between them.</p>` : ''}`}
      <div class="row"><button class="btn accent">${b ? 'Save' : 'Make the bot'}</button>${b || bots().length ? '<button class="btn line" type="button" id="rl-fx">Close</button>' : ''}</div></form>`;
  }
  const readForm = (root) => { const g = (id) => $(id, root)?.value; return { job: $('[name=job]:checked', root)?.value, name: g('#rl-n'), ...(g('#rl-a') !== undefined ? { about: g('#rl-a'), facts: g('#rl-k') } : {}), ...(g('#rl-q') !== undefined ? { ask: g('#rl-q').split(',') } : {}) }; };

  /* ---------- one bot ---------- */
  function placeRow(b, p) {
    const on = b.places.filter((x) => x.place === p.id); const set = !p.ready && p.setup;
    const rows = on.map((x) => `<li class="on" data-pl="${p.id}" data-ext="${esc(x.ext)}"><span class="ac-m m-${p.id}" aria-hidden="true">${MARK[p.id]}</span><span><b>${esc(x.name)}</b><em>${p.id === 'telegram' && x.code ? 'One step left: open it once, so it knows you.' : p.id === 'web' ? 'Live' : `Live on ${p.name}`}</em>${p.problem ? `<em class="bad">${esc(p.problem)}</em>` : ''}</span><span class="rl-b">${p.id === 'web' ? '<button class="btn small line" data-pa="web">Get the link</button>' : x.link ? `<a class="btn small line" href="${esc(x.link)}" target="_blank" rel="noopener noreferrer">Open</a>` : ''}${p.id === 'discord' && b.job !== 'me' ? '<button class="btn small line" data-pa="channels">Channels</button>' : ''}<button class="btn small line" data-pa="off" aria-label="Remove from ${esc(x.name)}">Remove</button></span></li>`);
    if (!on.length || ['discord', 'slack'].includes(p.id)) rows.push(`<li data-pl="${p.id}"><span class="ac-m m-${p.id}" aria-hidden="true">${MARK[p.id]}</span><span><b>${on.length ? `Another ${p.name} ${p.id === 'slack' ? 'team' : 'server'}` : esc(p.name)}</b>${on.length ? '' : `<em>${esc(b.job === 'check' ? p.does.replace('/ask', '/check') : p.does)}</em>`}</span><span class="rl-b"><button class="btn small ${set ? 'line' : 'do'}" data-pa="${set ? 'setup' : 'add'}">${set ? 'Set up once' : p.id === 'web' ? 'Get the link' : p.id === 'discord' ? 'Add to Discord' : p.id === 'slack' ? 'Add to Slack' : p.id === 'telegram' ? 'Make it' : 'Switch on'}</button></span></li>`);
    return rows.join('');
  }
  function botView(b) {
    const ps = d.places.filter((p) => b.job !== 'me' || PRIVATE.includes(p.id));
    return `<section class="mg-s rl-one"><div class="mg-h"><div><h3>${esc(b.name)}</h3><p class="rl-w">${esc(d.jobs[b.job].name)}${b.about && b.job !== 'check' ? ` for ${esc(b.about)}` : ''}</p></div><label class="rl-on"><input type="checkbox" role="switch" id="rl-sw" ${b.on ? 'checked' : ''}><span>${b.on ? 'Answering' : 'Switched off'}</span></label></div>
      <h4>Where people find it</h4><ul class="ac rl-p">${ps.map((p) => placeRow(b, p)).join('')}</ul>
      ${b.job === 'me' ? '' : `<h4>Try it here</h4><div class="rl-c"><div id="rl-log" role="log" aria-live="polite">${talk.length ? talk.map((t) => `<p class="${t.me ? 'i' : 'm'}">${esc(t.t)}${t.miss ? '<small>Not in its notes. For a real person this comes to you.</small>' : ''}</p>`).join('') : `<p class="i">${b.job === 'check' ? 'Send me a website, like example.com.' : 'Ask me what your people would ask.'} Nobody else sees this.</p>`}</div><form id="rl-try"><label class="sr" for="rl-tq">Your test question</label><input id="rl-tq" maxlength="1000" autocomplete="off" placeholder="${b.job === 'check' ? 'example.com' : 'When do you open?'}"><button class="btn line">Ask</button></form></div>`}
      <div class="row rl-e"><button class="btn line" id="rl-ed">${['me', 'check'].includes(b.job) ? 'Change it' : 'Change what it knows'}</button><button class="btn line" id="rl-ch">Recent chats</button><button class="btn line rl-x" id="rl-del">Delete</button></div>
      ${chats?.id === b.id ? (chats.list.length ? `<div class="rl-l">${chats.list.map((c) => `<details><summary><b>${esc(c.who)}</b> ${SAY[c.place]} <time>${esc(ago(c.at))}</time></summary>${c.turns.map((t) => `<p class="${t.me ? 'i' : 'm'}">${t.human ? '<small>You</small>' : ''}${esc(t.t)}</p>`).join('')}</details>`).join('')}<p class="sheet-note">Chats are deleted after 30 days.</p></div>` : '<p class="ms-none">Nobody has written yet.</p>') : ''}</section>`;
  }
  function view() {
    const head = (x = '') => `<header class="room rm-mingle rm-relay">${face}<div class="rm-t"><h2>Chat bots</h2><p>Relay makes chat bots that answer people for you, and brings you what they could not answer.</p></div>${x}</header>`;
    if (!k.remote()) return head() + '<p class="ms-none">Relay needs an account. Sign in first.</p>'; if (!d) return head() + '<p class="ms-none">Opening…</p>'; if (!bots().length) return head() + editor(null);
    const b = one(); if (form === 'new') return head() + editor(null); const more = bots().length < 10 ? '<div class="rm-a"><button class="btn small accent" id="rl-new">Make another bot</button></div>' : '';
    return `${head(more)}${d.asks.length ? `<section class="mg-s"><h3>${d.asks.length === 1 ? 'One person waits' : `${d.asks.length} people wait`} for you</h3><ul>${d.asks.slice(0, 12).map(askCard).join('')}</ul></section>` : ''}
      ${bots().length > 1 ? `<div class="needs rl-n" role="group" aria-label="Your bots">${bots().map((x) => `<button data-bt="${x.id}" aria-pressed="${x.id === b.id}">${esc(x.name)}</button>`).join('')}</div>` : ''}${form === 'edit' ? editor(b) : botView(b)}`;
  }

  /* ---------- putting it somewhere ---------- */
  async function add(b, id, btn) {
    if (id === 'telegram' && !place(id).one) return tokenSheet(b);
    await doing(btn, 'Opening', async () => {
      try {
        const r = await post(`/${b.id}/connect`, { place: id }); if (id === 'web') { await load(true); redraw(); return webSheet(r.link); }
        if (r.wait) return waitSheet(b, r.url); if (r.url) { if (!/^https:\/\/(discord\.com|slack\.com)\//.test(r.url)) throw new Error('That address does not look right.'); sel = b.id; sessionStorage.setItem('desk.after', JSON.stringify({ view: 'relay' })); location.href = r.url; return; }
        toast(`${b.name} is live on ${SAY[id]}.`); await load(true); redraw();
      } catch (x) { if (x.body?.setup) return setup(id, b); if (x.body?.step === 'wa') { toast(x.message); return k.select('wa'); } throw x; }
    });
  }
  /* our own bot makes theirs: they press Start, then confirm. This page notices by itself */
  function waitSheet(b, url) {
    const had = b.places.filter((x) => x.place === 'telegram').length;
    openSheet(`<h3 class="sheet-title">Make it in Telegram</h3><ol class="key-how"><li>Open Telegram and press Start.</li><li>Press "Make ${esc(b.name)}" and confirm.</li></ol><p class="sheet-note" role="status" id="rl-ws">This page notices when it is done.</p><div class="row"><button class="btn line" id="rl-own">I already have a bot</button><a class="btn do" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open Telegram</a></div>`, (s) => {
      $('#rl-own', s).onclick = () => tokenSheet(b); clearInterval(watch); let n = 0;
      watch = setInterval(async () => { if (!s.isConnected || !$('#rl-ws') || ++n > 100) return clearInterval(watch); if (document.hidden) return; await load(true); if ((bots().find((x) => x.id === b.id)?.places || []).filter((x) => x.place === 'telegram').length > had) { clearInterval(watch); closeSheet(); toast(`${b.name} is live on Telegram.`); redraw(); } }, 3000);
    });
  }
  function tokenSheet(b) {
    const p = place('telegram');
    openSheet(`<h3 class="sheet-title">Your Telegram bot</h3><ol class="key-how"><li><a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer">Open BotFather ↗</a>, Telegram's own bot for making bots.</li><li>Send <b>/newbot</b> and choose a name.</li><li>Copy the token it sends you and paste it here.</li></ol>
      <form id="rl-tk"><label class="rs-l" for="rl-ti">Token</label><input id="rl-ti" class="ac-i" type="password" autocomplete="off" required><p class="key-e" role="alert"></p><div class="row"><button class="btn do">Make it live</button></div></form>${p.owner && !p.one ? '<p class="sheet-note rl-ow">Only you see this: set it up once, and everybody gets a Telegram bot without a token. <button class="pact" id="rl-one">Set up once</button></p>' : ''}`, (s) => {
      if ($('#rl-one', s)) $('#rl-one', s).onclick = () => setup('telegram', b);
      $('#rl-tk', s).onsubmit = async (e) => { e.preventDefault(); const btn = $('.btn.do', s); btn.disabled = true; try { const r = await post(`/${b.id}/connect`, { place: 'telegram', token: $('#rl-ti', s).value }); await load(true); redraw(); openSheet(`<h3 class="sheet-title">${esc(r.name)} is live</h3><p class="sheet-note">${b.job === 'me' ? 'Open it once and press Start. From then on it answers only you.' : 'Open it and ask something. You can also add it to a group: there it answers when it is mentioned.'}</p><div class="row"><a class="btn do" href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">Open in Telegram</a></div>`); } catch (x) { $('.key-e', s).textContent = x.message; btn.disabled = false; } };
    });
  }
  function webSheet(link) {
    const tag = `<script src="${link}.js" async></script>`;
    openSheet(`<h3 class="sheet-title">Your chat page</h3><p class="sheet-note">Share this link anywhere: Instagram bio, WhatsApp status, a QR code.</p><div class="kv"><code>${esc(link)}</code><button class="pact" id="rl-c1">Copy</button></div><h4 class="pl-h">Or a chat button on your website</h4><p class="sheet-note">Paste this one line before the end of your page.</p><div class="kv"><code>${esc(tag)}</code><button class="pact" id="rl-c2">Copy</button></div><div class="row"><a class="btn do" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open the chat page</a></div>`, (s) => { $('#rl-c1', s).onclick = () => copy(link, 'Link copied'); $('#rl-c2', s).onclick = () => copy(tag, 'Copied'); });
  }
  const openSetup = async (id) => { await load(true); if (d) setup(id, one()); };
  /* once per platform, by the owner; after this everybody only presses the button */
  function setup(id, b) {
    const s = place(id).setup; const A = (t) => `<a href="${esc(s.portal)}" target="_blank" rel="noopener noreferrer">${t} ↗</a>`; const kv = `<div class="kv"><code>${esc(s.address || '')}</code><button class="pact" type="button" id="rl-ad">Copy</button></div>`;
    const S = {
      discord: ['About three minutes. After this, adding the bot to any server is one press, for you and every user.', `<li>${A('Open the Discord developer page')} and press <b>New Application</b>. Its name is what people see.</li><li>Open <b>OAuth2</b>, press <b>Add Redirect</b>, paste this address and save.${kv}</li><li>Open <b>Bot</b>, press <b>Reset Token</b> and copy the token.</li>`, [['token', 'Bot token']], '<details class="more"><summary>Discord asked for a Client Secret</summary><label class="rs-l" for="rs-client_secret">Client Secret, from the OAuth2 page</label><input id="rs-client_secret" class="ac-i" type="password" autocomplete="off"></details>'],
      telegram: ['After this, everybody gets a Telegram bot in two taps, without a token.', `<li>${A('Open BotFather')}, send <b>/newbot</b> and make one bot for aicoworkerr itself.</li><li>Open that bot's settings in BotFather and switch on <b>Bot Management Mode</b>.</li><li>Copy its token.</li>`, [['token', 'Token']], ''],
      slack: ['After this, adding the bot to any Slack team is one press.', `<li>${A('Open Slack')}. Everything is filled in: choose your team and press <b>Create</b>.</li><li>Under <b>Basic Information</b>, copy the three values below.</li><li>For teams other than yours: open <b>Manage Distribution</b> and activate it.</li>`, [['client_id', 'Client ID'], ['client_secret', 'Client Secret'], ['signing_secret', 'Signing Secret']], ''],
    }[id];
    openSheet(`<h3 class="sheet-title">Set up ${SAY[id]} once</h3><p class="sheet-note">${S[0]}</p><ol class="key-how">${S[1]}</ol><form id="rl-s">${S[2].map(([n, l]) => `<label class="rs-l" for="rs-${n}">${l}</label><input id="rs-${n}" class="ac-i" type="${n === 'client_id' ? 'text' : 'password'}" autocomplete="off" spellcheck="false" required>`).join('')}${S[3]}<p class="key-e" role="alert"></p><div class="row"><button class="btn do">Save</button></div></form>`, (x) => {
      if ($('#rl-ad', x)) $('#rl-ad', x).onclick = () => copy(s.address, 'Address copied');
      $('#rl-s', x).onsubmit = async (e) => { e.preventDefault(); const btn = $('.btn.do', x); btn.disabled = true; btn.innerHTML = `<span class="thinking">Checking with ${SAY[id]}</span>`; $('.key-e', x).textContent = '';
        try { const r = await post('/setup/' + id, Object.fromEntries($$('input', $('#rl-s', x)).map((i) => [i.id.slice(3), i.value.trim()])), 'PUT'); await load(true); redraw(); openSheet(`<h3 class="sheet-title">${SAY[id]} is ready</h3><p class="sheet-note">${id === 'discord' && r.limited ? 'One thing is left if you want the bot to read whole channels or greet new people: on the Bot page, switch on Server Members Intent and Message Content Intent.' : 'From now on it is one press.'}</p>${one() || b ? `<div class="row"><button class="btn do" id="rl-go">${{ discord: 'Add to Discord', telegram: 'Make my bot', slack: 'Add to Slack' }[id]}</button></div>` : ''}`, (y) => { if ($('#rl-go', y)) $('#rl-go', y).onclick = (ev) => add(one() || b, id, ev.currentTarget); }); }
        catch (y) { $('.key-e', x).textContent = y.message; btn.disabled = false; btn.textContent = 'Save'; } };
    });
  }
  /* which Discord channels it may answer in without being called, and what it says to new people */
  async function channels(b, ext) {
    const r = await post(`/${b.id}/place`, { place: 'discord', ext }); const w = r.welcome || {};
    openSheet(`<h3 class="sheet-title">Channels</h3><p class="sheet-note">Everywhere it answers when somebody types /ask or mentions it. In the channels you tick it also answers questions without being called.</p><form id="rl-cf"><fieldset class="rl-cl"><legend class="sr">Answer without being called in</legend>${r.channels.map((c) => `<label class="ck"><input type="checkbox" value="${esc(c.id)}" ${r.listen.includes(c.id) ? 'checked' : ''}><span># ${esc(c.name)}</span></label>`).join('')}</fieldset>
      <label class="rs-l" for="rl-wc">Welcome new people in</label><select id="rl-wc" class="ac-i"><option value="">Nowhere</option>${r.channels.map((c) => `<option value="${esc(c.id)}" ${w.channel === c.id ? 'selected' : ''}># ${esc(c.name)}</option>`).join('')}</select><label class="rs-l rl-lw" for="rl-wt">What it says ({name} becomes their name)</label><textarea id="rl-wt" class="rp-text" rows="3" maxlength="1000">${esc(w.text || 'Welcome, {name}! Ask me anything with /ask.')}</textarea><p class="key-e" role="alert"></p><div class="row"><button class="btn do">Save</button></div></form>`, (s) => {
      $('#rl-cf', s).onsubmit = async (e) => { e.preventDefault(); try { await post(`/${b.id}/place`, { place: 'discord', ext, listen: $$('.rl-cl input:checked', s).map((i) => i.value), welcome: { channel: $('#rl-wc', s).value, text: $('#rl-wt', s).value } }, 'PUT'); closeSheet(); toast('Saved.'); load(true); } catch (x) { $('.key-e', s).textContent = x.message; } };
    });
  }

  function wire(root) {
    load(); if (!d) return; const b = one(); const on = (id, f) => { const e = $(id, root); if (e) e.onclick = f; };
    on('#rl-new', () => { form = 'new'; draft = {}; redraw(); $('#rl-n')?.focus(); }); on('#rl-fx', () => { form = ''; draft = {}; redraw(); }); on('#rl-ed', () => { form = 'edit'; draft = {}; redraw(); $('#rl-k')?.focus(); });
    $$('[data-bt]', root).forEach((x) => (x.onclick = () => { sel = x.dataset.bt; form = ''; talk = []; chats = null; redraw(); $(`[data-bt="${sel}"]`)?.focus(); }));
    const f = $('#rl-f', root);
    if (f) {
      const cur = form === 'edit' ? b : null; f.oninput = () => { draft = readForm(f); }; $$('[name=job]', f).forEach((r) => (r.onchange = () => { draft = { ...draft, ...readForm(f) }; k.render(); $(`[name=job][value=${draft.job}]`)?.focus(); }));
      on('#rl-read', async (e) => { const u = $('#rl-u', f).value.trim(); if (!u) return $('#rl-u', f).focus(); await doing(e.currentTarget, 'Reading', async () => { const r = await post('/read', { url: u }); const a = $('#rl-a', f), t = $('#rl-k', f); if (!a.value) a.value = r.about; t.value = [t.value.trim(), r.facts].filter(Boolean).join('\n').slice(0, 12000); draft = readForm(f); toast('Read. Check the notes before you save: it answers from them.'); t.focus(); }); });
      f.onsubmit = async (e) => { e.preventDefault(); await doing($('.btn.accent', f), 'Saving', async () => { const r = cur ? await post('/' + cur.id, readForm(f), 'PUT') : await post('', readForm(f)); sel = r.bot.id; form = ''; draft = {}; talk = []; await load(true); redraw(); toast(cur ? 'Saved. It answers from this now.' : 'Made. Now choose where people find it.'); }); };
    }
    if ($('#rl-sw', root)) $('#rl-sw', root).onchange = async (e) => { const v = e.target.checked; try { await post('/' + b.id, { on: v }, 'PUT'); b.on = v; toast(v ? `${b.name} answers again.` : `${b.name} is silent until you switch it on.`); redraw(); } catch (x) { e.target.checked = !v; toast(x.message); } };
    $$('[data-pa]', root).forEach((x) => (x.onclick = async () => {
      const li = x.closest('[data-pl]'), id = li.dataset.pl, a = x.dataset.pa; if (a === 'setup') return setup(id, b); if (a === 'add') return add(b, id, x); if (a === 'web') return webSheet(b.places.find((y) => y.place === 'web').link); if (a === 'channels') return doing(x, 'Opening', () => channels(b, li.dataset.ext));
      if (!confirm(`Remove ${b.name} from ${$('b', li).textContent}?`)) return; await doing(x, 'Removing', async () => { await post(`/${b.id}/place`, { place: id, ext: li.dataset.ext }, 'DELETE'); await load(true); redraw(); toast('Removed.'); });
    }));
    if ($('#rl-try', root)) $('#rl-try', root).onsubmit = async (e) => { e.preventDefault(); const i = $('#rl-tq', root), q = i.value.trim(); if (!q || busy) return; busy = 1; const past = talk.slice(-8); talk.push({ t: q }); k.render(); const l = $('#rl-log'); l?.insertAdjacentHTML('beforeend', '<p class="i"><span class="thinking">Thinking</span></p>'); if (l) l.scrollTop = 1e6; try { const r = await post(`/${b.id}/try`, { text: q, past }); talk.push({ me: true, t: r.text, miss: !r.knows }); } catch (x) { talk.pop(); toast(x.message); } busy = 0; k.render(); const m = $('#rl-log'); if (m) m.scrollTop = 1e6; $('#rl-tq')?.focus({ preventScroll: true }); };
    on('#rl-ch', async (e) => { if (chats?.id === b.id) { chats = null; return redraw(); } await doing(e.currentTarget, 'Opening', async () => { chats = { id: b.id, list: (await api(`/api/bots/${b.id}/chats`)).chats }; }); redraw(); });
    on('#rl-del', async (e) => { if (!confirm(`Delete ${b.name}? It leaves every place, and its notes and chats are gone for good.`)) return; await doing(e.currentTarget, 'Deleting', async () => { await api('/api/bots/' + b.id, { method: 'DELETE' }); sel = ''; talk = []; await load(true); toast(`${b.name} is gone.`); }); redraw(); });
    $$('[data-ask] textarea', root).forEach((t) => (t.oninput = () => typed.set(t.closest('[data-ask]').dataset.ask, t.value)));
    $$('[data-as]', root).forEach((x) => (x.onclick = async () => { const li = x.closest('[data-ask]'), id = li.dataset.ask, t = $('textarea', li); const send = x.dataset.as === 'send'; if (send && !t.value.trim()) return t.focus(); await doing(x, send ? 'Sending' : 'Closing', async () => { await post('/asks/' + id, send ? { text: t.value, teach: !!$('.rl-t input', li)?.checked } : { act: 'done' }); typed.delete(id); d.asks = d.asks.filter((y) => y.id !== id); await load(true); redraw(); k.badges(); toast(send ? 'Sent.' : 'Closed.'); }); }));
  }
  /* from Chief's page: put one of the two ready bots somewhere, without a stop in this room */
  const putAt = async (bot, id, btn) => { await load(true); const b = bots().find((x) => x.id === bot), p = d && place(id); if (!b || !p) return toast('Open Relay once and try again.'); sel = b.id; if (!p.ready && p.setup && id !== 'telegram') return setup(id, b); return add(b, id, btn); };
  return { view, wire, load, putAt, setup: openSetup, warm: (w) => { d ||= w; }, ready: () => (d ? bots().length > 0 : null), waiting: () => d?.asks || [], open: (id) => { sel = id; form = ''; } };
}
