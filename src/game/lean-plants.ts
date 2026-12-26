import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import * as THREE from 'three'

export const leanSteps = {
  lines: 1700,
  sizes: [50, 14, 7, 4.5],
  crowd: [1, 3, 4, 3, 2],
  slip: 0.5,
  leafSlip: 0.9,
  card: 4.5,
  fewest: 6,
  least: 24,
  spread: 0.5,
  gain: 0.85,
  dot: { solid: 0.02, plant: 0.1 },
} as const

export const leanFocal = leanSteps.lines / 2

export interface PlantStep {
  pixels: number
  geometries: THREE.BufferGeometry[]
}

export const breath = () => new Promise<void>((resolve) => setTimeout(resolve))

export interface Pieces {
  of: Uint32Array
  count: number
}

export function piecesOf(index: ArrayLike<number>, vertices: number): Pieces {
  const root = Uint32Array.from({ length: vertices }, (_, vertex) => vertex)
  const find = (vertex: number) => {
    let at = vertex
    while (root[at] !== at) {
      root[at] = root[root[at] as number] as number
      at = root[at] as number
    }
    return at
  }
  for (let at = 0; at < index.length; at += 3) {
    const first = find(index[at] as number)
    root[find(index[at + 1] as number)] = first
    root[find(index[at + 2] as number)] = first
  }
  const names = new Map<number, number>()
  const of = new Uint32Array(index.length / 3)
  for (let triangle = 0; triangle < of.length; triangle++) {
    const at = find(index[triangle * 3] as number)
    let name = names.get(at)
    if (name === undefined) {
      name = names.size
      names.set(at, name)
    }
    of[triangle] = name
  }
  return { of, count: names.size }
}

interface Piece {
  centre: THREE.Vector3
  size: number
}

function measure(geometry: THREE.BufferGeometry, index: ArrayLike<number>, pieces: Pieces) {
  const position = geometry.getAttribute('position')
  const boxes = Array.from({ length: pieces.count }, () => new THREE.Box3())
  const point = new THREE.Vector3()
  for (let at = 0; at < index.length; at++)
    boxes[pieces.of[Math.floor(at / 3)] as number]?.expandByPoint(
      point.fromBufferAttribute(position, index[at] as number),
    )
  return boxes.map(
    (box): Piece => ({
      centre: box.getCenter(new THREE.Vector3()),
      size: box.getSize(point).length() / Math.SQRT2,
    }),
  )
}

export function spreadOrder(points: readonly THREE.Vector3[]) {
  const order: number[] = []
  if (!points.length) return order
  const middle = points
    .reduce((sum, point) => sum.add(point), new THREE.Vector3())
    .divideScalar(points.length)
  const apart = points.map((point) => point.distanceTo(middle) + 1e6)
  for (let turn = 0; turn < points.length; turn++) {
    let next = 0
    for (let at = 1; at < points.length; at++)
      if ((apart[at] as number) > (apart[next] as number)) next = at
    order.push(next)
    const chosen = points[next] as THREE.Vector3
    for (let at = 0; at < points.length; at++)
      apart[at] = Math.min(apart[at] as number, chosen.distanceTo(points[at] as THREE.Vector3))
    apart[next] = Number.NEGATIVE_INFINITY
  }
  return order
}

function compact(geometry: THREE.BufferGeometry, index: Uint32Array) {
  const [remap, count] = MeshoptSimplifier.compactMesh(index)
  const lean = new THREE.BufferGeometry()
  for (const [name, source] of Object.entries(geometry.attributes)) {
    const attribute = source as THREE.BufferAttribute
    const size = attribute.itemSize
    const values = new (attribute.array.constructor as new (length: number) => THREE.TypedArray)(
      count * size,
    )
    for (let vertex = 0; vertex < remap.length; vertex++) {
      const to = remap[vertex] as number
      if (to === 0xffffffff) continue
      for (let part = 0; part < size; part++)
        values[to * size + part] = attribute.array[vertex * size + part] as number
    }
    lean.setAttribute(name, new THREE.BufferAttribute(values, size, attribute.normalized))
  }
  lean.setIndex(new THREE.BufferAttribute(Uint16Array.from(index), 1))
  return lean
}

function simplified(geometry: THREE.BufferGeometry, wanted: number, slip: number) {
  const index = geometry.index as THREE.BufferAttribute
  const [kept] = MeshoptSimplifier.simplify(
    Uint32Array.from(index.array),
    geometry.getAttribute('position').array as Float32Array,
    3,
    Math.min(index.count, wanted * 3),
    slip,
    ['ErrorAbsolute'],
  )
  return kept
}

function thinned(geometry: THREE.BufferGeometry, pieces: Pieces, cards: Piece[], keep: number) {
  const index = (geometry.index as THREE.BufferAttribute).array
  const order = spreadOrder(cards.map(({ centre }) => centre))
  const kept = new Uint8Array(pieces.count)
  const wanted = Math.min(pieces.count, Math.max(leanSteps.fewest, Math.ceil(pieces.count * keep)))
  for (const piece of order.slice(0, wanted)) kept[piece] = 1
  const chosen: number[] = []
  const owner = new Int32Array(geometry.getAttribute('position').count).fill(-1)
  for (let triangle = 0; triangle < pieces.of.length; triangle++) {
    const piece = pieces.of[triangle] as number
    if (!kept[piece]) continue
    for (let corner = 0; corner < 3; corner++) {
      const vertex = index[triangle * 3 + corner] as number
      owner[vertex] = piece
      chosen.push(vertex)
    }
  }
  const grown = geometry.clone()
  const position = grown.getAttribute('position')
  const growth = (pieces.count / wanted) ** leanSteps.spread
  const box = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute)
  const middle = box.getCenter(new THREE.Vector3())
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5)
  const mean = cards.reduce((sum, { size }) => sum + size, 0) / cards.length / 2
  const drawn = (reach: number) => {
    const room = Math.max(reach - mean, reach * 0.2)
    return Math.max(0.3, Math.min(1, (reach - mean * growth) / room))
  }
  const pull = new THREE.Vector3(drawn(half.x), drawn(half.y), drawn(half.z))
  const point = new THREE.Vector3()
  const seat = new THREE.Vector3()
  for (let vertex = 0; vertex < position.count; vertex++) {
    const card = cards[owner[vertex] as number]
    if (!card) continue
    seat.copy(card.centre).sub(middle).multiply(pull).add(middle)
    point.fromBufferAttribute(position, vertex).sub(card.centre).multiplyScalar(growth).add(seat)
    position.setXYZ(vertex, point.x, point.y, point.z)
  }
  grown.setIndex(new THREE.BufferAttribute(Uint32Array.from(chosen), 1))
  return { grown, wanted }
}

export function leaner(
  geometry: THREE.BufferGeometry,
  span: number,
  pixels: number,
  solid = false,
) {
  const index = geometry.index
  if (!index || index.count / 3 <= leanSteps.least) return geometry
  const pixel = span / pixels
  const slip = pixel * leanSteps.slip
  const pieces = piecesOf(index.array, geometry.getAttribute('position').count)
  if (solid || pieces.count < leanSteps.fewest * 2) {
    const kept = simplified(geometry, 4, slip)
    return kept.length < index.count ? compact(geometry, kept) : geometry
  }
  const cards = measure(geometry, index.array, pieces)
  const mean = cards.reduce((sum, { size }) => sum + size, 0) / cards.length
  const keep = Math.min(1, (mean / pixel / leanSteps.card) ** 2)
  const { grown, wanted } = thinned(geometry, pieces, cards, keep)
  return compact(grown, simplified(grown, wanted * 2, pixel * leanSteps.leafSlip))
}

const trianglesOf = (geometries: readonly THREE.BufferGeometry[]) =>
  geometries.reduce((sum, { index }) => sum + (index?.count ?? 0) / 3, 0)

export function shapeStep(
  parts: readonly { geometry: THREE.BufferGeometry; solid?: boolean }[],
  span: number,
  pixels: number,
): PlantStep {
  return {
    pixels,
    geometries: parts.map(({ geometry, solid }) => leaner(geometry, span, pixels, solid)),
  }
}

function costOf(full: number, steps: readonly PlantStep[]) {
  return leanSteps.crowd.reduce((sum, crowd, band) => {
    const below = leanSteps.sizes[band - 1] ?? Number.POSITIVE_INFINITY
    const shown = steps.filter(({ pixels }) => pixels >= below).at(-1)
    return sum + crowd * (shown ? trianglesOf(shown.geometries) : full)
  }, 0)
}

export function bestSteps(
  parts: readonly { geometry: THREE.BufferGeometry }[],
  steps: readonly PlantStep[],
): readonly PlantStep[] {
  const own = new Set(parts.map(({ geometry }) => geometry))
  const full = trianglesOf([...own])
  let kept: readonly PlantStep[] = []
  const compare = (sets: readonly (readonly PlantStep[])[]) => {
    const [least] = [...sets].sort((a, b) => costOf(full, a) - costOf(full, b))
    if (least && costOf(full, least) < costOf(full, kept) * leanSteps.gain) kept = least
  }
  compare(steps.map((step) => [step]))
  compare(steps.flatMap((step, index) => steps.slice(index + 1).map((other) => [step, other])))
  for (const step of steps)
    if (!kept.includes(step))
      for (const geometry of step.geometries) if (!own.has(geometry)) geometry.dispose()
  return kept
}

export function coarseCopy(
  geometry: THREE.BufferGeometry,
  span: number,
  size: number,
  solid = false,
) {
  return leaner(geometry, span, size / leanSteps.dot[solid ? 'solid' : 'plant'], solid)
}
