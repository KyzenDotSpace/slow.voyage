import { afterAll, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import type { Plugin } from 'vite'
import { packedModels, packModel, unpackModel } from './packed-models'

const folder = await mkdtemp(join(tmpdir(), 'packed-models-'))
afterAll(() => rm(folder, { recursive: true, force: true }))

const assets = join(import.meta.dir, '../src/assets')
const plugin = packedModels() as Plugin & {
  configResolved: (config: { cacheDir: string }) => void
  resolveId: (this: unknown, source: string, importer?: string, options?: object) => Promise<string>
}
plugin.configResolved({ cacheDir: folder })
const context = { resolve: async (source: string) => ({ id: source, external: false }) }
const resolved = (source: string) => plugin.resolveId.call(context, source, undefined, {})

test('a built model is the packed one under the same name and unpacks to the source', async () => {
  const source = join(assets, 'models/cars/touring.glb')
  const id = await resolved(`${source}?url`)
  expect(id.endsWith('/touring.glb?url')).toBe(true)
  const packed = new Uint8Array(await readFile(id.replace('?url', '')))
  const plain = new Uint8Array(await readFile(source))
  expect(packed.length).toBeLessThan(plain.length * 0.55)
  expect(unpackModel(packed)).toEqual(plain)
  expect(unpackModel(plain)).toEqual(plain)
  expect(await resolved(source)).toBe(id.replace('?url', ''))
})

test('two models of one name stay apart and other files are left alone', async () => {
  const [one, other] = await Promise.all(
    ['forest', 'desert'].map((land) => resolved(join(assets, `scenes/${land}/snag.glb?url`))),
  )
  expect(basename(one ?? '')).toBe(basename(other ?? ''))
  expect(one).not.toBe(other)
  expect(await resolved('../assets/rock-albedo.avif?url')).toBeNull()
})

test('packing the same model twice gives the same bytes, so its address stays', async () => {
  const plain = new Uint8Array(await readFile(join(assets, 'models/cars/touring.glb')))
  expect(packModel(plain)).toEqual(packModel(plain))
})

test('a model that packing makes no smaller stays plain', () => {
  const plain = crypto.getRandomValues(new Uint8Array(4096))
  expect(packModel(plain)).toBe(plain)
})
