// Getting things to the team from a phone: the share menu, one-tap paste, the iPhone shortcut, and what a new person can try first.
const MINE = 'desk.pending';

export function makeShare(k) {
  const { $, $$, esc, api, toast, copy, openSheet, closeSheet, LS } = k;
  let installer = null, waitT = null;
  const android = () => /android/i.test(navigator.userAgent);

  /* ---------- what another app sent us ---------- */
  // kept on the device until it is really saved, so signing in first (or no signal) loses nothing
  function take() {
    const p = new URLSearchParams(location.search); const parts = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean); if (!parts.length) return;
    LS.set(MINE, [...LS.get(MINE, []), parts.join('\n').slice(0, 8000)].slice(-10)); history.replaceState(null, '', location.pathname + location.hash);
  }
  const waiting = () => LS.get(MINE, []).length;
  async function drain() {
    const n = waiting(); if (!n) return;
    for (let x = 0; x < n; x++) { const [raw] = LS.get(MINE, []); if (!raw) break; await k.capture(raw, { shared: true }); if (k.signedOut()) return; LS.set(MINE, LS.get(MINE, []).slice(1)); }
    if (k.standalone()) LS.set('desk.shareSet', true); // sharing works on this phone: stop explaining it
  }

  /* ---------- one tap: whatever was copied ---------- */
  async function paste() {
    let t = ''; try { t = (await navigator.clipboard.readText()).trim(); } catch { k.write(''); return toast('Press and hold in the box, then press Paste.'); }
    if (!t) { k.write(''); return toast('Nothing is copied yet. In LinkedIn: Share, then Copy link.'); }
    if (/https?:\/\/\S+/i.test(t) && t.length < 2000) return k.capture(t, { shared: true });
    k.write(t); // words, not a link: look at them before they are handed over
  }
  const bar = () => (k.isPhone() ? '<div class="give"><button type="button" class="give-t" data-give="write">Hand over a link, a reel, an idea…</button><button type="button" class="btn accent" data-give="paste">Paste</button></div>' : '');

  /* ---------- the first five minutes ---------- */
  const TRY = [
    ['builder', 'Turn an idea into something you can open', 'Say it in one line. A first version comes back.', () => k.write('An app where a tiffin owner counts tomorrow\'s boxes', 'build')],
    ['builder', 'Send it a reel full of tools', 'It opens the websites and tells you which one to start with.', () => (k.isPhone() ? paste() : k.write(''))],
    ['radar', 'Find people who need what you do', 'Say what you offer. It brings real posts, with a reply written.', () => { k.select('radar'); k.radarSetup(); }],
    ['orbit', 'Check a job against your resume', 'You get a fit score, what is missing, and the application.', () => { location.href = '/orbit/resume.html'; }],
    ['inbox', 'Get reminded in plain words', 'Try "Call Ravi tomorrow 5pm".', () => k.write('Call Ravi tomorrow 5pm')],
  ];
  const first = (face) => `<section class="floor-top"><h2>Hand over one thing. See it come back done.</h2><p>Pick any of these to try. Nothing goes out without your OK.</p></section><ol class="nx-l tries">${TRY.map(([b, t, s], n) => `<li><button type="button" data-try="${n}">${face(b)}<span><b>${t}</b><em>${s}</em></span></button></li>`).join('')}</ol>`;
  function wire(root) {
    $$('[data-give]', root).forEach((b) => (b.onclick = () => (b.dataset.give === 'paste' ? paste() : k.write(''))));
    $$('[data-try]', root).forEach((b) => (b.onclick = () => TRY[+b.dataset.try][3]()));
    $$('[data-share]', root).forEach((b) => (b.onclick = () => { if (b.dataset.share === 'go') return install(); LS.set('desk.shareSet', true); k.render(); }));
  }

  /* ---------- the share menu ---------- */
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; k.soon(); });
  addEventListener('appinstalled', () => { installer = null; LS.set('desk.shareSet', true); toast('Installed. In LinkedIn or Instagram, press Share and pick aicoworkerr.'); k.soon(); });
  async function install() { if (!installer) return sheet(); const e = installer; installer = null; e.prompt(); await e.userChoice.catch(() => {}); k.soon(); }
  function tip() {
    if (!k.remote() || LS.get('desk.shareSet', false) || (k.standalone() && !k.ios())) return '';
    return `<aside class="share-tip"><p><b>Press Share in LinkedIn or Instagram. Your team starts.</b>${installer ? 'One tap to set up.' : 'You set it up once.'}</p><button class="btn" data-share="go">${installer ? 'Install' : 'Set it up'}</button><button class="linkish" data-share="no">Not now</button></aside>`;
  }

  const li = (xs) => `<ol class="howto big">${xs.map((x) => `<li>${x}</li>`).join('')}</ol>`;
  const droid = () => (k.standalone() && android()
    ? `<p class="sheet-lead">This phone is ready.</p>${li(['Open any post, reel or job.', 'Press <b>Share</b>. If you do not see aicoworkerr, press <b>More</b>.', 'Pick <b>aicoworkerr</b>. The right coworker starts.'])}<div class="row"><button class="btn accent" id="sh-try">Try it now</button></div>`
    : installer ? `<p class="sheet-lead">Install the app and it appears in your phone's share menu.</p><div class="row"><button class="btn accent" id="sh-inst">Install</button></div><p class="sheet-note">Then in LinkedIn or Instagram: <b>Share</b>, then <b>aicoworkerr</b>.</p>`
      : li([`Open <b>${esc(location.host)}/orbit/</b> in <b>Chrome</b> on your Android phone and sign in.`, 'Press <b>⋮</b>, then <b>Add to Home screen</b>, then <b>Install</b>.', 'In LinkedIn or Instagram: <b>Share</b>, then <b>aicoworkerr</b>.']));
  const apple = (s) => `<h4>Now, with no setup</h4><p class="sheet-note">In LinkedIn or Instagram press <b>Share</b>, then <b>Copy link</b>. Come back here and press <b>Paste</b>.</p>
    <h4>Straight from the share menu</h4>${s.shortcut
    ? `${li(['Copy your address.', 'Add the shortcut. When it asks for your address, paste it.', 'In LinkedIn or Instagram: <b>Share</b>, then <b>Give to my team</b>.'])}<div class="row"><button class="btn accent" id="sh-addr">Copy my address</button><a class="btn line" href="${esc(s.shortcut)}" target="_blank" rel="noopener">Add the shortcut</a></div>`
    : !s.owner ? '<p class="sheet-note">A ready-made shortcut for iPhone is not here yet. Copy and paste works today.</p>' : `<p class="sheet-note">iPhones keep websites out of the share menu, so a small shortcut does it. About two minutes, once.</p><div class="row"><button class="btn accent" id="sh-addr">Copy my address</button><a class="btn line" href="shortcuts://create-shortcut">Open Shortcuts</a></div>
      ${li(['Name the new shortcut <b>Give to my team</b>.', 'Add the action <b>Get Contents of URL</b>. Paste your address in it.', 'Press the arrow on that action. Method: <b>POST</b>. Request Body: <b>JSON</b>.', 'Add a <b>Text</b> field. Key: <code>text</code>. For its value pick <b>Shortcut Input</b>.', 'Press <b>ⓘ</b> and turn on <b>Show in Share Sheet</b>. Done.', 'In LinkedIn or Instagram: <b>Share</b>, then <b>Give to my team</b>.'])}`}
    ${s.shortcut || s.owner ? '<p class="sh-wait" id="sh-wait" role="status"><span class="thinking">Waiting for your first share</span></p><p class="sheet-note">The address is yours alone. Anyone who has it can add things to your list.</p>' : ''}`;
  const ownerBit = (s) => (!s.owner ? '' : `<details class="more"><summary>Give everyone a ready-made iPhone shortcut</summary><p class="sheet-note">Make the shortcut above once on an iPhone. Before you share it, open its <b>ⓘ</b>, then <b>Setup</b>, and add a question for the address, <b>so your own address is not inside it</b>. Then <b>Share</b>, <b>Copy iCloud Link</b>, and paste it here.</p>
    <form id="sh-own" class="sh-own"><input id="sh-link" inputmode="url" placeholder="https://www.icloud.com/shortcuts/…" aria-label="iCloud link of the shortcut" value="${esc(s.shortcut || '')}"><label class="sh-ck"><input type="checkbox" id="sh-safe"> <span>It asks for the address. Mine is not inside.</span></label><button class="btn small">Save</button></form></details>`);

  async function sheet(rotate = false) {
    if (!k.remote()) return toast('Sharing from other apps needs an account.');
    let s; try { s = await api('/api/capture/setup', { method: rotate === true ? 'POST' : 'GET' }); } catch (x) { return toast(x.message); }
    const body = k.ios() ? apple(s) : android() ? droid() : `<p class="sheet-note">On this computer: drag this button to your bookmarks bar, then press it on any job, article or profile.</p><p><a class="bm" id="sc-bm" href="#">Hand to my team</a></p><details class="more" open><summary>Android phone</summary>${droid()}</details><details class="more"><summary>iPhone</summary>${apple(s)}</details>`;
    clearInterval(waitT);
    openSheet(`<h3 class="sheet-title">Share straight to your team</h3>${body}${ownerBit(s)}
      <details class="more"><summary>For your own tools</summary><p class="sheet-note">Send <code>{"text": "…"}</code> as JSON with POST to your address.</p><div class="row"><button class="btn line small" id="sc-copy">Copy my address</button><button class="btn line small" id="sc-new">Make a new address</button></div></details>`, (b) => {
      const cp = () => copy(s.address, 'Your address is copied'); $$('#sh-addr, #sc-copy', b).forEach((x) => (x.onclick = cp));
      if ($('#sc-bm', b)) $('#sc-bm', b).setAttribute('href', k.bookmarklet());
      if ($('#sh-inst', b)) $('#sh-inst', b).onclick = () => { closeSheet(); install(); };
      if ($('#sh-try', b)) $('#sh-try', b).onclick = async () => { try { await navigator.share({ title: 'A page to read', url: 'https://aicoworkerr.si/' }); } catch { /* closed the menu */ } };
      $('#sc-new', b).onclick = () => { if (confirm('Make a new address? Shortcuts that use the old one stop working.')) { closeSheet(); setTimeout(() => sheet(true), 300); } };
      if ($('#sh-own', b)) $('#sh-own', b).onsubmit = async (e) => { e.preventDefault(); const link = $('#sh-link', b).value.trim(); if (link && !$('#sh-safe', b).checked) return toast('First check that your own address is not inside the shortcut.'); try { await api('/api/capture/shortcut', { method: 'PUT', body: JSON.stringify({ link }) }); toast(link ? 'Saved. Everyone on an iPhone can add it now.' : 'Removed.'); } catch (x) { toast(x.message); } };
      const w = $('#sh-wait', b); if (w && k.ios()) listen(w, s.last || '');
    });
  }
  /* the sheet itself says when the first share arrives, so nobody has to wonder whether they built it right */
  function listen(w, before) {
    let n = 0;
    waitT = setInterval(async () => {
      if (!w.isConnected || $('#sheet').hidden || ++n > 60) return clearInterval(waitT); if (document.hidden) return;
      let s; try { s = await api('/api/capture/setup'); } catch { return; } if (!s.last || s.last === before) return;
      clearInterval(waitT); w.innerHTML = '<b>It arrived. Sharing works on this phone.</b>'; w.classList.add('ok'); LS.set('desk.shareSet', true); k.reload();
    }, 4000);
  }

  return { take, waiting, drain, paste, bar, first, wire, tip, sheet };
}
