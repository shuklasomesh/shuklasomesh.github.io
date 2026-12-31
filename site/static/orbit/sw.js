/* Orbit service worker: makes the app installable (Android share target) and opens offline with the last shell. */
const CACHE = 'orbit-v38';
const V = ''; // the build, also in the address of the files the browser's panel asks for (build.mjs writes both)
const SHELL = ['/orbit/', '/orbit/door.js', '/orbit/solo.js', '/orbit/aura.js', '/orbit/dock.js', '/orbit/dock.css', '/orbit/core.js', '/orbit/roll.js', '/orbit/lib/number-flow.js', '/orbit/aura.css', '/orbit/peek.css', '/orbit/tone.css', '/orbit/peek.js', '/orbit/missions.js', '/orbit/missions.css',  '/orbit/insights.js', '/orbit/insights.css', '/orbit/apps.css', '/orbit/signs.js', '/orbit/places.js', '/orbit/solo.css', '/orbit/core.css', '/orbit/kit.css', '/orbit/app.js', '/orbit/orbit.css', '/orbit/shell.css', '/orbit/triage.js', '/orbit/share.js', '/orbit/rooms.js', '/orbit/chief.js', '/orbit/grow.js', '/orbit/people.js', '/orbit/street.js', '/orbit/day.js', '/orbit/talk.js', '/orbit/line.js', '/orbit/recipes.js', '/orbit/squad.js', '/orbit/desk.js', '/orbit/reach.js', '/orbit/site.js', '/orbit/idea.js', '/orbit/idea.css', '/orbit/sitecard.js', '/orbit/site.css', '/orbit/connect.js', '/orbit/mingle.js', '/orbit/relay.js', '/orbit/penny.js', '/orbit/patch.js', '/orbit/free.js', '/orbit/chatfile.js', '/orbit/hire.js', '/orbit/bots.js', '/orbit/rooms.css', '/orbit/chief.css', '/orbit/reach.css', '/orbit/mingle.css', '/orbit/relay.css', '/orbit/penny.css', '/orbit/patch.css', '/orbit/free.css', '/orbit/hire.css', '/orbit/bots.css', '/orbit/resume.html', '/orbit/starter-resume.json', '/orbit/manifest.webmanifest', '/orbit/icon.svg', '/orbit/apple-touch-icon.png'];
const SHARED = 'orbit-shared'; // WhatsApp chats another app just handed over; Penny takes them out as soon as it opens
const DATA = 'orbit-data'; // what the app remembers for the person signed in (app.js); a new version must not delete it
const DEV = ['localhost', '127.0.0.1'].includes(location.hostname); // while building, always the newest file
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![CACHE, DATA, SHARED].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
/* the phone's share menu: links go on as before, chat files wait on this device for Penny */
async function shared(req) {
  const go = (u) => Response.redirect(u, 303);
  try {
    const f = await req.formData(); const files = f.getAll('chats').filter((x) => x && x.size);
    if (files.length) { const c = await caches.open(SHARED); let n = 0; for (const x of files.slice(0, 10)) await c.put(`/orbit/shared/${Date.now()}-${n++}`, new Response(x, { headers: { 'x-name': encodeURIComponent(x.name || 'chat.txt'), 'x-at': String(Date.now()) } })); return go('/orbit/?chats=1#penny'); }
    const q = new URLSearchParams(); for (const k of ['title', 'text', 'url']) if (f.get(k)) q.set(k, String(f.get(k)).slice(0, 8000)); return go('/orbit/' + (q.size ? '?' + q : ''));
  } catch { return go('/orbit/'); }
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.origin === location.origin && u.pathname === '/orbit/') return e.respondWith(shared(e.request));
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith('/orbit/')) return;
  const key = u.pathname === '/orbit/index.html' ? '/orbit/' : u.pathname;
  const net = () => fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); } return r; });
  // The app's own files come from this version's set: it opens at once, also on a weak signal. A new build has a new CACHE name
  // (build.mjs writes it), so a new set is fetched in the background and used from then on.
  if (!DEV && SHELL.includes(key) && (u.searchParams.get('v') || V) === V) { e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((r) => r || net())); return; }
  e.respondWith(net().catch(() => caches.match(!/\.[a-z]+$/.test(key) ? '/orbit/' : key)));
});

/* Push: reminders, the morning brief, ready follow-ups. Tapping opens the right place in Orbit. */
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'aicoworkerr', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'aicoworkerr', { body: d.body || '', tag: d.tag || undefined, data: { url: d.url || '/orbit/', act: d.act || [] }, ...(d.act?.length ? { actions: d.act.map((a, n) => ({ action: 'a' + n, title: a.label })) } : {}), icon: '/orbit/icon-192.png', badge: '/orbit/icon-192.png' }));
});
/* a button on the notification does its one thing right here, without opening the app */
async function tap(a, tag) {
  let said = 'That did not go through. Open the app.';
  try { const base = DEV ? '' : String((await (await fetch('/orbit/config.json')).json()).api || '').replace(/\/+$/, ''); const r = await fetch(base + '/api/tap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t: a.t }) }); const j = await r.json(); said = j.said || j.error || said; } catch { /* no signal */ }
  return self.registration.showNotification(said, { tag, icon: '/orbit/icon-192.png', badge: '/orbit/icon-192.png', data: { url: '/orbit/' } });
}
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const act = e.notification.data?.act?.[Number(String(e.action).slice(1))]; if (e.action && act) return e.waitUntil(tap(act, e.notification.tag || undefined));
  const url = new URL(e.notification.data?.url || '/orbit/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws.find((x) => x.url.startsWith(self.location.origin + '/orbit/'));
    if (w) return w.navigate ? w.navigate(url).then((c) => (c || w).focus()) : w.focus();
    return self.clients.openWindow(url);
  }));
});
