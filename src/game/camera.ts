import * as THREE from 'three'
import { bodyFootprint } from './car-bodies'
import { insideBore } from './crossings'
import type { Director } from './director'
import { bodySlip } from './drift'
import { doorEye, driverEye, hoodEye } from './driver-eye'
import type { ControllerLook } from './gamepad'
import { isLoftVehicle, loftVehicles } from './loft-vehicles'
import { antilockDump } from './tires'
import { vehicleMetrics } from './vehicles'
import { angleDifference, type CameraMode, clamp, damp, type Vehicle, type World } from './world'

export function seated(mode: CameraMode) {
  return mode === 'bonnet' || mode === 'door' || mode === 'cockpit'
}

interface CameraSubject {
  x: number
  y: number
  s: number
  yaw: number
  speed: number
  pitch?: number
  roll?: number
  boosting?: boolean
  verticalSpeed?: number
  pitchRate?: number
  rollRate?: number
  offroad?: boolean
  lateralSpeed?: number
  antilockPhase?: number
  driveline?: { surge: number }
  suspension?: { wheels: readonly { contact: boolean; onRoad: boolean }[] }
}

export const shuntNod = { pitch: 0.003, outside: 0.6 }
export const antilockJudder = { pitch: 0.0026, roll: 0.0008, outside: 0.45, speed: 8 }

export function judder(phase: number | undefined, speed: number) {
  if (phase === undefined) return 0
  return (antilockDump(phase) - 1 / 3) * clamp(Math.abs(speed) / antilockJudder.speed, 0, 1)
}

export const cameraRush = { fov: 3.2, fastShare: 0.4, distance: 0.12, rise: 1.65, fall: 0.8 }
export const cameraReach = { fastest: 90 }
export const cameraSlope = { road: 0.1 }
export const cockpitWidening = 0.35
export const hoodView = { fov: 56 }
export const doorView = { fov: 92 }
export const cinematicFraming = {
  upright: 0.4,
  lead: 2,
  fits: 4.6,
  retreat: 0.14,
} as const
export const chaseFraming = {
  fov: 60,
  widening: 9,
  reach: 1.12,
  fallback: { calm: 0.003, moving: 0.004 },
  dropping: { from: 8, full: 58 },
}
export const chaseStance: Record<Vehicle, { low: number; drop: number }> = {
  touring: { low: 0.96, drop: 0.1 },
  roadster: { low: 0.95, drop: 0.14 },
  hatchback: { low: 1, drop: 0.05 },
  supercar: { low: 0.97, drop: 0.1 },
  pickup: { low: 1, drop: 0.05 },
  motorcycle: { low: 1, drop: 0.06 },
  bus: { low: 1, drop: 0.05 },
}
export const cameraSway = {
  side: 0.035,
  sideLimit: 0.3,
  sideEase: 3.5,
  rise: 0.06,
  riseLimit: 0.25,
  sinkLimit: 0.12,
  riseEase: 6,
  climbEase: 1.4,
  fastestClimb: 20,
}
export const cameraSwing = { share: 0.6, most: 0.8, slowest: 3, span: 3 }
export const cameraReverse = { from: 0.5, follow: 3, backing: 1.3, ease: 2.5 }
export const impactShake = { pitch: 0.025, roll: 0.035 }
export const cameraFeel = {
  lean: 0.0032,
  leanLimit: 0.04,
  dive: 0.0045,
  diveLimit: 0.045,
  push: 3,
  poiseFrom: 25,
  poiseSpan: 45,
  poiseShare: 0.2,
  settle: 5,
}

export const roadShake = {
  quick: 110,
  slow: 25,
  heave: 0.018,
  pitch: 0.011,
  roll: 0.008,
  limit: 0.004,
  offroad: 1.6,
  seated: 0.5,
  wear: { fresh: 0.7, worn: 1, broken: 1.4 },
} as const

export class RoadShake {
  private quick = [0, 0, 0]
  private slow = [0, 0, 0]
  pitch = 0
  roll = 0

  reset() {
    this.quick.fill(0)
    this.slow.fill(0)
    this.pitch = this.roll = 0
  }

  update(subject: CameraSubject, dt: number, roughness: number) {
    if (dt <= 0) return
    const signals = [subject.verticalSpeed ?? 0, subject.pitchRate ?? 0, subject.rollRate ?? 0]
    const band = signals.map((signal, index) => {
      const quick = damp(this.quick[index] ?? 0, signal, roadShake.quick, dt)
      const slow = damp(this.slow[index] ?? 0, signal, roadShake.slow, dt)
      this.quick[index] = quick
      this.slow[index] = slow
      return quick - slow
    })
    const [heave = 0, pitch = 0, roll = 0] = band
    const gain = roughness * (subject.offroad ? roadShake.offroad : 1)
    const limit = roadShake.limit * Math.max(1, gain)
    this.pitch = clamp((heave * roadShake.heave + pitch * roadShake.pitch) * gain, -limit, limit)
    this.roll = clamp(roll * roadShake.roll * gain, -limit, limit)
  }
}

export const roadGrain = {
  tarmac: 0.00022,
  wearing: 3.2,
  dirt: 0.0013,
  buildup: 25,
  slowest: 7,
  fastest: 12,
  second: 1.4,
  roll: 0.6,
  ease: 6,
  seated: 0.7,
} as const

export function grainStrength(speed: number, tarmac: number, dirt: number, roughness: number) {
  return (
    (tarmac * roadGrain.tarmac * roughness ** roadGrain.wearing + dirt * roadGrain.dirt) *
    (1 - Math.exp(-Math.abs(speed) / roadGrain.buildup))
  )
}

export class RoadGrain {
  private tarmac = 0
  private dirt = 0
  private phase = 0
  private fresh = true
  pitch = 0
  roll = 0

  reset() {
    this.phase = this.tarmac = this.dirt = 0
    this.pitch = this.roll = 0
    this.fresh = true
  }

  update(subject: CameraSubject, dt: number, roughness: number) {
    if (dt <= 0) return
    let tarmac = subject.offroad ? 0 : 1
    let dirt = 1 - tarmac
    const wheels = subject.suspension?.wheels
    if (wheels?.length) {
      tarmac = dirt = 0
      for (const wheel of wheels) {
        if (!wheel.contact) continue
        if (wheel.onRoad) tarmac += 1 / wheels.length
        else dirt += 1 / wheels.length
      }
    }
    this.tarmac = this.fresh ? tarmac : damp(this.tarmac, tarmac, roadGrain.ease, dt)
    this.dirt = this.fresh ? dirt : damp(this.dirt, dirt, roadGrain.ease, dt)
    this.fresh = false
    const strength = grainStrength(subject.speed, this.tarmac, this.dirt, roughness)
    const pace = 1 - Math.exp(-Math.abs(subject.speed) / roadGrain.buildup)
    const beat = roadGrain.slowest + (roadGrain.fastest - roadGrain.slowest) * pace
    this.phase = (this.phase + beat * dt) % 1000
    const turn = this.phase * Math.PI * 2
    this.pitch = (strength * (Math.sin(turn) + Math.sin(turn * roadGrain.second + 1.7))) / 2
    this.roll =
      (strength *
        roadGrain.roll *
        (Math.sin(turn * 0.83 + 0.6) + Math.sin(turn * roadGrain.second * 0.91 + 2.9))) /
      2
  }
}

export function chaseDrop(speed: number, vehicle: Vehicle) {
  const { from, full } = chaseFraming.dropping
  const fast = clamp((Math.abs(speed) - from) / (full - from), 0, 1)
  return chaseStance[vehicle].drop * fast * fast * (3 - 2 * fast)
}

export function poise(speed: number) {
  const fast = clamp((Math.abs(speed) - cameraFeel.poiseFrom) / cameraFeel.poiseSpan, 0, 1)
  return 1 - (1 - cameraFeel.poiseShare) * fast * fast * (3 - 2 * fast)
}

export type CameraFraming = { mode: CameraMode; yaw: number; pitch: number; zoom: number }

export class DrivingCamera {
  yaw = 0
  pitch = 0
  zoom = 1
  rush = 0
  rear = false
  motion = 1
  impact = 0
  frozen = false
  roughness = 1
  readonly shake = new RoadShake()
  readonly grain = new RoadGrain()
  mount: THREE.Object3D | null = null
  hood: { x: number; y: number; z: number } | null = null
  director: Director | null = null
  private lean = 0
  private dive = 0
  private push = 0
  private clock = 0
  private lastYaw = 0
  private lastSpeed = 0
  private lastHeight = 0
  private sway = 0
  private float = 0
  private climb = 0
  private climbing = 0
  private rising = false
  private heading = 0
  private grade = 0
  private backing = 0
  private ready = false
  private mode: CameraMode = 'cinematic'
  private anchor = new THREE.Vector3()
  private pivot = new THREE.Vector3()
  private position = new THREE.Vector3()
  readonly target = new THREE.Vector3()
  private forward = new THREE.Vector3()
  private side = new THREE.Vector3()
  private rig = new THREE.Matrix4()
  private rigTurn = new THREE.Quaternion()
  private rigScale = new THREE.Vector3()
  private rigAngles = new THREE.Euler(0, 0, 0, 'YXZ')
  private drag: { id: number; x: number; y: number; mode: CameraMode } | null = null
  private controllerLooking = false

  constructor(public camera: THREE.PerspectiveCamera) {}

  snap() {
    this.ready = false
  }

  center() {
    this.yaw = 0
    this.pitch = 0
    this.zoom = 1
    this.cancelDrag()
    this.controllerLooking = false
  }

  framing(): CameraFraming {
    return { mode: this.mode, yaw: this.yaw, pitch: this.pitch, zoom: this.zoom }
  }

  restore(framing: CameraFraming) {
    this.center()
    this.yaw = framing.yaw
    this.pitch = framing.pitch
    this.zoom = framing.zoom
    this.mode = framing.mode
    this.snap()
  }

  beginDrag(id: number, x: number, y: number, mode: CameraMode) {
    if (mode === 'cinematic' || this.drag || !Number.isFinite(x + y)) return false
    this.drag = { id, x, y, mode }
    return true
  }

  moveDrag(id: number, x: number, y: number, width: number, height: number) {
    const drag = this.drag
    if (!drag || drag.id !== id || !Number.isFinite(x + y) || width <= 0 || height <= 0)
      return false
    this.yaw -= ((x - drag.x) / width) * Math.PI * 2
    this.pitch -= ((y - drag.y) / height) * Math.PI
    this.yaw = seated(drag.mode) ? clamp(this.yaw, -1.55, 1.55) : angleDifference(this.yaw, 0)
    this.pitch = clamp(
      this.pitch,
      seated(drag.mode) ? -0.65 : -0.12,
      seated(drag.mode) ? 0.65 : 1.05,
    )
    this.drag = { ...drag, x, y }
    return true
  }

  endDrag(id: number) {
    if (this.drag?.id !== id) return false
    this.cancelDrag()
    return true
  }

  cancelDrag() {
    this.drag = null
  }

  scroll(delta: number, mode: CameraMode) {
    if (mode !== 'chase' || !Number.isFinite(delta)) return false
    this.zoom = clamp(this.zoom * Math.exp(clamp(delta, -1000, 1000) * 0.001), 0.72, 2.6)
    return true
  }

  controllerLook(look: ControllerLook, mode: CameraMode, elapsed: number) {
    this.controllerLooking = false
    if (
      mode === 'cinematic' ||
      this.drag ||
      !Number.isFinite(look.x + look.y + look.zoom + elapsed)
    )
      return
    const dt = clamp(elapsed, 0, 0.05)
    this.controllerLooking = !!(look.x || look.y)
    this.yaw += clamp(look.x, -1, 1) * dt * 1.7
    this.yaw = seated(mode) ? clamp(this.yaw, -1.55, 1.55) : angleDifference(this.yaw, 0)
    this.pitch = clamp(
      this.pitch + clamp(look.y, -1, 1) * dt * 1.2,
      seated(mode) ? -0.65 : -0.12,
      seated(mode) ? 0.65 : 1.05,
    )
    if (mode === 'chase')
      this.zoom = clamp(this.zoom * Math.exp(-clamp(look.zoom, -1, 1) * dt), 0.72, 2.6)
  }

  update(subject: CameraSubject, world: World, mode: CameraMode, elapsed: number) {
    const dt = clamp(Number.isFinite(elapsed) ? elapsed : 0, 0, 0.1)
    const { camera, position, target, forward, side } = this
    const { vehicle } = world.settings
    const metrics = vehicleMetrics[vehicle]
    const bus = vehicle === 'bus'
    const bike = vehicle === 'motorcycle'
    const loft = isLoftVehicle(vehicle) ? loftVehicles[vehicle] : null
    if (mode !== this.mode) {
      this.yaw = 0
      this.pitch = 0
      this.cancelDrag()
      this.snap()
      this.mode = mode
    }
    if (mode === 'director' && this.director) {
      this.directed(subject, world, this.director, dt)
      return
    }
    if (seated(mode) && !this.drag && !this.controllerLooking) {
      this.yaw = damp(this.yaw, 0, 6, dt)
      this.pitch = damp(this.pitch, 0, 6, dt)
    }
    const sliding =
      subject.speed > cameraSwing.slowest && subject.lateralSpeed
        ? clamp((subject.speed - cameraSwing.slowest) / cameraSwing.span, 0, 1) *
          clamp(
            bodySlip({ lateralSpeed: subject.lateralSpeed, speed: subject.speed }),
            -cameraSwing.most,
            cameraSwing.most,
          )
        : 0
    this.backing = this.ready
      ? damp(this.backing, subject.speed < -cameraReverse.from ? 1 : 0, cameraReverse.ease, dt)
      : 0
    const follow =
      cameraReverse.follow + (cameraReverse.backing - cameraReverse.follow) * this.backing
    this.heading +=
      angleDifference(subject.yaw - sliding * cameraSwing.share, this.heading) *
      (this.ready ? 1 - Math.exp(-follow * dt) : 1)
    const heading = seated(mode) ? subject.yaw : this.heading
    const lookahead = seated(mode) ? 25 : 20
    const aheadS = subject.s + Math.cos(subject.yaw) * lookahead
    const aheadSurface = world.surface(
      subject.x - Math.sin(subject.yaw) * lookahead,
      aheadS,
      subject.y,
    )
    const ahead =
      !aheadSurface.onRoad && world.surface(subject.x, subject.s, subject.y).onRoad
        ? world.road(aheadS).y
        : aheadSurface.height
    const grade = clamp((ahead - subject.y) / lookahead, -0.7, 0.7)
    this.grade = this.ready ? damp(this.grade, grade, 4, dt) : grade
    const steep = clamp(Math.abs(this.grade) / cameraSlope.road - 1, 0, 1)
    const roadGrade =
      clamp(this.grade, -cameraSlope.road, cameraSlope.road) * (1 - steep * steep * (3 - 2 * steep))
    const tilt = Math.atan(this.grade) - Math.atan(roadGrade)
    this.rush = damp(
      this.rush,
      subject.boosting ? 1 : 0,
      subject.boosting ? cameraRush.rise : cameraRush.fall,
      dt,
    )
    const turning = this.ready && dt > 0 ? angleDifference(subject.yaw, this.lastYaw) / dt : 0
    const pushing = this.ready && dt > 0 ? (subject.speed - this.lastSpeed) / dt : 0
    const settle = this.frozen ? 0 : dt
    this.swing(subject, turning, settle)
    forward.set(-Math.sin(heading), 0, -Math.cos(heading))
    side.set(Math.cos(heading), 0, -Math.sin(heading))
    position.set(subject.x, subject.y, -subject.s)
    target.copy(position)
    if (seated(mode)) {
      const eye =
        mode === 'cockpit'
          ? driverEye(vehicle, world.settings.bike, world.settings.rightHandDrive)
          : mode === 'door'
            ? doorEye(
                vehicle,
                bodyFootprint(world.settings).halfWidth,
                world.settings.bike,
                world.settings.rightHandDrive,
              )
            : { ...hoodEye(vehicle, world.settings.bike), ...(this.hood ?? {}) }
      if (this.mount) {
        this.mount.updateMatrix()
        this.rig.copy(this.mount.matrix)
      } else
        this.rig.compose(
          position,
          this.rigTurn.setFromEuler(
            this.rigAngles.set(subject.pitch ?? 0, subject.yaw, subject.roll ?? 0, 'YXZ'),
          ),
          this.rigScale.set(1, 1, 1),
        )
      this.rig.decompose(position, this.rigTurn, this.rigScale)
      const body = this.rigAngles.setFromQuaternion(this.rigTurn, 'YXZ')
      const pitch = body.x * eye.pitch + eye.tilt + this.pitch
      const yaw = body.y + this.yaw
      const roll = body.z * eye.roll
      position.set(eye.x, eye.y, eye.z).applyMatrix4(this.rig)
      target.set(
        position.x - Math.sin(yaw) * Math.cos(pitch) * 35,
        position.y + Math.sin(pitch) * 35,
        position.z - Math.cos(yaw) * Math.cos(pitch) * 35,
      )
      camera.position.copy(position)
      camera.rotation.set(pitch, yaw, roll, 'YXZ')
      this.anchor.set(subject.x, subject.y, -subject.s)
    } else if (mode === 'cinematic') {
      const upright = clamp((1 - camera.aspect) / cinematicFraming.upright, 0, 1)
      const { front, rear } = bodyFootprint(world.settings)
      const away =
        1 + upright * cinematicFraming.retreat * Math.max(0, front + rear - cinematicFraming.fits)
      position.addScaledVector(forward, -12 * away).addScaledVector(side, -8 * away)
      position.y += 5.5 * away
      target.addScaledVector(forward, 15 + (cinematicFraming.lead - 15) * upright)
      target.y += 1
    } else {
      const baseDistance = bus
        ? 9 + 2 * clamp(Math.abs(subject.speed) / 32, 0, 1)
        : bike
          ? 3.5 + clamp(Math.abs(subject.speed) / 50, 0, 1)
          : (loft?.chase.distance ?? 4.2) * chaseFraming.reach +
            Math.min(Math.abs(subject.speed), cameraReach.fastest) *
              (chaseFraming.fallback.calm + chaseFraming.fallback.moving * this.motion)
      const distance =
        (baseDistance + cameraRush.distance * this.rush) * Math.max(1, 0.9 / camera.aspect)
      const height =
        (bus ? 4.7 : bike ? 1.8 : (loft?.chase.height ?? 2)) *
        chaseStance[vehicle].low *
        (1 - chaseDrop(subject.speed, vehicle) * this.motion)
      const pitch = 0.3 - clamp(Math.abs(subject.speed) / metrics.maxSpeed, 0, 1) * 0.1
      const slope = (roadGrade * 2) / 3
      target.y += bus
        ? 1 + (3.7 * baseDistance) / (baseDistance + 15)
        : clamp(height + baseDistance * (slope - Math.tan(pitch)), 0.55, height + 1.2)
      const vertical = subject.y + height - target.y
      const radius = Math.hypot(distance, vertical) * this.zoom
      const elevation = clamp(Math.atan2(vertical, distance) + this.pitch, 0.025, 1.25)
      const yaw = heading + this.yaw + (this.rear ? Math.PI : 0)
      position.set(
        target.x + Math.sin(yaw) * radius * Math.cos(elevation),
        target.y + radius * Math.sin(elevation),
        target.z + Math.cos(yaw) * radius * Math.cos(elevation),
      )
    }
    if (mode === 'chase' && this.motion) {
      const across = this.sway * this.motion
      const lift = this.float * this.motion
      position.addScaledVector(side, across)
      position.y += lift
      target.addScaledVector(side, across)
      target.y += lift
    }
    if (!seated(mode)) {
      if (tilt) {
        const pivot = this.pivot.set(subject.x, subject.y, -subject.s)
        position.sub(pivot).applyAxisAngle(side, tilt).add(pivot)
        target.sub(pivot).applyAxisAngle(side, tilt).add(pivot)
      }
      if (this.ready) camera.position.addScaledVector(this.anchor, -1)
      this.anchor.set(subject.x, subject.y, -subject.s)
      if (this.ready) camera.position.add(this.anchor)
      camera.position.lerp(position, this.ready ? 1 - Math.exp(-7 * dt) : 1)
      if (mode === 'chase') {
        let lift = 0
        for (let i = 1; i <= 12; i++) {
          const t = i / 12
          const x = target.x + (camera.position.x - target.x) * t
          const z = target.z + (camera.position.z - target.z) * t
          const y = target.y + (camera.position.y - target.y) * t
          lift = Math.max(lift, (world.surface(x, -z, subject.y).height + 0.35 - y) / t)
        }
        camera.position.y += lift
      } else
        camera.position.y = Math.max(
          camera.position.y,
          world.surface(camera.position.x, -camera.position.z, subject.y).height + 0.35,
        )
      const bore = insideBore(
        world,
        camera.position.x,
        camera.position.y,
        -camera.position.z,
        subject,
      )
      if (bore?.moved) camera.position.set(bore.x, bore.y, -bore.s)
      camera.lookAt(target)
    }
    const fraction = clamp(Math.abs(subject.speed) / metrics.maxSpeed, 0, 1)
    this.lastYaw = subject.yaw
    this.lastSpeed = subject.speed
    this.clock += settle
    if (this.ready) {
      this.shake.update(subject, settle, this.roughness)
      this.grain.update(subject, settle, this.roughness)
    } else {
      this.shake.reset()
      this.grain.reset()
    }
    const riding = mode === 'cinematic' ? 0 : this.motion
    this.lean = damp(
      this.lean,
      clamp(turning * subject.speed * cameraFeel.lean, -cameraFeel.leanLimit, cameraFeel.leanLimit),
      cameraFeel.settle,
      settle,
    )
    this.push = damp(this.push, pushing, cameraFeel.push, settle)
    this.dive = damp(
      this.dive,
      clamp(-this.push * cameraFeel.dive, -cameraFeel.diveLimit, cameraFeel.diveLimit) *
        poise(subject.speed),
      cameraFeel.settle,
      settle,
    )
    if (riding) {
      const cabin = seated(mode) ? 1 : 0.7
      camera.rotateZ(-this.lean * cabin * riding)
      camera.rotateX(-this.dive * cabin * riding)
      const jolt = (seated(mode) ? roadShake.seated : 1) * riding
      const buzz = (seated(mode) ? roadGrain.seated : 1) * riding
      const most =
        roadShake.limit *
        Math.max(1, this.roughness * (subject.offroad ? roadShake.offroad : 1)) *
        riding
      camera.rotateX(clamp(this.shake.pitch * jolt + this.grain.pitch * buzz, -most, most))
      camera.rotateZ(clamp(this.shake.roll * jolt + this.grain.roll * buzz, -most, most))
      const pulse =
        judder(subject.antilockPhase, subject.speed) *
        (seated(mode) ? 1 : antilockJudder.outside) *
        riding
      camera.rotateX(pulse * antilockJudder.pitch)
      camera.rotateZ(pulse * antilockJudder.roll)
      camera.rotateX(
        (subject.driveline?.surge ?? 0) *
          shuntNod.pitch *
          (seated(mode) ? 1 : shuntNod.outside) *
          riding,
      )
    }
    if (this.motion && this.impact > 0.005) {
      camera.rotateX(Math.sin(this.clock * 41 + 1.3) * this.impact * impactShake.pitch)
      camera.rotateZ(Math.sin(this.clock * 53) * this.impact * impactShake.roll)
    }
    const framed = mode === 'chase' && !bike && !bus
    const fov =
      (mode === 'door'
        ? doorView.fov
        : mode === 'bonnet' && !bike
          ? hoodView.fov
          : framed
            ? chaseFraming.fov
            : 68) +
      (mode === 'cinematic'
        ? 0
        : ((framed ? chaseFraming.widening : 8) *
            (mode === 'cockpit' ? cockpitWidening : 1) *
            fraction *
            fraction *
            (3 - 2 * fraction) +
            cameraRush.fov *
              this.rush *
              (cameraRush.fastShare + (1 - cameraRush.fastShare) * poise(subject.speed))) *
          (0.26 + 0.74 * this.motion))
    camera.fov = damp(camera.fov, fov, 4, dt)
    camera.updateProjectionMatrix()
    this.ready = true
  }

  private swing(subject: CameraSubject, turning: number, dt: number) {
    if (!this.ready) {
      this.sway = this.float = this.climb = this.climbing = 0
      this.rising = false
    } else if (dt > 0) {
      const { sideLimit, sinkLimit, riseLimit, fastestClimb } = cameraSway
      const climb = clamp((subject.y - this.lastHeight) / dt, -fastestClimb, fastestClimb)
      if (!this.rising) this.climb = this.climbing = climb
      this.rising = true
      this.climb = damp(this.climb, climb, cameraSway.riseEase, dt)
      this.climbing = damp(this.climbing, climb, cameraSway.climbEase, dt)
      this.float = clamp(
        (this.climbing - this.climb) * cameraSway.rise * clamp(Math.abs(subject.speed) / 5, 0, 1),
        -sinkLimit,
        riseLimit,
      )
      this.sway = damp(
        this.sway,
        clamp(turning * subject.speed * cameraSway.side, -sideLimit, sideLimit),
        cameraSway.sideEase,
        dt,
      )
    }
    this.lastHeight = subject.y
  }

  private directed(subject: CameraSubject, world: World, director: Director, dt: number) {
    const { camera } = this
    camera.position.copy(director.position)
    camera.position.y = Math.max(
      camera.position.y,
      world.surface(camera.position.x, -camera.position.z, subject.y).height + 0.35,
    )
    const bore = insideBore(
      world,
      camera.position.x,
      camera.position.y,
      -camera.position.z,
      subject,
    )
    if (bore?.moved) camera.position.set(bore.x, bore.y, -bore.s)
    camera.lookAt(director.target)
    if (this.motion && this.impact > 0.005) {
      camera.rotateX(Math.sin(this.clock * 41 + 1.3) * this.impact * impactShake.pitch)
      camera.rotateZ(Math.sin(this.clock * 53) * this.impact * impactShake.roll)
    }
    camera.fov = director.cut || !this.ready ? director.fov : damp(camera.fov, director.fov, 6, dt)
    camera.updateProjectionMatrix()
    this.heading = subject.yaw
    this.lastYaw = subject.yaw
    this.lastSpeed = subject.speed
    this.lastHeight = subject.y
    this.anchor.set(subject.x, subject.y, -subject.s)
    this.ready = true
  }
}
