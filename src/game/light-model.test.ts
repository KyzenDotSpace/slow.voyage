import { fullGC, heapStats } from 'bun:jsc'
import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { Boulders, plantDetail } from './boulders'
import { drawRank } from './draw-order'
import { lightened, simplifierReady } from './light-model'

await simplifierReady

const flat = () => ({ ground: 0, slope: null })
const count = (geometry: THREE.BufferGeometry) => (geometry.index?.count ?? 0) / 3

test('the light copy of a plant keeps its size with under half the triangles', () => {
  const full = new THREE.IcosahedronGeometry(1, 0)
  const round = new THREE.SphereGeometry(1, 32, 24)
  const light = lightened(round)
  expect(count(light)).toBeLessThan(count(round) / 2)
  const used = new THREE.Box3()
  const at = light.getAttribute('position')
  for (const vertex of light.index?.array ?? [])
    used.expandByPoint(new THREE.Vector3().fromBufferAttribute(at, vertex))
  expect(used.getSize(new THREE.Vector3()).y).toBeGreaterThan(1.9)
  expect(lightened(full)).toBe(full)
})

test('big things lose less shape than small ones, so none moves by more than a hand', () => {
  const round = new THREE.SphereGeometry(1, 32, 24)
  expect(count(lightened(round, 15))).toBeGreaterThan(count(lightened(round, 2)))
})

describe('plants near the road', () => {
  const plant = () => {
    const boulders = new Boulders('highlands', 'summer')
    const geometry = new THREE.SphereGeometry(1, 32, 24)
    const model = {
      parts: [{ geometry, light: lightened(geometry), material: new THREE.MeshStandardMaterial() }],
      rock: false,
      leafy: true,
      glow: 1,
      span: 1,
      base: 0,
      height: 1,
      soft: false,
      feet: [],
    }
    const internal = boulders as unknown as {
      loaded: boolean
      models: Map<unknown, unknown>
      kinds: Record<string, unknown>
    }
    internal.loaded = true
    internal.kinds = { bush: model }
    internal.models.set(model, model)
    return { boulders, model }
  }
  const at = (s: number) => ({ kind: 'bush', x: 4, s, yaw: 0, size: 1, radius: 0, rise: 1 })
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 3000)
  const sun = new THREE.DirectionalLight()
  sun.shadow.camera.right = 75
  const look = (boulders: Boulders, s: number, yaw = 0) => {
    camera.position.set(0, 2, -s)
    camera.rotation.set(0, yaw, 0)
    camera.updateMatrixWorld()
    sun.target.position.set(0, 0, -s)
    sun.position.set(-90, 110, -s - 65)
    boulders.sort(camera, sun)
  }
  const places = (mesh: THREE.InstancedMesh) =>
    Array.from(
      { length: mesh.count },
      (_, index) => -(mesh.instanceMatrix.array[index * 16 + 14] ?? 0),
    )
  const listed = (meshes: THREE.Object3D[], geometry?: THREE.BufferGeometry) =>
    (meshes as THREE.InstancedMesh[])
      .filter((mesh) => mesh.visible && (!geometry || mesh.geometry === geometry))
      .flatMap(places)
      .sort((a, b) => a - b)
  const pictured = (boulders: Boulders, geometry?: THREE.BufferGeometry) =>
    listed(boulders.pictured.children, geometry)
  const casting = (boulders: Boulders) =>
    boulders.group.children.filter((mesh) => mesh.castShadow) as THREE.InstancedMesh[]
  const shadowing = (boulders: Boulders) => listed(casting(boulders))
  const row = Array.from({ length: 80 }, (_, index) => at(index * 4))

  test('small plants are drawn after the trees that hide them, stones keep their place', () => {
    for (const rock of [false, true]) {
      const { boulders, model } = plant()
      model.rock = rock
      boulders.add([at(10)], () => ({ ground: 0, slope: { x: 0, s: 0 } }), 'near')
      look(boulders, 0)
      const drawn = [...boulders.pictured.children, ...boulders.stand([at(400)], 0)]
      expect(drawn.length).toBeGreaterThan(1)
      for (const mesh of drawn)
        expect(mesh.userData.drawRank).toBe(rock ? undefined : drawRank.herbs)
    }
    expect(drawRank.herbs).toBeGreaterThan(drawRank.wood)
    expect(drawRank.herbs).toBeLessThan(drawRank.distant)
  })

  test('every plant ahead is drawn once, in full close to the camera and light further away', () => {
    const { boulders, model } = plant()
    boulders.add(row, flat, 'near')
    const [part] = model.parts
    for (const s of [0, 100, 101, 200]) {
      look(boulders, s)
      const all = pictured(boulders)
      expect(new Set(all).size).toBe(all.length)
      for (const spot of row) if (spot.s > s + 8) expect(all).toContain(spot.s)
      for (const spot of all) expect(spot).toBeGreaterThan(s - 20)
      for (const spot of pictured(boulders, part?.geometry))
        expect(spot - s).toBeLessThan(plantDetail.reach + plantDetail.step)
    }
  })

  test('the lists are not sent again while the lens only eases a little', () => {
    const { boulders } = plant()
    boulders.add(row, flat, 'near')
    look(boulders, 100)
    const sent = () =>
      (boulders.pictured.children as THREE.InstancedMesh[]).map(
        (mesh) => mesh.instanceMatrix.version,
      )
    const before = sent()
    for (const fov of [60.2, 60.4, 60.6]) {
      camera.fov = fov
      camera.updateProjectionMatrix()
      boulders.sort(camera, sun)
    }
    expect(sent()).toEqual(before)
    camera.fov = 40
    camera.updateProjectionMatrix()
    boulders.sort(camera, sun)
    expect(sent()).not.toEqual(before)
    camera.fov = 60
    camera.updateProjectionMatrix()
  })

  test('nothing in the picture is missing after a short way or a small turn', () => {
    const { boulders } = plant()
    const field = Array.from({ length: 900 }, (_, index) => ({
      ...at(Math.floor(index / 30) * 10),
      x: (index % 30) * 6 - 87,
    }))
    boulders.add(field, flat, 'near')
    const seen = new THREE.Frustum()
    for (const yaw of [0, 0.7, 2.1, Math.PI]) {
      look(boulders, 150, yaw)
      look(boulders, 155, yaw + 0.12)
      const all = new Map<number, number>()
      for (const s of pictured(boulders)) all.set(s, (all.get(s) ?? 0) + 1)
      seen.setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
      const wanted = new Map<number, number>()
      for (const { x, s } of field)
        if (seen.intersectsSphere(new THREE.Sphere(new THREE.Vector3(x, 0, -s), 0.5)))
          wanted.set(s, (wanted.get(s) ?? 0) + 1)
      expect(wanted.size).toBeGreaterThan(0)
      for (const [s, count] of wanted) expect(all.get(s) ?? 0).toBeGreaterThanOrEqual(count)
    }
  })

  test('plants in the picture and in the shadows stay in place when the origin moves', () => {
    const { boulders } = plant()
    boulders.follow(2000)
    boulders.add([at(3010), at(3030)], flat, 'near')
    const before = boulders.anchor
    look(boulders, 3000)
    expect(pictured(boulders).map((s) => s + before)).toEqual([3010, 3030])
    boulders.follow(4000)
    expect(boulders.anchor).not.toBe(before)
    look(boulders, 3000)
    expect(pictured(boulders).map((s) => s + boulders.anchor)).toEqual([3010, 3030])
    expect(shadowing(boulders).map((s) => s + boulders.anchor)).toEqual([3010, 3030])
  })

  test('plants near and far along the road share one draw call for each look', () => {
    const { boulders } = plant()
    for (const [index, band] of (['near', 'ahead', 'behind'] as const).entries())
      boulders.add([at(20 + index * 120), at(90 + index * 120)], flat, band)
    look(boulders, 0)
    expect(pictured(boulders)).toEqual([20, 90, 140, 210, 260, 330])
    expect(boulders.pictured.children.filter((mesh) => mesh.visible)).toHaveLength(2)
  })

  test('a plant too small to have a light copy is drawn in one list', () => {
    const { boulders, model } = plant()
    const [part] = model.parts
    if (part) part.light = part.geometry
    boulders.add(row, flat, 'near')
    look(boulders, 0)
    expect(boulders.pictured.children).toHaveLength(1)
    expect(pictured(boulders).length).toBeGreaterThan(20)
  })

  test('the full plants reach 45 m from the car, not from the camera behind it', () => {
    const { boulders, model } = plant()
    boulders.add(row, flat, 'near')
    camera.position.set(0, 2, 6)
    camera.rotation.set(0, 0, 0)
    camera.updateMatrixWorld()
    boulders.sort(camera, sun, new THREE.Vector3(0, 0, 0))
    const full = pictured(boulders, model.parts[0]?.geometry)
    expect(Math.max(...full)).toBeGreaterThan(plantDetail.reach - 4)
    expect(Math.max(...full)).toBeLessThanOrEqual(plantDetail.reach)
    camera.position.set(0, 2, 0)
  })

  test('a long lens keeps the full plants further out', () => {
    const { boulders, model } = plant()
    boulders.add(row, flat, 'near')
    look(boulders, 0)
    const wide = pictured(boulders, model.parts[0]?.geometry).length
    camera.zoom = 3
    look(boulders, 0)
    expect(pictured(boulders, model.parts[0]?.geometry).length).toBeGreaterThan(wide * 2)
    camera.zoom = 1
  })

  test('taking a tile away leaves the plants of the other tiles in place', () => {
    const { boulders } = plant()
    const release = boulders.add([at(10), at(14)], flat, 'near')
    boulders.add([at(20)], flat, 'near')
    release()
    look(boulders, 0)
    expect(pictured(boulders)).toEqual([20])
  })

  test('stones prepared in small batches before an origin shift land exactly where placing them lands', () => {
    const list = Array.from({ length: 50 }, (_, index) => ({
      ...at(2900 + index * 7.3),
      yaw: index,
    }))
    const seat = (stone: { s: number }) => ({
      ground: Math.sin(stone.s),
      slope: { x: 0.2, s: -0.1 },
    })
    const matrices = (boulders: Boulders) => {
      look(boulders, 3000)
      return boulders.pictured.children.map((mesh) => {
        const { count: held, instanceMatrix } = mesh as THREE.InstancedMesh
        return Array.from(instanceMatrix.array.slice(0, held * 16))
      })
    }
    const direct = plant().boulders
    direct.follow(3000)
    direct.add(list, seat, 'near')
    const early = plant().boulders
    const steps = early.prepareSteps(list, seat, 8)
    let slices = 0
    let step = steps.next()
    for (; !step.done; step = steps.next()) slices++
    expect(slices).toBe(7)
    early.follow(3000)
    early.show(step.value, 'near')
    expect(matrices(early)).toEqual(matrices(direct))
    expect(matrices(early).flat().length).toBeGreaterThan(160)
  })

  const probe = new THREE.CubeCamera(0.4, 1400, new THREE.WebGLCubeRenderTarget(8))
  probe.coordinateSystem = THREE.WebGLCoordinateSystem
  probe.updateCoordinateSystem()
  const faces = probe.children as THREE.PerspectiveCamera[]
  const mirroredIn = (boulders: Boulders, face: THREE.PerspectiveCamera, along = 0) => {
    boulders.reflect(face, along)
    return listed(boulders.mirrored.children)
  }
  const around = (s: number, along = 0) => {
    probe.position.set(0, 1, along - s)
    probe.updateMatrixWorld(true)
  }

  test('the reflection has the small plants within 40 m on every side, in their light copies', () => {
    const { boulders, model } = plant()
    boulders.add(row, flat, 'near')
    look(boulders, 160)
    around(160)
    const seen = faces.flatMap((face) => mirroredIn(boulders, face))
    for (const { s } of row) {
      const away = Math.hypot(4, s - 160)
      if (away < plantDetail.mirror.small) expect(seen).toContain(s)
      if (away > plantDetail.mirror.small + plantDetail.step + 2) expect(seen).not.toContain(s)
    }
    expect(listed(boulders.mirrored.children, model.parts[0]?.geometry)).toHaveLength(0)
    expect(boulders.mirrored.visible).toBe(false)
  })

  test('each side of the reflection draws only what it can see', () => {
    const { boulders } = plant()
    boulders.add(row, flat, 'near')
    around(160)
    const [, , up, down, , front] = faces
    const ahead = mirroredIn(boulders, front as THREE.PerspectiveCamera)
    expect(ahead.length).toBeGreaterThan(3)
    for (const s of ahead) expect(s).toBeGreaterThan(160 - 4)
    expect(mirroredIn(boulders, up as THREE.PerspectiveCamera).length).toBeLessThan(ahead.length)
    expect(mirroredIn(boulders, down as THREE.PerspectiveCamera).length).toBeLessThan(ahead.length)
  })

  test('big things stay in the reflection further out than small ones, and the origin does not move them', () => {
    const { boulders } = plant()
    const big = { ...at(250), size: 3 }
    boulders.add([at(250), big, at(185)], flat, 'near')
    boulders.follow(4000)
    const along = 2048
    around(160, along)
    const seen = faces.flatMap((face) => mirroredIn(boulders, face, along))
    expect([...new Set(seen)].map((s) => s + boulders.anchor).sort((a, b) => a - b)).toEqual([
      185, 250,
    ])
  })

  test('reflecting the plants every frame makes no new objects', () => {
    const { boulders } = plant()
    boulders.add(row, flat, 'near')
    around(160)
    const count = () => {
      let total = 0
      for (const value of Object.values(heapStats().objectTypeCounts)) total += value
      return total
    }
    const made = (frame: (face: THREE.PerspectiveCamera) => void) => {
      const each = () => {
        for (let side = 0; side < faces.length; side++)
          frame(faces[side] as THREE.PerspectiveCamera)
      }
      for (let index = 0; index < 300; index++) each()
      fullGC()
      const before = count()
      for (let index = 0; index < 300; index++) each()
      return count() - before
    }
    const idle = made(() => {})
    const reflecting = made((face) => boulders.reflect(face, 0))
    expect((reflecting - idle) / 300).toBeLessThan(0.1)
  })

  test('lists are sent less often than every frame, and what was sent always matches them', () => {
    const { boulders } = plant()
    const field = Array.from({ length: 900 }, (_, index) => ({
      ...at(Math.floor(index / 30) * 14),
      x: (index % 30) * 6 - 87,
    }))
    boulders.add(field, flat, 'near')
    const sent = new Map<THREE.InstancedBufferAttribute, { copy: Float32Array; version: number }>()
    const meshes = () =>
      [
        ...boulders.pictured.children,
        ...boulders.mirrored.children,
        ...casting(boulders),
      ] as THREE.InstancedMesh[]
    let bytes = 0
    let whole = 0
    const upload = () => {
      for (const mesh of meshes()) {
        if (!mesh.visible) continue
        whole += mesh.count * 64
        const matrices = mesh.instanceMatrix
        const known = sent.get(matrices)
        if (!known) {
          sent.set(matrices, { copy: Float32Array.from(matrices.array), version: matrices.version })
          matrices.clearUpdateRanges()
          continue
        }
        if (known.version === matrices.version) continue
        known.version = matrices.version
        if (matrices.updateRanges.length === 0) {
          known.copy.set(matrices.array)
          bytes += matrices.array.length * 4
        }
        for (const { start, count } of matrices.updateRanges) {
          known.copy.set(matrices.array.subarray(start, start + count), start)
          bytes += count * 4
        }
        matrices.clearUpdateRanges()
      }
    }
    for (let step = 0; step < 160; step++) {
      const s = step * 2.5
      camera.fov = 60 + Math.sin(step * 0.3) * 0.4
      camera.updateProjectionMatrix()
      look(boulders, s, Math.sin(step * 0.05) * 0.6)
      around(s)
      for (const face of faces) boulders.reflect(face, 0)
      upload()
      for (const mesh of meshes()) {
        if (!mesh.visible) continue
        const end = mesh.count * 16
        const known = sent.get(mesh.instanceMatrix)
        expect(Array.from(known?.copy.subarray(0, end) ?? [])).toEqual(
          Array.from(mesh.instanceMatrix.array.subarray(0, end)),
        )
      }
    }
    camera.fov = 60
    camera.updateProjectionMatrix()
    expect(bytes).toBeLessThan(whole * 0.5)
  })

  test('a short way forward sends only the plants that came or went, and the rest keep their slots', () => {
    const { boulders } = plant()
    const release = boulders.add(row.slice(0, 20), flat, 'near')
    boulders.add(row.slice(20), flat, 'near')
    const lists = () =>
      [...boulders.pictured.children, ...casting(boulders)].filter(
        (mesh) => mesh.visible,
      ) as THREE.InstancedMesh[]
    const spots = () => new Map(lists().map((mesh) => [mesh, places(mesh)]))
    look(boulders, 40)
    let before = spots()
    let moved = 0
    let sent = 0
    let all = 0
    for (let s = 47; s < 260; s += 7) {
      for (const mesh of lists()) mesh.instanceMatrix.onUploadCallback()
      if (s === 159) release()
      look(boulders, s)
      const now = spots()
      for (const [mesh, held] of now) {
        const known = before.get(mesh) ?? []
        const gone = known.filter((spot) => !held.includes(spot)).length
        const come = held.filter((spot) => !known.includes(spot)).length
        const changed = held.filter((spot, index) => known[index] !== spot).length
        expect(new Set(held).size).toBe(held.length)
        expect(changed).toBeLessThanOrEqual(Math.max(gone, come))
        moved += changed
        for (const range of mesh.instanceMatrix.updateRanges) sent += range.count / 16
        all += held.length
      }
      before = now
    }
    expect(moved).toBeGreaterThan(20)
    expect(sent).toBeLessThan(all * 0.3)
  })

  test('each side of the reflection keeps its own list, so a second look sends nothing', () => {
    const { boulders } = plant()
    boulders.add(row, flat, 'near')
    around(160)
    const versions = () =>
      (boulders.mirrored.children as THREE.InstancedMesh[]).map(
        (mesh) => mesh.instanceMatrix.version,
      )
    const first = faces.map((face) => mirroredIn(boulders, face))
    const before = versions()
    expect(faces.map((face) => mirroredIn(boulders, face))).toEqual(first)
    expect(versions()).toEqual(before)
  })

  test('loose stones send only the stones that changed', () => {
    const { boulders } = plant()
    const release = boulders.add(row.slice(0, 3), flat, 'loose')
    boulders.add(row.slice(3, 30), flat, 'loose')
    const [mesh] = boulders.group.children.filter(
      (part) => part instanceof THREE.InstancedMesh && !part.castShadow,
    ) as THREE.InstancedMesh[]
    const sent = () => {
      const ranges = mesh?.instanceMatrix.updateRanges ?? []
      const total = ranges.reduce((sum, range) => sum + range.count / 16, 0)
      mesh?.instanceMatrix.onUploadCallback()
      return total
    }
    sent()
    release()
    expect(mesh?.count).toBe(27)
    expect(places(mesh as THREE.InstancedMesh).sort((a, b) => a - b)).toEqual(
      row.slice(3, 30).map(({ s }) => s),
    )
    expect(sent()).toBe(3)
  })

  test('shadows come from light copies, behind the camera too, but not from outside the shadow map', () => {
    const { boulders, model } = plant()
    boulders.add(row, flat, 'near')
    look(boulders, 160)
    const cast = shadowing(boulders)
    for (const { s } of row) if (Math.abs(s - 160) < 75) expect(cast).toContain(s)
    expect(cast.length).toBeLessThan(row.length * 0.8)
    for (const mesh of casting(boulders)) {
      expect(mesh.geometry).toBe(model.parts[0]?.light as THREE.BufferGeometry)
      expect(mesh.layers.test(camera.layers)).toBe(false)
    }
  })
})
