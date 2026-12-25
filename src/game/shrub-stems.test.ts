import { afterAll, beforeAll, expect, test } from 'bun:test'
import { resolve } from 'node:path'
import * as THREE from 'three'
import { soilLine } from './boulders'
import { Foliage, followSlope, hillsideLean, plantPose } from './foliage'
import { groundLayout } from './ground-grid'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { isShrub, roadsidePlanting } from './roadside-planting'
import type { RoadsideKind } from './scenes/scene'
import { dryScrub } from './scrub'
import {
  flareStems,
  leavesOnly,
  type ShrubStem,
  shrubStems,
  stemChunk,
  stemFlare,
  stemLook,
} from './shrub-stems'
import { vergeThicket } from './thicket'
import { hedgerowPlants, scatteredPlants, woodlandUnderstory } from './woodland'
import { defaults, random, World } from './world'

const within = 0.05
const recess = 0.1
const kinds = [2, 3] as const
const stubbed = ['document', 'Image'] as const
const saved = new Map(
  stubbed.filter((key) => key in globalThis).map((key) => [key, Reflect.get(globalThis, key)]),
)
const context = new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4) }) })
let foliage: Foliage

beforeAll(() => {
  Object.assign(globalThis, {
    Image: class {
      addEventListener() {}
      removeEventListener() {}
    },
    document: {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
      createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }),
    },
  })
  foliage = new Foliage('summer')
})

afterAll(() => {
  foliage.dispose()
  for (const key of stubbed)
    if (saved.has(key)) Reflect.set(globalThis, key, saved.get(key))
    else Reflect.deleteProperty(globalThis, key)
})

function shrubGeometry(variant: number) {
  const geometry = foliage.treeGeometries[variant]
  if (!geometry?.index) throw new Error(`Shrub ${variant} has no geometry`)
  return { geometry, index: geometry.index, leaves: geometry.userData.leaves as number }
}

function leafCards(variant: number) {
  const { geometry } = shrubGeometry(variant)
  const position = geometry.getAttribute('position')
  const wood = geometry.getAttribute('standWood')
  const cards: { corners: THREE.Vector3[]; box: THREE.Box3 }[] = []
  for (let vertex = 0; vertex < position.count && wood.getX(vertex) === 0; vertex += 4) {
    const corners = [0, 1, 2, 3].map((corner) =>
      new THREE.Vector3().fromBufferAttribute(position, vertex + corner),
    )
    cards.push({ corners, box: new THREE.Box3().setFromPoints(corners) })
  }
  return cards
}

test('every leafy shrub carries its stems in its own geometry, after the leaves', () => {
  for (const variant of kinds) {
    const { geometry, index, leaves } = shrubGeometry(variant)
    const wood = geometry.getAttribute('standWood')
    expect(leaves).toBe(48)
    expect(index.count - leaves).toBe(stemLook.count * 6)
    for (let at = 0; at < index.count; at++)
      expect(wood.getX(index.getX(at))).toBe(at < leaves ? 0 : 1)
    const trimmed = leavesOnly(new THREE.BufferGeometry(), geometry)
    expect(trimmed.drawRange.count).toBe(leaves)
  }
  const plain = new THREE.BufferGeometry()
  expect(leavesOnly(plain).drawRange.count).toBe(Number.POSITIVE_INFINITY)
})

test('stems stand at the middle of the shrub and run up into the leaf mass, clear of its outside', () => {
  for (const variant of kinds) {
    const cards = leafCards(variant)
    expect(cards).toHaveLength(8)
    const mass = new THREE.Box3()
    for (const { box } of cards) mass.union(box)
    const lowest = cards.map(({ box }) => box.min.y).sort((a, b) => a - b)
    const stems = shrubStems(variant)
    expect(shrubStems(variant)).toEqual(stems)
    for (const { foot, head, girth } of stems) {
      expect(Math.hypot(foot.x, foot.z)).toBeLessThanOrEqual(stemLook.foot[1] + 1e-9)
      expect(foot.y).toBe(-stemLook.sunk)
      expect(girth).toBeLessThan(0.05)
      expect(mass.containsPoint(head)).toBe(true)
      expect(Math.hypot(head.x, head.z)).toBeLessThan(0.3)
      const around = cards.filter(({ box }) => head.y > box.min.y && head.y < box.max.y)
      expect(around.length).toBeGreaterThanOrEqual(6)
      const covering = cards.filter(({ box }) => box.distanceToPoint(head) < 0.02)
      expect(covering.length).toBeGreaterThanOrEqual(2)
    }
    expect(lowest[0] ?? 1).toBeLessThan(0.16)
    expect(lowest[0] ?? 0).toBeGreaterThan(0)
  }
})

test('the hanging painted trunk is cut from every raised leaf card', () => {
  for (const variant of kinds) {
    const { geometry } = shrubGeometry(variant)
    const uv = geometry.getAttribute('uv')
    for (let vertex = 0; vertex < 32; vertex++)
      expect(uv.getY(vertex) * 3 - 1).toBeGreaterThan(0.12)
  }
})

test('leafless winter shrubs stand on the painted trunk at the very bottom of their cards', () => {
  expect(foliage.winterShrubGeometries).toHaveLength(2)
  for (const geometry of foliage.winterShrubGeometries) {
    const position = geometry.getAttribute('position')
    let lowest = 1
    for (let vertex = 0; vertex < position.count; vertex++)
      lowest = Math.min(lowest, position.getY(vertex))
    expect(lowest).toBe(0)
  }
})

const reach = 1200
const from = 1200

function placedShrubs(world: World) {
  const { roadside } = landscapeProfiles[world.settings.landscape]
  const tile = groundLayout.tileLength
  const left = world.road(from).x - 200
  const roadsideShrubs = [from / tile, from / tile + 1, from / tile + 2].flatMap((id) => [
    ...roadsidePlanting(
      world,
      id,
      random(Math.imul(id, 967) + world.settings.seed * 137),
      false,
    ).plants.filter((plant) => isShrub(plant.variant)),
    ...vergeThicket(world, id * tile, tile, roadside.thicket ?? 0),
    ...dryScrub(world, id * tile, tile, roadside.scrub ?? 0),
  ])
  return [
    ...roadsideShrubs,
    ...scatteredPlants(world, left, from, 400, reach).shrubs,
    ...hedgerowPlants(world, left, from, 400, 400).shrubs,
    ...woodlandUnderstory(world, left, from, 400, 200),
  ]
}

test.each(landscapeIds)(
  'in %s every stem meets the soil within 5 cm and rises out of it',
  (landscape) => {
    const world = new World({ ...defaults, landscape })
    const stems = new Map<number, ShrubStem[]>(kinds.map((kind) => [kind, shrubStems(kind)]))
    const pose = new THREE.Object3D()
    const foot = new THREE.Vector3()
    const head = new THREE.Vector3()
    const seen = new Set<number>()
    const shrubs = placedShrubs(world)
    let most = Number.NEGATIVE_INFINITY
    let stunted = 0
    let count = 0
    for (const shrub of shrubs) {
      seen.add(shrub.variant)
      pose.position.set(shrub.x, world.height(shrub.x, shrub.s) - recess, -shrub.s)
      const { slopeX, slopeS } = world.surface(shrub.x, shrub.s)
      const matrix = followSlope(
        plantPose(pose, shrub.x, shrub.s, shrub.yaw, shrub.width, shrub.height),
        slopeX,
        slopeS,
      )
      for (const stem of stems.get(shrub.variant) ?? []) {
        foot.copy(stem.foot).applyMatrix4(matrix)
        head.copy(stem.head).applyMatrix4(matrix)
        most = Math.max(most, foot.y - world.height(foot.x, -foot.z))
        if (head.y < world.height(head.x, -head.z)) stunted++
        count++
      }
    }
    expect(shrubs.length).toBeGreaterThan(20)
    expect([...seen].sort()).toEqual([...kinds])
    expect(most).toBeLessThanOrEqual(within)
    expect(stunted / count).toBeLessThan(0.01)
  },
)

test('a wide low bush on a hillside lies along the slope instead of jutting out level over it', () => {
  const slope = { x: 0.5, s: -0.3 }
  const pose = new THREE.Object3D()
  const flat = plantPose(pose, 40, 900, 0.7, 3, 0.8).clone()
  const laid = followSlope(flat.clone(), slope.x, slope.s)
  for (const turn of [0, 1, 2, 3, 4, 5]) {
    const edge = new THREE.Vector3(Math.cos(turn) * 0.4, 0.2, Math.sin(turn) * 0.4)
    const level = edge.clone().applyMatrix4(flat)
    const lain = edge.clone().applyMatrix4(laid)
    const hill = (point: THREE.Vector3) => slope.x * point.x - slope.s * point.z
    expect(lain.x).toBeCloseTo(level.x, 9)
    expect(lain.z).toBeCloseTo(level.z, 9)
    expect(lain.y - level.y).toBeCloseTo(hillsideLean.share * hill(level), 6)
  }
  const cliff = followSlope(new THREE.Matrix4(), 4, 0)
  expect(cliff.elements[1]).toBeCloseTo(hillsideLean.most, 9)
  expect(followSlope(flat.clone(), 0, 0).elements).toEqual(flat.elements)
})

interface Glb {
  nodes: {
    name?: string
    mesh?: number
    translation?: number[]
    scale?: number[]
    rotation?: number[]
  }[]
  meshes: { primitives: { attributes: { POSITION: number }; material: number }[] }[]
  materials: { alphaMode?: string }[]
  accessors: { min?: number[]; max?: number[]; normalized?: boolean; componentType: number }[]
}

async function measured(kind: RoadsideKind) {
  const bytes = await Bun.file(resolve(import.meta.dir, kind.url)).arrayBuffer()
  const length = new DataView(bytes).getUint32(12, true)
  const json: Glb = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length)))
  const parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = []
  const box = new THREE.Box3()
  for (const node of json.nodes) {
    const mesh = node.mesh === undefined ? undefined : json.meshes[node.mesh]
    if (!mesh || (kind.part && node.name !== kind.part)) continue
    expect(node.rotation).toBeUndefined()
    for (const primitive of mesh.primitives) {
      const accessor = json.accessors[primitive.attributes.POSITION]
      if (!accessor?.min || !accessor.max) throw new Error('Model positions have no bounds')
      const unit = accessor.normalized ? (accessor.componentType === 5122 ? 32767 : 127) : 1
      const corner = (values: number[]) =>
        new THREE.Vector3(...values.map((value) => value / unit))
          .multiply(new THREE.Vector3(...(node.scale ?? [1, 1, 1])))
          .add(new THREE.Vector3(...(node.translation ?? [0, 0, 0])))
      const geometry = new THREE.BufferGeometry()
      geometry.boundingBox = new THREE.Box3(corner(accessor.min), corner(accessor.max))
      box.union(geometry.boundingBox)
      const material = new THREE.Material()
      if (json.materials[primitive.material]?.alphaMode === 'MASK') material.alphaTest = 0.5
      parts.push({ geometry, material })
    }
  }
  const size = box.getSize(new THREE.Vector3())
  return { parts, lowest: box.min.y, span: Math.max(size.x, size.z) }
}

test('every modelled bush is seated by its stems, not by the lowest leaf that droops below them', async () => {
  let bushes = 0
  for (const landscape of landscapeIds)
    for (const kind of Object.values<RoadsideKind>(landscapeProfiles[landscape].kinds)) {
      if (!kind.leafy && !kind.drooping) continue
      bushes++
      const { parts, lowest, span } = await measured(kind)
      const scale = kind.size[1] / span
      const base = soilLine(parts, lowest, kind.drooping)
      const above = (0 - base) * scale - 0.04
      expect(base).toBeGreaterThanOrEqual(lowest)
      expect(Math.abs(above)).toBeLessThanOrEqual(within)
    }
  expect(bushes).toBeGreaterThan(15)
})

test('a modelled stem flares outward at the soil and keeps its girth and height further up', () => {
  const stem = new THREE.CylinderGeometry(0.02, 0.02, 0.6, 8, 6, true).translate(0.1, 0.3, 0)
  const before = stem.getAttribute('position').clone()
  const after = flareStems(stem, 1, 1).getAttribute('position')
  for (let vertex = 0; vertex < before.count; vertex++) {
    const girth = Math.hypot(after.getX(vertex) - 0.1, after.getZ(vertex))
    const height = before.getY(vertex)
    expect(after.getY(vertex)).toBe(height)
    if (height < 0.001) expect(girth).toBeCloseTo(0.02 + stemFlare.swell, 5)
    else if (height >= stemFlare.rise) expect(girth).toBeCloseTo(0.02, 5)
    else expect(girth).toBeLessThan(0.02 + stemFlare.swell)
  }
})

test('stems are coloured by a uniform inside the one tree program', () => {
  expect(foliage.treeMaterial.defines).toEqual({ STANDARD: '' })
  expect(foliage.treeMaterial.customProgramCacheKey()).toBe(
    'seasonal-foliage-zenith-lit-sunlit-crown-snow',
  )
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  foliage.treeMaterial.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(shader.uniforms.stemTone).toBe(foliage.grades.stemTone)
  expect(shader.fragmentShader).toContain('uniform vec3 stemTone;')
  expect(shader.fragmentShader).toContain(stemChunk)
  for (const landscape of landscapeIds) {
    foliage.grade(landscapeProfiles[landscape].leafage ?? null)
    const { x, y, z } = foliage.grades.stemTone.value
    expect(x).toBeGreaterThanOrEqual(y)
    expect(y).toBeGreaterThanOrEqual(z)
    expect(x).toBeLessThan(0.12)
  }
})
