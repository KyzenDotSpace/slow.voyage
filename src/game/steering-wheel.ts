import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { type BadgeSpec, createBadge } from './gauges'
import { stitchLine, trimMaterial } from './trim'
import { boxUv } from './trim-textures'

export const steeringRatio = 13.2

export type SpokeLayout = 'three' | 'two' | 'four' | 'sport'

export interface WheelStyle {
  radius: number
  grip: number
  spokes: SpokeLayout
  rim: string
  rimFinish: 'leather' | 'wood' | 'suede'
  stitch?: string
  spokeFinish: 'metal' | 'trim'
  hub: 'airbag' | 'horn'
  flatBottom?: boolean
  stripe?: string
  paddles?: boolean
  badge: BadgeSpec
}

const spokeAngles: Record<SpokeLayout, number[]> = {
  three: [Math.PI / 2, -Math.PI / 2, Math.PI],
  two: [Math.PI / 2 + 0.18, -Math.PI / 2 - 0.18],
  four: [1.95, -1.95, 2.75, -2.75],
  sport: [Math.PI / 2, -Math.PI / 2, Math.PI - 0.32, Math.PI + 0.32],
}

function flatBottomRim(radius: number, grip: number) {
  const points: THREE.Vector3[] = []
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2
    points.push(
      new THREE.Vector3(
        Math.sin(angle) * radius,
        Math.max(Math.cos(angle) * radius, -radius * 0.8),
        0,
      ),
    )
  }
  return new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points, true, 'centripetal'),
    144,
    grip,
    10,
    true,
  )
}

export function createSteeringWheel(
  style: WheelStyle,
  trim: THREE.Material,
  metal: THREE.Material,
) {
  const group = new THREE.Group()
  group.name = 'steering-wheel'
  const { radius, grip } = style
  const rim = trimMaterial({ color: style.rim, grain: style.rimFinish }, 0.25)
  const materials: THREE.Material[] = [rim]
  group.add(
    new THREE.Mesh(
      boxUv(
        style.flatBottom
          ? flatBottomRim(radius, grip)
          : new THREE.TorusGeometry(radius, grip, 12, 72),
        rim.userData.tile,
      ),
      rim,
    ),
  )
  if (style.stitch && style.rimFinish !== 'wood') {
    const thread = new THREE.MeshStandardMaterial({ color: style.stitch, roughness: 0.7 })
    materials.push(thread)
    const ring: THREE.Vector3[] = []
    for (let i = 0; i <= 96; i++) {
      const angle = (i / 96) * Math.PI * 2
      const y = Math.cos(angle) * (radius - grip * 0.92)
      ring.push(
        new THREE.Vector3(
          Math.sin(angle) * (radius - grip * 0.92),
          style.flatBottom ? Math.max(y, -radius * 0.8 + grip * 0.92) : y,
          grip * 0.35,
        ),
      )
    }
    group.add(stitchLine(ring, thread, 0.009))
  }
  if (style.stripe) {
    const band = new THREE.MeshStandardMaterial({ color: style.stripe, roughness: 0.8 })
    materials.push(band)
    const arc = 0.16
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(radius, grip * 1.05, 10, 8, arc), band)
    stripe.rotation.z = Math.PI / 2 - arc / 2
    group.add(stripe)
  }
  const hubWidth = radius * (style.hub === 'airbag' ? 0.72 : 0.46)
  const hubHeight = radius * (style.hub === 'airbag' ? 0.58 : 0.46)
  const hubDepth = radius * 0.26
  const spokeMaterial = style.spokeFinish === 'metal' ? metal : trim
  for (const angle of spokeAngles[style.spokes]) {
    const inner = style.hub === 'airbag' ? hubWidth * 0.4 : hubWidth * 0.35
    const length = radius - inner - grip * 0.4
    const width = radius * (style.spokeFinish === 'metal' ? 0.13 : 0.2)
    const spoke = new THREE.Mesh(
      new RoundedBoxGeometry(width, length, grip * 0.9, 2, Math.min(width, grip) * 0.3),
      spokeMaterial,
    )
    const middle = inner + length / 2
    spoke.position.set(Math.sin(angle) * middle, Math.cos(angle) * middle, -hubDepth * 0.25)
    spoke.rotation.z = -angle
    group.add(spoke)
  }
  const hub = new THREE.Mesh(
    style.hub === 'airbag'
      ? new RoundedBoxGeometry(hubWidth, hubHeight, hubDepth, 3, hubHeight * 0.3)
      : new THREE.CylinderGeometry(hubWidth / 2, hubWidth / 2, hubDepth, 32),
    trim,
  )
  if (style.hub === 'horn') hub.rotation.x = Math.PI / 2
  hub.position.z = -hubDepth * 0.2
  group.add(hub)
  const badge = createBadge(style.badge, metal)
  badge.group.position.z = hubDepth * 0.31
  group.add(badge.group)
  materials.push(...badge.materials)
  if (style.paddles)
    for (const side of [-1, 1]) {
      const paddle = new THREE.Mesh(
        new RoundedBoxGeometry(radius * 0.22, radius * 0.4, 0.008, 2, 0.003),
        trim,
      )
      paddle.position.set(side * radius * 0.78, radius * 0.08, -grip * 2.2)
      paddle.rotation.z = side * 0.2
      group.add(paddle)
    }
  return { group, materials }
}
