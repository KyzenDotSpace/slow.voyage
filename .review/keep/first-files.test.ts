import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'
import { firstSceneFiles } from '../src/game/first-scene'
import { landscapeIds } from '../src/game/landscapes'
import { asDrawn, lifted, meanShift, pixelsOf, toAvif } from '../tools/assets/avif'
import { closeModel, meshScale, openModel, snapPositions } from '../tools/assets/glb'
import { assets, cars, normalStep, packStone, people, reach, roadside } from '../tools/assets/pack'

const bytesOf = async (path: string) => new Uint8Array(await Bun.file(path).arrayBuffer())
const weigh = async (path: string) => {
  const bytes = await bytesOf(path)
  return path.endsWith('.glb') ? gzipSync(bytes, { level: 6 }).length : bytes.length
}

test('the first scene of the main landscapes stays inside its download budget', async () => {
  for (const [landscape, budget] of [
    ['alpine', 1_680_000],
    ['fjord', 1_710_000],
    ['forest', 1_560_000],
    ['jungle', 1_590_000],
  ] as const) {
    const sizes = await Promise.all(
      firstSceneFiles(landscape, 'summer').map(({ url }) => weigh(url)),
    )
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThan(budget)
  }
})

test('every model of a first scene is packed and carries AVIF pictures', async () => {
  const paths = [...(await roadside()).keys(), ...cars, ...people]
  const wanted = new Set(
    landscapeIds.flatMap((landscape) =>
      firstSceneFiles(landscape, 'summer').flatMap(({ url }) => (url.endsWith('.glb') ? url : [])),
    ),
  )
  const held = new Set(paths.map((path) => join(assets, path)))
  for (const url of wanted) expect(held.has(url)).toBe(true)
  for (const path of paths) {
    const { gltf } = await openModel(await bytesOf(join(assets, path)))
    expect(gltf.asset.extras?.packed).toBe(true)
    expect(gltf.extensionsUsed ?? []).not.toContain('EXT_texture_webp')
    for (const { mimeType } of gltf.images ?? []) expect(mimeType).toBe('image/avif')
  }
})

test('the page fonts stay cut to the letters of the game', async () => {
  const css = await Bun.file(join(assets, 'fonts/fonts.css')).text()
  const files = [...css.matchAll(/url\("\.\/([^"]+)"\)/g)].map(([, name = '']) => name)
  expect(files).toHaveLength(6)
  for (const name of files) expect(Bun.file(join(assets, 'fonts', name)).size).toBeLessThan(11_000)
})

test('packing keeps the outer size of a part and moves no corner by more than half a millimetre', async () => {
  const bytes = await bytesOf(join(assets, 'models/cars/hatchback.glb'))
  const plain = await openModel(bytes)
  const snapped = await openModel(bytes)
  snapPositions(snapped, reach.car)
  const packed = await openModel(await closeModel(snapped))
  let furthest = 0
  let moved = 0
  for (const [mesh, { primitives }] of plain.gltf.meshes.entries())
    for (const { attributes } of primitives) {
      const accessor = plain.gltf.accessors[attributes.POSITION ?? -1]
      const view = plain.gltf.bufferViews[accessor?.bufferView ?? -1]
      const stride = view?.extensions?.KHR_meshopt_compression?.byteStride ?? 0
      const corners = ({ views }: typeof plain) => {
        const held = views[accessor?.bufferView ?? -1] ?? new Uint8Array()
        return new DataView(held.buffer, held.byteOffset + (accessor?.byteOffset ?? 0))
      }
      const [before, after] = [corners(plain), corners(packed)]
      const unit = meshScale(plain.gltf, mesh) / 32767
      const outline = (data: DataView) =>
        [0, 2, 4].flatMap((axis) => {
          const along = Array.from({ length: accessor?.count ?? 0 }, (_, corner) =>
            data.getInt16(corner * stride + axis, true),
          )
          return [
            along.reduce((low, value) => Math.min(low, value)),
            along.reduce((high, value) => Math.max(high, value)),
          ]
        })
      expect(outline(after)).toEqual(outline(before))
      for (let corner = 0; corner < (accessor?.count ?? 0); corner++) {
        const gaps = [0, 2, 4].map(
          (axis) =>
            (before.getInt16(corner * stride + axis, true) -
              after.getInt16(corner * stride + axis, true)) *
            unit,
        )
        furthest = Math.max(furthest, Math.hypot(...gaps))
        if (gaps.some(Boolean)) moved++
      }
    }
  expect(moved).toBeGreaterThan(1000)
  expect(furthest).toBeLessThanOrEqual(reach.car)
})

test('a finished stone keeps its shape and its normals, and a plant gets level ones', async () => {
  const model = await openModel(await bytesOf(join(assets, 'models/rocks/rock-a.glb')))
  const [mesh] = model.gltf.meshes
  const { POSITION = -1, NORMAL = -1 } = mesh?.primitives[0]?.attributes ?? {}
  const values = ({ gltf, views }: typeof model, index: number) => {
    const accessor = gltf.accessors[index]
    const view = views[accessor?.bufferView ?? -1] ?? new Uint8Array()
    return new Int16Array(view.slice().buffer)
  }
  const [points, normals] = [values(model, POSITION), values(model, NORMAL)]
  const view = model.gltf.accessors[NORMAL]?.bufferView ?? -1
  const rough = normals.map((value, at) => (at % 4 === 3 ? value : value + (at % 100) - 50))
  model.views[view] = new Uint8Array(rough.buffer)
  const bytes = await closeModel(model)
  const stone = await packStone(bytes, 3)
  expect(values(stone, POSITION)).toEqual(points)
  expect(values(stone, NORMAL)).toEqual(normals)
  expect(normals.every((value) => value % normalStep === 0)).toBe(true)
  const plain = await openModel(bytes)
  for (const { extras } of plain.gltf.meshes) delete extras?.uncut
  const plant = await packStone(await closeModel(plain), 3)
  const level = values(plant, NORMAL)
  expect(level.every((value, at) => value === (at % 4 === 1 ? 32767 : 0))).toBe(true)
  expect(values(plant, POSITION)).not.toEqual(points)
})

test('a packed picture keeps the average colour it is asked for', async () => {
  const [width, height] = [96, 96]
  const data = new Uint8Array(width * height * 4)
  for (let at = 0; at < data.length; at += 4) {
    const grain = (Math.imul(at / 4 + 1, 2654435761) >>> 27) - 32 + Math.floor(at / 4 / width / 2)
    const across = Math.floor(((at / 4) % width) / 3)
    data.set([92 + grain + across, 118 + grain, 91 + grain - across, at % 5 ? 255 : 90], at)
  }
  const plain = { data, width, height }
  const raised = meanShift(plain, lifted(plain, [0.25, 0, -1.5]))
  for (const [channel, wanted] of [0.25, 0, -1.5].entries())
    expect(Math.abs((raised[channel] ?? 9) - wanted)).toBeLessThan(0.05)
  const source = await sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
  const shift = [0.1, 0.1, -2] as const
  const packed = await toAvif(source, { quality: 60, chroma: '4:4:4', shift })
  const found = meanShift(plain, await pixelsOf(packed))
  for (const [channel, wanted] of shift.entries())
    expect(Math.abs((found[channel] ?? 9) - wanted)).toBeLessThan(0.3)
})

test('the faint rim of leaves is stored as the canvas of the game draws it', () => {
  const data = new Uint8Array([
    100, 120, 60, 0, 100, 120, 60, 9, 100, 120, 60, 40, 100, 120, 60, 255,
  ])
  expect([...asDrawn({ data, width: 4, height: 1 }, 22).data]).toEqual([
    0, 0, 0, 0, 0, 0, 0, 0, 95, 114, 57, 40, 100, 120, 60, 255,
  ])
})
