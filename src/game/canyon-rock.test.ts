import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { canyonFar, canyonGround, canyonWall } from './canyon-rock'
import { compiledText, farMaterial, shaded, standInPage } from './far-probe'
import { farFragment } from './far-shader'
import { MeadowMaterial } from './ground'
import { groundBlocks } from './ground-blocks'
import { compiled, dressedLands } from './ground-probe'
import { type Landscape, landscapeIds, landscapeProfiles } from './landscapes'
import { chooseBlocks } from './shader-choice'
import { included, resolved, shaderWeight } from './shader-weight'
import { defaults } from './world'

beforeAll(standInPage)

afterAll(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

const lit = {
  STANDARD: '',
  USE_MAP: '',
  USE_BUMPMAP: '',
  USE_NORMALMAP: '',
  USE_NORMALMAP_TANGENTSPACE: '',
  USE_FOG: '',
  FOG_EXP2: '',
  NUM_DIR_LIGHTS: 1,
  NUM_HEMI_LIGHTS: 1,
  NUM_SPOT_LIGHTS: 0,
  NUM_POINT_LIGHTS: 0,
}
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const weigh = (text: string) => shaderWeight(resolved(included(text), lit))

function plain(landscape: Landscape) {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  new MeadowMaterial(new THREE.Texture(), { ...defaults, landscape }, false).write(shader)
  chooseBlocks(shader, groundBlocks(landscape, false, defaults.season))
  return shader
}

function distant(landscape: Landscape) {
  const made = farMaterial({ ...defaults, landscape })
  return made
    ? {
        own: compiledText(made.far).fragmentShader,
        plain: farFragment(THREE.ShaderLib.standard.fragmentShader, made.far.traits),
      }
    : null
}

test('the canyon wall is written into the canyon only, every other text stays letter for letter', () => {
  for (const landscape of landscapeIds) {
    const own = compiled({ ...defaults, landscape }).shader
    const before = plain(landscape)
    const far = distant(landscape)
    if (landscape === 'canyon') {
      expect(own.fragmentShader).toContain('float wRow=')
      expect(far?.own).toContain('float wRow=')
      continue
    }
    if (!dressedLands.includes(landscape)) {
      expect(own.vertexShader).toBe(before.vertexShader)
      expect(own.fragmentShader).toBe(before.fragmentShader)
    }
    expect(own.fragmentShader).not.toMatch(/wall[A-Z]/)
    if (far) expect(far.own).toBe(far.plain)
  }
})

test('the canyon wall costs no more sums or reads than the smooth rock it replaces', () => {
  const now = weigh(compiled({ ...defaults, landscape: 'canyon' }).shader.fragmentShader)
  const before = weigh(plain('canyon').fragmentShader)
  expect(now.sums).toBeLessThanOrEqual(before.sums)
  expect(now.reads).toBeLessThanOrEqual(before.reads)
  expect(now.samplers).toBe(before.samplers)
  expect(now.passed).toBeLessThanOrEqual(before.passed)
  const far = distant('canyon')
  if (!far) throw new Error('The canyon has no far ground')
  expect(weigh(far.own).sums).toBeLessThanOrEqual(weigh(far.plain).sums * 1.03)
  expect(weigh(far.own).reads).toBeLessThanOrEqual(weigh(far.plain).reads)
})

test('canyon rock runs from rust to cream with little colour in it', () => {
  const rock = new THREE.Color(landscapeProfiles.canyon.field?.rock ?? '')
  const seen = (tone: readonly number[]) => {
    const [r = 0, g = 0, b = 0] = tone.map((part, at) => part * (rock.toArray()[at] ?? 0))
    const parts = new THREE.Color(r, g, b).convertLinearToSRGB().toArray()
    const top = Math.max(...parts)
    return { light: mean(parts), saturation: (top - Math.min(...parts)) / top, parts }
  }
  const { rust, buff, cream } = canyonWall
  const tones = [rust, buff, cream].map(seen)
  for (const { parts, saturation } of [...tones, seen(canyonFar.dark), seen(canyonFar.pale)]) {
    expect(saturation).toBeLessThan(0.68)
    expect(parts[0]).toBeGreaterThan(parts[1] ?? 1)
    expect(parts[1]).toBeGreaterThan(parts[2] ?? 1)
  }
  expect(tones[1]?.light).toBeGreaterThan((tones[0]?.light ?? 1) * 1.2)
  expect(tones[2]?.light).toBeGreaterThan((tones[1]?.light ?? 1) * 1.1)
  expect(tones[2]?.saturation).toBeLessThan((tones[0]?.saturation ?? 0) * 0.75)
})

test('hard layers lean out over soft ones that fall back, and the wall never shows its back', () => {
  const climb = (angle: number) =>
    Array.from({ length: 160 }, (_, step) =>
      shaded({
        landscape: 'canyon',
        shader: 'near',
        reach: 150,
        angle,
        facing: 0.35,
        height: 90 + step * 0.25,
      }),
    )
  const lift = climb(62).map(({ normal }) => normal[1] ?? 0)
  const upright = Math.cos((62 * Math.PI) / 180)
  expect(Math.max(...lift)).toBeGreaterThan(upright + 0.12)
  expect(Math.min(...lift)).toBeLessThan(upright - 0.12)
  const tones = climb(62)
    .map(({ colour }) => mean(colour))
    .sort((left, right) => left - right)
  expect(mean(tones.slice(-16))).toBeGreaterThan(mean(tones.slice(0, 16)) * 2.5)
  const flat = climb(6).map(({ normal }) => normal[1] ?? 0)
  expect(Math.max(...flat) - Math.min(...flat)).toBeLessThan(0.02)
})

test('a layer seen edge on never divides nothing by nothing', () => {
  const text = compiled({ ...defaults, landscape: 'canyon' }).shader.fragmentShader
  expect(text).toMatch(/float wEdge=fwidth\(wRow\)\*2\.0\+\.001;/)
  expect(text.match(/\/w[A-Z]\w*/g)).toEqual(['/wEdge'])
})

test('a ground text without the known rock lines is refused, not half dressed', () => {
  expect(() => canyonGround('void main() {}')).toThrow('Canyon rock found no')
})

test('a joint between two layers never flashes where the texture lookup jumps', () => {
  const text = compiled({ ...defaults, landscape: 'canyon' }).shader.fragmentShader
  expect(text).toContain('float wSeam=step(.001,fwidth(wDie));')
  expect(text).toContain('*(1.0-wSeam);')
  expect(text).toContain('wSeam*.6')
})

test('only the canyon gives its stones a tone of their own', () => {
  const toned = landscapeIds.filter((landscape) =>
    Object.values(landscapeProfiles[landscape].kinds).some((kind) => kind.tint),
  )
  expect(toned).toEqual(['canyon'])
  for (const kind of Object.values(landscapeProfiles.canyon.kinds))
    expect(kind.tint !== undefined).toBe(kind.rock === true)
})
