import { riderEye } from './bike-cockpits'
import { busLayout } from './bus-layout'
import { isLoftVehicle, loftVehicles } from './loft-vehicles'
import type { BikeId } from './motorcycles'
import type { Vehicle } from './world'

export interface DriverEye {
  x: number
  y: number
  z: number
  tilt: number
  roll: number
  pitch: number
}

const carEye = { tilt: -0.102, roll: 0.85, pitch: 1 }

function seat(vehicle: Vehicle, bike: BikeId): DriverEye {
  if (isLoftVehicle(vehicle))
    return {
      ...loftVehicles[vehicle].seat,
      ...carEye,
      tilt: vehicle === 'supercar' ? -0.06 : carEye.tilt,
    }
  if (vehicle === 'touring') return { x: -0.34, y: 1.13, z: 0.14, ...carEye }
  if (vehicle === 'roadster') return { x: -0.34, y: 1.09, z: 0.1, ...carEye }
  if (vehicle === 'bus') return { ...busLayout.driver, tilt: -0.09, roll: 0.9, pitch: 1 }
  return { x: 0, ...riderEye(bike), roll: 0.55, pitch: 0.9 }
}

export function driverEye(
  vehicle: Vehicle,
  bike: BikeId = 'bullet350',
  rightHand = false,
): DriverEye {
  const eye = seat(vehicle, bike)
  return rightHand ? { ...eye, x: Math.abs(eye.x) } : eye
}

const hood = { tilt: 0.01, roll: 1, pitch: 1 }

export const doorMount = {
  outboard: 0.14,
  height: 0.12,
  back: 0.7,
  tilt: -0.035,
  bike: { across: 0.3, height: -0.62, back: -0.62 },
}

export function doorEye(
  vehicle: Vehicle,
  halfWidth: number,
  bike: BikeId = 'bullet350',
  rightHand = false,
): DriverEye {
  const hoodPoint = hoodEye(vehicle, bike)
  const kerb = rightHand ? -1 : 1
  const riding = vehicle === 'motorcycle'
  return {
    x: kerb * (riding ? doorMount.bike.across : halfWidth + doorMount.outboard),
    y: hoodPoint.y + (riding ? doorMount.bike.height : doorMount.height),
    z: hoodPoint.z + (riding ? doorMount.bike.back : doorMount.back),
    tilt: doorMount.tilt,
    roll: 1,
    pitch: 1,
  }
}

export function hoodEye(vehicle: Vehicle, bike: BikeId = 'bullet350'): DriverEye {
  if (vehicle === 'motorcycle') {
    const rider = riderEye(bike)
    return { x: 0, y: rider.y + 0.1, z: rider.z, tilt: rider.tilt - 0.08, roll: 0.6, pitch: 1 }
  }
  if (vehicle === 'bus') return { x: 0, y: 1.55, z: busLayout.front - 0.12, ...hood }
  if (vehicle === 'pickup') return { x: 0, y: 1.42, z: -1.25, ...hood }
  if (vehicle === 'supercar') return { x: 0, y: 0.96, z: -0.95, ...hood }
  if (vehicle === 'hatchback') return { x: 0, y: 1.06, z: -0.98, ...hood }
  return { x: 0, y: 1.02, z: -1.15, ...hood }
}
