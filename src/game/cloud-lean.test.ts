import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { cloudedSun, cloudLayout, cloudShader } from './cloud-shade'
import { shaderProbe } from './shader-probe'
import { random } from './world'

const { period, cells, weights, edge } = cloudLayout
const wrap = (value: number) => value - period * Math.floor(value / period)

function hash(x: number, y: number) {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return value - Math.floor(value)
}

function noise(x: number, y: number, lift: number) {
  const [column, row] = [Math.floor(x), Math.floor(y)]
  const [u, v] = [x - column, y - row].map((part) => part * part * (3 - 2 * part)) as [
    number,
    number,
  ]
  const at = (right: number, up: number) => hash(wrap(column + right), wrap(row - lift + up))
  const low = at(0, 0) * (1 - u) + at(1, 0) * u
  const high = at(0, 1) * (1 - u) + at(1, 1) * u
  return low * (1 - v) + high * v
}

function full(x: number, z: number, strength: number, cover: number) {
  const mass = cells.reduce(
    (sum, cell, index) =>
      sum + noise(x / cell + index * 17, z / cell + index * 17, 0) * (weights[index] ?? 0),
    0,
  )
  const share = Math.min(1, Math.max(0, (mass - cover) / edge))
  return 1 - strength * share * share * (3 - 2 * share)
}

test('a cloud shadow that is already decided skips the octaves that cannot change it', () => {
  const place = 'vec3 cloudWorld = (viewPosition - viewMatrix[3].xyz) * mat3(viewMatrix);'
  expect(cloudShader).toContain(place)
  const probe = shaderProbe(
    `float mod(float a, float b) { return a - b * floor(a / b); }
uniform vec3 place;
${cloudShader
  .replace(place, 'vec3 cloudWorld = viewPosition;')
  .replace(/mod\((cell(?: \+ 1\.0)?), ([\d.]+)\)/g, '($1 - $2 * floor(($1) / $2))')
  .replace('float cloudNoise(', 'uniform float unused;\nfloat cloudNoise(')}`,
    'float shade = cloudLight(place);',
    ['shade'],
  )
  const rng = random(41)
  let short = 0
  for (let index = 0; index < 600; index++) {
    const [x, z] = [rng() * 90000, rng() * 90000]
    const cover = 0.32 + rng() * 0.48
    const { values } = probe.run({
      place: [x, 0, z],
      cloudShade: [0.62, cover, 0, 0],
      cloudSlant: [0, 0, 0, 0],
    })
    expect(values.shade as number).toBeCloseTo(full(x, z, 0.62, cover), 5)
    if (values.shade === 1 || values.shade === 1 - 0.62) short++
  }
  expect(short).toBeGreaterThan(300)
})

test('a pixel in full shadow asks neither for clouds nor for sunlight', () => {
  const chunk = cloudedSun(THREE.ShaderChunk.lights_fragment_begin)
  const lit =
    'if ( max( directLight.color.r, max( directLight.color.g, directLight.color.b ) ) > 0.0 )'
  const shadow = chunk.lastIndexOf('getShadow( directionalShadowMap[ i ]')
  const cloud = chunk.indexOf(`${lit} directLight.color *= cloudLight(`)
  const bounce = chunk.indexOf(`${lit} RE_Direct( directLight`)
  expect(shadow).toBeGreaterThan(0)
  expect(cloud).toBeGreaterThan(shadow)
  expect(bounce).toBeGreaterThan(cloud)
  expect(cloudedSun(chunk)).toBe(chunk)
})
