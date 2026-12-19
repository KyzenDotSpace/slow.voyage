import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import sharp from 'sharp'
import type { Plugin } from 'vite'

export const lightScale = 0.5
const suffix = '?light'

export async function lighten(source: Uint8Array) {
  const { width = 0 } = await sharp(source).metadata()
  return sharp(source)
    .resize(Math.max(1, Math.round(width * lightScale)))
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
      if (!id.endsWith(`.webp${suffix}`)) return null
      const file = id.slice(0, -suffix.length)
      const light = await lighten(await readFile(file))
      if (serving)
        return `export default ${JSON.stringify(`data:image/webp;base64,${light.toString('base64')}`)}`
      const reference = this.emitFile({
        type: 'asset',
        name: basename(file).replace(/\.webp$/, '-light.webp'),
        source: light,
      })
      return `export default import.meta.ROLLUP_FILE_URL_${reference}`
    },
  }
}
