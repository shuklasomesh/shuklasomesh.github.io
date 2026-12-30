// /agents/ : show the agents, give one a task, add yours. Everything other people wrote is put in as text, never as html.
import { mountBots, wakeBots } from '/orbit/bots.js';
const $ = (s) => document.querySelector(s), make = (t, o = {}, ...kids) => { const n = Object.assign(document.createElement(t), o); n.append(...kids); return n; };
const token = (() => { try { return localStorage.getItem('desk.token') || ''; } catch { return ''; } })(); let base = null, now = null;
async function api(path, body) {
  let r; try { base ??= (await (await fetch('/orbit/config.json')).json()).api.replace(/\/+$/, ''); r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) }); } catch { throw new Error('No connection right now. Try again in a minute.'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(r.status === 401 ? 'Sign in first, then come back to this page.' : j.error || 'That did not work. Try again.'); return j;
}
const signIn = () => make('a', { href: '/orbit/', textContent: 'Sign in or make an account' });
const problem = (el, e) => { el.textContent = e.message + ' '; if (!token || /^Sign in first/.test(e.message)) el.append(signIn()); };
function card(a, extra = []) {
  const row = make('div', { className: 'row' }); if (a.live) row.append(make('button', { className: 'btn dark', type: 'button', textContent: 'Give it a task', onclick: () => open(a) }));
  row.append(make('a', { className: 'btn line', href: /^https:\/\//.test(a.link) ? a.link : '#', target: '_blank', rel: 'noopener nofollow ugc', textContent: 'See it' }), ...extra);
  return make('li', {}, make('h3', { textContent: a.name }), make('p', { textContent: a.does }), make('small', { textContent: `${a.kind}. Made by ${a.maker}.${a.used ? ` ${a.used} ${a.used === 1 ? 'task' : 'tasks'} done.` : ''}` }), row);
}
function open(a) { now = a; $('#ag-dt').textContent = a.name; $('#ag-ds').textContent = `Your task goes to ${a.maker}, who made this agent. Leave out passwords and private things.`; $('#ag-q').value = ''; $('#ag-out').textContent = ''; $('#ag-s').textContent = ''; $('#ag-d').showModal(); $('#ag-q').focus(); }
$('#ag-x').onclick = () => $('#ag-d').close();
$('#ag-t').onsubmit = async (e) => {
  e.preventDefault(); const b = e.submitter || $('#ag-t button'), me = now, message = $('#ag-q').value.trim(); if (!message) return; b.disabled = true; $('#ag-out').textContent = ''; $('#ag-s').textContent = `${me.name} is working on it…`;
  try { if (!token) throw new Error('Sign in first, then come back to this page.'); const { reply } = await api(`/api/agents/${me.id}/ask`, { message }); if (now === me) { $('#ag-s').textContent = ''; $('#ag-out').textContent = reply; } } catch (x) { if (now === me) problem($('#ag-s'), x); } b.disabled = false;
};
const act = (a, what, label, body = {}) => make('button', { className: 'btn line', type: 'button', textContent: label, onclick: async (e) => { e.target.disabled = true; try { await api(`/api/agents/${a.id}/${what}`, body); await Promise.all([load(), mine()]); } catch (x) { e.target.disabled = false; $('#ag-n').textContent = x.message; } } });
async function load() { try { const { agents } = await api('/api/agents'); $('#ag-l').replaceChildren(...agents.map((a) => card(a))); $('#ag-n').textContent = agents.length ? '' : 'Nobody has added one yet. Yours can be the first.'; } catch (e) { $('#ag-n').textContent = e.message; } }
async function mine() {
  if (!token) return; let r; try { r = await api('/api/agents/mine'); } catch { return; }
  const wait = r.waiting.map((a) => { const c = card(a, [act(a, 'decide', 'Let it in', { ok: true }), act(a, 'decide', 'Turn it down', { ok: false })]); if (a.endpoint) c.insertBefore(make('small', { textContent: 'Work address: ' + a.endpoint }), c.lastChild); return c; }), ids = new Set(r.waiting.map((a) => a.id));
  $('#ag-m').replaceChildren(...wait, ...r.mine.filter((a) => !ids.has(a.id)).map((a) => { const c = card(a, [act(a, 'remove', 'Remove')]); c.insertBefore(make('small', { textContent: a.state === 'open' ? 'Everybody can see it.' : 'Waiting for a look. Only you see it.' }), c.lastChild); return c; }));
  $('#ag-w').hidden = !$('#ag-m').children.length; if (r.waiting.length) $('#ag-4').textContent = 'Waiting for your yes, and yours';
}
$('#ag-f').onsubmit = async (e) => {
  e.preventDefault(); const f = e.target, b = f.querySelector('button'), say = $('#ag-e'); b.disabled = true; say.textContent = '';
  try { if (!token) throw new Error('Sign in first, then come back to this page.'); const { state } = await api('/api/agents', Object.fromEntries(new FormData(f))); f.reset(); say.textContent = state === 'open' ? 'It is in.' : 'We have it. A person looks at it, then everybody can see it.'; await Promise.all([load(), mine()]); } catch (x) { problem(say, x); } b.disabled = false;
};
mountBots(); wakeBots(); load(); mine();
