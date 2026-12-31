// Small companies with a website of their own, from the open map (© OpenStreetMap contributors, ODbL). Run by hand: node tools/firms.mjs
// The map's server does not answer our Worker, so the list travels with it.
import fs from 'node:fs'; import { CITIES, QUERY, sortFirms } from '../bridge.mjs';
const out = {}; for (const [city, [lat, lon]] of Object.entries(CITIES)) for (let n = 0; n < 4 && !out[city]; n++) {
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'aicoworkerr/1.0' }, body: 'data=' + encodeURIComponent(QUERY(lat, lon)), signal: AbortSignal.timeout(40_000) }).catch(() => null);
  if (r?.ok) out[city] = sortFirms((await r.json()).elements, city).slice(0, 200).map((x) => [x.url, x.name, x.kind, x.what]); console.log(city, out[city]?.length ?? r?.status ?? 'no answer'); await new Promise((d) => setTimeout(d, out[city] ? 4000 : 15_000));
}
fs.writeFileSync(new URL('../firms.mjs', import.meta.url), `// Made by tools/firms.mjs on ${new Date().toISOString().slice(0, 10)}. Data © OpenStreetMap contributors, under the Open Database License (opendatacommons.org/licenses/odbl).\nexport const FIRMS = {\n${Object.entries(out).map(([c, xs]) => `  ${JSON.stringify(c)}: [\n${xs.map((x) => '    ' + JSON.stringify(x)).join(',\n')}\n  ]`).join(',\n')}\n};\n`);
