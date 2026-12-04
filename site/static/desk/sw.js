/* Desk service worker: makes the app installable and opens offline with the last shell. */
const CACHE = 'desk-v1';
const SHELL = ['/desk/', '/desk/triage.js', '/desk/manifest.webmanifest', '/desk/icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith('/desk/')) return;
  // network first, so updates show up; fall back to the cached shell offline
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(u.pathname === '/desk/' || u.pathname === '/desk/index.html' ? '/desk/' : e.request, copy)); return r; })
    .catch(() => caches.match(u.pathname.startsWith('/desk/') && !u.pathname.match(/\.[a-z]+$/) ? '/desk/' : e.request)));
});
