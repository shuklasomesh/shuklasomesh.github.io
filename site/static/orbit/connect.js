// Your accounts: press Connect, sign in on their page, press Allow, done.
// The browser comes back here with a one-time answer in the address (#connect=...), and the app hands it to the server while you are signed in.
const G = '<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.500c3.500 0 6.600 1.200 9.100 3.600l6.800-6.800C35.800 2.400 30.300 0 24 0 14.600 0 6.600 5.400 2.700 13.300l7.900 6.100C12.500 13.600 17.800 9.500 24 9.500z"/><path fill="#4285F4" d="M46.500 24.500c0-1.600-.1-3.100-.4-4.500H24v9h12.700c-.6 3-2.300 5.500-4.800 7.200l7.700 6c4.500-4.200 6.900-10.300 6.900-17.700z"/><path fill="#FBBC05" d="M10.600 28.600c-.5-1.400-.8-3-.8-4.600s.3-3.200.8-4.600l-7.900-6.100C1 16.600 0 20.200 0 24s1 7.400 2.700 10.700l7.900-6.100z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.100 1.400-4.900 2.300-8.200 2.300-6.200 0-11.500-4.200-13.400-9.900l-7.900 6.100C6.600 42.600 14.600 48 24 48z"/></svg>';
const MARK = { google: G, github: 'gh', linkedin: 'in', instagram: 'ig', threads: '@', bluesky: 'b', mastodon: 'm', wordpress: 'W', claude: 'C', muse: 'M', mail: '@', discord: 'D', telegram: 'T', slack: 'S', iphone: 'i' };
/* the owner's list: what each platform wants once, before every user simply has the button */
const DOOR = {
  github: ['GitHub', 'One press. GitHub makes the app itself, nothing to copy.'], google: ['Gmail', 'About ten minutes, then Google checks the app.'], mail: ['Forward an email', 'Cloudflare gives every user an address of their own.'],
  discord: ['Discord bots', 'About three minutes.'], telegram: ['Telegram bots', 'About two minutes in Telegram.'], slack: ['Slack bots', 'About three minutes.'], linkedin: ['LinkedIn', 'About five minutes. It asks for a company page.'],
  instagram: ['Instagram', 'Works for you first. Meta reviews it before others can use it.'], threads: ['Threads', 'Works for you first. Meta reviews it before others can use it.'], iphone: ['iPhone share button', 'Make the shortcut once, everybody adds it in two taps.'],
};

export function makeConnect(k) {
  const { $, $$, esc, api, toast, openSheet, closeSheet } = k;
  let accounts = null, owner = false, mail = false, doors = [];
  const mark = (id) => `<span class="ac-m m-${id}" aria-hidden="true">${MARK[id] || ''}</span>`;
  const find = (id) => accounts?.find((a) => a.id === id);
  const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
  async function load() { const d = await api('/api/connect'); accounts = d.accounts; owner = d.owner; mail = !!d.mail; doors = d.doors || []; return accounts; }
  const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

  /* ---------- the one list ---------- */
  async function sheet() {
    if (!k.remote()) return toast('Connecting needs an account. Sign in first.');
    openSheet('<h3 class="sheet-title">Your accounts</h3><p class="sheet-note"><span class="thinking">Looking</span></p>');
    let brains = []; try { [, brains] = await Promise.all([load(), api('/api/keys').then((d) => d.brains || [])]); } catch (x) { closeSheet(); return toast(x.message); }
    const row = (a) => `<li class="${a.on ? 'on' : ''}">${mark(a.id)}<span><b>${esc(a.name)}</b>${a.broken ? `<em class="bad">${esc(a.broken)}</em>` : a.on ? `<em>${esc(a.who || 'Connected')}${a.until ? `, sign in again by ${day(a.until)}` : ''}</em>${a.note ? `<em class="bad">${esc(a.note)}</em>` : ''}` : `<em>${esc(a.gives)}${a.needs ? ' ' + esc(a.needs) : ''}</em>`}</span>
      <button class="btn small ${a.on ? 'line' : 'do'}" data-ac="${a.id}" aria-label="${esc(a.on ? `${a.name}: ${a.id === 'google' ? 'open' : 'disconnect'}` : `Connect ${a.name}`)}">${a.on ? (a.id === 'google' ? 'Open' : 'Disconnect') : a.broken ? 'Sign in again' : 'Connect'}</button></li>`;
    const brain = (b) => `<li class="${b.on ? 'on' : ''}">${mark(b.id)}<span><b>${esc(b.name)}</b><em>${esc(b.on ? (b.rests ? `Used up for now. The next AI has taken over, and ${b.name} is tried again ${k.clock(new Date(b.rests).toISOString())}.` : 'Your coworkers think with it.') : b.gives)}</em></span><button class="btn small ${b.on ? 'line' : 'do'}" data-br="${b.id}" aria-label="${b.on ? 'Change' : 'Connect'} ${esc(b.name)}">${b.on ? 'Change' : 'Connect'}</button></li>`;
    const door = (x) => `<li class="${x.open ? 'on' : ''}">${mark(x.id)}<span><b>${esc(DOOR[x.id][0])}</b><em>${esc(x.open ? x.note || 'Open for everybody.' : DOOR[x.id][1])}</em></span>${x.open ? '' : `<button class="btn small line" data-do="${x.id}" aria-label="Open ${esc(DOOR[x.id][0])} for everybody">Open it</button>`}</li>`; const shut = doors.filter((x) => !x.open).length;
    openSheet(`<h3 class="sheet-title">Your accounts</h3><p class="sheet-note">Press Connect, sign in on their page, press Allow. Your password never comes here, and nothing is posted unless you said so.</p>
      <ul class="ac">${accounts.filter((a) => a.ready || a.on || a.broken).map(row).join('')}</ul>
      ${brains.length ? `<h4 class="pl-h">Your own AI credits</h4><p class="sheet-note">Yours is used first. When it runs out, the next one takes over by itself.</p><ul class="ac">${brains.map(brain).join('')}</ul>` : ''}
      ${doors.length ? `<details class="more ac-own"${shut ? ' open' : ''}><summary>Only you see this: ${shut ? `${doors.length - shut} of ${doors.length} open for your users` : 'everything is open for your users'}</summary><p class="sheet-note">These companies want every app registered once by the person who makes it. After that nobody sets anything up: they press Connect.</p><ul class="ac">${doors.map(door).join('')}</ul></details>` : ''}
      <h4 class="pl-h">More ways in</h4><div class="conns">${k.others().map(([l, s, on], n) => `<button class="conn" data-ot="${n}"><span class="cn">${esc(l)}</span><span class="cs ${on ? 'on' : ''}">${esc(s)}</span></button>`).join('')}</div>`, (b) => {
      $$('[data-ac]', b).forEach((x) => (x.onclick = () => { const a = find(x.dataset.ac); if (a.on) return a.id === 'google' ? (closeSheet(), k.gmail()) : off(a); start(a.id, { sheet: 1 }, x); }));
      $$('[data-do]', b).forEach((x) => (x.onclick = () => openDoor(x.dataset.do, x)));
      $$('[data-br]', b).forEach((x) => (x.onclick = () => k.reach().keySheet(x.dataset.br, sheet)));
      $$('[data-ot]', b).forEach((x) => (x.onclick = () => { closeSheet(); k.others()[+x.dataset.ot][3](); }));
    });
  }
  async function off(a) {
    if (!confirm(`Disconnect ${a.name}?`)) return;
    try { await api('/api/connect/' + a.id, { method: 'DELETE' }); if (a.id === 'github' && k.server()) k.server().publish = false; k.changed(); toast(`${a.name} is disconnected.`); sheet(); } catch (x) { toast(x.message); }
  }

  /* the owner opens a platform for everybody */
  function openDoor(id, btn) {
    if (id === 'github') return start('github', { sheet: 1 }, btn); if (['discord', 'telegram', 'slack'].includes(id)) return k.relay().setup(id); if (id === 'iphone') return k.shortcut(); if (id !== 'mail') return setup(id, { sheet: 1 });
    openSheet(`<h3 class="sheet-title">Give every user an email address</h3><p class="sheet-note">Whatever they forward to it becomes a task, from Gmail, Outlook or anywhere. They allow nothing and install nothing.</p>
      <ol class="key-how"><li><a href="https://dash.cloudflare.com/?to=/:account/aicoworkerr.si/email/routing/settings" target="_blank" rel="noopener noreferrer">Open Email Routing in Cloudflare ↗</a> and add the subdomain <b>in.aicoworkerr.si</b>. Cloudflare adds the records.</li><li>On the same page switch on <b>Subaddressing</b>.</li><li>Add one rule: <b>todo@in.aicoworkerr.si</b>, sent to the Worker <b>orbit</b>.</li><li>Set <b>ORBIT_MAIL_DOMAIN</b> to <b>in.aicoworkerr.si</b> on the server.</li></ol><div class="row"><button class="btn line" id="ac-bk">Back</button></div>`, (b) => { $('#ac-bk', b).onclick = sheet; });
  }
  /* the private address: forward an email, it becomes a task */
  async function mailSheet(rotate) {
    let d; try { d = await api('/api/mail/address', { method: rotate === true ? 'POST' : 'GET' }); } catch (x) { return toast(x.message); } if (!d.address) return toast('This is not open yet.');
    openSheet(`<h3 class="sheet-title">Forward an email</h3><p class="sheet-note">Send any email on to this address and it becomes a task. It works from Gmail, Outlook, anywhere, and gives nobody access to your mail.</p>
      <div class="kv ml-a"><code>${esc(d.address)}</code><button class="pact" id="ml-cp">Copy</button></div><p class="sheet-note">Save it as a contact named <b>My team</b>, so you never type it again.${d.last ? ` Last email: ${day(d.last)}.` : ''}</p>
      <p class="sheet-note">Whoever has the address can add tasks to your list.</p><div class="row"><button class="btn line small" id="ml-new">Make a new address</button><a class="btn do" href="mailto:${encodeURIComponent(d.address)}?subject=${encodeURIComponent('Call the bank tomorrow')}">Send a test</a></div>`, (b) => {
      $('#ml-cp', b).onclick = () => k.copy(d.address, 'Address copied'); $('#ml-new', b).onclick = () => { if (confirm('Make a new address? The old one stops working.')) mailSheet(true); };
    });
  }

  /* ---------- sign in: leave for their page, come back, finish ---------- */
  function leave(r) {
    if (r.url) { if (!/^https:\/\//.test(r.url)) throw new Error('That address does not look right.'); location.href = r.url; return; }
    const f = document.createElement('form'); f.method = 'post'; f.action = r.post; f.hidden = true; // GitHub wants the description of its app as a form
    for (const [n, v] of Object.entries(r.fields || {})) { const i = document.createElement('input'); i.type = 'hidden'; i.name = n; i.value = v; f.append(i); } document.body.append(f); f.submit();
  }
  /* after: where to go on once you are back, for example { spread: item } */
  async function start(id, after, btn, handle) {
    const was = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="thinking">Opening</span>'; } const undo = () => { if (btn) { btn.disabled = false; btn.innerHTML = was; } };
    try {
      if (!accounts) await load(); const a = find(id); if (!a) throw new Error(`${{ github: 'GitHub', google: 'Gmail', linkedin: 'LinkedIn', instagram: 'Instagram', threads: 'Threads' }[id] || 'This one'} is not open yet.`); if (a.setup && !a.ready) { undo(); return setup(id, after); }
      sessionStorage.setItem('desk.after', JSON.stringify(after || { sheet: 1 })); leave(await post(`/api/connect/${id}/start`, handle ? { handle } : {}));
    } catch (x) { undo(); if (x.body?.setup) return setup(id, after); if (x.body?.ask === 'handle') return askHandle(id, after, x.message, handle); toast(x.message); }
  }
  function askHandle(id, after, why, was = '') {
    const [head, note, label] = { bluesky: ['Your Bluesky name', 'It looks like name.bsky.social. It only opens the right sign-in page.', 'Name'], mastodon: ['Your Mastodon name', 'It looks like you@mastodon.social. It only opens the right sign-in page.', 'Name'], wordpress: ['Your WordPress site', 'WordPress opens and asks you to approve. Your password stays there.', 'Address'] }[id];
    openSheet(`<h3 class="sheet-title">${head}</h3><p class="sheet-note">${note}</p><form id="ac-h"><label class="rs-l" for="ac-hi">${label}</label><input id="ac-hi" class="ac-i" placeholder="${{ mastodon: 'you@mastodon.social', wordpress: 'myshop.com' }[id] || ''}" autocomplete="${id === 'wordpress' ? 'url' : 'username'}" autocapitalize="none" spellcheck="false" required value="${esc(was)}"><p class="key-e" role="alert">${was ? esc(why) : ''}</p><div class="row"><button class="btn do">Continue</button></div></form>`, (b) => {
      $('#ac-h', b).onsubmit = (e) => { e.preventDefault(); start(id, after, $('.btn', b), $('#ac-hi', b).value.trim()); }; $('#ac-hi', b).focus();
    });
  }
  /* back from their page */
  async function finish(o) {
    const { connect: id, ...rest } = o; const after = JSON.parse(sessionStorage.getItem('desk.after') || '{}'); const name = { 'github-app': 'GitHub', google: 'Gmail', github: 'GitHub', linkedin: 'LinkedIn', instagram: 'Instagram', threads: 'Threads', bluesky: 'Bluesky', mastodon: 'Mastodon', wordpress: 'WordPress', discord: 'Discord', slack: 'Slack', tool: 'the connection' }[id]; if (!name || !k.remote()) return;
    // GitHub comes back without our ticket when it was installed from GitHub's own page: ask once more, it goes straight through
    if (id === 'github' && !rest.state && !rest.error) { if (sessionStorage.getItem('desk.again')) return toast('GitHub did not finish. Press Connect again.'); sessionStorage.setItem('desk.again', '1'); return start('github', after); }
    toast(`Finishing ${name}`); if (id === 'tool') { sessionStorage.removeItem('desk.after'); return k.patch().finish(rest); }
    try {
      if (['discord', 'slack'].includes(id)) { const r = await post(`/api/bots/finish/${id}`, rest); sessionStorage.removeItem('desk.after'); k.relay().open(r.bot); await k.relay().load(true); k.select('relay'); return toast(`The bot is in ${r.name}. ${r.where}`); }
      const r = await post(`/api/connect/${id}/finish`, rest); if (r.next) return leave({ url: r.next });
      sessionStorage.removeItem('desk.after'); sessionStorage.removeItem('desk.again'); if (k.server()) { if (id === 'google') k.mailState(); if (id === 'github' && k.server().owner) k.server().publish = true; } k.changed();
      toast(r.note || `${name} is connected${r.who ? ' as ' + r.who : ''}.`); if (after.spread && k.byId(after.spread)) return k.reach().spread(k.byId(after.spread)); if (after.blog && k.byId(after.blog)) return k.openBlog(k.byId(after.blog)); if (after.view) return k.select(after.view); sheet();
    } catch (x) { toast(x.message); if (['discord', 'slack'].includes(id)) return k.select('relay'); if (!rest.error) sheet(); }
  }

  /* ---------- once per platform, by the owner: after this everybody has the button ---------- */
  function setup(id, after) {
    if (id === 'google') { closeSheet(); return k.gmail(); } const a = find(id), s = a.setup;
    openSheet(`<h3 class="sheet-title">Set up ${esc(a.name)} once</h3><p class="sheet-note">${esc(a.name)} gives the sign-in button only to registered apps. You register aicoworkerr one time. After that you${['instagram', 'threads'].includes(id) ? '' : ' and every user'} only press Connect.</p>
      <ol class="key-how"><li><a href="${esc(s.portal)}" target="_blank" rel="noopener noreferrer">Open ${esc(new URL(s.portal).host.replace('www.', ''))} ↗</a></li>${s.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
      <div class="kv"><code>${esc(s.address)}</code><button class="pact" id="ac-copy">Copy</button></div>
      <form id="ac-f"><label class="rs-l" for="ac-id">ID</label><input id="ac-id" class="ac-i" autocomplete="off" spellcheck="false" required><label class="rs-l" for="ac-se">Secret</label><input id="ac-se" class="ac-i" type="password" autocomplete="off" required><p class="key-e" role="alert"></p><div class="row"><button class="btn do">Save and sign in</button></div></form>`, (b) => {
      $('#ac-copy', b).onclick = () => k.copy(s.address, 'Address copied');
      $('#ac-f', b).onsubmit = async (e) => { e.preventDefault(); const btn = $('.btn.do', b); btn.disabled = true; try { await api(`/api/connect/${id}/app`, { method: 'PUT', body: JSON.stringify({ client_id: $('#ac-id', b).value.trim(), client_secret: $('#ac-se', b).value.trim() }) }); await load(); start(id, after, btn); } catch (x) { $('.key-e', b).textContent = x.message; btn.disabled = false; } };
    });
  }
  /* can this person get this account at all? (nobody is shown a button that cannot work) */
  const offered = (id) => !!find(id);
  return { sheet, start, finish, load, offered, find, mailSheet, hasMail: () => mail, isOn: (id) => !!find(id)?.on, known: () => !!accounts, isOwner: () => owner };
}
