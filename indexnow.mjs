// Tells search engines that take part in IndexNow (Bing, Yandex, Seznam, Naver) which pages are new or changed. Google does
// not take part; it reads sitemap.xml. The key only proves that this website is ours, so it is public on purpose.
//   node indexnow.mjs plan            compare the sitemap just built with the one that is live; prints the changed pages
//   node indexnow.mjs send '<json>'   hand them in, once the new pages are live
import fs from 'node:fs';
const KEY = 'b15bf8f79053ad425f41ea8b5008f309', HOST = JSON.parse(fs.readFileSync(new URL('site/config.json', import.meta.url))).url.replace(/\/$/, '');
export const pages = (xml) => new Map([...xml.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)/g)].map((m) => [m[1], m[2]]));
export const news = (was, now) => [...pages(now)].filter(([u, d]) => pages(was).get(u) !== d).map(([u]) => u);
if (process.argv[2] === 'plan') {
  let was = ''; try { const r = await fetch(HOST + '/sitemap.xml', { signal: AbortSignal.timeout(15000) }); if (r.ok) was = await r.text(); } catch { /* told below */ }
  console.log(JSON.stringify(was.includes('<urlset') ? news(was, fs.readFileSync(new URL('_site/sitemap.xml', import.meta.url), 'utf8')) : [])); // the live list could not be read: tell nothing instead of everything
} else if (process.argv[2] === 'send') {
  const urlList = JSON.parse(process.argv[3] || '[]'); if (!urlList.length) { console.log('Nothing new.'); process.exit(0); }
  const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: new URL(HOST).host, key: KEY, keyLocation: `${HOST}/${KEY}.txt`, urlList }) });
  console.log(`${urlList.length} pages handed in, answer ${r.status}`); if (r.status >= 400) process.exit(1);
}
