// Service worker : réseau d'abord (toujours la dernière version), cache en secours.
// Le jeu a besoin d'Internet pour relier les téléphones, mais l'appli s'ouvre même avec un réseau capricieux.
const CACHE = 'kartparty-3.0.0';
const CORE = ['./', 'index.html', 'pad.html', 'play.html', 'styles/play.css', 'styles/host.css', 'styles/pad.css', 'styles/fonts.css', 'vendor/fonts/Barlow-500.woff2', 'vendor/fonts/Barlow-700.woff2', 'vendor/fonts/BarlowCondensed-600.woff2', 'vendor/fonts/BarlowCondensed-700.woff2', 'vendor/fonts/BarlowCondensed-800i.woff2', 'vendor/peerjs.min.js', 'vendor/three.module.min.js', 'vendor/qrcode.mjs', 'data/characters.json', 'data/items.json', 'data/tracks/prairie.json', 'data/tracks/plage.json', 'data/tracks/chateau.json', 'icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3000);
      const res = await fetch(req, { cache: 'no-cache', signal: ctl.signal }); clearTimeout(t);
      if (res.ok) { const c = await caches.open(CACHE); c.put(req, res.clone()); }
      return res;
    } catch {
      const hit = await caches.match(req, { ignoreSearch: true });
      return hit || Response.error();
    }
  })());
});
