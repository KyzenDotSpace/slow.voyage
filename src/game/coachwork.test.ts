import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { dressVehicle } from './coachwork'
import { createVehicleModel } from './model'
import { defaults, type Settings } from './world'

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

async function dressed(choice: Partial<Settings>) {
  const settings: Settings = { ...defaults, ...choice }
  const model = createVehicleModel(settings)
  model.group.position.set(40, 3, -900)
  model.group.rotation.y = 2
  model.group.updateMatrixWorld(true)
  await new Promise<void>((resolve) => {
    if (!dressVehicle(model, settings, resolve)) resolve()
  })
  return model
}

const plated: [string, Partial<Settings>, string[]][] = [
  ['touring', { vehicle: 'touring' }, ['rear']],
  ['roadster', { vehicle: 'roadster' }, ['rear']],
  ['hatchback', { vehicle: 'hatchback' }, ['front', 'rear']],
  ['pickup', { vehicle: 'pickup' }, ['front', 'rear']],
  ['grand supercar', { vehicle: 'supercar', supercarModel: 'grand' }, ['rear']],
]

test.each(plated)('%s shows its whole number on every plate', async (_name, choice, ends) => {
  const model = await dressed(choice)
  const toCar = model.group.matrixWorld.clone().invert()
  const seen = new Map<string, { place: THREE.Vector3; u: number; v: number }[]>()
  model.group.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || part.material.map?.image?.width === undefined) return
    if (part.material.name !== 'plate' && !/^Plate/.test(part.name)) return
    const position = part.geometry.getAttribute('position')
    const uv = part.geometry.getAttribute('uv')
    for (let vertex = 0; vertex < position.count; vertex++) {
      const place = new THREE.Vector3()
        .fromBufferAttribute(position, vertex)
        .applyMatrix4(part.matrixWorld)
        .applyMatrix4(toCar)
      const end = place.z < 0 ? 'front' : 'rear'
      seen.set(end, [...(seen.get(end) ?? []), { place, u: uv.getX(vertex), v: uv.getY(vertex) }])
    }
  })
  expect([...seen.keys()].sort()).toEqual(ends)
  for (const [end, corners] of seen) {
    const right = end === 'front' ? -1 : 1
    const across = corners.map(({ place }) => place.x * right)
    const [left, far] = [Math.min(...across), Math.max(...across)]
    const heights = corners.map(({ place }) => place.y)
    const [low, high] = [Math.min(...heights), Math.max(...heights)]
    for (const { place, u, v } of corners) {
      expect(u).toBeCloseTo((place.x * right - left) / (far - left), 3)
      expect(v).toBeCloseTo((high - place.y) / (high - low), 3)
    }
  }
  model.dispose()
})
