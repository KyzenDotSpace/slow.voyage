import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { airChunk, CinematicPipeline } from './cinema'
import { landscapeIds } from './landscapes'
import { DeckCourse, deckAmount, deckLook, deckRoad, deckShown, deckStations } from './valley-deck'
import { defaults, type Landscape, type Settings, World } from './world'

const open = ['alpine', 'highlands', 'fjord'] as const
const decked = [...open, 'jungle'] as const
const daylights = ['dawn', 'day', 'sunset', 'dusk', 'night'] as const

const profile = (landscape: Landscape, patch: Partial<Settings> = {}, clock = 0) =>
  atmosphereProfile({ ...defaults, landscape, season: 'summer', ...patch }, clock)

const body = (name: string) => {
  const opening = airChunk.indexOf(`float ${name}(`)
  const start = airChunk.indexOf('{', opening) + 1
  return airChunk
    .slice(start, airChunk.indexOf('\n}', start))
    .replaceAll('float ', 'let ')
    .replaceAll('int(', 'Math.floor(')
    .replaceAll('int ', 'let ')
    .replaceAll('from / 4', 'Math.floor(from / 4)')
    .replaceAll('to / 4', 'Math.floor(to / 4)')
}

const helpers = `const { abs, exp, max, min } = Math
  const mix = (from, to, share) => from * (1 - share) + to * share
  const fract = (value) => value - Math.floor(value)
  const clamp = (value, least, most) => min(most, max(least, value))
  const smoothstep = (from, to, value) => {
    const amount = clamp((value - from) / (to - from), 0, 1)
    return amount * amount * (3 - 2 * amount)
  }`

const placeAt = new Function('along', 'valleyDeck', `${helpers}\n${body('deckPlace')}`) as (
  along: number,
  deck: object,
) => number

const stationAt = new Function('stations', 'place', `${helpers}\n${body('deckAt')}`) as (
  stations: number[][],
  place: number,
) => number

const wispAt = new Function(
  'rise',
  'reach',
  'aside',
  'billow',
  'valleyDeck',
  `${helpers}\n${body('deckWisp')}`,
) as (rise: number, reach: number, aside: number, billow: number, deck: object) => number

const coverAt = new Function(
  'eyeRise',
  'worldRise',
  'level',
  'reach',
  'billow',
  'valleyDeck',
  `${helpers}\n${body('deckCover')}`,
) as (
  eye: number,
  world: number,
  level: number,
  reach: number,
  billow: number,
  deck: object,
) => number

function layer(world: World, s: number, shown: ReturnType<typeof profile>) {
  const course = new DeckCourse()
  const flat: number[] = []
  const line: number[] = []
  course.lay(world, s, shown.deckTop, shown.deckFloor, flat, line)
  const columns = (values: number[]) => [0, 4, 8, 12].map((from) => values.slice(from, from + 4))
  const levels = columns(flat)
  const middles = columns(line)
  const strength = shown.deck * deckShown(world.road(s).y, shown.deckTop)
  const deck = { x: course.first, y: strength, z: shown.deckSwell, w: 0 }
  const levelAt = (at: number, eye = 1000) =>
    Math.min(stationAt(levels, placeAt(-at, deck)), eye - 2)
  const aside = (x: number, at: number) => Math.abs(x - stationAt(middles, placeAt(-at, deck)))
  return {
    course,
    strength,
    level: levelAt,
    aside,
    wisp: (x: number, ground: number, at: number, reach: number, billow = 1) =>
      wispAt(ground - levelAt(at), reach, aside(x, at), billow, deck),
    cover: (eye: number, ground: number, at: number, reach: number, billow = 1) => {
      const level = levelAt(at, eye)
      return ground >= level ? 0 : coverAt(eye, ground, level, reach, billow, deck)
    },
  }
}

const highRoad = (world: World, top: number) => {
  for (let s = 600; ; s += 20) if (world.road(s).y > top + deckRoad.rise[1]) return s
}

test('the band is pinned for each landscape, time and weather', () => {
  const amounts = (landscape: Landscape) => [
    ...daylights.map((daylight) => profile(landscape, { daylight, weather: 'clear' }).deck),
    ...(['overcast', 'rain', 'storm', 'fog'] as const).map(
      (weather) => profile(landscape, { daylight: 'day', weather }).deck,
    ),
  ]
  for (const landscape of open)
    expect(amounts(landscape)).toEqual([1, 0, 0.8, 0.6, 0, 0, 0.9, 0.5, 0])
  expect(amounts('jungle')).toEqual([0, 0, 0, 0, 0, 0, 0.9, 0.5, 0])
  for (const landscape of ['forest', 'canyon', 'desert'] as const)
    expect(amounts(landscape)).toEqual(Array(9).fill(0))
  const band = (landscape: Landscape, daylight: Settings['daylight']) => {
    const { deckTop, deckFloor, deckSwell } = profile(landscape, { daylight, weather: 'clear' })
    return [deckTop, deckFloor, deckSwell].map((value) => Math.round(value * 10) / 10)
  }
  expect(decked.map((landscape) => band(landscape, 'dawn'))).toEqual([
    [84, 70, 10],
    [13, 6, 5],
    [10, 3, 4],
    [20, 8, 6],
  ])
  expect(decked.map((landscape) => band(landscape, 'sunset')[0])).toEqual([73.9, 11.4, 8.8, 17.6])
})

test('clear noon has no band in any landscape and season once the road is dry', () => {
  for (const landscape of landscapeIds)
    for (const season of ['summer', 'autumn', 'winter'] as const) {
      const noon = profile(landscape, { daylight: 'day', weather: 'clear', season })
      expect(noon.deck).toBe(0)
      expect(deckAmount(noon.deck, noon.deckRain, 0)).toBe(0)
    }
  expect(airChunk).toContain('if (valleyDeck.y <= 0.0 || reach <= 25.0) return color;')
})

test('jungle and forest keep clear days as they are, and after rain the jungle band dries off with the road', () => {
  for (const daylight of [...daylights, 'cycle'] as const)
    for (const landscape of ['forest', 'jungle'] as const)
      for (const clock of daylight === 'cycle' ? [0, 90, 300, 400, 500, 700] : [0])
        expect(profile(landscape, { daylight, weather: 'clear' }, clock).deck).toBe(0)
  expect(profile('forest', { daylight: 'day', weather: 'clear' }).deckRain).toBe(0)
  const { deck, deckRain } = profile('jungle', { daylight: 'day', weather: 'clear' })
  expect(deckAmount(deck, deckRain, 1)).toBe(0.9)
  expect(deckAmount(deck, deckRain, 0.5)).toBeCloseTo(0.45, 9)
  expect(deckAmount(deck, deckRain, 0)).toBe(0)
})

test('the band never reaches the road, near or far, on any drive', () => {
  for (const landscape of decked)
    for (const seed of [7, 42]) {
      const world = new World({ ...defaults, landscape, seed })
      const shown = profile(landscape, { daylight: 'dawn', weather: 'rain' })
      for (let s = 400; s <= 6400; s += 750) {
        const { level } = layer(world, s, shown)
        for (let at = s - 200; at <= s + 2600; at += 9)
          expect(level(at)).toBeLessThan(world.road(at).y - deckRoad.clear + 0.6)
      }
    }
})

test('the band is zero at the camera, around the car and on everything above it', () => {
  const world = new World({ ...defaults, landscape: 'alpine', seed: 12 })
  const shown = profile('alpine', { daylight: 'dawn' })
  const here = highRoad(world, shown.deckTop)
  const { cover, strength } = layer(world, here, shown)
  expect(strength).toBe(1)
  const eye = world.road(here).y + 3
  for (const reach of [0, 1, 10, 30, deckLook.near])
    expect(cover(eye, eye - reach, here, reach)).toBe(0)
  for (const reach of [100, 400, 900])
    expect(cover(eye, world.road(here + reach).y, here + reach, reach)).toBe(0)
  expect(cover(eye, 40, here + 400, 400)).toBeGreaterThan(0.6)
})

test('a road down by the band sees none of it and a high road sees all of it', () => {
  for (const landscape of decked) {
    const { deckTop } = profile(landscape, { daylight: 'dawn' })
    const world = new World({ ...defaults, landscape })
    const roads = Array.from({ length: 200 }, (_, index) => world.road(300 + index * 60).y)
    expect(deckShown(Math.min(...roads), deckTop)).toBeLessThan(0.05)
    expect(deckShown(Math.max(...roads), deckTop)).toBe(1)
  }
})

test('wisps climb far slopes beside the valley but never the road, its edges or the car', () => {
  for (const landscape of decked)
    for (const seed of [7, 42]) {
      const world = new World({ ...defaults, landscape, seed })
      const shown = profile(landscape, { daylight: 'dawn', weather: 'rain' })
      for (let s = 400; s <= 6400; s += 750) {
        const { wisp } = layer(world, s, shown)
        for (let at = s - 200; at <= s + 2300; at += 9) {
          const road = world.road(at)
          for (const across of [-8, 0, 8])
            expect(wisp(road.x + across, road.y, at, Math.abs(at - s) + 200)).toBe(0)
        }
      }
    }
  const world = new World({ ...defaults, landscape: 'alpine', seed: 12 })
  const dawn = profile('alpine', { daylight: 'dawn' })
  const here = highRoad(world, dawn.deckTop)
  const ahead = here + 400
  const { wisp, level } = layer(world, here, dawn)
  const x = world.road(ahead).x + 700
  const slope = (rise: number) => wisp(x, level(ahead) + rise, ahead, 800)
  expect(slope(0)).toBeCloseTo(deckLook.wisp, 2)
  expect(slope(40)).toBeLessThan(slope(10))
  expect(slope(deckLook.wispTop)).toBeLessThan(0.01)
  expect(wisp(x, level(ahead), ahead, deckLook.wispFrom[0])).toBe(0)
})

test('the cover grows without a step across the edge and out from the camera', () => {
  const world = new World({ ...defaults, landscape: 'alpine', seed: 12 })
  const shown = profile('alpine', { daylight: 'dawn' })
  const here = highRoad(world, shown.deckTop)
  const { cover } = layer(world, here, shown)
  const eye = world.road(here).y + 3
  const steps = (values: number[]) =>
    Math.max(...values.map((value, index) => Math.abs(value - (values[index - 1] ?? value))))
  for (const reach of [200, 600, 1500])
    expect(
      steps(
        Array.from({ length: 800 }, (_, index) =>
          cover(eye, shown.deckTop + 3 - index * 0.1, here + 400, reach),
        ),
      ),
    ).toBeLessThan(0.08)
  expect(
    steps(Array.from({ length: 1500 }, (_, index) => cover(eye, 50, here, 40 + index))),
  ).toBeLessThan(0.02)
})

test('the band eases while driving, with no jump as road is added ahead or dropped behind', () => {
  for (const landscape of ['alpine', 'highlands'] as const) {
    const world = new World({ ...defaults, landscape, seed: 31 })
    const shown = profile(landscape, { daylight: 'dawn' })
    let last = layer(world, 1200, shown)
    for (let s = 1201; s <= 1700; s++) {
      const next = layer(world, s, shown)
      expect(Math.abs(next.strength - last.strength)).toBeLessThan(0.05)
      for (const at of [1000, 1350, 1700, 2100, 2350, 2600])
        expect(Math.abs(next.level(at) - last.level(at))).toBeLessThan(at < s ? 0.35 : 0.001)
      last = next
    }
  }
})

test('the day cycle brings the band in and out without a jump', () => {
  let last = profile('alpine', { daylight: 'cycle', weather: 'clear' }, 0)
  let most = last.deck
  for (let clock = 1; clock <= 720; clock++) {
    const next = profile('alpine', { daylight: 'cycle', weather: 'clear' }, clock)
    expect(Math.abs(next.deck - last.deck)).toBeLessThan(0.05)
    expect(Math.abs(next.deckTop - last.deckTop)).toBeLessThan(1)
    most = Math.max(most, next.deck)
    last = next
  }
  expect(most).toBe(1)
})

test('laying the band reads the road only when a new stretch comes into range', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  let reads = 0
  const road = world.road.bind(world)
  world.road = (s, into) => {
    reads++
    return road(s, into)
  }
  const course = new DeckCourse()
  const flat: number[] = []
  const line: number[] = []
  course.lay(world, 1000, 22, 5, flat, line)
  expect(flat).toHaveLength(deckStations)
  reads = 0
  for (let s = 1000; s < 1200; s++) course.lay(world, s, 22, 5, flat, line)
  expect(reads).toBe(0)
  course.lay(world, 1200, 22, 5, flat, line)
  expect(reads).toBe(deckRoad.samples * 2 + 2)
})

test('the band is only uniforms, on both pipelines, and asks for no new program', async () => {
  const gl = {
    info: { autoReset: true },
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(640, 360),
    setRenderTarget: () => {},
    getRenderTarget: () => null,
    render: () => {},
  } as unknown as THREE.WebGLRenderer
  const cinema = new CinematicPipeline(gl)
  const { develop } = cinema as unknown as { develop: THREE.ShaderMaterial }
  const program = () => JSON.stringify([develop.version, develop.defines, develop.fragmentShader])
  const before = program()
  cinema.air.deck.set(3, 1, 12, 0.5)
  cinema.air.course.elements[5] = 91
  cinema.air.line.elements[6] = 412
  cinema.render(new THREE.Scene(), new THREE.PerspectiveCamera())
  expect(develop.uniforms.valleyDeck?.value.toArray()).toEqual([3, 1, 12, 0.5])
  expect(develop.uniforms.valleyCourse?.value.elements[5]).toBe(91)
  expect(develop.uniforms.valleyLine?.value.elements[6]).toBe(412)
  expect(program()).toBe(before)
  cinema.dispose()
  const ultra = await Bun.file(new URL('./ultra.ts', import.meta.url)).text()
  expect(ultra).toContain('lens.valleyDeck.value.copy(this.air.deck)')
  expect(ultra).toContain('airLight(color, view.xyz / view.w, solid, inputColor.a, 1.0)')
  expect(develop.fragmentShader).toContain('solid * haze, scene.a, haze)')
  expect(ultra).toContain('lens.valleyCourse.value.copy(this.air.course)')
  expect(ultra).toContain('lens.valleyLine.value.copy(this.air.line)')
})
