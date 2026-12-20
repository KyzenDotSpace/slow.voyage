import { expect, test } from 'bun:test'
import { forwardDriveForce } from './drive'
import { vehicleMetrics } from './vehicles'
import { vehicles } from './world'

test.each([
  { vehicle: 'touring', speed: 0, normal: 4.8525, boosted: 6.47 },
  { vehicle: 'touring', speed: 27, normal: 3.235, boosted: 3.235 * (2 - 27 / 60.6) },
  { vehicle: 'touring', speed: 60.6, normal: 3.235, boosted: 3.235 },
  { vehicle: 'bus', speed: 0, normal: 4.5, boosted: 6 },
  { vehicle: 'bus', speed: 27, normal: 3, boosted: 3 * (2 - 27 / 32) },
] as const)('$vehicle drive reserve at $speed m/s', ({ vehicle, speed, normal, boosted }) => {
  expect(forwardDriveForce(speed, 1, false, vehicleMetrics[vehicle], 1)).toBeCloseTo(normal, 8)
  expect(forwardDriveForce(speed, 1, true, vehicleMetrics[vehicle], 1)).toBeCloseTo(boosted, 8)
})

test.each(vehicles)('%s boost preserves linear pedal and power response', (vehicle) => {
  const metrics = { ...vehicleMetrics[vehicle], limiter: undefined }
  for (const speed of [0, 10, 27, metrics.maxSpeed, metrics.maxSpeed * 1.5]) {
    for (const boost of [false, true]) {
      const full = forwardDriveForce(speed, 1, boost, metrics, 1)
      for (const throttle of [0, 0.1, 0.25, 0.5, 1]) {
        for (const power of [0.4, 1, 2]) {
          expect(forwardDriveForce(speed, throttle, boost, metrics, power)).toBeCloseTo(
            full * throttle * power,
            8,
          )
        }
      }
    }
    expect(forwardDriveForce(speed, 1, true, metrics, 1)).toBeGreaterThanOrEqual(
      forwardDriveForce(speed, 1, false, metrics, 1),
    )
  }
  expect(forwardDriveForce(metrics.maxSpeed * 2, 1, true, metrics, 1)).toBeCloseTo(
    metrics.acceleration * 0.5,
    8,
  )
})
