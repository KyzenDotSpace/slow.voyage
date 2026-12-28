export const roadLayout = {
  shoulder: 0.4,
  verge: 0.8,
  surfaceRecess: 0.02,
  railGap: 0.4,
  railHeight: 0.78,
  railSegmentLength: 5,
  edgeWidth: 0.14,
  centerWidth: 0.12,
  dashLength: 3,
  dashPeriod: 12,
  rowSpacing: 1.25,
}

export const roadWidths = ['narrow', 'normal', 'wide'] as const
export type RoadWidth = (typeof roadWidths)[number]

export interface Roadway {
  halfWidth: number
  edgeInset: number
  lane: number
  railOffset: number
  widening: number
}

const slimmest = 3

function roadway(halfWidth: number, edgeInset: number, lane: number): Roadway {
  return {
    halfWidth,
    edgeInset,
    lane,
    railOffset: halfWidth + roadLayout.railGap,
    widening: halfWidth - slimmest,
  }
}

export const roadways: Record<RoadWidth, Roadway> = {
  narrow: roadway(slimmest, 0.14, 1.5),
  normal: roadway(4, 0.14, 2),
  wide: roadway(5.5, 1.3, 2.1),
}

export function guardrailAt(
  world: { guardrail(s: number, side: number): boolean },
  s: number,
  side: number,
) {
  const midpoint =
    (Math.floor(s / roadLayout.railSegmentLength) + 0.5) * roadLayout.railSegmentLength
  return world.guardrail(midpoint, side)
}

export interface RoadSample {
  x: number
  y: number
  dx: number
  dy: number
  yaw: number
  bank: number
}

export class RoadPose implements RoadSample {
  x = 0
  y = 0
  dx = 0
  dy = 0
  yaw = 0
  bank = 0
}

export interface RoadPlace {
  road: RoadSample
  s: number
  distance: number
}

export class RoadFrame implements RoadPlace {
  readonly held = new RoadPose()
  road: RoadSample = this.held
  s = 0
  distance = 0
}

export const roadProfile = {
  crown: 0.025,
  crest: 0.5,
  superelevation: 0.065,
  bankGain: 10,
  bankRun: 15,
  blend: 0.012,
}

export function superelevation(curvature: number) {
  const { superelevation: most, bankGain } = roadProfile
  return most * Math.tanh((curvature * bankGain) / most)
}

function softMax(a: number, b: number) {
  const gap = a - b
  return (a + b + Math.sqrt(gap * gap + roadProfile.blend * roadProfile.blend)) / 2
}

function innerFall(lean: number) {
  return softMax(roadProfile.crown, lean)
}

function outerFall(lean: number) {
  return lean - softMax(0, roadProfile.crown - lean)
}

export function crossfall(bank: number, distance: number) {
  const lean = Math.abs(bank)
  const inner = innerFall(lean)
  const outer = outerFall(lean)
  const tilt = (Math.sign(bank) * (inner + outer)) / 2
  const tent = (outer - inner) / 2
  const reach = Math.abs(distance)
  const crest = roadProfile.crest
  return -tilt * distance + tent * (reach - crest + crest * Math.exp(-reach / crest))
}

export function crossGradient(bank: number, distance: number) {
  const lean = Math.abs(bank)
  const inner = innerFall(lean)
  const outer = outerFall(lean)
  const tilt = (Math.sign(bank) * (inner + outer)) / 2
  const tent = (outer - inner) / 2
  return (
    -tilt + tent * Math.sign(distance) * (1 - Math.exp(-Math.abs(distance) / roadProfile.crest))
  )
}

export const profileColumns = [-2, -1, 0, 1, 2].map((step) => step * roadProfile.crest)

export function profileReach(roadway: Roadway) {
  return roadway.halfWidth + roadLayout.verge
}

export function roadLevel(road: RoadSample, distance: number, roadway: Roadway) {
  const reach = profileReach(roadway)
  return road.y + crossfall(road.bank, Math.max(-reach, Math.min(reach, distance)))
}

export function roadPoint(road: RoadSample, s: number, distance: number) {
  return {
    x: road.x + Math.cos(road.yaw) * distance,
    y: road.y,
    s: s + Math.sin(road.yaw) * distance,
  }
}

export interface RoadLateral {
  x: number
  dx: number
}

export function roadCoordinates(
  world: { road(s: number, into?: RoadSample): RoadSample; lateral?(s: number): RoadLateral },
  x: number,
  s: number,
  start?: RoadSample,
  into?: RoadFrame,
): RoadPlace {
  let along = s
  let lateral: RoadLateral =
    start ?? (world.lateral ? world.lateral(along) : world.road(along, into?.held))
  let moved = false
  for (let iteration = 0; iteration < 5; iteration++) {
    const correction = ((x - lateral.x) * lateral.dx + s - along) / (1 + lateral.dx * lateral.dx)
    if (Math.abs(correction) < 0.000001) break
    along += correction
    lateral = world.lateral ? world.lateral(along) : world.road(along, into?.held)
    moved = true
  }
  const road = start && !moved ? start : world.road(along, into?.held)
  const distance = (x - road.x) * Math.cos(road.yaw) + (s - along) * Math.sin(road.yaw)
  if (!into) return { road, s: along, distance }
  into.road = road
  into.s = along
  into.distance = distance
  return into
}

const measured = new RoadFrame()

export function roadDistance(world: Parameters<typeof roadCoordinates>[0], x: number, s: number) {
  return roadCoordinates(world, x, s, undefined, measured).distance
}
