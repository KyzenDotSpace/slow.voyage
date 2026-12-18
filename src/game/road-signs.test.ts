import { expect, test } from 'bun:test'
import { landscapeIds } from './landscapes'
import { roadCoordinates } from './road'
import { plateLengths, roadSigns, signFaces, signLayout } from './road-signs'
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
    if (sign.plate !== null) expect(plateLengths as readonly number[]).toContain(sign.plate)
  }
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
