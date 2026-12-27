import * as THREE from 'three'
import { garageAsked, garageResolved } from './garages'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { anchored } from './origin'
import { roadCoordinates, roadPoint } from './road'
import { finished, remember, type Steps } from './steps'
import { random, shoreHeight, type World } from './world'

export const waterfallLayout = {
  slice: 6,
  probes: 3,
  looks: 12,
  crown: 1.02,
  remembered: 64,
  nearest: 30,
  farthest: 95,
  step: 2,
  longest: 90,
  drop: 12,
  steepness: 0.4,
  apart: 260,
  width: 3.6,
  lift: 0.3,
  shelf: 20,
  view: 110,
  cuttingView: 60,
  tallest: 22,
  lowest: 7,
  sheer: 1.6,
  bench: 3,
  sheerTallest: 48,
  standoff: 0.7,
  source: 4,
  runoff: 40,
  poolReach: 1.8,
  sheerPool: 2.6,
  bank: 0.6,
  sunk: 1.5,
  poolRings: 3,
  poolSides: 20,
  calm: 0.6,
  rowHeight: 2.5,
  nightShade: 0.3,
} as const

export interface Waterfall {
  id: number
  s: number
  width: number
  height: number
  span: number
  foot: { x: number; y: number; s: number }
  facing: { x: number; s: number }
  cliff: boolean
  lip: number
  path: { x: number; y: number; s: number; steep: number }[]
}

export const waterfallStretch = 12000

function slopeAt(world: World, x: number, s: number) {
  const reach = 1.5
  return {
    x: (world.height(x + reach, s) - world.height(x - reach, s)) / (reach * 2),
    s: (world.height(x, s + reach) - world.height(x, s - reach)) / (reach * 2),
  }
}

function* traceSteps(
  world: World,
  stretch: number,
  x: number,
  s: number,
): Steps<Waterfall['path']> {
  const { step, longest, probes } = waterfallLayout
  let headX = x
  let headS = s
  for (let climb = 0; climb < 24; climb++) {
    if (climb && climb % probes === 0) yield
    yield* groundedSteps(world, stretch, headS)
    const slope = slopeAt(world, headX, headS)
    const grade = Math.hypot(slope.x, slope.s)
    if (grade < 0.3) break
    headX += (slope.x / grade) * 3
    headS += (slope.s / grade) * 3
  }
  const path: Waterfall['path'] = []
  let gentle = 0
  for (let index = 0; index < longest / step; index++) {
    if (index % probes === 0) yield
    yield* groundedSteps(world, stretch, headS)
    const y = world.height(headX, headS)
    const slope = slopeAt(world, headX, headS)
    const grade = Math.hypot(slope.x, slope.s)
    const offset = Math.abs(roadCoordinates(world, headX, headS).distance)
    if (y < shoreHeight + 0.2 || offset < world.roadway.halfWidth + 10) break
    path.push({ x: headX, y, s: headS, steep: grade })
    gentle = grade < 0.16 ? gentle + 1 : 0
    if (gentle > 3 || grade < 0.02) break
    const run = step / Math.sqrt(1 + grade * grade)
    headX -= (slope.x / grade) * run
    headS -= (slope.s / grade) * run
  }
  return path
}

export function setback(
  world: World,
  x: number,
  s: number,
  facing: Waterfall['facing'],
  y: number,
) {
  for (let back = 0; back <= waterfallLayout.shelf; back += 0.5)
    if (world.height(x - facing.x * back, s - facing.s * back) >= y) return back
  return waterfallLayout.shelf
}

export function cliffTop(
  world: World,
  foot: { x: number; y: number; s: number },
  facing: Waterfall['facing'],
) {
  return finished(cliffTopSteps(world, foot, facing))
}

function* cliffTopSteps(
  world: World,
  foot: { x: number; y: number; s: number },
  facing: Waterfall['facing'],
): Steps<{ rise: number; back: number }> {
  const { sheer, bench, shelf } = waterfallLayout
  const heights = [0]
  let top = { rise: 0, back: 0 }
  for (let back = 1; back <= shelf * 2; back++) {
    if (back % waterfallLayout.looks === 0) yield
    const rise = world.height(foot.x - facing.x * back, foot.s - facing.s * back) - foot.y
    heights.push(rise)
    const span = Math.min(back, bench)
    if (rise - (heights[back - span] ?? 0) >= span * sheer) top = { rise, back }
    else if (back - top.back > bench) break
  }
  return top
}

export function poolReach(fall: Pick<Waterfall, 'width' | 'cliff'>, sheer: boolean) {
  return (
    fall.width *
    (fall.cliff ? (sheer ? waterfallLayout.sheerPool : waterfallLayout.poolReach) : 1.9)
  )
}

export function plungeCentre(
  fall: Pick<Waterfall, 'foot' | 'facing' | 'width'>,
  reach = fall.width * waterfallLayout.poolReach,
  sheer = false,
) {
  const ahead = waterfallLayout.standoff + reach * (sheer ? 1 : 0.75)
  return { x: fall.foot.x + fall.facing.x * ahead, s: fall.foot.s + fall.facing.s * ahead }
}

function* runoffSteps(
  world: World,
  fall: Pick<Waterfall, 'foot' | 'facing' | 'width'>,
  pool: number,
  sheer: boolean,
): Steps<Waterfall['path']> {
  const { step, runoff: reach, probes } = waterfallLayout
  const start = plungeCentre(fall, pool, sheer)
  let headX = start.x
  let headS = start.s
  let headY = world.height(headX, headS)
  let alongX = fall.facing.x
  let alongS = fall.facing.s
  const path: Waterfall['path'] = []
  for (let index = 0; index <= reach / step; index++) {
    if (index && index % probes === 0) yield
    if (headY < shoreHeight + 0.2) break
    if (Math.abs(roadCoordinates(world, headX, headS).distance) < world.roadway.halfWidth + 10)
      break
    const slope = slopeAt(world, headX, headS)
    const grade = Math.hypot(slope.x, slope.s)
    path.push({ x: headX, y: headY, s: headS, steep: grade })
    if (grade > 0.02) {
      alongX = alongX * 0.5 - (slope.x / grade) * 0.5
      alongS = alongS * 0.5 - (slope.s / grade) * 0.5
      const norm = Math.hypot(alongX, alongS) || 1
      alongX /= norm
      alongS /= norm
    }
    const nextX = headX + alongX * step
    const nextS = headS + alongS * step
    const nextY = world.height(nextX, nextS)
    if (nextY > headY + 0.05) break
    headX = nextX
    headS = nextS
    headY = nextY
  }
  return path
}

export function waterfallsNear(world: World, s: number, reach = 400): Waterfall[] {
  const first = Math.floor((s - reach) / waterfallStretch)
  const last = Math.floor((s + reach) / waterfallStretch)
  if (first === last) return stretchWaterfalls(world, first)
  return [...stretchWaterfalls(world, first), ...stretchWaterfalls(world, last)]
}

interface Search<T> {
  steps: Generator<undefined, T, undefined>
  partial: T
}

interface Remembered {
  key: string
  stretches: Map<number, Waterfall[]>
  searches: Map<number, Search<Waterfall[]>>
  active: Set<number>
  asking: Map<number, number>
}

let cached: Remembered | null = null

function remembered(world: World) {
  const key = world.course
  if (cached?.key !== key)
    cached = {
      key,
      stretches: new Map(),
      searches: new Map(),
      active: new Set(),
      asking: new Map(),
    }
  return cached
}

function advanceWaterfalls(world: World, stretch: number, deadline: number) {
  const memory = remembered(world)
  const known = memory.stretches.get(stretch)
  if (known) return known
  let search = memory.searches.get(stretch)
  if (search && memory.active.has(stretch)) return search.partial
  if (!search) {
    const partial: Waterfall[] = []
    search = { steps: searchWaterfalls(world, stretch, partial), partial }
    memory.searches.set(stretch, search)
  }
  memory.active.add(stretch)
  try {
    for (;;) {
      if (search.steps.next().done) break
      if (performance.now() >= deadline) return null
    }
  } finally {
    memory.active.delete(stretch)
  }
  memory.searches.delete(stretch)
  return remember(memory.stretches, stretch, search.partial, waterfallLayout.remembered)
}

export function stretchWaterfalls(world: World, stretch: number): Waterfall[] {
  const memory = remembered(world)
  const known = memory.stretches.get(stretch)
  if (known) return known
  return advanceWaterfalls(world, stretch, Number.POSITIVE_INFINITY) ?? []
}

export function asWaterfallsAsked<T>(world: World, garage: number, search: () => T) {
  const { active, asking } = remembered(world)
  const asker = asking.get(garage)
  if (asker === undefined || active.has(asker)) return search()
  active.add(asker)
  try {
    return search()
  } finally {
    active.delete(asker)
  }
}

function* groundedSteps(world: World, stretch: number, s: number): Steps<void> {
  const garage = garageAsked(s)
  if (garage === null || garageResolved(world, garage, 0)) return
  const { asking } = remembered(world)
  if (!asking.has(garage)) asking.set(garage, stretch)
  while (!garageResolved(world, garage, 0)) yield
  if (asking.get(garage) === stretch) asking.delete(garage)
}

export function* readyWaterfalls(world: World, s: number, reach = 400) {
  const first = Math.floor((s - reach) / waterfallStretch)
  const last = Math.floor((s + reach) / waterfallStretch)
  for (let stretch = first; stretch <= last; stretch++)
    while (!advanceWaterfalls(world, stretch, 0)) yield
}

export function prepareWaterfalls(world: World, from: number, to: number, deadline: number) {
  const first = Math.floor(from / waterfallStretch)
  const last = Math.floor(to / waterfallStretch)
  for (let stretch = first; stretch <= last; stretch++)
    if (!advanceWaterfalls(world, stretch, deadline)) return false
  return true
}

function* searchWaterfalls(
  world: World,
  stretch: number,
  list: Waterfall[],
): Generator<undefined, Waterfall[], undefined> {
  const { landscape, seed } = world.settings
  const { falls: wanted, sheer } = landscapeProfiles[landscape]
  const rng = random(
    seed * 4253 + landscapeIds.indexOf(landscape) * 977 + 29 + Math.imul(stretch, 7919),
  )
  const { nearest, farthest, drop, steepness, apart, width, shelf, tallest, lowest } =
    waterfallLayout
  for (let attempt = 0; attempt < wanted * 60 && list.length < wanted; attempt++) {
    if (attempt) yield
    const s = stretch * waterfallStretch + apart / 2 + rng() * (waterfallStretch - apart)
    const side = rng() > 0.5 ? 1 : -1
    const reach = nearest + rng() * (farthest - nearest)
    const size = width * (0.8 + rng() * 0.7)
    const span = 19 + rng() * 10
    if (list.some((fall) => Math.abs(fall.s - s) < apart)) continue
    const start = roadPoint(world.road(s), s, side * reach)
    const path = yield* traceSteps(world, stretch, start.x, start.s)
    const first = path[0]
    const last = path[path.length - 1]
    if (!first || !last || path.length < 12) continue
    const fallen = first.y - last.y
    const run = (path.length - 1) * waterfallLayout.step
    if (fallen < drop || fallen / run < steepness) continue
    let lip = 4
    for (let index = 4; index < path.length - 5; index++)
      if ((path[index]?.steep ?? 0) > (path[lip]?.steep ?? 0)) lip = index
    const foot = path[Math.min(path.length - 1, lip + 3)]
    const above = path[Math.max(0, lip - 2)]
    if (!foot || !above) continue
    const alongX = foot.x - above.x
    const alongS = foot.s - above.s
    const length = Math.hypot(alongX, alongS)
    if (length < 1) continue
    const facing = { x: alongX / length, s: alongS / length }
    const height = world.height(foot.x - facing.x * shelf, foot.s - facing.s * shelf) - foot.y
    if (height < lowest) continue
    const seen = roadCoordinates(world, foot.x, foot.s)
    const source = roadCoordinates(world, first.x, first.s)
    if (Math.abs(seen.distance) > Math.abs(source.distance) - 6) continue
    const toward =
      -Math.sign(seen.distance) *
      (facing.x * Math.cos(seen.road.yaw) + facing.s * Math.sin(seen.road.yaw))
    if (toward < 0.72) continue
    if (seen.road.y > foot.y + 9) continue
    if (Math.abs(seen.distance) < 24) continue
    yield
    const top = yield* cliffTopSteps(world, foot, facing)
    const cliff = top.rise >= lowest
    if (!cliff && sheer !== undefined) continue
    const tall = cliff
      ? Math.min(waterfallLayout.sheerTallest, top.rise)
      : Math.min(tallest, height)
    const course = cliff
      ? yield* runoffSteps(
          world,
          { foot, facing, width: size },
          poolReach({ width: size, cliff }, !!sheer),
          !!sheer,
        )
      : path.slice(Math.min(path.length - 2, lip + 3))
    list.push({
      id: stretch * 64 + list.length,
      s: foot.s,
      width: size,
      height: tall,
      cliff,
      lip: cliff ? top.back : 0,
      span,
      foot: { x: foot.x, y: foot.y, s: foot.s },
      facing,
      path: course,
    })
  }
  return list
}

function wobble(a: number, b: number, salt: number) {
  const value = Math.sin(a * 127.1 + b * 311.7 + salt * 74.7) * 43758.5453
  return value - Math.floor(value)
}

export function* cragSteps(
  world: World,
  fall: Waterfall,
  tone: string,
  anchor: number,
): Steps<THREE.BufferGeometry> {
  const { foot, facing, height, span } = fall
  const sideX = -facing.s
  const sideS = facing.x
  const columns = 22
  const rows = 7
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const rock = new THREE.Color(tone)
  const moss = new THREE.Color('#5f7a3e')
  const shade = new THREE.Color()
  const rim: number[] = []
  const place = (across: number, depth: number, y: number, tint: THREE.Color) => {
    positions.push(
      foot.x + sideX * across - facing.x * depth,
      y,
      -(foot.s + sideS * across - facing.s * depth),
    )
    colors.push(tint.r, tint.g, tint.b)
    return positions.length / 3 - 1
  }
  for (let column = 0; column <= columns; column++) {
    if (column && column % waterfallLayout.slice === 0) yield
    const angle = (column / columns) * Math.PI
    const across = (span / 2) * Math.cos(angle)
    const round = Math.sin(angle) ** 0.55
    const depth = waterfallLayout.shelf * (1 - round)
    const ground = world.height(
      foot.x + sideX * across - facing.x * depth,
      foot.s + sideS * across - facing.s * depth,
    )
    const notch = Math.abs(across) < fall.width * 0.6 ? 0.7 : 0
    const top = foot.y + height * (0.94 + wobble(column, fall.id, 1) * 0.08) - notch
    const base = Math.min(ground, foot.y) - 2
    for (let row = 0; row <= rows; row++) {
      const lift = row / rows
      const y = base + (top - base) * lift
      const bulge =
        (wobble(column, row, fall.id + 3) - 0.5) * 1.7 * Math.sin(lift * Math.PI) + lift * -1.1
      const outX = Math.cos(angle) * 0.6
      const band = 0.72 + wobble(row, fall.id, 5) * 0.34 + (wobble(column, row, 9) - 0.5) * 0.16
      shade.copy(rock).multiplyScalar(band)
      if (row === rows) shade.lerp(moss, 0.45)
      const index = place(across + outX * bulge, depth - round * bulge, y, shade)
      if (row === rows) rim.push(index)
      if (column < columns && row < rows) {
        const a = column * (rows + 1) + row
        const b = a + rows + 1
        indices.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
  }
  shade.copy(rock).lerp(moss, 0.6)
  const crown = place(
    0,
    waterfallLayout.shelf * 0.62,
    foot.y + height * waterfallLayout.crown,
    shade,
  )
  for (let column = 0; column < columns; column++) {
    const a = rim[column]
    const b = rim[column + 1]
    if (a !== undefined && b !== undefined) indices.push(a, crown, b)
  }
  yield
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(anchored(positions, anchor), 3),
  )
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  const flat = geometry.toNonIndexed()
  geometry.dispose()
  yield
  flat.computeVertexNormals()
  return flat
}

export function waterfallClearing(
  falls: Waterfall[],
  x: number,
  s: number,
  view: number = waterfallLayout.view,
) {
  for (const fall of falls) {
    const dx = x - fall.foot.x
    const ds = s - fall.foot.s
    if (Math.abs(dx) > 130 || Math.abs(ds) > 130) continue
    const ahead = dx * fall.facing.x + ds * fall.facing.s
    const aside = Math.abs(-dx * fall.facing.s + ds * fall.facing.x)
    if (
      ahead > -waterfallLayout.shelf - 3 &&
      ahead < view &&
      aside < fall.span * 0.62 + Math.max(0, ahead) * 0.3
    )
      return true
  }
  return false
}

export function cragFootprint(fall: Waterfall) {
  const { foot, facing, span } = fall
  return [-0.36, -0.12, 0.12, 0.36].map((share) => ({
    x: foot.x - facing.s * span * share - facing.x * 3.4,
    s: foot.s + facing.x * span * share - facing.s * 3.4,
    radius: span * 0.16,
    top: fall.foot.y + fall.height * waterfallLayout.crown,
    material: 'rock' as const,
  }))
}

function* faceBackSteps(
  world: World,
  fall: Waterfall,
  y: number,
  spread: number,
  drift: number,
  across: number,
): Steps<number> {
  const { foot, facing } = fall
  let nearest: number = waterfallLayout.shelf
  for (let column = 0; column < across; column++) {
    yield
    const offset = (column / (across - 1) - 0.5) * spread + drift
    nearest = Math.min(
      nearest,
      setback(world, foot.x - facing.s * offset, foot.s + facing.x * offset, facing, y),
    )
  }
  return Math.min(nearest, fall.lip + 0.5)
}

function sourcePath(world: World, fall: Waterfall) {
  const { foot, facing, lip } = fall
  const path: Waterfall['path'] = []
  for (let back = waterfallLayout.source; back >= 0; back -= waterfallLayout.step) {
    const x = foot.x - facing.x * (lip + back)
    const s = foot.s - facing.s * (lip + back)
    path.push({ x, y: world.height(x, s), s, steep: 0.2 })
  }
  return path
}

export function* waterfallSteps(
  world: World,
  fall: Waterfall,
  anchor: number,
): Steps<THREE.BufferGeometry> {
  const positions: number[] = []
  const uvs: number[] = []
  const flow: number[] = []
  const sides: number[] = []
  const indices: number[] = []
  const across = 5
  const { path, foot, facing, height, cliff } = fall
  const sheer = landscapeProfiles[world.settings.landscape].sheer !== undefined
  const backed = cliff && sheer
  const side = () => sides.push(backed ? facing.x : 0, backed ? facing.s : 0)
  const sideX = -facing.s
  const sideS = facing.x
  const sheet = cliff ? Math.max(9, Math.ceil(height / waterfallLayout.rowHeight)) : 9
  for (const layer of [0, 1]) {
    const first = positions.length / 3
    for (let row = 0; row <= sheet; row++) {
      if (row || layer) yield
      const fallen = row / sheet
      const forward = cliff
        ? waterfallLayout.standoff + layer * 0.35
        : 1.5 + layer * 0.45 + fallen * fallen * (1.6 + layer * 0.9)
      const top = height * (cliff ? 1 : 0.88)
      const y = foot.y + top - fallen * (top + 0.3)
      const spread = fall.width * (0.8 + fallen * 0.5) * (1 - layer * 0.35)
      const drift = layer * fall.width * 0.12
      const out =
        forward - (cliff ? yield* faceBackSteps(world, fall, y, spread, drift, across) : 0)
      for (let column = 0; column < across; column++) {
        const u = column / (across - 1)
        const x = foot.x + sideX * ((u - 0.5) * spread + drift)
        const s = foot.s + sideS * ((u - 0.5) * spread + drift)
        const atX = x + facing.x * out
        const atS = s + facing.s * out
        positions.push(atX, cliff ? Math.max(y, world.height(atX, atS) - 0.2) : y, -atS)
        uvs.push(u, fallen * height * (0.9 + layer * 0.35) + layer * 17)
        flow.push(cliff ? 1.4 : 1, cliff ? 1 : Math.min(1, row / 1.2), 0)
        side()
      }
      if (row < sheet)
        for (let column = 0; column < across - 1; column++) {
          const a = first + row * across + column
          indices.push(a, a + across, a + 1, a + 1, a + across, a + across + 1)
        }
    }
  }
  yield
  const pool = positions.length / 3
  const reach = poolReach(fall, sheer)
  const centre = cliff
    ? plungeCentre(fall, reach, sheer)
    : { x: foot.x + facing.x * 3.4, s: foot.s + facing.s * 3.4 }
  const centreX = centre.x
  const centreS = centre.s
  const plunge = cliff ? 1 : 0
  const still = Math.max(0, world.height(centreX, centreS)) + waterfallLayout.lift
  const level = (x: number, s: number) => {
    const ground =
      (cliff ? Math.max(0, world.height(x, s)) : world.height(x, s)) + waterfallLayout.lift
    if (!backed || ground <= still + waterfallLayout.bank) return ground
    return Math.max(waterfallLayout.lift, still - waterfallLayout.sunk)
  }
  const rings = backed ? waterfallLayout.poolRings : 1
  const ring = backed ? waterfallLayout.poolSides : 14
  positions.push(centreX, level(centreX, centreS), -centreS)
  uvs.push(0.5, 0.5)
  flow.push(plunge, 1, 2)
  side()
  for (let band = 1; band <= rings; band++)
    for (let index = 0; index < ring; index++) {
      if (index % (waterfallLayout.slice * 2) === 0) yield
      const angle = (index / ring) * Math.PI * 2
      const ragged = backed ? 0.8 + wobble(index, fall.id, 13) * 0.35 : 1
      const out = (band / rings) * (band === rings ? ragged : 1)
      const x = centreX + Math.cos(angle) * reach * out
      const s = centreS + Math.sin(angle) * reach * out
      positions.push(x, level(x, s), -s)
      const shown = band / rings
      uvs.push(0.5 + Math.cos(angle) * 0.5 * shown, 0.5 + Math.sin(angle) * 0.5 * shown)
      flow.push(plunge, 1, 2)
      side()
      const here = pool + 1 + (band - 1) * ring + index
      const next = pool + 1 + (band - 1) * ring + ((index + 1) % ring)
      if (band === 1) indices.push(pool, here, next)
      else indices.push(here - ring, here, next, here - ring, next, next - ring)
    }
  const poolEnd = positions.length / 3
  yield
  const streams = cliff ? [path, sourcePath(world, fall)] : [path]
  for (const [which, course] of streams.entries()) {
    const stream = positions.length / 3
    let travelled = 0
    for (const [index, point] of course.entries()) {
      if (index % waterfallLayout.slice === 0) yield
      const before = course[Math.max(0, index - 1)] ?? point
      const after = course[Math.min(course.length - 1, index + 1)] ?? point
      const alongX = after.x - before.x
      const alongS = after.s - before.s
      const length = Math.hypot(alongX, alongS) || 1
      if (index) travelled += Math.hypot(point.x - before.x, point.y - before.y, point.s - before.s)
      const spread = fall.width * (which ? 0.55 : 1) * (1 + 0.25 * Math.sin(index * 1.7 + fall.id))
      const ends = which ? Math.min(1, index / 3) : Math.min(1, (course.length - 1 - index) / 3)
      for (let column = 0; column < across; column++) {
        const u = column / (across - 1)
        const x = point.x - (alongS / length) * (u - 0.5) * spread
        const s = point.s + (alongX / length) * (u - 0.5) * spread
        positions.push(x, world.height(x, s) + waterfallLayout.lift, -s)
        uvs.push(u, travelled)
        flow.push(
          Math.min(1, point.steep * 0.8) - (cliff && !which ? waterfallLayout.calm : 0),
          ends,
          0,
        )
        sides.push(0, 0)
      }
      if (index < course.length - 1)
        for (let column = 0; column < across - 1; column++) {
          const a = stream + index * across + column
          indices.push(a, a + across, a + 1, a + 1, a + across, a + across + 1)
        }
    }
  }
  const base = positions.length / 3
  const size = Math.min(8, Math.max(fall.width * 2, height * 0.5))
  for (let blade = 0; blade < 3; blade++) {
    const angle = (blade / 3) * Math.PI + fall.id
    const dx = Math.cos(angle) * size
    const ds = Math.sin(angle) * size
    const corner = base + blade * 4
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      positions.push(
        centreX + (u - 0.5) * dx,
        foot.y - 0.6 + v * size * 0.9,
        -(centreS + (u - 0.5) * ds),
      )
      uvs.push(u, v)
      flow.push(plunge, 1, 1)
      side()
    }
    indices.push(corner, corner + 1, corner + 2, corner + 1, corner + 3, corner + 2)
  }
  yield
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(anchored(positions, anchor), 3),
  )
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('fallFlow', new THREE.Float32BufferAttribute(flow, 3))
  geometry.setAttribute('fallFacing', new THREE.Float32BufferAttribute(sides, 2))
  geometry.setIndex(indices)
  yield
  geometry.computeVertexNormals()
  if (cliff) {
    const normals = geometry.getAttribute('normal')
    for (let index = pool; index < poolEnd; index++) normals.setXYZ(index, 0, 1, 0)
  }
  return geometry
}

export function waterfallGeometry(world: World, fall: Waterfall, anchor: number) {
  return finished(waterfallSteps(world, fall, anchor))
}

export function waterfallMaterial(
  noise: THREE.IUniform,
  time: THREE.IUniform,
  shade: THREE.IUniform,
) {
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.35,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.fieldNoiseMap = noise
    shader.uniforms.fallTime = time
    shader.uniforms.fallShade = shade
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 fallFlow;\nattribute vec2 fallFacing;\nvarying vec2 fallUv;\nvarying vec3 fallShape;\nvarying vec2 fallSide;',
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfallUv = uv;\nfallShape = fallFlow;\nfallSide = fallFacing;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D fieldNoiseMap;\nuniform float fallTime;\nuniform float fallShade;\nvarying vec2 fallUv;\nvarying vec3 fallShape;\nvarying vec2 fallSide;',
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
if (dot(fallSide, fallSide) > 0.25) {
  vec3 fallOut = normalize((viewMatrix * vec4(fallSide.x, 0.0, -fallSide.y, 0.0)).xyz);
  float fallLit = smoothstep(-0.3, 0.15, dot(fallOut, directionalLights[0].direction));
  reflectedLight.directDiffuse *= fallLit;
  reflectedLight.directSpecular *= fallLit;
  reflectedLight.indirectSpecular *= mix(0.45, 1.0, fallLit);
}
#endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (fallShape.z > 1.5 && dot(fallSide, fallSide) > 0.25) {
  float ringed = length(fallUv - 0.5) * 2.0;
  float churn = texture2D(fieldNoiseMap, fallUv * 0.22 + vec2(fallTime * 0.012, -fallTime * 0.009)).r;
  float froth = smoothstep(0.42, 0.08, ringed + (churn - 0.5) * 0.35);
  float shallow = smoothstep(0.62, 0.98, ringed + (churn - 0.5) * 0.2);
  diffuseColor.rgb = mix(mix(vec3(0.16, 0.27, 0.3), vec3(0.34, 0.4, 0.36), shallow), vec3(0.92), froth);
  diffuseColor.a = (1.0 - smoothstep(0.9, 1.0, ringed)) * mix(0.94, 0.98, froth);
  diffuseColor.rgb *= fallShade;
} else if (fallShape.z > 1.5) {
  float ringed = length(fallUv - 0.5) * 2.0;
  float churn = texture2D(fieldNoiseMap, fallUv * 0.22 + vec2(fallTime * 0.012, -fallTime * 0.009)).r;
  float plunge = fallShape.x;
  float froth = smoothstep(mix(0.75, 0.5, plunge), 0.15, ringed + (churn - 0.5) * 0.5);
  diffuseColor.rgb = mix(mix(vec3(0.36, 0.56, 0.62), vec3(0.32, 0.47, 0.5), plunge), vec3(1.0), froth);
  diffuseColor.a = (1.0 - smoothstep(mix(0.7, 0.3, plunge), 1.0, ringed + (churn - 0.5) * 0.3)) * mix(mix(0.62, 0.7, plunge), 0.95, froth);
  diffuseColor.rgb *= mix(1.0, fallShade, plunge);
} else if (fallShape.z > 0.5) {
  float puff = texture2D(fieldNoiseMap, vec2(fallUv.x * 0.09 + fallTime * 0.004, fallUv.y * 0.07 - fallTime * 0.022)).r;
  float haze = texture2D(fieldNoiseMap, vec2(fallUv.x * 0.21 - fallTime * 0.006, fallUv.y * 0.16 - fallTime * 0.04)).r;
  vec2 centred = (fallUv - vec2(0.5, 0.32)) * vec2(2.0, 1.5);
  float body = 1.0 - smoothstep(0.15, 1.0, length(centred));
  diffuseColor.rgb = vec3(0.96, 0.98, 1.0);
  diffuseColor.a = body * smoothstep(0.25, 0.8, puff * 0.6 + haze * 0.5) * 0.42;
  diffuseColor.rgb *= mix(1.0, fallShade, fallShape.x);
} else {
  float streak = texture2D(fieldNoiseMap, vec2(fallUv.x * 0.1 + 0.31, fallUv.y * 0.0045 - fallTime * 0.03)).r * 0.6
    + texture2D(fieldNoiseMap, vec2(fallUv.x * 0.27 + 0.7, fallUv.y * 0.012 - fallTime * 0.075)).r * 0.4;
  float rim = texture2D(fieldNoiseMap, vec2(fallUv.y * 0.02, fallUv.x * 0.1)).r;
  float sides = smoothstep(0.0, 0.16 + rim * 0.2, fallUv.x) * smoothstep(1.0, 0.84 - rim * 0.2, fallUv.x);
  float foam = smoothstep(0.34, 0.66, streak + fallShape.x * 0.22);
  diffuseColor.rgb = mix(vec3(0.42, 0.6, 0.66), vec3(1.0), foam);
  diffuseColor.a = sides * fallShape.y * mix(0.5, 0.96, foam);
  if (fallShape.x > 1.2) diffuseColor.rgb *= fallShade;
}`,
      )
  }
  material.customProgramCacheKey = () => 'cascading-water'
  return material
}
