import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { originLayout, originSteps } from './origin'
import { bedDepth, ShoreDepth, shoreAhead, shoreMap, touchesShore, waterEdge } from './shore-depth'
import { uploads } from './upload-desk'
import {
  bankTone,
  bedTone,
  probeBlur,
  skylineShare,
  Water,
  waterBody,
  waterClarity,
  waterCover,
  waterFresnel,
  waterGlitter,
  waterHash,
  waterMirror,
  waterOptics,
  waterRain,
  waterThrough,
  waterWind,
} from './water'
import { defaults, fordDepth } from './world'

test('the water plane is finely divided so its depth never loses to the lake bed', () => {
  const water = new Water(new THREE.Scene())
  const { widthSegments, heightSegments, width } = water.mesh.geometry.parameters
  expect(width / widthSegments).toBeLessThanOrEqual(120)
  expect(width / heightSegments).toBeLessThanOrEqual(120)
  water.dispose()
})

test('the water reflects a sky gradient from horizon to zenith', () => {
  const water = new Water(new THREE.Scene())
  const profile = atmosphereProfile({ ...defaults, daylight: 'sunset' })
  water.setAppearance(defaults, profile)
  const uniforms = water.mesh.material.uniforms
  expect(uniforms.horizonColor?.value.getHex()).toBe(new THREE.Color(profile.horizon).getHex())
  expect(uniforms.zenithColor?.value.getHex()).toBe(new THREE.Color(profile.sky).getHex())
  water.dispose()
})

test('ripples come from noise octaves rather than straight bands and mark the surface as a mirror', () => {
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(shader).not.toContain('p.y * 0.22')
  expect(shader.match(/float keep\d = /g)?.length).toBe(waterWind.octaves.length)
  expect(waterWind.octaves.length).toBe(5)
  expect(shader).toContain('float gust = ')
  expect(shader).toContain('mix(1.0 + mirror, cover, shoreFilm)')
  water.dispose()
})

test('ripples cover several scales, run in different directions and loop without a jump', () => {
  const scales = waterWind.octaves.map((octave) => octave.scale)
  for (let index = 1; index < scales.length; index++) {
    const step = (scales[index] ?? 0) / (scales[index - 1] ?? 1)
    expect(step).toBeGreaterThan(2)
    expect(Math.abs(step - Math.round(step))).toBeGreaterThan(0.05)
  }
  expect(new Set(waterWind.octaves.map((octave) => octave.turn)).size).toBe(scales.length)
  for (const { drift } of waterWind.octaves)
    for (const speed of drift) expect((speed * 2048) % 512).toBeCloseTo(0, 9)
})

test('ripples too small to draw turn into roughness, so far water smooths out instead of sparkling', () => {
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  for (let index = 0; index < waterWind.octaves.length; index++) {
    expect(shader).toContain(`(1.0 - keep${index} * keep${index})`)
    expect(shader).toContain(`if (keep${index} > 0.0) {`)
  }
  expect(waterWind.fade[1]).toBeLessThan(1)
  const far = Math.sqrt(
    waterWind.octaves.reduce((sum, { slope }) => sum + (slope * waterBody.tilt) ** 2, 0) *
      waterWind.noise +
      waterWind.breeze,
  )
  expect(far).toBeGreaterThan(0.05)
  expect(far).toBeLessThan(0.14)
  water.dispose()
})

test('reflection follows a Fresnel curve, strong at a low angle and nearly gone looking down', () => {
  expect(waterFresnel(1, 0)).toBeCloseTo(0.02, 9)
  expect(waterFresnel(0, 0)).toBeCloseTo(1, 9)
  expect(waterFresnel(0.6, 0)).toBeCloseTo(0.02 + 0.98 * 0.4 ** 5, 9)
  for (const rough of [0, 0.04, 0.1]) {
    let last = Number.POSITIVE_INFINITY
    for (let facing = 0; facing <= 1; facing += 0.05) {
      const share = waterFresnel(facing, rough)
      expect(share).toBeLessThan(last)
      last = share
    }
    expect(last).toBeLessThan(0.03)
  }
  expect(waterFresnel(0.03, 0.09)).toBeGreaterThan(0.45)
  expect(waterFresnel(0, 0.09)).toBeLessThan(0.8)
  expect(waterFresnel(0.02, 0.1)).toBeLessThan(waterFresnel(0.02, 0.03))
  const water = new Water(new THREE.Scene())
  const { head, power, soften, spread } = waterOptics
  expect(water.mesh.material.fragmentShader).toContain(
    `${head.toFixed(2)} + ${(1 - head).toFixed(2)} * pow(1.0 - facing, ${power.toFixed(1)} * exp(-${soften.toFixed(2)} * rough)) / (1.0 + ${spread.toFixed(1)} * rough * sqrt(rough))`,
  )
  water.dispose()
})

test('rough water far away mirrors sky above the horizon and calm water mirrors the horizon itself', () => {
  expect(skylineShare(0, 0)).toBe(0)
  expect(skylineShare(0, 0.09)).toBeGreaterThan(0.35)
  expect(skylineShare(0, 0.09)).toBeLessThan(0.75)
  expect(skylineShare(0.5, 0)).toBe(1)
  expect(skylineShare(0.1, 0.05)).toBeGreaterThan(skylineShare(0, 0.05))
  const water = new Water(new THREE.Scene())
  expect(water.mesh.material.fragmentShader).toContain(
    `bounce.y + rough * ${waterOptics.lift.toFixed(2)}`,
  )
  water.dispose()
})

test('the way through the water grows with depth and with a lower view', () => {
  expect(waterThrough(2, 1)).toBeCloseTo(4, 9)
  expect(waterThrough(2, 0.1)).toBeGreaterThan(waterThrough(2, 1))
  expect(waterThrough(2, 0)).toBeLessThan(4 * 1.5)
  expect(waterThrough(0, 0.4)).toBe(0)
})

test('every landscape has its own water, peat brown in the highlands and milky green in the alps', () => {
  expect(Object.keys(waterClarity).sort()).toEqual([...landscapeIds].sort())
  const looks = landscapeIds.map((id) => JSON.stringify(waterClarity[id]))
  expect(new Set(looks).size).toBe(landscapeIds.length)
  const { highlands, alpine, fjord } = waterClarity
  expect(highlands.absorb[2]).toBeGreaterThan(highlands.absorb[0])
  expect(highlands.tint[0]).toBeGreaterThan(highlands.tint[2])
  for (const clear of [alpine, fjord]) expect(clear.absorb[0]).toBeGreaterThan(clear.absorb[2] * 2)
  const water = new Water(new THREE.Scene())
  for (const landscape of landscapeIds) {
    water.setAppearance(
      { landscape, season: 'summer' },
      atmosphereProfile({ ...defaults, landscape }),
    )
    const { waterAbsorb, waterTint } = water.mesh.material.uniforms
    expect(waterAbsorb?.value.toArray()).toEqual([...waterClarity[landscape].absorb])
    expect(waterTint?.value.toArray()).toEqual([...waterClarity[landscape].tint])
  }
  water.dispose()
})

test('the wet shore film shares the water program and its uniforms and never touches ice', () => {
  const water = new Water(new THREE.Scene(), () => -0.1)
  const surface = water.mesh.material
  const film = water.film.material
  expect(film.fragmentShader).toBe(surface.fragmentShader)
  expect(film.vertexShader).toBe(surface.vertexShader)
  expect(Object.keys(film.defines ?? {})).toEqual(Object.keys(surface.defines ?? {}))
  expect(surface.blending).not.toBe(THREE.NormalBlending)
  expect(film.blending).not.toBe(THREE.NormalBlending)
  expect(film.blendDstAlpha).toBe(THREE.OneFactor)
  expect(film.blendSrcAlpha).toBe(THREE.ZeroFactor)
  expect(film.depthWrite).toBe(false)
  for (const [name, uniform] of Object.entries(surface.uniforms))
    if (name === 'shoreFilm') expect(uniform.value).toBe(0)
    else expect(film.uniforms[name]).toBe(uniform)
  expect(film.uniforms.shoreFilm?.value).toBe(1)
  expect(water.film.position.z).toBeCloseTo(waterEdge.lift, 9)
  expect(waterEdge.top[1]).toBeLessThan(waterEdge.lift)
  const show = (season: 'summer' | 'winter') => {
    water.setAppearance({ landscape: 'alpine', season }, atmosphereProfile({ ...defaults, season }))
    water.update(0, 0, 0)
    return water.film.visible
  }
  expect(show('summer')).toBe(true)
  expect(show('winter')).toBe(false)
  water.dispose()
})

test('rain rings fall on open water only, close by, and the far water turns grey', () => {
  const water = new Water(new THREE.Scene())
  const rain = (weather: 'clear' | 'overcast' | 'rain' | 'storm', season: 'summer' | 'winter') => {
    water.setAppearance(
      { landscape: 'alpine', season },
      atmosphereProfile({ ...defaults, landscape: 'alpine', weather, season }),
    )
    return water.mesh.material.uniforms.waterRain?.value
  }
  expect(rain('clear', 'summer')).toBe(0)
  expect(rain('overcast', 'summer')).toBe(0)
  expect(rain('rain', 'summer')).toBe(1)
  expect(rain('storm', 'summer')).toBe(1)
  expect(rain('rain', 'winter')).toBe(0)
  expect(waterRain.reach[1]).toBeLessThan(0.5)
  expect(water.mesh.material.fragmentShader).toContain('if (falling > 0.0) {')
  water.dispose()
})

test('the sun path is broken into dashes and can never burn out', () => {
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(shader).toContain('glint *= 0.12 + 2.6 * dashes * dashes')
  expect(shader).toContain(`lit / (1.0 + lit / ${waterGlitter.most.toFixed(1)})`)
  expect(waterGlitter.most).toBeLessThanOrEqual(6)
  water.dispose()
})

test('a spot with no sound position still gets a plain colour, and a broken probe sample is dropped', () => {
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(shader).toContain('if (!(dot(p, p) < 1e12 && footprint < 1e6))')
  for (const channel of ['r', 'g', 'b'])
    expect(shader).toContain(
      `seen.${channel} < most.${channel} ? seen.${channel} : most.${channel}`,
    )
  water.dispose()
})

test('the lake bed reads as deeper the closer the shelf gets to its floor', () => {
  expect(bedDepth(0)).toBeCloseTo(0, 9)
  expect(bedDepth(0.5)).toBe(0)
  expect(bedDepth(40)).toBe(0)
  expect(bedDepth(fordDepth)).toBe(shoreMap.deepest)
  expect(bedDepth(fordDepth - 1)).toBe(shoreMap.deepest)
  let last = 0
  for (let height = -0.02; height > fordDepth; height -= 0.02) {
    const depth = bedDepth(height)
    expect(depth).toBeGreaterThan(last)
    expect(depth).toBeLessThanOrEqual(shoreMap.deepest)
    last = depth
  }
  expect(bedDepth(fordDepth / 2)).toBeGreaterThan(1)
})

test('the shore depth map follows the car and matches the bed wherever it has scrolled', () => {
  let calls = 0
  const height = (x: number, s: number) => {
    calls++
    return Math.sin(x * 0.01) * 0.25 + Math.cos(s * 0.013) * 0.2
  }
  const shore = new ShoreDepth(height)
  const step = 0.005
  const check = (x: number, s: number) => {
    const column = Math.floor(x / shoreMap.cell) + 0.5
    const row = Math.floor(s / shoreMap.cell) + 0.5
    const ground = height(column * shoreMap.cell, row * shoreMap.cell)
    expect(Math.abs(shore.depthAt(x, s) - bedDepth(ground))).toBeLessThanOrEqual(step)
    expect(shore.levelAt(x, s)).toBeCloseTo(ground, 3)
  }
  shore.update(10, 20)
  expect(calls).toBe(shoreMap.size ** 2)
  check(10, 20)
  check(-200, 300)
  calls = 0
  shore.update(10.4, 20.2)
  expect(calls).toBe(0)
  shore.update(10 + shoreMap.cell * 2, 20 - shoreMap.cell)
  expect(calls).toBeLessThanOrEqual(shoreMap.size * 3)
  const reach = (shoreMap.size / 2 - 2) * shoreMap.cell
  for (const [dx, ds] of [
    [reach, 0],
    [-reach, 0],
    [0, reach],
    [0, -reach],
    [reach, -reach],
    [3, 7],
  ] as const)
    check(10 + shoreMap.cell * 2 + dx, 20 - shoreMap.cell + ds)
  for (let stride = 0; stride < 40; stride++) shore.update(16 + stride * 7.3, 17 - stride * 5.1)
  for (const [dx, ds] of [
    [reach, reach],
    [-reach, -reach],
    [-40, 90],
  ] as const)
    check(16 + 39 * 7.3 + dx, 17 - 39 * 5.1 + ds)
  shore.reset()
  calls = 0
  shore.update(5000, 5000)
  expect(calls).toBe(shoreMap.size ** 2)
  check(5000, 5000)
  shore.dispose()
})

test('shallow water shows its bed, loses red first and fades out at the waterline', () => {
  const water = new Water(new THREE.Scene(), () => -0.1)
  const shader = water.mesh.material.fragmentShader
  expect(shader).toContain('vec2 waterDepthAt(vec2 p)')
  expect(shader).toContain('body = mix(body, bed, clear)')
  expect(shader).toContain('fresnel *= mix(1.0, mix(0.3, 1.0, film), liquid)')
  const [red, green, blue] = waterClarity.fjord.absorb
  expect(red).toBeGreaterThan(green * 2)
  expect(green).toBeGreaterThan(blue)
  expect(water.mesh.material.uniforms.shoreReady?.value).toBe(0)
  expect(water.mesh.material.uniforms.shoreDepthMap?.value).toBe(water.shore?.texture)
  const uploads = water.shore?.texture.version ?? 0
  water.update(900, 2000, 0)
  expect(water.mesh.material.uniforms.shoreReady?.value).toBe(1)
  expect(water.mesh.material.uniforms.shoreCenter?.value.x).toBeCloseTo(900, -1)
  expect(water.mesh.material.uniforms.shoreCenter?.value.y).toBeCloseTo(2000, -1)
  expect(water.shore?.texture.version).toBeGreaterThan(uploads)
  originSteps.value = 2
  water.update(900, 2000, 0)
  expect(water.mesh.material.uniforms.shoreCenter?.value.y).toBeCloseTo(
    (water.shore?.center.y ?? 0) - 2 * originLayout.step,
    6,
  )
  originSteps.value = 0
  const day = atmosphereProfile({ ...defaults, landscape: 'jungle', daylight: 'day' })
  const night = atmosphereProfile({ ...defaults, landscape: 'jungle', daylight: 'night' })
  const lit = (profile: typeof day) => {
    water.setAppearance({ ...defaults, landscape: 'fjord' }, profile)
    const bed: THREE.Color = water.mesh.material.uniforms.bedColor?.value
    return bed.r + bed.g + bed.b
  }
  expect(lit(day)).toBeGreaterThan(lit(night) * 3)
  const sand = bedTone('desert', false)
  const loam = bedTone('jungle', false)
  expect(sand.r + sand.g + sand.b).toBeGreaterThan(loam.r + loam.g + loam.b)
  water.dispose()
  expect(new Water(new THREE.Scene()).shore).toBeNull()
})

test('lakes freeze in winter but a landscape without ice keeps its water open', () => {
  const water = new Water(new THREE.Scene())
  const profile = atmosphereProfile({ ...defaults, season: 'winter' })
  const frozen = (landscape: 'alpine' | 'highlands' | 'fjord', season: 'summer' | 'winter') => {
    water.setAppearance({ landscape, season }, profile)
    return water.mesh.material.uniforms.frozen?.value
  }
  expect(frozen('alpine', 'winter')).toBe(1)
  expect(frozen('alpine', 'summer')).toBe(0)
  expect(frozen('fjord', 'winter')).toBe(0)
  expect(frozen('highlands', 'winter')).toBe(0)
  water.dispose()
})

test('open winter water is a muted grey and summer and frozen water keep their colours', () => {
  const water = new Water(new THREE.Scene())
  const tone = (landscape: 'alpine' | 'fjord', season: 'summer' | 'winter') => {
    const profile = atmosphereProfile({ ...defaults, season })
    water.setAppearance({ landscape, season }, profile)
    const deep: THREE.Color = water.mesh.material.uniforms.deepColor?.value
    const bed: THREE.Color = water.mesh.material.uniforms.bedColor?.value
    return {
      deep: deep.getHSL({ h: 0, s: 0, l: 0 }),
      bed: bed.getHSL({ h: 0, s: 0, l: 0 }),
      profile,
    }
  }
  const summer = tone('fjord', 'summer')
  const winter = tone('fjord', 'winter')
  expect(winter.deep.s).toBeLessThan(summer.deep.s * 0.6)
  expect(winter.deep.l).toBeLessThan(summer.deep.l)
  expect(winter.bed.s).toBeLessThan(0.2)
  expect(summer.deep.s).toBeCloseTo(
    new THREE.Color(summer.profile.water).getHSL({ h: 0, s: 0, l: 0 }).s,
    6,
  )
  const frozen = tone('alpine', 'winter')
  expect(frozen.deep.l).toBeCloseTo(
    new THREE.Color(frozen.profile.frozenWater).getHSL({ h: 0, s: 0, l: 0 }).l,
    6,
  )
  water.dispose()
})

test('a landscape with peat water darkens its bed and deep water only where it asks, in every season', () => {
  const water = new Water(new THREE.Scene())
  const profile = atmosphereProfile({ ...defaults, season: 'summer' })
  const look = (landscape: 'jungle' | 'fjord', season: 'summer' | 'winter') => {
    water.setAppearance({ landscape, season }, profile)
    const deep: THREE.Color = water.mesh.material.uniforms.deepColor?.value
    const bed: THREE.Color = water.mesh.material.uniforms.bedColor?.value
    return { deep: deep.getHexString(), bed: bed.getHexString() }
  }
  const stock = look('jungle', 'summer')
  const fjord = look('fjord', 'summer')
  expect(stock.deep).toBe(new THREE.Color(profile.water).getHexString())
  const peat = { bed: '#2a2118', tint: '#8c8274' }
  landscapeProfiles.jungle.peat = peat
  const peaty = look('jungle', 'summer')
  expect(peaty.deep).toBe(
    new THREE.Color(profile.water).multiply(new THREE.Color(peat.tint)).getHexString(),
  )
  expect(bedTone('jungle', false).getHexString()).toBe(new THREE.Color(peat.bed).getHexString())
  expect(bedTone('jungle', true).getHexString()).toBe(new THREE.Color(peat.bed).getHexString())
  expect(look('fjord', 'summer')).toEqual(fjord)
  const winterProfile = atmosphereProfile({ ...defaults, season: 'winter' })
  landscapeProfiles.jungle.ice = false
  water.setAppearance({ landscape: 'jungle', season: 'winter' }, winterProfile)
  const winterDeep: THREE.Color = water.mesh.material.uniforms.deepColor?.value
  expect(winterDeep.getHexString()).toBe(
    new THREE.Color(winterProfile.water).multiply(new THREE.Color(peat.tint)).getHexString(),
  )
  delete landscapeProfiles.jungle.peat
  delete landscapeProfiles.jungle.ice
  expect(look('jungle', 'summer')).toEqual(stock)
  water.dispose()
})

test('every landscape mirrors its shore in the water, highland lochs included', () => {
  expect(landscapeIds.filter((landscape) => waterMirror(landscape) === 0)).toEqual([])
  const water = new Water(new THREE.Scene())
  const profile = atmosphereProfile({ ...defaults, season: 'summer' })
  water.setAppearance({ landscape: 'highlands', season: 'summer' }, profile)
  expect(water.mesh.material.uniforms.mirrorShare?.value).toBe(1)
  expect(water.mesh.material.fragmentShader).toContain('* mirrorShare *')
  water.dispose()
})

test('lakes mirror the far shore at any distance, glassy where calm and rippled where the wind gusts', () => {
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(shader).not.toContain('smoothstep(120.0,560.0')
  expect(shader).toContain(`horizon * ${waterBody.mirror.toFixed(2)}`)
  expect(waterBody.mirror).toBeGreaterThan(0.8)
  expect(waterBody.sharp).toBeLessThan(1)
  expect(waterBody.gustBlur).toBeGreaterThan(waterBody.sharp * 2)
  expect(waterBody.slick).toBeLessThan(0.2)
  water.dispose()
})

test('deep water is a dark teal and the shallows darken toward the shore rather than glow', () => {
  const [red, green, blue] = waterBody.tint
  expect(Math.max(red, green, blue)).toBeLessThan(0.85)
  expect(green).toBeGreaterThan(red)
  expect(green).toBeGreaterThan(blue)
  for (const share of waterBody.shallowTint) expect(share).toBeLessThanOrEqual(1)
  const shader = new Water(new THREE.Scene()).mesh.material.fragmentShader
  expect(shader).not.toContain('vec3(0.74,1.24,1.18)')
})

test('under a covered sky the sea turns darker, rougher and less mirrored, and haze stops short of the water', () => {
  const water = new Water(new THREE.Scene())
  const veil = (weather: 'clear' | 'overcast' | 'rain') => {
    water.setAppearance(
      { landscape: 'fjord', season: 'summer' },
      atmosphereProfile({ ...defaults, landscape: 'fjord', weather }),
    )
    return water.mesh.material.uniforms.waterVeil?.value
  }
  expect(veil('clear')).toBe(0)
  expect(veil('overcast')).toBeGreaterThan(0.8)
  expect(veil('rain')).toBe(1)
  for (const share of [waterCover.sky, waterCover.body, waterCover.mirror, waterCover.haze])
    expect(share).toBeLessThan(1)
  expect(waterCover.roughen).toBeGreaterThan(1)
  const shader = water.mesh.material.fragmentShader
  expect(shader).toContain('uniform float waterVeil;')
  expect(shader).toContain(
    `mix(1.0, mix(${waterCover.haze.toFixed(2)}, 1.0, fogFactor), waterVeil * liquid)`,
  )
  expect(shader).not.toContain('#include <fog_fragment>')
  water.dispose()
})

test('the water sees the car reflection only as a soft blur, so roadside trees never print hard blocks on distant water', () => {
  expect(probeBlur(256)).toBe(5)
  expect(probeBlur(512)).toBe(6)
  expect(probeBlur(0)).toBe(0)
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(shader).toContain('max(blur, waterReflectionBlur)')
  water.reflect(new THREE.CubeTexture(), 256)
  expect(water.mesh.material.uniforms.waterReflectionBlur?.value).toBe(5)
  water.reflect(null)
  expect(water.mesh.material.uniforms.waterReflectionBlur?.value).toBe(0)
})

test('foam follows the waterline itself on a steep bank as on a gentle one', () => {
  for (const slope of [0.05, 0.3, 1, 2]) {
    const waterline = 30.7
    const shore = new ShoreDepth((x) => (x - waterline) * slope)
    shore.update(0, 0)
    const { cell } = shoreMap
    const level = (x: number) => {
      const column = Math.floor(x / cell - 0.5)
      const share = x / cell - 0.5 - column
      const from = shore.levelAt((column + 0.5) * cell, 0)
      const to = shore.levelAt((column + 1.5) * cell, 0)
      return from + (to - from) * share
    }
    let crossing = waterline - 3
    while (level(crossing) < 0) crossing += 0.01
    expect(Math.abs(crossing - waterline)).toBeLessThan(slope > 1 ? 0.5 : 0.05)
    shore.dispose()
  }
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(shader).toContain('offshore = below / max(steep')
  expect(shader).toContain('float lap = offshore +')
  expect(shader).toContain('cover = max(max(soaked')
  expect(waterEdge.foam[1] - waterEdge.foam[0]).toBeLessThan(1.5)
  expect(waterEdge.brim[1]).toBeGreaterThan(0.053)
  water.dispose()
})

test('the wet strip takes the colour of the soil beside it instead of a grey stone', () => {
  const water = new Water(new THREE.Scene())
  const { bankColor, bedColor } = water.mesh.material.uniforms
  const grey = (color: THREE.Color) => Math.min(color.r, color.g, color.b) / Math.max(color.r, 1e-6)
  water.setAppearance(
    { landscape: 'jungle', season: 'summer' },
    atmosphereProfile({ ...defaults, landscape: 'jungle' }),
  )
  expect(grey(bankColor?.value)).toBeLessThan(0.45)
  expect(grey(bankColor?.value)).toBeLessThan(grey(bedColor?.value))
  expect(bankTone('jungle').getHexString()).toBe('5b4630')
  expect(bankTone('highlands').getHexString()).toBe('2a2118')
  expect(waterEdge.soil).toBeLessThan(1)
  expect(water.mesh.material.fragmentShader).toContain('bed = mix(bed, bankColor')
  water.dispose()
})

test('the wet strip is about a metre wide and stays off the water where the map runs offshore', () => {
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(waterEdge.dry[1]).toBeLessThanOrEqual(1)
  expect(waterEdge.strip[1]).toBeLessThanOrEqual(1.5)
  expect(shader).toContain('float away = -offshore')
  const [clear, gone] = waterEdge.afloat
  const depthAtLine = (land: number, sea: number) => bedDepth(sea) * (land / (land - sea))
  expect(depthAtLine(0.12, -0.03)).toBeLessThan(clear)
  expect(depthAtLine(1, -0.07)).toBeGreaterThan(gone)
  expect(shader).toContain(`smoothstep(${clear.toFixed(2)}, ${gone.toFixed(2)}, depth)`)
  water.dispose()
})

test('the water stands a little above sea level to cover the painted line, and below the shore sheet', () => {
  const water = new Water(new THREE.Scene())
  expect(water.mesh.position.y).toBe(waterEdge.rise)
  expect(waterEdge.rise).toBeGreaterThan(0.01)
  expect(waterEdge.rise).toBeLessThan(0.03)
  water.dispose()
})

test('the water never throws pixels away, so the card can skip what stands behind it', () => {
  const water = new Water(new THREE.Scene())
  expect(water.mesh.material.fragmentShader).not.toContain('discard')
  expect(water.film.material.fragmentShader).not.toContain('discard')
  water.dispose()
})

test('the shore sheet covers the whole waterline and little else, wherever the car goes', () => {
  expect(touchesShore(-3, -0.2)).toBe(false)
  expect(touchesShore(0.4, 0.6)).toBe(false)
  expect(touchesShore(-0.1, 0.1)).toBe(true)
  const { cell } = shoreMap
  const height = (x: number, s: number) => (x - 40 - 25 * Math.sin(s / 60)) * 0.3
  const water = new Water(new THREE.Scene(), height)
  const sheet = water.film.geometry
  for (const [x, s] of [
    [0, 0],
    [6, 14],
    [-20, 300],
    [-26, 290],
    [30, 5000],
  ] as const) {
    water.update(x, s, 0)
    const shore = water.shore as ShoreDepth
    const corners = sheet.getAttribute('position')
    const pieces = new Map<string, [number, number][][]>()
    let area = 0
    for (let at = 0; at < sheet.drawRange.count; at += 3) {
      const [a, b, c] = [0, 1, 2].map(
        (corner) => [corners.getX(at + corner), corners.getY(at + corner)] as [number, number],
      ) as [[number, number], [number, number], [number, number]]
      const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      expect(turn).toBeGreaterThanOrEqual(-1e-4)
      area += turn / 2
      const key = [0, 1]
        .map((axis) =>
          Math.floor(((a[axis] ?? 0) + (b[axis] ?? 0) + (c[axis] ?? 0)) / 3 / cell + 1e-6),
        )
        .join()
      pieces.set(key, [...(pieces.get(key) ?? []), [a, b, c]])
    }
    const half = waterEdge.span / 2 / cell
    const covered = (px: number, py: number) =>
      (pieces.get(`${Math.floor(px / cell)},${Math.floor(py / cell)}`) ?? []).some((piece) =>
        piece.every((from, side) => {
          const to = piece[(side + 1) % 3] ?? from
          return (to[0] - from[0]) * (py - from[1]) - (to[1] - from[1]) * (px - from[0]) >= -1e-3
        }),
      )
    let wet = 0
    for (let row = -half; row < half; row++)
      for (let column = -half; column < half; column++) {
        const [a = 0, b = 0, c = 0, d = 0] = [0, 1, 2, 3].map((corner) =>
          shore.levelAt(
            shore.center.x + (column + (corner % 2)) * cell,
            shore.center.y + (row + Math.floor(corner / 2)) * cell,
          ),
        )
        for (const u of [0.1, 0.5, 0.9])
          for (const v of [0.1, 0.5, 0.9]) {
            const level = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
            if (level < -0.06 || level > waterEdge.lift + waterEdge.rise) continue
            wet++
            if (!covered((column + u) * cell, (row + v) * cell))
              throw new Error(`${x} ${s} ${column} ${row} ${level}`)
          }
      }
    expect(wet).toBeGreaterThan(100)
    expect(area).toBeLessThan(waterEdge.span ** 2 / 25)
  }
  water.dispose()
})

test('the shore sheet turns its face up and is not redrawn while the map stands still', () => {
  const water = new Water(new THREE.Scene(), (x) => x * 0.1)
  water.update(1, 1, 0)
  const corners = water.film.geometry.getAttribute('position') as THREE.BufferAttribute
  const [a, b, c] = [0, 1, 2].map((at) => new THREE.Vector3().fromBufferAttribute(corners, at))
  const up = b?.sub(a as THREE.Vector3).cross(c?.sub(a as THREE.Vector3) as THREE.Vector3)
  expect(up?.z).toBeGreaterThan(0)
  const { version } = corners
  water.update(1.2, 1.3, 0)
  expect(corners.version).toBe(version)
  water.update(9, 1, 0)
  expect(corners.version).toBeGreaterThan(version)
  water.dispose()
})

test('the shore sheet keeps to the depth map while the car moves', () => {
  const water = new Water(new THREE.Scene(), () => -0.1)
  for (const [x, s] of [
    [0, 0],
    [7.4, 912.7],
    [-31.9, 40321.2],
  ] as const) {
    water.update(x, s, 0)
    const { center } = water.shore as ShoreDepth
    expect(water.mesh.position.x + water.film.position.x).toBeCloseTo(center.x, 6)
    expect(-water.mesh.position.z + water.film.position.y).toBeCloseTo(center.y, 6)
  }
  water.dispose()
})

test('the shore sheet skips the ripples and the sun path, and calm pixels skip the extra lookups', () => {
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(shader.indexOf('} else if (shoreFilm > 0.5) {')).toBeLessThan(
    shader.indexOf('float keep0'),
  )
  expect(shader).toContain('if (glitter > 0.0 && liquid > 0.0 && shoreFilm < 0.5)')
  expect(shader).toContain('shoreFilm < 0.5 && horizon > 0.0')
  expect(shader).toContain('if (share < 1.0) grains')
  expect(shader).toContain('if (share > 0.0) grains')
  const bedOnly = shader.indexOf(`if (depth < ${shoreMap.deepest.toFixed(1)})`)
  expect(bedOnly).toBeGreaterThan(0)
  expect(bedOnly).toBeLessThan(shader.indexOf('vec3 clear ='))
  const [start, end] = waterGlitter.blend
  expect(start + end).toBeCloseTo(1, 9)
  expect(end - start).toBeGreaterThanOrEqual(0.25)
  const brightest = waterGlitter.least * (0.12 + 2.6)
  expect(brightest).toBeLessThan(0.005)
  water.dispose()
})

test('the bank test reaches as far out as foam can lie', () => {
  const [near, far] = waterEdge.reach
  const swing = waterEdge.lap + 0.7 + 0.35
  expect(far).toBeGreaterThanOrEqual(waterEdge.foam[1] + swing - 1e-9)
  expect(near).toBeLessThanOrEqual(waterEdge.foam[0] - swing + 1e-9)
  for (const slope of [0.05, 0.2, 0.6, 1.2])
    expect(bedDepth(-0.3 * (1 - Math.exp((-slope * waterEdge.foam[1]) / 2)))).toBeLessThan(
      waterEdge.shallow[1],
    )
  const shader = new Water(new THREE.Scene()).mesh.material.fragmentShader
  const [fades, ends] = waterEdge.shallow.map((depth) => depth.toFixed(2))
  expect(shader).toContain(`depth < ${ends}`)
  expect(shader).toMatch(new RegExp(`float rim = .*smoothstep\\(${fades}, ${ends}, depth\\)`))
})

test('the ripple noise has no pull to one side and no link between neighbours', () => {
  const size = 192
  const part = (value: number) => Math.fround(value - Math.floor(value))
  const { across, along, spin, lift } = waterHash
  const turn = (x: number, y: number) => {
    const [a, b] = across.map((scale) => part(Math.fround(x * scale))) as [number, number]
    const [c, d] = along.map((scale) => part(Math.fround(y * scale))) as [number, number]
    return [
      part(Math.fround((a + c) * (b * spin + d + lift))) * 2 - 1,
      part(Math.fround((b + d) * (c * spin + a + lift))) * 2 - 1,
    ] as const
  }
  const link = (dx: number, dy: number, from: 0 | 1, to: 0 | 1) => {
    let sum = 0
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) sum += turn(x, y)[from] * turn(x + dx, y + dy)[to]
    return (sum / size ** 2) * 3
  }
  for (const axis of [0, 1] as const) {
    let pull = 0
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) pull += turn(x, y)[axis]
    expect(Math.abs(pull / size ** 2)).toBeLessThan(0.015)
    expect(link(0, 0, axis, axis)).toBeCloseTo(1, 1)
  }
  expect(Math.abs(link(0, 0, 0, 1))).toBeLessThan(0.03)
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [2, 0],
    [0, 2],
  ] as const)
    for (const axis of [0, 1] as const)
      expect(Math.abs(link(dx, dy, axis, axis))).toBeLessThan(0.03)
})

test('a shore sheet without a waterline sends nothing', () => {
  let bank = 0
  const shore = new ShoreDepth((x) => (x - bank) * 0.1)
  const sheet = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(waterEdge.most * 3), 3)
  sheet.setAttribute('position', position)
  shore.update(0, 0)
  shore.outline(sheet)
  const { count } = sheet.drawRange
  const { version } = position
  expect(count).toBeGreaterThan(0)
  expect(position.updateRanges).toEqual([{ start: 0, count: count * 3 }])
  bank = -5000
  shore.reset()
  shore.update(3, 0)
  shore.outline(sheet)
  expect(sheet.drawRange.count).toBe(0)
  expect(position.version).toBe(version)
  expect(position.updateRanges.every((range) => range.count > 0)).toBe(true)
  shore.dispose()
})

test('the shore map sends only the rows that are new and never misses one', () => {
  const { size, cell } = shoreMap
  const shore = new ShoreDepth((x, s) => Math.sin(x * 0.07) * 2 + Math.cos(s * 0.05) * 2)
  const { texture } = shore
  const data = texture.image.data as Uint16Array<ArrayBuffer>
  const card = new Uint16Array(data.length)
  let held = -1
  const upload = () => {
    if (texture.version === held) return 0
    held = texture.version
    const { updateRanges } = texture
    const spans = updateRanges.length
      ? updateRanges.map(({ start, count }) => [start / 2, count / 2] as const)
      : [[0, data.length] as const]
    let sent = 0
    for (const [start, count] of spans) {
      card.set(data.subarray(start, start + count), start)
      sent += count * data.BYTES_PER_ELEMENT
    }
    texture.clearUpdateRanges()
    texture.onUpdate?.(texture)
    return sent
  }
  shore.update(1, 1)
  expect(upload()).toBe(data.byteLength)
  let s = 1
  let x = 1
  for (let frame = 0; frame < 400; frame++) {
    s += frame < 300 ? 3.3 : -7
    if (frame % 50 === 20) x += cell
    if (frame === 200) s += size * cell
    shore.update(x, s)
    if (frame % 7 === 3) continue
    const sent = upload()
    expect(card).toEqual(data)
    if (frame === 100) expect(sent).toBeLessThanOrEqual(size * 4 * 3)
  }
  shore.dispose()
})

test('a shore map that moves sideways takes its bytes out of the budget of that frame', () => {
  const { cell } = shoreMap
  uploads.clear()
  uploads.watch({ bufferData: () => {}, bufferSubData: () => {} } as never)
  const shore = new ShoreDepth((x) => x * 0.01)
  const other = new THREE.BufferAttribute(new Float32Array(100_000), 1)
  const sentBeside = (x: number, s: number) => {
    shore.update(x, s)
    other.clearUpdateRanges()
    uploads.flush(uploads.pace)
    return other.updateRanges.reduce((sum, { count }) => sum + count * 4, 0)
  }
  sentBeside(1, 1)
  uploads.bring(other)
  expect(sentBeside(1, 1 + cell)).toBeGreaterThan(200_000)
  uploads.bring(other)
  expect(sentBeside(1 + cell, 1 + cell)).toBeLessThan(150_000)
  shore.dispose()
  uploads.clear()
})

test('the shore map looks ahead so that a new line is read before it is needed', () => {
  let calls = 0
  const height = (x: number, s: number) => {
    calls++
    return Math.sin(x * 0.03) * 0.25 + Math.cos(s * 0.023) * 0.2
  }
  const seen = new ShoreDepth(height)
  const plain = new ShoreDepth(height)
  const drive = (shore: ShoreDepth, frame: number) =>
    shore.update(Math.sin(frame / 90) * 60, frame * 1.16)
  let late = 0
  let all = 0
  for (let frame = 0; frame < 900; frame++) {
    calls = 0
    drive(seen, frame)
    if (frame) late += calls
    calls = 0
    seen.foresee()
    expect(calls).toBeLessThanOrEqual(shoreAhead.cells)
    calls = 0
    drive(plain, frame)
    if (frame) all += calls
  }
  expect(late).toBeLessThan(all / 5)
  expect(seen.baked()).toEqual(plain.baked())
  seen.dispose()
  plain.dispose()
})

test('the shore map waits one frame when the origin steps, and shows the same afterwards', () => {
  const height = (x: number, s: number) => Math.sin(x * 0.03) * 0.25 + Math.cos(s * 0.023) * 0.2
  const steps = originSteps.value
  const water = new Water(new THREE.Scene(), height)
  const shore = water.shore as ShoreDepth
  try {
    water.update(0, 1000, 0)
    const center = shore.center.clone()
    originSteps.value += 1
    water.update(shoreMap.cell, 1000 + shoreMap.cell, 0)
    expect(shore.center).toEqual(center)
    water.update(shoreMap.cell, 1000 + shoreMap.cell, 0)
    const plain = new ShoreDepth(height)
    plain.update(shoreMap.cell, 1000 + shoreMap.cell)
    expect(shore.center).toEqual(plain.center)
    expect(shore.baked().data).toEqual(plain.baked().data)
    originSteps.value += 1
    water.update(500, 9000, 0)
    plain.update(500, 9000)
    expect(shore.center).toEqual(plain.center)
    plain.dispose()
  } finally {
    originSteps.value = steps
    water.dispose()
  }
})
