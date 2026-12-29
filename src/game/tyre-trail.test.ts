import { expect, test } from 'bun:test'
import { groundCover } from './dirt'
import { type Landscape, landscapeProfiles } from './landscapes'
import { impression, printHold, SkidMarks, trackSurface, trailLayout } from './tyre-trail'

test('rubber needs slip, but soft ground compacts under load', () => {
  const wheel = {
    contact: true,
    slip: 0,
    load: 3700,
    locked: false,
    spinning: false,
    puddle: 0,
    shelter: 0,
  }
  expect(impression(wheel, 'asphalt', 22, false)).toBe(0)
  expect(impression(wheel, 'grass', 12, false)).toBe(0)
  expect(impression({ ...wheel, spinning: true }, 'grass', 12, false)).toBeGreaterThan(0)
  for (const surface of ['snow', 'dirt', 'mud', 'sand'] as const) {
    const mark = impression(wheel, surface, 12, false)
    expect(mark).toBeGreaterThan(0)
    expect(impression({ ...wheel, load: 1500 }, surface, 12, false)).toBeLessThan(mark)
    expect(impression({ ...wheel, contact: false }, surface, 12, false)).toBe(0)
  }
  wheel.locked = true
  expect(impression(wheel, 'asphalt', 22, true)).toBeLessThan(
    impression(wheel, 'asphalt', 22, false),
  )
  expect(impression({ ...wheel, puddle: 1 }, 'asphalt', 22, true)).toBe(0)
})

test('the print spans the fitted tire and follows the cross slope', () => {
  const marks = new SkidMarks()
  for (const z of [0, -1]) marks.trace(0, true, 0, 0, z, 0.27, 'mud', 0.25, 0.3, 0)
  const position = marks.mesh.geometry.getAttribute('position')
  expect(position.getX(1) - position.getX(0)).toBeCloseTo(0.27)
  expect(position.getY(1) - position.getY(0)).toBeCloseTo(0.081)
  marks.dispose()
})

test('skid marks join steady slides and break on gaps, lifts and jumps', () => {
  const marks = new SkidMarks()
  expect(marks.trace(0, true, 0, 0, 0)).toBe(false)
  expect(marks.trace(0, true, 0.1, 0, 0)).toBe(false)
  expect(marks.trace(0, true, 0.6, 0, 0)).toBe(true)
  expect(marks.trace(0, true, 1.2, 0, 0)).toBe(true)
  expect(marks.trace(0, false, 1.8, 0, 0)).toBe(false)
  expect(marks.trace(0, true, 2.4, 0, 0)).toBe(false)
  expect(marks.trace(0, true, 3, 0, 0)).toBe(true)
  expect(marks.trace(0, true, 30, 0, 0)).toBe(false)
  expect(marks.trace(1, true, 5, 0, 5)).toBe(false)
  expect(marks.trace(1, true, 5, 0, 5.5)).toBe(true)
  expect(marks.written).toBe(4)
  const position = marks.mesh.geometry.getAttribute('position')
  expect(Math.abs(position.getZ(0) - position.getZ(1))).toBeCloseTo(trailLayout.markWidth, 6)
  expect(position.getX(2)).toBeCloseTo(0.6, 6)
  marks.clear()
  expect(position.getX(2)).toBe(0)
  marks.dispose()
})

test('hard cornering and antilock stops leave faint rubber that fades away', () => {
  const wheel = {
    contact: true,
    slip: 0,
    load: 3700,
    locked: false,
    spinning: false,
    puddle: 0,
    shelter: 0,
  }
  expect(impression(wheel, 'asphalt', 22, false, 0.6)).toBe(0)
  const cornering = impression(wheel, 'asphalt', 22, false, 1.1)
  expect(cornering).toBeGreaterThan(0.08)
  expect(cornering).toBeLessThan(impression({ ...wheel, locked: true }, 'asphalt', 22, false))
  const antilock = impression(wheel, 'asphalt', 22, false, 0, true)
  expect(antilock).toBeGreaterThan(0.06)
  expect(antilock).toBeLessThan(0.14)
  const marks = new SkidMarks()
  marks.age(3)
  marks.trace(0, true, 0, 0, 0)
  marks.trace(0, true, 0, 0, -1)
  const born = marks.mesh.geometry.getAttribute('born')
  expect(born.getX(0)).toBe(3)
  expect(born.getX(3)).toBe(3)
  expect(born.getX(4)).toBeLessThan(-trailLayout.fadeTo + 1)
  marks.age(trailLayout.fadeTo)
  expect(marks.clock.value - born.getX(0)).toBeGreaterThanOrEqual(trailLayout.fadeTo)
  marks.dispose()
})

test('a sheltered floor takes no mark, even under a locked wheel', () => {
  const wheel = {
    contact: true,
    slip: 1,
    load: 3700,
    locked: true,
    spinning: false,
    puddle: 0,
    shelter: 0,
  }
  for (const surface of ['asphalt', 'snow', 'dirt', 'mud', 'sand'] as const) {
    expect(impression(wheel, surface, 22, false)).toBeGreaterThan(0)
    expect(impression({ ...wheel, shelter: 1 }, surface, 22, false)).toBe(0)
  }
})

test('snow on the road leaves the pressing to the road surface, snow off it takes the print', () => {
  const ground = { onRoad: true, snow: true, sand: false, damp: false, verge: false }
  expect(trackSurface(ground)).toBe('asphalt')
  expect(trackSurface({ ...ground, onRoad: false })).toBe('snow')
  expect(trackSurface({ ...ground, onRoad: false, snow: false, damp: true })).toBe('mud')
  expect(trackSurface({ ...ground, onRoad: false, snow: false, verge: true })).toBe('dirt')
  expect(trackSurface({ ...ground, onRoad: false, snow: false })).toBe('grass')
  expect(trackSurface({ ...ground, onRoad: false, snow: false, bare: true })).toBe('dirt')
})

test('ruts in dirt take the soil of the landscape and darken with the light', () => {
  const marks = new SkidMarks()
  marks.setGround('#6b4535', 0.3)
  for (const z of [0, -1]) marks.trace(0, true, 0, 0, z, 0.2, 'dirt', 0.2)
  const tint = marks.mesh.geometry.getAttribute('color')
  expect(tint.getX(0)).toBeCloseTo(marks.soil.r, 2)
  expect(tint.getX(0)).toBeGreaterThan(tint.getZ(0))
  expect(marks.mesh.material.color.r).toBeCloseTo(0.3)
  marks.setGround('#6b4535', 4)
  expect(marks.mesh.material.color.r).toBe(1)
  marks.dispose()
})

const alphas = (marks: SkidMarks) => {
  const tint = marks.mesh.geometry.getAttribute('color')
  return (quad: number) => [tint.getW(quad * 4), tint.getW(quad * 4 + 2)] as const
}

test('the oldest pieces thin out by their place in the row, so a fast track never ends hard', () => {
  const marks = new SkidMarks()
  const shader = {
    uniforms: {} as Record<string, { value: number }>,
    vertexShader: '#include <common>\n#include <project_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>',
  }
  marks.mesh.material.onBeforeCompile(shader as never, null as never)
  const source = /float (skidRow = .*;)\n(skidFade = .*;)/.exec(shader.vertexShader)
  const body = `${source?.[1]}${source?.[2]}return skidFade`
    .replace('skidRow =', 'const skidRow =')
    .replace('skidFade =', 'const skidFade =')
    .replace('gl_VertexID / 4', 'Math.floor(vertex / 4)')
    .replaceAll('smoothstep(', 'gl.smoothstep(')
    .replaceAll('mod(', 'gl.mod(')
  const gl = {
    mod: (value: number, by: number) => value - by * Math.floor(value / by),
    smoothstep: (from: number, to: number, value: number) => {
      const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
      return t * t * (3 - 2 * t)
    },
  }
  const run = new Function(
    'gl',
    'vertex',
    'skidHead',
    'skidClock',
    'born',
    'float',
    `const ${body.replace(/^const /, '')}`,
  )
  const whole = (value: number) => value
  for (const speed of [20, 40]) {
    marks.clear()
    for (let frame = 0; frame <= 860; frame++) {
      marks.age(1 / 60)
      for (let wheel = 0; wheel < 4; wheel++)
        marks.trace(wheel, true, wheel, 0, (-frame * speed) / 60, 0.2, 'dirt', 0.3)
    }
    const born = marks.mesh.geometry.getAttribute('born')
    const head = shader.uniforms.skidHead?.value ?? 0
    const fades = Array.from({ length: trailLayout.marks }, (_, back) => {
      const quad = (head - 1 - back + trailLayout.marks) % trailLayout.marks
      return run(gl, quad * 4, head, marks.clock.value, born.getX(quad * 4), whole) as number
    })
    expect(fades[0]).toBe(1)
    expect(fades[trailLayout.marks / 4]).toBe(1)
    expect(fades.at(-1)).toBe(0)
    for (let at = 4; at < fades.length; at++) {
      const drop = (fades[at - 4] ?? 0) - (fades[at] ?? 0)
      expect(drop).toBeGreaterThanOrEqual(0)
      expect(drop).toBeLessThan(0.006)
    }
  }
  marks.dispose()
})

test('a print in the ground begins and ends softly, joins over a short hop and passes from soil to mud', () => {
  const marks = new SkidMarks()
  const at = alphas(marks)
  const drive = (from: number, to: number, surface: 'dirt' | 'mud' = 'dirt') => {
    for (let z = from; z <= to; z++) marks.trace(0, true, 0, 0, -z * 0.3, 0.2, surface, 0.3)
  }
  drive(0, 8)
  expect(at(0)[0]).toBe(0)
  for (let quad = 0; quad < 8; quad++) {
    const [near, far] = at(quad)
    expect(far - near).toBeLessThanOrEqual(trailLayout.ramp * 0.3 + 0.005)
    if (quad) expect(near).toBeCloseTo(at(quad - 1)[1], 6)
  }
  expect(at(7)[1]).toBeCloseTo(0.3, 2)
  marks.trace(0, false, 0, 0, -2.5)
  expect(at(7)[1]).toBe(0)
  drive(9, 10)
  expect(at(7)[1]).toBeCloseTo(0.3, 2)
  expect(at(8)[0]).toBeCloseTo(0.3, 2)
  drive(11, 12, 'mud')
  expect(marks.written).toBe(12)
  marks.trace(0, false, 0, 0, -3.6)
  drive(20, 21)
  expect(at(11)[1]).toBe(0)
  expect(at(12)[0]).toBe(0)
  marks.dispose()
})

test('rubber on tarmac keeps its full strength from the first piece to the last', () => {
  const marks = new SkidMarks()
  const at = alphas(marks)
  for (let step = 0; step < 3; step++) marks.trace(0, true, 0, 0, -step, 0.2, 'asphalt', 0.4)
  marks.trace(0, false, 0, 0, -3)
  expect(at(0)[0]).toBeCloseTo(0.4, 2)
  expect(at(1)[1]).toBeCloseTo(0.4, 2)
  marks.dispose()
})

test('rock, raised stones and water take no print', () => {
  const flat = { onRoad: false, ground: 5, lift: 0, slopeX: 0, slopeS: 0 }
  expect(printHold(flat)).toBe(1)
  expect(printHold({ ...flat, slopeX: 0.25 })).toBe(1)
  expect(printHold({ ...flat, slopeX: 0.75 })).toBe(0)
  expect(printHold({ ...flat, slopeS: -0.75 })).toBe(0)
  expect(printHold({ ...flat, lift: 0.1 })).toBe(0)
  expect(printHold(flat, flat.ground - 0.26)).toBe(0)
  expect(printHold(flat, flat.ground - 0.01)).toBe(1)
  expect(printHold({ ...flat, ground: -0.1 })).toBe(0)
  expect(printHold({ ...flat, ground: 0.02 })).toBe(0)
  expect(printHold({ ...flat, onRoad: true, ground: -1, slopeX: 1 })).toBe(1)
  for (let slope = 0; slope < 1; slope += 0.02) {
    const drop =
      printHold({ ...flat, slopeX: slope }) - printHold({ ...flat, slopeX: slope + 0.02 })
    expect(drop).toBeGreaterThanOrEqual(0)
    expect(drop).toBeLessThan(0.12)
  }
})

test('prints in the ground share their corners through a bend and start afresh on a turn back', () => {
  const marks = new SkidMarks()
  const place = (step: number) => [Math.cos(step * 0.1) * 4, Math.sin(step * 0.1) * 4] as const
  for (let step = 0; step < 20; step++) {
    const [x, z] = place(step)
    marks.trace(0, true, x, step * 0.02, z, 0.3, 'dirt', 0.3, 0.1, 0.1)
  }
  const at = marks.mesh.geometry.getAttribute('position').array
  for (let quad = 1; quad < 19; quad++)
    for (let part = 0; part < 6; part++)
      expect(at[quad * 12 + part]).toBe(at[quad * 12 - 6 + part] ?? Number.NaN)
  const [x, z] = place(17)
  marks.trace(0, true, x, 0, z, 0.3, 'dirt', 0.3)
  expect(at[19 * 12]).not.toBe(at[19 * 12 - 6])
  marks.dispose()
})

test('only the canyon, the desert and the old forest are bare enough for tracks far from the road', () => {
  const bare = (Object.keys(landscapeProfiles) as Landscape[]).filter(
    (name) =>
      groundCover(false, false, false, landscapeProfiles[name].grass) > trailLayout.bareGround,
  )
  expect(bare.sort()).toEqual(['canyon', 'desert', 'forest'])
})

test('pressed soil and sand are darker than the ground in shade, so a track never glows in a shadow', () => {
  const marks = new SkidMarks()
  for (const name of ['canyon', 'desert', 'forest'] as const) {
    marks.setGround(landscapeProfiles[name].mud, 4)
    marks.clear()
    for (const surface of ['dirt', 'sand'] as const) {
      marks.trace(0, true, 0, 0, 0, 0.2, surface, 0.3)
      marks.trace(0, true, 0, 0, -1, 0.2, surface, 0.3)
      marks.trace(0, false, 0, 0, -1)
      const tint = marks.mesh.geometry.getAttribute('color')
      const quad = surface === 'dirt' ? 0 : 4
      for (const part of [tint.getX(quad), tint.getY(quad), tint.getZ(quad)])
        expect(part).toBeLessThan(0.09)
    }
  }
  marks.dispose()
})
