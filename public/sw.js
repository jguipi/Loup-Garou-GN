// Réseau d'abord, cache en secours : l'app et les règles restent ouvertes si le Wi-Fi tombe.
const CACHE_NAME = "nuit-des-secrets-v2";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  const key = url.origin + url.pathname; // sans ?t=... du visualiseur
  event.respondWith(
    fetch(event.request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(key, copy));
      }
      return response;
    }).catch(() => caches.match(key).then((cached) => cached || Response.error())),
  );
});
