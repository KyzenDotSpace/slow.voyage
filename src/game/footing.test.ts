import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  type Boulder,
  Boulders,
  planBoulders,
  planFarFlora,
  planFlora,
  stoneSeat,
} from './boulders'
import { planCuttings } from './cuttings'
import { farmLayout, farmsteadsBetween } from './farmsteads'
import type { Foliage } from './foliage'
import { groundLayout } from './ground-grid'
import { guardRails } from './guard-rail'
import { kerbs } from './kerbs'
import { landmarkFeet, landmarkGeometry, landmarkLayout, landmarksBetween } from './landmarks'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { OpenScenery } from './open-scenery'
import { palmDepth, palmLayout, palmTrunk } from './palms'
import { signBoards } from './road-signs'
import { chevrons, delineators } from './roadside'
import { roadsidePlanting } from './roadside-planting'
import { rooted, rootLayout, rootLevel } from './rooting'
import type { RoadsideKind } from './scenes/scene'
import { vergeRubble } from './scrub'
import { groundRing, modelFeet, ringLevel, ringRelief, standingLayout } from './standing'
import { screeApron } from './talus'
import { polePose, utilityLayout, utilityPoles } from './utility'
import { hedgerowPlants, scatteredPlants, woodlandTrees } from './woodland'
import { defaults, random, World } from './world'

const floating = 0.05
const tiles = 25
const length = groundLayout.tileLength
type Foot = { x: number; y: number; s: number }

function gaps(world: World, feet: readonly Foot[]) {
  return feet.map((foot) => foot.y - world.surface(foot.x, foot.s).height)
}

function ring(x: number, y: number, s: number, radius: number): Foot[] {
  return Array.from({ length: 8 }, (_, index) => {
    const angle = (index / 8) * Math.PI * 2
    return { x: x + Math.cos(angle) * radius, y, s: s + Math.sin(angle) * radius }
  })
}

function lowest(geometry: THREE.BufferGeometry, start: number): Foot[] {
  const position = geometry.getAttribute('position')
  let base = Number.POSITIVE_INFINITY
  for (let index = 0; index < position.count; index++) base = Math.min(base, position.getY(index))
  const feet: Foot[] = []
  for (let index = 0; index < position.count; index++)
    if (position.getY(index) < base + 0.005)
      feet.push({
        x: position.getX(index),
        y: position.getY(index),
        s: start - position.getZ(index),
      })
  return feet
}

const worlds = landscapeIds.map((landscape) => new World({ ...defaults, landscape }))

describe.each(worlds.map((world) => [world.settings.landscape, world] as const))(
  'on the drawn ground of %s',
  (_, world) => {
    test('no tree floats at any side of its foot', () => {
      const { seed } = world.settings
      let highest = Number.NEGATIVE_INFINITY
      for (let near = 0; near < 2048; near += 256)
        for (const column of [-1, 0]) {
          const left = Math.floor(world.road(near).x / 256) * 256 + column * 256
          const trees = [
            ...woodlandTrees(world, left, near, 256, 256, 1),
            ...scatteredPlants(world, left, near, 256, 256, 1).trees,
            ...hedgerowPlants(world, left, near, 256, 256, 1).trees,
          ]
          for (const tree of trees)
            highest = Math.max(
              highest,
              ...gaps(world, ring(tree.x, rooted(world, tree), tree.s, tree.width * 0.07)),
            )
        }
      for (let id = 0; id < tiles; id++) {
        const rng = random(Math.imul(id, 967) + seed * 137)
        const { palms, plants } = roadsidePlanting(world, id, rng, false)
        for (const { x, s, width } of plants) {
          const ground = world.surface(x, s)
          const slope = Math.hypot(ground.slopeX, ground.slopeS)
          const level = (across: number, along: number) => world.surface(across, along).height
          const root = rootLevel(level, x, s, width, ground.height, slope)
          expect(ground.height - root).toBeGreaterThan(rootLayout.recess - 0.001)
          highest = Math.max(highest, ...gaps(world, ring(x, root, s, width * 0.07)))
        }
        for (const palm of palms) {
          const trunk = palm.kind === 3 ? 0 : palmLayout.trunk * (1 + palmTrunk.flare) * palm.size
          const ground = world.surface(palm.x, palm.s)
          const slope = Math.hypot(ground.slopeX, ground.slopeS)
          const root = ground.height - palmDepth(palm.kind === 3 ? 0 : palm.size, slope)
          highest = Math.max(highest, ...gaps(world, ring(palm.x, root, palm.s, trunk)))
        }
      }
      expect(highest).toBeLessThan(floating)
    })

    test('posts, signs and utility poles reach into the ground', () => {
      let highest = Number.NEGATIVE_INFINITY
      for (let id = 0; id < tiles; id++) {
        const start = id * length
        const posts = [delineators, chevrons, signBoards].flatMap(
          (build) => build(world, start, length).posts,
        )
        for (const post of posts) highest = Math.max(highest, ...gaps(world, lowest(post, start)))
        for (const pole of utilityPoles(world, start, length)) {
          const pose = polePose(pole, 0)
          const foot = new THREE.Vector3()
          for (let side = 0; side < 7; side++) {
            const angle = (side / 7) * Math.PI * 2
            foot.set(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(utilityLayout.foot)
            foot.setY(-utilityLayout.buried).applyMatrix4(pose)
            highest = Math.max(highest, ...gaps(world, [{ x: foot.x, y: foot.y, s: -foot.z }]))
          }
        }
        for (const farm of farmsteadsBetween(world, start, start + length))
          for (const bale of farm.bales)
            for (const end of [-0.6, 0.6])
              highest = Math.max(
                highest,
                ...gaps(world, [
                  {
                    x: bale.x + Math.sin(bale.yaw) * end,
                    y: bale.y + farmLayout.bale.rise - farmLayout.bale.radius,
                    s: bale.s - Math.cos(bale.yaw) * end,
                  },
                ]),
              )
      }
      expect(highest).toBeLessThan(floating)
    })

    test('landmarks stand on footings that reach the ground on every side', () => {
      for (const landmark of landmarksBetween(world, 0, 24000)) {
        if (!landmarkFeet[landmark.kind].length) continue
        const body = landmarkGeometry(landmark, 0).body as THREE.BufferGeometry
        const deep = lowest(body, 0)
        expect(Math.max(...gaps(world, deep))).toBeLessThan(0)
        const cos = Math.cos(landmark.yaw)
        const sin = Math.sin(landmark.yaw)
        for (const [x, z] of landmarkFeet[landmark.kind]) {
          const across = landmark.x + cos * x + sin * z
          const along = landmark.s + sin * x - cos * z
          expect(world.surface(across, along).height).toBeLessThanOrEqual(landmark.height)
        }
        expect(landmark.drop).toBeLessThan(landmarkLayout.fall * 2)
      }
    })
  },
)

const hadDocument = 'document' in globalThis

beforeAll(() => {
  if (!hadDocument)
    Reflect.set(globalThis, 'document', { createElement: () => ({ getContext: () => null }) })
})

afterAll(() => {
  if (!hadDocument) Reflect.deleteProperty(globalThis, 'document')
})

interface Model {
  rock: boolean
  base: number
  height: number
  feet: readonly { x: number; y: number; z: number }[]
  parts: readonly { geometry: THREE.BufferGeometry }[]
}

const undersides = new Map<Model, Model['feet']>()

function underside(model: Model) {
  const known = undersides.get(model)
  if (known) return known
  const feet = [...model.feet]
  for (const { geometry } of model.rock ? model.parts : []) {
    const position = geometry.getAttribute('position')
    for (let index = 0; index < position.count; index++) {
      const y = position.getY(index) - model.base
      if (y < model.height * standingLayout.base)
        feet.push({ x: position.getX(index), y, z: position.getZ(index) })
    }
  }
  undersides.set(model, feet)
  return feet
}

interface Internals {
  files: Map<string, Promise<THREE.Object3D>>
  models: Map<RoadsideKind, Model | null>
  kinds: Record<string, RoadsideKind>
  loaded: boolean
  load(kind: RoadsideKind): Promise<void>
  placed(
    boulder: Boulder,
    model: Model,
    seat: ReturnType<typeof stoneSeat>,
    anchor: number,
  ): THREE.Matrix4
}

const scenes = new Map<string, Promise<THREE.Object3D>>()

function sceneOf(url: string) {
  const known = scenes.get(url)
  if (known) return known
  const bytes = readFileSync(url)
  const scene = MeshoptDecoder.ready
    .then(() =>
      new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''),
    )
    .then((gltf) => {
      gltf.scene.updateMatrixWorld(true)
      return gltf.scene as THREE.Object3D
    })
  scenes.set(url, scene)
  return scene
}

test.each(worlds.map((world) => [world.settings.landscape, world] as const))(
  'every rock, plant and building model of %s rests on the ground under it',
  async (landscape, world) => {
    const { kinds, roadside } = landscapeProfiles[landscape]
    const stones = new Boulders(landscape, 'summer')
    const internal = stones as unknown as Internals
    for (const kind of Object.values(kinds)) {
      internal.files.set(kind.url, sceneOf(kind.url))
      await internal.load(kind)
    }
    internal.kinds = kinds
    internal.loaded = true
    const ground = (x: number, s: number) => world.surface(x, s).height
    const point = new THREE.Vector3()
    const pose = new THREE.Matrix4()
    const faults: string[] = []
    let onFaces = 0
    const check = (boulder: Boulder, matrix: THREE.Matrix4, onFace = false) => {
      const kind = kinds[boulder.kind]
      const model = kind && internal.models.get(kind)
      if (!model) return
      const { ground: level = 0, slopeX = 0, slopeS = 0 } = boulder
      const face = (x: number, s: number) =>
        level + (x - boulder.x) * slopeX + (s - boulder.s) * slopeS
      const under = onFace ? face : ground
      let gap = Number.NEGATIVE_INFINITY
      for (const { x, y, z } of underside(model)) {
        point.set(x, y + model.base, z).applyMatrix4(matrix)
        gap = Math.max(gap, point.y - under(point.x, -point.z))
      }
      point.set(0, model.base + model.height, 0).applyMatrix4(matrix)
      const shown = point.y - under(boulder.x, boulder.s)
      const swallowed = shown < 0.05 * boulder.size + 0.05
      if (gap > floating && !swallowed)
        faults.push(`${boulder.kind} ${gap.toFixed(2)} at ${boulder.s.toFixed(0)}`)
    }
    const { seed } = world.settings
    for (let id = 0; id < tiles; id++) {
      const start = id * length
      for (const boulder of [
        ...planBoulders(world, start, length, random(Math.imul(id, 613) + seed * 211 + 5)),
        ...vergeRubble(world, start, length, roadside.rubble ?? 0),
        ...screeApron(world, start, length, roadside.scree ?? 0),
        ...planCuttings(world, start, length, random(Math.imul(id, 743) + seed * 307 + 13)),
        ...planFlora(world, start, length, id),
      ]) {
        const kind = kinds[boulder.kind]
        const model = kind && internal.models.get(kind)
        const onFace = boulder.ground !== undefined
        if (onFace) onFaces++
        if (model)
          check(
            boulder,
            internal.placed(boulder, model, stoneSeat(boulder, landscape, ground), 0),
            onFace,
          )
      }
    }
    for (let near = 0; near < 2048; near += 256)
      for (const column of [-1, 0]) {
        const left = Math.floor(world.road(near).x / 256) * 256 + column * 256
        for (const plant of planFarFlora(world, left, near, 256, 256, 0)) {
          const [mesh] = stones.stand([plant], 0)
          if (!mesh) continue
          mesh.getMatrixAt(0, pose)
          check(plant, pose)
        }
      }
    expect(faults).toEqual([])
    expect(onFaces > 0).toBe(landscape === 'forest' || landscape === 'jungle')
  },
)

test('a rock keeps the wide rim of its base as well as its lowest points', () => {
  const rock = new THREE.BufferGeometry()
  rock.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0.7, 0, 0.1, 1, 0.05, 0.1, 1.1, 0.4, 0.1], 3),
  )
  expect(modelFeet([rock], 0, 1, 'rock').map((foot) => Math.round(foot.x * 10) / 10)).toEqual([
    0.7, 1,
  ])
  expect(modelFeet([rock], 0, 1, 'soft')).toHaveLength(1)
  const slope = groundRing(0, 0, [1, 2], standingLayout.sectors, (x) => x * 0.5)
  expect(ringRelief(slope)).toBeCloseTo(2, 6)
})

test('the ring of ground samples follows a kink in the ground', () => {
  const ground = (x: number) => (x > 1 ? 5 - (x - 1) * 2 : 5)
  const ringed = groundRing(0, 0, [1, 2, 3], standingLayout.sectors, ground)
  for (const x of [0.5, 1, 1.5, 2.5, 3.2])
    expect(ringLevel(ringed, 5, x, 0)).toBeCloseTo(ground(x), 6)
  expect(ringLevel(ringed, 5, -2, 0)).toBe(5)
  expect(ringLevel(ringed, 5, 0, 0)).toBe(5)
})

test('rail posts and kerb stones reach the ground beside the road', () => {
  let checked = 0
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    for (let tile = 0; tile < tiles; tile++) {
      const start = tile * length
      const uprights = guardRails(world, start, length).filter(
        (part) => part.index?.count === 54 && part.getAttribute('position').count === 24,
      )
      for (const part of [...uprights, ...kerbs(world, start, length).stones]) {
        checked++
        expect(Math.max(...gaps(world, lowest(part, start)))).toBeLessThanOrEqual(floating)
      }
    }
  }
  expect(checked).toBeGreaterThan(1000)
})

test('a shrub on a hillside follows the slope and is not lowered for it a second time', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  const card = new THREE.PlaneGeometry()
  const foliage = {
    distantTreeGeometries: [card],
    treeGeometries: [card, card, card, card, card, card],
    winterShrubGeometries: [card],
    treeMaterial: new THREE.MeshStandardMaterial(),
    shadowMaterial: new THREE.MeshDepthMaterial(),
  } as unknown as Foliage
  const scenery = new OpenScenery(world, foliage, null, 'high', {
    leaf: 256,
    levels: 1,
    detail: 0.8,
    reach: 200,
  })
  for (let pass = 0; pass < 2; pass++) {
    scenery.update(world.road(2000).x, 2000)
    scenery.field.work(Number.POSITIVE_INFINITY)
  }
  const pose = new THREE.Matrix4()
  let steepest = 0
  let checked = 0
  for (const { item } of scenery.field.visible()) {
    const { brush } = item
    if (!brush) continue
    brush.updateWorldMatrix(true, false)
    for (let index = 0; index < brush.count; index++) {
      brush.getMatrixAt(index, pose)
      const { elements } = pose.premultiply(brush.matrixWorld)
      const [x, y, z] = [elements[12], elements[13], elements[14]]
      const surface = world.surface(x, -z)
      expect(Math.abs(surface.height - rootLayout.recess - y)).toBeLessThan(0.01)
      steepest = Math.max(steepest, Math.hypot(surface.slopeX, surface.slopeS))
      checked++
    }
  }
  expect(checked).toBeGreaterThan(20)
  expect(steepest).toBeGreaterThan(0.2)
})

test('a stone settles once and keeps its level when it is laid again', () => {
  const stones = new Boulders('alpine', 'summer') as unknown as Internals
  const model: Model = {
    rock: true,
    base: 0,
    height: 1,
    feet: [{ x: 0.5, y: 0, z: 0 }],
    parts: [],
  }
  Reflect.set(model, 'span', 1)
  const boulder = { kind: 'block', x: 3, s: 40, yaw: 0.4, size: 2, radius: 0, rise: 0 } as Boulder
  const seat = stoneSeat(boulder, 'alpine', (x) => x * 0.4)
  const first = stones.placed(boulder, model, seat, 0).elements[13]
  expect(first).toBeLessThan(1.2)
  const { ring, ...known } = seat
  expect(ring).toBeDefined()
  expect(stones.placed(boulder, model, known, 0).elements[13]).toBe(first)
})
