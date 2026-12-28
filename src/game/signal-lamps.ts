import * as THREE from 'three'
import type { BrakeType } from './brakes'
import { lampKind, rampLamp } from './lamp-glow'
import { lensSpots } from './lamp-glows'
import type { VehicleModel } from './model'
import { reflectSkyline } from './skyline'

export const signalLook = {
  turn: { glass: '#c0540a', light: '#ff7a10', level: 7 },
  reverse: { glass: '#d8dcdc', light: '#fff4e2', level: 3.2 },
  lift: 0.002,
  shown: 0.01,
  outer: 0.72,
  inner: 0.28,
  middle: 0.3,
} as const

type Span = readonly [from: number, to: number]
type Corner = [side: -1 | 1, end: -1 | 1]
type Part = THREE.Mesh<THREE.BufferGeometry, THREE.Material>

const corners: Corner[] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
]

function trim(face: THREE.Vector3[], limit: number, sign: number) {
  const kept: THREE.Vector3[] = []
  for (const [index, from] of face.entries()) {
    const to = face[(index + 1) % face.length] ?? from
    const before = (from.x - limit) * sign
    const after = (to.x - limit) * sign
    if (before >= 0) kept.push(from)
    if (before * after < 0) kept.push(from.clone().lerp(to, before / (before - after)))
  }
  return kept
}

function facesOf(part: Part, frame: THREE.Matrix4) {
  const place = frame.clone().multiply(part.matrixWorld)
  const mirrored = place.determinant() < 0
  const position = part.geometry.getAttribute('position')
  const index = part.geometry.getIndex()
  const count = index?.count ?? position.count
  const faces: THREE.Vector3[][] = []
  for (let at = 0; at + 2 < count; at += 3) {
    const face = [0, 1, 2].map((step) =>
      new THREE.Vector3()
        .fromBufferAttribute(position, index ? index.getX(at + step) : at + step)
        .applyMatrix4(place),
    )
    faces.push(mirrored ? face.reverse() : face)
  }
  return faces
}

function patch(faces: THREE.Vector3[][], [side, end]: Corner, span: Span | null) {
  const position: number[] = []
  const normals: number[] = []
  const flat = new THREE.Triangle()
  const normal = new THREE.Vector3()
  for (const whole of faces) {
    const depth = whole.reduce((sum, point) => sum + point.z, 0)
    if (depth * end <= 0) continue
    let face = trim(whole, 0, side)
    if (span) {
      face = trim(face, span[0] * side, side)
      face = trim(face, span[1] * side, -side)
    }
    for (let at = 1; at + 1 < face.length; at++) {
      const [a, b, c] = [face[0], face[at], face[at + 1]]
      if (!a || !b || !c || flat.set(a, b, c).getArea() < 1e-9) continue
      flat.getNormal(normal)
      for (const point of [a, b, c]) {
        position.push(
          point.x + normal.x * signalLook.lift,
          point.y + normal.y * signalLook.lift,
          point.z + normal.z * signalLook.lift,
        )
        normals.push(normal.x, normal.y, normal.z)
      }
    }
  }
  if (!position.length) return null
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  return geometry
}

function reachOf(faces: THREE.Vector3[][], [side, end]: Corner): Span | null {
  let low = Number.POSITIVE_INFINITY
  let high = 0
  for (const face of faces)
    for (const point of trim(face, 0, side)) {
      if (point.z * end <= 0) continue
      low = Math.min(low, point.x * side)
      high = Math.max(high, point.x * side)
    }
  if (high <= 0) return null
  return [low < 0.05 ? high * signalLook.middle : low, high]
}

function share([low, high]: Span, from: number, to: number): Span {
  return [low + (high - low) * from, low + (high - low) * to]
}

export function signalPatches(model: VehicleModel, reverses = true) {
  const exterior = model.exterior ?? model.group
  const shown = exterior.visible
  exterior.visible = true
  exterior.updateMatrixWorld(true)
  const frame = exterior.matrixWorld.clone().invert()
  const amber: THREE.Vector3[][] = []
  const clear: THREE.Vector3[][] = []
  const lamps: THREE.Vector3[][] = []
  const lit = new Set<unknown>([Reflect.get(model, 'brake'), Reflect.get(model, 'lights')])
  lit.delete(undefined)
  exterior.traverseVisible((part) => {
    if (!(part instanceof THREE.Mesh) || Array.isArray(part.material)) return
    const { name } = part.material
    if (name === 'lens_amber') amber.push(...facesOf(part, frame))
    else if (name === 'lens_clear') clear.push(...facesOf(part, frame))
    else if (
      lit.has(part.material) ||
      (/^(Headlights|Taillights)/.test(part.name) && name !== 'lens_smoke')
    )
      lamps.push(...facesOf(part, frame))
  })
  exterior.visible = shown
  const turns = corners.map((corner) => {
    const own = patch(amber, corner, null) ?? (corner[1] < 0 ? patch(clear, corner, null) : null)
    const span = own ? null : reachOf(lamps, corner)
    return own ?? (span && patch(lamps, corner, share(span, signalLook.outer, 1)))
  })
  const backs = !reverses
    ? []
    : corners.slice(2).map((corner) => {
        const own = patch(clear, corner, null)
        const span = own ? null : reachOf(lamps, corner)
        if (own || !span) return own
        for (const from of [0, signalLook.inner, signalLook.inner * 2]) {
          const found = patch(lamps, corner, share(span, from, from + signalLook.inner))
          if (found) return found
        }
        return null
      })
  return { turns, backs, heads: lensSpots(lamps, -1), tails: lensSpots(lamps, 1) }
}

function middleOf(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox()
  return (geometry.boundingBox ?? new THREE.Box3()).getCenter(new THREE.Vector3()).toArray()
}

function lens(look: { glass: string; light: string }) {
  const material = new THREE.MeshStandardMaterial({
    name: 'lens_signal',
    color: look.glass,
    roughness: 0.12,
    emissive: look.light,
    emissiveIntensity: 0,
  })
  reflectSkyline(material, 1.2, 0.08)
  return material
}

export class SignalLamps {
  group = new THREE.Group()
  private amber = [lens(signalLook.turn), lens(signalLook.turn)] as const
  private white = lens(signalLook.reverse)
  private turns: (THREE.Mesh | null)[] = []
  private backs: (THREE.Mesh | null)[] = []
  private levels = [0, 0, 0]
  private kind = lampKind('disc')

  fit(model: VehicleModel, brakes: BrakeType, reverses = true) {
    this.clear()
    this.kind = lampKind(brakes)
    for (const light of model.group.children)
      if (light instanceof THREE.SpotLight)
        light.userData.kind = model.lampGlows ? 'led' : this.kind
    const { turns, backs, heads, tails } = signalPatches(model, reverses)
    const hang = (geometry: THREE.BufferGeometry | null, material: THREE.Material) => {
      if (!geometry) return null
      const mesh = new THREE.Mesh(geometry, material)
      mesh.visible = false
      this.group.add(mesh)
      return mesh
    }
    this.turns = turns.map((geometry, index) =>
      hang(geometry, index % 2 ? this.amber[1] : this.amber[0]),
    )
    this.backs = backs.map((geometry) => hang(geometry, this.white))
    ;(model.exterior ?? model.group).add(this.group)
    const [front, rear] = [this.turns.slice(0, 2), this.turns.slice(2)].map((pair) => {
      const spots = pair.flatMap((mesh) => (mesh ? [middleOf(mesh.geometry)] : []))
      return spots.length ? spots : undefined
    })
    return [front, rear, heads, tails]
  }

  update(
    blinkers: readonly [number, number],
    reversing: boolean,
    heads: readonly [number, number],
    tails: readonly [number, number],
    dt: number,
  ) {
    const { levels, kind, amber, white, turns, backs } = this
    for (let side = 0; side < 2; side++) {
      const level = rampLamp(levels[side] ?? 0, (blinkers[side] ?? 0) > 0, kind, dt)
      levels[side] = level
      const material = side ? amber[1] : amber[0]
      material.emissiveIntensity = level * signalLook.turn.level
      const front = turns[side]
      const rear = turns[side + 2]
      if (front) front.visible = level * (heads[side] ?? 1) > signalLook.shown
      if (rear) rear.visible = level * (tails[side] ?? 1) > signalLook.shown
    }
    const back = rampLamp(levels[2] ?? 0, reversing, kind, dt)
    levels[2] = back
    white.emissiveIntensity = back * signalLook.reverse.level
    for (let side = 0; side < 2; side++) {
      const lamp = backs[side]
      if (lamp) lamp.visible = back * (tails[side] ?? 1) > signalLook.shown
    }
  }

  private clear() {
    this.group.removeFromParent()
    for (const mesh of [...this.turns, ...this.backs]) mesh?.geometry.dispose()
    this.group.clear()
    this.levels.fill(0)
  }

  dispose() {
    this.clear()
    for (const material of [...this.amber, this.white]) material.dispose()
  }
}
