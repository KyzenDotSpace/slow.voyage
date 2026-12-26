import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { crossingGlow, crossingMaterial } from './crossing-build'
import { MeadowMaterial } from './ground'
import { guardRailMaterial } from './guard-rail'
import { backscatterLit } from './lamps'
import { meadowRowSteps } from './meadow-rows'
import { roadways } from './road'
import { RoadSurface, retroreflective } from './road-surface'
import { batchedVertex, RoomBatch, SectionBatch, sectionBatching } from './section-batch'
import { receiveUnbiasedShadows } from './shadow-receiver'
import { shelteredMaterial } from './shelter'
import { StaticGroup } from './static-group'
import { finished } from './steps'
import { uploads } from './upload-desk'
import { wireMaterial } from './utility'
import { defaults } from './world'

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('missing')
  return value
}

function compiled(material: THREE.Material, batching: boolean) {
  const kind =
    material.type === 'MeshBasicMaterial' ? THREE.ShaderLib.basic : THREE.ShaderLib.standard
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: kind.vertexShader,
    fragmentShader: kind.fragmentShader,
    batching,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader
}

function sectionMaterials() {
  const flat = new THREE.Texture()
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const grass = new MeadowMaterial(flat, defaults, false)
  Reflect.deleteProperty(globalThis, 'document')
  const road = new RoadSurface(
    flat,
    { albedo: flat, normal: flat, orm: flat },
    grass.fieldUniforms.fieldNoiseMap,
    { value: 0 },
    false,
    roadways.normal,
  )
  const chevron = new THREE.MeshStandardMaterial({ map: flat })
  const sign = new THREE.MeshStandardMaterial({ map: flat, vertexColors: true })
  retroreflective(chevron, road.marking.lamp, 'chevron')
  retroreflective(sign, road.marking.lamp, 'sign')
  const named: Record<string, THREE.Material> = {
    grass,
    road: road.material,
    edge: road.marking.material,
    rail: shelteredMaterial(guardRailMaterial(grass.fieldUniforms.fieldNoiseMap)),
    furniture: new THREE.MeshStandardMaterial({ vertexColors: true }),
    wire: wireMaterial(),
    reflector: new THREE.MeshStandardMaterial(),
    landmark: new THREE.MeshStandardMaterial(),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    crossing: crossingMaterial(),
    crossingGlow: crossingGlow(),
    chevron,
    sign,
    signBack: new THREE.MeshStandardMaterial(),
  }
  for (const key of [
    'grass',
    'road',
    'edge',
    'rail',
    'furniture',
    'wire',
    'reflector',
    'landmark',
    'chevron',
    'sign',
    'signBack',
  ])
    receiveUnbiasedShadows(must(named[key]))
  for (const key of ['grass', 'road', 'edge']) backscatterLit(must(named[key]))
  return named
}

test('every section material places its own world position through the batch matrix', () => {
  for (const [name, material] of Object.entries(sectionMaterials())) {
    const plain = compiled(material, false).vertexShader
    const placed = batchedVertex(plain)
    expect({ name, placed: placed !== null }).toEqual({ name, placed: true })
    const tail = must(placed).slice(must(placed).indexOf('#include <batching_vertex>'))
    expect(tail.replace(/#define batchedModel(View)? .*/g, '')).not.toMatch(
      /\bmodel(View)?Matrix\b/,
    )
  }
})

test('the wire projection and the road world position use the batch matrix', () => {
  const materials = sectionMaterials()
  expect(batchedVertex(compiled(must(materials.wire), false).vertexShader)).toContain(
    'batchedModelView * vec4(transformed, 1.0)',
  )
  expect(batchedVertex(compiled(must(materials.road), false).vertexShader)).toContain(
    'batchedModel * vec4(position, 1.0)',
  )
})

test('a shader that uses the model matrix before the batch matrix exists is refused', () => {
  const vertex = THREE.ShaderLib.standard.vertexShader.replace(
    '#include <common>',
    '#include <common>\nvec3 early() { return modelMatrix[3].xyz; }',
  )
  expect(batchedVertex(vertex)).toBeNull()
})

type Section = { group: StaticGroup; meshes: THREE.Mesh[] }

function strip(length: number, x: number) {
  const geometry = new THREE.PlaneGeometry(4, length, 2, 8)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(x, 0, -length / 2)
  return geometry
}

function section(
  scene: THREE.Scene,
  batch: SectionBatch,
  start: number,
  materials: THREE.Material[],
): Section {
  const group = new StaticGroup()
  group.anchorAlong(start)
  const meshes = materials.map((material, index) => {
    const mesh = new THREE.Mesh(strip(120, index * 5), material)
    mesh.receiveShadow = true
    group.add(mesh)
    batch.adopt(mesh)
    return mesh
  })
  scene.add(group)
  return { group, meshes }
}

function shownPlaces(batch: SectionBatch) {
  const places: string[] = []
  const matrix = new THREE.Matrix4()
  for (const mesh of batch.drawn) {
    const info = (
      mesh as unknown as { _instanceInfo: { active: boolean; geometryIndex: number }[] }
    )._instanceInfo
    for (const [id, instance] of info.entries()) {
      if (!instance.active || !mesh.getVisibleAt(id)) continue
      mesh.getMatrixAt(id, matrix)
      places.push(`${mesh.name}@${matrix.elements[14]}`)
    }
  }
  return places.sort()
}

test('one batch per material holds every live section at its own place, and section meshes are drawn by nobody', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const road = new THREE.MeshStandardMaterial({ name: 'road' })
  const rail = new THREE.MeshStandardMaterial({ name: 'rail' })
  const sections = [0, 120, 240].map((start) => section(scene, batch, start, [road, rail]))
  batch.update()
  expect(batch.drawn.length).toBe(2)
  expect(shownPlaces(batch)).toEqual(
    ['road@0', 'road@-120', 'road@-240', 'rail@0', 'rail@-120', 'rail@-240']
      .map((place) => `sections-${place}`)
      .sort(),
  )
  for (const { meshes } of sections) for (const mesh of meshes) expect(mesh.layers.mask).toBe(0)
  for (const drawn of batch.drawn) {
    expect(drawn.parent).toBe(batch.group)
    expect(drawn.layers.mask).toBe(1)
    expect(drawn.frustumCulled).toBe(false)
    expect(drawn.perObjectFrustumCulled).toBe(true)
  }
})

test('sections hidden, unbuilt or out of the scene are not drawn, and come back when shown', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const road = new THREE.MeshStandardMaterial({ name: 'road' })
  const shown = section(scene, batch, 0, [road])
  const hidden = section(scene, batch, 120, [road])
  const building = section(scene, batch, 240, [road])
  scene.remove(building.group)
  hidden.group.visible = false
  batch.update()
  expect(shownPlaces(batch)).toEqual(['sections-road@0'])
  hidden.group.visible = true
  scene.add(building.group)
  batch.update()
  expect(shownPlaces(batch)).toEqual([
    'sections-road@-120',
    'sections-road@-240',
    'sections-road@0',
  ])
  must(shown.meshes[0]).visible = false
  batch.update()
  expect(shownPlaces(batch)).toEqual(['sections-road@-120', 'sections-road@-240'])
})

function batchedPositions(mesh: THREE.BatchedMesh) {
  const info = (
    mesh as unknown as {
      _geometryInfo: { active: boolean; vertexStart: number; vertexCount: number }[]
    }
  )._geometryInfo
  const position = mesh.geometry.getAttribute('position')
  return info
    .filter((range) => range.active)
    .map((range) =>
      Array.from({ length: range.vertexCount }, (_, i) => position.getY(range.vertexStart + i)),
    )
}

test('a knocked post moves its vertices in the batch, and a re-gridded ground replaces its geometry', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const ground = new THREE.MeshStandardMaterial({ name: 'ground' })
  const { meshes } = section(scene, batch, 0, [ground])
  const mesh = must(meshes[0])
  batch.update()
  const position = mesh.geometry.getAttribute('position')
  position.setY(3, 7)
  position.needsUpdate = true
  batch.update()
  expect(must(batchedPositions(must(batch.drawn[0]))[0])[3]).toBe(7)
  mesh.geometry.dispose()
  const finer = strip(120, 0)
  finer.translate(0, 2, 0)
  mesh.geometry = finer
  batch.update()
  const ranges = batchedPositions(must(batch.drawn[0]))
  expect(ranges.length).toBe(1)
  expect(must(ranges[0]).every((y) => y === 2)).toBe(true)
  expect(shownPlaces(batch)).toEqual(['sections-ground@0'])
})

test('disposed sections leave the batch, and shadow casters get their own batch', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const furniture = new THREE.MeshStandardMaterial({ name: 'furniture' })
  const first = section(scene, batch, 0, [furniture])
  const second = section(scene, batch, 120, [furniture])
  must(second.meshes[0]).castShadow = true
  batch.update()
  expect(batch.drawn.length).toBe(2)
  expect(batch.drawn.map((drawn) => drawn.castShadow).sort()).toEqual([false, true])
  scene.remove(first.group)
  must(first.meshes[0]).geometry.dispose()
  batch.update()
  expect(batch.adopted).toBe(1)
  expect(shownPlaces(batch)).toEqual(['sections-furniture@-120'])
  batch.dispose()
  expect(batch.group.parent).toBeNull()
  expect(must(second.meshes[0]).layers.mask).toBe(1)
})

test('the batch grows past its first size without losing sections', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const road = new THREE.MeshStandardMaterial({ name: 'road' })
  const starts = Array.from({ length: 60 }, (_, i) => i * 120)
  for (const start of starts) section(scene, batch, start, [road])
  batch.update()
  expect(shownPlaces(batch).length).toBe(60)
  expect(must(batch.drawn[0]).maxInstanceCount).toBeGreaterThanOrEqual(60)
})

test('far along the road the batch sits near the car, so each section keeps a small offset and its own world place', () => {
  const scene = new THREE.Scene()
  scene.position.z = 12030
  const batch = new SectionBatch(scene)
  const road = new THREE.MeshStandardMaterial({ name: 'road' })
  const sections = [11880, 12000, 12120].map((start) => section(scene, batch, start, [road]))
  batch.update()
  scene.updateMatrixWorld(true)
  expect(batch.group.position.z).toBe(-12000)
  const drawn = must(batch.drawn[0])
  const matrix = new THREE.Matrix4()
  for (const [index, { meshes }] of sections.entries()) {
    drawn.getMatrixAt(index, matrix)
    expect(Math.abs(matrix.elements[14] ?? 0)).toBeLessThanOrEqual(120)
    const world = matrix.clone().premultiply(drawn.matrixWorld)
    expect(world.elements[14]).toBeCloseTo(must(meshes[0]).matrixWorld.elements[14] ?? 0, 6)
  }
})

test('sections streaming past reuse the room the old ones leave, so no step grows, moves or re-sends the others', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const road = new THREE.MeshStandardMaterial({ name: 'road' })
  const live = new Map<number, Section>()
  const retired: Section[] = []
  const ahead = 22
  const step = (first: number) => {
    for (let id = first; id < first + ahead; id++)
      if (!live.has(id)) {
        const built = section(scene, batch, id * 120, [road, road])
        for (const [index, mesh] of built.meshes.entries()) {
          const shaped = new THREE.PlaneGeometry(40, 120, 40, index ? 1 + (id % 3) : 96)
          shaped.rotateX(-Math.PI / 2)
          shaped.translate(0, 0, -60)
          mesh.geometry.dispose()
          mesh.geometry = shaped
        }
        live.set(id, built)
      }
    batch.update()
    for (const [start, built] of live)
      if (start < first) {
        scene.remove(built.group)
        retired.push(built)
        live.delete(start)
      }
    while (retired.length > 3)
      for (const mesh of retired.shift()?.meshes ?? []) mesh.geometry.dispose()
    batch.update()
  }
  step(0)
  const drawn = must(batch.drawn[0])
  const position = drawn.geometry.getAttribute('position') as THREE.BufferAttribute
  position.updateRanges.length = 0
  const sizes = drawn as unknown as { _maxVertexCount: number }
  const room = sizes._maxVertexCount
  const placeOf = (id: number) => {
    const matrix = new THREE.Matrix4()
    const internals = drawn as unknown as {
      _instanceInfo: { active: boolean; geometryIndex: number }[]
      _geometryInfo: { vertexStart: number }[]
    }
    for (const [instance, entry] of internals._instanceInfo.entries()) {
      if (!entry.active || !drawn.getVisibleAt(instance)) continue
      drawn.getMatrixAt(instance, matrix)
      if (Math.round(matrix.elements[14] ?? 0) === -id * 120)
        return must(internals._geometryInfo[entry.geometryIndex]).vertexStart
    }
    return -1
  }
  const optimize = drawn.optimize.bind(drawn)
  let compacted = 0
  drawn.optimize = () => {
    compacted++
    return optimize()
  }
  const sectionVertices = must(must(live.get(0)).meshes[0]).geometry.getAttribute('position').count
  let largest = 0
  for (let first = 1; first <= 200; first++) {
    const kept = placeOf(first + 5)
    step(first)
    expect(placeOf(first + 5)).toBe(kept)
    const sent = position.updateRanges.reduce((sum, range) => sum + range.count, 0)
    largest = Math.max(largest, sent)
    position.updateRanges.length = 0
  }
  expect(compacted).toBe(0)
  expect(sizes._maxVertexCount).toBe(room)
  expect(largest).toBeLessThanOrEqual(Math.ceil(sectionVertices * sectionBatching.headroom) * 3 * 2)
  expect(shownPlaces(batch).length).toBe(ahead * 2)
})

test('a batch is first sized for every mesh a section gives it, so two meshes per section fit without growing', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const grass = new THREE.MeshStandardMaterial({ name: 'grass' })
  for (let id = 0; id < sectionBatching.sections; id++) {
    const built = section(scene, batch, id * 120, [grass, grass])
    for (const [index, mesh] of built.meshes.entries()) {
      mesh.geometry.dispose()
      mesh.geometry = new THREE.PlaneGeometry(40, 120, index ? 120 : 8, index ? 160 : 8)
    }
  }
  const resize = THREE.BatchedMesh.prototype.setGeometrySize
  let grown = 0
  THREE.BatchedMesh.prototype.setGeometrySize = function (vertices, indices) {
    grown++
    return resize.call(this, vertices, indices)
  }
  try {
    batch.update()
  } finally {
    THREE.BatchedMesh.prototype.setGeometrySize = resize
  }
  expect(grown).toBe(0)
  expect(shownPlaces(batch).length).toBe(sectionBatching.sections * 2)
})

test('a kind whose sections vary a lot never regrows a batch while driving, and a second batch takes the overflow', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const furniture = new THREE.MeshStandardMaterial({ name: 'furniture' })
  const live = new Map<number, Section>()
  const retired: Section[] = []
  const resize = THREE.BatchedMesh.prototype.setGeometrySize
  let grown = 0
  THREE.BatchedMesh.prototype.setGeometrySize = function (vertices, indices) {
    grown++
    return resize.call(this, vertices, indices)
  }
  try {
    for (let first = 0; first <= 120; first++) {
      for (let id = first; id < first + 22; id++)
        if (!live.has(id)) {
          const built = section(scene, batch, id * 120, [furniture])
          const mesh = must(built.meshes[0])
          mesh.geometry.dispose()
          mesh.geometry = new THREE.PlaneGeometry(40, 120, 8, id % 9 === 4 ? 1200 : 40)
          live.set(id, built)
        }
      batch.update()
      for (const [start, built] of live)
        if (start < first) {
          scene.remove(built.group)
          retired.push(built)
          live.delete(start)
        }
      while (retired.length > 3)
        for (const mesh of retired.shift()?.meshes ?? []) mesh.geometry.dispose()
      batch.update()
    }
  } finally {
    THREE.BatchedMesh.prototype.setGeometrySize = resize
  }
  expect(grown).toBe(0)
  expect(batch.drawn.length).toBeGreaterThan(1)
  expect(shownPlaces(batch).length).toBe(22)
})

test('a section placed ahead of time stays hidden until it joins the scene, then only needs showing', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const road = new THREE.MeshStandardMaterial({ name: 'road' })
  const { group } = section(scene, batch, 120, [road, road])
  group.removeFromParent()
  let placements = 0
  for (const _ of batch.placeSteps(group)) placements++
  expect(placements).toBe(2)
  batch.update()
  expect(shownPlaces(batch)).toEqual([])
  const drawn = must(batch.drawn[0])
  let copies = 0
  const copy = drawn.setGeometryAt.bind(drawn)
  drawn.setGeometryAt = (...input: Parameters<typeof copy>) => {
    copies++
    return copy(...input)
  }
  scene.add(group)
  batch.update()
  expect(shownPlaces(batch)).toEqual(['sections-road@-120', 'sections-road@-120'])
  expect(copies).toBe(0)
  expect([...batch.placeSteps(group)]).toEqual([])
})

test('a section thrown away before it joined the scene gives its room back', () => {
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const road = new THREE.MeshStandardMaterial({ name: 'road' })
  const { group, meshes } = section(scene, batch, 120, [road])
  group.removeFromParent()
  for (const _ of batch.placeSteps(group));
  must(meshes[0]).geometry.dispose()
  batch.update()
  expect(batch.adopted).toBe(0)
  const used = must(batch.drawn[0]).instanceCount
  section(scene, batch, 240, [road])
  batch.update()
  expect(must(batch.drawn[0]).instanceCount).toBe(used)
  expect(shownPlaces(batch)).toEqual(['sections-road@-240'])
})

test('the quick copy into a batch leaves the same bytes and ranges as the plain batched mesh', () => {
  const material = new THREE.MeshStandardMaterial()
  const large = new THREE.SphereGeometry(3, 20, 14)
  const small = new THREE.BoxGeometry(1, 2, 3)
  large.computeBoundingSphere()
  const plain = [large.toNonIndexed(), small.toNonIndexed()]
  for (const [first, second] of [
    [large, small],
    [plain[0], plain[1]],
  ] as [THREE.BufferGeometry, THREE.BufferGeometry][]) {
    const filled = [THREE.BatchedMesh, RoomBatch].map((Kind) => {
      const batch = new Kind(4, 6000, 12000, material)
      const reserve = first.index ? 2600 : -1
      const id = batch.addGeometry(first, 2600, reserve)
      const other = batch.addGeometry(second, 300, first.index ? 300 : -1)
      batch.setGeometryAt(id, second)
      return {
        ranges: [id, other].map((at) => ({ ...batch.getGeometryRangeAt(at) })),
        spheres: [id, other].map((at) => batch.getBoundingSphereAt(at, new THREE.Sphere())),
        index: batch.geometry.index && [...batch.geometry.index.array],
        updates: batch.geometry.index?.updateRanges,
        attributes: Object.entries(batch.geometry.attributes).map(([name, attribute]) => [
          name,
          (attribute as THREE.BufferAttribute).updateRanges,
          [...attribute.array],
        ]),
      }
    })
    expect(filled[1]).toEqual(filled[0] as never)
  }
  const tight = new RoomBatch(1, 24, 36, material)
  const id = tight.addGeometry(small)
  expect(() => tight.setGeometryAt(id, large)).toThrow()
})

test('a section waits with its values until it is shown, and then every value goes in that frame', () => {
  uploads.clear()
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const road = new THREE.MeshStandardMaterial({ name: 'road' })
  const first = section(scene, batch, 0, [road])
  batch.update()
  const drawn = must(batch.drawn[0])
  const position = drawn.geometry.getAttribute('position') as THREE.BufferAttribute
  position.clearUpdateRanges()
  const { version } = position
  const { group, meshes } = section(scene, batch, 120, [road])
  group.visible = false
  for (const _ of batch.placeSteps(group));
  expect(position.version).toBe(version)
  expect(position.updateRanges).toEqual([])
  const own = must(meshes[0]).geometry
  const bytes = own.getAttribute('position').count
  expect(uploads.waiting).toBeGreaterThanOrEqual(bytes * 12)
  group.visible = true
  batch.update()
  expect(uploads.waiting).toBe(0)
  expect(position.updateRanges).toEqual(
    [{ start: drawn.getGeometryRangeAt(1)?.vertexStart as number, count: bytes }].map(
      ({ start, count }) => ({ start: start * 3, count: count * 3 }),
    ),
  )
  expect(must(first.meshes[0]).geometry.getAttribute('position').count).toBe(bytes)
})

test('kinds that vary with the land get their room at the start and none of it later', () => {
  const { varied, least } = sectionBatching
  const room = (moving: boolean, furnished = false) => {
    const scene = new THREE.Scene()
    const batch = new SectionBatch(scene)
    batch.update(moving)
    const { meshes } = section(scene, batch, 0, [new THREE.MeshStandardMaterial()])
    must(meshes[0]).geometry = new THREE.PlaneGeometry(4, 4, 30, 30)
    must(meshes[0]).castShadow = furnished
    batch.update(moving)
    const size = must(batch.drawn[0]).geometry.getAttribute('position').count
    batch.dispose()
    return size
  }
  expect(room(false)).toBe(varied.vertices)
  expect(room(false, true)).toBe(varied.vertices * varied.furnished)
  expect(room(true)).toBeLessThan(varied.vertices / 4)
  expect(room(true)).toBeGreaterThanOrEqual(least)
})

test('throwing one world away leaves the uploads of the next one waiting', () => {
  uploads.clear()
  const [old, next] = [new THREE.Scene(), new THREE.Scene()]
  const [first, second] = [new SectionBatch(old), new SectionBatch(next)]
  const road = new THREE.MeshStandardMaterial({ name: 'road' })
  const place = (scene: THREE.Scene, batch: SectionBatch) => {
    const { group } = section(scene, batch, 120, [road])
    group.visible = false
    for (const _ of batch.placeSteps(group));
    return uploads.waiting
  }
  const one = place(old, first)
  expect(place(next, second)).toBe(one * 2)
  first.dispose()
  expect(uploads.waiting).toBe(one)
  expect(uploads.courier.parent).toBe(second.group)
  second.dispose()
  expect(uploads.waiting).toBe(0)
})

test('the bounds of a batched shape are exactly those three.js measures', () => {
  const shapes = [new THREE.TorusKnotGeometry(3, 1, 40, 7), new THREE.PlaneGeometry(9, 5, 6, 4)]
  for (const shape of [...shapes, ...shapes.map((indexed) => indexed.toNonIndexed())]) {
    shape.translate(1.37, -20.11, 733.913)
    const plain = new THREE.BatchedMesh(2, 4000, 8000)
    const batch = new RoomBatch(2, 4000, 8000)
    const first = new THREE.BoxGeometry()
    for (const target of [plain, batch]) {
      target.addGeometry(shape.index ? first : first.toNonIndexed())
      target.addGeometry(shape)
    }
    const [own, known] = [new THREE.Sphere(), new THREE.Sphere()]
    for (const id of [0, 1]) {
      batch.getBoundingSphereAt(id, own)
      plain.getBoundingSphereAt(id, known)
      expect(own).toEqual(known)
      expect(batch.getBoundingBoxAt(id, new THREE.Box3())).toEqual(
        plain.getBoundingBoxAt(id, new THREE.Box3()),
      )
    }
  }
})

test('a kind that first appears while driving gets room for a few tiles, not for the whole road', () => {
  const { late, sections, headroom } = sectionBatching
  const room = (moving: boolean) => {
    const scene = new THREE.Scene()
    const batch = new SectionBatch(scene)
    batch.update(moving)
    const { meshes } = section(scene, batch, 0, [new THREE.MeshStandardMaterial()])
    const shape = new THREE.PlaneGeometry(4, 4, 99, 99).toNonIndexed()
    must(meshes[0]).geometry = shape
    batch.update(moving)
    const size = must(batch.drawn[0]).geometry.getAttribute('position').count
    batch.dispose()
    return size / Math.ceil(shape.getAttribute('position').count * headroom)
  }
  expect(room(false)).toBe(sections)
  expect(room(true)).toBe(late)
})

test('the coarse triangles of a tile reach the card together with its full ones', () => {
  uploads.clear()
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const ground = new THREE.MeshStandardMaterial({ name: 'ground' })
  section(scene, batch, 0, [ground])
  batch.update()
  const index = must(must(batch.drawn[0]).geometry.index)
  index.clearUpdateRanges()
  const { group, meshes } = section(scene, batch, 120, [ground])
  const { geometry } = must(meshes[0])
  const full = must(geometry.index).count
  geometry.userData.coarse = { index: new Uint32Array([0, 1, 2]), error: 0.1 }
  group.visible = false
  for (const _ of batch.placeSteps(group));
  group.visible = true
  batch.update()
  const start = must(must(batch.drawn[0]).getGeometryRangeAt(1)).indexStart as number
  expect(index.updateRanges).toEqual([{ start, count: full + 3 }])
  batch.dispose()
})

test('the rows of a meadow reach the card in pieces before their tile is shown', () => {
  uploads.clear()
  uploads.watch({ bufferData: () => {}, bufferSubData: () => {} } as never)
  const scene = new THREE.Scene()
  const batch = new SectionBatch(scene)
  const { group } = section(scene, batch, 0, [new THREE.MeshStandardMaterial()])
  const sown = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(),
    new THREE.MeshStandardMaterial(),
    900,
  )
  for (let index = 0; index < sown.count; index++)
    sown.setMatrixAt(index, new THREE.Matrix4().setPosition(0, 0, -index / 10))
  const meadow = finished(meadowRowSteps(sown, 0, 120, 200, 0.5))
  group.add(meadow)
  group.visible = false
  for (const _ of batch.placeSteps(group));
  const [row] = meadow.rows
  expect(meadow.rows.length).toBeGreaterThan(1)
  expect(uploads.waiting).toBeGreaterThanOrEqual(sown.count * (16 + 3) * 4)
  uploads.flush(20_000)
  expect(uploads.waiting).toBeGreaterThan(0)
  expect(must(row).mesh.instanceMatrix.updateRanges.length).toBeGreaterThan(0)
  group.visible = true
  uploads.flush(20_000)
  for (const { mesh } of meadow.rows) {
    const sent = mesh.instanceMatrix.updateRanges.reduce((sum, { count }) => sum + count, 0)
    expect(sent).toBe(mesh.count * 16)
  }
  batch.dispose()
  uploads.clear()
})
