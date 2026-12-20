import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { DamageView, patchDamage } from './damage-view'

test('cracks in the cabin glass scatter sky light toward the driver while the shell glass keeps its look', () => {
  const view = new DamageView()
  expect(view.cabin.crackInside.value).toBe(1)
  expect(view.uniforms.crackInside.value).toBe(0)
  const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.05 })
  patchDamage(glass, 'glass', { ...view.uniforms, ...view.cabin } as never)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  }
  glass.onBeforeCompile(shader as never, {} as never)
  expect(shader.fragmentShader).toContain('hemisphereLights[i].skyColor')
  expect(shader.fragmentShader).toMatch(/totalEmissiveRadiance \+=[^;]*damageScatter/)
  expect(Reflect.get(shader.uniforms, 'crackInside')).toBe(view.cabin.crackInside)
})
