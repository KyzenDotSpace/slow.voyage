import type * as THREE from 'three'
import type { FallenSign } from './fence-damage'
import { groundLayout } from './ground-grid'
import type { Terrain } from './terrain'

export const signFall = {
  angle: 1.46,
  beside: 0.1,
  deep: 0.16,
  tall: 5,
  above: 0.03,
  lift: 0.06,
} as const

type SignField = Pick<
  Terrain,
  'tiles' | 'furnitureMaterial' | 'chevronMaterial' | 'signMaterial' | 'signBackMaterial'
>

const laid = new WeakMap<THREE.BufferGeometry, Set<FallenSign>>()

export function layFlat(geometry: THREE.BufferGeometry, sign: FallenSign, start: number) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  if (!position) return 0
  const { angle, beside, deep, tall, above, lift } = signFall
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const half = Math.hypot(sign.alongX, sign.alongS)
  const acrossX = sign.alongX / half
  const acrossS = sign.alongS / half
  const wide = half + sign.sway + beside
  let moved = 0
  for (let vertex = 0; vertex < position.count; vertex++) {
    const dx = position.getX(vertex) - sign.x
    const dy = position.getY(vertex) - sign.ground
    const ds = start - position.getZ(vertex) - sign.s
    if (dy < -0.5 || dy > tall) continue
    if (Math.abs(dx * acrossX + ds * acrossS) > wide) continue
    if (Math.abs(ds * acrossX - dx * acrossS) > deep) continue
    const along = dx * sign.fallX + ds * sign.fallS
    const shift = along * cos + dy * sin - along
    position.setXYZ(
      vertex,
      sign.x + dx + shift * sign.fallX,
      sign.ground + Math.max(above, dy * cos - along * sin + lift),
      start - sign.s - ds - shift * sign.fallS,
    )
    if (normal) {
      const nx = normal.getX(vertex)
      const ny = normal.getY(vertex)
      const ns = -normal.getZ(vertex)
      const facing = nx * sign.fallX + ns * sign.fallS
      const turned = facing * cos + ny * sin - facing
      normal.setXYZ(
        vertex,
        nx + turned * sign.fallX,
        ny * cos - facing * sin,
        -(ns + turned * sign.fallS),
      )
    }
    moved++
  }
  if (moved) {
    position.needsUpdate = true
    if (normal) normal.needsUpdate = true
  }
  return moved
}

export function layFallenSigns(field: SignField, signs: Iterable<FallenSign>) {
  const drawn = new Set<unknown>([
    field.furnitureMaterial,
    field.chevronMaterial,
    field.signMaterial,
    field.signBackMaterial,
  ])
  for (const sign of signs) {
    const home = Math.floor(sign.s / groundLayout.tileLength)
    for (let tile = home - 1; tile <= home + 1; tile++)
      for (const child of field.tiles.get(tile)?.children ?? []) {
        const mesh = child as THREE.Mesh
        if (!drawn.has(mesh.material)) continue
        const done = laid.get(mesh.geometry) ?? new Set()
        if (done.has(sign)) continue
        laid.set(mesh.geometry, done.add(sign))
        layFlat(mesh.geometry, sign, tile * groundLayout.tileLength)
      }
  }
}
