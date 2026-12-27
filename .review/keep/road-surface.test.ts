import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { unshaded } from './cinema'
import { fieldNoisePixels } from './field-noise'
import { roadLayout, roadways } from './road'
import { roadConditionLayout } from './road-condition'
import {
  asphaltLook,
  crackPatch,
  creepLook,
  markingLook,
  markingWear,
  RoadSurface,
  roadWearLook,
  steadyLamps,
  wetLook,
} from './road-surface'
import { shaderProbe } from './shader-probe'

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
  expect(asphaltLook.polish).toBeGreaterThan(0)
  expect(asphaltLook.polish).toBeLessThan(0.2)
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
  expect(asphaltLook.crumble).toBeGreaterThan(roadways.normal.edgeInset + roadLayout.edgeWidth)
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
  expect(markingWear.fresh).toBeLessThan(markingWear.worn)
  expect(markingWear.worn).toBeLessThan(markingWear.broken)
  const shader = compiled(road.marking.material)
  expect(shader.fragmentShader).toContain('if (markCover < markLoss * markNear) discard;')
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
  expect(shader.fragmentShader).toContain('discard;\nfloat markRagNear')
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
  expect(creepLook.reach).toBeLessThanOrEqual(0.25)
  full.dispose()
  plain.dispose()
})

test('soaked asphalt goes dark while puddles stay bright mirrors over a rougher film', () => {
  expect(wetLook.darken + wetLook.darkenVary).toBeLessThan(0.75)
  expect(wetLook.puddleDiffuse).toBeLessThan(wetLook.darken)
  expect(wetLook.puddleSheen).toBeGreaterThan(wetLook.filmSheen * 10)
  expect(wetLook.filmMirror[1]).toBeLessThan(0.72)
  const source = compiled(surface(false).material).fragmentShader
  expect(source).toContain(`mix(1.0, ${wetLook.darken.toFixed(3)} + roadSurfaceNoise`)
  expect(source).toContain(`roadSheen * ${wetLook.puddleSheen.toFixed(3)}`)
  for (const { scale, amount } of roadConditionLayout.puddleBreak)
    expect(source).toContain(`vec2(0.0, ${scale.toFixed(3)})) - 0.5) * ${amount.toFixed(3)}`)
  expect(source).toContain('fwidth(roadPuddleAt)')
})

test('lit tail lamps streak across wet tarmac and puddles but leave a dry road alone', () => {
  const road = surface(false)
  const source = compiled(road.material).fragmentShader
  expect(source).toContain('uniform vec3 roadLamps[2];')
  expect(source).toContain('if (roadLampWet > 0.0)')
  expect(source).toContain('float roadLampWet = clamp(roadPuddle + roadWetness')
  expect(source).toContain('roadLampGlow[lamp] * streak * roadStreakWet')
  expect(wetLook.glintAlong).toBeGreaterThan(wetLook.glintAcross * 5)
  expect(source).toContain('float laid = dot(fromFoot, toEye);')
  expect(wetLook.layAlong).toBeGreaterThan(wetLook.layAcross[0] * 5)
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
    `gl_FragColor.rgb *= mix(1.0, ${wetLook.shadeAway.toFixed(3)}, roadWetness`,
  )
  expect(source).toContain('#if NUM_DIR_LIGHTS > 0')
  expect(source).toContain('vec3 roadSunToward = directionalLights[0].direction;')
  expect(wetLook.sunNear[1]).toBeGreaterThan(wetLook.sunNear[0])
  expect(source).toContain('gl_FragColor.rgb += directLight.color * clamp(roadSunBroken')
  expect(wetLook.sunSpread).toBeGreaterThan(wetLook.sunAcross * 4)
  expect(source).toContain('* roadSunFresnel * roadSunFar')
  expect(source).not.toContain('roadSunHalo')
  expect(source).toContain('gl_FragColor.rgb += roadSky * roadSkySide * roadGlance * roadSheen')
  expect(source.indexOf('float roadLampWet')).toBeLessThan(source.indexOf('roadSunStreak'))
  const plain = compiled(surface(true).material).fragmentShader
  expect(plain.includes('roadSunStreak')).toBe(source.includes('roadSunStreak'))
})

test('puddles are dark water that mirror the scene only toward grazing angles, broken by ripples', () => {
  const source = compiled(surface(false).material).fragmentShader
  expect(source).toContain('if (roadProbeLive > 0.0 && roadPuddle > 0.0) {')
  expect(source).toContain(
    'textureLod(roadProbe, normalize(roadFromProbe + roadSeen * roadProbeHit)',
  )
  expect(wetLook.puddleImage.base).toBeLessThan(0.05)
  expect(source).toContain(
    `float roadPuddleFresnel = ${wetLook.puddleImage.base.toFixed(2)} + ${(1 - wetLook.puddleImage.base).toFixed(2)} * pow(`,
  )
  expect(source).toContain(
    `gl_FragColor.rgb = mix(gl_FragColor.rgb, roadImage * ${wetLook.puddleImage.exposure.toFixed(2)}, roadPuddleShine * roadProbeLive);`,
  )
  expect(wetLook.puddleImage.exposure).toBeLessThan(1)
  expect(wetLook.puddleImage.rimShine).toBeLessThan(1)
  expect(source).toContain(
    `roadPuddle * (1.0 - ${wetLook.puddleImage.sheenKeep.toFixed(2)} * roadProbeLive));`,
  )
  expect(source).toContain(
    'float roadPuddleShine = roadPuddle * roadPuddleDeep * roadPuddleFresnel',
  )
  expect(source).toContain(
    `min(1.0, roadPuddleFresnel * ${wetLook.puddleImage.mirror.toFixed(2)} + ${wetLook.puddleImage.trace.toFixed(2)})`,
  )
  expect(source).toContain('float roadSheen = roadPuddle * (1.0 - roadProbeLive)')
  expect(wetLook.puddleDiffuse).toBeLessThan(wetLook.soak)
  expect(wetLook.soak).toBeLessThan(1)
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

test('no strength of a wet reflection is mistaken for the mark that switches the ambient shade off', () => {
  const source = compiled(surface(false).material).fragmentShader
  const from = source.indexOf('gl_FragColor.a = 1.0 + roadMirrored')
  expect(from).toBeGreaterThan(source.indexOf('float roadMirrored = clamp('))
  const probe = shaderProbe(
    'uniform float roadMirrored; uniform vec4 gl_FragColor;',
    source.slice(from, source.indexOf(';', from) + 1),
    ['gl_FragColor'],
  )
  for (let strength = 0; strength <= 1; strength += 0.0005) {
    const { values } = probe.run({ roadMirrored: strength, gl_FragColor: [0, 0, 0, 0] })
    const written = (values.gl_FragColor as number[])[3] ?? 0
    expect(Math.abs(written - unshaded.mark)).toBeGreaterThan(unshaded.band + 2 ** -11)
    if (strength > 0.0105) expect(written).toBeCloseTo(1 + strength, 9)
  }
})
