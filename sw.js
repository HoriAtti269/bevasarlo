// Service worker: az app héja és a Firebase programkönyvtárak offline is elérhetők
// Új verzió kiadásakor a VERZIO számot növelni kell, különben a telefon a régit tartja meg.
const VERZIO = 'bevasarlo-v6';
const FB = 'https://www.gstatic.com/firebasejs/13.5.0/';
const HEJ = [
  './', 'index.html', 'css/style.css', 'js/app.js', 'js/fb.js', 'js/seged.js', 'js/kepek.js', 'js/config.js', 'js/sugo.js', 'js/import.js', 'js/tablazat.js', 'js/tablazat-adat.js',
  'manifest.webmanifest', 'icons/ikon-192.png', 'icons/ikon-512.png', 'icons/apple-touch-icon.png',
  FB + 'firebase-app.js', FB + 'firebase-auth.js', FB + 'firebase-firestore.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERZIO).then(c => c.addAll(HEJ)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERZIO).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sajat = url.origin === location.origin;
  // Csak a saját fájlokat és a rögzített verziójú Firebase-könyvtárakat kezeljük; az adatforgalmat (Firestore, belépés) nem
  if (!sajat && !req.url.startsWith(FB)) return;
  if (sajat && url.pathname.includes('/__/')) return;
  // Hálózat először (friss verzió), ha nincs térerő: a mentett példány
  e.respondWith(fetch(req).then(v => {
    if (v.ok) { const masolat = v.clone(); caches.open(VERZIO).then(c => c.put(req, masolat)); }
    return v;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(m => m || caches.match('index.html'))));
});
