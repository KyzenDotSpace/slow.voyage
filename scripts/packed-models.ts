import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { Plugin } from 'vite'
import { isPacked } from '../src/game/unpack'

const wanted = /\.glb(\?url)?$/

export function packModel(model: Uint8Array) {
  const packed = new Uint8Array(gzipSync(model, { level: 9 }))
  return packed.length < model.length ? packed : model
}

export function unpackModel(model: Uint8Array) {
  return isPacked(model) ? new Uint8Array(gunzipSync(model)) : model
}

async function packedCopy(file: string, folder: string) {
  const packed = packModel(await readFile(file))
  const place = join(folder, createHash('sha256').update(packed).digest('hex').slice(0, 16))
  const copy = join(place, basename(file))
  await mkdir(place, { recursive: true })
  const fresh = `${copy}.${process.pid}.${Math.random().toString(36).slice(2)}`
  await writeFile(fresh, packed)
  await rename(fresh, copy)
  return copy
}

export function packedModels(): Plugin {
  let folder = ''
  const copies = new Map<string, Promise<string>>()
  return {
    name: 'packed-models',
    enforce: 'pre',
    apply: 'build',
    configResolved({ cacheDir }) {
      folder = join(cacheDir, 'packed-models')
    },
    async resolveId(source, importer, options) {
      if (!wanted.test(source)) return null
      const found = await this.resolve(source, importer, { ...options, skipSelf: true })
      if (!found || found.external) return found
      const [file = '', query] = found.id.split('?')
      if (file.startsWith(folder)) return found
      let copy = copies.get(file)
      if (!copy) {
        copy = packedCopy(file, folder)
        copies.set(file, copy)
      }
      return query === undefined ? await copy : `${await copy}?${query}`
    },
  }
}
