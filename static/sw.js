// LiftLog service worker: caches the app shell so the app opens and works offline.
// API calls are never cached here: offline data lives in IndexedDB and syncs later.
const VERSION = 'liftlog-v1';
const SHELL = [
  '/',
  '/css/app.css',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/js/app.js',
  '/js/api.js',
  '/js/db.js',
  '/js/store.js',
  '/js/ui.js',
  '/js/icons.js',
  '/js/charts.js',
  '/js/fitness.js',
  '/js/exercises.js',
  '/js/views/auth.js',
  '/js/views/home.js',
  '/js/views/train.js',
  '/js/views/workout.js',
  '/js/views/history.js',
  '/js/views/progress.js',
  '/js/views/food.js',
  '/js/views/foods.js',
  '/js/views/profile.js',
  '/js/views/pickers.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // The app is a single page: every navigation gets the cached shell.
  const key = req.mode === 'navigate' ? '/' : req;

  // Stale-while-revalidate: answer instantly from cache (fast at the gym with
  // bad signal), refresh the cache in the background when online.
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(key);
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(key, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
