import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { start } from '../../scripts/artifacts'
import { browserExecutable } from '../../scripts/browser'
import { option } from '../../scripts/media-capture'
import { defaults } from '../../src/game/world'
const [w = 960, h = 540] = (option('size') ?? '960x540').split('x').map(Number)
await mkdir('.review/lab', { recursive: true })
const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: w, height: h } })
page.setDefaultTimeout(900000)
const errors: string[] = []
page.on('pageerror', (e) => errors.push('page ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 800)) })
const settings = { ...defaults, landscape: (option('landscape') ?? 'jungle') as never, seed: Number(option('seed') ?? 42), weather: (option('weather') ?? 'clear') as never, daylight: (option('daylight') ?? 'day') as never, season: (option('season') ?? 'summer') as never, quality: (option('quality') ?? 'high') as never, camera: (option('camera') ?? 'chase') as never, cinematicAutodrive: false, volume: 0 }
const t = performance.now()
await start(page, option('url') ?? 'http://127.0.0.1:3072/', settings, Number(option('along') ?? 4892))
for (let i = 0; i < Number(option('warm') ?? 20); i++) await page.evaluate(() => (window as any).stage.step(1 / 60))
console.log('ready', ((performance.now() - t) / 1000).toFixed(0), errors)
Bun.serve({ port: Number(option('port')), idleTimeout: 255, async fetch(request) {
  const url = new URL(request.url)
  const code = await request.text()
  errors.length = 0
  try {
    if (url.pathname === '/quit') { setTimeout(async () => { await browser.close(); process.exit() }, 50); return new Response('bye') }
    for (let i = 0; i < Number(url.searchParams.get('steps') ?? 0); i++) await page.evaluate(() => (window as any).stage.step(1 / 60))
    const value = code ? await page.evaluate(`(async()=>{const v=window.voyage,s=window.stage;${code}})()`) : undefined
    const name = url.searchParams.get('shot')
    if (name) {
      const image = (await page.evaluate(() => { const s = (window as any).stage; const v = (window as any).voyage; s.draw(); return v.canvas.toDataURL('image/png').split(',')[1] })) as string
      await Bun.write(`.review/lab/${name}.png`, Buffer.from(image, 'base64'))
    }
    return new Response(JSON.stringify({ value, at: await page.evaluate(() => (window as any).stage.where()), errors }) + '\n')
  } catch (e) { return new Response(String(e).slice(0, 1500) + '\n') }
} })
