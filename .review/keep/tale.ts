import { installFirstDraws, watchFirstDraws } from '../../scripts/first-draws-page'
import { openDriveLab } from '../../scripts/stream-steps'
const [root, landscape] = process.argv.slice(2)
const tale = await openDriveLab(
  { root, landscape: landscape as never, season: 'summer', settings: { quality: 'high', daylight: 'day', weather: 'clear' } },
  async (page) => {
    await page.addInitScript(installFirstDraws)
    await page.addInitScript(() => {
      let held: any
      const tale: string[] = []
      Reflect.set(window, 'tale', tale)
      const at = () => { const l = Reflect.get(window, 'firstDraws'); return `${l.phase} ${l.frame}` }
      Object.defineProperty(window, 'voyage', { configurable: true, get: () => held, set: (v) => {
        held = v
        let stage = '', ready = false, calm = 0
        setInterval(() => { const w = v.warmth; if (w && w.stage !== stage) { stage = w.stage; tale.push(`${at()} STAGE ${stage}`) } if (!ready && v.mirror?.ready) { ready = true; tale.push(`${at()} MIRROR ready`) } }, 0)
        const wrap = (on: any, name: string) => {
          const native = on[name]
          if (!native) return
          on[name] = function (...a: any[]) {
            const id = `${name} ${a[0]?.name ?? ''}/${a[0]?.children?.length ?? ''}`
            tale.push(`${at()} > ${id}`)
            const r = native.apply(this, a)
            if (r?.then) r.then(() => tale.push(`${at()} < ${id}`))
            return r
          }
        }
        for (const n of ['fetchTraffic','requestTraffic','compileAside','compileShadows','drawInSlices','readyInSlices','warmBikes','warmCabins','warmLowered']) if (n !== 'requestTraffic') wrap(v, n)
        const t = setInterval(() => { if (v.traffic) { clearInterval(t); wrap(v.traffic, 'load'); wrap(v.traffic, 'reveal') } }, 1)
        if (v.traffic) { wrap(v.traffic, 'load'); wrap(v.traffic, 'reveal') }
      } })
    })
  },
  async (page) => { await page.evaluate(watchFirstDraws, { frames: 200, waiting: 30, speed: 50, clock: (process.argv[4] ?? 'still') as 'still' }); return page.evaluate(() => Reflect.get(window, 'tale')) },
)
console.log((tale as string[]).join('\n'))
process.exit(0)
