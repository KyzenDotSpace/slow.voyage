import { existsSync, mkdirSync } from 'node:fs'
import {
  begin,
  look,
  openGame,
  out,
  type Place,
  pace,
  paint,
  routes,
  run,
  type Side,
  settle,
} from './game'
import { places, wayLength } from './places'

const [
  lands = 'canyon,desert,forest,jungle,highlands',
  skies = 'day-clear,dusk-clear,day-rain,dusk-rain',
  sidesText = 'before,after',
] = process.argv.slice(2)
const folder = `${out}/matrix`
mkdirSync(folder, { recursive: true })
const beside = { back: 7, side: 5, height: 1.6, turn: 0.75, pitch: -0.03, fov: 55 }
const tracks = { back: 3, side: 0, height: 1.7, turn: Math.PI, pitch: -0.2, fov: 55 }

for (const land of lands.split(',')) {
  const name = `${land}-day`
  const ways = await routes({ [name]: places[name as keyof typeof places] }, wayLength)
  for (const sky of skies.split(','))
    for (const side of sidesText.split(',') as Side[]) {
      const [daylight, weather] = sky.split('-')
      const file = `${folder}/${land}-${sky}-${side}.json`
      if (existsSync(file)) continue
      const began = Date.now()
      const place: Place = { ...ways[name]!, daylight, weather }
      const { page, close } = await openGame(side, place)
      const keep = async (shot: string) => {
        await paint(page, 'all')
        await run(page, 3)
        await page.screenshot({ path: `${folder}/${land}-${sky}-${shot}-${side}.png` })
        await paint(page, 'small')
      }
      await page.evaluate(() => (window as any).openWay())
      const results: Record<string, unknown> = {}
      for (const [pacing, speed] of [
        ['slow', 8],
        ['fast', 30],
      ] as const) {
        await begin(page, place, 0)
        await settle(page)
        await pace(page, speed)
        await paint(page, 'nothing')
        await run(page, speed === 8 ? 460 : 300, 1)
        await paint(page, 'small')
        await run(page, 40, 2)
        await keep(`${pacing}-chase`)
        await look(page, beside)
        await keep(`${pacing}-side`)
        await look(page, tracks)
        await keep(`${pacing}-tracks`)
        results[pacing] = await page.evaluate(() => {
          const { marks, voyage } = window as any
          const { calls, triangles } = voyage.renderer.info.render
          const { data, capacity } = voyage.effects.particles
          const now = voyage.effects.particles.uniforms.time.value
          const live = { smoke: 0, dust: 0, mist: 0, drop: 0, spark: 0, vapour: 0, stone: 0 }
          const kinds = Object.keys(live) as (keyof typeof live)[]
          for (let at = 0; at < capacity * 16; at += 16) {
            const age = now - data[at + 3]
            if (data[at + 3] >= 0 && age < data[at + 7])
              live[kinds[Math.floor(data[at + 14])] ?? 'smoke']++
          }
          const { earth, tarmac, earthOnRoad } = marks
          const { nudged = 0 } = window as any
          const s = Math.round(voyage.physics.s)
          return { s, nudged, earth, tarmac, earthOnRoad, calls, triangles, live }
        })
        await look(page, null)
      }
      await close()
      await Bun.write(file, JSON.stringify(results))
      console.log(
        land,
        sky,
        side,
        JSON.stringify(results),
        Math.round((Date.now() - began) / 1000),
        's',
      )
    }
}
process.exit(0)
