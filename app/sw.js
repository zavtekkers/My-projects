// Keeps a copy of the app's own files on the phone so it opens with no signal.
// It never touches requests to the workbook: those always go to the network.
const VERSION = "1.0.0";
const CACHE = `zavtek-joblog-${VERSION}`;
const FILES = ["./", "styles.css", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-512.png",
  "js/main.js", "js/ui.js", "js/store.js", "js/api.js", "js/sync.js", "js/entry.js", "js/money.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("zavtek-joblog-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = req.mode === "navigate" ? "./" : req;
    const cached = await cache.match(key, { ignoreSearch: true });
    // Refresh the stored copy in the background so the next open has the newest files.
    const fresh = fetch(req).then((res) => { if (res.ok) cache.put(key, res.clone()); return res; }).catch(() => null);
    if (cached) { event.waitUntil(fresh); return cached; }
    return (await fresh) || new Response("Offline and not stored yet. Open the app once with signal.", { status: 503, headers: { "Content-Type": "text/plain" } });
  })());
});
