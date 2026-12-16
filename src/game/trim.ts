import * as THREE from 'three'
import { applyGlassFilm, type GrimeUniforms } from './grime'
import type { Specimen } from './specimens'
import { type TrimGrain, trimTextures } from './trim-textures'

export interface TrimFinish {
  color: string
  grain: TrimGrain
}

const surface: Record<
  TrimGrain,
  { roughness: number; metalness: number; tile: number; relief: number }
> = {
  leather: { roughness: 0.55, metalness: 0, tile: 0.07, relief: 0.22 },
  suede: { roughness: 1, metalness: 0, tile: 0.09, relief: 0.6 },
  carbon: { roughness: 0.28, metalness: 0.25, tile: 0.07, relief: 0.6 },
  wood: { roughness: 0.22, metalness: 0, tile: 0.6, relief: 0.6 },
  brushed: { roughness: 0.34, metalness: 0.85, tile: 0.35, relief: 0.6 },
  plastic: { roughness: 0.82, metalness: 0, tile: 0.1, relief: 0.6 },
}

export function trimMaterial(finish: TrimFinish, glow: number, side: THREE.Side = THREE.FrontSide) {
  const { map, normal } = trimTextures(finish.grain)
  const look = surface[finish.grain]
  const shared = {
    color: finish.color,
    roughness: look.roughness,
    metalness: look.metalness,
    map,
    normalMap: normal,
    normalScale: new THREE.Vector2(look.relief, look.relief),
    emissive: finish.color,
    emissiveMap: map,
    emissiveIntensity: glow * glowShare(finish.color),
    side,
  }
  const material =
    finish.grain === 'carbon' || finish.grain === 'wood'
      ? new THREE.MeshPhysicalMaterial({ ...shared, clearcoat: 1, clearcoatRoughness: 0.08 })
      : new THREE.MeshStandardMaterial(shared)
  material.userData.tile = look.tile
  material.userData.glowShare = glowShare(finish.color)
  return material
}

export function textured(material: THREE.Material | THREE.Material[]) {
  return (
    !Array.isArray(material) && material instanceof THREE.MeshStandardMaterial && !!material.map
  )
}

export function glowShare(color: string) {
  const { r, g, b } = new THREE.Color(color)
  return 1 - 0.85 * Math.min(1, (0.2126 * r + 0.7152 * g + 0.0722 * b) * 4)
}

const up = new THREE.Vector3(0, 1, 0)

export function stitchLine(
  points: readonly THREE.Vector3[],
  material: THREE.Material,
  pitch = 0.011,
) {
  const stitches: { at: THREE.Vector3; along: THREE.Vector3 }[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1]
    if (!a || !b) continue
    const span = a.distanceTo(b)
    const along = b.clone().sub(a).normalize()
    for (let travelled = 0; travelled < span; travelled += pitch)
      stitches.push({ at: a.clone().addScaledVector(along, travelled + pitch * 0.3), along })
  }
  const line = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.0018, pitch * 0.55, 0.0018),
    material,
    stitches.length,
  )
  line.name = 'stitching'
  const turn = new THREE.Quaternion()
  const matrix = new THREE.Matrix4()
  const unit = new THREE.Vector3(1, 1, 1)
  for (const [index, stitch] of stitches.entries()) {
    turn.setFromUnitVectors(up, stitch.along)
    line.setMatrixAt(index, matrix.compose(stitch.at, turn, unit))
  }
  line.instanceMatrix.needsUpdate = true
  line.computeBoundingSphere()
  return line
}

export const cockpitGlass = { inset: 0.02, tint: '#9fb0b8', opacity: 0.05 } as const

export function cockpitGlazing() {
  const glazing = new THREE.MeshStandardMaterial({
    color: cockpitGlass.tint,
    transparent: true,
    opacity: cockpitGlass.opacity,
    roughness: 0.05,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  glazing.userData.glass = true
  return glazing
}

export function cockpitLooks(grime: GrimeUniforms) {
  const grains: TrimGrain[] = ['leather', 'suede', 'carbon', 'wood', 'brushed', 'plastic']
  const trims = grains.flatMap((grain) =>
    [THREE.FrontSide, THREE.DoubleSide].map((side) =>
      trimMaterial({ color: '#808080', grain }, 0.5, side),
    ),
  )
  const thread = new THREE.MeshStandardMaterial()
  const plain = new THREE.MeshStandardMaterial()
  const lens = new THREE.MeshStandardMaterial({ transparent: true })
  const tint = new THREE.MeshStandardMaterial({ transparent: true, side: THREE.DoubleSide })
  const glazing = cockpitGlazing()
  applyGlassFilm(glazing, grime)
  const materials = [...trims, thread, plain, lens, tint, glazing]
  return {
    specimens: (): Specimen[] => [
      ...[...trims, plain].map((material) => ({ material, shadowed: true })),
      { material: thread, instanced: true, shadowed: true },
      { material: lens },
      { material: tint },
      { material: glazing },
    ],
    dispose: () => {
      for (const material of materials) material.dispose()
    },
  }
}
