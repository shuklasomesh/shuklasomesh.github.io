// Chief's "Grow" page: the goal, today's post for every place, and the people worth talking to with the words ready.
// With the autopilot on, the post goes out by itself where an account is connected. Nothing here follows, connects or comments by itself.
import { makeTalk } from './talk.js';
import { makeLine } from './line.js';
const NAME = { page: 'Our page', linkedin: 'LinkedIn', x: 'X', reddit: 'Reddit', medium: 'Medium', web: 'the web' };
const KIND = { hiring: 'Is hiring', project: 'Needs something built', builder: 'Runs real agents', founder: 'Founder' };
const DAILY = { commented: 10, connected: 5 };

export function makeGrow(k, { plural }) {
  const { $, $$, esc, api, toast, ago, copy } = k;
  let d = null, at = 0, shut = '', place = 'page', show = 'new', busy = '', open = '', set = false; const typed = new Map(); const said = [];
  const n = (x) => new Intl.NumberFormat('en-IN').format(x); const put = (p, b, method = 'POST') => api('/api/grow' + p, { method, body: JSON.stringify(b || {}) });
  const here = () => ['grow', 'chief', 'tasks'].includes(k.current());
  async function load(force) { if (!k.remote() || (!force && Date.now() - at < 15_000)) return; at = Date.now(); try { const x = await api('/api/grow'); shut = ''; const same = JSON.stringify(x) === JSON.stringify(d); d = x; if (!same && k.current() === 'grow') k.soon(); } catch (e) { shut = e.message; if (k.current() === 'grow') k.soon(); } }
  async function go(key, f, ok) { if (busy) return; busy = key; k.render(); try { const r = await f(); if (r?.settings) d = r; ok?.(r); } catch (e) { toast(e.message); } busy = ''; k.render(); }
  const btn = (key, label, doing, cls = 'btn accent', attr = '') => `<button class="${cls}" ${attr} ${busy ? 'disabled' : ''}>${busy === key ? `<span class="thinking">${doing}</span>` : label}</button>`;
  const day = (s) => new Date(s + 'T12:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

  /* ---------- the goal ---------- */
  function setup() {
    const s = d.settings; const by = s.by || new Date(Date.now() + 182 * 864e5).toISOString().slice(0, 10);
    return `<form class="gr-set" id="gr-set"><h3>${s.on ? 'Your goal' : 'Set the goal once'}</h3><div class="gr-3"><p><label for="gr-now">Followers on LinkedIn today</label><input id="gr-now" inputmode="numeric" value="${d.pace ? d.pace.now : ''}" ${s.on ? '' : 'required'} placeholder="1485"></p><p><label for="gr-goal">I want</label><input id="gr-goal" inputmode="numeric" value="${s.goal}"></p><p><label for="gr-by">By</label><input id="gr-by" type="date" value="${by}"></p></div>
      <label for="gr-look">I want to be found by people who need</label><input id="gr-look" value="${esc(s.looking.join(', '))}">
      <label for="gr-about">Who you are, in two lines</label><textarea id="gr-about" rows="2" maxlength="800" placeholder="Software engineer in Indore. I build AI agents and the software around them.">${esc(s.about)}</textarea>
      <label for="gr-facts">True things it may write about</label><textarea id="gr-facts" rows="5" maxlength="4000" placeholder="One per line: what you built, what broke, a number you measured.">${esc(s.facts)}</textarea><p class="sheet-note">It writes from public AI news, open opportunities and these lines. It never makes up a story about you.</p>
      <div class="row">${btn('set', s.on ? 'Save' : 'Start: a post every morning, and new people', 'Saving')}${s.on ? `<button type="button" class="btn line" data-g="off">Stop the mornings</button><button type="button" class="btn line" data-g="shut">Close</button>` : ''}</div></form>`;
  }
  function goal() {
    const p = d.pace; if (!p) return ''; const w = Math.min(100, (p.now / p.goal) * 100); const facts = [p.left ? `${n(p.left)} to go` : 'You are there', p.left && d.settings.by ? `${n(p.need)} a week until ${day(d.settings.by)}` : '', p.had == null ? '' : `${n(p.had)} a week lately`].filter(Boolean);
    return `<section class="gr-goal"><p class="gr-n"><b>${n(p.now)}</b> of ${n(p.goal)} followers on LinkedIn</p><div class="gr-bar" role="img" aria-label="${Math.round(w)} percent"><i style="width:${w}%"></i></div><p class="gr-f">${facts.join(' · ')}</p>
      <form id="gr-count" class="gr-c"><label for="gr-cn">${p.stale ? `Last counted ${esc(day(p.counted))}. What does it say now?` : 'New number'}</label><input id="gr-cn" inputmode="numeric" placeholder="${p.now}"><button class="btn small line">Save</button><button type="button" class="linkish" data-g="set">Change the goal</button></form></section>`;
  }
  const doing = () => { const t = d.posts.find((p) => p.day === d.today); const posted = Object.values(t?.used || {}).filter(Boolean).length; return `<ul class="gr-day" aria-label="Today">${[[posted ? 'Posted' : 'Post once', posted, 1], ['Comments', d.did.commented, DAILY.commented], ['Requests', d.did.connected, DAILY.connected]].map(([l, x, of]) => `<li class="${x >= of ? 'ok' : ''}"><b>${x}<i>/${of}</i></b>${l}</li>`).join('')}</ul>`; };

  /* ---------- the autopilot ---------- */
  const PLACES = { linkedin: 'LinkedIn', threads: 'Threads', bluesky: 'Bluesky', mastodon: 'Mastodon' }; const names = (xs) => xs.map((x) => PLACES[x] || x).join(', ').replace(/, ([^,]*)$/, ' and $1');
  function pilotSays(s, a) {
    if (!s.auto) return 'Chief finds the news, writes, checks and posts. Your own profile gets only the best ones, the page gets one every day.';
    if (!d.places.length) return 'It is on, but no account is connected yet, so nothing can go out.';
    if (a?.state === 'waiting') return `Today's post goes out ${a.go === '00:00' ? 'within five minutes' : 'at ' + a.go} on ${names(a.places)}.`;
    if (a?.state === 'sent') return `Today's post is out on ${names(a.places)}.`;
    if (a?.state === 'stopped') return 'You stopped the post of today.';
    if (a?.state === 'held') return `Held back for you: ${a.why}`;
    if (a?.state === 'failed') return `It did not go out. ${a.why}`;
    return `The next post goes out by itself on ${names(d.places)}, not before ${s.at}.`;
  }
  function pilot() {
    const s = d.settings, a = d.posts.find((p) => p.day === d.today)?.auto; const act = (what, label) => `<button class="btn small line" data-hold="${what}">${label}</button>`;
    const press = a?.state === 'waiting' ? act('stop', 'Stop this post') : ['stopped', 'held', 'failed'].includes(a?.state) && d.places.length ? act('go', 'Send it anyway') : '';
    return `<section class="gr-auto"><div><h3 id="gr-al">Post by itself every day</h3><p>${esc(pilotSays(s, a))}</p></div><label class="cw-sw"><input type="checkbox" role="switch" data-g="auto" aria-labelledby="gr-al" ${s.auto ? 'checked' : ''} ${busy ? 'disabled' : ''}><span></span></label>
      ${s.auto ? `<div class="row"><label for="gr-at">Not before</label><input id="gr-at" type="time" min="08:00" max="20:59" value="${esc(s.at)}">${press}${d.places.includes('linkedin') ? '' : '<button class="btn small accent" data-g="connect">Connect LinkedIn</button>'}</div>` : ''}</section>`;
  }

  /* ---------- today's post ---------- */
  const link = (p, t) => ({ page: 'https://www.linkedin.com/company/144319004/admin/page-posts/published/', linkedin: `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(t)}`, x: `https://x.com/intent/post?text=${encodeURIComponent(t)}`, reddit: `https://www.reddit.com/${p.reddit_place}/submit?type=TEXT&title=${encodeURIComponent(p.reddit_title)}`, medium: 'https://medium.com/new-story' }[place]);
  const wordsOf = (p) => typed.get(p.day + place) ?? (place === 'medium' ? (p.medium ? `# ${p.medium.title}\n\n${p.medium.body}` : '') : place === 'x' && p.x_link && !p.x.includes(p.x_link) ? `${p.x}\n\n${p.x_link}` : place === 'page' ? p.page || p.linkedin : p[place]);
  function today() {
    const p = d.posts.find((x) => x.day === d.today); if (!p) return `<section class="gr-post"><h3>Today: ${esc(d.theme)}</h3><p>Tell it what happened, or let it choose.</p>${tell('')}</section>`;
    const t = wordsOf(p), used = p.used?.[place]; const max = { page: 3000, linkedin: 3000, x: 280 }[place];
    return `<section class="gr-post"><h3>Today: ${esc(p.theme)}</h3>${p.sources?.length ? `<p class="gr-src">From ${p.sources.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a>`).join(', ')}</p>` : ''}<div class="segs" role="tablist" aria-label="Where">${Object.keys(NAME).filter((x) => x !== 'web').map((x) => `<button role="tab" aria-selected="${x === place}" data-place="${x}">${NAME[x]}${p.used?.[x] ? ' ✓' : ''}</button>`).join('')}</div>
      ${place === 'medium' && !p.medium ? `<p>A longer article from the same thought, 500 to 900 words. Once or twice a week is enough.</p>${btn('medium', 'Write the article', 'Writing, about a minute', 'btn accent', 'data-g="medium"')}` : `${place === 'reddit' ? `<p class="gr-r"><b>${esc(p.reddit_title)}</b> <span>for ${esc(p.reddit_place)}. Read the rules there first.</span></p>` : ''}
      <label class="sr" for="gr-t">Text for ${NAME[place]}</label><textarea id="gr-t" rows="${Math.min(20, Math.max(5, Math.ceil(t.length / 74) + t.split('\n').length))}">${esc(t)}</textarea>${max ? `<p class="gr-l" ${t.length > max * 0.8 ? '' : 'hidden'}>${t.length} of ${max}</p>` : ''}
      <div class="row">${used ? `<span class="gr-ok">On ${NAME[place]} ${esc(ago(used.at))}${used.url ? `, <a href="${esc(used.url)}" target="_blank" rel="noopener noreferrer">see it</a>` : ''}</span><button class="btn small line" data-g="undo">Not posted after all</button>` : place === 'linkedin' && d.linkedin ? btn('send', 'Post it on LinkedIn', 'Posting', 'btn accent', 'data-g="send"') : `<button class="btn accent" data-g="copy">Copy and open ${NAME[place]}</button>`}${used ? '' : '<button class="btn line" data-g="used">I posted it</button>'}<button class="btn line" data-g="read">Read it to me</button></div>`}
      ${p.details && ['page', 'linkedin'].includes(place) ? `<details class="gr-more"><summary>When somebody asks for more</summary><p>${esc(p.details)}</p><button class="btn small line" data-g="details">Copy the answer</button></details>` : ''}${tell(p.ask)}</section>`;
  }
  const tell = (ask) => `<form class="gr-tell" id="gr-tell"><label for="gr-w">${esc(ask || 'What really happened this week?')}</label><div class="gr-in"><textarea id="gr-w" rows="2" maxlength="1500" placeholder="One or two honest lines">${esc(typed.get('tell') || '')}</textarea>${mic('gr-w')}</div><div class="row">${btn('post', ask ? 'Write it again with this' : 'Write today\'s post', 'Writing', 'btn line')}</div></form>`;
  const mic = (id) => (navigator.mediaDevices && window.MediaRecorder ? `<button type="button" class="gr-mic" data-mic="${id}" aria-label="Speak instead of typing" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 8a7 7 0 0 0 14 0M12 18v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>` : '');

  /* ---------- people ---------- */
  const SHOW = { new: ['New', (x) => x.state === 'new'], work: ['Work', (x) => ['hiring', 'project'].includes(x.kind) && x.state !== 'no'], saved: ['Kept', (x) => x.state === 'saved'] };
  function person(x) {
    const on = open === x.id; const old = x.born ? ago(new Date(x.born).toISOString()) : '';
    return `<li class="gr-p ${on ? 'on' : ''}"><button class="gr-h" data-open="${x.id}" aria-expanded="${on}"><span class="gr-fit" aria-label="Fits ${x.fit} of 100">${x.fit}</span><span><b>${esc(x.name)}</b><em>${esc(x.role)}</em><span>${esc(x.says)}</span><i>${KIND[x.kind]} on ${NAME[x.place] || 'the web'}${old ? ', ' + esc(old) : ''}${x.did?.commented ? ' · commented' : ''}${x.did?.connected ? ' · request sent' : ''}</i></span></button>
      ${on ? `<div class="gr-b"><p>${esc(x.why)}</p><label for="gc-${x.id}">Comment</label><textarea id="gc-${x.id}" rows="3">${esc(typed.get('c' + x.id) ?? x.comment)}</textarea><div class="row"><button class="btn small accent" data-do="commented" data-id="${x.id}">Copy${x.url ? ' and open the post' : ' it'}</button></div>
        <label for="gn-${x.id}">Note for a connection request</label><textarea id="gn-${x.id}" rows="2" maxlength="300">${esc(typed.get('n' + x.id) ?? x.note)}</textarea><p class="sheet-note">A free account can add a note only a few times a month. Keep the notes for the best people.</p><div class="row"><button class="btn small line" data-do="connected" data-id="${x.id}">Copy and find ${esc(x.name.split(' ')[0])}</button>${x.state === 'saved' ? '' : `<button class="btn small line" data-act="save" data-id="${x.id}">Keep: more like this</button>`}<button class="btn small line" data-act="no" data-id="${x.id}">Not for me</button></div></div>` : ''}</li>`;
  }
  function people() {
    const xs = d.people.filter(SHOW[show][1]); const l = d.last;
    return `<section class="gr-who"><header><h3>People worth talking to</h3>${btn('people', 'Look now', 'Looking, about a minute', 'btn small line', 'data-g="people"')}</header><div class="segs" role="tablist" aria-label="Which people">${Object.entries(SHOW).map(([v, [t, f]]) => `<button role="tab" aria-selected="${v === show}" data-show="${v}">${t} <b>${d.people.filter(f).length}</b></button>`).join('')}</div>
      ${xs.length ? `<ul class="gr-ps">${xs.map(person).join('')}</ul>` : `<p>${show === 'saved' ? 'Press "Keep: more like this" on somebody, and the next search looks for people like them.' : l && !l.read && l.errors?.length ? `The search did not work ${esc(ago(l.at))}: ${esc(l.errors[0])}. A failed morning is tried once more in the afternoon. The searches below work now.` : l ? `Looked ${esc(ago(l.at))}: read ${plural(l.read, 'post')}${l.old ? `, left out ${l.old} that ${l.old === 1 ? 'was' : 'were'} too old` : ''}. The searches below see more, because they are your own.` : 'Nobody yet. Press "Look now", or use a search below.'}</p>`}</section>
      <section class="gr-doors"><h3>Searches that see today</h3><p>Open one. On the page press Ctrl+A, then Ctrl+C, and paste everything below. Chief picks the right people and writes the first words.</p>${['linkedin', 'x', 'reddit', 'medium'].map((pl) => `<p class="gr-d"><b>${NAME[pl]}</b> ${d.doors.filter((x) => x.place === pl).map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.name)}</a>`).join('')}</p>`).join('')}
      <form id="gr-paste"><label for="gr-pt">Paste a post, or the whole page</label><textarea id="gr-pt" rows="4" maxlength="60000">${esc(typed.get('paste') || '')}</textarea>${btn('paste', 'Find the people in this', 'Reading it', 'btn accent')}</form></section>`;
  }

  function view() {
    if (shut) return `<p class="ms-none">${esc(shut)}</p>`; if (!d) return '<p class="ms-none"><span class="thinking">Opening</span></p>';
    if (!d.settings.on || set) return setup(); return `${goal()}${doing()}${pilot()}${today()}${people()}`;
  }
  function wire(root) {
    load(); wireMic(root); const val = (s) => $(s, root)?.value.trim() || ''; const p = d?.posts.find((x) => x.day === d.today);
    root.oninput = (e) => { const t = e.target; if (t.id === 'gr-t') { typed.set(p.day + place, t.value); const l = $('.gr-l', root), max = place === 'x' ? 280 : 3000; if (l) { l.hidden = t.value.length <= max * 0.8; l.textContent = `${t.value.length} of ${max}`; } } else if (t.id === 'gr-w') typed.set('tell', t.value); else if (t.id === 'gr-pt') typed.set('paste', t.value); else if (/^g[cn]-/.test(t.id)) typed.set(t.id[1] + t.id.slice(3), t.value); };
    $('#gr-set', root) && ($('#gr-set', root).onsubmit = (e) => { e.preventDefault(); const b = { on: true, now: val('#gr-now').replace(/\D/g, ''), goal: val('#gr-goal').replace(/\D/g, ''), by: val('#gr-by'), looking: val('#gr-look').split(','), about: val('#gr-about'), facts: val('#gr-facts') }; const first = !d.settings.on; go('set', () => put('', b, 'PUT'), () => { set = false; if (first) setTimeout(() => go('post', () => put('/post')), 50); }); });
    $('#gr-count', root) && ($('#gr-count', root).onsubmit = (e) => { e.preventDefault(); const x = val('#gr-cn').replace(/\D/g, ''); if (x) go('count', () => put('/count', { place: 'linkedin', n: x })); });
    $('#gr-tell', root) && ($('#gr-tell', root).onsubmit = (e) => { e.preventDefault(); const told = val('#gr-w'); if (p && !told) return $('#gr-w', root).focus(); go('post', () => put('/post', { told }), () => { typed.delete('tell'); for (const x of Object.keys(NAME)) typed.delete(d.today + x); }); });
    $('#gr-paste', root) && ($('#gr-paste', root).onsubmit = (e) => { e.preventDefault(); const t = val('#gr-pt'); if (t.length < 60) return $('#gr-pt', root).focus(); go('paste', () => put('/paste', { text: t }), (r) => { typed.delete('paste'); show = 'new'; toast(r.made ? `${plural(r.made, 'person', 'people')} added` : 'Nobody in there fits'); }); });
    $$('[data-place]', root).forEach((b) => (b.onclick = () => { place = b.dataset.place; k.render(); })); $$('[data-show]', root).forEach((b) => (b.onclick = () => { show = b.dataset.show; k.render(); })); $$('[data-open]', root).forEach((b) => (b.onclick = () => { open = open === b.dataset.open ? '' : b.dataset.open; k.render(); $(`[data-open="${b.dataset.open}"]`)?.focus(); }));
    const words = () => $('#gr-t', root)?.value || ''; const mark = (extra) => go('use', () => put('/post/' + p.day, { place, text: place === 'medium' ? '' : words(), ...extra }), () => typed.delete(p.day + place));
    $$('[data-hold]', root).forEach((b) => (b.onclick = () => go('hold', () => put('/hold/' + d.today, { act: b.dataset.hold }))));
    $('#gr-at', root) && ($('#gr-at', root).onchange = (e) => { if (e.target.value) go('at', () => put('', { at: e.target.value }, 'PUT')); });
    const G = { auto: () => go('auto', () => put('', { auto: !d.settings.auto }, 'PUT')), connect: (b) => k.accounts(b), set: () => { set = true; k.render(); }, shut: () => { set = false; k.render(); }, off: () => go('set', () => put('', { on: false }, 'PUT'), () => { set = false; }), people: () => go('people', () => put('/people'), (r) => { show = 'new'; if (!r.last?.made) toast('Nobody new this time. Try a search below.'); }), details: () => copy(p.details, 'Copied. Paste it as your answer'), medium: () => go('medium', () => put(`/post/${p.day}/medium`)), send: () => go('send', () => put('/post/' + p.day, { place, text: words(), send: true }), () => toast('It is on LinkedIn')), copy: () => { const t = words(); copy(t); window.open(link(p, t), '_blank', 'noopener'); }, used: () => mark(), undo: () => mark({ undo: true }), read: () => aloud(words()) };
    $$('[data-g]', root).forEach((b) => (b.onclick = () => G[b.dataset.g](b)));
    $$('[data-act]', root).forEach((b) => (b.onclick = () => go('p', () => put('/p/' + b.dataset.id, { act: b.dataset.act }))));
    $$('[data-do]', root).forEach((b) => (b.onclick = () => { const x = d.people.find((y) => y.id === b.dataset.id), c = b.dataset.do === 'commented'; copy($(`#${c ? 'gc' : 'gn'}-${x.id}`, root).value); const find = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(x.name + ' ' + x.role.split(/[|,@·]/)[0].slice(0, 40))}`; const to = c ? x.url : x.place === 'x' ? `https://x.com/search?q=${encodeURIComponent(x.name)}&f=user` : x.place === 'reddit' ? x.url : find; if (to) window.open(to, '_blank', 'noopener'); go('p', () => put('/p/' + x.id, { act: b.dataset.do })); }));
  }

  /* ---------- speaking ---------- */
  async function text(blob) { const r = await k.voice(blob); return r.text || ''; }
  function wireMic(root) {
    $$('[data-mic]', root).forEach((b) => { let rec = null; b.onclick = async () => { if (rec) return rec.stop(); let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast('Microphone permission is needed.'); } const parts = []; rec = new MediaRecorder(s); rec.ondataavailable = (e) => parts.push(e.data);
      rec.onstop = async () => { s.getTracks().forEach((t) => t.stop()); rec = null; b.setAttribute('aria-pressed', 'false'); b.classList.add('busy'); try { const t = await text(new Blob(parts, { type: (parts[0]?.type || 'audio/webm').split(';')[0] })); const box = $('#' + b.dataset.mic); if (box) { box.value = [box.value.trim(), t].filter(Boolean).join(' '); box.dispatchEvent(new Event('input', { bubbles: true })); box.focus(); } } catch (e) { toast(e.message); } b.classList.remove('busy'); }; rec.start(); b.setAttribute('aria-pressed', 'true'); }; });
  }
  let bar = null, next = '';
  const SAY = { connecting: 'Calling Chief', listening: 'Go ahead, I am listening', thinking: 'Thinking', speaking: 'Speaking' };
  const VO = 'desk.voice', chosen = () => { try { return localStorage.getItem(VO) || 'clear'; } catch { return 'clear'; } }; const voice = async (t) => { const r = await k.api('/api/say', { method: 'POST', body: JSON.stringify({ text: t, voice: chosen() }) }); return Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0)).buffer; };
  const shown = (s, loud) => { if (s === 'off') { bar?.remove(); bar = null; if (next) { const go = next; next = ''; at = 0; k.select(go); } return; } if (!bar) { bar = document.createElement('div'); bar.className = 'gr-talk'; bar.innerHTML = '<i aria-hidden="true"></i><p role="status"></p><p class="gr-heard"></p><button class="btn small">Stop</button>'; $('button', bar).onclick = () => { line.stop(); talk.stop(); }; document.body.append(bar); } bar.dataset.s = s; bar.style.setProperty('--v', loud || 0); const p = $('[role=status]', bar); if (p.textContent !== SAY[s]) p.textContent = SAY[s]; };
  const talk = makeTalk({ voice, fail: (m) => toast(m), state: shown,
    send: async (blob) => { const t = await text(blob); if (!t.trim()) return ''; if (bar) $('.gr-heard', bar).textContent = t; if (/^(stop|bye|bas|band karo|that's all|ok bye)[.! ]*$/i.test(t.trim())) { talk.stop(); return ''; } const r = await put('/talk', { text: t, before: said.slice(-6) }); said.push({ me: false, t }, { me: true, t: r.say }); if (bar) $('.gr-heard', bar).textContent = r.say; if (r.go) next = r.go; load(true); return r.speak || r.say; } });
  let pass = null; const warm = () => { if (!line.can || line.on || (pass && Date.now() - pass.at < 7 * 60e3 && pass.v === chosen())) return; const p = put('/line', { voice: chosen(), hindi: hindi() }), mine = (pass = { p, at: Date.now(), v: chosen() }); p.catch(() => { if (pass === mine) pass = null; }); }; // asked for as soon as the hand goes to the button, so the call starts sooner
  const HI = 'desk.hindi', hindi = () => { try { return localStorage.getItem(HI) === '1' || (localStorage.getItem(HI) === null && navigator.languages.some((l) => /^hi/.test(l))); } catch { return false; } };
  /* the open line first; where it cannot be had, the older way: record, write down, think, read aloud */
  const line = makeLine({ state: shown, open: () => { const p = pass && Date.now() - pass.at < 8 * 60e3 && pass.v === chosen() ? pass.p : put('/line', { voice: chosen(), hindi: hindi() }); pass = null; return p; }, carry: (x) => put('/do', x).then((r) => { if (r.go) next = r.go; load(true); return r; }),
    text: (who, t) => { if (who === 'you') { try { localStorage.setItem(HI, /[\u0900-\u097F]/.test(t) ? '1' : '0'); } catch { /* private mode */ } } if (bar) $('.gr-heard', bar).textContent = t; } });
  const call = async () => { if (line.on) return line.stop(); if (talk.on) return talk.stop(); if (line.can) { const r = await line.start(); if (r === 'mic') return toast('The microphone is not allowed here. Allow it in the browser and press again.'); if (r === 'ok') return; } talk.start(); };
  const ask = async (t) => { const r = await put('/talk', { text: t, before: said.slice(-6) }); said.push({ me: false, t }, { me: true, t: r.say }); load(true); return r; };
  const aloud = (t) => (window.AudioContext || window.speechSynthesis ? (talk.on ? talk.stop() : talk.speak(t.replace(/#\w+/g, ''))) : toast('This browser cannot read aloud.'));
  const talkBtn = () => (talk.can ? `<button class="btn line gr-tb" data-talk>Talk to Chief</button><label class="gr-vo">Voice<select data-voice>${[['clear', 'Clear'], ['calm', 'Calm']].map(([v, l]) => `<option value="${v}" ${v === chosen() ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : '');
  return { view, load, wire, wireMic, mic, talkBtn, ask, wireTalk: (root) => { $$('[data-voice]', root).forEach((s) => (s.onchange = () => { try { localStorage.setItem(VO, s.value); } catch { /* private mode */ } line.stop(); talk.stop(); talk.speak("This is how I sound from now on."); })); $$('[data-talk]', root).forEach((b) => { b.onclick = call; b.onpointerenter = b.onfocus = warm; }); }, here };
}
