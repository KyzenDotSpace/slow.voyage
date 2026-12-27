import { bodyFootprint } from './car-bodies'
import { fitCar } from './engines'
import { type Lamps, roundGlows } from './lamps'
import type { VehicleModel } from './model'
import type { SignalLamps } from './signal-lamps'
import type { Settings } from './world'

export function fitLamps(
  model: VehicleModel,
  settings: Settings,
  lamps: Lamps,
  signals: SignalLamps,
) {
  const heads = model.headlightPositions
  const { rear } = bodyFootprint(settings)
  const tails =
    model.tailLightPositions ??
    heads.map(([x, y]) => [x * 0.92, y + 0.06, rear - 0.06] as [number, number, number])
  const turns = signals.fit(model, fitCar(settings).brakes, settings.vehicle !== 'motorcycle')
  lamps.fit(heads, tails, model.lampGlows ?? roundGlows(heads, tails, turns))
  return tails
}
