import { gzipSync } from 'node:zlib'

const compressible = /\.(html|js|css|json|svg|webmanifest|txt|xml|map|glb)$/
const types: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  svg: 'image/svg+xml',
  webmanifest: 'application/manifest+json',
  png: 'image/png',
  jpg: 'image/jpeg',
  avif: 'image/avif',
  webp: 'image/webp',
  woff2: 'font/woff2',
  woff: 'font/woff',
  glb: 'model/gltf-binary',
  ktx2: 'image/ktx2',
  txt: 'text/plain',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
}

export function servePages(root: string, port: number) {
  const zipped = new Map<string, Uint8Array<ArrayBuffer>>()
  return Bun.serve({
    port,
    hostname: '127.0.0.1',
    async fetch(request) {
      const url = new URL(request.url)
      let path = decodeURIComponent(url.pathname)
      if (path.endsWith('/')) path += 'index.html'
      let file = Bun.file(`${root}${path}`)
      if (!(await file.exists())) {
        file = Bun.file(`${root}${path}.html`)
        if (!(await file.exists())) return new Response('Not found', { status: 404 })
      }
      const extension = (file.name ?? path).split('.').pop() ?? ''
      const tag = `"${file.size.toString(16)}-${file.lastModified.toString(16)}"`
      const headers = new Headers({
        'content-type': types[extension] ?? 'application/octet-stream',
        'cache-control': 'max-age=600',
        etag: tag,
        'access-control-allow-origin': '*',
      })
      if (request.headers.get('if-none-match') === tag)
        return new Response(null, { status: 304, headers })
      const gzip =
        compressible.test(path) && (request.headers.get('accept-encoding') ?? '').includes('gzip')
      if (!gzip) return new Response(file, { headers })
      let body = zipped.get(path)
      if (!body) {
        body = new Uint8Array(gzipSync(new Uint8Array(await file.arrayBuffer()), { level: 6 }))
        zipped.set(path, body)
      }
      headers.set('content-encoding', 'gzip')
      headers.set('vary', 'Accept-Encoding')
      return new Response(body, { headers })
    },
  })
}

if (import.meta.main) {
  const port = Number(process.argv[2] ?? 3061)
  const server = servePages(process.argv[3] ?? 'dist/client', port)
  console.log(`Serving the static build like GitHub Pages at ${server.url}`)
}
