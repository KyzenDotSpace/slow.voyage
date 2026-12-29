import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { cinemaLook, unshaded } from './cinema'
import { fieldGrain, fieldNoisePixels, fieldVariation } from './field-noise'
import { terrainColors } from './ground-tones'
import { headBeam, nightMain } from './lamps'
import { landscapeIds } from './landscapes'
import { roadLayout, roadways } from './road'
import {
  levelBed,
  puddleBreakAt,
  puddleDepth,
  puddleLevel,
  roadConditionAt,
  roadConditionLayout,
  skidLayout,
} from './road-condition'
import { filmLayout } from './road-film'
import {
  asphaltLook,
  crackPatch,
  creepLook,
  crumbleBand,
  heldLamps,
  holdBoards,
  mainAnswer,
  markingLook,
  markingWear,
  RoadSurface,
  retroreflective,
  roadBeamLook,
  roadWearLook,
  steadyLamps,
  wetBeams,
  wetLook,
} from './road-surface'
import { shaderProbe } from './shader-probe'
import { defaults } from './world'

const seasons = ['summer', 'autumn', 'winter'] as const

function compiled(material: THREE.MeshStandardMaterial) {
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return shader
}

function surface(software: boolean) {
  const flat = new THREE.Texture()
  return new RoadSurface(
    flat,
    software ? null : { albedo: flat, normal: flat, orm: flat },
    { value: null },
    { value: 0 },
    software,
    roadways.normal,
  )
}

test('asphalt is dark, aged in sections and carries wheel tracks, oil, seals and a crumbling edge', () => {
  const road = surface(false)
  const source = compiled(road.material).fragmentShader
  const lit = new THREE.Color('#cbc9c4')
  const albedo = lit.g * 0.25 * asphaltLook.albedo
  expect(albedo).toBeGreaterThan(0.05)
  expect(albedo).toBeLessThan(0.13)
  for (const part of [
    'float roadSectionTone',
    'float roadPolish',
    'float roadOil',
    'float roadSeal',
    'float roadCrumble',
    'float roadCells(vec2 p)',
    'float roadLine(float offset, float width)',
    'uniform sampler2D roadOrmMap',
    'float roadOrmRough',
    'float roadPatch ',
    'float roadJointTilt',
    'roadCrackSeal = ',
  ])
    expect(source).toContain(part)
  expect(compiled(road.material).uniforms.roadOrmMap?.value).toBeInstanceOf(THREE.Texture)
  expect(source).not.toContain('roadOrm.b')
  expect(asphaltLook.trackShade).toBeGreaterThan(0.1)
  expect(asphaltLook.trackShade).toBeLessThan(0.4)
  expect(source).toContain(
    `diffuseColor.rgb *= (1.0 - roadPolish * ${asphaltLook.trackShade.toFixed(2)})`,
  )
  expect(asphaltLook.gloss).toBeLessThanOrEqual(0.35)
  expect(asphaltLook.tar).toBeLessThan(0.7)
  expect(asphaltLook.sealZone[0]).toBeLessThan(asphaltLook.sealZone[1])
  expect(asphaltLook.crossSeal).toBeLessThanOrEqual(0.5)
  expect(asphaltLook.roughness.top).toBeLessThan(asphaltLook.roughness.binder)
  expect(asphaltLook.roughness.top).toBeGreaterThan(0.7)
  expect(asphaltLook.patch.worn).toBeLessThan(0.2)
  expect(asphaltLook.patch.worn).toBeLessThan(asphaltLook.patch.broken)
  expect(asphaltLook.patch.worn + asphaltLook.patch.broken).toBeLessThan(0.45)
  for (const roadway of Object.values(roadways)) {
    expect(asphaltLook.trackOffset).toBeLessThan(roadway.lane)
    expect(roadway.lane + asphaltLook.trackOffset).toBeLessThan(
      roadway.halfWidth - roadway.edgeInset,
    )
  }
  for (const roadway of Object.values(roadways)) {
    const paved = roadway.edgeInset - roadLayout.edgeWidth / 2
    expect(crumbleBand(roadway)).toBeGreaterThan(0.03)
    expect(crumbleBand(roadway) + asphaltLook.whole).toBeLessThanOrEqual(paved + 1e-9)
  }
  expect(source).toContain('roughnessFactor = mix(roughnessFactor, 1.0, roadCrumble)')
  expect(road.material.customProgramCacheKey()).toContain('full')
  road.dispose()
})

test('software rendering keeps the aged asphalt without the cellular cracks or rain rings', () => {
  const road = surface(true)
  const source = compiled(road.material).fragmentShader
  expect(source).not.toContain('float roadCells(vec2 p)')
  expect(source).not.toContain('float roadRipple(')
  expect(source).not.toContain('uniform sampler2D roadOrmMap')
  expect(source).toContain('float roadPatch ')
  expect(source).toContain('float roadCrackField')
  expect(source).toContain('float roadOil')
  expect(road.material.customProgramCacheKey()).toContain('plain')
  road.dispose()
})

test('markings are off white, chip with wear and follow the road condition', () => {
  const road = surface(false)
  const paint = new THREE.Color(markingLook.color)
  expect(paint.g).toBeGreaterThan(0.4)
  expect(paint.g).toBeLessThan(0.65)
  expect(markingWear.fresh).toBe(0)
  expect(markingWear.worn).toBe(0)
  expect(markingWear.worn).toBeLessThan(markingWear.broken)
  const shader = compiled(road.marking.material)
  expect(shader.fragmentShader).toContain('float markKept = smoothstep(markLoss - markSoft')
  expect(shader.fragmentShader).toContain('if (markKept < 0.02) discard;')
  expect(shader.fragmentShader).toContain('diffuseColor.rgb, markKept);')
  expect(shader.uniforms.markWear).toBe(road.marking.wear)
  const sky = new THREE.Color()
  for (const wear of ['fresh', 'worn', 'broken'] as const) {
    road.setCondition(wear, 2, false, '#807350', sky, '#a9a99b')
    expect(road.marking.wear.value).toBe(markingWear[wear])
    expect(road.uniforms.roadWear.value.toArray()).toEqual(roadWearLook[wear])
  }
  expect(road.uniforms.roadGravelColor.value.getHexString()).toBe('a9a99b')
  road.dispose()
})

test('the asphalt surface map is a small lossy WebP made by the texture generator', async () => {
  const bytes = new Uint8Array(
    await Bun.file(new URL('../assets/asphalt-orm.webp', import.meta.url)).arrayBuffer(),
  )
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  expect(`${text(0, 4)}/${text(8, 12)}`).toBe('RIFF/WEBP')
  expect(text(12, 16)).toBe('VP8 ')
  const width = ((bytes[26] ?? 0) | ((bytes[27] ?? 0) << 8)) & 0x3fff
  const height = ((bytes[28] ?? 0) | ((bytes[29] ?? 0) << 8)) & 0x3fff
  expect([width, height]).toEqual([256, 256])
  expect(bytes.length).toBeLessThan(40_000)
})

test('markings glow back toward the headlights at night and fray at their edges', () => {
  const road = surface(false)
  const shader = compiled(road.marking.material)
  expect(shader.uniforms.markLamp).toBe(road.marking.lamp.origin)
  expect(shader.uniforms.markLevel).toBe(road.marking.lamp.level)
  expect(shader.fragmentShader).toContain('totalEmissiveRadiance += diffuseColor.rgb * markLevel')
  expect(shader.fragmentShader).toContain('markKept = min(markKept, mix(1.0, smoothstep(')
  expect(markingLook.returnSharpness).toBeGreaterThan(8)
  const beam = shader.fragmentShader.match(
    /float dippedBeam\(float aside, float upward\) \{[^}]*\}/,
  )?.[0]
  expect(beam).toBeDefined()
  expect(shader.fragmentShader).toContain(
    'dippedBeam(markAcrossBeam / markForward, markUpward / markForward)',
  )
  const asphalt = compiled(road.material).fragmentShader
  expect(asphalt).toContain(beam as string)
  expect(asphalt).toContain('float shape = dippedBeam(aside, upward);')
  expect(roadLayout.edgeWidth).toBeGreaterThanOrEqual(0.1)
  expect(roadLayout.edgeWidth).toBeLessThanOrEqual(0.15)
  road.dispose()
})

test('grass creeps over the edge of worn and broken roads only on the full surface', () => {
  const full = surface(false)
  const plain = surface(true)
  expect(compiled(full.material).fragmentShader).toContain('roadCreep = smoothstep(')
  expect(compiled(plain.material).fragmentShader).not.toContain('roadCreep = smoothstep(')
  expect(creepLook.share.fresh).toBe(0)
  expect(creepLook.share.worn).toBeLessThan(creepLook.share.broken)
  full.dispose()
  plain.dispose()
})

test('soaked asphalt goes dark and richer everywhere, darkest under standing water', () => {
  const [crown, path] = wetLook.darken
  expect(crown).toBeLessThan(0.6)
  expect(path).toBeLessThan(crown)
  expect(wetLook.puddleDiffuse).toBeLessThan(0.75)
  expect(wetLook.richer).toBeGreaterThan(0.1)
  const source = compiled(surface(false).material).fragmentShader
  expect(source).toContain(
    `mix(1.0, mix(${crown.toFixed(3)}, ${path.toFixed(3)}, roadRun), roadWetted)`,
  )
  for (const { scale, amount } of roadConditionLayout.puddleBreak)
    expect(source).toContain(`vec2(0.0, ${scale.toFixed(3)})) - 0.5) * ${amount.toFixed(3)}`)
  expect(source).toContain('fwidth(roadPuddleAt)')
})

test('lit tail lamps streak across wet tarmac and puddles but leave a dry road alone', () => {
  const road = surface(false)
  const source = compiled(road.material).fragmentShader
  expect(source).toContain('uniform vec3 roadLamps[2];')
  expect(source).toContain('if (roadShone && roadLampWet > 0.0)')
  expect(source).toContain('float roadLampWet = clamp(roadPuddle + roadSheet')
  expect(source).toContain('roadLampGlow[lamp] * streak * roadStreakWet')
  expect(wetLook.glintAlong).toBeGreaterThan(wetLook.glintAcross * 5)
  expect(source).toContain('float laid = dot(fromFoot, toEye);')
  expect(wetLook.layAlong).toBeGreaterThan(wetLook.layAcross[0] * 5)
  expect(source).toContain('streak * roadStreakWet * roadScatter')
  expect(source.match(/\* roadScatter/g)?.length).toBe(2)
  for (const grain of ['roadVariation', 'roadSurfaceNoise', 'roadOilBlot', 'roadGrit', 'roadChip'])
    expect(source.match(/float roadShard = [^;]*;/)?.[0]).toContain(grain)
  const lamps = [new THREE.SpotLight('#ff2812', 2), new THREE.SpotLight('#ff2812', 0)]
  for (const lamp of lamps) {
    lamp.position.set(0.6, 0.7, 2)
    lamp.target.position.set(0.6, 0, 5)
    lamp.updateMatrixWorld()
    lamp.target.updateMatrixWorld()
  }
  road.glintFrom(lamps)
  const camera = new THREE.PerspectiveCamera()
  const drawFrom = (z: number) => {
    camera.position.set(0, 2, z)
    camera.updateMatrixWorld()
    road.material.onBeforeRender(
      {} as THREE.WebGLRenderer,
      new THREE.Scene(),
      camera,
      new THREE.BufferGeometry(),
      new THREE.Mesh(),
      null as unknown as THREE.Group,
    )
  }
  const [lit, off] = road.uniforms.roadLampGlow.value
  drawFrom(-6)
  expect(lit?.r).toBe(0)
  drawFrom(8)
  expect(lit?.r).toBeGreaterThan(1)
  const plain = lit?.r ?? 0
  road.streakGain = 5
  drawFrom(8)
  expect(lit?.r).toBeCloseTo(plain * 5)
  expect(off?.r).toBe(0)
  expect(road.uniforms.roadLamps.value[0]?.z).toBeCloseTo(-6)
})

function crackSurvey(wear: 'fresh' | 'worn' | 'broken', seed: number) {
  const pixels = fieldNoisePixels(seed)
  const roadway = roadways.normal
  let paths = 0
  let pathArea = 0
  let middle = 0
  let middleArea = 0
  let cracked = 0
  let area = 0
  const runs: number[] = []
  const gaps: number[] = []
  let run = 0
  let gap = 0
  for (let along = 0; along < 2400; along += 0.25) {
    const z = -along
    for (let x = -roadway.halfWidth; x <= roadway.halfWidth; x += 0.25) {
      const { zone, place } = crackPatch(pixels, x, z, x, roadway, wear)
      area++
      cracked += zone
      if (place > 0.8) {
        paths += zone
        pathArea++
      } else if (place < 0.2) {
        middle += zone
        middleArea++
      }
    }
    const track = crackPatch(
      pixels,
      roadway.lane + asphaltLook.trackOffset,
      z,
      roadway.lane + asphaltLook.trackOffset,
      roadway,
      wear,
    ).zone
    if (track > 0.5) {
      run += 0.25
      if (gap) gaps.push(gap)
      gap = 0
    } else {
      gap += 0.25
      if (run) runs.push(run)
      run = 0
    }
  }
  const middleOf = (values: number[]) =>
    [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0
  return {
    share: cracked / area,
    paths: paths / pathArea,
    middle: middle / middleArea,
    run: middleOf(runs),
    gap: middleOf(gaps),
    patches: runs.length,
  }
}

test('alligator cracking comes in short patches in the wheel paths and at the edges, more as the road ages', () => {
  for (const seed of [42, 7]) {
    expect(crackSurvey('fresh', seed).share).toBe(0)
    const worn = crackSurvey('worn', seed)
    const broken = crackSurvey('broken', seed)
    expect(worn.share).toBeGreaterThan(0.02)
    expect(worn.share).toBeLessThan(0.12)
    expect(worn.middle).toBeLessThan(0.01)
    expect(worn.paths).toBeGreaterThan(worn.share * 1.5)
    expect(broken.share).toBeGreaterThan(worn.share * 1.5)
    expect(broken.share).toBeLessThan(0.3)
    expect(worn.patches).toBeGreaterThan(10)
    expect(worn.run).toBeGreaterThan(0.5)
    expect(worn.run).toBeLessThan(15)
    expect(worn.gap).toBeGreaterThan(worn.run * 2)
  }
})

test('cracks form an irregular two scale net with no sealed honeycomb', () => {
  const road = surface(false)
  const source = compiled(road.material).fragmentShader
  expect(source).toContain('float roadCoarse = roadCells(')
  expect(source).toContain('float roadFine = roadCells(')
  expect(source).toContain('mix(9.0, roadFine, roadCrackCore)')
  expect(source).toContain('vec2 roadCrackWarp')
  expect(source).not.toContain('roadBlockEdge')
  expect(source).toContain('float roadCrackSeal = roadLine(roadHairAt')
  const { coarse, fine } = asphaltLook.cracking
  expect(coarse[0]).toBeGreaterThan(fine[0] * 2)
  expect(coarse[1]).toBeGreaterThan(coarse[0])
  road.dispose()
})

test('a low sun streaks down wet tarmac toward the camera and the sky side sets the sheen', () => {
  const source = compiled(surface(false).material).fragmentShader
  expect(wetLook.sunAlong).toBeGreaterThan(wetLook.sunAcross * 5)
  expect(wetLook.skyAway).toBeLessThan(1)
  expect(wetLook.skyToward).toBeGreaterThan(1)
  expect(wetLook.shadeAway).toBeLessThan(1)
  expect(source).toContain(
    `gl_FragColor.rgb *= mix(1.0, ${wetLook.shadeAway.toFixed(3)}, roadWater`,
  )
  expect(source).toContain('#if NUM_DIR_LIGHTS > 0')
  expect(source).toContain('vec3 roadSunToward = directionalLights[0].direction;')
  expect(wetLook.sunNear[1]).toBeGreaterThan(wetLook.sunNear[0])
  expect(source).toContain('gl_FragColor.rgb += directLight.color * clamp(roadSunBroken')
  expect(wetLook.sunSpread).toBeGreaterThan(wetLook.sunAcross * 4)
  expect(source).toContain('* roadSunFresnel * roadSunFar')
  expect(source).not.toContain('roadSunHalo')
  expect(source).toContain('vec3 roadImage = roadSky * roadSkySide')
  expect(source.indexOf('float roadLampWet')).toBeLessThan(source.indexOf('roadSunStreak'))
  const plain = compiled(surface(true).material).fragmentShader
  expect(plain.includes('roadSunStreak')).toBe(source.includes('roadSunStreak'))
})

test('a wet road mirrors the scene toward the horizon and hardly at all straight down', () => {
  const source = compiled(surface(false).material).fragmentShader
  const { base, film, filmPower, pool, blur, power, exposure, grain } = wetLook.mirror
  const mirrored = (cosine: number, shine: number, floor: number) =>
    (floor + (1 - floor) * (1 - cosine) ** (floor === base[0] ? filmPower : power)) * shine
  for (const shine of film) expect(mirrored(1, shine, base[0])).toBeLessThan(0.02)
  expect(mirrored(1, pool, base[1])).toBeLessThan(0.08)
  expect(mirrored(0.05, film[1], base[0])).toBeGreaterThan(0.7)
  expect(mirrored(0.05, film[1], base[0])).toBeGreaterThan(mirrored(0.5, film[1], base[0]) * 8)
  expect(mirrored(0.35, film[0], base[0])).toBeGreaterThan(0.1)
  expect(film[0]).toBeLessThan(film[1] * 0.7)
  expect(pool).toBeGreaterThanOrEqual(film[1])
  expect(blur[0]).toBeGreaterThan(blur[1] + 2)
  expect(exposure).toBeLessThanOrEqual(1)
  expect(source).toContain('if (roadProbeLive > 0.0) {')
  expect(source).toContain('textureLod(roadProbe, normalize(roadFromProbe + roadSeen')
  expect(source).toContain(
    `pow(roadGrazing, mix(${filmPower.toFixed(1)}, ${power.toFixed(1)}, roadPuddle))`,
  )
  expect(source).toContain(`(roadGrit - 0.5) * ${grain.toFixed(3)})`)
  expect(grain / 2).toBeLessThan(0.3)
  expect(source).toContain('gl_FragColor.rgb = mix(gl_FragColor.rgb, roadImage, roadMirrored')
  expect(source).toContain('float roadTrace = clamp(roadMirrored')
  const road = surface(false)
  expect(road.uniforms.roadProbeLive.value).toBe(0)
  road.reflect(new THREE.CubeTexture(), new THREE.Vector3(1, 2, 3))
  expect(road.uniforms.roadProbeLive.value).toBe(1)
  expect(road.uniforms.roadProbeCentre.value.toArray()).toEqual([1, 2, 3])
  road.reflect(null)
  expect(road.uniforms.roadProbeLive.value).toBe(0)
})

test('lamp reflections use wetness averaged along the road so they hold steady at speed', () => {
  const metresPerFrame = 305 / 3.6 / 60
  const spacing = (wetLook.streakReach * 2) / (wetLook.streakTaps - 1)
  expect(wetLook.streakReach * 2).toBeGreaterThan(metresPerFrame * 10)
  expect(spacing).toBeLessThanOrEqual(3)
  const lit = steadyLamps(THREE.ShaderChunk.lights_fragment_begin)
  const before = lit.indexOf('material.roughness = mix( material.roughness')
  const loop = lit.indexOf('i < NUM_SPOT_LIGHTS')
  const after = lit.indexOf('material.roughness = roadOwnRough')
  expect(before).toBeGreaterThan(0)
  expect(loop).toBeGreaterThan(before)
  expect(after).toBeGreaterThan(loop)
  expect(lit.indexOf('i < NUM_DIR_LIGHTS')).toBeGreaterThan(after)
})

const readCosts = [
  [/fieldVariation(?:At|Steady)\(/g, 3],
  [/field(?:Grain|Coarse|Middle|Fine)At\(/g, 1],
  [/texture(?:2D|Grad|Lod)\(/g, 1],
] as const

function textureReads(fragment: string, skipped: readonly string[]) {
  const scopes: number[] = []
  let total = 0
  for (const line of fragment.slice(fragment.indexOf('void main()')).split('\n')) {
    const outside = scopes.at(-1) ?? 1
    if (line.trimStart().startsWith('}')) scopes.pop()
    const weight = scopes.at(-1) ?? outside
    if (line.trimEnd().endsWith('{')) {
      const turns = line.includes('int tap') ? wetLook.streakTaps : 1
      scopes.push(skipped.some((condition) => line.includes(condition)) ? 0 : weight * turns)
      continue
    }
    for (const [call, cost] of readCosts) total += (line.match(call)?.length ?? 0) * cost * weight
  }
  return total
}

test('the aged look costs far fewer texture reads than the plain road did', () => {
  const road = surface(false)
  const source = compiled(road.material).fragmentShader
  const water = ['roadWetness > 0.0', 'roadPuddleLevelField < 2.0', 'roadProbeLive > 0.0']
  const dry = [...water, 'roadRain > 0.0', 'roadSnow > 0.0', 'pathDistance<']
  const rain = ['if (roadSnow > 0.0) {', 'roadProbeLive > 0.0']
  const plain = ['roadCrackZone > 0.0', 'roadPatch > 0.0']
  const middle = ['roadEdgeReach > -1.3']
  const whole = ['roadPit > 0.0']
  const film = ['if (roadSnow > 0.0) {']
  const before = { middle: 62, edge: 70, rain: 73, most: 90, marking: 11 }
  const most: [string[], number][] = [
    [[...dry, ...plain, ...middle, ...whole], before.middle - 35],
    [[...dry, ...plain, ...middle], before.middle - 25],
    [[...dry, ...plain, ...whole], before.edge - 35],
    [[...dry, ...plain], before.edge - 25],
    [[...rain, ...plain, ...middle, ...whole], before.rain - 26],
    [[...rain, ...plain, ...middle], before.rain - 16],
    [[...film, ...plain, ...middle], before.rain - 15],
    [[], before.most - 13],
  ]
  expect(most.map(([skipped]) => textureReads(source, skipped))).toEqual(
    most.map(([, reads]) => reads),
  )
  expect(textureReads(compiled(road.marking.material).fragmentShader, [])).toBe(before.marking)
  road.dispose()
})

test('road condition changes only uniforms, never the shader program', () => {
  const road = surface(false)
  const programs = new Set<string>()
  const sources = new Set<string>()
  for (const wear of ['fresh', 'worn', 'broken'] as const)
    for (const raining of [false, true]) {
      road.setCondition(wear, raining ? 0.46 : 2, raining, '#807350', new THREE.Color())
      programs.add(road.material.customProgramCacheKey())
      programs.add(road.marking.material.customProgramCacheKey())
      sources.add(compiled(road.material).fragmentShader)
      sources.add(compiled(road.marking.material).fragmentShader)
      expect(road.material.defines).toEqual({ STANDARD: '' })
      expect(road.marking.material.defines).toEqual({ STANDARD: '' })
    }
  expect(programs.size).toBe(2)
  expect(sources.size).toBe(2)
  road.dispose()
})

test('wheel paths run dark between a lighter crown and edges', () => {
  const { trackShade, crown, trackOffset } = asphaltLook
  const { lane, halfWidth } = roadways.normal
  const tone = (across: number) => {
    const inner = (across - lane + trackOffset) / asphaltLook.trackWidth
    const outer = (across - lane - trackOffset) / asphaltLook.trackWidth
    const tracks = Math.min(1, Math.exp(-inner * inner) + Math.exp(-outer * outer))
    const edge = THREE.MathUtils.smoothstep(across - lane, trackOffset + 0.3, trackOffset + 0.8)
    const shed = Math.min(1, Math.exp(-((across / crown.width) ** 2)) + edge)
    return (1 - tracks * trackShade) * (1 + shed * crown.lift)
  }
  for (const path of [lane - trackOffset, lane + trackOffset]) {
    expect(tone(path)).toBeLessThan(tone(0) * 0.75)
    expect(tone(path)).toBeLessThan(tone(lane) * 0.85)
    expect(tone(path)).toBeLessThan(tone(halfWidth - 0.1) * 0.75)
  }
  expect(asphaltLook.smooth).toBeGreaterThan(0.2)
  expect(asphaltLook.smooth).toBeLessThan(1)
})

test('stone grain fades with the ground one pixel covers, before it can sparkle', () => {
  const source = compiled(surface(false).material).fragmentShader
  expect(source).toContain('roadFoot = length(abs(roadSteps[0]) + abs(roadSteps[1]));')
  expect(source).toContain('float chipDetail = 1.0 - smoothstep(0.008, 0.035, roadFoot);')
  expect(source).toContain('roadSkidBand')
  expect(source).toContain('0.03 + roadLaneFoot, roadSkidAt)')
})

test('skid marks sit below the level the road reads as a repair', () => {
  const source = compiled(surface(false).material).fragmentShader
  expect(source).toContain('float roadRepair = smoothstep(0.4, 0.5, roadState.a)')
  expect(source).toContain('float roadSkid = smoothstep(0.05, 0.27, roadState.a)')
  expect(skidLayout.level).toBeLessThan(0.3)
})

test('sand drifts over the edge in dry country and grass in green country, in every season', () => {
  const { sand } = asphaltLook
  for (const landscape of landscapeIds)
    for (const season of seasons) {
      const { base } = terrainColors({ ...defaults, landscape, season })
      const sandy = THREE.MathUtils.smoothstep(base.r / base.g, sand.from, sand.to)
      const dry = (landscape === 'desert' || landscape === 'canyon') && season !== 'winter'
      if (dry) expect(sandy).toBeGreaterThan(0.99)
      else if (landscape !== 'desert' && landscape !== 'canyon') expect(sandy).toBeLessThan(0.01)
    }
})

test('sand fills the gaps before it covers the stones, and bare asphalt gets none', () => {
  const source = compiled(surface(false).material).fragmentShader
  expect(source).toContain(
    'smoothstep(roadSettled - roadSettle, roadSettled + roadSettle, roadCreep)',
  )
  const { low, high, soft } = asphaltLook.sand
  const lying = (pebble: number, creep: number, settle: number) => {
    const between = THREE.MathUtils.smoothstep(pebble, low, high)
    const settled = THREE.MathUtils.lerp(settle, 1 - settle, between)
    return THREE.MathUtils.smoothstep(creep, settled - settle, settled + settle)
  }
  for (const settle of soft)
    for (const pebble of [0.05, 0.24, 0.6]) {
      expect(lying(pebble, 0, settle)).toBeCloseTo(0, 6)
      expect(lying(pebble, 1, settle)).toBeCloseTo(1, 6)
    }
  expect(lying(0.1, 0.4, soft[0])).toBeGreaterThan(0.9)
  expect(lying(0.6, 0.4, soft[0])).toBeLessThan(0.1)
})

function paintKept(wear: 'fresh' | 'worn' | 'broken', seed: number) {
  const pixels = fieldNoisePixels(seed)
  const stretches: number[] = []
  for (let from = 0; from < 6000; from += 12) {
    let kept = 0
    let seen = 0
    for (let along = 0; along < 3; along += 0.05)
      for (const x of [-0.04, 0, 0.04]) {
        const z = -(from + along)
        const stretch = THREE.MathUtils.smoothstep(
          fieldVariation(pixels, x * 1.7 + 5, z * 1.7 + 11),
          0.3,
          0.75,
        )
        const blotch = 1 - fieldVariation(pixels, x * 6 + 91, z * 6 + 37)
        const cover =
          blotch * 0.5 +
          fieldGrain(pixels, x * 23, z * 23) * 0.32 +
          fieldGrain(pixels, x * 71, z * 71) * 0.18
        const loss =
          (markingLook.loss[0] + stretch * stretch * markingLook.loss[1]) * markingWear[wear]
        kept += cover > loss ? 1 : 0
        seen++
      }
    stretches.push(kept / seen)
  }
  stretches.sort((a, b) => a - b)
  const at = (share: number) => stretches[Math.floor(share * (stretches.length - 1))] ?? 0
  return { worst: at(0.02), poor: at(0.2), middle: at(0.5), best: at(0.95) }
}

test('painted lines are whole on every road that is not broken', () => {
  for (const seed of [42, 7]) {
    const fresh = paintKept('fresh', seed)
    const worn = paintKept('worn', seed)
    const broken = paintKept('broken', seed)
    expect(fresh.worst).toBe(1)
    expect(worn.worst).toBe(1)
    expect(broken.worst).toBeLessThan(0.8)
    expect(broken.worst).toBeGreaterThan(0.2)
    expect(broken.middle).toBeGreaterThan(0.45)
  }
})

function drawnWater(weather: 'rain' | 'storm', seed: number, s: number, across: number) {
  const { long, soft } = wetLook.lie
  const { streakTaps, streakReach } = wetLook
  const bed = levelBed(seed, roadways.normal)
  const here = roadConditionAt(bed, s, across).water
  let along = 0
  let shares = 0
  for (let tap = 0; tap < streakTaps; tap++) {
    const ahead = (tap / (streakTaps - 1)) * 2 - 1
    const share = 1 - Math.abs(ahead) * 0.75
    along += roadConditionAt(bed, s + ahead * streakReach, across).water * share
    shares += share
  }
  const breakup = puddleBreakAt(seed, across, s)
  const head = here + breakup + (along / shares - here) * long - puddleLevel(weather)
  return {
    drawn: THREE.MathUtils.smoothstep(head, -soft, soft),
    felt: puddleDepth(weather, bed, s, across, undefined, breakup),
  }
}

test('standing water is drawn where the tyres find it and nowhere they would stay dry', () => {
  for (const weather of ['rain', 'storm'] as const)
    for (const seed of [42, 7]) {
      let deep = 0
      let covered = 0
      let bright = 0
      let felt = 0
      for (let s = 0; s < 420; s += 0.9)
        for (let across = -3.9; across < 4; across += 0.3) {
          const water = drawnWater(weather, seed, s, across)
          if (water.felt > 0.9) {
            deep++
            if (water.drawn > 0.5) covered++
          }
          if (water.drawn > 0.8) {
            bright++
            if (water.felt > 0.1) felt++
          }
        }
      expect(deep).toBeGreaterThan(200)
      expect(covered / deep).toBeGreaterThan(0.92)
      expect(felt / bright).toBeGreaterThan(0.97)
    }
})

test('pools have soft edges, and stones stand proud of them only near the camera', () => {
  const { soft, stone, fine } = wetLook.lie
  expect(soft).toBeGreaterThan(0.06)
  expect(stone).toBeGreaterThan(0.03)
  expect(fine).toBeLessThan(soft * 1.5)
  const source = compiled(surface(false).material).fragmentShader
  expect(source.match(/float roadProud = [^;]*;/)?.[0]).toContain('* chipDetail')
  expect(source).toContain('smoothstep(-roadPuddleEdge, roadPuddleEdge, roadHead - roadProud)')
})

test('after rain the crown dries first and the wheel paths and seams last', () => {
  const { damp, hold } = wetLook
  const dampAt = (wetness: number, held: number) =>
    THREE.MathUtils.clamp(
      (Math.min(1, wetness / damp.full) * (damp.spread + damp.soft) - (1 - held) * damp.spread) /
        damp.soft,
      0,
      1,
    )
  for (const held of [0, 0.3, 0.6, 1]) {
    expect(dampAt(1, held)).toBeCloseTo(1, 6)
    expect(dampAt(filmLayout.dampLook, held)).toBeCloseTo(1, 6)
    expect(dampAt(0, held)).toBe(0)
  }
  const crown = 0.3
  const path = crown + hold.track
  const seam = path + hold.seam
  expect(dampAt(0.25, crown)).toBeLessThan(0.3)
  expect(dampAt(0.25, path)).toBeGreaterThan(0.95)
  expect(dampAt(0.1, path)).toBeLessThan(dampAt(0.1, Math.min(1, seam)))
  const { from, share } = wetLook.linger
  const sheen = (wetness: number, held: number) =>
    THREE.MathUtils.smoothstep(wetness, from[0], from[1]) * dampAt(wetness, held) * share
  expect(sheen(0, seam)).toBe(0)
  expect(sheen(0.3, path)).toBeGreaterThan(0.5)
  expect(sheen(0.3, path)).toBeGreaterThan(sheen(0.3, 0.1) * 3)
  expect(sheen(0.1, seam)).toBeLessThan(0.1)
  expect(wetLook.sheet[0]).toBeLessThan(filmLayout.dampLook)
  expect(wetLook.sheet[1]).toBeGreaterThan(filmLayout.dampLook + 0.3)
})

test('a dry road takes no part of the wet look', () => {
  const source = compiled(surface(false).material).fragmentShader
  for (const part of [
    'if (roadWetness > 0.0 || roadPuddle > 0.0) {',
    'if (roadWater > 0.0) {',
    '} else gl_FragColor.a = 1.0;',
    'if (roadShone && roadLampWet > 0.0) {',
    'if (roadWetnessField > 0.0 || roadPuddleLevelField < 2.0) {',
    'step(0.001, roadWetness)',
    'roadCrown = roadDrops.y * roadSheet;',
    'if (roadBeamWet * max(roadDamp, roadPuddle) > 0.0) {',
  ])
    expect(source).toContain(part)
  expect(source).not.toContain('roadSpeck')
})

test('drops ring and splash only close to the camera and never where a pixel covers a whole ring', () => {
  const { near, cells, film } = wetLook.rings
  expect(near[1]).toBeLessThanOrEqual(20)
  expect(1 / cells).toBeLessThan(0.4)
  expect(film).toBeLessThan(0.4)
  const source = compiled(surface(false).material).fragmentShader
  const nearness = source.match(/float roadNear = [^;]*;/)?.[0]
  expect(nearness).toContain('roadRain')
  expect(nearness).toContain('roadFoot')
  expect(source).toContain('if (roadNear > 0.0) {')
})

test('paint wears away on the stretches where the edge breaks up', () => {
  const road = surface(false)
  const { vertexShader, fragmentShader: asphalt } = compiled(road.material)
  const paint = compiled(road.marking.material).fragmentShader
  const place = 'roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7)'
  expect(vertexShader).toContain(`roadBroad = fieldBroadAt(${place});`)
  expect(asphalt).toContain(`float roadPatchy = roadBroad + fieldFineAt(${place});`)
  expect(paint).toContain('fieldVariationAt(markPosition * 1.7 + vec2(5.0, 11.0)')
  expect(asphalt).toContain('fieldVariationAt(roadPosition * 6.0 + vec2(91.0, 37.0)')
  expect(paint).toContain('fieldVariationAt(markPosition * 6.0 + vec2(91.0, 37.0)')
  road.dispose()
})

const glsl = {
  smoothstep: (from: number, to: number, value: number) => {
    const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
    return amount * amount * (3 - 2 * amount)
  },
  clamp: THREE.MathUtils.clamp,
  mix: (from: number, to: number, share: number) => from + (to - from) * share,
  exp: Math.exp,
  max: Math.max,
  min: Math.min,
}

function shaderFunction(source: string, name: string) {
  const found = source.match(new RegExp(`float ${name}\\(([^)]*)\\) \\{([^}]*)\\}`))
  if (!found) throw new Error(`${name} is missing from the shader`)
  const inputs = (found[1] ?? '').replaceAll('float ', '').split(', ')
  const body = (found[2] ?? '').replaceAll('float ', 'let ')
  const built = new Function(...Object.keys(glsl), ...inputs, body)
  return (...values: number[]) => built(...Object.values(glsl), ...values) as number
}

function boardShader() {
  const road = surface(false)
  const material = new THREE.MeshStandardMaterial()
  retroreflective(material, road.marking.lamp, 'sign')
  holdBoards(material)
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      THREE.ShaderChunk.lights_fragment_begin,
    ),
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  return { road, material, shader }
}

test('on main beam signs and paint answer far out, and fade by distance', () => {
  const { shader } = boardShader()
  const answer = shaderFunction(shader.fragmentShader, 'mainBeam')
  const sign = (away: number) => answer(0.01, 1.3 / away, away)
  const paint = (away: number) => answer(0.01, -headBeam.height / away, away)
  for (const light of [sign, paint]) {
    expect(light(150)).toBeGreaterThan(light(300) * 1.5)
    expect(light(300)).toBeGreaterThan(light(80) * 0.1)
    expect(light(400)).toBeGreaterThan(0)
    expect(light(mainAnswer.fade[1])).toBe(0)
    for (let away = 90; away < 420; away += 10)
      expect(light(away + 10)).toBeLessThanOrEqual(light(away))
  }
  expect(mainAnswer.fade[1]).toBeGreaterThan(headBeam.reach * 4)
  expect(mainAnswer.fade[1]).toBeLessThan(nightMain.reach)
})

test('the main beam answer stays wide enough for signs beside the road', () => {
  const answer = shaderFunction(boardShader().shader.fragmentShader, 'mainBeam')
  const middle = answer(0, 0.01, 100)
  for (const away of [30, 60, 100, 200])
    expect(answer(5 / away, 1.5 / away, 100)).toBeGreaterThan(middle * 0.35)
  for (const across of [0.03, 0.08, 0.15, 0.3]) {
    expect(answer(across, 0.01, 100)).toBeLessThan(middle)
    expect(answer(across, 0.12, 100)).toBeLessThan(answer(across, 0.05, 100))
  }
  expect(answer(0, -headBeam.height / 15, 15)).toBe(0)
})

test('dipped beam leaves the answer as it was beyond the near range', () => {
  const { shader } = boardShader()
  const source = shader.fragmentShader
  const near = source.match(/pow\(max\(boardReachLength, ([\d.]+)\), 2\.00\)/)?.[1]
  expect(Number(near)).toBe(mainAnswer.near)
  expect(source).toContain('if (boardHigh > 0.0) boardLit += boardHigh *')
  expect(source).toContain(
    `(1.0 - smoothstep(${(headBeam.reach * 0.7).toFixed(1)}, ${headBeam.reach.toFixed(1)}, boardReachLength))`,
  )
  const paint = compiled(surface(false).marking.material).fragmentShader
  expect(paint).toContain('if (markHigh > 0.0) markLit += markHigh *')
  expect(paint).toContain(
    `(1.0 - smoothstep(${(headBeam.reach * 0.7).toFixed(1)}, ${headBeam.reach.toFixed(1)}, markReach))`,
  )
})

function lampLimit(source: string, name: string, reach: string) {
  const share = source.match(new RegExp(`${name} = ([^;]*clamp[^;]*);`))?.[1]
  if (!share) throw new Error(`${name} is missing from the shader`)
  const limit = new Function(...Object.keys(glsl), reach, `return ${share}`)
  return (away: number) => limit(...Object.values(glsl), away) as number
}

function lampLimits() {
  const { road, shader } = boardShader()
  const paint = compiled(road.marking.material).fragmentShader
  return {
    sign: lampLimit(shader.fragmentShader, 'boardMost', 'boardReachLength'),
    paint: lampLimit(paint, 'markMost', 'markReach'),
  }
}

test('a sign gives less back when the car is close, evenly and never to black', () => {
  const { sign } = lampLimits()
  expect(sign(14)).toBeCloseTo(mainAnswer.most, 3)
  expect(sign(40)).toBeCloseTo(mainAnswer.most, 6)
  expect(sign(7)).toBeLessThan(sign(14) * 0.7)
  expect(sign(0)).toBeCloseTo(mainAnswer.most * mainAnswer.least, 5)
  for (let away = 1; away < 14; away++) expect(sign(away)).toBeGreaterThan(sign(away - 1))
  for (let away = 1; away < 460; away++)
    expect(Math.abs(sign(away) - sign(away - 1))).toBeLessThan(mainAnswer.most * 0.08)
})

test('a sign you can read stays under the bloom, and paint stays under the sign', () => {
  const white = 0.92
  const { sign, paint } = lampLimits()
  const { bloomThreshold, bloomKnee } = cinemaLook
  for (let away = 0; away <= mainAnswer.loosen.from; away += 2)
    expect(sign(away) * white).toBeLessThan(bloomThreshold - bloomKnee / 2)
  for (let away = 0; away < 460; away += 5) {
    expect(paint(away)).toBeLessThan(sign(away) * white)
    expect(paint(away)).toBeGreaterThan(sign(away) * white * 0.75)
  }
  const { road, shader } = boardShader()
  const marking = compiled(road.marking.material).fragmentShader
  for (const source of [shader.fragmentShader, marking]) {
    const held = source.indexOf('float lampsHeld')
    expect(held).toBeGreaterThan(source.indexOf('i < NUM_SPOT_LIGHTS'))
    expect(held).toBeLessThan(source.indexOf('i < NUM_DIR_LIGHTS'))
  }
  expect(heldLamps('nothing to hold', 'lit', 'answer', 'most')).toBe('nothing to hold')
})

test('with the lamps off signs and paint take no part in any of it', () => {
  const { road, shader } = boardShader()
  expect(road.marking.lamp.level.value).toBe(0)
  expect(shader.uniforms.boardHigh).toBe(road.marking.lamp.high)
  for (const [source, lit, level] of [
    [shader.fragmentShader, 'boardLit', 'boardLevel'],
    [compiled(road.marking.material).fragmentShader, 'markLit', 'markLevel'],
  ] as const) {
    expect(source).toContain(`float ${lit} = 0.0;`)
    expect(source).toContain(`if (${level} > 0.0) {`)
    expect(source).toContain(`if (${level} * ${lit} > 0.0) {`)
  }
  const plain = THREE.ShaderLib.standard.fragmentShader.replace(
    '#include <lights_fragment_begin>',
    THREE.ShaderChunk.lights_fragment_begin,
  )
  expect(textureReads(shader.fragmentShader, [])).toBe(textureReads(plain, []))
  road.dispose()
})

test.each(landscapeIds)(
  'a wet road in the %s gives back most of the headlamp light and never more than a dry one',
  (land) => {
    const source = compiled(surface(false).material).fragmentShader
    const from = source.indexOf('float roadBeamWet = ')
    expect(from).toBeGreaterThan(
      source.indexOf('gl_FragColor.rgb = mix(gl_FragColor.rgb, roadImage'),
    )
    const probe = shaderProbe(
      'uniform float roadDamp; uniform float roadPuddle; uniform vec3 roadBeamKept; uniform float roadSoak; uniform vec3 beamSpread; uniform vec3 roadDry; uniform float RECIPROCAL_PI; uniform vec4 gl_FragColor;',
      source.slice(from, source.indexOf('float roadLampWet = ', from)),
      ['gl_FragColor'],
    )
    const dry = [0.2, 0.19, 0.18]
    const seen = (held: number, wet: number, puddle = 0, soak = 0, light = 2) => {
      const full = dry.map((part) => (part * light) / Math.PI)
      const { values } = probe.run({
        roadDamp: wet,
        roadPuddle: puddle,
        roadSoak: soak,
        roadBeamKept: [...wetBeams[land]],
        beamSpread: [light, light, light],
        roadDry: dry,
        RECIPROCAL_PI: 1 / Math.PI,
        gl_FragColor: [...full.map((part) => part * held), 1],
      })
      return (values.gl_FragColor as number[]).slice(0, 3).map((part, at) => part / (full[at] ?? 1))
    }
    const [film, pool, rim] = wetBeams[land]
    const [filmMost, poolMost] = wetLook.beamMost
    expect(Math.max(filmMost, poolMost)).toBeLessThan(1)
    expect(pool).toBeLessThanOrEqual(film)
    expect(seen(0, 1, 0, 1)[0]).toBeCloseTo(film * (1 - rim), 9)
    for (const [puddle, kept, most] of [
      [0, film, filmMost],
      [1, pool, poolMost],
    ] as const) {
      let last = 0
      for (let held = 0; held <= 1; held += 0.05)
        for (const share of seen(held, 1, puddle)) {
          expect(share).toBeCloseTo(Math.max(held, Math.min(held + kept, most)), 9)
          expect(share).toBeGreaterThanOrEqual(last - 1e-9)
          last = share
        }
    }
    const mirrored = poolMost - pool
    expect(mirrored).toBeGreaterThan(0.15)
    expect((seen(mirrored, 1, 1)[0] ?? 0) - (seen(0, 1, 1)[0] ?? 0)).toBeCloseTo(mirrored, 9)
    for (const held of [1, 1.4, 3]) expect(seen(held, 1)[0]).toBeCloseTo(held, 9)
    for (const held of [0, 0.3, 1]) expect(seen(held, 0)[0]).toBeCloseTo(held, 9)
    expect(source).toContain(
      'vec3 roadDry = diffuseColor.rgb * mix(vec3(1.0), roadDryTint, roadOpen * (1.0 - roadStrewn));',
    )
  },
)

test('the picture the wet road mirrors is taken without the added headlamp light', () => {
  const road = surface(false)
  road.glintFrom([])
  const drawnBy = (camera: THREE.Camera) => {
    road.material.onBeforeRender(
      {} as THREE.WebGLRenderer,
      new THREE.Scene(),
      camera,
      new THREE.BufferGeometry(),
      new THREE.Mesh(),
      null as unknown as THREE.Group,
    )
    return road.uniforms.roadBeamKept.value.toArray()
  }
  const rig = new THREE.CubeCamera(1, 10, new THREE.WebGLCubeRenderTarget(4))
  const eye = new THREE.PerspectiveCamera()
  expect(drawnBy(eye)).toEqual([...wetBeams.fjord])
  for (const face of rig.children) expect(drawnBy(face as THREE.Camera)).toEqual([0, 0, 0])
  for (const land of landscapeIds) {
    road.dress(land)
    expect(drawnBy(eye)).toEqual([...wetBeams[land]])
    const under = (daylight: 'night' | 'dusk' | 'sunset', weather: 'rain' | 'clear') => {
      const { horizon, ambient } = atmosphereProfile({
        daylight,
        weather,
        season: 'summer',
        landscape: land,
      })
      const strength = THREE.MathUtils.clamp(ambient / 2.6, 0.12, 1) * 0.9
      const sky = new THREE.Color(horizon).multiplyScalar(strength)
      road.setCondition('worn', 0.4, weather === 'rain', '#7d6a4f', sky)
      return drawnBy(eye)
    }
    const [film, pool, rim] = wetBeams[land]
    const dusk = under('dusk', 'rain')
    const sunset = under('sunset', 'rain')
    expect(dusk[0]).toBeLessThan(film)
    expect(sunset[0]).toBeLessThan(dusk[0] ?? 0)
    expect(sunset[0]).toBeLessThan(film / 2)
    expect(sunset[1]).toBeLessThan(pool / 2)
    expect(sunset[2]).toBe(rim)
    expect(under('night', 'clear')).toEqual([film, pool, rim])
    expect(under('night', 'rain')).toEqual([film, pool, rim])
  }
  road.dispose()
})

test('oncoming lamps throw a warm white with no green in it', () => {
  const [red = 0, green = 0, blue = 0] = (roadBeamLook.color.match(/[\d.]+(?=[,)])/g) ?? []).map(
    Number,
  )
  const wetRoad = [1, 1.058, 1.119] as const
  const shown = [red * wetRoad[0], green * wetRoad[1], blue * wetRoad[2]] as const
  expect(shown[0]).toBeGreaterThan(shown[1])
  expect(shown[1]).toBeGreaterThan(shown[2])
  expect(shown[1]).toBeLessThan((shown[0] + shown[2]) / 2)
  expect(shown[2]).toBeGreaterThan(shown[0] * 0.85)
})

test('no strength of a wet reflection is mistaken for the mark that switches the ambient shade off', () => {
  const source = compiled(surface(false).material).fragmentShader
  const from = source.indexOf('gl_FragColor.a = 1.0 + roadTrace')
  expect(from).toBeGreaterThan(source.indexOf('float roadTrace = clamp('))
  const probe = shaderProbe(
    'uniform float roadTrace; uniform vec4 gl_FragColor;',
    source.slice(from, source.indexOf(';', from) + 1),
    ['gl_FragColor'],
  )
  for (let strength = 0; strength <= 1; strength += 0.0005) {
    const { values } = probe.run({ roadTrace: strength, gl_FragColor: [0, 0, 0, 0] })
    const written = (values.gl_FragColor as number[])[3] ?? 0
    expect(Math.abs(written - unshaded.mark)).toBeGreaterThan(unshaded.band + 2 ** -11)
    if (strength > 0.0105) expect(written).toBeCloseTo(1 + strength, 9)
  }
})
