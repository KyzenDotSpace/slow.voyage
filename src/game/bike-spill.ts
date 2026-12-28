import * as THREE from 'three'
import {
  boundaryObstacle,
  type FenceSpan,
  type Footprint,
  fenceObstacle,
  type Obstacle,
  railObstacles,
  rideable,
  type Trunk,
  trunkObstacle,
} from './collision'
import type { World } from './world'

export const spillLayout = {
  gravity: 9.81,
  height: 0.62,
  push: 0.9,
  lie: { from: 0.7, to: 1.5, step: 0.01, sink: 0.015, extra: 0.05 },
  bounce: 0.2,
  settle: 0.3,
  sample: 5,
  footing: 0.42,
  glance: 0.35,
  rider: {
    carry: 0.5,
    toss: 1.8,
    aside: 1,
    spin: 2.2,
    friction: 5.5,
    restitution: 0.12,
    calm: 0.15,
    lie: 1.4,
    rest: 0.9,
    footprint: { front: 0.45, rear: 0.45, halfWidth: 0.28 } satisfies Footprint,
    knock: { carry: 0.3, toss: 0.5, aside: 1.6, spin: 0.7 },
  },
  recover: 2.2,
} as const

export interface SpillBody {
  x: number
  s: number
  yaw: number
  speed: number
  lateralSpeed: number
  hitSpeed: number
  trunks: (s: number, x: number) => Iterable<Trunk>
  fences: (s: number, out: FenceSpan[], reach?: number) => void
  world: World
}

export interface Thrown {
  x: number
  y: number
  s: number
  vx: number
  vy: number
  vs: number
  spin: THREE.Vector3
  turn: THREE.Quaternion
  grounded: boolean
  still: number
  heading: number
}

export type SpillPhase = 'upright' | 'falling' | 'down'

const up = new THREE.Vector3(0, 1, 0)
const along = new THREE.Vector3(0, 0, 1)
const step = new THREE.Quaternion()
const aim = new THREE.Quaternion()
const lean = new THREE.Quaternion()
const corner = new THREE.Vector3()
const axis = new THREE.Vector3()

export function lowestAt(outline: readonly THREE.Vector3[], side: number, roll: number) {
  const sin = Math.sin(roll)
  const cos = Math.cos(roll)
  let lowest = 0
  for (const point of outline) lowest = Math.min(lowest, -side * point.x * sin + point.y * cos)
  return lowest
}

export function lieAngle(outline: readonly THREE.Vector3[], side: number) {
  const { from, to, step, sink, extra } = spillLayout.lie
  for (let roll = from; roll <= to; roll += step)
    if (lowestAt(outline, side, roll) < -sink) return Math.min(to, roll + extra)
  return to
}

export class Spill {
  group = new THREE.Group()
  phase: SpillPhase = 'upright'
  side = 1
  roll = 0
  rate = 0
  lift = 0
  rider: Thrown | null = null
  landed = false
  private lie: { left: number; right: number } = {
    left: spillLayout.lie.to,
    right: spillLayout.lie.to,
  }
  private outline: THREE.Vector3[] = []
  private figure: THREE.Object3D | null = null
  private home: {
    parent: THREE.Object3D
    position: THREE.Vector3
    quaternion: THREE.Quaternion
    scale: THREE.Vector3
  } | null = null
  private holder = new THREE.Group()
  private points: THREE.Vector3[] = []
  private spans: FenceSpan[] = []
  private resting = 0

  constructor() {
    this.group.add(this.holder)
    this.holder.visible = false
  }

  get active() {
    return this.phase !== 'upright'
  }

  get ready() {
    return (
      this.phase === 'down' &&
      (!this.rider || this.rider.still >= spillLayout.rider.rest) &&
      this.resting >= spillLayout.recover
    )
  }

  fit(body: THREE.Object3D | null, group: THREE.Object3D, figure: THREE.Object3D | null) {
    this.clear()
    this.figure = figure
    this.outline = []
    if (!body) return
    group.updateWorldMatrix(true, true)
    const inverse = group.matrixWorld.clone().invert()
    body.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const toGroup = inverse.clone().multiply(object.matrixWorld)
      const position = object.geometry.getAttribute('position')
      for (let index = 0; index < position.count; index += spillLayout.sample)
        this.outline.push(
          new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(toGroup),
        )
    })
    const top = this.outline.reduce((most, point) => Math.max(most, point.y), 0)
    this.outline = this.outline.filter((point) => point.y >= top * spillLayout.footing)
    this.lie = { left: lieAngle(this.outline, -1), right: lieAngle(this.outline, 1) }
  }

  get rest() {
    return this.side > 0 ? this.lie.right : this.lie.left
  }

  begin(side: number, tilt: number, body: SpillBody, bike: THREE.Object3D, knock = false) {
    if (this.active) return
    this.phase = 'falling'
    this.side = side
    this.roll = Math.max(0, tilt)
    this.rate = spillLayout.push
    this.landed = false
    this.resting = 0
    this.throw(body, bike, knock)
  }

  private throw(body: SpillBody, bike: THREE.Object3D, knock: boolean) {
    const figure = this.figure
    if (!figure?.parent || !this.group.parent) return
    const { rider } = spillLayout
    bike.updateWorldMatrix(true, true)
    figure.updateWorldMatrix(true, true)
    this.home = {
      parent: figure.parent,
      position: figure.position.clone(),
      quaternion: figure.quaternion.clone(),
      scale: figure.scale.clone(),
    }
    const box = new THREE.Box3().setFromObject(figure)
    const centre = box.getCenter(new THREE.Vector3())
    const local = this.group.worldToLocal(centre.clone())
    const turn = bike.getWorldQuaternion(new THREE.Quaternion())
    this.holder.position.copy(local)
    this.holder.quaternion.copy(turn)
    this.holder.visible = true
    this.holder.updateWorldMatrix(true, false)
    this.holder.attach(figure)
    const inverse = this.holder.matrixWorld.clone().invert()
    this.points = []
    figure.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const toHolder = inverse.clone().multiply(object.matrixWorld)
      const position = object.geometry.getAttribute('position')
      for (let index = 0; index < position.count; index++)
        this.points.push(
          new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(toHolder),
        )
    })
    const away = body.yaw + this.side * spillLayout.glance
    const forwardX = -Math.sin(away)
    const forwardS = Math.cos(away)
    const rightX = Math.cos(away)
    const rightS = Math.sin(away)
    const fling = knock ? rider.knock : rider
    const kept = Math.abs(body.speed)
    const pace = kept + Math.max(0, body.hitSpeed - kept) * fling.carry
    const aside = -this.side * fling.aside
    this.rider = {
      x: local.x,
      y: local.y,
      s: -local.z,
      vx: forwardX * pace + rightX * aside,
      vy: fling.toss,
      vs: forwardS * pace + rightS * aside,
      spin: new THREE.Vector3(-fling.spin, 0, this.side * fling.spin * 0.4),
      turn,
      grounded: false,
      still: 0,
      heading: body.yaw,
    }
  }

  update(dt: number, body: SpillBody) {
    if (!this.active || dt <= 0) return false
    let landed = false
    if (this.phase === 'falling') {
      this.rate += (spillLayout.gravity / spillLayout.height) * Math.sin(this.roll) * dt
      this.roll += this.rate * dt
      if (this.roll >= this.rest) {
        this.roll = this.rest
        if (!this.landed) {
          this.landed = true
          landed = true
        }
        this.rate = -this.rate * spillLayout.bounce
        if (Math.abs(this.rate) < spillLayout.settle) {
          this.rate = 0
          this.phase = 'down'
        }
      }
    }
    this.lift = Math.max(0, -lowestAt(this.outline, this.side, this.roll))
    const moving = Math.hypot(body.speed, body.lateralSpeed) > 0.3
    this.resting = this.phase === 'down' && !moving ? this.resting + dt : 0
    if (this.rider) this.fly(this.rider, dt, body)
    return landed
  }

  pose(bike: THREE.Object3D) {
    if (!this.active) return
    bike.rotation.z = -this.side * this.roll
    bike.position.y += this.lift
  }

  private lowest(turn: THREE.Quaternion) {
    let lowest = 0
    for (const point of this.points)
      lowest = Math.min(lowest, corner.copy(point).applyQuaternion(turn).y)
    return lowest
  }

  private fly(rider: Thrown, dt: number, body: SpillBody) {
    const { rider: layout, gravity } = spillLayout
    rider.vy -= gravity * dt
    rider.x += rider.vx * dt
    rider.y += rider.vy * dt
    rider.s += rider.vs * dt
    const pace = Math.hypot(rider.vx, rider.vs)
    if (pace > 0.2) rider.heading = Math.atan2(-rider.vx, rider.vs)
    this.collide(rider, body)
    const floor = body.world.restingHeight(rider.x, rider.s) - this.lowest(rider.turn)
    rider.grounded = rider.y <= floor + 0.02
    if (rider.y <= floor) {
      rider.y = floor
      rider.vy = rider.vy < -1.5 ? -rider.vy * layout.restitution : Math.max(0, rider.vy)
    }
    if (rider.grounded) {
      const slowed = Math.max(0, pace - layout.friction * dt)
      const keep = pace > 1e-6 ? slowed / pace : 0
      rider.vx *= keep
      rider.vs *= keep
      rider.spin.multiplyScalar(Math.exp(-4 * dt))
    }
    if (rider.spin.lengthSq() > 1e-6) {
      axis.copy(rider.spin)
      const angle = axis.length() * dt
      step.setFromAxisAngle(axis.normalize(), angle)
      rider.turn.premultiply(step)
    }
    const calm = rider.grounded && pace < layout.calm && Math.abs(rider.vy) < 0.3
    rider.still = calm ? rider.still + dt : 0
    if (rider.grounded) {
      aim.setFromAxisAngle(up, rider.heading)
      lean.setFromAxisAngle(along, (-this.side * Math.PI) / 2)
      aim.multiply(lean)
      rider.turn.slerp(aim, Math.min(1, layout.lie * dt))
    }
    if (rider.still >= layout.rest) rider.spin.set(0, 0, 0)
    const settled = body.world.restingHeight(rider.x, rider.s) - this.lowest(rider.turn)
    if (rider.grounded) rider.y = settled
    this.holder.position.set(rider.x, rider.y, -rider.s)
    this.holder.quaternion.copy(rider.turn)
  }

  private collide(rider: Thrown, body: SpillBody) {
    const footprint = spillLayout.rider.footprint
    const pose = { x: rider.x, s: rider.s, yaw: rider.heading }
    const obstacles: Obstacle[] = railObstacles(body.world, pose, footprint)
    for (const trunk of body.trunks(rider.s, rider.x)) {
      if (rideable(trunk, 0.3) || trunk.under !== undefined) continue
      const obstacle = trunkObstacle(pose, footprint, trunk)
      if (obstacle) obstacles.push(obstacle)
    }
    const spans = this.spans
    spans.length = 0
    body.fences(rider.s, spans)
    for (const span of spans) {
      if (body.world.fences.broken(span.key)) continue
      const obstacle = fenceObstacle(pose, footprint, span)
      if (obstacle) obstacles.push(obstacle)
    }
    const boundary = boundaryObstacle(body.world, pose, footprint)
    if (boundary) obstacles.push(boundary)
    const restitution = spillLayout.rider.restitution
    for (const obstacle of obstacles) {
      rider.x -= obstacle.normalX * (obstacle.penetration + 0.001)
      rider.s -= obstacle.normalS * (obstacle.penetration + 0.001)
      const into = rider.vx * obstacle.normalX + rider.vs * obstacle.normalS
      if (into > 0) {
        rider.vx -= (1 + restitution) * into * obstacle.normalX
        rider.vs -= (1 + restitution) * into * obstacle.normalS
      }
    }
  }

  clear() {
    const figure = this.figure
    const home = this.home
    if (figure && home) {
      home.parent.add(figure)
      figure.position.copy(home.position)
      figure.quaternion.copy(home.quaternion)
      figure.scale.copy(home.scale)
    }
    this.home = null
    this.rider = null
    this.holder.visible = false
    this.phase = 'upright'
    this.roll = 0
    this.rate = 0
    this.lift = 0
    this.landed = false
    this.resting = 0
  }
}
