import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { desertFar, desertGround, dryTinted } from './desert-surface'
import { peakLooks } from './far-peaks'
import { farFragment } from './far-shader'
import { compiled, dressedLands, programsFor, programsOf, spotsOf } from './ground-probe'
import { landscapeIds } from './landscapes'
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
const own = /dune[A-Z]|desert[A-Z]/

test('the text of every other landscape stays letter for letter the same', () => {
  for (const landscape of landscapeIds)
    for (const software of [false, true]) {
      const settings = { ...defaults, landscape }
      const { shader } = compiled(settings, software)
      const { shader: shared } = compiled(settings, software, undefined, false, true)
      const same = shader.fragmentShader === shared.fragmentShader
      expect([landscape, same]).toEqual([
        landscape,
        !(
          dressedLands.includes(landscape) && !(software && ['alpine', 'fjord'].includes(landscape))
        ),
      ])
      if (same) expect(shader.vertexShader).toBe(shared.vertexShader)
      expect(own.test(shader.fragmentShader)).toBe(landscape === 'desert')
    }
})

test('only the far ground of the desert is dressed', () => {
  for (const landscape of landscapeIds) {
    const look = peakLooks[landscape]
    if (!look) continue
    const text = farFragment(THREE.ShaderLib.standard.fragmentShader, {
      look,
      snowy: false,
      frosted: false,
      wooded: false,
      sheer: 2,
      crags: false,
      sanded: landscape === 'desert',
      patched: true,
      mountains: true,
    })
    expect([landscape, own.test(text)]).toEqual([landscape, landscape === 'desert'])
  }
})

test('a pixel of the desert reads no more textures than the shared ground does', () => {
  for (const season of seasons) {
    const shared = programsFor('desert', false, season, true)
    const dressed = programsFor('desert', false, season)
    for (const name of ['meadow', 'verge', 'cut', 'rock', 'cliff'] as const) {
      const settings = { ...defaults, landscape: 'desert' as const, season }
      const reads = (own: boolean) =>
        [10, 22, 45, 70, 140, 230, 400]
          .flatMap((reach) => spotsOf(settings, name, 8, [reach], {}, !own))
          .reduce((sum, spot) => sum + (own ? dressed : shared).near.quad(spot.own).total, 0)
      expect([season, name, reads(true) <= reads(false)]).toEqual([season, name, true])
    }
  }
})

test('the open desert floor carries no green, only sand, stone and pale crust', () => {
  const lean = (dressed: boolean) => {
    const { near } = programsFor('desert', false, 'summer', !dressed)
    const settings = { ...defaults, landscape: 'desert' as const }
    return spotsOf(settings, 'meadow', 60, [20, 60, 120, 200], {}, !dressed).map((spot) => {
      const [red = 0, green = 0] = near.quad(spot.own).values.diffuseColor as number[]
      return green / red
    })
  }
  const [shared, dressed] = [lean(false), lean(true)]
  expect(Math.max(...shared)).toBeGreaterThan(1)
  expect(Math.max(...dressed)).toBeLessThan(1)
})

test('green tints become dry ones and every other colour stays', () => {
  expect(dryTinted('vec3(0.84, 0.9, 0.8)')).not.toBe('vec3(0.84, 0.9, 0.8)')
  expect(dryTinted('vec3(0.8700, 0.9300, 0.9000)')).not.toBe('vec3(0.8700, 0.9300, 0.9000)')
  expect(dryTinted('vec3(0.231, 0.147, 0.084)')).toBe('vec3(0.231, 0.147, 0.084)')
})

test('the desert refuses a ground text it does not fit', () => {
  expect(() => desertGround({ fragmentShader: 'void main() {}' })).toThrow('The desert has no')
  expect(() => desertFar('void main() {}')).toThrow('The desert has no')
})

const settings = { ...defaults, landscape: 'desert' as const }
type Triple = [number, number, number]

function onDune(tilt: number, reach: number) {
  const { near } = programsFor('desert')
  const up = Math.sqrt(1 - tilt * tilt)
  const facing = [0.8 * tilt, up, 0.6 * tilt]
  return spotsOf(settings, 'meadow', 40, [reach]).map((spot) => {
    const { diffuseColor, normal } = near.quad((across, down) => ({
      ...spot.own(across, down),
      fieldNormal: facing,
      vNormal: facing,
      fieldSlope: (1 - up) * 2,
    })).values as { diffuseColor: Triple; normal: Triple }
    const [red, green, blue] = diffuseColor
    const [x, , z] = normal
    return { light: red + green + blue, wind: (x * 0.8 + z * 0.6) / Math.hypot(...normal) }
  })
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

test('the slip side of a dune is paler than its windward side', () => {
  const light = (tilt: number) => mean(onDune(tilt, 150).map((at) => at.light))
  expect(light(-0.3)).toBeGreaterThan(light(0.3) * 1.05)
})

test('wind bands turn the light on far dunes and leave the ground beside the road alone', () => {
  const spread = (reach: number) => {
    const winds = onDune(0.3, reach).map((at) => at.wind)
    return Math.max(...winds) - Math.min(...winds)
  }
  expect(spread(150)).toBeGreaterThan(0.1)
  expect(spread(45)).toBeLessThan(spread(150) / 2)
})

test('the plain falls into dark gravel and pale crust, not one tone', () => {
  const { near } = programsFor('desert')
  const lights = spotsOf(settings, 'meadow', 200, [60])
    .map((spot) => {
      const [red, green, blue] = near.quad(spot.own).values.diffuseColor as Triple
      return red + green + blue
    })
    .sort((first, second) => first - second)
  expect(lights.at(180) ?? 0).toBeGreaterThan((lights.at(20) ?? 1) * 1.4)
})

test('sand reaches over the gravel beside the road in tongues', () => {
  const kept = (dressed: boolean) => {
    const { shader } = compiled(settings, false, undefined, false, !dressed)
    const fragmentShader = shader.fragmentShader.replace(
      'diffuseColor.rgb = mix(diffuseColor.rgb, gravelTone, gravelBlend);',
      'sandRelief = gravelBlend;',
    )
    expect(fragmentShader.includes('sandRelief = gravelBlend;')).toBe(true)
    const { near } = programsOf({ vertexShader: shader.vertexShader, fragmentShader })
    return spotsOf(settings, 'verge', 120, [15], {}, !dressed).map(
      (spot) => near.quad(spot.own).values.sandRelief as number,
    )
  }
  const dressed = kept(true)
  const shares = kept(false).flatMap((gravel, at) =>
    gravel > 0.5 ? [(dressed[at] ?? 0) / gravel] : [],
  )
  expect(shares.filter((share) => share < 0.5).length).toBeGreaterThan(shares.length * 0.1)
  expect(shares.filter((share) => share > 0.9).length).toBeGreaterThan(shares.length * 0.1)
})
