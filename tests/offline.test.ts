import { beforeAll, expect, test } from 'bun:test'
import { runInNewContext } from 'node:vm'

interface RequestLike {
  method: string
  url: string
  mode: string
}
interface WorkerEvent {
  data?: unknown
  ports?: { postMessage: (value: unknown) => void }[]
  request?: RequestLike
  waitUntil?: (promise: Promise<unknown>) => void
  respondWith?: (promise: Promise<Response>) => void
}
const handlers = new Map<string, (event: WorkerEvent) => void>()
const stores = new Map<string, Map<string, Response>>()
const origin = 'https://roads.example'
let online = false
let full = false
let claimed = false
let activated = false
const key = (request: string | RequestLike) =>
  new URL(typeof request === 'string' ? request : request.url, origin).pathname
async function lifecycle(type: string) {
  let pending: Promise<unknown> | undefined
  const handler = handlers.get(type)
  if (!handler) throw new Error(`Missing ${type} handler`)
  handler({
    waitUntil: (promise) => {
      pending = promise
    },
  })
  await pending
}
async function request(path: string, mode = 'cors', method = 'GET') {
  let pending: Promise<Response> | undefined
  const handler = handlers.get('fetch')
  if (!handler) throw new Error('Missing fetch handler')
  handler({
    request: { url: new URL(path, origin).href, method, mode },
    respondWith: (promise) => {
      pending = promise
    },
  })
  return pending
}
beforeAll(async () => {
  stores.set('slow-voyage-obsolete', new Map())
  stores.set('unrelated-cache', new Map())
  const source = await Bun.file('dist/client/sw.js').text()
  runInNewContext(source, {
    self: {
      location: { origin },
      addEventListener: (type: string, handler: (event: WorkerEvent) => void) =>
        handlers.set(type, handler),
      skipWaiting: async () => {
        activated = true
      },
      clients: {
        claim: async () => {
          claimed = true
        },
      },
    },
    caches: {
      keys: async () => Array.from(stores.keys()),
      delete: async (name: string) => stores.delete(name),
      open: async (name: string) => {
        let store = stores.get(name)
        if (!store) {
          store = new Map()
          stores.set(name, store)
        }
        const cache = store
        return {
          addAll: async (paths: string[]) => {
            for (const path of paths) {
              const file = Bun.file(`dist/client${path}`)
              if (!(await file.exists())) throw new Error(`Missing precache asset: ${path}`)
              cache.set(path, new Response(await file.arrayBuffer()))
            }
          },
          match: async (value: string | RequestLike) => cache.get(key(value))?.clone(),
          put: async (value: string | RequestLike, response: Response) => {
            if (full) throw new Error('Cache quota exceeded')
            cache.set(key(value), response)
          },
        }
      },
    },
    fetch: async (value: RequestLike) => {
      if (!online) throw new Error('Origin is offline')
      const file = Bun.file(`dist/client${key(value)}`)
      return (await file.exists())
        ? new Response(await file.arrayBuffer())
        : new Response('', { status: 404 })
    },
    URL,
    Response,
  })
  await lifecycle('install')
  await lifecycle('activate')
})
test('installs all production assets before taking control', () => {
  expect(activated).toBe(true)
  expect(claimed).toBe(true)
  const cache = Array.from(stores.entries()).find(([name]) => name.startsWith('slow-voyage-'))?.[1]
  expect(cache?.has('/index.html')).toBe(true)
  expect(cache?.has('/manifest.webmanifest')).toBe(true)
  expect(cache?.size).toBeGreaterThan(5)
})
test('reloads the application shell while the origin is offline', async () => {
  const response = await request('/', 'navigate')
  expect(response?.status).toBe(200)
  expect(await response?.text()).toContain('slow.voyage')
})
test('serves a cached script without a network connection', async () => {
  const cache = Array.from(stores.entries()).find(([name]) => name.startsWith('slow-voyage-'))?.[1]
  const path = Array.from(cache?.keys() ?? []).find((path) => path.endsWith('.js'))
  if (!path) throw new Error('No production script was precached')
  const response = await request(path)
  expect(response?.status).toBe(200)
  expect((await response?.text())?.length).toBeGreaterThan(100)
})
test('keeps car bodies out of the install and stores each when first driven', async () => {
  const cache = Array.from(stores.entries()).find(([name]) => name.startsWith('slow-voyage-'))?.[1]
  const names = Array.from(new Bun.Glob('assets/*.glb').scanSync({ cwd: 'dist/client' }))
  const body = names.find((name) => name.startsWith('assets/ferrari-f8-tributo-'))
  if (!body || !cache) throw new Error('No car body was built')
  const path = `/${body}`
  expect(cache.has(path)).toBe(false)
  expect(names.some((name) => cache.has(`/${name}`))).toBe(true)
  expect((await request(path))?.status).toBe(0)
  online = true
  expect((await request(path))?.status).toBe(200)
  online = false
  expect(cache.has(path)).toBe(true)
  expect((await request(path))?.status).toBe(200)
})
test('keeps car pictures out of the install and stores each when first shown', async () => {
  const cache = Array.from(stores.entries()).find(([name]) => name.startsWith('slow-voyage-'))?.[1]
  const names = Array.from(new Bun.Glob('assets/*.webp').scanSync({ cwd: 'dist/client' }))
  const picture = names.find((name) => name.startsWith('assets/ferrari-f8-tributo-mask-'))
  if (!picture || !cache) throw new Error('No car picture was built')
  expect(cache.has(`/${picture}`)).toBe(false)
  expect(names.some((name) => name.startsWith('assets/broadleaf-') && cache.has(`/${name}`))).toBe(
    true,
  )
})
test('installs the starting car picture so it shows without a connection', () => {
  const cache = Array.from(stores.entries()).find(([name]) => name.startsWith('slow-voyage-'))?.[1]
  const names = Array.from(new Bun.Glob('assets/touring-*.webp').scanSync({ cwd: 'dist/client' }))
  expect(
    names.filter((name) => /^assets\/touring-(mask-)?[A-Za-z0-9_-]+\.webp$/.test(name)),
  ).toHaveLength(2)
  for (const name of names) expect(cache?.has(`/${name}`)).toBe(true)
})
test('downloads and keeps a car body on request without a page fetch', async () => {
  const cache = Array.from(stores.entries()).find(([name]) => name.startsWith('slow-voyage-'))?.[1]
  const names = Array.from(new Bun.Glob('assets/*.glb').scanSync({ cwd: 'dist/client' }))
  const body = names.find((name) => name.startsWith('assets/honda-s2000-'))
  const handler = handlers.get('message')
  if (!body || !cache || !handler) throw new Error('No car body or message handler')
  const keep = async (path: string) => {
    let pending: Promise<unknown> | undefined
    let answer: unknown
    handler({
      data: { keep: path },
      ports: [{ postMessage: (value: unknown) => (answer = value) }],
      waitUntil: (promise) => {
        pending = promise
      },
    })
    await pending
    return answer
  }
  const path = `/${body}`
  expect(cache.has(path)).toBe(false)
  expect(await keep(path)).toBe(false)
  expect(cache.has(path)).toBe(false)
  online = true
  expect(await keep(path)).toBe(true)
  online = false
  expect(cache.has(path)).toBe(true)
  expect(await keep(path)).toBe(true)
  expect(await keep('https://external.example/car.glb')).toBe(false)
})
test('removes obsolete game caches and preserves unrelated storage', () => {
  expect(stores.has('slow-voyage-obsolete')).toBe(false)
  expect(stores.has('unrelated-cache')).toBe(true)
})
test('a full cache still lets the driver load an uncached car over the network', async () => {
  const [body] = new Bun.Glob('assets/ferrari-f2004-*.glb').scanSync({ cwd: 'dist/client' })
  if (!body) throw Error('Missing test vehicle')
  const path = `/${body}`
  online = true
  full = true
  try {
    const live = await request(path)
    expect(live?.status).toBe(200)
    expect((await live?.arrayBuffer())?.byteLength).toBeGreaterThan(100)
  } finally {
    online = false
    full = false
  }
  expect((await request(path))?.status).toBe(0)
})
test('leaves external and non-GET requests untouched', async () => {
  expect(await request('https://external.example/')).toBeUndefined()
  expect(await request('/submit', 'cors', 'POST')).toBeUndefined()
})
