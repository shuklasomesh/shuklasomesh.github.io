// The window to the browser in the cloud: you see its screen, tap it, type into it. This device talks straight to that browser, so a password never passes our server.
import { makeAura } from './aura.js';
/* says where the browser presses, from a world the page cannot see */
const SPOT = `addEventListener('mousedown',(e)=>acwSpot(e.clientX+','+e.clientY),true)`;
const FOCUS = `(()=>{let a=document.activeElement;while(a&&a.shadowRoot&&a.shadowRoot.activeElement)a=a.shadowRoot.activeElement;if(!a||a===document.body)return 0;const t=(a.type||'').toLowerCase();if(a.tagName==='IFRAME')return{s:true,n:''};return a.isContentEditable||a.tagName==='TEXTAREA'||(a.tagName==='INPUT'&&!/^(button|submit|checkbox|radio|file|image|reset|range|color)$/.test(t))?{s:t==='password',n:(a.getAttribute('aria-label')||a.placeholder||a.name||'').slice(0,60)}:0})()`;
const KEYS = { Enter: 13, Tab: 9, Backspace: 8, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
export function makeEyes({ $, api, changed }) {
  const box = $('#win'), cv = $('#w-cv'), page = $('#w-page'), type = $('#w-type'), pen = cv.getContext('2d'); let ws = null, n = 0, hold = false, size = { w: 1180, h: 820 }, sent = '', beat = 0, till = 0, fitT = 0, secret = false, first = null; const light = makeAura(box), hand = $('#w-hand'); const wait = new Map();
  const say = (t, bad) => { $('#w-say').textContent = t; $('#w-say').className = bad ? 'bad' : ''; };
  const send = (method, params = {}) => new Promise((ok) => { if (ws?.readyState !== 1) return ok(null); const id = ++n; wait.set(id, ok); setTimeout(() => wait.delete(id) && ok(null), 8000); ws.send(JSON.stringify({ id, method, params })); });
  const evalIn = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value;

  /* ---------- the picture ---------- */
  async function frame(p) {
    send('Page.screencastFrameAck', { sessionId: p.sessionId }); const bytes = Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0)), pic = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })).catch(() => null); if (!pic) return;
    if (cv.width !== pic.width || cv.height !== pic.height) { cv.width = pic.width; cv.height = pic.height; } pen.drawImage(pic, 0, 0); pic.close(); size = { w: p.metadata.deviceWidth, h: p.metadata.deviceHeight }; if (first) { first(); first = null; }
  }
  /* while it is yours the page takes the shape of your screen; while it works it keeps its own */
  async function fit() {
    if (!hold) return; const r = page.getBoundingClientRect(); if (r.width < 50 || r.height < 50) return; const w = Math.round(Math.max(390, Math.min(1280, r.width))), h = Math.round((w * r.height) / r.width);
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: Math.min(2, devicePixelRatio || 1), mobile: false }); await cast(w, h); evalIn('document.activeElement&&document.activeElement!==document.body&&document.activeElement.scrollIntoView({block:"center"});0');
  }
  const cast = (w, h) => { const k = Math.min(2, devicePixelRatio || 1); return send('Page.startScreencast', { format: 'jpeg', quality: 62, maxWidth: Math.round(w * k), maxHeight: Math.round(h * k), everyNthFrame: 1 }); };
  const refit = () => { clearTimeout(fitT); fitT = setTimeout(fit, 300); };
  function room() { const v = window.visualViewport; if (!v || !box.classList.contains('live')) return; box.style.setProperty('--vh', v.height + 'px'); box.style.setProperty('--vt', v.offsetTop + 'px'); refit(); }
  window.visualViewport?.addEventListener('resize', room); window.visualViewport?.addEventListener('scroll', room); addEventListener('resize', room);

  /* its hand: glides to the place it presses, so you can follow it */
  function point(p) { if (hold) return; const c = cv.getBoundingClientRect(), r = page.getBoundingClientRect(), [x, y] = p.split(',').map(Number), l = c.left - r.left + (x / size.w) * c.width, t = c.top - r.top + (y / size.h) * c.height; hand.classList.add('on'); hand.style.transform = `translate(${l}px, ${t}px)`; clearTimeout(point.t); point.t = setTimeout(() => { hand.classList.remove('press'); void hand.offsetWidth; hand.classList.add('press'); }, 420); }

  /* ---------- hands ---------- */
  const at = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * size.w, y: ((e.clientY - r.top) / r.height) * size.h }; };
  const mouse = (t, p, more = {}) => send('Input.dispatchMouseEvent', { type: t, x: p.x, y: p.y, ...more }), LEFT = { button: 'left', buttons: 1, clickCount: 1 };
  let down = null, lastMove = 0;
  cv.onpointerdown = (e) => { if (!hold) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); down = { ...at(e), touch: e.pointerType === 'touch', far: false, last: at(e) }; if (!down.touch) mouse('mousePressed', down, LEFT); };
  cv.onpointermove = (e) => {
    if (!hold) return; const p = at(e); if (down?.touch) { if (!down.far && Math.hypot(p.x - down.x, p.y - down.y) < 9) return; down.far = true; const now = Date.now(); if (now - lastMove < 40) return; lastMove = now; mouse('mouseWheel', down, { deltaX: down.last.x - p.x, deltaY: down.last.y - p.y }); down.last = p; return; }
    const now = Date.now(); if (now - lastMove < 50) return; lastMove = now; mouse('mouseMoved', p, down ? { button: 'left', buttons: 1 } : {});
  };
  cv.onpointerup = async (e) => { if (!hold || !down) return; const d = down; down = null; if (d.touch) { if (d.far) return; ripple(e); await mouse('mouseMoved', d); mouse('mousePressed', d, LEFT); await mouse('mouseReleased', d, { button: 'left', clickCount: 1 }); type.focus({ preventScroll: true }); } else { await mouse('mouseReleased', at(e), { button: 'left', clickCount: 1 }); type.focus({ preventScroll: true }); } setTimeout(field, 180); setTimeout(field, 900); };
  cv.onpointercancel = () => { down = null; }; cv.oncontextmenu = (e) => e.preventDefault();
  cv.addEventListener('wheel', (e) => { if (!hold) return; e.preventDefault(); mouse('mouseWheel', at(e), { deltaX: e.deltaX, deltaY: e.deltaY }); }, { passive: false });
  function ripple(e) { const r = page.getBoundingClientRect(), i = document.createElement('i'); i.className = 'tap'; i.style.left = e.clientX - r.left + 'px'; i.style.top = e.clientY - r.top + 'px'; page.append(i); setTimeout(() => i.remove(), 450); }

  /* ---------- typing: what stands in our field goes over letter by letter, also with a phone keyboard that corrects itself ---------- */
  const key = async (k) => { await send('Input.dispatchKeyEvent', { type: k === 'Enter' ? 'keyDown' : 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: KEYS[k], ...(k === 'Enter' ? { text: '\r' } : {}) }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: KEYS[k] }); };
  let line = Promise.resolve(); const next = (f) => (line = line.then(f, f)); const fresh = () => { type.value = ''; sent = ''; };
  async function field() { const f = await evalIn(FOCUS); box.classList.toggle('typing', !!f); if (f?.s !== secret) { secret = !!f?.s; fresh(); type.type = secret ? 'password' : 'text'; } type.placeholder = f ? (f.s ? 'Password' : f.n || 'Type here') : 'Type here'; }
  type.oninput = () => { const now = type.value, old = sent; sent = now; let i = 0; while (i < old.length && i < now.length && old[i] === now[i]) i++; next(async () => { for (let k = old.length - i; k > 0; k--) await key('Backspace'); if (now.length > i) await send('Input.insertText', { text: now.slice(i) }); }); };
  const press = (k) => next(async () => { await key(k); fresh(); await field(); setTimeout(field, 900); });
  type.onkeydown = (e) => { if (e.isComposing) return; if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey && box.classList.contains('typing'))) { e.preventDefault(); press(e.key); } else if (!type.value && (e.key === 'Backspace' || /^Arrow/.test(e.key))) { e.preventDefault(); next(() => key(e.key)); } };
  $('#w-enter').onclick = () => press('Enter'); $('#w-tab').onclick = () => { press('Tab'); type.focus({ preventScroll: true }); };
  $('#w-back').onclick = () => evalIn('history.back();0'); $('#w-go').onsubmit = (e) => { e.preventDefault(); const u = $('#w-url').value.trim(); if (!hold || !u) return; $('#w-url').blur(); send('Page.navigate', { url: /^https?:/.test(u) ? u.replace(/^http:/, 'https:') : 'https://' + (/^[^\s]+\.[^\s]+$/.test(u) ? u : 'duckduckgo.com/?q=' + encodeURIComponent(u)) }); };

  /* ---------- opening, staying, leaving ---------- */
  const address = (u) => { if (document.activeElement !== $('#w-url')) $('#w-url').value = /^http/.test(u || '') ? u.replace(/^https?:\/\/(www\.)?/, '').split('?')[0].replace(/\/$/, '') : ''; };
  function state(r) { const was = hold; hold = !!r.hold; if (was !== hold && !box.classList.contains('opening')) { light(hold ? '' : 'work'); hand.classList.remove('on'); } if (r.left != null) till = Date.now() + r.left; box.classList.toggle('mine', hold); $('#w-take').hidden = hold; $('#w-done').hidden = !hold; $('#w-url').readOnly = !hold; clock(); }
  function clock() { const m = Math.max(0, Math.ceil((till - Date.now()) / 60e3)); $('#w-left').textContent = m ? `${m} ${m === 1 ? 'min' : 'min'} left` : 'Almost done for today'; }
  async function open({ url = '', take = false, label = '' } = {}) {
    leave(); light('wake'); box.classList.add('live', 'opening'); box.classList.toggle('mine', take); changed(); document.documentElement.classList.add('eyes'); say(label ? `Opening ${label}` : 'Opening the browser'); room(); address(url); let r; try { r = await api('/api/browse/cloud', { open: url, take }); } catch (e) { light(''); box.classList.remove('opening'); say(e.message, true); return false; }
    try {
      const line_ = new WebSocket(r.view); ws = line_; line_.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const f = wait.get(m.id); wait.delete(m.id); return f?.(m.result || null); } if (m.method === 'Page.screencastFrame') frame(m.params); else if (m.method === 'Runtime.bindingCalled' && m.params.name === 'acwSpot') point(m.params.payload); else if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) { address(m.params.frame.url); fresh(); setTimeout(field, 700); } };
      await new Promise((ok, no) => { line_.onopen = ok; line_.onerror = no; setTimeout(no, 12_000); }); line_.onclose = () => { if (ws === line_) close('Closed. You stay signed in.'); };
      state(r); const seen = new Promise((ok) => { first = ok; }); await send('Page.enable'); await send('Runtime.enable'); await send('Runtime.addBinding', { name: 'acwSpot', executionContextName: 'acw-eye' }); await send('Page.addScriptToEvaluateOnNewDocument', { source: SPOT, worldName: 'acw-eye', runImmediately: true }); if (hold) await fit(); else await cast(1180, 820); await Promise.race([seen, new Promise((ok) => setTimeout(ok, 9000))]); say(''); box.classList.remove('opening'); light(hold ? '' : 'work'); field();
      const f = await send('Page.getFrameTree'); address(f?.frameTree?.frame.url || url); clearInterval(beat); beat = setInterval(async () => { try { const s = await api('/api/browse/cloud', {}); if (s.gone) return close('Closed. You stay signed in.'); const was = hold; state(s); if (was && !hold) { say('Signed in. You can close this.'); cast(1180, 820); setTimeout(() => say(''), 5000); changed(); } } catch { /* the next one tells */ } }, 12_000); return true;
    } catch { leave(); light(''); box.classList.remove('opening'); say('The screen of the browser did not come through. Try once more.', true); return false; }
  }
  function leave() { clearInterval(beat); const w = ws; ws = null; for (const f of wait.values()) f(null); wait.clear(); if (w) { w.onclose = null; try { w.close(); } catch { /* closed */ } } fresh(); }
  function close(words = '') { leave(); light(words === 'Signed in' ? 'done' : ''); hand.classList.remove('on'); hold = false; box.classList.remove('live', 'mine', 'opening', 'typing'); document.documentElement.classList.remove('eyes'); pen.clearRect(0, 0, cv.width, cv.height); address(''); say(words); if (words) setTimeout(() => $('#w-say').textContent === words && say(''), 6000); changed(); }
  const tell = async (b, body, f) => { b.disabled = true; try { f(await api('/api/browse/cloud', body)); } catch (e) { say(e.message, true); } finally { b.disabled = false; } };
  $('#w-done').onclick = (e) => tell(e.currentTarget, { end: true }, () => close('Signed in')); $('#w-take').onclick = (e) => tell(e.currentTarget, { take: true }, async (r) => { if (r.gone) return close('The browser has closed.'); state(r); await fit(); field(); });
  $('#w-x').onclick = () => { if (ws) api('/api/browse/cloud', hold ? { end: true } : {}).catch(() => {}); close(); };
  return { open, close, light, live: () => box.classList.contains('live') };
}
