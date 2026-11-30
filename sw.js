// sw.js — the "service worker": it saves the app on your phone so it
// opens instantly and works without internet.
// Strategy: show the saved copy straight away, and quietly fetch a fresh
// copy in the background. Updates appear the next time you open the app.
// Change VERSION whenever the list of files changes.
const VERSION = "m1-v5";
const FILES = [
  "./", "index.html", "style.css", "data.js", "week.js", "rewards.js", "goals.js", "backup.js", "settings.js", "review.js", "app.js",
  "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const ours = url.origin === location.origin;
  const font = url.host === "fonts.googleapis.com" || url.host === "fonts.gstatic.com";
  if (!ours && !font) return;

  event.respondWith(
    caches.open(VERSION).then(async cache => {
      const saved = await cache.match(event.request, { ignoreSearch: true });
      const fresh = fetch(event.request)
        .then(res => { if (res.ok || res.type === "opaque") cache.put(event.request, res.clone()); return res; })
        .catch(() => saved);
      return saved || fresh;
    })
  );
});
