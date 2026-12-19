import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { cinemaLook } from './cinema'
import { expose, Shutter, shutterLook, shutterTaps } from './shutter'

test('the shutter never stays open longer than half a frame, like a 180 degree film shutter', () => {
  const shutter = new Shutter()
  const camera = new THREE.PerspectiveCamera()
  camera.updateMatrixWorld()
  shutter.sample(camera, 0.7)
  expect(shutter.sample(camera, 0.7)).toBe(shutterLook.angle)
  expect(shutterLook.angle).toBe(0.5)
  expect(shutter.sample(camera, 0.3)).toBe(0.3)
  expect(shutter.sample(camera, 0)).toBe(0)
})

test('a smear is never longer than a small share of the screen', () => {
  expect(cinemaLook.rushReach).toBeLessThanOrEqual(0.1)
})

test('taps sit no further apart than the spacing until the cap, so a smear never splits into copies', () => {
  for (let pixels = 0; pixels <= shutterLook.spacing * shutterLook.most; pixels += 0.5) {
    const taps = shutterTaps(pixels)
    expect(taps).toBeGreaterThanOrEqual(shutterLook.fewest)
    expect(pixels / taps).toBeLessThanOrEqual(shutterLook.spacing + 1e-9)
  }
  expect(shutterTaps(10000)).toBe(shutterLook.most)
  const longest = cinemaLook.rushReach * 3840
  expect(longest / shutterTaps(longest)).toBeLessThan(12)
})

test('the smear spreads its taps by its length in pixels, jitters them per pixel and has no cutoff', () => {
  for (const source of [
    expose('source', 'sight', 'depthValue'),
    expose('inputBuffer', 'uv', 'depth'),
  ]) {
    expect(source).toContain('textureSize(')
    expect(source).toContain('if (i >= count) break;')
    expect(source).toContain('grain(gl_FragCoord.xy)')
    expect(source).toContain('if (travel > 0.00055) {')
    expect(source).not.toContain('travel < 0.60')
    expect(source).toContain('vec3 gathered = vec3(0.0);')
  }
})
