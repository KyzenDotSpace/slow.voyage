import type * as THREE from 'three'

export const markerWear = { lean: 0.034, tone: [0.84, 1], splash: 0.34, dirt: 0.42 } as const

function roll(seed: number, s: number, side: number, salt: number) {
  let value = Math.imul(seed ^ 0x2c1b3c6d, 0x9e3779b1) ^ Math.imul(Math.round(s), 0x85ebca77)
  value = Math.imul(value ^ Math.imul(side * 7 + salt + 40, 0xc2b2ae35), 0x27d4eb2f)
  value ^= value >>> 15
  value = Math.imul(value, 0x165667b1)
  return ((value ^ (value >>> 13)) >>> 0) / 4294967296
}

export function wornMarker(
  parts: readonly THREE.BufferGeometry[],
  ground: number,
  height: number,
  seed: number,
  s: number,
  side: number,
) {
  const { lean, tone, splash, dirt } = markerWear
  const alongX = (roll(seed, s, side, 1) - 0.5) * 2 * lean
  const alongZ = (roll(seed, s, side, 2) - 0.5) * 2 * lean
  const bright = tone[0] + (tone[1] - tone[0]) * roll(seed, s, side, 3)
  const reach = splash * (0.6 + roll(seed, s, side, 4) * 0.8)
  for (const part of parts) {
    const position = part.getAttribute('position')
    const color = part.getAttribute('color')
    for (let index = 0; index < position.count; index++) {
      const rise = position.getY(index) - ground
      position.setX(index, position.getX(index) + rise * alongX)
      position.setZ(index, position.getZ(index) + rise * alongZ)
      if (!color || color.getX(index) < 0.1) continue
      const soiled = 1 - dirt * Math.max(0, 1 - rise / (height * reach))
      color.setXYZ(
        index,
        color.getX(index) * bright * soiled,
        color.getY(index) * bright * soiled * (0.97 + 0.03 * soiled),
        color.getZ(index) * bright * soiled * (0.9 + 0.1 * soiled),
      )
    }
  }
}
