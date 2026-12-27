import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { Boulders } from './boulders'
import {
  bestSteps,
  coarseCopy,
  leaner,
  leanFocal,
  leanSteps,
  piecesOf,
  shapeStep,
  spreadOrder,
} from './lean-plants'
import { simplifierReady } from './light-model'
import { random } from './world'

await simplifierReady

const triangles = (geometry: THREE.BufferGeometry) => (geometry.index?.count ?? 0) / 3
const span = 2

function leaves(count = 200) {
  const rng = random(7)
  const positions: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  for (let card = 0; card < count; card++) {
    const turn = rng() * Math.PI * 2
    const [x, y, z] = [rng() * 2 - 1, rng() * 2, rng() * 2 - 1]
    const first = positions.length / 3
    for (let across = 0; across < 3; across++)
      for (const up of [0, 1]) {
        const side = (across - 1) * 0.12
        positions.push(x + Math.cos(turn) * side, y + up * 0.24, z + Math.sin(turn) * side)
        uvs.push(across / 2, up)
      }
    for (const at of [0, 2])
      index.push(
        first + at,
        first + at + 2,
        first + at + 1,
        first + at + 1,
        first + at + 2,
        first + at + 3,
      )
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

const bounds = (geometry: THREE.BufferGeometry) => {
  geometry.computeBoundingBox()
  return geometry.boundingBox as THREE.Box3
}

test('pieces of a shape are found by the vertices they share', () => {
  const { of, count } = piecesOf([0, 1, 2, 3, 4, 5, 2, 1, 6], 7)
  expect(count).toBe(2)
  expect(Array.from(of)).toEqual([0, 1, 0])
})

test('the first few of a spread order already reach across all points', () => {
  const points = Array.from({ length: 50 }, (_, index) => new THREE.Vector3(index, 0, 0))
  const order = spreadOrder(points)
  expect(new Set(order).size).toBe(50)
  expect(order.slice(0, 2).sort((a, b) => a - b)).toEqual([0, 49])
})

test('a rock keeps its outline within half a pixel at every step', () => {
  const sphere = new THREE.SphereGeometry(1, 40, 30)
  for (const pixels of leanSteps.sizes) {
    const lean = leaner(sphere, span, pixels)
    expect(triangles(lean)).toBeLessThan(triangles(sphere) / 2)
    const size = bounds(lean).getSize(new THREE.Vector3())
    const pixel = span / pixels
    for (const side of [size.x, size.y, size.z]) expect(2 - side).toBeLessThan(pixel * 1.2)
  }
})

test('a hut of loose boards keeps every board in its place, in the picture and in its shadow', () => {
  const size = 7
  const boards = Array.from({ length: 24 }, (_, index) => {
    const board = new THREE.BoxGeometry(0.03, 0.5, 1, 1, 1, 12)
    return board.translate((index - 12) * 0.05, 0.25 + (index % 3) * 0.05, 0)
  })
  const hut = mergeGeometries(boards)
  const wide = bounds(hut).getSize(new THREE.Vector3()).x
  const shapes = [
    [coarseCopy(hut, wide, size), (0.02 / size) * wide],
    ...leanSteps.sizes.map((pixels) => [leaner(hut, wide, pixels, true), wide / pixels] as const),
  ] as const
  for (const [lean, slack] of shapes) {
    const at = lean.getAttribute('position') as THREE.BufferAttribute
    expect(triangles(lean)).toBeLessThan(triangles(hut))
    const point = new THREE.Vector3()
    for (const board of boards) {
      const box = bounds(board)
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          let nearest = Number.POSITIVE_INFINITY
          for (let vertex = 0; vertex < at.count; vertex++) {
            point.fromBufferAttribute(at, vertex)
            const across = Math.max(box.min.x - point.x, 0, point.x - box.max.x)
            nearest = Math.min(nearest, Math.hypot(across, point.y - y, point.z - z))
          }
          expect(nearest).toBeLessThanOrEqual(slack)
        }
    }
  }
})

test('leaf cards become fewer and larger far away, inside the same outline and with as much cover', () => {
  const full = leaves()
  const cover = (geometry: THREE.BufferGeometry) => {
    const at = geometry.getAttribute('position') as THREE.BufferAttribute
    const corners = geometry.index?.array ?? []
    let sum = 0
    for (let index = 0; index < corners.length; index += 3) {
      const [a, b, c] = [0, 1, 2].map((corner) =>
        new THREE.Vector3().fromBufferAttribute(at, corners[index + corner] as number),
      ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
      sum += b.sub(a).cross(c.sub(a)).length() / 2
    }
    return sum
  }
  let last = triangles(full)
  for (const pixels of leanSteps.sizes) {
    const lean = leaner(full, span, pixels)
    expect(triangles(lean)).toBeLessThanOrEqual(last)
    last = triangles(lean)
    expect(cover(lean) / cover(full)).toBeGreaterThan(0.85)
    expect(cover(lean) / cover(full)).toBeLessThan(1.15)
    const slack = (span / pixels) * 1.5
    expect(bounds(full).clone().expandByScalar(slack).containsBox(bounds(lean))).toBe(true)
  }
  expect(last).toBeLessThan(triangles(full) / 4)
})

test('each plant keeps at most the two steps that save the most, and none that saves little', () => {
  const small = [{ geometry: new THREE.PlaneGeometry(1, 1, 2, 2) }]
  const tried = (parts: { geometry: THREE.BufferGeometry }[]) =>
    leanSteps.sizes.map((pixels) => shapeStep(parts, span, pixels))
  expect(bestSteps(small, tried(small))).toEqual([])
  const rock = [{ geometry: new THREE.SphereGeometry(1, 40, 30) }]
  const steps = bestSteps(rock, tried(rock))
  expect(steps).toHaveLength(2)
  const [first, second] = steps
  expect(first?.pixels).toBeGreaterThan(second?.pixels ?? 0)
})

describe('plants chosen by their size in the picture', () => {
  const grown = () => {
    const boulders = new Boulders('highlands', 'summer')
    const geometry = new THREE.SphereGeometry(1, 40, 30)
    const parts = [{ geometry }]
    const steps = bestSteps(
      parts,
      leanSteps.sizes.map((pixels) => shapeStep(parts, span, pixels)),
    )
    const cast = coarseCopy(geometry, span, 2)
    const model = {
      parts: [{ geometry, light: geometry, cast, material: new THREE.MeshStandardMaterial() }],
      steps,
      rock: false,
      leafy: true,
      glow: 1,
      span,
      base: 0,
      height: 2,
      soft: true,
      feet: [{ x: 0, y: 0, z: 0 }],
    }
    const internal = boulders as unknown as {
      loaded: boolean
      models: Map<unknown, unknown>
      kinds: Record<string, unknown>
    }
    internal.loaded = true
    internal.kinds = { bush: model }
    internal.models.set(model, model)
    return { boulders, geometry, steps, cast }
  }
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 3000)
  const sun = new THREE.DirectionalLight()
  sun.shadow.camera.right = 75
  sun.position.set(-90, 110, -65)
  const flat = () => ({ ground: 0, slope: null })
  const at = (s: number, size: number) => ({
    kind: 'bush',
    x: 4,
    s,
    yaw: 0,
    size,
    radius: 0,
    rise: 1,
  })
  camera.position.set(0, 2, 0)
  camera.updateMatrixWorld()
  const drawn = (boulders: Boulders) =>
    (boulders.pictured.children as THREE.InstancedMesh[]).flatMap((mesh) =>
      mesh.visible
        ? Array.from({ length: mesh.count }, (_, index) => ({
            geometry: mesh.geometry,
            s: -(mesh.instanceMatrix.array[index * 16 + 14] ?? 0),
            size: (mesh.instanceMatrix.array[index * 16] ?? 0) * span,
          }))
        : [],
    )

  test('every plant is drawn once, never coarser than its size in the picture allows', () => {
    const { boulders, geometry, steps } = grown()
    const row = Array.from({ length: 200 }, (_, index) =>
      at(8 + index * 6, 0.5 + (index % 7) * 0.4),
    )
    boulders.add(row, flat, 'near')
    boulders.sort(camera, sun)
    const all = drawn(boulders)
    expect(all).toHaveLength(row.length)
    expect(new Set(all.map(({ s }) => s)).size).toBe(row.length)
    const used = new Set<THREE.BufferGeometry>()
    const lens = leanFocal / Math.tan(Math.PI / 6)
    for (const plant of all) {
      used.add(plant.geometry)
      const pixels = (plant.size * lens) / plant.s
      const step = steps.find((entry) => entry.geometries[0] === plant.geometry)
      if (step) expect(pixels).toBeLessThan(step.pixels)
      else expect(plant.geometry).toBe(geometry)
    }
    expect(used.size).toBe(steps.length + 1)
  })

  test('small plants change earlier than large ones, and a long lens holds the change back', () => {
    const { boulders, geometry } = grown()
    boulders.add([at(60, 0.6), at(62, 6)], flat, 'near')
    boulders.sort(camera, sun)
    const full = () =>
      drawn(boulders)
        .filter((plant) => plant.geometry === geometry)
        .map(({ s }) => s)
    expect(full()).toEqual([62])
    camera.zoom = 8
    boulders.sort(camera, sun)
    expect(full().sort()).toEqual([60, 62])
    camera.zoom = 1
  })

  test('loose stones share one list, shaped for the largest of them in the picture', () => {
    const { boulders, geometry, steps } = grown()
    boulders.add([at(200, 0.4), at(260, 0.5)], flat, 'loose')
    const loose = () =>
      (boulders.group.children as THREE.InstancedMesh[]).filter((mesh) => mesh.isInstancedMesh)
    boulders.sort(camera, sun)
    expect(loose()).toHaveLength(1)
    expect(loose()[0]?.geometry).toBe(steps.at(-1)?.geometries[0] as THREE.BufferGeometry)
    boulders.add([at(9, 0.5)], flat, 'loose')
    boulders.sort(camera, sun)
    expect(loose()).toHaveLength(1)
    expect(loose()[0]?.geometry).toBe(geometry)
  })

  test('plants in open country never take a step made for less than 50 pixels', () => {
    const { boulders, geometry, steps } = grown()
    const standing = () => boulders.stand([at(80, 2)], 0).map((mesh) => mesh.geometry)
    const first = steps[0] as (typeof steps)[number]
    expect(standing()).toEqual([
      first.pixels >= 50 ? (first.geometries[0] as THREE.BufferGeometry) : geometry,
    ])
    first.pixels = 14
    expect(standing()).toEqual([geometry])
  })

  test('the shadow copy of a rock stays within two centimetres, so the rock never shades itself', () => {
    const rng = random(11)
    const rock = new THREE.IcosahedronGeometry(1, 6)
    const lumps = Array.from({ length: 5 }, () => [rng() * 4, rng() * 6, rng() * 4] as const)
    const at = rock.getAttribute('position')
    const point = new THREE.Vector3()
    for (let vertex = 0; vertex < at.count; vertex++) {
      point.fromBufferAttribute(at, vertex)
      const lump = lumps.reduce(
        (sum, [x, y, z]) => sum + Math.sin(point.x * x + point.y * y + point.z * z) * 0.05,
        1,
      )
      at.setXYZ(vertex, point.x * lump, point.y * lump, point.z * lump)
    }
    rock.deleteAttribute('normal')
    rock.deleteAttribute('uv')
    const solid = mergeVertices(rock)
    const size = 3.4
    const cast = coarseCopy(solid, span, size)
    expect(triangles(cast)).toBeLessThan(triangles(solid))
    const corners = cast.getAttribute('position')
    const index = cast.index as THREE.BufferAttribute
    const faces = Array.from({ length: index.count / 3 }, (_, face) =>
      new THREE.Triangle().setFromAttributeAndIndices(
        corners,
        index.getX(face * 3),
        index.getX(face * 3 + 1),
        index.getX(face * 3 + 2),
      ),
    )
    const near = new THREE.Vector3()
    const full = solid.getAttribute('position')
    let worst = 0
    for (let vertex = 0; vertex < full.count; vertex++) {
      point.fromBufferAttribute(full, vertex)
      let least = Number.POSITIVE_INFINITY
      for (const face of faces)
        least = Math.min(least, face.closestPointToPoint(point, near).distanceTo(point))
      worst = Math.max(worst, least)
    }
    expect((worst * size) / span).toBeLessThan(0.02)
  })

  test('the shadow takes the coarse copy made for the size of a shadow dot', () => {
    const { boulders, cast, geometry } = grown()
    boulders.add([at(10, 1)], flat, 'near')
    const casting = boulders.group.children.filter((mesh) => mesh.castShadow) as THREE.Mesh[]
    expect(casting.map((mesh) => mesh.geometry)).toEqual([cast])
    expect(triangles(cast)).toBeLessThan(triangles(geometry))
  })

  test('a plant casts its light shape, and only rocks cast a coarse copy', async () => {
    const boulders = new Boulders('highlands', 'summer')
    const internal = boulders as unknown as {
      files: Map<string, Promise<THREE.Group>>
      models: Map<unknown, { parts: Record<'geometry' | 'light' | 'cast', THREE.BufferGeometry>[] }>
      load(kind: object): Promise<void>
    }
    const partsOf = async (name: string, geometry: THREE.BufferGeometry, look: object) => {
      const scene = new THREE.Group()
      scene.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()))
      internal.files.set(name, Promise.resolve(scene))
      const kind = { url: name, size: [0.6, 1.2], solid: 0, ...look }
      await internal.load(kind)
      return internal.models.get(kind)?.parts ?? []
    }
    const cards = Array.from({ length: 120 }, (_, index) =>
      new THREE.PlaneGeometry(0.2, 0.5, 2, 3)
        .rotateX(index)
        .translate(Math.sin(index) * 0.8, 0.5 + (index % 7) * 0.1, Math.cos(index) * 0.8),
    )
    const [fern] = await partsOf('fern', mergeGeometries(cards), {})
    expect(fern?.light).toBeDefined()
    expect(fern?.cast).toBeUndefined()
    const ball = () => new THREE.SphereGeometry(1, 40, 30)
    const [stump] = await partsOf('stump', ball(), { solid: 1 })
    expect(stump?.light).toBeDefined()
    expect(stump?.cast).toBeUndefined()
    const [rock] = await partsOf('rock', ball(), { solid: 1, rock: true })
    expect(rock?.light).toBe(rock?.geometry as THREE.BufferGeometry)
    expect(triangles(rock?.cast as THREE.BufferGeometry)).toBeLessThan(
      triangles(rock?.geometry as THREE.BufferGeometry),
    )
  })
})
