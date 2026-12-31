import * as THREE from 'three'
import type { DriveAudio } from './audio'
import { bodyFootprint, bodyFor, bodyTire, wheelGeometry } from './car-bodies'
import {
  cleanDirt,
  type DirtState,
  dirtLevel,
  dirtTone,
  type GroundTone,
  stepDirt,
  stillConditions,
  surveyGround,
  washDirt,
} from './dirt'
import { engineSoundFor } from './engine-sound'
import { ExhaustVapour, exhaustSeats, type Tip } from './exhaust'
import { ExhaustCrackle } from './exhaust-crackle'
import { exitsForward, frontierLayout, retireLine } from './frontier'
import { type BayCar, liftGeometry, liftReach } from './garage-plan'
import { exhaustJoint, exhaustLayout } from './garage-rig'
import type { GarageJob, GarageSession, GarageStatus, SurfaceHit } from './garage-session'
import { GarageSites } from './garage-sites'
import { type Garage, garageFrame, garageLayout, garageSpot, nearestGarage } from './garages'
import {
  applyGlassFilm,
  applyGrime,
  coverKinds,
  GrimeUniforms,
  grimeVehicle,
  ScreenSpan,
} from './grime'
import { groundSurface } from './ground-grid'
import { landscapeProfiles } from './landscapes'
import { latePart } from './late-part'
import type { VehicleModel } from './model'
import { originAlong } from './origin'
import { tintPaint } from './paint'
import type { CarPhysics, Input } from './physics'
import { engineProfileFor } from './powertrain'
import type { Specimen } from './specimens'
import type { SupercarModel } from './supercars'
import { vehicleMetrics } from './vehicles'
import { restyles, styleSpin, styleWheel, styleWheels } from './wheel-styling'
import type { Settings, Vehicle, World } from './world'

export const tailpipes: Record<SupercarModel, [number, number, number][]> = {
  classic: [
    [-0.22, 0.5, 2.15],
    [-0.07, 0.5, 2.15],
    [0.07, 0.5, 2.15],
    [0.22, 0.5, 2.15],
  ],
  grand: [
    [-0.56, 0.27, 2.16],
    [-0.42, 0.27, 2.16],
    [0.42, 0.27, 2.16],
    [0.56, 0.27, 2.16],
  ],
  longtail: [
    [-0.07, 0.585, 2.76],
    [0.07, 0.585, 2.76],
  ],
  track: [
    [-0.13, 0.45, 2.1],
    [0.13, 0.45, 2.1],
  ],
}

export const garagePrompt = {
  ahead: garageLayout.approach,
  behind: garageLayout.half + 12,
  speed: 9,
  verge: 0.6,
  doorway: 1.5,
  settle: 1,
  away: 25,
} as const

export function garageInReach(world: World, x: number, s: number, speed: number): Garage | null {
  if (Math.abs(speed) > garagePrompt.speed) return null
  const found = nearestGarage(world, x, s)
  if (!found) return null
  const spot = garageSpot(garageFrame(world, found.garage), x, s)
  if (spot.u < -garagePrompt.ahead || spot.u > garagePrompt.behind) return null
  if (spot.v < -garageLayout.roadEdge - garagePrompt.verge - 2 * world.roadway.widening) return null
  if (spot.v > garageLayout.front + garagePrompt.doorway) return null
  return found.garage
}

export class EntryGate {
  private handover: number | null = null
  left(garage: Garage | null) {
    this.handover = garage?.id ?? null
  }
  update(world: World, x: number, s: number, speed: number) {
    if (this.handover === null) return
    const found = nearestGarage(world, x, s)
    if (!found || found.garage.id !== this.handover) {
      this.handover = null
      return
    }
    const spot = garageSpot(garageFrame(world, found.garage), x, s)
    if (
      Math.abs(speed) < garagePrompt.settle ||
      Math.abs(spot.u - garageLayout.bay.u) > garagePrompt.away
    )
      this.handover = null
  }
  prompt(garage: Garage | null) {
    return garage !== null && garage.id !== this.handover
  }
}

export const workshopFinish = {
  dry: 7,
  hold: 0.6,
  clearance: 0.16,
  tinting: 30,
} as const

interface WheelRest {
  x: number
  z: number
  radius: number
}

export interface WorkshopState {
  near: boolean
  garage: GarageStatus
  grime: number
}

function flameTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (context) {
    const fade = context.createLinearGradient(0, 0, 0, 128)
    fade.addColorStop(0, 'rgba(120,170,255,0.9)')
    fade.addColorStop(0.18, 'rgba(255,214,140,1)')
    fade.addColorStop(0.55, 'rgba(255,120,40,0.65)')
    fade.addColorStop(1, 'rgba(255,60,10,0)')
    context.fillStyle = fade
    context.beginPath()
    context.moveTo(16, 0)
    context.quadraticCurveTo(32, 30, 18, 128)
    context.lineTo(14, 128)
    context.quadraticCurveTo(0, 30, 16, 0)
    context.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export const garageParts = latePart(() => import('./garage-session'))

const idleGarage: GarageStatus = {
  phase: 'idle',
  job: null,
  progress: 0,
  step: '',
  done: '',
  settling: false,
}

export class Workshop {
  grime = new GrimeUniforms()
  private outside = new ScreenSpan()
  private seated = new ScreenSpan()
  dirt: DirtState = cleanDirt()
  kept: Partial<Record<Vehicle, DirtState>> = {}
  crackle = new ExhaustCrackle()
  sites: GarageSites
  session: GarageSession | null = null
  private arriving: Promise<THREE.Object3D | null> | null = null
  near = false
  gate = new EntryGate()
  onCustomize?: (changes: Partial<Settings>) => void
  private flames = new THREE.Group()
  private silencer = new THREE.Group()
  private fittedCan: THREE.Group | null = null
  private junctions: THREE.BufferGeometry[] = []
  private suspensionTurn = new THREE.Quaternion()
  outlets: Tip[] = []
  vapour = new ExhaustVapour()
  private flameMaterial: THREE.MeshBasicMaterial
  private flameGeometry: THREE.PlaneGeometry
  private flameLife = 0
  private flamePower = 0
  private conditions = stillConditions()
  private toned: GroundTone | null = null
  private filmTone = new THREE.Color()
  private mudTone = new THREE.Color()
  private bayCar: BayCar = {
    halfWidth: 0.9,
    front: 2.2,
    rear: 2.2,
    height: 1.4,
    clearance: workshopFinish.clearance,
    wheelbase: 2.6,
    lifts: true,
  }
  private tyre = { radius: 0.34, width: 0.24 }
  private rests: WheelRest[] = []
  private paintHold = 0
  private blipAt = -1
  private blipStrength = 0
  private spot = new THREE.Vector3()
  private eye = new THREE.Vector3()
  private look = new THREE.Vector3()
  private turn = new THREE.Quaternion()
  private upright = new THREE.Quaternion()
  private euler = new THREE.Euler()
  private reduced =
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  constructor(
    private scene: THREE.Scene,
    private world: World,
    private physics: CarPhysics,
    private audio: DriveAudio,
    private car: () => VehicleModel,
    private settings: () => Settings,
  ) {
    this.sites = new GarageSites(scene, world)
    this.flameGeometry = new THREE.PlaneGeometry(0.11, 0.42)
    this.flameGeometry.translate(0, 0.21, 0)
    this.flameGeometry.rotateX(Math.PI / 2)
    this.flameMaterial = new THREE.MeshBasicMaterial({
      map: flameTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    })
    this.flames.visible = false
  }
  private caster = new THREE.Raycaster()
  private aimed = new THREE.Vector3()
  private probe(from: THREE.Vector3, toward: THREE.Vector3, hit: SurfaceHit) {
    const model = this.car()
    const target = model.exterior ?? model.group
    this.aimed.copy(toward).sub(from)
    const far = this.aimed.length()
    if (far < 1e-5) return false
    this.caster.set(from, this.aimed.multiplyScalar(1 / far))
    this.caster.far = far
    for (const found of this.caster.intersectObject(target, true)) {
      const mesh = found.object as THREE.Mesh
      let seen = true
      for (let part: THREE.Object3D | null = mesh; part; part = part.parent)
        if (!part.visible) seen = false
      if (!seen || !found.face) continue
      const look = mesh.material
      const solid = Array.isArray(look) ? look[found.face.materialIndex] : look
      hit.point.copy(found.point)
      hit.normal.copy(found.face.normal).transformDirection(mesh.matrixWorld)
      if (hit.normal.dot(this.aimed) > 0) hit.normal.negate()
      hit.paint = solid === model.body
      return true
    }
    return false
  }
  private clearSweeps() {
    for (const kind of coverKinds) this.grime.cover.fill(kind, 0)
    this.grime.slide.value = 0
    this.grime.scrub.value = 0
    this.paintHold = 0
  }
  outfit(model: VehicleModel) {
    applyGrime(model.body, this.grime, true)
    grimeVehicle(model.exterior ?? model.group, this.grime)
  }
  exhaustSpecimens(): Specimen[] {
    return [{ material: this.flameMaterial }]
  }
  specimens(): Specimen[] {
    return [...this.sites.specimens(), ...this.exhaustSpecimens()]
  }
  finish(model: VehicleModel, settings: Settings) {
    styleWheels(model, settings.vehicle, settings.wheelStyle, settings.rimFinish)
    this.outfit(model)
    model.group.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return
      for (const look of Array.isArray(part.material) ? part.material : [part.material])
        if (look.userData.glass === true && look instanceof THREE.MeshStandardMaterial)
          applyGlassFilm(look, this.grime)
    })
  }
  dressed(model: VehicleModel) {
    this.disconnect()
    const settings = this.settings()
    this.finish(model, settings)
    model.group.updateMatrixWorld(true)
    const inverse = model.group.matrixWorld.clone().invert()
    const bounds = new THREE.Box3()
    const point = new THREE.Vector3()
    const target = model.exterior ?? model.group
    target.traverseVisible((part) => {
      if (!(part instanceof THREE.Mesh)) return
      part.geometry.computeBoundingBox()
      const box = part.geometry.boundingBox
      if (!box) return
      const placement = inverse.clone().multiply(part.matrixWorld)
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z])
            bounds.expandByPoint(point.set(x, y, z).applyMatrix4(placement))
    })
    const body = bodyFor(settings)
    const geometry = wheelGeometry(settings.vehicle, body)
    const footprint = bodyFootprint(settings)
    const radius = (geometry.radius[0] + geometry.radius[1]) / 2
    if (!bounds.isEmpty())
      this.grime.span.value.set(bounds.min.z, bounds.max.z, radius, geometry.wheelbase / 2)
    this.tyre = { radius, width: bodyTire(settings.vehicle, body).width }
    this.bayCar = {
      halfWidth: footprint.halfWidth,
      front: bounds.isEmpty() ? footprint.front : Math.max(footprint.front, -bounds.min.z),
      rear: bounds.isEmpty() ? footprint.rear : Math.max(footprint.rear, bounds.max.z),
      height: bounds.isEmpty() ? 1.4 : bounds.max.y,
      clearance: body?.clearance ?? workshopFinish.clearance,
      wheelbase: geometry.wheelbase,
      lifts: restyles(settings.vehicle),
    }
    this.bayCar.sill = this.sill(model, inverse)
    this.grime.stand(this.bayCar.sill, this.bayCar.height)
    this.glaze(model, inverse)
    this.rests = model.wheels.map((spin) => {
      const pivot = spin.parent
      const z = pivot?.position.z ?? 0
      return {
        x: pivot?.position.x ?? 0,
        z,
        radius:
          (z < 0 ? geometry.radius[0] : geometry.radius[1]) ||
          vehicleMetrics[settings.vehicle].wheelRadius,
      }
    })
    this.flames.removeFromParent()
    this.vapour.reset()
    this.outlets = exhaustSeats(
      model,
      settings,
      inverse,
      this.bayCar.rear,
      body?.id,
      tailpipes[settings.supercarModel],
    )
    for (const flame of [...this.flames.children]) flame.removeFromParent()
    if (settings.vehicle === 'supercar')
      for (const [x, y, z] of this.outlets) {
        const flame = new THREE.Mesh(this.flameGeometry, this.flameMaterial)
        flame.position.set(x, y, z)
        flame.renderOrder = 4
        this.flames.add(flame)
      }
    model.group.add(this.flames)
    this.matchVehicle()
  }
  private glaze(model: VehicleModel, inverse: THREE.Matrix4) {
    const screen = new ScreenSpan()
    this.outside = screen
    this.seated = new ScreenSpan()
    const pane = model.firstPerson.getObjectByName('cockpit-windscreen')
    if (pane instanceof THREE.Mesh) {
      const box = new THREE.Box3().setFromBufferAttribute(pane.geometry.getAttribute('position'))
      this.seated.frame(box.applyMatrix4(inverse.clone().multiply(pane.matrixWorld)))
    }
    const placement = new THREE.Matrix4()
    const turned = new THREE.Matrix3()
    const point = new THREE.Vector3()
    const normal = new THREE.Vector3()
    const vertex = { x: 0, y: 0, z: 0, facing: 0, leaning: 0 }
    const target = model.exterior ?? model.group
    target.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return
      const looks: THREE.Material[] = Array.isArray(part.material) ? part.material : [part.material]
      const geometry = part.geometry as THREE.BufferGeometry
      const positions = geometry.getAttribute('position')
      const normals = geometry.getAttribute('normal')
      const index = geometry.getIndex()
      const total = index ? index.count : (positions?.count ?? 0)
      placement.copy(inverse).multiply(part.matrixWorld)
      turned.setFromMatrix4(placement)
      for (const [slot, look] of looks.entries()) {
        if (look.userData.glass !== true || !(look instanceof THREE.MeshStandardMaterial)) continue
        if (!positions || !normals) continue
        const ranges = Array.isArray(part.material)
          ? geometry.groups.filter((group) => (group.materialIndex ?? 0) === slot)
          : [{ start: 0, count: total }]
        for (const range of ranges) {
          const end = Math.min(total, range.start + range.count)
          for (let at = range.start; at < end; at++) {
            const corner = index ? index.getX(at) : at
            point.fromBufferAttribute(positions, corner).applyMatrix4(placement)
            normal.fromBufferAttribute(normals, corner).applyMatrix3(turned).normalize()
            vertex.x = point.x
            vertex.y = point.y
            vertex.z = point.z
            vertex.facing = normal.z
            vertex.leaning = normal.y
            screen.add(vertex)
          }
        }
      }
    })
    screen.settle(this.grime)
  }
  seat(inside: boolean) {
    const span = inside && this.seated.found ? this.seated : this.outside
    span.settle(this.grime)
  }
  private sill(model: VehicleModel, inverse: THREE.Matrix4) {
    const reach = liftReach(this.bayCar)
    const caster = new THREE.Raycaster()
    const up = new THREE.Vector3(0, 1, 0).transformDirection(model.group.matrixWorld)
    const wheels = new Set<THREE.Object3D>()
    for (const spin of model.wheels) wheels.add(spin.parent ?? spin)
    const target = model.exterior ?? model.group
    let lowest = Number.POSITIVE_INFINITY
    for (const across of [-reach.across, reach.across])
      for (const along of [-reach.along, reach.along]) {
        const from = new THREE.Vector3(across, -0.2, along).applyMatrix4(model.group.matrixWorld)
        caster.set(from, up)
        caster.far = 1.2
        for (const hit of caster.intersectObject(target, true)) {
          let part: THREE.Object3D | null = hit.object
          let wheel = false
          for (; part; part = part.parent) if (wheels.has(part)) wheel = true
          if (wheel || !hit.object.visible) continue
          lowest = Math.min(lowest, hit.point.applyMatrix4(inverse).y)
          break
        }
      }
    const clearance = this.bayCar.clearance
    return Number.isFinite(lowest) ? Math.max(clearance * 0.6, Math.min(0.6, lowest)) : clearance
  }
  matchVehicle() {
    const settings = this.settings()
    const tone = dirtTone(settings)
    this.dirt = this.kept[settings.vehicle] ??= cleanDirt()
    this.grime.tint.value.set(tone.film)
    this.grime.mudTint.value.set(tone.mud)
    this.grime.show(this.dirt)
  }
  restyle() {
    const settings = this.settings()
    styleWheels(this.car(), settings.vehicle, settings.wheelStyle, settings.rimFinish)
    this.outfit(this.car())
  }
  get active() {
    return this.session?.active ?? false
  }
  status() {
    return this.session?.status() ?? idleGarage
  }
  load(gone: () => boolean) {
    this.arriving ??= garageParts().then(({ GarageSession }) => {
      if (gone()) return null
      this.session = this.open(GarageSession)
      return this.session.sprays
    })
    return this.arriving
  }
  private open(Session: typeof GarageSession) {
    return new Session(this.scene, this.sites, {
      cover: (kind, point, radius, top, gain) => {
        this.spot.copy(point).applyMatrix4(this.grime.frame.value)
        this.grime.stamp(kind, this.spot.x, this.spot.y, this.spot.z, radius, top, gain)
        if (kind === 'rinse') this.grime.wet.value = 1
      },
      coverFill: (kind, level) => this.grime.cover.fill(kind, level),
      coverRaise: (kind, level) => this.grime.cover.raise(kind, level),
      washing: (on) => {
        this.grime.scrub.value = on ? 1 : 0
      },
      probe: (from, toward, hit) => this.probe(from, toward, hit),
      paintTint: (color) => {
        tintPaint(this.grime.paintNext.value, color)
      },
      slide: (amount) => {
        this.grime.slide.value = amount
      },
      washed: () => {
        this.grime.show(washDirt(this.dirt))
        this.clearSweeps()
        this.grime.wet.value = 0
      },
      painted: (color) => {
        this.grime.scrub.value = 0
        tintPaint(this.grime.paintNext.value, color)
        this.grime.cover.fill('paint', 1)
        this.paintHold = workshopFinish.hold
        this.onCustomize?.({ color })
      },
      sheen: (level) => {
        this.grime.wet.value = Math.max(this.grime.wet.value, level)
      },
      cleared: () => {
        this.clearSweeps()
        this.restyle()
      },
      wheelSwap: (index, style, finish) => {
        styleWheel(this.car(), index, style, finish)
        this.outfit(this.car())
      },
      wheelsFitted: (wheelStyle, rimFinish) => this.onCustomize?.({ wheelStyle, rimFinish }),
      wheelProp: (index, style, finish) => {
        const holder = new THREE.Group()
        const spin = this.car().wheels[index]
        if (!spin) return holder
        const copy = spin.clone(true)
        copy.position.set(0, 0, 0)
        holder.add(copy)
        const outward = Math.sign(spin.parent?.position.x ?? 1) || 1
        if (style) styleSpin(copy, outward, style, finish)
        return holder
      },
      exhaustRemoved: () => {
        this.fittedCan?.removeFromParent()
        this.fittedCan = null
      },
      exhaustFitted: (exhaust) => {
        this.connect()
        this.onCustomize?.({ exhaust })
      },
      hiss: (level, band) => this.audio.workshopHiss(level, band),
      ratchet: () => this.audio.ratchet(),
      blip: (strength) => {
        this.blipAt = 0
        this.blipStrength = strength
      },
      wheelCount: () => this.car().wheels.length,
      wheelHub: (index, target) => {
        const spin = this.car().wheels[index]
        const rest = this.rests[index]
        const holder = spin?.parent?.parent
        if (!spin || !rest || !holder) return target.set(0, 0, 0)
        target.set(
          rest.x,
          rest.radius - Math.min(liftGeometry.droop, this.session?.lift ?? 0),
          rest.z,
        )
        return holder.localToWorld(target.applyQuaternion(this.suspensionTurn))
      },
      wheelSize: (index) => ({
        radius: this.rests[index]?.radius ?? this.tyre.radius,
        width: this.tyre.width,
      }),
      tailpipes: (targets) => {
        const group = this.car().group
        let count = 0
        const place = (x: number, y: number, z: number) => {
          const target = targets[count] ?? new THREE.Vector3()
          targets[count++] = target.set(x, y, z).applyMatrix4(group.matrixWorld)
        }
        if (this.outlets.length) for (const [x, y, z] of this.outlets) place(x, y, z)
        else
          for (const side of [-1, 1])
            place(side * this.bayCar.halfWidth * 0.55, 0.3, this.bayCar.rear)
        return count
      },
      car: () => this.bayCar,
      ground: (x, z) => {
        const s = originAlong() - z
        return groundSurface(this.world, x, s)?.height ?? this.world.height(x, s)
      },
      slope: () => this.car().group.rotation.x,
      calm: () => this.settings().motion === 'calm' || this.reduced?.matches === true,
    })
  }
  refresh() {
    const active = this.active
    this.session?.finish()
    if (active) this.restoreWheels(this.car())
    this.sites.refresh()
  }
  get grimeLevel() {
    return dirtLevel(this.dirt)
  }
  canEnter() {
    if (this.active) return null
    const physics = this.physics
    const garage = garageInReach(this.world, physics.x, physics.s, physics.speed)
    return garage && garage.s - physics.wall >= frontierLayout.garageShut ? garage : null
  }
  enter(eye?: THREE.Vector3, look?: THREE.Vector3) {
    const garage = this.canEnter()
    const { session } = this
    if (!garage || !session) return false
    const physics = this.physics
    const group = this.car().group
    session.roadway = this.world.roadway
    const entered = session.enter(
      garage,
      {
        x: group.position.x,
        y: group.position.y,
        z: group.position.z + originAlong(),
        yaw: physics.yaw,
      },
      Math.max(0, physics.speed),
      eye && this.eye.copy(eye).setZ(eye.z + originAlong()),
      look && this.look.copy(look).setZ(look.z + originAlong()),
    )
    if (entered) {
      physics.speed = 0
      this.crackle.reset()
    }
    return entered
  }
  choose(job: GarageJob) {
    const accepted = this.session?.choose(job) ?? false
    if (accepted && job.kind === 'exhaust' && !this.silencer.parent) this.connect(0)
    return accepted
  }
  leave() {
    const { session } = this
    if (!session) return false
    const garage = session.garage
    return session.leave(garage !== null && exitsForward(this.physics.wall, garage.s))
  }
  skip() {
    return this.session?.skip() ?? false
  }
  drive(dt: number, input: Input, moving: boolean) {
    const settings = this.settings()
    const physics = this.physics
    if (moving) this.soil(dt, settings)
    this.grime.wet.value = Math.max(0, this.grime.wet.value - dt / workshopFinish.dry)
    if (this.paintHold > 0) {
      this.paintHold -= dt
      if (this.paintHold <= 0) this.grime.cover.fill('paint', 0)
    }
    const sound = engineSoundFor(settings)
    const profile = engineProfileFor(settings)
    const box = physics.gearbox
    let throttle = input.throttle
    let revs = (box.rpm - profile.idle) / Math.max(1, profile.redline - profile.idle)
    let load = box.load
    if (this.blipAt >= 0) {
      this.blipAt += dt
      const rise = Math.min(1, this.blipAt / 0.16)
      const fall = Math.max(0, 1 - (this.blipAt - 0.22) / 0.7)
      const shape = this.blipAt < 0.22 ? rise : fall
      box.rpm = profile.idle + (profile.redline - profile.idle) * 0.78 * this.blipStrength * shape
      box.load = this.blipAt < 0.22 ? 1 : 0
      throttle = this.blipAt < 0.22 ? 1 : 0
      revs = (box.rpm - profile.idle) / Math.max(1, profile.redline - profile.idle)
      load = box.load
      if (this.blipAt > 1.1) {
        this.blipAt = -1
        box.rpm = profile.idle
        box.load = 0
      }
    }
    const strength =
      moving || this.blipAt >= 0
        ? this.crackle.step(dt, {
            revs,
            throttle,
            load,
            shifts: box.shifts,
            pops: sound.pops,
            sport:
              settings.vehicle === 'motorcycle'
                ? settings.bikeExhaust !== 'stock'
                : settings.exhaust === 'sport',
          })
        : 0
    if (strength > 0) {
      this.audio.backfire(strength)
      if (
        strength > 0.78 &&
        this.crackle.heat > 0.5 &&
        settings.exhaust === 'sport' &&
        this.flames.children.length
      ) {
        const bank = Math.floor(Math.random() * this.flames.children.length)
        for (const [index, flame] of this.flames.children.entries()) flame.visible = index === bank
        this.flameLife = 0.035 + strength * 0.04
        this.flamePower = strength
      }
    }
    this.flameLife -= dt
    const lit = this.flameLife > 0
    this.flames.visible = lit
    if (lit) {
      this.flameMaterial.opacity = Math.min(0.58, this.flamePower * 0.62)
      for (const flame of this.flames.children)
        flame.scale.set(
          0.8 + Math.random() * 0.4,
          1,
          0.5 + this.flamePower * (0.6 + Math.random() * 0.5),
        )
    }
    return { throttle }
  }
  private soil(dt: number, settings: Settings) {
    const dirt = this.dirt
    const physics = this.physics
    const loose = dirt.dust + dirt.spatter
    const caked = dirt.mud
    surveyGround(
      this.conditions,
      physics.suspension.wheels,
      physics.speed,
      physics.wading,
      landscapeProfiles[settings.landscape].grass,
      landscapeProfiles[settings.landscape].damp,
      settings,
    )
    stepDirt(dirt, this.conditions, dt)
    const tone = dirtTone(settings)
    if (tone !== this.toned) {
      this.toned = tone
      this.filmTone.set(tone.film)
      this.mudTone.set(tone.mud)
    }
    const settled = dirt.dust + dirt.spatter - loose
    const stuck = dirt.mud - caked
    if (settled > 0)
      this.grime.tint.value.lerp(this.filmTone, Math.min(1, settled * workshopFinish.tinting))
    if (stuck > 0)
      this.grime.mudTint.value.lerp(this.mudTone, Math.min(1, stuck * workshopFinish.tinting))
    this.grime.show(dirt)
  }
  raiseSites(s: number) {
    this.sites.update(s, 0, 0, retireLine(this.physics.wall))
  }
  update(
    dt: number,
    s: number,
    dark: number,
    car: VehicleModel,
    settle: (x: number, z: number, yaw: number, speed: number) => void,
  ) {
    this.sites.update(s, dark, dt, retireLine(this.physics.wall))
    const session = this.session
    if (!this.active)
      this.gate.update(this.world, this.physics.x, this.physics.s, this.physics.speed)
    this.near = this.gate.prompt(this.canEnter())
    if (!session?.active) return false
    const garage = session.garage
    this.pose(car, session)
    session.update(dt, (pose, speed) => {
      this.gate.left(garage)
      settle(pose.x, pose.z - originAlong(), pose.yaw, speed)
    })
    if (!session.active) {
      this.restoreWheels(car)
      return false
    }
    this.pose(car, session)
    this.placeWheels(car, session)
    car.group.updateMatrixWorld(true)
    return true
  }
  private disconnect() {
    this.silencer.removeFromParent()
    this.silencer.clear()
    this.fittedCan = null
    for (const geometry of this.junctions) geometry.dispose()
    this.junctions = []
  }
  private connect(index = 1) {
    const props = this.session?.props
    const part = props?.parts[index]
    if (!props || !part || !this.bayCar.lifts) return
    this.fittedCan?.removeFromParent()
    const fitted = part.clone()
    fitted.visible = true
    fitted.position.set(0, this.bayCar.clearance, this.bayCar.rear - exhaustLayout.inset)
    fitted.rotation.set(0, Math.PI, 0)
    this.fittedCan = fitted
    this.silencer.add(fitted)
    if (this.silencer.parent) return
    const steel = (geometry: THREE.BufferGeometry, point: THREE.Vector3) => {
      this.junctions.push(geometry)
      const pipe = new THREE.Mesh(geometry, props.steel)
      pipe.castShadow = true
      pipe.position.copy(point)
      this.silencer.add(pipe)
      return pipe
    }
    for (const side of [-1, 1]) {
      const start = new THREE.Vector3(
        side * exhaustJoint.side,
        fitted.position.y + exhaustJoint.height,
        fitted.position.z + exhaustJoint.depth,
      )
      const collar = steel(new THREE.CylinderGeometry(0.053, 0.053, 0.073, 20, 1, true), start)
      collar.rotation.x = Math.PI / 2
      const bracket = steel(new THREE.BoxGeometry(0.035, 0.145, 0.055), fitted.position)
      bracket.position.x = side * exhaustJoint.strap
      bracket.position.y += 0.114
      const outlets = this.outlets.filter(([x]) => x * side >= 0)
      for (const [x, y, z] of outlets.length ? outlets : this.outlets.slice(0, 1)) {
        const end = new THREE.Vector3(x, y, z - 0.065).sub(start)
        const path = new THREE.CubicBezierCurve3(
          new THREE.Vector3(),
          new THREE.Vector3(0, 0, 0.13),
          end.clone().sub(new THREE.Vector3(0, 0, 0.17)),
          end,
        )
        steel(new THREE.TubeGeometry(path, 14, exhaustJoint.radius, 12, false), start)
      }
    }
    this.car().group.add(this.silencer)
  }
  private pose(car: VehicleModel, session: GarageSession) {
    const { pose, lift, pitch, slope, lean } = session
    car.group.position.set(pose.x, pose.y + lift, pose.z - originAlong())
    car.group.rotation.set(pitch + slope, pose.yaw, lean, 'YXZ')
    this.suspensionTurn
      .copy(car.group.quaternion)
      .invert()
      .multiply(this.upright.setFromEuler(this.euler.set(slope, pose.yaw, 0, 'YXZ')))
    car.group.updateMatrixWorld(true)
  }
  private placeWheels(car: VehicleModel, session: GarageSession) {
    const site = session.site
    const managed = restyles(this.settings().vehicle)
    for (const [index, spin] of car.wheels.entries()) {
      const pivot = spin.parent
      const rest = this.rests[index]
      if (!pivot || !rest) continue
      spin.rotation.x = -session.roll / Math.max(0.2, rest.radius)
      if (!managed) {
        pivot.rotation.y = index >= 2 ? session.steer : 0
        continue
      }
      const place = session.wheelPlaces[index]
      const holder = pivot.parent
      if (place?.held && site && holder) {
        pivot.position.copy(holder.worldToLocal(site.localToWorld(this.spot.copy(place.position))))
        this.upright.setFromEuler(this.euler.set(0, place.yaw + site.rotation.y, place.tilt, 'YXZ'))
        pivot.quaternion.copy(holder.getWorldQuaternion(this.turn).invert().multiply(this.upright))
      } else {
        pivot.position
          .set(rest.x, rest.radius - Math.min(liftGeometry.droop, session.lift), rest.z)
          .applyQuaternion(this.suspensionTurn)
        pivot.rotation.set(0, rest.z < 0 ? session.steer : 0, 0)
        pivot.quaternion.premultiply(this.suspensionTurn)
      }
    }
  }
  restoreWheels(car: VehicleModel) {
    const managed = restyles(this.settings().vehicle)
    for (const [index, spin] of car.wheels.entries()) {
      spin.visible = true
      const pivot = spin.parent
      const rest = this.rests[index]
      if (!pivot || !rest || !managed) continue
      pivot.position.x = rest.x
      pivot.position.z = rest.z
      pivot.rotation.set(0, 0, 0)
    }
  }
  frame(car: VehicleModel) {
    this.grime.frame.value.copy(car.group.matrixWorld).invert()
  }
  state(): WorkshopState {
    return {
      near: this.near,
      garage: this.status(),
      grime: dirtLevel(this.dirt) * (1 - this.grime.cover.share('rinse')),
    }
  }
  dispose() {
    this.disconnect()
    this.session?.dispose()
    this.sites.dispose()
    this.flames.removeFromParent()
    this.flameGeometry.dispose()
    this.flameMaterial.map?.dispose()
    this.flameMaterial.dispose()
  }
}
