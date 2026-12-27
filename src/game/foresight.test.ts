import { expect, test } from 'bun:test'
import { garageLayout, prepareGarages, stretchGarage } from './garages'
import { prepareWaterfalls, stretchWaterfalls, waterfallStretch } from './waterfalls'
import { defaults, World } from './world'

const reach = 9000

function direct(world: World) {
  return {
    garages: Array.from({ length: reach / garageLayout.stretch + 1 }, (_, stretch) =>
      stretchGarage(world, stretch),
    ),
    falls: stretchWaterfalls(world, 0),
  }
}

function forget() {
  const other = new World({ ...defaults, seed: 999 })
  stretchGarage(other, 0)
  stretchWaterfalls(other, 0)
}

function sliced(world: World) {
  let slices = 0
  for (;;) {
    slices++
    const ready = prepareGarages(world, 0, reach, 0) && prepareWaterfalls(world, 0, reach, 0)
    if (ready) break
  }
  return slices
}

test.each(['highlands', 'fjord', 'jungle'] as const)(
  'preparing %s garages and waterfalls a little at a time finds exactly what reading them at once finds',
  (landscape) => {
    const settings = { ...defaults, landscape, seed: 42 }
    const expected = direct(new World(settings))
    forget()
    const world = new World(settings)
    const slices = sliced(world)
    expect(slices).toBeGreaterThan(20)
    expect(direct(world)).toEqual(expected)
  },
)

test('a prepared stretch is read without searching again', () => {
  const world = new World({ ...defaults, landscape: 'fjord', seed: 7 })
  let reads = 0
  for (const name of ['height', 'natural', 'wild'] as const) {
    const read = world[name].bind(world)
    world[name] = (x: number, s: number) => {
      reads++
      return read(x, s)
    }
  }
  sliced(world)
  expect(reads).toBeGreaterThan(1000)
  reads = 0
  for (let stretch = 0; stretch <= reach / garageLayout.stretch; stretch++)
    stretchGarage(world, stretch)
  stretchWaterfalls(world, Math.floor(reach / waterfallStretch))
  expect(reads).toBe(0)
})
