import type { Landscape } from './landscapes'

export const knownMisses: Record<Landscape, Record<string, number>> = {
  alpine: {
    'passes guard rail': 1,
    'passes plant arve': 10,
    'passes rock block': 4,
    'passes rock erratic': 2,
  },
  canyon: {},
  desert: { 'unseen fence and field sign': 1, 'unseen utility pole': 1 },
  fjord: {
    'passes fence and field sign': 2,
    'passes rock stone': 1,
    'thrown fence and field sign': 1,
    'unseen rock bedrock': 26,
    'unseen rock boulder': 2,
  },
  forest: { 'passes plant nurseLog': 1, 'passes rock boulder': 1 },
  highlands: {},
  jungle: { 'passes waterfall rock': 2, 'unseen fence and field sign': 2 },
}
