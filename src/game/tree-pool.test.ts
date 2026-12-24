import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { type PoolPass, passLayer, spans, TreePool, treePooling } from './tree-pool'
import { random } from './world'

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
    const copies = new Map<THREE.BufferAttribute, { version: number; values: Float32Array }>()
    const receive = (attribute: THREE.BufferAttribute) => {
      const known = copies.get(attribute)
      const values = attribute.array as Float32Array
      if (!known) copies.set(attribute, { version: attribute.version, values: values.slice() })
      else if (known.version !== attribute.version) {
        known.version = attribute.version
        for (const { start, count } of attribute.updateRanges)
          known.values.set(values.subarray(start, start + count), start)
      } else return
      attribute.onUploadCallback()
    }
    for (let step = 0; step < 40; step++) {
      camera.position.z -= 6
      camera.rotation.y += Math.sin(step) * 0.2
      const tile = tiles[step % tiles.length] as THREE.Group
      if (tile.parent) scene.remove(tile)
      else scene.add(tile)
      pool.update(camera, sun)
      for (const pass of ['view', 'mirror', 'shade'] as const)
        for (const mesh of pool.meshes(pass))
          for (const attribute of [
            mesh.instanceMatrix,
            mesh.geometry.getAttribute('treeShift') as THREE.BufferAttribute,
            ...(mesh.instanceColor ? [mesh.instanceColor] : []),
          ]) {
            receive(attribute)
            const end = mesh.count * attribute.itemSize
            expect(copies.get(attribute)?.values.subarray(0, end)).toEqual(
              (attribute.array as Float32Array).subarray(0, end),
            )
          }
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
})
