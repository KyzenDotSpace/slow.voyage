import { expect, test } from 'bun:test'
import { markerWear } from './marker-wear'
import { delineatorLook, delineators, roadsideLayout } from './roadside'
import { defaults, World } from './world'

test('marker posts lean a little, keep their foot in place and gather dirt low down', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const leans = new Set<string>()
  for (let start = 0; start < 2400; start += 120) {
    const line = delineators(world, start, 120)
    for (const [index, post] of line.posts.entries()) {
      const spot = line.spots[index]
      if (!spot) throw new Error('Marker post has no spot')
      const position = post.getAttribute('position')
      const color = post.getAttribute('color')
      const middle = (low: number, high: number) => {
        let x = 0
        let z = 0
        let tone = 0
        let count = 0
        for (let vertex = 0; vertex < 24; vertex++) {
          const rise = position.getY(vertex) - spot.y
          if (rise < low || rise > high) continue
          x += position.getX(vertex)
          z += position.getZ(vertex)
          tone += color.getX(vertex)
          count++
        }
        return { x: x / count, z: z / count, tone: tone / count }
      }
      const foot = middle(-0.01, 0.01)
      const head = middle(roadsideLayout.postHeight - 0.01, roadsideLayout.postHeight + 0.01)
      expect(Math.hypot(foot.x - spot.x, foot.z - (start - spot.s))).toBeLessThan(1e-3)
      const lean = Math.hypot(head.x - foot.x, head.z - foot.z) / roadsideLayout.postHeight
      expect(lean).toBeLessThan(markerWear.lean * Math.SQRT2 + 1e-3)
      expect(foot.tone).toBeLessThan(delineatorLook.foot[0])
      expect(head.tone).toBeGreaterThan(foot.tone)
      expect(head.tone).toBeLessThanOrEqual(delineatorLook.body[0])
      leans.add(lean.toFixed(4))
    }
  }
  expect(leans.size).toBeGreaterThan(20)
})
