import type { Page } from 'playwright-core'
import { openPage, settings } from './browser'
import { servePages } from './work/before/scripts/pages-serve'

export const sides = ['before', 'after'] as const
export type Side = (typeof sides)[number]
export const out = `${import.meta.dir}/out`
export const frameStep = 16

export interface Place {
  land: string
  at: number
  offset: number
  season?: string
  daylight?: string
  weather?: string
}

export interface View {
  back: number
  side: number
  height: number
  turn: number
  pitch: number
  fov: number
}

function install({ stored, fixed }: { stored: object; fixed: boolean }) {
  localStorage.setItem('slow-voyage-settings', JSON.stringify(stored))
  localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  const shared = window as any
  let state = 20260601
  if (fixed)
    Math.random = () => {
      state = (state + 0x6d2b79f5) | 0
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }
  const proto = WebGL2RenderingContext.prototype as any
  const hidden = () => {
    const { voyage, paint } = shared
    if (paint === 'nothing') return true
    if (paint === 'all' || !voyage?.renderer) return false
    const target = voyage.renderer.getRenderTarget()
    return !target || target.width === voyage.canvas.width
  }
  for (const draw of [
    'drawArrays',
    'drawElements',
    'drawRangeElements',
    'drawArraysInstanced',
    'drawElementsInstanced',
  ]) {
    const original = proto[draw]
    proto[draw] = function (...all: unknown[]) {
      if (!hidden()) original.apply(this, all)
    }
  }
  const { getExtension } = proto
  proto.getExtension = function (name: string) {
    return name === 'WEBGL_multi_draw' ? null : getExtension.call(this, name)
  }
}

function prepare() {
  const shared = window as any
  const { voyage } = shared
  voyage.lowerQuality = () => true
  voyage.easeQuality = () => {}
  voyage.judgeUltra = () => {}
  voyage.quality.step = () => null
  voyage.crash.sense = () => {}
  voyage.frontier.trail = Number.POSITIVE_INFINITY
  const car = voyage.physics
  const { world } = voyage
  shared.pin = null
  shared.openWay = () => {
    car.trunks = () => []
    car.fences = () => {}
  }
  const hold = (dt = 0) => {
    if (!shared.pin) return
    const road = world.road(car.s)
    const offset = shared.pin.offsetAt ? shared.pin.offsetAt(car.s) : shared.pin.offset
    const slope = shared.pin.offsetAt
      ? shared.pin.offsetAt(car.s + 0.5) - shared.pin.offsetAt(car.s - 0.5)
      : 0
    car.x = road.x + Math.cos(road.yaw) * offset
    car.yaw = road.yaw - Math.atan(slope)
    if (shared.pin.speed) {
      shared.due = Math.max(car.s, (shared.due ?? car.s) + shared.pin.speed * dt)
      if (car.s < shared.due - 0.5) {
        car.s = shared.due
        car.y = world.surface(car.x, car.s).height
        shared.nudged = (shared.nudged ?? 0) + 1
      }
    }
    car.speed = shared.pin.speed
    car.lateralSpeed = 0
    car.yawRate = 0
    voyage.idle = 0
  }
  const update = car.update.bind(car)
  car.update = (...all: unknown[]) => {
    const result = update(...all)
    hold(Number(all[0]) || 0)
    return result
  }
  const marks = { earth: 0, tarmac: 0, earthOnRoad: 0, heights: [] as number[], worst: [] as any[] }
  shared.marks = marks
  const { skids } = voyage
  const trace = skids.trace.bind(skids)
  skids.trace = (wheel: number, ...rest: any[]) => {
    const surface = rest[5]
    const written = trace(wheel, ...rest)
    if (!written) return written
    if (surface === 'asphalt') {
      marks.tarmac++
      return written
    }
    marks.earth++
    const quads = skids.position.count / 4
    const quad = (skids.cursor + quads - 1) % quads
    const origin = voyage.scene.position.z
    for (let corner = 0; corner < 4; corner++) {
      const at = quad * 4 + corner
      const x = skids.position.getX(at)
      const s = origin - skids.position.getZ(at)
      const ground = world.surface(x, s)
      const height = skids.position.getY(at) - ground.height
      if (corner === 2 && world.surface(rest[1], origin - rest[3]).onRoad) marks.earthOnRoad++
      if (ground.onRoad) continue
      marks.heights.push(height)
      if (Math.abs(height) > 0.1 && marks.worst.length < 40)
        marks.worst.push({
          surface,
          x: +x.toFixed(2),
          s: +s.toFixed(2),
          height: +height.toFixed(3),
        })
    }
    return written
  }
  shared.start = (s: number, pin: any) => {
    shared.pin = null
    shared.due = s
    voyage.travelTo(s)
    skids.clear()
    Object.assign(marks, { earth: 0, tarmac: 0, earthOnRoad: 0, heights: [], worst: [] })
    shared.pin = pin
    hold()
    car.y = world.surface(car.x, car.s).height
    car.suspension.reset(car)
  }
  shared.pending = () => {
    const { terrain, incoming, compiling } = voyage
    return (
      terrain.builds.size +
      terrain.open.field.pending +
      terrain.scenery.field.pending +
      (terrain.rebuilding ? 1 : 0) +
      (incoming ? 1 : 0) +
      (compiling ? 1 : 0)
    )
  }
  shared.wayBlocks = (from: number, offset: number, length: number) => {
    const blocks = { road: 0, water: 0, steep: 0, trunk: 0 }
    for (let s = from - 4; s < from + length + 4; s += 1) {
      const road = world.road(s)
      const x = road.x + Math.cos(road.yaw) * offset
      const along = s + Math.sin(road.yaw) * offset
      const ground = world.surface(x, along)
      if (ground.onRoad) blocks.road++
      else if (ground.height < 1.4) blocks.water++
      else if (Math.hypot(ground.slopeX, ground.slopeS) > 0.45) blocks.steep++
      else if (
        car
          .trunks(along, x)
          .some(
            (trunk: any) => Math.hypot(trunk.x - x, trunk.s - along) < 1.6 + (trunk.radius ?? 0),
          )
      )
        blocks.trunk++
    }
    return blocks
  }
  const { view } = voyage
  const follow = view.update.bind(view)
  shared.view = null
  view.update = (subject: any, ground: any, mode: string, elapsed: number) => {
    follow(subject, ground, mode, elapsed)
    const want = shared.view
    if (!want) return
    const s = subject.s - want.back
    const here = world.road(subject.s)
    const road = world.road(s)
    const offset = (subject.x - here.x) / Math.cos(here.yaw) + want.side
    const x = road.x + Math.cos(road.yaw) * offset
    const along = s + Math.sin(road.yaw) * offset
    const y = world.surface(x, along).height + want.height
    const heading = road.yaw + want.turn
    const { camera } = view
    camera.position.set(x, y, -along)
    camera.lookAt(
      x - Math.sin(heading) * Math.cos(want.pitch) * 100,
      y + Math.sin(want.pitch) * 100,
      -along - Math.cos(heading) * Math.cos(want.pitch) * 100,
    )
    camera.fov = want.fov
    camera.updateProjectionMatrix()
  }
}

export async function openGame(
  side: Side,
  place: Place,
  { quality = 'high', width = 1280, height = 720, clock = true } = {},
) {
  const root = `${import.meta.dir}/work/${side}/dist/client`
  const server = servePages(root, 0)
  const { browser, page } = await openPage(width, height)
  const { land, season = 'summer', daylight = 'day', weather = 'clear' } = place
  if (clock) {
    const began = Date.UTC(2026, 5, 1)
    await page.clock.install({ time: began })
    await page.clock.pauseAt(began + 1000)
  }
  const stored = { ...settings, quality, landscape: land, season, daylight, weather, seed: 42 }
  await page.addInitScript(install, { stored, fixed: clock })
  await page.goto(`http://127.0.0.1:${server.port}/#${land}-42@${(place.at / 1000).toFixed(1)}`, {
    waitUntil: 'commit',
  })
  const wait = async (ms: number) => {
    if (clock) await page.clock.runFor(ms)
    await Bun.sleep(50)
  }
  while (!(await page.locator('.intro .primary-button:not([disabled])').count())) await wait(100)
  await page.locator('.intro .primary-button').dispatchEvent('click')
  await wait(200)
  await page.addStyleTag({ content: '.drive > :not(canvas) { display: none !important; }' })
  await page.evaluate(prepare)
  const level = () =>
    page.evaluate(() => {
      const { voyage } = window as any
      if (voyage.software) return 'software'
      return voyage.ultra ? 'ultra' : voyage.cinema ? 'high' : 'low'
    })
  for (let tries = 0; tries < 600 && (await level()) !== quality; tries++) await wait(100)
  const found = await level()
  if (found !== quality) throw new Error(`Wrong quality level: ${found}`)
  return {
    page,
    close: async () => {
      await browser.close()
      server.stop(true)
    },
  }
}

export async function run(page: Page, frames: number, pause = 4) {
  for (let frame = 0; frame < frames; frame++) {
    await page.clock.runFor(frameStep)
    await Bun.sleep(pause)
  }
}

export async function settle(page: Page) {
  let calm = 0
  for (let tries = 0; tries < 400 && calm < 3; tries++) {
    await run(page, 5, 16)
    calm = (await page.evaluate(() => (window as any).pending())) ? 0 : calm + 1
  }
  if (calm < 3) console.log('the land did not come to rest')
}

export const paint = (page: Page, what: 'all' | 'nothing' | 'small') =>
  page.evaluate((what) => void Object.assign(window, { paint: what }), what)

export const look = (page: Page, view: View | null) =>
  page.evaluate((view) => void Object.assign(window, { view }), view)

export async function begin(page: Page, place: Place, speed: number) {
  await page.evaluate(([s, offset, speed]) => (window as any).start(s, { offset, speed }), [
    place.at,
    place.offset,
    speed,
  ] as const)
}

export const pace = (page: Page, speed: number) =>
  page.evaluate((speed) => void Object.assign((window as any).pin, { speed }), speed)

export async function freeRoute(page: Page, place: Place, length: number): Promise<Place> {
  let best = { cost: Number.POSITIVE_INFINITY, at: place.at, offset: place.offset, text: '' }
  for (const move of [0, 40, 80, 120, 160, 200, 300, 400, 500, 600, 800, 1000]) {
    const at = place.at + move
    await begin(page, { ...place, at }, 0)
    await settle(page)
    for (const extra of [0, 1, 2, 3, 4, 6])
      for (const turn of [1, -1]) {
        const offset = turn * (place.offset + Math.sign(place.offset) * extra)
        const blocks = await page.evaluate(
          ([at, offset, length]) => (window as any).wayBlocks(at, offset, length),
          [at, offset, length] as const,
        )
        const cost = blocks.road * 1000 + blocks.water * 100 + blocks.steep * 10 + blocks.trunk
        if (cost < best.cost) best = { cost, at, offset, text: JSON.stringify(blocks) }
        if (!cost) return { ...place, at, offset }
      }
  }
  console.log(place.land, 'has no free way, best has blocked metres', best.text)
  return { ...place, at: best.at, offset: best.offset }
}

export async function routes(names: Record<string, Place>, length: number) {
  const known: Record<string, Place> = {}
  for (const [name, place] of Object.entries(names)) {
    const file = Bun.file(`${out}/route-${name}.json`)
    if (await file.exists()) {
      known[name] = await file.json()
      continue
    }
    if (!place.offset) {
      known[name] = place
      continue
    }
    const { page, close } = await openGame('before', place)
    known[name] = await freeRoute(page, place, length)
    await close()
    console.log(name, 'drives from', known[name].at, 'm,', known[name].offset, 'm beside the road')
    await Bun.write(file, JSON.stringify(known[name], null, 2))
  }
  return known
}
