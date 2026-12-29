import { crossingsIn } from './crossings'
import { cutAt, cutLayout } from './cut-face'
import { farmsteadsBetween } from './farmsteads'
import { garagesNear } from './garages'
import { groundLayout } from './ground-grid'
import { landmarksBetween } from './landmarks'
import type { Landscape } from './landscapes'
import { parkedCars } from './parked'
import { roadCoordinates } from './road'
import { housesIn } from './shores'
import { type DrawnThing, type DrawnTile, DrawnWorld, drawnLayout } from './solid-drawn'
import { type Miss, SolidSweep, sweepLayout } from './solid-sweep'
import { waterfallsNear } from './waterfalls'
import { defaults, World } from './world'

export function headless() {
  const page = globalThis as { document?: unknown }
  const { document: held } = page
  const blank: unknown = new Proxy(() => blank, {
    get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : blank),
    set: () => true,
    apply: () => blank,
  })
  const idle = () => {}
  const paper = () => ({
    width: 0,
    height: 0,
    style: {},
    getContext: () => blank,
    addEventListener: idle,
    removeEventListener: idle,
  })
  page.document = { createElement: paper, createElementNS: paper }
  return () => {
    page.document = held
  }
}

export interface SweepPlan {
  metres: number
  every: number
  turns: number
  perKind?: number
  notable?: boolean
  cuts?: boolean
}

const standsFar = /^(farm|house|landmark)/
const notableReach = 24000

function firstCutTile(world: World) {
  const { column } = cutLayout
  const length = groundLayout.tileLength
  for (let s = length * 1.5; s < notableReach; s += length)
    for (const side of [-1, 1])
      if ((cutAt(world, Math.round(s / column), side)?.column.presence ?? 0) >= 1)
        return Math.floor(s / length)
  throw new Error('No road cut found')
}

export function sweepTiles(world: World, plan: SweepPlan) {
  const length = groundLayout.tileLength
  if (plan.cuts) return [firstCutTile(world)]
  const last = Math.floor(plan.metres / length)
  const tiles = new Set<number>()
  for (let id = Math.ceil(plan.every / 2); id < last; id += plan.every) tiles.add(id)
  if (!plan.notable) return [...tiles]
  const add = (spot: { s: number } | undefined) => {
    if (spot) tiles.add(Math.floor(spot.s / length))
  }
  const near = <T extends { x: number; s: number }>(spots: readonly T[], reach: number) =>
    spots.find(({ x, s }) => Math.abs(roadCoordinates(world, x, s).distance) < reach)
  const to = notableReach
  add(near(farmsteadsBetween(world, length, to), drawnLayout.far - 20))
  add(near(landmarksBetween(world, length, to), drawnLayout.landmark))
  add(near(parkedCars(world, length, to), 20))
  add(garagesNear(world, to / 2, to / 2).find(({ s }) => s > length))
  for (const kind of ['tunnel', 'bridge'])
    add(crossingsIn(world, length, to).find((site) => site.kind === kind))
  const falls = waterfallsNear(world, to / 2, to / 2 - length).filter(({ cliff }) => !cliff)
  const fall = falls.find(({ foot }) => near([foot], 60))
  add(fall)
  for (let s = length; s < to; s += length * 2) {
    const house = near(housesIn(world, world.road(s).x - 60, s, 120, length), drawnLayout.far - 20)
    if (!house) continue
    add(house)
    break
  }
  return [...tiles].sort((a, b) => a - b)
}

function chosen(things: readonly DrawnThing[], perKind = Number.POSITIVE_INFINITY) {
  const kinds = new Map<string, DrawnThing[]>()
  for (const thing of things) kinds.set(thing.kind, [...(kinds.get(thing.kind) ?? []), thing])
  return [...kinds.values()].flatMap((list) => {
    const count = Math.min(perKind, list.length)
    return Array.from(
      { length: count },
      (_, index) => list[Math.floor(((index + 0.5) * list.length) / count)] as DrawnThing,
    )
  })
}

export function tally(misses: readonly Miss[]) {
  const counts: Record<string, number> = {}
  for (const { fault, kind } of misses)
    counts[`${fault} ${kind}`] = (counts[`${fault} ${kind}`] ?? 0) + 1
  return counts
}

export async function sweepLandscape(landscape: Landscape, plan: SweepPlan) {
  const world = new World({ ...defaults, landscape })
  const drawn = await new DrawnWorld(world).load()
  const counts: Record<string, { things: number; missed: number }> = {}
  const soft: Record<string, number> = {}
  const misses: Miss[] = []
  const unseen: { material: string; x: number; s: number; amount: number }[] = []
  let runs = 0
  let blocked = 0
  const marks = { drawn: 0, driven: 0 }
  const built = new Map<number, DrawnTile>()
  const tileOf = async (id: number) => {
    const tile = built.get(id) ?? (await drawn.tile(id))
    built.set(id, tile)
    return tile
  }
  for (const id of sweepTiles(world, plan)) {
    const from = performance.now()
    for (const known of built.keys()) if (known < id - 1) built.delete(known)
    const tile = await tileOf(id)
    const beside =
      plan.every === 1 && id > 0 ? [await tileOf(id - 1), tile, await tileOf(id + 1)] : [tile]
    const ready = performance.now()
    marks.drawn += ready - from
    for (const [kind, count] of tile.soft) soft[kind] = (soft[kind] ?? 0) + count
    const sweep = new SolidSweep(world, beside, tile)
    const reached = tile.things.filter(
      (thing) =>
        thing.solid.length &&
        (!plan.cuts || thing.kind === 'cut rock') &&
        (thing.away <= drawnLayout.corridor || standsFar.test(thing.kind)),
    )
    for (const [index, thing] of chosen(reached, plan.perKind).entries()) {
      const known = counts[thing.kind] ?? { things: 0, missed: 0 }
      counts[thing.kind] = known
      known.things++
      const before = sweep.misses.length
      for (let turn = 0; turn < plan.turns; turn++)
        for (let side = 0; side < 4; side++)
          for (const speed of sweepLayout.speeds)
            for (const vehicle of sweepLayout.vehicles)
              sweep.drive(
                thing,
                (index * 0.618 + turn * 0.381 + side * 0.27) % 1,
                side,
                speed,
                vehicle,
              )
      if (sweep.misses.length > before) known.missed++
    }
    misses.push(...sweep.misses)
    unseen.push(
      ...sweep.unseenTrunks(
        (x, s) => Math.abs(roadCoordinates(world, x, s).distance),
        drawnLayout.corridor,
      ),
    )
    runs += sweep.runs
    blocked += sweep.blocked
    marks.driven += performance.now() - ready
  }
  drawn.dispose()
  return { landscape, runs, blocked, counts, soft, misses, unseen, marks }
}

export const sampledSweep = { metres: 6000, every: 20, turns: 1, perKind: 1, notable: true }
export const cutSweep = { metres: 0, every: 20, turns: 1, perKind: 6, cuts: true }

export async function sampleLandscape(landscape: Landscape, plan: SweepPlan = sampledSweep) {
  const restore = headless()
  try {
    return await sweepLandscape(landscape, plan)
  } finally {
    restore()
  }
}
