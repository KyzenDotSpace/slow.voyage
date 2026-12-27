import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { browserExecutable } from '../../scripts/browser'
import { encodeSpot } from '../../src/game/share'
import { productionFixture } from '../../tests/browser/fixture'

const [out = 'x', places = '', looks = 'day,rain,night', at = '700'] = process.argv.slice(2)
const looksOf: Record<string, object> = {
  day: { daylight: 'day', weather: 'clear' },
  rain: { daylight: 'day', weather: 'rain' },
  night: { daylight: 'night', weather: 'clear' },
  winter: { daylight: 'day', weather: 'clear', season: 'winter' },
  sunset: { daylight: 'sunset', weather: 'clear' },
}
await mkdir(out, { recursive: true })
const f = productionFixture()
for (const landscape of places.split(',')) {
    const list = looks.split(',')
    let began = Date.now()
    const settings = {
      landscape,
      quality: 'high',
      season: 'summer',
      volume: 0,
      camera: 'chase',
      ...looksOf[list[0] as string],
    }
    const b = await chromium.launch({ executablePath: browserExecutable(), headless: true })
    const p = await b.newPage({ viewport: { width: 640, height: 360 } })
    const faults: string[] = []
    p.on('pageerror', (e) => faults.push(e.message))
    p.on('console', (m) => m.type() === 'error' && faults.push(m.text().slice(0, 900)))
    await p.addInitScript((s) => {
      localStorage.setItem('slow-voyage-quality-chosen', 'yes')
      localStorage.setItem('slow-voyage-settings', JSON.stringify(s))
      const read = WebGL2RenderingContext.prototype.getParameter
      WebGL2RenderingContext.prototype.getParameter = function (n) {
        return n === 37446 ? 'Discrete graphics' : read.call(this, n)
      }
      Object.defineProperty(navigator, 'hardwareConcurrency', { value: 12 })
      Object.defineProperty(navigator, 'deviceMemory', { value: 16 })
      let st = 7
      ;(window as any).reseed = () => {
        st = 7
      }
      Math.random = () => {
        st = (Math.imul(st, 1664525) + 1013904223) >>> 0
        return st / 4294967296
      }
    }, settings)
    await p.goto(`${f.url}${encodeSpot({ landscape: landscape as never, seed: 20260601 as never, distance: Number(at) })}`)
    try {
      await p.waitForSelector('.intro.is-ready', { timeout: 400000 })
    } catch (e) {
      console.log(landscape, 'NOT READY', faults.slice(0, 3))
      await b.close()
      continue
    }
    const ready = Date.now() - began
    await p.addScriptTag({ content: 'window.__name = (f) => f' })
    await p.evaluate(() => {
      const v = (window as any).voyage
      cancelAnimationFrame(v.frame)
      let inside = false
      const render = v.render.bind(v)
      v.render = (time: number) => {
        inside = true
        try { render(time) } finally { inside = false }
      }
      window.requestAnimationFrame = (f) => (inside ? 0 : Number(setTimeout(() => f(performance.now()), 4)))
      v.easeQuality = () => {}
      v.quality.step = () => null
      ;(window as any).kept = v.drawScene
      v.drawScene = () => {
        v.scene.updateMatrixWorld()
      }
    })
    await p.locator('.intro .primary-button').dispatchEvent('click')
    let now = 1e7
    for (let block = 0; block < 8; block++) {
      const line = await p.evaluate((from) => {
        const v = (window as any).voyage
        let t = from
        for (let i = 0; i < 60; i++) { t += 50; v.travelTo(3000); v.physics.speed = 0; v.render(t) }
        ;(window as any).now = t
        const c = v.traffic
        return JSON.stringify({ ready: c.ready, seen: c.group.visible, asked: v.trafficAsked, hold: c.oncomingHold, cars: c.cars.map((k: any) => Math.round(k.s - v.physics.s) * k.direction), glows: c.beams.filter((b: any) => b.level > 0).length, batch: c.batch && c.batch.instanceCount })
      }, now)
      now += 3000
      console.log(landscape, block, line, faults.length)
      await p.waitForTimeout(400)
    }
    await b.close()
}
process.exit(0)
