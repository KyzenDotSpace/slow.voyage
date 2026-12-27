import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { batchedVertex } from './section-batch'
import { furnitureMaterial, pixelSpan, slenderGrowth, slenderLook } from './slender'
import { poleGeometries, type UtilityPole, utilityLayout } from './utility'

const focal = 1 / Math.tan((55 * Math.PI) / 360)

test('a far pole draws one and a half pixels wide, so it covers a steady three samples at any distance', () => {
  for (const lines of [360, 720, 1080, 2160])
    for (let distance = 1; distance < 900; distance += 7) {
      const pixel = (2 * distance) / (focal * lines)
      const wide = 2 * (utilityLayout.crown + slenderGrowth(distance, lines, focal))
      expect(wide / pixel).toBeCloseTo(Math.max(1.5, (2 * utilityLayout.crown) / pixel), 5)
    }
})

test('roadside furniture keeps its true size up close and grows by less than a pixel far away', () => {
  expect(slenderGrowth(100, 1080, focal)).toBe(0)
  expect(slenderGrowth(30, 360, focal)).toBe(0)
  for (let distance = 1; distance < 900; distance += 7) {
    const pixel = (2 * distance) / (focal * 1080)
    expect(slenderGrowth(distance, 1080, focal)).toBeLessThan(pixel)
  }
})

test('the width of a pixel follows the picture and the lens it is drawn with', () => {
  const material = new THREE.MeshStandardMaterial()
  const span = pixelSpan(material, 2 * slenderLook.half)
  const drawn = (target: { height: number } | null, lens: THREE.Camera) => {
    const renderer = {
      getRenderTarget: () => target,
      getDrawingBufferSize: (size: THREE.Vector2) => size.set(1280, 720),
    }
    Reflect.apply(material.onBeforeRender, material, [renderer, null, lens])
    return span.value
  }
  for (const degrees of [40, 55, 90]) {
    const lens = new THREE.PerspectiveCamera(degrees, 2, 0.1, 100)
    const wide = 1 / Math.tan((degrees * Math.PI) / 360)
    for (const [target, lines] of [
      [{ height: 1080 }, 1080],
      [null, 720],
    ] as const) {
      const grown = Math.max(0, 300 * drawn(target, lens) - slenderLook.spared)
      expect(grown).toBeCloseTo(slenderGrowth(300, lines, wide), 9)
    }
  }
  material.dispose()
})

test('the growth follows furniture that is drawn in a batch', () => {
  const material = furnitureMaterial()
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  material.onBeforeCompile(shader as never, null as never)
  expect(shader.uniforms.slenderPixel).toBeDefined()
  expect(shader.vertexShader).toContain('* step(1.50, length(objectNormal)) * max(0.0, slenderAway')
  expect(batchedVertex(shader.vertexShader)).toContain(
    '(batchedModelView * vec4(transformed, 1.0)).z',
  )
  material.dispose()
})

test('only utility poles are marked to grow, and their crossarm grows up and down as well', () => {
  const pole: UtilityPole = {
    station: 42,
    x: 3,
    y: 1,
    s: 42,
    yaw: 0,
    side: 1,
    lean: 0,
    tilt: 0,
    old: false,
  }
  const [geometry] = poleGeometries([pole], 0)
  const normal = geometry?.getAttribute('normal')
  const position = geometry?.getAttribute('position')
  if (!geometry || !normal || !position) throw new Error('The pole has no shape')
  const direction = new THREE.Vector3()
  const arm = pole.y + utilityLayout.height - utilityLayout.arm.below
  let lifted = 0
  for (let index = 0; index < normal.count; index++) {
    direction.fromBufferAttribute(normal, index)
    expect(direction.length()).toBeCloseTo(2, 4)
    if (Math.abs(position.getX(index) - pole.x) < utilityLayout.arm.width / 2 - 0.01) continue
    const above = position.getY(index) - arm
    if (Math.abs(above) > utilityLayout.arm.height) continue
    expect(direction.y * above).toBeGreaterThan(0)
    lifted++
  }
  expect(lifted).toBe(24)
  const fence = new THREE.BoxGeometry(0.1, 1, 0.1).getAttribute('normal')
  expect(direction.fromBufferAttribute(fence, 0).length()).toBe(1)
  geometry.dispose()
})
