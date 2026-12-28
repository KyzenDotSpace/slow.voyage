import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { shadePlant, snowOnRock } from './boulders'
import { Foliage } from './foliage'
import { lightGrass } from './grass'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { matteFit } from './leaf-light'
import { leafageOf } from './leafage'
import { soakLook } from './terrain'

const stubbed = ['document', 'Image'] as const
const saved = new Map(
  stubbed.filter((key) => key in globalThis).map((key) => [key, Reflect.get(globalThis, key)]),
)

class StubImage {
  addEventListener() {}
  removeEventListener() {}
}

const context = new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4) }) })

beforeAll(() => {
  Object.assign(globalThis, {
    Image: StubImage,
    document: {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
      createElementNS: () => new StubImage(),
    },
  })
})

afterAll(() => {
  for (const key of stubbed)
    if (saved.has(key)) Reflect.set(globalThis, key, saved.get(key))
    else Reflect.deleteProperty(globalThis, key)
})

function compiled(material: THREE.Material) {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader
}

const count = (text: string, part: string) => text.split(part).length - 1

test('cloud shade and hillside light on a leaf are worked out once for each corner', () => {
  const { vertexShader, fragmentShader } = compiled(new Foliage('summer').treeMaterial)
  expect(count(vertexShader, 'leafSky = vec3(cloudLight(')).toBe(1)
  expect(count(vertexShader, 'varying vec3 leafSky;')).toBe(1)
  expect(count(fragmentShader, 'varying vec3 leafSky;')).toBe(1)
  expect(fragmentShader).toContain('#define cloudLight( at ) leafSky.x')
  expect(fragmentShader).toContain('#define terrainLightAt( at ) leafSky.yz')
  expect(fragmentShader.indexOf('#define cloudLight( at )')).toBeLessThan(
    fragmentShader.indexOf('#include <lights_fragment_begin>'),
  )
})

test('the leaf shader keeps the light includes that later patches look for', () => {
  const { fragmentShader } = compiled(new Foliage('summer').treeMaterial)
  for (const part of ['lights_fragment_begin', 'lights_fragment_maps', 'opaque_fragment'])
    expect(count(fragmentShader, `#include <${part}>`)).toBe(1)
})

test('trees and dusty trees still build one program each', () => {
  const foliage = new Foliage('summer')
  expect(foliage.treeMaterial.customProgramCacheKey()).toBe(
    'seasonal-foliage-zenith-lit-sunlit-crown-snow',
  )
  expect(foliage.treeMaterial.defines).toEqual({ STANDARD: '' })
})

function half(bits: number) {
  const exponent = (bits >> 10) & 31
  const part = bits & 1023
  return exponent ? 2 ** (exponent - 15) * (1 + part / 1024) : (2 ** -14 * part) / 1024
}

test('the short gloss curves stay within half a hundredth of the full table for a matte leaf', async () => {
  const source = await Bun.file(
    new URL('../../node_modules/three/src/renderers/shaders/DFGLUTData.js', import.meta.url),
  ).text()
  const bits = [...source.matchAll(/0x[0-9a-f]{4}\b/g)].map(([value]) => half(Number(value)))
  expect(bits.length).toBe(512)
  const read = (facing: number, channel: number) => {
    const row = Math.min(15, Math.max(0, facing * 16 - 0.5))
    const low = Math.min(14, Math.floor(row))
    const at = (index: number) => bits[(index * 16 + 15) * 2 + channel] ?? Number.NaN
    return at(low) + (at(low + 1) - at(low)) * (row - low)
  }
  const curve = (terms: readonly number[], at: number) =>
    terms.reduce((sum, term, power) => sum + term * at ** power, 0)
  for (let step = 0; step <= 200; step++) {
    const facing = step / 200
    const scale = read(facing, 0)
    const bias = read(facing, 1)
    const once = 0.04 * scale + bias
    const lost = 1 - scale - bias
    const mean = 0.04 + 0.96 * 0.047619
    const scatter = once + ((once * mean) / (1 - lost * mean)) * lost
    const gain = 1 + 0.04 * (1 / (scale + bias) - 1)
    expect(Math.abs(curve(matteFit.scatter, facing) - scatter)).toBeLessThan(0.005)
    expect(Math.abs(curve(matteFit.gain, facing) - gain)).toBeLessThan(0.005)
  }
})

test('dry leaves are fully matte, and their light reads neither the gloss table nor a second sky picture', () => {
  const foliage = new Foliage('summer')
  for (const material of [foliage.treeMaterial, foliage.dustMaterial]) {
    expect(material.roughness).toBe(1)
    expect(material.metalness).toBe(0)
    expect(material.roughnessMap).toBeNull()
  }
  const { fragmentShader } = compiled(foliage.treeMaterial)
  expect(fragmentShader).toContain('#define RE_Direct RE_Direct_Matte')
  expect(fragmentShader).toContain('#define RE_IndirectSpecular RE_IndirectSpecular_Matte')
  expect(fragmentShader).toContain('#define getIBLRadiance( view, normal, rough ) leafRadiance(')
  expect(fragmentShader).toMatch(
    /#undef STANDARD\n[\s\S]*#include <lights_fragment_begin>\n#define STANDARD/,
  )
  const edge = /-\s*5\.55473 \* \w+ - 6\.98316 \) \* \w+/
  expect(THREE.ShaderChunk.common).toMatch(edge)
  expect(fragmentShader).toContain('exp2((-5.55473 * halfway - 6.98316) * halfway)')
  expect(THREE.ShaderChunk.lights_fragment_begin).toMatch(/#ifdef STANDARD\s[\s\S]*dfgLUT/)
})

test('leaves that rain has made glossy keep the full light outside a full crown', () => {
  const { fragmentShader } = compiled(new Foliage('summer').treeMaterial)
  expect(soakLook.gloss.leaf).toBeGreaterThan(0)
  expect(fragmentShader).toContain('leafGlossy = roughness < 1.0 && crownWeight <= 0.999;')
  expect(fragmentShader).toContain(
    'material.dfg = texture2D(dfgLUT, vec2(material.roughness, leafFacing)).rg;',
  )
  for (const call of [
    'RE_Direct_Physical(light, at, normal, view, coat, material, lit);',
    'RE_IndirectDiffuse_Physical(irradiance, at, normal, view, coat, material, lit);',
    'RE_IndirectSpecular_Physical(radiance, irradiance, polish, at, normal, view, coat, material, lit);',
    'return getIBLRadiance(view, normal, rough);',
  ])
    expect(fragmentShader).toMatch(
      new RegExp(`if \\(leafGlossy\\) (\\{\\s*)?${call.replace(/[()]/g, '\\$&')}`),
    )
})

test('the sun shadow is skipped where a leaf faces away or its crown light replaces it with no lamp lit', () => {
  const { fragmentShader } = compiled(new Foliage('summer').treeMaterial)
  const weight = fragmentShader.indexOf('float crownWeight =')
  const skip = fragmentShader.indexOf('leafSunless = crownWeight > 0.999;')
  const light = fragmentShader.indexOf('#include <lights_fragment_begin>')
  const mix = fragmentShader.indexOf('outgoingLight = mix(outgoingLight, foliageDirect')
  expect(weight).toBeGreaterThan(0)
  expect(skip).toBeGreaterThan(weight)
  expect(light).toBeGreaterThan(skip)
  expect(mix).toBeGreaterThan(light)
  expect(fragmentShader).toContain(
    'light.visible = dot(normal, source.direction) > 0.0 && (!leafSunless || lamps.r + lamps.g + lamps.b > 0.0);',
  )
  const chunk = THREE.ShaderChunk.lights_fragment_begin
  expect(chunk.indexOf('getSpotLightInfo')).toBeLessThan(chunk.indexOf('getDirectionalLightInfo'))
  expect(chunk).toMatch(/directLight\.visible && receiveShadow \) \? getShadow\( directionalShadow/)
})

test('air light on a leaf is worked out at its corners with the shared fog, for every channel', () => {
  const { vertexShader, fragmentShader } = compiled(new Foliage('summer').treeMaterial)
  expect(count(vertexShader, 'varying vec3 leafHaze;')).toBe(1)
  expect(count(fragmentShader, 'varying vec3 leafHaze;')).toBe(1)
  expect(vertexShader).toContain('leafHaze = hazed.rgb;')
  expect(vertexShader).not.toContain('gl_FragColor')
  expect(fragmentShader).toContain('mix(gl_FragColor.rgb, fogColor, leafHaze)')
  expect(fragmentShader).not.toContain('#include <fog_fragment>')
  expect(vertexShader.indexOf('#include <fog_vertex>')).toBeLessThan(
    vertexShader.indexOf('vec4 hazed'),
  )
})

test('a pure leaf pixel skips the bark and turned leaf work', () => {
  const { fragmentShader } = compiled(new Foliage('summer').treeMaterial)
  const branch = fragmentShader.indexOf('if (foliageLeaf < 1.0) {')
  const close = fragmentShader.indexOf('}', branch)
  for (const part of ['foliageSnow = s', 'foliageBark = diffuseColor.rgb', 'foliageTurned = s']) {
    const at = fragmentShader.indexOf(part)
    expect(at).toBeGreaterThan(branch)
    expect(at).toBeLessThan(close)
  }
  expect(fragmentShader).toContain('float foliageTurned = 0.0;')
  expect(fragmentShader).toContain('if (foliageTurned > 0.0) {\nvec3 foliageCast')
})

test('distance fades of a crown come from its corners', () => {
  const { vertexShader, fragmentShader } = compiled(new Foliage('summer').treeMaterial)
  for (const fade of ['foliageShown', 'foliageFar', 'foliageFull']) {
    expect(vertexShader).toContain(`${fade} = `)
    expect(fragmentShader).toContain(`varying float ${fade};`)
    expect(fragmentShader).not.toContain(`${fade} = `)
  }
  expect(fragmentShader).not.toContain('smoothstep(180.0, 650.0')
  expect(fragmentShader).toContain('if (foliageShown < foliageDither) discard;')
})

test('grass takes the same slow light from its corners and has no crown to hide the sun', () => {
  const shader = {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  }
  lightGrass(shader)
  expect(count(shader.vertexShader, 'leafSky = vec3(cloudLight(')).toBe(1)
  expect(count(shader.vertexShader, 'leafHaze = hazed.rgb;')).toBe(1)
  expect(shader.fragmentShader).toContain('#define RE_Direct RE_Direct_Matte')
  expect(shader.fragmentShader).toContain('leafSunless = false;')
})

test('ferns and bushes skip the sun shadow where they face away and keep the full gloss', () => {
  const plant = new THREE.MeshStandardMaterial()
  shadePlant(plant, 0, 1)
  const { vertexShader, fragmentShader } = compiled(plant)
  expect(fragmentShader).toContain('leafSunless = false;')
  expect(fragmentShader).toContain('leafSun( source, reflectedLight.directDiffuse, normal, light )')
  expect(fragmentShader).not.toContain('RE_Direct_Matte')
  expect(vertexShader).not.toContain('leafSky')
})

test('rocks skip a hidden sun and leave out weathering that weighs nothing', () => {
  const rock = new THREE.MeshStandardMaterial()
  snowOnRock(rock)
  const { fragmentShader } = compiled(rock)
  expect(fragmentShader).toContain('leafSunless = false;')
  for (const [gate, part] of [
    ['rockMossDepth', 'rockMoss = smoothstep('],
    ['rockLichenCover', 'float rockLichen ='],
    ['rockDustDepth', 'float rockDust ='],
    ['rockSnow', 'float rockCover ='],
  ])
    expect(fragmentShader).toContain(`if (${gate} > 0.0) {\n${part}`)
})

test('the trunks of every land are lit round after the depth pass has made its cuts', () => {
  for (const id of landscapeIds) {
    const foliage = new Foliage('summer')
    foliage.use(null as never, landscapeProfiles[id].boles)
    foliage.grade(leafageOf(landscapeProfiles[id]))
    for (const material of [foliage.treeMaterial, foliage.dustMaterial]) {
      const { fragmentShader } = compiled(material)
      const round = fragmentShader.indexOf('mix(boleNormal(foliageNormal')
      expect(round).toBeGreaterThan(fragmentShader.lastIndexOf('foliageDither)) discard;'))
      expect(round).toBeLessThan(fragmentShader.indexOf('#include <lights_fragment_begin>'))
      expect(fragmentShader).toContain('crownRise)), normal, boleLeaf));')
    }
  }
})
