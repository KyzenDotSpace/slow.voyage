import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import sharp from 'sharp'
import type { Plugin } from 'vite'

export const lightScale = { road: 0.5, other: 0.25 } as const
export const firstPicture = { scale: 0.5, quality: 50 } as const
const wanted = /\.(avif|webp)\?(light|first)$/

export function lightScaleFor(file: string) {
  return basename(file).startsWith('asphalt-') ? lightScale.road : lightScale.other
}

export async function lighten(source: Uint8Array, scale: number) {
  const { width = 0 } = await sharp(source).metadata()
  return sharp(source)
    .resize(Math.max(1, Math.round(width * scale)))
    .webp({ quality: 80, effort: 6, alphaQuality: 90 })
    .toBuffer()
}

export const hasFirstCopy = (file: string) => file.endsWith('.avif')

export async function firstCopy(source: Uint8Array) {
  const { width = 0 } = await sharp(source).metadata()
  return sharp(source)
    .resize(Math.round(width * firstPicture.scale))
    .avif({ quality: firstPicture.quality, effort: 6, chromaSubsampling: '4:4:4' })
    .toBuffer()
}

const kinds = {
  light: {
    type: 'webp',
    make: (source: Uint8Array, file: string) => lighten(source, lightScaleFor(file)),
  },
  first: { type: 'avif', make: firstCopy },
}

export function lightTextures(): Plugin {
  let serving = false
  return {
    name: 'light-textures',
    enforce: 'pre',
    configResolved(config) {
      serving = config.command === 'serve'
    },
    async load(id) {
      const name = wanted.exec(id)?.[2] as keyof typeof kinds | undefined
      if (!name) return null
      const file = id.slice(0, -name.length - 1)
      const { type, make } = kinds[name]
      const small = await make(await readFile(file), file)
      if (serving)
        return `export default ${JSON.stringify(`data:image/${type};base64,${small.toString('base64')}`)}`
      const reference = this.emitFile({
        type: 'asset',
        name: basename(file).replace(/\.\w+$/, `-${name}.${type}`),
        source: small,
      })
      return `export default import.meta.ROLLUP_FILE_URL_${reference}`
    },
  }
}
