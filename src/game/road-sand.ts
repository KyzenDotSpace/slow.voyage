import * as THREE from 'three'

export const sandRange = { from: 1.18, to: 1.42 } as const

export function roadSandiness(verge: THREE.Color) {
  return THREE.MathUtils.smoothstep(
    verge.r / Math.max(verge.g, 0.001),
    sandRange.from,
    sandRange.to,
  )
}
