import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { fadedMaterial } from './lod-fade'
import { MirrorTrees, mirrorTreeLook, texelsOf } from './mirror-trees'
import { ReflectionProbe } from './reflection-probe'
import { finished } from './steps'
import { gridSteps, shadeSteps, TreePool } from './tree-pool'
import { uploadPace, uploads } from './upload-desk'
import { random } from './world'

const size = 256
const leaves = new THREE.MeshStandardMaterial()
const shapes = [new THREE.ConeGeometry(0.5, 1, 6), new THREE.ConeGeometry(0.5, 1, 4)]

function planted(seed: number, count: number, spread: number, shape = 0) {
  const rng = random(seed)
  const mesh = new THREE.InstancedMesh(shapes[shape], leaves, count)
  const pose = new THREE.Object3D()
  for (let index = 0; index < count; index++) {
    pose.position.set((rng() - 0.5) * spread, rng() * 20, -rng() * spread)
    pose.rotation.y = rng() * 6
    pose.scale.setScalar(2 + rng() * 9)
    pose.updateMatrix()
    mesh.setMatrixAt(index, pose.matrix)
    mesh.setColorAt(index, new THREE.Color(rng(), rng(), rng()))
  }
  return mesh
}

function stand(seed = 3) {
  const scene = new THREE.Scene()
  const pool = new TreePool(scene)
  const tiles = [0, 1, 2].map((tile) => {
    const group = new THREE.Group()
    group.position.set(0, tile, 260 - tile * 260)
    const mesh = planted(seed + tile, 300, 260, tile % 2)
    group.add(mesh)
    scene.add(group)
    pool.adopt(mesh)
    return mesh
  })
  const grove = new THREE.Group()
  grove.position.set(-200, 0, 700)
  const cards = planted(seed + 9, 900, 1400)
  const own = new Float32Array(900).map((_, index) => index)
  Object.assign(cards, { geometry: cards.geometry.clone() })
  cards.geometry.setAttribute('standWood', new THREE.InstancedBufferAttribute(own, 1))
  grove.add(cards)
  scene.add(grove)
  const loose: THREE.Object3D[] = [cards]
  const trees = new MirrorTrees(pool, (visit) => loose.forEach(visit))
  const rig = new ReflectionProbe({} as THREE.WebGLRenderer, size).rig
  rig.coordinateSystem = THREE.WebGLCoordinateSystem
  rig.updateCoordinateSystem()
  const eye = new THREE.PerspectiveCamera()
  const sun = new THREE.DirectionalLight()
  const look = (slot: number) => {
    const camera = rig.children[Math.floor(slot / 2)] as THREE.PerspectiveCamera
    camera.setViewOffset(size, size, 0, ((slot % 2) * size) / 2, size, size / 2)
    rig.updateMatrixWorld(true)
    return camera
  }
  const draw = (slot: number) => {
    pool.update(eye, sun)
    scene.updateMatrixWorld()
    const hidden = trees.gather([])
    const camera = look(slot)
    trees.aim(camera, size)
    return { hidden, camera, drawn: listed(trees) }
  }
  return { scene, pool, trees, tiles, cards, loose, rig, draw }
}

interface Tree {
  at: THREE.Vector3
  key: string
  girth: number
}

function rowsOf(mesh: THREE.InstancedMesh): Tree[] {
  const matrix = new THREE.Matrix4()
  const color = new THREE.Color()
  const shift = mesh.geometry.getAttribute('treeShift')
  const wood = mesh.geometry.getAttribute('standWood')
  return Array.from({ length: mesh.count }, (_, index) => {
    mesh.getMatrixAt(index, matrix)
    mesh.getColorAt(index, color)
    const phaseX = (matrix.elements[12] ?? 0) + (shift?.getX(index) ?? 0)
    const phaseZ = (matrix.elements[14] ?? 0) + (shift?.getY(index) ?? 0)
    matrix.premultiply(mesh.matrixWorld)
    const at = new THREE.Vector3().setFromMatrixPosition(matrix)
    const parts = [at.x, at.y, at.z, phaseX, phaseZ, color.r, color.g, color.b]
    return {
      at,
      key: [...parts.map((part) => part.toFixed(2)), wood?.getX(index) ?? '-'].join(),
      girth: matrix.getMaxScaleOnAxis() * (shapes[0]?.boundingSphere?.radius ?? 0) * 2,
    }
  })
}

function listed(trees: MirrorTrees) {
  return (trees.group.children as THREE.InstancedMesh[])
    .filter((mesh) => mesh.visible)
    .flatMap(rowsOf)
}

function kinds(trees: MirrorTrees) {
  return Reflect.get(trees, 'kinds') as Map<string, unknown>
}

function keptBy(trees: MirrorTrees) {
  const kept = new Set<unknown>()
  const open: unknown[] = [kinds(trees), ...trees.group.children]
  while (open.length) {
    const next = open.pop()
    if (typeof next !== 'object' || !next || kept.has(next) || ArrayBuffer.isView(next)) continue
    kept.add(next)
    if (next instanceof Map) open.push(...next.keys(), ...next.values())
    else for (const [name, value] of Object.entries(next)) if (name !== 'parent') open.push(value)
  }
  return kept
}

describe('trees in the reflection', () => {
  test('every tree a half face can show is drawn once, in its place, colour and sway', () => {
    const { tiles, cards, draw } = stand()
    const frustum = new THREE.Frustum()
    const ball = new THREE.Sphere()
    let least = Number.POSITIVE_INFINITY
    for (let slot = 0; slot < 12; slot++) {
      const { camera, drawn } = draw(slot)
      const all = [...tiles, cards].flatMap(rowsOf)
      const keys = new Set(drawn.map(({ key }) => key))
      expect(keys.size).toBe(drawn.length)
      const known = new Set(all.map(({ key }) => key))
      for (const key of keys) expect(known.has(key)).toBe(true)
      frustum.setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
      const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld)
      for (const { at, key, girth } of all) {
        ball.set(at, girth / 4)
        if (!frustum.intersectsSphere(ball)) continue
        if (texelsOf(girth, at.distanceTo(eye), size) < mirrorTreeLook.texels) continue
        expect(keys.has(key)).toBe(true)
      }
      least = Math.min(least, drawn.length / all.length)
    }
    expect(least).toBeLessThan(0.1)
  })

  test('only one half face is shown at a time and the drawn plants are hidden meanwhile', () => {
    const { tiles, cards, trees, draw } = stand()
    const { hidden } = draw(0)
    expect(hidden).toEqual([cards])
    for (const mesh of tiles) expect(mesh.layers.mask).toBe(0)
    const first = (trees.group.children as THREE.Mesh[]).filter((mesh) => mesh.visible)
    draw(1)
    for (const mesh of first) expect(mesh.visible).toBe(false)
  })

  test('the first look meets one stand of every kind, wherever it grows', () => {
    const { pool, trees, scene, rig } = stand()
    pool.update(new THREE.PerspectiveCamera(), new THREE.DirectionalLight())
    scene.updateMatrixWorld()
    trees.gather([])
    rig.position.set(0, 0, 90_000)
    rig.updateMatrixWorld(true)
    const camera = rig.children[0] as THREE.PerspectiveCamera
    trees.aim(camera, size)
    expect(listed(trees)).toHaveLength(0)
    trees.aim(camera, size, true)
    const met = (trees.group.children as THREE.InstancedMesh[]).filter((mesh) => mesh.visible)
    expect(met).toHaveLength(3)
    for (const mesh of met) expect(mesh.count).toBeGreaterThan(0)
    expect(listed(trees).length).toBeLessThan(200)
  })

  test('a crown that fades is left to draw itself', () => {
    const scene = new THREE.Scene()
    const pool = new TreePool(scene)
    const crowns = planted(5, 40, 60)
    scene.add(crowns)
    const place = new THREE.Vector3()
    pool.adoptCrown(
      crowns,
      finished(gridSteps(crowns, place, Number.POSITIVE_INFINITY)),
      finished(shadeSteps(crowns, place, Number.POSITIVE_INFINITY)),
    )
    const standing = () => {
      const met: THREE.InstancedMesh[] = []
      pool.eachStanding((mesh) => met.push(mesh))
      return met
    }
    expect(standing()).toEqual([crowns])
    crowns.material = fadedMaterial(leaves, 0.5) as THREE.MeshStandardMaterial
    expect(standing()).toEqual([])
    crowns.material = leaves
    expect(standing()).toEqual([crowns])
  })

  test('the pool no longer keeps a list of its own for the reflection', () => {
    const { pool, trees, draw } = stand()
    draw(0)
    expect(pool.meshes('mirror').reduce((sum, mesh) => sum + mesh.count, 0)).toBe(0)
    trees.dispose()
    expect(pool.reflects).toBe(true)
  })

  test('a fading, hidden or changed plant is never drawn from an old list', () => {
    const { cards, loose, trees, draw } = stand()
    const whole = draw(10).drawn.length
    cards.material = fadedMaterial(leaves, 0.5) as THREE.MeshStandardMaterial
    const faded = draw(10)
    expect(faded.hidden).toEqual([])
    expect(faded.drawn.length).toBeLessThan(whole)
    cards.material = leaves
    expect(draw(10).drawn.length).toBe(whole)
    ;(cards.parent as THREE.Object3D).visible = false
    expect(draw(10).drawn.length).toBe(faded.drawn.length)
    ;(cards.parent as THREE.Object3D).visible = true
    const lowered = new THREE.Matrix4()
    for (let index = 0; index < cards.count; index++) {
      cards.getMatrixAt(index, lowered)
      lowered.elements[13] = (lowered.elements[13] ?? 0) - 1
      cards.setMatrixAt(index, lowered)
    }
    cards.instanceMatrix.needsUpdate = true
    const known = new Set(rowsOf(cards).map(({ key }) => key))
    const moved = draw(10).drawn.filter(({ key }) => !key.endsWith('-'))
    expect(moved.length).toBeGreaterThan(20)
    for (const { key } of moved) expect(known.has(key)).toBe(true)
    loose.length = 0
    expect(draw(10).drawn.length).toBe(faded.drawn.length)
    trees.dispose()
  })

  test('a drive keeps the same lists as a fresh start and sends only what changed', () => {
    const { rig, trees, draw, pool, loose } = stand()
    const attributes = () =>
      (trees.group.children as THREE.InstancedMesh[]).flatMap((mesh) => [
        mesh.instanceMatrix,
        mesh.instanceColor as THREE.InstancedBufferAttribute,
        mesh.geometry.getAttribute('treeShift') as THREE.InstancedBufferAttribute,
      ])
    const receive = () => {
      let bytes = 0
      for (const attribute of attributes()) {
        for (const { count } of attribute.updateRanges) bytes += count * 4
        attribute.clearUpdateRanges()
      }
      return bytes
    }
    for (let slot = 0; slot < 12; slot++) draw(slot)
    const start = receive()
    let most = 0
    for (let turn = 1; turn <= 8; turn++) {
      rig.position.z = 40 - turn * 11
      for (let slot = 0; slot < 12; slot++) {
        const drawn = draw(slot).drawn.map(({ key }) => key)
        most = Math.max(most, receive())
        if (turn !== 8) continue
        const fresh = new MirrorTrees(pool, (visit) => loose.forEach(visit))
        fresh.gather([])
        fresh.aim(rig.children[Math.floor(slot / 2)] as THREE.PerspectiveCamera, size)
        expect(
          listed(fresh)
            .map(({ key }) => key)
            .sort(),
        ).toEqual(drawn.sort())
        fresh.dispose()
        pool.reflects = false
      }
    }
    expect(start).toBeGreaterThan(0)
    expect(most).toBeLessThan(start / 4)
    expect(most).toBeLessThan(uploadPace.driving)
    uploads.clear()
  })

  test('a long drive holds nothing of the land that is left behind', () => {
    const { scene, trees, loose, draw, rig } = stand()
    const material = new THREE.MeshStandardMaterial()
    const shape = new THREE.ConeGeometry(0.5, 1, 5)
    const gone = new Set<unknown>()
    const sizes: number[] = []
    for (let tile = 0; tile < 40; tile++) {
      const brush = planted(tile, 60, 200)
      brush.geometry = shape.clone()
      brush.material = material
      brush.geometry.setAttribute(
        'atlasShift',
        new THREE.InstancedBufferAttribute(new Float32Array(120), 2),
      )
      const group = new THREE.Group()
      group.position.z = -tile * 130
      group.add(brush)
      scene.add(group)
      loose.push(brush)
      if (loose.length > 4) {
        const [old] = loose.splice(1, 1) as [THREE.InstancedMesh]
        old.parent?.removeFromParent()
        old.geometry.dispose()
        gone.add(old).add(old.instanceMatrix).add(old.geometry)
      }
      rig.position.z = -tile * 130
      for (let slot = 0; slot < 12; slot++) draw(slot)
      const kept = keptBy(trees)
      for (const old of gone) expect(kept.has(old)).toBe(false)
      sizes.push(kinds(trees).size)
    }
    expect(gone.size).toBeGreaterThan(90)
    expect(Math.max(...sizes)).toBe(4)
  })

  test('a plant that is not met for a while is forgotten and comes back whole', () => {
    const { cards, loose, trees, draw } = stand()
    const whole = draw(10)
      .drawn.map(({ key }) => key)
      .sort()
    expect(kinds(trees).size).toBe(3)
    const plots = (trees.group.children as THREE.InstancedMesh[]).filter(({ geometry }) =>
      geometry.getAttribute('standWood'),
    )
    expect(plots.length).toBeGreaterThan(0)
    let freed = 0
    for (const { geometry } of plots)
      geometry.addEventListener('dispose', () => {
        freed++
        expect(Object.keys(geometry.attributes).sort()).toEqual(['standWood', 'treeShift'])
      })
    loose.length = 0
    for (let round = 0; round <= mirrorTreeLook.idle; round++) draw(10)
    expect(kinds(trees).size).toBe(2)
    expect(freed).toBe(plots.length)
    for (const plot of plots) expect(plot.parent).toBeNull()
    loose.push(cards)
    expect(
      draw(10)
        .drawn.map(({ key }) => key)
        .sort(),
    ).toEqual(whole)
    trees.dispose()
    expect(trees.group.children).toHaveLength(0)
  })
})
