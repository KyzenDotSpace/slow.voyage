import * as THREE from 'three'
import {
  type Body,
  block,
  carSolids,
  clearance,
  type Disc,
  discBlock,
  discMarks,
  liftSolids,
  lineMarks,
  type Mark,
  roomSolids,
  type Solid,
  type WheelRest,
  wheelSolid,
} from './garage-clearance'
import { CrewMember, type CrewTool, crewLayout, toolMesh, toolReach } from './garage-crew'
import {
  type BayCar,
  type BayPlan,
  bayCentre,
  bayInterior,
  bayPlan,
  bayPosts,
  bayRoom,
  type CrewSide,
  cameraRoom,
  crewRoom,
  crewRoute,
  crewSpace,
  type DriveLeg,
  type DriveSample,
  distanceToRect,
  type Framing,
  freeSpot,
  type LiftPose,
  type LiftReach,
  legClear,
  liftGeometry,
  liftPose,
  liftReach,
  liftRects,
  liftRise,
  type Rect,
  routeLength,
  type Shot,
  type ShotScene,
  type Spot,
  sampleLeg,
  shotFrame,
  shotIndoors,
} from './garage-plan'
import { type BayRig, exhaustJoint, GarageProps, nutLayout, setDoor, setLift } from './garage-rig'
import {
  crewClear,
  exitLane,
  type LegTiming,
  planEntry,
  planExit,
  routeLayout,
  routePace,
  timedAt,
} from './garage-route'
import {
  ease,
  easeBack,
  type Stage,
  type Step,
  span,
  stageDone,
  stageProgress,
  Track,
} from './garage-script'
import { GarageSpray, sprayTexture } from './garage-spray'
import { type Garage, garageLayout } from './garages'
import type { CoverKind } from './grime'
import { type Roadway, roadways } from './road'
import type { Exhaust, RimFinish, WheelStyle } from './styling'
import { chase, clamp, damp } from './world'

export type GarageJob =
  | { kind: 'wash' }
  | { kind: 'paint'; color: string }
  | { kind: 'wheels'; style: WheelStyle; finish: RimFinish }
  | { kind: 'exhaust'; exhaust: Exhaust }

export type GaragePhase = 'idle' | 'entering' | 'ready' | 'working' | 'leaving'

export interface GarageStatus {
  phase: GaragePhase
  job: GarageJob['kind'] | null
  progress: number
  step: string
  done: string
  settling: boolean
}

export interface GarageSite {
  group: THREE.Group
  rig: BayRig
}

export interface GarageSiteSource {
  site(garage: Garage): GarageSite | null
}

export interface SurfaceHit {
  point: THREE.Vector3
  normal: THREE.Vector3
  paint: boolean
}

export interface GarageHooks {
  cover(kind: CoverKind, point: THREE.Vector3, radius: number, top: boolean, gain?: number): void
  coverFill(kind: CoverKind, level: number): void
  coverRaise(kind: CoverKind, level: number): void
  washing(on: boolean): void
  probe(from: THREE.Vector3, toward: THREE.Vector3, hit: SurfaceHit): boolean
  paintTint(color: string): void
  slide(amount: number): void
  washed(): void
  painted(color: string): void
  sheen(level: number): void
  cleared(): void
  wheelSwap(index: number, style: WheelStyle, finish: RimFinish): void
  wheelsFitted(style: WheelStyle, finish: RimFinish): void
  wheelProp(index: number, style: WheelStyle | null, finish: RimFinish): THREE.Object3D
  exhaustRemoved(): void
  exhaustFitted(exhaust: Exhaust): void
  hiss(level: number, band: number): void
  ratchet(): void
  blip(strength: number): void
  wheelCount(): number
  wheelHub(index: number, target: THREE.Vector3): THREE.Vector3
  wheelSize(index: number): { radius: number; width: number }
  tailpipes(targets: THREE.Vector3[]): number
  car(): BayCar
  ground(x: number, z: number): number
  slope(): number
  calm(): boolean
}

export const garageTiming = {
  swing: 1,
  raise: 1.7,
  loosen: 0.13,
  pick: 0.16,
  thread: 0.15,
  tighten: 0.12,
  station: 1.1,
  cure: 2.4,
  sheet: 1.1,
  bolt: 0.55,
  blip: 1.1,
  done: 3.2,
  settle: 1.5,
} as const

export const jobSteps: Record<GarageJob['kind'], string> = {
  wash: 'Washing',
  paint: 'Painting',
  wheels: 'Fitting new wheels',
  exhaust: 'Fitting the exhaust',
}

export const jobDone: Record<GarageJob['kind'], string> = {
  wash: 'Washed and dried',
  paint: 'New colour on',
  wheels: 'New wheels fitted',
  exhaust: 'Exhaust fitted and tested',
}

export const carryLayout = {
  ahead: 0.46,
  height: 0.98,
  pull: 0.3,
  floor: garageLayout.slab,
  apron: 0.014,
} as const

export const standLayout = {
  height: 0.8,
  half: 0.2,
  top: 0.17,
  carry: { ahead: 0.45, lift: 0.5, reach: 0.61 },
} as const

export const wheelLayout = {
  out: 0.62,
  along: 0.22,
  pace: 2.08,
  tempo: 0.8,
  back: 0.18,
  fresh: 0.6,
  wait: 1.25,
  spent: { out: -0.1, along: 0.74 },
  tray: { out: 0.85, along: 0.5 },
} as const

export const workLayout = {
  reel: 3.1,
  pass: { lance: 1.25, spray: 0.72 },
  strokes: 1.1,
  stations: 3,
  side: 0.62,
  stamp: { paint: 0.34, foam: 0.46, rinse: 0.44, dry: 0.4 },
  gain: { paint: 0.6, foam: 1, rinse: 1, dry: 1 },
  wipe: 0.26,
  contact: 0.1,
  flank: 0.6,
  aim: { car: 0.08, post: 0.12 },
} as const

export const exhaustLayout = { stand: 0.6, inset: 0.59 } as const

export const partLayout = {
  pieces: [
    [-0.25, 0.25, -0.105, 0.105, -0.105, 0.105],
    [-0.25, -0.15, -0.07, 0.03, -exhaustJoint.depth - 0.005, 0],
    [0.15, 0.25, -0.07, 0.03, -exhaustJoint.depth - 0.005, 0],
    [-0.03, 0.03, -0.03, 0.03, 0.05, 0.35],
  ],
  ahead: 0.62,
  reach: 0.38,
} as const

export const bodySpring = { step: 1 / 120, most: 0.05 } as const

export interface Pose {
  x: number
  y: number
  z: number
  yaw: number
}

export interface WheelPlace {
  held: boolean
  position: THREE.Vector3
  yaw: number
  tilt: number
}

interface WheelProps {
  fresh: THREE.Object3D
  spent: THREE.Object3D
}

export interface AuditItem {
  name: string
  solid: Solid
  marks: Mark[]
}

export interface AuditPerson {
  index: number
  body: Body
  knees: Mark[]
  hands: Mark[]
  arms: Mark[][]
  head: Mark
  tool: { from: Mark; to: Mark } | null
  touch: string[]
  carried: AuditItem[]
}

export interface Audit {
  solids: Solid[]
  people: AuditPerson[]
  moving: boolean
  lens: Mark
}

const { bay, front } = garageLayout
const starOrder = [0, 2, 4, 1, 3] as const
const room = roomSolids()

function carryYaw(facing: number, outward: number) {
  return Math.atan2(outward * Math.cos(facing), -outward * Math.sin(facing))
}

function turnToward(from: number, to: number, t: number) {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t
}

function swung(
  target: THREE.Vector3,
  centre: THREE.Vector3,
  from: THREE.Vector3,
  to: THREE.Vector3,
  t: number,
) {
  const a = Math.atan2(from.z - centre.z, from.x - centre.x)
  const b = Math.atan2(to.z - centre.z, to.x - centre.x)
  const angle = a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t
  const near = Math.hypot(from.x - centre.x, from.z - centre.z)
  const far = Math.hypot(to.x - centre.x, to.z - centre.z)
  const reach = near + (far - near) * (far > near ? t * t * t : 1 - (1 - t) ** 3)
  return target.set(
    centre.x + Math.cos(angle) * reach,
    from.y + (to.y - from.y) * t,
    centre.z + Math.sin(angle) * reach,
  )
}

function trolleyMesh() {
  const group = new THREE.Group()
  const dark = new THREE.MeshStandardMaterial({ color: '#30353a', roughness: 0.6, metalness: 0.5 })
  const red = new THREE.MeshStandardMaterial({ color: '#b8352a', roughness: 0.5, metalness: 0.3 })
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.y = y
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  const { height, half } = standLayout
  add(new THREE.BoxGeometry(half * 2, 0.03, half * 2), red, height - 0.015)
  add(new THREE.BoxGeometry(half * 2 - 0.04, 0.025, half * 2 - 0.04), red, height * 0.45)
  add(new THREE.BoxGeometry(half * 2 - 0.04, 0.025, half * 2 - 0.04), dark, 0.11)
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const leg = add(new THREE.BoxGeometry(0.03, height - 0.1, 0.03), dark, height / 2 + 0.03)
      leg.position.x = x * (half - 0.025)
      leg.position.z = z * (half - 0.025)
      const caster = add(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), dark, 0.04)
      caster.rotation.z = Math.PI / 2
      caster.position.x = x * (half - 0.025)
      caster.position.z = z * (half - 0.025)
    }
  for (const [x, z, wide, long] of [
    [0, half - 0.006, half * 2, 0.012],
    [0, -half + 0.006, half * 2, 0.012],
    [half - 0.006, 0, 0.012, half * 2],
    [-half + 0.006, 0, 0.012, half * 2],
  ] as const) {
    const lip = add(new THREE.BoxGeometry(wide, 0.03, long), red, height + 0.012)
    lip.position.x = x
    lip.position.z = z
  }
  return group
}

export const pedestal = { height: 0.58, base: 0.14 } as const

function standMesh() {
  const group = new THREE.Group()
  const dark = new THREE.MeshStandardMaterial({ color: '#30353a', roughness: 0.6, metalness: 0.5 })
  for (const [geometry, y] of [
    [new THREE.CylinderGeometry(pedestal.base, pedestal.base + 0.02, 0.03, 18), 0.015],
    [new THREE.CylinderGeometry(0.018, 0.018, pedestal.height - 0.04, 10), pedestal.height / 2],
  ] as const) {
    const mesh = new THREE.Mesh(geometry, dark)
    mesh.position.y = y
    mesh.castShadow = true
    group.add(mesh)
  }
  return group
}

type StandState = 'parked' | 'hand' | 'floor' | 'lifting'

export class GarageSession {
  phase: GaragePhase = 'idle'
  garage: Garage | null = null
  job: GarageJob | null = null
  pose: Pose = { x: 0, y: 0, z: 0, yaw: 0 }
  pitch = 0
  slope = 0
  lean = 0
  lift = 0
  roll = 0
  steer = 0
  speed = 0
  fov: number = cameraRoom.fov
  cuts = 0
  light = 0
  wheelPlaces: WheelPlace[] = []
  crew = [new CrewMember(0), new CrewMember(1)]
  props = new GarageProps()
  trolleys = [trolleyMesh(), trolleyMesh()]
  guns = [toolMesh('wrench'), toolMesh('wrench')]
  stands = [standMesh(), standMesh()]
  standing: StandState[] = ['parked', 'parked']
  mist: GarageSpray
  water: GarageSpray
  splash: GarageSpray
  camera = new THREE.Vector3()
  look = new THREE.Vector3()
  site: THREE.Group | null = null
  shot: Shot = 'ready'
  plan: BayPlan
  private rig: BayRig | null = null
  private texture = sprayTexture()
  private side: 1 | -1 = 1
  roadway: Roadway = roadways.narrow
  private direction: 1 | -1 = 1
  private startSpot: Spot = { u: 0, v: 0 }
  private bayPose: Pose = { x: 0, y: 0, z: 0, yaw: 0 }
  private bayYaw = 0
  private car: BayCar = {
    halfWidth: 0.9,
    front: 2.2,
    rear: 2.2,
    height: 1.4,
    clearance: 0.16,
    wheelbase: 2.6,
    lifts: true,
  }
  private centre: number = bay.v
  private legs: DriveLeg[] = []
  private exit: DriveLeg[] = []
  private timings: LegTiming[] = []
  private exitTimings: LegTiming[] = []
  private leg = 0
  private travelled = 0
  private legClock = 0
  private driveClock = 0
  private doorAt = 0
  private timed = { distance: 0, speed: 0 }
  private total = 1
  private covered = 0
  private pause = 0
  private waiting = false
  private sample: DriveSample = { u: 0, v: 0, heading: 0, bend: 0 }
  private spot: Spot = { u: 0, v: 0 }
  private rise = 0
  private pitchPace = 0
  private leanPace = 0
  private stages: Stage[] = []
  private stage = 0
  private swing = 0
  private travel = 0
  private shifting = false
  private focus: Spot = { u: bay.u, v: bay.v }
  private focusHeight = 0.8
  private wheelProps: WheelProps[] = []
  private wheelCarrier: (number | null)[] = []
  private cradles: (() => void)[] = []
  private partCarrier: (number | null)[] = [null, null]
  private obstacles = new Map<string, Rect>()
  private touches: string[][] = [[], []]
  private clock = 0
  private doneLabel = ''
  private doneUntil = -1
  private wetFloor = 0
  private drying = false
  private slid = 0
  private fromEye = new THREE.Vector3()
  private fromLook = new THREE.Vector3()
  private blend = 1
  private blendTime: number = cameraRoom.ease
  private shown: Shot | null = null
  private cameraGoal = new THREE.Vector3()
  private lookGoal = new THREE.Vector3()
  private cameraWas = new THREE.Vector3()
  private lookWas = new THREE.Vector3()
  private heightWas = 0
  private slopeWas = 0
  private tip = new THREE.Vector3()
  private joints = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const
  private aim = new THREE.Vector3()
  private point = new THREE.Vector3()
  private other = new THREE.Vector3()
  private third = new THREE.Vector3()
  private fourth = new THREE.Vector3()
  private pipes: THREE.Vector3[] = []
  private route: number[] = []
  private raised: LiftPose = { arm: 0, car: 0, total: 0 }
  private reach: LiftReach
  private height: number = liftGeometry.rise
  private framing: Framing = {
    eye: { u: 0, v: 0, y: 0 },
    look: { u: 0, v: 0, y: 0 },
    fov: cameraRoom.fov,
  }
  private scene3: ShotScene
  private turn = new THREE.Quaternion()
  private tint = new THREE.Color()
  private white = new THREE.Color('#ffffff')
  private hit: SurfaceHit = {
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    paint: false,
  }
  private struck: SurfaceHit = {
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    paint: false,
  }
  constructor(
    private scene: THREE.Scene,
    private sites: GarageSiteSource,
    private hooks: GarageHooks,
  ) {
    this.plan = bayPlan(this.car)
    this.reach = liftReach(this.car)
    this.scene3 = {
      car: this.car,
      focus: this.focus,
      height: 0.8,
      lift: 0,
      drift: 0,
      direction: 1,
      pose: { u: bay.u, v: bay.v, heading: Math.PI / 2 },
    }
    this.mist = new GarageSpray(1400, this.texture, 4411)
    this.water = new GarageSpray(900, this.texture, 977)
    this.splash = new GarageSpray(500, this.texture, 131)
    scene.add(this.mist.points, this.water.points, this.splash.points)
    for (const gun of this.guns) gun.rotation.set(0, 0.5, Math.PI / 2)
  }
  get legDirection() {
    return this.legs[this.leg]?.reverse ? -1 : 1
  }
  get turns() {
    return Math.max(0, this.legs.length - 1)
  }
  get active() {
    return this.phase !== 'idle'
  }
  get inside() {
    return this.phase === 'ready' || this.phase === 'working'
  }
  get busy() {
    return this.phase === 'entering' || this.phase === 'working' || this.phase === 'leaving'
  }
  status(): GarageStatus {
    const moving = this.phase === 'entering' || this.phase === 'leaving'
    return {
      phase: this.phase,
      job: this.job?.kind ?? null,
      progress:
        this.phase === 'working'
          ? stageProgress(this.stages, this.stage)
          : moving
            ? clamp(this.covered / this.total, 0, 1)
            : 0,
      step: this.job ? (this.stages[this.stage]?.label ?? jobSteps[this.job.kind]) : '',
      done: this.phase === 'ready' && this.clock < this.doneUntil ? this.doneLabel : '',
      settling:
        this.phase === 'ready' &&
        this.clock < this.doneUntil - garageTiming.done + garageTiming.settle,
    }
  }
  private place(u: number, v: number, y: number, target: THREE.Vector3) {
    return target.set(this.side * v, y, -u)
  }
  private toWorld(u: number, v: number, y: number, target: THREE.Vector3) {
    this.place(u, v, y, target)
    if (this.site) this.site.localToWorld(target)
    return target
  }
  private spotOf(local: THREE.Vector3, target: Spot) {
    target.u = -local.z
    target.v = this.side * local.x
    return target
  }
  private markOf(local: THREE.Vector3): Mark {
    return { u: -local.z, v: this.side * local.x, y: local.y }
  }
  private facingTo(du: number, dv: number) {
    return Math.atan2(this.side * dv, -du)
  }
  private yawOf(heading: number) {
    this.point.set(this.side * Math.sin(heading), 0, -Math.cos(heading))
    if (this.site) this.point.transformDirection(this.site.matrixWorld)
    return Math.atan2(-this.point.x, -this.point.z)
  }
  private get far() {
    return this.roadway.widening * 2
  }
  enter(garage: Garage, from: Pose, speed = 0, eye?: THREE.Vector3, look?: THREE.Vector3) {
    const site = this.sites.site(garage)
    if (!site) return false
    this.garage = garage
    this.site = site.group
    this.rig = site.rig
    this.side = garage.side
    site.group.updateMatrixWorld(true)
    this.car = this.hooks.car()
    this.plan = bayPlan(this.car)
    this.reach = liftReach(this.car)
    this.centre = bayCentre(this.car)
    const local = site.group.worldToLocal(this.point.set(from.x, from.y, from.z))
    this.spotOf(local, this.startSpot)
    const turned = this.other
      .set(-Math.sin(from.yaw), 0, -Math.cos(from.yaw))
      .applyQuaternion(this.turn.copy(site.group.quaternion).invert())
    const heading = Math.atan2(this.side * turned.x, -turned.z)
    this.direction = Math.cos(heading) >= 0 ? 1 : -1
    const begin = { u: this.startSpot.u, v: this.startSpot.v, heading }
    const nose = begin.v + Math.max(0, Math.sin(heading)) * this.car.front + this.car.halfWidth
    if (nose > front - routeLayout.doorLead) setDoor(site.rig, 1)
    const opened = site.rig.open > 0.01 ? site.rig.open : 0
    const entry = planEntry(begin, Math.max(0, speed), this.car, this.centre, opened, this.far)
    this.legs = entry.legs
    this.timings = entry.timings
    this.doorAt = opened > 0 ? 0 : entry.door
    site.rig.wanted = opened > 0 ? 1 : 0
    this.exit = []
    this.exitTimings = []
    this.beginDrive(this.legs, this.timings)
    this.bayYaw = this.yawOf(Math.PI / 2)
    const floor = this.toWorld(bay.u, this.centre, carryLayout.floor, this.point)
    this.bayPose = { x: floor.x, y: floor.y, z: floor.z, yaw: this.bayYaw }
    this.pose = { ...from }
    this.rise = from.y - this.hooks.ground(from.x, from.z)
    this.pitch = this.lean = this.pitchPace = this.leanPace = 0
    this.slope = this.slopeWas = this.hooks.slope()
    this.heightWas = from.y
    this.lift = this.swing = this.travel = 0
    this.steer = 0
    this.pause = 0
    this.phase = 'entering'
    this.shot = 'arrive'
    this.shown = null
    this.doneUntil = -1
    this.light = 0
    this.sample.u = begin.u
    this.sample.v = begin.v
    this.sample.heading = heading
    if (eye && look) {
      this.camera.copy(eye)
      this.look.copy(look)
      this.shown = 'ready'
    }
    site.group.add(this.props.group, ...this.trolleys, ...this.stands)
    this.props.clear()
    this.props.wet(0)
    this.wetFloor = 0
    this.obstacles.clear()
    this.wheelPlaces = []
    this.wheelCarrier = []
    for (let index = 0; index < this.hooks.wheelCount(); index++) {
      this.wheelPlaces.push({ held: false, position: new THREE.Vector3(), yaw: 0, tilt: 0 })
      this.wheelCarrier.push(null)
    }
    for (const [index, member] of this.crew.entries()) {
      site.group.add(member.root)
      member.root.visible = true
      const side = this.memberSide(index)
      const parked = this.plan.trolley(side)
      const trolley = this.trolleys[index] as THREE.Group
      this.place(parked.u, parked.v, carryLayout.floor, trolley.position)
      trolley.add(this.guns[index] as THREE.Group)
      ;(this.guns[index] as THREE.Group).position.set(0.04, standLayout.height + 0.05, -0.06)
      this.obstacles.set(`trolley${index}`, this.around(parked, standLayout.half))
      const tray = this.props.trays[index]
      if (tray) {
        ;(this.stands[index] as THREE.Group).add(tray)
        tray.position.set(0, pedestal.height, 0)
        tray.visible = true
      }
      this.parkStand(index)
    }
    this.homeCrew(true)
    this.waiting = !crewClear(this.car, this.legs, this.far)
    if (this.waiting)
      for (const [index, member] of this.crew.entries()) {
        const deep = this.deepSpot(index)
        member.place(this.side * deep.v, -deep.u, this.faceCar(index))
      }
    return true
  }
  private deepSpot(index: number) {
    const side = this.memberSide(index)
    const home = this.homeSpot(index)
    return freeSpot(
      { u: home.u, v: Math.min(this.centre + crewSpace.rear, this.plan.car.v1 - 0.2) },
      this.plan.solids,
      crewRoom(side, crewSpace.body),
      crewSpace.body,
    )
  }
  private around(spot: Spot, reach: number): Rect {
    return { u0: spot.u - reach, u1: spot.u + reach, v0: spot.v - reach, v1: spot.v + reach }
  }
  private beginDrive(legs: DriveLeg[], timings: LegTiming[]) {
    this.leg = 0
    this.travelled = 0
    this.legClock = 0
    this.driveClock = 0
    this.covered = 0
    this.total = 0
    for (const leg of legs) this.total += leg.length
    this.total = Math.max(0.01, this.total)
    this.speed = timings[0]?.speed[0] ?? 0
  }
  private memberSide(index: number): CrewSide {
    return index === 0 ? 1 : -1
  }
  private homeSpot(index: number) {
    const side = this.memberSide(index)
    return freeSpot(
      this.plan.home(side),
      this.plan.solids,
      crewRoom(side, crewSpace.body),
      crewSpace.body,
    )
  }
  private clearSpot(index: number) {
    const side = this.memberSide(index)
    const home = this.homeSpot(index)
    const member = this.crew[index] as CrewMember
    const at = this.spotOf(member.root.position, this.spot)
    if (at.v < this.centre + 0.4) return home
    return freeSpot(
      { u: home.u, v: Math.min(this.centre + crewSpace.rear, this.plan.car.v1 - 0.2) },
      this.plan.solids,
      crewRoom(side, crewSpace.body),
      crewSpace.body,
    )
  }
  private faceCar(index: number) {
    return this.facingTo(-this.memberSide(index), 0)
  }
  private homeCrew(instantly: boolean) {
    for (const [index, member] of this.crew.entries()) {
      const home = this.homeSpot(index)
      const facing = this.faceCar(index)
      member.rest()
      member.pace = 0
      this.touches[index] = []
      if (instantly) {
        member.hold('none')
        member.settle()
        member.place(this.side * home.v, -home.u, facing)
      } else {
        this.send(index, home, facing)
        member.putAway()
      }
    }
  }
  private solids() {
    const overhead = carryLayout.floor + this.lift + this.car.clearance > crewLayout.height + 0.08
    const fixed = overhead
      ? this.plan.solids.filter((rect) => rect !== this.plan.car)
      : this.plan.solids
    return [...fixed, ...this.liftObstacles(), ...this.obstacles.values()]
  }
  private liftObstacles(): Rect[] {
    if (this.swing <= 0.02) return liftRects(false)
    const rects: Rect[] = []
    const size = liftGeometry.carriage / 2 + 0.02
    const { angle, length } = this.reach
    for (const offset of [-1, 1]) {
      const post = bay.u + offset * bayRoom.post
      rects.push({ u0: post - size, u1: post + size, v0: bay.v - size, v1: bay.v + size })
      const pivot = bay.u + offset * liftGeometry.pivot
      for (const fore of [-1, 1])
        for (let piece = 0; piece <= 4; piece++) {
          const reach = (length * piece) / 4
          rects.push(
            this.around(
              {
                u: pivot - offset * Math.sin(angle) * reach,
                v: bay.v + fore * Math.cos(angle) * reach,
              },
              liftGeometry.bar + 0.05,
            ),
          )
        }
    }
    return rects
  }
  private send(index: number, to: Spot, facing: number | null, wide = false) {
    const member = this.crew[index]
    if (!member) return
    const side = this.memberSide(index)
    const from = this.spotOf(member.root.position, this.spot)
    const found: { points: Spot[]; length: number }[] = []
    if (this.standing[index] === 'hand') wide = true
    for (const margin of wide ? [0.56, 0.42, 0.36] : [crewSpace.walk, crewSpace.body]) {
      const solids = this.solids()
      const space = crewRoom(side, wide ? 0.62 : crewSpace.body)
      const start = freeSpot(from, solids, space, margin)
      const goal = freeSpot(to, solids, space, crewSpace.body)
      const route = crewRoute(start, goal, solids, space, margin, crewSpace.body)
      if (!route) continue
      const points =
        Math.hypot(start.u - from.u, start.v - from.v) > 0.02 ? [start, ...route] : route
      found.push({ points, length: routeLength(from, points) })
    }
    let shortest = Number.POSITIVE_INFINITY
    for (const route of found) shortest = Math.min(shortest, route.length)
    let points = found.find((route) => route.length <= shortest * 1.4 + 0.4)?.points
    if (!points) points = [to]
    this.route.length = 0
    for (const point of points) this.route.push(this.side * point.v, -point.u)
    member.walk(this.route, facing)
  }
  private surface(u: number, v: number) {
    const world = this.toWorld(u, v, 0, this.other)
    const ground = this.hooks.ground(world.x, world.z) + carryLayout.apron
    return ground + (this.bayPose.y - ground) * ease(span(v, front - 0.5, front + 0.1))
  }
  private settleOn(sample: DriveSample, dt: number) {
    const reach = this.car.wheelbase / 2
    const ahead = Math.cos(sample.heading) * reach
    const across = Math.sin(sample.heading) * reach
    const nose = this.surface(sample.u + ahead, sample.v + across)
    const tail = this.surface(sample.u - ahead, sample.v - across)
    const world = this.toWorld(sample.u, sample.v, 0, this.point)
    const height = (nose + tail) / 2 + this.rise
    const slope = Math.atan2(nose - tail, this.car.wheelbase)
    this.pose.x = world.x
    this.pose.z = world.z
    if (dt > 0) {
      this.rise = damp(this.rise, 0, 2.5, dt)
      this.pose.y = chase(this.pose.y, this.heightWas, height, 16, dt)
      this.slope = chase(this.slope, this.slopeWas, slope, 12, dt)
    } else {
      this.pose.y = height
      this.slope = slope
    }
    this.heightWas = height
    this.slopeWas = slope
    this.pose.yaw = this.yawOf(sample.heading)
  }
  private drive(legs: DriveLeg[], timings: LegTiming[], dt: number) {
    this.driveClock += dt
    let left = dt
    const leg = legs[this.leg]
    const timing = timings[this.leg]
    if (!leg || !timing) return true
    const direction = leg.reverse ? -1 : 1
    if (this.pause > 0) {
      const used = Math.min(this.pause, left)
      this.pause -= used
      left -= used
      if (this.pause > 0) {
        sampleLeg(leg, 0, this.sample)
        const wanted = -this.side * direction * Math.atan(this.car.wheelbase * this.sample.bend)
        if (dt > 0) this.steer = damp(this.steer, wanted, 5, dt)
        this.rock(0, dt)
        this.sway(0, dt)
        return false
      }
    }
    const before = this.speed
    this.legClock += left
    const at = timedAt(timing, this.legClock, this.timed)
    const step = Math.max(0, at.distance - this.travelled)
    this.travelled = at.distance
    this.speed = at.speed
    this.covered += step
    this.roll += step * direction
    const sample = sampleLeg(leg, this.travelled, this.sample)
    this.settleOn(sample, dt)
    const wanted = -this.side * direction * Math.atan(this.car.wheelbase * sample.bend)
    this.steer = dt > 0 ? damp(this.steer, wanted, 7, dt) : wanted
    if (dt > 0) {
      const push = ((this.speed - before) / dt) * direction
      this.rock(clamp(push * 0.0075, -0.028, 0.022), dt)
      const side = this.side * direction * sample.bend * this.speed * this.speed * 0.0085
      this.sway(clamp(side, -0.03, 0.03), dt)
    }
    if (this.legClock < timing.duration) return false
    const spare = this.legClock - timing.duration
    this.leg++
    this.travelled = 0
    this.legClock = 0
    if (leg.rolling) return this.leg >= legs.length
    this.speed = 0
    if (this.leg >= legs.length) return true
    this.pause = routeLayout.pause - spare
    if (this.pause < 0) {
      this.legClock = -this.pause
      this.pause = 0
    }
    return false
  }
  private rock(target: number, dt: number) {
    if (this.hooks.calm()) {
      this.pitch = 0
      this.pitchPace = 0
      return
    }
    for (let left = Math.min(dt, 0.25); left > 0; left -= bodySpring.step) {
      const step = Math.min(left, bodySpring.step)
      this.pitchPace += (-70 * (this.pitch - target) - 6.2 * this.pitchPace) * step
      this.pitch = clamp(this.pitch + this.pitchPace * step, -bodySpring.most, bodySpring.most)
    }
  }
  private sway(target: number, dt: number) {
    if (this.hooks.calm()) {
      this.lean = 0
      this.leanPace = 0
      return
    }
    for (let left = Math.min(dt, 0.25); left > 0; left -= bodySpring.step) {
      const step = Math.min(left, bodySpring.step)
      this.leanPace += (-60 * (this.lean - target) - 7 * this.leanPace) * step
      this.lean = clamp(this.lean + this.leanPace * step, -bodySpring.most, bodySpring.most)
    }
  }
  choose(job: GarageJob) {
    if (this.phase !== 'ready') return false
    this.job = job
    this.phase = 'working'
    this.stage = 0
    this.doneUntil = -1
    this.drying = false
    for (const member of this.crew) {
      member.rest()
      if (member.stowing) member.hold('none')
    }
    for (const [index] of this.crew.entries())
      if (this.standing[index] !== 'parked') this.parkStand(index)
    this.stages =
      job.kind === 'wash'
        ? this.washStages()
        : job.kind === 'paint'
          ? this.paintStages(job.color)
          : job.kind === 'wheels'
            ? this.wheelStages(job.style, job.finish)
            : this.exhaustStages(job.exhaust)
    return true
  }
  leave(forward = false) {
    if (this.phase !== 'ready') return false
    this.phase = 'leaving'
    if (forward) this.direction = 1
    const exit = planExit(
      this.car,
      this.centre,
      this.direction,
      exitLane(this.side, this.direction, this.roadway),
      this.far,
    )
    this.exit = exit.legs
    this.exitTimings = exit.timings
    this.beginDrive(this.exit, this.exitTimings)
    this.pause = routeLayout.setOff
    this.shot = 'leave'
    this.doneUntil = -1
    this.homeCrew(false)
    return true
  }
  skip() {
    if (this.phase === 'entering') {
      this.arrive()
      this.cut()
      return true
    }
    if (this.phase === 'leaving') {
      const last = this.exit[this.exit.length - 1]
      if (last) {
        this.leg = this.exit.length
        sampleLeg(last, last.length, this.sample)
        this.settleOn(this.sample, 0)
        this.speed = routePace.away
        this.pitch = this.lean = 0
      }
      return true
    }
    if (this.phase !== 'working' || !this.job) return false
    const job = this.job
    this.complete(job, true)
    return true
  }
  private cut() {
    this.shown = null
    this.cuts++
  }
  private arrive() {
    this.phase = 'ready'
    this.pose = { ...this.bayPose }
    this.slope = 0
    this.rise = 0
    this.speed = 0
    this.steer = 0
    this.leg = this.legs.length
    this.covered = this.total
    this.shot = 'ready'
    this.sample.u = bay.u
    this.sample.v = this.centre
    this.sample.heading = Math.PI / 2
    if (this.rig) {
      this.rig.wanted = 1
      if (this.rig.open < 0.86) setDoor(this.rig, 1)
    }
    if (this.waiting) {
      this.waiting = false
      this.homeCrew(false)
    }
  }
  private complete(job: GarageJob, skipped = false) {
    const { hooks } = this
    if (job.kind === 'wash') hooks.washed()
    if (job.kind === 'paint') hooks.painted(job.color)
    if (job.kind === 'wheels') {
      for (let index = 0; index < hooks.wheelCount(); index++)
        hooks.wheelSwap(index, job.style, job.finish)
      hooks.wheelsFitted(job.style, job.finish)
      if (skipped) this.stackSpent()
    }
    if (job.kind === 'exhaust') {
      if (skipped) hooks.exhaustFitted(job.exhaust)
      if (skipped && this.scrapAt) this.dropScrap(this.scrapAt)
    }
    hooks.washing(false)
    this.phase = 'ready'
    this.job = null
    this.doneLabel = jobDone[job.kind]
    this.doneUntil = this.clock + garageTiming.done
    this.restore()
    if (skipped) {
      for (const [index] of this.crew.entries()) this.parkStand(index)
      this.homeCrew(true)
      this.shot = 'ready'
      this.cut()
    } else this.homeCrew(false)
  }
  private scrapAt: Spot | null = null
  private dropScrap(spot: Spot) {
    const old = this.props.parts[0] as THREE.Group
    old.visible = true
    this.place(spot.u, spot.v, carryLayout.floor + 0.11, old.position)
    old.rotation.set(0, this.facingTo(0, 1) + Math.PI / 2, 0)
    this.partCarrier[0] = null
    this.obstacles.set('scrap', this.around(spot, partLayout.reach))
  }
  private restore() {
    this.stages = []
    this.stage = 0
    this.lift = this.swing = this.travel = 0
    this.drying = false
    this.shot = 'ready'
    for (const [index, place] of this.wheelPlaces.entries()) {
      place.held = false
      place.tilt = 0
      this.wheelCarrier[index] = null
    }
    for (const [index, props] of this.wheelProps.entries()) {
      props.fresh.removeFromParent()
      this.obstacles.delete(`fresh${index}`)
      if (!props.spent.visible) props.spent.removeFromParent()
    }
    const scrap = this.props.parts[0]?.visible && this.partCarrier[0] === null
    this.props.clear()
    if (scrap && this.props.parts[0]) this.props.parts[0].visible = true
    this.partCarrier = [null, null]
    this.obstacles.delete('shelf')
    this.mist.clear()
    this.water.clear()
    this.splash.clear()
    this.hooks.hiss(0, 1000)
    if (this.rig) setLift(this.rig, liftPose(0, this.car).arm, 0, this.reach)
    for (const [index, member] of this.crew.entries()) {
      if (member.resting || !this.active) member.hold('none')
      member.rest()
      member.pace = 0
      this.touches[index] = []
      if (this.standing[index] === 'floor' || this.standing[index] === 'lifting')
        this.parkStand(index)
    }
  }
  private clearWheelProps() {
    for (const props of this.wheelProps) {
      props.fresh.removeFromParent()
      props.spent.removeFromParent()
    }
    for (const key of [...this.obstacles.keys()])
      if (key.startsWith('fresh') || key.startsWith('spent')) this.obstacles.delete(key)
    this.wheelProps = []
  }
  update(dt: number, settled: (pose: Pose, speed: number) => void) {
    if (this.phase === 'idle') return
    this.clock += dt
    const site = this.site
    const travel = this.travel
    const swing = this.swing
    this.props.jet(0, null)
    this.props.jet(1, null)
    if (this.phase === 'entering') {
      if (this.rig && this.driveClock >= this.doorAt) this.rig.wanted = 1
      if (this.leg >= this.legs.length || this.drive(this.legs, this.timings, dt)) this.arrive()
    } else if (this.phase === 'leaving') {
      if (this.leg >= this.exit.length || this.drive(this.exit, this.exitTimings, dt)) {
        const pose = { ...this.pose }
        const speed = this.speed
        this.finish()
        settled(pose, speed)
        return
      }
    } else {
      this.rock(0, dt)
      this.sway(0, dt)
    }
    for (const member of this.crew) member.advance(dt)
    if (this.phase === 'working' && this.job) this.work(this.job, dt)
    this.shifting =
      this.phase === 'entering' ||
      this.phase === 'leaving' ||
      Math.abs(this.travel - travel) > 1e-6 ||
      Math.abs(this.swing - swing) > 1e-6
    const raised = liftPose(this.travel, this.car, this.height, this.raised)
    if (this.rig) setLift(this.rig, raised.arm, this.swing, this.reach)
    this.lift = raised.car
    if (this.phase !== 'working' && site) {
      const car = site.worldToLocal(this.point.set(this.pose.x, this.pose.y + 0.9, this.pose.z))
      for (const member of this.crew) member.look(car)
    }
    if (this.phase === 'entering' && site) {
      const near = this.sample.v > front - 12 && this.sample.v < this.centre - 1.2
      const guide = this.crew[0] as CrewMember
      if (near) {
        const wave = Math.sin(this.clock * 6) * 0.14
        guide.grip(
          null,
          this.other.set(
            guide.root.position.x + Math.sin(guide.facing) * 0.26 - Math.cos(guide.facing) * 0.24,
            carryLayout.floor + 1.62 + wave * 0.6,
            guide.root.position.z + Math.cos(guide.facing) * 0.26 + Math.sin(guide.facing) * 0.24,
          ),
        )
      } else guide.grip(null, null)
    }
    for (const [index, member] of this.crew.entries()) {
      if (this.standing[index] !== 'hand') continue
      const stand = this.stands[index] as THREE.Group
      this.standCarry(member, stand.position)
      stand.rotation.y = member.facing
      member.reachLeft(
        this.fourth.copy(stand.position).setY(stand.position.y + pedestal.height + 0.07),
      )
    }
    for (const [index, member] of this.crew.entries()) {
      member.animate(dt)
      ;(this.guns[index] as THREE.Group).visible = member.tool !== 'wrench'
    }
    for (const cradle of this.cradles) cradle()
    this.cradles.length = 0
    this.props.update(dt)
    if (site) {
      const under = site.worldToLocal(this.point.set(this.pose.x, this.pose.y, this.pose.z))
      const floorHeight = under.y
      this.props.shade(
        0,
        under.x,
        under.y,
        under.z,
        this.pose.yaw - site.rotation.y,
        this.car.halfWidth * 2 + 0.7,
        this.car.front + this.car.rear + 0.7,
        1.42 / (1 + this.lift * 1.6),
      )
      for (const [index, member] of this.crew.entries()) {
        const { x, z } = member.root.position
        this.props.shade(
          index + 1,
          x,
          carryLayout.floor,
          z,
          member.facing,
          0.59,
          0.38 + member.kneel * 0.15,
          0.87,
        )
        const trolley = (this.trolleys[index] as THREE.Group).position
        this.props.shade(index + 3, trolley.x, carryLayout.floor, trolley.z, 0, 0.7, 0.7, 0.7)
      }
      let shade = 5
      for (const member of this.crew) {
        for (const side of ['L', 'R'] as const) {
          const foot = member.foot(side, this.point)
          if (!foot) continue
          site.worldToLocal(foot)
          const weight = 1 - span(foot.y - carryLayout.floor, 0.1, 0.32)
          this.props.shade(
            shade++,
            foot.x,
            carryLayout.floor,
            foot.z,
            member.facing,
            0.26,
            0.49,
            1.3 * weight,
          )
        }
      }
      if (this.lift < 0.32) {
        for (const [wheel, place] of this.wheelPlaces.entries()) {
          if (place.held) continue
          const hub = this.hub(wheel, this.point)
          const size = this.hooks.wheelSize(wheel)
          const weight = 1 - span(this.lift, liftGeometry.droop, 0.32)
          this.props.shade(
            shade++,
            hub.x,
            floorHeight,
            hub.z,
            this.pose.yaw - site.rotation.y,
            size.width + 0.32,
            size.radius * 1.7,
            1.84 * weight,
          )
        }
      }
      for (const props of this.wheelProps)
        for (const prop of [props.fresh, props.spent]) {
          if (!prop.visible || !prop.parent || shade >= this.props.shades.length) continue
          this.props.shade(
            shade++,
            prop.position.x,
            carryLayout.floor,
            prop.position.z,
            0,
            0.8,
            0.8,
            0.6,
          )
        }
      for (; shade < this.props.shades.length; shade++)
        this.props.shade(shade, 0, -50, 0, 0, 0, 0, 0)
    }
    this.runHoses()
    const floor = this.bayPose.y + 0.015
    this.mist.update(dt, floor)
    this.water.update(dt, floor)
    this.splash.update(dt, floor)
    if (!this.drying) this.wetFloor = Math.max(0, this.wetFloor - dt / 62)
    this.props.wet(this.wetFloor, this.side * this.centre, -bay.u, 8.6, 6.4)
    const within =
      this.side * (site?.worldToLocal(this.point.set(this.pose.x, 0, this.pose.z)).x ?? 0)
    const lit = this.phase === 'ready' || this.phase === 'working' || within > front + 1.5
    this.light = dt > 0 ? damp(this.light, lit ? 1 : 0, lit ? 0.9 : 4, dt) : this.light
    this.frameCamera(dt)
  }
  private runHoses() {
    const site = this.site
    for (const [index, member] of this.crew.entries()) {
      const hose = this.props.hoses[index]
      const reel = this.props.reels[index]
      if (!hose || !reel || !site) continue
      const side = this.memberSide(index)
      this.place(
        bay.u + side * (bayRoom.post + bayRoom.postSize / 2 + 0.05),
        bay.v,
        workLayout.reel,
        this.aim,
      )
      reel.position.copy(this.aim)
      reel.visible = true
      const inlet = member.inlet(this.tip)
      if (!inlet) {
        hose.hide()
        continue
      }
      site.worldToLocal(inlet)
      const facing = member.facing
      const post = bay.u + side * (bayRoom.post + bayRoom.postSize / 2 + 0.3)
      this.place(post, bay.v, carryLayout.floor + 0.05, this.other)
      this.third.set(
        member.root.position.x - Math.cos(facing) * 0.42 - Math.sin(facing) * 0.3,
        carryLayout.floor + 0.05,
        member.root.position.z + Math.sin(facing) * 0.42 - Math.cos(facing) * 0.3,
      )
      hose.run(this.aim, this.other, this.third, inlet)
    }
  }
  private wheelRest(wheel: number): WheelRest {
    const hub = this.hub(wheel, this.point)
    const size = this.hooks.wheelSize(wheel)
    return { u: -hub.z, v: this.side * hub.x, y: hub.y, radius: size.radius, width: size.width }
  }
  private discOf(position: THREE.Vector3, yaw: number, flat: boolean, wheel: number): Disc {
    const size = this.hooks.wheelSize(wheel)
    return {
      u: -position.z,
      v: this.side * position.x,
      y: position.y,
      radius: size.radius,
      width: size.width,
      axleU: Math.sin(yaw),
      axleV: this.side * Math.cos(yaw),
      flat,
    }
  }
  audit(): Audit {
    const solids: Solid[] = [...room, ...liftSolids(this.raised.arm, this.swing, this.reach)]
    const people: AuditPerson[] = this.crew.map((member, index) => {
      const at = this.spotOf(member.root.position, { u: 0, v: 0 })
      const facing = member.facing
      const ahead = { u: -Math.cos(facing), v: this.side * Math.sin(facing) }
      const knees: Mark[] = []
      if (member.knee > 0.06)
        knees.push({
          u: at.u + ahead.u * member.knee,
          v: at.v + ahead.v * member.knee,
          y: carryLayout.floor + 0.3,
        })
      const hand = this.markOf(member.hand)
      let tool: AuditPerson['tool'] = null
      if (member.tool !== 'none' && !member.resting) {
        const tip = this.markOf(member.tip)
        tool =
          Math.hypot(tip.u - hand.u, tip.v - hand.v, tip.y - hand.y) > 0.02
            ? { from: hand, to: tip }
            : {
                from: hand,
                to: { u: hand.u + ahead.u * 0.2, v: hand.v + ahead.v * 0.2, y: hand.y - 0.12 },
              }
      }
      return {
        index,
        body: {
          u: at.u + ahead.u * member.lead,
          v: at.v + ahead.v * member.lead,
          y0: carryLayout.floor,
          y1: carryLayout.floor + member.stature,
          radius: clearance.body,
        },
        knees,
        hands: [hand, this.markOf(member.offHand)],
        arms: ([-1, 1] as const).map((side) => {
          member.limb(side, this.joints[0], this.joints[1], this.joints[2])
          const shoulder = this.markOf(this.joints[0])
          const elbow = this.markOf(this.joints[1])
          const wrist = this.markOf(this.joints[2])
          return [
            ...lineMarks(shoulder, elbow, clearance.step).slice(1),
            ...lineMarks(elbow, wrist, clearance.step).slice(1),
          ]
        }),
        head: this.markOf(member.head(this.joints[0])),
        tool,
        touch: this.touches[index] ?? [],
        carried: [],
      }
    })
    const parked = this.phase === 'ready' || this.phase === 'working'
    const wheels: WheelRest[] = []
    const wells: WheelRest[] = []
    for (const [wheel, place] of this.wheelPlaces.entries()) {
      if (parked) wells.push(this.wheelRest(wheel))
      if (!place.held) {
        if (parked) wheels.push(this.wheelRest(wheel))
        continue
      }
      const disc = this.discOf(place.position, place.yaw, Math.abs(place.tilt) > Math.PI / 4, wheel)
      const carrier = this.wheelCarrier[wheel] ?? null
      const item = { name: 'held', solid: discBlock('held', disc), marks: discMarks(disc) }
      if (carrier === null) solids.push(discBlock('fresh', disc))
      else people[carrier]?.carried.push(item)
    }
    if (parked) {
      solids.push(...carSolids(this.car, this.centre, this.lift, wells))
      for (const wheel of wheels) solids.push(wheelSolid(wheel))
    } else {
      const { u, v, heading } = this.sample
      const { front: ahead, rear, halfWidth } = this.car
      const cos = Math.cos(heading)
      const sin = Math.sin(heading)
      const span = Math.max(0, (ahead + rear) / 2 - halfWidth)
      const middle = (ahead - rear) / 2
      const at = (along: number, aside: number) => ({
        u: u + cos * along - sin * aside,
        v: v + sin * along + cos * aside,
      })
      const band = clearance.band
      for (const [from, to, half] of [
        [at(middle - span, 0), at(middle + span, 0), halfWidth],
        [at(ahead - band, band - halfWidth), at(ahead - band, halfWidth - band), band],
        [at(band - rear, band - halfWidth), at(band - rear, halfWidth - band), band],
      ] as const)
        solids.push({ kind: 'bar', name: 'car', from, to, half, y0: 0, y1: this.car.height + 0.2 })
    }
    for (const [wheel, props] of this.wheelProps.entries()) {
      if (props.fresh.visible && props.fresh.parent)
        solids.push(
          discBlock(
            'fresh',
            this.discOf(props.fresh.position, props.fresh.rotation.y, false, wheel),
          ),
        )
      if (props.spent.visible && props.spent.parent)
        solids.push(
          discBlock(
            'spent',
            this.discOf(
              props.spent.position,
              props.spent.rotation.y,
              Math.abs(props.spent.rotation.z) > Math.PI / 4,
              wheel,
            ),
          ),
        )
    }
    for (const trolley of this.trolleys) {
      const at = this.spotOf(trolley.position, { u: 0, v: 0 })
      const half = standLayout.half
      solids.push(
        block(
          'trolley',
          at.u - half,
          at.u + half,
          at.v - half,
          at.v + half,
          0,
          carryLayout.floor + standLayout.height + 0.14,
        ),
      )
    }
    for (const [index, stand] of this.stands.entries()) {
      const at = this.markOf(stand.position)
      const reach = pedestal.base + 0.01
      const solid: Solid = {
        kind: 'bar',
        name: 'stand',
        from: { u: at.u, v: at.v },
        to: { u: at.u, v: at.v },
        half: reach,
        y0: at.y,
        y1: at.y + pedestal.height + 0.02,
      }
      const state = this.standing[index]
      if (state === 'parked' || state === 'floor') solids.push(solid)
      else {
        const marks: Mark[] = []
        for (let spoke = 0; spoke < 8; spoke++)
          for (const y of [at.y, at.y + pedestal.height / 2, at.y + pedestal.height])
            marks.push({
              u: at.u + Math.cos((spoke * Math.PI) / 4) * reach,
              v: at.v + Math.sin((spoke * Math.PI) / 4) * reach,
              y,
            })
        people[index]?.carried.push({ name: 'stand', solid, marks })
      }
    }
    for (const [index, part] of this.props.parts.entries()) {
      if (!part.visible) continue
      const pieces = this.partPieces(part)
      const carrier = this.partCarrier[index] ?? null
      if (carrier === null) solids.push(...pieces.map((piece) => piece.solid))
      else
        for (const piece of pieces)
          people[carrier]?.carried.push({ name: 'part', solid: piece.solid, marks: piece.marks })
    }
    const eye = this.site ? this.site.worldToLocal(this.point.copy(this.camera)) : this.camera
    return { solids, people, moving: this.shifting, lens: this.markOf(eye) }
  }
  private partPieces(part: THREE.Object3D) {
    return partLayout.pieces.map(([x0, x1, y0, y1, z0, z1]) => {
      const marks: Mark[] = []
      for (const x of [x0, (x0 + x1) / 2, x1])
        for (const y of [y0, y1])
          for (const z of [z0, (z0 + z1) / 2, z1]) {
            this.aim.set(x, y, z).applyEuler(part.rotation).add(part.position)
            marks.push(this.markOf(this.aim))
          }
      const solid = block(
        'part',
        Math.min(...marks.map((mark) => mark.u)),
        Math.max(...marks.map((mark) => mark.u)),
        Math.min(...marks.map((mark) => mark.v)),
        Math.max(...marks.map((mark) => mark.v)),
        Math.min(...marks.map((mark) => mark.y)),
        Math.max(...marks.map((mark) => mark.y)),
      )
      return { solid, marks }
    })
  }
  private work(job: GarageJob, dt: number) {
    const stage = this.stages[this.stage]
    if (!stage) {
      this.complete(job)
      return
    }
    for (const track of stage.tracks) track.update(dt)
    if (!stageDone(stage)) return
    this.stage++
    if (this.stage >= this.stages.length) this.complete(job)
  }
  private walkStep(index: number, to: () => Spot, facing: () => number | null, wide = false): Step {
    const member = this.crew[index] as CrewMember
    return {
      time: 0,
      begin: () => this.send(index, to(), facing(), wide),
      until: () => !member.walking,
    }
  }
  private standsClear(index: number) {
    const member = this.crew[index] as CrewMember
    const at = this.spotOf(member.root.position, this.spot)
    const margin = crewSpace.clear + 0.3
    if (distanceToRect(this.plan.car, at) < margin) return false
    for (const rect of liftRects(true, this.reach.across, this.reach.along))
      if (distanceToRect(rect, at) < margin) return false
    return true
  }
  private clearStep(spot?: (index: number) => Spot): Step {
    return {
      time: 0,
      begin: () => {
        for (const [index, member] of this.crew.entries()) {
          if (this.standsClear(index)) continue
          member.crouch = member.kneel = member.lean = 0
          member.work(null)
          member.look(null)
          if (this.standing[index] !== 'hand') member.grip(null, null)
          this.touches[index] = []
          this.send(index, spot ? spot(index) : this.clearSpot(index), this.faceCar(index))
        }
      },
      until: () => this.crew.every((_member, index) => this.standsClear(index)),
    }
  }
  private liftSteps(
    up: boolean,
    wanted: number = liftGeometry.rise,
    spot?: (index: number) => Spot,
  ): Step[] {
    const rise = liftRise(this.car, wanted)
    const swing: Step = {
      time: garageTiming.swing,
      begin: () => {
        if (up) this.height = rise
      },
      run: (t) => {
        this.swing = up ? ease(t) : 1 - ease(t)
      },
    }
    const move: Step = {
      time: garageTiming.raise * (0.7 + 0.25 * rise),
      begin: () => this.hooks.hiss(0.22, 420),
      run: (t) => {
        this.travel = up ? ease(t) : 1 - ease(t)
      },
      end: () => this.hooks.hiss(0, 1000),
    }
    return up ? [this.clearStep(spot), swing, move] : [this.clearStep(spot), move, swing]
  }
  private view(shot: Shot, focus?: Spot, height?: number): Step {
    return { time: 0, begin: () => this.frame(shot, focus, height) }
  }
  private frame(shot: Shot, focus?: Spot, height?: number) {
    this.shot = shot
    if (focus) this.aimAt(focus)
    if (height !== undefined) this.focusHeight = height
  }
  private follow(index: number, height: number, tight = false, any = false) {
    if (index !== 0 && !any) return
    const member = this.crew[index] as CrewMember
    const at = this.spotOf(member.root.position, this.spot)
    const wide: Shot = this.shot === 'bow' || this.shot === 'quarter' ? this.shot : 'quarter'
    const next: Shot = at.v > bay.v + 0.08 ? 'bow' : at.v < bay.v - 0.08 ? 'quarter' : wide
    this.shot = tight ? 'hub' : next
    this.focus.u = (at.u + bay.u + this.car.halfWidth) / 2
    this.focus.v = at.v
    this.focusHeight = height
  }
  private aimAt(focus: Spot) {
    this.focus.u = focus.u
    this.focus.v = focus.v
  }
  private hub(index: number, target: THREE.Vector3) {
    this.hooks.wheelHub(index, target)
    if (this.site) this.site.worldToLocal(target)
    return target
  }
  private carryPoint(
    member: CrewMember,
    target: THREE.Vector3,
    height: number = carryLayout.height,
    ahead: number = carryLayout.ahead,
  ) {
    const facing = member.facing
    const bob = Math.sin(this.clock * 7.5) * 0.012 * Math.min(1, member.speed)
    return target.set(
      member.root.position.x + Math.sin(facing) * ahead,
      carryLayout.floor + height + bob,
      member.root.position.z + Math.cos(facing) * ahead,
    )
  }
  private hands(member: CrewMember, centre: THREE.Vector3, radius: number, flat = 0) {
    const facing = member.facing
    const sx = Math.cos(facing)
    const sz = -Math.sin(facing)
    const wide = radius * (0.94 - flat * 0.33)
    const x = centre.x + sz * flat * radius * 0.56
    const z = centre.z - sx * flat * radius * 0.56
    const y = centre.y + flat * 0.15
    this.other.set(x + sx * wide, y, z + sz * wide)
    this.third.set(x - sx * wide, y, z - sz * wide)
    member.grip(this.other, this.third)
  }
  private probe(from: THREE.Vector3, toward: THREE.Vector3, hit: SurfaceHit) {
    const site = this.site
    if (!site) return false
    site.localToWorld(this.fourth.copy(from))
    site.localToWorld(this.aim.copy(toward))
    if (!this.hooks.probe(this.fourth, this.aim, hit)) return false
    site.worldToLocal(hit.point)
    hit.normal.applyQuaternion(this.turn.copy(site.quaternion).invert())
    return true
  }
  private panel(
    index: number,
    lead: number,
    along: boolean,
    wave: number,
    hit: SurfaceHit,
    lowest = 0.22,
  ) {
    const member = this.crew[index] as CrewMember
    const at = this.spotOf(member.root.position, this.spot)
    const rect = this.plan.car
    const { car } = this
    const travel = member.facing - member.crab
    const from = {
      u: at.u + (along ? 0 : -Math.cos(travel) * lead),
      v: at.v + (along ? lead : this.side * Math.sin(travel) * lead),
    }
    if (
      from.u > rect.u0 - 0.1 &&
      from.u < rect.u1 + 0.1 &&
      from.v > rect.v0 - 0.1 &&
      from.v < rect.v1 + 0.1
    )
      return false
    const inner = { u: bay.u, v: clamp(from.v, rect.v0 + 0.5, rect.v1 - 0.5) }
    const base = carryLayout.floor + this.lift
    if (wave <= workLayout.side) {
      const low = Math.max(lowest, car.clearance + 0.1)
      const y = base + low + (car.height * 0.93 - low) * (wave / workLayout.side)
      if (
        !this.probe(
          this.place(from.u, from.v, y, this.point),
          this.place(inner.u, inner.v, y, this.other),
          hit,
        )
      )
        return false
      const struck = this.spotOf(hit.point, this.spot)
      return (
        Math.abs(struck.u - bay.u) > car.halfWidth * workLayout.flank ||
        struck.v < rect.v0 + 0.1 ||
        struck.v > rect.v1 - 0.1
      )
    }
    const t = (wave - workLayout.side) / (1 - workLayout.side)
    const du = from.u - inner.u
    const dv = from.v - inner.v
    const far = Math.max(0.01, Math.hypot(du, dv))
    const reach = car.halfWidth * (0.85 - 0.6 * t)
    const u = inner.u + (du / far) * reach
    const v = inner.v + (dv / far) * reach
    return this.probe(
      this.place(u, v, base + car.height + 0.4, this.point),
      this.place(u, v, base - 0.05, this.other),
      hit,
    )
  }
  private land(kind: CoverKind, hit: SurfaceHit, gain = 1) {
    const { normal } = hit
    const top = Math.max(normal.y, Math.abs(normal.x) * 0.9) > Math.abs(normal.z)
    this.site?.localToWorld(this.fourth.copy(hit.point))
    this.hooks.cover(kind, this.fourth, workLayout.stamp[kind], top, gain)
  }
  private aimClear(tool: CrewTool, joint: THREE.Vector3, goal: THREE.Vector3, far: number) {
    if (far < 0.1) return false
    const length = toolReach[tool]
    const out = clamp(far - length - 0.18, 0.08, crewLayout.hold)
    const rect = this.plan.car
    const low = carryLayout.floor + this.lift + this.car.clearance - 0.07
    const high = carryLayout.floor + this.lift + this.car.height + 0.07
    const margin = workLayout.aim
    for (const reach of [
      out,
      out + length * 0.25,
      out + length * 0.5,
      out + length * 0.75,
      out + length,
    ]) {
      this.fourth
        .copy(goal)
        .sub(joint)
        .multiplyScalar(reach / far)
        .add(joint)
      const at = this.spotOf(this.fourth, this.spot)
      for (const post of bayPosts) if (distanceToRect(post, at) < margin.post) return false
      if (this.fourth.y < low || this.fourth.y > high) continue
      if (distanceToRect(rect, at) < margin.car) return false
    }
    return true
  }
  private postsClear(from: THREE.Vector3, to: THREE.Vector3) {
    const a = this.spotOf(from, { u: 0, v: 0 })
    const b = this.spotOf(to, { u: 0, v: 0 })
    return legClear(bayPosts, a, b, 0.14)
  }
  private spray(index: number, kind: 'foam' | 'rinse' | 'paint', dt: number) {
    const member = this.crew[index] as CrewMember
    const site = this.site
    if (!site) return false
    const tip = site.worldToLocal(member.toolTip(this.tip))
    const aimed = this.hit.point
    this.third.copy(aimed).sub(tip)
    const far = this.third.length()
    if (far < 0.05) return false
    this.third.multiplyScalar((far + 0.4) / far).add(tip)
    const from = this.other.copy(tip)
    if (!this.postsClear(from, aimed)) return false
    if (!this.probe(from, this.third, this.struck)) return false
    const struck = this.struck
    if (kind === 'paint' && !struck.paint) return false
    const nozzle = site.localToWorld(this.other.copy(tip))
    const landed = site.localToWorld(this.third.copy(struck.point))
    if (kind === 'paint') {
      this.mist.cone(nozzle, landed, 1500, dt, 0.32, 3.4)
      this.hooks.hiss(0.42, 3200)
      this.land('paint', struck, workLayout.gain.paint)
      return true
    }
    if (kind === 'foam') {
      this.mist.cone(nozzle, landed, 900, dt, 0.2, 5.2)
      this.props.jet(index, tip, struck.point, 0.11, 0.2)
      this.hooks.hiss(0.5, 900)
      this.land('foam', struck)
      this.wetFloor = Math.min(0.5, this.wetFloor + dt * 0.12)
      return true
    }
    this.water.cone(nozzle, landed, 1100, dt, 0.06, 9)
    this.props.jet(index, tip, struck.point, 0.04, 0.5)
    this.fourth.copy(nozzle).sub(landed).normalize()
    this.splash.burst(landed, this.fourth, 260, dt, 2.6)
    const sill = this.bayPose.y + this.lift + Math.max(0.2, this.car.clearance)
    if (landed.y > sill + 0.1) {
      this.fourth.set(landed.x, sill, landed.z)
      this.aim.set(landed.x, this.bayPose.y, landed.z)
      this.water.emit(this.fourth, this.aim, 70, dt, 0.5, 0.42, 0.9)
    }
    this.hooks.hiss(0.85, 2400)
    this.hooks.sheen(1)
    this.land('rinse', struck)
    this.wetFloor = Math.min(1, this.wetFloor + dt * 0.26)
    return true
  }
  private rangePass(
    index: number,
    tool: CrewTool,
    kind: 'foam' | 'rinse' | 'paint',
    path: () => Spot[],
    part: 'side' | 'top' | 'all',
    leads: readonly number[],
    crabbed: boolean,
  ): Step[] {
    const member = this.crew[index] as CrewMember
    const side = this.memberSide(index)
    let phase = index * 0.37
    let heading = 1
    let aiming = false
    const held = new THREE.Vector3()
    return [
      {
        time: 0,
        begin: () => {
          member.hold(tool)
          this.touches[index] = []
          this.send(index, path()[0] as Spot, this.faceCar(index))
        },
        run: () => this.follow(index, 0.95),
        until: () => !member.walking,
      },
      {
        time: 0,
        begin: () => {
          const points = path()
          const first = points[0] as Spot
          const last = points[points.length - 1] as Spot
          heading = Math.sign(last.v - first.v) || 1
          void first
          this.route.length = 0
          for (const point of points.slice(1)) this.route.push(this.side * point.v, -point.u)
          member.pace = tool === 'lance' ? workLayout.pass.lance : workLayout.pass.spray
          member.brace = tool === 'lance'
          const wanted = this.facingTo(-side, 0) - this.facingTo(0, heading)
          member.crab = crabbed
            ? clamp(Math.atan2(Math.sin(wanted), Math.cos(wanted)), -0.6, 0.6)
            : 0
          member.walk(this.route, null)
        },
        run: (_t, dt) => {
          phase += dt * workLayout.strokes
          const cycle = phase % 1
          const swing = cycle < 0.5 ? cycle * 2 : 2 - cycle * 2
          const wave =
            part === 'side'
              ? swing * workLayout.side
              : part === 'top'
                ? workLayout.side + 0.02 + swing * (1 - workLayout.side - 0.02)
                : swing
          let found = false
          for (const lead of leads) {
            if (!this.panel(index, lead, false, wave, this.hit)) continue
            member.shoulder(-1, this.third)
            this.third.y -= 0.1
            const near = this.third.distanceTo(this.hit.point)
            if (!this.aimClear(tool, this.third, this.hit.point, near)) continue
            this.other.copy(this.hit.point)
            if (
              this.probe(this.third, this.other, this.struck) &&
              this.struck.point.distanceTo(this.third) < near - 0.05
            )
              continue
            member.work(this.hit.point, false, 0.18)
            member.look(this.hit.point)
            held.copy(this.hit.point)
            aiming = true
            found = this.spray(index, kind, dt)
            if (found) break
          }
          if (!found) {
            this.hooks.hiss(0, 1000)
            if (aiming) {
              member.shoulder(-1, this.third)
              this.third.y -= 0.1
              if (!this.aimClear(tool, this.third, held, this.third.distanceTo(held))) {
                member.work(null)
                member.look(null)
                aiming = false
              }
            }
          }
          this.follow(index, 0.95)
        },
        until: () => !member.walking,
        end: () => {
          member.work(null)
          member.look(null)
          member.brace = false
          member.pace = 0
          member.crab = 0
          this.hooks.hiss(0, 1000)
        },
      },
    ]
  }
  private contactPass(
    index: number,
    tool: CrewTool,
    kind: CoverKind,
    radius: number,
    from: number,
    to: number,
  ): Step[] {
    const member = this.crew[index] as CrewMember
    const side = this.memberSide(index)
    const steps: Step[] = []
    const count = workLayout.stations
    for (let station = 0; station < count; station++) {
      const v = from + ((to - from) * (station + 0.5)) / count
      steps.push(
        {
          time: 0,
          begin: () => {
            if (station === 0) member.hold(tool)
            this.touches[index] = []
            this.send(index, { u: this.plan.band(side), v }, this.faceCar(index))
          },
          run: () => this.follow(index, 0.9),
          until: () => !member.walking,
        },
        {
          time: garageTiming.station,
          begin: () => {
            this.touches[index] = ['car', 'wheel']
            member.lean = 0.22
            member.crouch = 0.24
          },
          run: (t) => {
            const arm =
              this.side * member.shoulder(-1, this.third).x - this.side * member.root.position.x
            const sweep = arm + Math.sin(t * Math.PI * 3) * 0.32
            const wave = 0.5 - 0.5 * Math.cos(t * Math.PI * 2.5 + station)
            this.follow(index, 0.9)
            const goal = this.hit.point
            let found = false
            for (const pick of [wave, wave * workLayout.side, workLayout.side * 0.78]) {
              if (!this.panel(index, sweep, true, pick, this.hit, 0.5)) continue
              member.shoulder(-1, this.third)
              this.third.y -= 0.1
              const span = this.third.distanceTo(goal)
              if (span > crewLayout.reach + toolReach[tool] - 0.01) continue
              this.other.copy(goal)
              if (
                this.probe(this.third, this.other, this.struck) &&
                this.struck.point.distanceTo(this.third) < span - 0.05
              )
                continue
              this.fourth.copy(goal).sub(this.third).normalize()
              if (this.fourth.dot(this.hit.normal) > -0.35) continue
              found = true
              break
            }
            if (!found) return
            const contact = member.toolTip(this.fourth)
            this.site?.worldToLocal(contact)
            if (member.reached && contact.distanceTo(member.tip) < workLayout.contact) {
              this.site?.localToWorld(contact)
              const { normal } = this.hit
              const top = Math.max(normal.y, Math.abs(normal.x) * 0.9) > Math.abs(normal.z)
              this.hooks.cover(kind, this.fourth, radius, top)
              if (kind === 'paint') {
                this.slid = Math.min(0.2, this.slid + 0.0004)
                this.hooks.slide(this.slid)
              }
            }
            member.work(goal, true)
            member.look(goal)
            const height = goal.y - carryLayout.floor
            member.crouch = clamp((1.15 - height) * 0.95, 0.08, 0.55)
            member.lean = 0.22
          },
          end: () => {
            member.work(null)
            member.look(null)
            member.crouch = member.lean = 0
            this.touches[index] = []
          },
        },
      )
    }
    return steps
  }
  private raising(kind: CoverKind, time: number): Step {
    return { time, run: (t) => this.hooks.coverRaise(kind, ease(t)) }
  }
  private laneRun(index: number, forward: boolean): Spot[] {
    const side = this.memberSide(index)
    const u = bay.u + side * (this.car.halfWidth + crewSpace.spray)
    const rect = this.plan.car
    const ends = [
      { u, v: Math.max(rect.v0 - 0.3, this.plan.trolley(side).v + 0.95) },
      { u, v: Math.min(rect.v1 + 0.3, bayInterior.v1 - 1.25) },
    ]
    return forward ? ends : ends.reverse()
  }
  private bandRun(index: number, forward: boolean): Spot[] {
    const side = this.memberSide(index)
    const u = this.plan.band(side)
    const rect = this.plan.car
    const tail = this.plan.tail
    const nose = this.plan.nose
    const near = bay.u + side * 0.45
    const points = [
      { u: near, v: tail },
      { u, v: tail },
      { u, v: nose },
      { u: near, v: nose },
    ]
    if (nose - rect.v1 < 0.42) points.pop()
    return forward ? points : points.reverse()
  }
  private paintStages(color: string): Stage[] {
    const coat = [0, 1].map(
      (index) =>
        new Track([
          ...this.rangePass(
            index,
            'spray',
            'paint',
            () => this.bandRun(index, true),
            'side',
            [0.75, 0.5, 0.25, -0.25],
            false,
          ),
          ...this.rangePass(
            index,
            'spray',
            'paint',
            () => this.bandRun(index, false),
            'top',
            [0.75, 0.5, 0.25, -0.25],
            false,
          ),
        ]),
    )
    const begin = new Track([
      {
        time: 0,
        begin: () => {
          this.hooks.washing(false)
          this.hooks.paintTint(color)
          this.hooks.coverFill('paint', 0)
          this.mist.style(this.tint.set(color).lerp(this.white, 0.23), 0.115, 0.56, 0.5, 2.4)
        },
      },
    ])
    return [
      { label: 'Spraying the new colour', tracks: [begin, ...coat] },
      {
        label: 'Letting it cure',
        tracks: [
          new Track([
            {
              time: 0,
              begin: () => {
                this.hooks.hiss(0, 1000)
                this.hooks.sheen(1)
                this.frame('ready')
                this.homeCrew(false)
              },
            },
            this.raising('paint', garageTiming.cure),
          ]),
        ],
      },
    ]
  }
  private washStages(): Stage[] {
    const rect = this.plan.car
    const pass = (make: (index: number) => Step[]) => [0, 1].map((index) => new Track(make(index)))
    const begin = new Track([
      {
        time: 0,
        begin: () => {
          this.slid = 0
          this.hooks.slide(0)
          this.hooks.washing(true)
          for (const kind of ['paint', 'foam', 'rinse', 'dry'] as const)
            this.hooks.coverFill(kind, 0)
          this.mist.style('#fbfdff', 0.1, 0.8, 1.6, 1.2)
          this.water.style('#dcecf8', 0.05, 0.75, 4.2, 0.4)
          this.splash.style('#e4f0f8', 0.03, 0.65, 7, 1.2)
        },
      },
    ])
    return [
      {
        label: 'Covering it in foam',
        tracks: [
          begin,
          ...pass((index) =>
            this.rangePass(
              index,
              'lance',
              'foam',
              () => this.laneRun(index, true),
              'all',
              [0.3, 1, -0.6],
              true,
            ),
          ),
        ],
      },
      {
        label: 'Scrubbing',
        tracks: pass((index) =>
          this.contactPass(index, 'sponge', 'paint', workLayout.wipe, rect.v1, rect.v0),
        ),
      },
      {
        label: 'Rinsing it off',
        tracks: [
          ...pass((index) =>
            this.rangePass(
              index,
              'lance',
              'rinse',
              () => this.laneRun(index, true),
              'all',
              [0.3, 1, -0.6],
              true,
            ),
          ),
        ],
      },
      {
        label: 'Drying off',
        tracks: [
          new Track([
            {
              time: 0,
              begin: () => {
                this.hooks.hiss(0, 1000)
                this.drying = true
              },
            },
          ]),
          ...pass((index) =>
            this.contactPass(index, 'cloth', 'dry', workLayout.stamp.dry, rect.v1, rect.v0),
          ),
        ],
      },
      {
        label: 'Finishing up',
        tracks: [
          new Track([
            {
              time: 0,
              begin: () => {
                this.drying = false
                this.frame('ready')
                this.homeCrew(false)
              },
            },
            { time: garageTiming.sheet },
          ]),
        ],
      },
    ]
  }
  private standRest(index: number, target: THREE.Vector3) {
    const parked = this.plan.trolley(this.memberSide(index))
    return this.place(parked.u, parked.v + 0.38, carryLayout.floor, target)
  }
  private parkStand(index: number) {
    const stand = this.stands[index] as THREE.Group
    this.standRest(index, stand.position)
    stand.rotation.y = 0
    this.standing[index] = 'parked'
    this.obstacles.set(
      `stand${index}`,
      this.around(this.spotOf(stand.position, { u: 0, v: 0 }), 0.15),
    )
    this.crew[index]?.reachLeft(null)
  }
  private standCarry(member: CrewMember, target: THREE.Vector3) {
    const facing = member.facing
    const { ahead, lift } = standLayout.carry
    return target.set(
      member.root.position.x + Math.sin(facing) * ahead,
      carryLayout.floor + lift,
      member.root.position.z + Math.cos(facing) * ahead,
    )
  }
  private gearUp(index: number): Step[] {
    const member = this.crew[index] as CrewMember
    const stand = this.stands[index] as THREE.Group
    const from = new THREE.Vector3()
    const to = new THREE.Vector3()
    return [
      this.walkStep(
        index,
        () => this.homeSpot(index),
        () => this.facingTo(0, -1),
      ),
      {
        time: 0.35,
        begin: () => {
          from.copy(stand.position)
          this.standing[index] = 'lifting'
          this.obstacles.delete(`stand${index}`)
          member.hold('wrench')
        },
        run: (t) => {
          swung(stand.position, member.root.position, from, this.standCarry(member, to), ease(t))
          member.lean = 0.1 * Math.sin(t * Math.PI)
          member.reachLeft(
            this.fourth.copy(stand.position).setY(stand.position.y + pedestal.height + 0.07),
          )
        },
        end: () => {
          member.lean = 0
          this.standing[index] = 'hand'
        },
      },
    ]
  }
  private gearDown(index: number): Step[] {
    const member = this.crew[index] as CrewMember
    const stand = this.stands[index] as THREE.Group
    const from = new THREE.Vector3()
    const to = new THREE.Vector3()
    return [
      this.walkStep(
        index,
        () => this.homeSpot(index),
        () => this.facingTo(0, -1),
        true,
      ),
      {
        time: 0.35,
        begin: () => {
          from.copy(stand.position)
          this.standRest(index, to)
          this.standing[index] = 'lifting'
          member.lean = 0.2
        },
        run: (t) => {
          swung(stand.position, member.root.position, from, to, ease(t))
          member.reachLeft(
            this.fourth.copy(stand.position).setY(stand.position.y + pedestal.height + 0.07),
          )
        },
        end: () => {
          this.parkStand(index)
          member.hold('none')
          member.lean = 0
        },
      },
    ]
  }
  private wheelSteps(index: number, wheel: number, style: WheelStyle, finish: RimFinish): Step[] {
    const member = this.crew[index] as CrewMember
    const stand = this.stands[index] as THREE.Group
    const side = this.memberSide(index)
    const size = this.hooks.wheelSize(wheel)
    const place = this.wheelPlaces[wheel] as WheelPlace
    const hub = new THREE.Vector3()
    const out = new THREE.Vector3(0, 0, -side)
    const from = new THREE.Vector3()
    const to = new THREE.Vector3()
    const nut = new THREE.Vector3()
    const hand = new THREE.Vector3()
    const steady = new THREE.Vector3()
    const rest = this.hub(wheel, new THREE.Vector3())
    const measured = { u: -rest.z, v: this.side * rest.x }
    const fore = measured.v >= this.centre
    const face = { u: measured.u + side * (size.width / 2), v: measured.v }
    const away = fore ? 1 : -1
    const left = this.leftward(index)
    const back = {
      u: face.u + side * (wheelLayout.out + wheelLayout.back),
      v: face.v + left * wheelLayout.along,
    }
    const kneel = { u: face.u + side * wheelLayout.out, v: face.v + left * wheelLayout.along }
    const outside = this.car.halfWidth + size.width / 2 + carryLayout.ahead + 0.06
    const approach = {
      u: side > 0 ? Math.max(kneel.u, bay.u + outside) : Math.min(kneel.u, bay.u - outside),
      v: kneel.v,
    }
    const spentSpot = this.spentSpot(wheel, index, fore)
    const freshSpot = this.freshSpot(wheel, index, fore)
    const standSpot = {
      u: face.u + side * wheelLayout.tray.out,
      v: kneel.v - away * wheelLayout.tray.along,
    }
    const standAt = this.place(standSpot.u, standSpot.v, carryLayout.floor, new THREE.Vector3())
    const clear = this.car.halfWidth + standLayout.carry.reach + 0.06
    const arrive = {
      u: side > 0 ? Math.max(kneel.u, bay.u + clear) : Math.min(kneel.u, bay.u - clear),
      v: kneel.v,
    }
    const faceWheel = this.facingTo(face.u - kneel.u, face.v - kneel.v)
    const faceOut = this.facingTo(side, 0)
    const faceLay = this.facingTo(0, away)
    const onHub = this.bayYaw - (this.site?.rotation.y ?? 0)
    const axleOut = Math.sign(Math.cos(onHub) * out.x - Math.sin(onHub) * out.z) || 1
    const nutYaw = Math.atan2(-out.z, out.x)
    const layYaw = carryYaw(faceLay, axleOut)
    const spentAt = this.place(
      spentSpot.u,
      spentSpot.v,
      carryLayout.floor + size.width / 2 + 0.005,
      new THREE.Vector3(),
    )
    const freshAt = this.place(
      freshSpot.u,
      freshSpot.v,
      carryLayout.floor + size.width / 2 + 0.005,
      new THREE.Vector3(),
    )
    const freshYaw = carryYaw(faceOut, axleOut)
    let fromYaw = 0
    const nutAt = (order: number, depth: number, target: THREE.Vector3) => {
      const angle = (order / nutLayout.perWheel) * Math.PI * 2 + 0.3
      const across = Math.sin(angle) * nutLayout.ring
      return target
        .copy(hub)
        .addScaledVector(out, size.width * 0.3 + depth)
        .setY(hub.y + Math.cos(angle) * nutLayout.ring)
        .add(this.aim.set(out.z * across, 0, -out.x * across))
    }
    const inTray = (order: number, target: THREE.Vector3) =>
      target
        .copy(standAt)
        .setY(carryLayout.floor + pedestal.height + 0.02)
        .add(this.aim.set(((order % 3) - 1) * 0.07, 0, ((order % 2) - 0.5) * 0.08))
    const steadied = () => {
      steady.copy(hub).addScaledVector(out, size.width * 0.5 + 0.02)
      steady.y += size.radius * 0.86
      member.reachLeft(steady)
    }
    const palm = new THREE.Vector3()
    const collect = (order: number, target: THREE.Vector3) =>
      target.copy(palm).add(this.aim.set(((order % 3) - 1) * 0.034, 0, (order % 2) * 0.034))
    const grasp = new THREE.Vector3()
    const shoulderAt = new THREE.Vector3()
    const elbowAt = new THREE.Vector3()
    const trayHand = (t: number) => {
      hand.lerpVectors(palm, standAt, t)
      hand.y += (pedestal.height + 0.08) * t + Math.sin(t * Math.PI) * 0.09
      member.reachLeft(hand)
    }
    const palmAt = new THREE.Vector3()
    const trayAt = new THREE.Vector3()
    const nutSpot = new THREE.Vector3()
    const cupAt = new THREE.Vector3()
    let held = 1
    const nestle = (want: 0 | 1, open: boolean, cupped: number, dt: number) => {
      this.cradles.push(() => {
        member.limb(1, shoulderAt, elbowAt, grasp)
        palmAt.subVectors(grasp, elbowAt).setLength(nutLayout.palm).add(grasp)
        const reached = palmAt.distanceTo(inTray(2, trayAt)) < nutLayout.grasp * 2
        if (held !== want && (open || reached))
          held = want
            ? Math.min(1, held + dt / nutLayout.handoff)
            : Math.max(0, held - dt / nutLayout.handoff)
        const seated = 1 - ease(held)
        for (let order = 0; order < nutLayout.perWheel; order++) {
          nutSpot
            .copy(palmAt)
            .add(this.aim.set(((order % 3) - 1) * 0.03, -0.02, ((order % 2) - 0.5) * 0.03))
          if (cupped > 0) nutSpot.lerp(collect(order, cupAt), cupped)
          nutSpot.lerp(inTray(order, trayAt), seated)
          this.props.nut(this.props.slot(wheel, order), nutSpot, nutYaw * (1 - seated))
        }
      })
    }
    const carried = () => {
      this.carryPoint(member, place.position)
      place.yaw = carryYaw(member.facing, axleOut)
      this.hands(member, place.position, size.radius)
      member.lean = 0.08
    }
    const tight = () => {
      if (index !== 0 || fore !== left < 0) return
      this.frame('hub', face, hub.y)
    }
    const wide = () => {
      if (index === 0) this.frame('high')
    }
    const steps: Step[] = [
      this.walkStep(
        index,
        () => arrive,
        () => faceWheel,
      ),
      {
        time: 0.36,
        begin: () => {
          from.copy(stand.position)
          this.standing[index] = 'lifting'
        },
        run: (t) => {
          swung(stand.position, member.root.position, from, standAt, ease(t))
          stand.rotation.y = 0
          member.lean = 0.1 * Math.sin(t * Math.PI)
          member.reachLeft(
            this.fourth.copy(stand.position).setY(stand.position.y + pedestal.height + 0.07),
          )
        },
        end: () => {
          stand.position.copy(standAt)
          this.standing[index] = 'floor'
          this.obstacles.set(`stand${index}`, this.around(standSpot, 0.15))
          member.reachLeft(null)
          member.lean = 0
        },
      },
      this.walkStep(
        index,
        () => kneel,
        () => faceWheel,
      ),
      {
        time: 0.5,
        begin: () => {
          this.hub(wheel, hub)
          palm.copy(hub).addScaledVector(out, size.width * 0.5 + 0.16)
          palm.x += this.side * left * 0.17
          palm.y -= 0.11
          this.touches[index] = ['wheel', 'car', 'held', 'stand']
          for (let order = 0; order < nutLayout.perWheel; order++)
            this.props.nut(this.props.slot(wheel, order), nutAt(order, 0, nut), nutYaw)
          member.look(hub)
          tight()
        },
        run: (t) => {
          member.kneel = ease(t)
          member.lean = 0.3 * ease(span(t, 0.1, 1))
          if (t > 0.1) member.work(nutAt(0, 0.12 * (1 - ease(t)), nut), true)
          member.reachLeft(palm)
        },
      },
    ]
    for (let order = 0; order < nutLayout.perWheel; order++)
      steps.push(
        {
          time: garageTiming.loosen,
          begin: () => {
            if (order % 2 === 0) this.hooks.ratchet()
            member.spin = 46
            member.effort = 0.7
          },
          run: (t) => {
            const backed = 0.045 * ease(t)
            member.work(nutAt(order, backed, nut), true)
            this.props.nut(this.props.slot(wheel, order), nutAt(order, backed, nut), nutYaw, t * 16)
          },
          end: () => {
            member.spin = 0
            member.effort = 0
          },
        },
        {
          time: garageTiming.pick,
          begin: () => {
            from.copy(nutAt(order, 0.045, nut))
            collect(order, to)
          },
          run: (t) => {
            const carry = ease(t)
            const next = Math.min(order + 1, nutLayout.perWheel - 1)
            member.work(
              nutAt(
                order + (next - order) * carry,
                0.045 * (1 - carry) + 0.08 * Math.sin(t * Math.PI),
                nut,
              ),
              true,
            )
            hand.lerpVectors(from, to, carry)
            this.props.nut(this.props.slot(wheel, order), hand, nutYaw, carry * 2)
          },
        },
      )
    steps.push(
      {
        time: 0.86,
        begin: () => member.work(null),
        run: (t, dt) => {
          if (t < 0.36) held = 1
          if (t <= 0.68) {
            trayHand(ease(span(t, 0, 0.42)))
            nestle(t < 0.36 ? 1 : 0, t > 0.56, 1 - ease(span(t, 0, 0.12)), dt)
          } else {
            to.copy(hub).addScaledVector(out, size.width * 0.55)
            const offset = this.side * left * size.radius * 0.88
            this.other.copy(to).setX(to.x + offset)
            this.third.copy(to).setX(to.x - offset)
            member.grip(hand.lerp(this.other, ease(span(t, 0.68, 1))), this.third)
          }
        },
      },
      {
        time: 0.55,
        begin: () => {
          place.held = true
          this.wheelCarrier[wheel] = index
          place.yaw = onHub
          place.tilt = 0
          this.props.hub(wheel, to.copy(hub).addScaledVector(out, -size.width * 0.12), nutYaw)
        },
        run: (t) => {
          place.position.copy(hub).addScaledVector(out, carryLayout.pull * easeBack(t))
          place.position.y -= Math.sin(t * Math.PI) * 0.012
          this.hands(member, place.position, size.radius)
          member.kneel = 1 - ease(t)
          member.lean = 0.3 - 0.22 * ease(t)
        },
      },
      {
        time: 0,
        begin: () => {
          from.copy(place.position)
          member.look(null)
          member.kneel = 0
          member.crab = Math.PI
          this.route.length = 0
          this.route.push(this.side * back.v, -back.u)
          member.walk(this.route, null)
          wide()
        },
        run: () => {
          const reached =
            1 -
            clamp(
              Math.hypot(
                member.root.position.x - this.side * back.v,
                member.root.position.z + back.u,
              ) / Math.max(0.05, Math.abs(back.u - kneel.u)),
              0,
              1,
            )
          place.position
            .copy(hub)
            .addScaledVector(out, this.offHub(member, measured, carryLayout.pull))
          place.yaw = onHub
          this.hands(member, place.position, size.radius)
          member.lean = 0.08 + 0.1 * (1 - reached)
        },
        until: () => !member.walking,
        end: () => {
          member.crab = 0
        },
      },
      {
        time: 0.35,
        begin: () => {
          from.copy(place.position)
        },
        run: (t) => {
          place.position.lerpVectors(from, this.carryPoint(member, to), ease(t))
          place.yaw = turnToward(onHub, carryYaw(member.facing, axleOut), ease(t))
          this.hands(member, place.position, size.radius)
          member.lean = 0.08
        },
      },
      {
        time: 0,
        begin: () => member.face(faceLay),
        run: carried,
        until: () => !member.walking,
      },
      {
        time: 0.5,
        begin: () => {
          from.copy(place.position)
          fromYaw = place.yaw
        },
        run: (t) => {
          this.arc(from, spentAt, ease(span(t, 0, 0.6)), ease(span(t, 0.35, 1)), place.position)
          place.yaw = turnToward(fromYaw, layYaw, ease(t))
          place.tilt = this.flat(index) * ease(span(t, 0.2, 0.85))
          member.crouch = ease(span(t, 0, 0.55))
          member.lean = 0.08 + 0.42 * ease(span(t, 0, 0.64))
          this.hands(member, place.position, size.radius, Math.abs(Math.sin(place.tilt)))
        },
        end: () => {
          const props = this.wheelProps[wheel]
          if (props) {
            props.spent.position.copy(spentAt)
            props.spent.rotation.set(0, layYaw, this.flat(index), 'YXZ')
            props.spent.visible = true
            props.fresh.visible = false
          }
          this.obstacles.set(`spent${wheel}`, this.around(spentSpot, size.radius))
          this.hooks.wheelSwap(wheel, style, finish)
          place.position.copy(freshAt)
          place.yaw = freshYaw
          place.tilt = this.flat(index)
          this.wheelCarrier[wheel] = null
          member.grip(null, null)
          member.lean = 0.5
        },
      },
      {
        time: 0.75,
        begin: () => {
          this.wheelCarrier[wheel] = index
          this.obstacles.delete(`fresh${wheel}`)
        },
        run: (t) => {
          this.arc(
            freshAt,
            this.carryPoint(member, to),
            ease(span(t, 0.55, 1)),
            ease(span(t, 0.3, 0.75)),
            place.position,
          )
          place.yaw = turnToward(
            freshYaw,
            carryYaw(member.facing, axleOut),
            ease(span(t, 0.4, 0.9)),
          )
          place.tilt = this.flat(index) * (1 - ease(span(t, 0.35, 0.8)))
          member.crouch = 1 - ease(span(t, 0.22, 0.87))
          member.lean = 0.08 + 0.42 * member.crouch
          this.hands(member, place.position, size.radius, Math.abs(Math.sin(place.tilt)))
          if (t < 0.3) {
            hand.subVectors(spentAt, freshAt).multiplyScalar(1 - ease(t / 0.3))
            hand.y += 0.14 * (1 - ease(span(t, 0.14, 0.3)))
            member.grip(this.other.add(hand), this.third.add(hand))
          }
        },
      },
      {
        time: 0,
        begin: () => this.send(index, approach, faceWheel, true),
        run: carried,
        until: () => !member.walking,
      },
      {
        time: 0.4,
        begin: () => {
          this.hub(wheel, hub)
          from.copy(place.position)
          fromYaw = place.yaw
          tight()
        },
        run: (t) => {
          to.copy(hub).addScaledVector(out, this.offHub(member, measured, carryLayout.pull))
          place.position.lerpVectors(from, to, ease(t))
          place.yaw = turnToward(fromYaw, onHub, ease(t))
          this.hands(member, place.position, size.radius)
          member.lean = 0.08 + 0.1 * ease(t)
        },
      },
      {
        time: 0,
        begin: () => this.send(index, kneel, faceWheel),
        run: () => {
          place.position
            .copy(hub)
            .addScaledVector(out, this.offHub(member, measured, carryLayout.pull))
          place.yaw = onHub
          this.hands(member, place.position, size.radius)
        },
        until: () => !member.walking,
      },
      {
        time: 0.5,
        begin: () => {
          this.hub(wheel, hub)
          from.copy(place.position)
          fromYaw = place.yaw
          member.look(hub)
          tight()
        },
        run: (t) => {
          to.copy(hub).addScaledVector(out, carryLayout.pull)
          place.position.lerpVectors(from, to, ease(t))
          place.yaw = turnToward(fromYaw, onHub, ease(t))
          this.hands(member, place.position, size.radius)
          member.kneel = ease(t)
          member.lean = 0.08 + 0.22 * ease(t)
        },
      },
      {
        time: 0.57,
        run: (t) => {
          place.position.copy(hub).addScaledVector(out, carryLayout.pull * (1 - ease(t)))
          place.yaw = onHub
          this.hands(member, place.position, size.radius)
        },
        end: () => {
          place.held = false
          this.wheelCarrier[wheel] = null
          this.props.hub(wheel, null)
          member.grip(null, null)
          steadied()
        },
      },
    )
    steps.push({
      time: 0.82,
      run: (t, dt) => {
        if (t < 0.24) {
          held = 0
          trayHand(1)
          member.reachLeft(hand.lerp(steady, 1 - ease(t / 0.24)))
          nestle(0, false, 0, dt)
          return
        }
        trayHand(1 - ease(span(t, 0.56, 0.88)))
        nestle(1, t > 0.5, ease(span(t, 0.88, 1)), dt)
      },
    })
    for (let order = 0; order < nutLayout.perWheel; order++)
      steps.push({
        time: garageTiming.thread,
        begin: () => {
          collect(order, from)
          nutAt(order, 0.03, to)
        },
        run: (t) => {
          const grab = ease(span(t, 0, 0.38))
          const carry = ease(span(t, 0.38, 0.86))
          const twist = span(t, 0.86, 1)
          hand.lerpVectors(from, to, carry)
          if (grab < 1) this.point.lerpVectors(nutAt(Math.max(0, order - 1), 0.03, nut), from, grab)
          else this.point.copy(hand)
          this.point.addScaledVector(out, 0.03)
          member.grip(palm, this.point)
          if (grab >= 1)
            this.props.nut(
              this.props.slot(wheel, order),
              twist > 0 ? nutAt(order, 0.03 * (1 - twist * 0.4), nut) : hand,
              nutYaw,
              -twist * 9,
            )
        },
      })
    steps.push({
      time: 0.45,
      begin: () => {
        member.grip(null, null)
        steadied()
      },
      run: () => member.work(nutAt(0, 0.02, nut), true),
    })
    for (const order of starOrder)
      steps.push({
        time: garageTiming.tighten,
        begin: () => {
          if (order % 2 === 0) this.hooks.ratchet()
          member.spin = -46
          member.effort = 0.7
        },
        run: (t) => {
          const backed = 0.018 * (1 - ease(t))
          member.work(nutAt(order, backed, nut), true)
          this.props.nut(this.props.slot(wheel, order), nutAt(order, backed, nut), nutYaw, -t * 14)
          member.effort = t < 0.7 ? 0.7 : 1
        },
      })
    steps.push(
      {
        time: 0.4,
        begin: () => {
          member.work(null)
          member.spin = 0
          member.effort = 0
          member.look(null)
          for (let order = 0; order < nutLayout.perWheel; order++)
            this.props.nut(this.props.slot(wheel, order), null)
          wide()
        },
        run: (t) => {
          member.kneel = 1 - ease(t)
          member.lean = 0.3 * (1 - ease(t))
        },
        end: () => {
          member.kneel = 0
          member.lean = 0
          this.touches[index] = []
          member.reachLeft(null)
        },
      },
      {
        time: 0,
        begin: () => member.face(faceOut),
        until: () => !member.walking,
      },
      {
        time: 0.36,
        begin: () => {
          from.copy(stand.position)
          this.obstacles.delete(`stand${index}`)
          this.standing[index] = 'lifting'
        },
        run: (t) => {
          swung(stand.position, member.root.position, from, this.standCarry(member, to), ease(t))
          member.lean = 0.1 * Math.sin(t * Math.PI)
          member.reachLeft(
            this.fourth.copy(stand.position).setY(stand.position.y + pedestal.height + 0.07),
          )
        },
        end: () => {
          member.lean = 0
          this.standing[index] = 'hand'
        },
      },
    )
    for (const step of steps) step.time *= wheelLayout.tempo
    return steps
  }
  private flat(index: number) {
    return (Math.PI / 2) * (this.memberSide(index) * this.side > 0 ? -1 : 1)
  }
  private arc(
    from: THREE.Vector3,
    to: THREE.Vector3,
    across: number,
    rise: number,
    target: THREE.Vector3,
  ) {
    return target.set(
      from.x + (to.x - from.x) * across,
      from.y + (to.y - from.y) * rise,
      from.z + (to.z - from.z) * across,
    )
  }
  private offHub(member: CrewMember, hub: Spot, least: number) {
    const at = this.spotOf(member.root.position, this.spot)
    return Math.max(least, Math.abs(at.u - hub.u) - carryLayout.ahead)
  }

  private leftward(index: number) {
    return Math.sign(this.side * Math.cos(this.faceCar(index))) || 1
  }
  private kneelAt(index: number, fore: boolean) {
    const reach = this.car.wheelbase / 2
    return this.centre + (fore ? reach : -reach) + this.leftward(index) * wheelLayout.along
  }
  private spentSpot(wheel: number, index: number, fore: boolean): Spot {
    const side = this.memberSide(index)
    const hub = this.hub(wheel, this.third)
    const size = this.hooks.wheelSize(wheel)
    return {
      u: -hub.z + side * (size.width / 2 + wheelLayout.out + wheelLayout.spent.out),
      v: this.kneelAt(index, fore) + (fore ? 1 : -1) * wheelLayout.spent.along,
    }
  }
  private freshSpot(wheel: number, index: number, fore: boolean): Spot {
    const side = this.memberSide(index)
    const hub = this.hub(wheel, this.third)
    const size = this.hooks.wheelSize(wheel)
    return {
      u: -hub.z + side * (size.width / 2 + wheelLayout.out + wheelLayout.fresh),
      v: this.kneelAt(index, fore) + (fore ? 1 : -1) * wheelLayout.spent.along,
    }
  }
  private wheelSide(wheel: number) {
    const hub = this.hub(wheel, this.point)
    return { index: -hub.z >= bay.u ? 0 : 1, fore: this.side * hub.x >= this.centre }
  }
  private stackSpent() {
    for (const [wheel, props] of this.wheelProps.entries()) {
      const { index, fore } = this.wheelSide(wheel)
      const side = this.memberSide(index)
      const spot = this.spentSpot(wheel, index, fore)
      const size = this.hooks.wheelSize(wheel)
      const onHub = this.bayYaw - (this.site?.rotation.y ?? 0)
      const axleOut = Math.sign(-Math.sin(onHub) * -side) || 1
      this.place(spot.u, spot.v, carryLayout.floor + size.width / 2 + 0.005, props.spent.position)
      props.spent.rotation.set(
        0,
        carryYaw(this.facingTo(0, fore ? 1 : -1), axleOut),
        this.flat(index),
        'YXZ',
      )
      props.spent.visible = true
      props.fresh.visible = false
      this.obstacles.set(`spent${wheel}`, this.around(spot, size.radius))
    }
  }
  private wheelStages(style: WheelStyle, finish: RimFinish): Stage[] {
    const count = this.hooks.wheelCount()
    this.clearWheelProps()
    if (!this.car.lifts) return []
    const lists: number[][] = [[], []]
    const places: number[] = []
    for (let wheel = 0; wheel < count; wheel++) {
      const { index, fore } = this.wheelSide(wheel)
      const side = this.memberSide(index)
      places.push(this.side * this.point.x)
      lists[index]?.push(wheel)
      const fresh = this.hooks.wheelProp(wheel, style, finish)
      const spent = this.hooks.wheelProp(wheel, null, finish)
      const size = this.hooks.wheelSize(wheel)
      const at = this.freshSpot(wheel, index, fore)
      const onHub = this.bayYaw - (this.site?.rotation.y ?? 0)
      const axleOut = Math.sign(-Math.sin(onHub) * -side) || 1
      this.place(at.u, at.v, carryLayout.floor + size.width / 2 + 0.005, fresh.position)
      fresh.rotation.set(0, carryYaw(this.facingTo(side, 0), axleOut), this.flat(index), 'YXZ')
      spent.visible = false
      this.site?.add(fresh, spent)
      this.wheelProps.push({ fresh, spent })
      this.obstacles.set(`fresh${wheel}`, this.around(at, size.radius))
    }
    for (const list of lists) list.sort((one, two) => (places[two] ?? 0) - (places[one] ?? 0))
    const ready = [0, 1].map((index) => {
      const first = lists[index]?.[0] ?? 0
      const side = this.memberSide(index)
      const wait = {
        u: bay.u + side * (bayRoom.post + liftGeometry.carriage / 2 + wheelLayout.wait),
        v: this.kneelAt(index, (places[first] ?? 0) >= this.centre),
      }
      const member = this.crew[index] as CrewMember
      return new Track([
        { time: 0, begin: () => (member.pace = wheelLayout.pace) },
        ...this.gearUp(index),
        this.walkStep(
          index,
          () => wait,
          () => this.faceCar(index),
          true,
        ),
      ])
    })
    const tracks = [0, 1].map((index) => {
      const steps: Step[] = []
      for (const wheel of lists[index] ?? [])
        steps.push(...this.wheelSteps(index, wheel, style, finish))
      return new Track(steps)
    })
    const stow = [0, 1].map((index) => {
      const member = this.crew[index] as CrewMember
      return new Track([...this.gearDown(index), { time: 0, begin: () => (member.pace = 0) }])
    })
    return [
      {
        label: 'Raising the lift',
        tracks: [new Track([this.view('high'), ...this.liftSteps(true)]), ...ready],
      },
      { label: 'Fitting new wheels', tracks },
      {
        label: 'Lowering the lift',
        tracks: [
          new Track([
            this.view(
              'hub',
              { u: bay.u + this.car.halfWidth * 0.8, v: this.centre + this.car.wheelbase / 2 },
              0.45,
            ),
            ...this.liftSteps(false),
          ]),
          ...stow,
        ],
      },
    ]
  }
  private exhaustStages(exhaust: Exhaust): Stage[] {
    const { plan, car } = this
    const lead = this.side > 0 ? 0 : 1
    const aide = 1 - lead
    const fitter = this.crew[lead] as CrewMember
    const helper = this.crew[aide] as CrewMember
    const [old, fresh] = this.props.parts as [THREE.Group, THREE.Group]
    const target = new THREE.Vector3()
    const from = new THREE.Vector3()
    const to = new THREE.Vector3()
    const lamp = new THREE.Vector3()
    let fromYaw = 0
    const rise = car.lifts ? liftRise(car, liftGeometry.high) : 0
    const tail = plan.car.v0
    const mount: Spot = { u: bay.u, v: tail + 0.2 }
    const headroom = carryLayout.floor + car.clearance + rise > crewLayout.height + 0.1
    const below: Spot = headroom
      ? { u: bay.u - this.side * crewLayout.shoulder, v: tail + 0.2 + exhaustLayout.stand }
      : { u: bay.u + this.side * 0.2, v: tail - 0.62 }
    const out = this.memberSide(lead)
    const beside: Spot = { u: bay.u - out * 1.3, v: tail - 0.46 }
    const scrap: Spot = {
      u: bay.u + out * (car.halfWidth + 1.25),
      v: Math.max(tail - 1.15, bayInterior.v0 + 0.64),
    }
    const shelf: Spot = { u: scrap.u, v: scrap.v + 0.8 }
    const reachShelf: Spot = { u: shelf.u - out * 0.66, v: shelf.v }
    const reachScrap: Spot = { u: scrap.u - out * 0.66, v: scrap.v }
    this.scrapAt = scrap
    const under = carryLayout.floor + car.clearance
    const mountHeight = () => under + this.lift - 0.115
    const mountAt = (drop: number, seated = 0) =>
      this.place(
        mount.u,
        mount.v + (exhaustLayout.inset - 0.2) * seated,
        mountHeight() - drop + 0.115 * seated,
        target,
      )
    const faceMount = this.facingTo(mount.u - below.u, mount.v - below.v)
    const partYaw = headroom ? this.facingTo(1, 0) : this.facingTo(0, 1)
    const mountedYaw = this.facingTo(0, 1)
    const crouch = () => clamp((1.25 - (mountHeight() - carryLayout.floor)) * 0.9, 0, 1)
    const stoop = () =>
      Math.max(
        crouch(),
        clamp(
          (crewLayout.height + 0.08 - (under + this.lift - carryLayout.floor)) / crewLayout.knelt,
          0,
          1,
        ),
      )
    const holdAt = (member: CrewMember, at: THREE.Vector3) => {
      const facing = member.facing
      this.other.set(at.x + Math.cos(facing) * 0.2, at.y, at.z - Math.sin(facing) * 0.2)
      this.third.set(at.x - Math.cos(facing) * 0.2, at.y, at.z + Math.sin(facing) * 0.2)
      member.grip(this.other, this.third)
    }
    const hold = (member: CrewMember, part: THREE.Group) => holdAt(member, part.position)
    const carry = (part: THREE.Group) => {
      this.carryPoint(fitter, part.position, 1, partLayout.ahead)
      part.rotation.y = fitter.facing + Math.PI / 2
      hold(fitter, part)
      fitter.lean = 0.08
      this.follow(lead, 1, false, true)
    }
    const watch = () => this.frame('tips', mount, mountHeight() - carryLayout.floor - 0.1)
    const bolts = (label: number): Step[] => {
      const reach = (side: number, drop: number) => {
        this.place(
          mount.u + side * exhaustJoint.strap,
          tail + exhaustLayout.inset,
          mountHeight() - 0.01 - drop,
          to,
        )
        fitter.work(to, true)
        fitter.look(to)
      }
      const drive = (side: number): Step => ({
        time: garageTiming.bolt,
        begin: () => {
          this.hooks.ratchet()
          fitter.spin = 40 * label
          fitter.effort = 0.8
        },
        run: () => reach(side, 0),
        end: () => {
          fitter.spin = 0
          fitter.effort = 0
        },
      })
      return [
        {
          time: 0.48,
          begin: () => {
            fitter.kneel = stoop()
            fitter.lean = 0.25
          },
          run: (t) => reach(-1, 0.47 * (1 - ease(t))),
        },
        drive(-1),
        {
          time: 0.49,
          run: (t) => reach(2 * ease(span(t, 0.16, 0.84)) - 1, 0.12 * Math.sin(Math.PI * t)),
        },
        drive(1),
        {
          time: 0.58,
          run: (t) => {
            if (t < 0.4) reach(1, 0.15 * ease(t / 0.4))
            else fitter.work(null)
          },
          end: () => {
            fitter.work(null)
          },
        },
      ]
    }
    const fit: Step[] = [
      {
        time: 0,
        begin: () => {
          fitter.hold('wrench')
          this.touches[lead] = ['car', 'part']
          this.touches[aide] = ['car']
          watch()
        },
      },
      this.walkStep(
        lead,
        () => below,
        () => faceMount,
      ),
      ...bolts(1),
      {
        time: 0.55,
        run: () => {
          holdAt(fitter, mountAt(0, 1))
          fitter.look(target)
        },
      },
      {
        time: 0.8,
        begin: () => {
          this.hooks.exhaustRemoved()
          old.visible = true
          old.rotation.set(0, mountedYaw, 0)
          this.partCarrier[0] = null
        },
        run: (t) => {
          old.rotation.y = turnToward(mountedYaw, partYaw, ease(span(t, 0.46, 0.9)))
          old.position.copy(mountAt(0.3 * ease(span(t, 0.55, 1)), 1 - ease(span(t, 0.18, 0.6))))
          if (t >= 0.6) this.partCarrier[0] = lead
          hold(fitter, old)
          fitter.look(old.position)
        },
      },
      {
        time: 0.5,
        begin: () => from.copy(old.position),
        run: (t) => {
          fitter.kneel = stoop() * (1 - ease(t))
          fitter.lean = 0.25 - 0.17 * ease(t)
          old.position.lerpVectors(from, this.carryPoint(fitter, to, 1, partLayout.ahead), ease(t))
          old.rotation.y = turnToward(partYaw, fitter.facing + Math.PI / 2, ease(t))
          hold(fitter, old)
        },
      },
      {
        time: 0,
        begin: () => {
          fitter.look(null)
          fitter.kneel = 0
          this.send(lead, reachScrap, this.facingTo(out, 0), true)
        },
        run: () => carry(old),
        until: () => !fitter.walking,
      },
      {
        time: 0.8,
        begin: () => {
          from.copy(old.position)
          this.place(scrap.u, scrap.v, carryLayout.floor + 0.11, to)
        },
        run: (t) => {
          old.position.lerpVectors(from, to, ease(t))
          fitter.kneel = Math.sin(ease(t) * Math.PI * 0.5)
          fitter.lean = 0.08 + 0.4 * ease(t)
          hold(fitter, old)
        },
        end: () => {
          fitter.grip(null, null)
          this.partCarrier[0] = null
          this.obstacles.set('scrap', this.around(scrap, partLayout.reach))
        },
      },
      {
        time: 0.35,
        run: (t) => {
          fitter.kneel = 1 - ease(t)
          fitter.lean = 0.48 * (1 - ease(t))
        },
      },
      this.walkStep(
        lead,
        () => reachShelf,
        () => this.facingTo(out, 0),
      ),
      {
        time: 0.8,
        begin: () => {
          from.copy(fresh.position)
          this.partCarrier[1] = lead
          this.obstacles.delete('shelf')
        },
        run: (t) => {
          fitter.kneel = Math.sin(t * Math.PI)
          fitter.lean = 0.08 + 0.4 * Math.sin(t * Math.PI)
          if (t > 0.5)
            fresh.position.lerpVectors(
              from,
              this.carryPoint(fitter, to, 1, partLayout.ahead),
              ease(span(t, 0.5, 1)),
            )
          hold(fitter, fresh)
        },
        end: () => {
          fitter.kneel = 0
          fitter.lean = 0.08
        },
      },
      {
        time: 0,
        begin: () => this.send(lead, below, faceMount, true),
        run: () => carry(fresh),
        until: () => !fitter.walking,
      },
      {
        time: 1.6,
        begin: () => {
          from.copy(fresh.position)
          fromYaw = fresh.rotation.y
          watch()
        },
        run: (t) => {
          fresh.position.lerpVectors(
            from,
            mountAt(0.22 * (1 - ease(span(t, 0.5, 1)))),
            ease(span(t, 0, 0.5)),
          )
          fresh.rotation.y =
            t < 0.5
              ? turnToward(fromYaw, partYaw, ease(span(t, 0, 0.5)))
              : turnToward(partYaw, mountedYaw, ease(span(t, 0.5, 0.85)))
          fitter.kneel = stoop() * ease(t)
          fitter.lean = 0.08 + 0.17 * ease(t)
          hold(fitter, fresh)
          fitter.look(fresh.position)
        },
        end: () => {
          this.partCarrier[1] = null
        },
      },
      {
        time: 0.62,
        run: (t) => {
          fresh.position.copy(mountAt(0, ease(t)))
          hold(fitter, fresh)
          fitter.look(fresh.position)
        },
        end: () => {
          fresh.visible = false
          this.hooks.exhaustFitted(exhaust)
        },
      },
      {
        time: 0.45,
        run: () => {
          holdAt(fitter, mountAt(0, 1))
          fitter.look(target)
        },
        end: () => fitter.grip(null, null),
      },
      ...bolts(-1),
      {
        time: 0.3,
        begin: () => {
          fitter.look(null)
        },
        run: (t) => {
          fitter.kneel = stoop() * (1 - ease(t))
          fitter.lean = 0.25 * (1 - ease(t))
        },
        end: () => {
          fitter.kneel = 0
          fitter.lean = 0
          this.touches[lead] = []
        },
      },
    ]
    const light: Step[] = [
      { time: 0.3, begin: () => helper.hold('lamp') },
      this.walkStep(
        aide,
        () => beside,
        () => this.facingTo(mount.u - beside.u, mount.v - beside.v),
      ),
      {
        time: 0,
        run: () => {
          this.place(mount.u - 0.3, mount.v - 0.1, mountHeight() - 0.12, lamp)
          helper.work(lamp, false, 0.3)
          helper.look(lamp)
          helper.kneel = crouch()
          helper.lean = 0.2
        },
        until: () => this.stage !== 1 || (this.stages[1]?.tracks[0]?.done ?? true),
      },
      {
        time: 0.3,
        run: (t) => {
          this.place(mount.u - 0.3, mount.v - 0.1, mountHeight() - 0.12 - 0.5 * ease(t), lamp)
          helper.work(lamp, false, 0.3)
        },
        end: () => {
          helper.work(null)
          helper.look(null)
          helper.kneel = 0
          helper.lean = 0
          this.touches[aide] = []
        },
      },
    ]
    const pipes = this.pipes
    const puff = (strength: number, dt: number) => {
      const count = this.hooks.tailpipes(pipes)
      const site = this.site
      for (let index = 0; index < count; index++) {
        const pipe = pipes[index] as THREE.Vector3
        this.aim.set(this.side * -1, 0.14, 0)
        if (site) this.aim.transformDirection(site.matrixWorld)
        this.aim.multiplyScalar(0.9).add(pipe)
        this.mist.emit(pipe, this.aim, 72 * strength, dt, 0.32, 0.84, 2.45 * strength)
      }
    }
    const blips: Step[] = [
      {
        time: 0.45,
        begin: () => {
          this.frame('tips')
          this.mist.style('#d9e1e5', 0.34, 0.24, -0.42, 1.8)
        },
      },
    ]
    for (const strength of [0.75, 0.75, 1])
      blips.push({
        time: garageTiming.blip,
        begin: () => {
          this.hooks.blip(strength)
          this.pitchPace -= 0.19 * strength
          this.leanPace += 0.25 * strength
        },
        run: (t, dt) => {
          if (t < 0.4) {
            puff(strength, dt)
            this.leanPace += Math.sin(this.clock * 55) * 2.2 * strength * dt
          }
        },
      })
    const prepare: Step = {
      time: 0,
      begin: () => {
        this.obstacles.delete('scrap')
        this.obstacles.set('shelf', this.around(shelf, partLayout.reach))
        fresh.visible = true
        fresh.rotation.set(0, this.facingTo(out, 0) + Math.PI / 2, 0)
        this.place(shelf.u, shelf.v, carryLayout.floor + 0.11, fresh.position)
        old.visible = false
        this.partCarrier = [null, null]
      },
    }
    const fitting: Stage = {
      label: 'Swapping the exhaust',
      tracks: [new Track(fit), new Track(light)],
    }
    const testing: Stage = {
      label: 'Testing the exhaust',
      tracks: [new Track(blips)],
    }
    if (!car.lifts)
      return [{ label: 'Getting ready', tracks: [new Track([prepare])] }, fitting, testing]
    return [
      {
        label: 'Raising the lift',
        tracks: [new Track([prepare, this.view('ready'), ...this.liftSteps(true, rise)])],
      },
      fitting,
      {
        label: 'Lowering the lift',
        tracks: [new Track([this.view('ready'), ...this.liftSteps(false, rise)])],
      },
      testing,
    ]
  }
  private goal() {
    const calm = this.hooks.calm()
    const shot = this.shot
    const scene = this.scene3
    scene.car = this.car
    scene.focus = this.focus
    scene.height = this.focusHeight
    scene.lift = this.lift
    scene.drift = calm ? 0 : Math.sin(this.clock * 0.22)
    scene.direction = this.direction
    scene.pose.u = this.sample.u
    scene.pose.v = this.sample.v
    scene.pose.heading = this.sample.heading
    if (this.phase === 'ready' || this.phase === 'working') {
      scene.pose.u = bay.u
      scene.pose.v = this.centre
      scene.pose.heading = Math.PI / 2
    }
    const framed = shotFrame(shot, scene, this.framing)
    this.toWorld(framed.eye.u, framed.eye.v, carryLayout.floor + framed.eye.y, this.cameraGoal)
    this.toWorld(framed.look.u, framed.look.v, carryLayout.floor + framed.look.y, this.lookGoal)
    if (shot === 'arrive' || shot === 'leave') {
      const ground = this.hooks.ground(this.cameraGoal.x, this.cameraGoal.z)
      this.cameraGoal.y = Math.max(this.cameraGoal.y, ground + 1.3)
    } else {
      this.point.copy(this.lookGoal).sub(this.cameraGoal)
      const far = this.point.length()
      this.point.cross(this.other.set(0, 1, 0)).normalize()
      const offset = far * cameraRoom.aside * (shot === 'hub' ? 0.4 : 1)
      this.lookGoal.addScaledVector(this.point, offset)
      this.lookGoal.y += offset * 0.3
    }
    return framed
  }
  private frameCamera(dt: number) {
    const calm = this.hooks.calm()
    const shot = this.shot
    const framed = this.goal()
    if (this.shown === null) {
      this.camera.copy(this.cameraGoal)
      this.look.copy(this.lookGoal)
      this.fov = framed.fov
      this.shown = shot
      this.blend = 1
      this.remember()
      return
    }
    if (shot !== this.shown) {
      const through = shotIndoors[shot] !== shotIndoors[this.shown]
      const crossing =
        (shot === 'quarter' && this.shown === 'bow') || (shot === 'bow' && this.shown === 'quarter')
      this.shown = shot
      if (
        calm ||
        through ||
        crossing ||
        shot === 'hub' ||
        this.camera.distanceTo(this.cameraGoal) > cameraRoom.cut
      ) {
        this.camera.copy(this.cameraGoal)
        this.look.copy(this.lookGoal)
        this.fov = framed.fov
        this.blend = 1
        this.cuts++
        this.remember()
        return
      }
      this.fromEye.copy(this.camera)
      this.fromLook.copy(this.look)
      this.blend = 0
      this.blendTime = clamp(this.camera.distanceTo(this.cameraGoal) / 3, 1.2, 2)
    }
    this.fov = dt > 0 ? damp(this.fov, framed.fov, 2.4, dt) : framed.fov
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendTime)
      const eased = ease(this.blend)
      this.camera.lerpVectors(this.fromEye, this.cameraGoal, eased)
      this.look.lerpVectors(this.fromLook, this.lookGoal, eased)
      this.remember()
      return
    }
    const rate = calm ? 6 : 3.2
    const turn = calm ? 8 : 3.4
    const { camera, look, cameraWas, lookWas, cameraGoal, lookGoal } = this
    camera.x = chase(camera.x, cameraWas.x, cameraGoal.x, rate, dt)
    camera.y = chase(camera.y, cameraWas.y, cameraGoal.y, rate, dt)
    camera.z = chase(camera.z, cameraWas.z, cameraGoal.z, rate, dt)
    look.x = chase(look.x, lookWas.x, lookGoal.x, turn, dt)
    look.y = chase(look.y, lookWas.y, lookGoal.y, turn, dt)
    look.z = chase(look.z, lookWas.z, lookGoal.z, turn, dt)
    this.remember()
  }
  private remember() {
    this.cameraWas.copy(this.cameraGoal)
    this.lookWas.copy(this.lookGoal)
  }
  finish() {
    const working = this.phase === 'working'
    this.phase = 'idle'
    this.job = null
    this.restore()
    this.clearWheelProps()
    this.props.wet(0)
    this.wetFloor = 0
    this.hooks.washing(false)
    if (working) this.hooks.cleared()
    if (this.rig) this.rig.wanted = 0
    this.garage = null
    this.site = null
    this.rig = null
    this.wheelPlaces = []
    this.wheelCarrier = []
    this.obstacles.clear()
    this.scrapAt = null
    this.pitch = this.lean = this.slope = 0
    this.light = 0
    this.props.group.removeFromParent()
    for (const trolley of this.trolleys) trolley.removeFromParent()
    for (const stand of this.stands) stand.removeFromParent()
    for (const member of this.crew) {
      member.hold('none')
      member.root.removeFromParent()
      member.root.visible = false
    }
  }
  dispose() {
    this.finish()
    this.mist.dispose()
    this.water.dispose()
    this.splash.dispose()
    this.texture?.dispose()
    this.props.dispose()
    for (const group of [...this.trolleys, ...this.stands, ...this.guns])
      group.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return
        part.geometry.dispose()
        ;(part.material as THREE.Material).dispose()
      })
    for (const member of this.crew) member.dispose()
    this.scene.remove(this.mist.points, this.water.points, this.splash.points)
  }
}
