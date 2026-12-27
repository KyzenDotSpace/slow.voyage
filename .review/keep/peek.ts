import { openDriveLab } from '../../scripts/stream-steps'
import { driveStream } from '../../scripts/stream-steps-page'
const [landscape, seconds, speed = '250', season = 'summer'] = process.argv.slice(2)
await openDriveLab({ root: '.review/after/client', landscape, season, roomy: true } as never, async () => {}, async (page) => {
  await page.evaluate(() => {
    const w = window as any, now = w.frameLab.realNow, out: string[] = (w.peeked = []); let n = 0
    const pump = w.frameLab.pump; w.frameLab.pump = function () { n++; return pump.call(this) }
    const trees = w.voyage.terrain.trees
    for (const name of ['close', 'vacate', 'place', 'sortSeats', 'send', 'grow', 'open']) {
      const native = Object.getPrototypeOf(trees)[name]
      trees[name] = function (pool: any, b: any) {
        const free = pool.free?.length, owners = pool.owners?.length
        const t = now(); const r = native.apply(this, arguments); const d = now() - t
        if (d > 1.5) out.push(`${n - 62} ${name} ${d.toFixed(1)} ${pool.mesh?.name} free ${free} owners ${owners} arg ${typeof b === 'number' ? b : ''}`)
        return r
      }
    }
    const work = w.voyage.terrain.scenery.field, base = Object.getPrototypeOf(work)
    const native = base.work
    let steps = 0; const gen = Object.getPrototypeOf(Object.getPrototypeOf((function* () {})())); const next = gen.next
    gen.next = function () { steps++; return next.apply(this, arguments) }
    work.work = function () { steps = 0; const t = now(); const r = native.apply(this, arguments); const d = now() - t; if (d > 6) out.push(`${n - 62} work ${d.toFixed(1)} steps ${steps}`); return r }
  })
  await page.evaluate(driveStream, { frames: Number(seconds) * 60, warm: 60, speed: Number(speed) / 3.6, clock: 'still', hashes: false, bare: false } as never)
  console.log((await page.evaluate(() => (window as any).peeked)).join('\n'))
})
process.exit(0)
