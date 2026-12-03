/* VoteConnect service worker: сначала сеть (всегда свежая версия), при отсутствии сети — кэш. */
const CACHE = "voteconnect-v15";
const CORE = [
  "./", "index.html", "app.html", "assets/css/style.css", "assets/css/maquette.css",
  "assets/css/site.css", "assets/css/fonts.css", "assets/relief/style.css", "assets/relief/theme-init.js",
  "assets/relief/landing.js", "assets/relief/svg-map.js", "assets/relief/fallback.svg", "assets/relief/project-preview.js",
  "assets/relief/previews/common.js", "assets/relief/previews/transport.js", "assets/relief/previews/places.js", "assets/relief/previews/schools.js",
  "assets/fonts/onest-cyrillic.woff2", "assets/fonts/onest-latin.woff2",
  "assets/fonts/ptserif-cyrillic-n400.woff2", "assets/fonts/ptserif-latin-n400.woff2",
  "assets/fonts/ptserif-cyrillic-i400.woff2", "assets/fonts/ptserif-latin-i400.woff2",
  "assets/avatars/list.js", "assets/js/sanitize.js", "assets/js/icons.js",
  "assets/js/data.js", "assets/js/app.js", "manifest.webmanifest", "assets/icons/icon-192.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("voteconnect-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const key = new URL(e.request.url);
  if (key.origin !== self.location.origin) return;
  // Параметры адреса и демо не должны оседать в кэше браузера.
  key.search = "";
  key.hash = "";
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key.href, copy));
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
