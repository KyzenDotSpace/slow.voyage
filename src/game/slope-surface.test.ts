import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { peakLooks } from './far-peaks'
import { type FarTraits, farFragment } from './far-shader'
import { MeadowMaterial } from './ground'
import { compiled, dressedLands, programsFor, spotsOf, surfaceNames } from './ground-probe'
import { landscapeIds } from './landscapes'
import { included, resolved, shaderWeight } from './shader-weight'
import { fjordWall, type Sloped, slopeCovers, slopeFar, slopeGround } from './slope-surface'
import { defaults, type Season } from './world'

beforeAll(() => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

const seasons: Season[] = ['summer', 'autumn', 'winter']
const own = /cover[A-Z]|wall[A-Z]/
const sloped = Object.keys(slopeCovers) as Sloped[]
const isSloped = (landscape: string) => sloped.some((name) => name === landscape)
const mapped = {
  STANDARD: '',
  OPAQUE: '',
  USE_COLOR: '',
  USE_MAP: '',
  USE_BUMPMAP: '',
  USE_NORMALMAP: '',
  USE_NORMALMAP_TANGENTSPACE: '',
  USE_FOG: '',
  FOG_EXP2: '',
  NUM_DIR_LIGHTS: 1,
  NUM_HEMI_LIGHTS: 1,
  NUM_SPOT_LIGHTS: 5,
  NUM_POINT_LIGHTS: 1,
}

const weight = (text: string) => shaderWeight(resolved(included(text), mapped))

const farText = (landscape: (typeof landscapeIds)[number], season: Season) => {
  const look = peakLooks[landscape]
  if (!look) return null
  const traits: FarTraits = {
    look,
    snowy: true,
    wooded: true,
    sheer: 0.8,
    crags: true,
    sanded: landscape === 'desert',
    patched: season !== 'winter',
    frosted: season === 'winter',
    mountains: true,
  }
  const source = THREE.ShaderLib.standard.fragmentShader
  return {
    dressed: farFragment(source, traits),
    shared: farFragment(source, { ...traits, look: { ...look } }),
  }
}

test('the ground text of every other landscape stays letter for letter the same', () => {
  for (const landscape of landscapeIds)
    for (const season of seasons)
      for (const software of [false, true])
        for (const open of [false, true]) {
          const settings = { ...defaults, landscape, season }
          const corridor = open
            ? new MeadowMaterial(new THREE.Texture(), settings, software)
            : undefined
          const { shader } = compiled(settings, software, corridor)
          const { shader: shared } = compiled(settings, software, corridor, false, true)
          const dressed = isSloped(landscape) && !software
          const same = shader.fragmentShader === shared.fragmentShader
          if (isSloped(landscape) || !dressedLands.includes(landscape))
            expect([landscape, same]).toEqual([landscape, !dressed])
          expect(shader.vertexShader === shared.vertexShader || !same).toBe(true)
          expect(own.test(shader.fragmentShader)).toBe(dressed)
        }
})

test('only the far ground of the fjord and the alpine pass is dressed', () => {
  for (const landscape of landscapeIds)
    for (const season of seasons) {
      const text = farText(landscape, season)
      if (!text) continue
      if (isSloped(landscape) || !dressedLands.includes(landscape))
        expect([landscape, text.dressed === text.shared]).toEqual([landscape, !isSloped(landscape)])
      expect(own.test(text.dressed)).toBe(isSloped(landscape))
    }
})

test.each(sloped)(
  'the ground of %s costs at most three percent more sums and no more reads',
  (landscape) => {
    for (const season of seasons) {
      const settings = { ...defaults, landscape, season }
      const shared = weight(compiled(settings, false, undefined, false, true).shader.fragmentShader)
      const dressed = weight(compiled(settings).shader.fragmentShader)
      expect(shared.sums).toBeGreaterThan(1000)
      expect(dressed.sums).toBeLessThanOrEqual(shared.sums * 1.03)
      expect(dressed.reads).toBeLessThanOrEqual(shared.reads)
      expect(dressed.samplers).toBeLessThanOrEqual(shared.samplers)
      expect(dressed.passed).toBeLessThanOrEqual(shared.passed)
      const far = farText(landscape, season)
      if (!far) throw new Error(`No far ground in ${landscape}`)
      const [before, after] = [weight(far.shared), weight(far.dressed)]
      expect(after.sums).toBeLessThanOrEqual(before.sums * 1.03)
      expect(after.reads).toBeLessThanOrEqual(before.reads)
      if (process.env.SHOW) console.log(landscape, season, shared, dressed, before, after)
    }
  },
)

test.each(sloped)(
  'a pixel of %s reads no more textures than the shared ground does',
  (landscape) => {
    for (const season of seasons) {
      const settings = { ...defaults, landscape, season }
      const [shared, dressed] = [
        programsFor(landscape, false, season, true),
        programsFor(landscape, false, season),
      ]
      for (const name of surfaceNames) {
        let [before, after] = [0, 0]
        for (const spot of spotsOf(settings, name, 6, [10, 22, 45, 70, 140, 230, 400])) {
          before += shared.near.quad(spot.own).total
          after += dressed.near.quad(spot.own).total
        }
        expect([season, name, after <= before]).toEqual([season, name, true])
      }
    }
  },
)

test('a slope of the fjord carries grass, heath and bare slabs instead of one tone', () => {
  const settings = { ...defaults, landscape: 'fjord' as const }
  const { near } = programsFor('fjord')
  const shares = { heath: 0, fern: 0, slab: 0 }
  const spots = spotsOf(settings, 'meadow', 400, [60, 140], { fieldSlope: 0.3 })
  for (const spot of spots) {
    const { values } = near.quad((across, down) => ({ ...spot.own(across, down), fieldSlope: 0.3 }))
    shares.heath += Number(values.coverHeath) / spots.length
    shares.fern += Number(values.coverFern) / spots.length
    shares.slab += Number(values.coverSlab) / spots.length
  }
  expect(shares.heath).toBeGreaterThan(0.2)
  expect(shares.heath).toBeLessThan(0.65)
  expect(shares.fern).toBeGreaterThan(0.08)
  expect(shares.slab).toBeGreaterThan(0.01)
  expect(shares.slab).toBeLessThan(0.15)
})

test('turf climbs steep rock in summer and leaves it to the snow in winter', () => {
  const green = (season: Season, text: 'own' | 'shared') => {
    const settings = { ...defaults, landscape: 'fjord' as const, season }
    const { near } =
      text === 'own'
        ? programsFor('fjord', false, season)
        : programsFor('fjord', false, season, true)
    let sum = 0
    for (const spot of spotsOf(settings, 'rock', 60, [60, 140])) {
      const { values } = near.quad((across, down) => ({
        ...spot.own(across, down),
        fieldSlope: 0.5,
        fieldFrost: season === 'winter' ? 1 : 0,
      }))
      const [red = 0, lush = 0] = values.diffuseColor as number[]
      sum += lush / red / 60
    }
    return sum
  }
  expect(green('summer', 'own')).toBeGreaterThan(green('summer', 'shared') + 0.02)
  expect(green('winter', 'own')).toBeLessThan(green('winter', 'shared') + 0.02)
})

test('the mountains of the fjord are green at the foot and bare above', () => {
  const text = farText('fjord', 'summer')?.dressed ?? ''
  expect(text).toContain('float wallGreen')
  const { height, drift } = fjordWall.green
  expect(height[1] + (drift[0] + drift[1]) / 2).toBeLessThan(600)
  const [red, green, blue] = fjordWall.green.grass
  expect(green).toBeGreaterThan(Math.max(red, blue))
  expect(Math.max(...fjordWall.wood.tone)).toBeLessThan(green)
})

test('a slope refuses a ground text it does not fit', () => {
  expect(() => slopeGround('void main() {}', 'fjord')).toThrow('The slope has no')
  expect(() => slopeFar('void main() {}', 'fjord')).toThrow('The slope has no')
})
