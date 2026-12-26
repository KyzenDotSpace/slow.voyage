import * as THREE from 'three'
import type { ObstacleMaterial, Trunk } from './collision'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { finished, mergeSteps, remember, type Steps } from './steps'
import { random, shoreHeight, type World } from './world'

export type LandmarkKind =
  | 'lighthouse'
  | 'turbine'
  | 'mast'
  | 'cabin'
  | 'barn'
  | 'tower'
  | 'lookout'
  | 'cairn'

export interface Landmark {
  id: number
  kind: LandmarkKind
  x: number
  s: number
  height: number
  yaw: number
}

export const landmarkLayout = {
  spacing: 1500,
  nearest: 70,
  farthest: 250,
  found: 75,
  remembered: 256,
} as const

export const landmarkFootprints: Record<LandmarkKind, number> = {
  lighthouse: 2.6,
  turbine: 1.1,
  mast: 0.5,
  cabin: 3.2,
  barn: 4.6,
  tower: 2.2,
  lookout: 1.9,
  cairn: 1.2,
}

export const landmarkHeights: Record<LandmarkKind, number> = {
  lighthouse: 15.1,
  turbine: 42.3,
  mast: 34.4,
  cabin: 4.9,
  barn: 8.3,
  tower: 13.6,
  lookout: 14.6,
  cairn: 4.3,
}

export function landmarkSolid(landmark: Landmark): Trunk {
  return {
    x: landmark.x,
    s: landmark.s,
    radius: landmarkFootprints[landmark.kind],
    top: landmark.height + landmarkHeights[landmark.kind],
    material: landmarkMaterials[landmark.kind],
  }
}

export const landmarkMaterials: Record<LandmarkKind, ObstacleMaterial> = {
  lighthouse: 'masonry',
  turbine: 'metal',
  mast: 'metal',
  cabin: 'masonry',
  barn: 'masonry',
  tower: 'masonry',
  lookout: 'metal',
  cairn: 'rock',
}

let cached: { key: string; slots: Map<number, Landmark | null> } | null = null

function slotLandmark(world: World, slot: number): Landmark | null {
  const { landscape, seed } = world.settings
  const key = world.course
  if (cached?.key !== key) cached = { key, slots: new Map() }
  const known = cached.slots.get(slot)
  if (known !== undefined) return known
  const pool = landscapeProfiles[landscape].landmarks
  const { spacing, nearest, farthest } = landmarkLayout
  const rng = random(seed * 7919 + Math.imul(slot, 104729) + landscapeIds.indexOf(landscape) * 31)
  const kind = pool[Math.floor(rng() * pool.length)] ?? 'cairn'
  let landmark: Landmark | null = null
  for (let attempt = 0; attempt < 14 && !landmark; attempt++) {
    const s = (slot + 0.25 + rng() * 0.5) * spacing
    const side = rng() > 0.5 ? 1 : -1
    const x = world.road(s).x + side * (nearest + rng() * (farthest - nearest))
    const surface = world.surface(x, s)
    const coastal = kind === 'lighthouse'
    if (surface.height < shoreHeight + 1.2) continue
    if (Math.hypot(surface.slopeX, surface.slopeS) > (coastal ? 0.5 : 0.3)) continue
    if (coastal && attempt < 9 && surface.height > 14) continue
    landmark = { id: slot, kind, x, s, height: surface.height, yaw: rng() * Math.PI * 2 }
  }
  return remember(cached.slots, slot, landmark, landmarkLayout.remembered)
}

type Piece = () => THREE.BufferGeometry

export function landmarksBetween(world: World, from: number, to: number): Landmark[] {
  const list: Landmark[] = []
  const { spacing } = landmarkLayout
  for (let slot = Math.floor(from / spacing); slot <= Math.floor(to / spacing); slot++) {
    const landmark = slotLandmark(world, slot)
    if (landmark && landmark.s >= from && landmark.s < to) list.push(landmark)
  }
  return list
}

function part(shape: Piece, color: string, x = 0, y = 0, z = 0): Piece {
  return () => shaped(shape(), color, x, y, z)
}

function shaped(geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number) {
  const solid = geometry.index ? geometry.toNonIndexed() : geometry
  solid.deleteAttribute('uv')
  solid.translate(x, y, z)
  const tone = new THREE.Color(color)
  const count = solid.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let index = 0; index < count; index++) tone.toArray(colors, index * 3)
  solid.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  solid.computeVertexNormals()
  return solid
}

function gable(width: number, depth: number, rise: number, color: string, y: number) {
  const roof = () => {
    const shape = new THREE.Shape()
    shape.moveTo(-width / 2, 0)
    shape.lineTo(width / 2, 0)
    shape.lineTo(0, rise)
    shape.closePath()
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
  }
  return part(roof, color, 0, y, -depth / 2)
}

const builders: Record<LandmarkKind, () => { body: Piece[]; glow: Piece[] }> = {
  lighthouse: () => ({
    body: [
      part(() => new THREE.CylinderGeometry(1.5, 2.3, 5, 14), '#f1ede2', 0, 2.5),
      part(() => new THREE.CylinderGeometry(1.2, 1.5, 3, 14), '#c5483a', 0, 6.5),
      part(() => new THREE.CylinderGeometry(0.95, 1.2, 4, 14), '#f1ede2', 0, 10),
      part(() => new THREE.CylinderGeometry(1.5, 1.5, 0.25, 14), '#3a3f42', 0, 12.1),
      part(() => new THREE.ConeGeometry(1.25, 1.3, 14), '#c5483a', 0, 14.6),
    ],
    glow: [part(() => new THREE.CylinderGeometry(0.85, 0.85, 1.7, 12), '#ffe9a8', 0, 13.1)],
  }),
  turbine: () => {
    const blades: Piece[] = []
    for (let index = 0; index < 3; index++) {
      const blade = () => {
        const sail = new THREE.BoxGeometry(0.5, 13, 0.14)
        sail.translate(0, 6.9, 0)
        return sail.rotateZ((index * Math.PI * 2) / 3 + 0.4)
      }
      blades.push(part(blade, '#f4f4ee', 0, 30, 1.3))
    }
    return {
      body: [
        part(() => new THREE.CylinderGeometry(0.55, 1.05, 30, 12), '#eceee9', 0, 15),
        part(() => new THREE.BoxGeometry(1.1, 1.1, 3), '#e2e5e0', 0, 30, 0.2),
        part(() => new THREE.SphereGeometry(0.6, 10, 8), '#d5d9d4', 0, 30, 1.4),
        ...blades,
      ],
      glow: [],
    }
  },
  mast: () => ({
    body: [
      part(() => new THREE.CylinderGeometry(0.16, 0.34, 34, 6), '#c9cdc9', 0, 17),
      part(() => new THREE.CylinderGeometry(0.7, 0.7, 0.12, 8), '#b8473b', 0, 22),
      part(() => new THREE.CylinderGeometry(0.55, 0.55, 0.12, 8), '#b8473b', 0, 29),
      part(() => new THREE.BoxGeometry(2.4, 2.2, 2.4), '#8f9690', 3, 1.1),
    ],
    glow: [part(() => new THREE.SphereGeometry(0.32, 8, 6), '#ff5a48', 0, 34.2)],
  }),
  cabin: () => ({
    body: [
      part(() => new THREE.BoxGeometry(5.2, 2.6, 4.2), '#8a6a4b', 0, 1.3),
      gable(6, 4.8, 1.9, '#4f5a55', 2.6),
      part(() => new THREE.BoxGeometry(0.7, 2.2, 0.7), '#77736c', 1.5, 3.9, -0.9),
      part(() => new THREE.BoxGeometry(1, 1.9, 0.12), '#3c2f25', -1.1, 0.95, 2.12),
    ],
    glow: [part(() => new THREE.BoxGeometry(1.1, 0.9, 0.1), '#ffd98a', 1.2, 1.6, 2.13)],
  }),
  barn: () => ({
    body: [
      part(() => new THREE.BoxGeometry(8, 4.2, 6), '#a23b30', 0, 2.1),
      gable(8.8, 6.6, 3, '#55504a', 4.2),
      part(() => new THREE.BoxGeometry(2.6, 3, 0.14), '#f1ede2', 0, 1.5, 3.03),
      part(() => new THREE.CylinderGeometry(1.5, 1.5, 7, 12), '#d8d6cd', 6.2, 3.5),
      part(() => new THREE.ConeGeometry(1.6, 1.4, 12), '#8d9189', 6.2, 7.7),
    ],
    glow: [],
  }),
  tower: () => {
    const legs = [
      [1.5, 1.5],
      [-1.5, 1.5],
      [1.5, -1.5],
      [-1.5, -1.5],
    ].map(([x, z]) =>
      part(() => new THREE.CylinderGeometry(0.14, 0.18, 9, 6), '#7d776c', x, 4.5, z),
    )
    return {
      body: [
        ...legs,
        part(() => new THREE.CylinderGeometry(2.5, 2.3, 3.4, 16), '#c9c2b1', 0, 10.7),
        part(() => new THREE.ConeGeometry(2.7, 1.3, 16), '#8f7a62', 0, 13.05),
        part(() => new THREE.CylinderGeometry(0.2, 0.2, 9, 6), '#7d776c', 0, 4.5),
      ],
      glow: [],
    }
  },
  lookout: () => {
    const legs = [
      [1.4, 1.4],
      [-1.4, 1.4],
      [1.4, -1.4],
      [-1.4, -1.4],
    ].map(([x, z]) => part(() => new THREE.BoxGeometry(0.22, 11, 0.22), '#6f563d', x, 5.5, z))
    return {
      body: [
        ...legs,
        part(() => new THREE.BoxGeometry(4.4, 0.25, 4.4), '#7b6146', 0, 11),
        part(() => new THREE.BoxGeometry(3.4, 2.3, 3.4), '#8d6f4e', 0, 12.3),
        gable(4.6, 4.6, 1.3, '#3f4b44', 13.45),
        part(() => new THREE.BoxGeometry(3, 0.16, 0.16), '#6f563d', 0, 5.5, 1.4),
        part(() => new THREE.BoxGeometry(0.16, 0.16, 3), '#6f563d', 1.4, 7.5, 0),
      ],
      glow: [part(() => new THREE.BoxGeometry(3.45, 0.9, 3.45), '#ffe2a6', 0, 12.5)],
    }
  },
  cairn: () => ({
    body: [
      part(() => new THREE.DodecahedronGeometry(1.1, 0), '#8c8a83', 0, 0.7),
      part(() => new THREE.DodecahedronGeometry(0.85, 0), '#9a978f', 0.15, 1.9),
      part(() => new THREE.DodecahedronGeometry(0.62, 0), '#84827c', -0.1, 2.9),
      part(() => new THREE.DodecahedronGeometry(0.42, 0), '#a19e96', 0.05, 3.65),
      part(() => new THREE.DodecahedronGeometry(0.26, 0), '#8c8a83', 0, 4.15),
    ],
    glow: [],
  }),
}

function* settledSteps(
  pieces: readonly Piece[],
  landmark: Landmark,
  anchor: number,
): Steps<THREE.BufferGeometry | null> {
  if (!pieces.length) return null
  const parts: THREE.BufferGeometry[] = []
  for (const piece of pieces) {
    yield
    parts.push(piece())
  }
  const merged = yield* mergeSteps(parts)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('Landmark geometry could not be merged')
  yield
  merged.rotateY(landmark.yaw)
  merged.translate(landmark.x, landmark.height - 0.15, anchor - landmark.s)
  return merged
}

export function* landmarkSteps(
  landmark: Landmark,
  anchor: number,
): Steps<{ body: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }> {
  const built = builders[landmark.kind]()
  return {
    body: yield* settledSteps(built.body, landmark, anchor),
    glow: yield* settledSteps(built.glow, landmark, anchor),
  }
}

export function landmarkGeometry(landmark: Landmark, anchor: number) {
  return finished(landmarkSteps(landmark, anchor))
}
