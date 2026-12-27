import { type Boulder, openStones } from './boulders'
import { landscapeProfiles } from './landscapes'
import { roadPoint } from './road'
import type { Steps } from './steps'
import { random, shoreHeight, type World } from './world'

export const canyonTalus = {
  cell: 30,
  probes: [22, 36, 50, 66, 84, 104],
  climb: 0.32,
  stones: [11, 20],
  along: 15,
  below: 13,
  above: 5,
  nearest: 16,
  size: [0.5, 3.4],
  small: 3.8,
  slab: 1.1,
  steepest: 0.62,
  beyond: 2.5,
} as const

function wallFoot(world: World, s: number, side: number) {
  const road = world.road(s)
  const { probes, climb } = canyonTalus
  let below = 0
  let last = 0
  for (const [index, reach] of probes.entries()) {
    const point = roadPoint(road, s, side * reach)
    const height = world.height(point.x, point.s)
    if (index && last > shoreHeight + 2 && height - last > climb * (reach - below)) return below
    below = reach
    last = height
  }
  return null
}

export function* canyonTalusSteps(world: World, start: number, length: number): Steps<Boulder[]> {
  const list: Boulder[] = []
  if (!world.settings.rocks) return list
  const { kinds } = landscapeProfiles[world.settings.landscape]
  const { cell, stones, along, below, above, nearest, size, small, slab, steepest, beyond } =
    canyonTalus
  for (let index = Math.ceil(start / cell); index * cell < start + length; index++)
    for (const side of [-1, 1]) {
      yield
      const s = index * cell
      const foot = wallFoot(world, s, side)
      if (foot === null) continue
      const rng = random(
        Math.imul(index, 50021) ^ Math.imul(side + 5, 27457) ^ Math.imul(world.settings.seed, 9973),
      )
      const road = world.road(s)
      const count = Math.round(stones[0] + rng() * (stones[1] - stones[0]))
      for (let stone = 0; stone < count; stone++) {
        if (stone % 8 === 7) yield
        const girth = size[0] + rng() ** small * (size[1] - size[0])
        const kind = girth < slab && rng() < 0.6 ? 'slabstone' : 'block'
        const spread = rng() - rng()
        const across = foot + (spread < 0 ? spread * below : spread * above) + rng() * 5
        const point = roadPoint(
          road,
          s + (rng() + rng() - 1) * along,
          side * Math.max(across, nearest + girth),
        )
        const lean = side * beyond
        const rise =
          world.height(point.x + Math.cos(road.yaw) * lean, point.s + Math.sin(road.yaw) * lean) -
          world.height(point.x, point.s)
        if (Math.abs(rise) > steepest * beyond) continue
        list.push({
          kind,
          x: point.x,
          s: point.s,
          yaw: rng() * Math.PI * 2,
          size: girth,
          radius: girth * (kinds[kind]?.solid ?? 0),
          rise: girth * (kinds[kind]?.rise ?? 0),
        })
      }
    }
  yield
  return yield* openStones(world, list)
}
