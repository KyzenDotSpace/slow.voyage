import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { roadCoordinates } from './road'
import {
  catenary,
  poleRise,
  utilityLayout,
  utilityLine,
  utilityPoles,
  utilityShare,
  utilitySide,
  wireAir,
  wireAnchor,
  wireDrawn,
  wireMaterial,
  wireReach,
  wireStrands,
  wireVeil,
} from './utility'
import { defaults, World } from './world'

const world = new World({ ...defaults, landscape: 'highlands', seed: 4 })

test('wires sag about 1.6 percent of the span at the middle and meet each pole', () => {
  const span = utilityLayout.span
  const sag = span * utilityLayout.sag
  expect(catenary(span, sag, 0)).toBeCloseTo(0, 6)
  expect(catenary(span, sag, span)).toBeCloseTo(0, 6)
  expect(-catenary(span, sag, span / 2)).toBeCloseTo(sag, 1)
  expect(catenary(span, sag, span / 4)).toBeGreaterThan(catenary(span, sag, span / 2))
})

test('a line keeps one side of the road for a long stretch', () => {
  const stretch = utilityLayout.stretch
  for (let index = 0; index < 20; index++) {
    const s = index * stretch + 5
    expect(utilitySide(world, s)).toBe(utilitySide(world, s + stretch - 10))
  }
})

test('some stretches have no line, most do, matching the landscape share', () => {
  let lined = 0
  const count = 400
  for (let index = 0; index < count; index++)
    if (utilitySide(world, index * utilityLayout.stretch)) lined++
  expect(lined / count).toBeGreaterThan(utilityShare.highlands - 0.12)
  expect(lined / count).toBeLessThan(utilityShare.highlands + 0.12)
})

test('poles stand clear of the road and are evenly spaced', () => {
  const poles = utilityPoles(world, 0, 4000)
  expect(poles.length).toBeGreaterThan(20)
  for (const pole of poles) {
    const distance = Math.abs(roadCoordinates(world, pole.x, pole.s).distance)
    expect(distance).toBeGreaterThan(utilityLayout.offset - 1)
    expect(pole.station % utilityLayout.span).toBe(0)
  }
})

test('every wire hangs from an insulator on each crossarm', () => {
  const line = utilityLine(world, 0, 4000)
  expect(line.frames.length).toBe(line.poles.length)
  expect(line.wires.length).toBeGreaterThan(line.poles.length * 0.7)
  const pole = line.poles[0]
  if (!pole) throw new Error('expected a pole')
  for (let wire = 0; wire < utilityLayout.wires.length; wire++) {
    const anchor = wireAnchor(pole, wire)
    const crown = poleRise(pole, 0, anchor.rise)
    expect(anchor.y).toBeGreaterThan(pole.y + utilityLayout.height - 0.5)
    expect(Math.hypot(anchor.x - crown.x, anchor.y - crown.y, anchor.s - crown.s)).toBeCloseTo(
      Math.abs(utilityLayout.wires[wire] ?? 0),
      5,
    )
  }
  for (const geometry of [...line.frames, ...line.wires]) geometry.dispose()
})

test('poles lean a little each way and a few old ones lean further, never past the weathered limit', () => {
  const poles = utilityPoles(world, 0, 40000)
  const leans = poles.map((pole) => Math.abs(pole.lean))
  expect(Math.max(...leans)).toBeLessThanOrEqual(utilityLayout.old.lean)
  expect(new Set(poles.map((pole) => pole.lean.toFixed(7))).size).toBeGreaterThan(
    poles.length * 0.9,
  )
  const old = poles.filter((pole) => pole.old).length / poles.length
  expect(old).toBeGreaterThan(0.02)
  expect(old).toBeLessThan(0.1)
  for (const pole of poles)
    if (!pole.old) expect(Math.abs(pole.lean)).toBeLessThanOrEqual(utilityLayout.lean)
  expect(utilityPoles(world, 0, 40000)).toEqual(poles)
})

test('wires never pass below the height of a lorry', () => {
  const span = utilityLayout.span
  const lowest =
    utilityLayout.height -
    utilityLayout.arm.below +
    catenary(span, span * utilityLayout.sag, span / 2)
  expect(lowest).toBeGreaterThan(5)
})

test('wires never draw thinner than a pixel at any distance or picture height', () => {
  const focal = 1 / Math.tan((55 * Math.PI) / 360)
  for (const lines of [360, 720, 1080, 2160]) {
    let last = 1
    for (let distance = 1; distance < 600; distance += 3) {
      const { pixels, opacity } = wireDrawn(distance, lines, focal)
      expect(pixels).toBeGreaterThanOrEqual(wireReach.width - 0.001)
      expect(opacity).toBeLessThanOrEqual(last)
      expect(opacity).toBeGreaterThanOrEqual(wireReach.least)
      last = opacity
    }
    expect(last).toBeLessThan(0.5)
  }
  expect(wireDrawn(2, 1080, focal).opacity).toBe(1)
})

test('a faint wire carries the haze of the ground behind it but never lightens the sky', () => {
  const material = wireMaterial()
  expect(material.blending).toBe(THREE.CustomBlending)
  expect(material.blendSrc).toBe(THREE.DstAlphaFactor)
  expect(material.blendDst).toBe(THREE.OneMinusSrcAlphaFactor)
  expect([material.blendSrcAlpha, material.blendDstAlpha]).toEqual([
    THREE.ZeroFactor,
    THREE.OneFactor,
  ])
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  material.onBeforeCompile(shader as never, null as never)
  expect(shader.fragmentShader).toContain('fogColor * (wireVeil * (1.0 - gl_FragColor.a))')
  expect(shader.uniforms.wireVeil?.value).toBe(0)
  expect(wireAir(0)).toBe(wireVeil.clear)
  expect(wireAir(0.008)).toBeCloseTo(wireVeil.wet)
  expect(wireAir(0.002)).toBeLessThan(wireAir(0.0015))
})

test('wires that cross in the picture add the haze behind them only once', () => {
  const material = wireMaterial()
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2('#ffffff', 0)
  const draw = (target: THREE.WebGLRenderTarget | null) => {
    const renderer = {
      getRenderTarget: () => target,
      getDrawingBufferSize: (size: THREE.Vector2) => size.set(640, 360),
    }
    material.onBeforeRender(
      renderer as never,
      scene,
      null as never,
      null as never,
      null as never,
      null as never,
    )
  }
  draw(new THREE.WebGLRenderTarget(4, 4, { depthTexture: new THREE.DepthTexture(4, 4) }))
  expect(material.blendDstAlpha).toBe(THREE.ZeroFactor)
  draw(null)
  expect(material.blendDstAlpha).toBe(THREE.OneFactor)
  const layered = (wires: number, ground: number) => {
    const share = wireReach.least
    let picture = ground
    let mark = 1
    for (let wire = 0; wire < wires; wire++) {
      picture = picture * (1 - share) + wireVeil.clear * (1 - share) * mark
      mark = 0
    }
    return picture
  }
  for (const wires of [1, 2, 3, 6]) expect(layered(wires, 0.8)).toBeLessThanOrEqual(0.8)
})

test('wire strands pass through every point and face outward', () => {
  const run = [
    new THREE.Vector3(0, 5, 0),
    new THREE.Vector3(3, 4.6, -8),
    new THREE.Vector3(6, 5.2, -16),
  ]
  const strands = wireStrands([run, run]) as THREE.BufferGeometry
  const position = strands.getAttribute('position')
  const normal = strands.getAttribute('normal')
  expect(position.count).toBe(18)
  for (const [step, point] of run.entries()) {
    const middle = new THREE.Vector3()
    for (let side = 0; side < 3; side++)
      middle.add(new THREE.Vector3().fromBufferAttribute(position, step * 3 + side))
    expect(middle.divideScalar(3).distanceTo(point)).toBeLessThan(0.000001)
  }
  const index = strands.getIndex() as THREE.BufferAttribute
  const corner = (at: number) => new THREE.Vector3().fromBufferAttribute(position, index.getX(at))
  for (let at = 0; at < index.count; at += 3) {
    const face = corner(at + 1)
      .sub(corner(at))
      .cross(corner(at + 2).sub(corner(at)))
    const outward = new THREE.Vector3()
    for (let step = 0; step < 3; step++)
      outward.add(new THREE.Vector3().fromBufferAttribute(normal, index.getX(at + step)))
    expect(face.dot(outward)).toBeGreaterThan(0)
  }
  expect(wireStrands([])).toBeNull()
})
