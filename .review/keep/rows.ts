import { existsSync, mkdirSync } from 'node:fs'
import { open, rig } from './lab'
const builds = (process.argv[2] ?? 'm24,m28').split(',')
const only = new RegExp(process.argv[3] ?? '.')
const lanes = Number(process.argv[4] ?? 4)
const from = Number(process.argv[5] ?? 2032)
const day = { daylight: 'day', weather: 'clear' }
const sets = [
  ...['alpine', 'fjord', 'highlands', 'canyon', 'desert'].map((landscape) => ({ landscape, light: 'day', look: day })),
  ...['forest', 'jungle'].flatMap((landscape) => [
    { landscape, light: 'night', look: { daylight: 'night', weather: 'clear' } },
    { landscape, light: 'rain', look: { daylight: 'day', weather: 'rain' } },
  ]),
]
const queue = sets.filter((set) => only.test(`${set.landscape}-${set.light}`)).flatMap((set) => builds.map((build) => ({ ...set, build })))
await Promise.all(Array.from({ length: lanes }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const began = Date.now()
    try {
      const folder = `.review/shots/rows/${job.landscape}-${job.light}-${from}-${job.build}`
      if (existsSync(`${folder}/59.png`)) continue
      mkdirSync(folder, { recursive: true })
      const lab = await open({ build: job.build, settings: { landscape: job.landscape, ...job.look }, width: 960, height: 540 })
      await rig(lab.page, 'start')
      if (job.light === 'night') await lab.page.evaluate(() => { (window as any).voyage.signals.headlights = 'high' })
      await rig(lab.page, 'go', from - 140, 27.78)
      await lab.page.evaluate(() => { const v = (window as any).voyage; const step = v.physics.update.bind(v.physics); v.physics.update = (...a: unknown[]) => { v.physics.speed = 27.78; return step(...a) } })
      for (let guard = 0; guard < 1200; guard++) {
        await rig(lab.page, 'skip', 1)
        if ((await rig<{ s: number }>(lab.page, 'where')).s > from + 4) break
      }
      await rig(lab.page, 'run', 6)
      const places: object[] = []
      for (let frame = 0; frame < 60; frame++) {
        const picture = await rig<string>(lab.page, 'shot')
        await Bun.write(`${folder}/${String(frame).padStart(2, '0')}.png`, Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64'))
        places.push(await rig<object>(lab.page, 'where'))
        await Bun.write(`${folder}/places.json`, JSON.stringify(places))
      }
      await lab.close()
      console.log(job.landscape, job.build, Math.round((Date.now() - began) / 1000), JSON.stringify(places[0]), JSON.stringify(places[59]))
    } catch (error) { console.log('FAILED', JSON.stringify(job), String(error).slice(0, 400)) }
  }
}))
process.exit(0)
