import * as THREE from 'three'

export const matteLook = { roughness: 0.72, glass: 0.5 }

export function matte<Surface extends THREE.MeshStandardMaterial>(surface: Surface) {
  const floor =
    surface.transparent || surface.userData.glass ? matteLook.glass : matteLook.roughness
  surface.roughness = Math.max(surface.roughness, floor)
  if (surface instanceof THREE.MeshPhysicalMaterial) {
    surface.clearcoat = 0
    surface.iridescence = 0
  }
  return surface
}
