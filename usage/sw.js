const V = 'usage-v3.3';
const SHELL = ['./', './index.html', './app.js', './logic.js', './style.css', './manifest.json', './data.json', './icon-192.png', './icon-512.png', './apple-touch-icon-180.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== V && k.startsWith('usage-')).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  if (!u.pathname.includes('/usage/')) return;
  const fresh = u.pathname.endsWith('/data.json') || u.pathname.endsWith('data.json');
  e.respondWith(fetch(fresh ? new Request(e.request, {cache: 'no-store'}) : e.request).then(res => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(V).then(c => c.put(e.request, copy));
    }
    return res;
  }).catch(() => caches.match(e.request, {ignoreSearch: true})));
});
