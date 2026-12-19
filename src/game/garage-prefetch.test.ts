import { expect, test } from 'bun:test'
import { carBodies } from './car-bodies'
import {
  choiceKey,
  choicePicture,
  type GarageChoice,
  GaragePrefetch,
  garageChoices,
  garagePace,
  garagePlan,
  inputShape,
  stored,
} from './garage-prefetch'
import { bikeIds } from './motorcycles'
import { supercarModels } from './supercars'
import { defaults } from './world'

const touring: GarageChoice = { ...defaults, vehicle: 'touring', engineCar: '' }

test('lists every vehicle the picker offers once, skipping the one already driven', () => {
  const choices = garageChoices(touring)
  const keys = choices.map(choiceKey)
  expect(new Set(keys).size).toBe(keys.length)
  expect(keys).not.toContain('touring')
  for (const vehicle of ['roadster', 'hatchback', 'pickup', 'bus']) expect(keys).toContain(vehicle)
  for (const model of supercarModels) expect(keys).toContain(`supercar:${model}`)
  for (const bike of bikeIds) expect(keys).toContain(`bike:${bike}`)
  for (const body of carBodies) expect(keys).toContain(`body:${body.id}`)
  expect(choices.length).toBe(4 + supercarModels.length + bikeIds.length + carBodies.length)
})

test('orders the easy picks first, then the bikes, then every body', () => {
  const keys = garageChoices(touring).map(choiceKey)
  const firstBike = keys.findIndex((key) => key.startsWith('bike:'))
  const firstBody = keys.findIndex((key) => key.startsWith('body:'))
  expect(keys.slice(0, firstBike)).toEqual([
    'roadster',
    'hatchback',
    ...supercarModels.map((model) => `supercar:${model}`),
    'pickup',
    'bus',
  ])
  expect(keys.slice(firstBike, firstBody).every((key) => key.startsWith('bike:'))).toBe(true)
  expect(keys.slice(firstBody).every((key) => key.startsWith('body:'))).toBe(true)
})

test('builds each choice the way the picker applies it', () => {
  const choices = garageChoices({ ...touring, engineView: 'engine' })
  const body = carBodies[0]
  if (!body) throw new Error('No bodies')
  const dressed = choices.find((choice) => choiceKey(choice) === `body:${body.id}`)
  expect(dressed).toMatchObject({
    vehicle: body.chassis,
    engine: body.engine,
    engineCar: body.name,
    engineView: 'car',
  })
  const bike = choices.find((choice) => choiceKey(choice) === 'bike:hunter350')
  expect(bike).toMatchObject({ vehicle: 'motorcycle', bike: 'hunter350', engineCar: '' })
  const grand = choices.find((choice) => choiceKey(choice) === 'supercar:grand')
  expect(grand).toMatchObject({ vehicle: 'supercar', supercarModel: 'grand', engine: 'stock' })
})

test('skips the body being driven but keeps its plain chassis', () => {
  const body = carBodies.find((each) => each.chassis === 'supercar')
  if (!body) throw new Error('No supercar body')
  const driving = { ...touring, vehicle: body.chassis, engineCar: body.name }
  const keys = garageChoices(driving).map(choiceKey)
  expect(keys).not.toContain(`body:${body.id}`)
  expect(keys).toContain('touring')
  expect(keys).toContain(`supercar:${driving.supercarModel}`)
})

test('fetches each picture just before its vehicle and the rest afterwards', () => {
  const hunter = choicePicture({ ...touring, vehicle: 'motorcycle', bike: 'hunter350' })
  expect(hunter).toBe('bike-hunter350')
  const steps = garagePlan(touring, ['roadster', 'bike-hunter350', 'touring', 'unlisted'])
  const named = steps.map((step) =>
    step.kind === 'picture' ? `picture:${step.picture}` : step.key,
  )
  expect(named.slice(0, 2)).toEqual(['picture:roadster', 'roadster'])
  expect(named.indexOf('picture:bike-hunter350')).toBe(named.indexOf('bike:hunter350') - 1)
  expect(named.slice(-2)).toEqual(['picture:touring', 'picture:unlisted'])
  expect(steps.filter((step) => step.kind === 'vehicle').length).toBe(garageChoices(touring).length)
})

function harness(kinds: ('picture' | 'vehicle')[]) {
  const started: number[] = []
  const finishers: (() => void)[] = []
  const queued: (() => void)[] = []
  const steps = kinds.map((kind, index) => ({ kind, index }))
  const prefetch = new GaragePrefetch(
    steps,
    (step) => {
      started.push(step.index)
      return new Promise<void>((resolve) => finishers.push(resolve))
    },
    (start) => queued.push(start),
  )
  const flush = () => {
    for (const start of queued.splice(0)) start()
  }
  const finish = async () => {
    finishers.shift()?.()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }
  return { prefetch, started, queued, flush, finish }
}

test('waits for a calm spell before each step and yields to idle time', () => {
  const { prefetch, started, queued, flush } = harness(['vehicle'])
  prefetch.frame(garagePace.vehicle * 0.6, true)
  expect(queued.length).toBe(0)
  prefetch.frame(garagePace.vehicle * 0.6, false)
  prefetch.frame(garagePace.vehicle * 0.6, true)
  expect(queued.length).toBe(0)
  prefetch.frame(garagePace.vehicle * 0.6, true)
  expect(queued.length).toBe(1)
  expect(started).toEqual([])
  expect(prefetch.working).toBe(true)
  flush()
  expect(started).toEqual([0])
})

test('holds vehicle builds while the player is changing the controls but keeps fetching pictures', () => {
  const { prefetch, queued, flush, started } = harness(['vehicle', 'picture'])
  prefetch.frame(garagePace.vehicle * 2, true, false)
  expect(queued.length).toBe(1)
  flush()
  expect(started).toEqual([1])
  prefetch.frame(garagePace.vehicle * 2, true, true)
  expect(queued.length).toBe(1)
  flush()
  expect(started).toEqual([1, 0])
})

test('reads the held controls coarsely so small wobbles count as steady', () => {
  const held = { throttle: 1, brake: 0, steer: 0.02, handbrake: false, boost: false }
  expect(inputShape(held)).toBe(inputShape({ ...held, steer: -0.05 }))
  expect(inputShape(held)).not.toBe(inputShape({ ...held, throttle: 0 }))
  expect(inputShape(held)).not.toBe(inputShape({ ...held, brake: 1 }))
  expect(inputShape(held)).not.toBe(inputShape({ ...held, boost: true }))
})

test('runs one vehicle at a time, in order, and goes on after a failure', async () => {
  const steps = [{ kind: 'vehicle' as const }, { kind: 'vehicle' as const }]
  const order: number[] = []
  const prefetch = new GaragePrefetch(
    steps,
    async (step) => {
      order.push(steps.indexOf(step))
      if (order.length === 1) throw new Error('offline')
    },
    (start) => start(),
  )
  prefetch.frame(1, true)
  prefetch.frame(1, true)
  expect(order).toEqual([0])
  await Bun.sleep(0)
  expect(prefetch.progress).toBe('1/2')
  prefetch.frame(1, true)
  await Bun.sleep(0)
  expect(order).toEqual([0, 1])
  expect(prefetch.finished).toBe(true)
  expect(prefetch.working).toBe(false)
  prefetch.frame(1, true)
  expect(order).toEqual([0, 1])
})

test('fetches pictures alongside the vehicle being warmed, with a shorter pause', async () => {
  const { prefetch, started, flush, finish } = harness(['vehicle', 'picture', 'picture'])
  prefetch.frame(garagePace.picture, true)
  flush()
  expect(started).toEqual([1])
  expect(prefetch.working).toBe(false)
  prefetch.frame(garagePace.vehicle, true)
  flush()
  expect(started).toEqual([1, 0])
  expect(prefetch.working).toBe(true)
  prefetch.frame(1, true)
  flush()
  expect(started).toEqual([1, 0])
  await finish()
  prefetch.frame(garagePace.picture, true)
  flush()
  expect(started).toEqual([1, 0, 2])
})

test('stops for good once stopped, even with a step already queued', () => {
  const { prefetch, started, flush } = harness(['vehicle', 'vehicle'])
  prefetch.frame(1, true)
  prefetch.stop()
  flush()
  prefetch.frame(1, true)
  flush()
  expect(started).toEqual([])
})

test('gives up for good once a step reports the network is gone', async () => {
  const steps = [{ kind: 'vehicle' as const }, { kind: 'vehicle' as const }]
  const ran: number[] = []
  const prefetch = new GaragePrefetch(
    steps,
    async (step) => {
      ran.push(steps.indexOf(step))
      return false
    },
    (start) => start(),
  )
  prefetch.frame(1, true)
  await Bun.sleep(0)
  prefetch.frame(1, true)
  await Bun.sleep(0)
  expect(ran).toEqual([0])
  expect(prefetch.working).toBe(false)
})

test('asks the offline worker to keep each download and trusts the page without one', async () => {
  expect(await stored('/assets/a.glb', undefined)).toBe(true)
  expect(await stored('/assets/a.glb', {} as ServiceWorkerContainer)).toBe(true)
  const asked: unknown[] = []
  const workers = (answer: boolean) =>
    ({
      controller: {
        postMessage: (message: unknown, [port]: MessagePort[]) => {
          asked.push(message)
          port?.postMessage(answer)
        },
      },
    }) as unknown as ServiceWorkerContainer
  expect(await stored('/assets/b.glb', workers(true))).toBe(true)
  expect(await stored('/assets/c.glb', workers(false))).toBe(false)
  expect(await stored('data:image/webp;base64,UklGR', workers(false))).toBe(true)
  expect(asked).toEqual([{ keep: '/assets/b.glb' }, { keep: '/assets/c.glb' }])
})
