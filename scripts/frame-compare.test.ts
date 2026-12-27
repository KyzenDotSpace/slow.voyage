import { describe, expect, test } from 'bun:test'
import { compareDraws, compareDrives, type Drive } from './frame-compare'

const drive = (change: Partial<Drive> = {}, labels = ['a1', 'a1', 'b2', 'c3*']): Drive => ({
  opening: { clock: 16, seed: 4 },
  path: 'road',
  errors: [],
  pictures: [
    { frame: 0, hash: '', draws: labels.length, hud: 'page', labels, left: 0, wronged: 0 },
  ],
  ...change,
})

describe('frame comparison', () => {
  test('draws are counted, whatever their order', () => {
    expect(compareDraws(['a1', 'a1', 'b2'], ['b2', 'a1', 'a1'])).toEqual({
      added: 0,
      missing: 0,
      offScreen: 0,
    })
    expect(compareDraws(['a1', 'a1'], ['a1']).missing).toBe(1)
    expect(compareDraws(['a1'], ['a1', 'a1']).added).toBe(1)
  })

  test('only people and animals may be missing', () => {
    const fewer = compareDrives(drive(), drive({}, ['a1', 'b2', 'a1']))
    expect(fewer).toEqual({ faults: [], pictures: 1, draws: 4, offScreen: 1 })
    expect(compareDrives(drive(), drive({}, ['a1', 'b2', 'c3*'])).faults).toEqual([
      'frame 0: 1 draws missing, 0 new',
    ])
    expect(compareDrives(drive(), drive({}, ['a1', 'a1', 'b2', 'd4*'])).faults).toEqual([
      'frame 0: 0 draws missing, 1 new',
    ])
  })

  test('two runs of one build miss nothing at all', () => {
    const fewer = drive({}, ['a1', 'a1', 'b2'])
    expect(compareDrives(drive(), fewer).faults).toEqual([])
    expect(compareDrives(drive(), fewer, true).faults).toHaveLength(1)
  })

  test('the opening, the path, the page and errors must match', () => {
    const [picture] = drive().pictures
    if (!picture) throw new Error('No picture.')
    for (const change of [
      { opening: { clock: 33, seed: 4 } },
      { opening: { clock: 16, seed: 5 } },
      { path: 'other' },
      { errors: ['broken'] },
      { pictures: [] },
      { pictures: [{ ...picture, hud: 'other' }] },
      { pictures: [{ ...picture, frame: 30 }] },
      { pictures: [{ ...picture, wronged: 1 }] },
    ])
      expect(compareDrives(drive(), drive(change)).faults).toHaveLength(1)
  })

  test('an empty proof is a fault', () => {
    expect(compareDrives(drive({ pictures: [] }), drive({ pictures: [] })).faults).toHaveLength(1)
    expect(compareDrives(drive({}, []), drive({}, [])).faults).toHaveLength(1)
  })
})
