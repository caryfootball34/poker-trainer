// Offline support: try the network first so updates show up right away, fall back to the cache.
const CACHE = 'pt-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'config.js', 'manifest.webmanifest',
  'js/main.js', 'js/store.js', 'js/hands.js', 'js/defaults.js', 'js/srs.js', 'js/ui.js',
  'js/train.js', 'js/ranges.js', 'js/principles.js', 'js/stats.js', 'js/settings.js', 'js/sync.js',
  'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
