import * as THREE from 'three'
import { createBusCabin } from './bus-cabin'
import { type CockpitFrame, createCarCockpit } from './car-cockpit'
import { type CarCockpitVehicle, cockpitStyle } from './cockpit-styles'
import { driverEye } from './driver-eye'
import { revsMaximum, speedMaximum } from './gauges'
import { loftSampler } from './loft-body'
import { isLoftVehicle, loftVehicles } from './loft-vehicles'
import { createMotorcycleCabin } from './motorcycle-cabin'
import { engineProfileFor } from './powertrain'
import { vehicleMetrics } from './vehicles'
import type { Settings } from './world'

function classicBonnet() {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.69, 0.89, -0.94, 0.69, 0.89, -0.94, -0.73, 0.87, -1.75, 0.73, 0.87, -1.75, -0.65, 0.83,
        -2.02, 0.65, 0.83, -2.02, -0.65, 0.78, -2.02, 0.65, 0.78, -2.02,
      ],
      3,
    ),
  )
  geometry.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6, 5, 7, 6])
  geometry.computeVertexNormals()
  return geometry
}

export function bonnetGeometry(paint: THREE.BufferGeometry, cowl: number) {
  const positions = paint.getAttribute('position'),
    normals = paint.getAttribute('normal')
  const kept: number[] = [],
    keptNormals: number[] = []
  for (let i = 0; i < positions.count; i += 3) {
    if (Math.max(positions.getZ(i), positions.getZ(i + 1), positions.getZ(i + 2)) > cowl) continue
    for (let corner = i; corner < i + 3; corner++) {
      kept.push(positions.getX(corner), positions.getY(corner), positions.getZ(corner))
      keptNormals.push(normals.getX(corner), normals.getY(corner), normals.getZ(corner))
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(keptNormals, 3))
  return geometry
}

export function cockpitFrame(vehicle: CarCockpitVehicle, rightHand = false): CockpitFrame {
  const eye = driverEye(vehicle, 'bullet350', rightHand)
  if (vehicle === 'touring')
    return {
      eye,
      base: { y: 0.9, z: -0.95, half: 0.69 },
      top: { y: 1.27, z: -0.3, half: 0.62 },
      belt: 0.9,
      door: 0.64,
      roof: true,
    }
  if (vehicle === 'roadster')
    return {
      eye,
      base: { y: 0.894, z: -0.95, half: 0.71 },
      top: { y: 1.22, z: -0.19, half: 0.555 },
      belt: 0.9,
      door: 0.64,
      roof: false,
    }
  const spec = loftVehicles[vehicle]
  const sample = loftSampler(spec.body.stations)
  const screen = spec.body.panels.find(
    (panel) => panel.material === 'glass' && panel.bands.includes('top'),
  )
  if (!screen) throw new Error(`${vehicle} has no windscreen`)
  const cowl = sample(screen.from)
  const header = sample(screen.to)
  const seat = sample(eye.z)
  return {
    eye,
    base: { y: cowl.top + cowl.crown, z: screen.from, half: cowl.edge },
    top: { y: header.top + header.crown, z: screen.to, half: header.edge },
    belt: seat.belt,
    door: seat.half - 0.12,
    roof: true,
  }
}

type Cabin = ReturnType<typeof createBonnet>

export function noCabin(): Cabin {
  return { group: new THREE.Group(), materials: [], update() {} }
}

export function createBonnet(
  settings: Settings,
  paint: THREE.Material,
  trim: THREE.Material,
  raster = false,
  bonnet?: THREE.BufferGeometry,
) {
  const { vehicle } = settings
  if (vehicle === 'bus') return createBusCabin(trim, raster, settings.rightHandDrive)
  if (vehicle === 'motorcycle') return createMotorcycleCabin(settings, paint, raster)
  const profile = engineProfileFor(settings)
  return createCarCockpit(
    cockpitFrame(vehicle, settings.rightHandDrive),
    cockpitStyle(vehicle, settings),
    {
      paint,
      trim,
      bonnet: bonnet ?? (isLoftVehicle(vehicle) ? undefined : classicBonnet()),
      speedMaximum: speedMaximum(vehicleMetrics[vehicle].maxSpeed),
      revsMaximum: revsMaximum(profile.redline),
      redline: profile.redline,
      raster,
    },
  )
}
