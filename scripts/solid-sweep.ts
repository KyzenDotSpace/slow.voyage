import { type Landscape, landscapeIds } from '../src/game/landscapes'
import { headless, sweepLandscape } from '../src/game/solid-trials'

const [chosen = 'all', kilometres = '6', every = '1', turns = '1', perKind] = process.argv.slice(2)
const landscapes = chosen === 'all' ? landscapeIds : (chosen.split(',') as Landscape[])
const restore = headless()
for (const landscape of landscapes) {
  const report = await sweepLandscape(landscape, {
    metres: Number(kilometres) * 1000,
    every: Number(every),
    turns: Number(turns),
    ...(perKind ? { perKind: Number(perKind), notable: true } : {}),
  })
  console.log(JSON.stringify(report))
}
restore()
process.exit(0)
