import { bodyFor, bodyNamed } from './car-bodies'
import { engineCars } from './engine-catalog'
import { type BikeId, bikeIds, bikeName, bikes } from './motorcycles'
import { type SupercarModel, supercarModels, supercarTrims } from './supercars'
import { vehicleNames } from './vehicles'
import { type Settings, type Vehicle, vehicles } from './world'

export type VehiclePatch = Partial<
  Pick<
    Settings,
    'vehicle' | 'bike' | 'supercarModel' | 'engine' | 'engineCar' | 'engineView' | 'color'
  >
>

export interface RosterEntry {
  key: string
  name: string
  patch: VehiclePatch
}

export const classKey = (vehicle: Vehicle) => `class:${vehicle}`
export const supercarKey = (model: SupercarModel) => `class:supercar:${model}`
export const bikeKey = (bike: BikeId) => `bike:${bike}`

const plainEntries: RosterEntry[] = vehicles.flatMap((vehicle) =>
  vehicle === 'motorcycle' || vehicle === 'supercar'
    ? []
    : [
        {
          key: classKey(vehicle),
          name: vehicleNames[vehicle],
          patch: { vehicle, engine: 'stock', engineCar: '' },
        },
      ],
)

const supercarEntries: RosterEntry[] = supercarModels.map((model) => ({
  key: supercarKey(model),
  name: `${vehicleNames.supercar}: ${supercarTrims[model].name}`,
  patch: {
    vehicle: 'supercar',
    supercarModel: model,
    engine: 'stock',
    engineCar: '',
    color: supercarTrims[model].paint,
  },
}))

const bikeEntries: RosterEntry[] = bikeIds.map((bike) => ({
  key: bikeKey(bike),
  name: bikeName(bike),
  patch: { vehicle: 'motorcycle', bike, engine: 'stock', engineCar: '', color: bikes[bike].paint },
}))

const bodyEntries: RosterEntry[] = engineCars.flatMap((car) => {
  const body = bodyNamed(car.name)
  if (!body) return []
  return [
    {
      key: car.name,
      name: car.name,
      patch: {
        vehicle: body.chassis,
        engine: car.id,
        engineCar: car.name,
        engineView: 'car',
        ...(body.paint ? { color: body.paint } : {}),
      },
    },
  ]
})

export const vehicleRoster: readonly RosterEntry[] = [
  ...plainEntries,
  ...supercarEntries,
  ...bikeEntries,
  ...bodyEntries,
]

const byKey = new Map(vehicleRoster.map((entry) => [entry.key, entry]))

export function rosterEntry(key: string) {
  return byKey.get(key) ?? null
}

export function rosterKey(settings: Pick<Settings, keyof VehiclePatch>) {
  if (settings.vehicle === 'motorcycle') return bikeKey(settings.bike)
  const body = bodyFor(settings)
  if (body) return body.name
  if (settings.vehicle === 'supercar') return supercarKey(settings.supercarModel)
  return classKey(settings.vehicle)
}

export function drivable(entry: RosterEntry) {
  const { patch } = entry
  if (!patch.engineCar) return true
  return (
    bodyFor({
      vehicle: patch.vehicle ?? 'touring',
      engine: patch.engine ?? 'stock',
      engineCar: patch.engineCar,
      engineView: patch.engineView ?? 'car',
    }) !== null
  )
}

export const rosterMemory = 12

export function randomEntry(
  roster: readonly RosterEntry[],
  avoid: readonly string[],
  roll: number,
): RosterEntry | null {
  const open = roster.filter(drivable)
  const recent = new Set(avoid.slice(-rosterMemory))
  const fresh = open.filter((entry) => !recent.has(entry.key))
  const pool = fresh.length ? fresh : open.filter((entry) => entry.key !== avoid.at(-1))
  if (!pool.length) return null
  return pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))] ?? null
}

export class VehicleHistory {
  private keys: string[] = []
  private place = -1

  get current() {
    return this.keys[this.place] ?? null
  }

  get trail(): readonly string[] {
    return this.keys.slice(0, this.place + 1)
  }

  settle(key: string) {
    if (this.current === key) return
    this.keys = [...this.keys.slice(0, this.place + 1), key]
    this.place = this.keys.length - 1
  }

  forward(roster: readonly RosterEntry[], roll: number): RosterEntry | null {
    const ahead = this.keys[this.place + 1]
    const kept = ahead ? rosterEntry(ahead) : null
    if (kept && drivable(kept)) {
      this.place += 1
      return kept
    }
    const next = randomEntry(roster, this.keys, roll)
    if (!next) return null
    this.keys = [...this.keys.slice(0, this.place + 1), next.key]
    this.place = this.keys.length - 1
    return next
  }

  back(): RosterEntry | null {
    for (let place = this.place - 1; place >= 0; place--) {
      const entry = rosterEntry(this.keys[place] ?? '')
      if (entry && drivable(entry)) {
        this.place = place
        return entry
      }
    }
    return null
  }
}
