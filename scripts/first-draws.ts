import { mkdir } from 'node:fs/promises'
import { type Landscape, landscapeProfiles } from '../src/game/landscapes'
import type { Season } from '../src/game/world'
import {
  type FirstDrawOptions,
  type FirstDrawResult,
  installFirstDraws,
  watchFirstDraws,
} from './first-draws-page'
import { openDriveLab } from './stream-steps'

export function lateDraws(result: Pick<FirstDrawResult, 'draws'>, from = 0) {
  return result.draws.filter(({ phase, frame }) => phase === 'drive' && frame >= from)
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const value = (name: string) =>
    flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const list = (name: string, fallback: string) => (value(name) ?? fallback).split(',')
  const root = value('root') ?? 'dist/client'
  const folder = value('out') ?? '.review/first-draws'
  await mkdir(folder, { recursive: true })
  const jobs = list('landscape', Object.keys(landscapeProfiles).sort().join(',')).flatMap(
    (landscape) => list('season', 'summer').map((season) => ({ landscape, season })),
  )
  const options: FirstDrawOptions = {
    frames: Number(value('seconds') ?? 60) * 60,
    waiting: Number(value('waiting') ?? 30),
    speed: Number(value('speed') ?? 200) / 3.6,
    clock: value('clock') === 'real' ? 'real' : 'still',
  }
  const lane = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { landscape, season } = job
      const result = await openDriveLab(
        {
          root,
          landscape: landscape as Landscape,
          season: season as Season,
          settings: {
            quality: value('quality') ?? 'high',
            daylight: value('daylight') ?? 'day',
            weather: value('weather') ?? 'clear',
          },
        },
        async (page) => {
          await page.addInitScript(installFirstDraws)
          if (!flags.includes('--profile')) return
          const client = await page.context().newCDPSession(page)
          await client.send('Profiler.enable')
          await client.send('Profiler.setSamplingInterval', { interval: 100 })
          client.on('Profiler.consoleProfileFinished', ({ title, profile }) =>
            Bun.write(`${folder}/${landscape}-${title}.cpuprofile`, JSON.stringify(profile)),
          )
        },
        (page) => page.evaluate(watchFirstDraws, options),
      )
      await Bun.write(`${folder}/${landscape}-${season}.json`, JSON.stringify(result))
      const shown = result.frames.filter(
        ({ phase, frame, pipelines, linked }) =>
          phase === 'load' || phase === 'open' || frame < 2 || pipelines || linked,
      )
      const lines = [
        `${landscape} ${season}: ${lateDraws(result).length} first draws in the drive, traffic from ${result.traffic}`,
      ]
      for (const row of shown)
        lines.push(
          `  ${row.phase} ${row.frame} at ${row.at} m: ${row.pipelines} first draws, ${row.linked} programs, ${row.textures} textures, ${row.mipmaps} mipmaps, ${(row.sent / 1e6).toFixed(2)} MB sent, ${(row.reserved / 1e6).toFixed(2)} MB made, ${row.draws} draws, ${row.spent} ms`,
        )
      for (const draw of result.draws)
        if (draw.phase !== 'load')
          lines.push(
            `    ${draw.phase} ${draw.frame} at ${draw.at} m: ${draw.known ? 'known shader ' : 'new shader '}${draw.owner} ${draw.key}`,
          )
      const links = new Map<string, number>()
      for (const { phase, frame, from } of result.links) {
        const place = `${phase} ${frame}: ${from}`
        links.set(place, (links.get(place) ?? 0) + 1)
      }
      for (const [place, count] of links) lines.push(`    ${count} programs in ${place}`)
      for (const error of new Set(result.errors)) lines.push(`    error: ${error}`)
      console.log(lines.join('\n'))
    }
  }
  await Promise.all(Array.from({ length: Number(value('lanes') ?? 1) }, lane))
  process.exit(0)
}
