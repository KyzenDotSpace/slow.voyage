export const sides = [
  'mouths',
  'hill',
  'no-shadow',
  'five-leaves',
  'short-hill',
  'simple-hill',
  'all-cheaper',
] as const

export const cheaper = sides.slice(2)

interface View {
  name: string
  car: number
  eye: readonly [s: number, side: number, up: number]
  focus: readonly [s: number, side: number, up: number]
  road: boolean
}

interface Scene {
  hash: string
  daylight: 'day' | 'sunset' | 'night'
  tunnel: boolean
  views: View[]
}

const mouth: View = {
  name: 'road',
  car: 7744,
  eye: [7780, 0, 3],
  focus: [7822, 0, 1.5],
  road: true,
}

export const scenes: Record<string, Scene> = {
  day: {
    hash: 'jungle-226@7.7',
    daylight: 'day',
    tunnel: true,
    views: [
      mouth,
      { name: 'near', car: 7780, eye: [7798, 0, 1.6], focus: [7822, 0, 4], road: true },
      { name: 'flank', car: 7744, eye: [7815, 36, 2.2], focus: [7830, 8, 1], road: false },
      { name: 'far', car: 7744, eye: [7944, -36, 2.2], focus: [7929, -8, 1], road: false },
    ],
  },
  sunset: { hash: 'jungle-226@7.7', daylight: 'sunset', tunnel: true, views: [mouth] },
  night: { hash: 'jungle-226@7.7', daylight: 'night', tunnel: true, views: [mouth] },
  second: {
    hash: 'jungle-56141@11.8',
    daylight: 'day',
    tunnel: true,
    views: [{ name: 'road', car: 11879, eye: [11915, 0, 3], focus: [11957, 0, 1.5], road: true }],
  },
  third: {
    hash: 'jungle-7@23.5',
    daylight: 'day',
    tunnel: true,
    views: [{ name: 'road', car: 23534, eye: [23570, 0, 3], focus: [23612, 0, 1.5], road: true }],
  },
  'normal-1': {
    hash: 'jungle-7@3.0',
    daylight: 'day',
    tunnel: false,
    views: [{ name: 'road', car: 3050, eye: [3060, 0, 3], focus: [3110, 0, 1.5], road: true }],
  },
  'normal-2': {
    hash: 'jungle-226@8.7',
    daylight: 'day',
    tunnel: false,
    views: [{ name: 'road', car: 8690, eye: [8700, 0, 3], focus: [8750, 0, 2], road: true }],
  },
  'normal-3': {
    hash: 'jungle-7@8.9',
    daylight: 'day',
    tunnel: false,
    views: [{ name: 'fall', car: 8925, eye: [8940, -6, 3], focus: [8961, -34, 5], road: true }],
  },
}
