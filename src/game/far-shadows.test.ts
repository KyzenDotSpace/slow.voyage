import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile, sunOffset } from './atmosphere'
import type { Boulders } from './boulders'
import {
  type Caster,
  FarShadows,
  farShadowLook,
  groundCaster,
  groundShade,
  houseCasters,
  packCasters,
  plantCasters,
  shadeShader,
  shadowFade,
  shadowLength,
  shadowStrength,
  softEllipse,
  spacedCasters,
} from './far-shadows'
import type { Foliage } from './foliage'
import { landscapeIds } from './landscapes'
import { OpenScenery } from './open-scenery'
import { shaderProbe } from './shader-probe'
import { shadowKept } from './shadow-filter'
import { castsAfar } from './terrain'
import { terrainLightMap } from './terrain-light'
import { uploads } from './upload-desk'
import { type Daylight, defaults, random, type Weather, World } from './world'

const disc = () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)

function sunAt(height: number, x = 0, s = 0) {
  const sun = new THREE.DirectionalLight()
  sun.shadow.camera.right = 75
  sun.target.position.set(x, 0, -s)
  sun.position.set(x + sunOffset.x, height, -s + sunOffset.z)
  return sun
}

const profile = (daylight: Daylight, weather: Weather = 'clear', clock = 0) =>
  atmosphereProfile({ season: 'summer', weather, daylight }, clock)

const tree: Caster = {
  x: 40,
  s: 300,
  ground: 12,
  slopeX: 0.2,
  slopeS: -0.1,
  width: 6,
  height: 9,
}

function corners(shadows: FarShadows, index = 0) {
  const matrix = new THREE.Matrix4()
  shadows.mesh.getMatrixAt(index, matrix)
  shadows.group.updateMatrixWorld()
  matrix.premultiply(shadows.group.matrixWorld)
  const at = (across: number, along: number) =>
    new THREE.Vector3(across, 0, along).applyMatrix4(matrix)
  return { root: at(0, -1), tip: at(0, 1), left: at(-1, 0), right: at(1, 0), matrix }
}

const across = (from: THREE.Vector3, to: THREE.Vector3) => Math.hypot(to.x - from.x, to.z - from.z)

describe('a far shadow', () => {
  test.each([
    ['day', 110],
    ['a middling sun', 60],
    ['sunset', 24],
  ] as const)('has the length and direction of the sun at %s', (_, height) => {
    const shadows = new FarShadows(disc())
    shadows.light(profile('day'))
    shadows.show([packCasters([tree])])
    shadows.aim(sunAt(height))
    const flat = Math.hypot(sunOffset.x, sunOffset.z)
    const elevation = Math.atan2(height, flat)
    const { stretch, longest } = farShadowLook
    const wanted = Math.min(tree.height / Math.tan(elevation), tree.height * stretch, longest)
    const { root, tip, left, right } = corners(shadows)
    expect(shadowLength(tree.height, 1 / Math.tan(elevation))).toBeCloseTo(wanted, 6)
    expect(across(root, tip)).toBeCloseTo(wanted, 3)
    expect((tip.x - root.x) / wanted).toBeCloseTo(-sunOffset.x / flat, 3)
    expect((tip.z - root.z) / wanted).toBeCloseTo(-sunOffset.z / flat, 3)
    expect(across(left, right)).toBeCloseTo(tree.width, 3)
    expect(root.x).toBeCloseTo(tree.x, 3)
    expect(root.z).toBeCloseTo(-tree.s, 3)
  })

  test('lies on the slope of the ground and faces up', () => {
    const shadows = new FarShadows(disc())
    shadows.light(profile('day'))
    shadows.show([packCasters([tree])])
    shadows.aim(sunAt(110))
    const { root, tip, left, right, matrix } = corners(shadows)
    for (const spot of [root, tip, left, right])
      expect(spot.y - farShadowLook.lift).toBeCloseTo(
        tree.ground + tree.slopeX * (spot.x - tree.x) + tree.slopeS * (-spot.z - tree.s),
        3,
      )
    expect(matrix.determinant()).toBeGreaterThan(0)
  })

  test('stays put when the car drives far enough to move the anchor', () => {
    const shadows = new FarShadows(disc())
    const far = { ...tree, s: 40300 }
    shadows.light(profile('day'))
    shadows.show([packCasters([far])])
    shadows.aim(sunAt(110, 0, 40000))
    expect(corners(shadows).root.z).toBeCloseTo(-far.s, 2)
    expect(Math.abs(shadows.mesh.instanceMatrix.array[14] ?? 0)).toBeLessThan(2048)
    shadows.aim(sunAt(110, 0, 41500))
    expect(corners(shadows).root.z).toBeCloseTo(-far.s, 2)
  })
})

describe('sending', () => {
  test('a changed tile sends itself alone, and what is drawn stays as if all were laid anew', () => {
    const tiles = Array.from({ length: 30 }, (_, tile) =>
      packCasters(
        Array.from({ length: 5 + (tile % 7) }, (_, index) => ({
          ...tree,
          x: tile * 10 + index,
          s: tile * 20,
        })),
      ),
    )
    const shadows = new FarShadows(disc())
    shadows.light(profile('day'))
    const drawn = ({ mesh }: FarShadows) => {
      const rows: number[][] = []
      for (let index = 0; index < mesh.count; index++) {
        const row = Array.from(mesh.instanceMatrix.array.slice(index * 16, index * 16 + 16))
        if (row[15]) rows.push(row)
      }
      return rows
    }
    let most = 0
    for (let from = 0; from < 18; from++) {
      const shown = tiles.slice(from, from + 12)
      shadows.show(shown)
      shadows.mesh.instanceMatrix.clearUpdateRanges()
      shadows.aim(sunAt(110, 0, from * 2))
      const { updateRanges } = shadows.mesh.instanceMatrix
      if (from) most = Math.max(most, ...[updateRanges.reduce((sum, { count }) => sum + count, 0)])
      const fresh = new FarShadows(disc())
      fresh.light(profile('day'))
      fresh.show(shown)
      fresh.aim(sunAt(110))
      const sorted = (rows: number[][]) => rows.map((row) => row.join(' ')).sort()
      expect(sorted(drawn(shadows))).toEqual(sorted(drawn(fresh)))
    }
    expect(most).toBeLessThanOrEqual(22 * 16)
  })
})

describe('fading', () => {
  test('starts at 30 m and is whole just before 75 m across the sun, where the shadow map stops', () => {
    expect(shadowFade(0, 0, 75, 0.67)).toBe(0)
    expect(shadowFade(30, 0, 75, 0.67)).toBe(0)
    expect(shadowFade(51.75, 0, 75, 0.67)).toBeCloseTo(0.5, 6)
    expect(shadowFade(75, 0, 75, 0.67)).toBe(1)
    expect(shadowFade(-300, 0, 75, 0.67)).toBe(1)
  })

  test('takes over exactly what the shadow map lets go of, slowly enough to never show at speed', () => {
    for (let across = 0; across <= 75; across++)
      expect(shadowFade(across, 0, 75, 0.67) + shadowKept(0.5 + across / 150, 0.5)).toBeCloseTo(
        1,
        9,
      )
    const [from, to] = farShadowLook.handover
    expect((to - from) * 75).toBeGreaterThan(43)
  })

  test('follows the shadow map up and down a hillside, where the light meets the ground sooner', () => {
    const sun = sunAt(110)
    sun.shadow.camera.left = sun.shadow.camera.bottom = -75
    sun.shadow.camera.top = 75
    sun.shadow.camera.updateProjectionMatrix()
    sun.updateMatrixWorld(true)
    sun.target.updateMatrixWorld(true)
    sun.shadow.updateMatrices(sun)
    const centre = sun.target.position
    const flat = new THREE.Vector2(centre.x - sun.position.x, centre.z - sun.position.z)
    const rise = (sun.position.y - centre.y) / sun.position.distanceTo(centre)
    const away = flat.normalize()
    const spot = new THREE.Vector3()
    let blended = 0
    for (const across of [-40, 0, 55])
      for (const along of [-90, -30, 0, 45, 70, 100])
        for (const climb of [-45, -12, 0, 20, 40]) {
          spot
            .set(away.x * along - away.y * across, climb, away.y * along + away.x * across)
            .add(centre)
            .project(sun.shadow.camera)
          const kept = shadowKept(spot.x * 0.5 + 0.5, spot.y * 0.5 + 0.5)
          const far = shadowFade(across, along, 75, rise, climb)
          if (kept > 0 && kept < 1) blended++
          expect(far + kept).toBeCloseTo(1, 5)
        }
    expect(blended).toBeGreaterThan(8)
  })

  test('waits along the sun for as long as the slanted shadow map still covers the ground', () => {
    expect(shadowFade(0, 30 / 0.67, 75, 0.67)).toBeCloseTo(0, 6)
    expect(shadowFade(0, 75 / 0.67, 75, 0.67)).toBeCloseTo(1, 6)
    expect(shadowFade(0, 150, 75, 0.1)).toBe(1)
  })

  test('ends before the outermost woodland, so its thinner trees never swap shadows in view', () => {
    const [from, to] = farShadowLook.farthest
    expect(shadowFade(from, 0, 75, 0.67)).toBe(1)
    expect(shadowFade(to, 0, 75, 0.67)).toBe(0)
  })

  test('each quad is a soft ellipse with nothing at its rim', () => {
    expect(softEllipse(0)).toBe(1)
    expect(softEllipse(0.7)).toBeGreaterThan(0.2)
    expect(softEllipse(0.7)).toBeLessThan(0.8)
    expect(softEllipse(1)).toBe(0)
  })

  test('the shader follows the same numbers and shares one program with the canopy shade', () => {
    for (const edge of [farShadowLook.handover[0], ...farShadowLook.farthest])
      expect(shadeShader.fragmentBody).toContain(edge.toFixed(4))
    const shadows = new FarShadows(disc())
    const pool = groundShade(
      new THREE.MeshBasicMaterial({ alphaMap: new THREE.Texture(), transparent: true }),
    )
    const material = shadows.mesh.material
    expect(material.customProgramCacheKey()).toBe(pool.customProgramCacheKey())
    for (const trait of [
      'transparent',
      'fog',
      'side',
      'alphaTest',
      'vertexColors',
      'premultipliedAlpha',
      'toneMapped',
      'dithering',
      'map',
      'defines',
    ] as const)
      expect(material[trait]).toEqual(pool[trait])
    for (const patched of [material, pool]) {
      const shader = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: THREE.ShaderLib.basic.vertexShader,
        fragmentShader: THREE.ShaderLib.basic.fragmentShader,
      }
      patched.onBeforeCompile(shader as never, null as never)
      expect(shader.vertexShader).toContain(shadeShader.vertexBody)
      expect(shader.vertexShader).toContain(shadeShader.vertexHead)
      expect(shader.fragmentShader).toContain(shadeShader.fragmentHead)
      expect(shader.fragmentShader).toContain(shadeShader.fragmentBody)
      expect(shader.uniforms.shadeCentre?.value.w).toBe(0)
      expect(shader.uniforms.shadeLevel?.value).toBeInstanceOf(THREE.Vector2)
      expect(shader.uniforms.terrainLightMap).toBe(terrainLightMap)
    }
  })

  test('a shadow is folded away only when every part of it is faded out', () => {
    const probe = shaderProbe(
      'uniform vec4 shadeSun;\nuniform vec4 shadeCentre;\nuniform vec2 shadeLevel;\nattribute mat4 instanceMatrix;',
      shadeShader.vertexIdle,
      ['shadeUnseen'],
    )
    expect(shadeShader.vertexBody).toContain(shadeShader.vertexIdle)
    const between = random(77)
    const span = (from: number, to: number) => from + (to - from) * between()
    const half = 75
    const folded = { near: 0, far: 0 }
    let shown = 0
    let wasted = 0
    for (let index = 0; index < 1500; index++) {
      const turn = span(0, Math.PI * 2)
      const rise = span(0.1, 0.98)
      const steep = Math.max(farShadowLook.steepest, rise)
      const distance = index % 3 ? span(0, 90) : span(600, 1000)
      const bearing = span(0, Math.PI * 2)
      const place = [Math.cos(bearing) * distance, span(-20, 20), Math.sin(bearing) * distance]
      const side = span(0.5, 6)
      const reach = span(0.5, farShadowLook.longest / 2)
      const sun = [Math.cos(turn), Math.sin(turn)] as const
      const wide = [sun[1] * side, span(-1, 1), -sun[0] * side, 0]
      const long = [sun[0] * reach, span(-4, 4), sun[1] * reach, 0]
      const { values } = probe.run({
        shadeSun: [...sun, steep, 0],
        shadeCentre: [0, 0, half, 1],
        shadeLevel: [0, Math.sqrt(1 - rise * rise)],
        instanceMatrix: { columns: [wide, [0, 1, 0, 0], long, [...place, 1]] },
      })
      let most = 0
      for (let across = -1; across <= 1; across += 0.25)
        for (let along = -1; along <= 1; along += 0.25) {
          const [x, y, z] = [0, 1, 2].map(
            (part) => (place[part] ?? 0) + (wide[part] ?? 0) * across + (long[part] ?? 0) * along,
          ) as [number, number, number]
          most = Math.max(
            most,
            shadowFade(z * sun[0] - x * sun[1], x * sun[0] + z * sun[1], half, rise, y),
          )
        }
      if (values.shadeUnseen) {
        expect(most).toBe(0)
        folded[distance < 300 ? 'near' : 'far']++
      } else if (most > 0) shown++
      else wasted++
    }
    expect(folded.near).toBeGreaterThan(50)
    expect(folded.far).toBeGreaterThan(150)
    expect(shown).toBeGreaterThan(400)
    expect(wasted).toBeLessThan(40)
  })

  test('a far shadow on ground a hill already shades keeps only the baked sun it would block', () => {
    expect(shadeShader.fragmentHead).toContain('vec2 terrainLightAt(vec3 viewPosition)')
    expect(shadeShader.vertexBody).toContain('vShadeView = mvPosition.xyz;')
    const body = shadeShader.fragmentBody
    expect(body).toContain('shade *= terrainLightAt(vShadeView).y;')
    expect(body.indexOf('terrainLightAt')).toBeLessThan(body.indexOf('gl_FragColor'))
  })

  test('it multiplies the ground and leaves depth alone, so shadows look the same in any order', () => {
    const { material } = new FarShadows(disc()).mesh
    expect(material.color.getHex()).toBe(0)
    expect(material.blendEquation).toBe(THREE.AddEquation)
    expect(shadeShader.fragmentBody).toContain('gl_FragColor = vec4(diffuse * shade, shade);')
    expect(material.blending).toBe(THREE.CustomBlending)
    expect(material.blendSrc).toBe(THREE.DstColorFactor)
    expect(material.blendDst).toBe(THREE.OneMinusSrcAlphaFactor)
    expect(material.depthWrite).toBe(false)
    expect(material.polygonOffset).toBe(true)
  })
})

describe('the light', () => {
  test('no sun means nothing is drawn: rain, storm, fog and night', () => {
    const shadows = new FarShadows(disc())
    shadows.show([packCasters([tree])])
    const drawn = (daylight: Daylight, weather: Weather) => {
      const air = profile(daylight, weather)
      shadows.light(air)
      shadows.aim(sunAt(air.sunHeight))
      return shadows.mesh.visible
    }
    expect(drawn('day', 'clear')).toBe(true)
    for (const weather of ['rain', 'storm', 'fog'] as const)
      expect(drawn('day', weather)).toBe(false)
    expect(drawn('night', 'clear')).toBe(false)
    expect(drawn('sunset', 'clear')).toBe(true)
  })

  test('nothing is written while the sun rests, and shadows are right when it returns', () => {
    const shadows = new FarShadows(disc())
    shadows.light(profile('day', 'rain'))
    shadows.show([packCasters([tree])])
    const before = shadows.mesh.instanceMatrix.version
    shadows.aim(sunAt(110))
    expect(shadows.mesh.instanceMatrix.version).toBe(before)
    shadows.light(profile('day'))
    shadows.aim(sunAt(110))
    expect(shadows.mesh.visible).toBe(true)
    expect(corners(shadows).root.x).toBeCloseTo(tree.x, 3)
  })

  test('a bright high sun casts deeper shadows than a low or veiled one', () => {
    const noon = shadowStrength(profile('day'), 0.67)
    expect(noon).toBeGreaterThan(0.45)
    expect(shadowStrength(profile('sunset'), 0.2)).toBeLessThan(noon)
    expect(shadowStrength(profile('day', 'overcast'), 0.67)).toBeLessThan(noon / 2)
  })

  test('a new phase turns the quads in place, and a still sun writes nothing', () => {
    const shadows = new FarShadows(disc())
    const { mesh } = shadows
    const { geometry, instanceMatrix, material } = mesh
    shadows.light(profile('day'))
    shadows.show([packCasters([tree])])
    shadows.aim(sunAt(110))
    const noon = corners(shadows)
    const written = instanceMatrix.version
    for (let frame = 1; frame < 20; frame++) {
      shadows.show([...(shadows as unknown as { tiles: Float64Array[] }).tiles])
      shadows.aim(sunAt(110, frame, frame * 2))
    }
    expect(instanceMatrix.version).toBe(written)
    shadows.light(profile('sunset'))
    shadows.aim(sunAt(24))
    const evening = corners(shadows)
    expect(instanceMatrix.version).toBe(written + 1)
    expect(across(evening.root, evening.tip)).toBeGreaterThan(across(noon.root, noon.tip) * 2)
    expect(mesh.geometry).toBe(geometry)
    expect(mesh.instanceMatrix).toBe(instanceMatrix)
    expect(mesh.material).toBe(material)
  })
})

describe('what casts', () => {
  test('crowded crowns share a shadow instead of stacking to black', () => {
    const near = { ...tree, x: tree.x + 2 }
    const apart = { ...tree, x: tree.x + 8 }
    expect(spacedCasters([tree, near, apart])).toEqual([tree, apart])
  })

  test('only tall plants and buildings count', () => {
    const plant = { kind: 'barn', x: 1, s: 2, yaw: 0, size: 6, radius: 2, ground: 4 }
    expect(plantCasters([{ ...plant, rise: 0.5 }])).toEqual([])
    expect(plantCasters([{ ...plant, rise: 4, slopeX: 0.1, slopeS: 0.2 }])).toEqual([
      { x: 1, s: 2, ground: 4, slopeX: 0.1, slopeS: 0.2, width: 6, height: 4 },
    ])
  })

  test('a roadside tree lays its shadow along the slope it stands on', () => {
    const rise = (x: number, s: number) => 3 + 0.2 * x - 0.1 * s
    const normal = new THREE.Vector3(-0.2, 1, -0.1).normalize()
    const cast = groundCaster(tree, rise(tree.x, tree.s), normal)
    expect(cast.slopeX).toBeCloseTo(0.2, 9)
    expect(cast.slopeS).toBeCloseTo(-0.1, 9)
    const shadows = new FarShadows(disc())
    shadows.light(profile('day'))
    const scenery = new OpenScenery(
      new World(defaults),
      {} as Foliage,
      null,
      'high',
      { leaf: 256, levels: 1, detail: 0.8, reach: 10 },
      null,
      shadows,
    )
    expect([-2, -1, 0, 6, 7].map(castsAfar)).toEqual([false, true, true, true, false])
    scenery.roadside = () => [packCasters([cast])]
    scenery.update(0, 0)
    shadows.aim(sunAt(110))
    expect(shadows.mesh.count).toBe(1)
  })

  test('a house on a plinth is measured from the ground', () => {
    const house = {
      x: 5,
      s: 6,
      base: 11,
      footing: 9,
      yaw: 0,
      width: 6,
      depth: 8,
      height: 5,
      wall: '#ffffff',
      roof: '#ffffff',
      tower: false,
    }
    const [cast] = houseCasters([house], () => ({ height: 10, slopeX: 0, slopeS: 0 }))
    expect(cast).toMatchObject({ ground: 10, width: 8, height: 6 })
  })
})

test('every landscape adds one draw at most, with a shadow under what stands there', () => {
  const card = new THREE.PlaneGeometry()
  const foliage = {
    distantTreeGeometries: [card],
    treeGeometries: [card, card, card, card, card, card],
    winterShrubGeometries: [card],
    treeMaterial: new THREE.MeshStandardMaterial(),
    shadowMaterial: new THREE.MeshDepthMaterial(),
  } as unknown as Foliage
  const flora = { loaded: true, stand: () => [] } as unknown as Boulders
  const cast: Record<string, number> = {}
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    const layout = { leaf: 256, levels: 2, detail: 0.8, reach: 300 }
    const draws = (shadows: FarShadows | null) => {
      const scene = new THREE.Scene()
      const scenery = new OpenScenery(world, foliage, null, 'high', layout, flora, shadows)
      scenery.field.fade = 0
      scene.add(scenery.group)
      if (shadows) scene.add(shadows.group)
      const { x } = world.road(2000)
      for (let pass = 0; pass < 2; pass++) {
        scenery.update(x, 2000)
        scenery.field.work(Number.POSITIVE_INFINITY)
      }
      scenery.update(x, 2000)
      shadows?.light(profile('day'))
      shadows?.aim(sunAt(110, x, 2000))
      let count = 0
      scene.traverseVisible((child) => {
        if (child instanceof THREE.Mesh) count++
      })
      return count
    }
    const shadows = new FarShadows(disc())
    const added = draws(shadows) - draws(null)
    expect(added).toBeGreaterThanOrEqual(0)
    expect(added).toBeLessThanOrEqual(1)
    expect(shadows.group.children).toHaveLength(1)
    cast[landscape] = shadows.mesh.count
  }
  expect(cast.forest).toBeGreaterThan(100)
  expect(cast.alpine).toBeGreaterThan(20)
})

const flat = Math.hypot(sunOffset.x, sunOffset.z)
const lean = -sunOffset.z / flat / 2

const bytesOf = (values: THREE.TypedArray, end: number) =>
  Buffer.from(values.buffer, values.byteOffset, end * values.BYTES_PER_ELEMENT)

function graphicsCard() {
  uploads.clear()
  const context = { bufferData: () => {}, bufferSubData: () => {} }
  uploads.watch(context as unknown as WebGL2RenderingContext)
  const cards = new Map<object, Float32Array>()
  return (attribute: THREE.BufferAttribute) => {
    const { array } = attribute
    const card = cards.get(array) ?? new Float32Array(array.length).fill(Number.NaN)
    cards.set(array, card)
    let sent = 0
    for (const { start, count } of attribute.updateRanges) {
      card.set(array.subarray(start, start + count), start)
      sent += count * 4
    }
    attribute.clearUpdateRanges()
    return { sent, card }
  }
}

test('a long drive never moves many shadows at once, and none is missing, double or stale', () => {
  const send = graphicsCard()
  const shadows = new FarShadows(disc())
  shadows.light(profile('day'))
  const draws = random(9)
  const places: number[] = []
  const tiles = new Map<string, Float64Array>()
  const tile = (row: number, part: string, size: number) => {
    const key = `${part}/${row}`
    const held = tiles.get(key)
    if (held) return held
    const casters = Array.from({ length: Math.round(size * (0.4 + draws() * 0.6)) }, (_, at) => {
      const s = row * 128 + at / 8
      return { ...tree, slopeX: 0, slopeS: 0, ground: places.push(s) - 1, s }
    })
    const made = packCasters(casters)
    tiles.set(key, made)
    return made
  }
  const around = (from: number, count: number, parts: number, name: string, size: number) =>
    Array.from({ length: count * parts }, (_, at) =>
      tile(from + Math.floor(at / parts), `${name} ${at % parts}`, size),
    )
  const shownAt = (road: number, field: number) => [
    ...around(road - 1, 7, 1, 'road', 500),
    ...around(field - 1, 3, 4, 'near', 700),
    ...around(field + 2, 3, 3, 'far', 800),
  ]
  const { mesh, group } = shadows
  let [most, highest, fullest, used, quietly, steps] = [0, 0, 0, 0, 0, 0]
  let shown: Float64Array[] = []
  let last = ''
  let origin = group.position.z
  for (let frame = 0; frame < 54_000; frame++) {
    const s = (frame * 200) / 3.6 / 60
    const [road, field] = [Math.floor(s / 128), Math.floor((s + 60) / 256)]
    const quiet = last === `${road}/${field}`
    if (!quiet) {
      last = `${road}/${field}`
      shown = shownAt(road, field)
      used = shown.reduce((sum, { length }) => sum + length / 7, 0)
      for (const [key, held] of tiles) if (!shown.includes(held)) tiles.delete(key)
    }
    shadows.show(shown)
    shadows.aim(sunAt(110, 0, s))
    uploads.flush(uploads.pace)
    for (const attribute of Object.values(uploads.courier.geometry.attributes))
      send(attribute as THREE.BufferAttribute)
    const { sent, card } = send(mesh.instanceMatrix)
    if (frame) most = Math.max(most, sent)
    if (quiet && sent) quietly++
    if (group.position.z !== origin) steps++
    highest = Math.max(highest, mesh.count)
    fullest = Math.max(fullest, used)
    if (!sent && group.position.z === origin) continue
    origin = group.position.z
    const { array } = mesh.instanceMatrix
    const end = mesh.count * 16
    expect(Buffer.compare(bytesOf(card, end), bytesOf(array, end))).toBe(0)
    const drawn = new Set<number>()
    let rows = 0
    let aside = 0
    for (let at = 0; at < end; at += 16) {
      if (!array[at + 15]) continue
      const id = Math.round((array[at + 13] as number) - farShadowLook.lift)
      rows++
      drawn.add(id)
      const z = (array[at + 14] as number) + origin + (places[id] as number)
      aside = Math.max(aside, Math.abs(z - shadowLength(tree.height, flat / 110) * lean))
    }
    let missing = 0
    for (const held of shown)
      for (let from = 2; from < held.length; from += 7)
        if (!drawn.has(held[from] as number)) missing++
    expect([rows, drawn.size, missing]).toEqual([used, used, 0])
    expect(aside).toBeLessThan(0.01)
  }
  expect(steps).toBeGreaterThan(40)
  expect(quietly).toBeGreaterThan(0)
  expect(fullest).toBeGreaterThan(12_000)
  expect(highest).toBeLessThan(fullest + 12_288)
  expect(most).toBeLessThan(500_000)
  uploads.clear()
  shadows.dispose()
})

test('the copy for the next origin is laid in slices, and a sun that turns meanwhile leaves nothing stale', () => {
  const send = graphicsCard()
  const shadows = new FarShadows(disc())
  shadows.light(profile('day'))
  const tiles = Array.from({ length: 24 }, (_, row) =>
    packCasters(Array.from({ length: 700 }, (_, at) => ({ ...tree, x: at, s: row * 60 }))),
  )
  const { mesh } = shadows
  const check = () => {
    uploads.flush(uploads.pace)
    for (const attribute of Object.values(uploads.courier.geometry.attributes))
      send(attribute as THREE.BufferAttribute)
    const { sent, card } = send(mesh.instanceMatrix)
    const end = mesh.count * 16
    expect(Buffer.compare(bytesOf(card, end), bytesOf(mesh.instanceMatrix.array, end))).toBe(0)
    return sent
  }
  const drive = (s: number, height: number, gone: number[]) => {
    shadows.show(tiles.filter((_, index) => !gone.includes(index)))
    shadows.aim(sunAt(height, 0, s))
    return check()
  }
  const away = [...tiles.keys()].reverse()
  let missing: number[] = []
  for (let s = 0; s < 3000; s += 20) drive(s, 110, missing)
  for (const [turn, border] of [3072, 4096, 5120, 6144].entries()) {
    missing = [18 - turn, 12 - turn]
    drive(border - 45, 110, missing)
    for (let s = border - 44; s < border - 37; s += 1) drive(s, 110, missing)
    const { instanceMatrix } = mesh
    if (turn % 2) drive(border - 37, 60, missing)
    else
      for (let s = border - 37; s < border; s++) drive(s, 110, [...missing, away[turn] as number])
    const sent = drive(border + 1, turn % 2 ? 60 : 110, [...missing, away[turn] as number])
    if (turn % 2 === 0) {
      expect(sent).toBeLessThan(mesh.count * 64)
      expect(mesh.instanceMatrix).not.toBe(instanceMatrix)
    }
    for (let s = border + 2; s < border + 900; s += 20) drive(s, 110, [])
  }
  uploads.clear()
  shadows.dispose()
})

test('a list too full of small gaps for one more tile is laid anew at once, even while the next copy waits', () => {
  const send = graphicsCard()
  const shadows = new FarShadows(disc())
  shadows.light(profile('day'))
  const make = (count: number, x: number) =>
    packCasters(Array.from({ length: count }, (_, at) => ({ ...tree, x, s: at / 8 })))
  const small = Array.from({ length: 70 }, (_, at) => make(700, at))
  const { mesh } = shadows
  const drive = (s: number, shown: Float64Array[]) => {
    shadows.show(shown)
    shadows.aim(sunAt(110, 0, s))
    uploads.flush(uploads.pace)
    for (const attribute of Object.values(uploads.courier.geometry.attributes))
      send(attribute as THREE.BufferAttribute)
    const { card } = send(mesh.instanceMatrix)
    const end = mesh.count * 16
    const { array } = mesh.instanceMatrix
    expect(Buffer.compare(bytesOf(card, end), bytesOf(array, end))).toBe(0)
    let drawn = 0
    for (let at = 15; at < end; at += 16) drawn += array[at] as number
    expect(drawn).toBe(shown.reduce((sum, { length }) => sum + length / 7, 0))
  }
  for (let s = 900; s < 983; s++) drive(s, small)
  const half = small.filter((_, at) => at % 2)
  drive(984.5, half)
  drive(985.5, [...half, make(1500, 90)])
  expect(mesh.count).toBe(35 * 700 + 1500)
  for (let s = 986; s < 1100; s++) drive(s, [...half, small[0] as Float64Array])
  uploads.clear()
  shadows.dispose()
})
