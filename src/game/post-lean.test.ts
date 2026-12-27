import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { bloomTaps, CinematicPipeline, hazeLayer, packChunk } from './cinema'
import { lensChunk, lensVertex } from './lens'
import { LightShafts, type ShaftMarch, shaftLook, shaftRise, shaftSteps } from './shafts'
import { expose } from './shutter'

const drawing = { width: 2937, height: 1700 }

interface Draw {
  width: number
  height: number
  bytes: number
  screen: boolean
  texture?: THREE.Texture
}

function stage(floatTargets = true) {
  const draws: Draw[] = []
  let target: THREE.WebGLRenderTarget | null = null
  const renderer = {
    info: { autoReset: true },
    shadowMap: { autoUpdate: true },
    xr: { enabled: false },
    extensions: { has: (name: string) => floatTargets || name !== 'EXT_color_buffer_float' },
    toneMapping: THREE.NoToneMapping,
    coordinateSystem: THREE.WebGLCoordinateSystem,
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(drawing.width, drawing.height),
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      target = next
    },
    getRenderTarget: () => target,
    render: () => {
      const { width, height } = target ?? drawing
      const type = target?.texture.type ?? THREE.UnsignedByteType
      const channels = target?.texture.format === THREE.RGFormat ? 2 : 4
      draws.push({
        width,
        height,
        bytes: type === THREE.HalfFloatType ? channels * 2 : 4,
        screen: target === null,
        texture: target?.texture,
      })
    },
  } as unknown as THREE.WebGLRenderer
  const cinema = new CinematicPipeline(renderer)
  cinema.air.sunColor.setRGB(1, 0.9, 0.8)
  cinema.air.sunDirection.set(0.3, 0.6, 0.2).normalize()
  const frame = () => {
    draws.length = 0
    cinema.render(new THREE.Scene(), new THREE.PerspectiveCamera(60, 1.7, 0.1, 2000))
    return draws.slice(1)
  }
  return { cinema, frame }
}

function material(cinema: CinematicPipeline, name: string) {
  return Reflect.get(cinema, name) as THREE.ShaderMaterial
}

test('high finishes a frame in 14 passes and a quarter size march while the sun shines, and writes 10 bytes a pixel', () => {
  const { cinema, frame } = stage()
  const baked = frame().filter(({ width }) => width === 640 || width === 4032)
  expect(baked).toHaveLength(2)
  cinema.air.sunColor.setRGB(0, 0, 0)
  expect(frame()).toHaveLength(14)
  cinema.air.sunColor.setRGB(1, 0.9, 0.8)
  const draws = frame()
  expect(draws).toHaveLength(15)
  expect(draws.filter(({ screen }) => screen)).toHaveLength(1)
  const pixels = drawing.width * drawing.height
  for (const { width, height, screen } of draws)
    if (!screen) expect(width * height).toBeLessThanOrEqual(pixels / 4)
  const written = draws.reduce((sum, draw) => sum + draw.width * draw.height * draw.bytes, 0)
  expect(written / pixels).toBeLessThan(10)
})

test('occlusion and light beams share one layer and one blur', () => {
  const { cinema } = stage()
  const layers = Reflect.get(cinema, 'occlusion') as THREE.WebGLRenderTarget[]
  expect(layers).toHaveLength(2)
  for (const { texture } of layers) {
    expect(texture.type).toBe(THREE.UnsignedByteType)
    expect(texture.magFilter).toBe(THREE.NearestFilter)
  }
  expect(Reflect.get(cinema, 'shafts')).toBeUndefined()
  expect(Reflect.get(Reflect.get(cinema, 'rays') as ShaftMarch, 'layers')).toHaveLength(1)
  expect(hazeLayer.occlusionTaps + shaftSteps.most / 4).toBeLessThanOrEqual(12)
  const { fragmentShader } = material(cinema, 'veil')
  expect(fragmentShader).toContain('beams > 0.5 ? shaftScatter(')
  expect(fragmentShader).toContain(shaftRise)
  expect(fragmentShader).not.toContain('sunShadow')
  expect(material(cinema, 'soften').fragmentShader).toContain('centre.gba)')
  expect(material(cinema, 'develop').fragmentShader).not.toContain('uniform sampler2D shafts')
})

test('beams are marched only while the sun can light the air, and never tint a bare picture', () => {
  const { cinema, frame } = stage()
  const beams = () => material(cinema, 'veil').uniforms.beams?.value
  const strength = () => material(cinema, 'develop').uniforms.shaftStrength?.value
  frame()
  expect(beams()).toBe(1)
  expect(strength()).toBeGreaterThan(0)
  cinema.air.sunColor.setRGB(0, 0, 0)
  frame()
  expect([beams(), strength()]).toEqual([0, 0])
  cinema.air.sunColor.setRGB(1, 1, 1)
  cinema.bare = true
  frame()
  expect(strength()).toBe(0)
})

test('high marches the shadow map a quarter as wide and high as the picture, and only under the sun', () => {
  const { cinema, frame } = stage()
  const rays = Reflect.get(cinema, 'rays') as ShaftMarch
  const [rough] = Reflect.get(rays, 'layers') as THREE.WebGLRenderTarget[]
  const marches = () => frame().filter(({ texture }) => texture === rough?.texture)
  const source = () => material(cinema, 'veil').uniforms.source?.value
  const [march, ...others] = marches()
  if (!march) throw new Error('The shafts must be marched under the sun.')
  expect(others).toHaveLength(0)
  expect(source()).toBe(rough?.texture)
  expect([march.width, march.height, march.bytes]).toEqual([
    Math.round(drawing.width * 0.25),
    Math.round(drawing.height * 0.25),
    4,
  ])
  const share = (march.width * march.height) / (drawing.width * drawing.height)
  expect(share * shaftSteps.most).toBeLessThan(2.5 * 0.4)
  cinema.air.sunColor.setRGB(0, 0, 0)
  expect(marches()).toHaveLength(0)
  expect(source()).toBeNull()
})

test('sixteen packed bits hold a beam without a visible step', () => {
  expect(packChunk).toContain('65535.0')
  let worst = 0
  for (let step = 0; step <= 4000; step++) {
    const value = step / 4000
    const whole = Math.floor(value * 65535 + 0.5)
    const high = Math.floor(whole / 256)
    const low = whole - high * 256
    expect(high).toBeLessThanOrEqual(255)
    const back = ((high / 255) * 65280 + (low / 255) * 255) / 65535
    worst = Math.max(worst, Math.abs(back - value))
  }
  expect(worst).toBeLessThan(1 / 65535)
  expect(shaftLook.peak * (1 - Math.exp(-shaftLook.density * shaftLook.reach))).toBeLessThan(1)
})

test('four bloom taps spread light exactly as wide as the five and eight they replace', () => {
  const linear = (at: number) => {
    const low = Math.floor(at - 0.5) + 0.5
    const share = at - low
    return low * low * (1 - share) + (low + 1) ** 2 * share
  }
  const shrunk = (linear(0) * 4 + linear(-1) * 2 + linear(1) * 2) / 8
  expect((linear(-bloomTaps.shrink) + linear(bloomTaps.shrink)) / 2).toBeCloseTo(shrunk, 6)
  const grown = (2 * 1 + 4 * 2 * 0.25) / 12
  expect(bloomTaps.grow ** 2).toBeCloseTo(grown, 3)
})

test('bloom uses the small light format only where the card can draw to it', () => {
  const glow = (floatTargets: boolean) =>
    ['bloom', 'rise'].flatMap((name) =>
      (Reflect.get(stage(floatTargets).cinema, name) as THREE.WebGLRenderTarget[]).map(
        ({ texture }) => [texture.type, texture.format],
      ),
    )
  for (const layout of glow(true))
    expect(layout).toEqual([THREE.UnsignedInt101111Type, THREE.RGBFormat])
  for (const layout of glow(false)) expect(layout).toEqual([THREE.HalfFloatType, THREE.RGBAFormat])
})

test('exposure and the sun flare are looked up once a corner, not once a pixel', async () => {
  const develop = material(stage().cinema, 'develop')
  for (const name of ['sunSeen(source)', 'exposureScale()'])
    expect(develop.vertexShader).toContain(name)
  expect(develop.fragmentShader).not.toContain('exposureMap')
  expect(lensChunk).not.toContain('texture2D(')
  expect(lensVertex.match(/texture2D\(/g)).toHaveLength(5)
  const ultra = await Bun.file(new URL('./ultra.ts', import.meta.url)).text()
  expect(ultra).toContain('flareSeen = sunSeen(inputBuffer)')
  expect(ultra).toContain('sunFlare(uv)) * exposed')
})

test('motion blur reads its own depth for every second tap only at an edge', () => {
  for (const source of [
    expose('source', 'sight', 'depthValue'),
    expose('inputBuffer', 'uv', 'depth'),
  ]) {
    expect(source).toContain('bool keep = ahead;')
    expect(source).toContain('if (left == 2 || keep != ahead) {')
    expect(source.split('probe = ')).toHaveLength(4)
  }
  for (let count = 4; count <= 24; count++) {
    let reads = 1
    for (let tap = 1; tap < count; tap += 2) reads++
    expect(reads).toBeLessThanOrEqual(Math.floor(count / 2) + 1)
  }
})

test('ultra reads the occluded picture where it was drawn and keeps its last picture small', async () => {
  const ultra = await Bun.file(new URL('./ultra.ts', import.meta.url)).text()
  expect(ultra).toContain('source = this.occlusion.outputTargetInternal')
  expect(ultra).toContain('this.occlusion.copyQuad.render = () => {}')
  expect(ultra).toContain('trimLookup(this.occlusion.effectCompositerQuad.material)')
  const library = await Bun.file(
    new URL('../../node_modules/n8ao/src/EffectCompositer.js', import.meta.url),
  ).text()
  expect(library.split('for(int y = -1; y <= 1; y++) {')).toHaveLength(2)
  expect(ultra).toContain('private graded = gradedBuffer()')
  expect(ultra).toContain('colorSpace: THREE.SRGBColorSpace')
  expect(shaftSteps.most).toBeLessThanOrEqual(14)
  const layers = Reflect.get(new LightShafts(), 'layers') as THREE.WebGLRenderTarget[]
  expect(layers.map(({ texture }) => [texture.format, texture.type])).toEqual([
    [THREE.RGFormat, THREE.HalfFloatType],
    [THREE.RedFormat, THREE.HalfFloatType],
  ])
})
