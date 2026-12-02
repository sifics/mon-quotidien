// Service worker : met l'interface en cache pour qu'elle s'ouvre même hors connexion.
// Les données (agenda, tâches, prix) ne passent pas par ici : l'app garde sa propre copie.
// Pense à changer VERSION à chaque mise à jour des fichiers.

const VERSION = 'v4';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/store.js',
  'js/util.js',
  'js/fuel.js',
  'js/todoist.js',
  'js/gcal.js',
  'js/form.js',
  'js/weather.js',
  'js/commute.js',
  'js/deadlines.js',
  'js/habits.js',
  'js/budget.js',
  'js/fillups.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Réseau d'abord pour nos fichiers (mises à jour immédiates), cache si hors ligne.
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then(res => {
        const copy = res.clone();
        caches.open(VERSION).then(c => c.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});
