import * as THREE from 'three'
import { boxCircles, type ObstacleMaterial, type Trunk } from './collision'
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
  drop: number
  yaw: number
}

export const landmarkLayout = {
  spacing: 1500,
  nearest: 70,
  farthest: 250,
  found: 75,
  remembered: 256,
  settle: 0.15,
  buried: 0.25,
  fall: 1.2,
  plinth: { rise: 0.2, reach: 0.12 },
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

type Foot = [x: number, z: number]

function rim(radius: number, count: number, x = 0): Foot[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2
    return [x + Math.cos(angle) * radius, Math.sin(angle) * radius]
  })
}

function floor(width: number, depth: number, x = 0): Foot[] {
  const columns = Math.max(1, Math.ceil(width / 2))
  const rows = Math.max(1, Math.ceil(depth / 2))
  const feet: Foot[] = []
  for (let column = 0; column <= columns; column++)
    for (let row = 0; row <= rows; row++)
      feet.push([x + (column / columns - 0.5) * width, (row / rows - 0.5) * depth])
  return feet
}

const { reach: plinthReach, rise: plinthRise } = landmarkLayout.plinth
const cabinFloor = [5.2 + plinthReach * 2, 4.2 + plinthReach * 2] as const
const barnFloor = [8 + plinthReach * 2, 6 + plinthReach * 2] as const

export const landmarkFeet: Record<LandmarkKind, readonly Foot[]> = {
  lighthouse: rim(2.3, 14),
  turbine: rim(1.05, 8),
  mast: [...rim(0.34, 6), ...floor(2.4, 2.4, 3)],
  cabin: floor(...cabinFloor),
  barn: [...floor(...barnFloor), ...rim(1.5, 8, 6.2)],
  tower: [...floor(3.36, 3.36), ...rim(0.2, 4)],
  lookout: floor(3.02, 3.02),
  cairn: [],
}

const facing: ReadonlySet<LandmarkKind> = new Set(['cabin', 'barn'])

export function landmarkFooting(
  world: World,
  site: { kind: LandmarkKind; x: number; s: number; yaw: number },
  centre: number,
  level: (x: number, s: number) => number = (x, s) => world.surface(x, s).height,
) {
  const cos = Math.cos(site.yaw)
  const sin = Math.sin(site.yaw)
  let low = centre
  let high = centre
  for (const [x, z] of landmarkFeet[site.kind]) {
    const height = level(site.x + cos * x + sin * z, site.s + sin * x - cos * z)
    low = Math.min(low, height)
    high = Math.max(high, height)
  }
  return { height: high, drop: high - low }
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

const corners = (reach: number, radius: number) =>
  [
    [reach, reach],
    [-reach, reach],
    [reach, -reach],
    [-reach, -reach],
  ].map(([x = 0, z = 0]) => ({ x, z, radius }))

const landmarkCircles: Record<LandmarkKind, readonly { x: number; z: number; radius: number }[]> = {
  lighthouse: [{ x: 0, z: 0, radius: 2.3 }],
  turbine: [{ x: 0, z: 0, radius: 1.1 }],
  mast: [{ x: 0, z: 0, radius: 0.36 }, ...boxCircles(2.4, 2.4, 3)],
  cabin: boxCircles(...cabinFloor),
  barn: [...boxCircles(...barnFloor), { x: 6.2, z: 0, radius: 1.5 }],
  tower: [...corners(1.5, 0.2), { x: 0, z: 0, radius: 0.22 }],
  lookout: corners(1.4, 0.16),
  cairn: [{ x: 0, z: 0, radius: 1.1 }],
}

export function landmarkSolids(landmark: Landmark): Trunk[] {
  const cos = Math.cos(landmark.yaw)
  const sin = Math.sin(landmark.yaw)
  const top = landmark.height + landmarkHeights[landmark.kind]
  const material = landmarkMaterials[landmark.kind]
  return landmarkCircles[landmark.kind].map(({ x, z, radius }) => ({
    x: landmark.x + cos * x + sin * z,
    s: landmark.s + sin * x - cos * z,
    radius,
    top,
    material,
  }))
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

interface Remembered {
  key: string
  slots: Map<number, Landmark | null>
  searches: Map<number, Steps<Landmark | null>>
}

let cached: Remembered | null = null

function advanceLandmark(world: World, slot: number, deadline: number) {
  const key = world.course
  if (cached?.key !== key) cached = { key, slots: new Map(), searches: new Map() }
  const { slots, searches } = cached
  const known = slots.get(slot)
  if (known !== undefined) return known
  const search = searches.get(slot) ?? searchLandmark(world, slot)
  searches.set(slot, search)
  for (;;) {
    const step = search.next()
    if (step.done) {
      searches.delete(slot)
      return remember(slots, slot, step.value, landmarkLayout.remembered)
    }
    if (performance.now() >= deadline) return undefined
  }
}

export function prepareLandmarks(world: World, from: number, to: number, deadline: number) {
  const { spacing } = landmarkLayout
  for (let slot = Math.floor(from / spacing); slot <= Math.floor(to / spacing); slot++)
    if (advanceLandmark(world, slot, deadline) === undefined) return false
  return true
}

function* searchLandmark(world: World, slot: number): Steps<Landmark | null> {
  const { landscape, seed } = world.settings
  const pool = landscapeProfiles[landscape].landmarks
  const { spacing, nearest, farthest } = landmarkLayout
  const rng = random(seed * 7919 + Math.imul(slot, 104729) + landscapeIds.indexOf(landscape) * 31)
  const kind = pool[Math.floor(rng() * pool.length)] ?? 'cairn'
  const rough = (x: number, s: number) => world.height(x, s)
  let flattest: { site: Omit<Landmark, 'height' | 'drop'>; drop: number; centre: number } | null =
    null
  for (let attempt = 0; attempt < 14; attempt++) {
    if (attempt) yield
    const s = (slot + 0.25 + rng() * 0.5) * spacing
    const side = rng() > 0.5 ? 1 : -1
    const x = world.road(s).x + side * (nearest + rng() * (farthest - nearest))
    const surface = world.surface(x, s)
    const coastal = kind === 'lighthouse'
    if (surface.height < shoreHeight + 1.2) continue
    if (Math.hypot(surface.slopeX, surface.slopeS) > (coastal ? 0.5 : 0.3)) continue
    if (coastal && attempt < 9 && surface.height > 14) continue
    const turn = rng()
    const yaw = facing.has(kind)
      ? Math.atan2(surface.slopeX, -surface.slopeS) + (turn - 0.5) * 0.7
      : turn * Math.PI * 2
    const site = { id: slot, kind, x, s, yaw }
    const { drop } = landmarkFooting(world, site, world.height(x, s), rough)
    if (!flattest || drop < flattest.drop) flattest = { site, drop, centre: surface.height }
    if (drop <= landmarkLayout.fall) break
  }
  if (!flattest) return null
  yield
  return { ...flattest.site, ...landmarkFooting(world, flattest.site, flattest.centre) }
}

type Piece = () => THREE.BufferGeometry

export function landmarksBetween(world: World, from: number, to: number): Landmark[] {
  const list: Landmark[] = []
  const { spacing } = landmarkLayout
  for (let slot = Math.floor(from / spacing); slot <= Math.floor(to / spacing); slot++) {
    const landmark = advanceLandmark(world, slot, Number.POSITIVE_INFINITY)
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

function plinth([width, depth]: readonly [number, number]) {
  return part(() => new THREE.BoxGeometry(width, plinthRise, depth), '#8b8880', 0, plinthRise / 2)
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
      plinth(cabinFloor),
      part(() => new THREE.BoxGeometry(5.2, 2.6, 4.2), '#8a6a4b', 0, 1.3),
      gable(6, 4.8, 1.9, '#4f5a55', 2.6),
      part(() => new THREE.BoxGeometry(0.7, 2.2, 0.7), '#77736c', 1.5, 3.9, -0.9),
      part(() => new THREE.BoxGeometry(1, 1.9, 0.12), '#3c2f25', -1.1, 0.95 + plinthRise, 2.12),
    ],
    glow: [part(() => new THREE.BoxGeometry(1.1, 0.9, 0.1), '#ffd98a', 1.2, 1.6, 2.13)],
  }),
  barn: () => ({
    body: [
      plinth(barnFloor),
      part(() => new THREE.BoxGeometry(8, 4.2, 6), '#a23b30', 0, 2.1),
      gable(8.8, 6.6, 3, '#55504a', 4.2),
      part(() => new THREE.BoxGeometry(2.6, 3, 0.14), '#f1ede2', 0, 1.5 + plinthRise, 3.03),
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
  base: number | null,
): Steps<THREE.BufferGeometry | null> {
  if (!pieces.length) return null
  const parts: THREE.BufferGeometry[] = []
  for (const piece of pieces) {
    yield
    const part = piece()
    if (base !== null) {
      const position = part.getAttribute('position')
      for (let index = 0; index < position.count; index++)
        if (Math.abs(position.getY(index)) < 0.001) position.setY(index, base)
    }
    parts.push(part)
  }
  const merged = yield* mergeSteps(parts)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('Landmark geometry could not be merged')
  yield
  merged.rotateY(landmark.yaw)
  merged.translate(landmark.x, landmark.height - landmarkLayout.settle, anchor - landmark.s)
  return merged
}

export function* landmarkSteps(
  landmark: Landmark,
  anchor: number,
): Steps<{ body: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }> {
  const built = builders[landmark.kind]()
  const base =
    landmark.kind === 'cairn'
      ? null
      : -landmark.drop - landmarkLayout.buried + landmarkLayout.settle
  return {
    body: yield* settledSteps(built.body, landmark, anchor, base),
    glow: yield* settledSteps(built.glow, landmark, anchor, null),
  }
}

export function landmarkGeometry(landmark: Landmark, anchor: number) {
  return finished(landmarkSteps(landmark, anchor))
}
