import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { applyCoveredColours, coveredColour } from './covered-colour'
import { MeadowMaterial } from './ground'
import { defaults } from './world'

test('vertex colour is read inside the covered part of a pixel, so edges never run past its range', () => {
  applyCoveredColours()
  for (const chunk of [THREE.ShaderChunk.color_pars_vertex, THREE.ShaderChunk.color_pars_fragment])
    expect(chunk).toContain('centroid varying vec4 vColor;')
})

test('applying it twice changes nothing and a moved varying is reported', () => {
  const once = coveredColour(THREE.ShaderChunk.color_pars_fragment)
  expect(coveredColour(once)).toBe(once)
  expect(() => coveredColour('varying vec3 vTone;')).toThrow()
})

test('what the ground blends by is read inside the covered part of a pixel in both shaders', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  material.onBeforeCompile(shader as never, null as never)
  const read = (text: string) => text.match(/centroid varying \w+ field\w+/g) ?? []
  expect(read(shader.fragmentShader).length).toBe(11)
  expect(read(shader.vertexShader)).toEqual(read(shader.fragmentShader))
  material.dispose()
  Reflect.deleteProperty(globalThis, 'document')
})
