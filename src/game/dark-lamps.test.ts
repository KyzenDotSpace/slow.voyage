import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { shadeClouds } from './cloud-shade'
import { lampIsLit, skipDarkLamps } from './dark-lamps'
import { MeadowMaterial } from './ground'
import { beamSpread, spotBackscatter } from './lamps'
import { createPaint } from './paint'
import { steadyLamps } from './road-surface'
import { chunked } from './shader-probe'
import { receiveUnbiasedShadows } from './shadow-receiver'
import { litUnder } from './shelter'
import { shadeTerrain } from './terrain-light'
import { defaults } from './world'

const chunks = THREE.ShaderChunk
const plain = chunks.lights_fragment_begin
const lit = '#include <lights_fragment_begin>'

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  shadeTerrain()
  shadeClouds()
  skipDarkLamps()
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

const count = (text: string, part: string) => text.split(part).length - 1

function loops(source: string) {
  return [
    ...source.matchAll(/i < NUM_(\w+)_LIGHTS;[\s\S]*?\{([\s\S]*?)\}\s+#pragma unroll_loop_end/g),
  ].map(([, kind, body = '']) => ({ kind, body }))
}

function expectSkips(source: string) {
  const known = new Map(loops(source).map(({ kind, body }) => [kind, body]))
  for (const [kind, lamp, reader] of [
    ['POINT', 'pointLight', 'getPointLightInfo('],
    ['SPOT', 'spotLight', 'getSpotLightInfo('],
  ] as const) {
    const body = known.get(kind) ?? ''
    const steps = [
      `${lamp} = ${lamp}s[ i ];`,
      lampIsLit(lamp),
      reader,
      lampIsLit('directLight'),
      'RE_Direct( directLight',
    ].map((part) => body.indexOf(part))
    expect(steps[0]).toBeGreaterThanOrEqual(0)
    expect(steps).toEqual([...steps].sort((a, b) => a - b))
    expect(count(body, '{')).toBe(count(body, '}'))
  }
  const sun = known.get('DIR') ?? ''
  expect(sun).toContain('RE_Direct( directLight')
  expect(sun).not.toContain(lampIsLit('directLight'))
}

function compiled(material: THREE.Material, base: 'physical' | 'standard' | 'lambert') {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib[base].vertexShader,
    fragmentShader: THREE.ShaderLib[base].fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return chunked(shader.fragmentShader, ['lights_fragment_begin'])
}

test('the skip goes in once and only adds to the lamp loops', () => {
  const once = chunks.lights_fragment_begin
  skipDarkLamps()
  expect(chunks.lights_fragment_begin).toBe(once)
  expect(count(once, 'if ( ')).toBeGreaterThan(count(plain, 'if ( '))
  expect(count(once, 'RE_Direct( directLight')).toBe(count(plain, 'RE_Direct( directLight'))
  expect(count(once, '#if')).toBe(count(once, '#endif'))
  expect(count(once, '{')).toBe(count(once, '}'))
  expectSkips(once)
})

test('every lit shader of the renderer skips lamps that are dark', () => {
  const shaders = Object.values(THREE.ShaderLib).filter(({ fragmentShader }) =>
    fragmentShader.includes(lit),
  )
  expect(shaders.length).toBeGreaterThanOrEqual(4)
  for (const { fragmentShader } of shaders)
    expectSkips(chunked(fragmentShader, ['lights_fragment_begin']))
})

test('materials that write their own light loop keep the skip', () => {
  expectSkips(spotBackscatter(lit))
  expectSkips(litUnder(lit, 'open'))
  expectSkips(steadyLamps(chunks.lights_fragment_begin))
  expectSkips(steadyLamps(litUnder(lit, 'open')))
  const receiver = new THREE.MeshStandardMaterial()
  receiveUnbiasedShadows(receiver)
  expectSkips(compiled(receiver, 'standard'))
  expectSkips(compiled(createPaint('#a01818'), 'physical'))
  expectSkips(compiled(new MeadowMaterial(new THREE.Texture(), { ...defaults }, false), 'standard'))
})

test('light thrown back to the driver stays inside the lit part of the loop', () => {
  const spots = loops(spotBackscatter(lit)).find(({ kind }) => kind === 'SPOT')?.body ?? ''
  const from = spots.indexOf(lampIsLit('directLight'))
  const part = spots.slice(from, spots.indexOf('beamReturn - beamFlat'))
  expect(from).toBeGreaterThan(0)
  expect(count(part, '{') - count(part, '}')).toBe(2)
})

test('only the road adds up the headlamp light, only from the headlamps, and every other text stays as it was', () => {
  const added =
    /\n\t{3}#if UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_MAPS\s+beamSpread \+= [^;]+;\s+#endif/
  const road = spotBackscatter(`${beamSpread}\n${lit}`)
  const other = spotBackscatter(lit)
  expect(road).toMatch(added)
  expect(other).not.toContain('beamSpread')
  expect(road.replace(added, '')).toBe(`${beamSpread}\n${other}`)
})

test('the place in a beam is worked out only on lit pixels, not carried from every vertex', () => {
  const spots = loops(chunks.lights_fragment_begin).find(({ kind }) => kind === 'SPOT')?.body ?? ''
  const placed = spots.indexOf('beamPlace = spotLightMatrix[ i ]')
  expect(placed).toBeGreaterThan(spots.indexOf(lampIsLit('spotLight')))
  expect(placed).toBeLessThan(spots.indexOf(lampIsLit('directLight')))
  expect(chunks.shadowmap_pars_fragment).toContain('uniform mat4 spotLightMatrix')
  for (const name of ['shadowmap_pars_vertex', 'shadowmap_vertex'] as const) {
    expect(chunks[name]).toContain('#if NUM_SPOT_LIGHT_SHADOWS > 0')
    expect(chunks[name]).not.toContain('NUM_SPOT_LIGHT_COORDS > 0')
  }
})
