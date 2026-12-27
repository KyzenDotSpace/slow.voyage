import * as THREE from 'three'
import { type CarState, carFlags, samePose, writeCarFrame } from '../rooms/car-frame'
import type { Player } from '../rooms/protocol'
import { gapWords } from '../rooms/room-words'
import { bodyFootprint, bodyFor } from './car-bodies'
import { dressVehicle } from './coachwork'
import type { Footprint } from './collision'
import { contactPatch, contactShade, contactShadow } from './contact-shadow'
import type { RoadEngine } from './engine'
import type { RoadUser } from './following'
import { FriendMotion } from './friend-motion'
import { createVehicleModel, positionVehicle, type VehicleModel } from './model'
import { finishPaint, paintFinish } from './paint'
import { roadCoordinates } from './road'
import { Suspension } from './suspension'
import { type CarBox, leaderAmong, strikeCar, type TrafficBody } from './traffic'
import type { TrafficVoice } from './traffic-sound'
import { vehicleMetrics } from './vehicles'
import { styleWheels } from './wheel-styling'
import { angleDifference, clamp, type Settings } from './world'

export const friendLayout = {
  every: { near: 0.05, far: 0.2 },
  near: 200,
  far: 60,
  seen: 900,
  shaded: 120,
  named: 500,
  heard: 90,
  voices: 2,
  tagLift: 0.6,
  gap: 14,
} as const

type FriendUser = RoadUser & CarBox & { lane: number }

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
  readonly motion = new FriendMotion()
  readonly shade = contactShadow()
  readonly tag = document.createElement('span')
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
  }
  model: VehicleModel | null = null
  chassis: Suspension
  footprint: Footprint
  wanted = 0

  constructor(
    readonly seat: number,
    public name: string,
    public settings: Settings,
    engine: RoadEngine,
  ) {
    this.tag.className = 'friend-tag'
    this.shade.visible = false
    this.chassis = new Suspension(engine.world, settings.vehicle, bodyFor(settings))
    this.footprint = bodyFootprint(settings)
  }

  get present() {
    return this.model !== null && this.motion.known && !this.motion.away
  }
}

export class Friends {
  readonly group = new THREE.Group()
  readonly voices: TrafficVoice[] = []
  readonly marks: { x: number; s: number; color: string }[] = []
  onFrame: ((frame: Uint8Array<ArrayBuffer>) => void) | null = null
  contact = true
  private readonly cars = new Map<number, FriendCar>()
  private readonly tags = document.createElement('div')
  private readonly users: FriendUser[] = []
  private readonly point = new THREE.Vector3()
  private readonly turn = new THREE.Quaternion()
  private sent: Uint8Array | null = null
  private wait = 0
  private nearest = Number.POSITIVE_INFINITY
  private flags = 0

  constructor(private readonly engine: RoadEngine) {
    this.tags.className = 'friend-tags'
    this.tags.setAttribute('aria-hidden', 'true')
    engine.canvas.after(this.tags)
    engine.scene.add(this.group)
  }

  welcome(players: readonly (Omit<Player, 'look'> & { look: Settings; state: CarState | null })[]) {
    for (const seat of [...this.cars.keys()])
      if (!players.some((player) => player.seat === seat)) this.leave(seat)
    for (const { seat, name, look, state } of players) {
      this.look(seat, name, look)
      if (state) this.receive(seat, state)
    }
    this.announce()
  }

  announce() {
    this.sent = null
    this.send()
  }

  standing(seat: number) {
    const car = this.cars.get(seat)
    if (!car?.present) return null
    const { s, speed } = car.motion.shown
    return { ahead: s - this.engine.physics.s, speed }
  }

  look(seat: number, name: string, settings: Settings) {
    let car = this.cars.get(seat)
    const before = car?.settings
    if (!car) {
      car = new FriendCar(seat, name, settings, this.engine)
      this.cars.set(seat, car)
      this.group.add(car.shade)
      this.tags.append(car.tag)
    }
    car.name = car.tag.textContent = name
    car.settings = settings
    car.tag.style.setProperty('--paint', settings.color)
    if (car.model && before && lookFields.every((field) => before[field] === settings[field]))
      finishPaint(car.model.body, settings.color)
    else void this.build(car).catch(() => {})
  }

  receive(seat: number, state: CarState) {
    this.cars.get(seat)?.motion.receive(state, performance.now() / 1000)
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

  collide(body: TrafficBody, footprint: Footprint) {
    if (!this.contact) return
    const mass = vehicleMetrics[this.engine.settings.vehicle].mass
    for (const car of this.cars.values())
      if (car.present)
        strikeCar(body, footprint, car.user, mass, vehicleMetrics[car.settings.vehicle].mass)
  }

  roadUsers(): readonly FriendUser[] {
    return this.users
  }

  leaderFor(body: TrafficBody, footprint: Footprint) {
    return leaderAmong(this.engine.world, this.users, body, footprint)
  }

  relight() {
    for (const { model } of this.cars.values())
      if (model) this.engine.reflect(model.group, this.engine.scene.environment, null)
  }

  frame(dt: number, elapsed: number, flags: number) {
    const now = performance.now() / 1000
    this.users.length = this.marks.length = 0
    this.nearest = Number.POSITIVE_INFINITY
    this.flags = flags
    for (const car of this.cars.values()) this.place(car, dt, now)
    this.group.updateMatrixWorld(true)
    this.listen()
    this.wait -= elapsed
    if (this.wait <= 0) {
      const { near, far } = friendLayout.every
      this.wait = Math.max(0, this.wait + (this.nearest < friendLayout.near ? near : far))
      this.send()
    }
  }

  dispose() {
    for (const seat of [...this.cars.keys()]) this.leave(seat)
    this.group.removeFromParent()
    this.tags.remove()
    this.users.length = this.marks.length = this.voices.length = 0
  }

  private async build(car: FriendCar) {
    const { engine } = this
    const { settings } = car
    const wanted = ++car.wanted
    const model = createVehicleModel(settings, engine.software)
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
      if (!engine.software) await engine.compileAside(model.group).catch(() => {})
    }
    if (car.wanted !== wanted || engine.disposed) return model.dispose()
    this.drop(car)
    const body = dressed ? bodyFor(settings) : null
    car.chassis = new Suspension(engine.world, settings.vehicle, body)
    car.footprint = bodyFootprint(settings)
    car.model = model
    finishPaint(model.body, car.settings.color)
    this.group.add(model.group)
  }

  private drop(car: FriendCar) {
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
    if (!model || !car.present) return
    const centre = (footprint.front - footprint.rear) / 2
    const user = car.user
    user.x = pose.x - Math.sin(pose.yaw) * centre
    user.along = pose.s + Math.cos(pose.yaw) * centre
    user.yaw = pose.yaw
    user.speed = pose.speed
    user.halfWidth = footprint.halfWidth
    user.halfLength = (footprint.front + footprint.rear) / 2
    const road = roadCoordinates(engine.world, user.x, user.along)
    user.s = road.s
    user.offset = user.lane = road.distance
    user.direction = Math.abs(angleDifference(pose.yaw, road.road.yaw)) < Math.PI / 2 ? 1 : -1
    this.users.push(user)
    this.marks.push({ x: pose.x, s: pose.s, color: settings.color })
    if (!seen) {
      tag.hidden = true
      return
    }
    for (const wheel of car.chassis.wheels) {
      wheel.steering = wheel.front ? pose.steering : 0
      wheel.rotation -=
        (pose.speed * dt) /
        (car.chassis.dimensions(wheel.front)?.radius ?? car.chassis.metrics.wheelRadius)
    }
    model.body.envMapIntensity = engine.shadedPaint(paintFinish.chase)
    positionVehicle(model, pose, settings.vehicle, dt, 0, 0, car.chassis.metrics)
    model.update(
      car.chassis.wheels,
      (motion.flags & carFlags.braking) !== 0,
      (motion.flags & carFlags.lamps) !== 0,
      pose.speed,
      0,
      1,
      dt,
    )
    if (!shade.visible) return
    const outline = shade.geometry.getAttribute('position')
    const patch = contactPatch(engine.world, pose, footprint, outline.array as Float32Array)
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
  }

  private listen() {
    const player = this.engine.physics
    const sin = Math.sin(player.yaw)
    const cos = Math.cos(player.yaw)
    this.voices.length = 0
    for (const [id, car] of this.users.entries()) {
      const dx = car.x - player.x
      const ds = car.along - player.s
      const distance = Math.hypot(dx, ds)
      if (distance > friendLayout.heard) continue
      const closing =
        -(
          (sin * player.speed - Math.sin(car.yaw) * car.speed) * dx +
          (Math.cos(car.yaw) * car.speed - cos * player.speed) * ds
        ) / Math.max(1, distance)
      const ahead = -sin * dx + cos * ds
      const aside = cos * dx + sin * ds
      this.voices.push({
        id,
        distance,
        closing,
        pan: clamp(aside / (Math.abs(ahead) + 4), -1, 1),
        speed: Math.abs(car.speed),
        pitch: 1,
        load: 0,
      })
    }
    this.voices.sort((a, b) => a.distance - b.distance)
    this.voices.length = Math.min(this.voices.length, friendLayout.voices)
  }

  private send() {
    if (!this.onFrame || !this.cars.size) return
    const { x, s, y, yaw, pitch, roll, speed, steering, yawRate } = this.engine.physics
    const frame = writeCarFrame({
      time: performance.now() / 1000,
      x,
      s,
      y,
      yaw,
      pitch,
      roll,
      speed,
      steering,
      yawRate,
      flags: this.flags,
    })
    if (this.sent && samePose(this.sent, frame)) return
    this.sent = frame
    this.onFrame(frame)
  }
}
