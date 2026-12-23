import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { originLayout, originSteps } from './origin'
import {
  bedDepth,
  bedTone,
  probeBlur,
  ShoreDepth,
  shoreMap,
  skylineShare,
  Water,
  waterBody,
  waterCover,
  waterMirror,
  waterOptics,
  waterSheen,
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
  expect(shader.match(/rippleOctave\([pq],/g)?.length).toBe(5)
  expect(shader).toContain('float gust = ')
  expect(shader).toContain('vec4(color, 1.0 + mirror)')
  water.dispose()
})

test('water far away mirrors sky above the horizon and keeps some of its own colour', () => {
  expect(skylineShare(0)).toBeGreaterThan(0.35)
  expect(skylineShare(0)).toBeLessThan(0.7)
  expect(skylineShare(0.5)).toBe(1)
  expect(skylineShare(0.1)).toBeGreaterThan(skylineShare(0))
  expect(waterSheen(0)).toBe(waterOptics.sheen)
  expect(waterOptics.sheen).toBeLessThan(0.8)
  expect(waterSheen(1)).toBeCloseTo(0.02, 9)
  expect(waterSheen(0.6)).toBeCloseTo(0.02 + 0.98 * 0.4 ** 5, 9)
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(shader).toContain(`bounce.y + ${waterOptics.waveLift.toFixed(2)}`)
  expect(shader).toContain(
    `min(mix(${waterOptics.sheen.toFixed(2)}, ${waterCover.sheen.toFixed(2)}, waterVeil * liquid), 0.02 + 0.98 * pow(1.0 - facing, 5.0))`,
  )
  water.dispose()
})

test('the lake bed reads as deeper the closer the shelf gets to its floor', () => {
  expect(bedDepth(0)).toBeCloseTo(0, 9)
  expect(bedDepth(0.5)).toBe(-0.5)
  expect(bedDepth(40)).toBe(-shoreMap.land)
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
  const step = (shoreMap.deepest + shoreMap.land) / 255
  const check = (x: number, s: number) => {
    const column = Math.floor(x / shoreMap.cell) + 0.5
    const row = Math.floor(s / shoreMap.cell) + 0.5
    const expected = bedDepth(height(column * shoreMap.cell, row * shoreMap.cell))
    expect(Math.abs(shore.depthAt(x, s) - expected)).toBeLessThanOrEqual(step)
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
  expect(shader).toContain('float waterDepthAt(vec2 p)')
  expect(shader).toContain('body = mix(body, bedColor, clear)')
  expect(shader).toContain('fresnel *= mix(1.0, film, liquid)')
  const [red, green, blue] = waterBody.absorption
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
  expect(water.mesh.material.fragmentShader).toContain('film * mirrorShare')
  water.dispose()
})

test('lakes mirror the far shore at any distance, glassy where calm and rippled where the wind gusts', () => {
  const water = new Water(new THREE.Scene())
  const shader = water.mesh.material.fragmentShader
  expect(shader).not.toContain('smoothstep(120.0,560.0')
  expect(shader).toContain(`horizon*${waterBody.mirror.toFixed(2)}`)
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
  for (const share of [
    waterCover.sheen / waterOptics.sheen,
    waterCover.sky,
    waterCover.body,
    waterCover.mirror,
    waterCover.haze,
  ])
    expect(share).toBeLessThan(1)
  expect(waterCover.roughen).toBeGreaterThan(1)
  const shader = water.mesh.material.fragmentShader
  expect(shader).toContain('uniform float waterVeil;')
  expect(shader).toContain(`mix(1.0, ${waterCover.haze.toFixed(2)}, waterVeil * liquid)`)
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
