// Penny's room: hand over chats you exported from WhatsApp, see what is still open in them, and answer from your own phone.
import { onlyThem, readChatFile, whoAmI } from './chatfile.js';
import { bot } from './bots.js';
const GROUPS = [['owed', 'They still owe you'], ['asked', 'They asked, nobody answered'], ['quiet', 'Quiet since your price'], ['promise', 'You promised this'], ['repeat', 'Time to order again']];
const MAX = 10, KEEP = 90_000;

export function makePenny(k) {
  const { $, $$, esc, api, toast, openSheet, closeSheet } = k; let d = null, at = 0, picked = [], me = '', reading = null, example = false, agreed = false; const typed = new Map();
  const face = '<span class="bot" data-bot="penny" aria-hidden="true"></span>'; const send = (path, method, body) => api('/api/penny' + path, { method, body: JSON.stringify(body || {}) });
  const cash = (n, cur = '₹') => cur + Number(n || 0).toLocaleString(cur === '₹' ? 'en-IN' : 'en-US'); const here = () => k.current() === 'penny'; const day = (t) => new Date(t.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const back = (t) => { const n = Math.round((Date.parse(new Date().toDateString()) - Date.parse(new Date(t.slice(0, 10) + 'T00:00:00').toDateString())) / 864e5); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 60 ? `${n} days ago` : day(t); };
  const redraw = () => { if (here()) k.render(); };
  async function load(force) {
    if (!k.remote() || (!force && Date.now() - at < 15_000)) return; at = Date.now();
    try { const n = await api('/api/penny'); const same = JSON.stringify(n) === JSON.stringify(d); d = n; me ||= n.me; if (!same) { k.keep('penny', d); if (['team', 'penny'].includes(k.current())) k.soon(); k.badges(); } } catch (x) { if (!d && here()) toast(x.message); }
  }

  /* ---------- the example: made-up people, nothing leaves the page ---------- */
  const ago = (n, h = '18:05') => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10) + 'T' + h; const X = (id, who, kind, amount, what, said, proof, draft, more) => ({ id, chat: id, who, kind, amount, cur: '₹', what, sure: true, due: '', said, proof, draft, state: 'open', ...more });
  const SAMPLE = () => { const items = [
    X('e1', 'Ravi (office party)', 'owed', 4500, 'Ravi said he would pay the rest on Friday.', ago(9), [{ t: ago(9), mine: false, x: 'Baaki 4500 Friday ko bhejta hoon' }], 'Ravi bhai, aapne Friday ko 4500 bhejne ko bola tha. Aaj ho jaye to badhiya.'),
    X('e2', 'Neha', 'asked', 1800, 'Neha asked if the 2 kg cake is still 1800 and got no answer.', ago(12, '21:40'), [{ t: ago(12, '21:40'), mine: false, x: 'Hi, 2kg chocolate cake ka 1800 hi hai na? Sunday ke liye chahiye tha' }], 'Hi Neha, aapne 2kg chocolate cake poocha tha. Haan, 1800 hi hai. Is Sunday ke liye bana doon?'),
    X('e3', 'Cafe Blue', 'quiet', 22000, 'You gave a monthly price and never heard back.', ago(20, '11:15'), [{ t: ago(20, '11:15'), mine: true, x: 'Monthly brownies ka 22,000 hoga, delivery included' }], 'Hi, monthly brownies ka rate bheja tha. Pehle ek hafte ka trial karein?'),
    X('e4', 'Asha', 'repeat', 0, 'Ordered a birthday cake for a day that comes every year.', ago(352), [{ t: ago(352), mine: false, x: 'Mummy ke birthday ka cake confirm hai' }], 'Hi Asha, Mummy ka birthday aa raha hai. Is baar bhi cake bana doon?', { due: ago(-13).slice(0, 10) })];
    return { items, chats: [], total: { cur: '₹', open: 28300, owed: 4500, people: 4, won: 0, wins: 0 } }; };

  /* ---------- choosing files ---------- */
  async function take(files) {
    const bad = []; example = false; let groups = 0;
    for (const f of [...files].slice(0, 20)) { try { for (const c of await readChatFile(f)) { if (c.group) { groups++; continue; } picked = [...picked.filter((x) => x.title !== c.title), { ...c, on: true }]; } } catch (e) { bad.push(/WhatsApp|zip/.test(e.message) ? e.message : `${f.name} did not open.`); } }
    if (picked.length > MAX) { picked = picked.slice(0, MAX); bad.push(`Ten chats at a time. The first ${MAX} are here.`); } if (groups) bad.push(groups === 1 ? 'One group was left out. Penny reads chats with one person.' : `${groups} groups were left out. Penny reads chats with one person.`);
    me = whoAmI(picked, me || d?.me) || me; if (bad.length) toast(bad.slice(0, 2).join(' ')); k.render(); $('#pn-go')?.focus();
  }
  /* what the phone's share menu brought: taken out of its waiting place at once */
  async function shared() {
    if (!('caches' in window) || !(await caches.has('orbit-shared'))) return; const c = await caches.open('orbit-shared'), files = [];
    for (const r of await c.keys()) { const x = await c.match(r); await c.delete(r); if (x && Date.now() - Number(x.headers.get('x-at')) < 864e5) files.push(new File([await x.blob()], decodeURIComponent(x.headers.get('x-name') || 'chat.txt'))); } if (files.length) await take(files);
  }
  const ready = () => picked.filter((c) => c.on), asks = () => !!d?.ask && !d.ok, needMe = () => ready().some((c) => !onlyThem(c) && !c.people.includes(me));
  async function read() {
    const list = ready(); if (!list.length || reading) return; if (needMe()) { $('#pn-me')?.focus(); return toast('Choose which name is yours.'); } if (asks() && !agreed) { $('#pn-ok')?.focus(); return toast('First say if Google may read these.'); } let found = 0, fails = 0;
    for (const c of list) {
      reading = c.title; c.state = 'now'; redraw();
      try {
        let n = 0, i = c.msgs.length; while (i > 0 && n + c.msgs[i - 1].x.length + 30 <= KEEP) n += c.msgs[--i].x.length + 30; const who = c.people.find((p) => p !== me) || c.title;
        const r = await send('/read', 'POST', { ...(agreed ? { google: true } : {}), who: c.people.includes(c.title) && c.title !== me ? c.title : who, me, tz: new Date().getTimezoneOffset(), voice: c.voice, skipped: i, messages: c.msgs.slice(i).map((m) => [m.t, m.by === me ? 1 : 0, m.x]) });
        c.state = 'done'; c.said = r.chat.stop ? 'They asked not to be written to. Left alone.' : r.chat.personal ? 'A personal chat. Nothing was kept.' : r.chat.found ? `${r.chat.found} open` : 'Nothing open'; found += r.chat.found; await load(true);
      } catch (e) { c.state = 'bad'; c.said = e.message; fails++; if (e.status === 429) break; }
    }
    reading = null; picked = picked.filter((c) => c.on && c.state !== 'done'); toast(found ? `Found ${found} open ${found === 1 ? 'thing' : 'things'}.` : fails ? 'Some chats were not read.' : 'Read. Nothing is open in these chats.'); await load(true); redraw();
  }

  /* ---------- the page ---------- */
  const how = () => { const ios = /iP(hone|ad|od)/.test(navigator.userAgent); return `<ol class="key-how pn-how"><li>In WhatsApp, open the chat of a customer.</li><li>Press ${ios ? 'their name at the top, then' : '<b>⋮</b>, <b>More</b>, then'} <b>Export chat</b>, <b>Without media</b>.</li><li>${ios ? 'Press <b>Save to Files</b>, then choose the file here.' : 'Pick <b>aicoworkerr</b> if it is in the list. If not, save the file and choose it here.'}</li></ol>`; };
  const pick = (small) => `<label class="btn ${small ? 'small line' : 'accent'} pn-pick">${small ? 'Add chats' : 'Choose chats'}<input type="file" id="pn-f" multiple accept=".txt,.zip,text/plain,application/zip"></label>`;
  const privacy = () => `<p class="sheet-note pn-pr">The messages go to ${esc(d?.reader || 'the AI')} to be read. aicoworkerr does not store the chat, only the few lines you see here, and you can delete them. Only add chats that are yours.</p>`;
  function chooser() {
    if (!picked.length) return ''; const names = [...new Set(ready().flatMap((c) => c.people))];
    return `<section class="mg-s pn-c"><h3>${reading ? 'Reading your chats' : 'Read these?'}</h3><ul>${picked.map((c, i) => `<li><label class="ck"><input type="checkbox" data-pk="${i}" ${c.on ? 'checked' : ''} ${reading ? 'disabled' : ''}><span><b>${esc(c.title)}</b><small>${c.state === 'now' ? '<span class="thinking">Reading</span>' : c.said ? esc(c.said) : `${c.msgs.length.toLocaleString('en-IN')} messages, last one ${back(c.msgs[c.msgs.length - 1].t)}${c.voice ? `. ${c.voice} voice ${c.voice === 1 ? 'note is' : 'notes are'} not read` : ''}`}</small></span></label></li>`).join('')}</ul>
      ${reading ? '' : `${needMe() ? `<label class="rs-l" for="pn-me">Which name is yours?</label><select id="pn-me" class="ac-i"><option value="">Choose</option>${names.map((n) => `<option ${n === me ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : !me ? '' : `<p class="sheet-note">You are <b>${esc(me)}</b> in these chats. <button class="pact" id="pn-not">That is not me</button></p>`}
      ${asks() ? `<div class="pn-g"><p><b>Google's free AI would read these.</b> Google may use what it reads to improve its products, and people there may see it. Not for chats with private or sensitive things. With your own Claude this does not apply.</p><label class="ck"><input type="checkbox" id="pn-ok" ${agreed ? 'checked' : ''}><span>That is fine for these chats</span></label><button class="btn small line" id="pn-own">Connect my own Claude</button></div>` : ''}<div class="row"><button class="btn accent" id="pn-go" ${ready().length ? '' : 'disabled'}>Read ${ready().length === 1 ? 'this chat' : `${ready().length} chats`}</button><button class="btn line" id="pn-no">Cancel</button></div>${privacy()}`}</section>`;
  }
  const quote = (x) => (x.proof?.length ? `<div class="pn-q">${x.proof.map((m) => `<p class="${m.mine ? 'm' : 'i'}">${esc(m.x)}<small>${m.mine ? 'You' : esc(x.who)}, ${day(m.t)}, ${m.t.slice(11, 16)}</small></p>`).join('')}</div>` : '');
  function card(x) {
    const wrote = x.state === 'written';
    return `<li class="mg pn" data-pn="${x.id}"><div class="pn-h"><p><b>${esc(x.who)}</b><span>${wrote ? `You wrote ${back(x.done_at)}` : x.kind === 'repeat' ? `Due ${day(x.due)}` : back(x.said)}</span></p>${x.amount ? `<strong>${cash(x.amount, x.cur)}</strong>` : ''}</div><p class="pn-w">${esc(x.what)}</p>${quote(x)}
      ${wrote ? '<div class="row"><button class="btn small accent" data-do="won">It worked</button><button class="btn small line" data-do="open">Write again</button><button class="btn small line" data-do="dropped">Close it</button></div>'
        : `<label for="pn-${x.id}">Your message</label><textarea id="pn-${x.id}" rows="2" placeholder="Write it in your own words">${esc(typed.get(x.id) ?? x.draft)}</textarea><div class="row"><button class="btn small accent" data-do="send">Open in WhatsApp</button><button class="btn small line" data-do="dropped">Already settled</button></div>`}</li>`;
  }
  const list = (xs, title) => (xs.length ? `<section class="mg-s"><h3>${title}</h3><ul>${xs.map(card).join('')}</ul></section>` : '');
  function board(s) {
    const open = s.items.filter((x) => x.state === 'open'), sure = open.filter((x) => x.sure), maybe = open.filter((x) => !x.sure), wrote = s.items.filter((x) => x.state === 'written'), later = s.items.filter((x) => x.state === 'later'), t = s.total;
    const big = t.open ? `<p class="pn-n">${cash(t.open, t.cur)}</p><p class="pn-s">is still open with ${t.people === 1 ? 'one person' : `${t.people} people`}.${t.owed ? ` ${cash(t.owed, t.cur)} of it is money they already owe you.` : ''}</p>` : `<p class="pn-s big">${sure.length ? `${sure.length === 1 ? 'One thing is' : `${sure.length} things are`} still open. No sum was written in these chats.` : s.chats.length ? 'Nothing is open in the chats you gave.' : ''}</p>`;
    return `<section class="pn-t">${big}${t.wins ? `<p class="pn-b">${t.won ? `${cash(t.won, t.cur)} came back` : `${t.wins} came back`} after you wrote.</p>` : ''}${t.open && !example ? '<button class="btn small line" id="pn-sh">Share the number</button>' : ''}</section>
      ${GROUPS.map(([id, title]) => list(sure.filter((x) => x.kind === id), title)).join('')}${list(wrote, 'You wrote to them')}
      ${maybe.length ? `<details class="pn-d"><summary>Check these yourself <span>${maybe.length}</span></summary><p class="sheet-note">Something later in the chat may have settled them, so they are not counted.</p><ul>${maybe.map(card).join('')}</ul></details>` : ''}
      ${later.length ? `<details class="pn-d"><summary>Coming up <span>${later.length}</span></summary><ul class="pn-l">${later.map((x) => `<li><b>${esc(x.who)}</b><span>${esc(x.what)}</span><time>${x.due ? day(x.due) : ''}</time></li>`).join('')}</ul></details>` : ''}`;
  }
  const chats = () => (d.chats.length ? `<details class="pn-d"><summary>Chats Penny read <span>${d.chats.length}</span></summary><ul class="pn-l">${d.chats.map((c) => `<li data-ch="${c.id}"><b>${esc(c.who)}</b><span>${day(c.from)} to ${day(c.to)}, ${c.n.toLocaleString('en-IN')} messages.${c.older ? ` ${c.older.toLocaleString('en-IN')} older ones were not read.` : ''}${c.voice ? ` ${c.voice} voice notes were not read.` : ''}${c.phone ? ` Number: +${esc(c.phone)}.` : ''}</span><span class="pn-x"><button class="btn small line" data-c="num">${c.phone ? 'Change number' : 'Add number'}</button><button class="btn small line rl-x" data-c="del">Delete</button></span></li>`).join('')}</ul><button class="btn small line rl-x" id="pn-all">Delete everything Penny kept</button></details>` : '');
  function view() {
    const head = (x = '') => `<header class="room rm-mingle rm-penny">${face}<div class="rm-t"><h2>Open in chats</h2><p>Penny reads the WhatsApp chats you give it and finds the money still sitting in them.</p></div>${x}</header>`;
    if (!k.remote()) return head() + '<p class="ms-none">Penny needs an account. Sign in first.</p>'; if (!d) return head() + '<p class="ms-none">Opening…</p>';
    if (example) return `${head()}<p class="pn-ex">Example. These people are made up. <button class="btn small line" id="pn-xx">Close the example</button></p>${board(SAMPLE())}`; const any = d.items.length || d.chats.length;
    return `${head(any && !picked.length ? `<div class="rm-a">${pick(true)}</div>` : '')}${chooser()}${any ? board(d) + chats() : picked.length ? '' : `<section class="pn-0"><h3>How much is waiting in your chats?</h3><p>Old questions nobody answered, payments that were promised, customers who order every month and stopped. Penny finds them and writes the message.</p>${how()}<div class="row">${pick()}<button class="btn line" id="pn-ex">Show me an example</button></div>${privacy()}</section>`}`;
  }

  /* a picture with the sum and nothing else: no names, no messages */
  async function share() {
    const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1080 }), g = c.getContext('2d'), t = d.total; await document.fonts?.ready; g.fillStyle = '#12492C'; g.fillRect(0, 0, 1080, 1080);
    const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(bot('penny').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="498" ')); await im.decode().catch(() => {}); try { g.drawImage(im, 80, 70, 300, 356); } catch { /* the number is enough */ }
    const css = getComputedStyle(document.documentElement), serif = css.getPropertyValue('--f-serif') || 'serif', sans = css.getPropertyValue('--f-sans') || 'sans-serif'; const n = cash(t.open, t.cur); let px = 230; do g.font = `400 ${px}px ${serif}`; while (g.measureText(n).width > 920 && (px -= 8) > 60);
    g.fillStyle = '#FFCF4D'; g.fillText(n, 80, 700); g.fillStyle = '#fff'; g.font = `500 50px ${sans}`; g.fillText('was still sitting in my', 80, 800); g.fillText('WhatsApp chats.', 80, 866); g.font = `500 36px ${sans}`; g.fillStyle = '#BFE3CE'; g.fillText('Found by Penny, aicoworkerr.si', 80, 990);
    const file = new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'penny.png', { type: 'image/png' }); if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {}); const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: 'penny.png' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Picture saved. It has the sum, no names.');
  }
  function gotIt(x) {
    openSheet(`<h3 class="sheet-title">It worked</h3><form id="pn-w"><label class="rs-l" for="pn-g">How much came in?</label><input id="pn-g" class="ac-i" inputmode="numeric" value="${x.amount || ''}" placeholder="0"><p class="sheet-note">Leave it empty if it was not about money.</p><div class="row"><button class="btn do">Save</button></div></form>`, (s) => { $('#pn-w', s).onsubmit = async (e) => { e.preventDefault(); const n = Number($('#pn-g', s).value.replace(/[^\d.]/g, '')) || 0; await move(x, 'won', { got: n }); closeSheet(); toast(n ? `${cash(n, x.cur)} came back.` : 'Good.'); }; });
  }
  async function move(x, state, more) { try { await send('/' + x.id, 'PUT', { state, ...more }); await load(true); redraw(); } catch (e) { toast(e.message); } }
  function wire(root) {
    load(); shared().catch(() => {}); if (!d) return; const on = (id, f) => { const e = $(id, root); if (e) e.onclick = f; };
    const f = $('#pn-f', root); if (f) f.onchange = () => { take(f.files); f.value = ''; }; root.ondragover = (e) => { if (here() && e.dataTransfer?.types.includes('Files')) e.preventDefault(); }; root.ondrop = (e) => { if (here() && e.dataTransfer?.files.length) { e.preventDefault(); take(e.dataTransfer.files); } };
    on('#pn-ex', () => { example = true; k.render(); scrollTo(0, 0); }); on('#pn-xx', () => { example = false; k.render(); }); on('#pn-no', () => { picked = []; k.render(); }); on('#pn-go', read); on('#pn-not', () => { me = ''; k.render(); $('#pn-me')?.focus(); }); on('#pn-sh', () => share().catch(() => toast('The picture did not work here.')));
    if ($('#pn-ok', root)) $('#pn-ok', root).onchange = (e) => { agreed = e.target.checked; }; on('#pn-own', () => k.ownAI(() => load(true).then(redraw)));
    if ($('#pn-me', root)) $('#pn-me', root).onchange = (e) => { me = e.target.value; k.render(); $('#pn-go')?.focus(); }; $$('[data-pk]', root).forEach((b) => (b.onchange = () => { picked[+b.dataset.pk].on = b.checked; k.render(); $(`[data-pk="${b.dataset.pk}"]`)?.focus(); }));
    on('#pn-all', async () => { if (!confirm('Delete everything Penny kept? The lines, the sums and the list of chats are gone for good. Your WhatsApp is not touched.')) return; await api('/api/penny', { method: 'DELETE' }); d = null; me = ''; await load(true); redraw(); });
    $$('[data-pn] textarea', root).forEach((t) => (t.oninput = () => typed.set(t.closest('[data-pn]').dataset.pn, t.value)));
    $$('[data-do]', root).forEach((b) => (b.onclick = () => {
      const li = b.closest('[data-pn]'), x = (example ? SAMPLE() : d).items.find((i) => i.id === li.dataset.pn), a = b.dataset.do; if (example) return toast('This is only the example. Add your own chats to use it.'); if (a === 'won') return gotIt(x); if (a !== 'send') return move(x, a);
      const t = $('textarea', li), said = t.value.trim(); if (!said) return t.focus(); const c = d.chats.find((y) => y.id === x.chat); window.open(`https://wa.me/${c?.phone || ''}?text=${encodeURIComponent(said)}`, '_blank', 'noopener'); toast(c?.phone ? 'Press send in WhatsApp.' : `Choose ${x.who} in WhatsApp, then press send.`); typed.delete(x.id); move(x, 'written', { draft: said });
    }));
    $$('[data-c]', root).forEach((b) => (b.onclick = async () => {
      const c = d.chats.find((x) => x.id === b.closest('[data-ch]').dataset.ch); if (b.dataset.c === 'del') { if (!confirm(`Delete what Penny kept from ${c.who}?`)) return; await api('/api/penny/chat/' + c.id, { method: 'DELETE' }); await load(true); return redraw(); }
      openSheet(`<h3 class="sheet-title">${esc(c.who)}</h3><form id="pn-p"><label class="rs-l" for="pn-pn">WhatsApp number, with the country code</label><input id="pn-pn" class="ac-i" inputmode="tel" placeholder="91 98260 00000" value="${esc(c.phone || '')}"><p class="key-e" role="alert"></p><div class="row"><button class="btn do">Save</button></div><p class="sheet-note">Then the message opens in the right chat at once.</p></form>`, (s) => { $('#pn-p', s).onsubmit = async (e) => { e.preventDefault(); try { await send('/chat/' + c.id, 'PUT', { phone: $('#pn-pn', s).value }); await load(true); closeSheet(); redraw(); } catch (y) { $('.key-e', s).textContent = y.message; } }; });
    }));
  }
  const waiting = () => { const xs = (d?.items || []).filter((x) => x.state === 'open' && x.sure); return xs.length ? { n: xs.length, text: d.total.open ? `${cash(d.total.open, d.total.cur)} is still open with ${d.total.people === 1 ? 'one person' : `${d.total.people} people`}` : xs.length === 1 ? `${xs[0].who}: ${xs[0].what}` : `${xs.length} things are still open` } : null; };
  return { view, wire, load, warm: (w) => { d ||= w; me ||= w?.me || ''; }, ready: () => (d ? d.chats.length > 0 : null), waiting };
}
