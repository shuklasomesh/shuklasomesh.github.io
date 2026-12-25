// Your website, handed over once: Patch repairs it, Writer answers what people search, Radar and Mingle go where people ask.
// The work itself is on the server (orbit-server/site.mjs) and goes on when this page is closed.
import { headline, previews, problems } from './sitecard.js';
const WHO = [['patch', 'Patch'], ['writer', 'Writer'], ['radar', 'Radar'], ['mingle', 'Mingle']];

export function makeSite(k) {
  const { $, $$, esc, api, toast, ago } = k; let d = null, at = 0, sel = '', adding = false, busy = '', err = '', typed = ''; const going = new Set();
  const face = (b) => `<span class="bot" data-bot="${b}" aria-hidden="true"></span>`, here = () => k.current() === 'site', send = (p, body, method = 'POST') => api(p, { method, body: JSON.stringify(body || {}) }), wait = (ms) => new Promise((r) => setTimeout(r, ms)), n_ = (n, w, many = w + 's') => `${n} ${n === 1 ? w : many}`;
  const sites = () => d?.sites || [], one = () => sites().find((s) => s.id === sel) || sites()[0] || null, redraw = () => { if (here() || k.current() === 'team') k.soon(); };
  const put = (s) => { d ||= { sites: [], max: 3 }; const i = d.sites.findIndex((x) => x.id === s.id); if (i < 0) d.sites.push(s); else d.sites[i] = s; k.keep('site', d); redraw(); return s; };
  async function load(force) {
    if (!k.remote() || (!force && Date.now() - at < 20_000)) return; at = Date.now();
    try { const n = await api('/api/sites'); const same = JSON.stringify(n) === JSON.stringify(d); d = n; if (!same) { k.keep('site', d); redraw(); } } catch (x) { if (!d && here()) toast(x.message); } for (const s of sites()) drive(s.id);
  }
  const next = (s) => (s?.on && ['read', ...WHO.map((w) => w[0])].find((w) => s.team[w]?.state === 'waiting' && !(s.team[w].later > Date.now()) && (w === 'read' || w === 'patch' || s.read || s.team.read?.state !== 'waiting'))) || '';
  /* each call is one coworker's turn; the server takes over when this page is closed */
  async function drive(id) {
    if (going.has(id)) return; going.add(id); let bad = 0;
    try { for (;;) { const s = sites().find((x) => x.id === id); if (!next(s)) break; try { const r = await send(`/api/sites/${id}/step`); bad = 0; put(r.site); if (r.site.busy) await wait(4000); } catch (x) { if (x.status === 404) { d.sites = d.sites.filter((y) => y.id !== id); redraw(); break; } if (x.status === 429 || ++bad > 2) break; await wait(3000 * bad); } } } finally { going.delete(id); }
    k.changed(); // what they made shows up in their own rooms too
  }
  async function add(url, start) {
    busy = 'add'; err = ''; typed = url; redraw(); let s = null; try { s = (await send('/api/sites', { url, start })).site; sel = s.id; adding = false; typed = ''; } catch (x) { err = x.message; }
    busy = ''; if (s) { put(s); drive(s.id); } else k.soon(); return s;
  }
  /* someone looked at their site on /check/ before they had an account */
  async function adopt() { let u = ''; try { u = localStorage.getItem('acw.site') || ''; } catch { /* private mode */ } if (!u || !k.remote()) return; localStorage.removeItem('acw.site'); k.select('site'); await add(u, true); }

  /* ---------- what each one is doing, in a line ---------- */
  function line(s, w) {
    const t = s.team[w] || {}, rd = s.team.read || {}, held = w !== 'patch' && !s.read && rd.state === 'waiting';
    if (!s.on) return ['Stopped.', '']; if (t.state === 'waiting') return t.later > Date.now() ? [`Tries again ${k.clock(new Date(t.later).toISOString())}. ${t.note || ''}`, t.n ? w : ''] : next(s) === w ? ['<span class="thinking">On it now</span>', ''] : held ? [rd.later > Date.now() ? `Starts ${k.clock(new Date(rd.later).toISOString())}, when the site has been read. ${rd.note || ''}` : 'Starts when the site has been read.', ''] : ['Next in line.', ''];
    if (t.state === 'connect' && !s.code) return ['Cannot reach your code yet: signing in with GitHub is not open here. Every repair below says what to do, for you or whoever built the site.', '']; if (t.state === 'connect') return ['Needs to reach your code. Connect GitHub once, then it starts.', 'github']; if (t.state === 'yours') return [t.note, w]; if (t.state === 'stuck') return [`Could not go on. ${t.note || ''}`, 'again']; if (t.state === 'none') return [t.note || 'Nothing to do.', ''];
    if (w === 'patch') { const j = s.job; return !j ? ['Its job is no longer in the list.', w] : j.state === 'working' ? ['<span class="thinking">Working on your code</span>', w] : j.state === 'waiting' ? ['Has something to ask or show you.', w] : [j.pr ? 'The changes are in a pull request. Merge it, then look again.' : 'Finished. Read what it found.', w]; }
    if (w === 'writer') return [t.note || `${n_(t.n || 0, 'article')} written. ${t.held ? 'It waits until you have read the last one.' : 'One more each week.'}`, w];
    return t.last || t.n ? [w === 'radar' ? `${n_(t.n || 0, 'person', 'people')} found so far. Looks again every week.` : `${n_(t.n || 0, 'conversation')} found so far, with what you could say. Looks again every week.`, w] : [w === 'radar' ? 'Nobody found yet. It looks again every week.' : 'No conversation found yet. It looks again every week.', 'open:' + w];
  }
  const LABEL = { patch: 'See the work', writer: 'Read them', radar: 'Meet them', mingle: 'See them', github: 'Connect GitHub', again: 'Try again' };
  const form = () => `<form class="st-f" id="st-f" novalidate><label for="st-u">${sites().length ? 'Another website' : 'Which website is yours?'}</label><input id="st-u" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="300" placeholder="example.com" value="${esc(typed)}" ${busy ? 'disabled' : ''}><button class="btn accent" ${busy ? 'disabled' : ''}>${busy === 'add' ? '<span class="thinking">Looking at it</span>' : 'Look at it'}</button>${sites().length ? '<button class="btn line" type="button" data-st="cancel">Cancel</button>' : ''}${err ? `<p class="bad" role="alert">${esc(err)}</p>` : ''}</form>`;
  function view() {
    const s = one(), top = `<button class="linkish" data-seg="team">← Your team</button>`;
    if (!s || adding) return `${top}<section class="floor-top"><h2>You built it. Now people need to find it.</h2></section>${!d && !busy ? '<p class="thinking">Opening</p>' : form()}`;
    const r = { ...s.check, host: s.host, url: s.url }, many = sites().length > 1;
    return `${top}${many ? `<div class="st-m" role="group" aria-label="Your websites">${sites().map((x) => `<button data-site="${x.id}" aria-pressed="${x === s}">${esc(x.host)}</button>`).join('')}</div>` : ''}
      <section class="floor-top"><h2>${esc(s.host)}</h2><p>${headline(r)} <span class="muted">Looked at ${esc(ago(s.check.at))}.</span></p>${s.trouble ? `<p class="st-r">The last look did not work: ${esc(s.trouble.text)}</p>` : ''}</section>
      <ul class="st-w" aria-live="polite">${WHO.map(([w, name]) => { const [t, go] = line(s, w); return `<li>${face(w)}<div><b>${name}</b><span class="s">${t.startsWith('<') ? t : esc(t)}</span></div>${go ? `<button class="btn small ${go === 'github' ? 'accent' : 'line'}" data-go="${go.replace('open:', '')}">${LABEL[go] || 'Open'}</button>` : ''}</li>`; }).join('')}</ul>
      <div class="st-h">${s.on ? '' : '<button class="btn accent" data-st="start">Put them to work</button>'}<button class="btn line" data-st="look" ${busy ? 'disabled' : ''}>${busy === 'look' ? '<span class="thinking">Looking</span>' : 'Look again'}</button>${s.on ? '<button class="btn line" data-st="stop">Stop them</button>' : ''}${sites().length < (d.max || 3) ? '<button class="btn line" data-st="add">Add a website</button>' : ''}<button class="linkish" data-st="gone">Take it away</button></div>
      ${s.fixed?.length ? `<section class="st-s"><h3>Repaired</h3><ul class="st-d">${s.fixed.map((x) => `<li>${esc(x.title)} <time class="muted">${esc(ago(x.at))}</time></li>`).join('')}</ul></section>` : ''}
      ${r.problems.length ? `<section class="st-s"><h3>In the way</h3>${problems(r, esc)}</section>` : ''}
      <section class="st-s"><h3>What a stranger sees</h3>${previews(r, esc)}</section>
      ${s.read?.questions?.length ? `<section class="st-s"><h3>What your customers search</h3><ul class="st-d">${s.read.questions.map((q) => { const w = (s.wrote || []).find((x) => x.ask === q.ask); return `<li class="${w ? '' : 'no'}">${esc(q.ask)}${w ? ' <span class="muted">article written</span>' : ''}</li>`; }).join('')}</ul></section>` : ''}`;
  }
  function wire(root) {
    load(); const s = one(); const act = async (what) => { busy = what; k.render(); try { put((await send(`/api/sites/${s.id}/${what}`)).site); drive(s.id); return true; } catch (x) { toast(x.message); } finally { busy = ''; k.soon(); } };
    $$('[data-seg]', root).forEach((b) => (b.onclick = () => k.select(b.dataset.seg)));
    const f = $('#st-f', root); if (f) f.onsubmit = (e) => { e.preventDefault(); const v = $('#st-u', f).value.trim(); if (!v) return $('#st-u', f).focus(); add(v, false); };
    $$('[data-site]', root).forEach((b) => (b.onclick = () => { sel = b.dataset.site; k.render(); }));
    $$('[data-go]', root).forEach((b) => (b.onclick = () => { const g = b.dataset.go; if (g === 'github') return k.connect().sheet(); if (g === 'again') return act('start'); if (g === 'patch' && s.job) k.patch().open(s.job.id); if (g === 'radar') return k.people(); k.select(g); }));
    $$('[data-st]', root).forEach((b) => (b.onclick = async () => {
      const a = b.dataset.st; if (a === 'add' || a === 'cancel') { adding = a === 'add'; err = ''; k.render(); return $('#st-u')?.focus(); }
      if (a === 'gone') { if (!confirm(`Take ${s.host} away? The coworkers stop working on it. What they already made stays.`)) return; try { await api(`/api/sites/${s.id}`, { method: 'DELETE' }); d.sites = d.sites.filter((x) => x.id !== s.id); sel = ''; k.keep('site', d); k.render(); } catch (x) { toast(x.message); } return; }
      if (a === 'look') { const had = s.check.problems.length; if (await act('look')) { const now = one().check.problems.length; toast(now < had ? `${n_(had - now, 'thing')} less in the way.` : now > had ? 'Something new is in the way.' : 'Nothing changed since the last look.'); } return; } act(a);
    }));
  }
  /* on the team floor: one line that says how it stands */
  function card() {
    if (!k.remote()) return ''; const s = one(); if (!s) return d ? `<section class="st-t"><button class="st-c" data-site-open><span class="fs">${WHO.map(([w]) => face(w)).join('')}</span><span><b>You built something. Nobody came?</b><em>Give your link. Four coworkers work on it and go looking for your people.</em></span><i>Start</i></button></section>` : '';
    const up = next(s), now = up === 'read' ? ['', 'Writer'] : WHO.find(([w]) => w === up); return `<section class="st-t"><button class="st-c" data-site-open><span class="fs">${WHO.map(([w]) => face(w)).join('')}</span><span><b>${esc(s.host)}</b><em>${!s.on ? 'Nobody works on it yet.' : now ? `${now[1]} is on it.` : s.team.patch?.state === 'connect' && s.code ? 'Patch needs GitHub to repair it.' : s.check.problems.length ? `${n_(s.check.problems.length, 'thing')} still in the way.` : 'Nothing is in the way. They look for your people.'}</em></span><i>Open</i></button></section>`;
  }
  const wireCard = (root) => { load(); $$('[data-site-open]', root).forEach((b) => (b.onclick = () => k.select('site'))); };
  /* an article goes onto their own website as a change they approve */
  async function place(i, markdown) { try { const r = await send('/api/sites/article', { item: i.id, markdown }); k.patch().open(r.job); k.patch().load(true); k.select('patch'); return true; } catch (x) { if (/^Connect GitHub/.test(x.message)) { $('#blog').close(); k.connect().sheet(); } toast(x.message); return false; } }
  return { view, wire, card, wireCard, adopt, place, load, any: () => sites().length > 0, warm: (w) => { d ||= w; } };
}
