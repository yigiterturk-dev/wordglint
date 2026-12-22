/* Wordglint service worker — offline-first (works with no connection at all) */
const CACHE = "yol-v80"; // v80: C1 yazma taslak analizi (sinyaller, öz kontrol)
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./packs/course.json",
  "./packs/topics.json",
  "./packs/c1.json",
  "./packs/course-es.json",
  "./packs/course-de.json",
  "./packs/stories.json",
  "./packs/cefr.json",
  "./packs/core.json",
  "./packs/academic.json",
  "./packs/exam.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./brand/masc-happy.png",
  "./brand/masc-cheer.png",
  "./brand/masc-sad.png",
  "./brand/ic/flame.png",
  "./brand/ic/map.png",
  "./brand/ic/cal.png",
  "./brand/ic/book.png",
  "./brand/ic/target.png",
  "./brand/ic/repeat.png",
  "./brand/ic/layers.png",
  "./brand/ic/eye.png",
  "./brand/ic/bulb.png",
  "./brand/ic/pen.png",
  "./brand/ic/clock.png",
  "./brand/ic/paper.png",
  "./brand/ic/speech.png",
  "./brand/ic/cap.png",
  "./brand/ic/books.png",
  "./brand/ic/bolt.png",
  "./brand/ic/star.png",
  "./fonts/fraunces-latin.woff2",
  "./fonts/fraunces-latin-ext.woff2",
  "./fonts/schibsted-latin.woff2",
  "./fonts/schibsted-latin-ext.woff2",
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

self.addEventListener("push", (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || "Yol", { body: d.body || "", icon: "./icons/icon-192.png", tag: "yol-daily" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window" }).then((w) => (w[0] ? w[0].focus() : clients.openWindow("./"))));
});
