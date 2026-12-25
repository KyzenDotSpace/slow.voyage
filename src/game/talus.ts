import { type Boulder, openStones } from './boulders'
import { cuttingRise } from './cuttings'
import { latticeValue } from './field'
import { garageClearing } from './garages'
import { landscapeProfiles } from './landscapes'
import { roadLayout, roadPoint } from './road'
import { roadsideNearest } from './road-clearance'
import { finished, type Steps } from './steps'
import { type Keepout, keepoutSteps } from './thicket'
import { random, shoreHeight, type World } from './world'

export const talusLayout = {
  cell: 2.5,
  run: 30,
  bank: { at: 3.5, rise: 2.2 },
  inside: 0.6,
  outside: 0.9,
  stones: [1, 3],
  size: [0.45, 1.2],
  boulder: 0.12,
  boulderSize: [1.4, 2.1],
  clearance: 0.4,
} as const

function steepBank(world: World, s: number, side: number, lane: number) {
  if (cuttingRise(world, s, side) > 0) return true
  const road = world.road(s)
  const point = roadPoint(road, s, side * (lane + talusLayout.bank.at))
  return world.height(point.x, point.s) - road.y > talusLayout.bank.rise
}

export function screeApron(world: World, start: number, length: number, coverage: number) {
  return finished(screeSteps(world, start, length, coverage))
}

export function* screeSteps(
  world: World,
  start: number,
  length: number,
  coverage: number,
): Steps<Boulder[]> {
  const stones: Boulder[] = []
  if (coverage <= 0 || !world.settings.rocks) return stones
  const scene = landscapeProfiles[world.settings.landscape]
  const kinds = [...(scene.cutting ?? scene.rocks.small)]
  const { cell, run, inside, outside, stones: span, size, boulder, boulderSize } = talusLayout
  const lane = world.roadway.halfWidth + roadLayout.verge
  const seed = world.shapeSeed + 3307
  let keepouts: Keepout[] | null = null
  for (let index = Math.floor(start / cell); index <= Math.floor((start + length) / cell); index++)
    for (const side of [-1, 1]) {
      const rng = random(
        Math.imul(index, 40693) ^
          Math.imul(side + 9, 29131) ^
          Math.imul(world.settings.seed, 17977),
      )
      const centre = (index + rng()) * cell
      const patch = (latticeValue(Math.floor(centre / run), side, seed) + 1) / 2
      if (patch > coverage) continue
      if (centre < start || centre >= start + length) continue
      yield
      if (!steepBank(world, centre, side, lane)) continue
      const count = Math.round(span[0] + rng() * (span[1] - span[0]))
      for (let stone = 0; stone < count; stone++) {
        const kind = kinds[Math.floor(rng() * kinds.length)] ?? kinds[0] ?? ''
        const spec = scene.kinds[kind]
        const big = rng() < boulder
        const girth = big
          ? boulderSize[0] + rng() * (boulderSize[1] - boulderSize[0])
          : size[0] + rng() ** 2 * (size[1] - size[0])
        const s = centre + (rng() - 0.5) * cell
        const scatter = lane - inside + rng() ** 0.7 * (inside + outside) + girth * 0.2
        const distance = Math.max(
          big ? Math.max(scatter, lane + girth * 0.4) : scatter,
          roadsideNearest(world.roadway, girth / 2),
        )
        const yaw = rng() * Math.PI * 2
        if (s < start || s >= start + length) continue
        const point = roadPoint(world.road(s), s, side * distance)
        if (garageClearing(world, point.x, point.s)) continue
        keepouts ??= yield* keepoutSteps(world, start - cell, start + length + cell)
        if (
          keepouts.some(
            (keepout) =>
              Math.hypot(point.x - keepout.x, point.s - keepout.s) <
              girth / 2 + keepout.radius + talusLayout.clearance,
          )
        )
          continue
        const surface = world.surface(point.x, point.s)
        if (surface.onRoad || surface.height < shoreHeight + 0.3) continue
        stones.push({
          kind,
          x: point.x,
          s: point.s,
          yaw,
          size: girth,
          radius: girth * (spec?.solid ?? 0),
          rise: girth * (spec?.rise ?? 0),
        })
      }
    }
  yield
  return yield* openStones(world, stones)
}
