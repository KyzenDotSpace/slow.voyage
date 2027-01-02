import * as THREE from 'three'
import { type CarState, carFlags, samePose, writeCarFrame } from '../rooms/car-frame'
import { joinFrames, type Shock, writeHitFrame } from '../rooms/hit-frame'
import type { Player } from '../rooms/protocol'
import { gapWords } from '../rooms/room-words'
import { bodyFootprint, bodyFor } from './car-bodies'
import { fitLamps } from './car-lamps'
import { joinShade } from './car-shade'
import { dressVehicle } from './coachwork'
import type { Footprint } from './collision'
import { contactPatch, contactShade, contactShadow } from './contact-shadow'
import type { RoadEngine } from './engine'
import { fitCar } from './engines'
import type { RoadUser } from './following'
import {
  type CrashCar,
  CrashLedger,
  clash,
  contactBetween,
  crashLaw,
  push,
  recoil,
} from './friend-crash'
import { FriendMotion } from './friend-motion'
import { FriendPace, paceLaw } from './friend-pace'
import { type FriendCall, friendMix, sounding } from './friend-sound'
import { trafficMainBeam } from './high-beam'
import { Lamps, lampWarm } from './lamps'
import { browserPacing, inSlices } from './mirror-warmup'
import { createVehicleModel, positionVehicle, type VehicleModel } from './model'
import { worldZ } from './origin'
import { finishPaint, paintFinish } from './paint'
import { particleKind } from './particles'
import { roadCoordinates } from './road'
import { type RoadBeam, roadBeamLook } from './road-surface'
import { SignalLamps } from './signal-lamps'
import { highBeam, relay } from './signals'
import { Suspension, standingLevel, type WheelState } from './suspension'
import { leaderAmong, type TrafficBody } from './traffic'
import { type TrafficVoice, trafficMix } from './traffic-sound'
import { trackSurface } from './tyre-trail'
import { vehicleMetrics } from './vehicles'
import { styleWheels } from './wheel-styling'
import { angleDifference, clamp, type Settings } from './world'

export const friendLayout = {
  pull: 14,
  greeting: 5,
  clear: 0.5,
  every: { close: 1 / 30, near: 0.05, far: 0.2 },
  repeat: 0.5,
  close: 40,
  near: 200,
  far: 60,
  seen: 900,
  shaded: 120,
  named: 500,
  tag: { height: 25, spare: 10, lead: 4, edge: 35, letter: 7.4 },
  heard: 90,
  voices: 2,
  tagLift: 0.6,
  gap: 14,
  lit: 160,
  marked: 90,
  joining: { ...browserPacing, slice: () => 1 },
  marks: 8,
  mark: 0.42,
  skidding: 0.08,
  smoke: { from: 0.45, rate: 38 },
  idle: 850,
  redline: 8000,
} as const

type CrashBody = TrafficBody & { y: number; yawRate: number }
type FriendUser = RoadUser &
  CrashCar & { lane: number; y: number; slot: number; brake: number; rightHandDrive?: boolean }

const whole = [1, 1] as const
const standing = { speed: 0, lateralSpeed: 0, yawRate: 0 } as const
const smokeTone = new THREE.Color('#d7dbdd')

export interface TagSpot {
  x: number
  y: number
  half: number
  distance: number
  covered: boolean
}

export function clearTags(spots: TagSpot[]) {
  const { height, spare, lead } = friendLayout.tag
  const rank = ({ distance, covered }: TagSpot) => distance - (covered ? 0 : lead)
  spots.sort((one, other) => rank(one) - rank(other))
  for (const [index, spot] of spots.entries()) {
    const more = spot.covered ? spare : 0
    spot.covered = spots
      .slice(0, index)
      .some(
        ({ x, y, half, covered }) =>
          !covered &&
          Math.abs(x - spot.x) < half + spot.half + more &&
          Math.abs(y - spot.y) < height + more,
      )
  }
}

export function tyreScrub(wheels: readonly WheelState[], speed: number) {
  if (Math.abs(speed) < 1) return 0
  return wheels.reduce(
    (most, { contact, onRoad, locked, spinning, slip }) =>
      contact && onRoad
        ? Math.max(most, locked || spinning ? 1 : THREE.MathUtils.smoothstep(slip, 0.12, 0.45))
        : most,
    0,
  )
}

const lookFields = [
  'vehicle',
  'supercarModel',
  'bike',
  'engineCar',
  'wheelStyle',
  'rimFinish',
  'rightHandDrive',
] as const satisfies readonly (keyof Settings)[]

class FriendCar {
  readonly motion: FriendMotion
  ledger = new CrashLedger()
  solid = false
  fresh = false
  current = true
  readonly shade = contactShadow()
  readonly tag = document.createElement('span')
  readonly spot: TagSpot = { x: 0, y: 0, half: 0, distance: 0, covered: false }
  readonly user: FriendUser = {
    s: 0,
    offset: 0,
    lane: 0,
    direction: 1,
    speed: 0,
    halfLength: 2,
    halfWidth: 1,
    x: 0,
    along: 0,
    yaw: 0,
    lateralSpeed: 0,
    yawRate: 0,
    y: 0,
    slot: 0,
    brake: 0,
  }
  readonly beam = { position: new THREE.Vector3(), aim: new THREE.Vector3(), level: 0 }
  readonly blink: [number, number] = [0, 0]
  lamps: Lamps | null = null
  signals: SignalLamps | null = null
  clock = 0
  lamp = -1
  boosting = 0
  smoke = 0
  model: VehicleModel | null = null
  chassis: Suspension
  footprint: Footprint
  wanted = 0
  private greeted: number | null = null

  get cylinders() {
    return fitCar(this.settings).sound.cylinders
  }

  constructor(
    readonly seat: number,
    public name: string,
    public settings: Settings,
    engine: RoadEngine,
  ) {
    this.motion = new FriendMotion(engine.world)
    this.tag.className = 'friend-tag'
    this.shade.visible = false
    this.chassis = new Suspension(engine.world, settings.vehicle, bodyFor(settings))
    this.footprint = bodyFootprint(settings)
  }

  has(flag: keyof typeof carFlags) {
    return (this.motion.flags & carFlags[flag]) !== 0
  }

  signal(dt: number) {
    const { blink } = this
    const left = this.has('left')
    const right = this.has('right')
    this.clock = left || right ? this.clock + dt : 0
    const lit = this.clock % relay.period < relay.period * relay.lit
    blink[0] = left && lit ? 1 : 0
    blink[1] = right && lit ? 1 : 0
  }

  get present() {
    return this.motion.known && !this.motion.away
  }

  awaited(now: number, hosts: boolean) {
    if (this.motion.known) return Number.POSITIVE_INFINITY
    this.greeted ??= now
    if (now - this.greeted < friendLayout.greeting) return paceLaw.awaited
    return hosts ? paceLaw.hosting : Number.POSITIVE_INFINITY
  }

  forget() {
    this.greeted = null
    this.motion.forget()
    this.ledger = new CrashLedger()
    this.part()
  }

  part() {
    this.solid = this.fresh = false
  }
}

export class Friends {
  readonly group = new THREE.Group()
  readonly unmirrored = new Set<THREE.Object3D>()
  readonly voices: TrafficVoice[] = []
  readonly calls: FriendCall[] = []
  readonly beams: RoadBeam[] = Array.from({ length: roadBeamLook.count }, () => ({
    position: new THREE.Vector3(),
    aim: new THREE.Vector3(),
    level: 0,
  }))
  readonly marks: { x: number; s: number; color: string }[] = []
  onFrame: ((frame: Uint8Array<ArrayBuffer>) => boolean) | null = null
  contact = true
  moved = false
  pushes: (seat: number) => boolean = () => true
  hosts: () => boolean = () => false
  private readonly cars = new Map<number, FriendCar>()
  private readonly tags = document.createElement('div')
  private readonly users: FriendUser[] = []
  private readonly spots: TagSpot[] = []
  private readonly point = new THREE.Vector3()
  private readonly turn = new THREE.Quaternion()
  private readonly guessing: FriendPace
  private guessed = false
  private late = 0
  private sent: Uint8Array | null = null
  private sentAt = 0
  private wait = 0
  private nearest = Number.POSITIVE_INFINITY
  private flags = 0
  private pace = { at: 0, speed: 0, accel: 0 }

  constructor(
    private readonly engine: RoadEngine,
    private readonly clock: (at?: number) => number | null,
  ) {
    this.guessing = new FriendPace(engine.world)
    this.tags.className = 'friend-tags'
    this.tags.setAttribute('aria-hidden', 'true')
    engine.canvas.after(this.tags)
    engine.scene.add(this.group)
  }

  welcome(players: readonly (Omit<Player, 'look'> & { look: Settings; state: CarState | null })[]) {
    for (const seat of [...this.cars.keys()])
      if (!players.some((player) => player.seat === seat)) this.leave(seat)
    for (const { seat, name, look, current, state } of players) {
      this.look(seat, name, look, current)
      if (state) this.receive(seat, state)
    }
    this.announce()
  }

  face(seat: number, picture: string) {
    const tag = this.cars.get(seat)?.tag
    if (!tag) return
    tag.dataset.face = ''
    tag.style.setProperty('--face', `url("${picture}")`)
  }

  forget() {
    this.moved = true
    for (const car of this.cars.values()) car.forget()
    this.announce()
  }

  park() {
    const now = this.clock()
    if (now === null) return
    this.flags |= carFlags.held
    for (const car of this.cars.values()) car.part()
    this.sent = null
    this.guessing.announce()
    this.send(now)
  }

  tell() {
    this.announce()
    const now = this.clock()
    if (now !== null) this.send(now)
  }

  crown(leader: number | null) {
    for (const { seat, tag } of this.cars.values())
      tag.toggleAttribute('data-leads', seat === leader)
  }

  announce() {
    this.guessing.announce()
    this.sent = null
    this.wait = 0
  }

  trust(guessed: boolean) {
    if (guessed === this.guessed) return
    this.guessed = guessed
    this.announce()
  }

  standing(seat: number) {
    const car = this.cars.get(seat)
    if (!car?.present) return null
    const { s, speed } = car.motion.heard
    return { ahead: s - this.engine.physics.s, speed }
  }

  look(seat: number, name: string, settings: Settings, current: boolean) {
    let car = this.cars.get(seat)
    const before = car?.settings
    if (!car) {
      car = new FriendCar(seat, name, settings, this.engine)
      this.cars.set(seat, car)
      this.group.add(car.shade)
      this.tags.append(car.tag)
    }
    car.current = current
    car.name = car.tag.textContent = name
    car.settings = settings
    car.tag.style.setProperty('--paint', settings.color)
    if (car.model && before && lookFields.every((field) => before[field] === settings[field]))
      finishPaint(car.model.body, settings.color)
    else void this.build(car).catch(() => {})
  }

  receive(seat: number, state: CarState) {
    this.guessing.heard()
    this.cars.get(seat)?.motion.receive(state, this.clock() ?? state.time)
  }

  leave(seat: number) {
    const car = this.cars.get(seat)
    if (!car) return
    this.cars.delete(seat)
    car.wanted++
    car.tag.remove()
    this.drop(car)
    car.shade.removeFromParent()
    car.shade.geometry.dispose()
    car.shade.material.map?.dispose()
    car.shade.material.dispose()
  }

  collide(body: CrashBody, footprint: Footprint, step: number, seconds: number) {
    const now = this.clock(seconds * 1000)
    if (!this.contact || now === null) return
    const mass = vehicleMetrics[this.engine.settings.vehicle].mass
    const centre = (footprint.front - footprint.rear) / 2
    for (const car of this.cars.values()) {
      if (!car.present || !this.shares(car)) continue
      if (!this.pushes(car.seat)) {
        car.solid = false
        continue
      }
      const { user, motion } = car
      const [sin, cos] = [Math.sin(user.yaw), Math.cos(user.yaw)]
      user.x += (cos * user.lateralSpeed - sin * user.speed) * step
      user.along += (cos * user.speed + sin * user.lateralSpeed) * step
      user.yaw += user.yawRate * step
      if (Math.abs(motion.shown.y - body.y) > crashLaw.above) continue
      const theirMass = vehicleMetrics[car.settings.vehicle].mass
      const mine: CrashCar = {
        x: body.x - Math.sin(body.yaw) * centre,
        along: body.s + Math.cos(body.yaw) * centre,
        yaw: body.yaw,
        speed: body.speed,
        lateralSpeed: body.lateralSpeed,
        yawRate: body.yawRate,
        halfLength: (footprint.front + footprint.rear) / 2,
        halfWidth: footprint.halfWidth,
      }
      if (!car.solid) {
        mine.halfLength += friendLayout.clear
        mine.halfWidth += friendLayout.clear
        car.solid = car.fresh && !this.yields(car) && !contactBetween(mine, user)
        continue
      }
      const hit = clash(mine, user, mass, theirMass)
      if (!hit) continue
      const { depth, normal, point, approach } = hit
      const share = theirMass / (mass + theirMass)
      const [mineAway, theirsAway] = [depth * share, depth * (1 - share)]
      body.x += normal[0] * mineAway
      body.s += normal[1] * mineAway
      user.x -= normal[0] * theirsAway
      user.along -= normal[1] * theirsAway
      car.motion.shown.x -= normal[0] * theirsAway
      car.motion.shown.s -= normal[1] * theirsAway
      if (!approach) continue
      push(body, hit.mine)
      push(user, hit.theirs)
      car.motion.strike(hit.theirs, now)
      car.ledger.struck(hit.mine, hit.theirs, now)
      this.jolt(body, point, normal, approach, theirMass)
    }
  }

  feel(seat: number, shock: Shock) {
    const { physics } = this.engine
    const car = this.cars.get(seat)
    const now = this.clock()
    if (!this.contact || !car?.present || !car.solid || !this.shares(car) || now === null) return
    if (Math.hypot(car.user.x - physics.x, car.user.along - physics.s) > crashLaw.reach * 2) return
    const rest = car.ledger.hear(shock, now, this.guessed)
    if (!rest) return
    push(physics, rest)
    const { mass } = vehicleMetrics[this.engine.settings.vehicle]
    const theirMass = vehicleMetrics[car.settings.vehicle].mass
    const back = recoil(rest, mass, theirMass)
    push(car.user, back)
    car.motion.strike(back, now)
    const size = Math.hypot(rest.x, rest.s)
    const normal = [rest.x / size, rest.s / size] as const
    const { halfWidth } = bodyFootprint(this.engine.settings)
    this.jolt(
      physics,
      [physics.x - normal[0] * halfWidth, physics.s - normal[1] * halfWidth],
      normal,
      size,
      theirMass,
    )
  }

  private yields(car: FriendCar) {
    return (this.flags & carFlags.held) !== 0 || car.has('held')
  }

  private shares(car: FriendCar) {
    return car.current || !this.moved
  }

  private jolt(
    body: CrashBody,
    point: readonly [number, number],
    normal: readonly [number, number],
    strength: number,
    mass: number,
  ) {
    body.impact = Math.max(body.impact, clamp(strength / 8, 0, 1))
    if (strength <= 0.8) return
    body.hits++
    body.hitStrength = clamp(strength / 10, 0, 1)
    body.hitMaterial = 'car'
    body.hitMass = mass
    body.hitBroke = false
    body.strike?.(point[0], point[1], -normal[0], -normal[1], strength)
  }

  get wakes(): readonly FriendUser[] {
    return this.users
  }

  roadUsers(): readonly FriendUser[] {
    return this.users
  }

  roadLights(traffic: { group: THREE.Object3D; beams: readonly RoadBeam[] } | null) {
    const { physics } = this.engine
    const away = ({ x, along }: FriendUser) => Math.hypot(x - physics.x, along - physics.s)
    const lit = [...this.cars.values()]
      .filter((car) => car.present && car.beam.level > 0.05 && away(car.user) < friendLayout.lit)
      .sort((one, other) => away(one.user) - away(other.user))
    for (const [index, beam] of this.beams.entries()) {
      const car = lit[index]
      const passer = traffic?.beams[index - lit.length]
      const from = car?.beam ?? passer
      beam.level = from?.level ?? 0
      if (!from) continue
      beam.position.copy(from.position)
      beam.aim.copy(from.aim)
      if (!car && traffic) beam.position.add(traffic.group.position)
    }
    return this
  }

  soften(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null | undefined) {
    for (const { lamps } of this.cars.values()) lamps?.soften(renderer, target)
  }

  leaderFor(body: TrafficBody, footprint: Footprint) {
    return leaderAmong(this.engine.world, this.users, body, footprint)
  }

  relight() {
    for (const { model } of this.cars.values())
      if (model) this.engine.reflect(model.group, this.engine.scene.environment, null)
  }

  frame(dt: number, elapsed: number, flags: number, seconds: number, late = 0) {
    const now = this.clock(seconds * 1000)
    if (now === null) return
    this.users.length = this.marks.length = this.spots.length = 0
    this.nearest = Number.POSITIVE_INFINITY
    if (flags !== this.flags) this.wait = 0
    this.flags = flags
    this.late = this.guessed ? late : 0
    for (const car of this.cars.values()) {
      const silent = car.motion.silent(now)
      if (this.yields(car) || silent) car.solid = false
      this.place(car, dt, now)
      car.fresh = car.present && !silent && car.model !== null
      this.scrub(car, dt, seconds)
    }
    clearTags(this.spots)
    for (const { tag, spot } of this.cars.values())
      tag.toggleAttribute('data-covered', spot.covered)
    this.group.updateMatrixWorld(true)
    this.listen()
    const hits: Uint8Array[] = []
    const cars = [...this.cars.values()]
    const ready = cars.filter(({ ledger }) => ledger.ready(now, this.guessed))
    for (const car of this.guessed && ready.length ? cars : ready) {
      const shock = car.ledger.take(now)
      if (!shock) continue
      const hit = writeHitFrame(car.seat, shock)
      if (this.guessed) hits.push(hit)
      else this.onFrame?.(hit)
      this.wait = 0
    }
    if (this.guessed) return this.send(now, hits)
    this.wait -= elapsed
    if (this.wait <= 0) {
      const { close, near, far } = friendLayout.every
      const pace =
        this.nearest < friendLayout.close ? close : this.nearest < friendLayout.near ? near : far
      this.wait = Math.max(0, this.wait + pace)
      this.send(now)
    }
  }

  dispose() {
    for (const seat of [...this.cars.keys()]) this.leave(seat)
    this.group.removeFromParent()
    this.tags.remove()
    this.users.length = this.marks.length = this.voices.length = this.calls.length = 0
  }

  private async build(car: FriendCar) {
    const { engine } = this
    const { settings } = car
    const wanted = ++car.wanted
    const model = createVehicleModel(settings, engine.software, !engine.software, true)
    const lamps = new Lamps()
    const signals = new SignalLamps()
    let shade: ReturnType<typeof joinShade> | null = null
    const dressed = await new Promise<boolean>((resolve) => {
      const waiting =
        !engine.software &&
        dressVehicle(
          model,
          settings,
          () => resolve(true),
          () => resolve(false),
        )
      if (!waiting) resolve(true)
    })
    if (car.wanted === wanted) {
      styleWheels(model, settings.vehicle, settings.wheelStyle, settings.rimFinish)
      finishPaint(model.body, settings.color)
      model.setExteriorVisible(true)
      engine.reflect(model.group, engine.scene.environment, null)
      lamps.setLevel(engine.lamps.level)
      fitLamps(model, settings, lamps, signals)
      model.group.add(lamps.group)
      const shape = joinShade(model)
      shade = shape
      const going = () => car.wanted === wanted && !engine.disposed
      const shaped = inSlices(shape.jobs, going, friendLayout.joining)
      if (!engine.software)
        await Promise.all([
          engine
            .compileAside(model.group)
            .then(() => engine.drawInSlices(model.group, true, false)),
          shaped.then((done) => (done ? engine.compileShadows(shape.group) : undefined)),
        ]).catch(() => {})
      await shaped
    }
    if (car.wanted !== wanted || engine.disposed) {
      lamps.dispose()
      signals.dispose()
      shade?.dispose()
      return model.dispose()
    }
    this.drop(car)
    const body = dressed ? bodyFor(settings) : null
    car.chassis = new Suspension(engine.world, settings.vehicle, body)
    car.footprint = bodyFootprint(settings)
    car.model = model
    car.lamps = lamps
    car.signals = signals
    engine.reflect(model.group, engine.scene.environment, null)
    finishPaint(model.body, car.settings.color)
    this.group.add(model.group)
    if (engine.software) return shade?.wear()
    this.unmirrored.add(model.group)
    const going = () => car.model === model && !engine.disposed
    const mirrored = engine.drawInSlices(model.group, false, true, 'last', going)
    shade?.wear()
    await mirrored
    this.unmirrored.delete(model.group)
  }

  private drop(car: FriendCar) {
    car.lamps?.dispose()
    car.signals?.dispose()
    car.lamps = car.signals = null
    car.model?.group.removeFromParent()
    car.model?.dispose()
    car.model = null
  }

  private place(car: FriendCar, dt: number, now: number) {
    const { engine } = this
    const { motion, model, shade, tag, footprint, settings } = car
    motion.step(dt, now)
    const pose = motion.shown
    const distance = Math.hypot(pose.x - engine.physics.x, pose.s - engine.physics.s)
    const seen = car.present && distance < friendLayout.seen
    if (car.present) this.nearest = Math.min(this.nearest, distance)
    if (model) model.group.visible = seen
    shade.visible = seen && distance < friendLayout.shaded
    this.label(car, seen && distance < friendLayout.named, distance)
    if (!car.present) return
    const centre = (footprint.front - footprint.rear) / 2
    const user = car.user
    const [sin, cos, { late }] = [Math.sin(pose.yaw), Math.cos(pose.yaw), this]
    user.x = pose.x - sin * centre - (cos * pose.lateralSpeed - sin * pose.speed) * late
    user.along = pose.s + cos * centre - (cos * pose.speed + sin * pose.lateralSpeed) * late
    user.yaw = pose.yaw - pose.yawRate * late
    user.speed = pose.speed
    user.lateralSpeed = pose.lateralSpeed
    user.yawRate = pose.yawRate
    user.y = pose.y
    user.slot = car.seat
    user.rightHandDrive = settings.rightHandDrive
    user.brake = car.has('braking') ? 1 : 0
    user.halfWidth = footprint.halfWidth
    user.halfLength = (footprint.front + footprint.rear) / 2
    const road = roadCoordinates(engine.world, user.x, user.along)
    user.s = road.s
    user.offset = user.lane = road.distance
    user.direction = Math.abs(angleDifference(pose.yaw, road.road.yaw)) < Math.PI / 2 ? 1 : -1
    if (!motion.silent(now)) this.users.push(user)
    this.marks.push({ x: pose.x, s: pose.s, color: settings.color })
    if (!seen) tag.hidden = true
    if (!seen || !model) return
    for (const wheel of car.chassis.wheels) {
      wheel.steering = wheel.front ? pose.steering : 0
      wheel.rotation -=
        (pose.speed * dt) /
        (car.chassis.dimensions(wheel.front)?.radius ?? car.chassis.metrics.wheelRadius)
    }
    model.body.envMapIntensity = engine.shadedPaint(paintFinish.chase)
    this.light(car, dt)
    positionVehicle(model, pose, settings.vehicle, dt, 0, 0, car.chassis.metrics)
    model.update(
      car.chassis.wheels,
      car.has('braking'),
      car.has('lamps'),
      pose.speed,
      motion.rpm,
      1,
      dt,
    )
    this.shine(car, dt)
    if (!shade.visible) return
    const outline = shade.geometry.getAttribute('position')
    const patch = contactPatch(
      engine.world,
      pose,
      footprint,
      outline.array as Float32Array,
      standingLevel(engine.world, pose),
    )
    shade.position.z = -pose.s
    shade.material.opacity = contactShade.opacity * patch.strength
    outline.needsUpdate = true
  }

  private label(car: FriendCar, wanted: boolean, distance: number) {
    const { camera, canvas } = this.engine
    const { tag, motion } = car
    const point = this.point
      .set(
        motion.shown.x,
        motion.shown.y + car.chassis.roof + friendLayout.tagLift,
        -motion.shown.s,
      )
      .sub(camera.position)
      .applyQuaternion(this.turn.copy(camera.quaternion).invert())
    const ahead = point.z < -1
    tag.hidden = !wanted || !ahead
    if (tag.hidden) return
    const gap = distance > friendLayout.far ? gapWords(distance, this.engine.settings.units) : ''
    if (tag.dataset.gap !== gap) tag.dataset.gap = gap
    point.applyMatrix4(camera.projectionMatrix)
    const x = ((point.x + 1) / 2) * canvas.clientWidth
    const y = ((1 - point.y) / 2) * canvas.clientHeight
    tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`
    const { edge, letter } = friendLayout.tag
    const letters = (tag.textContent?.length ?? 0) + (gap ? gap.length + 1 : 0)
    Object.assign(car.spot, { x, y, distance, half: (edge + letters * letter) / 2 })
    this.spots.push(car.spot)
  }

  private listen() {
    const player = this.engine.physics
    const sin = Math.sin(player.yaw)
    const cos = Math.cos(player.yaw)
    this.voices.length = this.calls.length = 0
    for (const friend of this.cars.values()) {
      if (!friend.present) continue
      const car = friend.user
      const id = friend.seat
      const dx = car.x - player.x
      const ds = car.along - player.s
      const distance = Math.hypot(dx, ds)
      const closing =
        -(
          (sin * player.speed - Math.sin(car.yaw) * car.speed) * dx +
          (Math.cos(car.yaw) * car.speed - cos * player.speed) * ds
        ) / Math.max(1, distance)
      const ahead = -sin * dx + cos * ds
      const aside = cos * dx + sin * ds
      const pan = clamp(aside / (Math.abs(ahead) + 4), -1, 1)
      const { vehicle } = friend.settings
      const call: FriendCall = {
        id,
        vehicle,
        distance,
        closing,
        pan,
        horn: friend.has('horn'),
        boosting: friend.boosting,
        skid: friend.motion.slip,
      }
      if (sounding(call)) this.calls.push(call)
      if (distance > friendLayout.heard) continue
      const speed = Math.abs(car.speed)
      const rpm = friend.motion.rpm || friendLayout.idle
      const firing = (rpm / 120) * friend.cylinders
      this.voices.push({
        id,
        distance,
        closing,
        pan,
        speed,
        pitch: firing / (trafficMix.idle + speed * trafficMix.rise),
        load: rpm / friendLayout.redline,
      })
    }
    this.voices.sort((a, b) => a.distance - b.distance)
    this.voices.length = Math.min(this.voices.length, friendLayout.voices)
    this.calls.sort((a, b) => a.distance - b.distance)
    this.calls.length = Math.min(this.calls.length, friendMix.voices)
  }

  private light(car: FriendCar, dt: number) {
    car.signal(dt)
    car.lamp = lampWarm(car.lamp, car.has('lamps') ? 1 : 0, dt)
    car.boosting = car.has('boost') ? car.boosting + dt : 0
  }

  private shine(car: FriendCar, dt: number) {
    const { engine } = this
    const { model, lamps, signals, blink, beam, motion } = car
    if (!model || !lamps || !signals) return
    const high = car.has('high') ? 1 : 0
    const stop = model.brakeGlow ?? (car.has('braking') ? 1 : 0)
    if (lamps.level !== engine.lamps.level) lamps.setLevel(engine.lamps.level)
    lamps.update(
      car.lamp * (1 + (highBeam.glow - 1) * high),
      car.lamp * 0.4 + stop * (0.5 + car.lamp * 0.1),
      engine.coveredHaze(),
      motion.shown.y,
      engine.canvas.height,
      true,
      blink,
      high,
    )
    signals.update(blink, car.has('reverse'), whole, whole, dt)
    const heads = model.headlightPositions
    beam.level = heads.length ? car.lamp * (1 + trafficMainBeam.road * high) : 0
    if (!beam.level) return
    model.group.updateMatrix()
    beam.position.set(0, 0, 0)
    for (const [x, y, z] of heads) beam.position.add(this.point.set(x, y, z))
    beam.position.divideScalar(heads.length).applyMatrix4(model.group.matrix)
    beam.aim.set(0, 0, -1).transformDirection(model.group.matrix)
  }

  private scrub(car: FriendCar, dt: number, seconds: number) {
    const { engine } = this
    const { motion, user } = car
    const { smoke, marked, marks, mark, skidding } = friendLayout
    const pose = motion.shown
    const near =
      car.present &&
      dt > 0 &&
      Math.hypot(pose.x - engine.physics.x, pose.s - engine.physics.s) < marked
    const slip = near ? motion.slip : 0
    const cos = Math.cos(pose.yaw)
    const sin = Math.sin(pose.yaw)
    const particles = engine.effects?.particles
    const dry = engine.world.film.here < 0.32
    car.smoke += slip > smoke.from && dry && particles ? slip * smoke.rate * dt : 0
    for (const [index, wheel] of car.chassis.wheels.entries()) {
      const slot = marks + car.seat * marks + index
      if (slip < skidding) {
        engine.skids.trace(slot, false, 0, 0, 0)
        continue
      }
      const x = pose.x + cos * wheel.localX - sin * wheel.localS
      const s = pose.s + sin * wheel.localX + cos * wheel.localS
      const ground = engine.world.footing(x, s, standingLevel(engine.world, pose))
      const surface = trackSurface({
        onRoad: ground.onRoad && Math.abs(user.offset) < engine.world.roadway.halfWidth,
        snow: engine.settings.season === 'winter',
        sand: false,
        damp: engine.world.film.dampHere,
        verge: true,
      })
      engine.skids.trace(
        slot,
        true,
        x,
        ground.height + 0.008,
        worldZ(s),
        undefined,
        surface,
        slip * mark * (dry ? 1 : 0.24),
      )
      if (wheel.front || car.smoke < 1 || !particles) continue
      car.smoke -= 1
      const [r1, r2, r3] = [Math.random() - 0.5, Math.random() - 0.5, Math.random()]
      particles.emit(
        particleKind.smoke,
        x + r1 * 0.3,
        ground.height + 0.22,
        worldZ(s) + r2 * 0.3,
        -sin * pose.speed * 0.28 + r1 * 1.6,
        0.25 + r3 * 0.6,
        -cos * pose.speed * 0.28 + r2 * 1.6,
        2.6 + r3 * 1.8,
        0.6,
        3.8,
        0.22,
        smokeTone,
        0.36 + slip * 0.24,
        seconds,
      )
    }
  }

  private pull(speed: number, now: number) {
    const { pace } = this
    const since = now - pace.at
    if (since < 0.02) return pace.accel
    const change = (speed - pace.speed) / since
    const { pull } = friendLayout
    const struck = this.guessed && Math.abs(change) > pull
    const accel = since > 0.5 ? 0 : struck ? pace.accel : clamp(change, -pull, pull)
    this.pace = { at: now, speed, accel }
    return accel
  }

  private send(now: number, hits: readonly Uint8Array[] = []) {
    if (!this.onFrame || !this.cars.size) return
    const { x, s, y, yaw, pitch, roll, steering, gearbox, suspension } = this.engine.physics
    const { speed, lateralSpeed, yawRate } = this.engine.moving ? this.engine.physics : standing
    const resting = Math.abs(speed) < 0.1 && gearbox.load < 0.05
    const time = now - this.late
    const state: CarState = {
      time,
      x,
      s,
      y,
      yaw,
      pitch,
      roll,
      speed,
      accel: this.pull(speed, time),
      lateralSpeed,
      steering,
      yawRate,
      rpm: resting ? 0 : gearbox.rpm,
      slip: tyreScrub(suspension.wheels, speed),
      flags: this.flags,
    }
    if (this.guessed) {
      const cars = [...this.cars.values()]
      const awaited = Math.min(...cars.map((car) => car.awaited(now, this.hosts())))
      const delay = Math.max(0, ...cars.map(({ motion }) => motion.delay))
      const company = { cars: this.cars.size + 1, delay }
      const due = this.guessing.due(state, this.nearest, awaited, company)
      if (!due && !hits.length) return
      if (this.onFrame(joinFrames(writeCarFrame(state), hits))) this.guessing.told(state)
      return
    }
    const frame = writeCarFrame(state)
    const recent = now - this.sentAt < friendLayout.repeat
    if (this.sent && recent && samePose(this.sent, frame)) return
    this.sent = frame
    this.sentAt = now
    this.onFrame(frame)
  }
}
