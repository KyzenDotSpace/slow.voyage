import { expect, test } from 'bun:test'
import { ShaderChunk } from 'three'
import { preprocessed, shaderProbe } from './shader-probe'
import { bentNormal, keepBumpsFinite, steadyBumps, steadyFlats, steadyFrames } from './steady-bump'

type Triple = readonly [number, number, number]

const original = ShaderChunk.bumpmap_pars_fragment
const frames = ShaderChunk.normalmap_pars_fragment
const flats = ShaderChunk.normal_fragment_begin

function length(value: Triple) {
  return Math.hypot(value[0], value[1], value[2])
}

function unit(value: Triple): Triple {
  const size = length(value)
  return [value[0] / size, value[1] / size, value[2] / size]
}

function cross(a: Triple, b: Triple): Triple {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function shipped(across: Triple, down: Triple, normal: Triple, slope: [number, number]) {
  const sigmaX = unit(across)
  const sigmaY = unit(down)
  const r1 = cross(sigmaY, normal)
  const r2 = cross(normal, sigmaX)
  const det = sigmaX[0] * r1[0] + sigmaX[1] * r1[1] + sigmaX[2] * r1[2]
  const sign = Math.sign(det)
  const level = Math.abs(det)
  return unit([
    level * normal[0] - sign * (slope[0] * r1[0] + slope[1] * r2[0]),
    level * normal[1] - sign * (slope[0] * r1[1] + slope[1] * r2[1]),
    level * normal[2] - sign * (slope[0] * r1[2] + slope[1] * r2[2]),
  ])
}

const up: Triple = [0, 1, 0]
const degenerate: [string, Triple, Triple][] = [
  ['no change across the pixel', [0, 0, 0], [0, 0.4, -2.1]],
  ['no change down the pixel', [3.2, 0, 0.1], [0, 0, 0]],
  ['a surface seen exactly edge on', [3.2, 0, 0], [6.4, 0, 0]],
]

test('three ships a bump normal that turns into NaN on degenerate pixels', () => {
  for (const [, across, down] of degenerate)
    expect(shipped(across, down, up, [0, 0]).some(Number.isNaN)).toBe(true)
})

test('the steady bump normal stays a finite unit vector on degenerate pixels', () => {
  for (const [, across, down] of degenerate)
    for (const slope of [
      [0, 0],
      [0.002, -0.001],
    ] as [number, number][]) {
      const bent = bentNormal(across, down, up, slope)
      expect(bent.every(Number.isFinite)).toBe(true)
      expect(length(bent)).toBeCloseTo(1, 9)
    }
})

test('ordinary pixels bend exactly as three bends them', () => {
  const normal = unit([0.1, 0.95, -0.2])
  for (const [across, down, slope] of [
    [
      [0.8, 0.02, 0.01],
      [0.01, 0.3, -1.6],
      [0.004, -0.002],
    ],
    [
      [2.5, -0.4, 0.3],
      [-0.2, 0.9, -7.1],
      [-0.01, 0.006],
    ],
  ] as [Triple, Triple, [number, number]][]) {
    const bent = bentNormal(across, down, normal, slope)
    const reference = shipped(across, down, normal, slope)
    for (let axis = 0; axis < 3; axis++)
      expect(bent[axis] as number).toBeCloseTo(reference[axis] as number, 12)
  }
})

test('the shader chunk guards every normalisation it does', () => {
  const steady = steadyBumps(original)
  expect(steady).not.toBe(original)
  expect(steady).not.toContain('normalize( dFdx( surf_pos.xyz ) )')
  expect(steady).not.toContain('return normalize( abs( fDet ) * surf_norm - vGrad )')
  expect(steady).toContain('return surf_norm;')
  expect(steady).toContain('bentSpan >')
  expect(steady).toContain('vec2 dHdxy_fwd()')
  expect(steadyBumps(steady)).toBe(steady)
})

type Place = readonly [number, number, number, number, number]

function framed(chunk: string, [here, across, down]: readonly [Place, Place, Place]) {
  const text = preprocessed(chunk, { USE_NORMALMAP: '', USE_NORMALMAP_TANGENTSPACE: '' })
  const probe = shaderProbe(
    `varying vec3 eye; varying vec2 place;\n${text}`,
    'mat3 frame = getTangentFrame(eye, vec3(0.0, 1.0, 0.0), place);\nvec3 bent = frame * vec3(0.2, -0.1, 0.97);',
    ['bent'],
  )
  const at = ([x, y, z, u, v]: Place) => ({ eye: [x, y, z], place: [u, v] })
  const { values } = probe.quad((x, y) => at(x ? across : y ? down : here))
  return values.bent as unknown as Triple
}

const beyond = [1, 0, -1].map((side) => side / 0)
const road: Place = [1.4, -1, -210, 0.7, 52]
const beside: Place = [2.9, -1, -210, 1.2, 52]

test('a neighbour pixel on the horizon turns the normal of the road into NaN as three ships it', () => {
  for (const far of beyond) {
    const horizon: Place = [far, far, far, far, far]
    expect(framed(frames, [road, beside, horizon]).some(Number.isNaN)).toBe(true)
  }
})

test('beside the horizon the road keeps the normal it has', () => {
  for (const far of beyond) {
    const horizon: Place = [far, far, far, far, far]
    for (const pixels of [
      [road, beside, horizon],
      [road, horizon, beside],
      [road, horizon, horizon],
    ] as const)
      expect(framed(steadyFrames(frames), pixels)).toEqual([0, 0.97, 0])
  }
})

test('every pixel with a real neighbour gets the very frame three gives it', () => {
  const steady = steadyFrames(frames)
  for (const down of [
    [1.4, -1, -260, 0.7, 65],
    [1.41, -1.02, -210.5, 0.704, 52.2],
    [-3e5, 900, -4e7, 2e5, 1e7],
  ] as Place[]) {
    const bent = framed(steady, [road, beside, down])
    expect(bent.every(Number.isFinite)).toBe(true)
    expect(bent).toEqual(framed(frames, [road, beside, down]))
  }
  expect(framed(steady, [road, road, road])).toEqual(framed(frames, [road, road, road]))
})

test('the normal map frame is patched once and other text is left alone', () => {
  const steady = steadyFrames(frames)
  expect(steady).not.toBe(frames)
  expect(steadyFrames(steady)).toBe(steady)
  expect(steady).not.toContain('det == 0.0')
  expect(steadyFrames('mat3 other() {}')).toBe('mat3 other() {}')
})

function faced(chunk: string, [here, across, down]: readonly [Triple, Triple, Triple]) {
  const probe = shaderProbe(
    'varying vec3 vViewPosition;',
    preprocessed(chunk, { FLAT_SHADED: '' }).replace(/float faceDirection[^;]*;/, ''),
    ['normal'],
  )
  const { values } = probe.quad((x, y) => ({ vViewPosition: x ? across : y ? down : here }))
  return values.normal as unknown as Triple
}

const rim: Triple = [38, -14, 258]
const along: Triple = [39, -14, 258]

test('a thin edge of a distant mast has no usable flat normal as three ships it', () => {
  for (const far of beyond)
    expect(faced(flats, [rim, along, [far, far, far]]).some(Number.isNaN)).toBe(true)
  for (const down of [[40, -14, 258], rim] as Triple[])
    expect(length(faced(flats, [rim, along, down])) > 0.5).toBe(false)
})

test('a flat normal without a finite plane looks at the eye', () => {
  const steady = steadyFlats(flats)
  const eye = unit(rim)
  for (const down of [
    ...beyond.map((far): Triple => [far, far, far]),
    [40, -14, 258],
    rim,
  ] as Triple[])
    for (const pixels of [
      [rim, along, down],
      [rim, down, along],
      [rim, down, down],
    ] as const) {
      const normal = faced(steady, pixels)
      for (let axis = 0; axis < 3; axis++)
        expect(normal[axis] as number).toBeCloseTo(eye[axis] as number, 9)
    }
})

test('every flat pixel with a real plane keeps the normal three gives it', () => {
  const steady = steadyFlats(flats)
  for (const down of [
    [38, -13.5, 258],
    [37.9, -14.1, 260.4],
    [-4e5, 9e3, 3e6],
  ] as Triple[]) {
    const normal = faced(steady, [rim, along, down])
    const reference = faced(flats, [rim, along, down])
    expect(length(normal)).toBeCloseTo(1, 9)
    for (let axis = 0; axis < 3; axis++)
      expect(normal[axis] as number).toBeCloseTo(reference[axis] as number, 12)
  }
})

test('the flat normal is mended once, in the chunk every flat material reads', () => {
  const steady = steadyFlats(flats)
  expect(steady).not.toBe(flats)
  expect(steadyFlats(steady)).toBe(steady)
  expect(steady).not.toContain('normalize( cross(')
  const held = {
    bump: ShaderChunk.bumpmap_pars_fragment,
    frame: ShaderChunk.normalmap_pars_fragment,
    flat: ShaderChunk.normal_fragment_begin,
  }
  keepBumpsFinite()
  expect(ShaderChunk.normal_fragment_begin).toBe(steadyFlats(flats))
  ShaderChunk.bumpmap_pars_fragment = held.bump
  ShaderChunk.normalmap_pars_fragment = held.frame
  ShaderChunk.normal_fragment_begin = held.flat
})
