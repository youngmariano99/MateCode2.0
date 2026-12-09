const CACHE_NAME = "matecode-v4";
const STATIC_CACHE = "matecode-static-v4";

// Rutas críticas precacheadas para uso móvil offline (gimnasio, calle, oficina)
const PRECACHE_ASSETS = [
  "/",
  "/dashboard",
  "/dashboard/personal/hoy",
  "/dashboard/personal/oficina",
  "/dashboard/personal/entrenamiento",
  "/dashboard/personal/biblioteca",
  "/login",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/manifest.json",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // addAll falla entero si una ruta redirige o da error; precacheamos de a una
      Promise.allSettled(
        PRECACHE_ASSETS.map((url) =>
          fetch(url, { credentials: "same-origin" })
            .then((res) => {
              if (res && res.ok) return cache.put(url, res);
            })
            .catch(() => undefined)
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== STATIC_CACHE) {
            return caches.delete(key);
          }
        })
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;

  const url = new URL(e.request.url);

  // Solo interceptar mismo origen; dejar pasar Supabase, Google Fonts, Drive, etc.
  if (url.origin !== self.location.origin) return;

  // API y Sync: siempre red primero, nunca ensuciar caché con payloads mutables
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/sync/")) {
    return;
  }

  // Chunks inmutables de Next.js (/_next/static/*): cache-first con guardado
  // para que la app cargue offline en el gimnasio/calle con JS/CSS completos.
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(e.request).then((cached) => {
          if (cached) return cached;
          return fetch(e.request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              cache.put(e.request, networkResponse.clone());
            }
            return networkResponse;
          });
        })
      )
    );
    return;
  }

  // Resto de /_next/ (data/image): red primero con respaldo de caché
  if (url.pathname.startsWith("/_next/")) {
    e.respondWith(
      fetch(e.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copia = networkResponse.clone();
            caches.open(STATIC_CACHE).then((c) => c.put(e.request, copia));
          }
          return networkResponse;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // Navegaciones HTML y assets públicos: red primero (nunca sirve shell viejo
  // tras un deploy), cayendo a caché offline si no hay señal.
  e.respondWith(
    fetch(e.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseParaCache = networkResponse.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(e.request, responseParaCache));
        }
        return networkResponse;
      })
      .catch(async () => {
        const matchExacto = await caches.match(e.request);
        if (matchExacto) return matchExacto;
        if (e.request.mode === "navigate") {
          return (
            (await caches.match("/dashboard/personal/hoy")) ||
            (await caches.match("/dashboard")) ||
            (await caches.match("/"))
          );
        }
        return undefined;
      })
  );
});
