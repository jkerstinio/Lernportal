const VERSION = "342062dae1e5", DATEIEN = ["./", "core/core.js", "core/ui.js", "core/ueben.js", "core/lernstand.js", "core/abgleich.js", "core/drive.js", "core/kalender.js", "core/fokus.js", "core/views_main.js", "core/views_dash.js", "core/views_anki.js", "core/app.js", "core/style.css", "core/portal.css", "core/mobil.css", "index.html", "start.js", "config.js", "manifest.webmanifest", "datenschutz.html", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"];
const NAME = "uni-portal-" + VERSION;
self.addEventListener("install", e => e.waitUntil(caches.open(NAME).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("uni-portal-") && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
