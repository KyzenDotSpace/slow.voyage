import type { Presence } from './away'
import { bodyNamed, carBodies } from './car-bodies'
import { carPictureFor } from './car-pictures'
import { bikeIds } from './motorcycles'
import { supercarModels } from './supercars'
import { type Settings, vehicles } from './world'

export type GarageChoice = Pick<
  Settings,
  'vehicle' | 'supercarModel' | 'bike' | 'engine' | 'engineCar' | 'engineView'
>

export type GarageStep =
  | { kind: 'picture'; picture: string }
  | { kind: 'vehicle'; key: string; choice: GarageChoice }

export const garagePace = {
  picture: 0.05,
  vehicle: 0.25,
  steady: 1.5,
  still: 0.5,
  patience: 120,
  strain: 0.5,
  keep: 30000,
}

export function inputShape(presence: Presence) {
  const levels = [presence.throttle, presence.brake, presence.steer].map((value) =>
    Math.round(value * 4),
  )
  return `${levels.join()}${presence.handbrake ? 'h' : ''}${presence.boost ? 'b' : ''}`
}

export function choiceKey(choice: GarageChoice) {
  const body = choice.engineCar ? bodyNamed(choice.engineCar) : null
  if (body && body.chassis === choice.vehicle) return `body:${body.id}`
  if (choice.vehicle === 'supercar') return `supercar:${choice.supercarModel}`
  if (choice.vehicle === 'motorcycle') return `bike:${choice.bike}`
  return choice.vehicle
}

export function choicePicture(choice: GarageChoice) {
  return choice.vehicle === 'motorcycle' ? `bike-${choice.bike}` : carPictureFor(choice)
}

export function garageChoices(current: GarageChoice): GarageChoice[] {
  const stock = { ...current, engine: 'stock', engineCar: '' } satisfies GarageChoice
  const easy = vehicles.flatMap((vehicle): GarageChoice[] =>
    vehicle === 'motorcycle'
      ? []
      : vehicle === 'supercar'
        ? supercarModels.map((supercarModel) => ({ ...stock, vehicle, supercarModel }))
        : [{ ...stock, vehicle }],
  )
  const bikes = bikeIds.map((bike): GarageChoice => ({ ...stock, vehicle: 'motorcycle', bike }))
  const bodies = carBodies.map(
    (body): GarageChoice => ({
      ...stock,
      vehicle: body.chassis,
      engine: body.engine,
      engineCar: body.name,
      engineView: 'car',
    }),
  )
  const held = choiceKey(current)
  return [...easy, ...bikes, ...bodies].filter((choice) => choiceKey(choice) !== held)
}

export function garagePlan(current: GarageChoice, pictures: readonly string[]): GarageStep[] {
  const left = new Set(pictures)
  const steps: GarageStep[] = []
  for (const choice of garageChoices(current)) {
    const picture = choicePicture(choice)
    if (left.delete(picture)) steps.push({ kind: 'picture', picture })
    steps.push({ kind: 'vehicle', key: choiceKey(choice), choice })
  }
  for (const picture of left) steps.push({ kind: 'picture', picture })
  return steps
}

export function savingData(browser: Partial<Navigator> = navigator) {
  return (browser as { connection?: { saveData?: boolean } }).connection?.saveData === true
}

export function stored(url: string, workers = navigator.serviceWorker) {
  const worker = workers?.controller
  if (!worker || !url.startsWith('/')) return Promise.resolve(true)
  return new Promise<boolean>((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(false), garagePace.keep)
    channel.port1.onmessage = (event) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(event.data === true)
    }
    worker.postMessage({ keep: url }, [channel.port2])
  })
}

export function whenIdle(start: () => void) {
  if (typeof requestIdleCallback === 'function')
    requestIdleCallback(start, { timeout: garagePace.patience })
  else setTimeout(start, 0)
}

export function idle() {
  return new Promise<void>((resolve) => whenIdle(resolve))
}

type Lane = 'picture' | 'vehicle'

export class GaragePrefetch<Step extends { kind: Lane }> {
  done = 0
  private readonly lanes: Record<Lane, { queue: Step[]; calm: number; running: boolean }>
  private stopped = false

  constructor(
    readonly steps: readonly Step[],
    private readonly run: (step: Step) => Promise<unknown>,
    private readonly later: (start: () => void) => void = whenIdle,
  ) {
    const lane = (kind: Lane) => ({
      queue: steps.filter((step) => step.kind === kind),
      calm: 0,
      running: false,
    })
    this.lanes = { picture: lane('picture'), vehicle: lane('vehicle') }
  }

  get working() {
    return this.lanes.vehicle.running
  }

  get finished() {
    return this.done >= this.steps.length
  }

  get progress() {
    return `${this.done}/${this.steps.length}`
  }

  frame(elapsed: number, quiet: boolean, steady = true) {
    if (this.stopped) return
    for (const kind of ['vehicle', 'picture'] as const) {
      const lane = this.lanes[kind]
      if (lane.running || !lane.queue.length) continue
      const ready = kind === 'vehicle' ? quiet && steady : quiet
      lane.calm = ready ? lane.calm + elapsed : 0
      if (lane.calm < garagePace[kind]) continue
      const step = lane.queue.shift()
      if (!step) continue
      lane.calm = 0
      lane.running = true
      this.later(() => {
        if (this.stopped) return
        void this.run(step)
          .then((result) => {
            if (result === false) this.stop()
          })
          .catch(() => {})
          .finally(() => {
            this.done++
            lane.running = false
          })
      })
    }
  }

  stop() {
    this.stopped = true
  }
}
