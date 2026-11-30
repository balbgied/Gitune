import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

const root = resolve('dist')
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', png: 'image/png' }
const port = Number(process.env.PORT || 4173)
createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost')
    const path = resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
    if (!path.startsWith(root + sep) || !(await stat(path)).isFile()) throw Error('Not found')
    response.writeHead(200, { 'Content-Type': types[path.split('.').at(-1)] || 'application/octet-stream',
      'Cache-Control': 'no-cache' })
    createReadStream(path).pipe(response)
  } catch {
    response.writeHead(404).end('Not found')
  }
}).listen(port, '127.0.0.1', () => console.log('Gitune at http://127.0.0.1:' + port))
