import { afterEach, expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  cragDashes,
  cragStreaks,
  farCrag,
  farRelief,
  GroundWriter,
  groundBreakup,
  MeadowMaterial,
  rockFacing,
  rockShares,
  sheerLook,
  shoreFoam,
  snowHold,
  verge,
  vergeReach,
  vergeStart,
} from './ground'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { fadedMaterial, restate } from './lod-fade'
import { roadways } from './road'
import { receiveUnbiasedShadows } from './shadow-receiver'
import { defaults } from './world'

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'document')
})

test('the meadow shader wears bare earth into the grass, darkens a wet shore band and draws a foam line', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(shader.fragmentShader).toContain('float shoreWet')
  expect(shader.fragmentShader).toContain(
    'fieldSoil * sampledDiffuseColor.rgb * 0.55, shoreWet * 0.7',
  )
  expect(shader.fragmentShader).toMatch(/float foamWidth = min\(0\.035, max\(fieldHeightWidth/)
  expect(
    shader.fragmentShader.indexOf('float fieldHeightWidth = fwidth(fieldHeight)'),
  ).toBeLessThan(shader.fragmentShader.indexOf('if (fieldHeight < 1.4)'))
  expect(shader.fragmentShader).toContain('float fieldBare')
  expect(shader.fragmentShader).toContain(
    'fieldSoil * sampledDiffuseColor.rgb * 1.15, fieldBare * 0.72',
  )
  expect(shader.fragmentShader.indexOf('float fieldBare')).toBeLessThan(
    shader.fragmentShader.indexOf('vec3 sheerGround = diffuseColor.rgb'),
  )
  expect(material.customProgramCacheKey()).toBe(
    'triplanar-rock-road-cuts-varied-shore-drift-patched-scree-stony-gravel-verge-far-rock-rippled-sand',
  )
  Reflect.deleteProperty(globalThis, 'document')
})

test('rock on a bank is drawn from one facing instead of two smeared together', () => {
  const [side, top, along] = rockShares(0.6, 0.75, 0.2)
  expect(top).toBeGreaterThan(0.9)
  expect((side ?? 0) + (along ?? 0)).toBeLessThan(0.1)
  const steep = rockShares(0.85, 0.5, 0.15)
  expect(steep[0]).toBeGreaterThan(0.97)
  const shares = rockShares(0.3, -0.4, 0.2)
  expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 9)
  expect(rockShares(1, 1, 0)[0]).toBeCloseTo(0.5, 9)
  expect(rockFacing.sharpness).toBeGreaterThanOrEqual(10)
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(shader.fragmentShader).toContain(
    `pow(abs(normalize(fieldNormal)), vec3(${rockFacing.sharpness.toFixed(1)}))`,
  )
  Reflect.deleteProperty(globalThis, 'document')
})

test('the software ground skips its bump and close detail lookups without changing the rest', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const compile = (software: boolean) => {
    const material = new MeadowMaterial(new THREE.Texture(), defaults, software)
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
    return { material, shader }
  }
  const plain = compile(true)
  const full = compile(false)
  expect(plain.material.bumpMap).toBe(null)
  expect(full.material.bumpMap).not.toBe(null)
  expect(plain.material.defines?.FIELD_PLAIN).toBe('')
  expect(full.material.defines?.FIELD_PLAIN).toBeUndefined()
  expect(plain.shader.fragmentShader).toBe(full.shader.fragmentShader)
  expect(plain.shader.fragmentShader).toMatch(
    /#ifndef FIELD_PLAIN\nfloat fieldGrain = [^\n]+\nif \(fieldClose > 0\.0 && !fieldCovered\) \{\n {2}fieldGrain = /,
  )
  expect(plain.shader.fragmentShader).toMatch(
    /#ifdef USE_BUMPMAP\nfloat bumpKept = [^\n]+\nif \(bumpKept > 0\.0 && rockBlend \* \(1\.0 - sheerFar\) < 1\.0\) \{\n {2}vec2 bumpRise/,
  )
  Reflect.deleteProperty(globalThis, 'document')
})

test('rock, bank, gravel and shore lookups run only where they can show', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const source = shader.fragmentShader
  const inside = (gate: string, lookup: string) => {
    const from = source.indexOf(gate)
    expect(from).toBeGreaterThan(-1)
    const at = source.indexOf(lookup, from)
    expect(at).toBeGreaterThan(from)
    expect(source.indexOf('\n}', from)).toBeGreaterThan(at)
    expect(source.indexOf(lookup)).toBe(at)
  }
  inside('if (cutFace > 0.0) {', 'bankPatch = (fieldAway')
  inside('if (rockBlend > 0.0) {', 'rockMapAt(fieldRockColorMap, rockUvX, rockRateX,')
  inside(
    `if (rockBlend > 0.0 && sheerFar < ${sheerLook.bare.toFixed(3)}) {\n  const vec3 reliefMean`,
    'rockMapAt(fieldRockMap, rockUvX, rockRateX,',
  )
  inside(
    `if (sheerFar < ${sheerLook.bare.toFixed(3)}) {`,
    'rockMapAt(fieldRockColorMap, rockUvX, rockRateX,',
  )
  inside('if (fieldHeight < 1.4) {', 'float foamWidth')
  const gate =
    /if \(fieldRoadDistance < ([\d.]+) && !\(fieldBuried && fieldReach < [\d.]+\)\) \{/.exec(source)
  expect(Number(gate?.[1])).toBeGreaterThanOrEqual(0.85 + 0.175 + verge.rag / 2)
  expect(Number(gate?.[1])).toBeCloseTo(vergeReach, 2)
  expect(vergeReach).toBeGreaterThanOrEqual(verge.width + verge.wander + verge.apron)
  inside(gate?.[0] ?? 'missing', 'float gravelBlend')
  Reflect.deleteProperty(globalThis, 'document')
})

test('the grass line beside the road wanders instead of running ruler straight', () => {
  const starts = Array.from({ length: 400 }, (_, index) => vergeStart(index * 0.5))
  expect(Math.min(...starts)).toBeGreaterThanOrEqual(0)
  expect(Math.max(...starts)).toBeLessThanOrEqual(verge.wander)
  expect(Math.max(...starts) - Math.min(...starts)).toBeGreaterThan(verge.wander * 0.9)
  let steepest = 0
  for (let index = 1; index < starts.length; index++)
    steepest = Math.max(steepest, Math.abs((starts[index] ?? 0) - (starts[index - 1] ?? 0)))
  expect(steepest).toBeLessThan(0.4)
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(shader.fragmentShader).toContain('float gravelRag')
  expect(shader.fragmentShader).toContain('float gravelGrain')
  expect(shader.fragmentShader).toContain('mix(diffuseColor.rgb, gravelTone, gravelBlend)')
  Reflect.deleteProperty(globalThis, 'document')
})

test('the gravel shoulder ends where the roadside grass begins and is stony rather than painted', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const source = shader.fragmentShader
  expect(source).toContain(
    `float gravelWidth = ${verge.width.toFixed(2)} + ${verge.wander.toFixed(2)} * (0.5 + 0.5 * sin(gravelAlong * 0.9 + originPhase(-0.9) + sin(gravelAlong * 0.23 + originPhase(-0.23)) * 2.0))`,
  )
  expect(source).toContain('float gravelPebble = stoneKept(')
  expect(source).toContain('float gravelApron')
  expect(verge.tone).toBeLessThan(0.85)
  expect(source.indexOf('float gravelApron')).toBeLessThan(
    source.indexOf('mix(diffuseColor.rgb, gravelTone, gravelBlend)'),
  )
  Reflect.deleteProperty(globalThis, 'document')
})

test('fields break into scrub, straw, terraces and scree, and rock stops tiling far away', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const shaders = [false, true].map((software) => {
    const material = new MeadowMaterial(new THREE.Texture(), defaults, software)
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
    return { material, shader }
  })
  const [full, plain] = shaders
  if (!full || !plain) throw new Error('Meadow shaders are missing')
  const source = full.shader.fragmentShader
  for (const part of ['float fieldScrub', 'float fieldStraw', 'float fieldTerrace', 'fieldScree ='])
    expect(source).toContain(part)
  expect(source.indexOf('#ifndef FIELD_PLAIN\nbool fieldFolded')).toBeGreaterThan(-1)
  expect(source).toContain(`uv * ${rockFacing.farScale.toFixed(2)}`)
  expect(rockFacing.farScale).toBeLessThan(0.5)
  expect(plain.material.defines).toHaveProperty('FIELD_PLAIN')
  expect(full.shader.uniforms.fieldBreakup?.value).toBe(1)
  const winter = new MeadowMaterial(new THREE.Texture(), { ...defaults, season: 'winter' }, false)
  expect(winter.fieldUniforms.fieldBreakup.value).toBe(groundBreakup.winter)
  expect(winter.fieldUniforms.fieldScrubTint.value.toArray()).toEqual([...groundBreakup.frost])
  for (const tint of [groundBreakup.scrub, groundBreakup.pavement])
    for (const channel of tint) {
      expect(channel).toBeGreaterThan(0.45)
      expect(channel).toBeLessThan(1)
    }
  Reflect.deleteProperty(globalThis, 'document')
})

test('ground normals are measured across the span of the mesh they shade', () => {
  const ripple = {
    settings: { ...defaults, landscape: 'desert' as const },
    roadway: roadways[defaults.roadWidth],
    heightRow: () => (x: number) => Math.sin(x * 9) * 0.05,
  }
  const road = { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  const tilt = (span: number) => {
    const writer = new GroundWriter(
      ripple as never,
      new THREE.Color('#808080'),
      new THREE.Color('#808080'),
      0,
    )
    writer.span = span
    writer.row(0, road, [(Math.PI * 114) / 9])
    const normal = writer.geometry([]).getAttribute('normal')
    return Math.abs(normal.getX(0))
  }
  expect(tilt(0.2)).toBeGreaterThan(0.2)
  expect(tilt(8)).toBeLessThan(0.02)
})

test('weathered rock, seeps, moss and sky fill shade only the sheer faces of a landscape that asks', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(
    new THREE.Texture(),
    { ...defaults, landscape: 'alpine' },
    false,
  )
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const source = shader.fragmentShader
  const face = source.indexOf('if (sheerFace > 0.0) {\n  float sheerSeep')
  expect(face).toBeGreaterThan(-1)
  expect(source.indexOf('sheerOn(sheerPoint')).toBeGreaterThan(face)
  expect(source.indexOf('sheerAt(sheerPoint')).toBeGreaterThan(
    source.indexOf(
      `  if (fieldSheer < 1.0 && sheerFar < ${sheerLook.bare.toFixed(3)}) {\n    float sheerDip`,
    ),
  )
  expect(source).toContain(
    `reflectedLight.indirectDiffuse += sheerFace * ${sheerLook.fill.toFixed(2)} * BRDF_Lambert`,
  )
  expect(source).not.toContain('sheerFacet')
  expect(material.fieldUniforms.fieldSheer.value).toBeGreaterThanOrEqual(1)
  material.setAppearance({ ...defaults, landscape: 'fjord' })
  expect(material.fieldUniforms.fieldSheer.value).toBeLessThan(1)
  Reflect.deleteProperty(globalThis, 'document')
})

test('only a landscape with peat lochs dims the pale foam line along its shores', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(shader.fragmentShader).toContain('foamLine * fieldFoam')
  expect(shoreFoam.open).toBe(0.4)
  expect(shoreFoam.peat).toBeLessThan(shoreFoam.open / 3)
  for (const landscape of landscapeIds) {
    for (const season of ['summer', 'winter'] as const) {
      material.setAppearance({ ...defaults, landscape, season })
      expect(material.fieldUniforms.fieldFoam.value).toBe(
        landscapeProfiles[landscape].peat ? shoreFoam.peat : shoreFoam.open,
      )
    }
  }
  expect(landscapeProfiles.jungle.peat).toBeUndefined()
  expect(landscapeProfiles.highlands.peat).toBeDefined()
  Reflect.deleteProperty(globalThis, 'document')
})

test('summer ground just below the snow line stays snow free while winter and high ground keep their snow', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const pack = /float pack = (.+);/.exec(shader.fragmentShader)?.[1] ?? ''
  expect(pack).toContain(`smoothstep(${snowHold.from.toFixed(2)},${snowHold.to.toFixed(2)},cover)`)
  const summerDusting = 0.15
  const winterCover = 0.66
  expect(summerDusting).toBeLessThan((snowHold.from + snowHold.to) / 2)
  expect(winterCover).toBeGreaterThanOrEqual(snowHold.to)
})

test('far rock faces blend their two face projections and fade the relief bump before it turns to speckle', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const source = shader.fragmentShader
  expect(source).not.toContain('bool farSide')
  expect(source).toContain('float farSideShare = smoothstep(')
  expect(source).toContain('vec2 farSlope = vec2(dFdx(farHeight), dFdy(farHeight));')
  expect(source).not.toContain('if (farFace > 0.0 && fieldFarBump > 0.5)')
  expect(farRelief.blend).toBeGreaterThan(0)
  expect(farRelief.bumpFade[0]).toBeGreaterThanOrEqual(farRelief.to)
  expect(farRelief.bumpFade[1]).toBeGreaterThan(farRelief.bumpFade[0])
})

test('far crags lay snow in gully streaks and on broken ledges, shade bare rock after the cloud veil, and fade out before the far peaks', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const source = shader.fragmentShader
  const crag = source.indexOf('cragFar = fieldCrag * smoothstep(')
  const pack = source.indexOf('float pack = smoothstep(')
  const streak = source.indexOf('float cragStreak = ')
  const veil = source.indexOf('float farSteep = ')
  const tone = source.indexOf('float cragTone = ')
  expect(crag).toBeGreaterThan(0)
  expect(crag).toBeLessThan(pack)
  expect(streak).toBeGreaterThan(pack)
  expect(veil).toBeGreaterThan(streak)
  expect(tone).toBeGreaterThan(veil)
  expect(source).toContain('crag * (1.0 - max(fieldPack, farSnowCover))')
  expect(source).toContain('float farHollow = mix(')
  expect(farCrag.fine).toBeLessThan(farCrag.across)
  expect(farCrag.fine).toBeGreaterThanOrEqual(6)
  expect(farCrag.along).toBeGreaterThan(1)
  expect(farCrag.from).toBeLessThan(farCrag.to)
  expect(farCrag.to).toBeLessThan(farCrag.fade[0])
  expect(farCrag.fade[0]).toBeLessThan(farCrag.fade[1])
  expect(farCrag.fade[1]).toBeLessThan(2500)
})

test('far snow gives up most of its white at night instead of standing out as a pale cut-out', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  const source = shader.fragmentShader
  const night = source.indexOf('fieldNight * max(fieldPack, farSnowCover)')
  expect(night).toBeGreaterThan(source.indexOf('farSnowCover = farSnow;'))
  expect(material.fieldUniforms.fieldNight.value).toBe(0)
  expect(farCrag.nightSnow).toBeGreaterThan(0.2)
  expect(farCrag.nightSnow).toBeLessThan(0.6)
})

test('only the fjord grows far crags and dims their snow, so every other landscape keeps its far peaks', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const material = new MeadowMaterial(new THREE.Texture(), defaults, false)
  for (const landscape of landscapeIds) {
    material.setAppearance({ ...defaults, landscape })
    expect(material.fieldUniforms.fieldCrag.value).toBe(landscape === 'fjord' ? 1 : 0)
  }
  expect(farCrag.streak).toBeLessThan(farCrag.fine)
  expect(farCrag.grain).toBeLessThan(farCrag.streak)
})

test('whole snow streaks are only in the ground shader of the fjord, and follow a change of landscape', () => {
  Reflect.set(globalThis, 'document', {
    createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }),
  })
  const texts = new Map<string, string>()
  const keys = new Map<string, string>()
  const corridor = new MeadowMaterial(new THREE.Texture(), defaults, false)
  const open = new MeadowMaterial(new THREE.Texture(), defaults, false, corridor)
  receiveUnbiasedShadows(open)
  const fading = fadedMaterial(open, 0.5)
  const { version } = fading
  for (const landscape of landscapeIds) {
    corridor.setAppearance({ ...defaults, landscape })
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard
    const shader = { uniforms: {}, vertexShader, fragmentShader }
    open.onBeforeCompile(shader as never, null as never)
    texts.set(landscape, shader.vertexShader + shader.fragmentShader)
    keys.set(landscape, open.customProgramCacheKey())
    expect(fading.customProgramCacheKey()).toBe(`${open.customProgramCacheKey()}-lod-fade`)
  }
  restate(open)
  expect(fading.version).toBeGreaterThan(version)
  const fjord = texts.get('fjord') ?? ''
  const plain = texts.get('highlands') ?? ''
  for (const landscape of landscapeIds) {
    if (landscape === 'fjord') continue
    expect(texts.get(landscape)).toBe(plain)
    expect(keys.get(landscape)).toBe(keys.get('highlands'))
  }
  expect(keys.get('fjord')).not.toBe(keys.get('highlands'))
  expect(plain).not.toContain('cragWide')
  expect(plain).not.toContain('cragSpeck')
  const back = fjord
    .replace(cragStreaks.start, '')
    .replace(cragStreaks.line, cragDashes.line)
    .replace(cragStreaks.snow, cragDashes.snow)
  expect(back).toBe(plain)
  expect(cragStreaks.line).toContain(`fieldSharp / ${farCrag.drawn.toFixed(2)}, 1.0, `)
  expect(cragStreaks.line).toContain('abs(cragRun - 0.5) * 3.2 / cragWide')
  expect(cragStreaks.snow).toContain('cragStreak + cragSpeck * 0.6) / cragWide')
  expect(farCrag.drawn).toBeGreaterThan(1)
  expect(farCrag.widest).toBeGreaterThan(farCrag.drawn)
})
