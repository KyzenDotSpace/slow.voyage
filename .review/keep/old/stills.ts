import { existsSync } from 'node:fs'
import { open, rig, save } from './lab'
const out = '.review/shots/stills'
const lights = { day: { daylight: 'day', weather: 'clear' }, sunset: { daylight: 'sunset', weather: 'clear' }, night: { daylight: 'night', weather: 'clear' }, rain: { daylight: 'day', weather: 'rain' } } as const
type Light = keyof typeof lights
const all: Light[] = ['day', 'sunset', 'night', 'rain']
const sets = [
  ...['forest', 'jungle', 'alpine', 'fjord'].map((landscape) => ({ landscape, quality: 'high', lit: all })),
  ...['highlands', 'desert', 'canyon'].map((landscape) => ({ landscape, quality: 'high', lit: ['day'] as Light[] })),
  ...['low', 'ultra'].flatMap((quality) => ['forest', 'jungle'].map((landscape) => ({ landscape, quality, lit: all }))),
]
const builds = (process.argv[2] ?? '18,23').split(',')
const only = new RegExp(process.argv[3] ?? '.')
const lanes = Number(process.argv[4] ?? 3)
const queue = sets.flatMap((set) => builds.map((build) => ({ ...set, build }))).filter((j) => only.test(`${j.landscape}-${j.quality}`))
await Promise.all(Array.from({ length: lanes }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const began = Date.now()
    const base = (light: string, camera: string) => `${out}/${job.landscape}-${light}-${camera}-${job.quality}-${job.build}`
    if (job.lit.every((light) => existsSync(`${base(light, 'cockpit')}.png`))) continue
    try {
      const lab = await open({ build: job.build, settings: { landscape: job.landscape, quality: job.quality } })
      await rig(lab.page, 'start')
      for (const [index, light] of job.lit.entries()) {
        await rig(lab.page, 'set', { ...lights[light], camera: 'chase' })
        await rig(lab.page, 'go', 500 + index * 900)
        await rig(lab.page, 'skip', 180)
        for (const camera of ['chase', 'cockpit']) {
          await rig(lab.page, 'set', { camera })
          await rig(lab.page, 'skip', 10)
          await rig(lab.page, 'run', 5)
          await save(lab.page, `${base(light, camera)}.png`)
          const where = await rig<object>(lab.page, 'where')
          await Bun.write(`${base(light, camera)}.json`, JSON.stringify(where))
          console.log(base(light, camera).split('/').pop(), Math.round((Date.now() - began) / 1000), JSON.stringify(where))
        }
      }
      await Bun.write(`${out}/${job.landscape}-${job.quality}-${job.build}.problems.json`, JSON.stringify([...new Set(lab.problems.map((p) => p.replace(/127\.0\.0\.1:\d+/, 'host')))].filter((p) => !/preload|ReadPixels/.test(p)), null, 1))
      await lab.close()
    } catch (error) { console.log('FAILED', job.landscape, job.quality, job.build, String(error).slice(0, 400)) }
  }
}))
process.exit(0)
