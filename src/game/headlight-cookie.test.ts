import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { headBeam, headlightCookiePixels, highBeam, lowBeam } from './lamps'

const { width, height } = headBeam.cookie
const reach = Math.tan(headBeam.angle)
const turned = (index: number, count: number) =>
  Math.atan((((index + 0.5) / count) * 2 - 1) * reach)

test('the headlight cookies hold the dipped and main beam shapes to the last half float step', () => {
  for (const kerb of [1, -1] as const) {
    const { dipped, main } = headlightCookiePixels(kerb)
    let apart = 0
    for (let row = 0; row < height; row += 3)
      for (let column = 0; column < width; column += 5) {
        const across = turned(column, width)
        const upward = turned(row, height)
        const index = (row * width + column) * 4
        for (const [pixels, beam] of [
          [dipped, lowBeam],
          [main, highBeam],
        ] as const) {
          const level = beam(across, upward, kerb)
          for (const [channel, share] of [1, 0.98, 0.933].entries())
            apart = Math.max(
              apart,
              Math.abs(
                (pixels[index + channel] as number) - THREE.DataUtils.toHalfFloat(level * share),
              ),
            )
          expect(pixels[index + 3]).toBe(THREE.DataUtils.toHalfFloat(1))
        }
      }
    expect(apart).toBeLessThanOrEqual(1)
  }
})
