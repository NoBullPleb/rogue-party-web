// Rogue Party: keeps a copy of every file the game loads, so it starts fast and works offline.
// Immutable versioned build files (classes-<hash>.js, rp-<hash>.js, pack-*-<hash>.bin, or ?v=<hash>)
// load instantly from cache; HTML stays network-first so updates land at once.
const CACHE = 'rogue-party-v3';
const HASHED = /-[0-9a-f]{7,}\.(js|css|bin|json)$/i;
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const isHashed = HASHED.test(url.pathname);
  if (isHashed || url.searchParams.has('v')) {
    // Versioned immutable build file: cache-first for instant repeat loads
    const base = isHashed ? url.pathname.replace(HASHED, '.$1') : url.pathname;
    e.respondWith(caches.open(CACHE).then(c => c.match(req).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone();
          c.put(req, copy).then(() => c.keys().then(ks => {
            ks.forEach(k => {
              const ku = new URL(k.url);
              const kBase = HASHED.test(ku.pathname) ? ku.pathname.replace(HASHED, '.$1') : ku.pathname;
              if (kBase === base && k.url !== req.url) c.delete(k);
            });
          }));
        }
        return res;
      });
    })));
    return;
  }
  // HTML and unversioned files: network-first so new deployments appear immediately
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || Response.error())));
});
