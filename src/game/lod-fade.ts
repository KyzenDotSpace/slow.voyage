import * as THREE from 'three'

export const ditherShader = {
  uniform: 'uniform float lodFade;',
  test: `{
  float lodDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (lodFade >= 0.0 ? lodDither >= lodFade : lodDither < 1.0 + lodFade) discard;
}`,
}

export const fadeSteps = 16

let copyId = 2 ** 30

const pools = new WeakMap<THREE.Material, Map<number, THREE.Material>>()
const bases = new WeakMap<THREE.Mesh, THREE.Material>()
const amounts = new WeakMap<THREE.Material, number>()

export function fadeStep(amount: number) {
  return Math.round(amount * fadeSteps) / fadeSteps || 0
}

function ditheredCopy(base: THREE.Material, amount: number) {
  const copy: THREE.Material = Object.assign(Object.create(Object.getPrototypeOf(base)), base)
  Object.defineProperty(copy, 'id', { value: copyId++ })
  Object.assign(copy, { uuid: THREE.MathUtils.generateUUID(), _listeners: undefined })
  const lodFade = { value: amount }
  const compile = base.onBeforeCompile
  copy.onBeforeCompile = (shader, renderer) => {
    compile.call(copy, shader, renderer)
    shader.uniforms.lodFade = lodFade
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ditherShader.uniform}`)
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>\n${ditherShader.test}`,
      )
  }
  const key = base.customProgramCacheKey.bind(base)
  copy.customProgramCacheKey = () => `${key()}-lod-fade`
  amounts.set(copy, amount)
  return copy
}

export function fadedMaterial(base: THREE.Material, amount: number) {
  const step = fadeStep(amount)
  let pool = pools.get(base)
  if (!pool) {
    pool = new Map()
    pools.set(base, pool)
  }
  let copy = pool.get(step)
  if (!copy) {
    copy = ditheredCopy(base, step)
    pool.set(step, copy)
  }
  return copy
}

export function restate(base: THREE.Material) {
  base.needsUpdate = true
  for (const copy of pools.get(base)?.values() ?? []) copy.needsUpdate = true
}

export function fadeAmount(material: THREE.Material | THREE.Material[]) {
  return Array.isArray(material) ? undefined : amounts.get(material)
}

function fadeMesh(mesh: THREE.Mesh, step: number) {
  if (Array.isArray(mesh.material)) return
  const base = bases.get(mesh) ?? mesh.material
  if (step === 0 || Math.abs(step) === 1) {
    mesh.material = base
    bases.delete(mesh)
    return
  }
  bases.set(mesh, base)
  mesh.material = fadedMaterial(base, step)
}

export function fadeObject(root: THREE.Object3D, amount: number) {
  const step = fadeStep(amount)
  root.visible = step !== 0
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) fadeMesh(child, step)
  })
}

export function releaseFade(root: THREE.Object3D) {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    const base = bases.get(child)
    if (!base) return
    child.material = base
    bases.delete(child)
  })
}
