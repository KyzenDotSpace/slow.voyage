import * as THREE from 'three'

type Point = readonly [number, number, number]

export interface LampGlow {
  at: Point
  aim: Point
  lamp: number
  size: number
  strength: number
}

export const turnLamps = { front: 2, rear: 3 } as const

export const turnStrip = { points: 24, size: 0.34, strength: 0.08, outward: 0.4 } as const

export const lensLook = {
  facing: 0.35,
  weld: 0.03,
  gap: 0.02,
  least: 0.15,
  bar: 0.5,
  single: 0.12,
} as const

interface Lens {
  box: THREE.Box3
  middle: THREE.Vector3
  area: number
}

function lensesOf(faces: readonly THREE.Vector3[][], end: -1 | 1, facing: number) {
  const parents: number[] = []
  const rootOf = (at: number): number => {
    let root = at
    while (parents[root] !== root) root = parents[root] ?? root
    parents[at] = root
    return root
  }
  const cells = new Map<string, number>()
  const flat = new THREE.Triangle()
  const normal = new THREE.Vector3()
  const found: (Lens & { cell: number })[] = []
  for (const [a, b, c] of faces) {
    if (!a || !b || !c || (a.z + b.z + c.z) * end <= 0) continue
    const area = flat.set(a, b, c).getArea()
    if (area < 1e-9 || flat.getNormal(normal).z * end < facing) continue
    let cell = -1
    for (const point of [a, b, c]) {
      const key = [point.x, point.y, point.z]
        .map((value) => Math.round(value / lensLook.weld))
        .join()
      const own = cells.get(key) ?? parents.push(parents.length) - 1
      cells.set(key, own)
      if (cell < 0) cell = rootOf(own)
      else parents[rootOf(own)] = cell
    }
    const middle = flat.getMidpoint(new THREE.Vector3()).multiplyScalar(area)
    found.push({ box: new THREE.Box3().setFromPoints([a, b, c]), middle, area, cell })
  }
  const lenses = new Map<number, Lens>()
  for (const { box, middle, area, cell } of found) {
    const root = rootOf(cell)
    const lens = lenses.get(root)
    if (!lens) lenses.set(root, { box, middle, area })
    else {
      lens.box.union(box)
      lens.middle.add(middle)
      lens.area += area
    }
  }
  const merged: Lens[] = []
  const wide = new THREE.Box3()
  for (let lens of lenses.values()) {
    for (let at = 0; at < merged.length; at++) {
      const other = merged[at] as Lens
      if (!wide.copy(other.box).expandByScalar(lensLook.gap).intersectsBox(lens.box)) continue
      lens = {
        box: lens.box.clone().union(other.box),
        middle: lens.middle.clone().add(other.middle),
        area: lens.area + other.area,
      }
      merged.splice(at, 1)
      at = -1
    }
    merged.push(lens)
  }
  return merged
}

export function lensSpots(faces: readonly THREE.Vector3[][], end: -1 | 1) {
  const outward = lensesOf(faces, end, lensLook.facing)
  const lenses = outward.length ? outward : lensesOf(faces, end, -1)
  const most = Math.max(0, ...lenses.map(({ area }) => area))
  const large = lenses.filter(({ area }) => area >= most * lensLook.least)
  const across = ({ box }: Lens) => box.min.x < -0.01 && box.max.x > 0.01
  const sided = large.filter((lens) => !across(lens))
  const roof = Math.max(...sided.map(({ box }) => box.max.y))
  const spots = large
    .filter((lens) => !sided.length || !across(lens) || lens.box.min.y < roof)
    .flatMap(({ box, middle, area }): Point[] => {
      const { x, y, z } = middle.clone().divideScalar(area)
      const width = box.max.x - box.min.x
      if (!(box.min.x < -0.01 && box.max.x > 0.01)) return [[x, y, z]]
      if (width < lensLook.bar) return [[Math.abs(x) < lensLook.single ? 0 : x, y, z]]
      return [
        [box.min.x + width / 4, y, z],
        [box.max.x - width / 4, y, z],
      ]
    })
  return spots.length ? spots : undefined
}

function selfLit(shell: THREE.Object3D) {
  let lit = false
  shell.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material.name === 'lens_blade') lit = true
  })
  return lit
}

function amberCorners(shell: THREE.Object3D, frame: THREE.Object3D) {
  const toFrame = frame.matrixWorld.clone().invert()
  const corners = new Map<string, THREE.Triangle[]>()
  shell.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || part.material.name !== 'lens_amber') return
    const placement = toFrame.clone().multiply(part.matrixWorld)
    const position = part.geometry.getAttribute('position')
    const index = part.geometry.getIndex()
    const point = (at: number) =>
      new THREE.Vector3()
        .fromBufferAttribute(position, index ? index.getX(at) : at)
        .applyMatrix4(placement)
    for (let at = 0; at < (index?.count ?? position.count); at += 3) {
      const face = new THREE.Triangle(point(at), point(at + 1), point(at + 2))
      const middle = face.getMidpoint(new THREE.Vector3())
      const key = `${Math.sign(middle.x)} ${Math.sign(middle.z)}`
      corners.set(key, [...(corners.get(key) ?? []), face])
    }
  })
  return [...corners.values()]
}

function centreLine(faces: THREE.Triangle[], points: number) {
  const edges = faces.flatMap(({ a, b, c }) => [
    [a, b],
    [b, c],
    [c, a],
  ]) as [THREE.Vector3, THREE.Vector3][]
  const across = faces.flatMap(({ a, b, c }) => [a.x, b.x, c.x])
  const from = Math.min(...across)
  const width = Math.max(...across) - from
  return Array.from({ length: points }, (_, step) => {
    const x = from + ((step + 0.5) / points) * width
    const cuts = edges
      .filter(([start, end]) => (start.x - x) * (end.x - x) < 0)
      .map(([start, end]) => start.clone().lerp(end, (x - start.x) / (end.x - start.x)))
    return new THREE.Box3().setFromPoints(cuts).getCenter(new THREE.Vector3())
  })
}

export function lampGlows(shell: THREE.Object3D, frame: THREE.Object3D): LampGlow[] | undefined {
  if (!selfLit(shell)) return undefined
  const { points, size, strength, outward } = turnStrip
  return amberCorners(shell, frame).flatMap((faces) =>
    centreLine(faces, points).map((at) => ({
      at: at.toArray(),
      aim: new THREE.Vector3(Math.sign(at.x) * outward, 0, Math.sign(at.z)).normalize().toArray(),
      lamp: at.z > 0 ? turnLamps.rear : turnLamps.front,
      size,
      strength,
    })),
  )
}
