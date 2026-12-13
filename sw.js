// Cache hors ligne de l'application (les modèles OCR/LLM sont mis en cache par leurs bibliothèques).
const CACHE = "cuvo-v3";
const ASSETS = ["./", "index.html", "styles.css", "icon.svg", "manifest.webmanifest", "js/app.js", "js/data.js", "js/llm.js", "js/scan.js", "js/demo.js", "js/sync.js", "apple-touch-icon.png"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
// Réseau d'abord pour les fichiers de l'app (mises à jour immédiates), cache en secours.
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
