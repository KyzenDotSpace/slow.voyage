import { describe, expect, spyOn, test } from 'bun:test'
import * as THREE from 'three'
import { BufferSwap } from './buffer-swap'
import { drawRank, rankOf } from './draw-order'
import { atlasShift, plantPose } from './foliage'
import { groundLayout } from './ground-grid'
import { landscapeProfiles } from './landscapes'
import { fadedMaterial } from './lod-fade'
import { isShrub, roadsidePlanting, treeVariants } from './roadside-planting'
import { shadowLayer } from './shadow-layer'
import { finished } from './steps'
import { vergeThicket } from './thicket'
import {
  bandOf,
  depthOf,
  gridSteps,
  type PoolPass,
  passLayer,
  placeOf,
  reachOf,
  readSteps,
  shadeSteps,
  spans,
  TreePool,
  treePooling,
  viewBands,
} from './tree-pool'
import { uploadPace, uploads } from './upload-desk'
import { defaults, random, World } from './world'

const tileLength = 120

function stand(seed: number) {
  const scene = new THREE.Scene()
  scene.position.z = 3000
  const shapes = [new THREE.ConeGeometry(2, 9, 6), new THREE.SphereGeometry(1.6, 6, 4)]
  const leaves = new THREE.MeshStandardMaterial()
  const depth = new THREE.MeshDepthMaterial()
  const pool = new TreePool(scene)
  const rng = random(seed)
  const tiles: THREE.Group[] = []
  const sources: THREE.InstancedMesh[] = []
  const pose = new THREE.Object3D()
  for (let id = 20; id < 30; id++) {
    const group = new THREE.Group()
    group.position.z = -id * tileLength
    for (const shape of shapes) {
      const mesh = new THREE.InstancedMesh(shape, leaves, 40)
      for (let index = 0; index < 40; index++) {
        pose.position.set((rng() - 0.5) * 300, rng() * 6, -rng() * tileLength)
        pose.rotation.set(0, rng() * 6.28, 0)
        pose.scale.set(0.6 + rng(), 0.6 + rng() * 1.4, 0.6 + rng())
        pose.updateMatrix()
        mesh.setMatrixAt(index, pose.matrix)
        mesh.setColorAt(index, new THREE.Color(rng(), rng(), rng()))
      }
      mesh.castShadow = id === 24 || id === 25
      mesh.customDepthMaterial = depth
      group.add(mesh)
      pool.adopt(mesh)
      sources.push(mesh)
    }
    scene.add(group)
    tiles.push(group)
  }
  const camera = new THREE.PerspectiveCamera(68, 1.7, 0.1, 3600)
  camera.position.set(4, 3, -24.5 * tileLength + 3000)
  camera.lookAt(10, 2, -27 * tileLength + 3000)
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  sun.shadow.camera.left = sun.shadow.camera.bottom = -75
  sun.shadow.camera.right = sun.shadow.camera.top = 75
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 350
  sun.shadow.camera.updateProjectionMatrix()
  sun.target.position.set(4, 0, -24.5 * tileLength)
  sun.position.copy(sun.target.position).add(new THREE.Vector3(60, 180, 40))
  scene.add(sun, sun.target)
  scene.updateMatrixWorld(true)
  return { scene, pool, sources, tiles, camera, sun, shapes }
}

interface Placed {
  world: THREE.Matrix4
  local: THREE.Vector3
  shift: THREE.Vector2
  color: THREE.Color | null
}

function drawn(pool: TreePool, pass: PoolPass) {
  const out: Placed[] = []
  for (const mesh of pool.meshes(pass)) {
    mesh.updateMatrixWorld(true)
    const shift = mesh.geometry.getAttribute('treeShift') as THREE.InstancedBufferAttribute
    for (let index = 0; index < mesh.count; index++) {
      const matrix = new THREE.Matrix4()
      mesh.getMatrixAt(index, matrix)
      const color = mesh.instanceColor ? new THREE.Color() : null
      if (color) mesh.getColorAt(index, color)
      out.push({
        world: matrix.clone().premultiply(mesh.matrixWorld),
        local: new THREE.Vector3().setFromMatrixPosition(matrix),
        shift: new THREE.Vector2(shift.getX(index), shift.getY(index)),
        color,
      })
    }
  }
  return out
}

function receiver() {
  const copies = new Map<THREE.BufferAttribute, { version: number; values: Float32Array }>()
  return (pool: TreePool, passes: readonly PoolPass[]) => {
    const sent = { values: 0, whole: 0 }
    for (const mesh of passes.flatMap((pass) => pool.meshes(pass)))
      for (const attribute of [
        mesh.instanceMatrix,
        mesh.instanceColor,
        mesh.geometry.getAttribute('treeShift'),
        mesh.geometry.getAttribute('atlasShift'),
      ]) {
        if (!(attribute instanceof THREE.InstancedBufferAttribute)) continue
        const known = copies.get(attribute)
        const values = attribute.array as Float32Array
        const end = mesh.count * attribute.itemSize
        if (!known) copies.set(attribute, { version: attribute.version, values: values.slice() })
        else if (known.version !== attribute.version) {
          known.version = attribute.version
          sent.whole += end
          for (const { start, count } of attribute.updateRanges) {
            known.values.set(values.subarray(start, start + count), start)
            sent.values += count
          }
        }
        if (attribute.updateRanges.length) attribute.onUploadCallback()
        expect(copies.get(attribute)?.values.subarray(0, end)).toEqual(values.subarray(0, end))
      }
    return sent
  }
}

function planted(sources: THREE.InstancedMesh[]) {
  return sources.flatMap((mesh) => {
    mesh.updateMatrixWorld(true)
    return Array.from({ length: mesh.count }, (_, index) => {
      const matrix = new THREE.Matrix4()
      mesh.getMatrixAt(index, matrix)
      const color = new THREE.Color()
      mesh.getColorAt(index, color)
      const sphere = (mesh.geometry.boundingSphere as THREE.Sphere).clone()
      return {
        mesh,
        world: matrix.clone().premultiply(mesh.matrixWorld),
        local: new THREE.Vector3().setFromMatrixPosition(matrix),
        color,
        sphere: sphere.applyMatrix4(matrix.clone().premultiply(mesh.matrixWorld)),
      }
    })
  })
}

function found(list: Placed[], world: THREE.Matrix4) {
  return list.find((item) =>
    item.world.elements.every(
      (value, index) => Math.abs(value - (world.elements[index] ?? 0)) < 1e-3,
    ),
  )
}

function frustumOf(camera: THREE.Camera) {
  camera.updateMatrixWorld()
  return new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
}

function shades(
  { sphere, world }: { sphere: THREE.Sphere; world: THREE.Matrix4 },
  sun: THREE.DirectionalLight,
  seen: THREE.Frustum,
) {
  const away = sun.target.position.clone().sub(sun.position).normalize()
  const foot = new THREE.Vector3().setFromMatrixPosition(world)
  for (const from of [foot, sphere.center])
    for (let along = 0; along < 200; along += 1)
      if (seen.containsPoint(from.clone().addScaledVector(away, along))) return true
  return false
}

describe('pooled roadside trees', () => {
  test('trees whose cells were read while their tile was built are drawn the same and not read again', () => {
    const { scene, pool, sources, camera, sun } = stand(11)
    const ready = new TreePool(scene)
    for (const mesh of sources) ready.adopt(mesh, null, finished(readSteps(mesh, 30)))
    const reads = sources.map((mesh) => spyOn(mesh, 'getMatrixAt'))
    ready.update(camera, sun)
    for (const read of reads) expect(read).not.toHaveBeenCalled()
    pool.update(camera, sun)
    scene.updateMatrixWorld(true)
    for (const pass of ['view', 'mirror', 'shade'] as const) {
      const trees = drawn(ready, pass)
      const same = drawn(pool, pass)
      expect(trees.length).toBeGreaterThan(0)
      expect(trees).toHaveLength(same.length)
      for (const { world } of trees) expect(found(same, world)).toBeDefined()
    }
  })

  test('each tree kind is drawn once per pass instead of once per section', () => {
    const { pool, camera, sun, shapes } = stand(11)
    pool.update(camera, sun)
    for (const pass of ['mirror', 'shade'] as const)
      expect(pool.meshes(pass)).toHaveLength(shapes.length)
    for (const band of viewBands.names)
      expect(pool.shelf(band).length).toBeLessThanOrEqual(shapes.length)
    for (const pass of ['view', 'mirror', 'shade'] as const) {
      expect(pool.meshes(pass).length).toBeGreaterThan(0)
      for (const mesh of pool.meshes(pass)) expect(mesh.layers.mask).toBe(1 << passLayer[pass])
    }
    for (const mesh of pool.meshes('shade')) expect(mesh.castShadow).toBe(true)
    for (const mesh of [...pool.meshes('view'), ...pool.meshes('mirror')])
      expect(mesh.castShadow).toBe(false)
  })

  test('shrub stems are drawn for the eye only, not in the reflection or the shadow map', () => {
    const { pool, camera, sun, shapes } = stand(7)
    for (const shape of shapes) shape.userData.leaves = 12
    pool.update(camera, sun)
    for (const mesh of pool.meshes('view'))
      expect(mesh.geometry.drawRange.count).toBe(Number.POSITIVE_INFINITY)
    for (const pass of ['mirror', 'shade'] as const) {
      expect(pool.meshes(pass).length).toBeGreaterThan(0)
      for (const mesh of pool.meshes(pass)) expect(mesh.geometry.drawRange.count).toBe(12)
    }
  })

  test('the sections stop drawing their own trees in every pass', () => {
    const { pool, sources, camera, sun } = stand(12)
    pool.update(camera, sun)
    for (const mesh of sources) expect(mesh.layers.mask).toBe(0)
    expect(treePooling.viewLayer).not.toBe(treePooling.mirrorLayer)
  })

  test('the reflection keeps every tree in the same place with the same colour', () => {
    const { pool, sources, camera, sun } = stand(13)
    pool.update(camera, sun)
    const pooled = drawn(pool, 'mirror')
    const trees = planted(sources)
    expect(pooled).toHaveLength(trees.length)
    for (const tree of trees) {
      const match = found(pooled, tree.world)
      expect(match).toBeDefined()
      expect(match?.color?.getHex()).toBe(tree.color.getHex())
    }
  })

  test('no tree the camera can see is missing from the picture', () => {
    for (const seed of [14, 15, 16]) {
      const { pool, sources, camera, sun } = stand(seed)
      pool.update(camera, sun)
      const pooled = drawn(pool, 'view')
      const seen = frustumOf(camera)
      const trees = planted(sources)
      const wanted = trees.filter((tree) => seen.intersectsSphere(tree.sphere))
      expect(wanted.length).toBeGreaterThan(20)
      for (const tree of wanted) expect(found(pooled, tree.world)).toBeDefined()
      expect(pooled.length).toBeLessThan(trees.length * 0.75)
    }
  })

  test('only the sections that cast shadows today reach the shadow map, and only inside its area', () => {
    const { pool, sources, camera, sun } = stand(17)
    pool.update(camera, sun)
    const pooled = drawn(pool, 'shade')
    const area = frustumOf(sun.shadow.camera)
    const seen = frustumOf(camera)
    const trees = planted(sources)
    let shading = 0
    for (const tree of trees) {
      const present = found(pooled, tree.world) !== undefined
      if (!tree.mesh.castShadow) expect(present).toBe(false)
      else if (area.containsPoint(tree.sphere.center) && shades(tree, sun, seen)) {
        shading++
        expect(present).toBe(true)
      }
    }
    const casting = trees.filter((tree) => tree.mesh.castShadow).length
    expect(shading).toBeGreaterThan(5)
    expect(pooled.length).toBeLessThan(casting)
  })

  test('a caster leaves the shadow map only while its shadow is out of the picture', () => {
    const { pool, sources, camera, sun } = stand(23)
    pool.update(camera, sun)
    const trees = planted(sources).filter((tree) => tree.mesh.castShadow)
    let left = 0
    let total = 0
    for (let frame = 0; frame < 10; frame++) {
      camera.position.z -= 100 / 3.6 / 60
      camera.rotation.y += 0.02
      sun.target.position.z -= 100 / 3.6 / 60
      sun.position.z -= 100 / 3.6 / 60
      sun.updateMatrixWorld(true)
      sun.target.updateMatrixWorld(true)
      pool.update(camera, sun)
      const pooled = drawn(pool, 'shade')
      const area = frustumOf(sun.shadow.camera)
      const seen = frustumOf(camera)
      for (const tree of trees) {
        if (!area.containsPoint(tree.sphere.center)) continue
        total++
        const present = found(pooled, tree.world) !== undefined
        if (!present) left++
        if (shades(tree, sun, seen)) expect(present).toBe(true)
      }
    }
    expect(left).toBeGreaterThan(total * 0.15)
  })

  test('trees of the open ground share the shadow draws of the roadside and leave them when hidden', () => {
    const { scene, pool, sources, camera, sun, shapes } = stand(31)
    pool.update(camera, sun)
    const before = pool.meshes('shade').length
    const roadside = drawn(pool, 'shade').length
    const views = drawn(pool, 'view').length
    const outer = new THREE.Group()
    const inner = new THREE.Group()
    inner.position.z = -24.5 * tileLength
    const crowns = new THREE.InstancedMesh(
      shapes[0] as THREE.BufferGeometry,
      sources[0]?.material as THREE.Material,
      3,
    )
    crowns.customDepthMaterial = sources[0]?.customDepthMaterial
    for (let index = 0; index < 3; index++)
      crowns.setMatrixAt(index, new THREE.Matrix4().makeTranslation(6 + index, 0, -12))
    inner.add(crowns)
    outer.add(inner)
    scene.add(outer)
    scene.updateMatrixWorld(true)
    const at = placeOf(crowns, true)
    pool.adoptCrown(
      crowns,
      finished(gridSteps(crowns, at, 80)),
      finished(shadeSteps(crowns, at, 80)),
    )
    pool.update(camera, sun)
    expect(crowns.castShadow).toBe(false)
    expect(crowns.layers.mask).toBe(1 << treePooling.mirrorLayer)
    expect(pool.meshes('shade')).toHaveLength(before)
    expect(drawn(pool, 'view')).toHaveLength(views + 3)
    const pooled = drawn(pool, 'shade')
    expect(pooled).toHaveLength(roadside + 3)
    for (const tree of planted([crowns])) {
      const match = found(pooled, tree.world)
      expect(match).toBeDefined()
      expect((match?.local.x ?? 0) + (match?.shift.x ?? 0)).toBeCloseTo(tree.local.x, 3)
      expect((match?.local.z ?? 0) + (match?.shift.y ?? 0)).toBeCloseTo(tree.local.z, 3)
    }
    outer.visible = false
    pool.update(camera, sun)
    expect(drawn(pool, 'shade')).toHaveLength(roadside)
    outer.visible = true
    crowns.dispose()
    pool.update(camera, sun)
    expect(drawn(pool, 'shade')).toHaveLength(roadside)
  })

  test('wind sway and leaf tint keep reading the position inside the section', () => {
    const { pool, sources, camera, sun } = stand(18)
    pool.update(camera, sun)
    for (const pass of ['view', 'mirror', 'shade'] as const) {
      const pooled = drawn(pool, pass)
      for (const tree of planted(sources)) {
        const match = found(pooled, tree.world)
        if (!match) continue
        expect(match.local.x + match.shift.x).toBeCloseTo(tree.local.x, 3)
        expect(match.local.z + match.shift.y).toBeCloseTo(tree.local.z, 3)
      }
    }
  })

  test('a flattened bush, a section leaving and a section returning all reach the pools', () => {
    const { scene, pool, sources, tiles, camera, sun } = stand(19)
    pool.update(camera, sun)
    const mesh = sources[0] as THREE.InstancedMesh
    const matrix = new THREE.Matrix4()
    mesh.getMatrixAt(3, matrix)
    matrix.scale(new THREE.Vector3(1.2, 0.16, 1.2))
    mesh.setMatrixAt(3, matrix)
    mesh.instanceMatrix.needsUpdate = true
    pool.update(camera, sun)
    mesh.updateMatrixWorld(true)
    expect(found(drawn(pool, 'mirror'), matrix.clone().premultiply(mesh.matrixWorld))).toBeDefined()
    const total = planted(sources).length
    const gone = tiles[0] as THREE.Group
    scene.remove(gone)
    pool.update(camera, sun)
    expect(drawn(pool, 'mirror')).toHaveLength(total - 80)
    scene.add(gone)
    pool.update(camera, sun)
    expect(drawn(pool, 'mirror')).toHaveLength(total)
    for (const child of gone.children) (child as THREE.InstancedMesh).dispose()
    scene.remove(gone)
    pool.update(camera, sun)
    expect(pool.adopted).toBe(sources.length - 2)
  })

  test('as the view moves, the pools hold exactly what a fresh pool would draw and rewrite only the trees that came or went', () => {
    const { scene, pool, sources, camera, sun } = stand(21)
    const written = (pass: PoolPass) => {
      let count = 0
      for (const mesh of pool.meshes(pass)) {
        for (const range of mesh.instanceMatrix.updateRanges) count += range.count / 16
        mesh.instanceMatrix.clearUpdateRanges()
      }
      return count
    }
    pool.update(camera, sun)
    for (const pass of ['view', 'shade'] as const) written(pass)
    let rewritten = 0
    let repacked = 0
    for (let step = 1; step <= 24; step++) {
      camera.position.z -= 9
      camera.rotation.y += Math.sin(step) * 0.12
      camera.updateMatrixWorld()
      pool.update(camera, sun)
      const fresh = new TreePool(scene)
      for (const mesh of sources) fresh.adopt(mesh)
      fresh.update(camera, sun)
      scene.updateMatrixWorld(true)
      for (const pass of ['view', 'shade'] as const) {
        const now = drawn(pool, pass)
        const wanted = drawn(fresh, pass)
        expect(now).toHaveLength(wanted.length)
        for (const tree of wanted) expect(found(now, tree.world)).toBeDefined()
        rewritten += written(pass)
        repacked += wanted.length
      }
      fresh.dispose()
    }
    expect(repacked).toBeGreaterThan(500)
    expect(rewritten).toBeLessThan(repacked * 0.4)
  })

  test('a flattened bush sends itself and no other tree', () => {
    const { pool, sources, camera, sun } = stand(22)
    pool.update(camera, sun)
    for (const mesh of pool.meshes('mirror')) mesh.instanceMatrix.onUploadCallback()
    const mesh = sources[0] as THREE.InstancedMesh
    const matrix = new THREE.Matrix4()
    mesh.getMatrixAt(3, matrix)
    matrix.elements[5] *= 0.9
    mesh.setMatrixAt(3, matrix)
    mesh.instanceMatrix.needsUpdate = true
    pool.update(camera, sun)
    const sent = pool.meshes('mirror').flatMap((each) => each.instanceMatrix.updateRanges)
    expect(sent.map((range) => range.count)).toEqual([16])
    mesh.updateMatrixWorld(true)
    expect(found(drawn(pool, 'mirror'), matrix.clone().premultiply(mesh.matrixWorld))).toBeDefined()
  })

  test('what was sent to the graphics card always matches the trees being drawn', () => {
    const { scene, pool, tiles, camera, sun } = stand(23)
    const receive = receiver()
    for (let step = 0; step < 40; step++) {
      camera.position.z -= 6
      camera.rotation.y += Math.sin(step) * 0.2
      const tile = tiles[step % tiles.length] as THREE.Group
      if (tile.parent) scene.remove(tile)
      else scene.add(tile)
      pool.update(camera, sun)
      receive(pool, ['view', 'mirror', 'shade'])
    }
  })

  test('the changed slots go up as a few merged ranges, joined across the smallest gaps when they are too scattered', () => {
    expect(spans([], 4)).toEqual([])
    expect(spans([9, 3, 4, 5, 10, 4], 4)).toEqual([
      [3, 3],
      [9, 2],
    ])
    expect(spans([1, 9, 12, 20, 40], 3)).toEqual([
      [1, 1],
      [9, 12],
      [40, 1],
    ])
  })

  test('without a sun shadow nothing is drawn into the shadow map', () => {
    const { pool, camera, sun } = stand(20)
    sun.castShadow = false
    pool.update(camera, sun)
    expect(drawn(pool, 'shade')).toHaveLength(0)
  })

  test('the depth of a box is its nearest point along the view', () => {
    const box = new THREE.Box3(new THREE.Vector3(-4, 0, -120), new THREE.Vector3(6, 9, -90))
    const eye = new THREE.Vector3(1, 2, 10)
    const forward = new THREE.Vector3(0.6, -0.1, -0.8).normalize()
    let nearest = Number.POSITIVE_INFINITY
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z])
          nearest = Math.min(nearest, new THREE.Vector3(x, y, z).sub(eye).dot(forward))
    expect(depthOf(box, eye, forward)).toBeCloseTo(nearest, 9)
  })
})

const cardIndices = 54
const shrubIndices = 30
const fullIndices = [162, 168, 48, 48, 168, 144]

function shape(indices: number) {
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  geometry.setIndex(Array.from({ length: indices }, (_, index) => index % 24))
  return geometry
}

function forest(thin = true) {
  const world = new World({ ...defaults, landscape: 'forest', seed: 42 })
  const scene = new THREE.Scene()
  scene.position.z = 1024
  const leaves = new THREE.MeshStandardMaterial()
  const pool = new TreePool(scene)
  const full = fullIndices.map(shape)
  const card = shape(cardIndices)
  const shrubs = [shape(shrubIndices), shape(shrubIndices)]
  const pose = new THREE.Object3D()
  const planted: { mesh: THREE.InstancedMesh; low: boolean }[] = []
  for (let id = 4; id < 21; id++) {
    const start = id * groundLayout.tileLength
    const { plants } = roadsidePlanting(world, id, random(id * 7 + 1), false)
    const thicket = vergeThicket(
      world,
      start,
      groundLayout.tileLength,
      landscapeProfiles.forest.roadside.thicket ?? 0,
    )
    const group = new THREE.Group()
    group.position.z = -start
    for (let variant = 0; variant < treeVariants; variant++) {
      const sown = [...plants, ...thicket].filter((plant) => plant.variant === variant)
      if (!sown.length) continue
      const mesh = new THREE.InstancedMesh(full[variant], leaves, sown.length)
      for (const [index, plant] of sown.entries()) {
        pose.position.set(plant.x, world.height(plant.x, plant.s), start - plant.s)
        mesh.setMatrixAt(
          index,
          plantPose(pose, plant.x, plant.s, plant.yaw, plant.width, plant.height),
        )
        mesh.setColorAt(index, new THREE.Color(1, 1, 1))
      }
      const low = isShrub(variant)
      const [across = 0, up = 0] = atlasShift(variant)
      pool.adopt(
        mesh,
        !thin
          ? null
          : low
            ? { geometry: shrubs[variant - 2] as THREE.BufferGeometry, low }
            : { geometry: card, tile: [across, up] },
      )
      planted.push({ mesh, low })
      group.add(mesh)
    }
    scene.add(group)
  }
  const road = world.road(600)
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
  camera.position.set(road.x, road.y + 3.2, 1024 - 594)
  camera.rotation.set(0, road.yaw, 0)
  const sun = new THREE.DirectionalLight()
  scene.updateMatrixWorld(true)
  const spent = (pass: PoolPass) =>
    pool.meshes(pass).reduce(
      (sum, mesh) => {
        sum.instances += mesh.count
        sum.indices += mesh.count * (mesh.geometry.index?.count ?? 0)
        sum.draws += mesh.count ? 1 : 0
        return sum
      },
      { instances: 0, indices: 0, draws: 0 },
    )
  return { pool, camera, sun, spent, planted }
}

describe('far roadside trees', () => {
  test('a forest view spends under half the triangles and drops no tree', () => {
    const before = forest(false)
    before.pool.update(before.camera, before.sun)
    const whole = before.spent('view')
    const { pool, camera, sun, spent } = forest()
    pool.update(camera, sun)
    const near = spent('view')
    const far = spent('far')
    expect(near.instances + far.instances).toBe(whole.instances)
    for (const band of viewBands.names) {
      expect(before.pool.shelf(band).length).toBeLessThanOrEqual(6)
      expect(pool.shelf(band).length).toBeLessThanOrEqual(6)
    }
    expect(whole.draws).toBeLessThanOrEqual(6 * viewBands.names.length)
    expect(far.draws).toBe(3)
    pool.update(camera, sun, 900)
    const kept = spent('far')
    expect(whole.instances).toBeGreaterThan(7000)
    expect(whole.indices).toBeGreaterThan(400000)
    expect(kept.instances + near.instances).toBeLessThan(4200)
    expect(kept.indices + near.indices).toBeLessThan(175000)
  })

  test('fog takes only bushes, and only those wholly beyond it', () => {
    const { pool, camera, sun, planted } = forest()
    pool.update(camera, sun)
    const all = drawn(pool, 'far')
    pool.update(camera, sun, 900)
    const kept = drawn(pool, 'far')
    expect(kept.length).toBeLessThan(all.length)
    const forward = camera.getWorldDirection(new THREE.Vector3())
    const depth = (world: THREE.Matrix4) =>
      new THREE.Vector3().setFromMatrixPosition(world).sub(camera.position).dot(forward)
    const deepest = Math.max(...kept.map((tree) => depth(tree.world)))
    expect(deepest).toBeGreaterThan(950)
    const close = all.filter((tree) => depth(tree.world) < 900)
    const held = kept.filter((tree) => depth(tree.world) < 900)
    expect(held).toHaveLength(close.length)
    expect(planted.some(({ low }) => low)).toBe(true)
  })

  test('nothing nearer than the changeover is drawn light, and zooming in moves it out', () => {
    const { pool, camera, sun } = forest()
    const forward = camera.getWorldDirection(new THREE.Vector3())
    const nearest = () =>
      Math.min(
        ...drawn(pool, 'far').map((tree) =>
          new THREE.Vector3().setFromMatrixPosition(tree.world).sub(camera.position).dot(forward),
        ),
      )
    pool.update(camera, sun)
    expect(nearest()).toBeGreaterThan(treePooling.far)
    camera.fov = 30
    camera.updateProjectionMatrix()
    pool.update(camera, sun)
    expect(nearest()).toBeGreaterThan(treePooling.far * 2)
  })

  test('each far tree reads its own picture and keeps its place in the wind', () => {
    const { pool, camera, sun } = forest()
    pool.update(camera, sun)
    for (let step = 0; step < 6; step++) {
      camera.position.z -= 40
      camera.updateMatrixWorld()
      pool.update(camera, sun)
    }
    const wanted = new Set([0, 1, 4, 5].map((variant) => atlasShift(variant).join('/')))
    const seen = new Set<string>()
    for (const mesh of pool.meshes('far')) {
      const tile = mesh.geometry.getAttribute('atlasShift')
      const count = mesh.geometry.index?.count
      for (let index = 0; index < mesh.count; index++) {
        const at = [tile.getX(index), tile.getY(index)]
        if (count === cardIndices)
          seen.add(
            atlasShift(
              [0, 1, 4, 5].find((variant) => {
                const [x = 0, y = 0] = atlasShift(variant)
                return Math.abs(x - (at[0] ?? 9)) + Math.abs(y - (at[1] ?? 9)) < 1e-6
              }) ?? 9,
            ).join('/'),
          )
        else expect(at).toEqual([0, 0])
      }
    }
    expect(seen).toEqual(wanted)
  })

  test('a tree at the edge of the changeover does not flicker between the two', () => {
    const { pool, camera, sun } = forest()
    const places = (pass: PoolPass) =>
      new Set(drawn(pool, pass).map((tree) => tree.world.elements.slice(12, 15).join('/')))
    pool.update(camera, sun)
    camera.position.z -= 5
    pool.update(camera, sun)
    let near = places('view')
    let far = places('far')
    let swapped = 0
    for (let step = 0; step < 12; step++) {
      camera.position.z += step % 2 ? 4 : -4
      pool.update(camera, sun)
      const nearNow = places('view')
      const farNow = places('far')
      if (step > 1)
        swapped +=
          [...near].filter((place) => farNow.has(place)).length +
          [...far].filter((place) => nearNow.has(place)).length
      near = nearNow
      far = farNow
    }
    expect(near.size).toBeGreaterThan(1000)
    expect(far.size).toBeGreaterThan(5000)
    expect(swapped).toBe(0)
  })

  test('far trees send only what came, went or crossed the changeover', () => {
    const { pool, camera, sun } = forest()
    const receive = receiver()
    pool.update(camera, sun, 900)
    receive(pool, ['view', 'far'])
    let values = 0
    let whole = 0
    for (let step = 0; step < 60; step++) {
      camera.position.z -= 4
      camera.rotation.y += Math.sin(step) * 0.02
      pool.update(camera, sun, step % 20 < 10 ? 900 : 700)
      const sent = receive(pool, ['view', 'far'])
      values += sent.values
      whole += sent.whole
    }
    expect(whole).toBeGreaterThan(1000000)
    expect(values).toBeLessThan(whole * 0.25)
  })

  test('a far tree that stays keeps its slot, and a still view sends nothing', () => {
    const { pool, camera, sun } = forest()
    const seats = () =>
      new Map(
        pool.meshes('far').flatMap((mesh) =>
          Array.from({ length: mesh.count }, (_, slot) => {
            const { array } = mesh.instanceMatrix
            const place = [12, 13, 14].map((at) => array[slot * 16 + at]).join('/')
            return [`${mesh.id}/${place}`, slot] as const
          }),
        ),
      )
    pool.update(camera, sun, 900)
    const before = seats()
    const versions = () => pool.meshes('far').map((mesh) => mesh.instanceMatrix.version)
    const sent = versions()
    pool.update(camera, sun, 900)
    expect(versions()).toEqual(sent)
    camera.position.z -= 30
    pool.update(camera, sun, 900)
    const after = seats()
    const stayed = [...before].filter(([place]) => after.has(place))
    const moved = stayed.filter(([place, slot]) => after.get(place) !== slot)
    const gone = before.size - stayed.length
    expect(stayed.length).toBeGreaterThan(1000)
    expect(gone).toBeGreaterThan(0)
    expect(moved.length).toBeLessThanOrEqual(gone)
  })

  test('a changed far bush sends itself alone and stays on its side of the changeover', () => {
    const { pool, camera, sun, planted } = forest()
    pool.update(camera, sun)
    const count = pool.meshes('far').reduce((sum, mesh) => sum + mesh.count, 0)
    const places = new Set(
      drawn(pool, 'far').map((tree) =>
        tree.world.elements
          .slice(12, 15)
          .map((value) => value.toFixed(2))
          .join('/'),
      ),
    )
    for (const mesh of pool.meshes('far')) mesh.instanceMatrix.onUploadCallback()
    const matrix = new THREE.Matrix4()
    const pick = planted
      .filter(({ low }) => low)
      .flatMap(({ mesh }) => Array.from({ length: mesh.count }, (_, index) => ({ mesh, index })))
      .find(({ mesh, index }) => {
        mesh.getMatrixAt(index, matrix)
        const world = matrix.clone().premultiply(mesh.matrixWorld)
        return places.has(
          world.elements
            .slice(12, 15)
            .map((value) => value.toFixed(2))
            .join('/'),
        )
      })
    if (!pick) throw new Error('No far bush was drawn')
    matrix.elements[5] *= 0.9
    pick.mesh.setMatrixAt(pick.index, matrix)
    pick.mesh.instanceMatrix.needsUpdate = true
    pool.update(camera, sun)
    const sent = pool.meshes('far').flatMap((mesh) => mesh.instanceMatrix.updateRanges)
    expect(sent.map((range) => range.count)).toEqual([16])
    expect(pool.meshes('far').reduce((sum, mesh) => sum + mesh.count, 0)).toBe(count)
  })
})

describe('trees drawn from near to far', () => {
  const places = (meshes: THREE.InstancedMesh[]) =>
    meshes.flatMap((mesh) =>
      Array.from({ length: mesh.count }, (_, index) => {
        const matrix = new THREE.Matrix4()
        mesh.getMatrixAt(index, matrix)
        return new THREE.Vector3().setFromMatrixPosition(matrix).add(mesh.position)
      }),
    )

  test('the ground comes after the near trees and before the far ones', () => {
    const { pool, camera, sun } = forest()
    pool.update(camera, sun)
    const material = new THREE.MeshStandardMaterial()
    const ranks = [...viewBands.names, 'far' as const].map((shelf) => {
      const meshes = pool.shelf(shelf)
      expect(meshes.length).toBeGreaterThan(0)
      return meshes.map((object) => rankOf({ object, material, z: 0.99 }))[0] as number
    })
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
    expect(new Set(ranks).size).toBe(ranks.length)
    expect(ranks[1]).toBeLessThan(drawRank.verge)
    expect(ranks[2]).toBeGreaterThan(drawRank.ground)
  })

  test('each band holds the trees of its distance and no tree is in two bands', () => {
    const { pool, camera, sun } = forest()
    const eye = camera.position.clone()
    eye.z -= 1024
    pool.update(camera, sun)
    const seen = new Set<string>()
    let total = 0
    for (const [band, name] of viewBands.names.entries())
      for (const place of places(pool.shelf(name))) {
        total++
        seen.add(place.toArray().join('/'))
        const away = Math.hypot(place.x - eye.x, place.z - eye.z)
        expect(away).toBeGreaterThanOrEqual(band ? (viewBands.reach[band - 1] as number) : 0)
        const most = viewBands.reach[band]
        if (most !== undefined)
          expect(away).toBeLessThan(most + viewBands.hold + (treePooling.cell + 30) * Math.SQRT2)
      }
    expect(total).toBeGreaterThan(1000)
    expect(seen.size).toBe(total)
  })

  test('the order is made again only after the eye has moved some metres', () => {
    const { pool, camera, sun } = forest()
    pool.update(camera, sun)
    const held = () => viewBands.names.map((name) => places(pool.shelf(name)).length).join('/')
    const first = held()
    const sent = () =>
      pool.meshes('view').reduce((sum, mesh) => sum + mesh.instanceMatrix.version, 0)
    const versions = sent()
    for (let step = 0; step < 6; step++) {
      camera.position.z -= 0.0001
      pool.update(camera, sun)
    }
    expect(sent()).toBe(versions)
    expect(held()).toBe(first)
    camera.position.z -= 60
    pool.update(camera, sun)
    expect(held()).not.toBe(first)
  })

  test('inside the three nearest bands the plants stand from near to far once every pool had its turn', () => {
    const { pool, camera, sun } = forest()
    const rings = () =>
      viewBands.names
        .slice(0, viewBands.sorted)
        .flatMap((name) =>
          pool
            .shelf(name)
            .map((mesh) =>
              places([mesh]).map((at) =>
                Math.floor(Math.hypot(at.x - camera.position.x, at.z - camera.position.z + 1024)),
              ),
            ),
        )
    const plants = () =>
      places(pool.meshes('view'))
        .map((at) =>
          at
            .toArray()
            .map((value) => value.toFixed(2))
            .join('/'),
        )
        .sort()
    pool.update(camera, sun)
    camera.position.z -= 40
    pool.update(camera, sun)
    const before = plants()
    for (let turn = 0; turn < 40; turn++) pool.update(camera, sun)
    expect(plants()).toEqual(before)
    expect(rings().flat().length).toBeGreaterThan(200)
    for (const ring of rings()) expect(ring).toEqual([...ring].sort((a, b) => a - b))
  })

  test('one update puts only a small batch in order and a car standing still puts none', () => {
    const scene = new THREE.Scene()
    const pool = new TreePool(scene)
    const group = new THREE.Group()
    scene.add(group)
    const rng = random(9)
    const pose = new THREE.Object3D()
    const shape = new THREE.SphereGeometry(1, 6, 4)
    for (let kind = 0; kind < 5; kind++) {
      const mesh = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial(), 400)
      for (let index = 0; index < 400; index++) {
        pose.position.set(rng() * 28 + 1, 0, -31 - rng() * 28)
        pose.updateMatrix()
        mesh.setMatrixAt(index, pose.matrix)
      }
      group.add(mesh)
      pool.adopt(mesh)
    }
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 1000)
    camera.position.set(15, 2, 0)
    const sun = new THREE.DirectionalLight()
    const step = () => {
      const before = new Map(pool.meshes('view').map((mesh) => [mesh, mesh.instanceMatrix.version]))
      pool.update(camera, sun)
      return pool
        .meshes('view')
        .filter((mesh) => mesh.instanceMatrix.version !== before.get(mesh))
        .map((mesh) => mesh.count)
    }
    step()
    for (let turn = 0; turn < 8; turn++) step()
    camera.position.x += 14
    const turns = Array.from({ length: 12 }, step)
    expect(turns.slice(0, 5)).toEqual(Array(5).fill([400]))
    expect(turns.slice(5).flat()).toHaveLength(0)
    expect(400).toBeLessThanOrEqual(viewBands.batch)
  })

  test('a cell at the edge of a band stays where it is until it is clearly past it', () => {
    const [edge] = viewBands.reach
    expect(bandOf(edge - 0.1, -1)).toBe(0)
    expect(bandOf(edge + viewBands.hold - 0.1, 0)).toBe(0)
    expect(bandOf(edge + viewBands.hold, 0)).toBe(1)
    expect(bandOf(edge + 0.1, 1)).toBe(1)
    expect(bandOf(edge - 0.1, 1)).toBe(0)
    expect(bandOf(5000, 0)).toBe(viewBands.names.length - 1)
    const box = new THREE.Box3(new THREE.Vector3(10, 0, -40), new THREE.Vector3(40, 9, -10))
    expect(reachOf(box, new THREE.Vector3(6, 90, -7))).toBeCloseTo(5, 9)
    expect(reachOf(box, new THREE.Vector3(20, 90, -20))).toBe(0)
  })
})

describe('woodland crowns in the pool', () => {
  function grove() {
    const scene = new THREE.Scene()
    scene.position.z = 1000
    const shape = new THREE.SphereGeometry(1, 6, 4)
    const leaves = new THREE.MeshStandardMaterial()
    const pool = new TreePool(scene)
    const scenery = new THREE.Group()
    const node = new THREE.Group()
    node.position.z = -900
    const crowns = new THREE.Group()
    const mesh: THREE.InstancedMesh = new THREE.InstancedMesh(shape, leaves, 400)
    const rng = random(5)
    const pose = new THREE.Object3D()
    for (let index = 0; index < 400; index++) {
      pose.position.set((rng() - 0.5) * 256, rng() * 4, -rng() * 256)
      pose.scale.setScalar(1 + rng())
      pose.updateMatrix()
      mesh.setMatrixAt(index, pose.matrix)
      mesh.setColorAt(index, new THREE.Color(rng(), rng(), rng()))
    }
    mesh.castShadow = true
    crowns.add(mesh)
    node.add(crowns)
    scenery.add(node)
    let slices = 0
    const at = placeOf(mesh, true)
    const steps = gridSteps(mesh, at, 80)
    let step = steps.next()
    while (!step.done) {
      slices++
      step = steps.next()
    }
    expect(slices).toBe(4)
    pool.adoptCrown(mesh, step.value, finished(shadeSteps(mesh, at, 80)))
    scene.add(scenery)
    const camera = new THREE.PerspectiveCamera(68, 1.7, 0.1, 3600)
    camera.position.set(0, 3, 1000 - 880)
    const sun = new THREE.DirectionalLight()
    sun.castShadow = true
    scene.updateMatrixWorld(true)
    return { scene, pool, mesh, node, crowns, camera, sun, leaves }
  }

  test('every crown in view is drawn by the pool where the grove would have drawn it', () => {
    const { pool, mesh, camera, sun } = grove()
    pool.update(camera, sun)
    const pooled = drawn(pool, 'view')
    const seen = frustumOf(camera)
    const trees = planted([mesh])
    const wanted = trees.filter((tree) => seen.intersectsSphere(tree.sphere))
    expect(wanted.length).toBeGreaterThan(50)
    for (const tree of wanted) {
      const match = found(pooled, tree.world)
      expect(match).toBeDefined()
      expect(match?.color?.getHex()).toBe(tree.color.getHex())
      expect((match as Placed).local.x + (match as Placed).shift.x).toBeCloseTo(tree.local.x, 3)
      expect((match as Placed).local.z + (match as Placed).shift.y).toBeCloseTo(tree.local.z, 3)
    }
    expect(pooled.length).toBeLessThan(trees.length)
  })

  test('the grove keeps only its reflection and the pool draws its picture and its shadow', () => {
    const { pool, mesh, camera, sun } = grove()
    sun.position.set(-90, 110, 1000 - 945)
    sun.target.position.set(0, 0, 1000 - 880)
    const { camera: light } = sun.shadow
    light.left = light.bottom = -75
    light.right = light.top = 75
    light.near = 1
    light.far = 350
    light.updateProjectionMatrix()
    sun.updateMatrixWorld(true)
    sun.target.updateMatrixWorld(true)
    pool.update(camera, sun)
    const sees = (layer: number) => (mesh.layers.mask & (1 << layer)) !== 0
    expect(sees(shadowLayer)).toBe(false)
    expect(mesh.castShadow).toBe(false)
    expect(sees(treePooling.mirrorLayer)).toBe(true)
    expect(sees(0)).toBe(false)
    expect(sees(treePooling.viewLayer)).toBe(false)
    expect(drawn(pool, 'mirror')).toHaveLength(0)
    const pooled = drawn(pool, 'shade')
    const area = frustumOf(light)
    const seen = frustumOf(camera)
    let shading = 0
    for (const tree of planted([mesh])) {
      if (!area.containsPoint(tree.sphere.center) || !shades(tree, sun, seen)) continue
      shading++
      expect(found(pooled, tree.world)).toBeDefined()
    }
    expect(shading).toBeGreaterThan(20)
    expect(pooled.length).toBeLessThan(mesh.count)
    mesh.material = fadedMaterial(mesh.material as THREE.Material, 0.5)
    pool.update(camera, sun)
    expect(drawn(pool, 'view')).toHaveLength(0)
    expect(drawn(pool, 'shade')).toHaveLength(pooled.length)
  })

  test('a fading or hidden grove leaves the pool at once and comes back whole', () => {
    const { pool, mesh, node, crowns, camera, sun, leaves } = grove()
    pool.update(camera, sun)
    const count = drawn(pool, 'view').length
    mesh.material = fadedMaterial(leaves, 0.5)
    pool.update(camera, sun)
    expect(drawn(pool, 'view')).toHaveLength(0)
    expect(mesh.layers.mask & 1).toBe(1)
    mesh.material = leaves
    pool.update(camera, sun)
    expect(drawn(pool, 'view')).toHaveLength(count)
    expect(mesh.layers.mask & 1).toBe(0)
    for (const part of [node, crowns]) {
      part.visible = false
      pool.update(camera, sun)
      expect(drawn(pool, 'view')).toHaveLength(0)
      part.visible = true
      pool.update(camera, sun)
      expect(drawn(pool, 'view')).toHaveLength(count)
    }
    mesh.dispose()
    pool.update(camera, sun)
    expect(drawn(pool, 'view')).toHaveLength(0)
    expect(pool.adopted).toBe(0)
  })
})

test('the reflection moves its anchor over a long drive without sending its trees at once', () => {
  uploads.clear()
  uploads.watch({ bufferData: () => {}, bufferSubData: () => {} } as never)
  const scene = new THREE.Scene()
  const pool = new TreePool(scene)
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 100)
  const sun = new THREE.DirectionalLight()
  const cone = new THREE.ConeGeometry(2, 9, 6)
  const leaves = new THREE.MeshStandardMaterial()
  const rng = random(5)
  const pose = new THREE.Matrix4()
  const tiles: THREE.Group[] = []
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
    if (known) attribute.clearUpdateRanges()
    attribute.onUploadCallback()
    return ranges.reduce((sum, { count }) => sum + count * 4, 0)
  }
  const rows = (mesh: THREE.InstancedMesh) => {
    const shift = mesh.geometry.getAttribute('treeShift')
    return Array.from({ length: mesh.count }, (_, index) =>
      [
        ...mesh.instanceMatrix.array.slice(index * 16, index * 16 + 16),
        ...(mesh.instanceColor?.array.slice(index * 3, index * 3 + 3) ?? []),
        shift.getX(index),
        shift.getY(index),
      ].join(),
    ).sort()
  }
  const anchors = new Set<number>()
  const swapped = spyOn(BufferSwap.prototype, 'swap')
  const taken = spyOn(BufferSwap.prototype, 'take')
  const renewed = spyOn(BufferSwap.prototype, 'renew')
  let most = 0
  for (let frame = 0; frame < 60 * 60; frame++) {
    if (frame % 60 === 0) {
      const id = frame / 60
      const group = new THREE.Group()
      group.position.set(0, id % 3, -id * tileLength)
      const mesh = new THREE.InstancedMesh(cone, leaves, 200)
      for (let index = 0; index < 200; index++) {
        mesh.setMatrixAt(
          index,
          pose.makeTranslation((rng() - 0.5) * 300, rng() * 6, -rng() * tileLength),
        )
        mesh.setColorAt(index, new THREE.Color(rng(), rng(), rng()))
      }
      group.add(mesh)
      pool.adopt(mesh)
      scene.add(group)
      tiles.push(group)
      if (tiles.length > 14) tiles.shift()?.removeFromParent()
    }
    pool.update(camera, sun)
    uploads.flush(uploadPace.driving)
    const [mesh] = pool.meshes('mirror') as [THREE.InstancedMesh]
    const drawn = [mesh.instanceMatrix, mesh.instanceColor, mesh.geometry.getAttribute('treeShift')]
    let bytes = 0
    for (const attribute of new Set([
      ...Object.values(uploads.courier.geometry.attributes),
      ...drawn,
    ]))
      bytes += upload(attribute as THREE.BufferAttribute)
    if (frame > 15 * 60) most = Math.max(most, bytes)
    if (!anchors.has(mesh.position.z) || frame % 200 === 0) {
      for (const attribute of drawn as THREE.InstancedBufferAttribute[]) {
        const end = mesh.count * attribute.itemSize
        expect(card.get(attribute)?.copy.slice(0, end)).toEqual(
          attribute.array.slice(0, end) as never,
        )
      }
    }
    if (!anchors.has(mesh.position.z)) {
      anchors.add(mesh.position.z)
      const fresh = new TreePool(scene)
      for (const tile of tiles) fresh.adopt(tile.children[0] as THREE.InstancedMesh)
      fresh.update(camera, sun)
      expect(rows(fresh.meshes('mirror')[0] as THREE.InstancedMesh)).toEqual(rows(mesh))
      fresh.dispose()
    }
  }
  expect(anchors.size).toBeGreaterThan(2)
  expect(swapped).not.toHaveBeenCalled()
  expect(taken.mock.results.every(({ value }) => value)).toBe(true)
  expect(taken.mock.calls).toHaveLength(2 * (anchors.size - 1))
  const laid = renewed.mock.calls.map(([rows]) => rows.reduce((sum, [, count]) => sum + count, 0))
  expect(Math.max(...laid)).toBe(treePooling.lay)
  for (const spy of [swapped, taken, renewed]) spy.mockRestore()
  expect(most).toBeLessThan(uploadPace.driving + 300 * 64)
  pool.dispose()
  uploads.clear()
})

test('after two kilometres the pools move their anchors one a frame and draw the same trees', () => {
  const { scene, pool, tiles, camera, sun, sources } = stand(5)
  const pools = () => (['view', 'shade', 'mirror'] as const).flatMap((pass) => pool.meshes(pass))
  pool.update(camera, sun)
  const held = pools()
  expect(held.length).toBeGreaterThan(4)
  const before = held.map((mesh) => mesh.position.z)
  for (const mesh of held) mesh.position.z += treePooling.reach + 1
  const strayed = held.map((mesh) => mesh.position.z)
  let still = held.length
  for (let frame = 0; frame < held.length; frame++) {
    for (const mesh of sources) mesh.instanceMatrix.needsUpdate = true
    pool.update(camera, sun)
    const left = held.filter((mesh, index) => mesh.position.z === strayed[index]).length
    expect(left).toBe(still - 1)
    still = left
  }
  expect(held.map((mesh) => mesh.position.z)).toEqual(before)
  expect(drawn(pool, 'mirror').length).toBe(planted(sources).length)
  expect(tiles.every((tile) => tile.parent === scene)).toBe(true)
})

test('a pool moves its anchor in a frame in which the desk sends little, and never waits too long', () => {
  uploads.clear()
  uploads.watch({ bufferData: () => {}, bufferSubData: () => {} } as never)
  const { pool, camera, sun, sources } = stand(5)
  pool.update(camera, sun)
  const [mesh] = pool.meshes('view') as [THREE.InstancedMesh]
  const home = mesh.position.z
  const load = new THREE.BufferAttribute(new Float32Array(uploadPace.driving / 2), 1)
  const next = () => {
    for (const source of sources) source.instanceMatrix.needsUpdate = true
    pool.update(camera, sun)
    return mesh.position.z
  }
  const strayed = home + treePooling.reach + 1
  for (const other of pool.meshes('view')) other.position.z = strayed
  uploads.bring(load)
  uploads.flush(uploadPace.driving)
  expect(uploads.carrying).toBe(true)
  for (let frame = 0; frame < 20; frame++) expect(next()).toBe(strayed)
  for (const attribute of Object.values(uploads.courier.geometry.attributes))
    (attribute as THREE.BufferAttribute).clearUpdateRanges()
  expect(uploads.carrying).toBe(false)
  for (let frame = 0; frame < 20; frame++) next()
  expect(mesh.position.z).toBe(home)
  mesh.position.z = home + treePooling.reach * 2 + 1
  uploads.flush(uploadPace.driving)
  expect(uploads.carrying).toBe(true)
  expect(next()).toBe(home)
  uploads.clear()
  pool.dispose()
})
