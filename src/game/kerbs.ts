import * as THREE from 'three'
import type { Trunk } from './collision'
import { crossingAt } from './crossings'
import { roadLevel, roadPoint } from './road'
import { placed, roadCurvature, tinted } from './roadside'
import { finished, type Steps } from './steps'
import type { World } from './world'

export const kerbLayout = {
  stone: 0.9,
  joint: 0.015,
  width: 0.22,
  height: 0.14,
  sink: 0.06,
  gap: 0.02,
  tight: 1 / 120,
  run: 18,
  approach: 30,
  step: 0.3,
  radius: 0.2,
  face: [0.6, 0.59, 0.55],
  foot: [0.38, 0.37, 0.34],
  spread: 0.08,
} as const

export type KerbReason = 'bend' | 'bridge'

export function kerbReason(world: World, s: number): KerbReason | null {
  const { tight, run } = kerbLayout
  for (const along of [-run, 0, run])
    if (Math.abs(roadCurvature(world, s + along)) > tight) return 'bend'
  const site = crossingAt(world, s, kerbLayout.approach)
  return site?.kind === 'bridge' && (s < site.start || s > site.end) ? 'bridge' : null
}

function shade(seed: number, index: number, side: number) {
  let value = Math.imul(seed ^ 0x2c1b3c6d, 0x9e3779b1) ^ Math.imul(index, 0x85ebca77)
  value = Math.imul(value ^ Math.imul(side + 5, 0xc2b2ae35), 0x27d4eb2f)
  value ^= value >>> 15
  return ((value >>> 0) / 4294967296 - 0.5) * 2 * kerbLayout.spread
}

export function kerbs(world: World, start: number, length: number) {
  return finished(kerbSteps(world, start, length))
}

export function* kerbSteps(
  world: World,
  start: number,
  length: number,
): Steps<{ stones: THREE.BufferGeometry[]; solids: Trunk[] }> {
  const stones: THREE.BufferGeometry[] = []
  const solids: Trunk[] = []
  const { stone, joint, width, height, sink, gap, step, radius } = kerbLayout
  const reach = world.roadway.halfWidth + gap + width / 2
  const first = Math.ceil(start / stone)
  for (let index = first; index * stone < start + length; index++) {
    if (index % 4 === 0) yield
    const s = index * stone + stone / 2
    if (!kerbReason(world, s)) continue
    const road = world.road(s)
    for (const side of [-1, 1]) {
      const point = roadPoint(road, s, side * reach)
      const level = roadLevel(road, side * reach, world.roadway)
      const base = Math.min(world.height(point.x, point.s), level) - sink
      const tall = level + height - base
      const tone = 1 + shade(world.settings.seed, index, side)
      const box = new THREE.BoxGeometry(width, tall, stone - joint)
      stones.push(
        placed(
          tinted(
            box,
            kerbLayout.face.map((value) => value * tone),
            kerbLayout.foot.map((value) => value * tone),
          ),
          road.yaw,
          point.x,
          base + tall / 2,
          point.s,
          start,
        ),
      )
      for (let along = -stone / 2 + step / 2; along < stone / 2; along += step) {
        const at = s + along
        const spot = roadPoint(world.road(at), at, side * reach)
        solids.push({
          x: spot.x,
          s: spot.s,
          radius,
          top: level + height,
          rise: height,
          material: 'masonry',
        })
      }
    }
  }
  return { stones, solids }
}
