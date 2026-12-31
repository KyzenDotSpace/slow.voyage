import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import addresses from './plain-models.json'

export async function layPlainModels(folder: string) {
  let laid = 0
  for (const [name, source] of Object.entries(addresses)) {
    const target = join(folder, name)
    if (await Bun.file(target).exists()) continue
    await copyFile(join('src/assets', source), target)
    laid++
  }
  return laid
}

if (import.meta.main) {
  const laid = await layPlainModels('dist/client/assets')
  console.log(`Plain models laid beside the packed ones for pages that are still open: ${laid}`)
}
