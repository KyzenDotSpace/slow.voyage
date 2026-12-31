import * as THREE from 'three'
import type { Footprint, ObstacleMaterial, Trunk } from './collision'
import { layShade, underbodyShadows } from './contact-shadow'
import { underRoof } from './crossings'
import { fitCar } from './engines'
import { farBodiesReady, leanBody } from './far-body'
import type { Leader, RoadUser } from './following'
import { AutoBeam, beamBlocked, beamWanted, type Lane, trafficMainBeam } from './high-beam'
import { lampThreshold, lampWarm } from './lamps'
import { ListedBatch } from './listed-batch'
import { paced } from './paced'
import { type ParkedCar, parkedCars, parkedLayout, parkedSolids } from './parked'
import { type RoadSample, roadCoordinates, roadPoint } from './road'
import { type RoadBeam, roadBeamLook } from './road-surface'
import { sendFirst } from './send-first'
import { modelLoader } from './steady-load'
import { finished } from './steps'
import { pickModel, pickPaint, trafficModels, trafficPace, trafficRates } from './traffic-fleet'
import {
  type CarDress,
  type CarTone,
  carDress,
  dustTone,
  flattenPanels,
  packTone,
  packWheel,
  readCabin,
  shadeDepth,
  sortSurfaces,
  tightenShade,
  trafficMaterial,
  winterDust,
} from './traffic-look'
import type { TrafficVoice } from './traffic-sound'
import { angleDifference, clamp, damp, random, type World } from './world'

export const trafficLayout = {
  ahead: 850,
  behind: 220,
  beyond: 150,
  wallMargin: 40,
  firstGap: 70,
  revealGap: 260,
  quietStart: 15,
  minimumGap: 45,
  capacity: 22,
  parts: 5,
  near: 30,
  mid: 110,
  far: 240,
  hysteresis: 4,
  blend: 0.35,
  ghosts: 8,
  cornering: 2.8,
  wetCornering: 2.3,
  comfort: 2,
  accel: 1.3,
  emergency: 7.5,
  headway: 1.5,
  standstill: 6,
  preview: 240,
  grid: 4,
  reaction: 0.6,
  steer: 1.2,
  lane: 1.8,
  track: 0.78,
  wander: 0.16,
  clearance: 0.35,
  centreLine: 0.1,
  watch: 160,
  courtesy: {
    follow: 6,
    range: 45,
    alongside: 6,
    room: 1,
    calm: 0.85,
    wary: 0.9,
    aside: 0.6,
    squeeze: { range: 60, base: 3, perMetre: 12 },
  },
  stall: 6,
  stuck: 8,
  pitch: 0.007,
  roll: 0.009,
  sway: { stiffness: 8, damping: 0.7 },
  pivot: 0.5,
  jump: 150,
  heard: 220,
  voices: 2,
} as const

export const trafficLamps = {
  daytime: 0.08,
  tail: 0.22,
  blink: 1.4,
  brake: -0.9,
  fade: 8,
  daylightGlow: 0.3,
  signal: 0.12,
} as const

export const trafficSpot = { reach: 5, spread: 0.03 } as const

export const trafficGlare = { size: 0.05, from: 0.55, boost: 2.5 } as const

export const trafficBeams = { reach: 160 } as const

export const wheelLook = { blurFrom: 5, blurFull: 17, steer: 0.5 } as const

export interface TrafficDriver {
  x: number
  s: number
  yaw: number
  speed: number
  halfWidth: number
  front: number
  rear: number
}

export interface TrafficView {
  dt: number
  clock: number
  player: TrafficDriver
  eye: THREE.Vector3
  wall: number
  dim: number
  forced: boolean
  haze: number
  fog: number
  height: number
  wet: boolean
}

export const trafficMass = 1400

export interface TrafficBody {
  x: number
  s: number
  yaw: number
  speed: number
  lateralSpeed: number
  impact: number
  hits: number
  hitStrength: number
  hitMaterial: ObstacleMaterial
  hitMass: number
  hitBroke: boolean
  beneath?: boolean
  strike?(x: number, s: number, normalX: number, normalS: number, speed: number): void
}

export interface TrafficShape {
  parts: readonly [
    near: number,
    nearWheel: number,
    mid: number,
    midWheel: number,
    far: number,
    distant: number,
  ]
  hubs: readonly [number, number, number][]
  heads: readonly [number, number, number][]
  tails: readonly [number, number, number][]
  radius: number
  halfWidth: number
  halfLength: number
  ground: number
}

export interface Detail {
  level: number
  from: number
  blend: number
}

export function freshDetail(): Detail {
  return { level: -1, from: -1, blend: 1 }
}

export interface TrafficCar {
  slot: number
  shape: number
  direction: 1 | -1
  s: number
  offset: number
  lane: number
  drift: number
  speed: number
  cruise: number
  accel: number
  shift: number
  yawShift: number
  pitch: number
  pitchRate: number
  roll: number
  rollRate: number
  spin: number
  detail: Detail
  dress: CarDress
  signal: number
  left: number
  right: number
  steer: number
  paint: THREE.Color
  brake: number
  stall: number
  stuck: number
  tailing: number
  voice: number
  lampAt: number
  lamp: number
  mainBeam: AutoBeam
  halfWidth: number
  halfLength: number
  x: number
  y: number
  along: number
  yaw: number
  slope: number
  cant: number
}

export interface CarBox {
  x: number
  along: number
  yaw: number
  speed: number
  halfLength: number
  halfWidth: number
}

export function strikeCar(
  body: TrafficBody,
  footprint: Footprint,
  car: CarBox,
  mass: number,
  carMass: number,
): number | null {
  if (Math.abs(car.along - body.s) > 12) return null
  const length = (footprint.front + footprint.rear) / 2
  const centre = (footprint.front - footprint.rear) / 2
  const forward = [-Math.sin(body.yaw), Math.cos(body.yaw)] as const
  const side = [Math.cos(body.yaw), Math.sin(body.yaw)] as const
  const theirs = [-Math.sin(car.yaw), Math.cos(car.yaw)] as const
  const across = [Math.cos(car.yaw), Math.sin(car.yaw)] as const
  const dx = body.x + forward[0] * centre - car.x
  const ds = body.s + forward[1] * centre - car.along
  let depth = Number.POSITIVE_INFINITY
  let normalX = 0
  let normalS = 0
  for (const axis of [forward, side, theirs, across]) {
    const project = (direction: readonly [number, number], extent: number) =>
      Math.abs(direction[0] * axis[0] + direction[1] * axis[1]) * extent
    const mine = project(forward, length) + project(side, footprint.halfWidth)
    const other = project(theirs, car.halfLength) + project(across, car.halfWidth)
    const separation = dx * axis[0] + ds * axis[1]
    const overlap = mine + other - Math.abs(separation)
    if (overlap <= 0) return null
    if (overlap < depth) {
      depth = overlap
      const sign = separation < 0 ? -1 : 1
      normalX = axis[0] * sign
      normalS = axis[1] * sign
    }
  }
  if (!Number.isFinite(depth)) return null
  body.x += normalX * (depth + 0.001)
  body.s += normalS * (depth + 0.001)
  const velocityX = forward[0] * body.speed + side[0] * body.lateralSpeed
  const velocityS = forward[1] * body.speed + side[1] * body.lateralSpeed
  const approach =
    (velocityX - theirs[0] * car.speed) * normalX + (velocityS - theirs[1] * car.speed) * normalS
  if (approach >= 0) return null
  const share = carMass / (carMass + mass)
  const kick = -(1 + 0.15) * approach
  const nextX = velocityX + normalX * kick * share
  const nextS = velocityS + normalS * kick * share
  body.speed = nextX * forward[0] + nextS * forward[1]
  body.lateralSpeed = nextX * side[0] + nextS * side[1]
  const strength = -approach
  body.impact = Math.max(body.impact, clamp(strength / 8, 0, 1))
  if (strength > 0.8) {
    body.hits++
    body.hitStrength = clamp(strength / 10, 0, 1)
    body.hitMaterial = 'car'
    body.hitMass = carMass
    body.hitBroke = false
    body.strike?.(body.x, body.s, -normalX, -normalS, strength)
  }
  return -(normalX * theirs[0] + normalS * theirs[1]) * kick * (1 - share)
}

export function leaderAmong(
  world: World,
  cars: readonly (RoadUser & { lane: number })[],
  body: Pick<TrafficBody, 'x' | 's' | 'yaw' | 'speed'>,
  footprint: Footprint,
): Leader | null {
  if (!cars.length || body.speed < 0) return null
  const frame = roadCoordinates(world, body.x, body.s)
  const heading = angleDifference(body.yaw, frame.road.yaw)
  if (Math.abs(heading) > 1.2) return null
  const stretch = Math.hypot(1, frame.road.dx)
  let best: Leader | null = null
  for (const car of cars) {
    const ahead = (car.s - frame.s) * stretch
    if (ahead <= 0 || ahead > trafficLayout.watch) continue
    if (car.direction < 0) {
      if (!crossesCentre(frame.distance, car.lane, footprint.halfWidth)) continue
      if (Math.abs(car.offset - frame.distance) > car.halfWidth + footprint.halfWidth) continue
    } else {
      const across = frame.distance + Math.sin(heading) * -ahead
      if (
        Math.abs(car.offset - across) >
        car.halfWidth + footprint.halfWidth + trafficLayout.clearance
      )
        continue
    }
    const room = ahead - footprint.front - car.halfLength
    const gap = car.direction > 0 ? room : room - car.speed * 2
    if (!best || gap < best.gap) best = { gap, speed: car.direction > 0 ? car.speed : 0 }
  }
  return best
}

export function laneOffset(lane: number, rightHandDrive: boolean, direction: 1 | -1) {
  return direction * (rightHandDrive ? -1 : 1) * lane
}

export function trafficPose(world: World, s: number, offset: number, direction: 1 | -1) {
  const road = world.road(s)
  const point = roadPoint(road, s, offset)
  const stretch = Math.hypot(1, road.dx)
  return {
    x: point.x,
    s: point.s,
    y: world.surface(point.x, point.s).height,
    yaw: road.yaw + (direction < 0 ? Math.PI : 0),
    slope: Math.atan((direction * road.dy) / stretch),
    road,
  }
}

export function signedCurvature(world: Pick<World, 'road'>, s: number, sample?: RoadSample) {
  const before = world.road(s - 4)
  const after = world.road(s + 4)
  const middle = sample ?? world.road(s)
  return angleDifference(after.yaw, before.yaw) / (8 * Math.hypot(1, middle.dx))
}

export function cornerSpeed(curvature: number, lateral: number) {
  return Math.sqrt(lateral / Math.max(Math.abs(curvature), 0.00001))
}

export function cornerLimit(
  curvatureAt: (s: number) => number,
  s: number,
  direction: 1 | -1,
  speed: number,
  lateral: number,
) {
  const { comfort, preview, grid, reaction } = trafficLayout
  const reach = Math.min(preview, (speed * speed) / (2 * comfort) + 40)
  let limit = Number.POSITIVE_INFINITY
  for (let distance = 0; distance <= reach; distance += grid * 2) {
    const corner = cornerSpeed(curvatureAt(s + direction * distance), lateral)
    const room = Math.max(0, distance - speed * reaction)
    limit = Math.min(limit, Math.sqrt(corner * corner + 2 * comfort * room))
  }
  return limit
}

export function followAcceleration(speed: number, desired: number, gap: number, ahead: number) {
  const { accel, comfort, headway, standstill } = trafficLayout
  const free = 1 - (speed / Math.max(0.1, desired)) ** 4
  if (!Number.isFinite(gap)) return accel * free
  const closing = speed - ahead
  const wanted =
    standstill + Math.max(0, speed * headway + (speed * closing) / (2 * Math.sqrt(accel * comfort)))
  return accel * (free - (wanted / Math.max(0.5, gap)) ** 2)
}

export function lodFor(distance: number, current = -1) {
  const { near, mid, far, hysteresis } = trafficLayout
  const edges = [near, mid, far]
  let level = current < 0 ? edges.filter((edge) => distance >= edge).length : current
  while (level < 3 && distance > (edges[level] ?? 0) + hysteresis) level++
  while (level > 0 && distance < (edges[level - 1] ?? 0) - hysteresis) level--
  return level
}

export function stepDetail(detail: Detail, distance: number, dt: number) {
  const next = lodFor(distance, detail.level)
  if (next !== detail.level) {
    detail.from = detail.level
    detail.level = next
    detail.blend = detail.from < 0 ? 1 : 0
  } else if (detail.blend < 1)
    detail.blend = Math.min(1, detail.blend + (dt || 1 / 60) / trafficLayout.blend)
  return detail
}

export function blinkers(car: Pick<TrafficCar, 'stall' | 'signal'>, clock: number) {
  const lit = Math.sin(clock * Math.PI * 2 * trafficLamps.blink) > 0 ? 1 : 0
  const hazard = car.stall > 0
  return {
    left: lit && (hazard || car.signal < 0) ? 1 : 0,
    right: lit && (hazard || car.signal > 0) ? 1 : 0,
  }
}

export function wheelBlur(speed: number) {
  const { blurFrom, blurFull } = wheelLook
  return clamp((speed - blurFrom) / (blurFull - blurFrom), 0, 1)
}

export function spacing(rate: number, roll: number) {
  const mean = Math.max(trafficLayout.minimumGap * 1.5, 1000 / Math.max(rate, 0.001))
  return trafficLayout.minimumGap - (mean - trafficLayout.minimumGap) * Math.log(1 - roll * 0.98)
}

export function crossesCentre(distance: number, oncomingLane: number, halfWidth: number) {
  return (Math.sign(oncomingLane) || 1) * distance + halfWidth > trafficLayout.centreLine
}

export function kerbRoom(halfWidth: number, lane: number, carHalfWidth: number) {
  return clamp(halfWidth - Math.abs(lane) - carHalfWidth - 0.3, 0, trafficLayout.courtesy.room)
}

let trafficFiles: Map<string, string> | null = null

export function trafficUrl(id: string) {
  if (!trafficFiles) {
    let found: Record<string, string> = {}
    try {
      found = import.meta.glob<string>('../assets/models/cars/traffic/*.glb', {
        query: '?url',
        import: 'default',
        eager: true,
      })
    } catch {}
    trafficFiles = new Map(
      Object.entries(found).map(([path, url]) => [
        path.slice(path.lastIndexOf('/') + 1).replace(/\.glb$/, ''),
        url,
      ]),
    )
  }
  return trafficFiles.get(id)
}

async function fetchBody(id: string) {
  const url = trafficUrl(id)
  if (!url) throw new Error(`Missing traffic body ${id}`)
  return (await modelLoader().loadAsync(url)).scene
}

const partNames = ['Near', 'NearWheel', 'Mid', 'MidWheel', 'Far'] as const

function copied(
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  size: number,
  bytes: boolean,
) {
  const array = bytes
    ? new Uint8Array(attribute.count * size)
    : new Float32Array(attribute.count * size)
  for (let index = 0; index < attribute.count; index++)
    for (let item = 0; item < size; item++) {
      const value = attribute.getComponent(index, item)
      array[index * size + item] = bytes ? Math.round(clamp(value, 0, 1) * 255) : value
    }
  return new THREE.BufferAttribute(array, size, bytes)
}

export function flattened(mesh: THREE.Mesh) {
  mesh.updateWorldMatrix(true, false)
  const source = mesh.geometry
  const geometry = new THREE.BufferGeometry()
  const position = source.getAttribute('position')
  const normal = source.getAttribute('normal')
  const color = source.getAttribute('color')
  const surface = source.getAttribute('_surface')
  if (!position || !normal || !color || !surface) throw new Error('Traffic body lost attributes')
  geometry.setAttribute('position', copied(position, 3, false))
  geometry.setAttribute('normal', copied(normal, 3, false))
  geometry.setAttribute('color', copied(color, 3, true))
  geometry.setAttribute('_surface', copied(surface, 4, true))
  const index = source.getIndex()
  geometry.setIndex(
    index
      ? new THREE.BufferAttribute(Uint32Array.from(index.array), 1)
      : new THREE.BufferAttribute(
          Uint32Array.from({ length: position.count }, (_, item) => item),
          1,
        ),
  )
  geometry.applyMatrix4(mesh.matrixWorld)
  return geometry
}

type Spot = [number, number, number]

function spots(value: unknown, count: number): Spot[] {
  if (!Array.isArray(value) || value.length !== count) throw new Error('Traffic body lost spots')
  return value.map((spot) => {
    if (!Array.isArray(spot) || spot.length !== 3) throw new Error('Traffic body lost spots')
    return [Number(spot[0]), Number(spot[1]), Number(spot[2])]
  })
}

interface Body {
  geometries: THREE.BufferGeometry[]
  hubs: Spot[]
  heads: Spot[]
  tails: Spot[]
  radius: number
  halfWidth: number
  halfLength: number
  ground: number
}

export function readBody(scene: THREE.Object3D) {
  return finished(bodySteps(scene))
}

export function* bodySteps(scene: THREE.Object3D): Generator<undefined, Body, undefined> {
  scene.updateMatrixWorld(true)
  const geometries: THREE.BufferGeometry[] = []
  for (const name of partNames) {
    const mesh = scene.getObjectByName(name)
    if (!(mesh instanceof THREE.Mesh)) throw new Error(`Traffic body lost ${name}`)
    geometries.push(flattened(mesh))
    yield
  }
  const far = geometries[4]
  far?.computeBoundingBox()
  const box = far?.boundingBox ?? new THREE.Box3(new THREE.Vector3(-0.9), new THREE.Vector3(0.9))
  const extras = scene.userData as Record<string, unknown>
  const hubs = spots(extras.hubs, 4)
  const heads = spots(extras.heads, 2)
  const tails = spots(extras.tails, 2)
  const near = geometries[0]
  if (near) {
    const cabin = readCabin(near, hubs[0]?.[2] ?? -1.3)
    for (const geometry of geometries) {
      flattenPanels(geometry)
      yield
      sortSurfaces(geometry, cabin, heads, tails)
      yield
    }
  }
  return {
    geometries,
    hubs,
    heads,
    tails,
    radius: Math.max(0.2, hubs[0]?.[1] ?? 0.32),
    halfWidth: Math.max(Math.abs(box.min.x), Math.abs(box.max.x)),
    halfLength: Math.max(Math.abs(box.min.z), Math.abs(box.max.z)),
    ground: box.min.y,
  }
}

const haloVertex = `
attribute vec3 aim;
attribute float lamp;
attribute float level;
uniform float haloScale;
uniform float fogDensity;
uniform float haloDay;
varying vec3 haloColor;
void main() {
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 facing = normalize(mat3(modelMatrix) * aim);
  vec3 sight = cameraPosition - world;
  float reach = length(sight);
  float toward = dot(facing, sight / max(reach, 0.001));
  float shown = level * smoothstep(-0.05, 0.55, toward) * exp(-pow(fogDensity * reach, 2.0));
  haloColor = lamp < 0.5 ? vec3(1.0, 0.93, 0.8) * shown * 2.4 : (lamp < 1.5 ? vec3(1.0, 0.06, 0.02) : vec3(1.0, 0.3, 0.02)) * shown * 3.0 * haloDay;
  vec4 mvPosition = viewMatrix * vec4(world + facing * 0.12, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float glare = lamp < 0.5 ? smoothstep(${trafficGlare.from.toFixed(2)}, 1.0, toward) : 0.0;
  haloColor *= 1.0 + glare * ${trafficGlare.boost.toFixed(2)};
  float size = lamp < 0.5 ? 0.65 : 0.33 + level * 0.22;
  gl_PointSize = shown > 0.002 ? max(max(1.5, haloScale * size * (0.55 + 0.45 * toward) / max(0.5, -mvPosition.z)), haloScale * ${trafficGlare.size.toFixed(3)} * glare * sqrt(level)) : 0.0;
}`

const haloFragment = `
varying vec3 haloColor;
void main() {
  float reach = length(gl_PointCoord - 0.5) * 2.0;
  if (reach > 1.0) discard;
  float glow = exp(-reach * reach * 7.0) * 1.4 + exp(-reach * 3.2) * 0.25;
  gl_FragColor = vec4(haloColor * glow * (1.0 - reach), 0.0);
}`

function haloPoints(count: number) {
  const geometry = new THREE.BufferGeometry()
  const dynamic = (size: number) =>
    new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', dynamic(3))
  geometry.setAttribute('aim', dynamic(3))
  geometry.setAttribute('lamp', dynamic(1))
  geometry.setAttribute('level', dynamic(1))
  geometry.setDrawRange(0, 0)
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: { haloScale: { value: 400 }, fogDensity: { value: 0 }, haloDay: { value: 1 } },
      vertexShader: haloVertex,
      fragmentShader: haloFragment,
    }),
  )
  points.frustumCulled = false
  points.renderOrder = 4
  return points
}

const turn = new THREE.Quaternion()
const tilt = new THREE.Euler(0, 0, 0, 'YXZ')
const place = new THREE.Vector3()
const unit = new THREE.Vector3(1, 1, 1)
const chassis = new THREE.Matrix4()
const body = new THREE.Matrix4()
const part = new THREE.Matrix4()
const lean = new THREE.Matrix4()
const lift = new THREE.Matrix4()
const wheelTurn = new THREE.Matrix4()
const flip = new THREE.Matrix4().makeRotationY(Math.PI)
const tone = new THREE.Vector4()
const lampPoint = new THREE.Vector3()
const lampAim = new THREE.Vector3()
const lie = new THREE.Matrix4()
const paint = new THREE.Color()
const wheelTone = new THREE.Vector4()
const seen = new THREE.Sphere()
const calmTone = { head: 0, tail: 0, brake: 0, left: 0, right: 0 }

export class Traffic {
  group = new THREE.Group()
  cars: TrafficCar[] = []
  shapes: TrafficShape[] = []
  voices: TrafficVoice[] = []
  batch: ListedBatch | null = null
  revealed = false
  private halos = haloPoints(trafficLayout.capacity * 8)
  beams: RoadBeam[] = Array.from({ length: roadBeamLook.count }, () => ({
    position: new THREE.Vector3(),
    aim: new THREE.Vector3(),
    level: 0,
  }))
  private beamPool = Array.from({ length: trafficLayout.capacity }, () => ({
    position: new THREE.Vector3(),
    aim: new THREE.Vector3(),
    level: 0,
    distance: 0,
  }))
  private shade = underbodyShadows(trafficLayout.capacity + parkedLayout.capacity)
  private look = trafficMaterial()
  private spots: THREE.Vector4[] = []
  private spotted = 0
  private ghosts = 0
  private ghostsShown = 0
  private free: number[] = []
  private roll: () => number
  private bends = new Map<number, number>()
  private course = ''
  private lastS = Number.NaN
  private fillFrom: number = trafficLayout.firstGap
  private fresh = true
  private gaps = { oncoming: Number.NaN, same: Number.NaN }
  private oncomingHold = 0
  private mass = 1400
  parked: ParkedCar[] = []
  private parkedFrom = Number.NaN
  private parkedShown = 0
  private parkedCourse = ''

  constructor(private world: World) {
    this.roll = random(world.settings.seed * 131 + 7)
    this.group.visible = false
    tightenShade(this.shade.material.map)
    this.group.add(this.halos, this.shade)
    this.drawOnlyInView(this.halos)
    this.drawOnlyInView(this.shade)
    for (let slot = trafficLayout.capacity - 1; slot >= 0; slot--) this.free.push(slot)
  }

  get ready() {
    return this.batch !== null && this.revealed
  }

  async load(read: (id: string) => Promise<THREE.Object3D> = fetchBody) {
    const [scenes] = await Promise.all([
      Promise.all(trafficModels.map((model) => read(model.id))),
      farBodiesReady(),
    ])
    return paced(this.assemble(scenes))
  }

  private *assemble(scenes: readonly THREE.Object3D[]) {
    const bodies: Body[] = []
    for (const scene of scenes) {
      const body = yield* bodySteps(scene)
      yield
      const far = body.geometries[4]
      if (far) body.geometries.push(leanBody(far))
      bodies.push(body)
      yield
    }
    let vertices = 0
    let indices = 0
    for (const { geometries } of bodies)
      for (const geometry of geometries) {
        vertices += geometry.getAttribute('position').count
        indices += geometry.getIndex()?.count ?? 0
      }
    const { parts } = trafficLayout
    const capacity = trafficLayout.capacity + parkedLayout.capacity + trafficLayout.ghosts
    const batch = new ListedBatch(capacity * parts, vertices, indices, this.look.material)
    batch.castShadow = true
    batch.receiveShadow = true
    this.drawOnlyInView(batch)
    const shapes: TrafficShape[] = []
    for (const { geometries, ...shape } of bodies) {
      yield
      const ids = geometries.map((geometry) => batch.addGeometry(geometry))
      for (const geometry of geometries) geometry.dispose()
      shapes.push({
        ...shape,
        parts: [ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, ids[3] ?? 0, ids[4] ?? 0, ids[5] ?? 0],
      })
    }
    this.shapes = shapes
    yield
    packTone(tone, {
      ...calmTone,
      paint: paint.set(1, 1, 1),
      dirt: 0,
      seed: 0,
      metallic: false,
      driven: false,
    })
    for (let instance = 0; instance < capacity * parts; instance++) {
      const id = batch.addInstance(this.shapes[0]?.parts[0] ?? 0)
      batch.setVisibleAt(id, false)
      batch.setColorAt(id, tone)
    }
    this.batch = batch
    this.group.add(batch)
    return batch
  }

  private drawOnlyInView(object: THREE.Object3D) {
    object.frustumCulled = true
    object.intersectsFrustum = (frustum) => this.touches(frustum as THREE.Frustum)
  }

  private touches(frustum: THREE.Frustum) {
    const { matrixWorld } = this.group
    for (let index = 0; index < this.spotted; index++) {
      const { x, y, z, w } = this.spots[index] as THREE.Vector4
      seen.center.set(x, y, z).applyMatrix4(matrixWorld)
      seen.radius = w
      if (frustum.intersectsSphere(seen)) return true
    }
    return false
  }

  private spot({ x, y, z }: THREE.Vector3, distance: number) {
    const { reach, spread } = trafficSpot
    const spot = this.spots[this.spotted] ?? new THREE.Vector4()
    this.spots[this.spotted++] = spot.set(x, y, z, reach + distance * spread)
  }

  holdOncoming(seconds = Number.POSITIVE_INFINITY) {
    this.oncomingHold = seconds
  }

  specimen() {
    return { material: this.look.material, batched: true, tinted: true, shadowed: true }
  }

  reveal() {
    this.revealed = true
    this.reset(trafficLayout.revealGap)
  }

  reset(from: number = trafficLayout.firstGap) {
    for (const car of this.cars) this.release(car)
    this.cars.length = 0
    this.gaps.oncoming = this.gaps.same = Number.NaN
    this.fillFrom = from
    this.fresh = true
    this.lastS = Number.NaN
  }

  private release(car: TrafficCar) {
    const batch = this.batch
    if (batch)
      for (let index = 0; index < trafficLayout.parts; index++)
        batch.setVisibleAt(car.slot * trafficLayout.parts + index, false)
    this.free.push(car.slot)
  }

  curvature(s: number) {
    const key = Math.round(s / trafficLayout.grid)
    const known = this.bends.get(key)
    if (known !== undefined) return known
    if (this.bends.size > 4000) this.bends.clear()
    const value = signedCurvature(this.world, key * trafficLayout.grid)
    this.bends.set(key, value)
    return value
  }

  private lateral(wet: boolean) {
    return wet ? trafficLayout.wetCornering : trafficLayout.cornering
  }

  spawn(s: number, direction: 1 | -1, cruise: number, wet: boolean) {
    const slot = this.free.pop()
    if (slot === undefined || !this.shapes.length) return null
    const settings = this.world.settings
    const roll = this.roll
    const shape = Math.min(this.shapes.length - 1, pickModel(settings.landscape, roll()))
    const paint = pickPaint(roll(), roll())
    const form = this.shapes[shape]
    const lane = laneOffset(this.world.roadway.lane, settings.rightHandDrive, direction)
    const drift = (roll() * 2 - 1) * trafficLayout.wander
    const [slow, fast] = trafficPace.spread
    const desired = cruise * (slow + (fast - slow) * roll())
    const limit = cornerLimit(
      (at) => Math.abs(this.curvature(at)),
      s,
      direction,
      desired,
      this.lateral(wet),
    )
    const car: TrafficCar = {
      slot,
      shape,
      direction,
      s,
      offset: lane + drift,
      lane,
      drift,
      speed: Math.min(desired, limit),
      cruise: desired,
      accel: 0,
      shift: 0,
      yawShift: 0,
      pitch: 0,
      pitchRate: 0,
      roll: 0,
      rollRate: 0,
      spin: roll() * Math.PI * 2,
      detail: freshDetail(),
      dress: { dirt: 0, seed: 0, metallic: false, running: trafficLamps.daytime },
      signal: 0,
      left: 0,
      right: 0,
      steer: 0,
      paint: new THREE.Color(paint.color),
      brake: 0,
      stall: 0,
      stuck: 0,
      tailing: 0,
      voice: 0.85 + roll() * 0.3,
      lampAt: 0,
      lamp: -1,
      mainBeam: new AutoBeam(),
      halfWidth: form?.halfWidth ?? 0.9,
      halfLength: form?.halfLength ?? 2.2,
      x: 0,
      y: 0,
      along: s,
      yaw: 0,
      slope: 0,
      cant: 0,
    }
    car.lampAt = lampThreshold((car.voice - 0.85) / 0.3, car.spin / (Math.PI * 2))
    car.dress = carDress(car.spin + car.voice, paint.finish, settings.landscape)
    this.cars.push(car)
    this.place(car)
    return car
  }

  private place(car: TrafficCar) {
    const pose = trafficPose(this.world, car.s, car.offset, car.direction)
    car.x = pose.x
    car.y = pose.y
    car.along = pose.s
    car.yaw = pose.yaw + car.yawShift
    car.slope = pose.slope
    const across = trafficLayout.track
    const sideX = Math.cos(car.yaw) * across
    const sideS = Math.sin(car.yaw) * across
    const rise =
      this.world.surface(car.x + sideX, car.along + sideS).height -
      this.world.surface(car.x - sideX, car.along - sideS).height
    car.cant = Math.atan2(rise, across * 2)
    return pose
  }

  private clearAt(s: number, direction: 1 | -1) {
    for (const car of this.cars)
      if (car.direction === direction && Math.abs(car.s - s) < trafficLayout.minimumGap)
        return false
    return true
  }

  private stream(direction: 1 | -1, rate: number, playerS: number, cruise: number, wet: boolean) {
    const key = direction > 0 ? 'same' : 'oncoming'
    if (rate <= 0) return
    if (Number.isNaN(this.gaps[key])) this.gaps[key] = spacing(rate, this.roll())
    const edge = playerS + trafficLayout.ahead
    let far = Number.NEGATIVE_INFINITY
    for (const car of this.cars)
      if (car.direction === direction && car.s <= edge) far = Math.max(far, car.s)
    if (edge - far < this.gaps[key] || !this.clearAt(edge, direction)) return
    if (this.spawn(edge, direction, cruise, wet)) this.gaps[key] = spacing(rate, this.roll())
  }

  private populate(
    playerS: number,
    rates: { oncoming: number; same: number; speed: number },
    wet: boolean,
  ) {
    for (const [direction, rate] of [
      [-1, rates.oncoming],
      [1, rates.same],
    ] as const) {
      if (rate <= 0) continue
      let s = playerS + this.fillFrom + spacing(rate, this.roll()) * this.roll()
      while (s < playerS + trafficLayout.ahead) {
        if (!this.spawn(s, direction, rates.speed, wet)) break
        s += spacing(rate, this.roll())
      }
    }
  }

  update(view: TrafficView, shown: boolean) {
    const settings = this.world.settings
    const batch = this.batch
    if (!batch || !this.revealed) {
      this.group.visible = false
      this.voices.length = 0
      return
    }
    const rates = trafficRates(settings, view.clock)
    const player = view.player
    const course = `${this.world.course}/${settings.rightHandDrive ? 'left' : 'right'}`
    if (
      course !== this.course ||
      (Number.isFinite(this.lastS) && Math.abs(player.s - this.lastS) > trafficLayout.jump)
    ) {
      this.course = course
      this.bends.clear()
      this.reset(this.fresh ? this.fillFrom : trafficLayout.firstGap)
    }
    this.lastS = player.s
    const moving = settings.traffic !== 'off'
    if (!moving && this.cars.length) this.reset()
    if (!moving && settings.life === 'none') {
      this.group.visible = false
      this.voices.length = 0
      return
    }
    this.group.visible = shown
    if (!shown) {
      this.voices.length = 0
      return
    }
    this.mass = fitCar(settings).metrics.mass
    const frame = roadCoordinates(this.world, player.x, player.s)
    if (moving) {
      this.oncomingHold = Math.max(0, this.oncomingHold - view.dt)
      const oncoming = this.oncomingHold > 0 ? 0 : rates.oncoming
      if (this.fresh) {
        this.fresh = false
        this.populate(frame.s, { ...rates, oncoming }, view.wet)
      }
      this.stream(-1, oncoming, frame.s, rates.speed, view.wet)
      this.stream(1, rates.same, frame.s, rates.speed, view.wet)
      const slices = Math.ceil(Math.min(view.dt, 0.25) / 0.05)
      for (let slice = 0; slice < slices; slice++)
        this.drive(view, frame, Math.min(view.dt, 0.25) / slices)
      this.retire(view, frame.s)
    }
    this.findParked(frame.s, view.wall)
    this.draw(view)
    this.listen(view)
  }

  private findParked(s: number, wall: number) {
    const course = `${this.world.course}/${this.world.settings.life}/${this.world.settings.rightHandDrive}`
    if (course === this.parkedCourse && Math.abs(s - this.parkedFrom) < parkedLayout.refresh) return
    this.parkedCourse = course
    this.parkedFrom = s
    parkedCars(
      this.world,
      Math.max(s - parkedLayout.behind, wall + trafficLayout.wallMargin),
      s + parkedLayout.ahead,
      this.parked,
    )
    this.parked.sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))
    if (this.parked.length > parkedLayout.capacity) this.parked.length = parkedLayout.capacity
  }

  *parkedNear(s: number): Generator<Trunk> {
    if (!this.ready || !this.group.visible) return
    for (const car of this.parked) {
      if (Math.abs(car.s - s) > 12) continue
      const shape = this.shapes[car.model]
      if (!shape) continue
      car.solids ??= parkedSolids(car, shape.halfWidth, shape.halfLength)
      yield* car.solids
    }
  }

  private drive(view: TrafficView, frame: ReturnType<typeof roadCoordinates>, dt: number) {
    const player = view.player
    const lateral = this.lateral(view.wet)
    const along = Math.cos(angleDifference(player.yaw, frame.road.yaw))
    const playerSpeed = player.speed * along
    const roadHalf = this.world.roadway.halfWidth
    const { lane, clearance, watch, courtesy } = trafficLayout
    for (const car of this.cars) {
      const stretch = Math.hypot(1, this.world.road(car.s).dx)
      let gap = Number.POSITIVE_INFINITY
      let ahead = 0
      for (const other of this.cars) {
        if (other === car || other.direction !== car.direction) continue
        if (Math.abs(other.offset - car.offset) > lane) continue
        const lead = (other.s - car.s) * car.direction
        if (lead <= 0) continue
        const room = lead * stretch - car.halfLength - other.halfLength
        if (room < gap) {
          gap = room
          ahead = other.speed
        }
      }
      const lead = (frame.s - car.s) * car.direction
      const reach = car.halfWidth + player.halfWidth + clearance
      const across = car.direction > 0 || crossesCentre(frame.distance, car.lane, player.halfWidth)
      const inLane = across && Math.abs(frame.distance - car.offset) < reach
      const threat = car.direction < 0 && across && lead > 0 && lead < watch
      if (inLane && lead > 0 && lead < watch) {
        const room =
          lead * stretch - car.halfLength - (car.direction > 0 ? player.rear : player.front)
        if (room < gap) {
          gap = room
          ahead = car.direction * playerSpeed
        }
      }
      const behind = car.direction > 0 && lead < courtesy.alongside && -lead < courtesy.range
      if (behind && (inLane || car.tailing > courtesy.follow))
        car.tailing = Math.min(car.tailing + dt, courtesy.follow * 2)
      else car.tailing = Math.max(0, car.tailing - dt * 2)
      const yielding = car.tailing > courtesy.follow
      const overtaken =
        car.direction > 0 &&
        !inLane &&
        playerSpeed > car.speed &&
        Math.sign(car.lane) * frame.distance < player.halfWidth + clearance &&
        lead > -(car.halfLength + player.front + 30) &&
        lead < car.halfLength + player.rear + 15
      const wary = car.direction < 0 && across && lead > 0 && lead < watch * 2
      const beside = Math.abs(frame.distance - car.offset) - car.halfWidth - player.halfWidth
      const squeezed =
        car.direction < 0 &&
        across &&
        !inLane &&
        lead > 0 &&
        lead < courtesy.squeeze.range &&
        beside < 1
      const room = kerbRoom(roadHalf, car.lane, car.halfWidth)
      const easing = threat || yielding ? room : overtaken ? room * courtesy.aside : 0
      car.shift = damp(car.shift, easing, easing > 0 ? 1.5 : 3, dt)
      const desired = Math.min(
        car.cruise * (yielding ? courtesy.calm : wary ? courtesy.wary : 1),
        overtaken ? car.speed : Number.POSITIVE_INFINITY,
        squeezed
          ? courtesy.squeeze.base + courtesy.squeeze.perMetre * Math.max(0, beside)
          : Number.POSITIVE_INFINITY,
      )
      const limit = cornerLimit(
        (at) => Math.abs(this.curvature(at)),
        car.s,
        car.direction,
        car.speed,
        lateral,
      )
      const follow = followAcceleration(car.speed, desired, gap, ahead)
      const bend = clamp(
        (limit - car.speed) * 1.2,
        -trafficLayout.comfort * 1.5,
        trafficLayout.accel,
      )
      let accel = Math.min(follow, bend)
      if (car.stall > 0) {
        accel = -trafficLayout.emergency
        if (car.speed < 0.2) car.stall -= dt
      }
      accel = clamp(accel, -trafficLayout.emergency, trafficLayout.accel)
      const previous = car.speed
      car.speed = Math.max(0, car.speed + accel * dt)
      car.accel = dt > 0 ? (car.speed - previous) / dt : 0
      car.stuck = car.speed < 1 && inLane && lead > 0 ? car.stuck + dt : 0
      const road = this.world.road(car.s)
      const advance = (car.speed * dt) / Math.hypot(1, road.dx, road.dy)
      car.s += car.direction * advance
      const outward = Math.sign(car.lane) || 1
      const target = car.lane + car.drift + outward * car.shift
      car.signal =
        yielding && !threat && room - car.shift > trafficLamps.signal ? outward * car.direction : 0
      const before = car.offset
      car.offset = damp(car.offset, target, trafficLayout.steer, dt)
      const drift = dt > 0 ? (car.offset - before) / dt : 0
      car.yawShift = -car.direction * Math.atan2(drift, Math.max(2, car.speed))
      const bendHere = this.curvature(car.s)
      const sideways = car.speed * car.speed * car.direction * bendHere
      const wheelbase = (this.shapes[car.shape]?.hubs[2]?.[2] ?? 1.35) * 2
      car.steer = clamp(
        Math.atan(wheelbase * car.direction * bendHere) + car.yawShift,
        -wheelLook.steer,
        wheelLook.steer,
      )
      const { stiffness, damping } = trafficLayout.sway
      const spring = (value: number, rate: number, goal: number) =>
        rate + (stiffness * stiffness * (goal - value) - 2 * damping * stiffness * rate) * dt
      car.pitchRate = spring(car.pitch, car.pitchRate, car.accel * trafficLayout.pitch)
      car.pitch += car.pitchRate * dt
      car.rollRate = spring(car.roll, car.rollRate, -sideways * trafficLayout.roll)
      car.roll += car.rollRate * dt
      const shape = this.shapes[car.shape]
      car.spin -= (car.speed * dt) / (shape?.radius ?? 0.32)
      car.spin %= Math.PI * 2
      const braking = car.accel < trafficLamps.brake || car.speed < 0.3
      car.brake = damp(car.brake, braking ? 1 : 0, trafficLamps.fade, dt)
      this.place(car)
    }
  }

  private retire(view: TrafficView, playerS: number) {
    const { behind, ahead, beyond, wallMargin, stuck } = trafficLayout
    const kept: TrafficCar[] = []
    for (const car of this.cars) {
      const relative = car.s - playerS
      const gone =
        relative < -behind ||
        relative > ahead + beyond ||
        car.s < view.wall + wallMargin ||
        (car.direction > 0 && car.stuck > stuck && relative < -25)
      if (gone) this.release(car)
      else kept.push(car)
    }
    this.cars = kept
  }

  private draw(view: TrafficView) {
    const batch = this.batch
    if (!batch) return
    const anchor = Math.round(view.player.s)
    this.group.position.z = -anchor
    const seat = roadCoordinates(this.world, view.player.x, view.player.s)
    const player: Lane = {
      s: seat.s,
      direction: Math.cos(view.player.yaw - seat.road.yaw) * view.player.speed >= 0 ? 1 : -1,
    }
    const eye = view.eye
    const halos = this.halos.geometry
    const position = halos.getAttribute('position') as THREE.BufferAttribute
    const aim = halos.getAttribute('aim') as THREE.BufferAttribute
    const lamp = halos.getAttribute('lamp') as THREE.BufferAttribute
    const level = halos.getAttribute('level') as THREE.BufferAttribute
    let halo = 0
    let shaded = 0
    let beamed = 0
    this.ghosts = 0
    this.spotted = 0
    for (const car of this.cars) {
      const shape = this.shapes[car.shape]
      if (!shape) continue
      const distance = Math.hypot(car.x - eye.x, car.y - eye.y, car.along + eye.z)
      stepDetail(car.detail, distance, view.dt)
      tilt.set(car.slope, car.yaw, car.cant, 'YXZ')
      turn.setFromEuler(tilt)
      place.set(car.x, car.y, anchor - car.along)
      this.spot(place, distance)
      chassis.compose(place, turn, unit)
      lift.makeTranslation(0, trafficLayout.pivot, 0)
      tilt.set(car.pitch, 0, car.roll, 'YXZ')
      lean.makeRotationFromEuler(tilt)
      body.copy(chassis).multiply(lift).multiply(lean)
      lift.makeTranslation(0, -trafficLayout.pivot, 0)
      body.multiply(lift)
      const bored = underRoof(this.world, car.along)
      const wanted = view.forced || bored || view.dim >= car.lampAt ? 1 : 0
      car.lamp = lampWarm(car.lamp, wanted, view.dt)
      const high = car.mainBeam.update(
        beamWanted(
          view.dim,
          car.lamp,
          car.speed,
          beamBlocked(car, this.cars, car) || beamBlocked(car, [player]),
        ),
        view.dt,
      )
      const lit = car.lamp > trafficLamps.daytime
      const head = lit ? car.lamp : car.dress.running
      const tail = lit ? trafficLamps.tail * car.lamp : 0
      const { left, right } = blinkers(car, view.clock + car.voice * 40)
      car.left = left
      car.right = right
      this.dressCar(
        batch,
        car.slot * trafficLayout.parts,
        shape,
        car.detail,
        {
          paint: car.paint,
          dirt: car.dress.dirt,
          seed: car.dress.seed,
          metallic: car.dress.metallic,
          driven: true,
          head,
          tail,
          brake: car.brake,
          left,
          right,
        },
        car.spin,
        car.steer,
        wheelBlur(car.speed),
      )
      const road = this.world.road(car.s)
      const grade = road.dy / (1 + road.dx * road.dx)
      this.shade.setMatrixAt(
        shaded++,
        layShade(
          lie,
          {
            x: car.x,
            y: car.y,
            s: car.along,
            yaw: car.yaw,
            slopeX: grade * road.dx,
            slopeS: grade,
          },
          car.halfWidth * 2.1,
          car.halfLength * 2.1,
          anchor,
        ),
      )
      const headShown = lit
        ? car.lamp * (0.55 + view.haze * 0.6) * (1 + trafficMainBeam.halo * high)
        : 0
      const beam = this.beamPool[beamed]
      if (lit && beam && distance < trafficBeams.reach && shape.heads.length) {
        beam.position.set(0, 0, 0)
        for (const spot of shape.heads) beam.position.add(lampPoint.set(spot[0], spot[1], spot[2]))
        beam.position.divideScalar(shape.heads.length).applyMatrix4(body)
        beam.aim.set(0, 0, -1).transformDirection(chassis)
        beam.level = car.lamp * (1 + trafficMainBeam.road * high)
        beam.distance = distance
        beamed++
      }
      for (let end = 0; end < 2; end++)
        for (const spot of end ? shape.tails : shape.heads) {
          lampPoint.set(spot[0], spot[1], spot[2]).applyMatrix4(body)
          lampAim.set(0, 0, end ? 1 : -1).transformDirection(body)
          const turning = spot[0] < 0 ? left : right
          for (let kind = end; kind <= 2; kind += 2 - end) {
            const amber = kind === 2
            if (amber && !turning) continue
            const shine = amber ? 0.6 : end ? Math.min(1, tail + car.brake * (1 - tail)) : headShown
            if (shine <= 0) continue
            position.setXYZ(halo, lampPoint.x, lampPoint.y, lampPoint.z)
            aim.setXYZ(halo, lampAim.x, lampAim.y, lampAim.z)
            lamp.setX(halo, kind)
            level.setX(halo, shine)
            halo++
          }
        }
    }
    shaded = this.drawParked(batch, view, anchor, shaded)
    this.hideGhosts(batch)
    this.shade.count = shaded
    sendFirst(this.shade.instanceMatrix, shaded)
    const nearest = this.beamPool.slice(0, beamed).sort((a, b) => a.distance - b.distance)
    for (const [index, beam] of this.beams.entries()) {
      const from = nearest[index]
      beam.level = from ? from.level : 0
      if (!from) continue
      beam.position.copy(from.position)
      beam.aim.copy(from.aim)
    }
    halos.setDrawRange(0, halo)
    for (const attribute of [position, aim, lamp, level]) sendFirst(attribute, halo)
    const uniforms = this.halos.material.uniforms
    if (uniforms.haloScale) uniforms.haloScale.value = view.height * 0.5
    if (uniforms.fogDensity) uniforms.fogDensity.value = view.fog
    const dark = view.forced ? 1 : clamp(view.dim, 0, 1)
    if (uniforms.haloDay)
      uniforms.haloDay.value = trafficLamps.daylightGlow + (1 - trafficLamps.daylightGlow) * dark
    const settings = this.world.settings
    const look = this.look.uniforms
    look.trafficDriver.value = settings.rightHandDrive ? 1 : -1
    look.trafficDark.value = dark
    this.shade.material.opacity = shadeDepth(dark)
    look.trafficWet.value = view.wet ? 1 : 0
    look.trafficDust.value.set(
      settings.season === 'winter' ? winterDust : dustTone[settings.landscape],
    )
  }

  private dressCar(
    batch: ListedBatch,
    first: number,
    shape: TrafficShape,
    detail: Detail,
    look: CarTone,
    spin: number,
    steer: number,
    blur: number,
  ) {
    const blending = detail.blend < 1 && this.ghosts < trafficLayout.ghosts
    this.layCar(
      batch,
      first,
      shape,
      detail.level,
      look,
      blending ? detail.blend : 1,
      spin,
      steer,
      blur,
    )
    if (!blending) return
    const ghost = trafficLayout.capacity + parkedLayout.capacity + this.ghosts++
    this.layCar(
      batch,
      ghost * trafficLayout.parts,
      shape,
      detail.from,
      look,
      detail.blend - 1,
      spin,
      steer,
      blur,
    )
  }

  private layCar(
    batch: ListedBatch,
    first: number,
    shape: TrafficShape,
    lod: number,
    look: CarTone,
    fade: number,
    spin: number,
    steer: number,
    blur: number,
  ) {
    packTone(tone, look, fade)
    const [near, nearWheel, mid, midWheel, far, distant] = shape.parts
    const wheel = lod === 0 ? nearWheel : lod === 1 ? midWheel : -1
    batch.setGeometryIdAt(first, [near, mid, far, distant][lod] ?? distant)
    batch.setMatrixAt(first, body)
    batch.setColorAt(first, tone)
    batch.setVisibleAt(first, true)
    packWheel(wheelTone, tone, blur)
    for (let index = 0; index < 4; index++) {
      const id = first + 1 + index
      const hub = shape.hubs[index]
      if (wheel < 0 || !hub) {
        batch.setVisibleAt(id, false)
        continue
      }
      const right = index % 2 === 1
      const size = hub[1] / shape.radius
      part.copy(chassis).multiply(lift.makeTranslation(hub[0], hub[1], hub[2]))
      if (index < 2 && steer !== 0) part.multiply(wheelTurn.makeRotationY(steer))
      if (right) part.multiply(flip)
      part.multiply(wheelTurn.makeRotationX((right ? -spin : spin) / size))
      if (size !== 1) part.multiply(wheelTurn.makeScale(size, size, size))
      batch.setGeometryIdAt(id, wheel)
      batch.setMatrixAt(id, part)
      batch.setColorAt(id, wheelTone)
      batch.setVisibleAt(id, true)
    }
  }

  private hideGhosts(batch: ListedBatch) {
    const { capacity, parts } = trafficLayout
    for (let ghost = this.ghosts; ghost < this.ghostsShown; ghost++)
      for (let item = 0; item < parts; item++)
        batch.setVisibleAt((capacity + parkedLayout.capacity + ghost) * parts + item, false)
    this.ghostsShown = this.ghosts
  }

  private parkedLook(car: ParkedCar) {
    car.dress ??= carDress(car.id + 0.37, car.finish, this.world.settings.landscape)
    return car.dress
  }

  private drawParked(batch: ListedBatch, view: TrafficView, anchor: number, shaded: number) {
    const { parts, capacity } = trafficLayout
    const { eye } = view
    let shown = 0
    for (const car of this.parked) {
      const shape = this.shapes[car.model]
      if (!shape) continue
      const distance = Math.hypot(car.x - eye.x, car.y - eye.y, car.s + eye.z)
      car.detail ??= freshDetail()
      stepDetail(car.detail, distance, view.dt)
      tilt.set(car.pitch, car.yaw, car.roll, 'YXZ')
      turn.setFromEuler(tilt)
      place.set(car.x, car.y, anchor - car.s)
      this.spot(place, distance)
      chassis.compose(place, turn, unit)
      body.copy(chassis)
      const dress = this.parkedLook(car)
      this.dressCar(
        batch,
        (capacity + shown) * parts,
        shape,
        car.detail,
        {
          ...calmTone,
          paint: paint.set(car.color),
          dirt: dress.dirt,
          seed: dress.seed,
          metallic: dress.metallic,
          driven: false,
        },
        0,
        0,
        0,
      )
      if (shaded < this.shade.instanceMatrix.count && distance < trafficLayout.mid * 2)
        this.shade.setMatrixAt(
          shaded++,
          layShade(
            lie,
            {
              x: car.x,
              y: car.y,
              s: car.s,
              yaw: car.yaw,
              slopeX:
                Math.tan(car.roll) * Math.cos(car.yaw) - Math.tan(car.pitch) * Math.sin(car.yaw),
              slopeS:
                Math.tan(car.roll) * Math.sin(car.yaw) + Math.tan(car.pitch) * Math.cos(car.yaw),
            },
            shape.halfWidth * 2.1,
            shape.halfLength * 2.1,
            anchor,
          ),
        )
      shown++
    }
    for (let slot = shown; slot < this.parkedShown; slot++)
      for (let item = 0; item < parts; item++)
        batch.setVisibleAt((capacity + slot) * parts + item, false)
    this.parkedShown = shown
    return shaded
  }

  private listen(view: TrafficView) {
    const player = view.player
    const sin = Math.sin(player.yaw)
    const cos = Math.cos(player.yaw)
    const playerX = -sin * player.speed
    const playerS = cos * player.speed
    const heard: { car: TrafficCar; distance: number }[] = []
    for (const car of this.cars) {
      const distance = Math.hypot(car.x - player.x, car.along - player.s)
      if (distance < trafficLayout.heard) heard.push({ car, distance })
    }
    heard.sort((a, b) => a.distance - b.distance)
    this.voices.length = 0
    for (const { car, distance } of heard.slice(0, trafficLayout.voices)) {
      const dx = car.x - player.x
      const ds = car.along - player.s
      const carX = -Math.sin(car.yaw) * car.speed
      const carS = Math.cos(car.yaw) * car.speed
      const closing = -((carX - playerX) * dx + (carS - playerS) * ds) / Math.max(1, distance)
      const ahead = -sin * dx + cos * ds
      const aside = cos * dx + sin * ds
      this.voices.push({
        id: car.slot,
        distance,
        closing,
        pan: clamp(aside / (Math.abs(ahead) + 4), -1, 1),
        speed: car.speed,
        pitch: car.voice,
        load: clamp(car.accel / trafficLayout.accel, -1, 1),
      })
    }
  }

  nearby(): readonly TrafficCar[] {
    return this.ready && this.group.visible ? this.cars : []
  }

  leaderFor(
    body: Pick<TrafficBody, 'x' | 's' | 'yaw' | 'speed'>,
    footprint: Footprint,
  ): Leader | null {
    if (!this.ready || !this.group.visible) return null
    return leaderAmong(this.world, this.cars, body, footprint)
  }

  collide(body: TrafficBody, footprint: Footprint) {
    if (!this.ready || !this.group.visible || body.beneath) return
    for (const car of this.cars) {
      const pushed = strikeCar(body, footprint, car, this.mass, trafficMass)
      if (pushed === null) continue
      car.speed = Math.max(0, car.speed + pushed)
      car.stall = trafficLayout.stall
    }
  }

  dispose() {
    this.group.removeFromParent()
    this.batch?.dispose()
    this.look.material.dispose()
    this.halos.geometry.dispose()
    this.halos.material.dispose()
    this.shade.geometry.dispose()
    this.shade.material.map?.dispose()
    this.shade.material.dispose()
    this.shade.dispose()
  }
}
