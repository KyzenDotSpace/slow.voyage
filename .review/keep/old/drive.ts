import { mkdirSync } from 'node:fs'
import { open, rig } from './lab'
const builds = (process.argv[2] ?? '18,23').split(',')
const lands = (process.argv[3] ?? 'forest,jungle,fjord').split(',')
const lanes = Number(process.argv[4] ?? 3)
const from = Number(process.argv[5] ?? 1000)
const queue = lands.flatMap((landscape) => builds.map((build) => ({ landscape, build })))
await Promise.all(Array.from({ length: lanes }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const began = Date.now()
    try {
      const folder = `.review/shots/drive/${job.landscape}-${from}-${job.build}`
      mkdirSync(folder, { recursive: true })
      const lab = await open({ build: job.build, settings: { landscape: job.landscape }, width: 960, height: 540 })
      await rig(lab.page, 'start')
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
