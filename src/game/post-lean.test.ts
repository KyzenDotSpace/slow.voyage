import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { CinematicPipeline, hazeLayer, packChunk } from './cinema'
import { glowTaps } from './glow'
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
      draws.push({
        width,
        height,
        bytes: target
          ? target.textures.reduce(
              (sum, { type, format }) =>
                sum + (type === THREE.HalfFloatType && format !== THREE.RGFormat ? 8 : 4),
              0,
            )
          : 4,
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

test('high finishes a frame in 8 passes and a quarter size march while the sun shines, and writes 10 bytes a pixel', () => {
  const { cinema, frame } = stage()
  const baked = frame().filter(({ width }) => width === 640 || width === 4032)
  expect(baked).toHaveLength(2)
  const draws = frame()
  expect(draws).toHaveLength(9)
  cinema.air.sunColor.setRGB(0, 0, 0)
  expect(frame()).toHaveLength(8)
  expect(draws.filter(({ screen }) => screen)).toHaveLength(1)
  const pixels = drawing.width * drawing.height
  for (const { width, height, screen } of draws)
    if (!screen) expect(width * height).toBeLessThanOrEqual(pixels / 4)
  const written = draws.reduce((sum, draw) => sum + draw.width * draw.height * draw.bytes, 0)
  expect(written / pixels).toBeLessThan(9.95)
})

test('occlusion and light beams share one layer and one blur, and ride along with the glow', () => {
  const { cinema } = stage()
  const layers = ['rough', 'smooth'].map(
    (name) =>
      Reflect.get(cinema, name) as { target: THREE.WebGLRenderTarget; shade: THREE.Texture },
  )
  for (const { target, shade } of layers) {
    expect(target.textures).toHaveLength(2)
    expect(target.textures[1]).toBe(shade)
    expect(target.depthBuffer).toBe(false)
    expect(shade.type).toBe(THREE.UnsignedByteType)
    expect(shade.magFilter).toBe(THREE.NearestFilter)
  }
  const between = Reflect.get(cinema, 'shade') as THREE.WebGLRenderTarget
  expect([between.texture.type, between.texture.magFilter]).toEqual([
    THREE.UnsignedByteType,
    THREE.NearestFilter,
  ])
  for (const name of ['veil', 'soften']) {
    const { fragmentShader, glslVersion } = material(cinema, name)
    expect(glslVersion).toBe(THREE.GLSL3)
    for (const output of ['glowLight = vec4(', 'shadeLayer = '])
      expect(fragmentShader).toContain(output)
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
  expect((linear(-glowTaps.shrink) + linear(glowTaps.shrink)) / 2).toBeCloseTo(shrunk, 6)
  const grown = (2 * 1 + 4 * 2 * 0.25) / 12
  expect(glowTaps.grow ** 2).toBeCloseTo(grown, 3)
})

test('the corner shade finds the place of a depth pixel exactly as the full matrix does', () => {
  const camera = new THREE.PerspectiveCamera(62, 2937 / 1700, 0.12, 6000)
  camera.setViewOffset(2937, 1700, 20, -12, 2937, 1700)
  const held = camera.projectionMatrixInverse.elements
  const at = (column: number, row: number) => held[column * 4 + row] as number
  const slope = [2 * at(2, 3), at(2, 3) + at(3, 3)] as const
  for (const depth of [0.5, 3, 40, 85, 900])
    for (const [column, row] of [
      [0.5, 0.5],
      [1468.5, 850.5],
      [2900.5, 1200.5],
    ] as const) {
      const spot = [column / 2937, row / 1700] as const
      const value = new THREE.Vector3(0, 0, -depth).applyMatrix4(camera.projectionMatrix).z
      const full = new THREE.Vector3(spot[0] * 2 - 1, spot[1] * 2 - 1, value).applyMatrix4(
        camera.projectionMatrixInverse,
      )
      const share = 1 / (((value + 1) / 2 - 1) * slope[0] + slope[1])
      expect((spot[0] * 2 * at(0, 0) + at(3, 0) - at(0, 0)) * share).toBeCloseTo(full.x, 6)
      expect((spot[1] * 2 * at(1, 1) + at(3, 1) - at(1, 1)) * share).toBeCloseTo(full.y, 6)
      expect(-share / full.z).toBeCloseTo(1, 6)
    }
  const { fragmentShader } = material(stage().cinema, 'veil')
  for (const line of [
    'slant = vec4(2.0 * field * cellAcross, unprojection[3].xy - field);',
    'slope = vec2(2.0 * unprojection[2].w, unprojection[2].w + unprojection[3].w);',
    'return vec3(spot * slant.xy + slant.zw, -1.0) / (value * slope.x + slope.y);',
    'vec2 spot = floor(uv * grid) + 0.5;',
  ])
    expect(fragmentShader).toContain(line)
})

test('bloom uses the small light format only where the card can draw to it', () => {
  const glow = (floatTargets: boolean) =>
    ['rough', 'smooth', 'quarter', 'levels', 'spread'].map((name) => {
      const { texture, glow } = Reflect.get(stage(floatTargets).cinema, name) as {
        texture?: THREE.Texture
        glow: THREE.Texture
      }
      const { type, format } = texture ?? glow
      return [type, format]
    })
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
