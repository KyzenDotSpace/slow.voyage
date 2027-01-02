import type * as THREE from 'three'
import { BodyLean, type Springs } from './body-lean'
import { CarModel } from './car'
import { bodyFor } from './car-bodies'
import type { LampGlow } from './lamp-glows'
import { LoftCarModel } from './loft-car'
import { isLoftVehicle } from './loft-vehicles'
import { MotorcycleModel } from './motorcycle'
import type { ChassisPose, WheelState } from './suspension'
import { vehicleMetrics } from './vehicles'
import { clamp, damp, type Settings, type Vehicle } from './world'

export interface VehicleModel {
  group: THREE.Group
  exterior?: THREE.Group
  firstPerson: THREE.Group
  wheels: readonly THREE.Group[]
  body: THREE.MeshStandardMaterial
  headlightPositions: [number, number, number][]
  tailLightPositions?: [number, number, number][]
  lampGlows?: LampGlow[]
  brakeGlow?: number
  lean?: BodyLean
  helmet?: THREE.Object3D
  cabinSteering?: THREE.Object3D | undefined
  setExteriorVisible(visible: boolean): void
  setRiderVisible?(visible: boolean): void
  update(
    wheels: readonly WheelState[],
    braking: boolean,
    night: boolean,
    speed: number,
    rpm?: number,
    gear?: number,
    dt?: number,
  ): void
  buildShell?: (() => void) | null
  dispose(): void
}

export function createVehicleModel(
  settings: Settings,
  software = false,
  awaiting = false,
  outside = false,
): VehicleModel {
  if (settings.vehicle === 'motorcycle') return new MotorcycleModel(settings, software, outside)
  const body = software ? null : bodyFor(settings)
  if (isLoftVehicle(settings.vehicle))
    return new LoftCarModel(settings, software, body, awaiting, outside)
  return new CarModel(settings, software, body, awaiting, outside)
}

export const vehicleArrival = { duration: 0.55, lift: 0.12, shrink: 0.03 }

export function arrivalPose(elapsed: number) {
  const progress = clamp(elapsed / vehicleArrival.duration, 0, 1)
  const remaining = 1 - progress
  return {
    lift: vehicleArrival.lift * remaining ** 3,
    scale: 1 - vehicleArrival.shrink * remaining ** 3,
  }
}

export function positionVehicle(
  model: VehicleModel,
  pose: Pick<ChassisPose, 'x' | 'y' | 's' | 'yaw' | 'pitch' | 'roll' | 'yawRate' | 'speed'>,
  vehicle: Vehicle,
  dt: number,
  forwardLoad = 0,
  sideLoad = 0,
  springs: Springs = vehicleMetrics[vehicle],
) {
  if (vehicle !== 'motorcycle') model.lean ??= new BodyLean()
  const lean = model.lean?.step(forwardLoad, springs, dt, sideLoad)
  model.group.position.set(pose.x, pose.y, -pose.s)
  model.group.rotation.order = 'YXZ'
  model.group.rotation.y = pose.yaw
  model.group.rotation.x = pose.pitch + (lean?.pitch ?? 0)
  model.group.rotation.z =
    vehicle === 'motorcycle'
      ? damp(
          model.group.rotation.z,
          clamp(Math.atan((pose.yawRate * pose.speed) / 9.81), -0.65, 0.65),
          5.5,
          dt,
        )
      : pose.roll + (lean?.roll ?? 0)
}
