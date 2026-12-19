import { mkdir, readdir } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Page } from 'playwright-core'
import { PNG } from 'pngjs'
import { landmarksBetween } from '../src/game/landmarks'
import { landscapeIds } from '../src/game/landscapes'
import { waterfallsNear } from '../src/game/waterfalls'
import { angleDifference, defaults, type Settings, World } from '../src/game/world'
import { type FrameRun, measureFrames } from './frame-times'
import { advance, direct, openCapture, option, pace, type Rig, stage } from './media-capture'

const frozen = 1e-6
const liveFrames = 90
const reviewed = ['summer-day', 'autumn-sunset', 'winter', 'night', 'rain'] as const
type Condition = (typeof reviewed)[number]
const conditions: Record<Condition, Pick<Settings, 'season' | 'daylight' | 'weather'>> = {
  'summer-day': { season: 'summer', daylight: 'day', weather: 'clear' },
  'autumn-sunset': { season: 'autumn', daylight: 'sunset', weather: 'clear' },
  winter: { season: 'winter', daylight: 'day', weather: 'clear' },
  night: { season: 'summer', daylight: 'night', weather: 'clear' },
  rain: { season: 'summer', daylight: 'day', weather: 'rain' },
}
const views = ['chase', 'scenic'] as const

export interface Vantage {
  name: string
  kind: string
  s: number
  side: 1 | -1
  note: string
  target?: { x: number; y: number; s: number }
}

const sample = { from: 300, step: 20, apart: 200, sides: [20, 35, 60, 120, 200, 300, 450] }

export function findVantages(settings: Settings, reach: number): Vantage[] {
  const world = new World(settings)
  const stations: number[] = []
  for (let s = sample.from; s <= reach; s += sample.step) stations.push(s)
  const bend = (s: number) =>
    Math.abs(angleDifference(world.road(s + 60).yaw, world.road(s - 60).yaw))
  const prominence = (s: number) =>
    world.road(s).y - (world.road(s - 250).y + world.road(s + 250).y) / 2
  const outlook = (s: number, side: number) => {
    const road = world.road(s)
    let drop = 0
    for (const across of sample.sides) drop += road.y - world.height(road.x + side * across, s)
    return drop / sample.sides.length
  }
  const openSide = (s: number) => (outlook(s, 1) >= outlook(s, -1) ? 1 : -1)
  const chosen: Vantage[] = []
  const free = (s: number) => chosen.every((vantage) => Math.abs(vantage.s - s) >= sample.apart)
  const best = (score: (s: number) => number) => {
    let found = sample.from
    let top = Number.NEGATIVE_INFINITY
    for (const s of stations) {
      if (!free(s)) continue
      const value = score(s)
      if (value > top) {
        top = value
        found = s
      }
    }
    return { s: found, score: top }
  }
  const add = (kind: string, s: number, note: string, extra: Partial<Vantage> = {}) =>
    chosen.push({
      name: `${String(chosen.length + 1).padStart(2, '0')}-${kind}`,
      kind,
      s: Math.round(s),
      side: openSide(s),
      note,
      ...extra,
    })
  add('start', 400, 'a fixed 400 m from the start of the road')
  const straight = best((s) => -(bend(s - 80) + bend(s) + bend(s + 80)))
  add('straight', straight.s, 'the straightest 280 m of road')
  const tight = best(bend)
  add('bend', tight.s, `the tightest bend, ${tight.score.toFixed(2)} rad over 120 m`)
  const crest = best(prominence)
  add('crest', crest.s, `the crest standing ${crest.score.toFixed(1)} m over the road around it`)
  const valley = best((s) => -prominence(s))
  add('valley', valley.s, `the dip lying ${(-valley.score).toFixed(1)} m under the road around it`)
  let shore: { s: number; side: 1 | -1; across: number } | null = null
  for (const s of stations) {
    if (!free(s)) continue
    const road = world.road(s)
    for (const side of [1, -1] as const)
      for (let across = 20; across <= 300; across += 20) {
        if (world.height(road.x + side * across, s) >= 0) continue
        if (!shore || across < shore.across) shore = { s, side, across }
        break
      }
  }
  if (shore) {
    const road = world.road(shore.s)
    add('water', shore.s, `water ${shore.across} m from the road`, {
      side: shore.side,
      target: { x: road.x + shore.side * (shore.across + 60), y: 0, s: shore.s + 40 },
    })
  } else {
    const open = best((s) => Math.max(outlook(s, 1), outlook(s, -1)))
    add('open', open.s, `no water within ${reach} m, so the widest outlook beside the road`)
  }
  let fall: ReturnType<typeof waterfallsNear>[number] | undefined
  for (let s = sample.from; s <= reach && !fall; s += 400)
    fall = waterfallsNear(world, s, 200).find(
      (candidate) =>
        candidate.s > sample.from + 80 && candidate.s < reach && free(candidate.s - 45),
    )
  if (fall)
    add('waterfall', fall.s - 45, 'the first waterfall along the road', {
      side: fall.foot.x >= world.road(fall.s).x ? 1 : -1,
      target: { x: fall.foot.x, y: fall.foot.y + 4, s: fall.foot.s },
    })
  else add('distance', reach * 0.45, `no waterfall within ${reach} m, so a fixed distance`)
  const landmark = landmarksBetween(world, sample.from + 100, reach).find((candidate) =>
    free(candidate.s - 60),
  )
  if (landmark)
    add('landmark', landmark.s - 60, `the ${landmark.kind} beside the road`, {
      side: landmark.x >= world.road(landmark.s).x ? 1 : -1,
      target: { x: landmark.x, y: landmark.height + 4, s: landmark.s },
    })
  else add('far', reach * 0.8, `no landmark within ${reach} m, so a fixed distance`)
  return chosen
}

const eye = { aside: 8, height: 7, turn: 1.15, pitch: -0.04, fov: 62 }

export function scenicRig(settings: Settings, vantage: Vantage): Rig {
  const world = new World(settings)
  const road = world.road(vantage.s)
  const x = road.x + Math.cos(road.yaw) * eye.aside * vantage.side
  const s = vantage.s - Math.sin(road.yaw) * eye.aside * vantage.side
  const y = road.y + eye.height
  const target = vantage.target
  const turn = target
    ? angleDifference(Math.atan2(-(target.x - x), target.s - s), road.yaw)
    : -vantage.side * eye.turn
  const pitch = target
    ? Math.max(
        -0.3,
        Math.min(0.3, Math.atan2(target.y - y, Math.hypot(target.x - x, target.s - s))),
      )
    : eye.pitch
  return {
    kind: 'scenery',
    ahead: 0,
    side: eye.aside * vantage.side,
    height: eye.height,
    travel: 0,
    turn,
    pitch,
    fov: eye.fov,
  }
}

interface Traffic {
  pending: number
}

function watchTraffic(page: Page): Traffic {
  const open = new Set<unknown>()
  page.on('request', (request) => open.add(request))
  page.on('requestfinished', (request) => open.delete(request))
  page.on('requestfailed', (request) => open.delete(request))
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) open.clear()
  })
  return {
    get pending() {
      return open.size
    },
  }
}

async function settle(page: Page, traffic: Traffic) {
  let calm = 0
  let frames = 0
  while (calm < 3 && frames < 900) {
    await advance(page, 2)
    frames += 2
    const busy = await page.evaluate(() => {
      const scope = window as unknown as {
        voyage: {
          incoming: unknown
          terrain: {
            builds: Map<number, unknown>
            rebuilding: boolean
            boulders: { loaded: boolean } | null
            open: { field: { pending: number } }
            scenery: { field: { pending: number } }
          }
        }
      }
      const { terrain, incoming } = scope.voyage
      return (
        terrain.builds.size +
        terrain.open.field.pending +
        terrain.scenery.field.pending +
        (terrain.rebuilding ? 1 : 0) +
        (terrain.boulders && !terrain.boulders.loaded ? 1 : 0) +
        (incoming ? 1 : 0)
      )
    })
    calm = busy === 0 && traffic.pending === 0 ? calm + 1 : 0
    await Bun.sleep(busy === 0 ? 120 : 30)
  }
  return { frames, settled: calm >= 3 }
}

async function holdLevel(page: Page) {
  await page.evaluate(() => {
    const scope = window as unknown as {
      voyage: {
        easeQuality(): void
        quality: { step(): null }
      }
    }
    scope.voyage.easeQuality = () => {}
    scope.voyage.quality.step = () => null
  })
}

async function travel(page: Page, s: number) {
  await page.evaluate((distance) => {
    const scope = window as unknown as {
      voyage: { idle: number; frontier: { trail: number }; travelTo(s: number): void }
    }
    scope.voyage.idle = 0
    scope.voyage.frontier.trail = Number.POSITIVE_INFINITY
    scope.voyage.travelTo(distance)
  }, s)
}

interface Shot {
  file: string
  vantage: string
  condition: Condition
  view: (typeof views)[number]
  settled: boolean
}

async function readGit(args: string[]) {
  const child = Bun.spawn(['git', ...args], { stdout: 'pipe', stderr: 'ignore' })
  const text = await new Response(child.stdout).text()
  return (await child.exited) === 0 ? text.trim() : ''
}

function sheetHtml(title: string, vantages: Vantage[], shown: Condition[], width: number) {
  const cell = Math.round(width / (shown.length * views.length))
  const head = shown
    .flatMap((condition) => views.map((view) => `<th>${condition}<br>${view}</th>`))
    .join('')
  const rows = vantages
    .map((vantage) => {
      const cells = shown
        .flatMap((condition) =>
          views.map(
            (view) =>
              `<td><a href="${vantage.name}__${condition}__${view}.png"><img loading="eager" src="${vantage.name}__${condition}__${view}.png" width="${cell}"></a></td>`,
          ),
        )
        .join('')
      return `<tr><th class="row">${vantage.name}<br><small>${vantage.s} m</small></th>${cells}</tr>`
    })
    .join('\n')
  return `<!doctype html><meta charset="utf-8"><title>${title}</title>
<style>
body { margin: 0; padding: 12px; background: #14171a; color: #e8e6e1; font: 12px/1.3 system-ui, sans-serif; }
h1 { font-size: 16px; font-weight: 600; margin: 0 0 8px; }
table { border-collapse: collapse; }
th { font-weight: 500; padding: 4px; text-align: center; }
th.row { text-align: left; white-space: nowrap; padding-right: 8px; }
td { padding: 1px; }
img { display: block; height: auto; }
small { opacity: 0.7; }
</style>
<h1>${title}</h1>
<table><tr><th></th>${head}</tr>
${rows}
</table>`
}

async function capture() {
  const base = option('url') ?? 'http://127.0.0.1:3002/'
  const landscape = landscapeIds.find((id) => id === option('landscape'))
  if (!landscape) throw new Error(`--landscape must be one of ${landscapeIds.join(', ')}`)
  const out = resolve(option('out') ?? `.review/scenes/${landscape}`)
  const seed = Number(option('seed') ?? defaults.seed)
  const reach = Number(option('reach') ?? 12000)
  const width = Number(option('width') ?? 1280)
  const height = Number(option('height') ?? 720)
  const quality = (option('quality') ?? 'ultra') as Settings['quality']
  const seconds = Number(option('frame-seconds') ?? 12)
  const onlyConditions = option('only')?.split(',')
  const onlyVantages = option('vantages')?.split(',')
  const shown = reviewed.filter((name) => !onlyConditions || onlyConditions.includes(name))
  const settings: Settings = { ...defaults, landscape, seed }
  const visited = findVantages(settings, reach)
  const vantages = visited.filter((vantage) => !onlyVantages || onlyVantages.includes(vantage.kind))
  await mkdir(out, { recursive: true })
  const shots: Shot[] = []
  const errors: string[] = []
  const { browser, page } = await openCapture(width, height, 1)
  try {
    await page.addInitScript((scale) => {
      let state = 20260601
      Math.random = () => {
        state = (state + 0x6d2b79f5) | 0
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
      }
      ;(window as unknown as { timeScale: number }).timeScale = scale
    }, frozen)
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    const traffic = watchTraffic(page)
    for (const condition of shown) {
      await stage(page, base, {
        name: `${landscape}-${condition}`,
        hash: `${landscape}-${seed}@0.4`,
        settings: {
          landscape,
          seed,
          quality,
          life: 'lively',
          camera: 'chase',
          vehicle: 'touring',
          ...conditions[condition],
        },
        park: { offset: 0, turn: 0 },
      })
      await holdLevel(page)
      await settle(page, traffic)
      await pace(page, 1)
      await advance(page, liveFrames * 2)
      for (const vantage of visited) {
        await pace(page, frozen)
        await direct(page, null)
        await travel(page, vantage.s)
        await settle(page, traffic)
        await pace(page, 1)
        await advance(page, liveFrames)
        await pace(page, frozen)
        if (!vantages.includes(vantage)) continue
        for (const view of views) {
          if (view === 'scenic') await direct(page, scenicRig(settings, vantage))
          const state = await settle(page, traffic)
          const file = `${vantage.name}__${condition}__${view}.png`
          await page.screenshot({ path: `${out}/${file}` })
          shots.push({ file, vantage: vantage.name, condition, view, settled: state.settled })
        }
        console.log(`${landscape} ${condition} ${vantage.name}`)
      }
    }
    const title = `${landscape}, seed ${seed}`
    await Bun.write(`${out}/index.html`, sheetHtml(title, vantages, shown, 3200))
    const sheet = await browser.newPage({ viewport: { width: 3400, height: 1200 } })
    await sheet.goto(pathToFileURL(`${out}/index.html`).href)
    await sheet.waitForFunction(() =>
      [...document.images].every((image) => image.complete && image.naturalWidth > 0),
    )
    await sheet.screenshot({ path: `${out}/contact.png`, fullPage: true })
    await sheet.close()
  } finally {
    await browser.close()
  }
  const frameTimes: Partial<Record<Settings['quality'], FrameRun>> = {}
  if (seconds > 0)
    for (const level of ['low', 'ultra'] as const) {
      frameTimes[level] = await measureFrames(level, {
        url: base,
        seconds,
        uncapped: true,
        hash: `${landscape}-${seed}@0.4`,
        settings: { landscape, seed },
      })
      const run = frameTimes[level]
      console.log(
        `${landscape} ${level}: median ${run?.median.toFixed(2)} ms, p95 ${run?.p95.toFixed(2)} ms, ${run?.triangles} triangles, ${run?.drawCalls} draw calls, ${run?.instances} instances`,
      )
    }
  await Bun.write(
    `${out}/manifest.json`,
    `${JSON.stringify(
      {
        landscape,
        seed,
        reach,
        quality,
        size: [width, height],
        url: base,
        revision: await readGit(['rev-parse', '--short', 'HEAD']),
        dirty: (await readGit(['status', '--porcelain'])) !== '',
        conditions: Object.fromEntries(shown.map((name) => [name, conditions[name]])),
        vantages,
        shots,
        frameTimes,
        errors,
      },
      null,
      2,
    )}\n`,
  )
  console.log(`Scene capture: ${out}`)
}

async function manifestIn(directory: string) {
  const file = Bun.file(`${directory}/manifest.json`)
  return (await file.exists())
    ? ((await file.json()) as { landscape: string; shots: Shot[] })
    : null
}

async function captureSets(root: string) {
  const sets = new Map<string, string>()
  if (await manifestIn(root)) sets.set('', root)
  else
    for (const entry of await readdir(root, { withFileTypes: true }))
      if (entry.isDirectory() && (await manifestIn(`${root}/${entry.name}`)))
        sets.set(entry.name, `${root}/${entry.name}`)
  return sets
}

const noise = { channel: 12 }

async function difference(before: string, after: string, heat: string) {
  const [a, b] = await Promise.all(
    [before, after].map(async (path) => PNG.sync.read(Buffer.from(await Bun.file(path).bytes()))),
  )
  if (!a || !b || a.width !== b.width || a.height !== b.height) return null
  const map = new PNG({ width: a.width, height: a.height })
  let changed = 0
  let total = 0
  let peak = 0
  for (let index = 0; index < a.data.length; index += 4) {
    let most = 0
    for (let channel = 0; channel < 3; channel++) {
      const gap = Math.abs((a.data[index + channel] ?? 0) - (b.data[index + channel] ?? 0))
      total += gap
      if (gap > most) most = gap
    }
    if (most > noise.channel) changed++
    if (most > peak) peak = most
    const shade = Math.min(255, most * 6)
    map.data[index] = shade
    map.data[index + 1] = most > noise.channel ? 40 : shade
    map.data[index + 2] = most > noise.channel ? 40 : shade
    map.data[index + 3] = 255
  }
  const pixels = a.width * a.height
  await Bun.write(heat, PNG.sync.write(map))
  return { changed: changed / pixels, mean: total / (pixels * 3), peak }
}

async function compare() {
  const before = resolve(option('compare') ?? '')
  const after = resolve(option('against') ?? '')
  const out = resolve(option('out') ?? `${after}/compare`)
  await mkdir(`${out}/heat`, { recursive: true })
  const [first, second] = await Promise.all([captureSets(before), captureSets(after)])
  const rows: {
    set: string
    file: string
    changed: number | null
    mean: number | null
    peak: number | null
  }[] = []
  const sections: string[] = []
  const link = (path: string) => relative(out, path).replaceAll('\\', '/')
  for (const [set, directory] of first) {
    const other = second.get(set)
    const manifest = await manifestIn(directory)
    if (!other || !manifest) continue
    const cells: string[] = []
    for (const shot of manifest.shots) {
      const a = `${directory}/${shot.file}`
      const b = `${other}/${shot.file}`
      const heat = `${out}/heat/${set ? `${set}__` : ''}${shot.file}`
      const result = (await Bun.file(b).exists()) ? await difference(a, b, heat) : null
      rows.push({
        set: set || manifest.landscape,
        file: shot.file,
        changed: result?.changed ?? null,
        mean: result?.mean ?? null,
        peak: result?.peak ?? null,
      })
      const verdict = result
        ? `${(result.changed * 100).toFixed(3)}% of pixels differ by more than ${noise.channel}, mean ${result.mean.toFixed(3)}, peak ${result.peak}`
        : 'missing or resized in the second set'
      cells.push(
        `<figure class="${result && result.changed > 0.002 ? 'moved' : ''}"><figcaption>${shot.file}<br>${verdict}</figcaption><div><img loading="lazy" src="${link(a)}"><img loading="lazy" src="${link(b)}">${result ? `<img loading="lazy" src="${link(heat)}">` : ''}</div></figure>`,
      )
    }
    sections.push(`<h2>${set || manifest.landscape}</h2>\n${cells.join('\n')}`)
  }
  const measured = rows.filter((row) => row.changed !== null)
  const worst = [...measured].sort((a, b) => (b.changed ?? 0) - (a.changed ?? 0)).slice(0, 12)
  const summary = {
    before,
    after,
    threshold: noise.channel,
    images: rows.length,
    missing: rows.length - measured.length,
    identical: measured.filter((row) => row.peak === 0).length,
    withinNoise: measured.filter((row) => (row.changed ?? 0) <= 0.002).length,
    meanChanged:
      measured.reduce((sum, row) => sum + (row.changed ?? 0), 0) / (measured.length || 1),
    worst,
  }
  await Bun.write(`${out}/compare.json`, `${JSON.stringify({ summary, rows }, null, 2)}\n`)
  await Bun.write(
    `${out}/index.html`,
    `<!doctype html><meta charset="utf-8"><title>Scene comparison</title>
<style>
body { margin: 0; padding: 16px; background: #14171a; color: #e8e6e1; font: 13px/1.4 system-ui, sans-serif; }
h1 { font-size: 18px; } h2 { font-size: 16px; margin-top: 28px; }
figure { margin: 0 0 14px; } figcaption { margin-bottom: 4px; opacity: 0.85; }
figure.moved figcaption { color: #ffb36b; opacity: 1; }
figure div { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
img { width: 100%; height: auto; display: block; }
</style>
<h1>Scene comparison</h1>
<p>Left: ${before}<br>Middle: ${after}<br>Right: per pixel difference, six times amplified, red where a channel moves by more than ${noise.channel} of 255.</p>
<p>${summary.images} images, ${summary.identical} identical, ${summary.withinNoise} within noise, ${summary.missing} missing. Mean share of changed pixels ${(summary.meanChanged * 100).toFixed(4)}%.</p>
${sections.join('\n')}`,
  )
  console.log(
    `${summary.images} images, ${summary.identical} identical, ${summary.withinNoise} with at most 0.2% of pixels changed, ${summary.missing} missing`,
  )
  for (const row of worst.slice(0, 5))
    console.log(
      `  ${row.set} ${row.file}: ${((row.changed ?? 0) * 100).toFixed(3)}% changed, peak ${row.peak}`,
    )
  console.log(`Scene comparison: ${out}/index.html`)
}

if (import.meta.main) {
  if (option('compare')) await compare()
  else await capture()
}
