import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { finishRanges, mergeFinishes, plainFinish } from './car-finish'
import { dressVehicle } from './coachwork'
import { chassisFor } from './crash'
import { DamageView } from './damage-view'
import { applyGlassFilm, applyGrime, GrimeUniforms, grimeVehicle, takesGrime } from './grime'
import { mirrorsLive } from './mirror-warmup'
import { createVehicleModel, type VehicleModel } from './model'
import { shelterLit } from './shelter'
import { defaults, type Settings } from './world'

const folder = new URL('../assets/models/cars/', import.meta.url)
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

function meshesIn(root: THREE.Object3D) {
  const found: THREE.Mesh[] = []
  root.traverse((part) => {
    if (part instanceof THREE.Mesh) found.push(part)
  })
  return found
}

function drawn(root: THREE.Object3D) {
  const found: THREE.Mesh[] = []
  const shown = root.visible
  root.visible = true
  root.traverseVisible((part) => {
    if (part instanceof THREE.Mesh) found.push(part)
  })
  root.visible = shown
  return found
}

function materialOf(mesh: THREE.Mesh) {
  return mesh.material as THREE.MeshPhysicalMaterial
}

function programKey(mesh: THREE.Mesh) {
  const material = materialOf(mesh)
  const { attributes } = mesh.geometry
  return [
    material.type,
    material.side,
    material.transparent,
    !!material.map,
    !!material.normalMap,
    !!material.emissiveMap,
    material.clearcoat > 0,
    material.iridescence > 0,
    material.vertexColors,
    material.vertexColors && attributes.color?.itemSize === 4,
    !!attributes.normal,
    mesh instanceof THREE.InstancedMesh,
    mirrorsLive(material),
    material.customProgramCacheKey(),
  ].join()
}

async function driven(choice: Partial<Settings>, awaiting = false) {
  const settings: Settings = { ...defaults, ...choice }
  const grime = new GrimeUniforms()
  const model = createVehicleModel(settings, false, awaiting)
  const outfit = () => {
    applyGrime(model.body, grime, true)
    grimeVehicle(model.exterior ?? model.group, grime)
  }
  outfit()
  await new Promise<void>((resolve) => {
    if (!dressVehicle(model, settings, resolve)) resolve()
  })
  outfit()
  for (const mesh of meshesIn(model.group))
    if (materialOf(mesh).userData.glass) applyGlassFilm(materialOf(mesh), grime)
  const { track, wheelbase, engineRear } = chassisFor(settings)
  new DamageView().attach(model, { wheelRadius: 0.34, track, wheelbase, engineRear }, true)
  for (const mesh of meshesIn(model.group)) shelterLit(materialOf(mesh))
  return model
}

function census(model: VehicleModel) {
  const all = meshesIn(model.group)
  return {
    meshes: all.length,
    outside: drawn(model.exterior ?? model.group).length,
    inside: drawn(model.firstPerson).length,
    programs: new Set(all.map(programKey)).size,
    shown: new Set(
      [...drawn(model.exterior ?? model.group), ...drawn(model.firstPerson)].map(programKey),
    ).size,
  }
}

type Census = ReturnType<typeof census>

const counts: [string, Partial<Settings>, Census, Census][] = [
  [
    'touring',
    { vehicle: 'touring' },
    { meshes: 121, outside: 41, inside: 59, programs: 31, shown: 24 },
    { meshes: 62, outside: 28, inside: 34, programs: 19, shown: 19 },
  ],
  [
    'roadster',
    { vehicle: 'roadster' },
    { meshes: 108, outside: 40, inside: 47, programs: 30, shown: 23 },
    { meshes: 53, outside: 23, inside: 30, programs: 18, shown: 18 },
  ],
  [
    'hatchback',
    { vehicle: 'hatchback' },
    { meshes: 110, outside: 33, inside: 57, programs: 28, shown: 22 },
    { meshes: 59, outside: 21, inside: 38, programs: 17, shown: 17 },
  ],
  [
    'pickup',
    { vehicle: 'pickup' },
    { meshes: 110, outside: 38, inside: 52, programs: 28, shown: 22 },
    { meshes: 58, outside: 24, inside: 34, programs: 17, shown: 17 },
  ],
  [
    'supercar classic',
    { vehicle: 'supercar' },
    { meshes: 110, outside: 31, inside: 60, programs: 28, shown: 22 },
    { meshes: 53, outside: 18, inside: 35, programs: 17, shown: 17 },
  ],
  [
    'supercar grand',
    { vehicle: 'supercar', supercarModel: 'grand' },
    { meshes: 112, outside: 32, inside: 61, programs: 24, shown: 20 },
    { meshes: 55, outside: 19, inside: 36, programs: 17, shown: 17 },
  ],
  [
    'supercar longtail',
    { vehicle: 'supercar', supercarModel: 'longtail' },
    { meshes: 135, outside: 29, inside: 87, programs: 24, shown: 20 },
    { meshes: 78, outside: 17, inside: 61, programs: 16, shown: 16 },
  ],
  [
    'supercar track',
    { vehicle: 'supercar', supercarModel: 'track' },
    { meshes: 129, outside: 27, inside: 83, programs: 23, shown: 19 },
    { meshes: 76, outside: 18, inside: 58, programs: 15, shown: 15 },
  ],
]

describe('draws and programs of each car', () => {
  test.each(counts)('%s', async (_name, choice, before, after) => {
    const model = await driven(choice)
    const now = census(model)
    expect(now).toEqual(after)
    expect(now.meshes).toBeLessThan(before.meshes)
    expect(now.outside).toBeLessThan(before.outside)
    expect(now.inside).toBeLessThan(before.inside)
    expect(now.programs).toBeLessThan(before.programs)
    expect(now.shown).toBeLessThanOrEqual(before.shown)
    model.dispose()
  })

  test('trim, steel and seat parts each share one material and one program', async () => {
    const model = await driven({ vehicle: 'pickup' })
    for (const name of ['trim_black', 'steel', 'seat', 'rim_white', 'chrome']) {
      const wearing = drawn(model.exterior ?? model.group).filter(
        (mesh) => finishRanges(mesh, new RegExp(`^${name}$`)).length > 0,
      )
      expect(wearing.length).toBeGreaterThan(0)
      expect(new Set(wearing.map(materialOf)).size).toBe(1)
      expect(new Set(wearing.map(programKey)).size).toBe(1)
    }
    model.dispose()
  })
})

function outline(model: VehicleModel) {
  model.group.updateMatrixWorld(true)
  return meshesIn(model.group)
    .map((mesh) => {
      const position = mesh.geometry.getAttribute('position').array as Float32Array
      return [
        programKey(mesh),
        mesh.visible,
        mesh.castShadow,
        mesh.receiveShadow,
        Bun.hash.crc32(new Uint8Array(position.slice().buffer)),
        mesh.geometry.index?.count ?? 0,
        ...mesh.matrixWorld.elements.map((value) => value.toFixed(5)),
      ].join()
    })
    .sort()
}

describe('a car whose model file is on its way', () => {
  test.each(['touring', 'roadster', 'hatchback', 'pickup', 'supercar', 'bus'] as const)(
    '%s leaves the stand-in shell out and ends exactly the same',
    async (vehicle) => {
      const whole = await driven({ vehicle })
      const spared = await driven({ vehicle }, true)
      expect(outline(spared)).toEqual(outline(whole))
      expect(spared.headlightPositions).toEqual(whole.headlightPositions)
      whole.dispose()
      spared.dispose()
    },
  )

  test.each(['roadster', 'bus'] as const)(
    '%s builds the same stand-in shell when the file never comes',
    (vehicle) => {
      const settings = { ...defaults, vehicle }
      const whole = createVehicleModel(settings)
      const late = createVehicleModel(settings, false, true)
      expect(meshesIn(late.group).length).toBeLessThan(meshesIn(whole.group).length)
      late.buildShell?.()
      expect(late.buildShell).toBeNull()
      expect(outline(late)).toEqual(outline(whole))
      whole.dispose()
      late.dispose()
    },
  )
})

interface Corner {
  place: THREE.Vector3
  normal: THREE.Vector3
  look: number[]
}

function corners(mesh: THREE.Mesh, from = 0, count = Number.POSITIVE_INFINITY): Corner[] {
  const { geometry, matrixWorld } = mesh
  const material = materialOf(mesh)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const color = material.vertexColors ? geometry.getAttribute('color') : null
  const surface = geometry.getAttribute('surface')
  const index = geometry.getIndex()
  const turn = new THREE.Matrix3().getNormalMatrix(matrixWorld)
  const found: Corner[] = []
  const order = matrixWorld.determinant() < 0 ? [0, 2, 1] : [0, 1, 2]
  for (let face = 0; face < (index?.count ?? position.count); face += 3)
    for (const step of order) {
      const at = index ? index.getX(face + step) : face + step
      if (at < from || at >= from + count) continue
      found.push({
        place: new THREE.Vector3().fromBufferAttribute(position, at).applyMatrix4(matrixWorld),
        normal: new THREE.Vector3().fromBufferAttribute(normal, at).applyMatrix3(turn).normalize(),
        look: [
          material.color.r * (color?.getX(at) ?? 1),
          material.color.g * (color?.getY(at) ?? 1),
          material.color.b * (color?.getZ(at) ?? 1),
          ...(surface
            ? [surface.getX(at), surface.getY(at)]
            : [material.roughness, material.metalness]),
        ],
      })
    }
  return found
}

function drift(before: readonly Corner[], after: readonly Corner[]) {
  let worst = 0
  for (const [index, corner] of before.entries()) {
    const other = after[index]
    if (!other) return Number.POSITIVE_INFINITY
    worst = Math.max(worst, corner.place.distanceTo(other.place))
    worst = Math.max(worst, corner.normal.distanceTo(other.normal))
    for (const [part, value] of corner.look.entries())
      worst = Math.max(worst, Math.abs(value - (other.look[part] ?? Number.POSITIVE_INFINITY)))
  }
  return worst
}

const files = [
  ...readdirSync(folder),
  ...readdirSync(new URL('bodies/', folder)).map((name) => `bodies/${name}`),
].filter((name) => name.endsWith('.glb'))

test.each(files)(
  'merging %s keeps every vertex, normal, finish and shadow in place',
  async (name) => {
    const { buffer } = readFileSync(new URL(name, folder))
    const { scene } = await new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(buffer, '')
    scene.position.set(3, 1, -7)
    scene.rotation.set(0.1, 2.2, -0.05)
    scene.updateMatrixWorld(true)
    const wheels: THREE.Object3D[] = []
    const skip = new Set<THREE.Material>()
    const parts = meshesIn(scene)
    scene.traverse((part) => {
      if (/^Wheel_[FR][LR]$/.test(part.name)) wheels.push(part)
    })
    for (const mesh of parts) {
      const material = materialOf(mesh)
      mesh.receiveShadow = owner(mesh, wheels) < 0
      mesh.castShadow = !/^lens|interior/.test(material.name)
      if (/tyre|plate/.test(material.name)) skip.add(material)
    }
    const wants = parts.flatMap((mesh) => {
      const material = materialOf(mesh)
      if (skip.has(material) || !plainFinish(material)) return []
      return [
        {
          name: material.name,
          wheel: owner(mesh, wheels),
          shade: shade(mesh),
          corners: corners(mesh),
        },
      ]
    })
    const others = parts.filter(
      (mesh) => skip.has(materialOf(mesh)) || !plainFinish(materialOf(mesh)),
    )
    mergeFinishes(scene, { frames: wheels, separate: /^lens/, skip })
    scene.updateMatrixWorld(true)
    const left = meshesIn(scene)
    expect(left.length).toBeLessThan(parts.length)
    for (const mesh of others) expect(left).toContain(mesh)
    const got = left.flatMap((mesh) =>
      finishRanges(mesh, /./).flatMap(({ name, from, count }) =>
        others.includes(mesh)
          ? []
          : [
              {
                name,
                wheel: owner(mesh, wheels),
                shade: shade(mesh),
                corners: corners(mesh, from, count),
              },
            ],
      ),
    )
    expect(got.length).toBe(wants.length)
    for (const want of wants) {
      const found = got.findIndex(
        (piece) =>
          piece.name === want.name &&
          piece.wheel === want.wheel &&
          piece.shade === want.shade &&
          piece.corners.length === want.corners.length &&
          drift(want.corners, piece.corners) < 0.00001,
      )
      expect({ name: want.name, found: found >= 0 }).toEqual({ name: want.name, found: true })
      got.splice(found, 1)
    }
  },
)

function shade({ castShadow, receiveShadow }: THREE.Mesh) {
  return `${castShadow} ${receiveShadow}`
}

function owner(part: THREE.Object3D, owners: readonly THREE.Object3D[]) {
  let node: THREE.Object3D | null = part
  while (node && !owners.includes(node)) node = node.parent
  return node ? owners.indexOf(node) : -1
}

function cube(name: string, metalness: number) {
  const material = new THREE.MeshStandardMaterial({ metalness, roughness: 0.3 })
  material.name = name
  return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
}

const loose = { frames: [], separate: /^lens/, skip: new Set<THREE.Material>() }

test('bright cabin parts keep their own metal and stay out of the road dirt', () => {
  const root = new THREE.Group()
  root.add(
    cube('seat', 0),
    cube('interior', 0),
    cube('seat', 0.9),
    cube('interior', 0.5),
    cube('steel', 0.9),
  )
  mergeFinishes(root, loose)
  const wearing = (pattern: RegExp) =>
    meshesIn(root).filter((mesh) => finishRanges(mesh, pattern).length > 0)
  const cabin = wearing(/seat|interior/)
  expect(cabin).toHaveLength(2)
  const bright = cabin.find((mesh) => materialOf(mesh).metalness >= 0.5)
  const surface = bright?.geometry.getAttribute('surface')
  expect(surface?.getY(0)).toBeCloseTo(0.9)
  expect(surface?.getY(24)).toBeCloseTo(0.5)
  for (const mesh of cabin) expect(takesGrime(materialOf(mesh))).toBe(false)
  expect(wearing(/steel/).map((mesh) => takesGrime(materialOf(mesh)))).toEqual([true])
})

test('a car that arrives while the driver view hides its outside is merged all the same', async () => {
  const settings: Settings = { ...defaults, vehicle: 'pickup' }
  const dressed = async (inside: boolean) => {
    const model = createVehicleModel(settings)
    if (inside) model.setExteriorVisible(false)
    await new Promise<void>((resolve) => {
      dressVehicle(model, settings, resolve)
    })
    const count = drawn(model.exterior ?? model.group).length
    model.dispose()
    return count
  }
  expect(await dressed(true)).toBe(await dressed(false))
})

test('a hidden part of the outside is left alone', () => {
  const root = new THREE.Group()
  const spare = cube('steel', 0.9)
  spare.visible = false
  root.add(cube('steel', 0.9), cube('steel', 0.9), spare)
  mergeFinishes(root, loose)
  expect(root.children).toHaveLength(2)
  expect(root.children).toContain(spare)
})

test('the roadster steering wheel turns without its column', async () => {
  const model = await driven({ vehicle: 'roadster' })
  const column = model.group.getObjectByName('SteeringColumn')
  if (!column) throw new Error('The roadster has no steering column')
  const parts = column.children.filter((part): part is THREE.Mesh => part instanceof THREE.Mesh)
  const share = (part: THREE.Mesh, name: RegExp) =>
    finishRanges(part, name).reduce((sum, range) => sum + range.count, 0)
  const wheel = parts.filter((part) => share(part, /^trim_black$/) > 0)
  const fixed = parts.filter((part) => share(part, /^interior$/) > 0)
  expect(wheel).toHaveLength(1)
  expect(fixed).toHaveLength(1)
  expect(wheel[0]).not.toBe(fixed[0])
  expect(parts).toHaveLength(2)
})
