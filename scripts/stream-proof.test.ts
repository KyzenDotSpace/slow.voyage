import { expect, test } from 'bun:test'
import type { Landscape } from '../src/game/landscapes'
import { hashNumbers, hashPlain, streamProof } from './stream-proof'
import proofs from './stream-proof.json'

test.each(Object.entries(proofs))(
  'the finished world in %s matches the stored one, array for array',
  async (landscape, proof) => {
    expect(await streamProof(landscape as Landscape)).toEqual(proof as Record<string, string>)
  },
)

test('a proof notices one moved plant and one swapped pair', () => {
  const plain = hashNumbers([1, 2, 3], 7)
  expect(hashNumbers([1, 2, 3.002], 7)).not.toBe(plain)
  expect(hashNumbers([1, 3, 2], 7)).not.toBe(plain)
  expect(hashPlain([{ x: 1, s: 2 }], 7)).not.toBe(hashPlain([{ x: 2, s: 1 }], 7))
})
