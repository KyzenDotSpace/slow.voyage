import { beforeAll, expect, test } from 'bun:test'
import { runInNewContext } from 'node:vm'
import plainModels from '../scripts/plain-models.json'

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
const key = (request: string | { url: string }) =>
  new URL(typeof request === 'string' ? request : request.url, origin).pathname
const scan = (pattern: string) =>
  Array.from(new Bun.Glob(pattern).scanSync({ cwd: 'dist/client' })).sort()
const listed = await Bun.file('dist/client/sw.js').text()
const laidAside = scan('assets/*.glb').filter(
  (name) => name.slice('assets/'.length) in plainModels && !listed.includes(name),
)
const built = (pattern: string) => scan(pattern).filter((name) => !laidAside.includes(name))
const shellScript = Array.from(
  new Bun.Glob('assets/index-*.js').scanSync({ cwd: 'dist/client' }),
)[0]
const carried = `/${shellScript}`
const oldOnly = '/assets/routes-retired0.js'
const redirected = (response: Response) =>
  Object.defineProperty(response, 'redirected', { value: true })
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
  stores.set('slow-voyage-oldest', new Map([[carried, new Response('oldest copy')]]))
  stores.set(
    'slow-voyage-previous',
    new Map([
      [carried, new Response('carried copy')],
      [oldOnly, new Response('retired script')],
      ['/index.html', new Response('previous page')],
    ]),
  )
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
      match: async (value: string | RequestLike) => {
        for (const store of stores.values()) {
          const found = store.get(key(value))
          if (found) return found.clone()
        }
        return undefined
      },
      delete: async (name: string) => stores.delete(name),
      open: async (name: string) => {
        let store = stores.get(name)
        if (!store) {
          store = new Map()
          stores.set(name, store)
        }
        const cache = store
        return {
          addAll: async (requests: (string | { url: string })[]) => {
            for (const value of requests) {
              const path = key(value)
              const file = Bun.file(`dist/client${path}`)
              if (!(await file.exists())) throw new Error(`Missing precache asset: ${path}`)
              cache.set(path, new Response(await file.arrayBuffer()))
            }
          },
          keys: async () => Array.from(cache.keys()).map((path) => ({ url: `${origin}${path}` })),
          delete: async (value: string | RequestLike) => cache.delete(key(value)),
          match: async (value: string | RequestLike) => {
            const found = cache.get(key(value))?.clone()
            return found && key(value) === '/index.html' ? redirected(found) : found
          },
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
    Request: class {
      url: string
      cache: string
      constructor(path: string, init?: { cache?: string }) {
        this.url = new URL(path, origin).href
        this.cache = init?.cache ?? 'default'
      }
    },
  })
  await lifecycle('install')
  await lifecycle('activate')
})
const gameCache = () =>
  Array.from(stores.entries()).find(
    ([name]) => name.startsWith('slow-voyage-') && name !== 'slow-voyage-previous',
  )?.[1]
async function message(data: unknown) {
  const handler = handlers.get('message')
  if (!handler) throw new Error('Missing message handler')
  let pending: Promise<unknown> | undefined
  let answer: unknown
  handler({
    data,
    ports: [{ postMessage: (value: unknown) => (answer = value) }],
    waitUntil: (promise) => {
      pending = promise
    },
  })
  await pending
  return answer
}
test('installs only the application shell before taking control', () => {
  expect(activated).toBe(true)
  expect(claimed).toBe(true)
  const cache = gameCache()
  expect(cache?.has('/index.html')).toBe(true)
  expect(cache?.has('/manifest.webmanifest')).toBe(true)
  const installed = Array.from(cache?.keys() ?? [])
  expect(installed.some((path) => path.endsWith('.js'))).toBe(true)
  expect(installed.some((path) => path.endsWith('.css'))).toBe(true)
  expect(installed.filter((path) => /\.(glb|avif|webp|jpg|woff)$/.test(path))).toEqual([])
})
test('reloads the application shell while the origin is offline', async () => {
  const response = await request('/', 'navigate')
  expect(response?.status).toBe(200)
  expect(response?.redirected).toBe(false)
  expect(await response?.text()).toContain('slow.voyage')
})
test('serves a cached script without a network connection', async () => {
  const cache = gameCache()
  const path = Array.from(cache?.keys() ?? []).find(
    (path) => path.endsWith('.js') && path !== carried,
  )
  if (!path) throw new Error('No production script was precached')
  const response = await request(path)
  expect(response?.status).toBe(200)
  expect((await response?.text())?.length).toBeGreaterThan(100)
})
test('keeps car bodies out of the install and stores each when first driven', async () => {
  const cache = gameCache()
  const names = built('assets/*.glb')
  const body = names.find((name) => name.startsWith('assets/ferrari-f8-tributo-'))
  if (!body || !cache) throw new Error('No car body was built')
  const path = `/${body}`
  expect(cache.has(path)).toBe(false)
  expect((await request(path))?.status).toBe(0)
  online = true
  expect((await request(path))?.status).toBe(200)
  online = false
  expect(cache.has(path)).toBe(true)
  expect((await request(path))?.status).toBe(200)
})
test('keeps every asset the page already loaded in one request', async () => {
  const cache = gameCache()
  const names = built('assets/*.{glb,avif,webp}')
  const loaded = ['rock-a-', 'touring-', 'broadleaf-a-'].map((prefix) =>
    names.find((name) => name.startsWith(`assets/${prefix}`)),
  )
  if (!cache || loaded.some((name) => !name)) throw new Error('Missing starting assets')
  const paths = loaded.map((name) => `/${name}`)
  for (const path of paths) expect(cache.has(path)).toBe(false)
  expect(await message({ keep: paths })).toBe(false)
  online = true
  expect(await message({ keep: [...paths, '/index.html', 'https://external.example/x.js'] })).toBe(
    true,
  )
  online = false
  for (const path of paths) expect(cache.has(path)).toBe(true)
  expect(cache.has('https://external.example/x.js')).toBe(false)
})
test('a fill on a metered link keeps the scenery and leaves the vehicles for later', async () => {
  const cache = gameCache()
  const names = built('assets/*.{glb,avif,webp}')
  const scenery = names.filter((name) => name.startsWith('assets/fank-'))
  const vehicles = names.filter((name) =>
    ['aston-martin-vantage-', 'classic350-', 'honda-s2000-mask-'].some((prefix) =>
      name.startsWith(`assets/${prefix}`),
    ),
  )
  if (!cache || scenery.length < 1 || vehicles.length < 3) throw new Error('Missing fill assets')
  for (const name of [...scenery, ...vehicles]) cache.delete(`/${name}`)
  online = true
  try {
    expect(await message({ fill: true, vehicles: false })).toBe(true)
  } finally {
    online = false
  }
  for (const name of scenery) expect(cache.has(`/${name}`)).toBe(true)
  for (const name of vehicles) expect(cache.has(`/${name}`)).toBe(false)
})
test('fills the scenery, its light textures and every vehicle later', async () => {
  const cache = gameCache()
  const names = built('assets/*.{glb,avif,webp}')
  const pictured = names.filter((name) =>
    ['fank-', 'broadleaf-b-', 'conifer-', 'sheep-'].some((prefix) =>
      name.startsWith(`assets/${prefix}`),
    ),
  )
  const light = pictured.filter((name) => name.includes('-light-'))
  const halved = pictured.filter((name) => name.includes('-first-'))
  const scenery = pictured.filter((name) => !light.includes(name) && !halved.includes(name))
  const vehicles = names.filter((name) =>
    ['aston-martin-vantage-', 'classic350-', 'honda-s2000-mask-'].some((prefix) =>
      name.startsWith(`assets/${prefix}`),
    ),
  )
  if (!cache || scenery.length < 4 || light.length < 1 || vehicles.length < 3)
    throw new Error('Missing fill assets')
  expect(await message({ fill: true })).toBe(false)
  online = true
  try {
    expect(await message({ fill: true })).toBe(true)
  } finally {
    online = false
  }
  for (const name of [...scenery, ...light, ...vehicles]) expect(cache.has(`/${name}`)).toBe(true)
  expect(laidAside.length).toBeGreaterThan(0)
  for (const name of laidAside) expect(cache.has(`/${name}`)).toBe(false)
  expect(halved.length).toBeGreaterThan(0)
  for (const name of halved) expect(cache.has(`/${name}`)).toBe(false)
})
test('downloads and keeps a car body on request without a page fetch', async () => {
  const cache = gameCache()
  const names = built('assets/*.glb')
  const body = names.find((name) => name.startsWith('assets/honda-s2000-'))
  if (!body || !cache) throw new Error('No car body was built')
  const keep = (path: string) => message({ keep: path })
  const path = `/${body}`
  cache.delete(path)
  expect(await keep(path)).toBe(false)
  expect(cache.has(path)).toBe(false)
  online = true
  expect(await keep(path)).toBe(true)
  online = false
  expect(cache.has(path)).toBe(true)
  expect(await keep(path)).toBe(true)
  expect(await keep('https://external.example/car.glb')).toBe(false)
})
test('keeps the previous game cache for open tabs, drops older ones and preserves unrelated storage', () => {
  expect(stores.has('slow-voyage-oldest')).toBe(false)
  expect(stores.has('slow-voyage-previous')).toBe(true)
  expect(stores.has('unrelated-cache')).toBe(true)
})
test('carries unchanged files over from the previous deploy instead of downloading them again', async () => {
  expect(await gameCache()?.get(carried)?.clone().text()).toBe('carried copy')
  expect(stores.get('slow-voyage-previous')?.has(carried)).toBe(false)
})
test('a tab still running the previous deploy gets its own scripts after the update', async () => {
  const response = await request(oldOnly)
  expect(response?.status).toBe(200)
  expect(await response?.text()).toBe('retired script')
})
test('never serves the previous page in place of the current one', async () => {
  const response = await request('/index.html')
  expect(await response?.text()).not.toBe('previous page')
})
test('a full cache still lets the driver load an uncached car over the network', async () => {
  const [body] = built('assets/ferrari-f2004-*.glb')
  if (!body) throw Error('Missing test vehicle')
  const path = `/${body}`
  gameCache()?.delete(path)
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
