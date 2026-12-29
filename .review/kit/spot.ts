import { openGame, paint, run, settle, type Side } from './game'

const [land = 'canyon', at = '14502', side = 'after', from = '14300'] = process.argv.slice(2)
const { page, close } = await openGame(
  side as Side,
  { land, at: Number(from), offset: 0 },
  { width: 640, height: 360 },
)
const weave = (begin: number) => {
  const shared = window as any
  const { voyage } = shared
  const edge = voyage.world.roadway.halfWidth + 4
  voyage.physics.trunks = () => []
  shared.start(begin, {
    speed: 30,
    offsetAt: (s: number) => edge * Math.sin(((s - 1000) / 160) * Math.PI * 2),
  })
}
await page.evaluate(weave, Number(from))
await settle(page)
await paint(page, 'nothing')
await page.evaluate(weave, Number(from))
await page.evaluate((middle) => {
  const shared = window as any
  const { voyage, marks } = shared
  const { skids, world } = voyage
  shared.log = []
  const trace = skids.trace
  skids.trace = (wheel: number, ...rest: any[]) => {
    const before = marks.worst.length
    const written = trace(wheel, ...rest)
    const one = voyage.physics.suspension.wheels[wheel]
    if (Math.abs(one.s - middle) < 8) {
      const under = world.surface(one.x, one.s)
      shared.log.push({
        wheel,
        written,
        bad: marks.worst.length - before,
        x: +one.x.toFixed(2),
        s: +one.s.toFixed(2),
        seen: +one.ground.toFixed(3),
        under: +under.height.toFixed(3),
        lift: +one.lift.toFixed(3),
        lean: [+one.slopeX.toFixed(2), +one.slopeS.toFixed(2)],
        alpha: +(rest[6] ?? 0).toFixed(3),
        nudged: shared.nudged,
      })
    }
    return written
  }
}, Number(at))
await run(page, Math.round(((Number(at) + 40 - Number(from)) / 30 / 16) * 1000), 1)
for (const row of await page.evaluate(() => (window as any).log)) console.log(JSON.stringify(row))
console.log(JSON.stringify(await page.evaluate(() => (window as any).marks.worst)))
await close()
process.exit(0)
