import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { Boulders, boulderLayout } from './boulders'
import { originLayout } from './origin'
import { uploadPace, uploads } from './upload-desk'

const kinds = ['bush', 'fern', 'stone', 'log', 'pebble']
const flat = () => ({ ground: 0, slope: null })
const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 3000)
const sun = new THREE.DirectionalLight()
sun.shadow.camera.right = 75
const eye = new THREE.CubeCamera(0.1, 1000, new THREE.WebGLCubeRenderTarget(8))

interface PoolState {
  anchor: number
  sorted: boolean
  band: string
}

function field() {
  const boulders = new Boulders('highlands', 'summer')
  const models = new Map<unknown, unknown>()
  const looks: Record<string, unknown> = {}
  for (const kind of kinds) {
    const geometry = new THREE.BoxGeometry()
    const model = {
      parts: [{ geometry, light: geometry, material: new THREE.MeshStandardMaterial() }],
      rock: false,
      leafy: true,
      glow: 1,
      span: 1,
      base: 0,
      height: 1,
      soft: false,
      feet: [],
    }
    looks[kind] = model
    models.set(model, model)
  }
  Reflect.set(boulders, 'loaded', true)
  Reflect.set(boulders, 'kinds', looks)
  Reflect.set(boulders, 'models', models)
  const scene = new THREE.Scene()
  scene.add(boulders.group)
  return { boulders, scene }
}

const stones = (from: number) =>
  kinds.flatMap((kind, index) =>
    Array.from({ length: 12 }, (_, step) => ({
      kind,
      x: index * 3 - 6,
      s: from + step * 9 + index * 0.25,
      yaw: step,
      size: 1,
      radius: 0,
      rise: 1,
    })),
  )

function look(boulders: Boulders, s: number) {
  camera.position.set(0, 2, -s)
  camera.updateMatrixWorld()
  sun.target.position.set(0, 0, -s)
  sun.position.set(-90, 110, -s - 65)
  boulders.sort(camera, sun)
  eye.position.set(0, 1, -s)
  eye.updateMatrixWorld()
  for (const face of eye.children) boulders.reflect(face as THREE.PerspectiveCamera, 0)
}

function standing({ boulders, scene }: ReturnType<typeof field>) {
  scene.updateMatrixWorld()
  const found: string[] = []
  const matrix = new THREE.Matrix4()
  boulders.group.traverse((mesh) => {
    if (!(mesh instanceof THREE.InstancedMesh)) return
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, matrix)
      const place = matrix.premultiply(mesh.matrixWorld).elements
      found.push(`${mesh.id}/${index}/${place[12]}/${(-(place[14] ?? 0)).toFixed(2)}`)
    }
  })
  return found
}

const pools = (boulders: Boulders) => Reflect.get(boulders, 'poolList') as PoolState[]

test('one group of stones moves to the new origin per frame, and nothing is seen to move or sorted again', () => {
  const place = field()
  const { boulders } = place
  boulders.add(stones(990), flat, 'near')
  boulders.add(stones(1000), flat, 'loose')
  boulders.follow(1020)
  look(boulders, 1020)
  const before = standing(place)
  expect(before.length).toBeGreaterThan(200)
  let anchors = pools(boulders).map(({ anchor }) => anchor)
  expect(new Set(anchors)).toEqual(new Set([0]))
  for (let frame = 0; frame < kinds.length * 2; frame++) {
    boulders.follow(1025)
    expect(boulders.anchor).toBe(originLayout.step)
    const now = pools(boulders).map(({ anchor }) => anchor)
    expect(now.filter((anchor, index) => anchor !== anchors[index])).toHaveLength(1)
    anchors = now
    expect(pools(boulders).every(({ band, sorted }) => band === 'loose' || sorted)).toBe(true)
    expect(standing(place)).toEqual(before)
  }
  expect(new Set(anchors)).toEqual(new Set([originLayout.step]))
  look(boulders, 1020)
  expect(standing(place)).toEqual(before)
  boulders.dispose()
})

test('stones that arrive while the groups are still moving stand in their place', () => {
  const place = field()
  const { boulders } = place
  boulders.add(stones(990), flat, 'near')
  boulders.follow(1025)
  expect(new Set(pools(boulders).map(({ anchor }) => anchor)).size).toBe(2)
  boulders.add(stones(1030), flat, 'near')
  look(boulders, 1025)
  const along = new Set(standing(place).map((stone) => Number(stone.split('/')[3])))
  for (const { s } of stones(1030)) expect(along.has(s)).toBe(true)
  boulders.dispose()
})

test('after a jump far away every group moves at once', () => {
  const { boulders } = field()
  boulders.add(stones(0), flat, 'near')
  const far = originLayout.step * 40
  expect(far).toBeGreaterThan(boulderLayout.adrift)
  boulders.follow(far)
  expect(pools(boulders).every(({ anchor }) => anchor === far)).toBe(true)
  boulders.dispose()
})

test('the stones in view are on the graphics card before their group moves, and only new ones are sent then', () => {
  uploads.clear()
  uploads.watch({ bufferData: () => {}, bufferSubData: () => {} } as never)
  const place = field()
  const { boulders } = place
  const card = new Map<THREE.BufferAttribute, { version: number; copy: Float32Array }>()
  const upload = (attribute: THREE.BufferAttribute) => {
    const known = card.get(attribute)
    const { array, version, updateRanges } = attribute
    if (known?.version === version) return 0
    const held = known ?? { version, copy: new Float32Array(array.length) }
    card.set(attribute, held)
    held.version = version
    const ranges = updateRanges.length ? [...updateRanges] : [{ start: 0, count: array.length }]
    for (const { start, count } of ranges)
      held.copy.set(array.subarray(start, start + count) as Float32Array, start)
    attribute.onUploadCallback()
    return ranges.reduce((sum, { count }) => sum + count, 0) / 16
  }
  boulders.add(stones(985), flat, 'near')
  boulders.sort(camera, sun)
  const seen = () => {
    const found: THREE.InstancedMesh[] = []
    for (const home of [boulders.pictured, boulders.group])
      for (const mesh of home.children)
        if (mesh instanceof THREE.InstancedMesh && mesh.count) found.push(mesh)
    return found
  }
  let moved = 0
  let most = 0
  for (let s = 985; s < 1045; s++) {
    const before = pools(boulders).map(({ anchor }) => anchor)
    if (s === 1010) boulders.add(stones(1020).slice(0, 1), flat, 'near')
    boulders.follow(s)
    look(boulders, 1020)
    uploads.flush(uploadPace.driving)
    for (const attribute of Object.values(uploads.courier.geometry.attributes))
      upload(attribute as THREE.BufferAttribute)
    const sent = seen().reduce((sum, mesh) => sum + upload(mesh.instanceMatrix), 0)
    if (pools(boulders).some(({ anchor }, index) => anchor !== before[index])) {
      moved++
      most = Math.max(most, sent)
    }
    expect(seen().length).toBeGreaterThan(kinds.length)
    for (const { instanceMatrix, count } of seen())
      expect(card.get(instanceMatrix)?.copy.slice(0, count * 16)).toEqual(
        instanceMatrix.array.slice(0, count * 16) as never,
      )
  }
  expect(moved).toBe(kinds.length)
  expect(most).toBeLessThanOrEqual(2)
  boulders.dispose()
  uploads.clear()
})
