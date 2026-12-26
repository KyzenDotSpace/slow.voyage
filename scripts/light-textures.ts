import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import sharp from 'sharp'
import type { Plugin } from 'vite'

export const lightScale = { road: 0.5, other: 0.25 } as const
const wanted = /\.(avif|webp)\?light$/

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

export function lightTextures(): Plugin {
  let serving = false
  return {
    name: 'light-textures',
    enforce: 'pre',
    configResolved(config) {
      serving = config.command === 'serve'
    },
    async load(id) {
      if (!wanted.test(id)) return null
      const file = id.slice(0, -'?light'.length)
      const light = await lighten(await readFile(file), lightScaleFor(file))
      if (serving)
        return `export default ${JSON.stringify(`data:image/webp;base64,${light.toString('base64')}`)}`
      const reference = this.emitFile({
        type: 'asset',
        name: basename(file).replace(/\.\w+$/, '-light.webp'),
        source: light,
      })
      return `export default import.meta.ROLLUP_FILE_URL_${reference}`
    },
  }
}
