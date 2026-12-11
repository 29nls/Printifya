/**
 * Service worker PWA Printifya.
 *
 * Strategi sengaja minimal dan aman untuk aset ber-hash:
 * - Navigasi (HTML): network-first, fallback ke salinan cache. HTML lama yang
 *   merujuk chunk ber-hash lama adalah kegagalan klasik cache-first; karena itu
 *   HTML tidak pernah didahulukan dari cache saat online.
 * - Aset lain (chunk ber-hash di `/assets/`, ikon): cache-first. Nama file
 *   ber-hash berarti isinya tidak pernah berubah, jadi aman disimpan selamanya.
 *
 * Tidak ada daftar precache: chunk modul dimuat lazy dan baru diketahui saat
 * diminta, jadi shell + aset yang benar-benar dikunjungi yang di-cache. Modul
 * yang belum pernah dibuka tetap butuh jaringan pada kunjungan pertama —
 * batas yang jujur, bukan "offline penuh" yang tidak benar.
 *
 * CACHE tidak perlu di-bump setiap rilis: HTML selalu diambil dari jaringan
 * lebih dulu, dan aset ber-hash tidak pernah bertabrakan. Naikkan versi hanya
 * bila strategi di bawah berubah.
 */

const CACHE = "printifya-v1";
const SHELL = ["/", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigasi: jaringan dulu agar HTML tidak pernah basi saat online.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put("/", copy));
          }
          return response;
        })
        .catch(() => caches.match("/").then((hit) => hit ?? caches.match("/index.html")))
    );
    return;
  }

  // Aset: cache dulu, isi baru diambil sekali lalu disimpan.
  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
