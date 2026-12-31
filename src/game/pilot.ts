import { bodyFootprint } from './car-bodies'
import {
  barrierFace,
  type FenceSpan,
  fenceMaterial,
  fenceSamples,
  type Trunk,
  terrainBounds,
} from './collision'
import { cruisePedals, reverseDriveFactor } from './cruise'
import { forwardDriveForce } from './drive'
import { fitCar, reachableSpeed } from './engines'
import { followBraking, following, followLimit, type Leader } from './following'
import { surfaceGrip } from './grip'
import { nitroLayout } from './nitro'
import { Overtaker, overtaking, turnLength } from './overtake'
import type { CarPhysics, Input } from './physics'
import { roadCoordinates, roadPoint } from './road'
import { tumble } from './rollover'
import { steeringLimit } from './steering'
import { slipFor } from './tires'
import { type Mark, type Way, Wayfinder, type WayRequest, wayfinding } from './wayfinder'
import { angleDifference, clamp, random, type Settings, type World } from './world'

export const racecraft = {
  company: { behind: 250, ahead: 900 },
  spacing: 5,
  nearest: 160,
  farthest: 700,
  replan: 0.1,
  margin: 0.4,
  marginSway: 0.25,
  fastMargin: { from: 35, perSpeed: 0.01 },
  barrier: { clearance: 1.3, reach: 60 },
  lineSway: 0.5,
  centreLine: 0.3,
  centreKeep: 0.6,
  merge: { perMetre: 8, perSpeed: 0.6, spread: 0.3 },
  halt: { speed: 0.6, below: 6, firm: 1.5, hold: 0.25, rolling: 0.6 },
  lineCell: 70,
  lengthWeight: 0.00002,
  biasWeight: 0.0000003,
  headingWeight: 0.004,
  cornering: 0.97,
  braking: 0.95,
  rider: { cornering: 0.82, braking: 0.75, margin: 0.55 },
  crest: 0.55,
  ceiling: 1.3,
  limp: { below: 0.8, speed: 17 },
  lame: { slow: 5, room: 30, patience: 3 },
  wary: 0.65,
  brakeOnset: 0.9,
  followShare: 0.8,
  latency: [0.12, 0.32] as const,
  judgementCell: 140,
  judgementSway: 0.05,
  confidence: { calm: 1, wander: 0.03, settle: 9, shaken: 0.84, regain: 0.012 },
  pursuit: { base: 4, perSpeed: 0.44, least: 6, most: 36, track: 0.8, hold: 0.6 },
  needle: { share: 0.6, perSpeed: 0.35, over: 0.3 },
  slip: { lead: 0.15, share: 0.6, wheelbase: 2.75 },
  wobble: { size: 0.12, settle: 0.7 },
  kerbward: { ahead: 6, tight: 0.9 },
  boost: {
    ready: 0.5,
    gap: 1.5,
    straight: 0.012,
    slowest: 8,
    pedal: 0.8,
    keepGap: 0.3,
    keepStraight: 0.025,
    keepThrottle: 0.25,
    rest: 1.5,
    hold: 1.2,
    headroom: 0.85,
  },
  recovery: { facing: 1.9, aligned: 0.8, stuck: 1.6, longest: 8, shuffle: 2.5, patient: 0.06 },
  hazard: {
    clearance: 0.3,
    wide: 0.4,
    perSpeed: 0.018,
    reach: 220,
    sample: 24,
    every: 0.4,
    band: 2.5,
    low: 0.3,
    edge: 0.2,
    slot: 0.15,
    stop: 3,
    beside: 25,
    oncoming: 2.5,
    meet: 25,
    pinch: 0.3,
    roomy: 1.2,
    still: 0.5,
    creep: { base: 4, perMetre: 14 },
  },
}

export const roaming = {
  enter: 2.5,
  slowEnter: 0.8,
  slow: 5,
  leave: 0.4,
  aligned: 0.6,
  replan: 1.5,
  stray: 4,
  top: 13,
  lateral: 0.4,
  steepDown: 0.3,
  descent: 6,
  sidelong: { from: 0.45, span: 0.25, speed: 6, tipping: 0.6, catch: 0.2 },
  tight: { penalty: 1, speed: 4, ahead: 12 },
  climb: 0.62,
  reach: { base: 3.5, wheelbase: 1.2, perSpeed: 0.35, most: 12 },
  turnBack: 1.9,
  turned: 0.8,
  turnLongest: 14,
  wedge: { longest: 5, tries: 2, still: 0.5, patience: 8 },
  eitherWay: 2.6,
  sweep: 6,
  turnGrade: 0.15,
  backDone: 1.2,
  backSpeed: 2.5,
  retreatSpeed: 3,
  backFarthest: 60,
  leg: { longest: 3, farthest: 4.5, stall: 0.5, settle: 0.6, check: 0.2 },
  creep: 2,
  settled: 0.05,
  strain: 1,
  boxed: 0.3,
  unpark: { speed: 0.6, pedal: 0.15 },
  fall: 0.75,
  clearance: 2.2,
  still: 0.5,
  stillFor: 1.2,
  shove: 5,
  leanGrace: 0.4,
  window: 3,
  moved: 1.2,
  rescue: {
    wayless: 8,
    stalled: 30,
    overturned: 2,
    still: 0.5,
    spot: 2,
    held: 15,
    gained: 2,
    clearOfWall: 12,
  },
  fenceDetour: { distance: 80, mass: 1500, heavy: 4000 },
  fenceSight: 30,
  escape: {
    time: 1.2,
    perLength: 0.15,
    distance: 3,
    lengths: 0.45,
    swing: 0.6,
    climb: 0.4,
    steep: 0.6,
    longer: 3,
  },
  shed: { decel: 3, margin: 2 },
  mark: { radius: 1.4, life: 45, most: 24, hit: 1.2 },
}

const gravity = 9.81

type Nitro = 'none' | 'keep' | 'press'
const capacity = Math.floor(racecraft.farthest / racecraft.spacing) + 2

function hash(seed: number, cell: number) {
  let t = Math.imul(seed | 0, 374761393) ^ Math.imul(cell | 0, 668265263)
  t = Math.imul(t ^ (t >>> 13), 1274126177)
  t ^= t >>> 16
  return (t >>> 0) / 4294967296
}

function smoothNoise(seed: number, position: number) {
  const cell = Math.floor(position)
  const along = position - cell
  const ease = along * along * (3 - 2 * along)
  const from = hash(seed, cell)
  return (from + (hash(seed, cell + 1) - from) * ease) * 2 - 1
}

export function judgement(seed: number, s: number) {
  return 1 + smoothNoise(seed + 11, s / racecraft.judgementCell) * racecraft.judgementSway
}

export function reaction(seed: number, s: number) {
  const [least, most] = racecraft.latency
  return least + (most - least) * hash(seed + 31, Math.floor(s / racecraft.judgementCell))
}

function solveBanded(matrix: Float64Array, rhs: Float64Array, count: number) {
  for (let i = 0; i < count; i++) {
    const pivot = matrix[i * 5 + 2] as number
    for (let k = 1; k <= 2 && i + k < count; k++) {
      const row = (i + k) * 5
      const factor = (matrix[row + 2 - k] as number) / pivot
      if (factor === 0) continue
      for (let j = 0; j <= 2 && i + j < count; j++)
        matrix[row + 2 - k + j] =
          (matrix[row + 2 - k + j] as number) - factor * (matrix[i * 5 + 2 + j] as number)
      rhs[i + k] = (rhs[i + k] as number) - factor * (rhs[i] as number)
    }
  }
  for (let i = count - 1; i >= 0; i--) {
    let sum = rhs[i] as number
    for (let j = 1; j <= 2 && i + j < count; j++)
      sum -= (matrix[i * 5 + 2 + j] as number) * (rhs[i + j] as number)
    rhs[i] = sum / (matrix[i * 5 + 2] as number)
  }
}

export interface RacingLine {
  count: number
  along: Float64Array
  offset: Float64Array
  x: Float64Array
  s: Float64Array
  distance: Float64Array
  speed: Float64Array
  limit: number
}

interface Beside {
  s: number
  offset: number
  stamp: number
}

interface Row {
  along: number[]
  places: (Beside | null | undefined)[]
  stamp: number
}

export function fenceSolids(car: CarPhysics, from: number, to: number) {
  const spans: FenceSpan[] = []
  for (let s = from; s <= to; s += 40) car.fences(s, spans, 24)
  const seen = new Set<number>()
  const damage = car.world.fences
  const solids: Trunk[] = []
  for (const span of spans) {
    if (seen.has(span.key) || damage.broken(span.key)) continue
    seen.add(span.key)
    fenceSamples(span, solids)
  }
  return solids
}

export class Pilot {
  line: RacingLine = {
    count: 0,
    along: new Float64Array(capacity),
    offset: new Float64Array(capacity),
    x: new Float64Array(capacity),
    s: new Float64Array(capacity),
    distance: new Float64Array(capacity),
    speed: new Float64Array(capacity),
    limit: 0,
  }
  confidence: number = racecraft.confidence.calm
  recovering = 0
  scares = 0
  private seed: number
  private rng: () => number
  private wait = 0
  private boosting = false
  private boostClock = 0
  private wobble = 0
  private meeting = false
  private stuck = 0
  private hits = 0
  private lastS = Number.NaN
  private wasOffroad = false
  roaming = false
  mode: 'race' | 'recover' | 'roam' | 'turn' | 'back' | 'escape' = 'race'
  way: Way | null = null
  marks: (Mark & { age: number })[] = []
  private finder = new Wayfinder()
  private wayIndex = 0
  private wayAge = 0
  private turning = 0
  private leg = 1
  private backing = false
  private retreating = false
  private shedding = false
  private turnSide = 1
  private backFrom = { x: 0, s: 0 }
  private legSteer = 0
  private legTime = 0
  private legStill = 0
  private legCheck = 0
  private legFrom = { x: 0, s: 0 }
  private aheadClear = true
  private aheadCheck = 0
  private escape = 0
  private escapeDirection = 1
  private escapeSteer = 0
  private escapeFrom = { x: 0, s: 0 }
  private escapeReach = 0
  private tried = new Set<string>()
  private wedged = false
  private wedges = 0
  private wedgedAt = 0
  private stillFor = 0
  private trail: { t: number; x: number; s: number }[] = []
  private clock = 0
  private roamHits = 0
  private pushing = 1
  private failures = 0
  private routed = 0
  private fenced = true
  private leanFor = 0
  private leanGap = 0
  private closest = Number.POSITIVE_INFINITY
  private sinceCloser = 0
  private spot = { x: 0, s: 0, since: 0 }
  private overturned = 0
  rescues = 0
  repairs = 0
  private lame = 0
  overtake = new Overtaker()
  hazards: { s: number; offset: number; radius: number; wide: boolean }[] = []
  lists: ((s: number, x: number, rows: (readonly Trunk[])[], loose: Trunk[]) => void) | null = null
  private nearRoad = new WeakMap<Trunk, Beside | null>()
  private rows = new WeakMap<readonly Trunk[], Row>()
  private standing: (readonly Trunk[])[] = []
  private loose: Trunk[] = []
  private stamp = 0
  private gathered = Number.NEGATIVE_INFINITY
  private watchClock = 0
  private holding = false
  private gatheredAt = Number.NaN
  private centerX = new Float64Array(capacity)
  private normalX = new Float64Array(capacity)
  private normalS = new Float64Array(capacity)
  private height = new Float64Array(capacity)
  private bias = new Float64Array(capacity)
  private bound = new Float64Array(capacity)
  private barriers = new Map<number, number>()
  private barrierWorld: World | null = null
  private middle = new Float64Array(capacity)
  private fixed = new Uint8Array(capacity)
  private matrix = new Float64Array(capacity * 5)
  private system = new Float64Array(capacity * 5)
  private load = new Float64Array(capacity)
  private rhs = new Float64Array(capacity)
  private curvature = new Float64Array(capacity)

  constructor(seed = 1) {
    this.seed = seed
    this.rng = random(seed * 7919 + 17)
  }

  reset() {
    this.line.count = 0
    this.wait = 0
    this.recovering = 0
    this.stuck = 0
    this.lame = 0
    this.wobble = 0
    this.boosting = false
    this.boostClock = 0
    this.lastS = Number.NaN
    this.confidence = racecraft.confidence.calm
    this.roaming = false
    this.marks = []
    this.barriers.clear()
    this.hazards.length = 0
    this.gatheredAt = Number.NaN
    this.overtake.reset()
    this.leaveRoam()
  }

  carry(car: CarPhysics) {
    this.reset()
    const { world } = car
    const { line } = this
    const { brake } = fitCar(world.settings).metrics
    const { spacing } = racecraft
    const { s, distance } = roadCoordinates(world, car.x, car.s)
    const count = this.sight(car.speed, brake)
    for (let i = 0; i < count; i++) {
      const along = s + i * spacing
      const road = world.road(along)
      line.along[i] = along
      this.height[i] = road.y
      this.normalS[i] = Math.sin(road.yaw)
      line.x[i] = road.x + distance * Math.cos(road.yaw)
      line.s[i] = along + distance * Math.sin(road.yaw)
    }
    this.measure(count)
    this.profile(car, count, Number.POSITIVE_INFINITY, brake)
    return Math.min(car.speed, line.speed[0] as number)
  }

  private sight(speed: number, brake: number) {
    const v = Math.max(0, speed)
    const reach = clamp(
      (v * v) / (2 * 0.5 * brake) + 4 * v + 60,
      racecraft.nearest,
      racecraft.farthest,
    )
    return Math.min(capacity, Math.floor(reach / racecraft.spacing) + 1)
  }

  private measure(count: number) {
    const { line } = this
    line.distance[0] = 0
    for (let i = 1; i < count; i++)
      line.distance[i] =
        (line.distance[i - 1] as number) +
        Math.hypot(
          (line.x[i] as number) - (line.x[i - 1] as number),
          (line.s[i] as number) - (line.s[i - 1] as number),
        )
  }

  private leaveRoam() {
    this.way = null
    this.wayIndex = 0
    this.wayAge = 0
    this.turning = 0
    this.backing = false
    this.retreating = false
    this.shedding = false
    this.escape = 0
    this.stillFor = 0
    this.trail = []
    this.failures = 0
    this.routed = this.clock
    this.fenced = true
    this.closest = Number.POSITIVE_INFINITY
    this.sinceCloser = 0
    this.spot.since = Number.NaN
  }

  private rescue(car: CarPhysics): Input {
    const frame = roadCoordinates(car.world, car.x, car.s)
    car.reset(Math.max(frame.s, car.wall + roaming.rescue.clearOfWall))
    this.rescues++
    this.overturned = 0
    this.roaming = false
    this.marks = []
    this.leaveRoam()
    this.line.count = 0
    this.lastS = car.s
    this.mode = 'race'
    return {
      throttle: 0,
      brake: 0,
      regenBrake: 0,
      steer: 0,
      steeringSource: 'automatic',
      handbrake: false,
      boost: false,
    }
  }

  drive(car: CarPhysics, dt: number): Input {
    const settings = car.world.settings
    if (!Number.isNaN(this.lastS) && Math.abs(car.s - this.lastS) > 40) this.reset()
    this.lastS = car.s
    this.watchClock += dt
    this.feel(car, dt)
    this.overturned =
      Math.cos(car.roll) < Math.cos(tumble.tipped) && Math.abs(car.speed) < roaming.rescue.still
        ? this.overturned + dt
        : 0
    if (this.overturned > roaming.rescue.overturned) return this.rescue(car)
    const frame = roadCoordinates(car.world, car.x, car.s)
    const heading = angleDifference(car.yaw, frame.road.yaw)
    this.mode = 'race'
    if (this.shouldRoam(car, frame.distance, heading)) return this.roam(car, dt)
    const recovery = this.recover(car, heading, dt)
    if (recovery) return recovery
    if (settings.laneCruise) {
      this.line.count = 0
      if (car.fault.drag > 0)
        this.limp(
          car,
          dt,
          frame.s,
          car.routeSpeed(settings.cruiseSpeed),
          car.leader(),
          this.laneBlocked(car, frame.s, dt),
        )
      else this.lame = 0
      return car.autoInput(settings.cruiseSpeed, car.lane)
    }
    this.overtake.update(car, car.traffic(), dt)
    if (this.overtake.backing) {
      this.stuck = 0
      this.line.count = 0
      return this.creep(
        car,
        -1,
        overtaking.berth.back,
        clamp(heading * overtaking.berth.straighten, -1, 1),
      )
    }
    if (this.overtake.swing !== null) {
      const steer = clamp((this.overtake.swing - heading) * overtaking.berth.straighten, -1, 1)
      if (this.clear(car, 1, steer)) {
        this.stuck = 0
        this.line.count = 0
        return this.creep(car, 1, overtaking.berth.swing, steer)
      }
    }
    if (this.overtake.replan) {
      this.overtake.replan = false
      this.wait = 0
    }
    this.wait -= dt
    if (this.wait <= 0 || this.line.count === 0) {
      this.plan(car, frame.s, frame.distance, heading)
      this.wait = racecraft.replan
    }
    const metrics = fitCar(settings).metrics
    const v = Math.max(0, car.speed)
    const travelled = this.progress(frame.s)
    const steer = this.steer(car, v, metrics.wheelbase, travelled, frame.s, frame.distance)
    const { nitro, ...pedals } = this.pedals(car, dt, v, frame.s, travelled)
    return {
      ...pedals,
      boost: this.press(nitro, pedals.throttle, dt),
      steer: clamp(steer, -1, 1),
      steeringSource: 'automatic',
      handbrake: false,
    }
  }

  private feel(car: CarPhysics, dt: number) {
    const mood = racecraft.confidence
    const pull = Math.min(1, dt / mood.settle)
    this.confidence +=
      (mood.calm - this.confidence) * pull * 0.5 +
      (this.rng() * 2 - 1) * mood.wander * Math.sqrt(dt / mood.settle)
    const offroad = car.offroad
    const fright = car.hits > this.hits || (offroad && !this.wasOffroad)
    if (fright) {
      this.confidence = Math.min(this.confidence, mood.shaken)
      if (car.hits > this.hits || offroad) this.scares++
    } else this.confidence = Math.min(mood.calm, this.confidence + mood.regain * dt)
    this.confidence = clamp(this.confidence, 0.72, 1.02)
    this.hits = car.hits
    this.wasOffroad = offroad
    const wobble = racecraft.wobble
    this.wobble +=
      -this.wobble * Math.min(1, dt / wobble.settle) +
      (this.rng() * 2 - 1) * wobble.size * Math.sqrt((2 * dt) / wobble.settle) * 1.7
  }

  private shouldRoam(car: CarPhysics, distance: number, heading: number) {
    const edge = car.suspension.beneath
      ? roaming.enter + 1
      : Math.abs(distance) - car.world.roadway.halfWidth
    if (this.roaming) {
      if (edge < -roaming.leave && Math.abs(heading) < roaming.aligned && this.escape <= 0) {
        this.roaming = false
        this.line.count = 0
        this.recovering = 0
        this.leaveRoam()
        return false
      }
      return true
    }
    if (edge > roaming.enter || (edge > roaming.slowEnter && Math.abs(car.speed) < roaming.slow)) {
      this.roaming = true
      this.leaveRoam()
      this.roamHits = car.hits
      return true
    }
    return false
  }

  private remember(x: number, s: number, radius: number) {
    const rules = roaming.mark
    for (const mark of this.marks)
      if (Math.hypot(mark.x - x, mark.s - s) < mark.radius * 0.6) {
        mark.radius = Math.min(rules.radius * 2.2, mark.radius + 0.4)
        mark.age = 0
        return
      }
    this.marks.push({ x, s, radius, age: 0 })
    if (this.marks.length > rules.most) this.marks.shift()
  }

  private findWay(car: CarPhysics) {
    const settings = car.world.settings
    const loose = surfaceGrip(settings, false, car.sand)
    const relax = 1 + 0.2 * Math.min(this.failures, 3)
    const solids = [...this.solidsAround(car)]
    const horizon = wayfinding.spans[wayfinding.spans.length - 1] as number
    const here = roadCoordinates(car.world, car.x, car.s).s
    const fences = fenceSolids(car, here - horizon, here + horizon)
    const open = {
      world: car.world,
      x: car.x,
      s: car.s,
      footprint: bodyFootprint(settings),
      wheelRadius: car.suspension.metrics.wheelRadius,
      solids,
      wall: car.wall,
      climb: clamp(loose * roaming.climb * relax, 0.2, 0.75),
      beneath: car.suspension.beneath,
      marks: this.marks,
    }
    this.way = this.route(open)
    this.fenced = false
    const mass = fitCar(settings).metrics.mass
    if (fences.length && mass < roaming.fenceDetour.heavy) {
      const fenced = this.route({ ...open, solids: [...solids, ...fences] })
      if (
        fenced &&
        (!this.way ||
          (fenced.left[0] as number) <=
            (this.way.left[0] as number) +
              (roaming.fenceDetour.distance * roaming.fenceDetour.mass) / mass)
      ) {
        this.way = fenced
        this.fenced = true
      }
    }
    if (this.way) this.routed = this.clock
    this.wayIndex = 0
    this.wayAge = 0
  }

  private route(request: WayRequest) {
    for (const span of wayfinding.spans) {
      const way =
        this.finder.find({ ...request, span }) ?? this.finder.find({ ...request, span, marks: [] })
      if (way) return way
    }
    return null
  }

  private *solidsAround(car: CarPhysics) {
    const seen = new Set<object>()
    const frame = roadCoordinates(car.world, car.x, car.s)
    for (let s = frame.s - 120; s <= frame.s + 120; s += 40)
      for (const solid of car.trunks(s, car.world.road(s).x + frame.distance / 2)) {
        if (seen.has(solid)) continue
        seen.add(solid)
        yield solid
      }
  }

  private roam(car: CarPhysics, dt: number): Input {
    this.clock += dt
    this.wayAge += dt
    for (const mark of this.marks) mark.age += dt
    this.marks = this.marks.filter((mark) => mark.age < roaming.mark.life)
    if (car.hits > this.roamHits && (this.fenced || !fenceMaterial(car.hitMaterial))) {
      this.remember(car.scrapeX, car.scrapeS, roaming.mark.hit)
      this.way = null
    }
    this.roamHits = car.hits
    this.sinceCloser += dt
    if (
      !(this.clock >= this.spot.since) ||
      Math.hypot(car.x - this.spot.x, car.s - this.spot.s) > roaming.rescue.spot
    )
      this.spot = { x: car.x, s: car.s, since: this.clock }
    if (
      this.clock - this.spot.since > roaming.rescue.held ||
      this.clock - this.routed > roaming.rescue.wayless ||
      this.sinceCloser > roaming.rescue.stalled
    )
      return this.rescue(car)
    if (this.escape > 0) return this.escaping(car, dt)
    const v = car.speed
    this.leanGap = car.leaning ? 0 : this.leanGap + dt
    this.leanFor =
      !this.fenced &&
      this.pushing > 0 &&
      (car.leaning || (this.leanFor > 0 && this.leanGap < roaming.leanGrace))
        ? this.leanFor + dt
        : 0
    const shoving = this.leanFor > 0 && this.leanFor < roaming.shove
    this.stillFor =
      Math.abs(v) < roaming.still && this.straining(car, this.pushing) && !shoving
        ? this.stillFor + dt
        : 0
    const trail = this.trail
    if (!trail.length || this.clock - (trail[trail.length - 1] as { t: number }).t > 0.25)
      trail.push({ t: this.clock, x: car.x, s: car.s })
    while (trail.length > 1 && this.clock - (trail[0] as { t: number }).t > roaming.window)
      trail.shift()
    const oldest = trail[0] as { t: number; x: number; s: number }
    const settled = this.clock - oldest.t >= roaming.window - 0.3
    const moved = Math.hypot(car.x - oldest.x, car.s - oldest.s)
    if (
      this.turning <= 0 &&
      !shoving &&
      (this.stillFor > roaming.stillFor || (settled && moved < roaming.moved))
    )
      return this.startEscape(car, dt)
    if (!this.way || this.wayAge > roaming.replan) this.findWay(car)
    const way = this.way
    if (!way) return this.startEscape(car, dt)
    let nearest = this.wayIndex
    let gap = Number.POSITIVE_INFINITY
    for (
      let i = Math.max(0, this.wayIndex - 2);
      i < Math.min(way.x.length, this.wayIndex + 24);
      i++
    ) {
      const d = Math.hypot((way.x[i] as number) - car.x, (way.s[i] as number) - car.s)
      if (d < gap) {
        gap = d
        nearest = i
      }
    }
    this.wayIndex = nearest
    const left = (way.left[nearest] as number) + gap
    if (left < this.closest - roaming.rescue.gained) {
      this.closest = left
      this.sinceCloser = 0
    }
    if (gap > roaming.stray) {
      this.findWay(car)
      if (!this.way) return this.startEscape(car, dt)
      return this.roam(car, 0)
    }
    const metrics = fitCar(car.world.settings).metrics
    const reach = Math.min(
      roaming.reach.most,
      Math.max(roaming.reach.base, metrics.wheelbase * roaming.reach.wheelbase) +
        roaming.reach.perSpeed * Math.abs(v),
    )
    const aim = this.alongWay(way, nearest, reach)
    const dx = aim.x - car.x
    const ds = aim.s - car.s
    const right = dx * Math.cos(car.yaw) + ds * Math.sin(car.yaw)
    const ahead = -dx * Math.sin(car.yaw) + ds * Math.cos(car.yaw)
    const bearing = Math.atan2(right, ahead)
    const length = Math.max(1, dx * dx + ds * ds)
    const steer = clamp(
      Math.atan(metrics.wheelbase * ((-2 * right) / length)) /
        steeringLimit(car.speed, car.world.settings.vehicle),
      -1,
      1,
    )
    this.aheadCheck -= dt
    if (this.aheadCheck <= 0) {
      this.aheadCheck = roaming.leg.check
      this.aheadClear = this.clear(car, 1, steer)
    }
    const boxed = !this.aheadClear && Math.abs(v) < 2 && this.clear(car, -1)
    if (boxed && Math.abs(bearing) <= roaming.boxed) return this.startEscape(car, dt)
    const behind = Math.abs(bearing) > roaming.turnBack
    if (behind && !this.backing && !this.retreating && car.s - way.joinS > roaming.backFarthest) {
      const ground = car.world.footing(car.x, car.s, car.suspension.footing(car))
      this.retreating = Math.hypot(ground.slopeX, ground.slopeS) > roaming.steepDown
    }
    if (this.backing) {
      const backed = Math.hypot(car.x - this.backFrom.x, car.s - this.backFrom.s)
      this.legCheck -= dt
      if (this.legCheck <= 0) {
        this.legCheck = roaming.leg.check * 2
        if (
          Math.abs(bearing) < roaming.backDone ||
          (backed > roaming.backFarthest &&
            (!this.retreating || car.s - way.joinS < roaming.sweep)) ||
          !this.clear(car, -1, steer) ||
          ((!this.retreating || car.s - way.joinS < reach) && this.roomToTurn(car, right))
        )
          this.backing = false
      }
    } else if (behind && this.turning <= 0 && Math.abs(v) < 3 && !this.roomToTurn(car, right)) {
      this.backing = this.clear(car, -1, steer)
      this.backFrom = { x: car.x, s: car.s }
      this.legCheck = roaming.leg.check * 2
    }
    if (this.backing) {
      this.mode = 'back'
      this.pushing = -1
      return this.creep(car, -1, this.retreating ? roaming.retreatSpeed : roaming.backSpeed, steer)
    }
    if (this.turning > 0 || (Math.abs(v) < 3 && (behind || boxed))) {
      if (this.turning <= 0) {
        this.turnSide = Math.sign(right) || 1
        const side = this.turnSide
        const first = this.clear(car, -1, side)
          ? -1
          : this.clear(car, 1, -side)
            ? 1
            : this.clear(car, -1, side, true)
              ? -1
              : this.clear(car, 1, -side, true)
                ? 1
                : 0
        if (!first) return this.startEscape(car, dt)
        this.turning = roaming.turnLongest
        this.startLeg(car, first, first < 0 ? side : -side)
      }
      return this.turn(car, dt, bearing)
    }
    this.pushing = 1
    this.mode = 'roam'
    if (behind && this.fallingAhead(car)) this.shedding = true
    if (Math.abs(bearing) < roaming.turned || Math.abs(v) < roaming.creep) this.shedding = false
    const tipping = clamp(
      (Math.abs(car.roll) - roaming.sidelong.tipping) / roaming.sidelong.catch,
      0,
      v > roaming.creep ? 1 : 0,
    )
    const caught = steer + (Math.sign(car.roll) - steer) * tipping
    const pedals = this.pedalTo(car, this.roamSpeed(car, way, nearest, bearing), caught)
    if (this.shedding) return { ...pedals, throttle: 0, brake: 1 }
    return shoving ? { ...pedals, throttle: 1, brake: 0 } : pedals
  }

  private alongWay(way: Way, from: number, distance: number) {
    let left = distance
    for (let i = from; i < way.x.length - 1; i++) {
      const ax = way.x[i] as number
      const as = way.s[i] as number
      const bx = way.x[i + 1] as number
      const bs = way.s[i + 1] as number
      const span = Math.hypot(bx - ax, bs - as)
      if (span >= left) {
        const t = span > 0 ? left / span : 0
        return { x: ax + (bx - ax) * t, s: as + (bs - as) * t }
      }
      left -= span
    }
    return { x: way.x[way.x.length - 1] as number, s: way.s[way.s.length - 1] as number }
  }

  private roamSpeed(car: CarPhysics, way: Way, from: number, bearing: number) {
    const settings = car.world.settings
    const lateral = surfaceGrip(settings, false, car.sand) * gravity * roaming.lateral
    let target = roaming.top * clamp(1 - Math.abs(bearing) / 1.3, 0.25, 1)
    const { from: level, span: lean, speed } = roaming.sidelong
    const leaning = clamp((Math.abs(car.roll) - level) / lean, 0, 1)
    target = Math.min(target, roaming.top + (speed - roaming.top) * leaning)
    let travelled = 0
    let previous = Number.NaN
    for (let i = from; i < way.x.length - 1 && travelled < 24; i++) {
      const dx = (way.x[i + 1] as number) - (way.x[i] as number)
      const ds = (way.s[i + 1] as number) - (way.s[i] as number)
      const span = Math.hypot(dx, ds)
      if (span < 0.01) continue
      const yaw = Math.atan2(dx, ds)
      travelled += span
      if (!Number.isNaN(previous)) {
        const turn = Math.abs(angleDifference(yaw, previous))
        if (turn > 0.05)
          target = Math.min(target, Math.sqrt((lateral * Math.max(travelled, 3)) / turn))
      }
      previous = yaw
      if (travelled < roaming.tight.ahead && (way.tight[i + 1] as number) > roaming.tight.penalty)
        target = Math.min(target, roaming.tight.speed)
      const ground = car.world.footing(
        way.x[i + 1] as number,
        way.s[i + 1] as number,
        car.suspension.beneath ? car.suspension.footing(car) : undefined,
      )
      const fall = -(ground.slopeX * dx + ground.slopeS * ds) / span
      if (fall > roaming.steepDown) target = Math.min(target, roaming.descent)
    }
    return Math.max(2, target)
  }

  private straining(car: CarPhysics, direction: number) {
    return car.driveForce * direction > roaming.strain
  }

  private fallingAhead(car: CarPhysics) {
    const along = (car.speed * car.speed) / (2 * roaming.shed.decel) + roaming.shed.margin
    for (const reach of [0, along]) {
      const x = car.x - Math.sin(car.yaw) * reach
      const s = car.s + Math.cos(car.yaw) * reach
      const ground = car.world.footing(
        x,
        s,
        car.suspension.beneath ? car.suspension.footing(car) : undefined,
      )
      if (Math.sin(car.yaw) * ground.slopeX - Math.cos(car.yaw) * ground.slopeS > roaming.steepDown)
        return true
    }
    return false
  }

  private roomToTurn(car: CarPhysics, right: number) {
    const side = Math.sign(right) || 1
    const footprint = bodyFootprint(car.world.settings)
    const sweep = Math.max(roaming.sweep, footprint.front + footprint.rear)
    if (this.retreating) {
      const ground = car.world.footing(car.x, car.s, car.suspension.footing(car))
      if (Math.hypot(ground.slopeX, ground.slopeS) > roaming.turnGrade) return false
    }
    return this.room(car, -1, side, sweep) >= sweep && this.room(car, 1, -side, sweep) >= sweep
  }

  private startLeg(car: CarPhysics, direction: number, steer: number) {
    this.leg = direction
    this.legSteer = steer
    this.legTime = 0
    this.legStill = 0
    this.legCheck = 0
    this.legFrom = { x: car.x, s: car.s }
  }

  private turn(car: CarPhysics, dt: number, bearing: number): Input {
    const rules = roaming.leg
    this.mode = 'turn'
    this.turning -= dt
    this.legTime += dt
    this.legCheck -= dt
    this.legStill =
      this.legTime > rules.settle && Math.abs(car.speed) < 0.3 && this.straining(car, this.leg)
        ? this.legStill + dt
        : 0
    const freed = this.wedged
      ? this.clear(car, 1) || this.clear(car, 1, 1) || this.clear(car, 1, -1)
      : Math.abs(bearing) < roaming.turned
    if (freed) {
      this.wedged = false
      this.turning = 0
      this.trail = []
      this.stillFor = 0
    }
    if (this.turning <= 0 && !freed) return this.startEscape(car, dt)
    const travelled = Math.hypot(car.x - this.legFrom.x, car.s - this.legFrom.s)
    let flip = false
    if (this.legCheck <= 0 && this.legTime > rules.settle * 0.5) {
      this.legCheck = rules.check
      const other = -this.leg
      const otherSteer = other < 0 ? this.turnSide : -this.turnSide
      if (!this.wedged && !this.clear(car, this.leg, this.legSteer))
        flip = this.clear(car, other, otherSteer) || !this.clear(car, this.leg, this.legSteer, true)
    }
    if (
      flip ||
      this.legStill > rules.stall ||
      this.legTime > rules.longest ||
      travelled > rules.farthest
    ) {
      if (this.legStill > rules.stall) this.remember(...this.nudgeSpot(car, this.leg))
      const other = -this.leg
      this.startLeg(car, other, other < 0 ? this.turnSide : -this.turnSide)
    }
    this.pushing = this.leg
    return this.creep(car, this.leg, roaming.creep, this.legSteer)
  }

  private nudgeSpot(car: CarPhysics, direction: number): [number, number, number] {
    const footprint = bodyFootprint(car.world.settings)
    const reach = direction > 0 ? footprint.front + 1.2 : -(footprint.rear + 1.2)
    return [
      car.x - Math.sin(car.yaw) * reach,
      car.s + Math.cos(car.yaw) * reach,
      roaming.mark.radius,
    ]
  }

  private clear(car: CarPhysics, direction: number, steer = 0, hazardsOnly = false) {
    return this.room(car, direction, steer, roaming.clearance, hazardsOnly) >= roaming.clearance
  }

  private room(
    car: CarPhysics,
    direction: number,
    steer: number,
    most: number,
    hazardsOnly = false,
  ) {
    const settings = car.world.settings
    const footprint = bodyFootprint(settings)
    const solids = hazardsOnly ? [] : [...this.solidsAround(car)]
    if (this.fenced && !hazardsOnly)
      solids.push(...fenceSolids(car, car.s - roaming.fenceSight, car.s + roaming.fenceSight))
    const wheelRadius = car.suspension.metrics.wheelRadius
    const wheelbase = fitCar(settings).metrics.wheelbase
    const curvature = Math.tan(steer * steeringLimit(0, settings.vehicle)) / wheelbase
    const here = car.world.footing(car.x, car.s, car.suspension.footing(car)).height
    const lead = direction > 0 ? footprint.front : -footprint.rear
    let x = car.x
    let s = car.s
    let yaw = car.yaw
    const step = 0.5
    for (let travelled = step; travelled <= most + 0.01; travelled += step) {
      yaw += curvature * step * direction
      x -= Math.sin(yaw) * step * direction
      s += Math.cos(yaw) * step * direction
      const cos = Math.cos(yaw)
      const sin = Math.sin(yaw)
      for (const lateral of [-footprint.halfWidth, 0, footprint.halfWidth]) {
        const px = x - sin * lead + cos * lateral
        const ps = s + cos * lead + sin * lateral
        if (ps < car.wall + 0.5) return travelled - step
        if (
          !hazardsOnly &&
          this.finder.blockedAt(car.world, px, ps, solids, wheelRadius, car.suspension.beneath)
        )
          return travelled - step
        if (
          terrainBounds.waterLevel - car.world.footing(px, ps, car.suspension.footing(car)).height >
          terrainBounds.wadeDepth
        )
          return travelled - step
        const ground = car.world.footing(px, ps, car.suspension.footing(car))
        if (ground.onRoad) continue
        if (Math.hypot(ground.slopeX, ground.slopeS) > wayfinding.steep) return travelled - step
        const rise = (ground.height - here) / (Math.abs(lead) + travelled)
        if (-rise > roaming.fall) return travelled - step
      }
    }
    return most
  }

  private startEscape(car: CarPhysics, dt: number): Input {
    const forward = this.pushing >= 0
    this.remember(...this.nudgeSpot(car, forward ? 1 : -1))
    this.failures++
    const frame = roadCoordinates(car.world, car.x, car.s)
    const toRoad = -Math.sign(frame.distance) || 1
    const side = Math.sign(toRoad * Math.cos(car.yaw - frame.road.yaw)) || 1
    const preferred = forward ? -1 : 1
    const options = [
      { direction: preferred, steer: preferred < 0 ? side : -side },
      { direction: preferred, steer: 0 },
      { direction: preferred, steer: preferred < 0 ? -side : side },
      { direction: -preferred, steer: -preferred < 0 ? side : -side },
      { direction: -preferred, steer: 0 },
      { direction: -preferred, steer: -preferred < 0 ? -side : side },
    ]
    const name = (option: { direction: number; steer: number }) =>
      `${option.direction} ${option.steer}`
    if (Math.hypot(car.x - this.escapeFrom.x, car.s - this.escapeFrom.s) > roaming.escape.distance)
      this.tried.clear()
    const ground = car.world.footing(car.x, car.s, car.suspension.footing(car))
    const climb = ({ direction, steer }: { direction: number; steer: number }) => {
      const yaw = car.yaw + direction * steer * roaming.escape.swing
      return direction * (Math.cos(yaw) * ground.slopeS - Math.sin(yaw) * ground.slopeX)
    }
    const tooSteep = (option: { direction: number; steer: number }) =>
      Math.max(0, climb(option) - roaming.escape.climb)
    const roomy = options.filter((option) => this.clear(car, option.direction, option.steer))
    const stopped = Math.abs(car.speed) < roaming.wedge.still
    this.wedged = stopped && roomy.length === 0
    this.wedges = this.wedged ? this.wedges + 1 : 0
    if (this.wedges === 1) this.wedgedAt = this.clock
    if (this.wedges > roaming.wedge.tries && this.clock - this.wedgedAt > roaming.wedge.patience)
      return this.rescue(car)
    if (this.wedged) {
      this.turnSide = this.failures % 2 ? side : -side
      this.turning = roaming.wedge.longest
      this.startLeg(car, preferred, preferred < 0 ? this.turnSide : -this.turnSide)
      this.stillFor = 0
      this.trail = []
      return this.turn(car, dt, 0)
    }
    const open = roomy.sort((one, other) => tooSteep(one) - tooSteep(other))
    if (open.every((option) => this.tried.has(name(option)))) this.tried.clear()
    const chosen = open.find((option) => !this.tried.has(name(option)))
    if (chosen) this.tried.add(name(chosen))
    this.escapeDirection = chosen?.direction ?? 0
    this.escapeSteer = chosen?.steer ?? 0
    const footprint = bodyFootprint(car.world.settings)
    const length = footprint.front + footprint.rear
    this.escape = roaming.escape.time + roaming.escape.perLength * length
    this.escapeReach = Math.max(roaming.escape.distance, length * roaming.escape.lengths)
    if (stopped && Math.hypot(ground.slopeX, ground.slopeS) > roaming.escape.steep) {
      this.escape *= roaming.escape.longer
      this.escapeReach *= roaming.escape.longer
    }
    this.escapeFrom = { x: car.x, s: car.s }
    this.way = null
    this.turning = 0
    this.stillFor = 0
    this.trail = []
    return this.escaping(car, dt)
  }

  private escaping(car: CarPhysics, dt: number): Input {
    this.mode = 'escape'
    this.escape -= dt
    const travelled = Math.hypot(car.x - this.escapeFrom.x, car.s - this.escapeFrom.s)
    if (travelled > this.escapeReach) this.escape = 0
    this.legCheck -= dt
    if (this.legCheck <= 0 && this.escapeDirection) {
      this.legCheck = roaming.leg.check
      if (!this.clear(car, this.escapeDirection, this.escapeSteer)) this.escape = 0
    }
    this.pushing = this.escapeDirection
    if (this.escapeDirection === 0) return this.creep(car, 1, 0, 0)
    return this.creep(car, this.escapeDirection, roaming.creep, this.escapeSteer)
  }

  private creep(car: CarPhysics, direction: number, limit: number, steer: number): Input {
    const v = car.speed
    const surface = car.world.footing(car.x, car.s, car.suspension.footing(car))
    const grade = -Math.sin(car.yaw) * surface.slopeX + Math.cos(car.yaw) * surface.slopeS
    let throttle = 0
    let brake = 0
    if (limit === 0) brake = Math.abs(v) > 0.2 ? 1 : 0
    else if (direction > 0) {
      if (v < -roaming.settled) throttle = 0.7
      else if (v > limit) brake = clamp(0.25 + (v - limit) * 0.8, 0.25, 1)
      else
        throttle = clamp(0.3 + Math.max(0, grade) * 1.4 + (limit - v) * 0.1, 0.3, 1) * car.feather
    } else if (v > roaming.settled) brake = 1
    else if (v < -limit) throttle = clamp(0.25 + (-limit - v) * 0.8, 0.25, 1)
    else brake = clamp(0.35 + Math.max(0, -grade) * 1.4 + (limit + v) * 0.1, 0.35, 1)
    return {
      throttle,
      brake,
      regenBrake: 0,
      steer: clamp(steer, -1, 1),
      steeringSource: 'automatic',
      handbrake: false,
      boost: false,
    }
  }

  private pedalTo(car: CarPhysics, target: number, steer: number): Input {
    const settings = car.world.settings
    const metrics = fitCar(settings).metrics
    const surface = car.world.footing(car.x, car.s, car.suspension.footing(car))
    const grip = car.drivingGrip(surface.onRoad, surface.sand) * car.tyreGrip * gravity
    const grade = -Math.sin(car.yaw) * surface.slopeX + Math.cos(car.yaw) * surface.slopeS
    const pedals = cruisePedals(
      car.speed,
      target,
      metrics,
      settings.power,
      grip * 2,
      grip * 0.6,
      surface.onRoad,
      grade,
      reverseDriveFactor(car.speed, car.driveForce, metrics),
      car.gearPull(),
    )
    const parked = Math.abs(car.speed) < roaming.unpark.speed
    const nudge = parked && target > 0 && pedals.throttle < roaming.unpark.pedal
    return {
      throttle: nudge ? roaming.unpark.pedal : pedals.throttle * car.feather,
      brake: nudge ? 0 : pedals.brake,
      regenBrake: nudge ? 0 : pedals.regenBrake,
      steer: clamp(steer, -1, 1),
      steeringSource: 'automatic',
      handbrake: false,
      boost: false,
    }
  }

  private recover(car: CarPhysics, heading: number, dt: number): Input | null {
    const rules = racecraft.recovery
    const v = car.speed
    if (this.recovering <= 0) {
      this.stuck =
        Math.abs(v) < 0.8 && !(!this.fenced && car.leaning) && !this.lame
          ? this.stuck + dt * (this.holding ? rules.patient : 1)
          : 0
      const facingAway = Math.abs(heading) > rules.facing && Math.abs(v) < 4
      if (facingAway || this.stuck > rules.stuck) {
        this.recovering = rules.longest
        this.stuck = 0
        this.lame = 0
      } else return null
    }
    this.recovering -= dt
    this.mode = 'recover'
    if (Math.abs(heading) < rules.aligned && this.recovering < rules.longest - 1) {
      this.recovering = 0
      this.line.count = 0
      return null
    }
    const side = Math.sign(heading) || 1
    const forward = Math.floor((rules.longest - this.recovering) / rules.shuffle) % 2 === 1
    const settle = forward ? v < -0.5 : v > 0.5
    return {
      throttle: forward ? (settle ? 1 : 0.45) : 0,
      brake: forward ? 0 : 1,
      regenBrake: 0,
      steer: settle ? 0 : forward ? -side : side,
      steeringSource: 'automatic',
      handbrake: false,
      boost: false,
    }
  }

  plan(car: CarPhysics, along: number, offset: number, heading: number) {
    const world = car.world
    const settings = world.settings
    const metrics = fitCar(settings).metrics
    const footprint = bodyFootprint(settings)
    const v = Math.max(0, car.speed)
    const line = this.line
    const spacing = racecraft.spacing
    const count = this.sight(v, metrics.brake)
    line.count = count
    const rider = settings.vehicle === 'motorcycle' ? racecraft.rider.margin : 0
    const room = world.roadway.halfWidth - footprint.halfWidth - rider
    const keepLane = this.sharing(car)
    const side = Math.sign(car.lane) || 1
    const inner = Math.max(
      footprint.halfWidth + racecraft.centreLine,
      Math.min(Math.abs(car.lane), footprint.halfWidth + racecraft.centreKeep),
    )
    const own = side * offset
    const overtake = this.overtake
    const shiftHere = overtake.offsetAt(along) ?? own
    this.meeting = keepLane && this.meets(car, along, v, footprint)
    const kerb = room - racecraft.hazard.edge
    const fastMargin = racecraft.fastMargin.perSpeed * Math.max(0, v - racecraft.fastMargin.from)
    for (let i = 0; i < count; i++) {
      const s = along + i * spacing
      const road = world.road(s)
      line.along[i] = s
      this.centerX[i] = road.x
      this.normalX[i] = Math.cos(road.yaw)
      this.normalS[i] = Math.sin(road.yaw)
      this.height[i] = road.y
      const margin =
        racecraft.margin +
        racecraft.marginSway * (0.5 + 0.5 * smoothNoise(this.seed + 3, s / racecraft.lineCell))
      const bound = Math.max(0.1, room - margin)
      const drift = smoothNoise(this.seed + 5, s / racecraft.lineCell)
      const shifted = keepLane ? overtake.offsetAt(s) : null
      if (shifted !== null) {
        const deviation = own - shiftHere
        const swerve = this.swerve(Math.abs(deviation), v, metrics.wheelbase)
        const ease = swerve > 0 ? Math.min(1, (i * spacing) / swerve) : 1
        const settled = ease * ease * (3 - 2 * ease)
        const centre = side * (shifted + deviation * (1 - settled))
        const [most, spread] = overtake.threading
          ? [kerb, overtaking.weave.spread]
          : [bound, racecraft.merge.spread]
        const low = Math.max(-most, centre - spread)
        const high = Math.min(most, centre + spread)
        this.middle[i] = (low + high) / 2
        this.bound[i] = Math.max(0.05, (high - low) / 2)
        this.bias[i] = side * shifted
      } else if (keepLane) {
        const reach = this.meeting ? kerb : bound
        const outer = Math.max(inner, reach)
        const shortfall = Math.max(0, inner - own, own - outer)
        const merge = this.swerve(shortfall, v, metrics.wheelbase)
        const ease = merge > 0 ? Math.min(1, (i * spacing) / merge) : 1
        const settled = ease * ease * (3 - 2 * ease)
        const low = Math.min(inner, Math.max(-reach, own + (inner - own) * settled))
        const high = Math.max(outer, Math.min(reach, own + (outer - own) * settled))
        this.middle[i] = (side * (low + high)) / 2
        this.bound[i] = (high - low) / 2
        this.bias[i] = this.meeting ? side * outer : car.lane + drift * 0.12
      } else {
        this.middle[i] = 0
        this.bound[i] = Math.max(0.1, bound - fastMargin)
        this.bias[i] =
          settings.roadMode === 'straight'
            ? car.lane + drift * 0.12
            : drift * racecraft.lineSway * bound
      }
      this.keepOffBarriers(
        i,
        world,
        s,
        footprint.halfWidth + rider,
        keepLane ? Math.abs(car.lane) : 0,
      )
      this.fixed[i] = 0
    }
    this.easeFrom(offset, count, spacing, v, metrics.wheelbase)
    const { blocked, crawl, from, to } = this.avoid(car, along, count, spacing, v, footprint)
    this.fixed[0] = 1
    line.offset[0] = offset
    this.assemble(count, spacing, heading)
    for (let pass = 0; pass < 12; pass++) {
      this.solve(count)
      let changed = false
      for (let i = 1; i < count; i++) {
        const middle = this.middle[i] as number
        const limit = this.bound[i] as number
        const value = (line.offset[i] as number) - middle
        if (!this.fixed[i]) {
          if (Math.abs(value) <= limit) continue
          line.offset[i] = middle + Math.sign(value) * limit
          this.fixed[i] = 1
          changed = true
        } else if ((value > 0 ? 1 : -1) * this.gradient(i, count) > 0) {
          this.fixed[i] = 0
          changed = true
        }
      }
      if (!changed) break
    }
    for (let i = 1; i < count; i++) {
      const middle = this.middle[i] as number
      const limit = this.bound[i] as number
      line.offset[i] = clamp(line.offset[i] as number, middle - limit, middle + limit)
    }
    for (let i = 0; i < count; i++) {
      const o = line.offset[i] as number
      line.x[i] = (this.centerX[i] as number) + o * (this.normalX[i] as number)
      line.s[i] = (line.along[i] as number) + o * (this.normalS[i] as number)
    }
    this.measure(count)
    const charged = car.nitro.level > 0 || car.boosting
    const fastest =
      reachableSpeed(car.world.settings) *
      (1 + (charged ? nitroLayout.overspeed * racecraft.boost.headroom : 0))
    const ceiling =
      car.tyreGrip < racecraft.limp.below ? Math.min(fastest, racecraft.limp.speed) : fastest
    this.profile(car, count, ceiling, metrics.brake)
    for (let i = from; i <= to; i++) line.speed[i] = Math.min(line.speed[i] as number, crawl)
    for (let i = blocked; i < count; i++) line.speed[i] = 0
  }

  private gather(car: CarPhysics, from: number, to: number) {
    const world = car.world
    const { sample, band } = racecraft.hazard
    const edge = world.roadway.halfWidth + band
    this.hazards.length = 0
    const stamp = ++this.stamp
    const { lists, standing, loose } = this
    const least = from - sample
    const most = to + sample
    for (let s = from; s <= most; s += sample) {
      const x = world.road(s).x
      let solids: Iterable<Trunk> = loose
      if (lists) {
        standing.length = loose.length = 0
        lists(s, x, standing, loose)
        for (const trunks of standing) this.gatherRow(world, trunks, least, most, edge)
      } else solids = car.trunks(s, x)
      for (const solid of solids)
        if (solid.s >= least && solid.s <= most)
          this.beware(solid, this.besideRoad(world, solid, edge), stamp)
    }
  }

  private gatherRow(
    world: World,
    trunks: readonly Trunk[],
    least: number,
    most: number,
    edge: number,
  ) {
    const row = this.rowOf(trunks)
    if (row.stamp === this.stamp) return
    row.stamp = this.stamp
    const { along, places } = row
    for (let index = 0; index < along.length; index++) {
      const at = along[index] as number
      if (at < least || at > most) continue
      let known = places[index]
      if (known === null) continue
      const solid = trunks[index] as Trunk
      if (known === undefined) {
        known = this.besideRoad(world, solid, edge)
        places[index] = known
      }
      this.beware(solid, known, this.stamp)
    }
  }

  private rowOf(solids: readonly Trunk[]) {
    let row = this.rows.get(solids)
    if (row?.along.length !== solids.length) {
      row = {
        along: solids.map((solid) => solid.s),
        places: new Array<undefined>(solids.length).fill(undefined),
        stamp: 0,
      }
      this.rows.set(solids, row)
    }
    return row
  }

  private besideRoad(world: World, solid: Trunk, edge: number) {
    let known = this.nearRoad.get(solid)
    if (known === undefined) {
      const centre = world.road(solid.s)
      known = null
      if (Math.abs(solid.x - centre.x) * Math.cos(centre.yaw) < edge + solid.radius + 3) {
        const frame = roadCoordinates(world, solid.x, solid.s)
        if (
          Math.abs(frame.distance) - solid.radius < edge &&
          solid.top - frame.road.y > racecraft.hazard.low
        )
          known = { s: frame.s, offset: frame.distance, stamp: 0 }
      }
      this.nearRoad.set(solid, known)
    }
    return known
  }

  private beware(solid: Trunk, known: Beside | null, stamp: number) {
    if (!known || known.stamp === stamp) return
    known.stamp = stamp
    this.hazards.push({
      s: known.s,
      offset: known.offset,
      radius: solid.radius,
      wide: solid.material === 'car' || solid.material === 'animal',
    })
  }

  private avoid(
    car: CarPhysics,
    along: number,
    count: number,
    spacing: number,
    v: number,
    footprint: { front: number; rear: number; halfWidth: number },
  ) {
    const hazard = racecraft.hazard
    if (
      this.watchClock - this.gathered >= hazard.every ||
      !(Math.abs(along - this.gatheredAt) < hazard.sample)
    ) {
      this.gathered = this.watchClock
      this.gatheredAt = along
      this.gather(car, along - spacing, along + Math.min(hazard.reach, count * spacing))
    }
    const clear = { blocked: count, crawl: Number.POSITIVE_INFINITY, from: 1, to: 0 }
    const stillCars = this.stationary(car, along, count * spacing)
    if (!this.hazards.length && !stillCars.length) return clear
    const world = car.world
    const half = footprint.halfWidth
    const length = Math.max(footprint.front, footprint.rear)
    const edge = world.roadway.halfWidth - half - hazard.edge
    const side = Math.sign(car.lane) || 1
    const own = roadCoordinates(world, car.x, car.s).distance
    let blocked = count
    let squeeze = Number.POSITIVE_INFINITY
    let squeezeEnd = 0
    let squeezeEdge = Number.POSITIVE_INFINITY
    for (const solid of this.hazards.length ? [...this.hazards, ...stillCars] : stillCars) {
      const need =
        solid.radius + half + (solid.wide ? hazard.wide : hazard.clearance) + hazard.perSpeed * v
      const span = solid.radius + length + 2
      const beside =
        solid.wide &&
        solid.s - along < hazard.beside &&
        Math.abs(solid.offset - own) > solid.radius + half
      const first = Math.max(1, Math.ceil((solid.s - span - along) / spacing))
      const last = Math.min(count - 1, Math.floor((solid.s + span - along) / spacing))
      for (let i = first; i <= last; i++) {
        const middle = this.middle[i] as number
        const bound = this.bound[i] as number
        let low = middle - bound
        let high = middle + bound
        const homeward = (side > 0 ? low : -high) >= half + racecraft.centreLine
        const leftward = solid.offset >= (beside ? own : middle)
        if (leftward) high = Math.min(high, solid.offset - need)
        else low = Math.max(low, solid.offset + need)
        if (high < low) {
          const limit = leftward ? solid.offset - need : solid.offset + need
          if (leftward ? limit < -edge : limit > edge) {
            blocked = Math.min(
              blocked,
              Math.max(
                1,
                Math.floor(
                  (solid.s - solid.radius - footprint.front - hazard.stop - along) / spacing,
                ),
              ),
            )
            continue
          }
          low = leftward ? Math.max(-edge, limit - hazard.slot) : limit
          high = leftward ? limit : Math.min(edge, limit + hazard.slot)
        }
        this.middle[i] = (low + high) / 2
        this.bound[i] = Math.max(0.05, (high - low) / 2)
        const inner = side > 0 ? low : -high
        if (homeward && inner < half + racecraft.centreLine) {
          squeeze = Math.min(squeeze, along + i * spacing)
          squeezeEnd = Math.max(squeezeEnd, along + i * spacing)
          squeezeEdge = Math.min(squeezeEdge, inner - half)
        }
      }
    }
    let crawl = Number.POSITIVE_INFINITY
    if (squeeze < Number.POSITIVE_INFINITY && this.sharing(car)) {
      const clearIn = (squeezeEnd + length - along) / Math.max(v, 5)
      for (const other of car.traffic()) {
        if (other.direction > 0) continue
        const ahead = other.s - along
        if (ahead < 0 || other.s < squeeze - hazard.meet) continue
        if (other.s - squeezeEnd >= other.speed * (clearIn + hazard.oncoming) + hazard.meet)
          continue
        const room = squeezeEdge - (side * other.offset + other.halfWidth)
        if (room >= hazard.roomy) continue
        if (room >= hazard.pinch) {
          crawl = Math.min(crawl, hazard.creep.base + hazard.creep.perMetre * room)
          continue
        }
        blocked = Math.min(
          blocked,
          Math.max(1, Math.floor((squeeze - footprint.front - hazard.stop - along) / spacing)),
        )
      }
    }
    return {
      blocked,
      crawl,
      from: Math.max(1, Math.floor((squeeze - length - hazard.meet - along) / spacing)),
      to: Math.min(count - 1, Math.ceil((squeezeEnd + length - along) / spacing)),
    }
  }

  private meets(
    car: CarPhysics,
    along: number,
    v: number,
    footprint: { front: number; rear: number; halfWidth: number },
  ) {
    const rules = racecraft.kerbward
    const side = Math.sign(car.lane) || 1
    const own = Math.abs(car.lane) - footprint.halfWidth
    for (const other of car.traffic()) {
      if (other.direction > 0) continue
      const ahead = other.s - along
      if (ahead < -(footprint.rear + other.halfLength)) continue
      if (ahead > footprint.front + (v + Math.max(0, other.speed)) * rules.ahead) continue
      if (own - side * other.offset - other.halfWidth < rules.tight) return true
    }
    return false
  }

  private sharing(car: CarPhysics) {
    if (car.world.settings.traffic !== 'off') return true
    const { behind, ahead } = racecraft.company
    for (const other of car.traffic()) {
      const along = other.s - car.s
      if (along > -behind && along < ahead) return true
    }
    return false
  }

  private stationary(car: CarPhysics, along: number, reach: number) {
    const found: { s: number; offset: number; radius: number; wide: boolean }[] = []
    if (!this.sharing(car)) return found
    for (const other of car.traffic()) {
      if (Math.abs(other.speed) > racecraft.hazard.still) continue
      if (this.overtake.threads(other)) continue
      if (other.s < along - other.halfLength || other.s > along + reach) continue
      const ends = Math.max(0, other.halfLength - other.halfWidth)
      for (const end of [-1, 0, 1])
        found.push({
          s: other.s + end * ends,
          offset: other.offset,
          radius: other.halfWidth,
          wide: true,
        })
    }
    return found
  }

  private keepOffBarriers(i: number, world: World, s: number, halfWidth: number, floor: number) {
    const middle = this.middle[i] as number
    const bound = this.bound[i] as number
    let low = middle - bound
    let high = middle + bound
    const cell = Math.floor(s / racecraft.spacing)
    const reach = Math.ceil(racecraft.barrier.reach / racecraft.spacing)
    let right = Number.POSITIVE_INFINITY
    let left = Number.POSITIVE_INFINITY
    for (let near = cell - reach; near <= cell + 1 + reach; near++) {
      right = Math.min(right, this.barrierCell(world, near, 1))
      left = Math.min(left, this.barrierCell(world, near, -1))
    }
    high = Math.min(high, Math.max(floor, right - halfWidth - racecraft.barrier.clearance))
    low = Math.max(low, -Math.max(floor, left - halfWidth - racecraft.barrier.clearance))
    if (high < low) {
      const meet = (low + high) / 2
      low = meet
      high = meet
    }
    this.middle[i] = (low + high) / 2
    this.bound[i] = Math.max(0.05, (high - low) / 2)
  }

  private barrierCell(world: World, cell: number, side: number) {
    if (this.barrierWorld !== world || this.barriers.size > 8 * capacity) {
      this.barriers.clear()
      this.barrierWorld = world
    }
    const key = 2 * cell + (side > 0 ? 1 : 0)
    let face = this.barriers.get(key)
    if (face === undefined) {
      face = barrierFace(world, cell * racecraft.spacing, side) ?? Number.POSITIVE_INFINITY
      this.barriers.set(key, face)
    }
    return face
  }

  private easeFrom(offset: number, count: number, spacing: number, v: number, wheelbase: number) {
    if (count < 2) return
    const middle = this.middle[1] as number
    const bound = this.bound[1] as number
    const outside = offset - clamp(offset, middle - bound, middle + bound)
    if (outside === 0) return
    const settle = this.swerve(Math.abs(outside), v, wheelbase)
    for (let i = 1; i < count; i++) {
      const ease = settle > 0 ? Math.min(1, (i * spacing) / settle) : 1
      if (ease >= 1) break
      const extra = outside * (1 - ease * ease * (3 - 2 * ease))
      const here = this.middle[i] as number
      const width = this.bound[i] as number
      const low = here - width + Math.min(0, extra)
      const high = here + width + Math.max(0, extra)
      this.middle[i] = (low + high) / 2
      this.bound[i] = (high - low) / 2
    }
  }

  private swerve(shortfall: number, v: number, wheelbase: number) {
    const { perMetre, perSpeed } = racecraft.merge
    return Math.min(shortfall * (perMetre + perSpeed * v), turnLength(shortfall, v, wheelbase))
  }

  private gradient(i: number, count: number) {
    const offset = this.line.offset
    let sum = -(this.load[i] as number)
    for (let k = -2; k <= 2; k++) {
      const j = i + k
      if (j >= 0 && j < count) sum += (this.system[i * 5 + 2 + k] as number) * (offset[j] as number)
    }
    return sum
  }

  private assemble(count: number, spacing: number, heading: number) {
    const matrix = this.system
    const rhs = this.load
    const line = this.line
    matrix.fill(0, 0, count * 5)
    rhs.fill(0, 0, count)
    const nx = this.normalX
    const ns = this.normalS
    const cx = this.centerX
    const cs = line.along
    const indices = [0, 0, 0]
    const weights = [0, 0, 0]
    const add = (size: number, scale: number) => {
      let baseX = 0
      let baseS = 0
      for (let a = 0; a < size; a++) {
        const i = indices[a] as number
        const w = weights[a] as number
        baseX += w * (cx[i] as number)
        baseS += w * ((cs[i] as number) - (cs[0] as number))
      }
      for (let a = 0; a < size; a++) {
        const i = indices[a] as number
        const wi = weights[a] as number
        const nxi = nx[i] as number
        const nsi = ns[i] as number
        rhs[i] = (rhs[i] as number) - scale * wi * (nxi * baseX + nsi * baseS)
        for (let b = 0; b < size; b++) {
          const j = indices[b] as number
          const band = j - i + 2
          matrix[i * 5 + band] =
            (matrix[i * 5 + band] as number) +
            scale *
              wi *
              (weights[b] as number) *
              (nxi * (nx[j] as number) + nsi * (ns[j] as number))
        }
      }
    }
    const curve = 1 / (spacing * spacing)
    for (let i = 1; i < count - 1; i++) {
      indices[0] = i - 1
      indices[1] = i
      indices[2] = i + 1
      weights[0] = curve
      weights[1] = -2 * curve
      weights[2] = curve
      add(3, 1)
    }
    for (let i = 0; i < count - 1; i++) {
      indices[0] = i
      indices[1] = i + 1
      weights[0] = -1 / spacing
      weights[1] = 1 / spacing
      add(2, racecraft.lengthWeight)
    }
    for (let i = 0; i < count; i++) {
      matrix[i * 5 + 2] = (matrix[i * 5 + 2] as number) + racecraft.biasWeight
      rhs[i] = (rhs[i] as number) + racecraft.biasWeight * (this.bias[i] as number)
    }
    if (count > 1) {
      const slope = Math.tan(clamp(heading, -1.2, 1.2))
      const w = racecraft.headingWeight / (spacing * spacing)
      matrix[2] = (matrix[2] as number) + w
      matrix[3] = (matrix[3] as number) - w
      matrix[5 + 1] = (matrix[5 + 1] as number) - w
      matrix[5 + 2] = (matrix[5 + 2] as number) + w
      rhs[0] = (rhs[0] as number) + w * slope * spacing
      rhs[1] = (rhs[1] as number) - w * slope * spacing
    }
  }

  private solve(count: number) {
    const matrix = this.matrix
    const rhs = this.rhs
    const line = this.line
    matrix.set(this.system.subarray(0, count * 5))
    rhs.set(this.load.subarray(0, count))
    for (let j = 0; j < count; j++) {
      if (!this.fixed[j]) continue
      const value = line.offset[j] as number
      for (let k = -2; k <= 2; k++) {
        const i = j + k
        if (i < 0 || i >= count || i === j) continue
        rhs[i] = (rhs[i] as number) - (matrix[i * 5 + 2 - k] as number) * value
        matrix[i * 5 + 2 - k] = 0
        matrix[j * 5 + 2 + k] = 0
      }
      matrix[j * 5 + 2] = 1
      rhs[j] = value
    }
    solveBanded(matrix, rhs, count)
    for (let i = 0; i < count; i++) line.offset[i] = rhs[i] as number
  }

  private profile(car: CarPhysics, count: number, topSpeed: number, brake: number) {
    const settings = car.world.settings
    const line = this.line
    const curvature = this.curvature
    for (let i = 1; i < count - 1; i++) {
      const ax = (line.x[i - 1] as number) - (line.x[i] as number)
      const as = (line.s[i - 1] as number) - (line.s[i] as number)
      const bx = (line.x[i + 1] as number) - (line.x[i] as number)
      const bs = (line.s[i + 1] as number) - (line.s[i] as number)
      const cross = ax * bs - as * bx
      const span = Math.hypot(ax, as) * Math.hypot(bx, bs) * Math.hypot(ax - bx, as - bs)
      curvature[i] = span > 0 ? (2 * Math.abs(cross)) / span : 0
    }
    curvature[0] = curvature[1] ?? 0
    curvature[count - 1] = curvature[count - 2] ?? 0
    let previous = curvature[0] as number
    for (let i = 1; i < count - 1; i++) {
      const here = curvature[i] as number
      curvature[i] = (previous + 2 * here + (curvature[i + 1] as number)) / 4
      previous = here
    }
    const chassis = car.suspension.metrics
    const tipping = chassis.trackWidth
      ? (chassis.trackWidth / (2 * chassis.centerOfMassHeight)) * racecraft.wary
      : Number.POSITIVE_INFINITY
    const grip =
      Math.min(car.corneringGrip(true) * car.tyreGrip, racecraft.ceiling, tipping) * gravity
    const limits = settings.vehicle === 'motorcycle' ? racecraft.rider : racecraft
    const confidence = this.confidence
    const bike = settings.vehicle === 'motorcycle'
    for (let i = 0; i < count; i++) {
      const sure = judgement(this.seed, line.along[i] as number) * confidence
      const lateral = grip * limits.cornering * (bike ? Math.min(1, sure) : sure)
      let k = Math.max(curvature[i] as number, 0.00001)
      if (bike && i > 0 && i < count - 1) {
        const bend =
          Math.abs((this.normalS[i + 1] as number) - (this.normalS[i - 1] as number)) /
          (2 * racecraft.spacing)
        k = Math.max(k, bend)
      }
      let limit = Math.min(topSpeed, Math.sqrt(lateral / k))
      if (i > 0 && i < count - 1) {
        const rise =
          ((this.height[i - 1] as number) -
            2 * (this.height[i] as number) +
            (this.height[i + 1] as number)) /
          (racecraft.spacing * racecraft.spacing)
        if (rise < 0) limit = Math.min(limit, Math.sqrt((gravity * racecraft.crest * sure) / -rise))
      }
      line.speed[i] = limit
    }
    for (let i = count - 2; i >= 0; i--) {
      const next = line.speed[i + 1] as number
      const sure = judgement(this.seed, line.along[i] as number) * confidence
      const total = grip * sure
      const cornering = next * next * (curvature[i] as number)
      const spare = bike
        ? Math.max(0, total - cornering)
        : Math.sqrt(Math.max(0, total * total - cornering * cornering))
      const grade =
        ((this.height[i + 1] as number) - (this.height[i] as number)) /
        Math.max(0.1, (line.distance[i + 1] as number) - (line.distance[i] as number))
      const decel = Math.max(0.8, Math.min(brake, spare) * limits.braking + grade * gravity * 0.9)
      const span = (line.distance[i + 1] as number) - (line.distance[i] as number)
      line.speed[i] = Math.min(line.speed[i] as number, Math.sqrt(next * next + 2 * decel * span))
    }
    line.limit = grip
  }

  private pointAt(distance: number) {
    const line = this.line
    const last = line.count - 1
    let i = 0
    while (i < last - 1 && (line.distance[i + 1] as number) < distance) i++
    const from = line.distance[i] as number
    const to = line.distance[i + 1] as number
    const t = to > from ? clamp((distance - from) / (to - from), 0, 1) : 0
    return {
      x: (line.x[i] as number) + ((line.x[i + 1] as number) - (line.x[i] as number)) * t,
      s: (line.s[i] as number) + ((line.s[i + 1] as number) - (line.s[i] as number)) * t,
      normalX: this.normalX[i] as number,
      normalS: this.normalS[i] as number,
    }
  }

  private progress(along: number) {
    const line = this.line
    const first = line.along[0] as number
    const index = clamp((along - first) / racecraft.spacing, 0, line.count - 1)
    const i = Math.min(line.count - 2, Math.floor(index))
    const t = index - i
    return (
      (line.distance[i] as number) +
      ((line.distance[i + 1] as number) - (line.distance[i] as number)) * t
    )
  }

  private steer(
    car: CarPhysics,
    v: number,
    wheelbase: number,
    travelled: number,
    along: number,
    offset: number,
  ) {
    const rules = racecraft.pursuit
    if (this.overtake.threading) return this.threadNeedle(car, v, wheelbase, along)
    const reach = clamp(rules.base + rules.perSpeed * v, rules.least, rules.most)
    const aim = this.pointAt(travelled + reach)
    const line = this.line
    const index = clamp(
      ((along - (line.along[0] as number)) / racecraft.spacing) | 0,
      0,
      Math.max(0, line.count - 2),
    )
    const step = clamp((along - (line.along[index] as number)) / racecraft.spacing, 0, 1)
    const planned =
      (line.offset[index] as number) +
      ((line.offset[index + 1] as number) - (line.offset[index] as number)) * step
    const drift = clamp(planned - offset, -rules.hold, rules.hold) * rules.track
    const settings = car.world.settings
    const wobble = this.meeting
      ? 0
      : this.wobble *
        (settings.roadMode === 'straight' ? 0.25 : settings.vehicle === 'motorcycle' ? 0.45 : 1)
    const aimX = aim.x + aim.normalX * wobble - car.x
    const aimS = aim.s + aim.normalS * wobble - car.s
    const course =
      car.yaw -
      (settings.vehicle === 'motorcycle'
        ? 0
        : this.carriedSlip(v, index + step, wheelbase, settings))
    const right = aimX * Math.cos(course) + aimS * Math.sin(course) + (line.count > 1 ? drift : 0)
    const length = Math.max(1, aimX * aimX + aimS * aimS)
    let curvature = (-2 * right) / length
    if (car.world.settings.vehicle === 'motorcycle' && v > 0) {
      const limit = this.line.limit / (v * v)
      curvature = clamp(curvature, -limit, limit)
    }
    return Math.atan(wheelbase * curvature) / steeringLimit(car.speed, car.world.settings.vehicle)
  }

  private threadNeedle(car: CarPhysics, v: number, wheelbase: number, along: number) {
    const { share, perSpeed } = racecraft.needle
    const aimed = Math.max(this.overtake.aim, share * wheelbase) + perSpeed * v
    const ahead = along + aimed * Math.cos(car.world.road(along).yaw)
    const road = car.world.road(ahead)
    const offset = (Math.sign(car.lane) || 1) * (this.overtake.offsetAt(ahead) ?? 0)
    const aim = roadPoint(road, ahead, offset)
    const x = aim.x - car.x
    const s = aim.s - car.s
    const right = x * Math.cos(car.yaw) + s * Math.sin(car.yaw)
    const curvature = (-2 * right) / Math.max(1, x * x + s * s)
    return Math.atan(wheelbase * curvature) / steeringLimit(car.speed, car.world.settings.vehicle)
  }

  private carriedSlip(v: number, at: number, wheelbase: number, settings: Settings) {
    const line = this.line
    if (line.count < 3 || line.limit <= 0) return 0
    const rules = racecraft.slip
    const i = clamp(Math.round(at + (v * rules.lead) / racecraft.spacing), 1, line.count - 2)
    const ax = (line.x[i] as number) - (line.x[i - 1] as number)
    const as = (line.s[i] as number) - (line.s[i - 1] as number)
    const bx = (line.x[i + 1] as number) - (line.x[i] as number)
    const bs = (line.s[i + 1] as number) - (line.s[i] as number)
    const side = Math.sign(ax * bs - as * bx)
    const share = (v * v * (this.curvature[i] as number)) / line.limit
    return (
      side * rules.share * Math.min(1, rules.wheelbase / wheelbase) * slipFor(settings, share, v)
    )
  }

  private press(nitro: Nitro, throttle: number, dt: number) {
    this.boostClock += dt
    const rules = racecraft.boost
    const flip = this.boosting
      ? nitro === 'none' && (throttle === 0 || this.boostClock > rules.hold)
      : nitro === 'press' && this.boostClock > rules.rest
    if (flip) {
      this.boosting = !this.boosting
      this.boostClock = 0
    }
    return this.boosting
  }

  private limp(
    car: CarPhysics,
    dt: number,
    along: number,
    wish: number,
    leader: Leader | null,
    blocked: boolean,
  ) {
    const { slow, room, patience } = racecraft.lame
    const lame =
      car.fault.drag > 0 &&
      car.speed < slow &&
      wish > slow &&
      !blocked &&
      !(leader && leader.gap < room) &&
      !car
        .traffic()
        .some((other) =>
          this.inLane(car, along, other.s, other.offset, other.halfLength, other.halfWidth),
        )
    this.lame = lame ? this.lame + dt : 0
    if (this.lame < patience) return
    this.lame = 0
    this.repairs++
  }

  private laneBlocked(car: CarPhysics, along: number, dt: number) {
    this.wait -= dt
    if (this.wait <= 0) {
      this.gather(car, along, along + racecraft.lame.room)
      this.wait = racecraft.replan
    }
    return this.hazards.some(({ s, offset, radius }) =>
      this.inLane(car, along, s, offset, radius, radius),
    )
  }

  private inLane(
    car: CarPhysics,
    along: number,
    s: number,
    offset: number,
    halfLength: number,
    halfWidth: number,
  ) {
    const own = bodyFootprint(car.world.settings).halfWidth
    return (
      s > along &&
      s - halfLength < along + racecraft.lame.room &&
      Math.abs(offset - car.lane) < halfWidth + own
    )
  }

  private pedals(
    car: CarPhysics,
    dt: number,
    v: number,
    along: number,
    travelled: number,
  ): Omit<Input, 'steer' | 'steeringSource' | 'handbrake' | 'boost'> & { nitro: Nitro } {
    const settings = car.world.settings
    const metrics = fitCar(settings).metrics
    const line = this.line
    const latency = reaction(this.seed, along) * v
    let needed = 0
    let start = 0
    while (start < line.count - 1 && (line.distance[start + 1] as number) <= travelled) start++
    const overtake = this.overtake
    const leader = overtake.watching ? overtake.leader : car.leader()
    const surface = car.world.footing(car.x, car.s, car.suspension.footing(car))
    const grip = car.drivingGrip(surface.onRoad, surface.sand) * car.tyreGrip * gravity
    const turning = Math.abs(car.yawRate * v)
    const bike = settings.vehicle === 'motorcycle'
    const spare = bike
      ? Math.max(0, grip - turning)
      : Math.sqrt(Math.max(0, grip * grip - turning * turning))
    const available =
      Math.min(metrics.brake, spare) * (bike ? racecraft.rider.braking : racecraft.braking)
    const comfort = Math.min(
      overtake.watching ? overtake.comfort : following.comfort,
      Math.max(0.8, available * racecraft.followShare),
    )
    const target = Math.min(
      line.speed[Math.min(line.count - 1, start + 1)] as number,
      leader ? followLimit(leader, comfort) : Number.POSITIVE_INFINITY,
      overtake.cap,
    )
    let blocked = false
    if (leader) needed = followBraking(v, leader)
    if (v > overtake.cap)
      needed = Math.max(needed, Math.min(overtaking.drop + 2, (v - overtake.cap) * 1.2))
    for (let i = start + 1; i < line.count; i++) {
      const ahead = (line.distance[i] as number) - travelled
      const allowed = line.speed[i] as number
      if (allowed <= 0 && ahead < racecraft.lame.room) blocked = true
      if (allowed >= v) continue
      const room = Math.max(0.5, ahead - latency)
      needed = Math.max(needed, (v * v - allowed * allowed) / (2 * room))
    }
    const grade = -Math.sin(car.yaw) * surface.slopeX + Math.cos(car.yaw) * surface.slopeS
    if (overtake.threading && v > overtake.cap + racecraft.needle.over)
      return {
        throttle: 0,
        brake: clamp(Math.min(needed + v - overtake.cap, available) / metrics.brake, 0.05, 1),
        regenBrake: 0,
        nitro: 'none',
      }
    const resistance = metrics.rollingResistance * v + metrics.drag * v * v
    const full = forwardDriveForce(v, 1, false, metrics, settings.power)
    const { halt } = racecraft
    this.holding = target < halt.speed
    this.limp(car, dt, along, target, leader, blocked)
    if (this.holding && v < halt.below)
      return {
        throttle: 0,
        brake:
          v > halt.rolling
            ? clamp(
                (Math.max(needed * 1.08, halt.firm) + Math.max(0, grade) * gravity) / metrics.brake,
                halt.hold,
                1,
              )
            : 0,
        regenBrake: 1,
        nitro: 'none',
      }
    if (bike && needed > available * 0.45) {
      const decel = Math.min(needed * 1.08, Math.max(available, grip * 0.12))
      const force = resistance + 0.1 + grade * gravity - decel
      return {
        throttle: clamp(force / Math.max(0.1, full), 0, 1),
        brake: clamp(-force / metrics.brake, 0, 1),
        regenBrake: 0,
        nitro: 'none',
      }
    }
    if (needed > available * racecraft.brakeOnset)
      return {
        throttle: 0,
        brake: clamp((needed * 1.08) / metrics.brake, 0.05, 1),
        regenBrake: 0,
        nitro: 'none',
      }
    if (needed > available * 0.45) return { throttle: 0, brake: 0, regenBrake: 0, nitro: 'none' }
    const pedals = cruisePedals(
      car.speed,
      Math.max(1, target),
      metrics,
      settings.power,
      grip * 2,
      spare * 0.6,
      surface.onRoad,
      grade,
      reverseDriveFactor(car.speed, car.driveForce, metrics),
      car.gearPull(),
    )
    const traction = full > 0 ? clamp((spare * 0.95 + resistance) / full, 0.15, 1) : 1
    const pressing = overtake.press && target > v + 0.5
    const throttle = (pressing ? traction : Math.min(pedals.throttle, traction)) * car.feather
    const rules = racecraft.boost
    let straight = 0
    for (let k = start; k < Math.min(start + 5, line.count); k++)
      straight = Math.max(straight, this.curvature[k] as number)
    const press =
      throttle > rules.pedal &&
      v > rules.slowest &&
      target > v + rules.gap &&
      straight < rules.straight &&
      car.nitro.level >= rules.ready
    const keep =
      throttle > rules.keepThrottle &&
      v > rules.slowest &&
      target > v + rules.keepGap &&
      straight < rules.keepStraight &&
      car.nitro.level > 0
    return {
      throttle,
      brake: pedals.brake,
      regenBrake: pedals.regenBrake,
      nitro: press ? 'press' : keep ? 'keep' : 'none',
    }
  }
}
