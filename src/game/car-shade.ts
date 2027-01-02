import * as THREE from 'three'
import type { VehicleModel } from './model'
import { shadowLayer } from './shadow-layer'

const sides = [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide] as const

const shades = new Map<THREE.Side, THREE.Material>(
  sides.map((side) => [side, new THREE.MeshBasicMaterial({ side })]),
)

interface Outline {
  frame: THREE.Object3D
  side: THREE.Side
  parts: THREE.Mesh[]
}

function movingPieces({ wheels, helmet, cabinSteering }: VehicleModel) {
  const pieces = new Set<THREE.Object3D>()
  for (const wheel of wheels) pieces.add(wheel).add(wheel.parent ?? wheel)
  if (helmet) pieces.add(helmet)
  if (cabinSteering) pieces.add(cabinSteering)
  return pieces
}

function solidSide(part: THREE.Mesh) {
  const { material, geometry, customDepthMaterial } = part
  const { start, count } = geometry.drawRange
  if (
    Array.isArray(material) ||
    part instanceof THREE.InstancedMesh ||
    part instanceof THREE.SkinnedMesh ||
    customDepthMaterial ||
    !material.visible ||
    material.alphaTest > 0 ||
    material.alphaToCoverage ||
    material.shadowSide !== null ||
    start > 0 ||
    count !== Number.POSITIVE_INFINITY
  )
    return null
  return material.side
}

function outlinesOf(model: VehicleModel) {
  const root = model.exterior ?? model.group
  const moving = movingPieces(model)
  const outlines = new Map<string, Outline>()
  const visit = (node: THREE.Object3D, parent: THREE.Object3D) => {
    if (!node.visible) return
    const frame = moving.has(node) ? node : parent
    if (node instanceof THREE.Mesh && node.castShadow && node.layers.isEnabled(0)) {
      const side = solidSide(node)
      const key = `${frame.id} ${side}`
      const known = outlines.get(key)
      if (known) known.parts.push(node)
      else if (side !== null) outlines.set(key, { frame, side, parts: [node] })
    }
    for (const child of node.children) visit(child, frame)
  }
  visit(root, root)
  return [...outlines.values()].filter(({ parts }) => parts.length > 1)
}

function pointsOf(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const { array, count, itemSize, normalized } = position
  if (array instanceof Float32Array && itemSize === 3 && !normalized && !('data' in position))
    return array
  const points = new Float32Array(count * 3)
  for (let at = 0; at < count; at++) {
    points[at * 3] = position.getX(at)
    points[at * 3 + 1] = position.getY(at)
    points[at * 3 + 2] = position.getZ(at)
  }
  return points
}

function layPart(
  { geometry }: THREE.Mesh,
  place: THREE.Matrix4,
  positions: THREE.TypedArray,
  index: THREE.TypedArray,
  from: number,
  to: number,
) {
  const [a, b, c, , d, e, f, , g, h, i, , j, k, l] = place.elements
  const source = pointsOf(geometry)
  const offset = from * 3
  for (let at = 0; at < source.length; at += 3) {
    const x = source[at] as number
    const y = source[at + 1] as number
    const z = source[at + 2] as number
    positions[offset + at] = a * x + d * y + g * z + j
    positions[offset + at + 1] = b * x + e * y + h * z + k
    positions[offset + at + 2] = c * x + f * y + i * z + l
  }
  const order = geometry.index?.array
  const count = order?.length ?? source.length / 3
  const [first, last] = place.determinant() < 0 ? [2, 0] : [0, 2]
  for (let at = 0; at < count; at += 3) {
    index[to + at] = from + (order ? (order[at + first] as number) : at + first)
    index[to + at + 1] = from + (order ? (order[at + 1] as number) : at + 1)
    index[to + at + 2] = from + (order ? (order[at + last] as number) : at + last)
  }
}

function joining({ frame, parts }: Outline) {
  const inverse = frame.matrixWorld.clone().invert()
  const places: { part: THREE.Mesh; place: THREE.Matrix4; from: number; to: number }[] = []
  let points = 0
  let corners = 0
  for (const part of parts) {
    const { count } = part.geometry.getAttribute('position')
    const place = inverse.clone().multiply(part.matrixWorld)
    places.push({ part, place, from: points, to: corners })
    points += count
    corners += part.geometry.index?.count ?? count
  }
  const positions = new Float32Array(points * 3)
  const index = points > 65535 ? new Uint32Array(corners) : new Uint16Array(corners)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  const jobs = places.map(
    ({ part, place, from, to }) =>
      () =>
        layPart(part, place, positions, index, from, to),
  )
  return { geometry, jobs: [...jobs, () => geometry.computeBoundingSphere()] }
}

export function joinShade(model: VehicleModel) {
  model.group.updateMatrixWorld(true)
  const group = new THREE.Group()
  const jobs: (() => void)[] = []
  const outlines = outlinesOf(model).map((outline) => {
    const shape = joining(outline)
    jobs.push(...shape.jobs)
    const mesh = new THREE.Mesh(shape.geometry, shades.get(outline.side))
    mesh.name = 'car-shade'
    mesh.castShadow = true
    mesh.layers.set(shadowLayer)
    group.add(mesh)
    return { ...outline, mesh }
  })
  return {
    group,
    jobs,
    wear() {
      for (const { frame, parts, mesh } of outlines) {
        for (const part of parts) part.castShadow = false
        frame.add(mesh)
      }
    },
    dispose() {
      for (const { mesh } of outlines) mesh.geometry.dispose()
    },
  }
}
