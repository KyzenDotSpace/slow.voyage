import { type Boulder, boulderLayout, clump, dressed, thicket } from './boulders'
import { latticeValue } from './field'
import { landscapeProfiles } from './landscapes'
import { roadCoordinates, roadLayout, roadPoint } from './road'
import { clearStones } from './road-clearance'
import { snowLies } from './snow'
import { onDryLand } from './woodland'
import { shoreHeight, type World } from './world'

export const cuttingLayout = {
  setback: 0.9,
  near: { at: 2, rise: 0.8 },
  far: { at: 6, rise: 2.6 },
  least: 2.4,
  most: 5.6,
  reach: 0.7,
  stride: 0.5,
  tier: 3.4,
  tiers: 3,
  shrink: 0.82,
  outcrop: { span: 22, gap: -0.45 },
  cover: { stride: 0.8, rows: 3, spread: 2.6, steepest: 0.9, lift: 0.3 },
} as const

export function cuttingRise(world: World, s: number, side: number) {
  const road = world.road(s)
  const lane = world.roadway.halfWidth + roadLayout.verge + cuttingLayout.setback
  const { near, far } = cuttingLayout
  const above = (at: number) => {
    const point = roadPoint(road, s, side * (lane + at))
    return world.height(point.x, point.s) - road.y
  }
  return above(near.at) < near.rise ? 0 : above(far.at)
}

export function planCuttings(world: World, start: number, length: number, rng: () => number) {
  const list: Boulder[] = []
  const covered: Boulder[] = []
  const scene = landscapeProfiles[world.settings.landscape]
  const kinds = scene.cutting ?? [scene.rocks.large, scene.rocks.large, ...scene.rocks.small]
  if (!world.settings.rocks || !kinds.length) return list
  const { setback, least, most, reach, stride, tier, tiers, shrink, outcrop } = cuttingLayout
  const seed = world.shapeSeed
  const lane = world.roadway.halfWidth + roadLayout.verge + setback
  for (const side of [-1, 1]) {
    let s = start + rng() * least * stride
    while (s < start + length) {
      const rise = cuttingRise(world, s, side)
      const open = latticeValue(Math.floor(s / outcrop.span), side + 2, seed + 8117) < outcrop.gap
      if (rise < cuttingLayout.far.rise) {
        s += least * stride
        continue
      }
      if (open) {
        covered.push(...coverFace(world, s, side, rise, rng))
        s += cuttingLayout.cover.stride * (0.7 + rng() * 0.6)
        continue
      }
      const road = world.road(s)
      const base = Math.min(most, Math.max(least, rise * 0.75)) * (0.65 + rng() * 0.7)
      let size = base
      let across = lane + size * reach * 0.5
      for (let level = 0; level < tiers; level++) {
        if (level && rise < cuttingLayout.far.rise + tier * level * 0.5) break
        const kind = kinds[Math.floor(rng() * kinds.length)] ?? ''
        const spec = scene.kinds[kind]
        if (!spec) break
        const along = s + (rng() - 0.5) * size * 0.3
        const point = roadPoint(road, along, side * across)
        if (world.height(point.x, point.s) < shoreHeight + 0.3) break
        if (!aboveRoad(world, point.x, point.s, 0)) break
        list.push({
          kind,
          x: point.x,
          s: point.s,
          yaw: rng() * Math.PI * 2,
          size,
          radius: size * spec.solid,
          rise: size * (spec.rise ?? 0),
        })
        across += size * reach + tier * 0.4
        size *= shrink * (0.85 + rng() * 0.3)
      }
      s += base * stride * (0.8 + rng() * 0.4)
    }
  }
  return clearStones(world, [...list, ...dressed(world, covered)])
}

function aboveRoad(world: World, x: number, s: number, lift: number) {
  return world.height(x, s) > roadCoordinates(world, x, s).road.y + lift
}

function coverFace(world: World, s: number, side: number, rise: number, rng: () => number) {
  const scene = landscapeProfiles[world.settings.landscape]
  const kinds = snowLies(world.settings) ? [] : (scene.cover ?? [])
  const { rows, spread, steepest } = cuttingLayout.cover
  const lane = world.roadway.halfWidth + roadLayout.verge + cuttingLayout.setback
  const list: Boulder[] = []
  const deep = Math.min(rows, Math.ceil(rise / cuttingLayout.far.rise))
  const reach = lane + cuttingLayout.near.at + rng() * deep * spread
  const centre = roadPoint(world.road(s), s, side * reach)
  const favour = thicket(world, centre.x, centre.s)
  if (!kinds.length || rng() > favour) return list
  for (const member of clump(rng, favour)) {
    const kind = kinds[Math.floor(rng() * kinds.length)] ?? ''
    const spec = scene.kinds[kind]
    if (!spec) continue
    const size = spec.size[0] + member.growth * (spec.size[1] - spec.size[0])
    const along = s + member.along
    const across = Math.max(lane + cuttingLayout.near.at, reach + member.across)
    const point = roadPoint(world.road(along), along, side * across)
    if (!aboveRoad(world, point.x, point.s, cuttingLayout.cover.lift)) continue
    const surface = world.surface(point.x, point.s)
    if (Math.hypot(surface.slopeX, surface.slopeS) > steepest) continue
    if (!spec.rock && !onDryLand(world, point.x, point.s, size * boulderLayout.plantReach)) continue
    list.push({
      kind,
      x: point.x,
      s: point.s,
      yaw: rng() * Math.PI * 2,
      size,
      radius: size * spec.solid,
      rise: size * (spec.rise ?? 0),
    })
  }
  return list
}
