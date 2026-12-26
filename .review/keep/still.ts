import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { start } from '../../scripts/artifacts'
import { browserExecutable } from '../../scripts/browser'
import { option } from '../../scripts/media-capture'
import { defaults } from '../../src/game/world'
const [w = 960, h = 540] = (option('size') ?? '960x540').split('x').map(Number)
const out = option('out') ?? '.review/still'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: w, height: h } })
page.on('pageerror', (e) => console.log('page error', e.message))
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 600)) })
const settings = { ...defaults, landscape: (option('landscape') ?? 'jungle') as never, seed: Number(option('seed') ?? 42), weather: (option('weather') ?? 'clear') as never, daylight: (option('daylight') ?? 'day') as never, season: (option('season') ?? 'summer') as never, quality: (option('quality') ?? 'high') as never, camera: (option('camera') ?? 'chase') as never, cinematicAutodrive: false, volume: 0 }
const t = performance.now()
await start(page, option('url') ?? 'http://127.0.0.1:3072/', settings, Number(option('along') ?? 4892))
console.log('ready', ((performance.now() - t) / 1000).toFixed(0))
const steps = Number(option('steps') ?? 1), every = Number(option('every') ?? 30), warm = Number(option('warm') ?? 30)
const ev = option('eval')
for (let i = 0; i < warm; i++) await page.evaluate(() => (window as any).stage.step(1 / 60))
if (ev) console.log(await page.evaluate(ev))
for (let n = 0; n < steps; n++) {
  if (n) for (let i = 0; i < every; i++) await page.evaluate(() => (window as any).stage.step(1 / 60))
  const image = (await page.evaluate(() => { const s = (window as any).stage; const v = (window as any).voyage; s.draw(); v.renderer.getContext().finish(); return v.canvas.toDataURL('image/png').split(',')[1] })) as string
  await Bun.write(`${out}/${option('name') ?? 'still'}-${n}.png`, Buffer.from(image, 'base64'))
  console.log(n, JSON.stringify(await page.evaluate(() => (window as any).stage.where())), ((performance.now() - t) / 1000).toFixed(0))
}
await browser.close()
