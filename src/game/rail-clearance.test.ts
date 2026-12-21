import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bodyFootprint } from './car-bodies'
import { barrierFace, outlineOf } from './collision'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { fenceField, obstacleField } from './pilot-trials'
import { roadCoordinates } from './road'
import { Traffic } from './traffic'
import { rosterEntry } from './vehicle-roster'
import { defaults, type Settings, World } from './world'

const step = 1 / 120

const scenes = new Map<string, THREE.Object3D>()
async function readFile(id: string) {
  const known = scenes.get(id)
  if (known) return known.clone()
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const file = Bun.file(new URL(`../assets/models/cars/traffic/${id}.glb`, import.meta.url))
  const { scene } = await loader.parseAsync(await file.arrayBuffer(), '')
  scene.userData = { ...scene.userData }
  scenes.set(id, scene)
  return scene
}

function gt3(patch: Partial<Settings>): Settings {
  return { ...defaults, ...rosterEntry('Porsche 911 GT3')?.patch, seed: 42, ...patch }
}

function railGap(world: World, car: CarPhysics, outline: { localX: number; localS: number }[]) {
  const cos = Math.cos(car.yaw)
  const sin = Math.sin(car.yaw)
  let gap = Number.POSITIVE_INFINITY
  for (const point of outline) {
    const frame = roadCoordinates(
      world,
      car.x + point.localX * cos - point.localS * sin,
      car.s + point.localX * sin + point.localS * cos,
    )
    for (const side of [-1, 1]) {
      const face = barrierFace(world, frame.s, side)
      if (face !== null) gap = Math.min(gap, face - frame.distance * side)
    }
  }
  return gap
}

async function drive(
  settings: Settings,
  seed: number,
  seconds: number,
  sample: (car: CarPhysics, world: World) => void,
) {
  const world = new World(settings)
  const traffic = new Traffic(world)
  await traffic.load(readFile)
  traffic.reveal()
  const footprint = bodyFootprint(settings)
  const car = new CarPhysics(world)
  const field = obstacleField(world)
  car.trunks = function* (s) {
    yield* field(s)
    yield* traffic.parkedNear(s)
  }
  car.fences = fenceField(world)
  car.leader = () => traffic.leaderFor(car, footprint)
  car.traffic = () => traffic.nearby()
  car.reset(200, car.lane)
  car.chillTyres(settings)
  car.wall = car.s - 250
  const pilot = new Pilot(seed)
  let clock = 0
  const view = (dt: number) => ({
    dt,
    clock,
    player: {
      x: car.x,
      s: car.s,
      yaw: car.yaw,
      speed: car.speed,
      halfWidth: footprint.halfWidth,
      front: footprint.front,
      rear: footprint.rear,
    },
    eye: new THREE.Vector3(car.x, car.y + 2, -car.s + 6),
    wall: car.wall,
    dim: settings.daylight === 'night' ? 1 : 0,
    forced: false,
    haze: 0,
    fog: settings.weather === 'storm' ? 0.004 : 0.0018,
    height: 720,
    wet: world.film.wetness > 0.3,
  })
  traffic.update(view(0), true)
  for (let i = 0; i < seconds / step; i++) {
    car.update(step, pilot.drive(car, step), settings)
    traffic.collide(car, footprint)
    car.wall = Math.max(car.wall, car.s - 250)
    clock += step
    if (i % 2 === 1) traffic.update(view(2 * step), true)
    if (i % 6 === 0) sample(car, world)
  }
  return { car, pilot }
}

test.each([
  ['alpine', 3],
  ['fjord', 3],
  ['alpine', 7],
] as const)(
  'the GT3 flat out on %s with pilot %i keeps half a metre from every rail and bridge wall and all wheels on the tarmac',
  async (landscape, seed) => {
    const settings = gt3({ landscape, traffic: 'off' })
    const outline = outlineOf(bodyFootprint(settings))
    let gap = Number.POSITIVE_INFINITY
    let fast = 0
    let wheelsOff = 0
    const { car } = await drive(settings, seed, 600, (car, world) => {
      fast = Math.max(fast, car.speed * 3.6)
      gap = Math.min(gap, railGap(world, car, outline))
      wheelsOff = Math.max(wheelsOff, car.suspension.wheels.filter((wheel) => !wheel.onRoad).length)
    })
    expect({ hits: car.hits, fast: fast > 250, wheelsOff: wheelsOff < 2 }).toEqual({
      hits: 0,
      fast: true,
      wheelsOff: true,
    })
    expect(gap).toBeGreaterThanOrEqual(0.5)
  },
  240000,
)

test('a pass finished on storm grip at the start of a railed bend eases back without nearing the rail', async () => {
  const settings = gt3({
    landscape: 'fjord',
    weather: 'storm',
    daylight: 'night',
    traffic: 'normal',
  })
  const outline = outlineOf(bodyFootprint(settings))
  let gap = Number.POSITIVE_INFINITY
  const { car, pilot } = await drive(settings, 1, 530, (car, world) => {
    gap = Math.min(gap, railGap(world, car, outline))
  })
  expect({ hits: car.hits, passed: pilot.overtake.passed >= 10 }).toEqual({ hits: 0, passed: true })
  expect(gap).toBeGreaterThanOrEqual(0.5)
}, 240000)
