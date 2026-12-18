
const CACHE = "gitune-7bbe6d4e2284c3c6"
const ASSETS = ["./analysis-worker.js","./app.css","./app.js","./capture.js","./icon-192.png","./icon-512.png","./index.html","./manifest.webmanifest"]
const SCOPE = self.registration.scope
const SHELL = new URL('./index.html', SCOPE).href
const urls = new Set(ASSETS.map(path => new URL(path, SCOPE).href))

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('gitune-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return
  if (request.mode === 'navigate' || urls.has(request.url)) {
    const key = request.mode === 'navigate' ? SHELL : request
    event.respondWith(caches.open(CACHE).then(cache => cache.match(key)).then(cached => cached || fetch(request)))
  }
})
