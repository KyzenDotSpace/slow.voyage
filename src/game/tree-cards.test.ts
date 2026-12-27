import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { drawRank, rankOf } from './draw-order'
import { atlasShift, Foliage } from './foliage'
import { finished } from './steps'
import { middleStep, stepFrom, takesStep } from './tree-cards'
import {
  gridSteps,
  passRank,
  placeOf,
  shadeSteps,
  TreePool,
  treePooling,
  viewBands,
} from './tree-pool'
import { random } from './world'

const variants = [0, 1, 4, 5] as const
const stubbed = ['document', 'Image'] as const
const saved = new Map(
  stubbed.filter((key) => key in globalThis).map((key) => [key, Reflect.get(globalThis, key)]),
)

class StubImage {
  src = ''
  addEventListener() {}
  removeEventListener() {}
}

const context = new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4) }) })

beforeAll(() => {
  Object.assign(globalThis, {
    Image: StubImage,
    document: {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
      createElementNS: () => new StubImage(),
    },
  })
})

afterAll(() => {
  for (const key of stubbed)
    if (saved.has(key)) Reflect.set(globalThis, key, saved.get(key))
    else Reflect.deleteProperty(globalThis, key)
})

function kindAt(mesh: THREE.InstancedMesh, index: number) {
  const color = new THREE.Color()
  mesh.getColorAt(index, color)
  return Math.round(color.r * 10)
}

function wood(low = false) {
  const scene = new THREE.Scene()
  const foliage = new Foliage('summer')
  const pool = new TreePool(scene)
  const rng = random(77)
  const pose = new THREE.Object3D()
  const crowns = new THREE.Group()
  scene.add(crowns)
  for (const variant of variants) {
    const geometry = foliage.treeGeometries[variant] as THREE.BufferGeometry
    const mesh = new THREE.InstancedMesh(geometry, foliage.treeMaterial, 500)
    for (let index = 0; index < 500; index++) {
      pose.position.set((rng() - 0.5) * 120, 0, -rng() * 700)
      pose.scale.set(8, 20, 8)
      pose.updateMatrix()
      mesh.setMatrixAt(index, pose.matrix)
      mesh.setColorAt(index, new THREE.Color(variant / 10, rng(), rng()))
    }
    crowns.add(mesh)
    const at = placeOf(mesh, true)
    pool.adoptCrown(mesh, finished(gridSteps(mesh, at, 5000)), finished(shadeSteps(mesh, at, 5000)))
  }
  if (low) {
    const group = new THREE.Group()
    const geometry = foliage.treeGeometries[2] as THREE.BufferGeometry
    const mesh = new THREE.InstancedMesh(geometry, foliage.treeMaterial, 400)
    for (let index = 0; index < 400; index++) {
      pose.position.set((rng() - 0.5) * 100, 0, -rng() * 700)
      pose.scale.setScalar(2)
      pose.updateMatrix()
      mesh.setMatrixAt(index, pose.matrix)
    }
    group.add(mesh)
    scene.add(group)
    pool.adopt(mesh, foliage.farPlant(2, false))
  }
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
  camera.position.set(0, 3, 0)
  const sun = new THREE.DirectionalLight()
  scene.updateMatrixWorld(true)
  const light = (mesh: THREE.InstancedMesh) => mesh.geometry.index === foliage.farCard.index
  const trees = () =>
    [...pool.meshes('view'), ...pool.meshes('far')].flatMap((mesh) => {
      const tile = mesh.geometry.getAttribute('atlasShift')
      return Array.from({ length: mesh.count }, (_, index) => {
        const matrix = new THREE.Matrix4()
        mesh.getMatrixAt(index, matrix)
        return {
          mesh,
          variant: kindAt(mesh, index),
          light: light(mesh),
          at: new THREE.Vector3().setFromMatrixPosition(matrix).add(mesh.position),
          tile: light(mesh) ? [tile?.getX(index), tile?.getY(index)] : null,
        }
      })
    })
  const settle = () => {
    for (let turn = 0; turn < 12; turn++) pool.update(camera, sun)
  }
  return { pool, camera, sun, foliage, trees, light, settle }
}

const spot = (at: THREE.Vector3) => `${at.x.toFixed(2)}/${at.z.toFixed(2)}`

describe('the middle step of the trees', () => {
  test('every kind has its own distance and bare bushes keep the old one', () => {
    expect(middleStep.names.map((_, variant) => stepFrom(variant))).toEqual([
      250, 300, 150, 150, 100, 100,
    ])
    expect(stepFrom(2, true)).toBeUndefined()
    expect(stepFrom(4, true)).toBe(100)
    expect([0, 1, 2, 3, 4, 5].filter(takesStep)).toEqual([...variants])
    for (const from of middleStep.from) {
      expect(from).toBeGreaterThanOrEqual(viewBands.reach[2])
      expect(from).toBeLessThanOrEqual(treePooling.far)
    }
  })

  test('woodland crowns take the light tree from their distance on and never before it', () => {
    const { camera, trees, settle, foliage } = wood()
    settle()
    const shown = trees()
    let light = 0
    for (const tree of shown) {
      const { variant } = tree
      const from = stepFrom(variant) as number
      const depth = camera.position.z - tree.at.z
      if (tree.light) {
        light++
        expect(depth).toBeGreaterThan(from)
        expect(tree.tile?.map((value) => value?.toFixed(4))).toEqual(
          atlasShift(variant).map((value) => value.toFixed(4)),
        )
      } else expect(depth).toBeLessThan(from * treePooling.hold + treePooling.cell + 40)
    }
    expect(light).toBeGreaterThan(500)
    expect(new Set(shown.map(({ at }) => spot(at))).size).toBe(shown.length)
    foliage.dispose()
  })

  test('the change drops no tree', () => {
    const { pool, camera, sun, trees, settle, foliage } = wood()
    settle()
    const stepped = trees().map(({ at }) => spot(at))
    for (const variant of variants) {
      const far = foliage.treeGeometries[variant]?.userData.far
      expect(far.geometry).toBe(foliage.farCard)
    }
    const whole = wood()
    for (const source of (
      whole.pool as unknown as { sources: Map<unknown, { far: unknown }> }
    ).sources.values())
      source.far = null
    whole.settle()
    expect(stepped.sort()).toEqual(
      whole
        .trees()
        .map(({ at }) => spot(at))
        .sort(),
    )
    pool.update(camera, sun)
    whole.foliage.dispose()
    foliage.dispose()
  })

  test('all kinds share one draw that stands from near to far, also after a drive', () => {
    const { pool, camera, light, settle, foliage } = wood()
    for (const z of [0, -37, -90]) {
      camera.position.z = z
      settle()
      const middle = pool.shelf('wood').filter((mesh) => mesh.count && light(mesh))
      expect(middle).toHaveLength(1)
      const mesh = middle[0] as THREE.InstancedMesh
      expect(mesh.count).toBeGreaterThan(100)
      const tile = mesh.geometry.getAttribute('atlasShift')
      let last = 0
      for (let index = 0; index < mesh.count; index++) {
        const matrix = new THREE.Matrix4()
        mesh.getMatrixAt(index, matrix)
        const at = new THREE.Vector3().setFromMatrixPosition(matrix).add(mesh.position)
        const away = Math.floor(Math.hypot(at.x, at.z - z) + 1e-3)
        expect(away).toBeGreaterThanOrEqual(last - 1 - viewBands.step)
        last = Math.max(last, away)
        const [across = 0, up = 0] = atlasShift(kindAt(mesh, index))
        expect(tile.getX(index)).toBeCloseTo(across, 5)
        expect(tile.getY(index)).toBeCloseTo(up, 5)
      }
    }
    foliage.dispose()
  })

  test('light bushes are drawn after the trees and fog takes none that stood there before', () => {
    const { pool, camera, sun, foliage } = wood(true)
    const shrub = foliage.farPlant(2, false).geometry.index
    const bushes = () => pool.shelf('far').filter((mesh) => mesh.geometry.index === shrub)
    const count = () => bushes().reduce((sum, mesh) => sum + mesh.count, 0)
    pool.update(camera, sun, 0)
    const kept = count()
    expect(kept).toBeGreaterThan(20)
    for (const mesh of pool.shelf('wood')) expect(mesh.geometry.index).not.toBe(shrub)
    pool.update(camera, sun)
    expect(count()).toBeGreaterThan(kept)
    foliage.dispose()
  })

  test('bushes are drawn before the trees of their band, and behind them in the distance', () => {
    const { pool, settle, foliage } = wood(true)
    settle()
    const { treeMaterial: material } = foliage
    const ranks = (pass: 'near' | 'view' | 'wood' | 'far', bush: boolean) =>
      pool
        .shelf(pass)
        .filter((mesh) => (mesh.geometry.getIndex()?.count ?? 0) < 100 === bush)
        .map((object) => rankOf({ object, material, z: 0.5 }) as number)
    for (const pass of ['near', 'view', 'wood'] as const) {
      expect(ranks(pass, true).length).toBeGreaterThan(0)
      expect(ranks(pass, false).length).toBeGreaterThan(0)
      expect(Math.max(...ranks(pass, true))).toBeLessThan(Math.min(...ranks(pass, false)))
    }
    expect(Math.max(...ranks('far', false))).toBeLessThan(Math.min(...ranks('far', true)))
    expect(passRank('near', false)).toBeLessThan(drawRank.verge)
    expect(passRank('wood', false)).toBeLessThan(drawRank.distant)
    expect(passRank('far', true)).toBeLessThan(drawRank.water)
    for (const pass of ['mirror', 'shade'] as const)
      expect(passRank(pass, true)).toBe(passRank(pass, false))
    foliage.dispose()
  })

  test('the light tree keeps the program of the full one', () => {
    const { pool, light, settle, foliage } = wood()
    settle()
    const middle = [...pool.shelf('wood'), ...pool.shelf('far')].filter(light)
    expect(middle.length).toBeGreaterThan(1)
    for (const mesh of middle) expect(mesh.material).toBe(foliage.treeMaterial)
    foliage.dispose()
  })
})
