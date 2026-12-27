import { expect, test } from 'bun:test'
import { farGroundLayout, farRise, setFarGround } from './far-ground'
import { groundLayout } from './ground-grid'
import { landscapeIds } from './landscapes'
import { easyOpenLayout, lightOpenLayout, openLayout, selectNodes } from './open-grid'
import { defaults, World } from './world'

test('ground near the end of the view lies at eye level, so no peak starts at full height', () => {
  for (const { reach } of [openLayout, lightOpenLayout, easyOpenLayout]) {
    setFarGround(reach, 100)
    for (const distance of [reach - farGroundLayout.short, reach, reach * 1.4])
      expect(farRise(900, distance)).toBeCloseTo(100 + farGroundLayout.clearance, 6)
    expect(farRise(900, reach * farGroundLayout.from)).toBe(900)
    expect(farRise(60, reach)).toBe(60)
  }
})

test('peaks rise slowly as the car drives toward them', () => {
  for (const landscape of landscapeIds) {
    const world = new World({ ...defaults, landscape })
    const peaks = Array.from({ length: 40 }, (_, index) => {
      const x = (index - 20) * 90
      const s = 4600
      return { x, s, height: world.height(x, s) }
    })
    let most = 0
    let last: number[] | null = null
    for (let s = 1900; s < 3000; s += 1) {
      const road = world.road(s)
      setFarGround(openLayout.reach, road.y)
      const now = peaks.map((peak) => {
        const distance = Math.hypot(peak.x - road.x, peak.s - s)
        return (farRise(peak.height, distance) - road.y) / distance
      })
      for (const [index, angle] of now.entries())
        if (last) most = Math.max(most, Math.abs(angle - (last[index] ?? angle)))
      last = now
    }
    expect(most).toBeLessThan(0.002)
  }
})

test('only ground and trees beyond the last road tiles are lowered', () => {
  const { from } = farGroundLayout
  expect(openLayout.reach * from).toBeGreaterThan(15 * groundLayout.tileLength)
})

test('the view ends before the far plane of the camera', async () => {
  const engine = await Bun.file(new URL('./engine.ts', import.meta.url)).text()
  const far = Number(
    engine.match(/new THREE\.PerspectiveCamera\(68, 1, nearestSight, (\d+)\)/)?.[1],
  )
  expect(far).toBeGreaterThan(openLayout.reach)
})

test('the ground stays whole out to 2.6 km and costs only a few more squares to draw', () => {
  expect(openLayout.reach * farGroundLayout.from).toBeGreaterThanOrEqual(2600)
  const world = new World(defaults)
  let more = 0
  let places = 0
  for (let s = 2000; s < 6000; s += 200) {
    const { x } = world.road(s)
    const count = (reach: number) =>
      selectNodes(x, s, { ...openLayout, reach }, s - 700, 2.5).length
    more += count(openLayout.reach) - count(2600)
    places++
  }
  expect(more / places).toBeLessThan(11)
})
