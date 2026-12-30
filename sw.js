// Keeps the app on the device, so it opens and works without internet (the body model too).
const V = 'jb-straight-1.1.1';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icons/logo.png', 'icons/icon180.png', 'icons/icon192.png', 'icons/icon512.png',
  'vendor/vision_bundle.mjs', 'vendor/wasm/vision_wasm_internal.js', 'vendor/wasm/vision_wasm_internal.wasm', 'models/pose_landmarker_lite.task'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// The app's own pages and code: the newest from the internet when there is a connection (so updates arrive
// at once), the saved copy without one. The big files (body model, MediaPipe): the saved copy first.
const FRESH = /(\/|index\.html|app\.js|app\.css|manifest\.webmanifest)$/;
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin && (e.request.mode === 'navigate' || FRESH.test(url.pathname))) {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(V).then((k) => k.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
