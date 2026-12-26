import { rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { type Recipe, toAvif } from './avif'
import {
  closeModel,
  levelNormals,
  meshScale,
  openModel,
  repaint,
  shortenTurns,
  snapNormals,
  snapPositions,
  snapShades,
} from './glb'

export const reach = { stone: 0.0015, car: 0.0005 } as const
export const shadeStep = 2
export const normalStep = 128

export const surfaces: Record<string, Recipe> = {
  'asphalt-albedo': { quality: 61, chroma: '4:2:0', shift: [0.1, 0.09, 0.1] },
  'asphalt-normal': { quality: 50, chroma: '4:4:4', shift: [0.03, 0.14, -2.14] },
  'ground-detail': { quality: 61, chroma: '4:2:0', shift: [0.13, 0.12, 0.13] },
  'rock-albedo': { quality: 65, chroma: '4:2:0', shift: [-0.07, 0.17, -0.07] },
  'rock-normal': { quality: 56, chroma: '4:4:4', shift: [0.05, 0.13, -0.83] },
  'lamp-lens': { quality: 80, chroma: '4:4:4' },
}

export const pictures = {
  wood: { quality: 64, chroma: '4:4:4', rim: 22 },
  tree: { quality: 61, chroma: '4:4:4', rim: 22 },
  colour: { quality: 50, chroma: '4:2:0' },
  cutout: { quality: 50, chroma: '4:2:0', fill: true },
  normal: { quality: 46, chroma: '4:4:4' },
} as const satisfies Record<string, Recipe>

export const assets = resolve(import.meta.dir, '../../src/assets')
export const cars = ['models/cars/touring.glb']
export const people = ['models/man.glb', 'models/woman.glb']

export async function roadside() {
  const { landscapeProfiles } = await import('../../src/game/landscapes')
  const largest = new Map<string, number>()
  for (const { kinds } of Object.values(landscapeProfiles))
    for (const { url, size } of Object.values(kinds)) {
      const path = url.split('/assets/').pop() ?? url
      largest.set(path, Math.max(largest.get(path) ?? 0, size[1]))
    }
  return largest
}

export async function packStone(bytes: Uint8Array, metres: number) {
  const model = await openModel(bytes)
  const { gltf } = model
  if (gltf.meshes.some(({ extras }) => extras?.uncut)) {
    snapNormals(model, normalStep)
    await repaint(model, pictures)
    return model
  }
  let span = 0
  for (const [mesh, { primitives }] of gltf.meshes.entries())
    for (const { attributes } of primitives) {
      const { min = [], max = [] } = gltf.accessors[attributes.POSITION ?? -1] ?? {}
      const wide = Math.max((max[0] ?? 0) - (min[0] ?? 0), (max[2] ?? 0) - (min[2] ?? 0))
      const own = (wide * meshScale(gltf, mesh)) / 32767
      span = span ? Math.min(span, own) : own
    }
  snapPositions(model, (reach.stone * span) / metres)
  levelNormals(model)
  await repaint(model, pictures)
  return model
}

async function shared<T>(jobs: readonly T[], run: (job: T) => Promise<void>, lanes = 4) {
  const queue = [...jobs]
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let job = queue.shift(); job !== undefined; job = queue.shift()) await run(job)
    }),
  )
}

async function rewrite(path: string, change: (bytes: Uint8Array) => ReturnType<typeof openModel>) {
  const place = join(assets, path)
  const bytes = new Uint8Array(await Bun.file(place).arrayBuffer())
  if ((await openModel(bytes)).gltf.asset.extras?.packed) return
  const model = await change(bytes)
  model.gltf.asset.extras = { packed: true }
  const made = await closeModel(model)
  await Bun.write(place, made)
  console.log(`${path}: ${bytes.length} to ${made.length} bytes`)
}

if (import.meta.main) {
  sharp.concurrency(1)
  const folder = process.argv
    .find((flag) => flag.startsWith('--surfaces='))
    ?.slice('--surfaces='.length)
  const painted = ['trees/*.webp', 'scenes/*/*.webp']
    .flatMap((pattern) => [...new Bun.Glob(pattern).scanSync(assets)])
    .sort()
  await shared(
    [
      ...(folder ? Object.keys(surfaces) : []).map((name) => async () => {
        const recipe = surfaces[name]
        if (!recipe || !folder) return
        const made = await toAvif(resolve(folder, `${name}.png`), recipe)
        await Bun.write(join(assets, `${name}.avif`), made)
        console.log(`${name}: ${made.length} bytes`)
      }),
      ...painted.map((path) => async () => {
        const source = join(assets, path)
        const before = Bun.file(source).size
        const made = await toAvif(source, path.startsWith('trees/') ? pictures.wood : pictures.tree)
        await Bun.write(source.replace(/webp$/, 'avif'), made)
        await rm(source)
        console.log(`${path}: ${before} to ${made.length} bytes`)
      }),
    ],
    (job) => job(),
  )
  const car = async (bytes: Uint8Array) => {
    const model = await openModel(bytes)
    snapPositions(model, reach.car)
    snapShades(model, shadeStep)
    return model
  }
  const person = async (bytes: Uint8Array) => {
    const model = await openModel(bytes)
    shortenTurns(model)
    return model
  }
  await shared(
    [
      ...[...(await roadside())].map(
        ([path, metres]) =>
          () =>
            rewrite(path, (bytes) => packStone(bytes, metres)),
      ),
      ...cars.map((path) => () => rewrite(path, car)),
      ...people.map((path) => () => rewrite(path, person)),
    ],
    (job) => job(),
  )
}
