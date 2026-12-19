import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { PNG } from 'pngjs'
import { originLayout } from '../src/game/origin'
import { advance, openCapture, option } from './media-capture'

const base = option('url') ?? 'http://localhost:3002/'
const label = option('label') ?? 'run'
const spots = (option('km') ?? '0,200,600').split(',').map(Number)
const landscape = option('landscape') ?? 'jungle'
const seed = option('seed') ?? '42'
const quality = option('quality') ?? 'high'
const measured = Number(option('frames') ?? 120)
const lead = Number(option('lead') ?? 420)
const folder = join('.review', 'far-drive', label)

interface Precision {
  points: number
  screen: number[]
  shadow: number[]
  stored: number
  scene: number
}

interface FrameReading {
  s: number
  x: number
  offset: number
  speed: number
  grounded: number
  wheels: number
  camera: [number, number, number]
  car: [number, number, number]
  precision: Precision
}

async function measure(page: Page): Promise<FrameReading> {
  return page.evaluate(() => {
    type Matrix = { elements: number[] }
    type Node = {
      visible: boolean
      isMesh?: boolean
      isInstancedMesh?: boolean
      count?: number
      instanceMatrix?: { array: Float32Array }
      geometry?: {
        getAttribute(name: string):
          | {
              array: ArrayLike<number>
              count: number
              itemSize: number
              isInterleavedBufferAttribute?: boolean
            }
          | undefined
      }
      matrixWorld: Matrix
      modelViewMatrix: Matrix
      children: Node[]
      layers: { test(other: unknown): boolean }
    }
    const voyage = (
      window as unknown as {
        voyage: {
          scene: Node
          camera: Node & {
            matrixWorldInverse: Matrix
            projectionMatrix: Matrix
            position: { x: number; y: number; z: number }
            layers: unknown
          }
          car: { group: { position: { x: number; y: number; z: number } } }
          sun: { shadow: { matrix: Matrix; mapSize: { x: number } } }
          physics: {
            s: number
            x: number
            speed: number
            suspension: { wheels: { contact: boolean }[] }
          }
          world: { road(s: number): { x: number } }
          renderer: { domElement: HTMLCanvasElement }
        }
      }
    ).voyage
    const f = Math.fround
    const at = (values: ArrayLike<number>, index: number) => values[index] ?? 0
    const transform32 = (m: number[], x: number, y: number, z: number) => {
      const e = m.map(f)
      const out = [0, 0, 0, 0]
      for (let row = 0; row < 4; row++) {
        let sum = f(f(at(e, row) * x) + f(at(e, row + 4) * y))
        sum = f(sum + f(at(e, row + 8) * z))
        out[row] = f(sum + at(e, row + 12))
      }
      return out
    }
    const transform64 = (m: number[], x: number, y: number, z: number) => {
      const out = [0, 0, 0, 0]
      for (let row = 0; row < 4; row++)
        out[row] = at(m, row) * x + at(m, row + 4) * y + at(m, row + 8) * z + at(m, row + 12)
      return out
    }
    const multiply = (a: number[], b: number[]) => {
      const out = new Array<number>(16).fill(0)
      for (let row = 0; row < 4; row++)
        for (let column = 0; column < 4; column++)
          for (let k = 0; k < 4; k++)
            out[column * 4 + row] =
              at(out, column * 4 + row) + at(a, k * 4 + row) * at(b, column * 4 + k)
      return out
    }
    const { camera, sun } = voyage
    const local = camera.position
    const width = voyage.renderer.domElement.clientWidth
    const height = voyage.renderer.domElement.clientHeight
    const projection = camera.projectionMatrix.elements
    const view = camera.matrixWorldInverse.elements
    const shadowMatrix = sun.shadow.matrix.elements
    const shadowSize = sun.shadow.mapSize.x
    const eye = {
      x: camera.matrixWorld.elements[12] ?? 0,
      y: camera.matrixWorld.elements[13] ?? 0,
      z: camera.matrixWorld.elements[14] ?? 0,
    }
    const screen: number[] = []
    const shadow: number[] = []
    let stored = 0
    let scene = 0
    let points = 0
    const visit = (node: Node) => {
      if (!node.visible) return
      for (const child of node.children) visit(child)
      if (!node.isMesh || !node.geometry) return
      const attribute = node.geometry.getAttribute('position')
      if (!attribute || attribute.isInterleavedBufferAttribute || attribute.itemSize !== 3) return
      const model = node.matrixWorld.elements
      const instances =
        node.isInstancedMesh && node.instanceMatrix ? Math.min(node.count ?? 0, 400) : 1
      const step = Math.max(1, Math.floor(attribute.count / 300))
      for (let instance = 0; instance < instances; instance++) {
        let local = model
        if (node.isInstancedMesh && node.instanceMatrix)
          local = Array.from(node.instanceMatrix.array.subarray(instance * 16, instance * 16 + 16))
        const full = node.isInstancedMesh ? multiply(model, local) : model
        const modelView64 = multiply(view, full)
        for (let index = 0; index < attribute.count; index += step) {
          const x = attribute.array[index * 3] as number
          const y = attribute.array[index * 3 + 1] as number
          const z = attribute.array[index * 3 + 2] as number
          const world = transform64(full, x, y, z)
          const dx = (world[0] ?? 0) - eye.x
          const dy = (world[1] ?? 0) - eye.y
          const dz = (world[2] ?? 0) - eye.z
          const reach = Math.hypot(dx, dy, dz)
          if (reach > 40 || reach < 2) continue
          const exact = transform64(modelView64, x, y, z)
          if ((exact[2] ?? 0) > -2) continue
          let viewed: number[]
          if (node.isInstancedMesh) {
            const placed = transform32(local, x, y, z)
            viewed = transform32(
              multiply(view, model),
              placed[0] ?? 0,
              placed[1] ?? 0,
              placed[2] ?? 0,
            )
          } else viewed = transform32(modelView64, x, y, z)
          const clip32 = transform32(projection, viewed[0] ?? 0, viewed[1] ?? 0, viewed[2] ?? 0)
          const clip64 = transform64(projection, exact[0] ?? 0, exact[1] ?? 0, exact[2] ?? 0)
          const px =
            ((clip32[0] ?? 0) / (clip32[3] ?? 1) - (clip64[0] ?? 0) / (clip64[3] ?? 1)) *
            width *
            0.5
          const py =
            ((clip32[1] ?? 0) / (clip32[3] ?? 1) - (clip64[1] ?? 0) / (clip64[3] ?? 1)) *
            height *
            0.5
          screen.push(Math.hypot(px, py))
          const world32 = node.isInstancedMesh
            ? (() => {
                const placed = transform32(local, x, y, z)
                return transform32(model, placed[0] ?? 0, placed[1] ?? 0, placed[2] ?? 0)
              })()
            : transform32(model, x, y, z)
          const shadow32 = transform32(
            shadowMatrix,
            world32[0] ?? 0,
            world32[1] ?? 0,
            world32[2] ?? 0,
          )
          const shadow64 = transform64(shadowMatrix, world[0] ?? 0, world[1] ?? 0, world[2] ?? 0)
          shadow.push(
            Math.hypot(
              (shadow32[0] ?? 0) - (shadow64[0] ?? 0),
              (shadow32[1] ?? 0) - (shadow64[1] ?? 0),
            ) * shadowSize,
          )
          stored = Math.max(stored, Math.abs(x), Math.abs(y), Math.abs(z))
          scene = Math.max(scene, Math.abs(world[0] ?? 0), Math.abs(world[2] ?? 0))
          points++
        }
      }
    }
    visit(voyage.scene)
    const p = voyage.physics
    const car = voyage.car.group.position
    return {
      s: p.s,
      x: p.x,
      offset: p.x - voyage.world.road(p.s).x,
      speed: p.speed,
      grounded: p.suspension.wheels.filter((wheel) => wheel.contact).length,
      wheels: p.suspension.wheels.length,
      camera: [local.x, local.y, local.z] as [number, number, number],
      car: [car.x, car.y, car.z] as [number, number, number],
      precision: { points, screen, shadow, stored, scene },
    }
  })
}

const quantile = (values: number[], q: number) => {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0
}
const largest = (values: number[]) => values.reduce((top, value) => Math.max(top, value), 0)
const rms = (values: number[]) =>
  Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / Math.max(1, values.length))

function roughness(track: [number, number, number][]) {
  const bends: number[] = []
  for (let index = 1; index < track.length - 1; index++) {
    const [a, b, c] = [track[index - 1], track[index], track[index + 1]]
    if (!a || !b || !c) continue
    bends.push(Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1], a[2] - 2 * b[2] + c[2]))
  }
  return { rms: rms(bends), max: largest(bends) }
}

async function start(page: Page, km: number) {
  await page.addInitScript((quality) => {
    localStorage.setItem(
      'slow-voyage-settings',
      JSON.stringify({ quality, volume: 0, weather: 'clear', camera: 'chase', cruiseSpeed: 90 }),
    )
    localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  }, quality)
  await page.goto(`${base}#${landscape}-${seed}@${km}`)
  for (let wait = 0; wait < 3600; wait++) {
    await page.clock.runFor(100)
    if (await page.locator('.intro .primary-button:not([disabled])').count()) break
    await Bun.sleep(50)
  }
  await page.locator('.intro .primary-button').click()
  await page.keyboard.press('f')
  await advance(page, lead)
  await page.addStyleTag({ content: '.drive > :not(canvas) { display: none !important; }' })
}

async function drive(km: number) {
  const { browser, page } = await openCapture(1280, 720, 1)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 400))
  })
  try {
    await start(page, km)
    const readings: FrameReading[] = []
    for (let frame = 0; frame < measured; frame++) {
      await advance(page, 1)
      readings.push(await measure(page))
      if (frame === Math.floor(measured / 2))
        await page.screenshot({ path: join(folder, `${landscape}-${km}km-chase.png`) })
    }
    await page.screenshot({
      path: join(folder, `${landscape}-${km}km-road.png`),
      clip: { x: 340, y: 430, width: 600, height: 290 },
    })
    const screen = readings.flatMap((reading) => reading.precision.screen)
    const shadow = readings.flatMap((reading) => reading.precision.shadow)
    const first = readings[0]
    const last = readings[readings.length - 1]
    const summary = {
      km,
      at: { s: Math.round(first?.s ?? 0), until: Math.round(last?.s ?? 0) },
      points: screen.length,
      vertexPx: { rms: rms(screen), p95: quantile(screen, 0.95), max: largest(screen) },
      shadowTexels: { rms: rms(shadow), p95: quantile(shadow, 0.95), max: largest(shadow) },
      storedMax: Math.max(...readings.map((reading) => reading.precision.stored)),
      sceneMax: Math.max(...readings.map((reading) => reading.precision.scene)),
      camera: roughness(readings.map((reading) => reading.camera)),
      car: roughness(readings.map((reading) => reading.car)),
      offset: {
        mean: readings.reduce((sum, reading) => sum + reading.offset, 0) / readings.length,
        spread:
          Math.max(...readings.map((reading) => reading.offset)) -
          Math.min(...readings.map((reading) => reading.offset)),
      },
      speed: readings.reduce((sum, reading) => sum + reading.speed, 0) / readings.length,
      contactLoss: readings.filter((reading) => reading.grounded < reading.wheels).length,
      errors,
    }
    await writeFile(join(folder, `${landscape}-${km}km.json`), JSON.stringify(summary, null, 2))
    return summary
  } finally {
    await browser.close()
  }
}

async function frameDiff(page: Page, previous: Buffer | null) {
  const shot = await page.screenshot({ clip: { x: 160, y: 300, width: 960, height: 420 } })
  if (!previous) return { shot, change: 0 }
  const a = PNG.sync.read(previous).data
  const b = PNG.sync.read(shot).data
  let total = 0
  for (let index = 0; index < a.length; index += 4)
    total +=
      Math.abs((a[index] ?? 0) - (b[index] ?? 0)) +
      Math.abs((a[index + 1] ?? 0) - (b[index + 1] ?? 0)) +
      Math.abs((a[index + 2] ?? 0) - (b[index + 2] ?? 0))
  return { shot, change: total / (a.length / 4) / 3 }
}

interface Probed {
  voyage: {
    follow(s: number): void
    render(time: number): void
    lastTime: number
    physics: { s: number }
    scene: { position: { z: number } }
  }
}

async function rebaseProbe(km: number) {
  const { browser, page } = await openCapture(1280, 720, 1)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    await start(page, km)
    const state = () =>
      page.evaluate(() => {
        const { voyage } = window as unknown as Probed
        return { origin: voyage.scene.position.z, s: voyage.physics.s }
      })
    const driving: { frame: number; origin: number; s: number; change: number }[] = []
    let previous: Buffer | null = null
    let crossed = -1
    for (let frame = 0; frame < 3000 && (crossed < 0 || frame < crossed + 8); frame++) {
      await advance(page, 1)
      const here = await state()
      const before = driving[driving.length - 1]
      if (crossed < 0 && before && before.origin !== here.origin) crossed = frame
      if (crossed < 0 && here.s - here.origin < originLayout.reach - 4) {
        driving.push({ frame, ...here, change: Number.NaN })
        previous = null
        continue
      }
      const had = previous !== null
      const shot = await frameDiff(page, previous)
      previous = shot.shot
      driving.push({
        frame,
        ...here,
        change: had ? shot.change : Number.NaN,
      })
    }
    const parked: { step: string; origin: number; change: number }[] = []
    let last = (await frameDiff(page, null)).shot
    for (const step of ['same frame', 'same frame', 'rebase', 'rebase', 'same frame']) {
      await page.evaluate((rebase) => {
        const { voyage } = window as unknown as Probed
        if (rebase) {
          const origin = voyage.scene.position.z
          voyage.follow(origin + (voyage.physics.s >= origin ? 1025 : -1025))
        }
        voyage.render(voyage.lastTime)
      }, step === 'rebase')
      const shot = await frameDiff(page, last)
      last = shot.shot
      parked.push({ step, origin: (await state()).origin, change: shot.change })
      if (step === 'rebase' && parked.length === 3)
        await page.screenshot({ path: join(folder, `${landscape}-${km}km-rebased-frame.png`) })
    }
    const result = {
      km,
      crossed,
      driving: driving.filter((entry) => !Number.isNaN(entry.change)),
      parked,
      errors,
    }
    await writeFile(
      join(folder, `${landscape}-${km}km-rebase.json`),
      JSON.stringify(result, null, 2),
    )
    return result
  } finally {
    await browser.close()
  }
}

async function pose(km: number) {
  const { browser, page } = await openCapture(1280, 720, 1)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    await start(page, km)
    await page.keyboard.press('f')
    await page.evaluate(
      (s) => {
        const { voyage } = window as unknown as {
          voyage: { travelTo(s: number): void; physics: { speed: number } }
        }
        voyage.travelTo(s)
        voyage.physics.speed = 0
      },
      km * 1000 + 400,
    )
    await advance(page, 360)
    await page.screenshot({ path: join(folder, `${landscape}-${km}km-pose.png`) })
    await page.screenshot({
      path: join(folder, `${landscape}-${km}km-pose-road.png`),
      clip: { x: 340, y: 430, width: 600, height: 290 },
    })
    return { km, errors }
  } finally {
    await browser.close()
  }
}

await mkdir(folder, { recursive: true })
if (process.argv.includes('--pose')) {
  for (const km of spots) console.log(JSON.stringify(await pose(km)))
  process.exit(0)
}
if (process.argv.includes('--probe')) {
  for (const km of spots) console.log(JSON.stringify(await rebaseProbe(km)))
  process.exit(0)
}
const results = []
for (const km of spots) {
  const result = await drive(km)
  results.push(result)
  console.log(JSON.stringify(result))
}
await writeFile(join(folder, `${landscape}-summary.json`), JSON.stringify(results, null, 2))
console.table(
  results.map((result) => ({
    km: result.km,
    'vertex px rms': result.vertexPx.rms.toFixed(3),
    'vertex px max': result.vertexPx.max.toFixed(2),
    'shadow texel rms': result.shadowTexels.rms.toFixed(3),
    'shadow texel max': result.shadowTexels.max.toFixed(2),
    'stored max m': Math.round(result.storedMax),
    'camera d2 rms': result.camera.rms.toExponential(2),
    'car d2 rms': result.car.rms.toExponential(2),
    'lane spread m': result.offset.spread.toFixed(2),
    'contact loss frames': result.contactLoss,
  })),
)
