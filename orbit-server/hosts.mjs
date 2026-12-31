// Every coworker has an address of its own: orbit.aicoworkerr.si, radar.aicoworkerr.si and so on. Each one opens a dashboard with only that coworker in it.
// The files are the ones of the app; what changes is the name, the colour and the door. Signed in at one address is signed in at all of them.
export const HOSTS = {
  orbit: ['Orbit', 'Finds your next job. New jobs every morning, application ready.', '#143C8C'], radar: ['Radar', 'Finds customers, mails them and keeps track.', '#A83A0B'],
  builder: ['Builder', 'Turns your idea into a page people can open.', '#3F6D12'], writer: ['Writer', 'Writes articles people find on Google.', '#5B2FC0'], patch: ['Patch', 'Fixes your site and code.', '#44546C'],
  mingle: ['Mingle', 'Gets your product seen in conversations.', '#7A5000'], relay: ['Relay', 'Answers your customers, day and night.', '#A12540'], penny: ['Penny', 'Finds unpaid money in your chats.', '#17693F'],
  inbox: ['Inbox', 'Runs your day: reminders, mails, today.', '#0C6A61'], bridge: ['Bridge', 'Brings companies from paper to phone.', '#143FC2'], grow: ['Grow', 'Writes your daily post.', '#A01F62'], chief: ['Chief', 'Runs the whole team.', '#143C8C'], browser: ['Browser', 'Does the work on the web, in your accounts.', '#0B2B3A'],
};
const has = (sub) => Object.hasOwn(HOSTS, sub);
export const isHost = has;
/* pages of ours that may talk to the server: the site itself and the coworkers, nobody's own page */
export const ourOrigin = (origin, cfg, domain) => cfg.origins.includes(origin) || (/^https:\/\/([a-z]+)\./.test(origin || '') && has(/^https:\/\/([a-z]+)\./.exec(origin)[1]) && origin === `https://${/^https:\/\/([a-z]+)\./.exec(origin)[1]}.${domain}`);

export async function appPage(sub, path, search, { site, get }) {
  const [name, does, color] = HOSTS[sub], away = (to) => new Response(null, { status: 302, headers: { location: to } }), web = sub === 'browser';
  if (path === '/app.webmanifest') return new Response(JSON.stringify({ name, short_name: name, description: does, start_url: '/', scope: '/', display: 'standalone', background_color: color, theme_color: color, icons: [{ src: `/orbit/faces/${sub}.png`, sizes: '512x512', type: 'image/png', purpose: 'any' }] }), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=3600' } });
  if (path === '/robots.txt') return new Response('User-agent: *\nAllow: /\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  if (path === '/orbit/' || path === '/orbit/index.html' || (web && path === '/orbit/browser.html')) return away('/' + (search || '')); if (path === '/orbit/browser.html') return away(site.replace('://', '://browser.') + '/');
  if (path !== '/' && !path.startsWith('/orbit/')) return away(site + path + (search || ''));
  const r = await get(site + (path === '/' ? (web ? '/orbit/browser.html' : '/orbit/') : path)), type = r.headers.get('content-type') || '', h = new Headers({ 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'cache-control': /html/.test(type) ? 'public, max-age=60, must-revalidate' : r.headers.get('cache-control') || 'public, max-age=600' });
  if (path !== '/' || !r.ok || !/html/.test(type)) return new Response(r.body, { status: r.status, headers: h });
  h.set('x-frame-options', 'DENY'); return new Response(dress(await r.text(), sub), { headers: h });
}
export function dress(html, sub) {
  const [name, does, color] = HOSTS[sub]; return html.replace('<html lang="en">', `<html lang="en" data-only="${sub}" style="--face:url(/orbit/faces/${sub}.svg)">`).replace(/<title>[^<]*<\/title>/, `<title>${name} · aicoworkerr</title>\n<meta name="description" content="${does}">\n<link rel="apple-touch-icon" href="/orbit/faces/${sub}.png">${/rel="manifest"/.test(html) ? '' : '\n<link rel="manifest" href="/app.webmanifest">'}`)
    .replace(/<meta name="theme-color"[^>]*>\s*/g, '').replace('</title>', `</title>\n<meta name="theme-color" content="${color}">`).replace('href="/orbit/manifest.webmanifest"', 'href="/app.webmanifest"').replace(/<link rel="apple-touch-icon" href="\/orbit\/apple-touch-icon\.png">\s*/, '').replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="/orbit/faces/${sub}.svg" type="image/svg+xml">`).replace(/(name="apple-mobile-web-app-title" content=")[^"]*/, `$1${name}`);
}

/* signed in once for every address: a cookie that only our server can read, given back only to our own pages */
const COOKIE = 'acw_s', put = (v, age) => `${COOKIE}=${v}; Path=/api/session; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
export async function sessionRoute({ M, ours, bearer, cookies, valid, body }) {
  if (!ours) return { status: 403, body: { error: 'Not from here.' } }; if (M === 'DELETE') return { status: 200, body: { ok: true }, cookie: put('', 0) }; if (M !== 'POST') return { status: 405, body: { error: 'method not allowed' } };
  if (body?.keep) return bearer && (await valid(bearer)) ? { status: 200, body: { ok: true }, cookie: put(bearer, 30 * 86400) } : { status: 401, body: { error: 'Sign in first.' } };
  const t = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w.-]+)`).exec(cookies || '')?.[1]; return { status: 200, body: { token: t && (await valid(t)) ? t : null } };
}
