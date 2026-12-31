import { aero, downforce } from './aero'
import { bikeGeometry } from './bike-geometry'
import { bodyFor, bodyMetrics, bodyTire, type CarBody } from './car-bodies'
import { moundAt, type Trunk } from './collision'
import { crossingAt, crossingSpan, shelterAt, underRoof } from './crossings'
import { bikeTune, fitEngine } from './engines'
import { RoadFrame, roadCoordinates, roadLevel } from './road'
import { puddleBreakAt, puddleDepth } from './road-condition'
import { type HullPoint, hullOf, rollLever, roofOf, type Strike, tumble, upright } from './rollover'
import { supercarChassis } from './supercars'
import { type TireDimensions, tireDimensions } from './tire-dimensions'
import { tyreHeat } from './tyre-heat'
import { type VehicleMetrics, vehicleMetrics } from './vehicles'
import { clamp, type Surface, SurfaceSample, type Vehicle, type World } from './world'

const tireSupportAngles = [-0.7, -0.4, -0.18, 0, 0.18, 0.4, 0.7]
const tireSupportWidths = [-0.95, 0, 0.95]
const tireSupportIterations = 3
const airborneLeveling = 4.5
const surfacing = 5
const deckRoom = { enter: 1, leave: 0.3, reach: 40, below: -1e6 }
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

function belowDeck(world: World, x: number, s: number, height: number, room: number) {
  const site = crossingAt(world, s, deckRoom.reach)
  if (site?.kind !== 'bridge') return false
  const place = roadCoordinates(world, x, s, undefined, contactFrame)
  if (!crossingSpan(site, place.s)) return false
  return height < roadLevel(place.road, place.distance, world.roadway) - room
}

export function standingLevel(world: World, pose: Pick<ChassisPose, 'x' | 's' | 'y'>) {
  return belowDeck(world, pose.x, pose.s, pose.y, deckRoom.enter) ? deckRoom.below : pose.y
}

export class Suspension {
  wheels: WheelState[] = []
  mounds: Trunk[] = []
  hull: HullPoint[] = []
  roof = 0
  struck: Strike | null = null
  grazed: Strike | null = null
  private touching: boolean[] = []
  private fallen = false
  beneath = false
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
  private buried = new RaisedSample()
  surface(x: number, s: number, y: number, raised = new RaisedSample()) {
    const ground = this.world.footing(x, s, y, raised)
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
  footing(pose: ChassisPose) {
    return this.beneath ? deckRoom.below : pose.y
  }
  private findDeck(pose: ChassisPose) {
    const room = this.beneath ? deckRoom.leave : deckRoom.enter
    const height = this.fallen
      ? this.centreOfMass(pose).y - this.metrics.centerOfMassHeight / 2
      : pose.y
    this.beneath = belowDeck(this.world, pose.x, pose.s, height, room)
  }
  sample(pose: ChassisPose, dt = 0) {
    const metrics = this.metrics
    const footing = this.footing(pose)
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
        this.world.footing(centerX + edgeX, centerS - edgeS, footing, this.paved).onRoad &&
        this.world.footing(centerX - edgeX, centerS + edgeS, footing, this.paved).onRoad
          ? this.world.footing(centerX, centerS, footing, this.paved)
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
          const surface = pavement ?? this.surface(pointX, pointS, footing, this.touched)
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
        const surface = this.surface(baseX + travel * upX, baseS - travel * upZ, footing, trial)
        for (let iteration = 0; iteration < tireSupportIterations; iteration++) {
          const rate = Math.max(0.2, upY - surface.slopeX * upX + surface.slopeS * upZ)
          const next = travel - (baseY + travel * upY - surface.height) / rate
          if (Math.abs(next - travel) < 0.00001) break
          travel = next
          this.surface(baseX + travel * upX, baseS - travel * upZ, footing, trial)
        }
        let reach = travel
        if (travel > metrics.suspensionTravel) {
          const depth = this.surface(baseX, baseS, footing, this.buried).height - baseY
          if (depth < (pavement ? Math.min(0, travel) : travel)) {
            travel = depth
            reach = 0
            this.surface(baseX, baseS, footing, trial)
          }
        }
        if (travel > offset) {
          offset = travel
          governing = surface
          this.touched = this.landed
          this.landed = surface
          contactX = baseX + reach * upX
          contactS = baseS - reach * upZ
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
    this.fallen = this.beneath = false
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
    const footing = this.footing(pose)
    const heights = this.wheels.map((wheel) => this.world.footing(wheel.x, wheel.s, footing).height)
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
  private wayOut(from: HullPoint, to: HullPoint, below: Surface, y: number): Surface {
    if (this.world.footing(from.x, from.s, y).height >= from.y) return below
    let outside = 0,
      inside = 1
    let face = below
    for (let halving = 0; halving < 10; halving++) {
      const along = (outside + inside) / 2
      const x = from.x + (to.x - from.x) * along
      const s = from.s + (to.s - from.s) * along
      const ground = this.world.footing(x, s, y)
      if (ground.height <= from.y + (to.y - from.y) * along) {
        outside = along
        continue
      }
      inside = along
      face = {
        ...ground,
        height: ground.height + ground.slopeX * (to.x - x) + ground.slopeS * (to.s - s),
      }
    }
    const depth = (ground: Surface) =>
      (ground.height - to.y) / Math.hypot(1, ground.slopeX, ground.slopeS)
    return depth(face) < depth(below) ? face : below
  }
  private carry(pose: ChassisPose, dt: number, rollInertia: number, pitchInertia: number) {
    const mass = this.metrics.mass
    const stiffness = (mass * aero.gravity) / tumble.sink
    const damping = 2 * tumble.damping * Math.sqrt(stiffness * mass)
    const middle = this.centreOfMass(pose)
    const footing = this.footing(pose)
    const sy = Math.sin(pose.yaw),
      cy = Math.cos(pose.yaw),
      sp = Math.sin(pose.pitch),
      cp = Math.cos(pose.pitch),
      sr = Math.sin(pose.roll),
      cr = Math.cos(pose.roll)
    const right = { x: cy * cr + sy * sp * sr, y: cp * sr, s: sy * cr - cy * sp * sr }
    const up = { x: -cy * sr + sy * sp * cr, y: cp * cr, s: -sy * sr - cy * sp * cr }
    const ahead = { x: -sy * cp, y: sp, s: cy * cp }
    const rise = { x: sy * sp, y: cp, s: -cy * sp }
    let load = 0
    this.struck = null
    this.grazed = null
    for (const [index, point] of this.hull.entries()) {
      const above = point.y - this.metrics.centerOfMassHeight
      const swing = point.x * sr + above * cr
      const x = middle.x + point.x * right.x + above * up.x + point.s * ahead.x
      const y = middle.y + point.x * right.y + above * up.y + point.s * ahead.y
      const s = middle.s + point.x * right.s + above * up.s + point.s * ahead.s
      const below = this.world.footing(x, s, footing)
      const ground = below.height > y ? this.wayOut(middle, { x, y, s }, below, footing) : below
      const depth = ground.height - y
      const was = this.touching[index] ?? false
      this.touching[index] = depth > 0
      if (depth <= 0) continue
      const rolling = {
        x: point.x * up.x - above * right.x,
        y: point.x * up.y - above * right.y,
        s: point.x * up.s - above * right.s,
      }
      const pitching = {
        x: point.s * rise.x - swing * ahead.x,
        y: point.s * rise.y - swing * ahead.y,
        s: point.s * rise.s - swing * ahead.s,
      }
      const speedAlong = (way: { x: number; y: number; s: number }) =>
        way.x * (cy * pose.lateralSpeed - sy * pose.speed) +
        way.y * pose.verticalSpeed +
        way.s * (sy * pose.lateralSpeed + cy * pose.speed) +
        (way.x * rolling.x + way.y * rolling.y + way.s * rolling.s) * pose.rollRate +
        (way.x * pitching.x + way.y * pitching.y + way.s * pitching.s) * pose.pitchRate
      const shove = (way: { x: number; y: number; s: number }, impulse: number) => {
        pose.speed += ((cy * way.s - sy * way.x) * impulse) / mass
        pose.lateralSpeed += ((cy * way.x + sy * way.s) * impulse) / mass
        pose.verticalSpeed += (way.y * impulse) / mass
        pose.rollRate +=
          ((way.x * rolling.x + way.y * rolling.y + way.s * rolling.s) * impulse) / rollInertia
        pose.pitchRate +=
          ((way.x * pitching.x + way.y * pitching.y + way.s * pitching.s) * impulse) / pitchInertia
      }
      const out = { x: -ground.slopeX, y: 1, s: -ground.slopeS }
      const closing = -speedAlong(out)
      const strike = {
        point,
        x: pose.x + point.x * cy + point.s * -sy,
        s: pose.s + point.x * sy + point.s * cy,
        onRoad: ground.onRoad,
      }
      if (!was && closing > tumble.struck && closing > (this.struck?.speed ?? 0))
        this.struck = { ...strike, speed: closing }
      if (depth > (this.grazed?.speed ?? 0)) this.grazed = { ...strike, speed: depth }
      const steepness = out.x * out.x + 1 + out.s * out.s
      const answer =
        steepness / mass +
        (out.x * rolling.x + rolling.y + out.s * rolling.s) ** 2 / rollInertia +
        (out.x * pitching.x + pitching.y + out.s * pitching.s) ** 2 / pitchInertia
      const enough = ground.onRoad
        ? Number.POSITIVE_INFINITY
        : Math.max(0, closing + surfacing * depth) / answer
      const push = Math.min(
        (Math.max(0, stiffness * depth + damping * closing) / steepness) * dt,
        enough,
      )
      shove(out, push)
      const leaving = speedAlong(out) / steepness
      const slip = {
        x: speedAlong({ x: 1, y: 0, s: 0 }) - out.x * leaving,
        y: speedAlong({ x: 0, y: 1, s: 0 }) - leaving,
        s: speedAlong({ x: 0, y: 0, s: 1 }) - out.s * leaving,
      }
      const sliding = Math.hypot(slip.x, slip.y, slip.s)
      const weight = push * Math.sqrt(steepness)
      const grip = tumble.friction * weight
      load += weight
      if (sliding < 1e-6) continue
      const way = { x: -slip.x / sliding, y: -slip.y / sliding, s: -slip.s / sliding }
      const give =
        1 / mass +
        (way.x * rolling.x + way.y * rolling.y + way.s * rolling.s) ** 2 / rollInertia +
        (way.x * pitching.x + way.y * pitching.y + way.s * pitching.s) ** 2 / pitchInertia
      shove(way, Math.min(grip, sliding / give))
    }
    const turning = Math.hypot(pose.rollRate, pose.pitchRate)
    if (turning > 0) {
      const crush = (load * tumble.sink) / Math.tan(tumble.corner) / turning
      pose.rollRate -= pose.rollRate * Math.min(1, crush / rollInertia)
      pose.pitchRate -= pose.pitchRate * Math.min(1, crush / pitchInertia)
    }
    pose.yawRate -=
      Math.sign(pose.yawRate) *
      Math.min(Math.abs(pose.yawRate), ((tumble.friction * load) / mass) * tumble.spin)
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
    this.findDeck(pose)
    this.sample(pose, dt)
    let verticalForce = -metrics.mass * weight
    let pitchTorque = metrics.mass * forwardAcceleration * metrics.centerOfMassHeight
    const standing = this.standing(pose)
    let rollTorque =
      metrics.trackWidth && standing
        ? metrics.mass * lateralAcceleration * metrics.centerOfMassHeight * Math.cos(pose.roll)
        : 0
    const tumbling = this.hull.length > 0 && !standing
    if (tumbling) this.fallen = true
    else if (
      this.wheels.some((wheel) => wheel.load > 0) &&
      Math.abs(pose.roll) < tumble.level &&
      Math.hypot(pose.verticalSpeed, pose.rollRate, pose.pitchRate) < tumble.settle
    )
      this.fallen = false
    for (const wheel of this.wheels) {
      const compression = metrics.suspensionTravel - this.gap(pose, wheel)
      const lever = rollLever(wheel.localX, 0, metrics.centerOfMassHeight, pose.roll)
      const mountSpeed =
        pose.verticalSpeed +
        wheel.localS * pose.pitchRate +
        (this.fallen ? lever : wheel.localX) * pose.rollRate -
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
      rollTorque += metrics.trackWidth ? wheel.load * lever : 0
    }
    const riderInertia = this.bike ? bikeTune.rider * (0.48 ** 2 + 0.72 ** 2 / 12) : 0
    const pitchInertia = (metrics.mass * (metrics.wheelbase * 1.5) ** 2) / 12 + riderInertia
    const rollInertia = this.rollInertia()
    if (this.fallen) this.carry(pose, dt, rollInertia, pitchInertia)
    else {
      this.touching.fill(false)
      this.struck = this.grazed = null
    }
    pose.verticalSpeed += (verticalForce / metrics.mass) * dt
    pose.pitchRate += (pitchTorque / pitchInertia) * dt
    pose.rollRate += metrics.trackWidth ? (rollTorque / rollInertia) * dt : 0
    if (!this.wheels.some((wheel) => wheel.load > 0) && !this.touching.some(Boolean))
      this.level(pose, dt)
    pose.y += pose.verticalSpeed * dt
    const pivot = this.fallen ? this.centreOfMass(pose) : null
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
    let bank: Pick<WheelState, 'slopeX' | 'slopeS'> | null = null
    for (const wheel of standing ? this.wheels : []) {
      const open = wheel.lift > 0 ? this.world.footing(wheel.x, wheel.s, this.footing(pose)) : wheel
      wheel.climb = (open.slopeX * eastward + open.slopeS * onward) * dt
      const depth = wheel.climb - metrics.suspensionTravel - this.gap(pose, wheel)
      if (depth <= penetration) continue
      penetration = depth
      seated = wheel
      bank = open
    }
    if (seated && bank) {
      const climb = seated.climb / dt
      pose.y += penetration
      if (seated.onRoad || climb <= tumble.struck)
        pose.verticalSpeed = Math.max(climb, pose.verticalSpeed)
      else {
        const { slopeX, slopeS } = bank
        const ahead = Math.cos(pose.yaw) * slopeS - Math.sin(pose.yaw) * slopeX
        const lever = seated.localS - metrics.centerOfMassHeight * ahead
        const turning = (lever * metrics.mass) / pitchInertia
        const closing = climb - pose.verticalSpeed - lever * pose.pitchRate
        const push = Math.max(0, closing) / (1 + slopeX ** 2 + slopeS ** 2 + lever * turning)
        pose.verticalSpeed += push
        pose.pitchRate += turning * push
        pose.speed -= ahead * push
        pose.lateralSpeed -= (Math.cos(pose.yaw) * slopeX + Math.sin(pose.yaw) * slopeS) * push
      }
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
