import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { applyGrime, GrimeUniforms } from './grime'
import { rubber, rubberLook } from './vehicle-finish'

function compiled(material: THREE.MeshStandardMaterial) {
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  material.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    {} as THREE.WebGLRenderer,
  )
  return shader
}

test('car tyres get a satin moulded sidewall, a dusty shoulder and a loaded bulge', () => {
  const tyre = new THREE.MeshStandardMaterial()
  rubber(tyre, true)
  const shader = compiled(tyre)
  expect(tyre.color.getHexString()).toBe(rubberLook.color.slice(1))
  expect(rubberLook.wall).toBeLessThan(rubberLook.tread)
  expect(rubberLook.plaque).toBeLessThan(rubberLook.wall)
  expect(rubberLook.flatten).toBeLessThan(0.03)
  expect(shader.fragmentShader).toContain('float plaque')
  expect(shader.fragmentShader).toContain('rubberDust')
  expect(shader.fragmentShader).toContain('float rubberRough')
  expect(shader.vertexShader).toContain('tyreDrop')
  expect(shader.vertexShader.indexOf('casting = position;')).toBeLessThan(
    shader.vertexShader.indexOf('transformed.x *='),
  )
  expect(tyre.customProgramCacheKey()).toContain('deflect')
})

test('bike tyres keep their shape, and grime still reaches the rubber', () => {
  const tyre = new THREE.MeshStandardMaterial()
  rubber(tyre)
  applyGrime(tyre, new GrimeUniforms())
  const shader = compiled(tyre)
  expect(shader.vertexShader).not.toContain('tyreDrop')
  expect(shader.fragmentShader).toContain('float grimeRoughBase = roughnessFactor;')
  expect(shader.fragmentShader).toContain('float rubberRough')
  expect(shader.fragmentShader.match(/varying vec3 casting;/g)).toHaveLength(1)
  expect(tyre.customProgramCacheKey()).not.toContain('deflect')
})
