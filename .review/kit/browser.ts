import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'

const { BROWSER_EXECUTABLE } = process.env
const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome']

function executable() {
  if (BROWSER_EXECUTABLE) return Bun.which(BROWSER_EXECUTABLE) ?? undefined
  for (const name of names) {
    const found = Bun.which(name)
    if (found) return found
  }
}

export const settings = {
  quality: 'high',
  volume: 0,
  life: 'none',
  weather: 'clear',
  camera: 'chase',
  season: 'summer',
  daylight: 'day',
  roadWidth: 'normal',
  vehicle: 'touring',
  traffic: 'off',
  rocks: true,
}

function hideSoftware() {
  const { getParameter, getExtension } = WebGL2RenderingContext.prototype
  WebGL2RenderingContext.prototype.getParameter = function (name) {
    const value = getParameter.call(this, name)
    return name === 0x9246 && /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(value)
      ? 'Test graphics card'
      : value
  }
  WebGL2RenderingContext.prototype.getExtension = function (name: string) {
    return name.startsWith('EXT_disjoint_timer_query') ? null : getExtension.call(this, name)
  } as typeof getExtension
}

export async function openPage(width: number, height: number) {
  const browser = await chromium.launch({
    executablePath: executable(),
    headless: true,
    args: ['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  page.setDefaultTimeout(600000)
  page.on('pageerror', (error) => console.log('page error', error.message.slice(0, 200)))
  await page.addInitScript(hideSoftware)
  return { browser, page }
}

if (import.meta.main) {
  const path = executable() ?? chromium.executablePath()
  if (!existsSync(path)) {
    console.log('no browser found')
    process.exit(1)
  }
  console.log('browser found')
}
