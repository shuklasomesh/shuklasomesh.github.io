// These functions run inside the LinkedIn or GitHub tab. None of them presses Save.

/* fills in one form; world: the page's own */
async function fill(kind, value) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(300)) { const x = f(); if (x) return x; } return null; };
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  if (kind === 'headline' || kind === 'about') {
    const label = kind === 'headline' ? 'Headline' : 'About';
    const box = await until(() => document.querySelector(`[contenteditable="true"][aria-label="${label}"]`)); if (!box) return { ok: false };
    box.scrollIntoView({ block: 'center' }); box.focus(); await wait(300); document.execCommand('selectAll'); await wait(300);
    const data = new DataTransfer(); data.setData('text/plain', value);
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); await wait(700);
    return { ok: norm(box.innerText) === norm(value) };
  }
  if (kind === 'bio') {
    const box = await until(() => document.querySelector('#user_profile_bio')); if (!box) return { ok: false };
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true })); box.dispatchEvent(new Event('change', { bubbles: true })); box.scrollIntoView({ block: 'center' });
    return { ok: box.value === value };
  }
  // a picture: the next file window this page opens gets it, instead of the person having to look for the file
  const [head, body] = value.split(','); const type = /^data:(image\/(?:png|jpeg))/.exec(head)?.[1]; if (!type) return { ok: false };
  const file = new File([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], `${kind}.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
  const click = HTMLInputElement.prototype.click; let given;
  const taken = new Promise((r) => { given = r; });
  const give = (input) => {
    HTMLInputElement.prototype.click = click; document.removeEventListener('click', catcher, true);
    const d = new DataTransfer(); d.items.add(file); input.files = d.files;
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); given(true);
  };
  const isPicture = (i) => i?.type === 'file' && /image/.test(i.accept || 'image');
  const catcher = (e) => { const i = e.composedPath()[0]; if (isPicture(i)) { e.preventDefault(); e.stopPropagation(); give(i); } };
  HTMLInputElement.prototype.click = function () { return isPicture(this) ? give(this) : click.call(this); };
  document.addEventListener('click', catcher, true);
  if (kind === 'banner') {
    (await until(() => [...document.querySelectorAll('button')].find((b) => /background image|cover image/i.test(b.getAttribute('aria-label') || ''))))?.click();
    (await until(() => [...document.querySelectorAll('[role="menuitem"]')].find((a) => /cover image/i.test(a.innerText)), 4000))?.click();
    (await until(() => [...document.querySelectorAll('dialog button, [role="dialog"] button')].find((b) => /^upload single photo$/i.test(b.innerText.trim())), 8000))?.click();
  }
  return { ok: await Promise.race([taken, wait(kind === 'banner' ? 4000 : 500).then(() => false)]), armed: true };
}

/* the small box in the corner; world: the extension's */
function panel(at) {
  document.getElementById('acw-helper')?.remove();
  const host = Object.assign(document.createElement('div'), { id: 'acw-helper' }), root = host.attachShadow({ mode: 'open' });
  host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647';
  host.popover = 'manual';
  const NAME = { headline: 'Headline', about: 'About', banner: 'Cover image', photo: 'Profile photo', bio: 'GitHub bio' };
  const el = (t, o = {}, ...kids) => { const n = Object.assign(document.createElement(t), o); n.append(...kids); return n; };
  const say = el('p', { id: 'say', textContent: 'Opening the form…' });
  const next = el('button', { textContent: at.step < at.of ? 'Next step' : 'Finish', className: 'main' }), stop = el('button', { textContent: 'Stop' });
  const send = async (type) => { const r = await chrome.runtime.sendMessage({ type }).catch(() => ({})); if (type === 'stop' || r?.done) host.remove(); };
  next.onclick = () => send('next'); stop.onclick = () => send('stop');
  root.append(el('style', { textContent: '.b{font:15px/1.45 system-ui,sans-serif;width:290px;max-width:80vw;background:#14161B;color:#fff;border-radius:16px;padding:16px 18px;box-shadow:0 8px 30px #0006}p{margin:6px 0 12px}button{font:inherit;font-weight:600;border-radius:99px;border:1px solid #fff6;background:none;color:#fff;padding:8px 16px;margin-right:8px;cursor:pointer}.main{background:#fff;color:#14161B}' }),
    el('div', { className: 'b', role: 'status' }, el('b', { textContent: `${NAME[at.kind]} (${at.step} of ${at.of})` }), say, next, stop));
  // LinkedIn's own forms lie above everything else on the page, so this box has to open on the same level, after them
  document.body.append(host); host.style.margin = '0'; host.style.inset = 'auto auto 16px 16px'; host.style.border = '0'; host.style.padding = '0'; host.style.background = 'none'; host.showPopover?.();
}
function said(kind, r) {
  const host = document.getElementById('acw-helper'); if (!host) return;
  const words = { headline: 'Filled in. Read it, change what you like, then press Save.', about: 'Filled in. Read it, change what you like, then press Save.', bio: 'Filled in. Read it, then press Update profile further down.', banner: 'Your picture is in. Press Save changes, then Save.', photo: 'Your picture is in. Look at it, then press Save.' };
  const not = { banner: 'Press the camera on your cover, then Add cover image and Upload single photo. Your picture is put in for you.', photo: 'Press your profile photo, then choose to upload a photo. Your picture is put in for you.' };
  host.shadowRoot.getElementById('say').textContent = r.after ? 'Saved it? Then go on.' : r.ok ? words[kind] : not[kind] || 'This form looks different today. Use the Copy button in aicoworkerr for this one.';
  if (host.matches(':popover-open')) host.hidePopover(); host.showPopover?.();
}
