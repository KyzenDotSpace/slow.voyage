import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { cloudLayout } from './cloud-shade'
import { MeadowMaterial } from './ground'
import { slowCloudReach, slowClouds } from './slow-clouds'
import { defaults } from './world'

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

function standard() {
  return {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
}

test('close to the camera the cloud shade comes from the corners', () => {
  const shader = standard()
  slowClouds(shader)
  expect(shader.vertexShader).toContain('slowCloud = cloudLight(mvPosition.xyz);')
  expect(shader.vertexShader.split('varying float slowCloud;').length).toBe(2)
  expect(shader.fragmentShader.split('varying float slowCloud;').length).toBe(2)
  expect(shader.fragmentShader).toContain('? clamp(slowCloud, 0.0, 1.0) : cloudLight(place))')
  expect(slowCloudReach.corner).toBeGreaterThan(slowCloudReach.pixel)
  expect(Math.min(...cloudLayout.cells)).toBeGreaterThanOrEqual(128)
})

test('the ground lends a corner value only cliffs use, so no new value is passed on', () => {
  const shader = standard()
  new MeadowMaterial(new THREE.Texture(), defaults, false).onBeforeCompile(
    shader,
    {} as THREE.WebGLRenderer,
  )
  expect(shader.fragmentShader).not.toContain('slowCloud')
  expect(shader.vertexShader).toContain('if (fieldSheer >= 1.0 && dot(mvPosition.xyz')
  expect(shader.fragmentShader).toContain(
    '? clamp(fieldWideChannel, 0.0, 1.0) : cloudLight(place))',
  )
})
