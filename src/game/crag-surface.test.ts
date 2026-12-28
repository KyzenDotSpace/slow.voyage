import { afterAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { cragMaterial, cragTones, softGlint } from './crag-surface'
import { drawRank, rankOf } from './draw-order'
import { MeadowMaterial } from './ground'
import { stretchWaterfalls, type Waterfall } from './waterfalls'
import { defaults, World } from './world'

function compiled(material: THREE.MeshStandardMaterial) {
  const shader = {
    uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms),
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader
}

Reflect.set(globalThis, 'document', {
  createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
})
const texture = new THREE.Texture()
const ground = new MeadowMaterial(texture, defaults, false)
afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

test('every crag shares one program that reads the uniforms of the ground', () => {
  const alpine = cragMaterial(ground, texture, { ...defaults, landscape: 'alpine' }, false)
  const jungle = cragMaterial(ground, texture, { ...defaults, landscape: 'jungle' }, false)
  expect(alpine.customProgramCacheKey()).toBe(jungle.customProgramCacheKey())
  expect(alpine.customProgramCacheKey()).not.toBe(ground.customProgramCacheKey())
  expect(alpine.defines).toEqual(ground.defines)
  expect(alpine.fieldUniforms).toBe(ground.fieldUniforms)
  expect(alpine.normalMap).toBe(ground.fieldUniforms.fieldRockMap.value)
})

test('water darkens the rock through the shader alone and adds no uniform', () => {
  const crag = compiled(cragMaterial(ground, texture, defaults, false))
  const plain = compiled(ground)
  expect(Object.keys(crag.uniforms).sort()).toEqual(Object.keys(plain.uniforms).sort())
  expect(crag.vertexShader).toBe(plain.vertexShader)
  for (const name of ['cragWet', 'cragStain', 'cragMoss'])
    expect(crag.fragmentShader).toContain(`float ${name} =`)
  const added = crag.fragmentShader.match(/float crag[A-Z]\w* =/g) ?? []
  expect(added.length).toBeGreaterThan(4)
  expect(new Set(added).size).toBe(added.length)
  for (const name of ['cragWet', 'cragStain', 'cragDamp', 'cragTooth', 'cragMoss'])
    expect(plain.fragmentShader).not.toMatch(new RegExp(`\\b${name}\\b`))
})

test('a crag in the woods takes the shade of the woodland floor around it', () => {
  const tones = { base: new THREE.Color(), light: new THREE.Color() }
  for (const landscape of ['alpine', 'forest', 'jungle'] as const) {
    const world = new World({ ...defaults, landscape })
    const { grove } = cragTones(world, stretchWaterfalls(world, 0)[0] as Waterfall, tones)
    expect(grove).toBeGreaterThanOrEqual(0)
    expect(grove).toBeLessThanOrEqual(1)
  }
})

test('the rock behind a fall is drawn before the hill it stands in front of', () => {
  const material = cragMaterial(ground, texture, defaults, false)
  const rank = rankOf({ object: new THREE.Mesh(), material, z: 0.99 })
  expect(rank).toBeGreaterThan(drawRank.beside)
  expect(rank).toBeLessThan(drawRank.ground)
})

test('the rock behind a fall takes the short text of its landscape and follows a new one', () => {
  const land = new MeadowMaterial(texture, { ...defaults, landscape: 'jungle' }, false)
  const material = cragMaterial(land, texture, { ...defaults, landscape: 'jungle' }, false)
  const [version, jungle] = [material.version, compiled(material).fragmentShader]
  expect(material.customProgramCacheKey()).toContain('-jungle')
  land.setAppearance({ ...defaults, landscape: 'alpine' })
  expect(material.version).toBeGreaterThan(version)
  expect(material.customProgramCacheKey()).toContain('-alpine')
  const alpine = compiled(material).fragmentShader
  expect(jungle.length).toBeLessThan(alpine.length)
  for (const text of [jungle, alpine]) expect(text).toContain('float cragMoss =')
  expect(jungle).not.toContain('fieldFrost')
})

test('the sun on wet rock leaves a quiet sheen and never a white speck in the falling water', () => {
  const { fragmentShader } = compiled(cragMaterial(ground, texture, defaults, false))
  const soften = fragmentShader.indexOf('reflectedLight.directSpecular *= 0.05 / (0.05 +')
  expect(soften).toBeGreaterThan(fragmentShader.indexOf('#include <lights_fragment_end>'))
  expect(soften).toBeLessThan(fragmentShader.indexOf('vec3 totalSpecular ='))
  expect(compiled(ground).fragmentShader).not.toContain('reflectedLight.directSpecular *= 0.05')
  expect(softGlint(0.005)).toBeGreaterThan(0.004)
  for (const shine of [0.5, 5, 500]) expect(softGlint(shine)).toBeLessThan(0.05)
})
