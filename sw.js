// Lets the installed app open without internet. The newest version is used whenever there is a connection.
const CACHE = "calendar-v3";
const FILES = ["./", "styles.css", "app.js", "cloud.js", "account.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-180.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
// Other apps can share this web address, so only DAWN's own old copies are cleared.
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("calendar-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const font = /^(fonts\.(googleapis|gstatic)|www\.gstatic)\.com$/.test(url.hostname);   // and the Firebase files
  if (e.request.method !== "GET" || (url.origin !== location.origin && !font) || url.pathname.endsWith(".exe")) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Ask for the newest file, where a browser would otherwise use its own copy for a while
      // (the page too, or an old page could meet newer code. It has to be asked for by address.)
      const own = url.origin === location.origin;
      const fresh = await fetch(e.request.mode === "navigate" ? e.request.url : e.request, own ? { cache: "no-cache" } : undefined);
      if (fresh.ok || fresh.type === "opaque") cache.put(e.request, fresh.clone());
      return fresh;
    } catch (error) {
      const kept = await cache.match(e.request, { ignoreSearch: !font });
      if (kept) return kept;
      throw error;
    }
  })());
});