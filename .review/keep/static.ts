const [root, port] = process.argv.slice(2)
Bun.serve({ port: Number(port), hostname: '127.0.0.1', idleTimeout: 0, async fetch(request) {
  const path = decodeURIComponent(new URL(request.url).pathname)
  const file = Bun.file(`${root}${path.endsWith('/') ? `${path}index.html` : path}`)
  if (path.endsWith('.js') && (await file.exists()))
    return new Response((await file.text()).replace(/(originSteps\w* = )(\{ value: 0 \})/, '$1(globalThis.slowOrigin = $2)'), { headers: { 'content-type': 'application/javascript' } })
  return (await file.exists()) ? new Response(file) : new Response('missing', { status: 404 })
} })
