import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { lensGlow } from './coachwork'
import {
  cloudCover,
  glassFace,
  HorizonTracer,
  horizonLayout,
  horizonOpening,
  horizonRise,
  paintFloor,
  reflectSkyline,
  skyCover,
  skyline,
  skylineDetail,
  skylineShade,
  skyVisibility,
} from './skyline'

function compiled(material: THREE.MeshStandardMaterial) {
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  }
  material.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    {} as THREE.WebGLRenderer,
  )
  return shader
}

test('bodywork reflects clouds and a ragged skyline instead of a plain gradient', () => {
  const paint = new THREE.MeshPhysicalMaterial()
  reflectSkyline(paint)
  const shader = compiled(paint)
  expect(shader.fragmentShader).toContain('float skylineNoise(vec2 p)')
  expect(shader.fragmentShader).toContain('skylineCloud, skylineCover')
  expect(shader.fragmentShader).toContain('float skylineHills')
  expect(shader.uniforms.skylineClouds).toBe(skyline.clouds)
  expect(shader.uniforms.skylineCloud).toBe(skyline.cloud)
  expect(shader.uniforms.skylineFloor?.value).toBe(paintFloor)
  expect(paint.customProgramCacheKey()).toContain('skyline-ridged')
})

test('cloud cover follows the weather: clear sky shows few, overcast shows all', () => {
  const billows = Array.from({ length: 101 }, (_, index) => index / 100)
  const share = (clouds: number) =>
    billows.reduce((sum, billow) => sum + cloudCover(clouds, billow), 0) / billows.length
  expect(share(0.05)).toBeLessThan(0.08)
  expect(share(0.5)).toBeGreaterThan(0.25)
  expect(share(0.5)).toBeLessThan(0.6)
  expect(share(1)).toBeGreaterThan(0.7)
  expect(cloudCover(0.5, 0)).toBe(0)
  expect(cloudCover(0.5, 1)).toBe(1)
  expect(skylineDetail.relief).toBeGreaterThan(skylineDetail.ridge)
})

test('glass reflects the sky far more readily than paint and is dressed only once', () => {
  expect(glassFace.floor).toBeGreaterThan(paintFloor * 4)
  expect(glassFace.solid).toBeGreaterThan(paintFloor)
  expect(glassFace.solid).toBeLessThan(0.1)
  const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5 })
  reflectSkyline(glass, 2, glassFace.floor)
  const first = glass.onBeforeCompile
  reflectSkyline(glass, 9, 0.9)
  expect(glass.onBeforeCompile).toBe(first)
  const shader = compiled(glass)
  expect(shader.uniforms.skylineGain?.value).toBe(2)
  expect(shader.uniforms.skylineFloor?.value).toBe(glassFace.floor)
  expect(shader.fragmentShader.match(/uniform vec3 skylineHorizon;/g)).toHaveLength(1)
})

test('lamp lenses keep a faint glow by day so they read as lit glass', () => {
  expect(lensGlow.tail).toBeGreaterThan(0.2)
  expect(lensGlow.tail).toBeLessThan(0.9)
  expect(lensGlow.head).toBeGreaterThan(0.1)
  expect(lensGlow.head).toBeLessThan(lensGlow.tail)
})

test('the skyline reflection reaches the shader finite and drops out rather than turn black', () => {
  const paint = new THREE.MeshPhysicalMaterial()
  reflectSkyline(paint, 2.2)
  const shader = compiled(paint)
  expect(shader.fragmentShader).toContain('vec3 skylineSettled(vec3 light, float shade)')
  expect(shader.fragmentShader).toContain(skylineShade)
  expect(shader.fragmentShader).toContain(
    'outgoingLight += skylineSettled(skylineLight, skylineShade);',
  )
  const renderer = { info: { render: { frame: 0 } } }
  const draw = () => {
    renderer.info.render.frame++
    const call = paint.onBeforeRender as (...args: unknown[]) => void
    call.call(paint, renderer, null, null, null, null, null)
  }
  draw()
  const kept = Object.fromEntries(
    Object.entries(shader.uniforms)
      .filter(([name, uniform]) => name.startsWith('skyline') && !Array.isArray(uniform.value))
      .map(([name, uniform]) => [
        name,
        typeof uniform.value === 'number' ? uniform.value : (uniform.value as THREE.Color).clone(),
      ]),
  )
  expect(Object.keys(kept).length).toBe(8)
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
    for (const [name, uniform] of Object.entries(shader.uniforms)) {
      if (!name.startsWith('skyline') || Array.isArray(uniform.value)) continue
      if (typeof uniform.value === 'number') uniform.value = bad
      else (uniform.value as THREE.Color).setRGB(bad, 0, bad)
    }
    draw()
    for (const [name, value] of Object.entries(kept)) {
      const now = shader.uniforms[name]?.value
      if (typeof value === 'number') expect(now).toBe(value)
      else expect((now as THREE.Color).equals(value)).toBe(true)
    }
  }
  expect(skyline.strength.value).toBe(kept.skylineStrength as number)
  paint.dispose()
})

test('a skyline at zero strength is stepped over', () => {
  const paint = new THREE.MeshPhysicalMaterial()
  reflectSkyline(paint)
  const { fragmentShader } = compiled(paint)
  const open = fragmentShader.indexOf('if (skylineStrength * skylineGain > 0.0) {')
  expect(open).toBeGreaterThan(0)
  expect(fragmentShader.indexOf('vec3 skylineView')).toBeGreaterThan(open)
  expect(fragmentShader.indexOf('outgoingLight += skylineSettled')).toBeGreaterThan(open)
  paint.dispose()
})

test('the reflected ridge rises where real ground climbs above the car and stays flat on open land', () => {
  const flat = () => 0
  const valley = (x: number) => Math.abs(x) * 0.6
  expect(horizonRise(flat, 0, 0, 0, 4)).toBe(0)
  const wall = horizonRise(valley, 0, 0, 0, horizonLayout.sectors / 4)
  expect(wall).toBeGreaterThan(0.4)
  expect(wall).toBeLessThan(1)
  expect(horizonRise(valley, 0, 0, 0, 0)).toBe(0)
})

test('the horizon tracer fills every sector over a few frames and ignores broken heights', () => {
  for (const group of skyline.ridges.value) group.set(0, 0, 0, 0)
  const tracer = new HorizonTracer()
  const frames = horizonLayout.sectors / horizonLayout.perFrame
  for (let frame = 0; frame < frames * 6; frame++) tracer.trace(() => 40, 0, 0, 0)
  for (const group of skyline.ridges.value) expect(group.x).toBeGreaterThan(0.5)
  tracer.trace(() => Number.NaN, 0, 0, 0)
  for (const group of skyline.ridges.value) expect(Number.isFinite(group.x)).toBe(true)
  for (const group of skyline.ridges.value) group.set(0, 0, 0, 0)
})

test('the sky in the paint fades under cliffs and trees but never quite vanishes', () => {
  const ridges = skyline.ridges.value
  for (const group of ridges) group.set(0.03, 0.05, 0.02, 0.06)
  const open = horizonOpening()
  expect(open).toBeCloseTo(1, 6)
  expect(skyVisibility(open, 0)).toBe(1)
  ridges[0]?.set(0.75, 0.8, 0.8, 0.75)
  ridges[1]?.set(0.7, 0.6, 0.5, 0.4)
  const cliff = horizonOpening()
  expect(cliff).toBeLessThan(0.75)
  expect(cliff).toBeGreaterThan(0.4)
  expect(skyVisibility(cliff, 0)).toBeCloseTo(cliff, 6)
  expect(skyVisibility(1, 0.7)).toBeLessThan(0.5)
  expect(skyVisibility(cliff, 0.9)).toBeLessThan(skyVisibility(cliff, 0.3))
  expect(skyVisibility(0, 1)).toBe(skyCover.floor)
  ridges[2]?.set(Number.NaN, Number.POSITIVE_INFINITY, -2, 9)
  expect(Number.isFinite(horizonOpening())).toBe(true)
  expect(skyVisibility(Number.NaN, Number.NaN)).toBe(1)
  for (const group of ridges) group.set(0, 0, 0, 0)
})
