import { beforeAll, expect, test } from 'bun:test'
import { bodyFootprint } from './car-bodies'
import { neutralInput } from './controls'
import { type Crossing, crossingLayout, crossingOn } from './crossings'
import { CarPhysics } from './physics'
import { Pilot } from './pilot'
import { roadPoint } from './road'
import { loadModels } from './traffic-trials'
import { Wayfinder } from './wayfinder'
import { defaults, type Landscape, type Settings, World } from './world'

const step = 1 / 60

beforeAll(loadModels)

function bridgeIn(world: World) {
  for (let stretch = 0; stretch * crossingLayout.stretch < 60000; stretch++) {
    const site = crossingOn(world, stretch)
    if (site?.kind === 'bridge') return site
  }
  throw new Error('no bridge')
}

function below(landscape: Landscape) {
  const settings: Settings = { ...defaults, landscape, traffic: 'off' }
  const world = new World(settings)
  const site: Crossing = bridgeIn(world)
  const s = (site.start + site.end) / 2 + 3
  const point = roadPoint(world.road(s), s, 1)
  const car = new CarPhysics(world)
  car.trunks = () => []
  car.reset(s)
  Object.assign(car, { x: point.x, s: point.s, y: world.footing(point.x, point.s, -1e6).height })
  for (let time = 0; time < 1; time += step) car.update(step, neutralInput, settings)
  return { car, site, world }
}

test.each(['canyon', 'highlands'] as const)(
  'a car under a bridge in the %s looks for a way out',
  (landscape) => {
    const { car } = below(landscape)
    const pilot = new Pilot(1)
    expect(car.suspension.beneath).toBe(true)
    pilot.drive(car, step)
    expect(pilot.roaming).toBe(true)
  },
)

test.each(['canyon', 'highlands'] as const)(
  'no way out from under a bridge in the %s ends on its deck',
  (landscape) => {
    const { car, site, world } = below(landscape)
    const request = {
      world,
      x: car.x,
      s: car.s,
      footprint: bodyFootprint(world.settings),
      wheelRadius: car.suspension.metrics.wheelRadius,
      solids: [],
      wall: car.wall,
      climb: 0.62,
      marks: [],
      span: 300,
    }
    const finder = new Wayfinder()
    const deck = finder.find(request)
    expect(deck?.joinS).toBeGreaterThan(site.start)
    expect(deck?.joinS).toBeLessThan(site.end)
    const way = finder.find({ ...request, beneath: true })
    if (way) expect(way.joinS < site.start || way.joinS > site.end).toBe(true)
  },
)
