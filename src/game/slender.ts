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

export function furnitureMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })
  const lines = pictureLines(material)
  material.onBeforeCompile = (shader) => {
    shader.uniforms.slenderLines = lines
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float slenderLines;')
      .replace(
        '#include <project_vertex>',
        `float slenderAway = max(0.0, -(modelViewMatrix * vec4(transformed, 1.0)).z);
transformed += objectNormal * ${(1 / slenderLook.mark).toFixed(2)} * step(${((1 + slenderLook.mark) / 2).toFixed(2)}, length(objectNormal)) * max(0.0, slenderAway * ${(2 * slenderLook.half).toFixed(2)} / (projectionMatrix[1][1] * slenderLines) - ${slenderLook.spared.toFixed(2)});
#include <project_vertex>`,
      )
  }
  material.customProgramCacheKey = () => 'slender-furniture'
  return material
}
