import { chromium } from 'playwright-core'
import { start } from '../../scripts/artifacts'
import { browserExecutable } from '../../scripts/browser'
import { option } from '../../scripts/media-capture'
import { defaults } from '../../src/game/world'
export async function open() {
  const [w = 960, h = 540] = (option('size') ?? '960x540').split('x').map(Number)
  const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  page.setDefaultTimeout(900000)
  page.on('pageerror', (e) => console.log('page error', e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /GL_|WebGL/.test(m.text())) console.log('console', m.text().slice(0, 300)) })
  const pick = (name: string, other: string) => (option(name) ?? other) as never
  const settings = { ...defaults, landscape: pick('landscape', 'jungle'), seed: Number(option('seed') ?? 42), weather: pick('weather', 'clear'), daylight: pick('daylight', 'day'), season: pick('season', 'summer'), quality: pick('quality', 'high'), camera: pick('camera', 'chase'), cinematicAutodrive: false, volume: 0 }
  await start(page, option('url') ?? '', settings, Number(option('along') ?? 400))
  return { browser, page }
}
export { option }
