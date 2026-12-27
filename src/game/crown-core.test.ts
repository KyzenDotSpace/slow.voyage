import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { CrownCores, coredBands, coreRank, cutOnly } from './crown-core'
import { drawRank, nearFirst } from './draw-order'
import { Foliage } from './foliage'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { leafageOf } from './leafage'
import { TreePool, treePooling, viewBands } from './tree-pool'
import { random } from './world'

const saved = Reflect.get(globalThis, 'document')
const context = new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4) }) })

beforeAll(() => {
  Object.assign(globalThis, {
    document: {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
      createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }),
    },
  })
})

afterAll(() => {
  if (saved === undefined) Reflect.deleteProperty(globalThis, 'document')
  else Reflect.set(globalThis, 'document', saved)
})

function compiled(material: THREE.Material) {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader
}

function grove(seed: number) {
  const foliage = new Foliage('summer')
  const scene = new THREE.Scene()
  const pool = new TreePool(scene)
  const cores = new CrownCores(foliage)
  pool.fillCores(cores)
  const rng = random(seed)
  const pose = new THREE.Object3D()
  for (const material of [foliage.treeMaterial, foliage.dustMaterial])
    for (const variant of [0, 2, 3, 4]) {
      const group = new THREE.Group()
      const mesh = new THREE.InstancedMesh(foliage.treeGeometries[variant], material, 90)
      for (let index = 0; index < 90; index++) {
        pose.position.set((rng() - 0.5) * 160, rng() * 4, (rng() - 0.5) * 400)
        pose.rotation.set(0, rng() * 6.28, 0)
        pose.scale.setScalar(2 + rng() * 9)
        pose.updateMatrix()
        mesh.setMatrixAt(index, pose.matrix)
        mesh.setColorAt(index, new THREE.Color(rng(), rng(), rng()))
      }
      mesh.receiveShadow = true
      group.add(mesh)
      scene.add(group)
      pool.adopt(mesh)
    }
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 3600)
  camera.position.set(0, 3, 150)
  const light = new THREE.DirectionalLight()
  const look = () => {
    camera.updateMatrixWorld(true)
    pool.update(camera, light)
  }
  look()
  return { foliage, scene, pool, cores, camera, look }
}

const drawnCores = (cores: CrownCores) =>
  cores.group.children.filter((child) => child.visible) as THREE.InstancedMesh[]

test('the depth pass places every corner with the very text of the tree and dust shaders', () => {
  const foliage = new Foliage('summer')
  const cores = new CrownCores(foliage)
  const core = compiled(cores.material)
  for (const material of [foliage.treeMaterial, foliage.dustMaterial]) {
    const leaf = compiled(material)
    expect(core.vertexShader).toBe(leaf.vertexShader)
    expect(leaf.vertexShader.startsWith('invariant gl_Position;\n')).toBe(true)
  }
  for (const [name, uniform] of Object.entries(compiled(foliage.treeMaterial).uniforms))
    expect(core.uniforms[name]).toBe(uniform)
})

test('the depth pass keeps every cut of the leaves and drops only what follows the last one', () => {
  const foliage = new Foliage('summer')
  const core = compiled(new CrownCores(foliage).material).fragmentShader
  const cuts = (text: string) => text.match(/\bdiscard;/g)?.length ?? 0
  for (const material of [foliage.treeMaterial, foliage.dustMaterial]) {
    const leaf = compiled(material).fragmentShader
    expect(cuts(core)).toBe(cuts(leaf))
    expect(cuts(core)).toBeGreaterThan(5)
    const body = leaf
      .slice(leaf.indexOf('void main()'))
      .replace(/float dustLevel = [^\n]*\ndiffuseColor\.rgb = [^\n]*\n/, '')
    const kept = core.slice(core.indexOf('void main()'), core.lastIndexOf('gl_FragColor'))
    expect(body.startsWith(kept)).toBe(true)
    const rest = body.slice(kept.length)
    expect(rest).toContain('#include <lights_fragment_begin>')
    expect(rest).not.toMatch(/diffuseColor(\.a)?\s*[*+-]?=[^=]/)
  }
  expect(core).not.toContain('#include <lights_fragment_begin>')
  expect(() => cutOnly('void main() {}')).toThrow()
})

test('one more program serves a landscape, and it is there before the first tree', () => {
  const texts = new Map<string, string>()
  const leaves = new Set<string>()
  for (const id of landscapeIds) {
    const foliage = new Foliage('summer')
    foliage.use(null as never, landscapeProfiles[id].boles)
    foliage.grade(leafageOf(landscapeProfiles[id]))
    const cores = new CrownCores(foliage)
    const key = cores.material.customProgramCacheKey()
    const { vertexShader, fragmentShader } = compiled(cores.material)
    expect(texts.get(key) ?? vertexShader + fragmentShader).toBe(vertexShader + fragmentShader)
    texts.set(key, vertexShader + fragmentShader)
    leaves.add(foliage.treeMaterial.customProgramCacheKey())
    const [first] = cores.group.children as THREE.InstancedMesh[]
    expect(first?.material).toBe(cores.material)
    expect(first?.visible).toBe(false)
    expect(first?.receiveShadow).toBe(true)
    expect(first?.instanceColor).not.toBeNull()
  }
  expect(texts.size).toBe(leaves.size)
  for (const key of leaves) expect(texts.has(key)).toBe(false)
})

test('the depth pass makes the cuts of the leaves of the landscape that is driven', () => {
  const { foliage, cores, look } = grove(13)
  let leafKey = foliage.treeMaterial.customProgramCacheKey()
  for (const id of [...landscapeIds, ...landscapeIds]) {
    const { version } = cores.material
    foliage.grade(leafageOf(landscapeProfiles[id]))
    look()
    const key = foliage.treeMaterial.customProgramCacheKey()
    expect(cores.material.version > version).toBe(key !== leafKey)
    leafKey = key
    expect(compiled(cores.material).fragmentShader).toBe(
      cutOnly(compiled(foliage.treeMaterial).fragmentShader),
    )
    expect(cores.material.customProgramCacheKey()).toContain(key)
  }
})

test('every near crown stands in the depth pass at the same place, from the same buffers', () => {
  const { pool, cores, camera, look } = grove(7)
  for (const z of [150, 60, 20, -90, 40]) {
    camera.position.z = z
    look()
    const crowns = coredBands.flatMap((band) => pool.shelf(band))
    const held = drawnCores(cores)
    expect(held.length).toBe(crowns.length)
    for (const crown of crowns) {
      const core = held.find((each) => each.instanceMatrix === crown.instanceMatrix)
      expect(core).toBeDefined()
      expect(core?.geometry).toBe(crown.geometry)
      expect(core?.instanceColor).toBe(crown.instanceColor)
      expect(core?.count).toBe(crown.count)
      expect(core?.position.toArray()).toEqual(crown.position.toArray())
      expect(core?.matrix.toArray()).toEqual(crown.matrix.toArray())
      expect(core?.layers.mask).toBe(crown.layers.mask)
      expect(core?.receiveShadow).toBe(crown.receiveShadow)
    }
  }
})

test('far, mirrored and shadow trees stay out of the depth pass', () => {
  const { pool, cores } = grove(11)
  const near = new Set(coredBands.flatMap((band) => pool.shelf(band)))
  const others = [...pool.shelf('wood'), ...pool.meshes('mirror'), ...pool.meshes('far')]
  expect(others.length).toBeGreaterThan(0)
  for (const mesh of others) {
    expect(near.has(mesh)).toBe(false)
    expect(Object.hasOwn(mesh, 'onBeforeRender')).toBe(false)
  }
  for (const core of drawnCores(cores)) {
    expect(core.layers.isEnabled(treePooling.viewLayer)).toBe(true)
    expect(core.layers.isEnabled(treePooling.mirrorLayer)).toBe(false)
  }
  const bands: readonly string[] = viewBands.names.slice(0, coredBands.length)
  expect(bands).toEqual(coredBands)
})

test('near crowns shade only where they are the nearest leaf, and hand the material back', () => {
  const { foliage, pool, cores } = grove(3)
  expect(cores.material.colorWrite).toBe(false)
  expect(cores.material.depthWrite).toBe(true)
  for (const crown of coredBands.flatMap((band) => pool.shelf(band))) {
    const material = crown.material as THREE.Material
    const version = material.version
    Reflect.apply(crown.onBeforeRender, crown, [])
    expect(material.depthFunc).toBe(THREE.EqualDepth)
    expect(material.depthWrite).toBe(false)
    Reflect.apply(crown.onAfterRender, crown, [])
    expect(material.version).toBe(version)
  }
  for (const material of [foliage.treeMaterial, foliage.dustMaterial]) {
    expect(material.depthFunc).toBe(THREE.LessEqualDepth)
    expect(material.depthWrite).toBe(true)
  }
})

test('the depth pass comes after car, road and rocks and before the first leaf', () => {
  const { pool, cores } = grove(5)
  for (const rank of Object.values(coreRank)) {
    expect(rank).toBeGreaterThan(drawRank.solid)
    expect(rank).toBeLessThan(drawRank.beside)
  }
  const drawable = (mesh: THREE.InstancedMesh) => ({
    id: mesh.id,
    object: mesh,
    material: mesh.material as THREE.Material,
    materialVariant: 0,
    groupOrder: 0,
    renderOrder: mesh.renderOrder,
    z: 0.5,
  })
  const held = drawnCores(cores)
  const all = [...pool.meshes('view'), ...held].map(drawable).sort(nearFirst)
  expect(new Set(all.slice(0, held.length).map(({ object }) => object))).toEqual(new Set(held))
})

test('the edge smoothing of the leaves is the one of the depth pass, whatever quality is chosen', () => {
  const { foliage, pool, cores, look } = grove(9)
  for (const smooth of [true, false, true]) {
    foliage.treeMaterial.alphaToCoverage = smooth
    const { version } = cores.material
    pool.coverEdges()
    expect(cores.material.alphaToCoverage).toBe(smooth)
    expect(cores.material.version).toBe(version + 1)
    pool.coverEdges()
    look()
    expect(cores.material.version).toBe(version + 1)
  }
  expect(cores.material.alphaTest).toBe(foliage.treeMaterial.alphaTest)
  expect(cores.material.side).toBe(foliage.treeMaterial.side)
  expect(cores.material.map).toBe(foliage.texture)
})

test('the terrain tells the depth pass about edge smoothing together with the leaves', async () => {
  const text = await Bun.file(new URL('./terrain.ts', import.meta.url)).text()
  const body = text.slice(text.indexOf('coverEdges(sampled: boolean) {'))
  expect(body.slice(0, body.indexOf('\n  }\n'))).toContain('this.trees.coverEdges()')
})
