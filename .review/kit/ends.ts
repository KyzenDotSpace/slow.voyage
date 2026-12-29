import { existsSync, mkdirSync } from 'node:fs'
import { begin, look, openGame, out, pace, paint, routes, run, type Side, settle } from './game'
import { places, wayLength } from './places'

const [names = 'canyon-day', sidesText = 'before,step,after', speedsText = '20,40'] =
  process.argv.slice(2)
const folder = `${out}/ends`
mkdirSync(folder, { recursive: true })

for (const name of names.split(',')) {
  const ways = await routes({ [name]: places[name as keyof typeof places] }, wayLength)
  const place = ways[name]!
  for (const side of sidesText.split(',') as Side[])
    for (const speed of speedsText.split(',').map(Number)) {
      const file = (shot: string) => `${folder}/${name}-${speed}-${shot}-${side}.png`
      if (existsSync(file('back'))) continue
      const { page, close } = await openGame(side, place)
      await page.evaluate(() => (window as any).openWay())
      await begin(page, place, 0)
      await settle(page)
      await pace(page, speed)
      await paint(page, 'nothing')
      await run(page, 860, 1)
      await pace(page, 0)
      await paint(page, 'small')
      await run(page, 40, 2)
      const step = Math.ceil(0.24 / (speed * 0.016)) * speed * 0.016
      const length = 600 * step
      const views = {
        end: { back: length - 30, side: 1.5, height: 2.4, turn: Math.PI, pitch: -0.07, fov: 40 },
        half: { back: length / 2, side: 1.5, height: 2.4, turn: Math.PI, pitch: -0.07, fov: 40 },
        back: { back: 4, side: 0, height: 2.2, turn: Math.PI, pitch: -0.06, fov: 45 },
      }
      for (const [shot, view] of Object.entries(views)) {
        await look(page, view)
        await paint(page, 'all')
        await run(page, 3)
        await page.screenshot({ path: file(shot) })
        await paint(page, 'small')
      }
      const marks = await page.evaluate(() => {
        const { marks, voyage } = window as any
        return { earth: marks.earth, s: Math.round(voyage.physics.s) }
      })
      console.log(name, side, speed, 'm/s, end', Math.round(length), 'm back', JSON.stringify(marks))
      await close()
    }
}
process.exit(0)
