declare const __CACHE_NAME__: string
declare const __ASSET_URLS__: string[]
declare const __LAZY_URLS__: string[]

const lazy = new Set(__LAZY_URLS__)

const worker = self as unknown as ServiceWorkerGlobalScope
worker.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(__CACHE_NAME__)
      .then(async (cache) => {
        const assets = __ASSET_URLS__
        const batch = 8
        for (let i = 0; i < assets.length; i += batch)
          await cache.addAll(assets.slice(i, i + batch))
      })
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
worker.addEventListener('message', (event) => {
  const reply = event.ports[0]
  const wanted: unknown = event.data?.keep
  if (!reply || typeof wanted !== 'string') return
  const path = new URL(wanted, worker.location.origin)
  if (path.origin !== worker.location.origin) return reply.postMessage(false)
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(__CACHE_NAME__)
        if (await cache.match(path.pathname)) return reply.postMessage(true)
        const response = await fetch(path.pathname)
        if (response.ok && lazy.has(path.pathname)) await cache.put(path.pathname, response)
        reply.postMessage(response.ok)
      } catch {
        reply.postMessage(false)
      }
    })(),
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
        if (cache && response.ok && lazy.has(new URL(request.url).pathname))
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
