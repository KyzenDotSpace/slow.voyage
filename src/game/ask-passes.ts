import * as THREE from 'three'

export type PassStage = readonly [THREE.Material, THREE.WebGLRenderTarget | null]

export function askPasses(renderer: THREE.WebGLRenderer, stages: Iterable<PassStage>) {
  const held = renderer.getRenderTarget()
  const shape = new THREE.PlaneGeometry(2, 2)
  shape.deleteAttribute('normal')
  const camera = new THREE.Camera()
  for (const [material, target] of stages) {
    renderer.setRenderTarget(target)
    renderer.compile(new THREE.Mesh(shape, material), camera)
  }
  renderer.setRenderTarget(held)
}
