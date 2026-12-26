import * as THREE from 'three'

export const farGroundLayout = { from: 0.8125, short: 40, clearance: 25 } as const

export const farGround = { value: new THREE.Vector3(1e9, 1e9 + 1, 0) }

export function setFarGround(reach: number, level: number) {
  const { from, short, clearance } = farGroundLayout
  farGround.value.set(reach * from, reach - short, level + clearance)
}

export function farRise(height: number, distance: number, view = farGround.value) {
  return (
    height - Math.max(0, height - view.z) * THREE.MathUtils.smoothstep(distance, view.x, view.y)
  )
}

export const farGroundShader = `uniform vec3 farGround;
float farSunk(vec3 spot) {
  return max(0.0, spot.y - farGround.z) * smoothstep(farGround.x, farGround.y, distance(spot.xz, cameraPosition.xz));
}`
