/* Lets the app open without internet. Tries the network first so updates arrive on their own. */
const CACHE = 'wage-book-v3';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const FIREBASE = 'https://www.gstatic.com/firebasejs/';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Only this app's old caches: other apps can share the same address.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('wage-book-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// One version of the Firebase library never changes, so the saved file is used first.
async function library(request) {
  const cache = await caches.open(CACHE), saved = await cache.match(request);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (e.request.url.startsWith(FIREBASE)) { e.respondWith(library(e.request)); return; }
  if (new URL(e.request.url).origin !== location.origin) return; // the online records themselves
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return res;
  }).catch(() => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || Response.error())));
});
