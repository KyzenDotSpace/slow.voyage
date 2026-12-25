import { expect, test } from 'bun:test'
import sharp from 'sharp'
import { planFlora } from '../boulders'
import { roadCoordinates } from '../road'
import { defaults, type Season, shoreHeight, World } from '../world'
import { fjord } from './fjord'

test('every fjord flora kind is defined and every low solid kind has a measured rise', () => {
  for (const group of fjord.flora)
    for (const kind of group.kinds) expect(fjord.kinds[kind]).toBeDefined()
  for (const spec of Object.values(fjord.kinds)) if (spec.rock) expect(spec.rise).toBeGreaterThan(0)
})

test('sheer walls stand across open water away from the road', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  let walls = 0
  let open = 0
  for (let s = 400; s < 16000; s += 200) {
    const road = world.road(s).x
    for (const side of [-1, 1]) {
      let top = -Infinity
      for (let away = 600; away <= 1000; away += 20)
        top = Math.max(top, world.height(road + side * away, s))
      if (top > 180) walls++
      if (world.height(road + side * 300, s) < shoreHeight) open++
    }
  }
  expect(walls).toBeGreaterThan(40)
  expect(open).toBeGreaterThan(40)
})

test('villages, racks and bedrock stand in the same places in every season', () => {
  const sites = (season: Season) => {
    const world = new World({ ...defaults, landscape: 'fjord', season })
    const list: string[] = []
    for (let tile = 0; tile < 100; tile++)
      for (const plant of planFlora(world, tile * 120, 120, tile))
        if (fjord.kinds[plant.kind]?.solid)
          list.push(`${plant.x.toFixed(2)} ${plant.s.toFixed(2)} ${plant.size.toFixed(2)}`)
    return list
  }
  const summer = sites('summer')
  expect(summer.length).toBeGreaterThan(50)
  expect(sites('autumn')).toEqual(summer)
  expect(sites('winter')).toEqual(summer)
})

test('houses wear snow in winter and nothing solid stands within seven metres of a wide road', () => {
  const winter = new World({ ...defaults, landscape: 'fjord', season: 'winter' })
  const kinds = new Set<string>()
  for (let tile = 0; tile < 100; tile++)
    for (const plant of planFlora(winter, tile * 120, 120, tile)) kinds.add(plant.kind)
  for (const name of ['snowyRorbu', 'snowyNaust']) expect(kinds).toContain(name)
  for (const name of ['rorbu', 'naust', 'sjohus']) expect(kinds).not.toContain(name)
  const wide = new World({ ...defaults, landscape: 'fjord', roadWidth: 'wide' })
  for (let tile = 0; tile < 60; tile++)
    for (const plant of planFlora(wide, tile * 120, 120, tile)) {
      if (!plant.radius) continue
      const offset = Math.abs(roadCoordinates(wide, plant.x, plant.s).distance)
      expect(offset - plant.radius).toBeGreaterThanOrEqual(7)
    }
  for (const kind of Object.values(fjord.kinds))
    if (kind.url.includes('rock')) expect(kind.rock).toBe(true)
})

test('the snow patch in the tundra picture is see-through, so no bush picks up white specks', async () => {
  const bytes = Buffer.from(
    await Bun.file(new URL('../../assets/scenes/fjord/tundra.glb', import.meta.url)).arrayBuffer(),
  )
  const length = bytes.readUInt32LE(12)
  const model = JSON.parse(bytes.subarray(20, 20 + length).toString())
  const snow = model.materials.find(({ name }: { name: string }) => name === 'snow')
  expect(snow.alphaMode ?? 'OPAQUE').toBe('OPAQUE')
  const { byteOffset, byteLength } = model.bufferViews[model.images[0].bufferView]
  const from = 28 + length + byteOffset
  const { data, info } = await sharp(bytes.subarray(from, from + byteLength))
    .raw()
    .toBuffer({ resolveWithObject: true })
  const texel = (x: number, y: number) => (y * info.width + x) * info.channels
  let covered = 0
  let brightness = 0
  for (let y = info.height * 0.75; y < info.height; y++)
    for (let x = info.width / 2; x < info.width; x++) {
      covered += data[texel(x, y) + 3] ?? 255
      brightness += data[texel(x, y) + 1] ?? 0
    }
  expect(covered).toBe(0)
  expect(brightness / (info.width * info.height * 0.125)).toBeGreaterThan(170)
})
