import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

await mkdir('dist', { recursive: true })
await cp('public', 'dist', { recursive: true })
await build({
  entryPoints: { app: 'src/app.jsx', 'analysis-worker': 'src/worker.mjs', capture: 'src/worklet.mjs' },
  outdir: 'dist', bundle: true, format: 'esm', target: ['chrome100', 'safari16'],
  jsx: 'automatic', minify: true, define: { 'process.env.NODE_ENV': '"production"' },
})
const assets = (await readdir('dist')).filter(name => name !== 'sw.js').sort()
const hash = createHash('sha256')
for (const name of assets) hash.update(name).update(await readFile('dist/' + name))
const cache = 'gitune-' + hash.digest('hex').slice(0, 16)
await writeFile('dist/sw.js', `
const CACHE = ${JSON.stringify(cache)}
const ASSETS = ${JSON.stringify(assets.map(name => './' + name))}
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
`)
console.log('Built Gitune in web/dist')
