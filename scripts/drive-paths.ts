import { type Landscape, landscapeProfiles } from '../src/game/landscapes'
import { streamOnce } from './stream-steps'
import type { StreamResult } from './stream-steps-page'

export function firstApart(before: readonly number[], after: readonly number[]) {
  const length = Math.max(before.length, after.length)
  for (let at = 0; at < length; at++) if (!Object.is(before[at], after[at])) return at >> 2
  return -1
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const value = (name: string) =>
    flags.find((flag) => flag.startsWith(`--${name}=`))?.slice(name.length + 3)
  const roots = (value('root') ?? '').split(',')
  const landscapes = (value('landscape')?.split(',') ??
    Object.keys(landscapeProfiles).sort()) as Landscape[]
  const speeds = (value('speeds') ?? '100,200').split(',').map(Number)
  const jobs = landscapes.flatMap((landscape) =>
    speeds.flatMap((speed) => roots.map((root) => ({ landscape, speed, root }))),
  )
  const done = new Map<string, StreamResult>()
  const rows = new Map<string, string>()
  const lane = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { landscape, speed, root } = job
      const frames = Number(value('seconds') ?? 120) * 60
      const result = await streamOnce(
        { root, landscape },
        {
          frames,
          warm: 300,
          speed: speed / 3.6,
          clock: 'still',
          hashes: false,
          bare: false,
          pilot: true,
        },
      )
      const scene = `${landscape} | ${speed}`
      done.set(`${scene} | ${root}`, result)
      const [first, ...others] = roots.map((name) => done.get(`${scene} | ${name}`))
      if (!first || others.some((other) => !other)) continue
      const apart = others.map((other) => firstApart(first.poses, other?.poses ?? []))
      const text = [first, ...others]
        .map((run) => {
          const { hits, rescues, offroad, sideways, passed } = (run as StreamResult).driven
          return `${run?.travelled.toFixed(1)} m, ${hits} hits, ${rescues} rescues, ${offroad.toFixed(2)} s off, ${sideways.toFixed(3)} m/s2, ${passed} passed`
        })
        .join(' | ')
      rows.set(
        scene,
        `${scene} | ${text} | ${apart.map((at) => (at < 0 ? 'identical' : `apart from frame ${at}`)).join(' | ')}`,
      )
      console.log(rows.get(scene))
    }
  }
  await Promise.all(Array.from({ length: Number(value('lanes') ?? 1) }, lane))
  process.exit([...rows.values()].some((row) => row.includes('apart')) ? 1 : 0)
}
