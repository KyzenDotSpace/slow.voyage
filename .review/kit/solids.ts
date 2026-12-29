import { mkdirSync } from 'node:fs'
import { cheaper, sides } from './sides'

const out = `${import.meta.dir}/out/solids`
const places = [
  { seed: 226, s: 7800 },
  { seed: 56141, s: 11940 },
  { seed: 7, s: 23600 },
]
mkdirSync(out, { recursive: true })

async function collect(side: string) {
  const game = `${import.meta.dir}/work/${side}/src/game`
  const load = (name: string) => import(`${game}/${name}`)
  const blank: unknown = new Proxy(() => blank, {
    get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : blank),
    set: () => true,
    apply: () => blank,
  })
  const idle = () => {}
  const paper = () => ({
    width: 0,
    height: 0,
    style: {},
    getContext: () => blank,
    addEventListener: idle,
    removeEventListener: idle,
  })
  Object.assign(globalThis, { document: { createElement: paper, createElementNS: paper } })
  const THREE = await import('three')
  const { World, defaults } = await load('world')
  const { Terrain } = await load('terrain')
  const { crossingsIn, crossingLayout, crossingWall } = await load('crossings')
  const { groundLayout } = await load('ground-grid')
  const { sceneryLayout } = await load('grove-sowing')
  const { StaticGroup } = await load('static-group')
  const { finished } = await load('steps')
  const { roadCoordinates } = await load('road')
  const result: Record<string, string[]> = {}
  for (const { seed, s } of places) {
    const world = new World({ ...defaults, landscape: 'jungle', seed, quality: 'high' })
    const site = crossingsIn(world, s, 200).find(({ kind }: any) => kind === 'tunnel')
    const terrain = new Terrain(new THREE.Scene(), world, 'high', false)
    if (terrain.boulders) terrain.boulders.failed = false
    const list: string[] = []
    const { back } = crossingLayout.tunnel
    const wall = crossingWall(world, site).offset
    const note = (kind: string, solid: any) => {
      const plain = Object.entries(solid).filter(([, value]) => typeof value !== 'function')
      const at = roadCoordinates(world, solid.x, solid.s)
      const inward = Math.min(at.s - site.start, site.end - at.s)
      const flat =
        kind !== 'soft' && inward > back && inward < back + 9 && Math.abs(at.distance) < wall
      list.push(`${flat ? 'FLAT ' : ''}${kind} ${JSON.stringify(Object.fromEntries(plain))}`)
    }
    const { tileLength, fullRows } = groundLayout
    const first = Math.floor((site.start - 60) / tileLength)
    const last = Math.floor((site.end + 60) / tileLength)
    for (let id = first; id <= last; id++) {
      finished(terrain.buildTile(id, fullRows, new StaticGroup()))
      for (const trunk of terrain.trunks.get(id) ?? []) note(trunk.material ?? 'solid', trunk)
      for (const fence of terrain.fences.get(id) ?? []) list.push(`fence ${JSON.stringify(fence)}`)
      for (const soft of terrain.softs.get(id) ?? []) note('soft', soft)
    }
    const { leaf } = sceneryLayout
    for (let row = Math.floor(site.start / leaf); row <= Math.floor(site.end / leaf); row++) {
      const column = Math.floor(world.road((row + 0.5) * leaf).x / leaf)
      for (const aside of [-1, 0, 1]) {
        const grove = finished(
          terrain.scenery.field.make({ level: 0, column: column + aside, row }),
        )
        for (const trunk of grove.trunks) note(trunk.material ?? 'solid', trunk)
      }
    }
    terrain.dispose()
    result[seed] = list.sort()
  }
  await Bun.write(`${out}/${side}.json`, JSON.stringify(result))
  console.log(
    side,
    Object.entries(result)
      .map(([seed, list]) => `${seed}: ${list.length}`)
      .join(', '),
  )
}

const side = process.argv[2]
if (side) {
  await collect(side)
  process.exit(0)
}
for (const one of sides) {
  const child = Bun.spawn([process.execPath, import.meta.path, one], {
    stdout: 'inherit',
    stderr: 'inherit',
  })
  if (await child.exited) process.exit(1)
}
const read = (one: string): Promise<Record<string, string[]>> =>
  Bun.file(`${out}/${one}.json`).json()
const less = (a: string[], b: string[]) => {
  const left = new Map<string, number>()
  for (const line of b) left.set(line, (left.get(line) ?? 0) + 1)
  return a.filter((line) => {
    const count = left.get(line) ?? 0
    left.set(line, count - 1)
    return count < 1
  })
}
const kinds = (list: string[]) => {
  const count: Record<string, number> = {}
  for (const line of list) {
    const kind = line.replace(/ [{[].*/, '')
    count[kind] = (count[kind] ?? 0) + 1
  }
  return JSON.stringify(count)
}
let failed = false
const hill = await read('hill')
const mouths = await read('mouths')
for (const { seed } of places) {
  const own = hill[seed] ?? []
  const old = mouths[seed] ?? []
  console.log(`${seed}: hill adds ${kinds(less(own, old))}, takes away ${kinds(less(old, own))}`)
  const flat = own.filter((line) => line.startsWith('FLAT'))
  if (flat.length) failed = true
  console.log(
    `${flat.length ? 'FAIL' : 'PASS'} ${seed}: ${flat.length} solids on the flat ground behind the wall`,
  )
}
for (const one of cheaper) {
  const solids = await read(one)
  for (const { seed } of places) {
    const more = less(solids[seed] ?? [], hill[seed] ?? [])
    const gone = less(hill[seed] ?? [], solids[seed] ?? [])
    if (more.length || gone.length) failed = true
    console.log(
      `${more.length || gone.length ? 'FAIL' : 'PASS'} ${one} ${seed}: ${more.length} more and ${gone.length} fewer solids than hill`,
    )
  }
}
process.exit(failed ? 1 : 0)
