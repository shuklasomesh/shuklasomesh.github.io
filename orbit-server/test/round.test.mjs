// The hourly round: three posts at most, the owner's own words about the products, never the same post twice, nothing outside the hours.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { roundSet, roundTick, round } from '../round.mjs';
const T = Date.parse('2026-12-30T05:30:00Z');
function make() {
  const mem = new Map(), told = [];
  const repo = { getSetting: async (_, k, d) => (mem.has(k) ? structuredClone(mem.get(k)) : d), setSetting: async (_, k, v) => void mem.set(k, structuredClone(v)) };
  const rows = [1, 2, 3, 4].map((n) => ({ url: `https://dev.to/a/post-${n}`, title: 'I built ' + n, description: 'x', published_at: new Date(T - 3600e3).toISOString() }));
  const ctx = { repo, cfg: { roundFetch: async () => ({ ok: true, json: async () => rows }) }, roundTell: async (_, u, m) => (told.push(m), 1),
    roundThink: async (list) => ({ picks: list.map((p, index) => ({ index, product: index === 1 ? 'Nobody' : 'Host', comment: 'Nice work. See http://evil.example ```x' })) }) };
  return { ctx, told };
}
const PRODUCTS = [{ name: 'Host', url: 'https://host.example', about: 'puts apps online' }, { name: 'bad', url: 'javascript:1', about: 'x' }];
test('it says who it works for, drops unknown products and links, and never sends a post twice', async () => {
  const { ctx, told } = make(); assert.deepEqual((await roundSet(ctx, 1, { on: true, products: PRODUCTS })).products, ['Host']);
  assert.equal((await round(ctx, 1, T)).sent, 2); // three picks at most, one of them for an unknown product
  assert.match(told[0].body, /\(I work on Host: https:\/\/host\.example\)/); assert.doesNotMatch(told[0].body, /evil/); assert.equal(told.length, 1); assert.equal(told[0].body.match(/```/g).length, 4); assert.ok(told[0].body.length < 1900);
  await round(ctx, 1, T); const links = told.flatMap((m) => m.body.match(/^https:\S+$/gm)); assert.equal(new Set(links).size, links.length);
});
test('once a day, only when on, only in the hours', async () => {
  const { ctx } = make(), at = (hm) => roundTick(ctx, 1, { now: T, day: '2026-12-30', hm });
  assert.equal(await at('17:00'), ''); await roundSet(ctx, 1, { on: true, products: PRODUCTS });
  assert.equal(await at('16:55'), ''); assert.equal(await at('20:00'), ''); assert.match(await at('17:00'), /chief:round/); assert.equal(await at('18:40'), '');
});
