import { mkdir } from 'node:fs/promises'
import { chromium, type Page } from 'playwright-core'
import sharp from 'sharp'
import { landscapeIds } from '../src/game/landscapes'
import { encodeSpot } from '../src/game/share'
import { defaults, type Settings } from '../src/game/world'
import {
  changedRegions,
  crawlingRegions,
  type Look,
  nearness,
  type Region,
  stillAhead,
  strayPixels,
} from './artifact-regions'
import { browserExecutable } from './browser'
import { option } from './media-capture'
import { watchScenery } from './pop-count'

const conditions = {
  day: { daylight: 'day', weather: 'clear' },
  rain: { daylight: 'day', weather: 'rain' },
} as const
type Condition = keyof typeof conditions

const pacing = {
  fps: 60,
  every: 15,
  cockpitEvery: 60,
  crawlEvery: 300,
  probe: { width: 480, height: 270 },
}

interface Sample {
  time: number
  s: number
  x: number
  speed: number
}

export interface Finding extends Region {
  kind: 'change' | 'crawl' | 'stray' | 'sudden'
  away?: number
  time: number
  s: number
  x: number
}

function disguise() {
  const names = [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]
  for (const context of names) {
    const read = context.getParameter
    context.getParameter = function (this: WebGLRenderingContext, name: number) {
      return name === 37446 ? 'Discrete graphics' : read.call(this, name)
    }
  }
  Object.defineProperty(navigator, 'hardwareConcurrency', { value: 12 })
  Object.defineProperty(navigator, 'deviceMemory', { value: 16 })
  let state = 20260601
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function takeOver(size: { width: number; height: number }) {
  const voyage = Reflect.get(window, 'voyage')
  cancelAnimationFrame(voyage.frame)
  const real = performance.now.bind(performance)
  const clock = { base: real(), began: real(), live: false }
  performance.now = () => clock.base + (clock.live ? Math.min(real() - clock.began, 45) : 0)
  let waiting: FrameRequestCallback[] = []
  window.requestAnimationFrame = (callback) => {
    if (callback !== voyage.render) waiting.push(callback)
    return 0
  }
  voyage.easeQuality = () => {}
  voyage.quality.step = () => null
  const draw = voyage.drawScene.bind(voyage)
  const canvas = voyage.canvas as HTMLCanvasElement
  const Vector = voyage.camera.position.constructor
  const Quaternion = voyage.camera.quaternion.constructor
  const held = { position: new Vector(), quaternion: new Quaternion(), fov: 0 }
  const shot = () => canvas.toDataURL('image/jpeg', 0.9).split(',')[1] ?? ''
  const { renderer, scene: world, camera: lens } = voyage
  const Target = voyage.cinema.scene.constructor
  const type = voyage.cinema.scene.texture.type
  const Depth = voyage.cinema.scene.depthTexture.constructor
  const target = new Target(size.width, size.height, { type, depthTexture: new Depth(1, 1) })
  const ranges = new Target(size.width, size.height, { type, depthBuffer: false })
  const ranger = voyage.cinema.shrink.clone()
  ranger.uniforms = {
    depth: { value: target.depthTexture },
    unprojection: { value: lens.projectionMatrixInverse },
  }
  ranger.fragmentShader = `uniform sampler2D depth;
uniform mat4 unprojection;
varying vec2 vUv;
void main() {
  vec4 view = unprojection * vec4(vUv * 2.0 - 1.0, texture2D(depth, vUv).x * 2.0 - 1.0, 1.0);
  gl_FragColor = vec4(min(60000.0, -view.z / view.w));
}`
  const half = (bits: number) => {
    const exponent = (bits >> 10) & 31
    const part = bits & 1023
    if (exponent === 0) return part * 2 ** -24
    return exponent === 31 ? 65504 : (1 + part / 1024) * 2 ** (exponent - 15)
  }
  const shadows = renderer.shadowMap
  let shaded: 'whole' | 'still' | null = null
  const shade = (kind: 'whole' | 'still') => {
    shadows.autoUpdate = shaded !== kind
    shaded = kind
  }
  const encoded = (bytes: Uint8Array) => {
    let text = ''
    for (let at = 0; at < bytes.length; at += 32766)
      text += String.fromCharCode(...bytes.subarray(at, at + 32766))
    return btoa(text)
  }
  const levels = Uint8Array.from({ length: 65536 }, (_, bits) =>
    bits & 32768 ? 0 : 255 * (1 - Math.exp(-1.6 * half(bits))) ** (1 / 2.2),
  )
  const movers = () =>
    [
      voyage.car.group,
      voyage.contact,
      voyage.life?.group,
      voyage.cast?.group,
      voyage.traffic?.group,
      voyage.terrain.birds?.mesh,
      voyage.precipitation.rain,
      voyage.precipitation.snow,
      voyage.effects?.particles.mesh,
      voyage.skids?.mesh,
      voyage.wake?.group,
    ].filter(Boolean)
  const skies: { value: number }[] = []
  world.traverse((node: { material?: { uniforms?: { skyTime?: { value: number } } } }) => {
    const time = node.material?.uniforms?.skyTime
    if (time) skies.push(time)
  })
  const wet = voyage.terrain.roadSurface.uniforms
  const darkened = () => {
    const kept: (() => void)[] = []
    world.traverse((node: { isSpotLight?: boolean; isPointLight?: boolean; intensity: number }) => {
      if (!node.isSpotLight && !node.isPointLight) return
      const { intensity } = node
      node.intensity = 0
      kept.push(() => {
        node.intensity = intensity
      })
    })
    const road = voyage.terrain.roadSurface
    const { beamSource } = road
    road.beamSource = null
    kept.push(() => {
      road.beamSource = beamSource
    })
    const centre = wet.roadPathCenter.value
    wet.roadPathCenter.value = 1e6
    kept.push(() => {
      wet.roadPathCenter.value = centre
    })
    for (const held of [
      wet.roadRain,
      wet.roadProbeLive,
      voyage.terrain.roadSurface.marking.lamp.level,
    ]) {
      const { value } = held
      held.value = 0
      kept.push(() => {
        held.value = value
      })
    }
    return () => {
      for (const restore of kept) restore()
    }
  }
  const thinned = () => {
    voyage.terrain.thin(lens)
    voyage.terrain.orderMeadow(lens)
  }
  const sorted = () => {
    const eye = lens.position.z
    voyage.terrain.boulders?.sort(lens, voyage.sun, voyage.car.group.position)
    lens.position.z = eye + world.position.z
    voyage.terrain.trees.update(lens, voyage.sun)
    lens.position.z = eye
    thinned()
    world.updateMatrixWorld()
  }
  const upright = (read: Uint8Array) => {
    const { width, height } = canvas
    const bytes = new Uint8Array(width * height * 3)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        for (let channel = 0; channel < 3; channel++)
          bytes[(y * width + x) * 3 + channel] = read[
            ((height - 1 - y) * width + x) * 4 + channel
          ] as number
    return bytes
  }
  const stage = {
    step(seconds: number) {
      clock.live = false
      clock.base += seconds * 1000
      clock.began = real()
      clock.live = true
      shaded = null
      voyage.drawScene = sorted
      voyage.render(clock.base)
      delete voyage.drawScene
      clock.live = false
      const due = waiting
      waiting = []
      for (const callback of due) callback(clock.base)
    },
    hold() {
      held.position.copy(voyage.camera.position)
      held.quaternion.copy(voyage.camera.quaternion)
      held.fov = voyage.camera.fov
    },
    steady(run: () => void) {
      const { camera, terrain } = voyage
      const wind = terrain.windTime.value
      const hours = skies.map((sky) => sky.value)
      for (const sky of skies) sky.value = 0
      const breeze = terrain.foliage.wind.value.clone()
      const lens = { position: camera.position.clone(), quaternion: camera.quaternion.clone() }
      const fov = camera.fov
      const shown = movers().map((group: { visible: boolean }) => [group, group.visible] as const)
      for (const [group] of shown) group.visible = false
      terrain.windTime.value = 0
      terrain.foliage.wind.value.set(0, 0, 0)
      camera.position.copy(held.position)
      camera.quaternion.copy(held.quaternion)
      camera.fov = held.fov
      camera.updateProjectionMatrix()
      voyage.sky.position.copy(held.position)
      const relight = darkened()
      const { mirrorScene } = voyage
      voyage.mirrorScene = () => {}
      voyage.water.reflect(null)
      voyage.terrain.roadSurface.reflect(null)
      run()
      voyage.mirrorScene = mirrorScene
      relight()
      voyage.sky.position.copy(lens.position)
      for (const [group, visible] of shown) group.visible = visible
      terrain.windTime.value = wind
      for (const [index, sky] of skies.entries()) sky.value = hours[index] ?? 0
      terrain.foliage.wind.value.copy(breeze)
      camera.position.copy(lens.position)
      camera.quaternion.copy(lens.quaternion)
      camera.fov = fov
      camera.updateProjectionMatrix()
    },
    draw() {
      const { motion } = voyage.view
      voyage.view.motion = 0
      draw()
      voyage.view.motion = motion
    },
    picture() {
      shade('whole')
      stage.draw()
      return shot()
    },
    probe() {
      const { width, height } = size
      const read = new Uint16Array(width * height * 4)
      const far = new Uint16Array(width * height * 4)
      stage.steady(() => {
        thinned()
        const eye = lens.position.z
        voyage.terrain.boulders?.sort(lens, voyage.sun, voyage.car.group.position)
        lens.position.z = eye + world.position.z
        voyage.terrain.trees.update(lens, voyage.sun)
        world.updateMatrixWorld()
        renderer.setRenderTarget(target)
        shade('still')
        renderer.render(world, lens)
        renderer.readRenderTargetPixels(target, 0, 0, width, height, read)
        voyage.cinema.draw(ranger, ranges)
        renderer.readRenderTargetPixels(ranges, 0, 0, width, height, far)
        renderer.setRenderTarget(null)
        lens.position.z = eye
      })
      const bytes = new Uint8Array(width * height * 3)
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
          for (let channel = 0; channel < 3; channel++)
            bytes[(y * width + x) * 3 + channel] = levels[
              read[((height - 1 - y) * width + x) * 4 + channel] as number
            ] as number
      const metres = new Uint16Array(width * height)
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
          metres[y * width + x] = half(far[((height - 1 - y) * width + x) * 4] as number)
      const ahead = new Vector(0, 0, -1).applyQuaternion(held.quaternion)
      const passed = ahead.dot(lens.position.clone().sub(held.position))
      return { image: encoded(bytes), far: encoded(new Uint8Array(metres.buffer)), passed }
    },
    crawl() {
      const { width, height } = canvas
      const context = renderer.getContext() as WebGL2RenderingContext
      const shots = [0, 0.5].map((shift) => ({
        shift,
        read: new Uint8Array(width * height * 4),
      }))
      const { scene } = voyage.cinema
      const raws: Uint16Array[] = []
      stage.steady(() => {
        shade('still')
        for (const { shift, read } of shots) {
          lens.setViewOffset(width, height, shift, 0, width, height)
          stage.draw()
          context.readPixels(0, 0, width, height, context.RGBA, context.UNSIGNED_BYTE, read)
          const raw = new Uint16Array(scene.width * scene.height * 4)
          renderer.readRenderTargetPixels(scene, 0, 0, scene.width, scene.height, raw)
          renderer.setRenderTarget(null)
          raws.push(raw)
        }
        lens.clearViewOffset()
      })
      return {
        images: shots.map(({ read }) => encoded(upright(read))),
        raws: raws.map((raw) => encoded(new Uint8Array(raw.buffer))),
        across: scene.width as number,
      }
    },
    cockpit() {
      const { settings } = voyage
      const camera = settings.camera
      settings.camera = 'cockpit'
      voyage.drawScene = () => {}
      voyage.render(clock.base)
      delete voyage.drawScene
      const image = stage.picture()
      settings.camera = camera
      voyage.drawScene = () => {}
      voyage.render(clock.base)
      delete voyage.drawScene
      return image
    },
    where() {
      const { s, x, speed } = voyage.physics
      return { s, x, speed }
    },
  }
  Reflect.set(window, 'stage', stage)
}

type Stage = {
  step(seconds: number): void
  hold(): void
  picture(): string
  probe(): { image: string; far: string; passed: number }
  cockpit(): string
  crawl(): { images: string[]; raws: string[]; across: number }
  where(): { s: number; x: number; speed: number }
}

const staged = <Result>(page: Page, name: keyof Stage) =>
  page.evaluate(
    (call) => (Reflect.get(window, 'stage') as Record<string, () => unknown>)[call]?.(),
    name,
  ) as Promise<Result>

export async function start(page: Page, base: string, settings: Settings, along: number) {
  const hash = encodeSpot({
    landscape: settings.landscape,
    seed: settings.seed,
    distance: along,
  })
  await page.addInitScript(disguise)
  await page.addInitScript((value) => {
    localStorage.setItem('slow-voyage-settings', JSON.stringify(value))
    localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  }, settings)
  await page.goto(`${base}${hash}`)
  await page.waitForSelector('.intro.is-ready', { timeout: 600000 })
  await page
    .locator('.intro .primary-button')
    .dispatchEvent('click', undefined, { timeout: 600000 })
  await page.waitForSelector('main.is-driving', { timeout: 300000 })
  await page.keyboard.press('y')
  await page.waitForTimeout(3000)
  await page.evaluate(takeOver, pacing.probe)
}

async function hunt(
  page: Page,
  out: string,
  seconds: number,
  size: { width: number; height: number },
  frames: boolean,
  again: ReadonlySet<number> | null = null,
) {
  for (const folder of ['chase', 'cockpit', 'probe', 'crawl'])
    await mkdir(`${out}/${folder}`, { recursive: true })
  const { probe: small, fps, every, cockpitEvery, crawlEvery } = pacing
  const samples: Sample[] = []
  const findings: Finding[] = []
  const began = performance.now()
  const save = (path: string, image: string) =>
    Bun.write(`${out}/${path}`, Buffer.from(image, 'base64'))
  const keep = (name: string, image: Uint8Array) =>
    sharp(image, { raw: { ...small, channels: 3 } })
      .webp({ lossless: true })
      .toFile(`${out}/probe/${name}.webp`)
  const probe = async (): Promise<Look> => {
    const { image, far, passed } = await staged<ReturnType<Stage['probe']>>(page, 'probe')
    const metres = new Uint8Array(Buffer.from(far, 'base64'))
    return {
      image: new Uint8Array(Buffer.from(image, 'base64')),
      metres: new Uint16Array(metres.buffer),
      passed,
    }
  }
  const crawl = async (name: string) => {
    const { images, raws, across } = await staged<{
      images: string[]
      raws: string[]
      across: number
    }>(page, 'crawl')
    const [still = new Uint8Array(), half = new Uint8Array()] = images.map(
      (image) => new Uint8Array(Buffer.from(image, 'base64')),
    )
    await sharp(still, { raw: { ...size, channels: 3 } })
      .webp({ lossless: true })
      .toFile(`${out}/crawl/${name}.webp`)
    const strays = raws.flatMap((raw) => {
      const bytes = new Uint8Array(Buffer.from(raw, 'base64'))
      return strayPixels(new Uint16Array(bytes.buffer), across)
    })
    return { crawls: crawlingRegions(still, half, size.width, size.height), strays }
  }
  const compare = async (
    before: Look,
    after: Look,
    kind: Finding['kind'],
    name: string,
    time: number,
    { s, x }: { s: number; x: number },
  ) => {
    const image = stillAhead(before, after)
    for (const region of changedRegions(before.image, image, small.width, small.height))
      findings.push({
        kind,
        time,
        s,
        x,
        away: Math.min(
          nearness(before.metres, region, small.width),
          nearness(after.metres, region, small.width),
        ),
        ...region,
      })
    await keep(`${name}-after`, after.image)
  }
  const step = () =>
    page.evaluate(
      (dt) => (Reflect.get(window, 'stage') as { step(dt: number): void }).step(dt),
      1 / fps,
    )
  const report = async () =>
    Bun.write(
      `${out}/report.json`,
      JSON.stringify(
        {
          samples,
          findings,
          watch: await page.evaluate(() => Reflect.get(window, 'popWatch')),
        },
        null,
        1,
      ),
    )
  for (let frame = 0; frame < fps; frame++) await step()
  await page.evaluate(watchScenery, { limit: (seconds + 1) * 1000, behind: false })
  const last = seconds * fps
  let before: Look | null = null
  for (let frame = 0; frame <= last; frame++) {
    if (frame) await step()
    if (frame % every) continue
    const time = frame / fps
    const name = time.toFixed(2).padStart(5, '0')
    const at = await staged<{ s: number; x: number; speed: number }>(page, 'where')
    samples.push({ time, ...at })
    if (again) {
      if (before) {
        const after = await probe()
        await compare(before, after, 'sudden', name, time, at)
        before = after
      }
      if (frame % fps) continue
      before = null
      if (!again.has(time + 1)) continue
      await staged(page, 'hold')
      before = await probe()
      await keep(`${name}-held`, before.image)
      continue
    }
    if (frames) await save(`chase/${name}.jpg`, await staged<string>(page, 'picture'))
    if (frame % cockpitEvery) continue
    if (frames) await save(`cockpit/${name}.jpg`, await staged<string>(page, 'cockpit'))
    if (before) await compare(before, await probe(), 'change', name, time, at)
    await staged(page, 'hold')
    before = await probe()
    await keep(`${name}-held`, before.image)
    if (frame % crawlEvery === 0) {
      const { crawls, strays } = await crawl(name)
      const place = { time, s: at.s, x: at.x }
      for (const region of crawls) findings.push({ kind: 'crawl', ...place, ...region })
      for (const region of strays) findings.push({ kind: 'stray', ...place, ...region })
    }
    if (frame % (fps * 5) === 0) {
      const spent = ((performance.now() - began) / 1000).toFixed(0)
      console.log(`${out} ${name}s s=${at.s.toFixed(0)} ${findings.length} regions, ${spent} s`)
      await report()
    }
  }
  await report()
  return findings
}

if (import.meta.main) {
  const base = option('url') ?? 'http://127.0.0.1:3002/'
  const landscapes = option('landscape')?.split(',') ?? landscapeIds
  const wanted = (option('condition')?.split(',') ?? Object.keys(conditions)) as Condition[]
  const seconds = Number(option('seconds') ?? 90)
  const out = option('out') ?? '.review/artifacts'
  const [width = 640, height = 360] = (option('size') ?? '640x360').split('x').map(Number)
  for (const landscape of landscapes)
    for (const condition of wanted) {
      const browser = await chromium.launch({
        executablePath: browserExecutable(),
        headless: true,
        args: [
          '--ignore-gpu-blocklist',
          ...(process.argv.includes('--software')
            ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
            : [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'vulkan'}`]),
        ],
      })
      try {
        const settings = {
          ...defaults,
          landscape: landscape as Settings['landscape'],
          ...conditions[condition],
          quality: (option('quality') ?? 'high') as Settings['quality'],
          camera: 'chase' as const,
          cinematicAutodrive: false,
          volume: 0,
        }
        const folder = `${out}/${landscape}-${condition}`
        const drive = async (to: string, again: ReadonlySet<number> | null) => {
          const page = await browser.newPage({ viewport: { width, height } })
          page.on('pageerror', (error) => console.log(`page error: ${error.message}`))
          await start(page, base, settings, Number(option('along') ?? 400))
          const last = again ? Math.max(...again) : seconds
          const found = await hunt(
            page,
            to,
            last,
            { width, height },
            option('frames') !== 'no',
            again,
          )
          await page.close()
          return found
        }
        const findings = await drive(folder, null)
        const crawls = findings.filter(({ kind }) => kind === 'crawl')
        const strays = findings.filter(({ kind }) => kind === 'stray')
        const doubts = new Set(
          findings.filter(({ kind }) => kind === 'change').map(({ time }) => time),
        )
        const sudden = doubts.size ? await drive(`${folder}/again`, doubts) : []
        console.log(
          `${landscape} ${condition}: ${sudden.length} sudden changes, ${doubts.size} seconds with slower ones, ${crawls.length} crawling regions, ${strays.length} stray pixels`,
        )
      } finally {
        await browser.close()
      }
    }
}
