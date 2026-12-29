import type { Landscape } from './landscapes'

export const knownMisses: Record<Landscape, Record<string, number>> = {
  alpine: {
    'passes guard rail': 1,
    'passes plant arve': 10,
  },
  canyon: {},
  desert: { 'unseen fence and field sign': 1, 'unseen utility pole': 1 },
  fjord: {
    'passes fence and field sign': 3,
    'passes rock stone': 1,
    'thrown fence and field sign': 1,
    'unseen rock bedrock': 4,
    'unseen rock stone': 2,
  },
  forest: {
    'passes cut rock': 2,
    'passes plant nurseLog': 1,
    'passes rock boulder': 1,
    'passes rock stone': 1,
    'passes waterfall rock': 2,
    'thrown rock stone': 1,
  },
  highlands: {},
  jungle: { 'passes waterfall rock': 2, 'unseen fence and field sign': 2 },
}

export const knownCutMisses: Partial<Record<Landscape, Record<string, number>>> = {
  forest: { 'passes cut rock': 3 },
}
