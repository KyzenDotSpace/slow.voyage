import * as THREE from 'three'

export interface Part {
  name: string
  geometry: THREE.BufferGeometry
  matrix?: THREE.Matrix4
  twoSided?: boolean
  material?: string
}

interface Face {
  part: number
  points: THREE.Vector3[]
  normal: THREE.Vector3
  color: number[]
}

export interface Clash {
  a: string
  b: string
  gap: number
  area: number
  at: THREE.Vector3
  facing: 'up' | 'down' | 'side'
  contrast: number
  tones: string
}

export const planeRule = { gap: 0.02, tilt: 0.995 } as const

function facesOf(parts: readonly Part[]) {
  const faces: Face[] = []
  for (const [part, { geometry, matrix }] of parts.entries()) {
    const position = geometry.getAttribute('position')
    if (!position) continue
    const color = geometry.getAttribute('color')
    const index = geometry.getIndex()
    const corner = (at: number) => (index ? index.getX(at) : at)
    const count = index?.count ?? position.count
    for (let at = 0; at + 2 < count; at += 3) {
      const ids = [corner(at), corner(at + 1), corner(at + 2)]
      const points = ids.map((id) => {
        const point = new THREE.Vector3().fromBufferAttribute(position, id)
        return matrix ? point.applyMatrix4(matrix) : point
      })
      const [a, b, c] = points as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
      const normal = b.clone().sub(a).cross(c.clone().sub(a))
      if (normal.length() < 1e-8) continue
      const tone = color
        ? [0, 1, 2].map(
            (channel) => ids.reduce((sum, id) => sum + color.getComponent(id, channel), 0) / 3,
          )
        : []
      faces.push({ part, points, normal: normal.normalize(), color: tone })
    }
  }
  return faces
}

type Flat = [number, number]

function overlap(first: Flat[], second: Flat[]) {
  const turn =
    ((second[1] as Flat)[0] - (second[0] as Flat)[0]) *
      ((second[2] as Flat)[1] - (second[0] as Flat)[1]) -
    ((second[1] as Flat)[1] - (second[0] as Flat)[1]) *
      ((second[2] as Flat)[0] - (second[0] as Flat)[0])
  let shape = first
  for (let edge = 0; edge < 3 && shape.length; edge++) {
    const from = second[edge] as Flat
    const to = second[(edge + 1) % 3] as Flat
    const side = (point: Flat) =>
      ((to[0] - from[0]) * (point[1] - from[1]) - (to[1] - from[1]) * (point[0] - from[0])) *
      Math.sign(turn)
    const kept: Flat[] = []
    for (const [at, point] of shape.entries()) {
      const next = shape[(at + 1) % shape.length] as Flat
      const here = side(point)
      const there = side(next)
      if (here >= 0) kept.push(point)
      if (here * there < 0) {
        const share = here / (here - there)
        kept.push([
          point[0] + (next[0] - point[0]) * share,
          point[1] + (next[1] - point[1]) * share,
        ])
      }
    }
    shape = kept
  }
  let area = 0
  let x = 0
  let y = 0
  for (const [at, point] of shape.entries()) {
    const next = shape[(at + 1) % shape.length] as Flat
    area += point[0] * next[1] - next[0] * point[1]
    x += point[0]
    y += point[1]
  }
  return { area: Math.abs(area) / 2, x: x / shape.length, y: y / shape.length }
}

export function clashes(parts: readonly Part[], cell: number, least: number) {
  const faces = facesOf(parts)
  const grid = new Map<string, number[]>()
  const wide: number[] = []
  const box = new THREE.Box3()
  for (const [id, face] of faces.entries()) {
    box.setFromPoints(face.points).expandByScalar(planeRule.gap)
    const low = box.min.divideScalar(cell).floor()
    const high = box.max.divideScalar(cell).floor()
    const cells = (high.x - low.x + 1) * (high.y - low.y + 1) * (high.z - low.z + 1)
    if (cells > 4000) {
      wide.push(id)
      continue
    }
    const plane = face.points[0]?.dot(face.normal) ?? 0
    const middle = new THREE.Vector3()
    const slack = (cell * Math.sqrt(3)) / 2 + planeRule.gap
    for (let x = low.x; x <= high.x; x++)
      for (let y = low.y; y <= high.y; y++)
        for (let z = low.z; z <= high.z; z++) {
          middle.set(x + 0.5, y + 0.5, z + 0.5).multiplyScalar(cell)
          if (Math.abs(middle.dot(face.normal) - plane) > slack) continue
          const key = `${x},${y},${z}`
          const list = grid.get(key)
          if (list) list.push(id)
          else grid.set(key, [id])
        }
  }
  const found: Clash[] = []
  const seen = new Set<number>()
  const compare = (one: number, two: number) => {
    const first = faces[one] as Face
    const second = faces[two] as Face
    const same = first.part === second.part
    const contrast = Math.max(
      0,
      ...first.color.map((value, channel) => Math.abs(value - (second.color[channel] ?? value))),
    )
    if (same && contrast < 0.02) return
    const turned = first.normal.dot(second.normal)
    const both = parts[first.part]?.twoSided && parts[second.part]?.twoSided
    if (both ? Math.abs(turned) < planeRule.tilt : turned < planeRule.tilt) return
    const origin = first.points[0] as THREE.Vector3
    const reach = second.points.map((point) => first.normal.dot(point.clone().sub(origin)))
    if (Math.min(...reach) > planeRule.gap || Math.max(...reach) < -planeRule.gap) return
    const pair = Math.min(one, two) * faces.length + Math.max(one, two)
    if (seen.has(pair)) return
    seen.add(pair)
    const across = (first.points[1] as THREE.Vector3).clone().sub(origin).normalize()
    const up = first.normal.clone().cross(across)
    const flat = (point: THREE.Vector3): Flat => {
      const from = point.clone().sub(origin)
      return [from.dot(across), from.dot(up)]
    }
    const shared = overlap(first.points.map(flat), second.points.map(flat))
    if (!(shared.area > least)) return
    const at = origin.clone().addScaledVector(across, shared.x).addScaledVector(up, shared.y)
    const gap = Math.abs(second.normal.dot(at.clone().sub(second.points[0] as THREE.Vector3)))
    if (gap > planeRule.gap) return
    const rise = first.normal.y
    found.push({
      a: parts[first.part]?.name ?? '',
      b: parts[second.part]?.name ?? '',
      gap,
      area: shared.area,
      at,
      contrast,
      tones: [first, second].map(({ color }) => `<${color.map((v) => v.toFixed(3))}>`).join(' '),
      facing: rise > 0.7 ? 'up' : rise < -0.7 ? 'down' : 'side',
    })
  }
  for (const list of grid.values())
    for (let one = 0; one < list.length; one++)
      for (let two = one + 1; two < list.length; two++)
        compare(list[one] as number, list[two] as number)
  for (const one of wide)
    for (let two = 0; two < faces.length; two++) if (one !== two) compare(one, two)
  return found
}

export function meshParts(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const parts: Part[] = []
  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh) || mesh instanceof THREE.InstancedMesh) return
    if (/^(Mid|Far)(Wheel)?$/.test(mesh.name)) return
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    parts.push({
      name: [mesh.name, material?.name].filter(Boolean).join(' / ') || material?.type || 'mesh',
      geometry: mesh.geometry,
      matrix: mesh.matrixWorld.clone(),
      twoSided: material?.side === THREE.DoubleSide,
      material: material?.uuid,
    })
  })
  return parts
}
