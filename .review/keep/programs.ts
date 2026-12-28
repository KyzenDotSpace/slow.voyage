import { chromium } from 'playwright-core'
import { installFrameLab, openFrameLab } from '../../scripts/frame-cpu-page'
import { serve, trees } from './lab'
const [builds, lands, next = '', secs = '40'] = process.argv.slice(2) as string[]
const jobs = (lands as string).split(',').flatMap((landscape) => (builds as string).split(',').map((build) => ({ landscape, build })))
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const server = serve(`${trees}/${job.build}/dist/client`)
    const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] })
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })).newPage()
    page.setDefaultTimeout(1800000)
    await page.addInitScript((value) => { localStorage.setItem('slow-voyage-settings', JSON.stringify(value)); localStorage.setItem('slow-voyage-quality-chosen', 'yes') }, { quality: 'high', camera: 'chase', daylight: 'day', weather: 'clear', landscape: job.landscape, cinematicAutodrive: false, autodriveMode: 'full' })
    await page.addInitScript(installFrameLab, { proof: 0, dump: -1, garbage: false, drawn: false, reflections: {} })
    await page.addInitScript(() => {
      const native = HTMLCanvasElement.prototype.getContext as any
      const seen = new WeakSet()
      const w = window as any
      w.links = []
      w.stage = 'start'
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: any[]) {
        const gl = native.apply(this, a)
        if (!gl || !String(a[0]).startsWith('webgl') || seen.has(gl)) return gl
        seen.add(gl)
        const source = gl.shaderSource, attach = gl.attachShader, link = gl.linkProgram, drop = gl.deleteProgram
        const text = new Map(), parts = new Map(), live = new Map()
        gl.shaderSource = (s: any, t: string) => { text.set(s, t); return source.call(gl, s, t) }
        gl.attachShader = (p: any, s: any) => { parts.set(p, (parts.get(p) ?? '') + text.get(s)); return attach.call(gl, p, s) }
        gl.linkProgram = (p: any) => {
          const t = parts.get(p) as string
          const name = /#define SHADER_NAME (.*)/.exec(t)?.[1] ?? '?'
          const type = /#define SHADER_TYPE (.*)/.exec(t)?.[1] ?? '?'
          const kind = [name, type, /USE_INSTANCING\b/.test(t) && 'inst', /USE_SHADOWMAP\b/.test(t) && 'shadow'].filter(Boolean).join(' ')
          const plain = t.replace(/^#define SHADER_NAME.*$/gm, '')
          let h = 7
          for (let i = 0; i < plain.length; i++) h = Math.imul(h ^ plain.charCodeAt(i), 0x5bd1e995) ^ (h >>> 15)
          const entry = { stage: w.stage, frame: w.frame ?? 0, kind, hash: h, length: plain.length, twice: live.has(h) }
          live.set(h, (live.get(h) ?? 0) + 1)
          parts.set(p, t)
          p.h = h
          w.links.push(entry)
          return link.call(gl, p)
        }
        gl.deleteProgram = (p: any) => { const n = (live.get(p?.h) ?? 0) - 1; if (n > 0) live.set(p.h, n); else live.delete(p?.h); return drop.call(gl, p) }
        return gl
      } as any
    })
    await page.goto(`${server.url}#${job.landscape}-42@0.0`)
    await page.evaluate(openFrameLab)
    const run = (stage: string, set: object | null, frames: number) => page.evaluate(async ([stage, set, frames]) => {
      const w = window as any
      const v = w.voyage
      if (stage === 'drive') { w.frameLab.seed = 20240607; (document.querySelector('.intro .primary-button') as HTMLButtonElement)?.click(); await w.frameLab.pump(); v.setAssistance('full') }
      w.stage = stage
      if (set) v.setSettings({ ...v.settings, ...(set as object) })
      for (let i = 0; i < (frames as number); i++) { w.frame = i; if (stage.includes('drive')) v.physics.speed = 40; await w.frameLab.pump() }
      const all = w.links.filter((l: any) => l.stage === stage)
      return { built: all.length, live: v.renderer.info.programs.length, twice: w.links.filter((l: any) => l.twice && l.stage === stage).map((l: any) => `${l.kind}@${l.frame}`), list: all.map((l: any) => `${l.kind}@${l.frame}`), errors: w.frameLab.errors.slice(0, 3) }
    }, [stage, set, frames] as const)
    const say = (r: any, stage: string) => console.log(job!.landscape, job!.build, stage, 'built', r.built, 'live', r.live, 'twice', JSON.stringify(r.twice), stage === 'start' ? '' : JSON.stringify(r.list), r.errors.length ? r.errors : '')
    const first = await page.evaluate(() => { const w = window as any; return { built: w.links.length, live: w.voyage.renderer.info.programs.length, twice: w.links.filter((l: any) => l.twice).map((l: any) => l.kind), list: [], errors: [] } })
    say(first, 'start')
    const n = Number(secs) * 60
    say(await run('drive', null, n), 'drive')
    for (const [name, set] of [['drive night', { daylight: 'night' }], ['drive rain', { daylight: 'day', weather: 'rain' }]] as const) say(await run(name, set, 300), name)
    for (const land of next.split('+').filter(Boolean)) say(await run(`change drive ${land}`, { landscape: land, weather: 'clear' }, n), `change ${land}`)
    await browser.close()
    server.stop(true)
  }
}))
process.exit(0)
