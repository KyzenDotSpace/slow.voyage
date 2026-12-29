import { beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { contactShade } from './contact-shadow'
import { headBeam, lowBeam } from './lamps'
import { landscapeIds } from './landscapes'
import { matteLook } from './matte'
import { readBody } from './traffic'
import { trafficModels, trafficPaints } from './traffic-fleet'
import {
  type CarTone,
  carDress,
  dirtShare,
  dustTone,
  fadeCodes,
  fleetShade,
  fleetShadow,
  floodlight,
  headlit,
  headlitFlood,
  headlitPaint,
  heldLight,
  kindScale,
  packTone,
  packWheel,
  plateGlyphs,
  shadeDepth,
  surfaceKind,
  trafficMaterial,
} from './traffic-look'
import { loadModels, readModel } from './traffic-trials'
import { random } from './world'

beforeAll(loadModels)

const plain: CarTone = {
  paint: new THREE.Color(1, 0.5, 0),
  dirt: 0.5,
  seed: 201,
  metallic: true,
  driven: true,
  head: 1,
  tail: 0.25,
  brake: 0.5,
  left: 1,
  right: 0,
}

const kindsOf = (geometry: THREE.BufferGeometry | undefined) => {
  const surface = geometry?.getAttribute('_surface') as THREE.BufferAttribute
  return Array.from({ length: surface.count }, (_, index) =>
    Math.round((surface.getY(index) * 255) / kindScale),
  )
}

test('paint, lamps, dirt and fade survive the trip through four floats', () => {
  const tone = new Float32Array(packTone(new THREE.Vector4(), plain, 0.25).toArray())
  const [r = 0, g = 0, b = 0, a = 0] = tone
  expect((r % 1) / 0.99).toBeCloseTo(1, 3)
  expect((g % 1) / 0.99).toBeCloseTo(0.5, 3)
  expect((b % 1) / 0.99).toBeCloseTo(0, 3)
  expect(Math.floor(r) / 63).toBeCloseTo(0.5, 1)
  expect(Math.floor(g)).toBe(201)
  expect(Math.floor(b) % 4).toBe(3)
  expect(Math.floor(Math.floor(b) / 4) / fadeCodes - 1).toBeCloseTo(0.25, 5)
  expect(a % 8).toBe(0)
  expect(Math.floor(a / 8) % 8).toBe(7)
  expect((Math.floor(a / 64) % 64) / 63).toBeCloseTo(0.5, 1)
  expect((Math.floor(a / 4096) % 64) / 63).toBeCloseTo(0.25, 1)
  expect(Math.floor(a / 262144)).toBe(63)
  const wheel = packWheel(new THREE.Vector4(), packTone(new THREE.Vector4(), plain), 1)
  expect(Math.floor(wheel.x)).toBe(63)
  expect((wheel.x % 1) / 0.99).toBeCloseTo(1, 3)
})

test('two fading copies of a car share out the pixels without a hole or an overlap', () => {
  for (let step = 0; step <= 20; step++) {
    const blend = step / 20
    const decode = (fade: number) =>
      Math.floor(Math.floor(packTone(new THREE.Vector4(), plain, fade).z) / 4) / fadeCodes - 1
    const coming = decode(blend)
    const going = decode(blend - 1)
    expect(coming).toBeGreaterThanOrEqual(0)
    if (blend < 1) expect(Math.abs(coming - (1 + going))).toBeLessThan(0.0626)
  }
})

test('every body shows glass, both plates, lamps, tyres and rims at every level', async () => {
  for (const model of trafficModels) {
    const { geometries } = readBody(await readModel(model.id))
    for (const level of [0, 2, 4]) {
      const geometry = geometries[level]
      const kinds = kindsOf(geometry)
      for (const kind of [surfaceKind.glass, surfaceKind.plate, surfaceKind.tail])
        expect(kinds).toContain(kind)
      if (level < 4) expect(kinds).toContain(surfaceKind.head)
      const position = geometry?.getAttribute('position') as THREE.BufferAttribute
      const ends = new Set<number>()
      for (const [index, kind] of kinds.entries())
        if (kind === surfaceKind.plate) ends.add(Math.sign(position.getZ(index)))
      expect(ends.size).toBe(2)
    }
    for (const level of [1, 3]) {
      const kinds = kindsOf(geometries[level])
      expect(kinds).toContain(surfaceKind.tyre)
      expect(kinds).toContain(surfaceKind.rim)
    }
  }
})

test('no triangle mixes two kinds of surface', async () => {
  for (const model of trafficModels)
    for (const geometry of readBody(await readModel(model.id)).geometries) {
      const kinds = kindsOf(geometry)
      const order = geometry.getIndex() as THREE.BufferAttribute
      for (let at = 0; at < order.count; at += 3) {
        const first = kinds[order.getX(at)]
        expect(kinds[order.getX(at + 1)]).toBe(first)
        expect(kinds[order.getX(at + 2)]).toBe(first)
      }
    }
})

test('plate letters run left to right for whoever reads them', async () => {
  for (const model of trafficModels) {
    const [near] = readBody(await readModel(model.id)).geometries
    const kinds = kindsOf(near)
    const position = near?.getAttribute('position') as THREE.BufferAttribute
    const color = near?.getAttribute('color') as THREE.BufferAttribute
    for (const end of [-1, 1]) {
      const spots = kinds.flatMap((kind, index) =>
        kind === surfaceKind.plate && Math.sign(position.getZ(index)) === end
          ? [{ across: position.getX(index) * end, u: color.getX(index), v: color.getY(index) }]
          : [],
      )
      const sorted = [...spots].sort((a, b) => a.across - b.across)
      expect(sorted[0]?.u ?? 1).toBeLessThan(0.05)
      expect(sorted.at(-1)?.u ?? 0).toBeGreaterThan(0.95)
      expect(Math.max(...spots.map((spot) => spot.v))).toBeGreaterThan(0.9)
      expect(Math.min(...spots.map((spot) => spot.v))).toBeLessThan(0.1)
    }
  }
  expect(plateGlyphs).toHaveLength(16)
})

test('smoothed panel normals stay unit length and on the outside', async () => {
  for (const model of trafficModels) {
    const scene = await readModel(model.id)
    const [near] = readBody(scene).geometries
    const normal = near?.getAttribute('normal') as THREE.BufferAttribute
    const mesh = scene.getObjectByName('Near') as THREE.Mesh
    const source = mesh.geometry.getAttribute('normal')
    const now = new THREE.Vector3()
    const before = new THREE.Vector3()
    let turned = 0
    for (let index = 0; index < normal.count; index++) {
      now.fromBufferAttribute(normal, index)
      before.fromBufferAttribute(source, index).transformDirection(mesh.matrixWorld)
      expect(Math.abs(now.length() - 1)).toBeLessThan(0.02)
      if (now.dot(before) < 0) turned++
    }
    expect(turned).toBe(0)
  }
})

test('the road carries mostly white, grey, black, silver and dull blue cars', () => {
  const total = trafficPaints.reduce((sum, paint) => sum + paint.share, 0)
  expect(total).toBeCloseTo(1, 5)
  const calm = new Set(['white', 'grey', 'black', 'silver', 'blue'])
  const quiet = trafficPaints
    .filter((paint) => calm.has(paint.family))
    .reduce((sum, paint) => sum + paint.share, 0)
  expect(quiet).toBeGreaterThan(0.85)
  const hue = { h: 0, s: 0, l: 0 }
  let bright = 0
  for (const paint of trafficPaints)
    for (const shade of paint.shades) {
      new THREE.Color(shade).getHSL(hue, THREE.SRGBColorSpace)
      if (hue.s > 0.5 && hue.l > 0.2) bright += paint.share / paint.shades.length
      if (paint.family === 'blue') expect(hue.s).toBeLessThan(0.4)
    }
  expect(bright).toBeLessThan(0.08)
})

test('even black paint keeps enough tone to show its shape', () => {
  for (const { shades } of trafficPaints)
    for (const shade of shades) {
      const { r, g, b } = new THREE.Color(shade)
      expect(Math.min(r, g, b)).toBeGreaterThan(0.007)
    }
})

test('road dirt varies from car to car and stays the same for one car', () => {
  for (const landscape of landscapeIds) {
    expect(new THREE.Color(dustTone[landscape]).getHexString()).toHaveLength(6)
    expect(dirtShare[landscape]).toBeLessThanOrEqual(1)
    const dirt = Array.from({ length: 60 }, (_, key) => carDress(key, 'solid', landscape).dirt)
    expect(Math.min(...dirt)).toBeLessThan(0.12)
    expect(Math.max(...dirt)).toBeGreaterThan(0.5)
    expect(Math.max(...dirt)).toBeLessThanOrEqual(1)
    expect(carDress(7.25, 'solid', landscape)).toEqual(carDress(7.25, 'solid', landscape))
  }
  expect(carDress(3, 'metallic', 'alpine').metallic).toBe(true)
  expect(carDress(3, 'solid', 'alpine').metallic).toBe(false)
})

test('the contact shadow is darkest under the tyres and gone at the edge of its patch', () => {
  const tyre = fleetShadow(0.68, 0.585)
  expect(tyre).toBeGreaterThan(0.97)
  expect(fleetShadow(0, 0)).toBeGreaterThan(0.9)
  expect(tyre).toBeGreaterThanOrEqual(fleetShadow(0.6, 0.1))
  for (let at = -1; at <= 1; at += 0.05) {
    expect(fleetShadow(1, at)).toBeLessThan(0.01)
    expect(fleetShadow(at, 1)).toBeLessThan(0.01)
  }
})

test('one shader program covers every surface and none of them mirrors the sky', () => {
  const { material, uniforms } = trafficMaterial()
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  }
  material.onBeforeCompile(
    shader as THREE.WebGLProgramParametersWithUniforms,
    undefined as unknown as THREE.WebGLRenderer,
  )
  expect(material.customProgramCacheKey()).toBe('traffic-body')
  expect(Object.keys(material.defines ?? {})).toEqual(['STANDARD'])
  for (const name of Object.keys(uniforms)) expect(shader.uniforms[name]).toBeDefined()
  expect(shader.uniforms.skylineGain?.value).toBe(0)
  expect(shader.fragmentShader).toContain(`roughnessFactor = max(${matteLook.roughness}`)
  expect(shader.fragmentShader).not.toContain('//')
  const lit = shader.fragmentShader.indexOf('<lights_fragment_begin>')
  for (const guard of [
    'diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.0));',
    'trafficMetal = clamp(trafficMetal * (1.0 - trafficSoil), 0.0, 1.0);',
  ]) {
    expect(shader.fragmentShader).toContain(guard)
    expect(shader.fragmentShader.indexOf(guard)).toBeLessThan(lit)
  }
  material.dispose()
})

const shades = {
  white: 0.69,
  grey: 0.168,
  red: 0.195,
  black: 0.014,
} as const

const litRoad = 0.2

function beamOn(height: number, distance: number) {
  const { intensity, height: lamp, reach } = headBeam
  const upward = Math.atan((height - lamp) / distance)
  const apart = distance ** 2 + (height - lamp) ** 2
  const window = (1 - (apart / reach ** 2) ** 2) ** 2
  return ((2 * intensity * lowBeam(0.3 / distance, upward, 1)) / apart / Math.PI) * window
}

test('noon light on a car passes untouched and strong light is held below white', () => {
  const most = floodlight.knee * (1 + floodlight.room)
  let last = 0
  for (let light = 0.05; light < 60; light *= 1.2) {
    const held = heldLight(light)
    if (light <= floodlight.knee) expect(held).toBe(light)
    expect(held).toBeGreaterThan(last)
    expect(held).toBeLessThan(most)
    last = held
  }
  const { material, uniforms } = trafficMaterial()
  expect(uniforms.trafficDark.value).toBe(0)
  material.dispose()
})

test('pale cars close ahead stand out from the lit road at night without burning', () => {
  for (const distance of [6, 15])
    for (const height of [0.3, 0.5, 0.65]) {
      const beam = beamOn(height, distance)
      expect(headlitPaint(beam, 1, shades.white)).toBeGreaterThan(litRoad * 2.5)
      expect(headlitPaint(beam, 1, shades.white)).toBeLessThan(0.92)
      expect(headlitPaint(beam, 1, shades.grey)).toBeGreaterThan(litRoad * 1.25)
      expect(headlitPaint(beam, 1, shades.grey)).toBeLessThan(0.7)
    }
  expect(headlitPaint(beamOn(1, 6), 1, shades.white)).toBeGreaterThan(litRoad * 2)
  expect(headlitPaint(beamOn(1, 15), 1, shades.white)).toBeGreaterThan(litRoad * 1.5)
})

test('headlamp light falls off over the body with height, distance and angle', () => {
  for (const albedo of [shades.white, shades.grey, shades.red]) {
    const at = (height: number, distance: number, facing = 1) =>
      headlitPaint(beamOn(height, distance), facing, albedo)
    expect(at(1, 6)).toBeLessThan(at(0.65, 6) * 0.85)
    expect(at(1.4, 6)).toBeLessThan(at(1, 6) * 0.85)
    expect(at(0.5, 40)).toBeLessThan(at(0.5, 15) * 0.5)
    expect(at(0.5, 6, 0.7)).toBeLessThan(at(0.5, 6) * 0.75)
    expect(at(0.5, 6, 0.1)).toBeLessThan(at(0.5, 6) * 0.15)
  }
})

test('a black car stays darker than the road in full headlamps', () => {
  for (const distance of [6, 15, 40])
    for (let height = 0.2; height < 1.6; height += 0.05)
      expect(headlitPaint(beamOn(height, distance), 1, shades.black)).toBeLessThan(litRoad * 0.4)
  expect(headlit.shine.paint).toBeLessThan(litRoad)
  expect(headlit.shine.bright).toBeGreaterThan(litRoad * 4)
})

test('headlamp light on a car always rises with the beam and leaves faint light alone', () => {
  expect(headlitFlood(headlit.lift.from)).toBe(headlit.lift.from)
  let last = 0
  for (let beam = 0.005; beam < 1200; beam *= 1.1) {
    const shown = headlitPaint(beam, 1, 0.7)
    expect(shown).toBeGreaterThan(last)
    expect(shown).toBeLessThan(headlit.most)
    last = shown
  }
})

test('the dark under a car deepens at night and keeps its daylight strength', () => {
  expect(shadeDepth(0)).toBe(contactShade.opacity)
  expect(shadeDepth(1)).toBeCloseTo(fleetShade.dark)
  expect(shadeDepth(0.5)).toBeGreaterThan(shadeDepth(0))
})

function compiledLook() {
  const { material } = trafficMaterial()
  const shader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  }
  material.onBeforeCompile(
    shader as THREE.WebGLProgramParametersWithUniforms,
    undefined as unknown as THREE.WebGLRenderer,
  )
  material.dispose()
  return shader
}

function runs(source: string, inputs: string, output: string) {
  const plain = source
    .replace(/\b(float|vec2|vec3|vec4) (\w+) = /g, 'const $2 = ')
    .replace(/\bfloor\(tone\.rgb\)/g, '{ r: floor(tone.r), g: floor(tone.g), b: floor(tone.b) }')
    .replace(/\bfloor\(trafficCode \+ 0\.5\)/g, 'trafficCode.map((value) => floor(value + 0.5))')
    .replace(/\bvec[24]\(/g, 'list(')
    .replace(
      /trafficWhole\.([xyzw])/g,
      (_, axis: string) => `trafficWhole[${'xyzw'.indexOf(axis)}]`,
    )
  return new Function(
    inputs,
    `const floor = Math.floor; const mod = (a, b) => a - b * Math.floor(a / b); const list = (...values) => values; ${plain}; ${output}`,
  ) as (value: unknown) => unknown
}

test('paint, lamps, dirt and fade reach every pixel exactly, however the card blends equal corners', () => {
  const { vertexShader, fragmentShader } = compiledLook()
  for (const text of [vertexShader, fragmentShader]) expect(text).not.toMatch(/\bflat\b/)
  const packing = /vec4 trafficPacked\(vec4 tone\) \{([^}]*)\}/.exec(vertexShader)?.[1] ?? ''
  const from = fragmentShader.indexOf('vec4 trafficWhole')
  const reading = fragmentShader
    .slice(from, fragmentShader.indexOf('float trafficRough'))
    .replace(/if \(trafficFade[\s\S]*?\n\}/, '')
  const pack = runs(packing, 'tone', '') as (tone: unknown) => number[]
  const read = runs(
    reading,
    'trafficCode',
    'return { flags: trafficFlags, fade: trafficFade, trait: trafficTrait, head: trafficHead, tail: trafficTail, brake: trafficBrake, left: trafficLeft, right: trafficRight }',
  )
  const roll = random(77)
  const spread = (steps: number) => Math.round(roll() * steps) / steps
  const target = new THREE.Vector4()
  for (let round = 0; round < 4000; round++) {
    const look = {
      paint: new THREE.Color(roll(), roll(), roll()),
      dirt: spread(63),
      seed: Math.floor(roll() * 256),
      metallic: roll() > 0.5,
      driven: roll() > 0.5,
      head: spread(63),
      tail: spread(63),
      brake: spread(63),
      left: spread(7),
      right: spread(7),
    }
    const fade = Math.round(spread(32) * 32 - 16) / 16
    packTone(target, look, fade)
    const [x, y, z, w] = target.toArray().map(Math.fround) as [number, number, number, number]
    const sent = pack({ r: x, g: y, b: z, a: w })
    for (const value of sent) expect(value).toBeLessThan(2 ** 14)
    const blended = sent.map((value) => Math.fround(value * (1 + (roll() - 0.5) * 2e-5)))
    expect(read(blended)).toEqual({
      flags: (look.metallic ? 1 : 0) + (look.driven ? 2 : 0),
      fade,
      trait: [Math.round(look.dirt * 63), look.seed],
      head: look.head,
      tail: look.tail,
      brake: look.brake,
      left: look.left,
      right: look.right,
    })
  }
})
