const CACHE_NAME = "kademe-v6";
const FONT_CACHE = "dosya-ussu-fonts-v1";
const VENDOR_CACHE = "dosya-ussu-vendor-v1";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.min.css?v=2",
  "./zip-engine.min.js?v=2",
  "./image-engine.min.js?v=2",
  "./app.min.js?v=5",
  "./manifest.webmanifest?v=6",
  "./icon.svg?v=6",
  "./icon-192.png?v=6",
  "./icon-512.png?v=6",
  "./apple-touch-icon.png?v=6"
];

function fetchWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; reject(new Error("timeout")); }
    }, ms);
    fetch(request).then(
      (res) => {
        if (!settled) { settled = true; clearTimeout(timer); resolve(res); }
      },
      (err) => {
        if (!settled) { settled = true; clearTimeout(timer); reject(err); }
      }
    );
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== FONT_CACHE && k !== VENDOR_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  // Google Fonts: persistent cache-first
  if (url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com") {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetchWithTimeout(event.request, 4000)
            .then((res) => {
              if (res && (res.status === 200 || res.type === "opaque")) {
                cache.put(event.request, res.clone());
              }
              return res;
            })
            .catch(() => cached || new Response("", { status: 503 }));
        })
      )
    );
    return;
  }

  // Optional HEIC fallback CDN: cache-first in vendor cache
  if (url.origin === "https://cdn.jsdelivr.net") {
    event.respondWith(
      caches.open(VENDOR_CACHE).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetchWithTimeout(event.request, 8000)
            .then((res) => {
              if (res && res.status === 200) cache.put(event.request, res.clone());
              return res;
            })
            .catch(() => cached || new Response("", { status: 503 }));
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Heavy local PDF vendor libs: cache-first in persistent vendor cache
  if (url.pathname.includes("/vendor/")) {
    event.respondWith(
      caches.open(VENDOR_CACHE).then((cache) =>
        cache.match(event.request).then((cached) => {
          if (cached) return cached;
          return fetch(event.request)
            .then((res) => {
              if (res && res.status === 200) cache.put(event.request, res.clone());
              return res;
            })
            .catch(() => new Response("", { status: 503 }));
        })
      )
    );
    return;
  }

  // Version-pinned bundles (?v=N): cache-first
  if ((url.pathname.endsWith(".min.js") || url.pathname.endsWith(".min.css")) && url.searchParams.has("v")) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return res;
          })
          .catch(() => new Response("", { status: 503 }));
      })
    );
    return;
  }

  // HTML & manifest: Network-First with 3.5s timeout + offline fallback
  const isNavOrManifest =
    event.request.mode === "navigate" ||
    url.pathname.endsWith(".webmanifest") ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith(".html");

  if (isNavOrManifest) {
    event.respondWith(
      fetchWithTimeout(event.request, 3500)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(event.request, { ignoreSearch: true }).then((m) => {
            if (m) return m;
            if (event.request.mode === "navigate") return caches.match("./index.html");
            return new Response("", { status: 503 });
          })
        )
    );
    return;
  }

  // Icons & misc static: stale-while-revalidate
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const net = fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached || new Response("", { status: 503 }));
      return cached || net;
    })
  );
});
