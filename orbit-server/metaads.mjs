// The numbers of one Meta ad account, and only that one.
//   - The owner types the account's own ID. Other accounts the same login can reach are never listed, read or used.
//   - Names that are off limits (an employer, a client) are refused even if somebody types their ID.
//   - It only reads, and only needs the ads_read permission: nothing here can start, change or pay for an ad.
import { seal, unseal } from './vault.mjs';
import { GRAPH } from './creators.mjs';

const fail = (status, message) => Object.assign(new Error(message), { status });
const line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const plain = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
async function get(ctx, token, path) {
  const r = await (ctx.cfg.fetchImpl || fetch)(`${GRAPH}/${path}`, { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(25000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw fail(502, 'Meta said no: ' + line(j.error?.message || r.status, 240)); return j;
}
const ofLimits = (never, a) => never.find((w) => plain(w) && [a.name, a.business_name].some((x) => plain(x).includes(plain(w))));
export async function saveAds(ctx, uid, { account, token, never, sure }) {
  const id = String(account || '').trim().replace(/^act_/, ''); token = String(token || '').trim(); const words = String(never || '').split(/[,\n]/).map((x) => line(x, 60)).filter(Boolean).slice(0, 10);
  if (!/^\d{6,25}$/.test(id)) throw fail(400, 'The ad account ID is a long number. Copy it from Ads Manager.'); if (token.length < 40) throw fail(400, 'That access token looks too short. Copy it again.');
  const a = await get(ctx, token, `act_${id}?fields=name,business_name,currency`); const hit = ofLimits(words, a); if (hit) throw fail(403, `This account belongs to "${hit}", which you said must never be touched. Nothing was connected.`);
  const seen = { id, name: line(a.name, 100), business: line(a.business_name, 100), currency: line(a.currency, 6) };
  if (sure !== id) return { check: seen }; // the owner reads the name first, then says yes
  await ctx.repo.setSetting(uid, 'meta_ads', { ...seen, never: words, token: await seal(ctx, uid, token), at: new Date().toISOString() }); return { connected: seen };
}
export const adsState = async (repo, uid) => { const a = await repo.getSetting(uid, 'meta_ads', null); return a ? { id: a.id, name: a.name, business: a.business, currency: a.currency, never: a.never } : null; };
export async function adsNumbers(ctx, uid, days) {
  const a = await ctx.repo.getSetting(uid, 'meta_ads', null); if (!a) throw new Error('No ad account is connected.'); const token = await unseal(ctx, uid, a.token);
  const now = await get(ctx, token, `act_${a.id}?fields=name,business_name`); if (ofLimits(a.never, now)) throw new Error('This account now carries a name that is off limits, so it was not read.');
  const preset = days <= 7 ? 'last_7d' : days <= 30 ? 'last_30d' : 'last_90d'; const j = await get(ctx, token, `act_${a.id}/insights?level=campaign&date_preset=${preset}&limit=50&fields=campaign_name,objective,spend,impressions,reach,clicks,ctr,cpc,actions`);
  return { account: a.name, currency: a.currency, period: preset, campaigns: (j.data || []).map((c) => ({ campaign: line(c.campaign_name, 120), objective: c.objective, spend: Number(c.spend || 0), impressions: Number(c.impressions || 0), reach: Number(c.reach || 0), clicks: Number(c.clicks || 0), ctr_percent: Number(c.ctr || 0), cost_per_click: Number(c.cpc || 0), results: Object.fromEntries((c.actions || []).slice(0, 12).map((x) => [x.action_type, Number(x.value)])) })) };
}
