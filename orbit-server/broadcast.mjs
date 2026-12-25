// One WhatsApp message to many people who agreed to get it, through Meta's official Cloud API and the owner's own number.
//   - Only an approved template, only to people whose agreement is recorded, never to someone who said stop.
//   - A test to the owner's own phone comes first. Then the owner presses Send and types the number of people.
//   - It keeps inside Meta's daily limit, can be stopped at any moment, and never sends twice to the same person.
import { seal, unseal } from './vault.mjs';
import { GRAPH } from './creators.mjs';
import { isOwner } from './pipeline.mjs';
import { record } from './crew.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const rid = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const BATCH = 10, MAX_PEOPLE = 5000, DAY = 864e5;
export const STOP_RE = /^\s*(stop|unsubscribe|band karo|band|mat bhejo|no more|रोको|बंद करो|बंद|मत भेजो)\s*[.!]*\s*$/iu;
/* India marketing rate as published by several resellers for 2026; Meta bills, and its own rate card decides */
export const RATE_INR = 0.8631;
const mask = (n) => '+' + n.slice(0, 2) + ' ' + '•'.repeat(Math.max(0, n.length - 6)) + n.slice(-4);

export function readPeople(raw) {
  const good = new Map(), bad = [];
  for (const l of String(raw || '').split(/\r?\n/).slice(0, 6000)) {
    if (!l.trim()) continue; const m = l.match(/\+?\d[\d\s()-]{8,18}\d/); let n = m ? m[0].replace(/\D/g, '') : '';
    if (/^0[6-9]\d{9}$/.test(n)) n = n.slice(1); if (/^[6-9]\d{9}$/.test(n)) n = '91' + n;
    if (!/^[1-9]\d{10,14}$/.test(n) || (n.startsWith('91') && !/^91[6-9]\d{9}$/.test(n))) { bad.push(line(l, 60)); continue; }
    const name = line(l.replace(m[0], ' ').replace(/[,;\t|"]+/g, ' '), 60); if (!good.has(n) || name) good.set(n, { n, name });
  }
  return { good: [...good.values()], bad };
}
const people = (repo, uid) => repo.getSetting(uid, 'wa_people', []);
const conn = (repo, uid) => repo.getSetting(uid, 'wa', null);
async function meta(ctx, uid, c, path, init = {}) {
  const r = await (ctx.cfg.fetchImpl || fetch)(`${GRAPH}/${path}`, { ...init, headers: { authorization: 'Bearer ' + (await unseal(ctx, uid, c.token)), 'content-type': 'application/json' }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(line(j.error?.error_data?.details || j.error?.message || 'Meta answered ' + r.status, 240)), { status: 502, code: j.error?.code }); return j;
}
const limitOf = (v) => { const m = String(v || '').toUpperCase().match(/(\d+)(K)?/); return /UNLIMITED/i.test(v) ? Infinity : m ? Number(m[1]) * (m[2] ? 1000 : 1) : 250; };
async function connect(ctx, uid, b) {
  const phone_id = line(b.phone_id, 30), waba_id = line(b.waba_id, 30), token = String(b.token || '').trim(), secret = String(b.app_secret || '').trim();
  if (!/^\d{8,25}$/.test(phone_id) || !/^\d{8,25}$/.test(waba_id)) throw fail(400, 'Both IDs are long numbers from WhatsApp Manager. Copy them again.'); if (token.length < 40) throw fail(400, 'That access token looks too short. Copy it again.');
  const c = { phone_id, waba_id, token: await seal(ctx, uid, token), ...(secret ? { secret: await seal(ctx, uid, secret) } : {}), hook: rid() + rid(), at: new Date().toISOString() };
  let i; try { i = await meta(ctx, uid, c, `${phone_id}?fields=display_phone_number,verified_name,quality_rating`); } catch (e) { throw fail(400, 'Meta said no: ' + e.message); }
  c.phone = i.display_phone_number || ''; c.name = i.verified_name || ''; c.quality = i.quality_rating || '';
  await ctx.repo.setSetting(uid, 'wa', c); await ctx.repo.setSetting(uid, 'wa_hook:' + c.hook, true); return { phone: c.phone, name: c.name };
}
/* approved templates that this screen can fill: plain text variables in the body, no header media, no variable buttons */
async function templates(ctx, uid, c) {
  const j = await meta(ctx, uid, c, `${c.waba_id}/message_templates?status=APPROVED&limit=100&fields=name,language,category,components`);
  return (j.data || []).map((t) => {
    const cs = t.components || []; const body = cs.find((x) => x.type === 'BODY')?.text || ''; const head = cs.find((x) => x.type === 'HEADER'); const vars = [...new Set(body.match(/\{\{\s*[\w]+\s*\}\}/g) || [])].map((x) => x.replace(/[{}\s]/g, ''));
    const ok = !(head && (head.format !== 'TEXT' || /\{\{/.test(head.text || ''))) && !cs.some((x) => x.type === 'BUTTONS' && (x.buttons || []).some((y) => /\{\{/.test(y.url || '') || ['OTP', 'COPY_CODE', 'FLOW', 'CATALOG', 'MPM'].includes(y.type)));
    return { name: t.name, lang: t.language, kind: t.category, body, vars, ok, stop: /stop|बंद|रोक|band/i.test(JSON.stringify(cs)) };
  });
}
function message(c, to) {
  const fill = (v) => line(String(v).replace(/\{name\}/gi, to.name || c.no_name || 'there'), 300); const named = c.keys.some((k) => !/^\d+$/.test(k));
  return { messaging_product: 'whatsapp', to: to.n, type: 'template', template: { name: c.template, language: { code: c.lang }, ...(c.keys.length ? { components: [{ type: 'body', parameters: c.keys.map((k, n) => ({ type: 'text', ...(named ? { parameter_name: k } : {}), text: fill(c.vars[n]) || '-' })) }] } : {}) } };
}
const cKey = (id) => 'wac:' + id; const view = (c) => ({ id: c.id, template: c.template, state: c.state, total: c.total, next: c.next, sent: c.sent, failed: c.failed, skipped: c.skipped, why: c.why || '', errors: c.errors, at: c.at, tested: !!c.tested, price: Math.ceil(c.total * RATE_INR), kind: c.kind, preview: c.preview, wait_until: c.wait_until || null });

/* One batch. Returns true while there is more to send. The place is saved before each send, so a crash can skip one person but never message someone twice. */
export async function sendBatch(ctx, uid, id) {
  const { repo } = ctx; let c = await repo.getSetting(uid, cKey(id), null); if (!c || c.state !== 'sending') return false; const w = await conn(repo, uid); if (!w) return false;
  const list = new Map((await people(repo, uid)).map((x) => [x.n, x])); const to = await repo.getSetting(uid, cKey(id) + ':to', []);
  const day = (await repo.getSetting(uid, 'wa_sent', [])).filter((x) => Date.now() - x.at < DAY); let today = day.reduce((n, x) => n + x.n, 0), sent = 0;
  const pause = async (state, why, ms) => { c.state = state; c.why = why; if (ms) c.wait_until = new Date(Date.now() + ms).toISOString(); };
  for (let k = 0; k < BATCH && c.next < to.length; k++) {
    if (await repo.getSetting(uid, cKey(id) + ':stop', false)) { await pause('stopped', 'You stopped it.'); break; }
    if (today + sent >= (w.limit || 250)) { await pause('waiting', `Meta's limit of ${w.limit || 250} people a day is reached. It carries on by itself.`, 6 * 3600e3); break; }
    const who = list.get(to[c.next]); c.next++; if (!who || who.stop) { c.skipped++; continue; }
    await repo.setSetting(uid, cKey(id), c);
    try { await meta(ctx, uid, w, `${w.phone_id}/messages`, { method: 'POST', body: JSON.stringify(message(c, who)) }); c.sent++; sent++; c.bad_run = 0; }
    catch (e) {
      if ([130429, 131048, 80007, 4].includes(e.code)) { c.next--; await pause('waiting', 'Meta asked to slow down. It carries on by itself.', 3600e3); break; }
      c.failed++; c.errors[e.message] = (c.errors[e.message] || 0) + 1; c.bad_run = (c.bad_run || 0) + 1;
      if ([190, 131031, 131042, 368].includes(e.code) || (e.code >= 132000 && e.code < 133000) || c.bad_run >= 5) { await pause('stopped', 'Stopped by itself: ' + e.message); break; }
    }
  }
  if (sent) await repo.setSetting(uid, 'wa_sent', [...day, { at: Date.now(), n: sent }]);
  if (c.state === 'sending' && c.next >= to.length) { c.state = 'done'; await record(repo, uid, { who: 'chief', name: 'Chief', text: `WhatsApp "${c.template}" went to ${c.sent} people`, url: '/orbit/#wa' }); await ctx.notify?.(ctx, uid, { title: `WhatsApp sent to ${c.sent} people`, body: c.failed ? `${c.failed} could not be reached.` : 'Everyone on the list was reached.', url: '/orbit/#wa', tag: 'wa-' + id }); }
  await repo.setSetting(uid, cKey(id), c); return c.state === 'sending';
}
export async function waTick(ctx, uid, now) {
  for (const { value: c } of (await ctx.repo.settingsLike(uid, 'wac:')).filter((x) => /^wac:\w+$/.test(x.key))) if (c.state === 'waiting' && now >= Date.parse(c.wait_until)) { c.state = 'sending'; c.why = ''; await ctx.repo.setSetting(uid, cKey(c.id), c); await ctx.startSend(uid, c.id); return 'wa:again'; }
  return null;
}

export async function waRoute(ctx, { p, M, uid, json, origin }) {
  if (p !== '/api/wa' && !p.startsWith('/api/wa/')) return null; const { repo } = ctx; const ok = (body, status = 200) => ({ status, body });
  try {
    if (!(await isOwner(repo, uid))) throw fail(403, 'WhatsApp sending is not open to everyone yet.');
    const w = await conn(repo, uid);
    if (p === '/api/wa' && M === 'GET') {
      const ps = await people(repo, uid); let ts = [], problem = ''; if (w) try { ts = await templates(ctx, uid, w); } catch (e) { problem = e.message; }
      const cs = (await repo.settingsLike(uid, 'wac:')).filter((x) => /^wac:\w+$/.test(x.key)).map((x) => view(x.value)).sort((a, b) => b.at.localeCompare(a.at));
      return ok({ connected: w ? { phone: w.phone, name: w.name, quality: w.quality, limit: w.limit || 250, replies: !!w.secret, hook: w.secret ? `${origin}/api/wa-hook/${uid}/${w.hook}` : '' } : null, problem, templates: ts, can: ps.filter((x) => !x.stop).length, stopped: ps.filter((x) => x.stop).length, people: ps.slice(0, 50).map((x) => ({ who: x.name || 'No name', n: mask(x.n), stop: !!x.stop })), campaigns: cs, rate: RATE_INR });
    }
    if (p === '/api/wa/connect' && M === 'POST') return ok(await connect(ctx, uid, await json()));
    if (p === '/api/wa/connect' && M === 'DELETE') { if (w) await repo.delSetting(uid, 'wa_hook:' + w.hook); await repo.delSetting(uid, 'wa'); return ok({ ok: true }); }
    if (p === '/api/wa/limit' && M === 'PUT') { if (!w) throw fail(409, 'Connect WhatsApp first.'); const n = Number((await json()).limit); if (![250, 2000, 10000, 100000].includes(n)) throw fail(400, 'Pick the limit WhatsApp Manager shows.'); await repo.setSetting(uid, 'wa', { ...w, limit: n }); return ok({ ok: true }); }
    if (p === '/api/wa/people' && M === 'POST') {
      const b = await json(); const how = line(b.how, 200); if (b.agreed !== true || how.length < 6) throw fail(400, 'Say how these people agreed to get WhatsApp messages from you. Without that, Meta can block your number.');
      const { good, bad } = readPeople(b.text); if (!good.length) throw fail(400, 'No phone number found. Put one person on each line: name, number.');
      const cur = await people(repo, uid); const have = new Map(cur.map((x) => [x.n, x])); let added = 0; const at = new Date().toISOString();
      for (const g of good) { const x = have.get(g.n); if (x) { if (g.name) x.name = g.name; } else { have.set(g.n, { ...g, how, at }); added++; } }
      if (have.size > MAX_PEOPLE) throw fail(409, `${MAX_PEOPLE} people is the limit for now.`); await repo.setSetting(uid, 'wa_people', [...have.values()]); return ok({ added, known: good.length - added, bad: bad.slice(0, 20), bad_count: bad.length });
    }
    if (p === '/api/wa/stop' && M === 'POST') { const { good } = readPeople((await json()).text); const ps = await people(repo, uid); let n = 0; for (const g of good) { const x = ps.find((y) => y.n === g.n); if (x) { if (!x.stop) n++; x.stop = new Date().toISOString(); } else { ps.push({ ...g, how: '', stop: new Date().toISOString() }); n++; } } await repo.setSetting(uid, 'wa_people', ps); return ok({ stopped: n }); }
    if (p === '/api/wa/campaigns' && M === 'POST') {
      if (!w) throw fail(409, 'Connect WhatsApp first.'); const b = await json(); const t = (await templates(ctx, uid, w)).find((x) => x.name === b.template && x.lang === b.lang); if (!t) throw fail(404, 'That template is not approved any more.'); if (!t.ok) throw fail(409, 'This template has a picture or a button to fill, which is not supported yet.');
      const vars = t.vars.map((_, n) => line(b.vars?.[n], 300)); if (vars.some((x) => !x)) throw fail(400, 'Fill in every blank of the template.');
      const to = (await people(repo, uid)).filter((x) => !x.stop).map((x) => x.n); if (!to.length) throw fail(409, 'Add people who agreed first.');
      const c = { id: rid(), template: t.name, lang: t.lang, kind: t.kind, keys: t.vars, vars, no_name: line(b.no_name, 40), preview: t.vars.reduce((s, k, n) => s.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'g'), () => vars[n]), t.body), state: 'draft', total: to.length, next: 0, sent: 0, failed: 0, skipped: 0, errors: {}, at: new Date().toISOString() };
      await repo.setSetting(uid, cKey(c.id) + ':to', to); await repo.setSetting(uid, cKey(c.id), c); return ok({ campaign: view(c) }, 201);
    }
    const m = /^\/api\/wa\/campaigns\/([0-9a-f]{12})(?:\/(test|send|stop))?$/.exec(p); if (!m) throw fail(404, 'not found'); const c = await repo.getSetting(uid, cKey(m[1]), null); if (!c) throw fail(404, 'not found');
    if (!m[2] && M === 'GET') return ok({ campaign: view(c) });
    if (!m[2] && M === 'DELETE') { if (c.state === 'sending') throw fail(409, 'Stop it first.'); for (const x of ['', ':to', ':stop']) await repo.delSetting(uid, cKey(m[1]) + x); return ok({ ok: true }); }
    if (M !== 'POST') return ok({ error: 'method not allowed' }, 405); if (!w) throw fail(409, 'Connect WhatsApp first.');
    if (m[2] === 'stop') { await repo.setSetting(uid, cKey(m[1]) + ':stop', true); if (c.state === 'waiting') { c.state = 'stopped'; c.why = 'You stopped it.'; await repo.setSetting(uid, cKey(m[1]), c); } return ok({ ok: true }); }
    if (c.state !== 'draft') throw fail(409, 'This one was already sent or stopped. Make a new one.');
    if (m[2] === 'test') { const g = readPeople((await json()).phone).good[0]; if (!g) throw fail(400, 'Type your own WhatsApp number.'); if (await repo.limited('watest:' + uid, 10, 3600e3)) throw fail(429, 'Ten tests an hour is the limit.'); await meta(ctx, uid, w, `${w.phone_id}/messages`, { method: 'POST', body: JSON.stringify(message(c, { n: g.n, name: g.name || 'Test' })) }); c.tested = new Date().toISOString(); await repo.setSetting(uid, cKey(m[1]), c); return ok({ campaign: view(c) }); }
    const b = await json(); if (!c.tested) throw fail(409, 'Send the test to your own phone first.'); if (Number(b.count) !== c.total) throw fail(400, `Type ${c.total} to confirm how many people get this.`);
    if ((await repo.settingsLike(uid, 'wac:')).some((x) => /^wac:\w+$/.test(x.key) && ['sending', 'waiting'].includes(x.value.state))) throw fail(409, 'Another message is still going out. Wait for it, or stop it.');
    c.state = 'sending'; c.started = new Date().toISOString(); await repo.setSetting(uid, cKey(m[1]), c); await ctx.startSend(uid, c.id); return ok({ campaign: view(c) });
  } catch (e) { return ok({ error: e.status ? e.message : 'Something went wrong. Try again.' }, e.status || 500); }
}

/* Meta calls this when somebody answers: "stop" takes them off the list for good. Every call is checked against the app secret. */
export async function waHook(ctx, { p, M, query, raw, signature }) {
  const m = /^\/api\/wa-hook\/(\d{1,12})\/([0-9a-f]{24})$/.exec(p); if (!m) return null; const { repo } = ctx; const uid = Number(m[1]); const w = await conn(repo, uid); if (!w || w.hook !== m[2] || !w.secret) return { status: 404, text: 'not found' };
  if (M === 'GET') return query.get('hub.verify_token') === w.hook ? { status: 200, text: String(query.get('hub.challenge') || '').replace(/[^\w-]/g, '').slice(0, 200) } : { status: 403, text: 'no' };
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(await unseal(ctx, uid, w.secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']); const hex = (String(signature || '').match(/^sha256=([0-9a-f]{64})$/) || [])[1];
  if (!hex || !(await crypto.subtle.verify('HMAC', key, Uint8Array.from(hex.match(/../g), (x) => parseInt(x, 16)), raw))) return { status: 403, text: 'no' };
  let j; try { j = JSON.parse(new TextDecoder().decode(raw)); } catch { return { status: 400, text: 'bad json' }; }
  const said = (j.entry || []).flatMap((e) => e.changes || []).filter((c) => String(c.value?.metadata?.phone_number_id) === w.phone_id).flatMap((c) => c.value.messages || []).map((x) => ({ id: String(x.id || ''), n: String(x.from || ''), name: '', t: x.text?.body || x.button?.text || x.interactive?.button_reply?.title || '' }));
  const out = said.filter((x) => STOP_RE.test(x.t));
  if (out.length) { const ps = await people(repo, uid); const at = new Date().toISOString(); for (const o of out) { const x = ps.find((y) => y.n === o.n); if (x) x.stop = at; else if (/^\d{11,15}$/.test(o.n)) ps.push({ n: o.n, name: '', how: '', stop: at }); } await repo.setSetting(uid, 'wa_people', ps); }
  const ask = said.filter((x) => x.id && !STOP_RE.test(x.t)); // the person's chat bot answers the rest, when it lives on this number
  if (ask.length) { const go = (async () => { const { waMessages } = await import('./relay-places.mjs'); const ps = await people(repo, uid); await waMessages(ctx, uid, ask.map((x) => ({ ...x, name: ps.find((y) => y.n === x.n)?.name || '' }))); })().catch((e) => ctx.log?.('whatsapp bot: ' + e.message)); if (ctx.wait) ctx.wait(go); }
  return { status: 200, text: 'ok' };
}
