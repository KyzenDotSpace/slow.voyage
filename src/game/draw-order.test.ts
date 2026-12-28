import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { coreRank } from './crown-core'
import {
  type Drawable,
  drawRank,
  nearFirst,
  rankMaterial,
  rankObject,
  rankOf,
  rankScene,
  subjectDepth,
} from './draw-order'
import { fadedMaterial } from './lod-fade'
import { passLayer, passRank } from './tree-pool'

const plain = () => new THREE.MeshStandardMaterial()

function land() {
  return {
    roadMaterial: plain(),
    edgeMaterial: plain(),
    grassMaterial: plain(),
    openMaterial: plain(),
    bladeMaterial: plain(),
    roamingMaterial: plain(),
    foliage: { treeMaterial: plain(), dustMaterial: plain() },
  }
}

function item(
  object: THREE.Object3D,
  material: THREE.Material,
  z: number,
  renderOrder = 0,
): Drawable {
  return { id: object.id, object, material, materialVariant: 0, groupOrder: 0, renderOrder, z }
}

describe('draw order', () => {
  test('the opaque list runs from the car to the sky whatever the age of a material', () => {
    const sky = plain()
    const water = plain()
    const scene = land()
    rankScene(scene, water, sky)
    const trunk = new THREE.InstancedMesh(new THREE.BufferGeometry(), scene.foliage.treeMaterial, 1)
    const beside = new THREE.InstancedMesh(
      new THREE.BufferGeometry(),
      scene.foliage.treeMaterial,
      1,
    )
    rankObject(beside, drawRank.beside)
    const ranked = (rank: Parameters<typeof rankObject>[1]) =>
      rankObject(new THREE.InstancedMesh(new THREE.BufferGeometry(), scene.bladeMaterial, 1), rank)
    const mesh = () => new THREE.Mesh()
    const named: [string, Drawable][] = [
      ['sky', item(mesh(), sky, 0.2)],
      ['water', item(mesh(), water, 0.2)],
      ['plants', item(trunk, scene.foliage.treeMaterial, 0.999)],
      ['open ground', item(mesh(), scene.openMaterial, 0.99)],
      ['verge', item(mesh(), scene.grassMaterial, 0.99)],
      ['blades', item(mesh(), scene.bladeMaterial, 0.99)],
      ['herbs', item(ranked(drawRank.herbs), plain(), 0.98)],
      ['tufts', item(ranked(drawRank.tufts), scene.bladeMaterial, 0.99)],
      ['roaming blades', item(mesh(), scene.roamingMaterial, 0.99)],
      ['rail', item(mesh(), plain(), 0.995)],
      ['beside', item(beside, scene.foliage.treeMaterial, 0.99)],
      ['marking', item(mesh(), scene.edgeMaterial, 0.99)],
      ['road', item(mesh(), scene.roadMaterial, 0.99)],
      ['car', item(mesh(), plain(), subjectDepth(0.1, 3600, 5))],
      ['cabin behind the eye', item(mesh(), plain(), 1.4)],
    ]
    expect(named.sort((a, b) => nearFirst(a[1], b[1])).map(([name]) => name)).toEqual([
      'car',
      'cabin behind the eye',
      'road',
      'marking',
      'rail',
      'beside',
      'tufts',
      'verge',
      'plants',
      'open ground',
      'blades',
      'roaming blades',
      'herbs',
      'water',
      'sky',
    ])
  })

  test('ranks are whole numbers, so reading one leaves nothing behind', () => {
    const passes = [true, false].flatMap((bush) =>
      (Object.keys(passLayer) as Parameters<typeof passRank>[0][]).map((pass) =>
        passRank(pass, bush),
      ),
    )
    for (const rank of [...Object.values(drawRank), ...Object.values(coreRank), ...passes])
      expect(Number.isInteger(rank)).toBe(true)
  })

  test('a set render order still comes before the rank', () => {
    const late = item(new THREE.Mesh(), rankMaterial(plain(), drawRank.road), 0.5, 2)
    const early = item(new THREE.Mesh(), rankMaterial(plain(), drawRank.sky), 0.5)
    expect(nearFirst(early, late)).toBeLessThan(0)
  })

  test('a fading copy keeps the place of its material', () => {
    const ground = rankMaterial(plain(), drawRank.ground)
    const copy = fadedMaterial(ground, 0.5)
    expect(copy).not.toBe(ground)
    expect(rankOf({ object: new THREE.Mesh(), material: copy, z: 0.5 })).toBe(drawRank.ground)
  })

  test('draws of one rank stay grouped by material and then run near to far', () => {
    const [first, second] = [plain(), plain()]
    const items = [0.999, 0.99, 0.995].flatMap((z) => [
      item(new THREE.Mesh(), second, z),
      item(new THREE.Mesh(), first, z),
    ])
    items.sort(nearFirst)
    expect(items.map(({ material }) => material)).toEqual([
      first,
      first,
      first,
      second,
      second,
      second,
    ])
    expect(items.map(({ z }) => z)).toEqual([0.99, 0.995, 0.999, 0.99, 0.995, 0.999])
  })

  test('the subject ends at its reach in front of the driving camera', () => {
    const camera = new THREE.PerspectiveCamera(68, 1.7, 0.1, 3600)
    camera.updateProjectionMatrix()
    for (const distance of [2, 11.9, 12.1, 200]) {
      const { z } = new THREE.Vector3(0, 0, -distance).applyMatrix4(camera.projectionMatrix)
      expect(subjectDepth(0.1, 3600, distance)).toBeCloseTo(z, 9)
      expect(rankOf({ object: new THREE.Mesh(), material: plain(), z })).toBe(
        distance < 12 ? drawRank.subject : drawRank.solid,
      )
    }
  })
})
