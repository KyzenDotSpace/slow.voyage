import { describe, expect, it, test } from 'bun:test'
import * as THREE from 'three'
import { cleanDirt, dirtRates } from './dirt'
import {
  applyGlassFilm,
  applyGrime,
  Coverage,
  coverKinds,
  dirtSeat,
  dustSeat,
  GrimeUniforms,
  grimeReach,
  grimeSeat,
  meltSeconds,
  ScreenSpan,
  takesGrime,
} from './grime'
import { reflectSkyline, skylineShade } from './skyline'

describe('grime', () => {
  it('hands each dirt layer and the body wetness to the paint shader', () => {
    const grime = new GrimeUniforms()
    grime.show({ ...cleanDirt(), dust: 0.1, spatter: 0.2, mud: 0.3, crust: 0.4, wet: 0.5 })
    expect(grime.layers.value.toArray()).toEqual([0.1, 0.2, 0.3, 0.4])
    expect(grime.soak.value).toBe(0.5)
    const material = new THREE.MeshPhysicalMaterial()
    applyGrime(material, grime)
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <worldpos_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>\n#include <lights_physical_fragment>',
    }
    material.onBeforeCompile(
      shader as unknown as THREE.WebGLProgramParametersWithUniforms,
      null as unknown as THREE.WebGLRenderer,
    )
    expect(shader.uniforms.grimeLayers).toBe(grime.layers)
    expect(shader.uniforms.grimeMudTint).toBe(grime.mudTint)
    expect(shader.uniforms.grimeSoak).toBe(grime.soak)
    expect(shader.uniforms.grimeRise).toBe(grime.rise)
    for (const part of [
      'float grimeSeat',
      'grimeDust * grimeDustSeat',
      'grimeWake * 0.300 * smoothstep',
      'float grimeFan',
      'float grimeTail',
      'float grimeFlung',
      'float grimeCrack',
      'grimeDryMud',
    ])
      expect(shader.fragmentShader).toContain(part)
    expect(shader.fragmentShader).not.toContain('grimeScreen')
    expect(material.customProgramCacheKey()).toContain('grime-seated')
    material.dispose()
  })
  it('keeps dirt to a band above the sill that never reaches the roof', () => {
    const grime = new GrimeUniforms()
    grime.stand(0.2, 1.3)
    expect(grime.rise.value.x).toBe(0.2)
    expect(grime.rise.value.y).toBeCloseTo(1.1 * grimeReach.share, 6)
    grime.stand(0.4, 3.2)
    expect(grime.rise.value.y).toBe(grimeReach.tallest)
    grime.stand(0.3, 0.7)
    expect(grime.rise.value.y).toBe(grimeReach.shortest)
  })
  it('seats dirt low, behind the wheels and on the tail, and caps it above the waist', () => {
    const top = 0.55
    const side = { above: 0, behind: -1, rear: 0, skyward: 0 }
    expect(dirtSeat(side, top)).toBeGreaterThan(0.9)
    expect(dirtSeat({ ...side, above: top * 0.75 }, top)).toBe(grimeSeat.ceiling)
    expect(dirtSeat({ ...side, above: top * 0.3 }, top)).toBeGreaterThan(0.4)
    for (const above of [top * 1.6, top * 2, top * 3])
      expect(dirtSeat({ ...side, above }, top)).toBe(grimeSeat.ceiling)
    const beside = dirtSeat({ ...side, above: top * 0.7 }, top)
    const behindWheel = dirtSeat({ ...side, above: top * 0.7, behind: 0.3 }, top)
    const farBack = dirtSeat({ ...side, above: top * 0.7, behind: 2.5 }, top)
    expect(behindWheel).toBeGreaterThan(beside + 0.3)
    expect(farBack).toBeLessThan(behindWheel)
    expect(dirtSeat({ ...side, above: top * 0.4, rear: 1 }, top)).toBeGreaterThan(
      dirtSeat({ ...side, above: top * 0.4 }, top) + 0.1,
    )
    expect(dirtSeat({ ...side, above: 0, rear: 1 }, top)).toBeGreaterThan(
      dirtSeat({ ...side, above: top * 0.6, rear: 1 }, top) * 3,
    )
    expect(dirtSeat({ ...side, above: top * 1.3, rear: 1 }, top)).toBe(grimeSeat.ceiling)
    for (const behind of [-1, 0.3])
      expect(dirtSeat({ above: 0, behind, rear: 1, skyward: 1 }, top)).toBe(grimeSeat.ceiling)
    expect(grimeSeat.ceiling).toBeLessThan(0.2)
  })
  it('lets dust, and mud caked on after the rain, coat the tail in the wake while the sides and roof keep to the low band', () => {
    const top = 0.5
    const tail = { above: top * 1.4, behind: -1, rear: 1, skyward: 0 }
    expect(dirtSeat(tail, top)).toBe(grimeSeat.ceiling)
    expect(dustSeat(tail, top)).toBeGreaterThan(0.6)
    expect(dustSeat({ ...tail, above: top * 2.2 }, top)).toBeGreaterThan(0.25)
    expect(dustSeat({ ...tail, above: top * 4 }, top)).toBe(grimeSeat.ceiling)
    const side = { ...tail, rear: 0 }
    for (const above of [0, top * 0.5, top * 2])
      expect(dustSeat({ ...side, above }, top)).toBe(dirtSeat({ ...side, above }, top))
    expect(dustSeat({ ...tail, skyward: 1 }, top)).toBe(grimeSeat.ceiling)
    expect(grimeSeat.cakeFrom).toBeGreaterThan(dirtRates.rinse.held)
    expect(grimeSeat.cakeFull).toBeLessThan(1)
  })

  it('settles a light dust on the bonnet and roof only once the car is properly dusty', () => {
    const top = 0.5
    const roof = { above: top * 3, behind: -1, rear: 0, skyward: 1 }
    expect(dustSeat(roof, top, 0)).toBe(grimeSeat.ceiling)
    expect(dustSeat(roof, top, dirtRates.film.ceiling)).toBe(grimeSeat.ceiling)
    const offRoad = dustSeat(roof, top, dirtRates.loose.ceiling)
    expect(offRoad).toBeGreaterThan(grimeSeat.ceiling + 0.1)
    expect(offRoad).toBeLessThan(dustSeat({ ...roof, above: 0, skyward: 0 }, top) * 0.5)
    expect(dustSeat({ ...roof, skyward: 0 }, top, dirtRates.loose.ceiling)).toBe(grimeSeat.ceiling)
  })
  it('turns dirty paint, chrome and trim into a matte, unreflective dust coat', () => {
    const grime = new GrimeUniforms()
    const chrome = new THREE.MeshStandardMaterial({ metalness: 1 })
    applyGrime(chrome, grime)
    const key = chrome.customProgramCacheKey()
    const compile = chrome.onBeforeCompile
    applyGrime(chrome, grime)
    expect(chrome.customProgramCacheKey()).toBe(key)
    expect(chrome.onBeforeCompile).toBe(compile)
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <worldpos_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <emissivemap_fragment>\n#include <lights_physical_fragment>\n#include <lights_fragment_maps>',
    }
    chrome.onBeforeCompile(
      shader as unknown as THREE.WebGLProgramParametersWithUniforms,
      null as unknown as THREE.WebGLRenderer,
    )
    for (const part of [
      'metalnessFactor *= 1.0 - max(grimeDull',
      'iblIrradiance *= grimeEnvKept',
      'radiance *= grimeShineKept',
      'diffuseColor.rgb *= 1.0 - clamp(metalness, 0.0, 1.0)',
      'float grimeSettled',
    ])
      expect(shader.fragmentShader).toContain(part)
    expect(takesGrime(chrome)).toBe(true)
    const glass = new THREE.MeshPhysicalMaterial()
    glass.userData.glass = true
    const cover = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.3 })
    const seat = new THREE.MeshStandardMaterial()
    seat.name = 'seat'
    const interior = new THREE.MeshStandardMaterial()
    interior.name = 'interior'
    for (const clear of [glass, cover, seat, interior, new THREE.MeshPhongMaterial()])
      expect(takesGrime(clear)).toBe(false)
    chrome.dispose()
  })
  it('films the glass and finds the windscreen for the wiper sweep', () => {
    const grime = new GrimeUniforms()
    const glass = new THREE.MeshPhysicalMaterial()
    applyGlassFilm(glass, grime)
    const key = glass.customProgramCacheKey()
    applyGlassFilm(glass, grime)
    expect(glass.customProgramCacheKey()).toBe(key)
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <worldpos_vertex>',
      fragmentShader:
        '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <lights_physical_fragment>',
    }
    glass.onBeforeCompile(
      shader as unknown as THREE.WebGLProgramParametersWithUniforms,
      null as unknown as THREE.WebGLRenderer,
    )
    expect(shader.uniforms.grimeScreen).toBe(grime.screen)
    expect(shader.uniforms.grimeScreenHalf).toBe(grime.screenHalf)
    expect(shader.uniforms.grimeLayers).toBe(grime.layers)
    expect(shader.uniforms.grimeRain).toBe(grime.rain)
    expect(shader.uniforms.grimeSnow).toBe(grime.snow)
    expect(shader.uniforms.grimeThaw).toBe(grime.thaw)
    expect(shader.uniforms.grimeWipe).toBe(grime.wipe)
    expect(shader.uniforms.grimeBlades).toBe(grime.blades)
    for (const part of [
      'float grimePane',
      'float grimeSwept',
      'grimeBlade',
      'float grimeBead',
      'grimeFresh',
      'grimeWiper',
      'float grimeCrystal',
      'grimeFrost',
      'grimeMelted',
      'grimeRim',
      'grimeSlush',
    ])
      expect(shader.fragmentShader).toContain(part)
    expect(shader.fragmentShader).not.toContain('grimeCoats')
    const screen = new ScreenSpan()
    screen.settle(grime)
    expect(grime.screenHalf.value).toBe(0)
    screen.add({ x: -0.7, y: 0.9, z: -0.9, facing: -0.6, leaning: 0.7 })
    screen.add({ x: 0.68, y: 1.25, z: -0.3, facing: -0.6, leaning: 0.7 })
    screen.add({ x: 0.9, y: 1.4, z: 1.2, facing: 0.6, leaning: 0.7 })
    screen.add({ x: 1.1, y: 0.5, z: -0.5, facing: 0, leaning: 0 })
    screen.settle(grime)
    expect(grime.screenHalf.value).toBe(0.7)
    expect(grime.screen.value.toArray()).toEqual([0.9, -0.9, 1.25, -0.3])
    glass.dispose()
  })
  it('marks paint, foam, rinse and drying only where the tool lands', () => {
    const cover = new Coverage()
    for (const kind of coverKinds) expect(cover.share(kind)).toBe(0)
    cover.stamp('paint', 'left', 0.25, 0.4, 0.06)
    expect(cover.level('paint', 'left', 0.25, 0.4)).toBeGreaterThan(0.9)
    expect(cover.level('paint', 'left', 0.6, 0.4)).toBe(0)
    expect(cover.level('paint', 'right', 0.25, 0.4)).toBe(0)
    expect(cover.level('paint', 'top', 0.25, 0.4)).toBe(0)
    expect(cover.level('foam', 'left', 0.25, 0.4)).toBe(0)
    const share = cover.share('paint')
    expect(share).toBeGreaterThan(0)
    expect(share).toBeLessThan(0.03)
    cover.stamp('paint', 'left', 0.25, 0.4, 0.02)
    expect(cover.share('paint')).toBe(share)
    cover.fill('paint', 1)
    expect(cover.share('paint')).toBe(1)
    expect(cover.share('rinse')).toBe(0)
    cover.fill('paint', 0)
    expect(cover.share('paint')).toBe(0)
    cover.dispose()
  })
  it('lands a spray on the side it hits, or on the roof when aimed over the top', () => {
    const grime = new GrimeUniforms()
    grime.span.value.set(-2.2, 2.2, 0.34, 1.3)
    grime.stamp('foam', -0.9, 0.7, -1.1, 0.3, false)
    const along = grime.along(-1.1)
    expect(along).toBeCloseTo(0.25, 5)
    expect(grime.cover.level('foam', 'left', along, 0.7 / 1.9)).toBeGreaterThan(0.9)
    expect(grime.cover.level('foam', 'right', along, 0.7 / 1.9)).toBe(0)
    expect(grime.cover.level('foam', 'top', along, 0.5)).toBe(0)
    grime.stamp('foam', 0.4, 1.2, 1.1, 0.3, true)
    expect(grime.cover.level('foam', 'top', grime.along(1.1), 0.4 / 2.5 + 0.5)).toBeGreaterThan(0.9)
    expect(grime.cover.level('foam', 'right', grime.along(1.1), 1.2 / 1.9)).toBe(0)
    expect(grime.along(-9)).toBe(0)
    expect(grime.along(9)).toBe(1)
  })
})

test('the body shader only ever receives dirt levels between 0 and 1', () => {
  const uniforms = new GrimeUniforms()
  const state = cleanDirt()
  state.dust = Number.NaN
  state.spatter = Number.POSITIVE_INFINITY
  state.mud = -3
  state.crust = 7
  state.wet = Number.NaN
  uniforms.show(state)
  const shown = uniforms.layers.value
  expect([shown.x, shown.y, shown.z, shown.w, uniforms.soak.value]).toEqual([0, 0, 0, 1, 0])
})

function compiled(material: THREE.MeshStandardMaterial) {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  }
  material.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    {} as THREE.WebGLRenderer,
  )
  return shader
}

const renderer = { info: { render: { frame: 0 } } }

function draw(material: THREE.Material) {
  renderer.info.render.frame++
  const call = material.onBeforeRender as (...args: unknown[]) => void
  call.call(material, renderer, null, null, null, null, null)
}

function finite(value: unknown) {
  const parts = typeof value === 'number' ? [value] : (value as { toArray(): number[] }).toArray()
  return parts.every((part) => Number.isFinite(part))
}

test('every grime uniform reaches the car shaders finite, whatever was written into it', () => {
  const grime = new GrimeUniforms()
  grime.show({ ...cleanDirt(), dust: 0.4, spatter: 0.2, mud: 0.1, crust: 0.05, wet: 0.3 })
  grime.frame.value.makeTranslation(-14, -2, 3200).invert()
  grime.scrub.value = 1
  grime.slide.value = 0.1
  const body = new THREE.MeshPhysicalMaterial({ clearcoat: 1 })
  const glass = new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.4 })
  applyGrime(body, grime)
  applyGlassFilm(glass, grime)
  const shaders = [compiled(body), compiled(glass)]
  draw(body)
  const names = Object.keys(shaders[0]?.uniforms ?? {}).filter(
    (name) => name.startsWith('grime') && name !== 'grimeCoats',
  )
  expect(names).toContain('grimeFrame')
  expect(names).toContain('grimeScrub')
  expect(names).toContain('grimeTint')
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])
    for (const [index, shader] of shaders.entries())
      for (const [name, uniform] of Object.entries(shader.uniforms)) {
        if (!name.startsWith('grime') || name === 'grimeCoats') continue
        const before = typeof uniform.value === 'number' ? uniform.value : uniform.value.clone()
        if (typeof uniform.value === 'number') uniform.value = bad
        else if (uniform.value instanceof THREE.Matrix4) uniform.value.elements[5] = bad
        else if (uniform.value instanceof THREE.Color) uniform.value.g = bad
        else uniform.value.setComponent(0, bad)
        draw(index ? glass : body)
        expect(finite(uniform.value)).toBe(true)
        if (typeof before === 'number') expect(uniform.value).toBe(before)
        else expect(uniform.value.equals(before)).toBe(true)
      }
  body.color.setRGB(Number.NaN, 0.2, 0.2)
  body.envMapIntensity = Number.POSITIVE_INFINITY
  glass.opacity = Number.NaN
  draw(body)
  draw(glass)
  expect(finite(body.color)).toBe(true)
  expect(body.envMapIntensity).toBe(1)
  expect(glass.opacity).toBe(0.4)
  body.dispose()
  glass.dispose()
})

test('the body and glass shaders fall back to the clean finish when a grime term is not finite', () => {
  const grime = new GrimeUniforms()
  const body = new THREE.MeshPhysicalMaterial({ clearcoat: 1 })
  reflectSkyline(body)
  applyGrime(body, grime)
  const paint = compiled(body).fragmentShader
  expect(paint).toContain('if (grimeBroken(diffuseColor)) diffuseColor = grimeBase;')
  expect(paint).toContain(
    'if (grimeBroken(vec4(roughnessFactor))) roughnessFactor = grimeRoughBase;',
  )
  expect(paint).toContain(
    'if (grimeBroken(vec4(material.clearcoat))) material.clearcoat = grimeCoatBase;',
  )
  expect(paint).toContain('float skylineShade = (1.0 - max(grimeDull')
  expect(paint).toContain('outgoingLight += skylineSettled(skylineLight, skylineShade);')
  expect(paint).not.toContain(skylineShade)
  const glass = new THREE.MeshPhysicalMaterial({ transparent: true, clearcoat: 1 })
  reflectSkyline(glass)
  applyGlassFilm(glass, grime)
  const pane = compiled(glass).fragmentShader
  expect(pane).toContain('bool grimeBroken(vec4 value)')
  expect(pane).toContain('if (grimeBroken(vec4(grimePane))) grimePane = 0.0;')
  expect(pane).toContain('if (grimeBroken(diffuseColor)) diffuseColor = grimeGlassBase;')
  expect(pane).toContain(
    'if (grimeBroken(vec4(material.clearcoat))) material.clearcoat = grimeCoatBase;',
  )
  expect(pane).toContain('float skylineShade = 1.0 - grimePane * 0.9;')
  expect(pane.indexOf('grimePane = 0.0')).toBeLessThan(pane.indexOf('roughnessFactor = mix'))
  body.dispose()
  glass.dispose()
})

test('the body shader steps over the dirt of a clean car and the coats of an untouched one', () => {
  const grime = new GrimeUniforms()
  const body = new THREE.MeshPhysicalMaterial({ clearcoat: 1 })
  applyGrime(body, grime)
  const shader = compiled(body)
  const paint = shader.fragmentShader
  expect(shader.uniforms.grimeCovers).toBe(grime.cover.touched)
  const worn = paint.indexOf('if (grimeLayered) {')
  const coated = paint.indexOf('if (grimeCoated) {')
  expect(worn).toBeGreaterThan(0)
  expect(coated).toBeGreaterThan(worn)
  for (const part of ['float grimeRag = (grimeCloud(', 'grimeDrift = grimeCloud('])
    expect(paint.indexOf(part)).toBeGreaterThan(worn)
  for (const part of ['texture2D(grimeCoats', 'grimeBubbles = grimeNoise('])
    expect(paint.indexOf(part)).toBeGreaterThan(coated)
  expect(paint.match(/if \(grimeWorn\) \{/g)).toHaveLength(2)
  expect(paint.indexOf('grimeDots(vGrimePosition * vec3(18.0')).toBeGreaterThan(
    paint.indexOf('if (grimeThrown > 0.02) {'),
  )
  expect(paint.indexOf('grimePlate = grimeCloud(')).toBeGreaterThan(
    paint.indexOf('if (grimeCaked > 0.0) {'),
  )
  body.dispose()
})

test('a coat counts as touched from the first drop until every coat is gone', () => {
  const cover = new Coverage()
  expect(cover.touched.value).toBe(0)
  for (const kind of coverKinds) cover.fill(kind, 0)
  expect(cover.touched.value).toBe(0)
  cover.stamp('foam', 'left', 0.5, 0.5, 0.1)
  expect(cover.touched.value).toBe(1)
  cover.fill('paint', 0)
  expect(cover.touched.value).toBe(1)
  cover.fill('foam', 0)
  expect(cover.touched.value).toBe(0)
  cover.raise('rinse', 0)
  expect(cover.touched.value).toBe(0)
  cover.raise('rinse', 0.4)
  expect(cover.touched.value).toBe(1)
})

test('one look at the dirt noise works out each side of its cell once', () => {
  const body = new THREE.MeshPhysicalMaterial()
  applyGrime(body, new GrimeUniforms())
  const paint = compiled(body).fragmentShader
  const from = paint.indexOf('float grimeNoise(')
  const noise = paint.slice(from, paint.indexOf('float grimeCloud('))
  expect(noise).not.toContain('grimeHash(')
  expect(noise.match(/fract\(/g)).toHaveLength(5)
  body.dispose()
})

test('settled snow on the glass melts within a few seconds, and faster once the car is moving', () => {
  expect(meltSeconds(0)).toBeGreaterThanOrEqual(4)
  expect(meltSeconds(0)).toBeLessThanOrEqual(8)
  expect(meltSeconds(15)).toBeLessThan(meltSeconds(5))
  expect(meltSeconds(30)).toBeLessThan(meltSeconds(0) / 2)
  expect(meltSeconds(-30)).toBe(meltSeconds(30))
})
