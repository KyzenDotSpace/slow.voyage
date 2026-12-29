import { type Boulder, boulderLayout, clump, dressed, openStones, thicket } from './boulders'
import { canyonTalusSteps } from './canyon-talus'
import { cutFoot, cutPlantSteps, cutRock } from './cut-face'
import { latticeValue } from './field'
import { landscapeProfiles } from './landscapes'
import { roadCoordinates, roadLayout, roadPoint } from './road'
import { snowLies } from './snow'
import { finished, type Steps } from './steps'
import { onDryLand } from './woodland'
import { shoreHeight, type World } from './world'

export const cuttingLayout = {
  setback: 0.9,
  near: { at: 2, rise: 0.8 },
  far: { at: 6, rise: 2.6 },
  least: 0.8,
  most: 1.9,
  reach: 0.3,
  lead: 0.3,
  press: 0.55,
  tight: 0.1,
  stride: [2.4, 5.6],
  sparse: 4,
  outcrop: { span: 22, gap: -0.45 },
  cover: { stride: 0.8, rows: 3, spread: 2.6, steepest: 0.9, lift: 0.3 },
  scree: { stones: [3, 7], size: [0.3, 0.75], inside: 0.4, reach: 1.6 },
  pile: {
    least: 2.4,
    most: 5.6,
    reach: 0.7,
    stride: 0.5,
    tier: 3.4,
    tiers: 3,
    shrink: 0.82,
    stones: [2, 4],
  },
  joint: { chance: 0.6, size: 0.55, inset: 0.6 },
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
  return finished(cuttingSteps(world, start, length, rng))
}

export function* cuttingSteps(
  world: World,
  start: number,
  length: number,
  rng: () => number,
): Steps<Boulder[]> {
  if (!cutRock(world)) return yield* pileSteps(world, start, length, rng)
  const list: Boulder[] = []
  const covered: Boulder[] = []
  const scene = landscapeProfiles[world.settings.landscape]
  const kinds = scene.cutting ?? [scene.rocks.large, scene.rocks.large, ...scene.rocks.small]
  if (!world.settings.rocks || !kinds.length) return list
  const plants = snowLies(world.settings) ? [] : (scene.cover ?? [])
  const { setback, least, most, reach, lead, press, tight, stride, sparse, outcrop } = cuttingLayout
  const seed = world.shapeSeed
  const edge = world.roadway.halfWidth + roadLayout.verge
  const lane = edge + setback
  for (const side of [-1, 1]) {
    let s = start + rng() * stride[0]
    while (s < start + length) {
      yield
      const rise = cuttingRise(world, s, side)
      const open = latticeValue(Math.floor(s / outcrop.span), side + 2, seed + 8117) < outcrop.gap
      const foot = cutFoot(world, s, side)
      if (rise < cuttingLayout.far.rise && foot === null) {
        s += stride[0] * 0.5
        continue
      }
      if (open && rise >= cuttingLayout.far.rise) {
        covered.push(...coverFace(world, s, side, rise, rng))
        s += cuttingLayout.cover.stride * (0.7 + rng() * 0.6)
        continue
      }
      const road = world.road(s)
      const base = Math.min(most, Math.max(least, rise * 0.3)) * (0.6 + rng() ** 2 * 0.9)
      const slight = rise < cuttingLayout.far.rise
      const step = (stride[0] + rng() * (stride[1] - stride[0])) * (slight ? sparse : 1)
      const kind = kinds[Math.floor(rng() * kinds.length)] ?? ''
      const spec = scene.kinds[kind]
      const girth = spec ? base * spec.solid : 0
      const across =
        foot === null
          ? lane + lead + base * reach
          : edge + Math.max(girth - tight, foot - girth * press)
      const point = roadPoint(road, s, side * across)
      if (
        spec &&
        world.height(point.x, point.s) >= shoreHeight + 0.3 &&
        aboveRoad(world, point.x, point.s, 0)
      )
        list.push({
          kind,
          x: point.x,
          s: point.s,
          yaw: rng() * Math.PI * 2,
          size: base,
          radius: base * spec.solid,
          rise: base * (spec.rise ?? 0),
        })
      list.push(...footScree(world, s, side, step, foot, rng))
      const joint = jointPlant(world, s + step * 0.5, side, plants, rng)
      if (joint) covered.push(joint)
      s += step
    }
  }
  yield
  const stones = yield* openStones(world, [...list, ...dressed(world, covered)])
  return [...stones, ...(yield* cutPlantSteps(world, start, length))]
}

function* pileSteps(
  world: World,
  start: number,
  length: number,
  rng: () => number,
): Steps<Boulder[]> {
  const list: Boulder[] = []
  const covered: Boulder[] = []
  const scene = landscapeProfiles[world.settings.landscape]
  const kinds = scene.cutting ?? [scene.rocks.large, scene.rocks.large, ...scene.rocks.small]
  if (!world.settings.rocks || !kinds.length) return list
  const plants = snowLies(world.settings) ? [] : (scene.cover ?? [])
  const { setback, outcrop } = cuttingLayout
  const { least, most, reach, stride, tier, tiers, shrink } = cuttingLayout.pile
  const seed = world.shapeSeed
  const lane = world.roadway.halfWidth + roadLayout.verge + setback
  for (const side of [-1, 1]) {
    let s = start + rng() * least * stride
    while (s < start + length) {
      yield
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
      const step = base * stride * (0.8 + rng() * 0.4)
      list.push(...footScree(world, s, side, base, null, rng))
      const joint = jointPlant(world, s + step * 0.5, side, plants, rng)
      if (joint) covered.push(joint)
      s += step
    }
  }
  yield
  const beside = yield* openStones(world, [...list, ...dressed(world, covered)])
  if (world.settings.landscape !== 'canyon') return beside
  return [...beside, ...(yield* canyonTalusSteps(world, start, length))]
}

function footScree(
  world: World,
  s: number,
  side: number,
  span: number,
  foot: number | null,
  rng: () => number,
) {
  const scene = landscapeProfiles[world.settings.landscape]
  const kinds = scene.rocks.small
  const { size, inside, reach } = cuttingLayout.scree
  const carved = cutRock(world)
  const { stones } = carved ? cuttingLayout.scree : cuttingLayout.pile
  const lane = world.roadway.halfWidth + roadLayout.verge + cuttingLayout.setback
  const list: Boulder[] = []
  const count = Math.round(stones[0] + rng() * (stones[1] - stones[0]))
  for (let stone = 0; stone < count; stone++) {
    const kind = kinds[Math.floor(rng() * kinds.length)] ?? ''
    const spec = scene.kinds[kind]
    if (!spec) continue
    const girth = size[0] + rng() ** 2 * (size[1] - size[0])
    const along = s + (rng() - 0.5) * span
    const room = foot === null ? reach : Math.min(reach, foot - cuttingLayout.setback + inside)
    const across = lane - inside + (carved ? 1 - rng() ** 1.6 : rng()) * room + girth * 0.3
    const point = roadPoint(world.road(along), along, side * across)
    if (world.height(point.x, point.s) < shoreHeight + 0.3) continue
    if (!aboveRoad(world, point.x, point.s, 0)) continue
    list.push({
      kind,
      x: point.x,
      s: point.s,
      yaw: rng() * Math.PI * 2,
      size: girth,
      radius: girth * spec.solid,
      rise: girth * (spec.rise ?? 0),
      detail: true,
    })
  }
  return list
}

function jointPlant(
  world: World,
  s: number,
  side: number,
  kinds: readonly string[],
  rng: () => number,
): Boulder | null {
  const { chance, size, inset } = cuttingLayout.joint
  if (!kinds.length || rng() > chance) return null
  const scene = landscapeProfiles[world.settings.landscape]
  const kind = kinds[Math.floor(rng() * kinds.length)] ?? ''
  const spec = scene.kinds[kind]
  if (!spec) return null
  const lane = world.roadway.halfWidth + roadLayout.verge + cuttingLayout.setback
  const point = roadPoint(world.road(s), s, side * (lane + cuttingLayout.near.at * inset))
  if (!aboveRoad(world, point.x, point.s, cuttingLayout.cover.lift)) return null
  const surface = world.surface(point.x, point.s)
  if (Math.hypot(surface.slopeX, surface.slopeS) > cuttingLayout.cover.steepest) return null
  if (!spec.rock && !onDryLand(world, point.x, point.s, size * boulderLayout.plantReach))
    return null
  const grown = spec.size[0] * size * (0.8 + rng() * 0.4)
  return {
    kind,
    x: point.x,
    s: point.s,
    yaw: rng() * Math.PI * 2,
    size: grown,
    radius: grown * spec.solid,
    rise: grown * (spec.rise ?? 0),
    detail: true,
  }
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
