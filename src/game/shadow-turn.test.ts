import { expect, test } from 'bun:test'
import { ShaderChunk } from 'three'
import { planeFittedShadows } from './shadow-filter'
import { leanShadowReads } from './shadow-receiver'
import { softOffset, turnShadowReadsOnce } from './shadow-turn'

const lean = leanShadowReads(planeFittedShadows(ShaderChunk.shadowmap_pars_fragment))
const turned = turnShadowReadsOnce(lean)

test('one turn of the pattern puts all five soft shadow reads where they were', () => {
  const offsets = [...turned.matchAll(/softTurn \* vec2\( (\S+), (\S+) \)/g)].map(
    ([, x, y]) => [Number(x), Number(y)] as const,
  )
  expect(offsets).toHaveLength(5)
  const order = [2, 3, 4, 0, 1]
  const radius = [1.7 / 2048, 1.7 / 1024] as const
  for (const phi of [0, 0.4, 2.1, 3.9, 6.2]) {
    const [c, s] = [Math.cos(phi), Math.sin(phi)]
    offsets.forEach(([x, y], at) => {
      const index = order[at] as number
      const reach = Math.sqrt((index + 0.5) / 5)
      const theta = index * 2.399963229728653 + phi
      expect((c * x - s * y) * radius[0]).toBeCloseTo(Math.cos(theta) * reach * radius[0], 9)
      expect((s * x + c * y) * radius[1]).toBeCloseTo(Math.sin(theta) * reach * radius[1], 9)
    })
  }
})

test('the soft filter works out one sine and one cosine a pixel instead of one pair a read', () => {
  const start = turned.indexOf('float phi = interleavedGradientNoise')
  const filter = turned.slice(start, turned.indexOf('#elif', start))
  expect(filter.match(/\bcos\(/g)).toHaveLength(1)
  expect(filter.match(/\bsin\(/g)).toHaveLength(1)
  expect(filter).not.toContain('vogelDiskSample')
  expect(filter).toContain('mat2( softSpin * radius, vec2( - softSpin.y, softSpin.x ) * radius )')
  expect(softOffset(0)[1]).toBe(0)
})

test('the other shadow filters stay as they are and a second pass changes nothing', () => {
  const tail = (chunk: string) => chunk.slice(chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )'))
  expect(tail(turned)).toBe(tail(lean))
  expect(turned.slice(0, turned.indexOf('float phi'))).toBe(
    lean.slice(0, lean.indexOf('float phi')),
  )
  expect(turnShadowReadsOnce(turned)).toBe(turned)
  expect(turnShadowReadsOnce('void main() {}')).toBe('void main() {}')
})
