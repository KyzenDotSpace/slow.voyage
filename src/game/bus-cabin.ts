import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { busLayout } from './bus-layout'
import type { CockpitReading } from './car-cockpit'
import { doorGlass, doorGlassMaterial, doorGlassPane } from './door-glass'
import {
  createDial,
  createInstrumentMaterials,
  type Dial,
  type DialKind,
  instrumentPalettes,
  revsMaximum,
} from './gauges'
import { batchUntexturedMeshes } from './mesh-batch'
import { engineProfiles } from './powertrain'
import { createSteeringWheel } from './steering-wheel'

type Point = readonly [number, number, number]

export const busMirror = {
  head: [0.2, 0.34, 0.07],
  glass: [0.17, 0.3],
  outward: 0.085,
  down: 0.038,
} as const

export function createBusCabin(trim: THREE.Material, rasterInstruments = false, rightHand = false) {
  const driverX = rightHand ? -busLayout.driver.x : busLayout.driver.x
  const group = new THREE.Group()
  group.visible = false
  group.position.set(driverX, busLayout.driver.y, busLayout.driver.z)
  const pad = new THREE.MeshStandardMaterial({ color: '#424944', roughness: 0.96 })
  const pillar = new THREE.MeshStandardMaterial({ color: '#b9bdb6', roughness: 0.9 })
  const mirror = doorGlassMaterial()
  const theme = createInstrumentMaterials(instrumentPalettes.rugged)
  const { ring: metal, face } = theme
  const box = (size: Point, position: Point, material: THREE.Material, parent = group) => {
    const mesh = new THREE.Mesh(
      new RoundedBoxGeometry(...size, 2, Math.min(...size) * 0.16),
      material,
    )
    mesh.position.set(...position)
    parent.add(mesh)
    return mesh
  }
  const up = new THREE.Vector3(0, 1, 0)
  const beam = (from: Point, to: Point, width: number, material: THREE.Material) => {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to)
    const mesh = box([width, a.distanceTo(b), width * 0.8], [0, 0, 0], material)
    mesh.position.copy(a).add(b).multiplyScalar(0.5)
    mesh.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
    return mesh
  }
  const centre = -driverX
  box([2.13, 0.29, 0.35], [centre, -0.53, -1.02], trim)
  box([2.1, 0.065, 0.38], [centre, -0.375, -1.02], pad)
  box([2.04, 0.009, 0.025], [centre, -0.355, -0.86], metal)
  box([2.13, 0.88, 0.12], [centre, -1.05, -0.92], trim)
  box([2.13, 0.05, 1.78], [centre, -1.5, -0.3], face)
  for (const side of [-1, 1]) {
    box([0.08, 1.08, 1.9], [centre + side * 1.085, -0.95, -0.25], trim)
    box([0.11, 0.045, 1.9], [centre + side * 1.075, -0.395, -0.25], pad)
    box([0.09, 0.1, 0.38], [centre + side * 1.075, -0.37, -1.01], pad)
    const x = centre + side * 1.09
    beam([x, -0.36, -1.2], [x, 0.95, -1.32], 0.11, pillar)
    const arm = new THREE.Group()
    arm.position.set(centre + side * 1.42, 0.12, -1.62)
    group.add(arm)
    arm.add(beam([-side * 0.3, 0.72, 0.26], [0, 0.1, 0.02], 0.035, trim))
    const head = new THREE.Group()
    head.position.y = -0.08
    head.rotation.y = Math.atan2(-arm.position.x, -arm.position.z) * 0.5 + side * busMirror.outward
    head.rotation.x = 0.5 * Math.atan2(arm.position.y - 0.08, -arm.position.z) + busMirror.down
    arm.add(head)
    box([...busMirror.head], [0, 0, 0], trim, head)
    const glass = new THREE.Mesh(doorGlassPane(...busMirror.glass), mirror)
    glass.position.z = busMirror.head[2] / 2 + doorGlass.gap
    head.add(glass)
  }
  beam([centre, -0.36, -1.22], [centre, 0.95, -1.34], 0.07, pillar)
  box([2.2, 0.16, 0.1], [centre, 1.0, -1.3], pillar)
  box([2.2, 0.03, 1.2], [centre, 1.08, -0.7], pillar)
  for (const x of [-0.75, 0.3])
    beam([centre + x, -0.35, -1.21], [centre + x + 0.55, -0.32, -1.24], 0.022, trim)
  for (const x of [-0.94, 0.64]) {
    box([0.18, 0.075, 0.015], [x + centre, -0.45, -0.838], face)
    for (let row = 0; row < 4; row++)
      box([0.15, 0.006, 0.012], [x + centre, -0.473 + row * 0.015, -0.826], pad)
  }
  const pod = new THREE.Group()
  pod.position.set(0, -0.3, -0.96)
  pod.rotation.x = -0.3
  group.add(pod)
  box([0.46, 0.23, 0.16], [0, 0, 0], trim, pod)
  box([0.42, 0.195, 0.014], [0, 0, 0.083], face, pod)
  const profile = engineProfiles.bus
  const gauges: { dial: Dial; kind: DialKind }[] = []
  const placements: { kind: DialKind; x: number; y: number; radius: number; legend?: string }[] = [
    { kind: 'speed', x: -0.09, y: 0, radius: 0.08 },
    { kind: 'revs', x: 0.09, y: 0, radius: 0.08 },
    { kind: 'fuel', x: -0.185, y: 0.05, radius: 0.025 },
    { kind: 'temp', x: 0.185, y: 0.05, radius: 0.025 },
    { kind: 'fuel', x: 0.185, y: -0.045, radius: 0.025, legend: 'AIR' },
  ]
  for (const placement of placements) {
    const dial = createDial(
      {
        kind: placement.kind,
        radius: placement.radius,
        maximum: placement.kind === 'speed' ? 140 : revsMaximum(profile.redline),
        redline: profile.redline,
        ...(placement.legend ? { legend: placement.legend } : {}),
      },
      theme,
      rasterInstruments,
    )
    dial.group.position.set(placement.x, placement.y, 0.092)
    pod.add(dial.group)
    gauges.push({ dial, kind: placement.kind })
  }
  box([0.24, 0.09, 0.018], [centre - 0.12, -0.455, -0.828], face)
  for (let i = 0; i < 4; i++)
    box([0.035, 0.042, 0.012], [centre - 0.2 + i * 0.052, -0.455, -0.812], pad)
  const mount = new THREE.Group()
  mount.position.set(0, -0.51, -0.65)
  mount.rotation.x = -0.55
  group.add(mount)
  const steering = createSteeringWheel(
    {
      radius: 0.22,
      grip: 0.018,
      spokes: 'two',
      rim: '#20211f',
      rimFinish: 'leather',
      spokeFinish: 'trim',
      hub: 'horn',
      badge: { text: 'W', shape: 'roundel', enamel: '#2f6b4f', size: 0.06 },
    },
    trim,
    metal,
  )
  mount.add(steering.group)
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.22, 16), trim)
  column.rotation.x = Math.PI / 2
  column.position.z = -0.14
  mount.add(column)
  const animated: THREE.Object3D[] = [steering.group]
  for (const { dial } of gauges) animated.push(dial.needle, ...(dial.overlay ? [dial.overlay] : []))
  batchUntexturedMeshes(group, animated)
  group.traverse((object) => {
    if (object instanceof THREE.Mesh) object.receiveShadow = true
  })
  return {
    group,
    materials: [pad, pillar, mirror, ...theme.materials, ...steering.materials],
    update(reading: CockpitReading) {
      for (const { dial, kind } of gauges)
        dial.update(
          kind === 'speed'
            ? reading.speed
            : kind === 'revs'
              ? reading.rpm
              : kind === 'fuel'
                ? 0.8
                : 0.5,
        )
      steering.group.rotation.z = reading.steering * 5
      theme.setNight(reading.night)
    },
  }
}
