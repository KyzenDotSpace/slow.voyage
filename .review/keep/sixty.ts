import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'
import { changedRegions, stillAhead } from '../../scripts/artifact-regions'
import { open, option } from './common'
const out = option('out') ?? '.review/sixty'
await mkdir(out, { recursive: true })
const { browser, page } = await open()
const t = performance.now()
const size = { width: 480, height: 270 }
const step = (n: number) => page.evaluate((n) => { const w = window as any; for (let i = 0; i < n; i++) { w.voyage.physics.speed = 100 / 3.6; w.stage.step(1 / 60) } }, n)
for (let i = 0; i < Number(option('warm') ?? 120); i += 5) await step(5)
const probe = async () => { const { image, far, passed } = await page.evaluate(() => (window as any).stage.probe()); const m = new Uint8Array(Buffer.from(far, 'base64')); return { image: new Uint8Array(Buffer.from(image, 'base64')), metres: new Uint16Array(m.buffer), passed } }
const raws: Buffer[] = [], pops: object[] = [], light: number[] = [], places: number[] = []
let width = 0, height = 0
for (let frame = 0; frame < 60; frame++) {
  await page.evaluate(() => (window as any).stage.hold())
  const before = await probe()
  const png = Buffer.from(await page.evaluate(() => { const w = window as any; w.stage.draw(); return w.voyage.canvas.toDataURL('image/png').split(',')[1] }), 'base64')
  if (frame % 10 === 0 || frame === 59) await Bun.write(`${out}/${String(frame).padStart(2, '0')}.png`, png)
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  width = info.width; height = info.height
  raws.push(data); light.push(data.reduce((a, b) => a + b, 0) / data.length)
  places.push(await page.evaluate(() => (window as any).voyage.physics.s))
  await step(1)
  const after = await probe()
  for (const region of changedRegions(before.image, stillAhead(before, after), size.width, size.height)) pops.push({ frame, ...region })
}
let flashes = 0; const cells: object[] = []
const cell = 16
for (let n = 1; n < 59; n++) for (let y = 0; y + cell <= height; y += cell) for (let x = 0; x + cell <= width; x += cell) {
  const mean = (raw: Buffer) => { let sum = 0; for (let j = 0; j < cell; j++) for (let i = 0; i < cell * 3; i++) sum += raw[((y + j) * width + x) * 3 + i]!; return sum / (cell * cell * 3) }
  const [a, b, c] = [mean(raws[n - 1]!), mean(raws[n]!), mean(raws[n + 1]!)]
  if ((b - a) * (b - c) > 0 && Math.min(Math.abs(b - a), Math.abs(b - c)) > 20) { flashes++; cells.push({ n, x, y, a, b, c }) }
}
const jumps = light.slice(1).map((v, i) => Math.abs(v - light[i]!))
const line = { landscape: option('landscape'), weather: option('weather'), from: places[0], to: places[59], pops: pops.length, flashes, brightestJump: Math.max(...jumps) }
await Bun.write(`${out}/report.json`, JSON.stringify({ line, pops, cells, light }, null, 1))
console.log(JSON.stringify(line), ((performance.now() - t) / 1000).toFixed(0))
await browser.close(); process.exit(0)
