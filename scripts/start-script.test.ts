import { expect, test } from 'bun:test'
import { type StartManifest, startScript } from './start-script'

const manifest: StartManifest = {
  list: [
    ['ground.js', 100000],
    ['index.js', 200000],
    ['routes.js', 300000],
    ['car.glb', 50000],
    ['boulder.glb', 60000],
    ['grass.webp', 30000],
    ['rock.webp', 30000],
    ['bark.webp', 30000],
    ['leaf.webp', 30000],
    ['ultra.js', 40000],
    ['light.webp', 8000],
    ['first.avif', 9000],
  ],
  scenes: [[8, 2, -1, -1, 5, 0, 10, 11, 6, 0, -1, -1, 7, 0, -1, -1, 4, 3, -1, -1, 3, 5, -1, -1]],
  files: { 'alpine/summer': 0 },
  shell: [0, 1, 2],
  ultra: 9,
  scout: '/assets/scout.js',
  needs: [0],
  cores: 4,
  lands: ['alpine'],
  land: 'alpine',
  seasons: ['summer'],
  season: 'summer',
  car: 'coupe',
  lanes: 4,
  tail: 120000,
}

interface Link {
  rel: string
  href: string
  as?: string
  crossOrigin?: string
  fetchPriority: string
  onload: () => void
}

function visit({ link = '4g', streams = true, known = false, hash = '' } = {}) {
  const asked: Link[] = []
  const workers: string[] = []
  const feeds = new Map<string, (bytes: number, done?: boolean) => void>()
  let arrive: (paths: string[]) => void = () => {}
  const page = {
    localStorage: { getItem: () => null },
    location: { hash },
    navigator: {
      connection: { effectiveType: link },
      hardwareConcurrency: 8,
      deviceMemory: 8,
      ...(streams ? { userAgentData: { mobile: false } } : {}),
      ...(known ? { serviceWorker: { controller: {} } } : {}),
    },
    matchMedia: () => ({ matches: false }),
    document: {
      createElement: () => ({}),
      head: { appendChild: (made: Link) => asked.push(made) },
      documentElement: { style: { setProperty: () => {} } },
    },
    requestAnimationFrame: () => 1,
    fetch: async (path: string) => {
      const parts: { done: boolean; value: Uint8Array }[] = []
      let wake = () => {}
      feeds.set(path, (bytes, done = false) => {
        parts.push({ done, value: new Uint8Array(bytes) })
        wake()
      })
      const read = async () => {
        while (!parts.length)
          await new Promise<void>((resolve) => {
            wake = resolve
          })
        return parts.shift()
      }
      return { body: { getReader: () => ({ read }) } }
    },
    Worker: class {
      constructor(address: string) {
        workers.push(address)
      }
    },
    PerformanceObserver: class {
      constructor(seen: (list: object) => void) {
        arrive = (paths) =>
          seen({ getEntries: () => paths.map((path) => ({ name: `https://page.test${path}` })) })
      }
      observe() {}
      disconnect() {}
    },
  }
  const window = page
  new Function('window', ...Object.keys(page), startScript(manifest))(
    window,
    ...Object.values(page),
  )
  return {
    asked,
    workers,
    land: (...names: string[]) => arrive(names.map((name) => `/assets/${name}`)),
    async stream(name: string, bytes: number) {
      feeds.get(`/assets/${name}`)?.(bytes)
      await Bun.sleep(0)
    },
  }
}

const names = (links: Link[]) => links.map(({ href }) => href.replace('/assets/', ''))

test('a fast link asks for the whole scene at once while the last code still arrives', async () => {
  const page = visit()
  page.land('ground.js', 'index.js')
  await page.stream('routes.js', 170000)
  expect(page.asked).toEqual([])
  await page.stream('routes.js', 20000)
  expect(names(page.asked)).toEqual([
    'ultra.js',
    'car.glb',
    'boulder.glb',
    'leaf.webp',
    'first.avif',
    'rock.webp',
    'bark.webp',
  ])
})

test('models and code go before pictures on a fast link', () => {
  const page = visit()
  page.land('ground.js', 'index.js', 'routes.js')
  const rushed = page.asked.filter(({ fetchPriority }) => fetchPriority === 'high')
  expect(names(rushed)).toEqual(['ultra.js', 'car.glb', 'boulder.glb'])
})

test('every scene file is asked for the way the game loads it, so the early copy can be used', () => {
  const page = visit()
  page.land('ground.js', 'index.js', 'routes.js')
  const scene = page.asked.filter(({ rel }) => rel === 'preload')
  expect(scene).toHaveLength(6)
  for (const link of scene) expect(link.crossOrigin).toBe('anonymous')
})

test('a slow link waits for the code, keeps four lanes and takes the light pictures', () => {
  const page = visit({ link: '3g' })
  page.land('ground.js')
  expect(page.asked).toEqual([])
  page.land('index.js')
  expect(page.asked).toHaveLength(4)
  page.asked[0]?.onload()
  expect(page.asked).toHaveLength(5)
  for (const link of page.asked) link.onload()
  expect(names(page.asked)).toContain('light.webp')
  expect(names(page.asked)).not.toContain('grass.webp')
  expect(names(page.asked)).not.toContain('first.avif')
})

test('a first visit takes the half-size pictures, a known visitor the full ones it holds', () => {
  const scene = (known: boolean) => {
    const page = visit({ known })
    page.land('ground.js', 'index.js', 'routes.js')
    return names(page.asked)
  }
  expect(scene(false)).toContain('first.avif')
  expect(scene(false)).not.toContain('grass.webp')
  expect(scene(true)).toContain('grass.webp')
  expect(scene(true)).not.toContain('first.avif')
})

test('a guest with an invite asks for no files of a land before the room has named it', () => {
  const page = visit({ hash: '#room-abcdef' })
  page.land('ground.js', 'index.js', 'routes.js')
  expect(names(page.asked)).toEqual(['ultra.js', 'car.glb', 'first.avif', 'rock.webp', 'bark.webp'])
})

test('a browser that cannot follow streams opens the scene when one code file is left', () => {
  const page = visit({ streams: false })
  page.land('ground.js')
  expect(page.asked).toEqual([])
  page.land('index.js')
  expect(page.asked.length).toBeGreaterThan(4)
})

test('the ground worker starts as soon as the code it runs has arrived', () => {
  const page = visit()
  expect(page.workers).toEqual([])
  page.land('ground.js')
  expect(page.workers).toEqual(['/assets/scout.js'])
})
