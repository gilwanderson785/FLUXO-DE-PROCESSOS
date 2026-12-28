/* ==========================================================================
   Service Worker — Fluxo de Processos da COCGE (SESA/CE)
   Estratégia:
   - Stale-While-Revalidate para ativos estáticos (CSS, JS, fontes)
   - Network-First para dados dinâmicos (Firebase v2.json, SUITE e /api/*)
   ========================================================================== */

const CACHE_STATIC = "cocge-fluxo-static-v6";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_STATIC)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Dados dinâmicos (Firebase, SUITE e API local): sempre Network-First
  const ehDinamico =
    url.pathname.startsWith("/api/") ||
    url.hostname.includes("firebaseio.com") ||
    url.hostname.includes("suite.ce.gov.br") ||
    url.pathname.endsWith(".json");

  if (ehDinamico) {
    event.respondWith(
      fetch(req).catch(() => caches.match(req))
    );
    return;
  }

  // Navegação HTML: Network-First com fallback para cache
  if (req.mode === "navigate" || req.destination === "document") {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            const clone = resp.clone();
            caches.open(CACHE_STATIC).then((cache) => cache.put(req, clone));
          }
          return resp;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Ativos estáticos (CSS, JS, fontes, imagens): Stale-While-Revalidate
  const ehEstatico =
    req.destination === "style" ||
    req.destination === "script" ||
    req.destination === "font" ||
    req.destination === "image" ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".js");

  if (ehEstatico) {
    event.respondWith(
      caches.open(CACHE_STATIC).then((cache) =>
        cache.match(req).then((cached) => {
          const networkPromise = fetch(req)
            .then((resp) => {
              if (resp && (resp.ok || resp.type === "opaque")) {
                cache.put(req, resp.clone());
              }
              return resp;
            })
            .catch(() => cached);

          return cached || networkPromise;
        })
      )
    );
  }
});
