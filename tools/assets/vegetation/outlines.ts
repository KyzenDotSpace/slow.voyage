import { Glob } from 'bun'
import sharp from 'sharp'
import { outlineBins, outlineCode } from '../../../src/game/leaf-outline'

export const outlineTrace = { alpha: 0.4, side: 4, rise: 12 } as const

export function traceOutline(
  alpha: (x: number, y: number) => number,
  width: number,
  height: number,
) {
  const { side, rise } = outlineTrace
  const cut = outlineTrace.alpha * 255
  const lefts = new Array<number>(height).fill(width)
  const rights = new Array<number>(height).fill(-1)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (alpha(x, y) >= cut) {
        if (x < (lefts[y] ?? 0)) lefts[y] = x
        rights[y] = x
      }
  const spans: [number, number][] = []
  for (let bin = 0; bin < outlineBins; bin++) {
    const top = height - ((bin + 1) * height) / outlineBins - rise
    const bottom = height - (bin * height) / outlineBins + rise
    let left = width
    let right = -1
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(height, Math.ceil(bottom)); y++) {
      left = Math.min(left, lefts[y] ?? width)
      right = Math.max(right, rights[y] ?? -1)
    }
    spans.push(
      right < 0
        ? [1, 0]
        : [Math.max(0, (left - side) / width), Math.min(1, (right + 1 + side) / width)],
    )
  }
  return outlineCode(spans)
}

export async function traceOutlines(root: string) {
  const outlines: Record<string, string> = {}
  const paths = ['trees/*.webp', 'scenes/*/*.webp']
    .flatMap((pattern) => [...new Glob(pattern).scanSync(root)])
    .sort()
  for (const path of paths) {
    const { data, info } = await sharp(`${root}/${path}`)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    outlines[path.replace('.webp', '')] = traceOutline(
      (x, y) => data[(y * info.width + x) * 4 + 3] ?? 0,
      info.width,
      info.height,
    )
  }
  return outlines
}

if (import.meta.main) {
  const root = `${import.meta.dir}/../../../src`
  const outlines = await traceOutlines(`${root}/assets`)
  await Bun.write(`${root}/game/leaf-outlines.json`, `${JSON.stringify(outlines, null, 2)}\n`)
  console.log(`Traced ${Object.keys(outlines).length} tree pictures`)
}
