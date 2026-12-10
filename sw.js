const CACHE_NAME = "skh-pos-offline-v17";
const CORE_ASSETS = ["./", "./index.html", "./sw.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Never intercept Google Apps Script Drive Sync API calls
  if (url.hostname.includes("script.google.com") || url.hostname.includes("googleusercontent.com")) return;

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) return;

  // Navigation / HTML requests: network with fast 3s timeout, falling back to cached index.html / ./
  if (req.mode === "navigate" || req.destination === "document" || url.pathname.endsWith(".html") || url.pathname.endsWith("/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3500);
          const freshResp = await fetch(req, { signal: controller.signal });
          clearTimeout(timer);
          if (freshResp && freshResp.ok) {
            cache.put("./index.html", freshResp.clone());
            cache.put("./", freshResp.clone());
            return freshResp;
          }
        } catch (err) {}

        const cachedExact = await cache.match(req, { ignoreSearch: true });
        if (cachedExact) return cachedExact;
        const cachedIndex = await cache.match("./index.html");
        if (cachedIndex) return cachedIndex;
        const cachedRoot = await cache.match("./");
        if (cachedRoot) return cachedRoot;
        return caches.match("./index.html", { ignoreSearch: true });
      })()
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return resp;
      });
    })
  );
});
