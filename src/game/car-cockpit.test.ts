import { expect, test } from 'bun:test'
import { rearView, rearViewMask } from './car-cockpit'
import { unshaded } from './cinema'

test('the interior mirror shows a bright rear window framed by the dark cabin and the two headrests', () => {
  const mask = rearViewMask()
  const { width, height } = rearView
  const data = mask.image.data as Uint8Array
  const level = (x: number, y: number) =>
    data[(Math.floor(y * (height - 1)) * width + Math.floor(x * (width - 1))) * 4] ?? 0
  expect(level(0.5, 0.6)).toBeGreaterThan(240)
  expect(level(0.02, 0.5)).toBeLessThan(30)
  expect(level(0.5, 0.97)).toBeLessThan(30)
  for (const centre of rearView.rests) expect(level(centre, 0.12)).toBeLessThan(40)
  expect(level(0.5, 0.25)).toBeGreaterThan(200)
})

test('the interior glass carries a mark that skips occlusion without reading as a traced mirror or as a plain surface', () => {
  expect(unshaded.mark - unshaded.band).toBeGreaterThan(1)
  expect(unshaded.mark + unshaded.band).toBeLessThan(1.01)
  expect(unshaded.band).toBeGreaterThan(2 ** -10)
})
