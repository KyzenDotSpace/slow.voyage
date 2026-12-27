import * as THREE from 'three'

export const slenderLook = { half: 0.75, spared: 0.1, mark: 2 } as const

export function markSlender(geometry: THREE.BufferGeometry) {
  const normal = geometry.getAttribute('normal')
  for (let index = 0; index < normal.count; index++)
    for (let axis = 0; axis < 3; axis++)
      normal.setComponent(index, axis, normal.getComponent(index, axis) * slenderLook.mark)
  return geometry
}

export function roundedAcross(geometry: THREE.BufferGeometry, along: 0 | 1 | 2) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  for (let index = 0; index < normal.count; index++)
    for (let axis = 0; axis < 3; axis++)
      normal.setComponent(
        index,
        axis,
        axis === along ? 0 : Math.sign(position.getComponent(index, axis)) * Math.SQRT1_2,
      )
  return geometry
}

export function slenderGrowth(distance: number, lines: number, focal: number) {
  const pixel = (2 * distance) / (focal * lines)
  return Math.max(0, pixel * slenderLook.half - slenderLook.spared)
}

export function pictureLines(material: THREE.Material) {
  const lines = { value: 1080 }
  const canvas = new THREE.Vector2()
  material.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget()
    lines.value = target?.height ?? renderer.getDrawingBufferSize(canvas).y
  }
  return lines
}

export function pixelAt(lens: THREE.Camera, lines: number, size: number) {
  return size / ((lens.projectionMatrix.elements[5] ?? 1) * lines)
}

export function pixelSpan(material: THREE.Material, size: number) {
  const span = { value: 0 }
  const canvas = new THREE.Vector2()
  material.onBeforeRender = (renderer, _scene, lens) => {
    const lines = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(canvas).y
    span.value = pixelAt(lens, lines, size)
  }
  return span
}

export function furnitureMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })
  const pixel = pixelSpan(material, 2 * slenderLook.half)
  material.onBeforeCompile = (shader) => {
    shader.uniforms.slenderPixel = pixel
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float slenderPixel;')
      .replace(
        '#include <project_vertex>',
        `float slenderAway = max(0.0, -(modelViewMatrix * vec4(transformed, 1.0)).z);
transformed += objectNormal * ${(1 / slenderLook.mark).toFixed(2)} * step(${((1 + slenderLook.mark) / 2).toFixed(2)}, length(objectNormal)) * max(0.0, slenderAway * slenderPixel - ${slenderLook.spared.toFixed(2)});
#include <project_vertex>`,
      )
  }
  material.customProgramCacheKey = () => 'slender-furniture'
  return material
}
