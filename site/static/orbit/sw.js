/* Orbit service worker: makes the app installable (Android share target) and opens offline with the last shell. */
const CACHE = 'orbit-v16';
const SHELL = ['/orbit/', '/orbit/app.js', '/orbit/orbit.css', '/orbit/triage.js', '/orbit/rooms.js', '/orbit/chief.js', '/orbit/recipes.js', '/orbit/squad.js', '/orbit/desk.js', '/orbit/hire.js', '/orbit/bots.js', '/orbit/rooms.css', '/orbit/chief.css', '/orbit/hire.css', '/orbit/bots.css', '/orbit/resume.html', '/orbit/starter-resume.json', '/orbit/manifest.webmanifest', '/orbit/icon.svg', '/orbit/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith('/orbit/')) return;
  // network first so updates show up; the cached shell when offline
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); const key = u.pathname === '/orbit/' || u.pathname === '/orbit/index.html' ? '/orbit/' : u.pathname; caches.open(CACHE).then((c) => c.put(key, copy)); return r; })
    .catch(() => caches.match(u.pathname === '/orbit/index.html' || !/\.[a-z]+$/.test(u.pathname) ? '/orbit/' : u.pathname)));
});

/* Push: reminders, the morning brief, ready follow-ups. Tapping opens the right place in Orbit. */
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'aicoworkerr', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'aicoworkerr', { body: d.body || '', tag: d.tag || undefined, data: { url: d.url || '/orbit/' }, icon: '/orbit/icon-192.png', badge: '/orbit/icon-192.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/orbit/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws.find((x) => x.url.startsWith(self.location.origin + '/orbit/'));
    if (w) return w.navigate ? w.navigate(url).then((c) => (c || w).focus()) : w.focus();
    return self.clients.openWindow(url);
  }));
});
