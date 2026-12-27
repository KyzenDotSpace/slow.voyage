import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { fadeAmount, fadedMaterial, fadeObject, fadeStep, releaseFade } from './lod-fade'

class Tinted extends THREE.MeshStandardMaterial {
  constructor(public tint: { value: number }) {
    super({ roughness: 1 })
    this.onBeforeCompile = (shader) => {
      shader.uniforms.tint = this.tint
    }
  }
}

test('a fading copy keeps its material kind, shared uniforms and its own program key', () => {
  const tint = { value: 3 }
  const base = new Tinted(tint)
  const copy = fadedMaterial(base, 0.5)
  expect(copy).toBeInstanceOf(Tinted)
  expect((copy as Tinted).tint).toBe(tint)
  expect(copy.id).not.toBe(base.id)
  expect(copy.uuid).not.toBe(base.uuid)
  expect(copy.customProgramCacheKey()).toBe(`${base.customProgramCacheKey()}-lod-fade`)
  expect(fadedMaterial(base, 0.51)).toBe(copy)
  expect(fadeAmount(copy)).toBe(0.5)
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '',
    fragmentShader: '#include <common>\nvoid main() {\n#include <clipping_planes_fragment>\n}',
  }
  copy.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    {} as THREE.WebGLRenderer,
  )
  expect(shader.uniforms.tint).toBe(tint)
  expect(shader.uniforms.lodFade?.value).toBe(0.5)
  expect(shader.fragmentShader).toContain('discard')
  let disposed = 0
  copy.addEventListener('dispose', () => disposed++)
  base.dispatchEvent({ type: 'dispose' })
  expect(disposed).toBe(0)
})

test('a fading object swaps to dithered copies mid-fade and back to its own material at the ends', () => {
  const material = new THREE.MeshStandardMaterial()
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material)
  const group = new THREE.Group()
  group.add(mesh)
  fadeObject(group, 0.01)
  expect(group.visible).toBe(false)
  expect(mesh.material).toBe(material)
  fadeObject(group, -0.01)
  expect(group.visible).toBe(false)
  fadeObject(group, 0.4)
  expect(group.visible).toBe(true)
  expect(fadeAmount(mesh.material)).toBe(fadeStep(0.4))
  fadeObject(group, -0.4)
  expect(fadeAmount(mesh.material)).toBe(fadeStep(-0.4))
  fadeObject(group, 1)
  expect(mesh.material).toBe(material)
  fadeObject(group, 0.5)
  releaseFade(group)
  expect(mesh.material).toBe(material)
})

test('a fading copy follows a base whose program was renewed', () => {
  let look = 'jungle'
  const base = new THREE.MeshStandardMaterial()
  base.customProgramCacheKey = () => look
  const copy = fadedMaterial(base, 0.5)
  const first = copy.version
  expect(fadedMaterial(base, 0.5).version).toBe(first)
  look = 'fjord'
  base.needsUpdate = true
  expect(fadedMaterial(base, 0.5)).toBe(copy)
  expect(copy.version).toBeGreaterThan(first)
  expect(copy.customProgramCacheKey()).toBe('fjord-lod-fade')
  const renewed = copy.version
  expect(fadedMaterial(base, 0.5).version).toBe(renewed)
})
