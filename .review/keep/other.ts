import { openDriveLab, unpackLog } from '../../scripts/stream-steps'
import { driveStream } from '../../scripts/stream-steps-page'
const events: any[] = []
const [landscape, seconds] = process.argv.slice(2)
await openDriveLab({ root: '.review/after/client', landscape, season: 'summer', roomy: true } as never, async () => {}, async (page, context) => {
  const client = await (context as any).browser().newBrowserCDPSession()
  client.on('Tracing.dataCollected', ({ value }: any) => { for (const e of value) events.push(e) })
  await client.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['*', 'disabled-by-default-v8.gc', 'disabled-by-default-v8.compile', 'blink_gc','disabled-by-default-blink_gc'], excludedCategories: [] } } as never)
  const r: any = await page.evaluate(driveStream, { frames: Number(seconds) * 60, warm: 60, speed: 250 / 3.6, clock: 'still', hashes: false, bare: false, every: true } as never)
  const done = new Promise((resolve) => client.once('Tracing.tracingComplete', resolve))
  await client.send('Tracing.end'); await done
  const mark = events.find((e) => e.name === 'drive'); const log = unpackLog(r.packed)
  const long = r.noticed.filter((n: any) => log.spent[n.index]! > 1500).sort((a: any, b: any) => log.spent[b.index]! - log.spent[a.index]!)
  const main = events.filter((e) => e.tid === mark.tid && e.pid === mark.pid && e.ph === 'X' && e.dur > 300 && e.ts > mark.ts && !/RunTask|RunMicro|FunctionCall|RunNormal|ThreadController|SequenceManager|TaskGraph|V8\.Execute|Evaluate|v8\.callFunction/.test(e.name))
  const why: Record<string, number> = {}
  for (const n of long) {
    const from = mark.ts + n.began * 1000, to = from + n.whole * 1000
    const inside = main.filter((e) => e.ts >= from - 50 && e.ts + e.dur <= to + 50).map((e) => `${e.name} ${(e.dur / 1000).toFixed(1)}`)
    for (const s of new Set(inside.map((s) => s.split(' ')[0]!))) why[s] = (why[s] ?? 0) + 1
    if (long.indexOf(n) < 40 || !inside.length) console.log((log.spent[n.index]! / 1000).toFixed(1), r.names[log.names[n.index]!], log.frames[n.index], inside.slice(0, 5).join(', '))
  }
  console.log(why)
})
process.exit(0)
