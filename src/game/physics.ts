import { glance, impactShare, leadingContact, resolveBarrierImpulse, wallGlance } from './barrier'
import { brakeShare, heatBrakes } from './brakes'
import { bodyFootprint, bodyFor } from './car-bodies'
import {
  archObstacles,
  boundaryObstacle,
  branchReach,
  type FenceSpan,
  type Footprint,
  fenceContact,
  fenceObstacle,
  fenceSamples,
  floorClearance,
  freeing,
  type Obstacle,
  type ObstacleMaterial,
  onDeck,
  type Place,
  railObstacles,
  rideable,
  separate,
  signObstacle,
  slideOff,
  type Trunk,
  terrainBounds,
  trunkObstacle,
  underBridgeObstacles,
  underbody,
  underbodyExcess,
  type WayOut,
  wadingDrag,
  wayOut,
  wingsNear,
} from './collision'
import { Crosswind } from './crosswind'
import { cruiseLimits, cruisePedals, reverseDriveFactor } from './cruise'
import { Drift, drift as driftLimits, frontAlignment } from './drift'
import { forwardDriveForce, limiterShare, reverseDriveForce } from './drive'
import {
  LaunchControl,
  type LaunchPhase,
  launchControl,
  modeTuning,
  pedalMap,
  tractionAllowed,
} from './drive-modes'
import { Driveline } from './driveline'
import {
  boostPull,
  type Fitted,
  fitCar,
  reachableSpeed,
  spoolBoost,
  terminalSpeed,
} from './engines'
import { fenceSpring, type Strength, signStrength, spanStrength, speedAfter } from './fence-damage'
import { Flow } from './flow'
import { followLimit, type Leader, type RoadUser } from './following'
import { wallObstacle } from './frontier'
import { surfaceGrip } from './grip'
import { HeadingHold, handsOff } from './heading-hold'
import { NitroTank, nitroForce } from './nitro'
import { coastDrag, engineProfiles, Gearbox, stickShift } from './powertrain'
import { RoadPose, roadPoint } from './road'
import { tripHeight, tumble } from './rollover'
import { balanceRider, stabilize } from './stability'
import { Steering, steeringLimit } from './steering'
import { Suspension, type WheelState } from './suspension'
import { antilock, solveTires } from './tires'
import { ambientTemperature, warmTyres } from './tyre-heat'
import {
  angleDifference,
  clamp,
  damp,
  type Settings,
  type SteeringSource,
  SurfaceSample,
  type World,
} from './world'

export interface Input {
  throttle: number
  boost: boolean
  brake: number
  steer: number
  steeringSource: SteeringSource | null
  handbrake: boolean
  regenBrake: number
  manual?: boolean
  shift?: number
  neutral?: boolean
}
export interface Telemetry {
  speed: number
  boost: boolean
  nitro: number
  distance: number
  altitude: number
  steering: number
  slip: number
  offroad: boolean
  gear: string
  revs: number
  limited: boolean
  stalled: boolean
  impact: number
  antilock: boolean
  traction: boolean
  stability: boolean
  launch: LaunchPhase
}
const directionChangeSpeed = 0.05
const brakeResponseSeconds = 0.1
export const collisionSound = { minimumApproach: 0.8, fullApproach: 10 }
export const fenceDrag = 0.85
export const fencePush = { strength: 0.3, gap: 0.4, memory: 8, impact: 0.5, hold: 0.3, creep: 0.5 }
const gripSteeringShare = 1.5
const shudder = 0.12
const scouted = new RoadPose()
const seated = new SurfaceSample()
export const aidLamps = { hold: 0.3, stability: 0.6 }
export const feathering = { ease: 3, recover: 0.4, floor: 0.3 }
export const standstill = { speed: 0.5 }
export const reverseSelect = { dwell: 0.4 }
export const reverseGear = { revs: 0.92 }
export const rocks = { brisk: 12, loss: 1.5, felt: 0.4, shake: 0.8, toss: 2, buck: 1.2, grind: 3 }

function cornerPull(grip: number) {
  return Math.min(4, grip * 9.81 * 0.6)
}

type Felled = (touch: { x: number; s: number }, vx: number, vs: number, into: number) => void

export interface Fault {
  pull: number
  power: number
  drag: number
}

export class CarPhysics {
  before: Place = { x: 0, s: 180, yaw: 0 }
  x = 0
  s = 180
  y = 0
  yaw = 0
  pitch = 0
  roll = 0
  pitchRate = 0
  rollRate = 0
  speed = 0
  steeringControl = new Steering()
  hold = new HeadingHold()
  drift = new Drift()
  launch = new LaunchControl()
  trim = 0
  yawRate = 0
  readonly crosswind = new Crosswind()
  lateralSpeed = 0
  verticalSpeed = 0
  distance = 0
  slip = 0
  impact = 0
  hits = 0
  hitStrength = 0
  hitMaterial: ObstacleMaterial = 'rail'
  hitMass = 0
  hitBroke = false
  hitX = 0
  hitS = 0
  hitNormalX = 0
  hitNormalS = 0
  hitSpeed = 0
  hitUnder = false
  hitOver = 0
  fault: Fault = { pull: 0, power: 1, drag: 0 }
  scrape = 0
  scrapeMaterial: ObstacleMaterial = 'rail'
  scrapeX = 0
  scrapeS = 0
  scrapeNormalX = 0
  scrapeNormalS = 0
  wading = 0
  gearbox = new Gearbox(engineProfiles.touring)
  readonly driveline = new Driveline()
  driveForce = 0
  spool = 0
  boosting = false
  nitro = new NitroTank()
  flow = new Flow()
  brakeForce = 0
  brakeHeat = 0
  offroad = false
  sand = false
  stability = 0
  forwardLoad = 0
  sideLoad = 0
  antilockLamp = 0
  antilockLinger = 0
  antilockPhase: number | undefined = undefined
  tractionLamp = 0
  stabilityLamp = 0
  feather = 1
  deflection = 0
  mounted = 0
  private mountFelt = false
  private floorFelt = false
  private lifts: number[] = []
  tireSteeringLimit = Number.POSITIVE_INFINITY
  wall = Number.NEGATIVE_INFINITY
  trunks: (s: number, x: number) => Iterable<Trunk> = () => []
  close: ((s: number, x: number) => Iterable<Trunk>) | null = null
  fences: (s: number, out: FenceSpan[], reach?: number) => void = () => {}
  private spans: FenceSpan[] = []
  private posts: Trunk[] = []
  private leaving: WayOut | null = null
  private held = 0
  private pressed = 0
  private released = 0
  private selecting = 0
  get leaning() {
    return this.released === 0
  }
  leader: () => Leader | null = () => null
  traffic: () => readonly RoadUser[] = () => []
  suspension: Suspension
  private summitFor: Fitted | null = null
  private summitPower = Number.NaN
  constructor(
    public world: World,
    from?: number,
  ) {
    this.suspension = new Suspension(world)
    this.reset(from)
  }
  get steering() {
    return (
      clamp(this.steeringControl.angle, -this.tireSteeringLimit, this.tireSteeringLimit) +
      this.trim +
      this.fault.pull
    )
  }
  get lane() {
    return (this.world.settings.rightHandDrive ? -1 : 1) * this.world.roadway.lane
  }
  get drivingOffset() {
    const settings = this.world.settings
    return settings.laneCruise || settings.roadMode === 'straight' ? this.lane : 0
  }
  reset(s = this.s, offset = 0) {
    this.s = s
    this.driveForce = this.brakeForce = this.brakeHeat = 0
    this.spool = 0
    this.boosting = false
    this.nitro.reset()
    this.flow.reset()
    const road = this.world.road(s)
    const position = roadPoint(road, s, offset)
    this.x = position.x
    this.s = position.s
    this.y = road.y
    this.yaw = road.yaw
    this.speed = this.yawRate = this.lateralSpeed = this.verticalSpeed = 0
    this.crosswind.reset(this.world.settings.seed)
    this.lifts.length = 0
    this.mountFelt = false
    this.floorFelt = false
    this.driveline.reset()
    this.steeringControl.reset()
    this.hold.reset()
    this.drift.reset()
    this.launch.reset()
    this.trim = 0
    this.tireSteeringLimit = Number.POSITIVE_INFINITY
    this.scrape =
      this.wading =
      this.deflection =
      this.antilockLamp =
      this.tractionLamp =
      this.stabilityLamp =
        0
    this.feather = 1
    this.selecting = 0
    this.antilockLinger = 0
    this.antilockPhase = undefined
    this.gearbox.reset()
    this.suspension.reset(this)
  }
  get beneath() {
    return this.suspension.beneath
  }
  get shelter() {
    const wheels = this.suspension.wheels
    return wheels.reduce((sum, wheel) => sum + wheel.shelter, 0) / Math.max(1, wheels.length)
  }
  drivingGrip(onRoad: boolean, sand = false) {
    const { settings, film } = this.world
    const shelter = this.shelter
    const residual = film.gripFactor(settings.weather)
    return surfaceGrip(settings, onRoad, sand, shelter) * (onRoad ? residual : 1)
  }
  get tyreGrip() {
    let front = 0
    let rear = 0
    let fronts = 0
    let rears = 0
    for (const wheel of this.suspension.wheels) {
      if (wheel.front) {
        front += wheel.grip ?? 1
        fronts++
      } else {
        rear += wheel.grip ?? 1
        rears++
      }
    }
    return Math.min(fronts ? front / fronts : 1, rears ? rear / rears : 1)
  }
  corneringGrip(onRoad: boolean, sand = false) {
    return this.drivingGrip(onRoad, sand) * fitCar(this.world.settings).metrics.sideReach
  }
  routeSpeed(targetSpeed: number) {
    const direction = targetSpeed < 0 ? -1 : 1
    const settings = this.world.settings
    const metrics = fitCar(settings).metrics
    const surface = this.world.footing(this.x, this.s, this.suspension.footing(this), seated)
    const traction = this.drivingGrip(surface.onRoad, surface.sand) * 9.81
    const lateralAcceleration = cornerPull(this.corneringGrip(surface.onRoad, surface.sand))
    const speed = Math.abs(this.speed)
    const braking = Math.max(
      0.2,
      Math.min(metrics.brake * 0.7, traction * 0.5) -
        Math.max(0, -surface.slopeS * direction) * 9.81,
    )
    const preview = clamp((speed * speed) / (2 * braking) + speed, 80, 1200)
    let limit = Math.abs(targetSpeed)
    for (let distance = 0; distance <= preview; distance += 10) {
      const lean = this.world.road(this.s + direction * distance, scouted).dx
      const before = this.world.road(this.s + direction * distance - 4, scouted).yaw
      const after = this.world.road(this.s + direction * distance + 4, scouted).yaw
      const curvature = Math.abs(angleDifference(after, before)) / (8 * Math.hypot(1, lean))
      const cornerSpeedSquared = lateralAcceleration / Math.max(curvature, 0.000001)
      const availableDistance = Math.max(0, distance - speed)
      limit = Math.min(limit, Math.sqrt(cornerSpeedSquared + 2 * braking * availableDistance))
    }
    const leader = direction > 0 ? this.leader() : null
    if (leader) limit = Math.min(limit, followLimit(leader, Math.min(braking, 3)))
    return direction * limit
  }
  gearPull() {
    const { gearbox, world } = this
    return gearbox.manual || world.settings.vehicle === 'motorcycle'
      ? 1
      : gearbox.multiply(this.speed)
  }
  autoInput(targetSpeed: number, offset = 0): Input {
    const requested = clamp(targetSpeed, -cruiseLimits.reverse, reachableSpeed(this.world.settings))
    const direction =
      Math.abs(this.speed) > 0.05 ? Math.sign(this.speed) : Math.sign(requested) || 1
    const lookahead =
      direction * (offset ? 8 + Math.abs(this.speed) * 0.52 : 13 + Math.abs(this.speed) * 0.8)
    const target = this.world.road(this.s + lookahead, scouted)
    const point = roadPoint(target, this.s + lookahead, offset)
    const targetX = point.x - this.x
    const targetS = point.s - this.s
    const targetRight = targetX * Math.cos(this.yaw) + targetS * Math.sin(this.yaw)
    const curvature = (-2 * targetRight) / (targetX * targetX + targetS * targetS)
    const metrics = fitCar(this.world.settings).metrics
    const steer =
      Math.atan(metrics.wheelbase * curvature) /
      steeringLimit(this.speed, this.world.settings.vehicle)
    const safeSpeed = this.routeSpeed(requested)
    const settings = this.world.settings
    const surface = this.world.footing(this.x, this.s, this.suspension.footing(this), seated)
    const totalLoad = metrics.mass * 9.81
    const traction = Math.min(
      this.drivingGrip(surface.onRoad, surface.sand) * 9.81,
      this.suspension.wheels.reduce(
        (sum, wheel) =>
          sum +
          (wheel.contact
            ? (this.drivingGrip(wheel.onRoad, wheel.sand) * 9.81 * wheel.load) / totalLoad
            : 0),
        0,
      ),
    )
    const pedals = cruisePedals(
      this.speed,
      safeSpeed,
      metrics,
      settings.power,
      traction,
      Math.max(
        Math.sqrt(Math.max(0, traction * traction - (this.yawRate * this.speed) ** 2)) * 0.9,
        Math.abs(this.speed) > Math.abs(safeSpeed) + 2 ? traction * 0.5 : 0,
      ),
      surface.onRoad,
      -Math.sin(this.yaw) * surface.slopeX + Math.cos(this.yaw) * surface.slopeS,
      reverseDriveFactor(this.speed, this.driveForce, metrics),
      this.gearPull(),
    )
    return {
      ...pedals,
      throttle: pedals.throttle * this.feather,
      steer: clamp(steer, -1, 1),
      steeringSource: 'automatic',
      handbrake: false,
      boost: false,
    }
  }
  update(dt: number, pedals: Input, settings: Settings) {
    const tuning = modeTuning[settings.driveMode]
    const input =
      tuning.pedal === 1
        ? pedals
        : { ...pedals, throttle: pedalMap(pedals.throttle, settings.driveMode) }
    const launch = this.launch.update(settings.driveMode, pedals, this.speed, dt)
    const fitted = fitCar(settings)
    const vehicle = fitted.metrics
    const body = bodyFor(settings)
    if (this.suspension.vehicle !== settings.vehicle || this.suspension.body !== body) {
      this.suspension.configure(settings.vehicle, body)
      this.suspension.reset(this)
    }
    if (this.gearbox.profile !== fitted.profile) this.gearbox.reset(fitted.profile)
    if (this.summitFor !== fitted || this.summitPower !== settings.power) {
      this.summitFor = fitted
      this.summitPower = settings.power
      this.gearbox.summit = terminalSpeed(vehicle, settings.power)
    }
    const handbrake = input.handbrake && settings.vehicle !== 'motorcycle'
    const v = Math.abs(this.speed)
    const stick = this.gearbox
    const manual = input.manual === true
    const neutral = input.neutral === true
    if (manual && !neutral) {
      stick.request(input.shift ?? 0, this.speed, input.throttle)
      stick.standby(this.speed, input.throttle, input.brake, dt)
    }
    const backing = manual && !neutral && stick.gear < 0
    this.spool = fitted.boost
      ? spoolBoost(
          fitted.boost,
          this.spool,
          neutral || this.speed < -0.1 || backing ? 0 : input.throttle,
          stick.rpm / stick.profile.redline,
          dt,
        )
      : 1
    const pull = neutral
      ? 0
      : (manual ? (backing ? 0 : stick.pull(this.speed)) : this.gearPull()) *
        boostPull(fitted.boost, this.spool)
    const reverseCommand =
      !neutral &&
      !(manual && stick.stalled) &&
      input.brake > 0 &&
      input.throttle === 0 &&
      (!manual || backing || this.speed < -0.5)
    const engagedAtOnce = manual || input.steeringSource === 'automatic'
    this.selecting =
      reverseCommand && !engagedAtOnce
        ? this.speed < -directionChangeSpeed
          ? reverseSelect.dwell
          : this.speed < directionChangeSpeed
            ? this.selecting + dt
            : 0
        : 0
    const reversing =
      reverseCommand &&
      this.speed < directionChangeSpeed &&
      (engagedAtOnce || this.selecting >= reverseSelect.dwell)
    const forwardBraking =
      input.throttle > 0 && input.brake === 0 && this.speed < -directionChangeSpeed
    stick.backing = reversing && !manual
    stick.reverseTop = vehicle.reverseSpeed / reverseGear.revs
    const reverseGovernor = reverseDriveFactor(this.speed, this.driveForce, vehicle)
    const parked =
      input.throttle === 0 &&
      input.brake === 0 &&
      Math.hypot(this.speed, this.lateralSpeed) < standstill.speed
    const brake = Math.max(
      reversing ? 0 : input.brake,
      forwardBraking ? input.throttle : 0,
      input.regenBrake,
      parked ? 1 : 0,
    )
    this.boosting = this.nitro.step(
      input.boost && input.throttle > 0 && !brake && !neutral && this.speed >= 0,
      dt,
      fitted.nitro.burn,
      this.flow.refill,
    )
    const overrun =
      manual || neutral || reverseCommand || brake || this.boosting
        ? 0
        : stick.coasting(this.speed, input.throttle) *
          (settings.vehicle === 'motorcycle' ? coastDrag.slipper : 1)
    const trailing =
      manual || neutral || reverseCommand || brake || input.throttle > 0
        ? 0
        : stick.trailing(this.speed)
    const targetForce = reverseCommand
      ? -reverseDriveForce(input.brake, vehicle, settings.power, reverseGovernor)
      : (forwardDriveForce(v, input.throttle, this.boosting, vehicle, settings.power) +
          (this.boosting
            ? input.throttle *
              nitroForce(v, vehicle, settings.power, fitted.nitro.surge) *
              limiterShare(v, vehicle)
            : 0)) *
          pull *
          this.fault.power -
        overrun +
        trailing
    const jerk = vehicle.jerk * tuning.jerk * dt * 0.5
    this.driveForce =
      launch === 'launching'
        ? targetForce
        : this.driveForce + clamp(targetForce - this.driveForce, -jerk, jerk)
    if (targetForce >= 0 && limiterShare(v, vehicle) < 1)
      this.driveForce = Math.min(this.driveForce, targetForce)
    const bite = vehicle.brake * brakeShare(fitted.brakes, this.brakeHeat)
    this.brakeForce = brake
      ? Math.min(bite * brake, this.brakeForce + (bite * dt) / brakeResponseSeconds)
      : manual && !backing && !neutral && input.throttle < 0.05 && this.speed > 1
        ? stick.engineBraking(this.speed)
        : manual && !neutral && stick.stalled
          ? stick.engineBraking(this.speed) * stickShift.stall.compression
          : 0
    this.brakeHeat = heatBrakes(this.brakeHeat, brake ? this.brakeForce : 0, this.speed, dt)
    this.driveline.update(
      {
        load: neutral ? 0 : this.driveForce - (brake ? 0 : this.brakeForce),
        throttle: input.throttle,
        gear: stick.gear,
        manual,
        vehicle: settings.vehicle,
        feathered: input.steeringSource === 'automatic',
      },
      dt,
    )
    const corneringGrip = this.corneringGrip(!this.offroad, this.sand)
    const gripSteering = Math.atan((vehicle.wheelbase * corneringGrip * 9.81) / Math.max(v * v, 1))
    this.tireSteeringLimit = Math.atan(Math.tan(gripSteering) * gripSteeringShare)
    const frontAxle = this.suspension.wheels.find((wheel) => wheel.front)?.localS ?? 0
    const sliding = this.drift.fit(vehicle.drivetrain, vehicle.wheelbase, corneringGrip).update(
      this,
      handbrake,
      this.suspension.wheels.some((wheel) => !wheel.front && wheel.spinning),
      settings.vehicle !== 'motorcycle' &&
        this.suspension.wheels.some((wheel) => !wheel.front && wheel.contact),
      dt,
    )
    const alignment = sliding
      ? clamp(
          frontAlignment(this, frontAxle) * driftLimits.alignShare,
          -driftLimits.steeringCeiling,
          driftLimits.steeringCeiling,
        )
      : 0
    if (sliding)
      this.tireSteeringLimit = Math.max(
        this.tireSteeringLimit,
        Math.min(vehicle.maxSteering, Math.abs(alignment) + driftLimits.reach),
      )
    const balance =
      settings.vehicle === 'motorcycle' &&
      input.steeringSource === 'digital' &&
      settings.steeringAssist !== 'off'
        ? this.suspension.wheels.reduce(
            (least, wheel) =>
              Math.min(least, (Math.max(0, wheel.load) * 2) / (vehicle.mass * 9.81)),
            1,
          )
        : 1
    this.steeringControl.update(
      dt,
      input.steer,
      input.steeringSource,
      this.speed,
      settings.vehicle,
      sliding
        ? Math.max(gripSteering, driftLimits.reach)
        : balance < 1
          ? Math.atan(Math.tan(gripSteering) * balance)
          : gripSteering,
      settings.steeringAssist,
    )
    const selfAligning =
      sliding && input.steeringSource !== 'analog' && input.steeringSource !== 'automatic'
    const roadYaw = this.offroad || this.speed < 0 ? null : this.world.road(this.s).yaw
    if (input.steeringSource === 'automatic') this.flow.reset()
    else
      this.flow.update(
        this,
        handbrake ? 1 : brake,
        roadYaw ?? Number.NaN,
        cornerPull(corneringGrip),
        dt,
      )
    const held = this.hold.trim(
      this,
      this.steeringControl.angle,
      handsOff(input.steer, input.steeringSource) &&
        !handbrake &&
        !sliding &&
        this.suspension.wheels.some((wheel) => wheel.front && wheel.contact) &&
        !this.suspension.wheels.some((wheel) => wheel.skidding || wheel.spinning),
      vehicle.wheelbase,
      gripSteering,
      roadYaw,
    )
    this.trim = selfAligning ? alignment : held
    this.suspension.updateSteering(this.steering)
    const acceleration = solveTires(
      dt,
      this,
      this.suspension.wheels,
      settings,
      brake > 0 || targetForce * this.driveForce < 0
        ? 0
        : this.driveForce * (manual || neutral ? 1 : stick.torque),
      this.brakeForce,
      handbrake,
      vehicle,
      this.world.film.gripFactor(settings.weather),
      this.antilockPhase,
      this.drift.rearGrip(input.throttle),
      launch === 'launching'
        ? launchControl.hold
        : tractionAllowed(settings.driveMode, settings.tractionControl)
          ? tuning.tractionHold
          : null,
    )
    warmTyres(
      this.suspension.wheels,
      (vehicle.mass * 9.81) / this.suspension.wheels.length,
      Math.hypot(this.speed, this.lateralSpeed),
      ambientTemperature(settings),
      settings.weather === 'rain' || settings.weather === 'storm',
      dt,
    )
    this.antilockLinger = acceleration.antilock
      ? antilock.linger
      : Math.max(0, this.antilockLinger - dt)
    this.antilockPhase =
      this.brakeForce > 0 && this.antilockLinger > 0
        ? ((this.antilockPhase ?? antilock.entry) + dt * antilock.pulse) % 1
        : undefined
    const skidding = this.suspension.wheels.some((wheel) => wheel.skidding)
    const grounded = this.suspension.wheels.filter((wheel) => wheel.contact)
    const traction = grounded.length
      ? (grounded.reduce((sum, wheel) => sum + this.drivingGrip(wheel.onRoad, wheel.sand), 0) /
          this.suspension.wheels.length) *
        9.81
      : 0
    if (sliding)
      this.stability = this.drift.balance(
        this,
        input.steer,
        input.throttle,
        handbrake,
        dt,
        input.steeringSource === 'analog' && !tuning.stability,
      )
    else if (!handbrake && !skidding && tuning.stability) {
      this.stability = stabilize(this, traction, vehicle.wheelbase, dt, {
        braking: brake > 0,
        assist:
          settings.vehicle === 'motorcycle' || input.steeringSource === 'automatic'
            ? 'strong'
            : settings.steeringAssist,
        sport:
          tuning.stability === 'sport' || this.suspension.wheels.some((wheel) => wheel.spinning),
      })
    } else this.stability = 0
    if (settings.vehicle === 'motorcycle' && !sliding && !handbrake && !skidding)
      balanceRider(this, traction, vehicle.wheelbase, dt)
    this.feather = this.suspension.wheels.some((wheel) => wheel.spinning)
      ? Math.max(feathering.floor, this.feather - feathering.ease * dt)
      : Math.min(1, this.feather + feathering.recover * dt)
    this.antilockLamp = acceleration.antilock ? aidLamps.hold : Math.max(0, this.antilockLamp - dt)
    this.tractionLamp = acceleration.traction ? aidLamps.hold : Math.max(0, this.tractionLamp - dt)
    this.stabilityLamp =
      !sliding && this.stability > aidLamps.stability * dt
        ? aidLamps.hold
        : Math.max(0, this.stabilityLamp - dt)
    const outline = bodyFootprint(settings)
    const wind = this.crosswind.update(
      this.world,
      this.x,
      this.s,
      this.yaw,
      this.speed,
      this.shelter,
      { length: outline.front + outline.rear, mass: vehicle.mass },
      settings.vehicle,
      dt,
    )
    const sideslip = grounded.length ? wind.drift : 0
    this.before.x = this.x
    this.before.s = this.s
    this.before.yaw = this.yaw
    this.x +=
      (-Math.sin(this.yaw) * this.speed + Math.cos(this.yaw) * (this.lateralSpeed + sideslip)) * dt
    this.s +=
      (Math.cos(this.yaw) * this.speed + Math.sin(this.yaw) * (this.lateralSpeed + sideslip)) * dt
    this.distance += Math.hypot(this.speed, this.lateralSpeed) * dt
    const swerve = this.deflection * (1 - Math.exp(-dt / wallGlance.settle))
    this.deflection -= swerve
    this.yaw += swerve
    const turn = this.yawRate * dt
    const forwardSpeed = this.speed * Math.cos(turn) - this.lateralSpeed * Math.sin(turn)
    this.lateralSpeed = this.lateralSpeed * Math.cos(turn) + this.speed * Math.sin(turn)
    this.speed = forwardSpeed
    this.yaw += turn
    if (this.fault.drag > 0) {
      const lost = Math.min(Math.abs(this.speed), this.fault.drag * dt)
      this.speed -= Math.sign(this.speed) * lost
    }
    this.impact = damp(this.impact, 0, 5, dt)
    if (manual && stick.lug > 0 && input.throttle > 0.1)
      this.impact = Math.max(this.impact, stick.lug * shudder)
    const footprint = bodyFootprint(settings)
    const obstacles = railObstacles(this.world, this, footprint)
    const mounds = this.suspension.mounds
    const wheelRadius = this.suspension.metrics.wheelRadius
    const within = Math.max(footprint.front, footprint.rear) + footprint.halfWidth + 1
    mounds.length = 0
    const posts = this.posts
    posts.length = 0
    let pressing = false
    this.pressed *= Math.exp(-dt / fencePush.memory)
    const damage = this.world.fences
    for (const trunk of wingsNear(this.world, this.s)) {
      const obstacle = trunkObstacle(this, footprint, trunk)
      if (obstacle || trunk.top > this.y) posts.push(trunk)
      if (obstacle) obstacles.push(obstacle)
    }
    for (const trunk of (this.close ?? this.trunks)(this.s, this.x)) {
      if (trunk.wing) continue
      if (rideable(trunk, wheelRadius)) {
        if (Math.hypot(trunk.x - this.x, trunk.s - this.s) < within + trunk.radius)
          mounds.push(trunk)
        continue
      }
      if (trunk.sign && damage.signDown(trunk)) continue
      if (trunk.under !== undefined && trunk.under > this.y + branchReach) continue
      if (this.beneath && onDeck(this.world, trunk)) continue
      const obstacle = trunkObstacle(this, footprint, trunk)
      if (!trunk.sign && (obstacle || trunk.top > this.y)) posts.push(trunk)
      if (trunk.sign) {
        const fell: Felled = (_touch, vx, vs) => damage.fellSign(trunk, vx, vs)
        const struck = obstacle ?? signObstacle(this, footprint, trunk, this.suspension.roof)
        if (struck && this.breakThrough(struck, vehicle.mass, signStrength, fell)) continue
        if (!obstacle) continue
        pressing = true
        if (this.pushOver(obstacle, vehicle.mass, dt, signStrength, fell)) continue
      }
      if (obstacle) obstacles.push(obstacle)
    }
    const spans = this.spans
    spans.length = 0
    this.fences(this.s, spans)
    for (const span of spans) {
      if (damage.broken(span.key)) continue
      const obstacle = fenceObstacle(this, footprint, span)
      const strength = spanStrength(span)
      const fell: Felled = (touch, vx, vs, into) =>
        damage.breakSpan(span, touch.x, touch.s, vx, vs, into)
      if (!obstacle || this.breakThrough(obstacle, vehicle.mass, strength, fell)) continue
      pressing = true
      if (!this.pushOver(obstacle, vehicle.mass, dt, strength, fell)) obstacles.push(obstacle)
    }
    this.released = pressing ? 0 : this.released + dt
    obstacles.push(...archObstacles(this.world, this, footprint))
    if (this.beneath) obstacles.push(...underBridgeObstacles(this.world, this, footprint))
    const level = this.suspension.footing(this)
    const boundary = boundaryObstacle(this.world, this, footprint, level)
    if (boundary) obstacles.push(boundary)
    const closed = wallObstacle(this.wall, this, footprint)
    if (closed) obstacles.push(closed)
    const way = this.wayOut(obstacles, footprint, dt)
    this.leaving = way
    if (obstacles.length) {
      if (way) {
        const step = Math.min(way.length, slideOff)
        way.length -= step
        const ground = this.world.footing(this.x, this.s, level).height
        this.x += way.x * step
        this.s += way.s * step
        this.suspension.lift(this, this.world.footing(this.x, this.s, level).height - ground)
        separate(
          this,
          obstacles.filter((held) => !held.around),
        )
      } else separate(this, obstacles)
      const deepest = obstacles.reduce((a, b) => (b.penetration > a.penetration ? b : a))
      const share = impactShare(this, deepest.normalX, deepest.normalS)
      const springy = deepest.material === 'wire'
      const sway = this.lateralSpeed
      const approach = resolveBarrierImpulse(
        this,
        obstacles.flatMap((obstacle) => obstacle.contacts),
        vehicle,
        undefined,
        springy ? fenceSpring.restitution : undefined,
        springy ? fenceSpring.bounceLimit : undefined,
      )
      if (approach > collisionSound.minimumApproach && !springy) {
        this.speed *= share
        this.lateralSpeed *= share
      }
      const chassis = this.suspension.metrics
      if (chassis.trackWidth && this.suspension.standing(this)) {
        const reach = deepest.top === undefined ? undefined : deepest.top - this.y
        const lever = Math.max(
          0,
          chassis.centerOfMassHeight - tripHeight(reach, this.suspension.roof),
        )
        this.rollRate +=
          (chassis.mass * (this.lateralSpeed - sway) * lever) / this.suspension.rollInertia()
      }
      this.impact = Math.max(this.impact, clamp(approach / 8, 0, 1))
      if (deepest.glances) {
        const aim = glance(
          { yaw: this.yaw + this.deflection, speed: this.speed },
          deepest.normalX,
          deepest.normalS,
        )
        this.deflection = aim - this.yaw
      }
      this.hold.reset()
      this.scrape = Math.abs(this.speed)
      this.scrapeMaterial = deepest.material
      const touch = deepest.contacts[0]
      const cos = Math.cos(this.yaw),
        sin = Math.sin(this.yaw)
      this.scrapeX = touch ? this.x + touch.localX * cos - touch.localS * sin : this.x
      this.scrapeS = touch ? this.s + touch.localX * sin + touch.localS * cos : this.s
      this.scrapeNormalX = deepest.normalX
      this.scrapeNormalS = deepest.normalS
      if (approach > collisionSound.minimumApproach) {
        this.hits++
        this.hitStrength = clamp(approach / collisionSound.fullApproach, 0, 1)
        this.hitMaterial = deepest.material
        this.hitMass = deepest.mass ?? 0
        this.hitBroke = false
        const lead = leadingContact(deepest.contacts, this.yaw, deepest.normalX, deepest.normalS)
        this.strike(
          this.x + lead.localX * cos - lead.localS * sin,
          this.s + lead.localX * sin + lead.localS * cos,
          deepest.normalX,
          deepest.normalS,
          approach,
        )
      }
    } else {
      this.scrape = 0
    }
    const underfoot = this.world.footing(this.x, this.s, level)
    const depth = terrainBounds.waterLevel - underfoot.height
    this.wading = depth > 0 && !underfoot.onRoad ? depth : 0
    if (this.wading > 0) {
      const slowdown = wadingDrag(depth, this.speed) * dt
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), slowdown)
      this.lateralSpeed -=
        Math.sign(this.lateralSpeed) * Math.min(Math.abs(this.lateralSpeed), slowdown)
    }
    this.suspension.update(
      dt,
      this,
      acceleration.forward,
      acceleration.sway - (grounded.length ? wind.push : 0),
      handbrake,
    )
    this.forwardLoad = acceleration.forward + this.driveline.surge
    this.sideLoad = acceleration.sway
    const grazed = this.suspension.grazed
    if (grazed) {
      const side =
        grazed.point.y > this.suspension.roof * tumble.belt ? 0 : Math.sign(grazed.point.x)
      this.scrape = Math.hypot(this.speed, this.lateralSpeed)
      this.scrapeMaterial = grazed.onRoad ? 'masonry' : 'rock'
      this.scrapeX = grazed.x
      this.scrapeS = grazed.s
      this.scrapeNormalX = side * Math.cos(this.yaw)
      this.scrapeNormalS = side * Math.sin(this.yaw)
    }
    const landed = this.suspension.struck
    if (landed) {
      const { point } = landed
      const roofed = point.y > this.suspension.roof * tumble.belt
      const side = roofed ? 0 : Math.sign(point.x)
      this.hits++
      this.hitStrength = clamp(landed.speed / collisionSound.fullApproach, 0, 1)
      this.hitMaterial = landed.onRoad ? 'masonry' : 'rock'
      this.hitMass = 0
      this.hitBroke = false
      this.impact = Math.max(this.impact, this.hitStrength)
      this.strike(
        landed.x,
        landed.s,
        side * Math.cos(this.yaw),
        side * Math.sin(this.yaw),
        Math.hypot(landed.speed, Math.hypot(this.speed, this.lateralSpeed) * tumble.friction),
        false,
        point.y,
      )
    }
    const climber = this.suspension.wheels.reduce<WheelState | null>(
      (highest, wheel) => (wheel.contact && wheel.lift > (highest?.lift ?? 0) ? wheel : highest),
      null,
    )
    const mounted = climber?.lift ?? 0
    let climb = 0
    for (const [index, wheel] of this.suspension.wheels.entries()) {
      const lift = wheel.contact ? wheel.lift : 0
      climb += Math.max(0, lift - (this.lifts[index] ?? lift))
      this.lifts[index] = lift
    }
    if (climb > 0) {
      const share = climb / this.suspension.wheels.length
      const pace = Math.abs(this.speed)
      const loss = (rocks.loss * 9.81 * share * clamp(pace / rocks.brisk, 0, 1)) / Math.max(pace, 1)
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), loss)
    }
    if (mounted === 0) this.mountFelt = false
    if (climber) {
      const jolt =
        clamp(mounted / wheelRadius, 0, 1) * clamp(Math.abs(this.speed) / rocks.brisk, 0, 1)
      if (jolt > rocks.felt) {
        if (!this.mountFelt) {
          this.mountFelt = true
          this.hits++
          this.hitStrength = jolt
          this.hitMaterial = 'rock'
          this.hitMass = 0
          this.hitBroke = false
          this.strike(climber.x, climber.s, 0, 0, Math.abs(this.speed) * jolt, true)
        }
        this.scrape = Math.min(Math.abs(this.speed), rocks.grind)
        this.scrapeMaterial = 'rock'
        this.scrapeX = climber.x
        this.scrapeS = climber.s
        this.scrapeNormalX = this.scrapeNormalS = 0
      }
      this.impact = Math.max(this.impact, jolt * rocks.shake)
      this.verticalSpeed = Math.min(this.verticalSpeed, rocks.toss)
      this.pitchRate = clamp(this.pitchRate, -rocks.buck, rocks.buck)
      this.rollRate = clamp(this.rollRate, -rocks.buck, rocks.buck)
    }
    let floor = 0
    let grounding: Trunk | null = null
    for (const trunk of mounds) {
      const excess = underbodyExcess(
        this,
        footprint,
        trunk,
        this.suspension.metrics.trackWidth,
        floorClearance[settings.vehicle],
      )
      if (excess > floor) {
        floor = excess
        grounding = trunk
      }
    }
    if (grounding && floor > underbody.felt) {
      const pace = Math.abs(this.speed)
      const share = clamp(floor / underbody.full, 0, 1) * clamp(pace / rocks.brisk, 0, 1)
      if (!this.floorFelt) {
        this.floorFelt = true
        this.hits++
        this.hitStrength = share
        this.hitMaterial = 'rock'
        this.hitMass = 0
        this.hitBroke = false
        this.strike(grounding.x, grounding.s, 0, 0, pace * share, true)
        this.speed -= Math.sign(this.speed) * Math.min(pace, underbody.loss * share)
      }
      this.scrape = Math.min(pace, rocks.grind)
      this.scrapeMaterial = 'rock'
      this.scrapeX = grounding.x
      this.scrapeS = grounding.s
      this.scrapeNormalX = this.scrapeNormalS = 0
      this.impact = Math.max(this.impact, share * underbody.shake)
    } else this.floorFelt = false
    this.mounted = mounted
    this.offroad = this.suspension.wheels.some((wheel) => wheel.contact && !wheel.onRoad)
    this.sand = this.suspension.wheels.some((wheel) => wheel.contact && wheel.sand)
    this.slip =
      this.suspension.wheels.reduce((sum, wheel) => sum + wheel.slip, 0) /
      this.suspension.wheels.length
    this.gearbox.eagerness = tuning.eagerness
    if (launch === 'armed') this.gearbox.holdLaunch(input.throttle, launchControl.revs, dt)
    else
      this.gearbox.update(
        this.drift.active ? Math.hypot(this.speed, this.lateralSpeed) : this.speed,
        !neutral && (this.speed < -0.1 || backing) ? input.brake : input.throttle,
        dt,
        manual,
        neutral,
        input.brake > stickShift.stall.clutch,
      )
    this.world.film.shelter(this.shelter, dt)
  }
  private wayOut(obstacles: readonly Obstacle[], footprint: Footprint, dt: number) {
    const least = this.leaving ? 0 : slideOff
    const inside = obstacles.some((held) => held.around && held.penetration >= least)
    const falling = this.leaving ? 0 : Math.hypot(this.verticalSpeed, this.rollRate, this.pitchRate)
    const slow = Math.hypot(this.speed, this.lateralSpeed, falling) < freeing.slower
    this.held = inside && slow ? this.held + dt : 0
    if (this.held < freeing.after) return null
    for (const span of this.spans)
      if (!this.world.fences.broken(span.key)) fenceSamples(span, this.posts)
    const way = wayOut(this, footprint, obstacles, this.posts, this.leaving)
    return way?.length ? way : null
  }
  private pushOver(obstacle: Obstacle, mass: number, dt: number, strength: Strength, fell: Felled) {
    const sin = Math.sin(this.yaw)
    const cos = Math.cos(this.yaw)
    const facing = -sin * obstacle.normalX + cos * obstacle.normalS
    const into =
      (-sin * this.speed + cos * this.lateralSpeed) * obstacle.normalX +
      (cos * this.speed + sin * this.lateralSpeed) * obstacle.normalS
    this.pressed +=
      Math.max(0, this.driveForce * mass * facing) *
        fencePush.hold *
        (dt + (this.released < fencePush.gap ? this.released : 0)) +
      Math.max(0, into - fencePush.creep) * mass * fencePush.impact
    if (this.pressed < strength.push) return false
    this.pressed = 0
    const touch = fenceContact(this, obstacle)
    fell(touch, obstacle.normalX, obstacle.normalS, 1)
    this.hits++
    this.hitStrength = fencePush.strength
    this.hitMaterial = obstacle.material
    this.hitMass = 0
    this.hitBroke = true
    this.impact = Math.max(this.impact, fencePush.strength)
    this.scrapeX = touch.x
    this.scrapeS = touch.s
    this.scrapeNormalX = obstacle.normalX
    this.scrapeNormalS = obstacle.normalS
    this.strike(touch.x, touch.s, obstacle.normalX, obstacle.normalS, 0)
    return true
  }
  private breakThrough(obstacle: Obstacle, mass: number, strength: Strength, fell: Felled) {
    const cos = Math.cos(this.yaw)
    const sin = Math.sin(this.yaw)
    const velocityX = -sin * this.speed + cos * this.lateralSpeed
    const velocityS = cos * this.speed + sin * this.lateralSpeed
    const into = velocityX * obstacle.normalX + velocityS * obstacle.normalS
    if (into <= 0) return false
    const left = speedAfter(into, mass, strength)
    if (left === null) return false
    const loss = into - left
    const keep = left / into
    const alongX = velocityX - into * obstacle.normalX
    const alongS = velocityS - into * obstacle.normalS
    const nextX = alongX * Math.max(keep, fenceDrag) + obstacle.normalX * left
    const nextS = alongS * Math.max(keep, fenceDrag) + obstacle.normalS * left
    this.speed = -sin * nextX + cos * nextS
    this.lateralSpeed = cos * nextX + sin * nextS
    if (keep < 0.5 && this.verticalSpeed > 0) this.verticalSpeed *= keep
    const touch = fenceContact(this, obstacle)
    fell(touch, velocityX, velocityS, into)
    this.hits++
    this.hitStrength = clamp(into / collisionSound.fullApproach, 0, 1)
    this.hitMaterial = obstacle.material
    this.hitMass = 0
    this.hitBroke = true
    this.impact = Math.max(this.impact, clamp(loss / 5 + 0.2, 0, 1))
    this.scrapeX = touch.x
    this.scrapeS = touch.s
    this.scrapeNormalX = obstacle.normalX
    this.scrapeNormalS = obstacle.normalS
    this.strike(touch.x, touch.s, obstacle.normalX, obstacle.normalS, into)
    this.hold.reset()
    return true
  }
  strike(
    x: number,
    s: number,
    normalX: number,
    normalS: number,
    speed: number,
    under = false,
    over = 0,
  ) {
    this.hitOver = over
    this.hitX = x
    this.hitS = s
    this.hitNormalX = normalX
    this.hitNormalS = normalS
    this.hitSpeed = speed
    this.hitUnder = under
  }
  chillTyres(settings: Settings) {
    const ambient = ambientTemperature(settings)
    for (const wheel of this.suspension.wheels) wheel.heat = ambient
  }
  revs() {
    return clamp(this.gearbox.rpm / this.gearbox.profile.redline, 0, 1)
  }
  telemetry(): Telemetry {
    return {
      speed: Math.hypot(this.speed, this.lateralSpeed),
      boost: this.boosting,
      nitro: this.nitro.level,
      distance: this.distance,
      altitude: this.y,
      steering: this.steering,
      slip: this.slip,
      offroad: this.offroad,
      impact: this.impact,
      gear: this.gearbox.label(this.speed),
      revs: this.revs(),
      limited: this.gearbox.limited,
      stalled: this.gearbox.stalled,
      antilock: this.antilockLamp > 0,
      traction: this.tractionLamp > 0,
      stability: this.stabilityLamp > 0,
      launch: this.launch.phase,
    }
  }
}
