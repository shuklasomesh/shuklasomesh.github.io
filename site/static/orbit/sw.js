/* Orbit service worker: makes the app installable (Android share target) and opens offline with the last shell. */
const CACHE = 'orbit-v6';
const SHELL = ['/orbit/', '/orbit/app.js', '/orbit/orbit.css', '/orbit/triage.js', '/orbit/resume.html', '/orbit/starter-resume.json', '/orbit/manifest.webmanifest', '/orbit/icon.svg', '/orbit/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith('/orbit/')) return;
  // network first so updates show up; the cached shell when offline
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); const key = u.pathname === '/orbit/' || u.pathname === '/orbit/index.html' ? '/orbit/' : u.pathname; caches.open(CACHE).then((c) => c.put(key, copy)); return r; })
    .catch(() => caches.match(u.pathname === '/orbit/index.html' || !/\.[a-z]+$/.test(u.pathname) ? '/orbit/' : u.pathname)));
});
