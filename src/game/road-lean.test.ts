import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { roadways } from './road'
import { RoadSurface } from './road-surface'

function pixel() {
  const flat = new THREE.Texture()
  const road = new RoadSurface(
    flat,
    { albedo: flat, normal: flat, orm: flat },
    { value: null },
    { value: 0 },
    false,
    roadways.normal,
  )
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  road.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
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

const noise = /field(?:Variation(?:At|Steady)|GrainAt)\(/g

test('an unbroken road never looks for potholes', () => {
  const source = pixel()
  const block = guarded(source, 'if (roadWear.y > 0.0) {')
  for (const name of ['roadHole', 'roadRim', 'roadPit']) {
    expect(source).toContain(`float ${name} = 0.0;`)
    expect(block).toContain(`\n${name} = smoothstep(`)
  }
  const pit = guarded(source, 'if (roadPit > 0.0) {')
  expect(pit).toContain('float roadDeep = texture2D(roadConditionMap')
  expect(pit.match(noise)?.length).toBe(3)
  expect(source.split('roadBelow * ').length).toBe(pit.split('roadBelow * ').length)
})

test('a road without a patch pays only for the question whether there is one', () => {
  const block = guarded(pixel(), 'if (roadPatchHas > 0.0) {')
  expect(block).toContain('roadPatchRoll.yzw = ')
  expect(block).toContain('\nroadPatch = (1.0 - smooth')
  expect(block).toContain('\nroadPatchRim = roadLine')
})

test('a line drawn inside a branch never grows wider than its own pixel', () => {
  const source = pixel()
  const line = guarded(source, 'float roadLineWide(float offset, float width, float spread)')
  expect(line).toContain('min(spread, roadFoot * 6.0) * 1.3')
  expect(guarded(source, 'float roadLine(float offset, float width)')).toContain(
    'return roadLineWide(offset, width, roadStep(fwidth(offset)));',
  )
  const foot = source.indexOf('roadFoot = length(abs(roadSteps[0]) + abs(roadSteps[1]));')
  expect(foot).toBeGreaterThan(0)
  expect(source.search(/roadPatchRim = roadLine\(/)).toBeGreaterThan(foot)
})

test('a joint is drawn only close to it', () => {
  const block = guarded(pixel(), 'if (abs(roadJointOff) < abs(roadFrame.x) * ')
  expect(block).toContain('float roadJointAt = roadJointOff - ')
  expect(block).toContain('roadJoint = roadLine(roadJointAt')
})

test('oil, seals and cracks are drawn only where they carry weight', () => {
  const source = pixel()
  for (const opening of [
    'if (roadShone || abs(roadLaneMid) < 2.6) {',
    'if (roadSealZone > 0.0) {',
    'if (roadWear.z > 0.0 && abs(roadCrossLine) < max(0.07, roadCrossSpread * 1.3)) {',
    'if (roadSkid > 0.0) {',
    'if (roadCrackZone > 0.0 || roadHairRun > 0.0 || roadCrossOpen > 0.0) {',
  ])
    expect(guarded(source, opening).length).toBeGreaterThan(opening.length + 40)
  expect(source).toContain('if (roadCrackLift > roadCrackFrom - 1.0 && roadWear.z > 0.0) {')
})

test('a line that is skipped away from its middle measures its pixel before it is skipped', () => {
  const source = pixel()
  for (const name of ['roadSeal', 'roadCross']) {
    const at = name === 'roadSeal' ? 'roadSealAt' : 'roadCrossLine'
    const measured = source.indexOf(`float ${name}Spread = roadStep(fwidth(${at}));`)
    expect(measured, name).toBeGreaterThan(0)
    expect(source.indexOf(`abs(${at}) < max(0.07, ${name}Spread * 1.3)`)).toBeGreaterThan(measured)
  }
  expect(0.03 + 0.04).toBeLessThanOrEqual(0.07)
})

test('noise first read inside a branch brings the size of its pixel along', () => {
  const source = pixel()
  const once = guarded(source, 'float roadSurfaceOnce()')
  expect(once).toContain('fieldVariationSteady(')
  expect(once).toContain('roadSteps[0] * 45.0, roadSteps[1] * 45.0')
  expect(guarded(source, 'float fieldVariationSteady(').match(/textureGrad\(/g)?.length).toBe(3)
  const steps = source.indexOf(
    'roadSteps = mat2(roadStepPair(dFdx(roadPosition)), roadStepPair(dFdy(roadPosition)));',
  )
  const [, main = ''] = source.split('void main() {')
  expect(steps).toBeGreaterThan(0)
  expect(steps).toBeLessThan(source.length - main.length + main.indexOf('roadSurfaceOnce()'))
})

test('rain by day reads nothing for lamps that are off', () => {
  const source = pixel()
  expect(source).toContain(
    'bool roadShone = roadLamplight > 0.0 && (roadWetnessField > 0.0 || roadPuddleLevelField < 2.0);',
  )
  expect(source).toContain('if (roadShone || roadSnowField + roadWear.y > 0.0) roadSurfaceNoise = ')
  expect(guarded(source, 'if (roadShone && roadLampWet > 0.0) {')).toContain('float roadShard')
})
