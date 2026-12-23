import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { carBodies } from './car-bodies'
import { dressVehicle, grandTourer } from './coachwork'
import { footprints } from './collision'
import { CarDamage, corners } from './damage'
import { DamageView } from './damage-view'
import { createVehicleModel } from './model'
import { CarPhysics } from './physics'
import { vehicleMetrics } from './vehicles'
import { defaults, type Settings, World } from './world'

const file = Bun.file(new URL('../assets/models/cars/touring.glb', import.meta.url))
const { scene } = await new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(await file.arrayBuffer(), '')
scene.updateMatrixWorld(true)
const metrics = vehicleMetrics.touring

function part(name: string) {
  const found = scene.getObjectByName(name)
  if (!found) throw new Error(`${name} is missing`)
  return new THREE.Box3().setFromObject(found)
}

test('the grand tourer keeps the wheelbase, track and wheel size the handling is built on', () => {
  const front = part('Wheel_FL').getCenter(new THREE.Vector3())
  const rear = part('Wheel_RL').getCenter(new THREE.Vector3())
  const right = part('Wheel_FR').getCenter(new THREE.Vector3())
  expect(front.z - rear.z).toBeCloseTo(metrics.wheelbase, 2)
  expect(Math.abs(front.x - right.x)).toBeCloseTo(metrics.trackWidth, 1)
  expect(front.y).toBeCloseTo(metrics.wheelRadius, 2)
})

test('the painted body stays close to the collision footprint', () => {
  const body = part('Coachwork')
  const { front, rear, halfWidth } = footprints.touring
  expect(body.max.z - front).toBeLessThan(0.2)
  expect(-body.min.z - rear).toBeLessThan(0.28)
  expect(body.max.x - halfWidth).toBeLessThan(0.06)
  expect(body.max.x + body.min.x).toBeCloseTo(0, 2)
})

test('every wheel has a brake caliper that sits inside it and does not spin with it', () => {
  for (const corner of ['FL', 'FR', 'RL', 'RR']) {
    const wheel = part(`Wheel_${corner}`)
    expect(wheel.containsBox(part(`Caliper_${corner}`))).toBe(true)
  }
})

test('the car stays inside its triangle and download budget', () => {
  let triangles = 0
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) triangles += (object.geometry.index?.count ?? 0) / 3
  })
  expect(triangles).toBeGreaterThan(30000)
  expect(triangles).toBeLessThan(65000)
  expect(file.size).toBeLessThan(430000)
})

const spread = (from: number, to: number, step: number) => {
  const values: number[] = []
  for (let value = from; value <= to; value += step) values.push(value)
  return values
}

interface SideHit {
  distance: number
  material: string
}

function sideHits(side: number, alongs: number[], heights: number[]) {
  const hits = alongs.map(() => heights.map((): SideHit[] => []))
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(-side, 0, 0))
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const point = new THREE.Vector3()
  scene.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return
    const { index } = mesh.geometry
    for (let at = 0; at < index.count; at += 3) {
      mesh.getVertexPosition(index.getX(at), a).applyMatrix4(mesh.matrixWorld)
      mesh.getVertexPosition(index.getX(at + 1), b).applyMatrix4(mesh.matrixWorld)
      mesh.getVertexPosition(index.getX(at + 2), c).applyMatrix4(mesh.matrixWorld)
      const [near, far] = [Math.min(a.z, b.z, c.z), Math.max(a.z, b.z, c.z)]
      const [low, high] = [Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y)]
      for (const [row, along] of alongs.entries()) {
        if (along < near || along > far) continue
        for (const [column, height] of heights.entries()) {
          if (height < low || height > high) continue
          ray.origin.set(side * 3, height, along)
          const oneSided = mesh.material.side === THREE.FrontSide
          if (ray.intersectTriangle(a, b, c, oneSided, point))
            hits[row]?.[column]?.push({
              distance: ray.origin.distanceTo(point),
              material: mesh.material.name,
            })
        }
      }
    }
  })
  return hits.map((row) => row.map((cell) => cell.sort((one, two) => one.distance - two.distance)))
}

test('no cabin part pokes through the doors, wings or roof', () => {
  const alongs = spread(-1.2, 1.2, 0.12)
  const heights = spread(0.4, 0.88, 0.03)
  const poking = new Set<string>()
  for (const side of [-1, 1])
    for (const [row, cells] of sideHits(side, alongs, heights).entries())
      for (const [column, [first, ...behind]] of cells.entries()) {
        if (!first || !/^(interior|seat|steel)$/.test(first.material)) continue
        const skin = behind.find((hit) => hit.material === 'body')
        if (skin && skin.distance - first.distance < 0.15)
          poking.add(`${first.material} ${alongs[row]?.toFixed(2)} ${heights[column]?.toFixed(2)}`)
      }
  expect([...poking]).toEqual([])
})

test('the new body leaves every handling number where it was', () => {
  expect(metrics).toEqual({
    acceleration: 6.47,
    reverse: 12,
    reverseSpeed: 12,
    jerk: 48,
    brake: 14,
    brakeReach: 1,
    sideReach: 1,
    driveReach: 1,
    drag: 0.000598,
    rollingResistance: 0.0155,
    wheelbase: 2.75,
    trackWidth: 1.36,
    wheelRadius: 0.342665,
    mass: 1500,
    suspensionTravel: 0.07,
    suspensionDamping: 0.8,
    centerOfMassHeight: 0.42,
    maxSpeed: 60.6,
    maxSteering: 0.68,
    steeringSpeed: 1.57,
    steeringAcceleration: 12,
    steeringInterval: 1,
    roadGrip: 1,
    looseGrip: 1,
    drivetrain: 'rear',
    brakeBias: 0.66,
  })
  expect(footprints.touring).toEqual({ front: 2.12, rear: 2.01, halfWidth: 0.85 })
})

const realLoad = GLTFLoader.prototype.load
const hadDocument = 'document' in globalThis

beforeAll(() => {
  GLTFLoader.prototype.load = function (url, onLoad, _progress, onError) {
    const bytes = readFileSync(url)
    this.parse(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      '',
      onLoad,
      onError,
    )
  }
  if (!hadDocument)
    Reflect.set(globalThis, 'document', { createElement: () => ({ getContext: () => null }) })
})

afterAll(() => {
  GLTFLoader.prototype.load = realLoad
  if (!hadDocument) Reflect.deleteProperty(globalThis, 'document')
})

async function wreckable() {
  const settings: Settings = { ...defaults, vehicle: 'touring' }
  const model = createVehicleModel(settings)
  await new Promise<void>((resolve) => {
    dressVehicle(model, settings, resolve)
  })
  const view = new DamageView()
  view.attach(
    model,
    {
      wheelRadius: metrics.wheelRadius,
      track: metrics.trackWidth,
      wheelbase: metrics.wheelbase,
      engineRear: false,
    },
    true,
  )
  const damage = new CarDamage()
  damage.configure({
    footprint: footprints.touring,
    wheelbase: metrics.wheelbase,
    track: metrics.trackWidth,
    engineRear: false,
    wheels: 4,
  })
  const physics = new CarPhysics(new World(settings))
  const show = () => view.update(damage, physics, 1, 1 / 60, null)
  const paint = () => {
    const spots: number[] = []
    model.exterior?.traverse((part) => {
      if (part instanceof THREE.Mesh && part.material === model.body) {
        const position = part.geometry.getAttribute('position')
        for (let at = 0; at < position.count; at++)
          spots.push(position.getX(at), position.getY(at), position.getZ(at))
      }
    })
    return spots
  }
  show()
  return { model, damage, show, paint }
}

test('a hard hit on the nose dents the new bodywork and a repair straightens it', async () => {
  const { model, damage, show, paint } = await wreckable()
  const fresh = paint()
  expect(fresh.length).toBeGreaterThan(3000)
  damage.strike({ x: 0.4, s: 2.1, normalX: 0, normalS: -1, speed: 22, material: 'masonry' })
  show()
  const bent = paint()
  const moved = bent.filter((value, index) => Math.abs(value - (fresh[index] ?? 0)) > 0.02)
  expect(moved.length).toBeGreaterThan(50)
  damage.repair()
  show()
  const mended = paint()
  expect(mended.every((value, index) => Math.abs(value - (fresh[index] ?? 0)) < 0.001)).toBe(true)
  model.dispose()
})

test('each burst tyre squashes and then leaves the rim while the caliper stays with the hub', async () => {
  const { model, damage, show } = await wreckable()
  const rubber: THREE.Mesh[] = []
  for (const spin of model.wheels)
    spin.traverse((part) => {
      if (part instanceof THREE.Mesh && part.visible && part.material.name === 'tyre')
        rubber.push(part)
    })
  expect(rubber).toHaveLength(4)
  for (const corner of corners) {
    damage.repair()
    show()
    expect(rubber.every((part) => part.visible)).toBe(true)
    Object.assign(damage.tyres[corner], { pressure: 0, burst: true })
    show()
    expect(model.wheels.filter((spin) => (spin.parent?.scale.y ?? 1) < 0.99)).toHaveLength(1)
    Object.assign(damage.tyres[corner], { shred: 1 })
    show()
    expect(rubber.filter((part) => !part.visible)).toHaveLength(1)
  }
  for (const spin of model.wheels)
    expect(spin.parent?.children.some((part) => part.name.startsWith('Caliper_'))).toBe(true)
  model.dispose()
})

test('only the grand tourer itself drops the shadows of its inset parts', async () => {
  const unlit = async (vehicle: Settings['vehicle']) => {
    const settings: Settings = { ...defaults, vehicle }
    const model = createVehicleModel(settings)
    await new Promise<void>((resolve) => {
      dressVehicle(model, settings, resolve)
    })
    const names = new Set<string>()
    model.exterior?.traverse((part) => {
      if (part instanceof THREE.Mesh && !part.castShadow) names.add(part.material.name)
    })
    model.dispose()
    return names
  }
  expect(await unlit('touring')).toContain('mirror')
  expect(await unlit('pickup')).not.toContain('mirror')
})

test('a real car on the touring chassis does not count as the grand tourer', () => {
  const settings: Settings = { ...defaults, vehicle: 'touring' }
  expect(grandTourer(settings)).toBe(true)
  expect(grandTourer({ ...settings, vehicle: 'roadster' })).toBe(false)
  const others = carBodies.filter((body) => body.chassis === 'touring')
  expect(others.length).toBeGreaterThan(0)
  for (const body of others)
    expect(grandTourer({ ...settings, engine: body.engine, engineCar: body.name })).toBe(false)
})
