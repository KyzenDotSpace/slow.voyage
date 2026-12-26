import { afterEach, expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile, sunOffset } from './atmosphere'
import { shadeClouds } from './cloud-shade'
import { MeadowMaterial } from './ground'
import { landscapeIds } from './landscapes'
import { originLayout, originSteps, worldZ } from './origin'
import { litUnder } from './shelter'
import {
  type LandSource,
  lightSpan,
  lightTexel,
  shadedAmbient,
  shadedLights,
  shadesItself,
  shadeTerrain,
  TerrainLight,
  terrainLightFrame,
  terrainLightLayout,
  terrainLightMap,
  terrainLightShader,
  texelPlace,
} from './terrain-light'
import { defaults } from './world'

const forever = Number.POSITIVE_INFINITY
const suns = { day: 110, dawn: 26, sunset: 24, dusk: 10 }
const run = Math.hypot(sunOffset.x, sunOffset.z)
const toSun = { x: sunOffset.x / run, s: -sunOffset.z / run }
const { texels, step, cell } = terrainLightLayout

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'document')
})
const tileCount = (texels / cell) ** 2

function baked(height: LandSource['height'], sun = suns.day, x = 0, s = 0) {
  const pixels = new Uint8Array(texels * texels * 2)
  const texture = new THREE.DataTexture(pixels, texels, texels, THREE.RGFormat)
  const light = new TerrainLight({ height }, texture, new Float32Array(4))
  light.setSun(sun)
  light.follow(x, s, 'stub', true)
  light.work(forever)
  return { light, pixels, texture }
}

function cone(x: number, s: number, tall: number, wide: number) {
  return (atX: number, atS: number) => Math.max(0, tall * (1 - Math.hypot(atX - x, atS - s) / wide))
}

test('flat ground sees the whole sky and the whole sun at every phase', () => {
  const { light, pixels } = baked(() => 12)
  expect(light.covered).toBe(true)
  expect(pixels.every((value) => value === 255)).toBe(true)
  for (const sun of Object.values(suns)) {
    light.setSun(sun)
    expect(light.lightAt(320, -480)).toEqual({ open: 1, sun: 1 })
  }
})

test('a valley floor is darker than its ridge', () => {
  const { light } = baked((x) => 150 * (1 - Math.cos((x / 800) * Math.PI * 2)), suns.dawn)
  const floor = light.lightAt(0, 0)
  const ridge = light.lightAt(400, 0)
  expect(ridge.open).toBeGreaterThan(0.98)
  expect(floor.open).toBeLessThan(ridge.open - 0.1)
  expect(ridge.sun).toBe(1)
  expect(floor.sun).toBe(0)
})

test('a cone blocks a low sun but not a high one, and only on the side away from the sun', () => {
  const distance = 600
  const { light } = baked(cone(toSun.x * distance, toSun.s * distance, 250, 200), suns.sunset)
  expect(light.lightAt(0, 0).sun).toBe(0)
  const beyond = 2 * distance
  expect(
    light.lightAt(
      Math.round((toSun.x * beyond) / step) * step,
      Math.round((toSun.s * beyond) / step) * step,
    ).sun,
  ).toBe(1)
  light.setSun(suns.day)
  expect(light.lightAt(0, 0).sun).toBe(1)
})

test('a peak almost three kilometres away still shades the car', () => {
  const { light } = baked(cone(toSun.x * 2700, toSun.s * 2700, 900, 500), suns.sunset)
  expect(light.lightAt(0, 0).sun).toBe(0)
})

test('the shadow edge fades smoothly across a degree and a half of sun height', () => {
  const { light } = baked(cone(toSun.x * 600, toSun.s * 600, 250, 200), suns.day)
  const shades: number[] = []
  for (let degrees = 14; degrees <= 28; degrees += 0.25) {
    light.setSun(run * Math.tan(THREE.MathUtils.degToRad(degrees)))
    shades.push(light.lightAt(0, 0).sun)
  }
  for (let index = 1; index < shades.length; index++) {
    const change = (shades[index] ?? 0) - (shades[index - 1] ?? 0)
    expect(change).toBeGreaterThanOrEqual(0)
    expect(change).toBeLessThan(0.3)
  }
  const partial = shades.filter((shade) => shade > 0 && shade < 1).length
  expect(shades[0]).toBe(0)
  expect(shades.at(-1)).toBe(1)
  expect(partial).toBeGreaterThanOrEqual(4)
  expect(partial).toBeLessThanOrEqual(6)
})

const rolling = (x: number, s: number) => 40 * Math.sin(x / 210) * Math.cos(s / 170) + x / 90

test('moving the car bakes only the new strip and lands on the same light as a fresh bake', () => {
  const { light, pixels } = baked(rolling, suns.dawn)
  const { sky, heights } = light.counts
  light.follow(1, 1, 'stub', true)
  light.work(forever)
  expect(light.counts.sky).toBe(sky)
  const kept = light.lightAt(-1600, -1600)
  light.follow(0, 512, 'stub', true)
  const row = (lightTexel(0, -3072, 0).row * texels + 40) * 2
  expect(pixels[row]).toBe(255)
  light.work(forever)
  const coarseTile = (cell / 2 + 1) ** 2
  const refined = light.counts.sky - sky - 12 * coarseTile
  expect(refined % cell ** 2).toBe(0)
  expect(refined / cell ** 2).toBeLessThan(12)
  expect(light.counts.heights - heights).toBeLessThan(heights * 0.2)
  expect(light.lightAt(-1600, -1600)).toEqual(kept)
  const fresh = baked(rolling, suns.dawn, 0, 512).light
  for (const [x, s] of [
    [0, 512],
    [-480, 960],
    [800, 3200],
    [-2400, 3264],
  ] as const)
    expect(light.lightAt(x, s)).toEqual(fresh.lightAt(x, s))
})

test('a new strip sends only the rows of its own tiles, and the card ends with every pixel', () => {
  const height = cone(200, 600, 500, 900)
  const { light, pixels, texture } = baked(height)
  const card = new Uint8Array(pixels.length)
  const send = () => {
    const { updateRanges } = texture
    let sent = 0
    if (!updateRanges.length) card.set(pixels)
    for (const { start, count } of updateRanges) {
      const from = (start / 4) * 2
      const to = from + (count / 4) * 2
      expect(Math.floor(from / (texels * 2))).toBe(Math.floor((to - 1) / (texels * 2)))
      card.set(pixels.subarray(from, to), from)
      sent += to - from
    }
    texture.clearUpdateRanges()
    ;(texture as unknown as { onUpdate(): void }).onUpdate()
    return sent
  }
  expect(texture.updateRanges).toEqual([])
  send()
  light.follow(0, cell * step, 'stub', true)
  expect(texture.updateRanges.length).toBe((texels / cell) * cell)
  light.work(forever)
  expect(send()).toBeLessThan(pixels.length)
  expect(card).toEqual(pixels)
  light.setSun(suns.dawn)
  expect(texture.updateRanges).toEqual([])
  send()
  expect(card).toEqual(pixels)
})

test('a phase change rebakes only the sun channel', () => {
  const { light, pixels, texture } = baked(rolling, suns.day)
  const before = { ...light.counts }
  const open = pixels.filter((_, index) => index % 2 === 0)
  const sun = pixels.filter((_, index) => index % 2 === 1)
  const { version } = texture
  expect(light.setSun(suns.dusk)).toBe(true)
  expect(light.counts.heights).toBe(before.heights)
  expect(light.counts.sky).toBe(before.sky)
  expect(light.counts.sun - before.sun).toBe(texels * texels)
  expect(texture.version).toBe(version + 1)
  expect(pixels.filter((_, index) => index % 2 === 0)).toEqual(open)
  expect(pixels.filter((_, index) => index % 2 === 1)).not.toEqual(sun)
  expect(light.setSun(suns.dusk + 0.01)).toBe(false)
  expect(light.counts.sunPasses).toBe(before.sunPasses + 1)
})

test('the first pass samples every 32 m and only the ground near the car is refined', () => {
  const asked: number[] = []
  const source: LandSource = {
    height: (x, s) => {
      asked.push(x, s)
      return rolling(x, s)
    },
  }
  const light = new TerrainLight(
    source,
    new THREE.DataTexture(new Uint8Array(texels * texels * 2), texels, texels, THREE.RGFormat),
    new Float32Array(4),
  )
  light.follow(0, 0, 'stub', true)
  while (!light.covered) light.work(0)
  expect(asked.every((place) => place % 32 === 0)).toBe(true)
  expect(light.counts.sky).toBe(tileCount * (cell / 2 + 1) ** 2)
  asked.length = 0
  light.work(forever)
  const refined = asked.filter((place) => place % 32 !== 0)
  expect(refined.length).toBeGreaterThan(0)
  expect(Math.max(...refined.map(Math.abs))).toBeLessThan(
    terrainLightLayout.refine + terrainLightLayout.near + 3 * cell * step,
  )
  expect(light.lightAt(16, 16).open).toBeGreaterThan(0.5)
})

test('work stops at its deadline, waits for the land to be ready and fades in once covered', () => {
  let ready = false
  let calls = 0
  const frame = new Float32Array(4)
  const light = new TerrainLight(
    {
      height: () => {
        calls++
        return 0
      },
      ready: () => ready,
    },
    new THREE.DataTexture(new Uint8Array(texels * texels * 2), texels, texels, THREE.RGFormat),
    frame,
  )
  light.follow(0, 0, 'stub', true)
  for (let turn = 0; turn < 20; turn++) expect(light.work(0)).toBe(false)
  expect(calls).toBe(0)
  ready = true
  light.work(0)
  expect(calls).toBeGreaterThan(0)
  expect(calls).toBeLessThanOrEqual(cell)
  light.advance(1)
  light.advance(1.05)
  expect(frame[2]).toBe(0)
  light.work(forever)
  light.advance(1.1)
  expect(frame[2]).toBeGreaterThan(0)
  expect(frame[2]).toBeLessThan(0.1)
  for (let time = 1.1; time < 4; time += 0.05) light.advance(time)
  expect(frame[2]).toBe(1)
  light.follow(40000, 0, 'stub', true)
  light.advance(4.1)
  expect(frame[2]).toBe(0)
})

test('forest and jungle never bake and leave the shader at full light', () => {
  expect(landscapeIds.filter((id) => !shadesItself(id)).sort()).toEqual(['forest', 'jungle'])
  const frame = new Float32Array(4)
  const light = new TerrainLight(
    {
      height: () => {
        throw new Error('no height is needed here')
      },
    },
    new THREE.DataTexture(new Uint8Array(texels * texels * 2), texels, texels, THREE.RGFormat),
    frame,
  )
  light.follow(0, 0, 'forest', false)
  expect(light.prime(forever)).toBe(true)
  expect(light.work(forever)).toBe(true)
  light.advance(1)
  light.advance(2)
  expect(frame[2]).toBe(0)
  expect(terrainLightShader).toContain('if (terrainLightFrame.z <= 0.0) return vec2(1.0);')
})

test('world to texel mapping round-trips under an origin shift', () => {
  expect(lightSpan % originLayout.step).toBe(0)
  const held = originSteps.value
  for (const steps of [0, 1, 5, 6, 977]) {
    originSteps.value = steps
    const s = steps * originLayout.step + 336
    const near = { x: -208, z: worldZ(s) }
    for (const [dx, ds] of [
      [0, 0],
      [16, -160],
      [-2800, 2700],
      [2900, -2608],
    ] as const) {
      const place = { x: near.x + dx, z: worldZ(s + ds) }
      const { column, row } = lightTexel(place.x, place.z)
      expect(column).toBeGreaterThanOrEqual(0)
      expect(column).toBeLessThan(texels)
      expect(row).toBeGreaterThanOrEqual(0)
      expect(row).toBeLessThan(texels)
      expect(texelPlace(column, row, near)).toEqual(place)
    }
  }
  const s = 5 * originLayout.step + 400
  originSteps.value = 4
  const before = lightTexel(80, worldZ(s))
  originSteps.value = 5
  expect(lightTexel(80, worldZ(s))).toEqual(before)
  originSteps.value = held
})

test('the chunk patch is idempotent, shares one texture and keeps the shadow map in the darker of the two', () => {
  const chunks = THREE.ShaderChunk
  shadeTerrain()
  shadeClouds()
  const once = [chunks.lights_pars_begin, chunks.lights_fragment_begin, chunks.lights_fragment_end]
  shadeTerrain()
  shadeClouds()
  expect([
    chunks.lights_pars_begin,
    chunks.lights_fragment_begin,
    chunks.lights_fragment_end,
  ]).toEqual(once)
  const [pars = '', begin = '', end = ''] = once
  expect(pars.split('vec2 terrainLightAt').length).toBe(2)
  expect(begin.split('vec2 terrainLit =').length).toBe(2)
  expect(shadedLights(begin)).toBe(begin)
  expect(shadedAmbient(end)).toBe(end)
  expect(begin).toContain('directLight.color *= min( terrainLit.y, ( directLight.visible')
  expect(begin).toContain('#else\n\t\tdirectLight.color *= terrainLit.y;')
  expect(begin).toContain('cloudLight( geometryPosition )')
  expect(end).toContain('irradiance *= terrainLit.x;')
  expect(end).toContain('radiance *= terrainLit.x;')
  expect(`${pars}${begin}${end}`.match(/#if/g)?.length).toBe(
    `${pars}${begin}${end}`.match(/#endif/g)?.length,
  )
  const uniforms = THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms)
  expect(uniforms.terrainLightMap?.value).toBe(terrainLightMap.value)
  expect(uniforms.terrainLightFrame?.value).toBe(terrainLightFrame.value)
})

test('tunnels keep their own light under the hill', () => {
  const source = litUnder(THREE.ShaderLib.standard.fragmentShader, 'open')
  expect(source).toContain('terrainLit = mix(vec2(1.0), terrainLit, open);')
})

test('baked light replaces the painted far sky while unbaked scenes keep it', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  new MeadowMaterial(new THREE.Texture(), defaults, false).onBeforeCompile(
    shader,
    {} as THREE.WebGLRenderer,
  )
  const source = shader.fragmentShader
  expect(source).toContain('float farUnshaded = farVeiled * (1.0 - terrainLightFrame.z);')
  const painted = source.split('\n').filter((line) => /farSky (=|\*=) mix/.test(line))
  expect(painted.length).toBe(2)
  for (const line of painted) expect(line).toEndWith('farUnshaded);')
})

test('the sun heights used here match the sky', () => {
  for (const [daylight, height] of Object.entries(suns))
    expect(
      atmosphereProfile({ ...defaults, daylight: daylight as keyof typeof suns }).sunHeight,
    ).toBe(height)
})

test('mountain shade keeps some sky and bounced sun so low light never goes black', () => {
  const { least } = terrainLightLayout
  expect(least.sun).toBeGreaterThan(0)
  expect(least.sun).toBeLessThan(0.5)
  expect(least.sky).toBeGreaterThan(least.sun)
  expect(least.sky).toBeLessThan(1)
  expect(terrainLightShader).toContain(
    `mix(vec2(${least.sky.toFixed(2)}, ${least.sun.toFixed(2)}), vec2(1.0), textureLod(terrainLightMap`,
  )
})
