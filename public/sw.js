/* LK Studio — service worker de l'appli installable.
   - Pages : réseau d'abord (toujours la dernière version), copie de secours si hors ligne.
   - Scripts et styles : réseau d'abord aussi (jamais un vieux script avec une nouvelle page), copie si hors ligne.
   - Images et polices : copie locale immédiate + mise à jour en arrière-plan.
   - /api/* : jamais mis en cache (réservations et données personnelles toujours à jour, jamais stockées). */
const CACHE = 'lk-studio-v1';
const CORE = ['/', '/css/styles.css', '/css/premium.css', '/js/i18n.js', '/js/app.js', '/js/effects.js', '/js/theme-boot.js',
  '/assets/logo-full-gold.webp', '/assets/app-icon-192.png', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return; // toujours le réseau

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok && url.pathname === '/') caches.open(CACHE).then((c) => c.put('/', res.clone()));
        return res;
      }).catch(() => caches.match('/').then((r) => r || caches.match(req))),
    );
    return;
  }

  // Images et polices : copie locale d'abord (rapide), mise à jour en arrière-plan
  if (/\.(png|jpe?g|webp|svg|ico|woff2?|mp4)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE).then((cache) => cache.match(req).then((hit) => {
        const fresh = fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') cache.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || fresh;
      })),
    );
    return;
  }

  // Scripts, styles, manifeste : réseau d'abord (jamais un vieux script avec une nouvelle page), copie si hors ligne
  event.respondWith(
    fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') caches.open(CACHE).then((c) => c.put(req, res.clone()));
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })),
  );
});
