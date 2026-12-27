import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { browserExecutable } from '../../scripts/browser'
import { encodeSpot } from '../../src/game/share'
import { productionFixture } from '../../tests/browser/fixture'

const [out = 'x', shots = ''] = process.argv.slice(2)
const at = '700'
const places = 'fjord'
const looks = shots
const lights: Record<string, object> = {
  day: { daylight: 'day', weather: 'clear', season: 'summer' },
  rain: { daylight: 'day', weather: 'rain', season: 'summer' },
  fog: { daylight: 'day', weather: 'fog', season: 'summer' },
  night: { daylight: 'night', weather: 'clear', season: 'summer' },
  dusk: { daylight: 'sunset', weather: 'clear', season: 'summer' },
  winter: { daylight: 'day', weather: 'clear', season: 'winter' },
  autumn: { daylight: 'day', weather: 'clear', season: 'autumn' },
}
const looksOf = new Proxy({} as Record<string, object>, {
  get: (_, shot: string) => {
    const [, look = 'day', seat] = shot.split('-')
    return { ...lights[look], camera: seat ? 'cockpit' : 'chase' }
  },
})
const placeOf = (shot: string) => Number(shot.split('-')[0])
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
    const p = await b.newPage({ viewport: { width: 960, height: 540 } })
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
      const own = Object.getPrototypeOf(v.terrain).update
      v.terrain.update = function (...given) {
        given[1] = 5
        return own.apply(this, given)
      }
      v.quality.step = () => null
      ;(window as any).kept = v.drawScene
      v.drawScene = () => {
        v.scene.updateMatrixWorld()
      }
    })
    await p.locator('.intro .primary-button').dispatchEvent('click')
    let now = 1e7
    for (const look of list) {
    if (look !== list[0])
      await p.evaluate((change) => {
        const v = (window as any).voyage
        v.setSettings({ ...v.settings, ...change })
      }, looksOf[look] as object)
    for (let round = 0; round < 45; round++) {
      now = await p.evaluate(([from, place]) => {
        const v = (window as any).voyage
        ;(window as any).place = place
        v.travelTo((window as any).place)
        ;(window as any).reseed()
        let t = from
        for (let i = 0; i < 10; i++) {
          t += 50
          v.physics.speed = 0
          v.render(t)
        }
        return t
      }, [now, placeOf(look)] as [number, number])
      await p.waitForTimeout(60)
    }
    for (let round = 0; round < 12; round++) {
      now = await p.evaluate(([from, place]) => {
        const v = (window as any).voyage
        const idle = v.drawScene
        v.drawScene = () => {
          v.scene.updateMatrixWorld()
          v.mirrorScene()
        }
        v.travelTo(place)
        let t = from
        for (let i = 0; i < 8; i++) {
          t += 50
          v.physics.speed = 0
          v.render(t)
        }
        v.drawScene = idle
        return t
      }, [now, placeOf(look)] as [number, number])
      await p.waitForTimeout(60)
    }
    const shot = await p.evaluate((from) => {
      const v = (window as any).voyage
      v.travelTo((window as any).place)
      let t = from
      for (let i = 0; i < 40; i++) {
        t += 50
        v.travelTo((window as any).place)
        v.physics.speed = 0
        v.render(t)
      }
      const hidden = [
        v.life?.group,
        v.cast?.group,
        v.traffic?.group,
        v.terrain.birds?.mesh,
        v.precipitation.rain,
        v.precipitation.snow,
        v.effects?.particles.mesh,
      ].filter(Boolean)
      v.terrain.windTime.value = 5
      v.view.motion = 0
      v.scene.traverse((n: any) => {
        const time = n.material?.uniforms?.skyTime
        if (time) time.value = 0
      })
      v.drawScene = (window as any).kept
      const c = v.canvas as HTMLCanvasElement
      const take = () => {
        v.drawScene()
        if (v.cinema) v.cinema.frame = 0
        v.drawScene()
        return c.toDataURL('image/png').split(',')[1]
      }
      const whole = take()
      const was = hidden.map((g: any) => g.visible)
      for (const g of hidden) g.visible = false
      const bare = take()
      hidden.forEach((g: any, i: number) => {
        g.visible = was[i]
      })
      v.drawScene = () => {
        v.scene.updateMatrixWorld()
      }
      const info = v.renderer.info
      return {
        t,
        whole,
        bare,
        s: v.physics.s,
        rebuilding: v.terrain.rebuilding,
        programs: info.programs.length,
        size: [c.width, c.height],
        mirror: [!!v.mirror?.ready, !!v.warmth?.showing, v.water.reflectionStrength.value],
        ultra: !!v.ultra,
        cinema: !!v.cinema,
      }
    }, now)
    const { whole, bare, ...rest } = shot
    await sharp(Buffer.from(whole, 'base64')).png().toFile(`${out}/${look}-whole.png`)
    await sharp(Buffer.from(bare, 'base64')).png().toFile(`${out}/${look}.png`)
    console.log(landscape, look, `ready ${ready} all ${Date.now() - began}`, JSON.stringify(rest), faults.slice(0, 3))
    now = shot.t
    began = Date.now()
    }
    await b.close()
  }
f.stop()
