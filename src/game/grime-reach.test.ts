import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { finishRanges } from './car-finish'
import { coachworks, dressVehicle, supercarCoachworks } from './coachwork'
import { GrimeUniforms, grimeVehicle, takesGrime } from './grime'
import { createVehicleModel, type VehicleModel } from './model'
import { supercarModels } from './supercars'
import { defaults, type Settings, type Vehicle, vehicles } from './world'

function looks(root: THREE.Object3D) {
  const found = new Set<THREE.Material>()
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || !part.visible) return
    for (const look of Array.isArray(part.material) ? part.material : [part.material])
      found.add(look)
  })
  return [...found]
}

function grimed(material: THREE.Material) {
  return material.customProgramCacheKey().includes('grime-seated')
}

function expectSoiled(model: VehicleModel) {
  const all = looks(model.exterior ?? model.group)
  const soiled = all.filter(grimed)
  for (const look of all)
    expect({ name: look.name, grimed: grimed(look) }).toEqual({
      name: look.name,
      grimed: takesGrime(look),
    })
  return { all, soiled }
}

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
      createElement: () => ({ getContext: () => null }),
    })
})

afterAll(() => {
  GLTFLoader.prototype.load = realLoad
  if (!hadDocument) Reflect.deleteProperty(globalThis, 'document')
})

describe('dirt reaches the whole car', () => {
  test.each([...vehicles])('every outside surface of the %s takes dirt', (vehicle) => {
    const model = createVehicleModel({ ...defaults, vehicle })
    grimeVehicle(model.exterior ?? model.group, new GrimeUniforms())
    const { all, soiled } = expectSoiled(model)
    expect(soiled).toContain(model.body)
    expect(soiled.length).toBeGreaterThan(2)
    expect(all.some((look) => look.userData.glass === true && grimed(look))).toBe(false)
    model.dispose()
  })

  const shells: [string, Partial<Settings>][] = [
    ...Object.keys(coachworks)
      .filter((vehicle) => vehicle !== 'supercar')
      .map((vehicle): [string, Partial<Settings>] => [vehicle, { vehicle: vehicle as Vehicle }]),
    ...supercarModels.map((supercarModel): [string, Partial<Settings>] => [
      `supercar ${supercarModel}`,
      { vehicle: 'supercar', supercarModel },
    ]),
  ]

  test.each(shells)(
    'the loaded %s body, its trim, bumpers, wheels and tyres all take dirt but the glass and cabin stay clear',
    async (_name, choice) => {
      const settings = { ...defaults, ...choice }
      expect(supercarCoachworks[settings.supercarModel]).toBeTruthy()
      const model = createVehicleModel(settings)
      const grime = new GrimeUniforms()
      grimeVehicle(model.exterior ?? model.group, grime)
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('coachwork never loaded')), 20000)
        expect(
          dressVehicle(model, settings, () => {
            clearTimeout(timer)
            resolve()
          }),
        ).toBe(true)
      })
      grimeVehicle(model.exterior ?? model.group, grime)
      const { all, soiled } = expectSoiled(model)
      const names = new Set<string>()
      model.exterior?.traverse((part) => {
        if (part instanceof THREE.Mesh && soiled.includes(part.material))
          for (const { name } of finishRanges(part, /./)) names.add(name)
      })
      expect(soiled).toContain(model.body)
      for (const name of ['tyre', 'underbody'])
        expect({ name, soiled: names.has(name) }).toEqual({ name, soiled: true })
      expect(soiled.length).toBeGreaterThan(all.length / 2)
      for (const look of all)
        if (look.userData.glass === true || /interior|seat/.test(look.name))
          expect(grimed(look)).toBe(false)
      const wheels = new Set<THREE.Material>()
      for (const spin of model.wheels) for (const look of looks(spin)) wheels.add(look)
      expect([...wheels].filter(grimed).length).toBeGreaterThan(0)
      model.dispose()
    },
    30000,
  )
})
