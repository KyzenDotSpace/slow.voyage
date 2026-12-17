declare const __CACHE_NAME__: string
declare const __SHELL_URLS__: string[]
declare const __WORLD_URLS__: string[]
declare const __LAZY_URLS__: string[]

const known = new Set([...__SHELL_URLS__, ...__WORLD_URLS__, ...__LAZY_URLS__])

const worker = self as unknown as ServiceWorkerGlobalScope
worker.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(__CACHE_NAME__)
      .then((cache) => cache.addAll(__SHELL_URLS__))
      .then(() => worker.skipWaiting()),
  )
})
worker.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('slow-voyage-') && key !== __CACHE_NAME__)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => worker.clients.claim()),
  )
})
async function keep(cache: Cache, path: string) {
  if (await cache.match(path)) return true
  const response = await fetch(path)
  if (response.ok && known.has(path)) await cache.put(path, response)
  return response.ok
}
async function fill() {
  const cache = await caches.open(__CACHE_NAME__)
  for (const path of __WORLD_URLS__) await keep(cache, path)
  return true
}
function pathOf(wanted: unknown) {
  if (typeof wanted !== 'string') return null
  const path = new URL(wanted, worker.location.origin)
  return path.origin === worker.location.origin ? path.pathname : null
}
worker.addEventListener('message', (event) => {
  const reply = event.ports[0]
  if (!reply) return
  const wanted: unknown = event.data?.keep
  const answer = async () => {
    if (event.data?.fill === true) return fill()
    const cache = await caches.open(__CACHE_NAME__)
    if (Array.isArray(wanted)) {
      const paths = wanted.flatMap((item) => {
        const path = pathOf(item)
        return path !== null && known.has(path) ? [path] : []
      })
      return (await Promise.all(paths.map((path) => keep(cache, path)))).every(Boolean)
    }
    const path = pathOf(wanted)
    return path === null ? false : keep(cache, path)
  }
  if (event.data?.fill !== true && typeof wanted !== 'string' && !Array.isArray(wanted)) return
  event.waitUntil(
    answer()
      .catch(() => false)
      .then((value) => reply.postMessage(value)),
  )
})
worker.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== worker.location.origin) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(__CACHE_NAME__).catch(() => null)
      const cached = await cache?.match(request).catch(() => null)
      if (cached) return cached
      try {
        const response = await fetch(request)
        if (cache && response.ok && known.has(new URL(request.url).pathname))
          await cache.put(request, response.clone()).catch(() => {})
        return response
      } catch {
        return request.mode === 'navigate'
          ? ((await cache?.match('/index.html')) ?? Response.error())
          : Response.error()
      }
    })(),
  )
})
