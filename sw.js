
"use strict";

/* ==========================================
   PROJECT DEX — SERVICE WORKER V2
   Reliable caching and offline support
========================================== */

const CACHE_NAME = "project-dex-v2";

const APP_FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json"
];

/* INSTALL */

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      await cache.addAll(APP_FILES);

      await self.skipWaiting();
    })()
  );
});

/* ACTIVATE */

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();

      await Promise.all(
        keys
          .filter(key =>
            key.startsWith("project-dex-") &&
            key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      );

      await self.clients.claim();
    })()
  );
});

/* FETCH */

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {

      /* HTML: NETWORK FIRST */

      if (request.mode === "navigate") {
        try {
          const response = await fetch(request);

          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put("./index.html", response.clone());
          }

          return response;

        } catch {
          return (
            await caches.match("./index.html")
          ) || new Response(
            "DeX is offline. Please reconnect and try again.",
            {
              status: 503,
              headers: {
                "Content-Type": "text/plain"
              }
            }
          );
        }
      }

      /* CSS AND JAVASCRIPT: NETWORK FIRST */

      const isAppAsset =
        /\.(css|js|json)$/.test(url.pathname);

      if (isAppAsset) {
        try {
          const response = await fetch(request);

          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }

          return response;

        } catch {
          return (
            await caches.match(request)
          ) || Response.error();
        }
      }

      /* OTHER SAME-ORIGIN FILES: CACHE FIRST */

      const cached = await caches.match(request);

      if (cached) return cached;

      try {
        const response = await fetch(request);

        if (response.ok && response.type === "basic") {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }

        return response;

      } catch {
        return Response.error();
      }
    })()
  );
});
