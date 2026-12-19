import * as THREE from 'three'
import type { FenceBreak } from './fence-damage'
import { clutterTones, fenceLayout, gateLeafRise, stump } from './fences'
import { worldZ } from './origin'
import { type Particles, particleKind } from './particles'

export const debrisLayout = {
  capacity: 120,
  gravity: 9.81,
  bounce: 0.28,
  scuff: 0.45,
  roll: 2.6,
  level: 5,
  rest: { speed: 0.12, spin: 0.25, hold: 0.4 },
  reanchor: 600,
  carry: [0.3, 0.7],
  lift: [1.2, 3.4],
  spin: 7,
  splinters: { rail: 34, wire: 10, gate: 16 },
}

export interface Tumbling {
  resting: boolean
  still: number
  x: number
  y: number
  s: number
  vx: number
  vy: number
  vs: number
  spin: THREE.Vector3
  turn: THREE.Quaternion
  size: THREE.Vector3
}

interface Piece extends Tumbling {
  live: boolean
}

export interface DebrisGround {
  height(x: number, s: number): number
}

export interface DebrisWheel {
  x: number
  s: number
  ground: number
  contact: boolean
}

export interface DebrisCar {
  x: number
  y: number
  s: number
  yaw: number
  velocityX: number
  velocityS: number
  front: number
  rear: number
  halfWidth: number
  wheels: readonly DebrisWheel[]
}

export const carContact = {
  clearance: 0.16,
  height: 1.45,
  bounce: 0.3,
  lift: 0.35,
  tyre: 0.17,
  tyreHeight: 0.7,
  wake: 0.4,
}

export class Tumbler {
  private step = new THREE.Quaternion()
  private level = new THREE.Quaternion()
  private axis = new THREE.Vector3()
  private up = new THREE.Vector3(0, 1, 0)
  private basis = new THREE.Matrix4()

  radius(piece: Tumbling) {
    return Math.max(piece.size.x, piece.size.y, piece.size.z) * 0.35
  }

  touched(piece: Tumbling, car: DebrisCar | null) {
    if (!car) return false
    const reach = Math.max(car.front, car.rear) + this.radius(piece) + 0.5
    if (
      Math.abs(piece.x - car.x) > reach + car.halfWidth ||
      Math.abs(piece.s - car.s) > reach + car.halfWidth
    )
      return false
    return (
      Math.hypot(car.velocityX, car.velocityS) > carContact.wake || this.inside(piece, car) !== null
    )
  }

  advance(piece: Tumbling, step: number, ground: DebrisGround, car: DebrisCar | null) {
    const { gravity, bounce, scuff, roll, rest } = debrisLayout
    let knock = 0
    if (car && this.push(piece, car)) piece.resting = false
    if (piece.resting) return knock
    const elements = this.basis.elements
    piece.vy -= gravity * step
    piece.x += piece.vx * step
    piece.y += piece.vy * step
    piece.s += piece.vs * step
    const angle = piece.spin.length() * step
    if (angle > 1e-6) {
      this.axis.copy(piece.spin).normalize()
      this.step.setFromAxisAngle(this.axis, angle)
      piece.turn.premultiply(this.step).normalize()
    }
    this.basis.makeRotationFromQuaternion(piece.turn)
    const reach =
      Math.abs(elements[1] ?? 0) * piece.size.x * 0.5 +
      Math.abs(elements[5] ?? 0) * piece.size.y * 0.5 +
      Math.abs(elements[9] ?? 0) * piece.size.z * 0.5
    const floor = ground.height(piece.x, piece.s) + reach
    if (piece.y <= floor) {
      piece.y = floor
      if (piece.vy < 0) {
        knock = -piece.vy
        piece.vy = -piece.vy * bounce
        if (piece.vy < 0.4) piece.vy = 0
        piece.vx *= 1 - scuff
        piece.vs *= 1 - scuff
        piece.spin.multiplyScalar(1 - scuff)
      }
      const drag = Math.exp(-roll * step)
      piece.vx *= drag
      piece.vs *= drag
      piece.spin.multiplyScalar(drag)
      this.settle(piece, step)
      const moving = Math.hypot(piece.vx, piece.vy, piece.vs)
      if (moving < rest.speed && piece.spin.length() < rest.spin) {
        piece.still += step
        if (piece.still > rest.hold) {
          piece.resting = true
          piece.vx = piece.vy = piece.vs = 0
        }
      } else piece.still = 0
    }
    return knock
  }

  inside(piece: Tumbling, car: DebrisCar) {
    const radius = this.radius(piece)
    const height = piece.y - car.y
    if (height > carContact.height + radius || height < carContact.clearance - radius) return null
    const cos = Math.cos(car.yaw)
    const sin = Math.sin(car.yaw)
    const dx = piece.x - car.x
    const ds = piece.s - car.s
    const across = dx * cos + ds * sin
    const along = -dx * sin + ds * cos
    const side = car.halfWidth + radius - Math.abs(across)
    const ahead = car.front + radius - along
    const behind = along + car.rear + radius
    if (side <= 0 || ahead <= 0 || behind <= 0) return null
    let depth = side
    let localX = Math.sign(across) || 1
    let localS = 0
    if (ahead < depth) {
      depth = ahead
      localX = 0
      localS = 1
    }
    if (behind < depth) {
      depth = behind
      localX = 0
      localS = -1
    }
    return { depth, normalX: localX * cos - localS * sin, normalS: localX * sin + localS * cos }
  }

  private push(piece: Tumbling, car: DebrisCar) {
    let moved = false
    const body = this.inside(piece, car)
    if (body) {
      this.shove(piece, body.normalX, body.normalS, body.depth, car)
      moved = true
    }
    const radius = this.radius(piece)
    for (const wheel of car.wheels) {
      if (!wheel.contact || piece.y - wheel.ground > carContact.tyreHeight + radius) continue
      const dx = piece.x - wheel.x
      const ds = piece.s - wheel.s
      const distance = Math.hypot(dx, ds)
      const depth = carContact.tyre + radius - distance
      if (depth <= 0) continue
      const normalX = distance > 1e-4 ? dx / distance : Math.cos(car.yaw)
      const normalS = distance > 1e-4 ? ds / distance : Math.sin(car.yaw)
      this.shove(piece, normalX, normalS, depth, car)
      moved = true
    }
    return moved
  }

  private shove(piece: Tumbling, normalX: number, normalS: number, depth: number, car: DebrisCar) {
    piece.x += normalX * depth
    piece.s += normalS * depth
    const closing = (piece.vx - car.velocityX) * normalX + (piece.vs - car.velocityS) * normalS
    if (closing >= 0) return
    const kick = -(1 + carContact.bounce) * closing
    piece.vx += normalX * kick
    piece.vs += normalS * kick
    piece.vy = Math.max(piece.vy, kick * carContact.lift)
    piece.spin.x += (Math.random() - 0.5) * kick * 2
    piece.spin.y += (Math.random() - 0.5) * kick * 2
    piece.spin.z += (Math.random() - 0.5) * kick * 2
    piece.still = 0
  }

  private settle(piece: Tumbling, step: number) {
    const elements = this.basis.elements
    let best = 0
    let lean = 0
    for (let axis = 0; axis < 3; axis++) {
      const upward = Math.abs(elements[axis * 4 + 1] ?? 0)
      const thin = axis === 0 ? piece.size.x : axis === 1 ? piece.size.y : piece.size.z
      const score = upward / Math.max(0.01, thin)
      if (score > lean) {
        lean = score
        best = axis
      }
    }
    this.axis.set(elements[best * 4] ?? 0, elements[best * 4 + 1] ?? 0, elements[best * 4 + 2] ?? 0)
    if (this.axis.y < 0) this.axis.negate()
    this.level.setFromUnitVectors(this.axis, this.up).multiply(piece.turn)
    piece.turn.slerp(this.level, Math.min(1, debrisLayout.level * step))
  }
}

const wood = new THREE.Color()
const splinter = new THREE.Color()
const dust = new THREE.Color('#b9ad97')

export class FenceDebris {
  mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>
  private pieces: Piece[]
  private cursor = 0
  private anchor = Number.NaN
  private course = ''
  private matrix = new THREE.Matrix4()
  private place = new THREE.Vector3()
  private up = new THREE.Vector3(0, 1, 0)
  private tumbler = new Tumbler()
  private live = 0

  constructor() {
    const { capacity } = debrisLayout
    this.mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }),
      capacity,
    )
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.setColorAt(0, wood.setRGB(1, 1, 1))
    this.pieces = Array.from({ length: capacity }, () => ({
      live: false,
      resting: true,
      still: 0,
      x: 0,
      y: 0,
      s: 0,
      vx: 0,
      vy: 0,
      vs: 0,
      spin: new THREE.Vector3(),
      turn: new THREE.Quaternion(),
      size: new THREE.Vector3(1, 1, 1),
    }))
  }

  get active() {
    return this.live
  }

  sync(course: string) {
    if (course === this.course) return
    this.course = course
    this.clear()
  }

  clear() {
    for (const piece of this.pieces) piece.live = false
    this.cursor = 0
    this.live = 0
    this.mesh.count = 0
  }

  spawn(event: FenceBreak, particles?: Particles | null, seconds = 0) {
    const { span, vx, vs } = event
    if (!Number.isFinite(this.anchor) || Math.abs(event.s - this.anchor) > debrisLayout.reanchor)
      this.reanchor(event.s)
    const dirX = (span.bx - span.ax) / span.length
    const dirS = (span.bs - span.as) / span.length
    const yaw = Math.atan2(dirS, dirX)
    const breakX = span.ax + dirX * span.length * event.share
    const breakS = span.as + dirS * span.length * event.share
    const tone = 0.8 + 0.4 * ((Math.abs(span.key) % 7) / 7)
    if (span.gate) {
      const timber = span.timber
      const tint = timber ? clutterTones.silver : clutterTones.galvanised
      wood.setRGB(tint[0] ?? 0, tint[1] ?? 0, tint[2] ?? 0)
      const middleX = (span.ax + span.bx) / 2
      const middleS = (span.as + span.bs) / 2
      this.add(
        middleX,
        span.ground + gateLeafRise.low + gateLeafRise.span / 2,
        middleS,
        span.length,
        gateLeafRise.span + 0.1,
        timber ? 0.08 : 0.05,
        yaw,
        vx,
        vs,
        wood,
        1.4,
      )
    } else if (span.material === 'wire') {
      wood.setRGB(clutterTones.wire[0], clutterTones.wire[1], clutterTones.wire[2])
      for (const level of fenceLayout.wires)
        for (let end = 0; end < 2; end++) {
          const from = end ? event.share : 0
          const to = end ? 1 : event.share
          const piece = (to - from) * span.length
          if (piece < 0.2) continue
          const middle = (from + to) / 2
          this.add(
            span.ax + dirX * span.length * middle,
            span.ground + level,
            span.as + dirS * span.length * middle,
            piece,
            fenceLayout.wire * 1.6,
            fenceLayout.wire * 1.6,
            yaw,
            vx * 0.25,
            vs * 0.25,
            wood,
            0.3,
          )
        }
    } else {
      const base = clutterTones.wood
      wood.setRGB((base[0] ?? 0) * tone, (base[1] ?? 0) * tone, (base[2] ?? 0) * tone)
      for (const level of fenceLayout.rails)
        for (let end = 0; end < 2; end++) {
          const jag = (Math.random() - 0.5) * 0.3
          const cut = Math.min(0.92, Math.max(0.08, event.share + jag))
          const from = end ? cut : 0
          const to = end ? 1 : cut
          const piece = (to - from) * span.length
          if (piece < 0.15) continue
          const middle = (from + to) / 2
          this.add(
            span.ax + dirX * span.length * middle,
            span.ground + level,
            span.as + dirS * span.length * middle,
            piece,
            fenceLayout.rail.height,
            fenceLayout.rail.depth,
            yaw + (Math.random() - 0.5) * 0.2,
            vx,
            vs,
            wood,
            1,
          )
        }
      for (const bay of event.snapped) {
        const end = bay === span.bay ? 0 : 1
        const postX = end ? span.bx : span.ax
        const postS = end ? span.bs : span.as
        const length = fenceLayout.post.height - stump.height
        this.add(
          postX,
          span.ground + stump.height + length / 2,
          postS,
          fenceLayout.post.width,
          length,
          fenceLayout.post.width,
          yaw,
          vx * 0.8,
          vs * 0.8,
          wood,
          1.1,
        )
      }
      for (let chip = 0; chip < 3; chip++)
        this.add(
          breakX + (Math.random() - 0.5) * 0.4,
          span.ground + 0.4 + Math.random() * 0.5,
          breakS + (Math.random() - 0.5) * 0.4,
          0.18 + Math.random() * 0.25,
          0.04,
          0.03,
          Math.random() * Math.PI,
          vx,
          vs,
          wood,
          1.6,
        )
    }
    if (particles) this.splinters(event, breakX, breakS, particles, seconds)
  }

  private splinters(
    event: FenceBreak,
    x: number,
    s: number,
    particles: Particles,
    seconds: number,
  ) {
    const { span, vx, vs } = event
    const count =
      debrisLayout.splinters[span.gate ? 'gate' : span.material === 'wire' ? 'wire' : 'rail']
    const base = span.material === 'wire' ? clutterTones.wire : clutterTones.wood
    const z = worldZ(s)
    for (let index = 0; index < count; index++) {
      const lift = 0.3 + Math.random() * 0.7
      const carry = 0.3 + Math.random() * 0.6
      const light = 1.2 + Math.random() * 1.4
      splinter.setRGB((base[0] ?? 0) * light, (base[1] ?? 0) * light, (base[2] ?? 0) * light)
      particles.emit(
        particleKind.drop,
        x + (Math.random() - 0.5) * 0.6,
        span.ground + lift,
        z + (Math.random() - 0.5) * 0.6,
        vx * carry + (Math.random() - 0.5) * 4,
        1 + Math.random() * 4,
        -vs * carry + (Math.random() - 0.5) * 4,
        0.5 + Math.random() * 0.7,
        0.012 + Math.random() * 0.02,
        0,
        lift,
        splinter,
        0.95,
        seconds,
      )
    }
    for (let puff = 0; puff < 6; puff++)
      particles.emit(
        particleKind.dust,
        x + (Math.random() - 0.5) * 1.2,
        span.ground + 0.3,
        z + (Math.random() - 0.5) * 1.2,
        vx * 0.15 + (Math.random() - 0.5),
        0.4 + Math.random() * 0.6,
        -vs * 0.15 + (Math.random() - 0.5),
        1.4 + Math.random(),
        0.5 + Math.random() * 0.4,
        1.2,
        0.3,
        dust,
        0.35,
        seconds,
      )
  }

  private add(
    x: number,
    y: number,
    s: number,
    length: number,
    height: number,
    depth: number,
    yaw: number,
    vx: number,
    vs: number,
    tone: THREE.Color,
    toss: number,
  ) {
    const { capacity, carry, lift, spin } = debrisLayout
    const index = this.cursor
    this.cursor = (index + 1) % capacity
    const piece = this.pieces[index] as Piece
    if (!piece.live) this.live++
    piece.live = true
    piece.resting = false
    piece.still = 0
    piece.x = x
    piece.y = y
    piece.s = s
    const share = (carry[0] ?? 0.5) + Math.random() * ((carry[1] ?? 0.8) - (carry[0] ?? 0.5))
    piece.vx = vx * share + (Math.random() - 0.5) * 2 * toss
    piece.vs = vs * share + (Math.random() - 0.5) * 2 * toss
    piece.vy = ((lift[0] ?? 1) + Math.random() * ((lift[1] ?? 3) - (lift[0] ?? 1))) * toss
    piece.spin.set(
      (Math.random() - 0.5) * spin * toss,
      (Math.random() - 0.5) * spin * toss,
      (Math.random() - 0.5) * spin * toss,
    )
    piece.size.set(length, height, depth)
    piece.turn.setFromAxisAngle(this.up, yaw)
    this.mesh.setColorAt(index, tone)
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    this.mesh.count = Math.max(this.mesh.count, index + 1)
    this.write(index, piece)
  }

  private reanchor(s: number) {
    this.anchor = s
    this.mesh.position.z = -s
    this.mesh.updateMatrix()
    for (let index = 0; index < this.pieces.length; index++) {
      const piece = this.pieces[index] as Piece
      if (piece.live) this.write(index, piece)
    }
  }

  private write(index: number, piece: Piece) {
    this.place.set(piece.x, piece.y, this.anchor - piece.s)
    this.matrix.compose(this.place, piece.turn, piece.size)
    this.mesh.setMatrixAt(index, this.matrix)
    this.mesh.instanceMatrix.needsUpdate = true
  }

  update(dt: number, ground: DebrisGround, car: DebrisCar | null = null) {
    if (!this.live || dt <= 0) return
    const step = Math.min(dt, 1 / 30)
    for (let index = 0; index < this.pieces.length; index++) {
      const piece = this.pieces[index] as Piece
      if (!piece.live) continue
      if (piece.resting && !this.tumbler.touched(piece, car)) continue
      this.tumbler.advance(piece, step, ground, car)
      this.write(index, piece)
    }
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
