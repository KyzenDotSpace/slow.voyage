import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { advance, mediaFps, openCapture, option } from './media-capture'

type Key = 'KeyW' | 'KeyS' | 'KeyA' | 'KeyD' | 'ShiftLeft'

interface Reading {
  s: number
  speed: number
  offset: number
  bearing: number
  aim: number
  reach: number
  safe: number
  yawRate: number
  grounded: number
  clearance: number
  hits: number
  impact: number
  onRoad: boolean
  tilt: number
  fov: number
}

interface Drive {
  name: string
  about: string
  hash: string
  settings: Record<string, unknown>
  seconds: number
  pilot(reading: Reading, time: number): Key[]
}

const follow = {
  band: 0.35,
  every: 0.22,
  share: 0.6,
  briefest: 0.03,
  longest: 0.26,
  grip: 14.7,
  spare: 1.5,
  stuck: 0.8,
  backing: 1.6,
}

function driver() {
  let decide = 0
  let release = 0
  let side: Key | null = null
  let still = 0
  let backUntil = -1
  let before = 0
  return (reading: Reading, time: number, lane = 0, most = Number.POSITIVE_INFINITY): Key[] => {
    const elapsed = time - before
    before = time
    const miss = reading.aim + lane
    if (time < backUntil) return ['KeyS', miss < 0 ? 'KeyD' : 'KeyA']
    const wanted = Math.min(reading.safe, most)
    const pedal: Key[] =
      reading.speed > wanted + follow.spare ? ['KeyS'] : reading.speed < wanted ? ['KeyW'] : []
    still = pedal.includes('KeyW') && Math.abs(reading.speed) < 0.5 ? still + elapsed : 0
    if (still > follow.stuck) {
      still = 0
      backUntil = time + follow.backing
      return ['KeyS']
    }
    if (time >= decide) {
      decide = time + follow.every
      const turn = Math.abs(miss) / reading.reach
      side = Math.abs(miss) > follow.band ? (miss < 0 ? 'KeyA' : 'KeyD') : null
      release =
        time +
        Math.min(
          follow.longest,
          Math.max(follow.briefest, (follow.share * turn * Math.abs(reading.speed)) / follow.grip),
        )
    }
    return side && time < release ? [...pedal, side] : pedal
  }
}

const between = (time: number, from: number, to: number) => time >= from && time < to

const drives: Drive[] = [
  {
    name: 'wet-straight',
    about:
      'Monsoon jungle in the rain on the endless straight. The accelerator is held and no steering key is touched for 20 s, then two lane changes are tapped.',
    hash: 'jungle-9-straight@1.0',
    settings: { vehicle: 'touring', weather: 'rain', season: 'summer', daylight: 'day' },
    seconds: 36,
    pilot: (_reading, time) => [
      'KeyW',
      ...(between(time, 20, 20.15) || between(time, 27.9, 28.05) ? (['KeyA'] as const) : []),
      ...(between(time, 20.9, 21.05) || between(time, 27, 27.15) ? (['KeyD'] as const) : []),
    ],
  },
  {
    name: 'alpine-pass',
    about:
      'A supercar driven hard over an alpine pass with tapped steering keys, climbing and descending the steepest road in the game.',
    hash: 'alpine-43@2.0',
    settings: { vehicle: 'supercar', weather: 'clear', season: 'summer', daylight: 'day' },
    seconds: 50,
    pilot: (
      (drive) => (reading, time) =>
        drive(reading, time, 0, 62)
    )(driver()),
  },
  {
    name: 'hyper-straight',
    about:
      'The fastest car at double power on an alpine straight with boost held, past 600 km/h, moving over a lane and back at speed.',
    hash: 'alpine-43-straight@1.0',
    settings: {
      vehicle: 'supercar',
      engineCar: 'Bugatti Chiron Super Sport 300+',
      engine: 'stock',
      power: 2,
      weather: 'clear',
      season: 'summer',
      daylight: 'day',
    },
    seconds: 42,
    pilot: (_reading, time) => [
      'KeyW',
      'ShiftLeft',
      ...(between(time, 22, 22.17) || between(time, 30.8, 30.97) ? (['KeyA'] as const) : []),
      ...(between(time, 22.8, 22.97) || between(time, 30, 30.17) ? (['KeyD'] as const) : []),
    ],
  },
  {
    name: 'wet-flat-out',
    about:
      'The fastest car flat out with boost held on the wet jungle straight, where standing water and hills keep changing its speed.',
    hash: 'jungle-9-straight@3.0',
    settings: {
      vehicle: 'supercar',
      engineCar: 'Bugatti Chiron Super Sport 300+',
      engine: 'stock',
      weather: 'rain',
      season: 'summer',
      daylight: 'day',
    },
    seconds: 34,
    pilot: () => ['KeyW', 'ShiftLeft'],
  },
  {
    name: 'off-road',
    about:
      'A pickup leaves the road in the highlands, crosses rough open ground at speed, backs away from anything it runs into and comes back.',
    hash: 'highlands-42@1.5',
    settings: { vehicle: 'pickup', weather: 'clear', season: 'summer', daylight: 'day' },
    seconds: 44,
    pilot: (
      (drive) => (reading, time) =>
        drive(reading, time, between(time, 8, 26) ? 16 : 0, 25)
    )(driver()),
  },
]

const base = option('url') ?? 'http://127.0.0.1:3002/'
const out = option('out') ?? '.review/play'
const only = option('only')?.split(',')
const quality = option('quality') ?? 'high'
const size = { width: 1280, height: 720 }
const keys: Key[] = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']
const labels: Record<Key, string> = {
  KeyW: 'W',
  KeyA: 'A',
  KeyS: 'S',
  KeyD: 'D',
  ShiftLeft: 'BOOST',
}

const keyCss = `
.play-keys { position: fixed; left: 50%; top: 14px; transform: translateX(-50%); display: flex; gap: 6px; z-index: 99; font: 600 13px/1 ui-monospace, monospace; }
.play-keys span { padding: 7px 9px; border-radius: 5px; color: rgba(255,255,255,0.45); background: rgba(0,0,0,0.45); }
.play-keys span.down { color: #101010; background: #ffd24a; }
`

async function open(page: Page, drive: Drive) {
  await page.goto(`${base}#${drive.hash}`)
  await page.evaluate(
    (settings) => {
      localStorage.setItem('slow-voyage-settings', JSON.stringify(settings))
      localStorage.setItem('slow-voyage-quality-chosen', 'yes')
    },
    { quality, volume: 0, life: 'lively', camera: 'chase', ...drive.settings },
  )
  await page.goto(`${base}?play=${drive.name}#${drive.hash}`)
  for (let wait = 0; wait < 900; wait++) {
    await page.clock.runFor(100)
    if (await page.locator('.intro .primary-button:not([disabled])').count()) break
  }
  await page.locator('.intro .primary-button').click()
  await advance(page, 90)
  await page.addStyleTag({ content: keyCss })
  await page.evaluate(
    (shown) => {
      const strip = document.createElement('div')
      strip.className = 'play-keys'
      for (const [code, label] of shown) {
        const key = document.createElement('span')
        key.dataset.code = code
        key.textContent = label
        strip.append(key)
      }
      document.body.append(strip)
    },
    keys.map((key) => [key, labels[key]] as const),
  )
}

function read(page: Page, lane: number) {
  return page.evaluate((lane): Reading => {
    interface Road {
      x: number
      yaw: number
    }
    const voyage = (
      window as unknown as {
        voyage: {
          physics: {
            x: number
            y: number
            s: number
            yaw: number
            speed: number
            yawRate: number
            hits: number
            impact: number
            offroad: boolean
            routeSpeed(target: number): number
            suspension: { wheels: { contact: boolean }[] }
          }
          camera: { fov: number; matrixWorld: { elements: number[] } }
          world: {
            road(s: number): Road
            surface(x: number, s: number): { height: number }
          }
        }
      }
    ).voyage
    const car = voyage.physics
    const road = voyage.world.road(car.s)
    const reach = 12 + Math.abs(car.speed) * 0.9
    const target = voyage.world.road(car.s + reach)
    const across = target.x + lane * Math.cos(target.yaw) - car.x
    return {
      s: car.s,
      speed: car.speed,
      offset: (car.x - road.x) * Math.cos(road.yaw),
      bearing: Math.atan2(Math.sin(car.yaw - road.yaw), Math.cos(car.yaw - road.yaw)),
      aim: across * Math.cos(car.yaw) + reach * Math.sin(car.yaw),
      reach,
      safe: car.routeSpeed(1000),
      yawRate: car.yawRate,
      grounded: car.suspension.wheels.filter((wheel) => wheel.contact).length,
      clearance: car.y - voyage.world.surface(car.x, car.s).height,
      hits: car.hits,
      impact: car.impact,
      onRoad: !car.offroad,
      tilt: Math.asin(-(voyage.camera.matrixWorld.elements[9] ?? 0)),
      fov: voyage.camera.fov,
    }
  }, lane)
}

async function play(drive: Drive) {
  const video = join(out, `${drive.name}.mp4`)
  const encoder = Bun.spawn(
    [
      'ffmpeg',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      String(mediaFps / 2),
      '-c:v',
      'mjpeg',
      '-i',
      '-',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '27',
      '-pix_fmt',
      'yuv420p',
      video,
    ],
    { stdin: 'pipe', stderr: 'inherit' },
  )
  const { browser, page } = await openCapture(size.width, size.height, 1)
  const rows = [
    'time,keys,kmh,offset,bearing,yawRate,grounded,clearance,hits,impact,onRoad,cameraTilt,fov',
  ]
  const held = new Set<Key>()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const summary = {
    name: drive.name,
    about: drive.about,
    seconds: drive.seconds,
    topKmh: 0,
    distance: 0,
    hits: 0,
    airborneSeconds: 0,
    highestClearance: 0,
    offRoadSeconds: 0,
    farthestFromCentre: 0,
    driftWithHandsOff: 0,
    errors,
  }
  try {
    await open(page, drive)
    const frames = drive.seconds * mediaFps
    let anchor: number | null = null
    let start = 0
    for (let frame = 0; frame < frames; frame++) {
      const time = frame / mediaFps
      const reading = await read(page, 0)
      if (!frame) start = reading.s
      const wanted = new Set(drive.pilot(reading, time))
      for (const key of keys) {
        if (wanted.has(key) === held.has(key)) continue
        if (wanted.has(key)) {
          await page.keyboard.down(key)
          held.add(key)
        } else {
          await page.keyboard.up(key)
          held.delete(key)
        }
      }
      await page.evaluate(
        (down: string[]) => {
          for (const key of document.querySelectorAll<HTMLElement>('.play-keys span'))
            key.classList.toggle('down', down.includes(key.dataset.code ?? ''))
        },
        [...held],
      )
      const steering = held.has('KeyA') || held.has('KeyD')
      if (steering) anchor = null
      else if (Math.abs(reading.yawRate) < 0.01) {
        anchor ??= reading.bearing
        summary.driftWithHandsOff = Math.max(
          summary.driftWithHandsOff,
          Math.abs(reading.bearing - anchor),
        )
      }
      summary.topKmh = Math.max(summary.topKmh, reading.speed * 3.6)
      summary.distance = reading.s - start
      summary.hits = reading.hits
      if (!reading.grounded) summary.airborneSeconds += 1 / mediaFps
      summary.highestClearance = Math.max(summary.highestClearance, reading.clearance)
      if (!reading.onRoad) summary.offRoadSeconds += 1 / mediaFps
      summary.farthestFromCentre = Math.max(summary.farthestFromCentre, Math.abs(reading.offset))
      rows.push(
        [
          time.toFixed(3),
          [...held].map((key) => labels[key]).join('+') || '-',
          (reading.speed * 3.6).toFixed(1),
          reading.offset.toFixed(2),
          reading.bearing.toFixed(4),
          reading.yawRate.toFixed(3),
          reading.grounded,
          reading.clearance.toFixed(2),
          reading.hits,
          reading.impact.toFixed(2),
          reading.onRoad ? 1 : 0,
          reading.tilt.toFixed(5),
          reading.fov.toFixed(2),
        ].join(','),
      )
      await advance(page, 1)
      if (frame % 2 === 0)
        encoder.stdin.write(await page.screenshot({ type: 'jpeg', quality: 88, timeout: 180000 }))
    }
    for (const key of held) await page.keyboard.up(key)
  } finally {
    await browser.close()
  }
  encoder.stdin.end()
  if ((await encoder.exited) !== 0) throw new Error(`ffmpeg failed on ${drive.name}`)
  await Bun.write(join(out, `${drive.name}.csv`), `${rows.join('\n')}\n`)
  await Bun.write(join(out, `${drive.name}.json`), `${JSON.stringify(summary, null, 2)}\n`)
  const sheet = Bun.spawn([
    'ffmpeg',
    '-loglevel',
    'error',
    '-y',
    '-i',
    video,
    '-vf',
    'fps=1,scale=640:-1,tile=3x4',
    join(out, `${drive.name}-sheet-%02d.jpg`),
  ])
  if ((await sheet.exited) !== 0) throw new Error(`ffmpeg failed on the ${drive.name} sheet`)
  console.log(JSON.stringify(summary))
}

await mkdir(out, { recursive: true })
for (const drive of drives) if (!only || only.includes(drive.name)) await play(drive)
