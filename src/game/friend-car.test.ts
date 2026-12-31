import { afterAll, beforeAll, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fitLamps } from './car-lamps'
import { dressVehicle } from './coachwork'
import { Lamps } from './lamps'
import { createVehicleModel } from './model'
import { finishPaint } from './paint'
import { SignalLamps } from './signal-lamps'
import { styleWheels } from './wheel-styling'
import { defaults, type Settings, vehicles } from './world'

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

async function readied(settings: Settings, outside: boolean) {
  const model = createVehicleModel(settings, false, outside, outside)
  await new Promise<void>((resolve) => {
    if (!dressVehicle(model, settings, resolve)) resolve()
  })
  const lamps = new Lamps()
  const signals = new SignalLamps()
  styleWheels(model, settings.vehicle, settings.wheelStyle, settings.rimFinish)
  finishPaint(model.body, settings.color)
  model.setExteriorVisible(true)
  fitLamps(model, settings, lamps, signals)
  model.group.add(lamps.group)
  model.group.updateMatrixWorld(true)
  return model
}

function look(material: THREE.Material) {
  return Object.entries(material)
    .filter(([key, value]) => !/^(uuid|version|_|id$|name$)/.test(key) && typeof value !== 'object')
    .map(([key, value]) => `${key}:${typeof value === 'function' ? 'code' : value}`)
    .concat(
      ['color', 'emissive'].map((key) => {
        const color = Reflect.get(material, key) as THREE.Color | undefined
        return `${key}:${color?.isColor ? color.getHex() : ''}`
      }),
    )
    .join()
}

function drawn(root: THREE.Object3D) {
  const parts: string[] = []
  root.traverseVisible((part) => {
    if (!(part instanceof THREE.Mesh || part instanceof THREE.Points)) return
    const { geometry } = part
    const arrays = [...Object.entries(geometry.attributes), ['index', geometry.index] as const]
      .map(([name, attribute]) => {
        const array = (attribute as THREE.BufferAttribute | null)?.array
        return `${name} ${array ? Bun.hash(new Uint8Array(array.buffer, array.byteOffset, array.byteLength)) : ''}`
      })
      .sort()
    parts.push(
      [
        arrays.join(),
        part.matrixWorld.elements.map((value) => value.toFixed(6)).join(' '),
        part.castShadow,
        part.receiveShadow,
        part.renderOrder,
        [part.material].flat().map(look).join('|'),
      ].join('\n'),
    )
  })
  return parts.sort()
}

const choices: [string, Partial<Settings>][] = [
  ...vehicles.map((vehicle): [string, Partial<Settings>] => [vehicle, { vehicle }]),
  ['other rims', { vehicle: 'touring', wheelStyle: 'mesh' }],
]

test.each(choices)(
  '%s of a friend shows all of its outside and carries no cabin',
  async (_, choice) => {
    const settings: Settings = { ...defaults, ...choice }
    const whole = await readied(settings, false)
    const friend = await readied(settings, true)
    expect(drawn(friend.group)).toEqual(drawn(whole.group))
    expect(friend.headlightPositions).toEqual(whole.headlightPositions)
    expect(friend.tailLightPositions).toEqual(whole.tailLightPositions)
    expect(whole.firstPerson.children.length).toBeGreaterThan(0)
    expect(friend.firstPerson.children).toEqual([])
    whole.dispose()
    friend.dispose()
  },
)

test.each(['touring', 'hatchback', 'pickup', 'supercar', 'roadster'] as const)(
  '%s of a friend whose file never comes still has its body',
  async (vehicle) => {
    const load = GLTFLoader.prototype.load
    GLTFLoader.prototype.load = (_url, _onLoad, _progress, onError) =>
      queueMicrotask(() => onError?.(new Error('lost')))
    try {
      const settings: Settings = { ...defaults, vehicle }
      const whole = await readied(settings, false)
      const friend = await readied(settings, true)
      expect(drawn(friend.group).length).toBeGreaterThan(5)
      expect(drawn(friend.group)).toEqual(drawn(whole.group))
      whole.dispose()
      friend.dispose()
    } finally {
      GLTFLoader.prototype.load = load
    }
  },
)
