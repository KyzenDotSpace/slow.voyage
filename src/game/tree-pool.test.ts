import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { atlasShift, plantPose } from './foliage'
import { groundLayout } from './ground-grid'
import { landscapeProfiles } from './landscapes'
import { isShrub, roadsidePlanting, treeVariants } from './roadside-planting'
import { vergeThicket } from './thicket'
import { depthOf, type PoolPass, passLayer, spans, TreePool, treePooling } from './tree-pool'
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

describe('pooled roadside trees', () => {
  test('each tree kind is drawn once per pass instead of once per section', () => {
    const { pool, camera, sun, shapes } = stand(11)
    pool.update(camera, sun)
    for (const pass of ['view', 'mirror', 'shade'] as const) {
      expect(pool.meshes(pass)).toHaveLength(shapes.length)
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
    const trees = planted(sources)
    for (const tree of trees) {
      const present = found(pooled, tree.world) !== undefined
      if (!tree.mesh.castShadow) expect(present).toBe(false)
      else if (area.intersectsSphere(tree.sphere)) expect(present).toBe(true)
    }
    const casting = trees.filter((tree) => tree.mesh.castShadow).length
    expect(pooled.length).toBeGreaterThan(0)
    expect(pooled.length).toBeLessThan(casting)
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
    expect(whole.draws).toBe(6)
    expect(near.draws).toBeLessThanOrEqual(6)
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
