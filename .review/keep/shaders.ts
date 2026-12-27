import { chromium } from 'playwright-core'
import { browserExecutable } from '../../scripts/browser'
const [url, out, list, weather = 'clear', daylight = 'day'] = process.argv.slice(2) as string[]
const { defaults } = await import('../../src/game/world')
const one = async (landscape: string) => {
  const browser = await chromium.launch({ executablePath: browserExecutable(), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] })
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
  page.on('pageerror', (error) => console.log('page error', error.message))
  await page.addInitScript(() => {
    const kept: Record<string, { v: string; f: string; name: string }> = {}
    Reflect.set(window, 'kept', kept)
    const P = WebGL2RenderingContext.prototype
    const { linkProgram, getParameter } = P
    P.getParameter = function (name: number) { return name === 37446 ? 'Discrete graphics' : getParameter.call(this, name) }
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 12 })
    Object.defineProperty(navigator, 'deviceMemory', { value: 16 })
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements'] as const) Reflect.set(P, name, () => {})
    P.linkProgram = function (program) {
      const [a, b] = this.getAttachedShaders(program) ?? []
      const v = (a && this.getShaderSource(a)) ?? '', f = (b && this.getShaderSource(b)) ?? ''
      const name = /#define SHADER_NAME (\S+)/.exec(f + v)?.[1] ?? ''
      kept[v + '\u0000' + f] = { v, f, name }
      linkProgram.call(this, program)
    }
  })
  await page.addInitScript((value) => { localStorage.setItem('slow-voyage-settings', JSON.stringify(value)); localStorage.setItem('slow-voyage-quality-chosen', 'yes') }, { ...defaults, landscape, weather, daylight, quality: 'high', camera: 'chase', cinematicAutodrive: false, volume: 0 })
  await page.goto(`${url}#${landscape}-42@1500.0`)
  await page.waitForSelector('.intro.is-ready', { timeout: 900000 })
  await page.waitForTimeout(8000)
  const kept = await page.evaluate(() => Object.values(Reflect.get(window, 'kept') as object))
  await Bun.write(`${out}/${landscape}.json`, JSON.stringify(kept))
  console.log(landscape, kept.length)
  await browser.close()
}
await Promise.all(list!.split(',').map(one))
process.exit(0)
