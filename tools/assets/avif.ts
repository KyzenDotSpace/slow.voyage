import sharp from 'sharp'

export interface Recipe {
  quality: number
  chroma: '4:2:0' | '4:4:4'
  fill?: boolean
  rim?: number
  shift?: readonly [number, number, number]
}

export interface Pixels {
  data: Uint8Array
  width: number
  height: number
}

export async function pixelsOf(source: Uint8Array | string): Promise<Pixels> {
  const { data, info } = await sharp(source)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data: new Uint8Array(data), width: info.width, height: info.height }
}

export function filled({ data, width, height }: Pixels): Pixels {
  const levels = [{ width, height, sums: new Float32Array(width * height * 4) }]
  const first = levels[0]
  if (!first) return { data, width, height }
  for (let at = 0; at < data.length; at += 4) {
    const alpha = data[at + 3] ?? 0
    if (!alpha) continue
    for (let channel = 0; channel < 3; channel++)
      first.sums[at + channel] = (data[at + channel] ?? 0) * alpha
    first.sums[at + 3] = alpha
  }
  for (let level = first; level.width > 1 || level.height > 1; ) {
    const next = {
      width: Math.max(1, Math.ceil(level.width / 2)),
      height: Math.max(1, Math.ceil(level.height / 2)),
      sums: new Float32Array(0),
    }
    next.sums = new Float32Array(next.width * next.height * 4)
    for (let y = 0; y < level.height; y++)
      for (let x = 0; x < level.width; x++) {
        const from = (y * level.width + x) * 4
        const to = ((y >> 1) * next.width + (x >> 1)) * 4
        for (let channel = 0; channel < 4; channel++)
          next.sums[to + channel] =
            (next.sums[to + channel] ?? 0) + (level.sums[from + channel] ?? 0)
      }
    levels.push(next)
    level = next
  }
  const result = data.slice()
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      if (data[at + 3]) continue
      for (const [step, level] of levels.entries()) {
        const from = ((y >> step) * level.width + (x >> step)) * 4
        const weight = level.sums[from + 3] ?? 0
        if (!weight) continue
        for (let channel = 0; channel < 3; channel++)
          result[at + channel] = Math.round((level.sums[from + channel] ?? 0) / weight)
        break
      }
    }
  return { data: result, width, height }
}

export function asDrawn({ data, width, height }: Pixels, rim: number): Pixels {
  const result = data.slice()
  for (let at = 0; at < data.length; at += 4) {
    const alpha = data[at + 3] ?? 0
    const clear = alpha < rim
    if (clear) result[at + 3] = 0
    if (alpha > 127) continue
    for (let channel = 0; channel < 3; channel++) {
      const held = Math.floor(((data[at + channel] ?? 0) * alpha) / 255)
      result[at + channel] = clear ? 0 : Math.floor((held * 255) / alpha)
    }
  }
  return { data: result, width, height }
}

export function meanShift(from: Pixels, to: Pixels) {
  const sums = [0, 0, 0]
  let count = 0
  for (let at = 0; at < from.data.length; at += 4) {
    if ((from.data[at + 3] ?? 0) < 128) continue
    count++
    for (let channel = 0; channel < 3; channel++)
      sums[channel] =
        (sums[channel] ?? 0) + (to.data[at + channel] ?? 0) - (from.data[at + channel] ?? 0)
  }
  return sums.map((sum) => sum / Math.max(count, 1))
}

export function lifted({ data, width, height }: Pixels, lift: readonly number[]): Pixels {
  const result = data.slice()
  for (let at = 0; at < data.length; at += 4) {
    const place = Math.sin((at / 4) * 12.9898) * 43758.5453
    const chance = place - Math.floor(place)
    for (let channel = 0; channel < 3; channel++) {
      const value = Math.floor((data[at + channel] ?? 0) + (lift[channel] ?? 0) + chance)
      result[at + channel] = Math.max(0, Math.min(255, value))
    }
  }
  return { data: result, width, height }
}

export async function toAvif(source: Uint8Array | string, recipe: Recipe) {
  const { hasAlpha } = await sharp(source).metadata()
  const pixels = await pixelsOf(source)
  const covered = recipe.fill ? filled(pixels) : pixels
  const plain = recipe.rim === undefined ? covered : asDrawn(covered, recipe.rim)
  const wanted = recipe.shift ?? [0, 0, 0]
  const encode = async ({ data, width, height }: Pixels) => {
    const picture = sharp(data, { raw: { width, height, channels: 4 } })
    if (!hasAlpha) picture.removeAlpha()
    const made = await picture
      .avif({ quality: recipe.quality, effort: 6, chromaSubsampling: recipe.chroma })
      .toBuffer()
    return new Uint8Array(made)
  }
  let lift = [0, 0, 0]
  let made = await encode(plain)
  for (let turn = 0; turn < 2; turn++) {
    const found = meanShift(pixels, await pixelsOf(made))
    lift = lift.map((value, channel) => value + (wanted[channel] ?? 0) - (found[channel] ?? 0))
    made = await encode(lifted(plain, lift))
  }
  return made
}

function halved(level: Float64Array, width: number, height: number) {
  const across = width >> 1
  const down = height >> 1
  const half = new Float64Array(across * down * 4)
  for (let y = 0; y < down; y++)
    for (let x = 0; x < across; x++)
      for (let channel = 0; channel < 4; channel++) {
        const at = (2 * y * width + 2 * x) * 4 + channel
        const sum =
          (level[at] ?? 0) +
          (level[at + 4] ?? 0) +
          (level[at + width * 4] ?? 0) +
          (level[at + width * 4 + 4] ?? 0)
        half[(y * across + x) * 4 + channel] = sum / 4
      }
  return half
}

export function difference(first: Pixels, second: Pixels, levels = 4) {
  const shown = ({ data }: Pixels) => {
    const values = new Float64Array(data.length)
    for (let at = 0; at < data.length; at += 4) {
      const alpha = data[at + 3] ?? 0
      for (let channel = 0; channel < 3; channel++)
        values[at + channel] = ((data[at + channel] ?? 0) * alpha) / 255
      values[at + 3] = alpha
    }
    return values
  }
  let one = shown(first)
  let other = shown(second)
  let { width, height } = first
  const errors: { colour: number; alpha: number }[] = []
  for (let level = 0; level < levels; level++) {
    let colour = 0
    let alpha = 0
    for (let at = 0; at < one.length; at++) {
      const square = ((one[at] ?? 0) - (other[at] ?? 0)) ** 2
      if (at % 4 === 3) alpha += square
      else colour += square
    }
    errors.push({
      colour: Math.sqrt(colour / (width * height * 3)),
      alpha: Math.sqrt(alpha / (width * height)),
    })
    one = halved(one, width, height)
    other = halved(other, width, height)
    width >>= 1
    height >>= 1
  }
  return errors
}
