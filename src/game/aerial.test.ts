import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile, openAir } from './atmosphere'
import { airChunk, airLook, CinematicPipeline, skyAir, thickenAir } from './cinema'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { defaults, type Landscape } from './world'

type Aerial = Pick<ReturnType<typeof skyAir>, 'density' | 'falloff' | 'valley' | 'thin'>

const aerialNames = ['airDensity', 'airFalloff', 'valleyHaze'] as const

const thickness = (() => {
  const opening = 'float airThickness(float eyeRise, float worldRise, float climb, float reach) {'
  const start = airChunk.indexOf(opening)
  const body = airChunk
    .slice(start + opening.length, airChunk.indexOf('\n}', start))
    .replaceAll('float ', 'let ')
  const run = new Function(
    'eyeRise',
    'worldRise',
    'climb',
    'reach',
    'airDensity',
    'airFalloff',
    'valleyHaze',
    'airThin',
    `const { abs, exp, max } = Math
    const mix = (from, to, share) => from * (1 - share) + to * share
    const smoothstep = (from, to, value) => {
      const amount = Math.min(1, max(0, (value - from) / (to - from)))
      return amount * amount * (3 - 2 * amount)
    }
    ${body}`,
  ) as (...values: number[]) => number
  return (air: Aerial, reach: number, eye: number, world: number) =>
    run(eye, world, world - eye, reach, air.density, air.falloff, air.valley, air.thin)
})()

function formerThickness(thin: number, reach: number, eye: number, world: number) {
  const rise = (world - eye) * 0.001538
  const layer = Math.abs(rise) > 1e-3 ? (1 - Math.exp(-rise)) / rise : 1
  const share = Math.min(1, Math.max(0, (reach - 450) / 650))
  const aloft = thin * share * share * (3 - 2 * share)
  return (
    ((0.00035 * reach * reach) / (reach + 300)) *
    Math.exp(-Math.max(eye, 0) * 0.001538) *
    Math.max(layer, 0.2) *
    (1 - aloft + Math.exp(-Math.max(world - eye - 20, 0) / 80) * aloft)
  )
}

function airOver(
  landscape: Landscape,
  patch: Partial<typeof defaults> = {},
  clock = 0,
): ReturnType<typeof skyAir> {
  const air = skyAir()
  thickenAir(air, atmosphereProfile({ ...defaults, daylight: 'day', landscape, ...patch }, clock))
  return air
}

function renderer() {
  let target: THREE.WebGLRenderTarget | null = null
  return {
    info: { autoReset: true },
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(640, 360),
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      target = next
    },
    getRenderTarget: () => target,
    render: () => {},
  } as unknown as THREE.WebGLRenderer
}

test('alpine air at 3 km has an optical thickness between 0.55 and 0.8, so far ridges fade but show their rock', () => {
  const alpine = airOver('alpine')
  for (const eye of [0, 60, 110, 140])
    for (const climb of [0, 100, 200]) {
      const depth = thickness(alpine, 3000, eye, eye + climb)
      expect(depth).toBeGreaterThan(0.55)
      expect(depth).toBeLessThan(0.8)
    }
})

test('alpine and fjord ridges grow steadily paler with distance and never reach the ceiling', () => {
  for (const landscape of ['alpine', 'fjord'] as const) {
    const air = airOver(landscape)
    const veils = [500, 1000, 1700, 2600].map(
      (reach) => 1 - Math.exp(-thickness(air, reach, 60, 160)),
    )
    for (const [index, veil] of veils.entries())
      if (index) expect(veil - (veils[index - 1] ?? 0)).toBeGreaterThan(0.09)
    expect(veils[0]).toBeLessThan(0.15)
    expect(veils.at(-1)).toBeLessThan(airLook.ceiling)
  }
})

test('highland haze lies low, so the glen stays hazy and the tops stand clear of it', () => {
  const share = (landscape: Landscape) => {
    const air = airOver(landscape)
    return thickness(air, 2000, 15, 315) / thickness(air, 2000, 15, 15)
  }
  expect(share('highlands')).toBeLessThan(share('alpine') * 0.75)
  expect(share('highlands')).toBeLessThan(0.62)
  const glen = thickness(airOver('highlands'), 2000, 15, 15)
  expect(glen).toBeGreaterThan(0.45)
  expect(glen).toBeLessThan(0.55)
})

test('canyon and desert dust is warmer than the plain horizon', () => {
  const warmth = (color: string) => {
    const { r, b } = new THREE.Color(color)
    return r / b
  }
  for (const landscape of ['canyon', 'desert'] as const) {
    const { horizon } = atmosphereProfile({ ...defaults, daylight: 'day', landscape })
    expect(warmth(horizon)).toBeGreaterThan(1)
    expect(airOver(landscape).density).toBeGreaterThan(openAir.density)
  }
})

test('forest and jungle air is exactly what it was before scenes could set it', () => {
  for (const landscape of ['forest', 'jungle'] as const)
    for (const daylight of ['dawn', 'day', 'sunset', 'dusk', 'night', 'cycle'] as const)
      for (const weather of ['clear', 'overcast', 'rain', 'storm', 'fog'] as const)
        for (const clock of daylight === 'cycle' ? [0, 90, 300, 400, 500, 700] : [0]) {
          const air = airOver(landscape, { daylight, weather }, clock)
          expect([air.density, air.falloff, air.valley]).toEqual([0.00035, 0.001538, 0])
        }
  for (const landscape of ['forest', 'jungle'] as const)
    for (const thin of [0, 1])
      for (const reach of [5, 80, 400, 900, 2600])
        for (const eye of [-4, 0, 30, 140])
          for (const climb of [-120, -7, 0, 0.5, 60, 400]) {
            const air = { ...airOver(landscape), thin }
            const former = formerThickness(thin, reach, eye, eye + climb)
            expect(Math.abs(thickness(air, reach, eye, eye + climb) / former - 1)).toBeLessThan(
              1e-12,
            )
          }
})

test('valley haze adds nothing over a flat height field, neither on the ground nor above the eye', () => {
  const field = 40
  for (const landscape of landscapeIds) {
    const air = airOver(landscape)
    const plain = { ...air, valley: 0 }
    for (const lift of [0.4, 2, airLook.valleyClear])
      for (const reach of [50, 400, 1500, 3000])
        for (const world of [field, field + lift, field + lift + 10, field + 500])
          expect(thickness(air, reach, field + lift, world)).toBe(
            thickness(plain, reach, field + lift, world),
          )
  }
})

test('valley haze thickens the deeper the ground lies below the eye', () => {
  for (const landscape of ['alpine', 'fjord', 'highlands', 'canyon', 'desert'] as const) {
    const air = airOver(landscape)
    const added = [10, 40, 90, 200].map(
      (drop) =>
        thickness(air, 1200, 200, 200 - drop) -
        thickness({ ...air, valley: 0 }, 1200, 200, 200 - drop),
    )
    expect(added[0]).toBeGreaterThan(0)
    for (const [index, more] of added.entries())
      if (index) expect(more).toBeGreaterThan(added[index - 1] ?? 0)
  }
})

test('a day cycle eases the air through highland nights without a jump', () => {
  expect(landscapeProfiles.highlands.air?.night?.aerial).toBe(1)
  let last = airOver('highlands', { daylight: 'cycle' }, 0).density
  for (let clock = 1; clock <= 720; clock++) {
    const { density } = airOver('highlands', { daylight: 'cycle' }, clock)
    expect(Math.abs(density - last)).toBeLessThan(openAir.density * 0.03)
    last = density
  }
})

test('switching landscape sets the uniforms on both pipelines and asks for no new program', () => {
  const gl = renderer()
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
  const cinema = new CinematicPipeline(gl)
  const { develop } = cinema as unknown as { develop: THREE.ShaderMaterial }
  const program = () =>
    JSON.stringify([
      develop.version,
      develop.defines,
      develop.vertexShader,
      develop.fragmentShader,
      develop.customProgramCacheKey(),
    ])
  const before = program()
  const seen = new Set<string>()
  for (const landscape of [...landscapeIds, ...landscapeIds]) {
    const profile = atmosphereProfile({ ...defaults, daylight: 'day', landscape })
    thickenAir(cinema.air, profile)
    cinema.render(scene, camera)
    const shown = aerialNames.map((name) => develop.uniforms[name]?.value)
    expect(shown).toEqual(aerialNames.map((name) => profile[name]))
    expect(program()).toBe(before)
    seen.add(shown.join())
  }
  expect(seen.size).toBe(6)
  cinema.dispose()
  for (const name of aerialNames) expect(airChunk).toContain(`uniform float ${name};`)
})

test('the ultra pipeline feeds the same three air uniforms', async () => {
  const ultra = await Bun.file(new URL('./ultra.ts', import.meta.url)).text()
  for (const [name, value] of [
    ['airDensity', 'density'],
    ['airFalloff', 'falloff'],
    ['valleyHaze', 'valley'],
  ]) {
    expect(ultra).toContain(`      '${name}',`)
    expect(ultra).toContain(`lens.${name}.value = this.air.${value}`)
  }
})
