import { aero, downforce } from './aero'
import { bikeGeometry } from './bike-geometry'
import { bodyFor, bodyMetrics, bodyTire, type CarBody } from './car-bodies'
import { moundAt, type Trunk } from './collision'
import { shelterAt, underRoof } from './crossings'
import { bikeTune, fitEngine } from './engines'
import { RoadFrame, roadCoordinates } from './road'
import { puddleBreakAt, puddleDepth } from './road-condition'
import { type HullPoint, hullOf, rollLever, roofOf, type Strike, tumble, upright } from './rollover'
import { supercarChassis } from './supercars'
import { type TireDimensions, tireDimensions } from './tire-dimensions'
import { tyreHeat } from './tyre-heat'
import { type VehicleMetrics, vehicleMetrics } from './vehicles'
import { clamp, SurfaceSample, type Vehicle, type World } from './world'

const tireSupportAngles = [-0.7, -0.4, -0.18, 0, 0.18, 0.4, 0.7]
const tireSupportWidths = [-0.95, 0, 0.95]
const tireSupportIterations = 3
const airborneLeveling = 4.5
const tireSupportRefinements = 3
const supportBase = new Float64Array(tireSupportAngles.length * tireSupportWidths.length * 3)
const supportEstimate = new Float64Array(tireSupportAngles.length * tireSupportWidths.length)

class RaisedSample extends SurfaceSample {
  lift = 0
}

const contactFrame = new RoadFrame()

export interface ChassisPose {
  x: number
  s: number
  y: number
  yaw: number
  pitch: number
  roll: number
  verticalSpeed: number
  pitchRate: number
  rollRate: number
  speed: number
  lateralSpeed: number
  yawRate: number
  steering: number
}

export interface WheelState {
  localX: number
  localS: number
  front: boolean
  x: number
  s: number
  ground: number
  groundSpeed: number
  climb: number
  lift: number
  slopeX: number
  slopeS: number
  onRoad: boolean
  sand: boolean
  verge?: boolean
  puddle: number
  shelter: number
  contact: boolean
  compression: number
  offset: number
  load: number
  steering: number
  rotation: number
  rollingSpeed: number
  lateralSpeed: number
  slip: number
  longitudinalImpulse: number
  lateralImpulse: number
  locked: boolean
  skidding: boolean
  spinning: boolean
  spin: number
  heat: number
  grip?: number
}

export class Suspension {
  wheels: WheelState[] = []
  mounds: Trunk[] = []
  hull: HullPoint[] = []
  roof = 0
  struck: Strike | null = null
  grazed: Strike | null = null
  private touching: boolean[] = []
  vehicle: Vehicle
  body: CarBody | null = null
  metrics: VehicleMetrics
  tire: TireDimensions
  private bike: ReturnType<typeof bikeGeometry> | null = null
  private treads: readonly [number, number] = [0, 0]
  tread(front: boolean) {
    return this.dimensions(front)?.width ?? this.treads[front ? 0 : 1]
  }
  dimensions(front: boolean) {
    if (this.bike) return front ? this.bike.front : this.bike.rear
    return this.body?.tyres[front ? 0 : 1]
  }
  constructor(
    public world: World,
    vehicle = world.settings.vehicle,
    body: CarBody | null = bodyFor(world.settings),
  ) {
    this.vehicle = vehicle
    this.metrics = vehicleMetrics[vehicle]
    this.tire = tireDimensions[vehicle]
    this.configure(vehicle, body && body.chassis === vehicle ? body : null)
  }
  configure(vehicle: Vehicle, body: CarBody | null = null) {
    this.vehicle = vehicle
    this.body = body
    this.bike = vehicle === 'motorcycle' ? bikeGeometry(this.world.settings.bike) : null
    this.metrics =
      vehicle === 'motorcycle' || (vehicle === 'supercar' && !body)
        ? fitEngine(
            vehicle,
            'stock',
            null,
            this.world.settings.supercarModel,
            this.world.settings.bike,
          ).metrics
        : bodyMetrics(vehicleMetrics[vehicle], body)
    this.tire = bodyTire(vehicle, body)
    this.treads =
      vehicle === 'supercar'
        ? supercarChassis[this.world.settings.supercarModel].treads
        : [this.tire.width, this.tire.width]
    const metrics = this.metrics
    this.hull = metrics.trackWidth ? hullOf(vehicle, body) : []
    this.roof = roofOf(vehicle, body)
    this.touching = this.hull.map(() => false)
    this.wheels = []
    for (const localS of [-metrics.wheelbase * 0.5, metrics.wheelbase * 0.5])
      for (const side of metrics.trackWidth ? [-1, 1] : [0])
        this.wheels.push({
          localX: side * (body?.track[localS > 0 ? 0 : 1] ?? metrics.trackWidth) * 0.5,
          localS,
          front: localS > 0,
          x: 0,
          s: 0,
          ground: 0,
          groundSpeed: 0,
          climb: 0,
          lift: 0,
          slopeX: 0,
          slopeS: 0,
          onRoad: true,
          sand: false,
          puddle: 0,
          shelter: 0,
          contact: true,
          compression: 0.5,
          offset: 0,
          load: (metrics.mass * 9.81) / (metrics.trackWidth ? 4 : 2),
          steering: 0,
          rotation: 0,
          rollingSpeed: 0,
          lateralSpeed: 0,
          slip: 0,
          longitudinalImpulse: 0,
          lateralImpulse: 0,
          locked: false,
          skidding: false,
          spinning: false,
          spin: 0,
          heat: tyreHeat.warm,
        })
  }
  private paved = new RaisedSample()
  private touched = new RaisedSample()
  private landed = new RaisedSample()
  surface(x: number, s: number, y: number, raised = new RaisedSample()) {
    const ground = this.world.surface(x, s, y, raised)
    if (ground !== raised) {
      raised.height = ground.height
      raised.slopeX = ground.slopeX
      raised.slopeS = ground.slopeS
      raised.onRoad = ground.onRoad
      raised.sand = ground.sand
      raised.verge = ground.verge === true
    }
    raised.lift = 0
    for (const trunk of this.mounds) {
      const mound = moundAt(trunk, x, s)
      if (!mound) continue
      raised.height += mound.lift
      raised.slopeX += mound.slopeX
      raised.slopeS += mound.slopeS
      raised.lift += mound.lift
    }
    return raised
  }
  sample(pose: ChassisPose, dt = 0) {
    const metrics = this.metrics
    const tire = this.tire
    const sy = Math.sin(pose.yaw),
      cy = Math.cos(pose.yaw),
      sp = Math.sin(pose.pitch),
      cp = Math.cos(pose.pitch),
      sr = Math.sin(pose.roll),
      cr = Math.cos(pose.roll)
    const rightX = cy * cr + sy * sp * sr,
      rightY = cp * sr,
      rightZ = -sy * cr + cy * sp * sr
    const upX = -cy * sr + sy * sp * cr,
      upY = cp * cr,
      upZ = sy * sr + cy * sp * cr
    const backX = sy * cp,
      backY = -sp,
      backZ = cy * cp
    for (const wheel of this.wheels) {
      const fitted = this.dimensions(wheel.front)
      const wheelRadius = fitted?.radius ?? metrics.wheelRadius
      const tube =
        this.bike && fitted
          ? fitted.width * 0.44
          : this.body
            ? (wheelRadius - this.body.tyres[wheel.front ? 0 : 1].rim) / 2
            : tire.tube
      const hub = wheelRadius - tube
      const halfWidth = (fitted?.width ?? tire.width) / 2
      const side = Math.sign(wheel.localX)
      const steerSin = Math.sin(wheel.steering),
        steerCos = Math.cos(wheel.steering)
      const start = clamp(wheel.ground - this.mountHeight(pose, wheel), -0.5, 0.5)
      const centerX = wheel.x + start * upX,
        centerS = wheel.s - start * upZ
      const edgeX = (halfWidth + tire.inset) * steerCos * rightX,
        edgeS = (halfWidth + tire.inset) * steerCos * rightZ
      const pavement =
        this.world.surface(centerX + edgeX, centerS - edgeS, pose.y, this.paved).onRoad &&
        this.world.surface(centerX - edgeX, centerS + edgeS, pose.y, this.paved).onRoad
          ? this.world.surface(centerX, centerS, pose.y, this.paved)
          : null
      let sample = 0
      for (const across of tireSupportWidths) {
        const axle = across * halfWidth - side * tire.inset
        const radius = hub + tube * Math.sqrt(1 - across * across)
        for (const angle of tireSupportAngles) {
          const forward = radius * Math.sin(angle)
          const localX = wheel.localX + axle * steerCos - forward * steerSin
          const localY = wheelRadius - radius * Math.cos(angle)
          const localZ = -wheel.localS - axle * steerSin - forward * steerCos
          const baseX = pose.x + localX * rightX + localY * upX + localZ * backX
          const baseY = pose.y + localX * rightY + localY * upY + localZ * backY
          const baseS = pose.s - (localX * rightZ + localY * upZ + localZ * backZ)
          const pointX = baseX + start * upX,
            pointS = baseS - start * upZ
          const surface = pavement ?? this.surface(pointX, pointS, pose.y, this.touched)
          const height = pavement
            ? pavement.height +
              pavement.slopeX * (pointX - centerX) +
              pavement.slopeS * (pointS - centerS)
            : surface.height
          const rate = Math.max(0.2, upY - surface.slopeX * upX + surface.slopeS * upZ)
          supportBase[sample * 3] = baseX
          supportBase[sample * 3 + 1] = baseY
          supportBase[sample * 3 + 2] = baseS
          supportEstimate[sample] = start - (baseY + start * upY - height) / rate
          sample++
        }
      }
      let offset = -Infinity
      let governing: RaisedSample | null = null
      let contactX = 0,
        contactS = 0
      for (let candidate = 0; candidate < (pavement ? 1 : tireSupportRefinements); candidate++) {
        let best = -1
        for (let index = 0; index < sample; index++)
          if (best < 0 || (supportEstimate[index] ?? 0) > (supportEstimate[best] ?? 0)) best = index
        const baseX = supportBase[best * 3] ?? 0,
          baseY = supportBase[best * 3 + 1] ?? 0,
          baseS = supportBase[best * 3 + 2] ?? 0
        let travel = supportEstimate[best] ?? 0
        supportEstimate[best] = -Infinity
        const trial = this.touched
        const surface = this.surface(baseX + travel * upX, baseS - travel * upZ, pose.y, trial)
        for (let iteration = 0; iteration < tireSupportIterations; iteration++) {
          const rate = Math.max(0.2, upY - surface.slopeX * upX + surface.slopeS * upZ)
          const next = travel - (baseY + travel * upY - surface.height) / rate
          if (Math.abs(next - travel) < 0.00001) break
          travel = next
          this.surface(baseX + travel * upX, baseS - travel * upZ, pose.y, trial)
        }
        if (travel > offset) {
          offset = travel
          governing = surface
          this.touched = this.landed
          this.landed = surface
          contactX = baseX + travel * upX
          contactS = baseS - travel * upZ
        }
      }
      if (!governing) continue
      const ground = this.mountHeight(pose, wheel) + offset
      wheel.groundSpeed = dt ? (ground - wheel.ground) / dt : 0
      wheel.ground = ground
      wheel.x = contactX
      wheel.s = contactS
      wheel.onRoad = governing.onRoad
      wheel.sand = governing.sand
      wheel.verge = governing.verge
      const { weather } = this.world.settings
      const covered = governing.onRoad && underRoof(this.world, contactS)
      const soaked = governing.onRoad && this.world.film.level < 1
      const across =
        covered || soaked
          ? roadCoordinates(this.world, contactX, contactS, undefined, contactFrame).distance
          : 0
      wheel.shelter = covered ? shelterAt(this.world, contactS, across) : 0
      wheel.puddle = soaked
        ? puddleDepth(
            weather,
            this.world.bed,
            contactS,
            across,
            this.world.film.level,
            puddleBreakAt(this.world.settings.seed, contactX, contactS),
            wheel.shelter,
          )
        : 0
      wheel.slopeX = governing.slopeX
      wheel.slopeS = governing.slopeS
      wheel.lift = governing.lift
    }
  }
  reset(pose: ChassisPose) {
    const metrics = this.metrics
    const front = this.wheels.filter((wheel) => wheel.front),
      rear = this.wheels.filter((wheel) => !wheel.front)
    const mean = (wheels: WheelState[]) =>
      wheels.reduce((sum, wheel) => sum + wheel.ground, 0) / wheels.length
    pose.roll = pose.pitch = 0
    for (let iteration = 0; iteration < 4; iteration++) {
      this.sample(pose)
      pose.y = mean(this.wheels)
      pose.pitch = Math.atan2(mean(front) - mean(rear), metrics.wheelbase)
      pose.roll = metrics.trackWidth
        ? Math.atan2(
            mean(this.wheels.filter((wheel) => wheel.localX > 0)) -
              mean(this.wheels.filter((wheel) => wheel.localX < 0)),
            metrics.trackWidth,
          )
        : 0
    }
    for (let iteration = 0; iteration < 4; iteration++) {
      this.sample(pose)
      let penetration = 0
      for (const wheel of this.wheels)
        penetration = Math.max(penetration, -metrics.suspensionTravel - this.gap(pose, wheel))
      if (penetration < 0.0005) break
      pose.y += penetration
    }
    pose.verticalSpeed = pose.pitchRate = pose.rollRate = 0
    for (const wheel of this.wheels) {
      wheel.rotation = wheel.rollingSpeed = wheel.lateralSpeed = wheel.slip = wheel.spin = 0
      wheel.climb = wheel.lift = 0
      wheel.locked = wheel.skidding = wheel.spinning = false
      wheel.load = (metrics.mass * 9.81) / this.wheels.length
    }
    this.updateOffsets(pose)
  }
  mountHeight(pose: ChassisPose, wheel: WheelState) {
    return (
      pose.y +
      wheel.localS * Math.sin(pose.pitch) +
      wheel.localX * Math.sin(pose.roll) * Math.cos(pose.pitch)
    )
  }
  level(pose: ChassisPose, dt: number) {
    const metrics = this.metrics
    const heights = this.wheels.map((wheel) => this.world.surface(wheel.x, wheel.s, pose.y).height)
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
    const slope = (offsets: number[]) => {
      const center = mean(offsets)
      const height = mean(heights)
      const spread = offsets.reduce((sum, offset) => sum + (offset - center) ** 2, 0)
      return spread
        ? offsets.reduce(
            (sum, offset, index) => sum + (offset - center) * ((heights[index] ?? height) - height),
            0,
          ) / spread
        : 0
    }
    const pitch = Math.asin(clamp(slope(this.wheels.map((wheel) => wheel.localS)), -0.5, 0.5))
    const roll = metrics.trackWidth
      ? Math.asin(clamp(slope(this.wheels.map((wheel) => wheel.localX)), -0.35, 0.35))
      : 0
    const omega = airborneLeveling
    pose.pitchRate += (omega * omega * (pitch - pose.pitch) - 2 * omega * pose.pitchRate) * dt
    if (
      metrics.trackWidth &&
      Math.abs(pose.roll) < tumble.level &&
      Math.abs(pose.rollRate) < tumble.settle
    )
      pose.rollRate += (omega * omega * (roll - pose.roll) - 2 * omega * pose.rollRate) * dt
  }
  gap(pose: ChassisPose, wheel: WheelState) {
    return this.mountHeight(pose, wheel) - wheel.ground
  }
  updateOffsets(pose: ChassisPose) {
    const travel = this.metrics.suspensionTravel
    for (const wheel of this.wheels) {
      const gap = this.gap(pose, wheel)
      wheel.offset = clamp(-gap, -travel, travel)
      wheel.compression = clamp((travel - gap) / (2 * travel), 0, 1)
      wheel.contact = gap - wheel.climb < travel && this.standing(pose)
    }
  }
  standing(pose: ChassisPose) {
    return !this.metrics.trackWidth || upright(pose.roll, pose.pitch)
  }
  private centreOfMass(pose: ChassisPose) {
    const centre = this.metrics.centerOfMassHeight
    const sy = Math.sin(pose.yaw),
      cy = Math.cos(pose.yaw),
      sp = Math.sin(pose.pitch),
      cp = Math.cos(pose.pitch),
      sr = Math.sin(pose.roll),
      cr = Math.cos(pose.roll)
    return {
      x: pose.x + centre * (-cy * sr + sy * sp * cr),
      y: pose.y + centre * cp * cr,
      s: pose.s - centre * (sy * sr + cy * sp * cr),
    }
  }
  rollInertia() {
    const metrics = this.metrics
    return metrics.mass * ((metrics.trackWidth * 1.25) ** 2 / 12 + metrics.centerOfMassHeight ** 2)
  }
  private carry(pose: ChassisPose, dt: number) {
    const metrics = this.metrics
    const centre = metrics.centerOfMassHeight
    const stiffness = (metrics.mass * aero.gravity) / tumble.sink
    const damping = 2 * tumble.damping * Math.sqrt(stiffness * metrics.mass)
    const sy = Math.sin(pose.yaw),
      cy = Math.cos(pose.yaw),
      sp = Math.sin(pose.pitch),
      cp = Math.cos(pose.pitch),
      sr = Math.sin(pose.roll),
      cr = Math.cos(pose.roll)
    const rightX = cy * cr + sy * sp * sr,
      rightY = cp * sr,
      rightZ = -sy * cr + cy * sp * sr
    const upX = -cy * sr + sy * sp * cr,
      upY = cp * cr,
      upZ = sy * sr + cy * sp * cr
    const backX = sy * cp,
      backY = -sp,
      backZ = cy * cp
    const carried = { lift: 0, roll: 0, pitch: 0, friction: 0 }
    this.struck = null
    this.grazed = null
    for (const [index, point] of this.hull.entries()) {
      const back = -point.s
      const x = pose.x + point.x * rightX + point.y * upX + back * backX
      const y = pose.y + point.x * rightY + point.y * upY + back * backY
      const s = pose.s - (point.x * rightZ + point.y * upZ + back * backZ)
      const ground = this.world.surface(x, s, pose.y)
      const depth = ground.height - y
      const was = this.touching[index] ?? false
      this.touching[index] = depth > 0
      if (depth <= 0) continue
      const above = point.y - centre
      const sink =
        pose.verticalSpeed +
        pose.rollRate * (point.x * cp * cr - above * cp * sr) +
        pose.pitchRate * (-point.x * sp * sr - above * sp * cr - back * cp)
      if (!was && -sink > tumble.struck && -sink > (this.struck?.speed ?? 0))
        this.struck = {
          point,
          x: pose.x + point.x * cy + point.s * -sy,
          s: pose.s + point.x * sy + point.s * cy,
          speed: -sink,
          onRoad: ground.onRoad,
        }
      const push = Math.max(0, stiffness * depth - damping * sink)
      if (depth > (this.grazed?.speed ?? 0))
        this.grazed = {
          point,
          x: pose.x + point.x * cy + point.s * -sy,
          s: pose.s + point.x * sy + point.s * cy,
          speed: depth,
          onRoad: ground.onRoad,
        }
      const drop = point.x * sr + (point.y - centre) * cr
      const across = pose.lateralSpeed
      const slide = Math.hypot(pose.speed, across)
      const rub = slide > 1e-3 ? (tumble.friction * push * across) / slide : 0
      carried.lift += push
      carried.roll += push * rollLever(point.x, point.y, centre, pose.roll) + rub * drop
      carried.pitch += push * (point.s * cp - (point.y - centre) * sp)
      carried.friction += tumble.friction * push
    }
    const slide = Math.hypot(pose.speed, pose.lateralSpeed)
    if (carried.friction > 0 && slide > 1e-3) {
      const slowed = Math.min(slide, (carried.friction / metrics.mass) * dt)
      pose.speed -= (pose.speed / slide) * slowed
      pose.lateralSpeed -= (pose.lateralSpeed / slide) * slowed
    }
    if (carried.friction > 0)
      pose.yawRate -=
        Math.sign(pose.yawRate) *
        Math.min(Math.abs(pose.yawRate), (carried.friction / metrics.mass) * tumble.spin * dt)
    return carried
  }
  lift(pose: ChassisPose, height: number) {
    pose.y += height
    for (const wheel of this.wheels) wheel.ground += height
  }
  updateSteering(steering: number) {
    const metrics = this.metrics
    const radius = Math.abs(steering) < 1e-9 ? Infinity : metrics.wheelbase / Math.tan(steering)
    for (const wheel of this.wheels)
      wheel.steering = wheel.front ? Math.atan(metrics.wheelbase / (radius + wheel.localX)) : 0
  }
  update(
    dt: number,
    pose: ChassisPose,
    forwardAcceleration: number,
    lateralAcceleration: number,
    handbrake: boolean,
  ) {
    const metrics = this.metrics
    const quarterMass = metrics.mass / this.wheels.length
    const weight = aero.gravity + downforce(pose.speed)
    const spring = (quarterMass * weight) / metrics.suspensionTravel
    const damper = 2 * metrics.suspensionDamping * Math.sqrt(spring * quarterMass)
    this.sample(pose, dt)
    let verticalForce = -metrics.mass * weight
    let pitchTorque = metrics.mass * forwardAcceleration * metrics.centerOfMassHeight
    const standing = this.standing(pose)
    let rollTorque =
      metrics.trackWidth && standing
        ? metrics.mass * lateralAcceleration * metrics.centerOfMassHeight * Math.cos(pose.roll)
        : 0
    for (const wheel of this.wheels) {
      const compression = metrics.suspensionTravel - this.gap(pose, wheel)
      const mountSpeed =
        pose.verticalSpeed +
        wheel.localS * pose.pitchRate +
        wheel.localX * pose.rollRate -
        wheel.groundSpeed
      const bumpStop = Math.max(0, compression - 2 * metrics.suspensionTravel) * spring * 4
      wheel.load =
        compression > 0 && standing
          ? clamp(
              spring * compression - damper * mountSpeed + bumpStop,
              0,
              quarterMass * weight * 8,
            )
          : 0
      verticalForce += wheel.load
      pitchTorque += wheel.load * wheel.localS
      rollTorque += metrics.trackWidth
        ? wheel.load * rollLever(wheel.localX, 0, metrics.centerOfMassHeight, pose.roll)
        : 0
    }
    const tumbling = this.hull.length > 0 && !standing
    if (tumbling) {
      const carried = this.carry(pose, dt)
      verticalForce += carried.lift
      pitchTorque += carried.pitch
      rollTorque += carried.roll
    } else {
      this.touching.fill(false)
      this.struck = this.grazed = null
    }
    const riderInertia = this.bike ? bikeTune.rider * (0.48 ** 2 + 0.72 ** 2 / 12) : 0
    const pitchInertia = (metrics.mass * (metrics.wheelbase * 1.5) ** 2) / 12 + riderInertia
    const rollInertia = this.rollInertia()
    pose.verticalSpeed += (verticalForce / metrics.mass) * dt
    pose.pitchRate += (pitchTorque / pitchInertia) * dt
    pose.rollRate += metrics.trackWidth ? (rollTorque / rollInertia) * dt : 0
    if (!this.wheels.some((wheel) => wheel.load > 0) && !this.touching.some(Boolean))
      this.level(pose, dt)
    pose.y += pose.verticalSpeed * dt
    const pivot = tumbling ? this.centreOfMass(pose) : null
    pose.pitch = clamp(pose.pitch + pose.pitchRate * dt, -1.1, 1.1)
    pose.roll = metrics.trackWidth
      ? Math.atan2(
          Math.sin(pose.roll + pose.rollRate * dt),
          Math.cos(pose.roll + pose.rollRate * dt),
        )
      : clamp(pose.roll + pose.rollRate * dt, -0.8, 0.8)
    if (pivot) {
      const moved = this.centreOfMass(pose)
      pose.x -= moved.x - pivot.x
      pose.y -= moved.y - pivot.y
      pose.s -= moved.s - pivot.s
    }
    const eastward = -Math.sin(pose.yaw) * pose.speed + Math.cos(pose.yaw) * pose.lateralSpeed
    const onward = Math.cos(pose.yaw) * pose.speed + Math.sin(pose.yaw) * pose.lateralSpeed
    let penetration = 0
    let seated: WheelState | null = null
    for (const wheel of standing ? this.wheels : []) {
      const open = wheel.lift > 0 ? this.world.surface(wheel.x, wheel.s, pose.y) : wheel
      wheel.climb = (open.slopeX * eastward + open.slopeS * onward) * dt
      const depth = wheel.climb - metrics.suspensionTravel - this.gap(pose, wheel)
      if (depth <= penetration) continue
      penetration = depth
      seated = wheel
    }
    if (seated) {
      pose.y += penetration
      pose.verticalSpeed = Math.max(seated.climb / dt, pose.verticalSpeed)
    }
    this.updateOffsets(pose)
    this.updateSteering(pose.steering)
    for (const wheel of this.wheels) {
      const rightSpeed = pose.lateralSpeed - pose.yawRate * wheel.localS
      const forwardSpeed = pose.speed + pose.yawRate * wheel.localX
      if (wheel.contact) {
        wheel.rollingSpeed =
          forwardSpeed * Math.cos(wheel.steering) - rightSpeed * Math.sin(wheel.steering)
        wheel.lateralSpeed =
          rightSpeed * Math.cos(wheel.steering) + forwardSpeed * Math.sin(wheel.steering)
      }
      if (!wheel.locked && !(handbrake && !wheel.front))
        wheel.rotation -=
          ((wheel.rollingSpeed + wheel.spin) * dt) /
          (this.dimensions(wheel.front)?.radius ?? metrics.wheelRadius)
    }
  }
}
