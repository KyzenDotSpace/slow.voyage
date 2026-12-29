import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { matte, matteLook } from './matte'
import { createPaint, paintTone, tintPaint } from './paint'
import { probeBand, probeDetail, probeDue, probeFace } from './reflection-probe'
import { skylineShare } from './skyline'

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

  test('every paint is matte, whatever its colour', () => {
    for (const color of ['#c81e1e', '#9a9c9e', '#f8f8f8', '#0a0a0b']) {
      const paint = createPaint(color)
      expect(paint.roughness).toBe(matteLook.roughness)
      expect(paint.metalness).toBe(0)
      expect(skylineShare(paint)).toBeNull()
    }
  })

  test('a shiny surface turns matte and a dull one stays as dull as it was', () => {
    const chrome = matte(
      new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.1, clearcoat: 1 }),
    )
    expect(chrome.roughness).toBe(matteLook.roughness)
    expect(chrome.clearcoat).toBe(0)
    expect(matte(new THREE.MeshStandardMaterial({ roughness: 0.95 })).roughness).toBe(0.95)
    const pane = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.05 })
    expect(matte(pane).roughness).toBe(matteLook.glass)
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
