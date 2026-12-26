import { SurfaceSample, type World } from './world'

export const rootLayout = {
  recess: 0.1,
  foot: 0.082,
  margin: 0.1,
  broad: 0.3,
  steep: 0.12,
  points: 8,
  corridor: 30,
} as const

export function rootDepth(width: number, slope: number) {
  return Math.max(rootLayout.recess, rootLayout.margin + slope * width * rootLayout.foot)
}

export function rootLevel(
  level: (x: number, s: number) => number,
  x: number,
  s: number,
  width: number,
  ground: number,
  slope: number,
) {
  let lowest = ground - rootDepth(width, slope)
  const foot = width * rootLayout.foot
  if (foot < rootLayout.broad) return lowest
  for (let index = 0; index < rootLayout.points; index++) {
    const angle = (index / rootLayout.points) * Math.PI * 2
    const edge = level(x + Math.cos(angle) * foot, s + Math.sin(angle) * foot)
    lowest = Math.min(lowest, edge)
  }
  return lowest
}

const beneath = new SurfaceSample()

export function rooted(
  world: World,
  plant: {
    x: number
    s: number
    ground: number
    width: number
    slopeX?: number
    slopeS?: number
  },
) {
  const { x, s, ground, width, slopeX = 0, slopeS = 0 } = plant
  const slope = Math.hypot(slopeX, slopeS)
  const level = (across: number, along: number) =>
    world.surface(across, along, undefined, beneath).height
  if (Math.abs(x - world.lateral(s).x) > rootLayout.corridor) {
    const lowest = ground - rootDepth(width, slope)
    const foot = width * rootLayout.foot
    if (foot < rootLayout.broad || slope < rootLayout.steep) return lowest
    const across = (-slopeX * foot) / slope
    const along = (-slopeS * foot) / slope
    return Math.min(
      lowest,
      level(x + across, s + along),
      level(x + along, s - across),
      level(x - along, s + across),
    )
  }
  return rootLevel(level, x, s, width, ground, slope)
}
