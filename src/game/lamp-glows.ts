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
