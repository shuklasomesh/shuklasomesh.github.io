// Google Search Console for Writer: what people typed before they saw the site, which page is close to the first places, and what came of each article.
// Read only. Google gives the numbers two or three days late.
import { googleToken, holdsSearch, mayRead } from './google.mjs';
const DAY = 864e5, API = 'https://www.googleapis.com/webmasters/v3'; const ymd = (t) => new Date(t).toISOString().slice(0, 10); const round = (n, k = 1) => Math.round(n * 10 ** k) / 10 ** k;
async function ask(ctx, uid, path, body) {
  const r = await (ctx.cfg.googleFetch || fetch)(API + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + (await googleToken(ctx, uid)), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(/has not been used|is disabled/i.test(j.error?.message || '') ? 'Search Console is switched off in the Google project. Enable "Google Search Console API" there once.' : 'Google did not give the numbers: ' + String(j.error?.message || r.status).slice(0, 160)), { status: 502 }); return j;
}
export async function sites(ctx, uid) { return ((await ask(ctx, uid, '/sites')).siteEntry || []).filter((s) => s.permissionLevel !== 'siteUnverifiedUser').map((s) => s.siteUrl); }
/* the property that holds this address; a whole domain wins */
export const propertyFor = (list, url) => { const h = new URL(url).hostname.replace(/^www\./, ''); return list.find((s) => s.startsWith('sc-domain:') && (h === s.slice(10) || h.endsWith('.' + s.slice(10)))) || list.find((s) => /^https?:/.test(s) && new URL(s).hostname.replace(/^www\./, '') === h) || ''; };
/* seen often, not yet on the first places: the next article, or a better page */
export const chances = (rows) => rows.filter((r) => r.impressions >= 10 && r.position > 4 && r.position <= 40).map((r) => ({ q: r.keys[0], page: r.keys[1] || '', seen: r.impressions, clicks: r.clicks, place: round(r.position) })).sort((a, b) => b.seen / Math.sqrt(b.place) - a.seen / Math.sqrt(a.place)).slice(0, 20);
export async function look(ctx, uid, now = Date.now()) {
  const { repo, cfg } = ctx, set = await repo.getSetting(uid, 'gsc', {}), home = cfg.portfolioUrl || 'https://aicoworkerr.si'; const list = await sites(ctx, uid), site = list.includes(set.site) ? set.site : propertyFor(list, home) || list[0] || ''; if (!site) { const out = { at: new Date(now).toISOString(), site: '', none: true }; await repo.setSetting(uid, 'gsc', out); return out; }
  const q = (from, to, dimensions, rowLimit) => ask(ctx, uid, `/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { startDate: ymd(now - from * DAY), endDate: ymd(now - to * DAY), dimensions, rowLimit }).then((r) => r.rows || []);
  const [words, pages, before, days] = await Promise.all([q(30, 2, ['query', 'page'], 500), q(9, 2, ['page'], 200), q(16, 9, ['page'], 200), q(30, 2, ['date'], 31)]); const was = new Map(before.map((r) => [r.keys[0], r]));
  const out = { at: new Date(now).toISOString(), site, all: list, clicks: days.reduce((s, r) => s + r.clicks, 0), seen: days.reduce((s, r) => s + r.impressions, 0), days: days.map((r) => [r.keys[0], r.clicks, r.impressions]), chances: chances(words), pages: pages.map((r) => ({ url: r.keys[0], clicks: r.clicks, seen: r.impressions, place: round(r.position), was: was.has(r.keys[0]) ? round(was.get(r.keys[0]).position) : null })).sort((a, b) => b.seen - a.seen).slice(0, 25) };
  await repo.setSetting(uid, 'gsc', out); return out;
}
/* once a day; the best chance without an article becomes the next topic */
export async function consoleTick(ctx, uid, now = new Date()) {
  if (!(await holdsSearch(ctx, uid))) return ''; const { repo } = ctx, old = await repo.getSetting(uid, 'gsc', null); if (old && now - Date.parse(old.tried || old.at) < DAY) return '';
  let d; try { d = await look(ctx, uid, +now); } catch (e) { await repo.setSetting(uid, 'gsc', { ...(old || {}), at: old?.at || now.toISOString(), tried: now.toISOString(), bad: e.message }); return ''; }
  const ts = await repo.getSetting(uid, 'asked_topics', []), next = (d.chances || []).find((c) => c.q.split(' ').length >= 3 && c.place > 8 && !/aicoworkerr/i.test(c.q) && !ts.some((t) => t.ask.toLowerCase() === c.q.toLowerCase()));
  if (next && ts.filter((t) => t.from === 'google' && now - Date.parse(t.at) < 7 * DAY).length < 2) await repo.setSetting(uid, 'asked_topics', [...ts, { ask: next.q, title: next.q[0].toUpperCase() + next.q.slice(1), page: '/orbit/', from: 'google', at: now.toISOString() }].slice(-80));
  return d.site ? 'console' : '';
}
export async function consoleRoute(ctx, { p, M, uid, json }) {
  if (p !== '/api/console') return null; const { repo } = ctx, on = await holdsSearch(ctx, uid);
  try { if (M === 'POST' && on) { const b = await json(); if (b.site) await repo.setSetting(uid, 'gsc', { ...(await repo.getSetting(uid, 'gsc', {})), site: String(b.site).slice(0, 200) }); await look(ctx, uid); } } catch (e) { return { status: e.status || 502, body: { error: e.message } }; }
  return { status: 200, body: { on, can: await mayRead(ctx, uid), ...(on ? (await repo.getSetting(uid, 'gsc', null)) || {} : {}) } };
}
