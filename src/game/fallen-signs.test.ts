import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { footprints, plateOf, type Trunk } from './collision'
import { neutralInput } from './controls'
import { layFallenSigns } from './fallen-signs'
import { roadsideClutter } from './fences'
import { groundLayout } from './ground-grid'
import { type Landscape, landscapeProfiles } from './landscapes'
import { CarPhysics } from './physics'
import { signBoards } from './road-signs'
import { chevrons, delineators } from './roadside'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, type Vehicle, World } from './world'

class OpenWorld extends World {
  constructor(settings: Settings) {
    super(settings)
  }
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail(_s: number, _side: number) {
    return false
  }
}

const landscapes = Object.keys(landscapeProfiles) as Landscape[]
const line = 14

function post(x: number, low = 1): Trunk {
  return {
    x,
    s: line,
    radius: 0.09,
    top: 1.8,
    material: 'metal',
    sign: plateOf(0, 1, 0, low),
  }
}

function charge(vehicle: Vehicle, kmh: number, sign: Trunk, throttle = 0, seconds = 3) {
  const settings = { ...defaults, vehicle }
  const world = new OpenWorld(settings)
  const car = new CarPhysics(world)
  car.reset(line - footprints[vehicle].front - 1)
  car.speed = kmh / 3.6
  car.suspension.reset(car)
  car.trunks = () => [sign]
  let before = car.speed
  let after: number | null = null
  for (let step = 0; step < seconds * 120; step++) {
    const speed = car.speed
    car.update(1 / 120, { ...neutralInput, throttle }, settings)
    if (after === null && world.fences.signs.size) {
      before = speed
      after = car.speed
    }
  }
  return { car, before, after, signs: world.fences.signs }
}

test.each(Object.keys(vehicleMetrics) as Vehicle[])('a %s knocks a sign over', (vehicle) => {
  const { car, before, after, signs } = charge(vehicle, 50, post(0))
  expect(signs.size).toBe(1)
  expect(after ?? 0).toBeGreaterThan(before * (vehicle === 'motorcycle' ? 0.8 : 0.95))
  expect(after ?? 0).toBeLessThan(before)
  expect(car.s).toBeGreaterThan(line + 5)
  expect(car.hitMaterial).toBe('metal')
  expect(car.hitBroke).toBe(true)
  expect(car.hits).toBe(1)
})

test('a sign holds a creeping car until the car drives on', () => {
  const resting = charge('touring', 5, post(0))
  expect(resting.signs.size).toBe(0)
  expect(resting.car.s + footprints.touring.front).toBeLessThan(line + 0.1)
  const pushed = charge('touring', 5, post(0), 1, 8)
  expect(pushed.signs.size).toBe(1)
  expect(pushed.car.s).toBeGreaterThan(line + 2)
})

test('the edge of a board counts only when it hangs lower than the roof', () => {
  const beside = footprints.touring.halfWidth + 0.3
  expect(charge('touring', 50, post(beside, 1)).signs.size).toBe(1)
  expect(charge('touring', 50, post(beside, 1.75)).signs.size).toBe(0)
  expect(charge('bus', 50, post(footprints.bus.halfWidth + 0.3, 1.75)).signs.size).toBe(1)
  expect(charge('touring', 50, post(footprints.touring.halfWidth + 0.7, 1)).signs.size).toBe(0)
})

test('a new course stands the signs up again', () => {
  const { signs } = charge('touring', 50, post(0))
  expect(signs.size).toBe(1)
  const world = new World({ ...defaults })
  world.fences.fellSign(post(0), 0, 10)
  expect(world.fences.signDown(post(0))).toBe(true)
  world.settings.seed++
  expect(world.fences.signDown(post(0))).toBe(false)
})

function signsAlong(landscape: Landscape) {
  const world = new World({ ...defaults, landscape })
  return Array.from({ length: 60 }, (_, tile) => {
    const start = tile * groundLayout.tileLength
    const marks = chevrons(world, start, groundLayout.tileLength)
    const boards = signBoards(world, start, groundLayout.tileLength)
    const clutter = roadsideClutter(world, start, groundLayout.tileLength)
    const posts = delineators(world, start, groundLayout.tileLength)
    return { world, tile, start, marks, boards, clutter, posts }
  })
}

test.each(landscapes)('every sign post in %s gives way', (landscape) => {
  let seen = 0
  for (const { marks, boards, clutter } of signsAlong(landscape))
    for (const foot of [...marks.feet, ...boards.feet, ...clutter.feet]) {
      if (foot.material !== 'metal') continue
      seen++
      expect(foot.sign).toBeDefined()
      expect(foot.sign?.low ?? 0).toBeGreaterThan(0.2)
    }
  expect(seen).toBeGreaterThan(0)
})

test('a felled sign lies on the ground and leaves everything beside it alone', () => {
  let felled = 0
  for (const { world, tile, start, marks, boards, posts } of signsAlong('alpine')) {
    const feet = [...marks.feet, ...boards.feet]
    if (!feet.length) continue
    const material = new THREE.MeshBasicMaterial()
    const other = new THREE.MeshBasicMaterial()
    const own = mergeGeometries([...marks.posts, ...boards.posts])
    const faces = mergeGeometries([...boards.faces, ...boards.backs, ...marks.panels].map(plain))
    const group = new THREE.Group()
    for (const geometry of [own, faces]) group.add(new THREE.Mesh(geometry, material))
    const markers = posts.posts.length ? mergeGeometries(posts.posts) : null
    if (markers) group.add(new THREE.Mesh(markers, material))
    const untouched = markers?.getAttribute('position').array.slice()
    for (const foot of feet) world.fences.fellSign(foot, Math.sin(0.3), Math.cos(0.3))
    const field = {
      tiles: new Map([[tile, group]]) as never,
      furnitureMaterial: material as never,
      chevronMaterial: other as never,
      signMaterial: other as never,
      signBackMaterial: other as never,
    }
    layFallenSigns(field, world.fences.signs.values())
    const once = own.getAttribute('position').array.slice()
    layFallenSigns(field, world.fences.signs.values())
    expect(own.getAttribute('position').array).toEqual(once)
    if (markers && untouched) expect(markers.getAttribute('position').array).toEqual(untouched)
    for (const foot of feet) {
      if (feet.some((near) => near !== foot && Math.hypot(near.x - foot.x, near.s - foot.s) < 5))
        continue
      const ground = foot.sign?.ground ?? 0
      for (const geometry of [own, faces]) {
        const position = geometry.getAttribute('position')
        for (let vertex = 0; vertex < position.count; vertex++) {
          const away = Math.hypot(
            position.getX(vertex) - foot.x,
            start - position.getZ(vertex) - foot.s,
          )
          if (away < 2) expect(position.getY(vertex) - ground).toBeLessThan(1)
        }
      }
      felled++
    }
  }
  expect(felled).toBeGreaterThan(5)
})

function plain(geometry: THREE.BufferGeometry) {
  const copy = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  for (const name of Object.keys(copy.attributes))
    if (name !== 'position' && name !== 'normal') copy.deleteAttribute(name)
  return copy
}
