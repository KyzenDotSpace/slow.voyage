import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { MeadowMaterial, nearGround, verge } from './ground'
import { defaults } from './world'

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

function pixel(whole = false, season = defaults.season) {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  const material = new MeadowMaterial(
    new THREE.Texture(),
    { ...defaults, landscape: 'fjord', season },
    false,
  )
  if (whole) material.write(shader)
  else material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader.fragmentShader
}

function guarded(source: string, opening: string) {
  const start = source.indexOf(opening)
  expect(start, opening).toBeGreaterThan(-1)
  let depth = 0
  for (let at = source.indexOf('{', start); at < source.length; at++) {
    if (source[at] === '{') depth++
    if (source[at] === '}' && --depth === 0) return source.slice(start, at + 1)
  }
  throw new Error(`${opening} never closes`)
}

test('terraces, loose stones and the middle tone are worked out only where they show', () => {
  const source = pixel()
  expect(guarded(source, 'if (middleGround > 0.0) {')).toContain('float fieldRough = ')
  expect(
    guarded(source, 'if (fieldSlope > 0.1 && fieldSlope < 0.6 && fieldPatch > 0.5) {'),
  ).toContain('float fieldTerrace = ')
  expect(guarded(source, 'if (fieldSlope > 0.2) {')).toContain('float fieldLoose = ')
  for (const share of ['fieldStraw', 'fieldAltitude', 'fieldBare'])
    expect(source).toContain(`if (${share} > 0.0) diffuseColor.rgb = mix(`)
})

test('near ground skips the far look, its bump and the lights it does not get', () => {
  const source = pixel()
  const far = guarded(source, 'if (farVeiled > 0.0) {')
  for (const part of ['farHollow', 'farRib', 'farWhite', 'farSteep'])
    expect(far).toContain(`float ${part} = `)
  expect(source).toContain('float farSky = 1.0;\nif (farVeiled > 0.0) {')
  expect(guarded(source, 'if (farUnshaded > 0.0) {')).toContain('float farLean = ')
  expect(source).toContain(
    'farBumped += abs(dFdx(farBumped));\nfarBumped += abs(dFdy(farBumped));\nif (fieldFarBump > 0.5 && farBumped > 0.0) normal = perturbNormalArb(',
  )
  expect(source).toContain('if (fieldSwardFar > 0.0) reflectedLight.directDiffuse *= ')
  expect(source).toContain('if (sheerFace > 0.0) reflectedLight.indirectDiffuse += ')
  expect(source).not.toContain('fieldFrost')
  expect(pixel(false, 'winter')).toContain(
    'if (rockBlend * fieldFrost > 0.0) reflectedLight.indirectDiffuse += ',
  )
})

test('only rock pays for the three rock directions', () => {
  const source = pixel()
  expect(source).toContain('vec3 rockWeights = rockBlend > 0.0 ? pow(abs(normalize(fieldNormal))')
  expect(source).toContain('if (rockBlend > 0.0) rockWeights /= dot(')
  expect(source).toContain('if (rockBlend > 0.0) rockAxes /= dot(')
})

test('close ground takes its slow noise from the corners and cliffs keep their own', () => {
  const source = pixel(true)
  expect(source).toContain('float fieldLate = fieldSheer < 1.0 ? 1.0 : smoothstep(')
  expect(source.split(', fieldLate > 0.0 ? field').length).toBe(5)
  expect(nearGround.fineHandover[1]).toBeLessThan(nearGround.sheerHandover[0])
  expect(nearGround.fineHandover[0]).toBeLessThan(nearGround.fineHandover[1])
})

test('the gravel edge reads its finest noise only where the edge can still move', () => {
  const source = pixel()
  expect(source).toMatch(/float gravelFray = gravelNear < [\d.]+ \? fieldGrainKept\(/)
  expect(source).toMatch(
    /float gravelTuft = gravelNear > -[\d.]+ && gravelNear < [\d.]+ \? fieldGrainKept\(/,
  )
  expect(source).toContain('if (apronNoise > 0.2 && apronNoise < 0.6) apronNoise += fieldFineAt(')
  expect(verge.tuftReach).toBeGreaterThan(0.09 + verge.tuft / 2)
})
