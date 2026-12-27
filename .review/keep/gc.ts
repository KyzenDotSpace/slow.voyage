import { openDriveLab } from '../../scripts/stream-steps'
import { driveStream } from '../../scripts/stream-steps-page'
const [root, landscape, seconds, speed, clock, season] = process.argv.slice(2)
const warm = 60
const events: any[] = []
const result = await openDriveLab({ root, landscape, season, roomy: process.argv[8] === "roomy" } as never, async () => {}, async (page, context) => {
  const client = await (context as any).browser().newBrowserCDPSession()
  client.on('Tracing.dataCollected', ({ value }: any) => { for (const e of value) if (/GC|user_timing/.test(e.cat + e.name) && /^(MinorGC|MajorGC|V8\.GC|frame )/.test(e.name)) events.push(e) })
  await client.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'v8', 'blink.user_timing', 'disabled-by-default-v8.gc'], excludedCategories: ['*'] } } as never)
  await page.evaluate(() => {
    const lab = (window as any).frameLab; const pump = lab.pump; let n = 0
    lab.pump = function () { performance.mark(`frame ${n++}`); return pump.call(this) }
  })
  const result = await page.evaluate(driveStream, { frames: Number(seconds) * 60, warm, speed: Number(speed) / 3.6, clock, hashes: false, bare: false, parts: true, every: process.argv[9] === "every" } as never)
  const done = new Promise((resolve) => client.once('Tracing.tracingComplete', resolve))
  await client.send('Tracing.end'); await done
  return result as any
})
const marks = events.filter((e) => e.name.startsWith('frame ')).sort((a, b) => a.ts - b.ts)
const main = marks[0].tid
const starts = marks.map((m) => m.ts)
const gc = new Array(result.frames.length).fill(0)
const kinds: Record<string, number[]> = {}
const open: any[] = []
const spans: [number, number, string][] = []
for (const e of events.filter((e) => e.tid === main && /^(MinorGC|MajorGC)$/.test(e.name)).sort((a, b) => a.ts - b.ts)) {
  if (e.ph === 'X') spans.push([e.ts, e.ts + e.dur, e.name])
  else if (e.ph === 'B') open.push(e)
  else if (e.ph === 'E') { const b = open.pop(); if (b) spans.push([b.ts, e.ts, e.name]) }
}
for (const [a, b, name] of spans) {
  let i = starts.findIndex((s) => s > a) - 1
  if (i < 0) continue
  i -= 1 + warm
  if (i < 0 || i >= gc.length) continue
  gc[i] += (b - a) / 1000; (kinds[name] ??= []).push((b - a) / 1000)
}
const f = result.frames as number[]
const net = f.map((v, i) => v - gc[i])
const q = (l: number[], p: number) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))]!.toFixed(1)
const line = (l: number[]) => `p50 ${q(l, .5)} p99 ${q(l, .99)} p99.9 ${q(l, .999)} max ${q(l, 1)}`
console.log(root, landscape, season ?? '', '| frame', line(f), '| without collections', line(net))
for (const [k, l] of Object.entries(kinds)) console.log('  ', k, l.length, 'sum', l.reduce((a, b) => a + b, 0).toFixed(0), 'ms', line(l), 'over 4 ms', l.filter((v) => v > 4).length)
const top = net.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 8)
for (const [v, i] of top) console.log(`   ${i}: ${v.toFixed(1)} + ${gc[i].toFixed(1)}  ` + Object.entries(result.own as Record<string, number[]>).map(([k, l]) => [k, l[i]!] as const).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '))
await Bun.write(`.review/gc/${root!.split('/').at(-2)}-${landscape}-${season ?? 's'}-${speed}-${clock}-${process.pid}.json`, JSON.stringify({ frames: f, gc, own: result.own, kinds }))
process.exit(0)
