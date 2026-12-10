/* Wordglint service worker — offline-first (works with no connection at all) */
const CACHE = "yol-v40"; // v40: 3D maskot görselleri
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./packs/course.json",
  "./packs/course-es.json",
  "./packs/stories.json",
  "./packs/cefr.json",
  "./packs/core.json",
  "./packs/academic.json",
  "./packs/exam.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./brand/masc-happy.webp",
  "./brand/masc-cheer.webp",
  "./brand/masc-sad.webp",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET") return;
  // Sayfa: önce ağ, çevrimdışıysa önbellek — yoksa yeni sürüm hep bir ziyaret gecikir
  if (request.mode === "navigate") {
    e.respondWith(
      fetch(request, { cache: "no-cache" })
        .then((res) => {
          if (res && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./index.html", copy)); }
          return res;
        })
        .catch(() => caches.match("./index.html").then((c) => c || caches.match("./")))
    );
    return;
  }
  // Diğerleri: cache-first; ağ varsa arka planda tazele (fontlar dahil)
  e.respondWith(
    caches.match(request).then((cached) => {
      const net = fetch(request)
        .then((res) => {
          if (res && res.status === 200 && (res.type === "basic" || res.type === "cors")) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || net;
    })
  );
});
