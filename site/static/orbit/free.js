// Hands-free: what the team may finish without a yes, what goes out next, and what it did alone. The rules live on the server (free.mjs).
const LINES = [
  ['fix', 'Fix failed builds', 'Patch finds the reason and opens a pull request. Your main branch stays as it is.', 'GitHub'],
  ['merge', 'Merge small fixes', 'Only when every check passed. On GitHub, Revert takes it back.', 'GitHub'],
  ['publish', 'Publish the weekly article', 'A second reader checks it first. You get two hours to stop it.', 'GitHub'],
  ['share', 'Post articles on my accounts', '', 'an account'],
  ['talk', 'Answer simple comments on my posts', 'Never about money, a complaint or a promise.', 'an account'],
  ['follow', 'Send follow-ups on applications', 'One email, only to someone you already wrote to and who has not answered.', 'Gmail'],
];
import { mountBots } from './bots.js';
export function makeFree(k) {
  const { $, $$, esc, api, toast, ago, openSheet } = k; let d = null, at = 0, saving = 0;
  const can = (l) => { const c = d?.can?.[l]; return Array.isArray(c) ? c.length > 0 : !!c; };
  const lines = () => LINES.filter(([l, , , need]) => (l !== 'publish' || d?.owner) && (l !== 'follow' || can(l) || d?.open?.mail) && (need !== 'GitHub' || can(l) || d?.open?.github)); // reading mail is not open to everybody: then there is nothing to switch on
  const time = (iso) => { const t = new Date(iso), day = (x) => new Date(x).setHours(0, 0, 0, 0), n = Math.round((day(t) - day(Date.now())) / 864e5); return `${n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : t.toLocaleDateString('en-IN', { weekday: 'long' })}, ${t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`; };
  const face = (who) => `<span class="bot" data-bot="${{ inbox: 'inbox', writer: 'writer', patch: 'patch', mingle: 'mingle' }[who] || 'orbit'}" aria-hidden="true"></span>`;
  const take = (n) => { const same = JSON.stringify(n) === JSON.stringify(d); d = n; k.keep('hands', d); if (!same && k.current() === 'team') k.soon(); return same; };
  async function load(force) { if (!k.remote() || (!force && Date.now() - at < 20_000)) return; at = Date.now(); try { take(await api('/api/hands')); } catch (x) { if (force) toast(x.message); } }

  /* one line on the team page */
  function strip() {
    if (!k.remote() || !d) return ''; const did = d.log.filter((x) => Date.now() - Date.parse(x.at) < 864e5).length; const s = [d.next.length && `${d.next.length} going out soon`, did && `${did} done since yesterday`, d.stuck.length && `${d.stuck.length} did not go out`].filter(Boolean).join(', ');
    return `<section class="hf${d.on ? ' on' : ''}" aria-label="Hands-free"><div><b>${d.on ? 'Hands-free is on' : 'Tired of saying yes?'}</b><p>${d.on ? (s ? s + '.' : 'Nothing is going out right now.') : 'Let your team finish some work alone. You choose what, and you can stop anything.'}</p></div><button class="btn small ${d.on ? 'line' : 'accent'}" id="hf-open">${d.on ? 'See it' : 'Set up Hands-free'}</button></section>`;
  }
  function wire(root) { load(); const b = $('#hf-open', root); if (b) b.onclick = sheet; }

  const row = ([l, title, sub, need]) => { const ok = can(l), text = l === 'share' ? (ok ? `On ${d.can.share.join(', ')}. LinkedIn is not one of them: it wants your own press.` : 'On your own Bluesky, Threads, Mastodon or channel. You get 30 minutes to stop it.') : sub;
    return `<li class="${ok ? '' : 'no'}"><label class="hf-l"><span><b>${title}</b><em>${esc(text)}</em></span><span class="cw-sw"><input type="checkbox" role="switch" data-hf="${l}" ${d[l] ? 'checked' : ''} aria-label="${title}"><span></span></span></label>${ok ? '' : `<button class="btn small line" data-need="${l}">Connect ${need}</button>`}</li>`; };
  const next = (x) => `<li>${face(x.who)}<div><b>${esc(x.title)}</b><em>${esc(time(x.go_at))}</em>${x.body ? `<details><summary>Read it</summary><p>${esc(x.body)}</p></details>` : x.url ? `<a href="${esc(x.url)}">Read it</a>` : ''}<div class="row"><button class="btn small line" data-hx="stop" data-id="${x.id}">Stop it</button><button class="btn small line" data-hx="now" data-id="${x.id}">Send now</button></div></div></li>`;
  const did = (x) => `<li>${face(x.who)}<div><b>${esc(x.text)}</b><em>${esc(ago(x.at))}</em><div class="row">${/^(https:\/\/|\/orbit\/)/.test(x.url || '') ? `<a class="btn small line" href="${esc(x.url)}"${x.url.startsWith('/') ? '' : ' target="_blank" rel="noopener"'}>Open</a>` : ''}${x.undo === 'article' ? `<button class="btn small line" data-hx="undo" data-id="${x.id}">Take it down</button>` : ''}</div></div></li>`;
  const html = () => `<h3 class="sheet-title">Hands-free</h3>
    <label class="hf-main"><span><b>Work without asking me</b><em>${d.on ? 'On. Articles, posts and emails wait a while first, and never go out at night.' : 'Off. Everything waits for your yes.'}</em></span><span class="cw-sw"><input type="checkbox" role="switch" data-hf="on" ${d.on ? 'checked' : ''} aria-label="Work without asking me"><span></span></span></label>
    ${d.next.length ? `<h4>Going out next</h4><ul class="hf-n">${d.next.map(next).join('')}</ul>` : ''}
    ${d.stuck.length ? `<h4>Did not go out</h4><ul class="hf-n">${d.stuck.map((x) => `<li>${face(x.who)}<div><b>${esc(x.title)}</b><em>${esc(x.why || '')}</em></div></li>`).join('')}</ul>` : ''}
    ${d.next.length || d.stuck.length ? '<h4>What they may do alone</h4>' : ''}
    <ul class="hf-ls${d.on ? '' : ' off'}">${lines().map(row).join('')}</ul>
    ${d.on && !k.pushOn() ? '<div class="hf-p"><p>With notifications on, you can stop something from your phone without opening the app.</p><button class="btn small accent" id="hf-push">Turn on notifications</button></div>' : ''}
    ${d.log.length ? `<h4>Done without you</h4><ul class="hf-n">${d.log.slice(0, 12).map(did).join('')}</ul>` : ''}
    <h4>Always asks you</h4><p class="hf-a">Messages to people you do not know, WhatsApp, LinkedIn, money, deleting, and changes on your other platforms.</p>
    <div class="row"><button class="btn small line" id="hf-times">When they work</button></div>`;
  async function sheet() { if (!k.remote()) return toast('Hands-free needs an account. Sign in first.'); if (!d) await load(true); if (!d) return; openSheet(html(), hook); if (!saving) load(true).then(again); }
  const again = () => { const b = $('#sheet-body'); if (b?.querySelector('.hf-main') && !$('#sheet').hidden) { const open = [...b.querySelectorAll('details')].map((x) => x.open), f = document.activeElement?.dataset?.hf; b.innerHTML = html(); hook(b); b.querySelectorAll('details').forEach((x, n) => (x.open = open[n])); if (f) b.querySelector(`[data-hf="${f}"]`)?.focus(); } };
  function hook(b) { mountBots(b);
    $$('[data-hf]', b).forEach((x) => (x.onchange = async () => { saving++; try { take(await api('/api/hands', { method: 'PUT', body: JSON.stringify({ [x.dataset.hf]: x.checked }) })); } catch (e) { toast(e.message); } finally { saving--; } again(); if (x.dataset.hf === 'on') toast(d.on ? 'On. They finish the chosen work alone.' : 'Off. Nothing more goes out by itself.'); }));
    $$('[data-hx]', b).forEach((x) => (x.onclick = async () => { const w = x.dataset.hx; if (w === 'undo' && !confirm('Take this article off your site? The text stays with Writer as a draft.')) return; x.disabled = true; try { take(await api('/api/hands/' + x.dataset.id, { method: 'POST', body: JSON.stringify({ act: w }) })); toast(w === 'stop' ? 'Stopped. It will not go out.' : w === 'undo' ? 'Taken down. The site needs a minute or two.' : d.stuck.some((y) => y.id === x.dataset.id) ? 'It did not go out. The reason is on the list.' : 'It is out.'); } catch (e) { toast(e.message); await load(true); } again(); }));
    $$('[data-need]', b).forEach((x) => (x.onclick = () => { const l = x.dataset.need; if (['fix', 'merge', 'publish'].includes(l)) return k.connect().start('github', { view: 'team' }, x); if (l === 'follow') return k.gmail(); k.connect().sheet(); }));
    if ($('#hf-times', b)) $('#hf-times', b).onclick = k.times; if ($('#hf-push', b)) $('#hf-push', b).onclick = async () => { await k.enablePush(); again(); };
  }
  return { load, strip, wire, sheet, warm: (x) => { d ||= x; } };
}
