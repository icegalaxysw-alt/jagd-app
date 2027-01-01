// Service Worker: App offline verfügbar, besuchte Kartenkacheln werden zwischengespeichert,
// Winddaten immer frisch aus dem Netz (offline: letzter bekannter Stand).
const VERSION = 91;             // bei jedem Upload erhöhen (auch APP_VERSION und ?v= in index.html)
const V = 'rw-v' + VERSION;
const SHELL = [
  './', './index.html', './einschiessen-rechnen.js?v=' + VERSION, './einschiessen-foto.js?v=' + VERSION, './einschiessen.js?v=' + VERSION, './einschiessen-scheibe.pdf', './app.css?v=' + VERSION, './basis.js?v=' + VERSION, './karte.js?v=' + VERSION, './wetter.js?v=' + VERSION, './werkzeuge.js?v=' + VERSION, './strecke.js?v=' + VERSION, './kirr.js?v=' + VERSION, './app.js?v=' + VERSION, './aufgaben.js?v=' + VERSION, './drueckjagd.js?v=' + VERSION, './wildkamera.js?v=' + VERSION, './jagdplan.js?v=' + VERSION, './jagdzeiten.js?v=' + VERSION, './waffen.js?v=' + VERSION, './ansitz.js?v=' + VERSION, './hunde.js?v=' + VERSION, './uebungen.js?v=' + VERSION, './revierbuch.js?v=' + VERSION, './mettwurst.js?v=' + VERSION, './kassenbuch.js?v=' + VERSION, './rezepte-pdf.js?v=' + VERSION, './rezepte.js?v=' + VERSION, './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://unpkg.com/@geoman-io/leaflet-geoman-free@2.17.0/dist/leaflet-geoman.css',
  'https://unpkg.com/@geoman-io/leaflet-geoman-free@2.17.0/dist/leaflet-geoman.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.min.js'
];
const TILE_CACHE = 'rw-tiles-v1', DATA_CACHE = 'rw-data-v1', FONT_CACHE = 'rw-fonts-v1';
const FONT_HOSTS = /fonts\.googleapis\.com|fonts\.gstatic\.com/;
const TILE_HOSTS = /tile\.openstreetmap\.org|tile\.opentopomap\.org|arcgisonline\.com/;
const DATA_HOSTS = /api\.open-meteo\.com|api\.brightsky\.dev/;
const MAX_TILES = 15000;   // inkl. „Revier offline speichern“
let tilePuts = 0;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, {cache:'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => ![V, TILE_CACHE, DATA_CACHE, FONT_CACHE].includes(k)).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

async function trimTiles(){
  const c = await caches.open(TILE_CACHE);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/\.supabase\.co$/.test(url.host)) return;   // Anmeldung + Cloud-Daten nie cachen

  if (DATA_HOSTS.test(url.host)) {            // Netz zuerst
    e.respondWith(fetch(req).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(DATA_CACHE).then(c => c.put(req, cp)); }
      return r;
    }).catch(() => caches.match(req, {cacheName: DATA_CACHE}).then(r => r || Response.error())));
    return;
  }
  if (FONT_HOSTS.test(url.host)) {            // Schriften: Cache zuerst, dauerhaft
    e.respondWith(caches.open(FONT_CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok || r.type === 'opaque') c.put(req, r.clone());
      return r;
    }))));
    return;
  }
  if (TILE_HOSTS.test(url.host)) {            // Cache zuerst
    e.respondWith(caches.open(TILE_CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { c.put(req, r.clone()); if (++tilePuts % 200 === 0) trimTiles(); }
      return r;
    }))));
    return;
  }
  // App-Seite: zuerst frisch aus dem Netz (am Browser-Cache vorbei), nach 3 s oder offline aus dem Speicher
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(V);
      const net = fetch(req, {cache:'no-store'}).then(r => { if (r.ok) cache.put('./index.html', r.clone()); return r; });
      try { const r = await Promise.race([net, new Promise(res => setTimeout(res, 3000))]); if (r) return r; } catch(err) {}
      return (await cache.match('./index.html')) || net;
    })());
    return;
  }
  // App-Dateien: Cache zuerst, im Hintergrund aktualisieren
  e.respondWith(caches.match(req, {ignoreSearch: url.origin !== location.origin}).then(hit => {
    const net = fetch(req, url.origin === location.origin ? {cache:'no-cache'} : undefined).then(r => {
      if (r.ok && (url.origin === location.origin || SHELL.includes(req.url))) {
        const cp = r.clone(); caches.open(V).then(c => c.put(req, cp));
      }
      return r;
    }).catch(() => hit);
    return hit || net;
  }));
});
