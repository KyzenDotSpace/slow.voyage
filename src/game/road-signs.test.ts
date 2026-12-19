import { expect, test } from 'bun:test'
import { roadsideClutter } from './fences'
import { landscapeIds } from './landscapes'
import { roadCoordinates } from './road'
import { fieldDiscs, openLimit, roadSigns, signFaces, signLayout, signPlates } from './road-signs'
import { roadCurvature } from './roadside'
import { defaults, type Settings, World } from './world'

function along(settings: Partial<Settings>, to = 12000) {
  const world = new World({ ...defaults, ...settings })
  const signs = []
  for (let start = 0; start < to; start += 120) signs.push(...roadSigns(world, start, 120))
  return { world, signs }
}

test.each(landscapeIds)('%s warns of bends about once a kilometre', (landscape) => {
  const { signs } = along({ landscape })
  expect(signs.length).toBeGreaterThan(8)
  expect(signs.length).toBeLessThan(40)
  for (const sign of signs) {
    for (const face of sign.faces) expect(signFaces).toContain(face)
    expect(sign.faces[0]?.startsWith('limit')).toBe(false)
    if (sign.plate !== null)
      expect(signPlates.km.map(([, label]) => label) as string[]).toContain(sign.plate)
  }
})

test.each(['km', 'mi'] as const)('limits and plates read in %s', (units) => {
  const { signs } = along({ landscape: 'alpine', units }, 30000)
  const limits = new Set(signLayout.limits[units].map((value) => `limit${value}`))
  const labels = new Set<string>(signPlates[units].map(([, label]) => label))
  const seen = { limits: 0, plates: 0 }
  for (const sign of signs) {
    for (const face of sign.faces.filter((face) => face.startsWith('limit'))) {
      expect(limits.has(face)).toBe(true)
      seen.limits++
    }
    if (sign.plate === null) continue
    expect(labels.has(sign.plate)).toBe(true)
    seen.plates++
  }
  expect(seen.limits).toBeGreaterThan(0)
  expect(seen.plates).toBeGreaterThan(0)
  expect(openLimit(units)).toBe(`limit${signLayout.open[units]}`)
})

test('every round sign carries a real speed in each unit', () => {
  for (const face of signFaces.filter((face) => face.startsWith('limit')))
    expect(face).toMatch(/^limit[1-9]0$|^limit[1-9]5$/)
  for (const units of ['km', 'mi'] as const) {
    for (const value of [...signLayout.limits[units], signLayout.open[units]])
      expect(signFaces as readonly string[]).toContain(`limit${value}`)
  }
})

test('plates count up and a mile plate reads in yards or miles', () => {
  for (const units of ['km', 'mi'] as const) {
    const lengths = signPlates[units].map(([length]) => length)
    expect([...lengths].sort((a, b) => a - b)).toEqual(lengths)
  }
  for (const [length, label] of signPlates.mi) {
    const yards = /^(\d+) yds$/.exec(label)
    if (yards) expect(Math.abs(Number(yards[1]) * 0.9144 - length)).toBeLessThan(1)
    else expect(label).toMatch(/^(½|¾|\d+½?) miles?$/)
  }
})

test('roadside limit signs get a disc for each spot in either unit', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  let total = 0
  for (let start = 0; start < 20000; start += 600) {
    const clutter = roadsideClutter(world, start, 600)
    for (const units of ['km', 'mi'] as const) {
      const discs = fieldDiscs(clutter.limits, start, units)
      expect(discs.faces.length).toBe(clutter.limits.length)
      expect(discs.backs.length).toBe(clutter.limits.length)
    }
    total += clutter.limits.length
  }
  expect(total).toBeGreaterThan(0)
})

test('each sign stands off the carriageway on the side its traffic keeps to, ahead of a bend', () => {
  for (const rightHandDrive of [false, true]) {
    const { world, signs } = along({ landscape: 'alpine', rightHandDrive })
    for (const sign of signs) {
      const { distance, road } = roadCoordinates(world, sign.x, sign.s)
      expect(Math.abs(distance)).toBeGreaterThan(world.roadway.halfWidth + 0.8)
      const direction = Math.abs(sign.yaw - road.yaw) < 1 ? 1 : -1
      expect(Math.sign(distance)).toBe(direction * (rightHandDrive ? -1 : 1))
      let bent = false
      for (let ahead = 0; ahead <= signLayout.lead + 30; ahead += 6)
        if (Math.abs(roadCurvature(world, sign.s + direction * ahead)) > signLayout.bend)
          bent = true
      expect(bent).toBe(true)
    }
  }
})

test('signs are the same however the road is cut into tiles', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const fine = []
  for (let start = 0; start < 6000; start += 120) fine.push(...roadSigns(world, start, 120))
  const coarse = []
  for (let start = 0; start < 6000; start += 600) coarse.push(...roadSigns(world, start, 600))
  const key = (sign: { s: number; yaw: number }) => `${sign.s.toFixed(3)}:${sign.yaw.toFixed(3)}`
  expect(new Set(fine.map(key))).toEqual(new Set(coarse.map(key)))
  expect(fine.length).toBe(coarse.length)
})
