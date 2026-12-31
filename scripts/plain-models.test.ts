import { afterAll, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isPacked } from '../src/game/unpack'
import { layPlainModels } from './plain-models'
import addresses from './plain-models.json'

const folder = await mkdtemp(join(tmpdir(), 'plain-models-'))
afterAll(() => rm(folder, { recursive: true, force: true }))

test('a page that is still open finds every model under its old address, unpacked', async () => {
  const names = Object.keys(addresses)
  const kept = names[0] ?? ''
  await Bun.write(join(folder, kept), 'already here')
  expect(await layPlainModels(folder)).toBe(names.length - 1)
  expect(await Bun.file(join(folder, kept)).text()).toBe('already here')
  for (const name of names.slice(1)) {
    const head = new Uint8Array(await Bun.file(join(folder, name)).slice(0, 4).arrayBuffer())
    expect(isPacked(head)).toBe(false)
    expect(new TextDecoder().decode(head)).toBe('glTF')
  }
})
