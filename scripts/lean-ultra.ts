import sharp from 'sharp'
import type { Plugin } from 'vite'

export const areaRows = 81
export const still = 'subsampleIndices=vec4(0.0)'
const lookup = /data:image\/png;base64,([A-Za-z0-9+/=]+)/g

const weights = /JSON\.parse\('(\{"[^'\n]*attention[^'\n]*\})'\)/g

export function leanWeights(code: string) {
  let found = 0
  const lean = code.replace(weights, (_, text: string) => {
    found++
    const blank = JSON.stringify(JSON.parse(text), (name, value) =>
      Array.isArray(value) && !name.startsWith('supported') ? value.map(() => 0) : value,
    )
    return `JSON.parse('${blank}')`
  })
  if (found !== 5) throw new Error('The unused denoiser weights are not where they were')
  return lean
}

export async function leanLookups(code: string) {
  if (!code.includes(still)) throw new Error('The edge smoothing reads more than one section')
  const pictures = new Map<string, string>()
  for (const [whole, text = ''] of code.matchAll(lookup)) {
    if (pictures.has(whole)) continue
    const { data, info } = await sharp(Buffer.from(text, 'base64'))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const { width, height } = info
    const row = width * 4
    for (let y = areaRows; y < height; y++)
      data.copyWithin(y * row, (areaRows - 1) * row, areaRows * row)
    const made = await sharp(data, { raw: { width, height, channels: 4 } })
      .webp({ lossless: true, effort: 6 })
      .toBuffer()
    pictures.set(whole, `data:image/webp;base64,${made.toString('base64')}`)
  }
  if (!pictures.size) throw new Error('The edge smoothing pictures are not where they were')
  return code.replace(lookup, (whole) => pictures.get(whole) ?? whole)
}

const plainDecoder = /(var wasm_base =\s*)'[^']+'/

export function leanDecoder(code: string) {
  if (!plainDecoder.test(code) || !code.includes('WebAssembly.validate(detector)'))
    throw new Error('The plain mesh decoder is not where it was')
  return code.replace(plainDecoder, "$1''")
}

export function leanUltra(): Plugin {
  return {
    name: 'lean-ultra',
    apply: 'build',
    async transform(code, id) {
      const file = id.replaceAll('\\', '/')
      if (/\/node_modules\/n8ao\/dist\/N8AO\.js$/.test(file))
        return { code: leanWeights(code), map: null }
      if (/\/node_modules\/postprocessing\/build\/index\.js$/.test(file))
        return { code: await leanLookups(code), map: null }
      if (/\/node_modules\/three\/examples\/jsm\/libs\/meshopt_decoder\.module\.js$/.test(file))
        return { code: leanDecoder(code), map: null }
      return null
    },
  }
}
