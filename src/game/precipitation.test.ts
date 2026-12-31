import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { Precipitation, Splashes, splashLayout } from './precipitation'
import { roadCoordinates } from './road'
import { defaults, World } from './world'

test('rain splashes land on the road surface ahead of the camera and recycle', () => {
  const world = new World({ ...defaults, weather: 'rain' })
  const splashes = new Splashes()
  splashes.setAppearance(splashLayout.counts.high, new THREE.Color('#c2d5df'), 0.7)
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000)
  const road = world.road(400)
  camera.position.set(road.x, road.y + 2, -400)
  camera.lookAt(road.x, road.y, -430)
  camera.updateMatrixWorld()
  splashes.update(world, camera, 10, 0.001)
  const place = splashes.mesh.geometry.getAttribute('splashPlace')
  const starts = new Set<number>()
  for (let index = 0; index < splashes.count; index++) {
    const s = -place.getZ(index)
    const x = place.getX(index)
    expect(s - 400).toBeGreaterThan(-splashLayout.behind - 1.5)
    expect(s - 400).toBeLessThan(splashLayout.reach + 1.5)
    const frame = roadCoordinates(world, x, s)
    expect(Math.abs(frame.distance)).toBeLessThan(
      world.roadway.halfWidth + splashLayout.margin + 0.01,
    )
    expect(place.getY(index)).toBeCloseTo(world.surface(x, s).height, 5)
    starts.add(place.getW(index))
  }
  expect(starts.size).toBeGreaterThan(splashes.count * 0.9)
  const first = place.getW(0)
  splashes.update(world, camera, first + 1, 0.001)
  expect(place.getW(0)).toBeGreaterThan(first)
  splashes.setAppearance(0, new THREE.Color(), 0)
  expect(splashes.mesh.visible).toBe(false)
  splashes.dispose()
})

test('rain splashes stay tiny, brief, faint and close to the camera', () => {
  const [narrow, spread] = splashLayout.width
  expect(narrow * 2 * 0.75).toBeGreaterThanOrEqual(0.015)
  expect((narrow + spread) * 2 * 1.15).toBeLessThanOrEqual(0.09)
  expect(splashLayout.life[0]).toBeGreaterThanOrEqual(0.1)
  expect(splashLayout.life[1]).toBeLessThanOrEqual(0.2)
  expect(splashLayout.fade).toBeLessThanOrEqual(10)
  expect(splashLayout.reach).toBeLessThanOrEqual(splashLayout.fade + 3)
  expect(splashLayout.opacity).toBeLessThanOrEqual(0.3)
  expect(splashLayout.counts.ultra / (splashLayout.reach + splashLayout.behind)).toBeGreaterThan(40)
})

test('a drop thinner than a pixel is read inside its own edges and never darkens the picture behind it', () => {
  const rain = new Precipitation(new THREE.Scene(), true)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.basic.vertexShader,
    fragmentShader: THREE.ShaderLib.basic.fragmentShader,
  }
  rain.rain.material.onBeforeCompile(shader as never, null as never)
  for (const text of [shader.vertexShader, shader.fragmentShader])
    expect(text).toContain('centroid varying vec3 rainShape;')
  expect(shader.fragmentShader).toContain('max(0.0, 1.0 - rainShape.x * rainShape.x)')
  expect(shader.fragmentShader).toContain('diffuseColor.a = min(1.0, ')
  rain.dispose()
})
