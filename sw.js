const cacheName = "my-belongings-a7c4a98229051b53";
const assets = ["./", "./index.html", "./style.css", "./app.js", "./store.js", "./cutout.js", "./manifest.webmanifest", "./icon.png"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("my-belongings-") && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (event.request.method !== "GET" || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const asset = url.pathname.slice(scope.pathname.length);
  if (event.request.mode === "navigate") {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match("./index.html")) || fetch(event.request)));
  } else if (assets.includes("./" + asset)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(event.request, { ignoreSearch: true })) || fetch(event.request)));
  }
});
