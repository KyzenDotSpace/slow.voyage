import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  createPaint,
  finishPaint,
  layerPaint,
  paintFinish,
  paintKind,
  paintLayers,
  paintLooks,
  paintTone,
  tintPaint,
} from './paint'
import { probeBand, probeDetail, probeDue, probeFace } from './reflection-probe'

describe('paint', () => {
  test('paint is toned below full saturation and never to a dead channel', () => {
    const red = tintPaint(new THREE.Color(), '#ff0000')
    expect(red.r).toBeLessThanOrEqual(paintTone.depth)
    expect(red.g).toBeGreaterThanOrEqual(paintTone.floor)
    expect(red.b).toBeGreaterThanOrEqual(paintTone.floor)
    const blue = tintPaint(new THREE.Color(), '#0000ff')
    expect(blue.r).toBeGreaterThanOrEqual(paintTone.floor)
    expect(blue.b).toBeGreaterThan(blue.r * 5)
  })

  test('toning keeps the hue and the order of brightness', () => {
    const light = tintPaint(new THREE.Color(), '#f0f0f0')
    const dark = tintPaint(new THREE.Color(), '#303030')
    expect(light.r).toBeGreaterThan(dark.r)
    expect(light.r).toBeCloseTo(light.g, 5)
    const green = tintPaint(new THREE.Color(), '#2e7d32')
    expect(green.g).toBeGreaterThan(green.r)
    expect(green.g).toBeGreaterThan(green.b)
  })

  test('gloss finishes sit under a hard clearcoat and matte paint does not', () => {
    for (const kind of ['solid', 'metallic', 'pearl'] as const) {
      expect(paintLooks[kind].clearcoat).toBe(1)
      expect(paintLooks[kind].clearcoatRoughness).toBeLessThan(0.08)
    }
    expect(paintLooks.matte.clearcoat).toBeLessThan(0.3)
    expect(paintLooks.matte.roughness).toBeGreaterThan(paintLooks.metallic.roughness)
    expect(paintFinish.live).toBeGreaterThan(paintFinish.chase)
  })

  test('the deep finish sharpens one paint and leaves every other paint alone', () => {
    const chosen = createPaint('#a3211b')
    const other = createPaint('#a3211b')
    const uniforms = (paint: THREE.MeshPhysicalMaterial) => {
      const shader = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: THREE.ShaderLib.physical.vertexShader,
        fragmentShader: THREE.ShaderLib.physical.fragmentShader,
      }
      paint.onBeforeCompile(shader as never, {} as never)
      return shader.uniforms
    }
    const deep = uniforms(chosen)
    const plain = uniforms(other)
    expect(layerPaint(chosen, true)).toBe(paintLayers.deep.strength)
    expect(deep.paintBase?.value).toBe(paintLayers.deep.base)
    expect(deep.paintCoat?.value).toBe(paintLayers.deep.coat)
    expect(deep.paintRipple?.value.toArray()).toEqual([0.2, 0.5])
    expect(plain.paintRipple?.value.toArray()).toEqual([0.25, 0.9])
    expect(plain.paintBase?.value).toBe(1)
    expect(plain.paintCoat?.value).toBe(0.04)
    expect(layerPaint(chosen, false)).toBe(paintFinish.live)
    expect(deep.paintBase?.value).toBe(1)
    expect(deep.paintRipple?.value.toArray()).toEqual([0.25, 0.9])
  })

  test('only metallic and pearl paint carries flakes, and only pearl shifts colour', () => {
    expect(paintLooks.solid.flakes).toBe(0)
    expect(paintLooks.metallic.flakes).toBe(1)
    expect(paintLooks.pearl.flakes).toBeGreaterThan(0)
    expect(paintLooks.pearl.iridescence).toBeGreaterThan(0)
    expect(paintLooks.metallic.iridescence).toBe(0)
  })

  test('named swatches keep their finish and custom colours get a plausible one', () => {
    expect(paintKind('#c81e1e')).toBe('solid')
    expect(paintKind('#9a9c9e')).toBe('metallic')
    expect(paintKind('#f8f8f8')).toBe('pearl')
    expect(paintKind('#fefefe')).toBe('solid')
    expect(paintKind('#0a0a0b')).toBe('metallic')
  })

  test('finishing a paint applies its look to the material', () => {
    const paint = new THREE.MeshPhysicalMaterial()
    finishPaint(paint, '#343b39')
    expect(paint.roughness).toBe(paintLooks.matte.roughness)
    expect(paint.clearcoat).toBe(paintLooks.matte.clearcoat)
  })
})

describe('reflection probe', () => {
  test('each cube face is drawn in bands, one band per draw, in turn', () => {
    const turn = Array.from({ length: 6 * probeDetail.bands }, (_, slot) => ({
      face: probeFace(slot),
      band: probeBand(slot),
    }))
    expect(turn.map(({ face }) => face)).toEqual(
      [0, 1, 2, 3, 4, 5].flatMap((face) => Array(probeDetail.bands).fill(face)),
    )
    expect(new Set(turn.map(({ face, band }) => `${face} ${band}`)).size).toBe(turn.length)
    expect(probeFace(6 * probeDetail.bands)).toBe(probeFace(0))
    expect(probeBand(6 * probeDetail.bands)).toBe(probeBand(0))
  })

  test('the bands spread a face over its frames instead of drawing it at once', () => {
    const due = (cadence: number) =>
      Array.from({ length: 12 }, (_, frame) => probeDue(frame, cadence)).filter(Boolean).length
    expect(probeDetail.bands).toBe(2)
    expect(due(probeDetail.frames)).toBe(6)
    expect(due(probeDetail.frames * 3)).toBe(2)
  })
})
