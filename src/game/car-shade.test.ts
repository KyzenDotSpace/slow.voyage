import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { carBodies } from './car-bodies'
import { fitLamps } from './car-lamps'
import { joinShade } from './car-shade'
import { dressVehicle } from './coachwork'
import { Lamps } from './lamps'
import { createVehicleModel, type VehicleModel } from './model'
import { MotorcycleModel } from './motorcycle'
import type { BikeId } from './motorcycles'
import { shadowLayer } from './shadow-layer'
import { SignalLamps } from './signal-lamps'
import { modelLoader } from './steady-load'
import { Suspension } from './suspension'
import { styleWheels } from './wheel-styling'
import { defaults, type Settings, vehicles, World } from './world'

const realLoad = GLTFLoader.prototype.load
const hadDocument = 'document' in globalThis
const mostShades = 10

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
    Reflect.set(globalThis, 'document', {
      createElement: () => ({
        getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }),
      }),
    })
})

afterAll(() => {
  GLTFLoader.prototype.load = realLoad
  if (!hadDocument) Reflect.deleteProperty(globalThis, 'document')
})

async function bike(settings: Settings) {
  const model = new MotorcycleModel(settings, false, true)
  await model.loaded
  const bytes = readFileSync(
    new URL(`../assets/models/bikes/${settings.bike}.glb`, import.meta.url),
  )
  const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const { scene } = await modelLoader().parseAsync(file, '')
  const dress = Reflect.get(model, 'dress') as (shell: THREE.Group, id: BikeId) => void
  dress.call(model, scene, settings.bike)
  return model
}

async function friendCar(settings: Settings) {
  const riding = settings.vehicle === 'motorcycle'
  const model = riding ? await bike(settings) : createVehicleModel(settings, false, true, true)
  await new Promise<void>((resolve) => {
    if (riding || !dressVehicle(model, settings, resolve)) resolve()
  })
  const lamps = new Lamps()
  styleWheels(model, settings.vehicle, settings.wheelStyle, settings.rimFinish)
  model.setExteriorVisible(true)
  fitLamps(model, settings, lamps, new SignalLamps())
  model.group.add(lamps.group)
  return model
}

function shownOn(model: VehicleModel, layer: number) {
  const layers = new THREE.Layers()
  layers.set(layer)
  const found: THREE.Mesh[] = []
  model.group.traverseVisible((part) => {
    if (part instanceof THREE.Mesh && part.layers.test(layers)) found.push(part)
  })
  return found
}

function shadowParts(model: VehicleModel) {
  return [...shownOn(model, 0), ...shownOn(model, shadowLayer)].filter((part) => part.castShadow)
}

function draws(parts: readonly THREE.Mesh[]) {
  return parts.reduce(
    (sum, { material, geometry }) => sum + (Array.isArray(material) ? geometry.groups.length : 1),
    0,
  )
}

function outline(parts: readonly THREE.Mesh[]) {
  const sides = new Map<THREE.Side, number[]>()
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const face = new THREE.Vector3()
  for (const { material, geometry, matrixWorld } of parts) {
    const position = geometry.getAttribute('position')
    const { index } = geometry
    const flip = matrixWorld.determinant() < 0 ? -1 : 1
    const { side } = [material].flat()[0] as THREE.Material
    const sum = sides.get(side) ?? new Array<number>(14).fill(0)
    sides.set(side, sum)
    const count = index?.count ?? position.count
    for (let at = 0; at < count; at += 3) {
      for (const [step, point] of [a, b, c].entries())
        point
          .fromBufferAttribute(position, index?.getX(at + step) ?? at + step)
          .applyMatrix4(matrixWorld)
      face.copy(b).sub(a).cross(c.clone().sub(a)).multiplyScalar(flip)
      const area = face.length()
      const middle = a.add(b).add(c).divideScalar(3)
      const marks = [1, area, ...face.toArray(), ...middle.toArray()]
      for (const value of middle.toArray()) marks.push(area * value, area * value * value)
      for (const [slot, value] of marks.entries()) sum[slot] = (sum[slot] ?? 0) + value
    }
  }
  return sides
}

const body = (name: string): [string, Partial<Settings>] => {
  const found = carBodies.find((car) => car.name === name)
  if (!found) throw new Error(`No car ${name}`)
  const { chassis: vehicle, engine } = found
  return [name, { vehicle, engine, engineCar: name, engineView: 'car' }]
}

const choices: [string, Partial<Settings>][] = [
  ...vehicles.map((vehicle): [string, Partial<Settings>] => [vehicle, { vehicle }]),
  ['other rims', { vehicle: 'touring', wheelStyle: 'mesh' }],
  ...(['ninjazx10r', 'r1300gs', 'fatboy114'] as const).map((bike): [string, Partial<Settings>] => [
    bike,
    { vehicle: 'motorcycle', bike },
  ]),
  body('Porsche 911 GT3'),
  body('Ferrari 458 Italia'),
]

test.each(choices)('%s throws the same shadow in at most 10 draws', async (name, choice) => {
  const settings: Settings = { ...defaults, ...choice }
  const model = await friendCar(settings)
  const { wheels } = new Suspension(new World(settings), settings.vehicle, null)
  const pose = (turn: number) => {
    for (const [index, wheel] of wheels.entries())
      Object.assign(wheel, {
        rotation: turn * (index + 1),
        steering: wheel.front ? turn / 4 : 0,
        offset: turn / 50,
      })
    model.update(wheels, turn > 1, false, turn * 9, 3000, 1, 0.1)
    model.group.position.set(turn, turn / 9, -turn)
    model.group.rotation.set(turn / 30, turn, turn / 20)
    model.group.updateMatrixWorld(true)
  }
  const parts = shadowParts(model)
  const pictured = shownOn(model, 0)
  const shade = joinShade(model)
  for (const job of shade.jobs) job()
  expect(shadowParts(model)).toEqual(parts)
  shade.wear()
  const joined = shadowParts(model)
  console.log(`${name}: ${draws(parts)} shadow draws, now ${draws(joined)}`)
  if (settings.vehicle === 'motorcycle') expect(draws(parts)).toBeGreaterThan(8)
  expect(draws(joined)).toBeLessThanOrEqual(mostShades)
  expect(draws(joined)).toBeLessThan(draws(parts))
  expect(shownOn(model, 0)).toEqual(pictured)
  for (const turn of [0, 0.7, 1.9]) {
    pose(turn)
    const now = outline(joined)
    for (const [side, sums] of outline(parts)) {
      const found = now.get(side) ?? []
      expect(found[0]).toBe(sums[0] as number)
      for (const [slot, value] of sums.entries())
        expect(Math.abs((found[slot] ?? 0) - value)).toBeLessThan(
          1e-4 * Math.max(1, Math.abs(value)),
        )
    }
  }
  model.dispose()
})
