import { gravityShare } from './aero'
import { surfaceGrip } from './grip'
import { snowLies } from './snow'
import type { ChassisPose, WheelState } from './suspension'
import { rubberGrip } from './tyre-heat'
import { type Drivetrain, type VehicleMetrics, vehicleMetrics, yawInertia } from './vehicles'
import { clamp, type Settings } from './world'

export const standingWater = { grip: 0.12, planing: 36, drag: 0.5, surge: 0.0035 }
export const groundDrag = {
  grass: { base: 0.35, linear: 0.02, quartic: 0.000008 },
  sand: { base: 0.6, linear: 0.03, quartic: 0.000024 },
  most: 20,
  firm: 0.3,
}

export function groundResistance(
  wheel: Pick<WheelState, 'onRoad' | 'sand' | 'load'>,
  speed: number,
  restingLoad: number,
) {
  if (wheel.onRoad) return 0
  const drag = wheel.sand ? groundDrag.sand : groundDrag.grass
  const pressed = Math.min(1, wheel.load / (restingLoad * groundDrag.firm))
  return (
    Math.min(groundDrag.most, drag.base + speed * drag.linear + speed ** 4 * drag.quartic) * pressed
  )
}
const longitudinalShare = { minimum: 0.6, holdSpeed: 0.5 }
const riderSettle = { speed: 5 }
export const antilock = {
  reach: 1.3,
  peak: 0.9,
  rearShare: 0.75,
  valveShare: 0.3,
  pulse: 14,
  low: 0.74,
  high: 0.98,
  entry: 0.42,
  linger: 0.12,
}

export function antilockDump(phase: number) {
  const dump = 1 - (phase - Math.floor(phase))
  return dump * dump
}

export function antilockCeiling(phase?: number) {
  if (phase === undefined) return antilock.peak
  return antilock.high - (antilock.high - antilock.low) * antilockDump(phase)
}
export const traction = { hold: 0.9, crawl: 4 }
export const breakaway = { spinGrip: 0.8, spinLateral: 0.3, spinSurface: 7 }
export const lockedGrip = { dry: 0.82, wet: 0.66, snow: 0.8 }
export const crawl = { grade: 0.35, pull: 0.72, hold: 1.2, full: 2, fade: 5 }

export function crawling(speed: number) {
  return clamp((crawl.fade - Math.abs(speed)) / (crawl.fade - crawl.full), 0, 1)
}

export function crawlHold(wheel: Pick<WheelState, 'onRoad' | 'slopeX' | 'slopeS'>, speed: number) {
  if (wheel.onRoad) return 0
  return (
    crawl.hold * clamp(Math.hypot(wheel.slopeX, wheel.slopeS) / crawl.grade, 0, 1) * crawling(speed)
  )
}

export const slipCurve = {
  peak: 0.14,
  full: 0.6,
  moving: 3,
  steady: 14,
  rolling: { from: 2, span: 6 },
  bite: 0.35,
  fast: { from: 40, span: 50, bite: 0.8 },
}

export interface TyreCurve {
  peak: number
  slide: number
}

export const tyreCurves = {
  dry: { peak: 0.08, slide: 0.82 },
  wet: { peak: 0.09, slide: 0.66 },
  snow: { peak: 0.15, slide: 0.8 },
  gravel: { peak: 0.18, slide: 0.9 },
  grass: { peak: 0.16, slide: 0.86 },
  sand: { peak: 0.2, slide: 0.94 },
} satisfies Record<string, TyreCurve>

export const loadSensitivity = { share: 0.03, least: 0.86, most: 1.05 }

export function loadedGrip(load: number, mean: number) {
  const { share, least, most } = loadSensitivity
  return mean > 0 ? clamp(1 - share * (load / mean - 1), least, most) : 1
}

export function slipReach(peak: number, pace: number) {
  return pace > slipCurve.steady ? (peak * slipCurve.steady) / pace : peak
}

export function biteShare(pace: number) {
  const { bite, fast } = slipCurve
  return bite + (fast.bite - bite) * clamp((pace - fast.from) / fast.span, 0, 1)
}

export function slipFor(settings: Settings, share: number, pace: number) {
  const left = (1 - clamp(share, 0, 0.97)) / (1 - biteShare(pace))
  return left >= 1 ? 0 : slipReach(pavedCurve(settings).peak, pace) * (1 - left ** 0.25)
}

export function slipRise(lateral: number, longitudinal: number, peak: number) {
  const pace = Math.hypot(lateral, longitudinal)
  const settled = clamp((pace - slipCurve.rolling.from) / slipCurve.rolling.span, 0, 1)
  if (settled === 0) return 1
  const reach = slipReach(peak, pace)
  const angle = Math.atan2(Math.abs(lateral), Math.abs(longitudinal))
  if (angle >= reach) return 1
  const left = 1 - angle / reach
  return 1 - (1 - biteShare(pace)) * left ** 4 * settled
}

function slidingGrip(settings: Settings) {
  if (snowLies(settings)) return lockedGrip.snow
  return settings.weather === 'rain' || settings.weather === 'storm'
    ? lockedGrip.wet
    : lockedGrip.dry
}

function looseCurve(settings: Settings, wheel: Pick<WheelState, 'sand' | 'verge'>): TyreCurve {
  if (snowLies(settings)) return tyreCurves.snow
  return wheel.sand ? tyreCurves.sand : wheel.verge ? tyreCurves.gravel : tyreCurves.grass
}

function pavedCurve(settings: Settings): TyreCurve {
  if (snowLies(settings)) return tyreCurves.snow
  return settings.weather === 'rain' || settings.weather === 'storm'
    ? tyreCurves.wet
    : tyreCurves.dry
}

export function slipFalloff(lateral: number, longitudinal: number, sliding: number) {
  const pace = Math.hypot(lateral, longitudinal)
  if (pace < 1e-6) return 1
  const angle = Math.atan2(Math.abs(lateral), Math.abs(longitudinal))
  const past = clamp((angle - slipCurve.peak) / (slipCurve.full - slipCurve.peak), 0, 1)
  const moving = clamp(pace / slipCurve.moving, 0, 1)
  return 1 - (1 - sliding) * past * past * (3 - 2 * past) * moving
}

const falloffs: number[] = []
const lockHolds: number[] = []
const capacities: number[] = []
const holds: number[] = []
const shares: number[] = []
export interface TireResult {
  forward: number
  lateral: number
  sway: number
  antilock: boolean
  traction: boolean
}

export function driven(drivetrain: Drivetrain, wheel: Pick<WheelState, 'front'>) {
  return drivetrain === 'all' || (drivetrain === 'front') === wheel.front
}

function brakeShares(wheels: WheelState[], bias: number, distribute: boolean) {
  shares.length = 0
  if (distribute) {
    let load = 0
    for (let index = 0; index < wheels.length; index++)
      load += (capacities[index] ?? 0) > 0 ? (wheels[index]?.load ?? 0) : 0
    for (const wheel of wheels) shares.push(wheel.load / Math.max(load, 1))
    return shares
  }
  let front = 0
  for (const wheel of wheels) if (wheel.front) front++
  const rear = wheels.length - front
  for (const wheel of wheels)
    shares.push(
      wheel.front ? (rear ? bias : 1) / Math.max(front, 1) : (front ? 1 - bias : 1) / rear,
    )
  return shares
}

function longitudinalLimit(lateralDemand: number, ceiling: number) {
  const lateral = clamp(lateralDemand, 0, 1)
  return clamp(
    ceiling * Math.sqrt(1 - lateral * lateral),
    Math.min(longitudinalShare.minimum, ceiling),
    ceiling,
  )
}

function applyImpulse(
  pose: ChassisPose,
  wheel: WheelState,
  lateral: number,
  longitudinal: number,
  inverseMass: number,
  inverseInertia: number,
) {
  const sin = Math.sin(wheel.steering),
    cos = Math.cos(wheel.steering)
  const right = lateral * cos - longitudinal * sin
  const forward = lateral * sin + longitudinal * cos
  pose.lateralSpeed += right * inverseMass
  pose.speed += forward * inverseMass
  pose.yawRate += (wheel.localX * forward - wheel.localS * right) * inverseInertia
}

class Motion {
  longitudinal = 0
  lateral = 0
}

const rolled = new Motion()

function velocity(pose: ChassisPose, wheel: WheelState) {
  const right = pose.lateralSpeed - pose.yawRate * wheel.localS
  const forward = pose.speed + pose.yawRate * wheel.localX
  const sin = Math.sin(wheel.steering),
    cos = Math.cos(wheel.steering)
  rolled.longitudinal = forward * cos - right * sin
  rolled.lateral = right * cos + forward * sin
  return rolled
}

function solveLockedTire(
  pose: ChassisPose,
  wheel: WheelState,
  capacity: number,
  inverseMass: number,
  inverseInertia: number,
) {
  const motion = velocity(pose, wheel)
  const longitudinalLever =
    wheel.localX * Math.cos(wheel.steering) + wheel.localS * Math.sin(wheel.steering)
  const lateralLever =
    wheel.localX * Math.sin(wheel.steering) - wheel.localS * Math.cos(wheel.steering)
  const longitudinalMass = inverseMass + longitudinalLever ** 2 * inverseInertia
  const lateralMass = inverseMass + lateralLever ** 2 * inverseInertia
  const coupling = longitudinalLever * lateralLever * inverseInertia
  const freeLongitudinal =
    motion.longitudinal -
    longitudinalMass * wheel.longitudinalImpulse -
    coupling * wheel.lateralImpulse
  const freeLateral =
    motion.lateral - lateralMass * wheel.lateralImpulse - coupling * wheel.longitudinalImpulse
  const determinant = longitudinalMass * lateralMass - coupling * coupling
  let longitudinal = (-freeLongitudinal * lateralMass + freeLateral * coupling) / determinant
  let lateral = (-freeLateral * longitudinalMass + freeLongitudinal * coupling) / determinant
  const impulse = Math.hypot(longitudinal, lateral)
  if (impulse > capacity) {
    let lower = 0
    let upper = Math.hypot(freeLongitudinal, freeLateral) / capacity
    for (let iteration = 0; iteration < 24; iteration++) {
      const multiplier = (lower + upper) / 2
      const longitudinalTerm = longitudinalMass + multiplier
      const lateralTerm = lateralMass + multiplier
      const constrainedDeterminant = longitudinalTerm * lateralTerm - coupling * coupling
      const candidateLongitudinal =
        (-freeLongitudinal * lateralTerm + freeLateral * coupling) / constrainedDeterminant
      const candidateLateral =
        (-freeLateral * longitudinalTerm + freeLongitudinal * coupling) / constrainedDeterminant
      if (Math.hypot(candidateLongitudinal, candidateLateral) > capacity) lower = multiplier
      else upper = multiplier
    }
    const longitudinalTerm = longitudinalMass + upper
    const lateralTerm = lateralMass + upper
    const constrainedDeterminant = longitudinalTerm * lateralTerm - coupling * coupling
    longitudinal =
      (-freeLongitudinal * lateralTerm + freeLateral * coupling) / constrainedDeterminant
    lateral =
      (-freeLateral * longitudinalTerm + freeLongitudinal * coupling) / constrainedDeterminant
  }
  applyImpulse(
    pose,
    wheel,
    lateral - wheel.lateralImpulse,
    longitudinal - wheel.longitudinalImpulse,
    inverseMass,
    inverseInertia,
  )
  wheel.longitudinalImpulse = longitudinal
  wheel.lateralImpulse = lateral
}

export function solveTires(
  dt: number,
  pose: ChassisPose,
  wheels: WheelState[],
  settings: Settings,
  drive: number,
  brake: number,
  handbrake: boolean,
  metrics: VehicleMetrics = vehicleMetrics[settings.vehicle],
  residualGrip = 1,
  antilockPhase?: number,
  rearSlide = 1,
  tractionHold: number | null = settings.tractionControl ? traction.hold : null,
): TireResult {
  const inverseMass = 1 / metrics.mass
  const inverseInertia = 1 / yawInertia(metrics)
  const quarterMass = metrics.mass / wheels.length
  const speedBefore = pose.speed,
    lateralBefore = pose.lateralSpeed
  capacities.length = 0
  holds.length = 0
  const pulled = gravityShare(pose.speed)
  const pace = Math.hypot(pose.speed, pose.lateralSpeed)
  let slopeForward = 0,
    slopeLateral = 0,
    rise = 0,
    frontLoad = 0,
    rearLoad = 0
  for (const wheel of wheels) {
    if (wheel.front) frontLoad += wheel.load
    else rearLoad += wheel.load
  }
  const abreast = metrics.trackWidth ? 0.5 : 1
  for (const wheel of wheels) {
    const planing = clamp(Math.abs(pose.speed) / standingWater.planing, 0, 1)
    const surface = surfaceGrip(settings, wheel.onRoad, wheel.sand, wheel.shelter, wheel.verge)
    const friction =
      surface *
      (wheel.onRoad ? residualGrip + (1 - residualGrip) * wheel.shelter : 1) *
      (wheel.grip ?? 1) *
      rubberGrip(wheel.heat, surface) *
      (wheel.onRoad ? loadedGrip(wheel.load, (wheel.front ? frontLoad : rearLoad) * abreast) : 1) *
      (1 - standingWater.grip * wheel.puddle * planing)
    const capacity = wheel.contact ? friction * wheel.load * dt : 0
    capacities.push(capacity)
    holds.push(wheel.contact ? Math.max(friction, crawlHold(wheel, pace)) * wheel.load * dt : 0)
    wheel.longitudinalImpulse = wheel.lateralImpulse = wheel.slip = wheel.spin = 0
    wheel.locked = handbrake && !wheel.front
    if (!capacity) {
      wheel.skidding = wheel.spinning = false
      continue
    }
    const rightGravity =
      -wheel.load * pulled * (wheel.slopeX * Math.cos(pose.yaw) + wheel.slopeS * Math.sin(pose.yaw))
    const grade = -wheel.slopeX * Math.sin(pose.yaw) + wheel.slopeS * Math.cos(pose.yaw)
    const forwardGravity = -wheel.load * pulled * grade
    if (!wheel.onRoad) rise += grade / wheels.length
    slopeLateral += rightGravity * inverseMass
    slopeForward += forwardGravity * inverseMass
    pose.lateralSpeed += rightGravity * inverseMass * dt
    pose.speed += forwardGravity * inverseMass * dt
    pose.yawRate +=
      (wheel.localX * forwardGravity - wheel.localS * rightGravity) * inverseInertia * dt
  }
  let drivenLoad = 0
  let drivenGrip = 0
  let sheltered = 0
  for (let index = 0; index < wheels.length; index++) {
    const wheel = wheels[index] as WheelState
    const capacity = capacities[index] ?? 0
    sheltered += wheel.shelter
    if (!driven(metrics.drivetrain, wheel)) continue
    drivenLoad += capacity > 0 ? wheel.load : 0
    drivenGrip += capacity / dt
  }
  const crawlPull =
    crawl.pull * 9.81 * clamp((Math.sign(drive) * rise) / crawl.grade, 0, 1) * crawling(pace)
  const crawlReach = drivenGrip > 0 ? Math.max(1, (crawlPull * metrics.mass) / drivenGrip) : 1
  const airDrag = metrics.drag * Math.hypot(pose.speed, pose.lateralSpeed) * Math.abs(pose.speed)
  const carried = drivenLoad > 0 && drive * pose.speed > 0 ? Math.min(Math.abs(drive), airDrag) : 0
  const thrust = Math.sign(drive) * (Math.max(Math.abs(drive), crawlPull) - carried)
  const brakeShare = brakeShares(wheels, metrics.brakeBias, settings.brakeDistribution)
  const settled = metrics.trackWidth ? 1 : clamp(Math.abs(pose.speed) / riderSettle.speed, 0, 1)
  const braking = 1 + (metrics.brakeReach - 1) * settled
  const reach = antilock.reach * (brake > 0 ? braking : 1)
  const ceiling = brake > 0 ? reach * (settings.antilock ? antilock.peak : 1) : reach
  const pulsed =
    brake > 0 && settings.antilock && antilockPhase !== undefined
      ? reach * antilockCeiling(antilockPhase)
      : ceiling
  const covered = sheltered / Math.max(1, wheels.length)
  const sliding = slidingGrip(settings)
  const slideGrip = sliding + (Math.max(sliding, lockedGrip.dry) - sliding) * covered
  const lockGrip = slideGrip * metrics.brakeReach
  const rearShare = settings.antilock && settings.brakeDistribution ? antilock.rearShare : 1
  let antilockActive = false
  let tractionActive = false
  const centripetal = Math.max(
    Math.abs(pose.yawRate * pose.speed),
    Math.abs((pose.speed * pose.speed * Math.tan(pose.steering)) / metrics.wheelbase),
  )
  const pull = (wheel: WheelState) =>
    brake === 0 && driven(metrics.drivetrain, wheel)
      ? metrics.driveReach * (wheel.onRoad ? 1 : crawlReach / antilock.reach)
      : 1
  for (let i = 0; i < wheels.length; i++) {
    const wheel = wheels[i]
    const capacity = capacities[i] ?? 0
    const hold = holds[i] ?? 0
    if (!wheel || !capacity) continue
    const leaning = wheel.onRoad
      ? 9.81 *
        pulled *
        Math.abs(wheel.slopeX * Math.cos(pose.yaw) + wheel.slopeS * Math.sin(pose.yaw))
      : 0
    const lateralDemand =
      Math.max(centripetal, leaning) / (surfaceGrip(settings, wheel.onRoad, wheel.sand) * 9.81)
    const shareAt = (top: number) =>
      (brake > 0 ? hold : capacity) *
      longitudinalLimit(
        lateralDemand,
        brake > 0 && !wheel.front ? top * rearShare : top * pull(wheel),
      )
    const steady = shareAt(ceiling)
    const driveImpulse = driven(metrics.drivetrain, wheel)
      ? (thrust * metrics.mass * wheel.load * dt) / Math.max(drivenLoad, 1)
      : 0
    const lever = wheel.localX * Math.cos(wheel.steering) + wheel.localS * Math.sin(wheel.steering)
    const effectiveInverseMass = inverseMass + lever * lever * inverseInertia
    const ground = velocity(pose, wheel).longitudinal
    const supportedMass = metrics.trackWidth ? quarterMass : (wheel.load * pulled) / 9.81
    const sink = supportedMass * groundResistance(wheel, Math.abs(ground), quarterMass * 9.81) * dt
    if (sink)
      applyImpulse(
        pose,
        wheel,
        0,
        clamp(-ground / effectiveInverseMass, -sink, sink),
        inverseMass,
        inverseInertia,
      )
    const motion = velocity(pose, wheel)
    const rolling =
      0.1 +
      metrics.rollingResistance * Math.abs(motion.longitudinal) +
      wheel.puddle *
        (standingWater.drag +
          standingWater.surge * Math.min(Math.abs(motion.longitudinal), standingWater.planing) ** 2)
    const brakeDemand = Math.min(
      brake * metrics.mass * (brakeShare[i] ?? 0) * dt,
      settings.brakeDistribution || wheel.front
        ? Number.POSITIVE_INFINITY
        : capacity * antilock.reach * antilock.valveShare,
    )
    const holding = Math.abs(motion.longitudinal) < longitudinalShare.holdSpeed
    const clamping = supportedMass * rolling * dt + brakeDemand - Math.abs(driveImpulse)
    const intervening = brake > 0 && settings.antilock && !holding && clamping > steady
    const share = intervening && pulsed !== ceiling ? shareAt(pulsed) : steady
    const brakeLimit = holding ? hold : share
    wheel.skidding =
      brake > 0 &&
      !settings.antilock &&
      !holding &&
      clamping > (wheel.skidding ? capacity * lockGrip : share)
    if (intervening) antilockActive = true
    const rollback =
      crawlHold(wheel, pace) > 0 &&
      (brake > 0 ? holding : Math.sign(drive) * motion.longitudinal < 0)
    const resistance = rollback
      ? brakeLimit
      : Math.min(supportedMass * rolling * dt + brakeDemand, brakeLimit)
    wheel.locked ||= wheel.skidding || (brake > 0 && holding && clamping >= hold)
    if (wheel.locked) {
      wheel.spinning = false
      wheel.slip = Math.min(1, Math.hypot(motion.longitudinal, motion.lateral))
      continue
    }
    const stoppingImpulse = -motion.longitudinal / effectiveInverseMass
    const brakingImpulse = clamp(stoppingImpulse, -resistance, resistance)
    const requested = driveImpulse + brakingImpulse
    const limit =
      brake > 0
        ? Math.min(brakeLimit, share)
        : rollback
          ? Math.max(share, Math.min(brakeLimit, Math.abs(stoppingImpulse)))
          : share
    const overpowered =
      driveImpulse !== 0 &&
      Math.sign(requested) === Math.sign(driveImpulse) &&
      Math.abs(requested) > (wheel.spinning ? limit * breakaway.spinGrip : limit)
    const held =
      overpowered && tractionHold !== null
        ? limit * (1 - (1 - tractionHold) * clamp(Math.abs(pose.speed) / traction.crawl, 0, 1))
        : limit
    const sliding = rearSlide < 1 && !wheel.front
    wheel.spinning = overpowered && (tractionHold === null || sliding)
    if (overpowered && tractionHold !== null && !sliding) tractionActive = true
    if (wheel.spinning) {
      wheel.longitudinalImpulse = Math.sign(driveImpulse) * limit * breakaway.spinGrip
      wheel.spin = Math.sign(driveImpulse) * breakaway.spinSurface
      wheel.slip = 1
    } else {
      wheel.longitudinalImpulse = clamp(requested, -held, held)
    }
    applyImpulse(pose, wheel, 0, wheel.longitudinalImpulse, inverseMass, inverseInertia)
  }
  const paved = pavedCurve(settings)
  for (let i = 0; i < wheels.length; i++) {
    const wheel = wheels[i]
    const capacity = capacities[i] ?? 0
    if (!wheel || !capacity) continue
    const motion = velocity(pose, wheel)
    const scrubbing = Math.hypot(motion.lateral, motion.longitudinal) > longitudinalShare.holdSpeed
    lockHolds[i] = wheel.skidding
      ? capacity * lockGrip
      : handbrake && !wheel.front && scrubbing
        ? capacity * slideGrip
        : (holds[i] ?? 0)
    const curve = wheel.onRoad ? paved : looseCurve(settings, wheel)
    falloffs[i] =
      slipFalloff(motion.lateral, motion.longitudinal, wheel.onRoad ? slideGrip : curve.slide) *
      (metrics.trackWidth ? slipRise(motion.lateral, motion.longitudinal, curve.peak) : 1)
  }
  const iterations = wheels.some((wheel) => wheel.locked) ? 12 : 4
  for (let iteration = 0; iteration < iterations; iteration++) {
    for (let i = 0; i < wheels.length; i++) {
      const wheel = wheels[i]
      const capacity = capacities[i] ?? 0
      const hold = holds[i] ?? 0
      if (!wheel || !capacity) continue
      if (wheel.locked) {
        solveLockedTire(pose, wheel, lockHolds[i] ?? hold, inverseMass, inverseInertia)
        continue
      }
      const motion = velocity(pose, wheel)
      const lever =
        wheel.localX * Math.sin(wheel.steering) - wheel.localS * Math.cos(wheel.steering)
      const effectiveInverseMass = inverseMass + lever * lever * inverseInertia
      const sliding = rearSlide < 1 && !wheel.front
      const limit =
        metrics.sideReach *
        (wheel.spinning && !sliding
          ? capacity * breakaway.spinLateral
          : hold *
            (falloffs[i] ?? 1) *
            (sliding ? rearSlide : 1) *
            Math.sqrt(
              Math.max(0, 1 - (wheel.longitudinalImpulse / (hold * reach * pull(wheel))) ** 2),
            ))
      const next = clamp(
        wheel.lateralImpulse - motion.lateral / effectiveInverseMass,
        -limit,
        limit,
      )
      const delta = next - wheel.lateralImpulse
      wheel.lateralImpulse = next
      applyImpulse(pose, wheel, delta, 0, inverseMass, inverseInertia)
    }
  }
  for (const wheel of wheels) {
    const motion = velocity(pose, wheel)
    wheel.slip = clamp(
      wheel.slip + Math.abs(motion.lateral) / Math.max(1, Math.abs(motion.longitudinal)),
      0,
      1,
    )
  }
  const drag = Math.min(1, metrics.drag * Math.hypot(pose.speed, pose.lateralSpeed) * dt)
  pose.speed *= 1 - drag * (airDrag > 0 ? 1 - carried / airDrag : 1)
  pose.lateralSpeed *= 1 - drag
  return {
    forward: (pose.speed - speedBefore) / dt - slopeForward,
    lateral: (pose.lateralSpeed - lateralBefore) / dt - slopeLateral,
    sway: (pose.lateralSpeed - lateralBefore) / dt,
    antilock: antilockActive,
    traction: tractionActive,
  }
}
