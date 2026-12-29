import * as THREE from 'three'
import type { Trunk } from './collision'
import { crossingAt } from './crossings'
import { cutShadeSteps, cutSolidSteps } from './cut-face'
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
  spread: 0.13,
  chamfer: 0.035,
  loose: { turn: 0.012, lift: 0.006 },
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

function block(width: number, tall: number, long: number, inward: number) {
  const { chamfer } = kerbLayout
  const half = width / 2
  const profile = [
    [half, -tall / 2],
    [half, tall / 2 - chamfer],
    [half - chamfer, tall / 2],
    [-half, tall / 2],
    [-half, -tall / 2],
  ] as const
  const positions: number[] = []
  const indices: number[] = []
  for (let edge = 0; edge < profile.length - 1; edge++) {
    const from = positions.length / 3
    for (const [x, y] of profile.slice(edge, edge + 2))
      for (const z of [long / 2, -long / 2]) positions.push(x * inward, y, z)
    if (inward > 0) indices.push(from, from + 1, from + 2, from + 1, from + 3, from + 2)
    else indices.push(from, from + 2, from + 1, from + 1, from + 2, from + 3)
  }
  for (const end of [1, -1]) {
    const from = positions.length / 3
    for (const [x, y] of profile) positions.push(x * inward, y, (end * long) / 2)
    for (let corner = 1; corner < profile.length - 1; corner++)
      if (end * inward > 0) indices.push(from, from + corner, from + corner + 1)
      else indices.push(from, from + corner + 1, from + corner)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function kerbs(world: World, start: number, length: number) {
  return finished(edgingSteps(world, start, length))
}

export function* kerbSteps(
  world: World,
  start: number,
  length: number,
): Steps<{ stones: THREE.BufferGeometry[]; solids: Trunk[] }> {
  const { stones, solids } = yield* edgingSteps(world, start, length)
  const faces = yield* cutSolidSteps(world, start, length)
  const shade = yield* cutShadeSteps(world, start, length)
  return { stones: [...stones, ...shade], solids: [...solids, ...faces] }
}

function* edgingSteps(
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
      const loose = shade(world.settings.seed + 7, index, side) / kerbLayout.spread
      const box = block(width, tall, stone - joint, -side)
      stones.push(
        placed(
          tinted(
            box,
            kerbLayout.face.map((value) => value * tone),
            kerbLayout.foot.map((value) => value * tone),
          ),
          road.yaw + loose * kerbLayout.loose.turn,
          point.x,
          base + tall / 2 + loose * kerbLayout.loose.lift,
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
