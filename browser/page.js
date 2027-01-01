// Runs inside the page the person is signed in to, in a world of its own that the page cannot reach.
// It looks (a list of numbered things) and finds the spot to press. Pressing itself is done by the browser. Passwords, codes and cards are never read.
(() => {
  if (globalThis.acw) return;
  const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim(); let refs = [];
  const SEL = 'a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=menuitem],[role=menuitemradio],[role=tab],[role=option],[role=checkbox],[role=radio],[role=switch],[role=combobox],[role=textbox],[contenteditable=""],[contenteditable=true]';
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'svg', 'HEAD']);
  const typable = (e) => e.isContentEditable || e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && !/^(button|submit|reset|checkbox|radio|file|image|range|color|hidden)$/.test(e.type)) || e.getAttribute('role') === 'textbox';
  const saved = (e) => { try { return e.matches(':autofill'); } catch { return false; } }; // filled from the passwords kept on this computer; what it says is not read
  const secret = (e) => e.type === 'password' || /one-time-code|cc-|password/.test(e.autocomplete || '') || /\b(otp|passcode|password|cvv|cvc|card.?number|security code|verification code|2fa|pin)\b/i.test([e.name, e.id, e.placeholder, e.getAttribute('aria-label')].join(' ').replace(/[_-]/g, ' '));
  const seen = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.02; };
  const inView = (e) => { const r = e.getBoundingClientRect(), h = innerHeight; return r.bottom > -h * 0.25 && r.top < h * 1.5; };
  const labelled = (e) => { const ids = e.getAttribute('aria-labelledby'); return ids ? ids.split(/\s+/).map((i) => e.getRootNode().getElementById?.(i)?.innerText || '').join(' ') : ''; };
  const nameOf = (e) => squash(e.getAttribute('aria-label') || labelled(e) || (typable(e) || e.tagName === 'SELECT' || e.type === 'checkbox' || e.type === 'radio' ? e.labels?.[0]?.innerText || e.placeholder || e.getAttribute('data-placeholder') || e.name : e.innerText || e.value) || e.title || e.querySelector?.('img[alt]')?.alt || e.querySelector?.('svg title')?.textContent || '').slice(0, 140);
  const roleOf = (e) => { const r = e.getAttribute('role'); if (typable(e)) return 'textbox'; if (r && r !== 'presentation' && r !== 'none') return r; return { A: 'link', SELECT: 'combobox', SUMMARY: 'button', BUTTON: 'button' }[e.tagName] || (e.type === 'checkbox' || e.type === 'radio' ? e.type : 'button'); };
  const valueOf = (e) => (e.isContentEditable ? e.innerText : e.tagName === 'SELECT' ? e.selectedOptions[0]?.text : e.type === 'checkbox' || e.type === 'radio' ? (e.checked ? 'on' : 'off') : e.value) || '';
  const searchBox = (e) => e.type === 'search' || e.getAttribute('role') === 'searchbox' || !!e.closest('[role=search]') || /\bsearch\b/i.test(nameOf(e) + ' ' + (e.name || ''));

  function look() {
    refs = [null]; const els = [], out = []; let size = 0; const LIMIT = 14000;
    // an open window on the page covers the rest: only that is looked at
    const top = [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]')].filter((d) => seen(d) && d.getBoundingClientRect().height > 60).pop();
    const add = (t) => { if (size < LIMIT && t) { out.push(t); size += t.length + 1; } };
    const walk = (n) => {
      if (size >= LIMIT) return;
      if (n.nodeType === 3) { const t = squash(n.data); if (t) add(t); return; }
      if (n.nodeType !== 1 && n.nodeType !== 11) return;
      if (n.nodeType === 1) {
        if (SKIP.has(n.tagName) || n.getAttribute('aria-hidden') === 'true') return;
        if (n.tagName === 'IFRAME') { let d = null; try { d = n.contentDocument; } catch { /* another site's */ } if (d?.body && seen(n)) walk(d.body); return; }
        const st = getComputedStyle(n); if (st.display === 'none' || st.visibility === 'hidden') return;
        if (n.matches(SEL) && !(n.type === 'file') && !n.disabled && n.getAttribute('aria-disabled') !== 'true' && refs.length <= 200) {
          if (!seen(n) || !inView(n)) { if (n.shadowRoot || typable(n)) return; }
          else {
            const ref = refs.length, role = roleOf(n), name = nameOf(n), hide = typable(n) && secret(n), value = hide ? '' : role === 'textbox' || ['combobox', 'checkbox', 'radio'].includes(role) ? squash(valueOf(n)).slice(0, 4000) : '';
            if (name || value || role === 'textbox') { refs.push(n); els.push({ ref, role, name, value, ...(hide ? { secret: true, ...(saved(n) ? { filled: true } : {}) } : {}), ...(role === 'textbox' && searchBox(n) ? { search: true } : {}) }); add(`[${ref}] ${role} "${name}"${hide ? ' (private, not read)' : value && role !== 'textbox' ? ` = ${value}` : role === 'textbox' ? ` = "${value.slice(0, 600)}"` : ''}${n.tagName === 'SELECT' ? ' options: ' + [...n.options].slice(0, 30).map((o) => squash(o.text)).join(' | ') : ''}`); return; }
          }
        } else if (/^(P|DIV|SECTION|ARTICLE|LI|TR|H1|H2|H3|H4)$/.test(n.tagName) && !n.childElementCount && !(seen(n) && inView(n))) return;
        if (/^H[1-4]$/.test(n.tagName) && inView(n)) add('#');
      }
      if (n.shadowRoot) walk(n.shadowRoot); for (const c of n.childNodes) walk(c.tagName === 'SLOT' ? c : c);
    };
    walk(top || document.body); const s = document.scrollingElement || document.documentElement;
    return { url: location.href, title: document.title, posts: posts(), text: out.join('\n'), els, more: !top && s.scrollTop + innerHeight < s.scrollHeight - 80 };
  }
  /* the posts a search shows: where each one stands, and what it says. So thirty of them can be weighed at once, without opening any */
  const KINDS = [[/(^|\.)instagram\.com$/, 'a[href*="/p/"],a[href*="/reel/"]'], [/(^|\.)(x|twitter)\.com$/, 'article a[href*="/status/"]:has(time)'], [/(^|\.)reddit\.com$/, 'a[href*="/comments/"]'], [/(^|\.)facebook\.com$/, 'a[href*="/posts/"],a[href*="/permalink"],a[href*="story_fbid"],a[href*="/reel/"]'], [/(^|\.)youtube\.com$/, 'a[href*="/watch?v="],a[href*="/shorts/"]'], [/(^|\.)threads\.(com|net)$/, 'a[href*="/post/"]'], [/(^|\.)linkedin\.com$/, 'a[href*="/feed/update/"],a[href*="/posts/"],[data-urn*="urn:li:activity"],[data-chameleon-result-urn*="urn:li:activity"]'], [/(^|\.)quora\.com$/, 'a[href*="quora.com/"]:not([href*="/profile/"]):not([href*="/topic/"])']];
  function posts() {
    const k = KINDS.find(([re]) => re.test(location.hostname)); if (!k) return []; const got = new Map();
    for (const a of [...document.querySelectorAll(k[1])].slice(0, 240)) {
      const urn = (a.getAttribute('data-urn') || a.getAttribute('data-chameleon-result-urn') || '').match(/urn:li:activity:\d+/)?.[0], href = urn ? `https://www.linkedin.com/feed/update/${urn}/` : a.href; if (!/^https:/.test(href || '')) continue; let u; try { u = new URL(href); } catch { continue; } for (const q of [...u.searchParams.keys()]) if (!['v', 'story_fbid', 'id', 'fbid', 'multi_permalinks'].includes(q)) u.searchParams.delete(q); u.hash = ''; if (/quora/.test(u.hostname) && !/^\/[^/]+-[^/]+$/.test(u.pathname)) continue;
      const box = urn ? a : a.closest('article,[role=article],shreddit-post,search-telemetry-tracker,ytd-video-renderer,ytd-rich-item-renderer,[data-urn],[data-pressable-container],li') || a, alt = [...box.querySelectorAll('img[alt]')].map((i) => i.alt).filter((t) => t.length > 20).join(' '), text = squash(`${box.innerText || ''} ${alt}`).slice(0, 700), was = got.get(u.href); if (!was || was.text.length < text.length) got.set(u.href, { url: u.href, text, by: squash(box.querySelector('[data-testid="User-Name"],[slot=authorName],#channel-name,a[href^="/@"]')?.innerText || '').slice(0, 60), time: box.querySelector('time[datetime]')?.getAttribute('datetime') || '' });
      if (got.size >= 60) break;
    } return [...got.values()];
  }
  const at = (ref) => { const e = refs[ref]; return e && e.isConnected ? e : null; };
  const no = (why) => ({ ok: false, why });
  /* is this still the page the decision was made on? The label and the words in the boxes have to be the same */
  function check(m) {
    if (m.hold) for (const h of m.hold) { const e = at(h.ref); if (!e || squash(valueOf(e)) !== squash(h.value)) return no('the words in the box have changed'); }
    const e = at(m.ref); if (!e) return no('the page has changed'); if (m.label && nameOf(e) !== m.label) return no('the button has changed'); return { ok: true };
  }
  async function spot(ref) {
    const e = at(ref); if (!e) return no('the page has changed'); e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); await new Promise((r) => setTimeout(r, 60));
    let r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, doc = e.ownerDocument, hit = doc.elementFromPoint(x, y); while (hit?.shadowRoot && hit.shadowRoot.elementFromPoint(x, y) && hit.shadowRoot.elementFromPoint(x, y) !== hit) hit = hit.shadowRoot.elementFromPoint(x, y);
    const free = !!hit && (hit === e || e.contains(hit) || hit.contains(e) || !!e.labels && [...e.labels].some((l) => l.contains(hit)));
    for (let w = doc.defaultView; w !== window && w.frameElement; w = w.parent) { const f = w.frameElement.getBoundingClientRect(); x += f.left; y += f.top; }
    return { ok: true, x, y, free, l: x - r.width / 2, t: y - r.height / 2, w: r.width, h: r.height };
  }
  const push = (ref) => { const e = at(ref); if (!e) return no('the page has changed'); e.click(); return { ok: true }; };
  function ready(ref) { // the box is focused and everything in it is marked, so that the new words replace it
    const e = at(ref); if (!e) return no('the page has changed'); if (secret(e)) return no('that box is private'); e.focus(); if (e.select) e.select(); else { const s = e.ownerDocument.getSelection(), g = e.ownerDocument.createRange(); g.selectNodeContents(e); s.removeAllRanges(); s.addRange(g); } return { ok: true, empty: !squash(valueOf(e)) };
  }
  const bare = (s) => String(s ?? '').replace(/[\s\u200b\ufeff]+/g, ''); // an editor makes its own paragraphs
  const has = (ref, t) => { const e = at(ref); return e && bare(valueOf(e)) === bare(t) ? { ok: true } : no('the words did not arrive in the box'); };
  function pick(ref, t) { const e = at(ref); if (!e) return no('the page has changed'); if (e.tagName !== 'SELECT') return no('that is not a list'); const o = [...e.options].find((x) => squash(x.text).toLowerCase() === squash(t).toLowerCase()) || [...e.options].find((x) => squash(x.text).toLowerCase().includes(squash(t).toLowerCase())); if (!o) return no('there is no such option'); e.value = o.value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return { ok: true }; }
  function scroll(dir) { const d = [...document.querySelectorAll('dialog[open],[role=dialog],main,[role=main]')].concat(document.scrollingElement).flatMap((e) => (e ? [e, ...e.querySelectorAll(':scope > *, :scope > * > *')] : [])).filter((e) => e.scrollHeight > e.clientHeight + 100 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY)))[0] || document.scrollingElement; const was = d.scrollTop; d.scrollBy({ top: (dir === 'up' ? -1 : 1) * innerHeight * 0.85, behavior: 'instant' }); return d.scrollTop === was ? no(dir === 'up' ? 'this is the top' : 'this is the end of the page') : { ok: true }; }
  /* the person shows a job once: what they press and what they write is named. Private boxes never are */
  let watching = false, last = null;
  const tell = (x) => { try { globalThis.acwTell?.(JSON.stringify(x)); } catch { /* not watched */ } };
  const target = (e) => (e.composedPath?.()[0] || e.target);
  const wrote = (e) => { if (!watching || !e.isTrusted) return; let b = target(e); b = b.nodeType === 1 ? b : b.parentElement; b = b?.isContentEditable ? b.closest('[contenteditable=""],[contenteditable=true]') || b : b; if (!b || !typable(b)) return; if (secret(b)) { if (last !== b) tell({ act: 'signin' }); last = b; return; } const text = squash(valueOf(b)).slice(0, 600); tell({ act: 'type', name: nameOf(b), text, same: last === b, search: searchBox(b) }); last = b; };
  const pressed = (e) => { if (!watching || !e.isTrusted) return; let b = target(e); b = (b.nodeType === 1 ? b : b.parentElement)?.closest(SEL); if (!b || typable(b) || b.tagName === 'SELECT') return; last = null; const name = nameOf(b); if (name) tell({ act: 'click', role: roleOf(b), name }); };
  const chose = (e) => { const b = target(e); if (watching && e.isTrusted && b?.tagName === 'SELECT') { last = null; tell({ act: 'choose', name: nameOf(b), text: valueOf(b) }); } };
  const key = (e) => { if (!watching || !e.isTrusted || e.key !== 'Enter' || e.shiftKey || e.isComposing) return; const b = target(e); if (b?.nodeType === 1 && typable(b) && !secret(b)) { last = null; tell({ act: 'press', key: 'Enter', name: nameOf(b) }); } };
  function watch(on) { if (on === watching) return { ok: true }; watching = on; last = null; for (const [n, f] of [['input', wrote], ['click', pressed], ['change', chose], ['keydown', key]]) (on ? addEventListener : removeEventListener)(n, f, true); return { ok: true }; }
  /* the page has stopped changing: nothing new for so many milliseconds, or the most it may take */
  const calm = (quiet, most) => new Promise((done) => { let t = setTimeout(end, quiet); const all = setTimeout(end, most), o = new MutationObserver(() => { clearTimeout(t); t = setTimeout(end, quiet); }); function end() { clearTimeout(t); clearTimeout(all); o.disconnect(); done({ ok: true }); } o.observe(document, { childList: true, subtree: true, characterData: true }); });
  globalThis.acw = { calm, look, check, spot, push, ready, has, pick, scroll, watch };
})();
