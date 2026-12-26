import type * as THREE from 'three'

export const standingLayout = {
  sectors: 12,
  few: 8,
  small: 1.2,
  slight: 1.6,
  outer: 0.6,
  low: { rock: 0.5, wood: 0.03, soft: 0.1 },
  base: 0.06,
  reach: [0.14, 0.28, 0.42],
  large: 2.7,
  below: { soft: 0.07, firm: 0.1, share: 0.06, relief: 0.06 },
  rock: 0.95,
  plant: 0.35,
} as const

export interface GroundRing {
  points: number
  reaches: readonly number[]
  levels: readonly number[]
}

export interface ModelFoot {
  x: number
  y: number
  z: number
}

export function groundRing(
  x: number,
  s: number,
  reaches: readonly number[],
  points: number,
  ground: (x: number, s: number) => number,
): GroundRing {
  const levels: number[] = []
  for (const reach of reaches)
    for (let index = 0; index < points; index++) {
      const angle = (index / points) * Math.PI * 2
      levels.push(ground(x + Math.cos(angle) * reach, s + Math.sin(angle) * reach))
    }
  return { points, reaches, levels }
}

export function ringLevel(ring: GroundRing, centre: number, dx: number, ds: number) {
  const { levels, points, reaches } = ring
  const turn = Math.atan2(ds, dx) / (Math.PI * 2)
  const at = (turn - Math.floor(turn)) * points
  const index = Math.floor(at)
  const out = Math.hypot(dx, ds)
  let from = 0
  let inner = centre
  let level = centre
  for (const [step, reach] of reaches.entries()) {
    const first = levels[step * points + (index % points)] ?? centre
    const second = levels[step * points + ((index + 1) % points)] ?? centre
    const edge = first + (second - first) * (at - index)
    level = inner + ((edge - inner) * (out - from)) / (reach - from)
    if (out <= reach) break
    inner = edge
    from = reach
  }
  return level
}

export function ringRelief({ levels, points }: GroundRing) {
  let low = Number.POSITIVE_INFINITY
  let high = Number.NEGATIVE_INFINITY
  for (let index = levels.length - points; index < levels.length; index++) {
    const level = levels[index] as number
    low = Math.min(low, level)
    high = Math.max(high, level)
  }
  return high - low
}

export function modelFeet(
  geometries: readonly THREE.BufferGeometry[],
  base: number,
  height: number,
  make: 'rock' | 'wood' | 'soft',
) {
  const { sectors, outer, low } = standingLayout
  const ceiling = height * low[make]
  const points: { x: number; y: number; z: number; out: number; sector: number }[] = []
  const widest = new Float32Array(sectors)
  for (const geometry of geometries) {
    const position = geometry.getAttribute('position')
    for (let index = 0; index < position.count; index++) {
      const y = position.getY(index) - base
      if (y > ceiling) continue
      const x = position.getX(index)
      const z = position.getZ(index)
      const out = Math.hypot(x, z)
      const turn = Math.atan2(z, x) / (Math.PI * 2)
      const sector = Math.floor((turn - Math.floor(turn)) * sectors) % sectors
      widest[sector] = Math.max(widest[sector] ?? 0, out)
      points.push({ x, y, z, out, sector })
    }
  }
  if (make === 'soft') {
    const root = points.reduce((near, point) => (point.out < near.out ? point : near))
    return [{ x: root.x, y: root.y, z: root.z }]
  }
  const feet: (ModelFoot | null)[] = Array.from({ length: sectors }, () => null)
  for (const point of points) {
    if (point.out < (widest[point.sector] ?? 0) * outer) continue
    const known = feet[point.sector]
    if (!known || point.y < known.y) feet[point.sector] = { x: point.x, y: point.y, z: point.z }
  }
  const lowest = feet.filter((foot): foot is ModelFoot => foot !== null)
  return make === 'rock' ? [...lowest, ...baseRim(points, height * standingLayout.base)] : lowest
}

function baseRim(points: readonly (ModelFoot & { out: number; sector: number })[], top: number) {
  const rim = new Map<number, ModelFoot & { out: number }>()
  for (const point of points)
    if (point.y < top && point.out > (rim.get(point.sector)?.out ?? 0)) rim.set(point.sector, point)
  return [...rim.values()].map(({ x, y, z }) => ({ x, y, z }))
}
