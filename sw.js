// Offline support. "Network first": when online the newest files are used (so edits to
// config.json show at once); when offline the copy saved on the last visit is used.
const CACHE = 'uowa-vr-show-v6';
const CORE = [
  './',
  'index.html',
  'config.json',
  'css/show.css',
  'assets/images/logo.png',
  'assets/fonts/cairo-arabic-wght-normal.woff2',
  'assets/fonts/cairo-latin-wght-normal.woff2',
  'js/main.js',
  'js/core/world.js',
  'js/core/text.js',
  'js/core/sequencer.js',
  'js/core/xrInput.js',
  'js/core/model.js',
  'js/stages/stage1-welcome.js',
  'js/stages/stage2-body.js',
  'js/stages/stage3-heart.js',
  'js/stages/stage4-drug.js',
  'js/stages/stage5-closing.js',
  'js/stages/stage-placeholder.js',
  'vendor/three/build/three.module.js',
  'vendor/three/examples/jsm/controls/OrbitControls.js',
  'vendor/three/examples/jsm/webxr/VRButton.js',
  'vendor/three/examples/jsm/loaders/GLTFLoader.js',
  'vendor/three/examples/jsm/utils/BufferGeometryUtils.js',
];

// Saved too if they are there; a missing one does not stop the rest from being saved.
const OPTIONAL = ['explore.html', 'assets/models/model_data.js', 'tools/check.html'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE).then(() => Promise.allSettled(OPTIONAL.map((u) => c.add(u)))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const network = fetch(req).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  });
  // Weak Wi-Fi: if the network takes longer than 4 s, use the saved copy (if there is one).
  const slow = new Promise((resolve) => setTimeout(resolve, 4000))
    .then(() => caches.match(req, { ignoreSearch: true }))
    .then((cached) => cached || network);
  e.respondWith(
    Promise.race([network, slow])
      .catch(() => caches.match(req, { ignoreSearch: true }))
      .then((res) => res || Response.error())
  );
});
