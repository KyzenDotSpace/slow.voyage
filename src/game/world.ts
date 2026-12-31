import type { BikeExhaust } from './bike-exhausts'
import type { ControllerBindings, ControllerMode } from './controller-bindings'
import {
  BridgeFrame,
  bridgeNear,
  crossingAt,
  crossingGround,
  crossingRail,
  crossingSpan,
  overBore,
  paved,
  underDeck,
} from './crossings'
import type { DriveMode } from './drive-modes'
import type { EngineId } from './engine-catalog'
import { FenceDamage } from './fence-damage'
import {
  alongSpan,
  drainage,
  latticeValue,
  roadCurve,
  roadHills,
  roadWave,
  smoothStep,
  swellLayout,
  terrainField,
  Wave,
} from './field'
import { garageBeside, levelled, searchingGarage } from './garages'
import { groundSurface, type Slope } from './ground-grid'
import { courseSeed, type Landscape, landscapeProfiles, passEasing, terraced } from './landscapes'
import { type BikeId, defaultBike } from './motorcycles'
import { openSurface } from './open-grid'
import { PlaceMemory } from './place-memory'
import { PointMemory } from './point-memory'
import {
  crossGradient,
  RoadFrame,
  type RoadLateral,
  RoadPose,
  type RoadSample,
  type RoadWidth,
  roadCoordinates,
  roadDistance,
  roadLayout,
  roadLevel,
  roadProfile,
  roadways,
  superelevation,
} from './road'
import {
  type DrainSample,
  drainLayout,
  potholeDepth,
  type RoadBed,
  type RoadWear,
} from './road-condition'
import { RoadFilm } from './road-film'
import type { Exhaust, RimFinish, WheelStyle } from './styling'
import type { SupercarModel } from './supercars'

export { type EngineId, engineIds } from './engine-catalog'
export type { Landscape } from './landscapes'
export type Season = 'summer' | 'autumn' | 'winter'
export type Daylight = 'dawn' | 'day' | 'sunset' | 'dusk' | 'night' | 'cycle'
export const lifeLevels = ['none', 'quiet', 'lively'] as const
export type LifeLevel = (typeof lifeLevels)[number]
export const trafficLevels = ['off', 'light', 'normal'] as const
export type TrafficLevel = (typeof trafficLevels)[number]
export const transmissions = ['automatic', 'manual'] as const
export type Transmission = (typeof transmissions)[number]
export const roadModes = ['winding', 'straight', 'calm'] as const
export type RoadMode = (typeof roadModes)[number]
export const roadShapes: Record<RoadMode, { broad: number; middle: number; bend: number }> = {
  winding: { broad: 200, middle: 75, bend: 14 },
  straight: { broad: 0, middle: 0, bend: 0 },
  calm: { broad: 180, middle: 10, bend: 0 },
}
export const steeringAssists = ['off', 'light', 'strong'] as const
export type SteeringAssist = (typeof steeringAssists)[number]
export const cameraMotions = ['full', 'calm'] as const
export type CameraMotion = (typeof cameraMotions)[number]
export type Weather = 'clear' | 'overcast' | 'rain' | 'storm' | 'fog'
export const vehicles = [
  'touring',
  'roadster',
  'hatchback',
  'supercar',
  'pickup',
  'motorcycle',
  'bus',
] as const
export type Vehicle = (typeof vehicles)[number]
export type ViewMode = 'chase' | 'bonnet' | 'door' | 'cockpit' | 'cinematic'
export type CameraMode = ViewMode | 'director'
export type AssistanceMode = 'off' | 'full' | 'steer' | 'speed'
export type SteeringSource = 'digital' | 'analog' | 'mouse' | 'automatic'
export interface Settings {
  landscape: Landscape
  roadMode: RoadMode
  roadWidth: RoadWidth
  season: Season
  daylight: Daylight
  weather: Weather
  roadWear: RoadWear
  life: LifeLevel
  traffic: TrafficLevel
  blood: boolean
  rocks: boolean
  vehicle: Vehicle
  supercarModel: SupercarModel
  bike: BikeId
  bikeExhaust: BikeExhaust
  wheelStyle: WheelStyle
  rimFinish: RimFinish
  exhaust: Exhaust
  engine: EngineId
  engineView: 'car' | 'engine'
  engineCar: string
  camera: ViewMode
  motion: CameraMotion
  transmission: Transmission
  steeringAssist: SteeringAssist
  color: string
  volume: number
  quality: 'ultra' | 'high' | 'low'
  units: 'km' | 'mi'
  tachometer: boolean
  callouts: boolean
  grip: number
  power: number
  seed: number
  autodriveMode: Exclude<AssistanceMode, 'off'>
  cruiseSpeed: number
  laneCruise: boolean
  cinematicAutodrive: boolean
  onePedal: boolean
  antilock: boolean
  brakeDistribution: boolean
  tractionControl: boolean
  driveMode: DriveMode
  controllerEnabled: boolean
  controllerDeadzone: number
  controllerMode: ControllerMode
  controllerBindings: ControllerBindings
  mouseEnabled: boolean
  mouseSensitivity: number
  rightHandDrive: boolean
}
export const defaults: Settings = {
  landscape: 'highlands',
  roadMode: 'winding',
  roadWidth: 'normal',
  season: 'summer',
  daylight: 'day',
  weather: 'clear',
  roadWear: 'worn',
  life: 'lively',
  traffic: 'normal',
  blood: true,
  rocks: true,
  vehicle: 'touring',
  supercarModel: 'classic',
  bike: defaultBike,
  bikeExhaust: 'stock',
  wheelStyle: 'factory',
  rimFinish: 'silver',
  exhaust: 'sport',
  engine: 'stock',
  engineView: 'car',
  engineCar: '',
  camera: 'chase',
  motion: 'full',
  transmission: 'automatic',
  steeringAssist: 'off',
  color: '#a3211b',
  volume: 0.25,
  quality: 'ultra',
  units: 'km',
  tachometer: true,
  callouts: true,
  grip: 1,
  power: 1,
  seed: 42,
  autodriveMode: 'full',
  cruiseSpeed: 22,
  laneCruise: false,
  cinematicAutodrive: false,
  onePedal: false,
  antilock: true,
  brakeDistribution: true,
  tractionControl: true,
  driveMode: 'comfort',
  controllerEnabled: true,
  controllerDeadzone: 0.12,
  controllerMode: 'standard',
  controllerBindings: {},
  mouseEnabled: false,
  mouseSensitivity: 1,
  rightHandDrive: false,
}
export const shoreHeight = 1.2
export const fordDepth = -0.3
export const fordShelf = 2

export function shelved(height: number) {
  const above = (height - fordDepth) / fordShelf
  return above >= 1 ? height : fordDepth + fordShelf * Math.exp(above - 1)
}
export const coastBasin = { start: 700, fade: 600 }
const erosion: Record<Landscape, number> = {
  highlands: 72,
  alpine: 116,
  forest: 22,
  desert: 0,
  canyon: 0,
  fjord: 68,
  jungle: 28,
}
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const damp = (a: number, b: number, rate: number, dt: number) =>
  a + (b - a) * (1 - Math.exp(-rate * dt))
export function chase(value: number, from: number, to: number, rate: number, dt: number) {
  if (dt <= 0) return value
  const step = rate * dt
  const kept = Math.exp(-step)
  return to + (value - from) * kept - ((to - from) * (1 - kept)) / step
}
export const angleDifference = (a: number, b: number) =>
  Math.atan2(Math.sin(a - b), Math.cos(a - b))
export function random(seed: number) {
  let n = seed | 0
  return () => {
    n = (n + 0x6d2b79f5) | 0
    let t = Math.imul(n ^ (n >>> 15), 1 | n)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export class Draws {
  private state = new Int32Array(1)
  constructor(seed = 0) {
    this.state[0] = seed
  }
  restart(seed: number) {
    this.state[0] = seed
  }
  next() {
    const n = ((this.state[0] as number) + 0x6d2b79f5) | 0
    this.state[0] = n
    let t = Math.imul(n ^ (n >>> 15), 1 | n)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Surface extends Slope {
  onRoad: boolean
  sand: boolean
  verge?: boolean
}

export class SurfaceSample implements Surface {
  height = 0
  onRoad = false
  sand = false
  verge?: boolean = false
  slopeX = 0
  slopeS = 0
}

const bendShifts = [0, 77, 37]
const bendSpans = [1200, 450, 140].map(alongSpan)
const bendSeeds = [0, 97, 931]

interface Row {
  center: RoadSample
  datum: number
  coast: number
  easing: number
}

export class World {
  film: RoadFilm
  private damage = new FenceDamage()
  constructor(public settings: Settings) {
    this.film = new RoadFilm(settings)
  }
  get fences() {
    this.damage.sync(this.course)
    return this.damage
  }
  get roadway() {
    return roadways[this.settings.roadWidth]
  }
  private named: { from: Settings; key: string } | null = null
  get course() {
    const { landscape, roadMode, roadWidth, seed } = this.settings
    const named = this.named
    if (
      named &&
      named.from.landscape === landscape &&
      named.from.roadMode === roadMode &&
      named.from.roadWidth === roadWidth &&
      named.from.seed === seed
    )
      return named.key
    const key = `${landscape}/${roadMode}/${roadWidth}/${seed}`
    this.named = { from: { ...this.settings }, key }
    return key
  }
  private laid: RoadBed | null = null
  get bed() {
    const key = this.course
    if (this.laid?.key === key) return this.laid
    const seed = this.settings.seed
    const roadway = this.roadway
    this.laid = { seed, roadway, key, drain: (s) => this.drain(s) }
    return this.laid
  }
  private drain(s: number): DrainSample {
    const { reach } = drainLayout
    const road = this.road(s)
    const before = this.road(s - reach).y
    const after = this.road(s + reach).y
    const site = crossingAt(this, s, 0)
    return {
      grade: road.dy / (1 + road.dx * road.dx),
      bank: road.bank,
      sag: Math.min(before, after) - road.y,
      deck: site?.kind === 'bridge' && crossingSpan(site, s),
    }
  }
  get shapeSeed() {
    return courseSeed(this.settings.seed, this.settings.landscape)
  }
  private heading(s: number) {
    return this.curves.numbers[this.bent(s) + 1] as number
  }
  private leaning: RoadLateral = { x: 0, dx: 0 }
  lateral(s: number) {
    if (this.road !== World.prototype.road) return this.road(s)
    const at = this.bent(s)
    const { numbers } = this.curves
    this.leaning.x = numbers[at] as number
    this.leaning.dx = numbers[at + 1] as number
    return this.leaning
  }
  private curves = new PointMemory(2)
  private roads = new PointMemory(6)
  private bent(s: number) {
    const known = this.curves.find(s, this.course)
    if (known >= 0) return known
    const at = this.curves.claim(s)
    this.bendAt(at)
    return at
  }
  road(s: number, into: RoadSample = new RoadPose()): RoadSample {
    let at = this.roads.find(s, this.course)
    if (at < 0) {
      at = this.roads.claim(s)
      this.layRoad(at)
    }
    const { numbers } = this.roads
    into.x = numbers[at] as number
    into.y = numbers[at + 1] as number
    into.dx = numbers[at + 2] as number
    into.dy = numbers[at + 3] as number
    into.yaw = numbers[at + 4] as number
    into.bank = numbers[at + 5] as number
    return into
  }
  private swellWave = new Wave()
  private hillWave = new Wave()
  private bendAt(at: number) {
    const s = this.curves.place(at)
    const into = this.curves.numbers
    const seed = this.shapeSeed
    const shape = roadShapes[this.settings.roadMode]
    for (let part = 0; part < 3; part++) {
      const size = part === 0 ? shape.broad : part === 1 ? shape.middle : shape.bend
      const span = bendSpans[part] as number
      const salt = seed + (bendSeeds[part] as number)
      const coordinate = (s + (bendShifts[part] as number)) / span
      const cell = Math.floor(coordinate)
      const t = coordinate - cell
      const start = latticeValue(cell, 0, salt)
      const rise = latticeValue(cell + 1, 0, salt) - start
      const x = (start + rise * smoothStep(t)) * size
      const dx = ((rise * 30 * t * t * (t - 1) * (t - 1)) / span) * size
      into[at] = part ? (into[at] as number) + x : x
      into[at + 1] = part ? (into[at + 1] as number) + dx : dx
    }
  }
  private layRoad(place: number) {
    const s = this.roads.place(place)
    const { numbers } = this.roads
    const seed = this.shapeSeed
    const at = this.bent(s)
    const x = this.curves.numbers[at] as number
    const dx = this.curves.numbers[at + 1] as number
    const swell = roadCurve(s, swellLayout.span, seed + 499, this.swellWave),
      hills = roadHills(s + 129, seed + 951, this.hillWave)
    const [base, swellScale, hillScale] = landscapeProfiles[this.settings.landscape].road
    const run = roadProfile.bankRun
    const turn = Math.atan(this.heading(s + run)) - Math.atan(this.heading(s - run))
    numbers[place] = x
    numbers[place + 1] = base + swell.value * swellScale + hills.value * hillScale
    numbers[place + 2] = dx
    numbers[place + 3] = swell.derivative * swellScale + hills.derivative * hillScale
    numbers[place + 4] = Math.atan2(-dx, 1)
    numbers[place + 5] = superelevation(turn / (2 * run * Math.sqrt(1 + dx * dx)))
  }
  private heights = new PlaceMemory()
  height(position: number, s: number) {
    const known = this.heights.find(position, s, this.course)
    if (!Number.isNaN(known)) return known
    const height = this.ground(position, s, true)
    if (!searchingGarage()) this.heights.keep(position, s, height)
    return height
  }
  restingHeight(position: number, s: number) {
    const paved = Math.abs(roadDistance(this, position, s)) <= this.roadway.halfWidth
    return this.height(position, s) + (paved ? roadLayout.surfaceRecess : 0)
  }
  natural(position: number, s: number) {
    return this.ground(position, s, false)
  }
  wild(position: number, s: number) {
    return this.ground(position, s, false, undefined, true)
  }
  heightRow(s: number, center = this.road(s)) {
    const seed = this.shapeSeed
    const profile = landscapeProfiles[this.settings.landscape]
    const row = {
      center,
      datum: terrainField(center.x, s, seed),
      coast: roadWave(s, 2600, seed + 1029),
      easing: passEasing(s, profile.passSpacing, seed, smoothStep),
    }
    const road = this.road(s)
    const same =
      center === road ||
      (center.x === road.x &&
        center.y === road.y &&
        center.dx === road.dx &&
        center.dy === road.dy &&
        center.yaw === road.yaw &&
        center.bank === road.bank)
    if (!same) return (x: number) => this.ground(x, s, true, row)
    const course = this.course
    return (x: number) => {
      const known = this.heights.find(x, s, course)
      if (!Number.isNaN(known)) return known
      const height = this.ground(x, s, true, row)
      if (!searchingGarage()) this.heights.keep(x, s, height)
      return height
    }
  }
  private middle = new RoadPose()
  private beside = new RoadFrame()
  private spanning = new BridgeFrame()
  private ground(position: number, s: number, padded: boolean, row?: Row, wild = false) {
    const shaped = this.shaped(position, s, padded, row, wild)
    if (wild) return shaped
    const { spanning } = this
    const bridge = bridgeNear(this, position, s, spanning)
    if (bridge) {
      const crossed = crossingGround(
        bridge,
        bridge.s + spanning.along,
        spanning.distance,
        spanning.level,
        shaped,
        this.shapeSeed,
        this.roadway.halfWidth,
      )
      return crossed >= shaped ? crossed : Math.min(shaped, shelved(crossed))
    }
    const site = crossingAt(this, s)
    if (site?.kind !== 'tunnel') return shaped
    const center = row?.center ?? this.road(s, this.middle)
    const offset = position - center.x
    const frame =
      Math.abs(offset) < 40 ? roadCoordinates(this, position, s, center, this.beside) : null
    const square = 1 - smoothStep(clamp((Math.abs(offset) - 20) / 20, 0, 1))
    return crossingGround(
      site,
      frame ? s + (frame.s - s) * square : s,
      frame ? offset + (frame.distance - offset) * square : offset,
      frame ? center.y + (frame.road.y - center.y) * square : center.y,
      shaped,
      this.shapeSeed,
      this.roadway.halfWidth,
    )
  }
  private shaped(
    position: number,
    s: number,
    padded: boolean,
    row: Row | undefined,
    wild: boolean,
  ) {
    const center = row?.center ?? this.road(s, this.middle)
    const x = position
    const offset = x - center.x
    const { halfWidth, widening } = this.roadway
    const corridor = 1 - smoothStep(clamp((Math.abs(offset) - 8 - widening) / 12, 0, 1))
    const frame = corridor ? roadCoordinates(this, x, s, center, this.beside) : null
    const road = frame?.road ?? center
    const d = offset + ((frame?.distance ?? offset) - offset) * corridor
    const distance = Math.abs(d)
    const level = center.y + (road.y - center.y) * corridor
    const fall = corridor && (roadLevel(road, d, this.roadway) - road.y) * corridor
    if (!wild && distance <= halfWidth + roadLayout.verge)
      return level + fall - roadLayout.surfaceRecess
    const profile = landscapeProfiles[this.settings.landscape]
    const seed = this.shapeSeed
    const hills = terrainField(x, s, seed) - (row?.datum ?? terrainField(center.x, s, seed))
    const coastDirection = row?.coast ?? roadWave(s, 2600, seed + 1029)
    const coastFactor =
      profile.coast === 'side'
        ? clamp(0.5 + coastDirection * Math.sign(d), 0, 1)
        : profile.coast === 'both'
          ? clamp(0.3 + Math.abs(coastDirection) * 1.4, 0, 1)
          : 0
    const basin = 1 - smoothStep(clamp((distance - coastBasin.start) / coastBasin.fade, 0, 1))
    const coast = Math.min(110, Math.max(0, distance - halfWidth) * 0.26) * coastFactor * basin
    const easing = row
      ? row.easing
      : profile.passSpacing
        ? passEasing(s, profile.passSpacing, seed, smoothStep)
        : 1
    const swelling = hills * profile.relief * easing
    const shaped =
      (profile.terrace ? terraced(swelling, profile.terrace, smoothStep) : swelling) - coast
    const relief = profile.landform?.(shaped, x, s, d, seed) ?? shaped
    const cut = smoothStep(clamp((relief - 0.6) / 3, 0, 1))
    const blend = wild
      ? 1
      : smoothStep(clamp((distance - halfWidth - roadLayout.verge) / (13.2 - cut * 6.5), 0, 1))
    const exposed =
      smoothStep(clamp((distance - 52) / 176, 0, 1)) * smoothStep(clamp((relief - 8) / 104, 0, 1))
    const incision = exposed * erosion[this.settings.landscape]
    const eroded = incision > 0 ? incision * (drainage(x, s, seed) - 0.42) : 0
    const natural = shelved(
      level +
        fall * (1 - smoothStep(clamp((distance - halfWidth - roadLayout.verge) / 4, 0, 1))) -
        roadLayout.surfaceRecess +
        blend * (relief + eroded),
    )
    const garage = padded ? garageBeside(this, s) : null
    return garage ? levelled(this, garage, x, s, distance, natural) : natural
  }

  private railMemory = new PointMemory(2)
  guardrail(s: number, side: number) {
    if (side !== 1 && side !== -1) return this.railAt(s, side)
    const lane = side > 0 ? 1 : 0
    let slot = this.railMemory.find(s, this.course)
    if (slot < 0) {
      slot = this.railMemory.claim(s)
      this.railMemory.numbers.fill(Number.NaN, slot, slot + 2)
    }
    const { numbers } = this.railMemory
    const known = numbers[slot + lane] as number
    if (!Number.isNaN(known)) return known === 1
    const railed = this.railAt(s, side)
    numbers[slot + lane] = railed ? 1 : 0
    return railed
  }
  private railAt(s: number, side: number) {
    if (crossingRail(this, s)) return false
    const road = this.road(s)
    const drop = road.y - this.height(road.x + side * (12 + this.roadway.widening), s)
    const turn = angleDifference(this.road(s + 10).yaw, this.road(s - 10).yaw)
    return drop > 1.5 || (drop > 0.4 && turn * side > 0.02)
  }

  sandy(height: number, distance: number) {
    return (
      Math.abs(distance) > this.roadway.halfWidth + roadLayout.shoulder &&
      (landscapeProfiles[this.settings.landscape].sand || height < shoreHeight)
    )
  }

  private driven = new RoadFrame()
  surface(x: number, s: number, y = Number.NEGATIVE_INFINITY, into: Surface = new SurfaceSample()) {
    const { road, distance, s: along } = roadCoordinates(this, x, s, undefined, this.driven)
    const onRoad =
      (Math.abs(distance) <= this.roadway.halfWidth || paved(this, along, distance)) &&
      !overBore(this, along, y - road.y)
    into.onRoad = onRoad
    if (!onRoad) {
      groundSurface(this, x, s, into) ?? openSurface(this, x, s, into)
      into.sand = this.sandy(into.height, distance)
      into.verge =
        Math.abs(distance) < this.roadway.halfWidth + roadLayout.shoulder + roadLayout.verge
      return into
    }
    const grade = road.dy / (1 + road.dx * road.dx)
    const fall = crossGradient(road.bank, distance)
    into.height =
      roadLevel(road, distance, this.roadway) -
      potholeDepth(this.settings.roadWear, this.bed, along, distance)
    into.sand = into.verge = false
    into.slopeX = grade * road.dx + fall * Math.cos(road.yaw)
    into.slopeS = grade + fall * Math.sin(road.yaw)
    return into
  }
  footing(x: number, s: number, y = Number.NEGATIVE_INFINITY, into: Surface = new SurfaceSample()) {
    const found = this.surface(x, s, y, into)
    if (!found.onRoad || !underDeck(this, this.driven.s, y - found.height)) return found
    groundSurface(this, x, s, into) ?? openSurface(this, x, s, into)
    into.onRoad = into.sand = into.verge = false
    return into
  }
}
