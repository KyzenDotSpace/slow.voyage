import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { beamGlow, beamLayout, hazeLook, insideHaze, Lamps } from './lamps'

function compiled(samples: number = hazeLook.samples) {
  const body = beamGlow
    .replace(/float beamGlow\(([^)]*)\)/, (_, names: string) => {
      return `function beamGlow(${names.replaceAll('float ', '')})`
    })
    .replace(/\b(float|int) (?=\w+ = )/g, 'let ')
    .replaceAll('float(index)', 'index')
    .replace(`/ ${hazeLook.samples.toFixed(1)};`, `/ ${samples};`)
    .replace(`index < ${hazeLook.samples};`, `index < ${samples};`)
  return new Function(
    `const { abs, min, max, exp, sqrt, tan, atan } = Math
    const clamp = (value, low, high) => min(high, max(low, value))
    ${body}
    return beamGlow`,
  )() as (...values: number[]) => number
}

const glow = compiled()
const lampHeight = 0.65
const beneath = 100000
const degree = Math.PI / 180

function along(eye: THREE.Vector3, ray: THREE.Vector3, limit = Number.POSITIVE_INFINITY, high = 0) {
  const { drop } = beamLayout
  const lift = (at: THREE.Vector3) => at.y * Math.cos(drop) + at.z * Math.sin(drop)
  const ahead = (at: THREE.Vector3) => at.z * Math.cos(drop) - at.y * Math.sin(drop)
  const ground = ray.y < 0 ? -(eye.y + lampHeight) / ray.y : 200
  return [
    eye.x,
    lift(eye),
    ahead(eye),
    beneath,
    ray.x,
    lift(ray),
    ahead(ray),
    ray.y,
    Math.min(200, ground, limit),
    high,
  ]
}

function look(eye: THREE.Vector3, target: THREE.Vector3) {
  const forward = target.clone().sub(eye).normalize()
  const across = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
  const above = new THREE.Vector3().crossVectors(across, forward)
  return (turn: number, up: number) =>
    forward
      .clone()
      .addScaledVector(across, Math.tan(turn * degree))
      .addScaledVector(above, Math.tan(up * degree))
      .normalize()
}

const lamp = new THREE.Vector3(0, 0, 0.5)
const beside = new THREE.Vector3(0, 0, 5)
const beyond = new THREE.Vector3(0, 0, 15)
const views: Record<string, { eye: THREE.Vector3; target: THREE.Vector3 }> = {
  front: { eye: new THREE.Vector3(0.6, 1.35, 6), target: lamp },
  'three-quarter': { eye: new THREE.Vector3(4, 1.35, 5), target: lamp },
  side: { eye: new THREE.Vector3(6, 0.8, 5), target: beside },
  'far side': { eye: new THREE.Vector3(14, 1.2, 8), target: beside },
  chase: { eye: new THREE.Vector3(0.7, 1.9, -9), target: beyond },
  bonnet: { eye: new THREE.Vector3(0.5, 0.6, -1), target: beyond },
  'inside the beam': { eye: new THREE.Vector3(0.3, 0.6, 15), target: lamp },
}

function sweeps(eye: THREE.Vector3, target: THREE.Vector3, step = 0.05) {
  const ray = look(eye, target)
  const lines: number[][] = []
  for (const up of [4, 2, 0, -2, -4, -8, -16]) {
    const line: number[] = []
    for (let turn = -60; turn <= 60; turn += step) line.push(glow(...along(eye, ray(turn, up))))
    lines.push(line)
  }
  for (const turn of [-20, -10, -4, 0, 4, 10, 20]) {
    const line: number[] = []
    for (let up = -30; up <= 30; up += step) line.push(glow(...along(eye, ray(turn, up))))
    lines.push(line)
  }
  return lines
}

describe('lamp haze', () => {
  for (const [name, { eye, target }] of Object.entries(views))
    test(`has no step in brightness across the beam edge seen from the ${name}`, () => {
      const lines = sweeps(eye, target)
      const brightest = Math.max(...lines.flat())
      expect(brightest).toBeGreaterThan(0.05)
      for (const values of lines)
        for (let index = 1; index < values.length; index++) {
          const [before = 0, after = 0] = [values[index - 1], values[index]]
          expect(Math.abs(after - before)).toBeLessThan(brightest * 0.035)
          if ((before === 0) !== (after === 0))
            expect(Math.max(before, after)).toBeLessThan(brightest * 0.002)
        }
    })

  test('fades steadily with distance from the lamp', () => {
    const levels = [2, 4, 6, 9, 13, 18, 24, 30].map((ahead) =>
      glow(...along(new THREE.Vector3(12, 0, ahead), new THREE.Vector3(-1, -0.02, 0).normalize())),
    )
    for (const [index, level] of levels.entries())
      if (index) expect(level).toBeLessThan(levels[index - 1] ?? 0)
    expect(levels.at(-1)).toBeLessThan((levels[0] ?? 0) * 0.02)
    expect(levels[4]).toBeGreaterThan((levels[0] ?? 0) * 0.05)
  })

  test('hangs below the dipped cutoff and rises with the main beam', () => {
    const across = (height: number, high = 0) =>
      glow(
        ...along(
          new THREE.Vector3(12, height, 8),
          new THREE.Vector3(-1, 0, 0),
          Number.POSITIVE_INFINITY,
          high,
        ),
      )
    expect(across(1)).toBeLessThan(across(-0.2) * 0.45)
    expect(across(1.6)).toBeLessThan(across(-0.2) * 0.1)
    expect(across(1, 1)).toBeGreaterThan(across(1) * 1.3)
  })

  test('melts away over a wide band above the beam and beside it', () => {
    const band = (levels: number[]) => {
      const brightest = Math.max(...levels)
      const peak = levels.indexOf(brightest)
      const fall = levels.slice(peak)
      const from = fall.findIndex((level) => level < brightest * 0.8)
      return (fall.findIndex((level) => level < brightest * 0.1) - from) * 0.02
    }
    const heights = Array.from({ length: 500 }, (_, index) => -0.5 + index * 0.02)
    for (const ahead of [2, 5, 10, 16]) {
      const above = heights.map((height) =>
        glow(...along(new THREE.Vector3(14, height, ahead), new THREE.Vector3(-1, 0, 0))),
      )
      expect(band(above)).toBeGreaterThan(0.18 + ahead * 0.04)
      const beside = heights.map((side) =>
        glow(...along(new THREE.Vector3(side + 0.5, 6, ahead), new THREE.Vector3(0, -1, 0))),
      )
      expect(band(beside)).toBeGreaterThan(0.18 + ahead * 0.04)
    }
  })

  test('lets the scene depth end the glow instead of the shape of the mesh', () => {
    const lamps = new Lamps()
    lamps.fit([[0.6, 0.7, -2]], [])
    lamps.setLevel('high')
    const beams = lamps.group.children.find((child) => child instanceof THREE.Mesh) as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.ShaderMaterial
    >
    const draw = (camera: THREE.Camera) =>
      beams.onBeforeRender(
        {} as THREE.WebGLRenderer,
        new THREE.Scene(),
        camera,
        beams.geometry,
        beams.material,
        new THREE.Group(),
      )
    const facing = () => {
      const { start } = beams.geometry.drawRange
      const position = beams.geometry.getAttribute('position')
      const corners = [0, 1, 2].map((at) =>
        new THREE.Vector3().fromBufferAttribute(
          position,
          beams.geometry.index?.getX(start + at) ?? 0,
        ),
      ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
      const triangle = new THREE.Triangle(...corners)
      return triangle
        .getNormal(new THREE.Vector3())
        .dot(triangle.getMidpoint(new THREE.Vector3()).sub(new THREE.Vector3(0.6, 0.7, -14)))
    }
    const renderer = { extensions: { has: () => false } } as unknown as THREE.WebGLRenderer
    const target = new THREE.WebGLRenderTarget(8, 4, {
      samples: 2,
      depthTexture: new THREE.DepthTexture(8, 4),
    })
    const outside = new THREE.PerspectiveCamera()
    outside.position.set(0, 2, 6)
    const within = new THREE.PerspectiveCamera()
    within.position.set(0.6, 0.6, -12)
    for (const camera of [outside, within]) camera.updateMatrixWorld()
    const { version } = beams.material
    lamps.update(1, 0, 1, 3, 100, true, [0, 0])
    lamps.soften(renderer, target)
    expect(beams.material.uniforms.softDepth?.value).toBe(target.depthTexture)
    for (const camera of [outside, within]) {
      draw(camera)
      expect(beams.material.depthTest).toBe(false)
      expect(facing()).toBeLessThan(0)
    }
    lamps.update(1, 0, 1, 3, 100, true, [0, 0])
    lamps.soften(renderer, null)
    expect(beams.material.uniforms.floorHeight?.value).toBe(3)
    draw(outside)
    expect(beams.material.depthTest).toBe(true)
    expect(facing()).toBeGreaterThan(0)
    expect(beams.material.side).toBe(THREE.FrontSide)
    expect(beams.material.version).toBe(version)
    lamps.dispose()
    target.dispose()
  })

  test('grows without a step as the scene behind it moves away', () => {
    const eye = views.side?.eye ?? lamp
    const ray = look(eye, beside)(0, 0)
    const full = glow(...along(eye, ray))
    let before = glow(...along(eye, ray, 0))
    expect(before).toBe(0)
    for (let limit = 0.05; limit < 14; limit += 0.05) {
      const level = glow(...along(eye, ray, limit))
      expect(level).toBeGreaterThan(before - full * 0.02)
      expect(level - before).toBeLessThan(full * 0.05)
      before = level
    }
    expect(before).toBeCloseTo(full, 5)
  })

  test('takes few enough samples to be cheap and enough to match a fine march', () => {
    expect(hazeLook.samples).toBeLessThanOrEqual(6)
    const fine = compiled(400)
    for (const { eye, target } of Object.values(views)) {
      const ray = look(eye, target)
      const brightest = Math.max(...sweeps(eye, target, 0.5).flat())
      for (let turn = -30; turn <= 30; turn += 3)
        for (let up = -20; up <= 6; up += 2) {
          const line = along(eye, ray(turn, up))
          expect(Math.abs(glow(...line) - fine(...line))).toBeLessThan(brightest * 0.08)
        }
    }
  })

  test('knows when the camera sits in the beam', () => {
    const spot = [0.5, lampHeight, -2] as const
    expect(insideHaze(new THREE.Vector3(0.5, 0.5, -14), spot)).toBe(true)
    expect(insideHaze(new THREE.Vector3(0.5, 3.5, -8), spot)).toBe(false)
    expect(insideHaze(new THREE.Vector3(0.5, 0.65, 2), spot)).toBe(false)
    expect(insideHaze(new THREE.Vector3(0.5, 0.65, -2 - beamLayout.reach - 1), spot)).toBe(false)
  })
})
