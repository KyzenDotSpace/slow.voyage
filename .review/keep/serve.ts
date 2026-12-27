const [root, port] = process.argv.slice(2) as [string, string]
Bun.serve({ port: Number(port), hostname: '127.0.0.1', idleTimeout: 255, async fetch(request) {
  const path = decodeURIComponent(new URL(request.url).pathname)
  const file = Bun.file(`${root}${path.endsWith('/') ? `${path}index.html` : path}`)
  if (!(await file.exists())) return new Response('missing', { status: 404 })
  return new Response(file, { headers: { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cache-control': 'no-store' } })
} })
