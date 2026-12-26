// The website check as a tool for other AIs: https://api.aicoworkerr.si/api/mcp , no account and no key.
// One tool that only reads. Each request stands alone, so there is no session to keep.
import { checkSite } from './sitecheck.mjs';
const HOUR = 3600e3, DAY = 864e5, SPEAKS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const TOOL = {
  name: 'check_website', title: 'Check a website',
  description: 'Looks at a public website from outside, the way a stranger, Google and a link preview meet it, and lists what keeps people out: pages hidden from Google, a www address that does not open, missing titles and descriptions, broken links, no phone view, slow first answer. Each problem comes with how to fix it. It does not know how many visitors the site has or where it ranks.',
  inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'Address of the website, for example example.com' } }, required: ['url'], additionalProperties: false },
  annotations: { readOnlyHint: true, openWorldHint: true, idempotentHint: true },
};
const LEVEL = { stop: 'Keeps people out', hurts: 'Costs people', small: 'Small' };
const words = (r) => [`${r.host}: ${r.problems.length ? `${r.problems.length} thing${r.problems.length === 1 ? '' : 's'} in the way` : 'nothing found in the way'} (${r.looked} page${r.looked === 1 ? '' : 's'} looked at).`, ...r.problems.map((p, i) => `${i + 1}. [${LEVEL[p.level]}] ${p.title}. ${p.saw} ${p.why}\n   Fix: ${p.fix}`), `Full report to open or share: https://aicoworkerr.si/check/?u=${encodeURIComponent(r.host)}`].join('\n');

export async function mcpRoute(ctx, { p, M, json, limit }) {
  if (p !== '/api/mcp') return null; if (M !== 'POST') return { status: 405, body: { error: 'Send a POST.' } };
  let m; try { m = await json(); } catch { return { status: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'That is not JSON.' } } }; }
  const say = (result) => ({ status: 200, body: { jsonrpc: '2.0', id: m.id, result } }), no = (code, message, status = 200) => ({ status, body: { jsonrpc: '2.0', id: m?.id ?? null, error: { code, message } } });
  if (!m || Array.isArray(m) || typeof m.method !== 'string') return no(-32600, 'One request at a time, please.', 400);
  if (m.id === undefined || m.id === null) return { status: 202, body: undefined }; // a notice, nothing to answer
  if (m.method === 'initialize') return say({ protocolVersion: SPEAKS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : SPEAKS[1], capabilities: { tools: {} }, serverInfo: { name: 'aicoworkerr', title: 'aicoworkerr website check', version: '1.0.0', websiteUrl: 'https://aicoworkerr.si/check/' }, instructions: 'Use check_website when someone has a website or app and asks why nobody comes, or what to repair first.' });
  if (m.method === 'ping') return say({}); if (m.method === 'tools/list') return say({ tools: [TOOL] });
  if (m.method !== 'tools/call') return no(-32601, 'This server has one tool: check_website.'); if (m.params?.name !== TOOL.name) return no(-32602, 'There is no tool with that name.');
  const oops = (text) => say({ content: [{ type: 'text', text }], isError: true });
  // many people reach us from one address here, so an address may ask more often; the day has its own ceiling, apart from the page's
  if (await limit('mcp', 60, HOUR)) return oops('Too many websites were checked from here. Try again in an hour.'); if (await limit('mcp-all', 400, DAY, true)) return oops('Too many websites were checked today. Try again tomorrow.');
  try { const r = await checkSite(ctx.cfg, m.params.arguments?.url); return say({ content: [{ type: 'text', text: words(r) }] }); } catch (e) { if (!e.status) ctx.log?.('mcp: ' + (e.stack || e.message)); return oops(e.status ? e.message : 'That did not work. Try again.'); }
}
