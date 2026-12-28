declare const __CACHE_NAME__: string
declare const __SHELL_URLS__: string[]
declare const __SCENERY_URLS__: string[]
declare const __VEHICLE_URLS__: string[]
declare const __LAZY_URLS__: string[]

const known = new Set([
  ...__SHELL_URLS__,
  ...__SCENERY_URLS__,
  ...__VEHICLE_URLS__,
  ...__LAZY_URLS__,
])

const worker = self as unknown as ServiceWorkerGlobalScope
const hashed = (path: string) => path.startsWith('/assets/')
const olderCaches = async () =>
  (await caches.keys()).filter((key) => key.startsWith('slow-voyage-') && key !== __CACHE_NAME__)
async function carryOver(cache: Cache) {
  for (const key of (await olderCaches()).reverse()) {
    const older = await caches.open(key)
    for (const request of await older.keys()) {
      const path = new URL(request.url).pathname
      if (!hashed(path) || !known.has(path)) continue
      const response = await older.match(request)
      if (response && !(await cache.match(path))) await cache.put(path, response)
      await older.delete(request)
    }
  }
}
worker.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(__CACHE_NAME__)
      await carryOver(cache)
      const missing: Request[] = []
      for (const path of __SHELL_URLS__)
        if (!(await cache.match(path)))
          missing.push(new Request(path, { cache: hashed(path) ? 'default' : 'reload' }))
      await cache.addAll(missing)
      await worker.skipWaiting()
    })(),
  )
})
worker.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const older = await olderCaches()
      await Promise.all(older.slice(0, -1).map((key) => caches.delete(key)))
      await worker.clients.claim()
    })(),
  )
})
async function keep(cache: Cache, path: string) {
  if (await cache.match(path)) return true
  const response = await fetch(path)
  if (response.ok && known.has(path)) await cache.put(path, response)
  return response.ok
}
async function fill(vehicles: boolean) {
  const cache = await caches.open(__CACHE_NAME__)
  for (const path of __SCENERY_URLS__) await keep(cache, path)
  if (vehicles) for (const path of __VEHICLE_URLS__) await keep(cache, path)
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
    if (event.data?.fill === true) return fill(event.data.vehicles !== false)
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
      const immutable = hashed(new URL(request.url).pathname)
      const cached = await (immutable ? caches.match(request) : cache?.match(request))?.catch(
        () => null,
      )
      if (cached) return cached
      try {
        const response = await fetch(request)
        if (cache && response.ok && known.has(new URL(request.url).pathname))
          await cache.put(request, response.clone()).catch(() => {})
        return response
      } catch {
        const page = request.mode === 'navigate' ? await cache?.match('/index.html') : null
        return page ? new Response(page.body, page) : Response.error()
      }
    })(),
  )
})
