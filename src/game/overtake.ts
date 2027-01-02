import { bodyFootprint } from './car-bodies'
import { forwardDriveForce } from './drive'
import { driverEye } from './driver-eye'
import { fitCar, reachableSpeed } from './engines'
import { following, followLimit, type Leader, type RoadUser } from './following'
import { garagesNear } from './garages'
import type { CarPhysics } from './physics'
import { roadCoordinates, roadLayout } from './road'
import { trafficLayout } from './traffic'
import { trafficPace, trafficRates } from './traffic-fleet'
import { angleDifference, clamp, type Settings, type World } from './world'

export const overtaking = {
  behind: 60,
  ahead: 900,
  step: 5,
  every: 0.2,
  watch: 160,
  look: 320,
  lookTime: 2,
  trigger: 1.5,
  patience: 2,
  launch: 2.2,
  queue: 4,
  spaced: 0.8,
  glance: 2.5,
  spawn: 10,
  nudge: 1,
  signal: 0.5,
  out: 1.8,
  back: 1.7,
  tuck: 1.6,
  clearance: { base: 1.1, perSpeed: 0.012 },
  rear: { time: 1, least: 8 },
  late: { time: 0.45, least: 5 },
  front: { time: 0.8, least: 8 },
  margin: { least: 10, time: 2 },
  slack: { least: 5, time: 1.5 },
  height: 1.2,
  roadside: { highlands: 25, alpine: 10, desert: 30, forest: 4, canyon: 12, fjord: 10, jungle: 3 },
  longest: 14,
  advantage: 3,
  platoon: 3,
  rest: { abort: 3, cancel: 0.8, done: 0.3, parked: 1 },
  garage: 40,
  radius: 100,
  pull: 0.92,
  cornering: 0.8,
  braking: 3.5,
  drop: 5,
  design: 1,
  judge: { factor: 1.05, extra: 1 },
  pullOut: { least: 8, time: 0.6 },
  hang: 0.3,
  ready: { time: 0.3 },
  poised: { time: 0.8 },
  settle: { trust: 0.6, doubt: 1 },
  runUp: 8,
  swingOut: { time: 1.5, gap: 2, side: 0.3, crawl: 4 },
  settleBack: 30,
  settleGrip: 0.5,
  blind: 4,
  share: { back: 0.5 },
  oncoming: 1.1,
  comfort: { near: 2.5, far: 2, ready: 4.5 },
  rider: { ready: 1.8, trigger: 1.5, rear: 0.8, out: 1.7, back: 1.6 },
  coach: { out: 2.6, back: 2.4, margin: 1.25 },
  swerve: { turn: 2.2, lateral: 2.5 },
  still: 0.5,
  parked: 1.5,
  jam: 3,
  berth: {
    side: 0.35,
    spare: 0.8,
    crawl: 2,
    rest: 1.5,
    most: 8,
    behind: 6,
    back: 4,
    straighten: 2.5,
    swing: 3,
    sharpest: 0.7,
    near: 2,
    grace: 0.6,
    straight: 0.06,
    relaxed: 1.6,
  },
  habit: { settle: 0.3, foresee: 1.4, fade: 0.15, moved: 0.25, least: 0.15 },
  tight: { gap: 0.5, room: 0.8, pace: 7, perMetre: 14 },
  weave: {
    reach: 24,
    most: 5,
    row: 9,
    clearances: [1.1, 0.8, 0.55, 0.35, 0.2],
    modest: 0.35,
    beside: 0.05,
    spread: 0.05,
    ease: 1.1,
    turn: 1.8,
    tightest: 4.5,
    slowest: 2.5,
    aim: 2.4,
    lap: 0.8,
  },
  dropped: 1,
  visibility: { clear: 2000, overcast: 2000, rain: 470, storm: 380, fog: 190 },
  slot: { brake: 3, wet: 2.2, firm: 4.5, tuck: 0.4 },
  nerve: { fade: 45, abort: 1, bump: 2, headway: 0.6, most: 4 },
} as const

const gravity = 9.81
const size = Math.ceil((overtaking.behind + overtaking.ahead) / overtaking.step) + 2

export type OvertakePhase = 'cruise' | 'follow' | 'signal' | 'out' | 'pass' | 'back' | 'abort'

interface Moment {
  time: number
  travelled: number
  speed: number
  gained: number
}

interface Shift {
  from: number
  to: number
  start: number
  end: number
}

interface Seen {
  car: RoadUser
  centre: number
  rear: number
  front: number
  side: number
}

const isParked = (car: RoadUser) => Math.abs(car.speed) < overtaking.parked

interface Habit {
  offset: number
  rate: number
  low: number
  high: number
}

interface Berth {
  line: number
  room: number
  inside: boolean
}

interface Weave {
  cars: Seen[]
  shifts: Shift[]
  clearance: number
  gap: number
  need: number
  aside: number
  pace: number
}

interface Assessment {
  time: number
  end: number
}

interface Context {
  car: CarPhysics
  v: number
  metrics: ReturnType<typeof fitCar>['metrics']
  footprint: { front: number; rear: number; halfWidth: number }
  grip: number
  top: number
  timing: { out: number; back: number }
  settings: Settings
  frame: ReturnType<typeof roadCoordinates>
}

export function turnLength(shortfall: number, v: number, wheelbase: number, toward = 0) {
  const { turn, lateral } = overtaking.swerve
  const radius = Math.max(wheelbase * turn, (v * v) / lateral)
  const turned = radius * toward
  return Math.max(
    0,
    2 * Math.sqrt(Math.max(0, shortfall) * radius + (turned * turned) / 2) - turned,
  )
}

export function retreatTime(reach: number, closing: number, drop: number = overtaking.drop) {
  const rise = Math.max(0, closing)
  if (reach + (rise * rise) / (2 * drop) < -4) return 0
  return (rise + Math.sqrt(Math.max(0, rise * rise + 2 * drop * (reach + 4)))) / drop
}

export function visibleReach(weather: Settings['weather']) {
  return overtaking.visibility[weather]
}

export function sightReach(weather: Settings['weather']) {
  return Math.min(visibleReach(weather), trafficLayout.ahead - overtaking.spawn)
}

export class Corridor {
  count = 0
  from = 0
  s = new Float64Array(size)
  x = new Float64Array(size)
  y = new Float64Array(size)
  yaw = new Float64Array(size)
  arc = new Float64Array(size)
  cap = new Float64Array(size)
  allowed = new Float64Array(size)
  grade = new Float64Array(size)
  bend = new Float64Array(size)
  pace = new Float64Array(size)
  clock = new Float64Array(size)
  design = 25
  private cos = new Float64Array(size)
  private sin = new Float64Array(size)
  private centreX = new Float64Array(size)
  private centreS = new Float64Array(size)
  private onward = new Float64Array(size)
  private views = new Float64Array(size).fill(Number.NaN)
  private viewLane = Number.NaN
  private viewEye = Number.NaN
  private viewReach = Number.NaN
  private viewHalf = Number.NaN

  build(
    world: Pick<World, 'road'>,
    from: number,
    lateral: number,
    design = 25,
    oncoming: number = trafficLayout.cornering,
  ) {
    this.design = design
    const { step } = overtaking
    const count = size
    this.count = count
    this.from = from
    this.views.fill(Number.NaN)
    for (let j = 0; j < count; j++) {
      const s = from + j * step
      const road = world.road(s)
      this.s[j] = s
      this.x[j] = road.x
      this.y[j] = road.y
      this.yaw[j] = road.yaw
      this.cos[j] = Math.cos(road.yaw)
      this.sin[j] = Math.sin(road.yaw)
    }
    this.arc[0] = 0
    for (let j = 1; j < count; j++)
      this.arc[j] =
        (this.arc[j - 1] as number) +
        Math.hypot(
          (this.x[j] as number) - (this.x[j - 1] as number),
          step,
          (this.y[j] as number) - (this.y[j - 1] as number),
        )
    for (let j = 0; j < count; j++) {
      const before = Math.max(0, j - 1)
      const after = Math.min(count - 1, j + 1)
      const turn = Math.abs(angleDifference(this.yaw[after] as number, this.yaw[before] as number))
      const span = Math.max(0.1, (this.arc[after] as number) - (this.arc[before] as number))
      const bend = Math.max(turn / span, 0.00001)
      this.bend[j] = bend
      this.cap[j] = Math.sqrt(lateral / bend)
      this.pace[j] = Math.min(design, Math.sqrt((oncoming * overtaking.oncoming) / bend))
      this.grade[j] =
        ((this.y[after] as number) - (this.y[before] as number)) /
        Math.max(0.1, (this.arc[after] as number) - (this.arc[before] as number))
    }
    this.clock[0] = 0
    for (let j = 1; j < count; j++)
      this.clock[j] =
        (this.clock[j - 1] as number) +
        ((this.arc[j] as number) - (this.arc[j - 1] as number)) /
          Math.max(1, ((this.pace[j] as number) + (this.pace[j - 1] as number)) / 2)
    this.allowed[count - 1] = this.cap[count - 1] as number
    for (let j = count - 2; j >= 0; j--) {
      const next = this.allowed[j + 1] as number
      const span = (this.arc[j + 1] as number) - (this.arc[j] as number)
      this.allowed[j] = Math.min(
        this.cap[j] as number,
        Math.sqrt(next * next + 2 * overtaking.braking * span),
      )
    }
  }

  arcAt(s: number) {
    const { step } = overtaking
    const last = this.count - 1
    const index = (s - this.from) / step
    if (index <= 0) return (this.arc[0] as number) + (s - this.from) * this.stretch(0)
    if (index >= last)
      return (this.arc[last] as number) + (s - (this.s[last] as number)) * this.stretch(last - 1)
    const i = Math.floor(index)
    const t = index - i
    return (this.arc[i] as number) + ((this.arc[i + 1] as number) - (this.arc[i] as number)) * t
  }

  timeAt(arc: number) {
    const last = this.count - 1
    if (arc <= 0) return arc / this.design
    if (arc >= (this.arc[last] as number))
      return (this.clock[last] as number) + (arc - (this.arc[last] as number)) / this.design
    const i = this.indexAt(arc, Math.floor(arc / overtaking.step))
    const span = (this.arc[i + 1] as number) - (this.arc[i] as number)
    const t = span > 0 ? (arc - (this.arc[i] as number)) / span : 0
    return (
      (this.clock[i] as number) + ((this.clock[i + 1] as number) - (this.clock[i] as number)) * t
    )
  }

  arrival(from: number, to: number) {
    return this.timeAt(from) - this.timeAt(to)
  }

  indexAt(arc: number, hint = 0) {
    let i = clamp(hint, 0, this.count - 2)
    while (i < this.count - 2 && (this.arc[i + 1] as number) <= arc) i++
    while (i > 0 && (this.arc[i] as number) > arc) i--
    return i
  }

  private stretch(i: number) {
    return ((this.arc[i + 1] as number) - (this.arc[i] as number)) / overtaking.step
  }

  sight(eyeX: number, eyeS: number, eyeY: number, lane: number, reach: number, half: number) {
    const { step, height } = overtaking
    const { x, y, s, cos, sin, arc, count, centreX, centreS, onward } = this
    const first = Math.max(1, Math.ceil((eyeS - this.from) / step))
    const base = this.arcAt(eyeS)
    let seen = first
    for (let k = first + 1; k < count; k++) {
      const nearer = k - 1
      const besideX = (x[nearer] as number) - eyeX
      const besideS = (s[nearer] as number) - eyeS
      centreX[nearer] = besideX
      centreS[nearer] = besideS
      onward[nearer] = besideX * -(sin[nearer] as number) + besideS * (cos[nearer] as number)
      const targetX = (x[k] as number) + (cos[k] as number) * lane - eyeX
      const targetS = (s[k] as number) + (sin[k] as number) * lane - eyeS
      const targetY = (y[k] as number) + height - eyeY
      let blocked = false
      for (let j = first; j < k; j++) {
        const turnCos = cos[j] as number
        const turnSin = sin[j] as number
        const across = targetX * -turnSin + targetS * turnCos
        if (across <= 0.000001) continue
        const t = (onward[j] as number) / across
        if (t <= 0 || t >= 1) continue
        const lateral =
          (targetX * t - (centreX[j] as number)) * turnCos +
          (targetS * t - (centreS[j] as number)) * turnSin
        if (Math.abs(lateral) > half || eyeY + targetY * t < (y[j] as number) + 0.1) {
          blocked = true
          break
        }
      }
      if (blocked) break
      seen = k
      if ((arc[k] as number) - base >= reach) break
    }
    return Math.min(reach, (arc[seen] as number) - base)
  }

  view(sample: number, lane: number, eye: number, reach: number, half: number) {
    if (
      this.viewLane !== lane ||
      this.viewEye !== eye ||
      this.viewReach !== reach ||
      this.viewHalf !== half
    ) {
      this.views.fill(Number.NaN)
      this.viewLane = lane
      this.viewEye = eye
      this.viewReach = reach
      this.viewHalf = half
    }
    const index = clamp(sample, 1, this.count - 2)
    const known = this.views[index] as number
    if (!Number.isNaN(known)) return known
    const seen = this.sight(
      (this.x[index] as number) + (this.cos[index] as number) * lane,
      (this.s[index] as number) + (this.sin[index] as number) * lane,
      (this.y[index] as number) + eye,
      -lane,
      reach,
      half,
    )
    this.views[index] = seen
    return seen
  }
}

export class Overtaker {
  phase: OvertakePhase = 'cruise'
  indicator: -1 | 0 | 1 = 0
  leader: Leader | null = null
  comfort: number = overtaking.comfort.near
  cap = Number.POSITIVE_INFINITY
  press = false
  watching = false
  replan = false
  sight = 0
  passed = 0
  attempts = 0
  aborts = 0
  committed = false
  corridor = new Corridor()
  private shift: Shift | null = null
  private group: RoadUser[] = []
  private seen: Seen[] = []
  private oncoming: Seen[] = []
  private clock = 0
  private evaluate = 0
  private followFor = 0
  private signalFor = 0
  private rest = 0
  private prospect = false
  private hang = false
  private poised = false
  private queued = false
  private clearing = 0
  private crossing = false
  private confidence = 0
  private tucking = false
  private beside = Number.POSITIVE_INFINITY
  private inside = false
  private habits = new WeakMap<RoadUser, Habit>()
  private berth = 0
  private jammed = 0
  backing = false
  swing: number | null = null
  private woven: Weave | null = null
  private thread: Weave | null = null
  private clear = false
  private bound = false
  private side = 1
  private lane = 2
  private desired = 0
  private hold = 0
  private garages: number[] = []
  private strikes = 0
  private bumps = -1
  private short = false
  private brake: number = overtaking.slot.brake
  private grip = gravity

  reset() {
    this.phase = 'cruise'
    this.bound = false
    this.indicator = 0
    this.leader = null
    this.comfort = overtaking.comfort.near
    this.cap = Number.POSITIVE_INFINITY
    this.press = false
    this.watching = false
    this.shift = null
    this.group = []
    this.seen = []
    this.oncoming = []
    this.evaluate = 0
    this.followFor = 0
    this.signalFor = 0
    this.prospect = false
    this.hang = false
    this.poised = false
    this.queued = false
    this.confidence = 0
    this.tucking = false
    this.committed = false
    this.strikes = 0
    this.bumps = -1
    this.woven = null
    this.thread = null
  }

  get nerve() {
    return Math.min(overtaking.nerve.most, this.strikes)
  }

  private get eager() {
    return this.prospect && this.confidence >= overtaking.settle.trust
  }

  get active() {
    return this.shift !== null
  }

  get passing() {
    return this.phase === 'out' || this.phase === 'pass' || this.phase === 'back'
  }

  get threading() {
    return this.thread !== null
  }

  get aim() {
    return this.thread ? overtaking.weave.aim : 0
  }

  threads(car: RoadUser) {
    return !!this.thread?.cars.some((seen) => seen.car === car)
  }

  offsetAt(s: number) {
    const shift = this.thread?.shifts.find(({ end }) => s < end) ?? this.shift
    if (!shift) return null
    const span = shift.end - shift.start
    const along = span > 0 ? clamp((s - shift.start) / span, 0, 1) : 1
    return shift.from + (shift.to - shift.from) * along * along * (3 - 2 * along)
  }

  update(car: CarPhysics, cars: readonly RoadUser[], dt: number) {
    this.clock += dt
    this.strikes = Math.max(0, this.strikes - dt / overtaking.nerve.fade)
    if (this.bumps >= 0 && car.hits > this.bumps && this.phase !== 'cruise') {
      this.strikes += overtaking.nerve.bump
      if (this.phase !== 'follow' && this.phase !== 'signal')
        this.returnHome(
          car.s,
          this.side * roadCoordinates(car.world, car.x, car.s).distance,
          Math.max(0, car.speed),
          1.5,
        )
      this.rest = Math.max(this.rest, overtaking.rest.abort * (1 + this.nerve))
    }
    this.bumps = car.hits
    this.study(cars, dt)
    this.brake = car.world.film.here > 0.3 ? overtaking.slot.wet : overtaking.slot.brake
    if (!cars.length) {
      if (this.phase !== 'cruise' || this.shift) {
        this.reset()
        this.replan = true
      }
      this.watching = false
      this.backing = false
      this.swing = null
      this.leader = null
      return
    }
    const world = car.world
    const settings = world.settings
    this.watching = true
    this.side = Math.sign(car.lane) || 1
    this.lane = Math.abs(car.lane)
    const frame = roadCoordinates(world, car.x, car.s)
    const own = this.side * frame.distance
    const v = Math.max(0, car.speed)
    const metrics = fitCar(settings).metrics
    const footprint = bodyFootprint(settings)
    const grip = car.drivingGrip(true) * car.tyreGrip * gravity
    const top = reachableSpeed(settings)
    this.grip = grip
    this.evaluate -= dt
    this.rest -= dt
    const fresh =
      this.evaluate <= 0 ||
      frame.s - this.corridor.from > overtaking.behind + 40 ||
      frame.s < this.corridor.from + overtaking.step
    if (fresh) {
      this.evaluate = overtaking.every
      const wet = world.film.here > 0.3
      this.corridor.build(
        world,
        frame.s - overtaking.behind,
        grip * overtaking.cornering,
        trafficRates(settings).speed * trafficPace.spread[1] * overtaking.design,
        wet ? trafficLayout.wetCornering : trafficLayout.cornering,
      )
      const eye = driverEye(settings.vehicle, settings.bike).y
      this.sight = this.corridor.sight(
        car.x,
        car.s,
        frame.road.y + eye,
        -this.side * this.lane,
        sightReach(settings.weather),
        world.roadway.halfWidth + roadLayout.verge + overtaking.roadside[settings.landscape],
      )
      const ahead = this.corridor.indexAt(this.corridor.arcAt(frame.s))
      let slowest = top
      for (let j = ahead; j < this.corridor.count; j++) {
        if ((this.corridor.arc[j] as number) - (this.corridor.arc[ahead] as number) > 150) break
        slowest = Math.min(slowest, this.corridor.allowed[j] as number)
      }
      this.desired = slowest
      this.garages = garagesNear(world, frame.s + 400, 600).map((garage) => garage.s)
    }
    this.classify(cars, frame.s, footprint.halfWidth)
    const alike =
      fresh && !this.bound
        ? cars.every((other) => other.rightHandDrive === settings.rightHandDrive)
        : this.clear
    this.clear = settings.traffic === 'off' && alike
    const bike = settings.vehicle === 'motorcycle'
    const coach = settings.vehicle === 'bus'
    const timing = {
      out: bike ? overtaking.rider.out : coach ? overtaking.coach.out : overtaking.out,
      back: bike ? overtaking.rider.back : coach ? overtaking.coach.back : overtaking.back,
    }
    const front = footprint.front
    const rear = footprint.rear
    const queue = this.seen.filter((seen) => seen.side > 0)
    const ahead = queue.filter(
      (seen) =>
        seen.rear > front - 0.5 || (v < overtaking.still && this.boxedIn(seen, own, footprint)),
    )
    const lead = ahead[0]
    const trigger = bike ? overtaking.rider.trigger : overtaking.trigger
    const wanted = (seen: Seen | undefined) =>
      !!seen &&
      (seen.car.speed < this.desired - trigger ||
        (this.followFor > overtaking.patience && seen.car.speed < this.desired - overtaking.nudge))
    const context: Context = { car, v, metrics, footprint, grip, top, timing, settings, frame }
    this.press = false
    this.cap = Number.POSITIVE_INFINITY
    if (this.phase !== 'follow' && this.phase !== 'signal') this.woven = null
    else if (fresh) this.woven = this.weave(lead, own, context)
    this.settleBerth(
      lead,
      own,
      v,
      footprint,
      metrics.wheelbase,
      world.roadway.halfWidth,
      -this.side * angleDifference(car.yaw, frame.road.yaw),
    )
    if (this.phase === 'cruise' || this.phase === 'follow' || this.phase === 'signal') {
      const gap = lead ? lead.rear - front : Number.POSITIVE_INFINITY
      this.phase =
        lead && gap < overtaking.look ? (this.phase === 'signal' ? 'signal' : 'follow') : 'cruise'
      this.followFor = lead && gap < 2.5 * v + 20 ? this.followFor + dt : 0
      if (this.phase === 'cruise') {
        this.bound = false
        this.prospect = false
        this.hang = false
        this.poised = false
        this.queued = false
        this.confidence = 0
        this.indicator = 0
      } else if (lead) {
        const closing = Math.max(0, v - lead.car.speed)
        const start = Math.max(
          this.window(lead.car.speed, closing, timing.out),
          this.berth > 0 ? following.standstill + this.berth + overtaking.berth.rest : 0,
          v < 1 && isParked(lead.car) ? gap : 0,
        )
        const launch = Math.max(start, v * overtaking.launch)
        const signalAt = Math.max(
          start + closing * overtaking.signal,
          launch + closing * overtaking.signal,
        )
        if (fresh) {
          const woven = this.woven
          const chosen =
            this.rest > 0 || !wanted(lead)
              ? null
              : woven
                ? { group: woven.cars, plan: this.assessWeave(woven, ahead, gap, context) }
                : this.choose(ahead, context, {
                    signal:
                      this.phase === 'signal'
                        ? Math.max(0, overtaking.signal - this.signalFor)
                        : overtaking.signal,
                    gap,
                    opening: true,
                    out: false,
                  })
          const group = chosen?.group ?? null
          const plan = chosen?.plan ?? null
          const crossing = this.crossing
          const wait = this.clearing + overtaking.every
          const later =
            group && !woven && !plan && crossing && wait < overtaking.queue
              ? this.assess(
                  group,
                  context,
                  overtaking.margin,
                  {
                    signal: Math.max(overtaking.signal, wait),
                    gap,
                    opening: true,
                    out: false,
                  },
                  ahead[group.length],
                )
              : null
          this.queued = later !== null
          this.prospect = plan !== null
          this.confidence = plan
            ? Math.max(0, this.confidence) + overtaking.every
            : Math.min(0, this.confidence) - overtaking.every
          this.poised = !!group && !plan && crossing
          this.hang = !!group && !this.poised && this.confidence <= -overtaking.settle.doubt
          if (group && (plan || later)) this.group = group.map((seen) => seen.car)
          if (
            this.phase === 'signal' &&
            !plan &&
            (!later || this.signalFor > overtaking.signal + overtaking.queue * 2)
          ) {
            this.phase = 'follow'
            this.rest = Math.max(this.rest, overtaking.rest.cancel)
          }
        }
        if (this.phase === 'follow' && (this.eager || this.queued) && gap <= signalAt) {
          this.phase = 'signal'
          this.signalFor = 0
          this.attempts++
        }
        if (this.phase === 'signal') {
          this.signalFor += dt
          this.indicator = this.outward
          if (
            this.signalFor >= overtaking.signal &&
            gap <= launch &&
            this.prospect &&
            !this.backing &&
            car.speed > -overtaking.still
          ) {
            this.phase = 'out'
            this.bound = true
            this.committed = false
            this.thread = this.woven
            const target = this.passLine(own, v, footprint.halfWidth, world.roadway.halfWidth)
            this.inside = target > own
            const swing = Math.min(25, turnLength(Math.abs(own - target), v, metrics.wheelbase))
            this.shift = this.thread?.shifts.at(-1) ?? {
              from: own,
              to: target,
              start: frame.s,
              end: frame.s + Math.max(swing, v * timing.out),
            }
            this.replan = true
          }
        } else this.indicator = 0
        if ((this.phase === 'signal' && this.prospect) || this.eager) this.press = true
      }
    }
    if (this.phase === 'back' || this.phase === 'abort') this.thread = null
    this.jammed =
      (this.passing || this.phase === 'abort') && Math.abs(car.speed) < 0.5 ? this.jammed + dt : 0
    if (this.jammed > overtaking.jam) this.giveUp()
    if (this.phase === 'out' || this.phase === 'pass') {
      this.press = true
      if (!this.clear && this.thread?.cars.some(({ car }) => !isParked(car))) this.thread = null
      this.group = this.group.filter((member) => this.find(member))
      const members = this.group
        .map((member) => this.find(member) as Seen)
        .sort((one, other) => one.front - other.front)
      const last = members[members.length - 1]
      const first = members[0]
      if (this.thread) this.cap = this.threadPace(this.thread, frame.s, front)
      else if (this.beside < overtaking.tight.room || this.isRow(members))
        this.cap = this.besidePace(this.beside)
      if (!last || !first) this.returnHome(frame.s, own, v, timing.back)
      else {
        if (this.phase === 'out') {
          this.indicator = this.outward
          const beside = Math.abs(this.side * first.car.offset - own)
          const overlap =
            beside < footprint.halfWidth + first.car.halfWidth + overtaking.swingOut.side
          const room = first.rear - front - overtaking.swingOut.gap
          if (overlap && !this.thread)
            this.cap = Math.min(
              this.cap,
              Math.max(
                overtaking.swingOut.crawl,
                first.car.speed + Math.max(0, room) / overtaking.swingOut.time,
              ),
            )
          if (frame.s >= (this.shift?.end ?? frame.s)) {
            this.phase = 'pass'
            this.indicator = 0
          }
        }
        if (fresh && !this.thread) this.follow(frame.s, own, v, front, first, context)
        if (fresh && !this.committed && this.passing) {
          const need = last.front + this.rearGap(last.car.speed, bike, false) + rear
          const plan = this.assess(
            this.group.map((car) => this.find(car) as Seen),
            this.thread ? { ...context, top: Math.max(v, this.thread.pace) } : context,
            overtaking.slack,
            { signal: 0, gap: 0, opening: false, out: true, need },
          )
          if (!plan) {
            const reach = front - first.rear
            const backTime = retreatTime(reach, v - first.car.speed)
            const finish = this.finishTime(need, context, this.group)
            if (
              reach < first.car.halfLength &&
              backTime + timing.back * overtaking.share.back < finish
            ) {
              this.phase = 'abort'
              this.tucking = false
              this.aborts++
              this.strikes += overtaking.nerve.abort
              this.indicator = this.inward
              this.hold = this.shift?.to ?? own
            } else this.committed = true
          }
        }
        if (
          this.phase === 'pass' &&
          !isParked(first.car) &&
          front < first.rear - overtaking.dropped &&
          v <= first.car.speed + overtaking.nudge
        ) {
          const back = v * timing.back + (v * v) / (2 * this.brake) + overtaking.rear.least
          const parked = ahead.find((seen) => isParked(seen.car) && seen.rear - front < back)
          if (
            parked &&
            this.assess(
              [parked],
              context,
              overtaking.slack,
              { signal: 0, gap: 0, opening: true, out: true },
              first,
            )
          )
            this.group = [parked.car]
          else {
            this.phase = 'abort'
            this.tucking = false
            this.committed = false
            this.aborts++
            this.strikes += overtaking.nerve.abort
            this.indicator = this.inward
            this.hold = this.shift?.to ?? own
          }
        }
        if (this.phase === 'pass') {
          const late = this.committed
          const gapBehind = -rear - last.front
          const closing = Math.max(0, v - last.car.speed)
          const needed = Math.max(
            late ? overtaking.late.least : overtaking.rear.least,
            this.rearGap(last.car.speed, bike, late) -
              closing * timing.back * overtaking.share.back,
          )
          this.indicator = gapBehind >= needed - closing * 0.8 ? this.inward : 0
          if (gapBehind >= needed) {
            const next = ahead.find((seen) => !this.group.includes(seen.car))
            const room = next ? next.rear - front : Number.POSITIVE_INFINITY
            const closingOnNext = next ? Math.max(0, v - next.car.speed) : 0
            const frontNeed = next
              ? Math.max(overtaking.late.least, overtaking.slot.tuck * next.car.speed) +
                (closingOnNext * closingOnNext) / (2 * overtaking.slot.firm)
              : 0
            let extended = false
            if (
              next &&
              !late &&
              !this.full(members, next) &&
              room < 150 &&
              (room < frontNeed || wanted(next))
            ) {
              const group = [...this.group.map((car) => this.find(car) as Seen), next]
              const plan = this.assess(
                group,
                context,
                overtaking.margin,
                {
                  signal: 0,
                  gap: 0,
                  opening: true,
                  out: true,
                },
                ahead.find((seen) => !group.includes(seen)),
              )
              if (plan) {
                this.group.push(next.car)
                extended = true
              }
            }
            if (!extended && (room >= frontNeed || late)) {
              this.passed += this.group.length
              this.returnHome(frame.s, own, v, timing.back)
            }
          }
        }
      }
    }
    if (this.phase === 'abort' && !this.tucking) {
      const first = this.find(this.group[0])
      const last = this.find(this.group[this.group.length - 1])
      if (first && last) {
        const ahead = front - first.front > 0
        const retreat =
          retreatTime(front - first.rear, v - first.car.speed) + timing.back * overtaking.share.back
        const finishing =
          ahead ||
          (fresh &&
            this.finishTime(
              last.front + this.rearGap(last.car.speed, bike, true) + rear,
              context,
              this.group,
            ) < retreat)
        if (finishing) {
          this.phase = 'pass'
          this.committed = true
          this.indicator = 0
        }
      }
    }
    if (this.phase === 'abort') {
      const first = this.find(this.group[0])
      const reach = first ? front - first.rear : -10
      const closing = first ? Math.max(0, v - first.car.speed) : 0
      const behind = reach < -2 - closing * overtaking.tuck || (own > this.lane * 0.5 && reach < 0)
      const spaced = first
        ? -Math.max(overtaking.rear.least, overtaking.spaced * first.car.speed)
        : Number.NEGATIVE_INFINITY
      if (first && reach > spaced - closing * overtaking.tuck)
        this.cap = Math.max(0, first.car.speed - clamp(0.5 * (reach + 6), 1, 8))
      if (!this.tucking && behind) {
        this.tucking = true
        this.shift = {
          from: own,
          to: this.lane,
          start: frame.s,
          end: frame.s + Math.max(20, v * overtaking.tuck),
        }
        this.replan = true
      } else if (!this.tucking)
        this.shift = { from: this.hold, to: this.hold, start: frame.s, end: frame.s }
      this.indicator = this.inward
      if (this.tucking && reach <= spaced && this.home(frame.s, own, footprint.halfWidth, v))
        this.settle(overtaking.rest.abort * (1 + this.nerve))
    }
    if (this.phase === 'back') {
      this.indicator = this.inward
      if (this.home(frame.s, own, footprint.halfWidth, v)) this.settle(overtaking.rest.done)
    }
    this.findLeader(
      frame.distance,
      frame.road.yaw,
      car.yaw,
      v,
      footprint,
      lead,
      bike,
      metrics.wheelbase,
    )
  }

  private get outward(): -1 | 1 {
    return this.side > 0 ? -1 : 1
  }

  private get inward(): -1 | 1 {
    return this.side > 0 ? 1 : -1
  }

  private home(s: number, own: number, halfWidth: number, v: number) {
    const settled = v < overtaking.still * 4 && Math.abs(own - this.lane) < 0.35
    return own > halfWidth + 0.25 && (s >= (this.shift?.end ?? s) || settled)
  }

  private frontGap(speed: number) {
    return Math.max(overtaking.front.least, overtaking.front.time * speed)
  }

  private slotNeed(arrive: number, speed: number, brake: number = this.brake) {
    const closing = Math.max(0, arrive - speed)
    return this.frontGap(speed) + (closing * closing) / (2 * brake)
  }

  private choose(
    ahead: Seen[],
    context: Context,
    plan: { signal: number; gap: number; opening: boolean; out: boolean },
  ) {
    let group = this.chain(ahead, context.v, context.footprint)
    while (group) {
      const next = ahead[group.length]
      const found = this.assess(group, context, overtaking.margin, plan, next)
      if (found || !this.short || !next || this.full(group, next)) return { group, plan: found }
      group = [...group, next]
    }
    return null
  }

  private settle(rest: number) {
    this.phase = 'follow'
    this.bound = false
    this.shift = null
    this.thread = null
    this.group = []
    this.indicator = 0
    this.tucking = false
    this.committed = false
    this.prospect = false
    this.hang = false
    this.poised = false
    this.queued = false
    this.confidence = 0
    this.rest = Math.max(this.rest, rest)
    this.followFor = 0
    this.replan = true
  }

  private giveUp() {
    this.phase = 'follow'
    this.group = []
    this.shift = null
    this.thread = null
    this.committed = false
    this.jammed = 0
    this.indicator = 0
    this.rest = overtaking.rest.cancel
    this.replan = true
  }

  private returnHome(s: number, own: number, v: number, time: number) {
    this.phase = 'back'
    this.thread = null
    this.shift = {
      from: own,
      to: this.lane,
      start: s,
      end:
        s +
        Math.max(
          25,
          v * time,
          (v * v) / overtaking.settleBack,
          v * Math.sqrt((6 * Math.abs(this.lane - own)) / (this.grip * overtaking.settleGrip)),
        ),
    }
    this.replan = true
  }

  private slack(speed: number, context: Context) {
    const bike = context.settings.vehicle === 'motorcycle'
    return Math.max(0, this.rearGap(speed, bike, false) - overtaking.rear.least)
  }

  private rearGap(speed: number, bike: boolean, late: boolean) {
    const rule = late ? overtaking.late : overtaking.rear
    const time = bike && !late ? overtaking.rider.rear : rule.time
    return Math.max(rule.least, time * speed)
  }

  private study(cars: readonly RoadUser[], dt: number) {
    if (dt <= 0) return
    const { settle, fade } = overtaking.habit
    for (const car of cars) {
      const { offset } = car
      const habit = this.habits.get(car)
      if (!habit) {
        this.habits.set(car, { offset, rate: 0, low: offset, high: offset })
        continue
      }
      const rate = clamp((offset - habit.offset) / dt, -6, 6)
      habit.rate += (rate - habit.rate) * Math.min(1, dt / settle)
      habit.offset = offset
      habit.low = Math.min(offset, habit.low + fade * dt)
      habit.high = Math.max(offset, habit.high - fade * dt)
    }
  }

  private span(car: RoadUser) {
    const habit = this.habits.get(car)
    if (!habit) return { near: this.side * car.offset, far: this.side * car.offset }
    const drifted = habit.offset + habit.rate * overtaking.habit.foresee
    const ends = [
      this.side * Math.min(habit.low, drifted),
      this.side * Math.max(habit.high, drifted),
    ]
    return { near: Math.min(...ends), far: Math.max(...ends) }
  }

  private clearLine(
    group: readonly RoadUser[],
    v: number,
    halfWidth: number,
    roadHalf: number,
    committed: boolean | null = null,
  ): Berth {
    const clearance = overtaking.clearance.base + overtaking.clearance.perSpeed * v
    const edge = roadHalf - halfWidth - 0.3
    const places = group.map((member) => ({
      ...this.span(member),
      half: member.halfWidth + halfWidth,
    }))
    const outer = Math.min(...places.map(({ near, half }) => Math.min(near, this.lane) - half))
    const inner = Math.max(...places.map(({ far, half }) => far + half))
    const outside = outer + edge
    const inside = edge - inner
    if (committed ?? (outside < overtaking.tight.gap && inside > outside))
      return { line: Math.min(edge, inner + clearance), room: inside, inside: true }
    return { line: Math.max(-edge, outer - clearance), room: outside, inside: false }
  }

  private crowd(group: readonly Seen[]) {
    const reach = Math.max(...group.map((seen) => seen.front)) + overtaking.berth.most
    const opposite = this.seen.filter(
      (seen) => seen.side < 0 && isParked(seen.car) && seen.front > 0 && seen.rear < reach,
    )
    return [...group, ...opposite].map((seen) => seen.car)
  }

  private get company() {
    return this.crowd(this.seen.filter((seen) => this.group.includes(seen.car)))
  }

  private passLine(own: number, v: number, halfWidth: number, roadHalf: number) {
    const { line, room, inside } = this.clearLine(this.company, v, halfWidth, roadHalf)
    this.beside = room
    return inside ? Math.max(own, line) : Math.min(own, line)
  }

  private settleBerth(
    lead: Seen | undefined,
    own: number,
    v: number,
    footprint: Context['footprint'],
    wheelbase: number,
    roadHalf: number,
    toward: number,
  ) {
    const { spare, crawl, rest, most, behind, sharpest, near, grace, straight, relaxed } =
      overtaking.berth
    this.berth = 0
    const swinging = this.swing !== null
    this.swing = null
    const waiting = this.phase === 'follow' || this.phase === 'signal'
    const reach = footprint.halfWidth + overtaking.berth.side
    const aside = this.seen.find(
      (seen) =>
        this.standsAside(seen) &&
        this.aside(
          seen,
          own,
          seen.rear > footprint.front || this.backing ? reach : footprint.halfWidth,
        ) > 0 &&
        (seen.rear > footprint.front || v < overtaking.still),
    )
    const next = lead && waiting && isParked(lead.car) ? lead : undefined
    const nearest = next && aside ? (aside.rear < next.rear ? aside : next) : (next ?? aside)
    if (!nearest || this.passing || this.phase === 'abort') {
      this.backing = false
      return
    }
    const blocked = this.seen.some(
      (seen) =>
        seen.front < 0 &&
        seen.front > -footprint.rear - behind &&
        Math.abs(this.side * seen.car.offset - own) < seen.car.halfWidth + reach,
    )
    if (v < overtaking.still && isParked(nearest.car))
      this.rest = Math.min(this.rest, overtaking.rest.parked)
    if (this.woven) {
      const { need, gap, aside } = this.woven
      this.berth = clamp(need + rest / 2 - following.standstill, 0, most)
      this.backing =
        !blocked &&
        v < 1 &&
        aside > overtaking.weave.beside &&
        gap < need + (this.backing ? rest : 0) &&
        this.rest <= 0
      return
    }
    const homeward =
      nearest === aside || this.clearLine([nearest.car], v, footprint.halfWidth, roadHalf).inside
    const shortfall = homeward
      ? this.aside(nearest, own, reach)
      : own - this.side * nearest.car.offset + nearest.car.halfWidth + reach
    const need = turnLength(shortfall, crawl, wheelbase, homeward ? toward : 0) + spare
    if (nearest === next) this.berth = clamp(need + rest / 2 - following.standstill, 0, most)
    const gap = nearest.rear - footprint.front
    this.backing =
      !blocked && v < 1 && shortfall > 0 && gap < need + (this.backing ? rest : 0) && this.rest <= 0
    if (nearest !== aside || this.backing || v > overtaking.swingOut.crawl) return
    if (shortfall <= 0 && !(swinging && toward > straight)) return
    if (own + shortfall > roadHalf - footprint.halfWidth || gap > need * near) return
    if (gap < need - (swinging ? grace : 0)) return
    const radius = wheelbase * overtaking.swerve.turn * relaxed
    this.swing = -this.side * Math.min(sharpest, Math.sqrt((2 * Math.max(0, shortfall)) / radius))
  }

  private weave(lead: Seen | undefined, own: number, context: Context): Weave | null {
    if (!lead || !isParked(lead.car)) return null
    const { car, v, footprint, metrics, frame } = context
    const rules = overtaking.weave
    const near = this.seen.filter((seen) => seen.front > -footprint.rear)
    const at = near.indexOf(lead)
    let from = at
    let to = at
    const joins = (one: Seen | undefined, other: Seen | undefined) =>
      !!one &&
      !!other &&
      isParked(one.car) &&
      isParked(other.car) &&
      other.rear - one.front < rules.reach
    while (joins(near[from - 1], near[from])) from--
    const most = this.clear ? rules.row : rules.most
    while (to - from + 1 < most && joins(near[to], near[to + 1])) to++
    const cars = near.slice(from, to + 1)
    if (cars.length < 2) return null
    if (near.slice(0, from).some((seen) => seen.centre > 0)) return null
    const roadHalf = car.world.roadway.halfWidth
    const edge = roadHalf - footprint.halfWidth - 0.3
    const toward = -this.side * angleDifference(car.yaw, frame.road.yaw)
    const enter = (index: number) => (cars[index] as Seen).rear - footprint.front
    const leave = (index: number) =>
      index < 0 ? 0 : Math.max(0, (cars[index] as Seen).front + footprint.rear - rules.lap)
    const nimble = Math.max(rules.tightest, metrics.wheelbase * rules.turn) / overtaking.swerve.turn
    const swing = (index: number, across: number) =>
      turnLength(
        Math.abs(across),
        overtaking.berth.crawl,
        nimble,
        index ? 0 : Math.sign(across) * toward,
      ) * rules.ease
    if (cars.every((seen) => seen.side > 0)) {
      const { room } = this.clearLine(
        cars.map((seen) => seen.car),
        v,
        footprint.halfWidth,
        roadHalf,
      )
      if (room >= overtaking.tight.gap) return null
    }
    let found: Weave | null = null
    for (const clearance of rules.clearances) {
      let best: Shift[] | null = null
      let least = Number.POSITIVE_INFINITY
      for (let choice = 0; choice < 1 << cars.length; choice++) {
        const lanes = cars.map(({ car }, index) => {
          const half = car.halfWidth + footprint.halfWidth + clearance
          const beside = this.side * car.offset
          return choice & (1 << index)
            ? { low: beside + half, high: edge }
            : { low: -edge, high: beside - half }
        })
        if (lanes.some(({ low, high }) => low > high)) continue
        const moves: Shift[] = []
        let moved = 0
        const fits = lanes.every((lane, index) => {
          const from = moves[index - 1]?.to ?? own
          const next = lanes[index + 1]
          const wanted = next ? clamp(from, next.low, next.high) : from
          const to = clamp(wanted, lane.low, lane.high)
          const inside = from >= lane.low && from <= lane.high
          const start = leave(index - 1)
          const end = inside ? Math.max(start, leave(index)) : enter(index) + (index && rules.lap)
          moves.push({ from, to, start, end })
          moved += Math.abs(to - from)
          return (
            !index || Math.abs(to - from) < rules.beside || end - start >= swing(index, to - from)
          )
        })
        if (!fits || moved >= least) continue
        best = moves
        least = moved
      }
      if (!best) continue
      const way = this.threadThrough(cars, best, swing, clearance, context)
      if (way.aside < rules.beside || way.gap >= way.need) return way
      if (!found || clearance >= rules.modest) found = way
    }
    return found
  }

  private threadThrough(
    cars: Seen[],
    moves: Shift[],
    swing: (index: number, across: number) => number,
    clearance: number,
    context: Context,
  ): Weave {
    const { v, frame, timing, metrics } = context
    const { pace: base, perMetre } = overtaking.tight
    const stretch = (this.corridor.arcAt(frame.s + 100) - this.corridor.arcAt(frame.s)) / 100
    let pace = base + perMetre * clearance
    const shifts = moves.map(({ from, to, start, end }, index) => {
      const across = Math.abs(to - from)
      const long = Math.max(
        swing(index, to - from),
        turnLength(across, v, metrics.wheelbase),
        v * timing.out,
      )
      const until = Math.max(start, index ? end : Math.min(end, long))
      if (index) pace = Math.min(pace, this.swingPace(across, until - start))
      return { from, to, start: frame.s + start / stretch, end: frame.s + until / stretch }
    })
    const { from, to, end } = moves[0] as Shift
    return {
      cars,
      shifts,
      clearance,
      gap: end,
      need: swing(0, to - from) + overtaking.berth.spare,
      aside: Math.abs(to - from),
      pace: Math.max(overtaking.weave.slowest, pace),
    }
  }

  private swingPace(across: number, run: number) {
    if (across < overtaking.weave.beside) return Number.POSITIVE_INFINITY
    const length = Math.max(0, run) / overtaking.weave.ease
    return Math.sqrt((overtaking.swerve.lateral * length * length) / (4 * across))
  }

  private threadPace({ cars, shifts, clearance }: Weave, s: number, front: number) {
    const { pace, perMetre } = overtaking.tight
    const near = Math.max(0, (this.find(cars[0]?.car)?.rear ?? 0) - front)
    const ease = 2 * this.brake
    const narrow = pace + perMetre * clearance
    let cap = Math.sqrt(narrow * narrow + ease * near)
    for (const { from, to, start, end } of shifts) {
      if (s >= end) continue
      const slow = Math.max(
        overtaking.weave.slowest,
        this.swingPace(Math.abs(to - from), end - start),
      )
      cap = Math.min(cap, Math.sqrt(slow * slow + ease * Math.max(0, start - s)))
    }
    return cap
  }

  private assessWeave(woven: Weave, ahead: Seen[], gap: number, context: Context) {
    if (woven.aside > overtaking.weave.beside && woven.gap < woven.need) return null
    const last = woven.cars[woven.cars.length - 1] as Seen
    return this.assess(
      woven.cars,
      { ...context, top: Math.max(context.v, woven.pace) },
      overtaking.margin,
      {
        signal:
          this.phase === 'signal'
            ? Math.max(0, overtaking.signal - this.signalFor)
            : overtaking.signal,
        gap,
        opening: true,
        out: false,
        woven: true,
      },
      ahead.find((seen) => seen.centre > last.centre),
    )
  }

  private boxedIn(seen: Seen, own: number, footprint: { halfWidth: number }) {
    const past = this.side * seen.car.offset - seen.car.halfWidth - footprint.halfWidth
    return seen.centre > 0 && (own > 0 || own > past - overtaking.berth.side)
  }

  private standsAside(seen: Seen) {
    return seen.side < 0 && seen.centre > 0 && isParked(seen.car)
  }

  private aside(seen: Seen, own: number, reach: number) {
    return this.side * seen.car.offset + seen.car.halfWidth + reach - own
  }

  private follow(s: number, own: number, v: number, front: number, first: Seen, context: Context) {
    const { footprint, car, metrics } = context
    const { moved } = overtaking.habit
    const { line, room } = this.clearLine(
      this.company,
      v,
      footprint.halfWidth,
      car.world.roadway.halfWidth,
      this.inside,
    )
    this.beside = room
    if (room < 0 && front < first.rear) {
      this.phase = 'abort'
      this.tucking = false
      this.committed = false
      this.aborts++
      this.strikes += overtaking.nerve.abort
      this.indicator = this.inward
      this.hold = own
      return
    }
    const target = this.shift?.to ?? own
    const further = this.inside ? line - target : target - line
    if (further < moved) return
    const from = this.offsetAt(s) ?? own
    this.shift = {
      from,
      to: line,
      start: s,
      end: s + Math.max(12, turnLength(Math.abs(line - from), v, metrics.wheelbase)),
    }
    this.replan = true
  }

  private find(car: RoadUser | undefined) {
    if (!car) return undefined
    return this.seen.find((seen) => seen.car === car)
  }

  private classify(cars: readonly RoadUser[], s: number, halfWidth: number) {
    const corridor = this.corridor
    const here = corridor.arcAt(s)
    this.seen = []
    this.oncoming = []
    for (const car of cars) {
      const centre = corridor.arcAt(car.s) - here
      if (centre < -overtaking.behind || centre > overtaking.ahead) continue
      const beside = this.side * car.offset
      const blocks = beside >= 0 || beside + car.halfWidth > this.lane - halfWidth - 0.35
      const seen = {
        car,
        centre,
        rear: centre - car.halfLength,
        front: centre + car.halfLength,
        side: blocks ? 1 : -1,
      }
      if (car.direction > 0 || isParked(car)) this.seen.push(seen)
      else this.oncoming.push(seen)
    }
    this.seen.sort((a, b) => a.centre - b.centre)
  }

  private chain(ahead: Seen[], v: number, footprint: { front: number; rear: number }) {
    const group: Seen[] = []
    for (const [index, member] of ahead.entries()) {
      group.push(member)
      const next = ahead[index + 1]
      if (!next) return group
      const slot = next.rear - member.front
      const need =
        footprint.front +
        footprint.rear +
        Math.max(overtaking.rear.least, overtaking.rear.time * member.car.speed) +
        Math.max(overtaking.front.least, overtaking.front.time * next.car.speed) +
        Math.max(0, v - next.car.speed) * 0.5
      if (slot >= need) return group
      if (this.full(group, next)) return null
    }
    return null
  }

  private isRow(group: readonly Seen[]) {
    return this.clear && group.length > overtaking.platoon
  }

  private full(group: readonly Seen[], next: Seen) {
    if (group.length < overtaking.platoon) return false
    return !this.clear || ![...group, next].every((seen) => isParked(seen.car))
  }

  private besidePace(room: number) {
    const { pace, perMetre } = overtaking.tight
    return pace + perMetre * Math.max(0, room)
  }

  private longest(cars: number) {
    return overtaking.longest * (this.clear ? Math.max(1, cars / overtaking.platoon) : 1)
  }

  private simulate(
    start: number,
    v0: number,
    lead: number,
    need: number,
    context: Context,
    slack: number,
    longest: number,
    beyond?: { room: number; speed: number },
  ) {
    const corridor = this.corridor
    const { metrics, settings, grip, top, timing } = context
    const ease = timing.back * overtaking.share.back
    const step = 0.1
    let v = v0
    let time = 0
    let travelled = 0
    let gained = 0
    let peak = v0
    const path: Moment[] = [{ time: 0, travelled: 0, speed: v0, gained: 0 }]
    let index = corridor.indexAt(start)
    while (time < longest * 1.6) {
      index = corridor.indexAt(start + travelled, index)
      const allowed = Math.min(top, corridor.allowed[index] as number)
      const resist = 0.1 + metrics.rollingResistance * v + metrics.drag * v * v
      const push = forwardDriveForce(v, 1, false, metrics, settings.power) * overtaking.pull
      let accel = Math.min(push - resist - gravity * (corridor.grade[index] as number), grip * 0.9)
      const room = beyond ? beyond.room + beyond.speed * time - travelled : 0
      const ceiling = beyond
        ? followLimit(
            { gap: room, speed: beyond.speed, headway: overtaking.front.time },
            this.brake,
          )
        : allowed
      const limit = Math.min(allowed, ceiling)
      if (v > limit) accel = -Math.min(overtaking.braking, (v - limit) / step)
      else accel = Math.min(accel, (limit - v) / step)
      v = Math.max(0, v + accel * step)
      travelled += v * step
      gained += (v - lead) * step
      time += step
      peak = Math.max(peak, v)
      if (Math.round(time * 10) % 5 === 0) path.push({ time, travelled, speed: v, gained })
      if (gained >= need - Math.min(slack, Math.max(0, v - lead) * ease))
        return { time, travelled, speed: v, peak, path }
    }
    return null
  }

  private window(lead: number, closing: number, out: number) {
    return Math.max(
      overtaking.pullOut.least + overtaking.pullOut.time * lead,
      closing * (out + 0.5) + 8,
    )
  }

  private runUp(start: number, v0: number, lead: number, gap: number, context: Context) {
    const corridor = this.corridor
    const { metrics, settings, grip, top, timing } = context
    const step = 0.1
    let v = v0
    let time = 0
    let travelled = 0
    let left = gap
    let index = corridor.indexAt(start)
    while (
      left > Math.max(this.window(lead, Math.max(0, v - lead), timing.out), v * overtaking.launch)
    ) {
      if (time > overtaking.runUp) return null
      index = corridor.indexAt(start + travelled, index)
      const allowed = Math.min(top, corridor.allowed[index] as number)
      const resist = 0.1 + metrics.rollingResistance * v + metrics.drag * v * v
      const push = forwardDriveForce(v, 1, false, metrics, settings.power) * overtaking.pull
      let accel = Math.min(push - resist - gravity * (corridor.grade[index] as number), grip * 0.9)
      if (v > allowed) accel = -Math.min(overtaking.braking, (v - allowed) / step)
      else accel = Math.min(accel, (allowed - v) / step)
      v = Math.max(0, v + accel * step)
      travelled += v * step
      left -= (v - lead) * step
      time += step
    }
    return { time, travelled, speed: v, gap: left }
  }

  private finishTime(need: number, context: Context, group: RoadUser[]) {
    const lead = Math.max(...group.map((car) => car.speed))
    const run = this.simulate(
      this.corridor.arcAt(context.frame.s),
      context.v,
      lead,
      need,
      context,
      this.slack(group[group.length - 1]?.speed ?? lead, context),
      this.longest(group.length),
    )
    return run ? run.time + context.timing.back * overtaking.share.back : Number.POSITIVE_INFINITY
  }

  private sightFrom(s: number, context: Context) {
    const corridor = this.corridor
    return this.sightAt(Math.round((s - corridor.from) / overtaking.step), context)
  }

  private sightAt(sample: number, context: Context) {
    const { settings, car } = context
    return this.corridor.view(
      sample,
      this.side * this.lane,
      driverEye(settings.vehicle, settings.bike).y,
      sightReach(settings.weather),
      car.world.roadway.halfWidth + roadLayout.verge + overtaking.roadside[settings.landscape],
    )
  }

  private assess(
    group: Seen[],
    context: Context,
    margin: { least: number; time: number },
    plan: {
      signal: number
      gap: number
      opening: boolean
      out: boolean
      need?: number
      woven?: boolean
    },
    next?: Seen,
  ): Assessment | null {
    const last = group[group.length - 1]
    if (!last) return null
    const { v, footprint, timing, settings, frame } = context
    const { opening } = plan
    let beside = this.beside
    if (opening && !plan.out && !plan.woven) {
      const crowd = this.crowd(group)
      const patient = crowd.length > group.length && !group.every((seen) => isParked(seen.car))
      const { room } = this.clearLine(
        crowd,
        v,
        footprint.halfWidth,
        context.car.world.roadway.halfWidth,
      )
      if (room < (patient ? overtaking.tight.room : overtaking.habit.least)) return null
      beside = room
    }
    const coach = settings.vehicle === 'bus'
    const lead = Math.max(...group.map((seen) => seen.car.speed))
    const need =
      plan.need ??
      last.front +
        this.rearGap(last.car.speed, settings.vehicle === 'motorcycle', false) +
        footprint.rear
    const corridor = this.corridor
    const start = corridor.arcAt(frame.s)
    this.crossing = false
    this.short = false
    const up = plan.out
      ? { time: 0, travelled: 0, speed: v, gap: plan.gap }
      : this.runUp(start, v, lead, plan.gap, context)
    if (!up) return null
    const extra = plan.out ? 0 : Math.max(0, plan.signal - up.time)
    const waiting = up.time + extra
    const shift = up.travelled + up.speed * extra
    const gained = plan.gap - up.gap + (up.speed - lead) * extra
    const origin = start + shift
    const first = group[0] ?? last
    const beyond = next
      ? {
          room: next.rear + next.car.speed * waiting - (shift + footprint.front),
          speed: next.car.speed,
        }
      : undefined
    const longest = this.longest(group.length)
    const careful = this.isRow(group) && !plan.woven && !this.thread
    const run = this.simulate(
      origin,
      up.speed,
      lead,
      need - gained,
      careful ? { ...context, top: Math.min(context.top, this.besidePace(beside)) } : context,
      this.slack(last.car.speed, context),
      longest,
      beyond,
    )
    if (!run) {
      this.short = !!beyond
      return null
    }
    if (opening && run.peak < lead + overtaking.advantage) {
      this.short = !!beyond
      return null
    }
    if (run.time > longest) {
      this.short = !!beyond
      return null
    }
    if (beyond) {
      const room = beyond.room + beyond.speed * run.time - run.travelled
      if (room < this.slotNeed(run.speed, beyond.speed) - 1) {
        this.short = true
        return null
      }
    }
    const finish = run.time + timing.back * overtaking.share.back
    const reach = run.travelled + run.speed * timing.back * overtaking.share.back + footprint.front
    const scale = coach ? overtaking.coach.margin : 1
    const design = corridor.design
    const room = (speed: number) => (margin.least + margin.time * (run.speed + speed)) * scale
    const sight =
      shift > overtaking.step * 2
        ? this.sightFrom(
            frame.s +
              (corridor.arcAt(frame.s + 100) - start > 0
                ? (shift * 100) / (corridor.arcAt(frame.s + 100) - start)
                : shift),
            context,
          )
        : this.sight
    const behind = first.rear - footprint.front - gained
    const drop = overtaking.drop
    let hint = corridor.indexAt(origin)
    let blind = false
    const known = settings.traffic === 'off'
    for (const moment of known ? [] : run.path) {
      const here = origin + moment.travelled
      const remaining = finish - moment.time
      const past = moment.gained - behind
      const closing = Math.max(0, moment.speed - lead)
      const abort =
        moment.time === 0
          ? 0
          : retreatTime(past, closing, drop) + timing.back * overtaking.share.back
      const exposure = Math.min(moment.time === 0 ? overtaking.glance : abort, remaining)
      const end = exposure < remaining ? here + moment.speed * exposure : origin + reach
      hint = corridor.indexAt(here, hint)
      const seen = moment.time === 0 ? sight : this.sightAt(hint, context)
      if (corridor.arrival(here + seen, end + room(design)) < exposure) {
        blind = true
        break
      }
    }
    const horizon = start + trafficLayout.ahead - overtaking.spawn
    if (blind && corridor.arrival(horizon, origin + reach + room(design)) < waiting + finish)
      return null
    const spare = blind ? overtaking.blind : 0
    for (const other of this.oncoming) {
      if (other.front < -footprint.rear) continue
      const speed = other.car.speed
      if (other.front - speed * 0.85 * waiting < shift - footprint.rear - 5) continue
      const judged = Math.max(speed * overtaking.judge.factor, speed + overtaking.judge.extra)
      const meet = origin + reach + room(judged)
      const arrives = Math.max(
        corridor.arrival(start + other.rear, meet) * Math.min(1, design / judged),
        (start + other.rear - meet) / judged,
      )
      if (arrives < waiting + finish + spare) {
        this.crossing = true
        this.clearing = (other.front + footprint.rear + 5) / Math.max(1, speed * 0.85 + v)
        return null
      }
    }
    if (opening && !group.every((seen) => isParked(seen.car))) {
      const until = corridor.indexAt(origin + reach)
      for (let i = corridor.indexAt(start); i <= until; i++)
        if ((corridor.bend[i] as number) > 1 / overtaking.radius) return null
      const stretch = corridor.arcAt(frame.s + 100) - start
      const ends = frame.s + ((shift + reach + overtaking.garage) * 100) / Math.max(1, stretch)
      for (const site of this.garages)
        if (site > frame.s - overtaking.garage * 0.5 && site < ends) return null
    }
    return { time: run.time, end: reach }
  }

  private findLeader(
    distance: number,
    roadYaw: number,
    yaw: number,
    v: number,
    footprint: { front: number; rear: number; halfWidth: number },
    lead: Seen | undefined,
    bike: boolean,
    wheelbase: number,
  ) {
    const heading = angleDifference(yaw, roadYaw)
    let best: Leader | null = null
    let comfort: number = overtaking.comfort.near
    const shifting =
      this.phase === 'out' || this.phase === 'pass' || (this.phase === 'abort' && !this.tucking)
    const own = this.side * distance
    const toward = -this.side * heading
    let slowest = Number.POSITIVE_INFINITY
    const look = Math.min(
      overtaking.ahead,
      Math.max(overtaking.look, (v * v) / (2 * this.brake) + overtaking.lookTime * v),
    )
    const consider = (
      gap: number,
      speed: number,
      ease: number,
      headway: number = following.headway,
    ) => {
      const leader = { gap, speed, headway }
      const limit = followLimit(leader, ease)
      if (limit < slowest || (limit === slowest && best && gap < best.gap)) {
        slowest = limit
        best = leader
        comfort = ease
      }
    }
    const beyond = shifting
      ? this.seen.find((seen) => seen.centre > 0 && !this.group.includes(seen.car))
      : undefined
    if (beyond)
      consider(beyond.rear - footprint.front, beyond.car.speed, this.brake, overtaking.front.time)
    for (const seen of this.seen) {
      if (seen.centre <= 0 || seen === beyond) continue
      const gap = seen.rear - footprint.front - (seen === lead ? this.berth : 0)
      if (gap > look) continue
      const other = this.side * seen.car.offset
      const reach = seen.car.halfWidth + footprint.halfWidth
      const ours = this.group.includes(seen.car)
      if (shifting && ours) {
        if (seen.car.speed < overtaking.still) continue
        const closing = Math.max(0, v - seen.car.speed)
        if (Math.abs(other - own) < reach + 0.2 && gap < 3 + closing * 0.8)
          consider(gap, seen.car.speed, overtaking.comfort.near)
        continue
      }
      const shifted = this.offsetAt(seen.car.s)
      const planned = shifted ?? own - Math.sin(heading) * gap * this.side
      const sharing = shifted === null && seen.side > 0 && own > 0
      if (shifted === null && this.standsAside(seen)) {
        if (gap < overtaking.berth.spare && Math.abs(other - own) > reach) continue
        const shortfall = this.aside(seen, own, footprint.halfWidth + overtaking.berth.side)
        const swing = turnLength(shortfall, Math.max(v, overtaking.berth.crawl), wheelbase, toward)
        if (swing + overtaking.berth.spare < gap) continue
      }
      if (!sharing && Math.abs(other - planned) > reach + 0.35) continue
      if (
        ((this.phase === 'signal' && this.prospect) || (this.phase === 'follow' && this.eager)) &&
        seen === lead
      ) {
        consider(
          gap,
          seen.car.speed,
          bike ? overtaking.rider.ready : overtaking.comfort.ready,
          overtaking.ready.time,
        )
        continue
      }
      if ((this.phase === 'follow' || this.phase === 'signal') && this.poised && seen === lead) {
        consider(gap, seen.car.speed, overtaking.comfort.near, overtaking.poised.time)
        continue
      }
      if (this.phase === 'follow' && this.hang && seen === lead) {
        consider(gap, seen.car.speed, overtaking.comfort.near, following.headway + overtaking.hang)
        continue
      }
      const ease =
        overtaking.comfort.near -
        (overtaking.comfort.near - overtaking.comfort.far) * clamp((gap - 60) / 120, 0, 1)
      consider(
        gap,
        seen.car.speed,
        ease,
        following.headway + overtaking.nerve.headway * Math.min(1, this.nerve),
      )
    }
    if (!(this.phase === 'pass' && this.committed))
      for (const seen of this.oncoming) {
        if (seen.centre <= 0) continue
        const gap = seen.rear - footprint.front
        if (gap > overtaking.watch) continue
        const other = this.side * seen.car.offset
        const shifted = this.offsetAt(seen.car.s)
        if (shifted === null && own > footprint.halfWidth + trafficLayout.centreLine) continue
        const reach = seen.car.halfWidth + footprint.halfWidth + (shifted === null ? 0 : 0.35)
        if (Math.abs(other - (shifted ?? own)) > reach) continue
        consider(gap - seen.car.speed * 2, 0, overtaking.comfort.near)
      }
    this.leader = best
    this.comfort = comfort
  }
}
