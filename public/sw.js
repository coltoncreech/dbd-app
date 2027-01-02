const CACHE = "dbd-shell-v2";
const SHELL = ["/manifest.webmanifest", "/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/login" || url.pathname === "/sw.js") return;
  if (event.request.mode === "navigate" || event.request.destination === "document") return;
  event.respondWith(
    fetch(event.request, { cache: "no-store" }).catch(() => caches.match(event.request).then((cached) => cached || Response.error())),
  );
});
