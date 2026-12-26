import { expect, test } from 'bun:test'
import type { Trunk } from './collision'
import { TrunkIndex, trunkReach, trunkSpan } from './trunk-index'
import { random } from './world'

function field(count: number, from: number) {
  const rng = random(7)
  return Array.from({ length: count }, (_, index): Trunk => {
    const sign =
      index % 9 === 0
        ? { ground: 0, low: 1, alongX: rng() * 3, alongS: rng() * 2, sway: 0 }
        : undefined
    return {
      x: rng() * 80 - 40,
      s: from + rng() * 60,
      radius: rng() ** 4 * 9,
      top: 4,
      material: 'tree',
      ...(sign ? { sign } : {}),
    }
  })
}

test('every trunk in reach is found in the order it was planted', () => {
  for (const from of [-90, 480])
    for (const margin of [trunkReach.life, trunkReach.car]) {
      const trunks = field(300, from)
      const index = new TrunkIndex(margin)
      const rng = random(11)
      for (let look = 0; look < 400; look++) {
        const x = rng() * 90 - 45
        const s = from - 20 + rng() * 100
        const out: Trunk[] = []
        index.collect(trunks, x, s, out)
        expect(out).toEqual(
          trunks.filter(
            (trunk) =>
              Math.abs(trunk.x - x) <= trunkSpan(trunk) + margin &&
              Math.abs(trunk.s - s) <= trunkSpan(trunk) + margin,
          ),
        )
      }
    }
})

test('trunks added later are found', () => {
  const trunks = field(5, 0)
  const index = new TrunkIndex(2)
  index.collect(trunks, 0, 0, [])
  const late: Trunk = { x: 200, s: 200, radius: 1, top: 2, material: 'rock' }
  trunks.push(late)
  const out: Trunk[] = []
  index.collect(trunks, 200, 200, out)
  expect(out).toEqual([late])
})
