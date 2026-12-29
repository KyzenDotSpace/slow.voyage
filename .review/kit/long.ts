import { existsSync, mkdirSync } from 'node:fs'
import { openGame, out, paint, run, settle, sides } from './game'

const [land = 'canyon', kilometres = '6', only] = process.argv.slice(2)
const length = Number(kilometres) * 1000
const from = 1000
const speed = 30
mkdirSync(`${out}/long`, { recursive: true })

function weave([from, speed]: readonly [number, number]) {
  const shared = window as any
  const { voyage } = shared
  const edge = voyage.world.roadway.halfWidth + 4
  voyage.physics.trunks = () => []
  shared.start(from, {
    speed,
    offsetAt: (s: number) => edge * Math.sin(((s - from) / 160) * Math.PI * 2),
  })
}

function count() {
  const { voyage, marks } = window as any
  const { skids, effects, renderer, physics } = voyage
  const { attributes, drawRange } = skids.mesh.geometry
  const bytes = Object.values(attributes).reduce(
    (sum: number, one: any) => sum + one.array.byteLength,
    0,
  )
  const heights = marks.heights.map(Math.abs).sort((a: number, b: number) => a - b)
  return {
    s: Math.round(physics.s),
    nudged: (window as any).nudged ?? 0,
    earth: marks.earth,
    tarmac: marks.tarmac,
    earthOnRoad: marks.earthOnRoad,
    most: +(heights.at(-1) ?? 0).toFixed(3),
    usual: +(heights[Math.floor(heights.length * 0.99)] ?? 0).toFixed(3),
    worst: marks.worst,
    drawnMarks: drawRange.count / 6,
    markBytes: bytes as number,
    puffs: effects.particles.capacity,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
  }
}

type Row = ReturnType<typeof count> & { heap: number }

for (const side of sides) {
  const file = `${out}/long/${land}-${side}.json`
  if (existsSync(file) || (only && only !== side)) continue
  const { page, close } = await openGame(
    side,
    { land, at: from, offset: 0 },
    { width: 640, height: 360 },
  )
  const tools = await page.context().newCDPSession(page)
  await page.evaluate(weave, [from, speed] as const)
  await settle(page)
  await paint(page, 'nothing')
  await page.evaluate(weave, [from, speed] as const)
  const rows: Row[] = []
  for (let part = 0; part < length / 500; part++) {
    await run(page, Math.round((500 / speed / 16) * 1000), 8)
    await tools.send('HeapProfiler.collectGarbage')
    const { usedSize } = await tools.send('Runtime.getHeapUsage')
    const row = { ...(await page.evaluate(count)), heap: +(usedSize / 1048576).toFixed(1) }
    rows.push(row)
    const { worst, ...shown } = row
    console.log(land, side, JSON.stringify(shown))
  }
  await close()
  await Bun.write(file, JSON.stringify(rows))
}

if (only) process.exit(0)
const [before, after] = await Promise.all(
  sides.map((side): Promise<Row[]> => Bun.file(`${out}/long/${land}-${side}.json`).json()),
)
const last = after!.at(-1)!
const verdict = (good: boolean, text: string) => console.log(good ? 'PASS' : 'FAIL', land, text)
const middle = (rows: Row[]) => {
  const half = rows.slice(Math.floor(rows.length / 2)).map(({ heap }) => heap)
  return half.sort((a, b) => a - b)[Math.floor(half.length / 2)]!
}
verdict(last.earth > 0, `earth tracks were laid: ${last.earth}, before ${before!.at(-1)!.earth}`)
verdict(last.earthOnRoad === 0, `earth tracks on the road: ${last.earthOnRoad}`)
verdict(
  after!.every(
    ({ drawnMarks, markBytes }) => drawnMarks <= 2400 && markBytes === after![0]!.markBytes,
  ),
  `at most ${Math.max(...after!.map(({ drawnMarks }) => drawnMarks))} track pieces, ${last.markBytes} bytes all the way`,
)
verdict(last.puffs === before!.at(-1)!.puffs, `room for dust ${last.puffs}`)
verdict(
  middle(after!) - middle(before!) <= 5,
  `heap in the second half ${middle(before!)} MB before, ${middle(after!)} MB after`,
)
console.log(
  last.worst.length ? 'LOOK' : 'PASS',
  land,
  `distance between track and ground: 99 of 100 under ${last.usual} m, most ${last.most} m`,
  JSON.stringify(last.worst.slice(0, 5)),
)
process.exit(0)
