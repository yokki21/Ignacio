// Service worker: funciona sin conexión y muestra los recordatorios push. Sube VERSION al publicar cambios.
const VERSION = 'ignacio-v5-4';
const FILES = [
  './', './index.html', './css/app.css', './manifest.webmanifest', './firebase-config.js',
  './js/main.js', './js/core/store.js', './js/core/sync.js', './js/core/ui.js', './js/core/nav.js', './js/core/state.js',
  './js/data/foods.js', './js/data/exercises.js', './js/data/presets.js',
  './js/logic/nutrition.js', './js/logic/training.js', './js/logic/training-helpers.js', './js/logic/routines.js', './js/logic/ai.js', './js/logic/importers.js', './js/logic/reminders.js',
  './js/views/today.js', './js/views/food.js', './js/views/log.js', './js/views/train.js', './js/views/progress.js', './js/views/profile.js', './js/views/onboarding.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== 'ign-push').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Primero la red para los archivos propios (así ves los cambios); la caché si no hay conexión.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
// Avisos push sin contenido: el texto se pide al servidor
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let title = 'Ignacio', body = 'Tienes un recordatorio', tag = 'ign';
    try {
      const cfg = await (await (await caches.open('ign-push')).match('/push-config')).json();
      const r = await fetch(cfg.url + '/pending?endpoint=' + encodeURIComponent(cfg.endpoint), { headers: { Authorization: 'Bearer ' + cfg.token } });
      const m = await r.json();
      if (m && m.title) { title = m.title; body = m.body; tag = m.id || tag; }
    } catch { /* aviso genérico */ }
    await self.registration.showNotification(title, { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => { const c = list.find(x => 'focus' in x); return c ? c.focus() : self.clients.openWindow('./#/hoy'); }));
});
