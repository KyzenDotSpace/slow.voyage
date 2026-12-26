import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import type * as THREE from 'three'
import { browserExecutable } from './browser'
import { type Network, networks } from './load-profile'
import { servePages } from './pages-serve'

export interface PopCount {
  network: Network | 'none'
  effectiveType: string
  readyAfter: number
  frames: number
  pops: string[]
  vanishes: string[]
  crossFades: number
  lateAfterStart: string[]
  qualities: string[]
}

export interface Watch {
  pops: string[]
  vanishes: string[]
  crossFades: number
  frames: number
  qualities: string[]
  quality: string
  done: boolean
}

export const watchScenery = ({ limit, behind }: { limit: number; behind: boolean }) => {
  const voyage = Reflect.get(window, 'voyage')
  if (!voyage)
    throw new Error(
      'window.voyage is missing: use the dev server or build with VITE_EXPOSE_VOYAGE=yes',
    )
  const camera = voyage.camera
  const Vector = camera.position.constructor
  const Matrix = camera.matrixWorld.constructor
  const instance = new Matrix()
  const world = new Vector()
  const probe = new Vector()
  const report: Watch = {
    pops: [],
    vanishes: [],
    crossFades: 0,
    frames: 0,
    qualities: [],
    quality: '',
    done: false,
  }
  Reflect.set(window, 'popWatch', report)
  type Spot = { x: number; y: number; z: number; faded: boolean; owner: number; reach: number }
  const labels = new Map<number, string>()
  const wholes = new Map<number, string>()
  const places = new Map<number, Float32Array>()
  const moving = new Set<number>()
  type Place = { x: number; y: number; z: number }
  type Sight = { camera: typeof camera; eye: Place; shift: Place }
  let previous: (Sight & { keys: Map<string, Spot> }) | null = null
  const near = (x: number, z: number, from: { x: number; z: number }, reach: number) =>
    Math.hypot(x - from.x, z - from.z) <= reach
  const inView = (sight: Sight, spot: Spot) => {
    const { eye } = sight
    if (Math.hypot(spot.x - eye.x, spot.y - eye.y, spot.z - eye.z) > spot.reach) return false
    if (behind) return true
    probe
      .set(spot.x + sight.shift.x, spot.y + sight.shift.y, spot.z + sight.shift.z)
      .project(sight.camera)
    return Math.abs(probe.x) < 0.95 && Math.abs(probe.y) < 0.95 && probe.z > -1 && probe.z < 1
  }
  const cells = (keys: Map<string, Spot>) => {
    const taken = new Set<string>()
    for (const spot of keys.values())
      taken.add(`${Math.round(spot.x / 2)},${Math.round(spot.z / 2)}`)
    return taken
  }
  const occupied = (spot: Spot, taken: Set<string>) => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        if (taken.has(`${Math.round(spot.x / 2) + dx},${Math.round(spot.z / 2) + dz}`)) return true
    return false
  }
  const pooled = (object: THREE.Object3D) => {
    for (let node: THREE.Object3D | null = object; node; node = node.parent)
      if (node === voyage.terrain.boulders?.group) return true
    return false
  }
  const label = (object: THREE.Object3D, material: THREE.Material, count: number) => {
    if (labels.has(object.id)) return
    const chain: string[] = []
    const inBoulders = pooled(object)
    for (let node: THREE.Object3D | null = object; node; node = node.parent) {
      if (node !== object)
        chain.push(String(node.userData?.label || node.name || node.constructor.name))
    }
    labels.set(
      object.id,
      `${inBoulders ? 'boulders' : chain.slice(0, 3).join('<')} ${material.type} ${material.name} x${count}`,
    )
  }
  const started = performance.now()
  const stamp = () => `${((performance.now() - started) / 1000).toFixed(1)}s`
  const frame = () => {
    if (performance.now() - started > limit) {
      report.done = true
      return
    }
    report.frames++
    const quality = `${voyage.settings.quality}/${voyage.terrain.quality}`
    if (quality !== report.quality) {
      report.qualities.push(`${stamp()} ${quality}`)
      report.quality = quality
    }
    voyage.scene.updateMatrixWorld()
    const shift = new Vector().setFromMatrixPosition(voyage.scene.matrixWorld)
    const eye = new Vector().setFromMatrixPosition(camera.matrixWorld).sub(shift)
    const carParts = new Set<number>()
    voyage.car.group.traverse((part: THREE.Object3D) => carParts.add(part.id))
    const keys = new Map<string, Spot>()
    voyage.scene.traverseVisible((node: THREE.Object3D) => {
      const object = node as THREE.InstancedMesh & {
        isInstancedMesh?: boolean
        isSkinnedMesh?: boolean
      }
      if (
        !object.isMesh ||
        !object.geometry ||
        object.isSkinnedMesh ||
        moving.has(object.id) ||
        carParts.has(object.id)
      )
        return
      const material = Array.isArray(object.material) ? object.material[0] : object.material
      if (!material || material.visible === false) return
      const faded = String(material.customProgramCacheKey?.() ?? '').endsWith('-lod-fade')
      const reach = Math.min(150, Number(material.userData?.fadeEnd ?? 150))
      world.setFromMatrixPosition(object.matrixWorld).sub(shift)
      const whole = `${Math.round(world.x * 10)},${Math.round(world.y * 10)},${Math.round(world.z * 10)}`
      const was = wholes.get(object.id)
      wholes.set(object.id, whole)
      if (!object.isInstancedMesh && was !== undefined && was !== whole) {
        moving.add(object.id)
        return
      }
      if (object.isInstancedMesh) {
        if (object.count > 4000) return
        if (object.count < 400 && !pooled(object)) {
          const now = new Float32Array(object.count * 3)
          for (let index = 0; index < object.count; index++) {
            object.getMatrixAt(index, instance)
            instance.premultiply(object.matrixWorld)
            now.set(
              [
                (instance.elements[12] ?? 0) - shift.x,
                (instance.elements[13] ?? 0) - shift.y,
                (instance.elements[14] ?? 0) - shift.z,
              ],
              index * 3,
            )
          }
          const last = places.get(object.id)
          places.set(object.id, now)
          const glided = (index: number) => {
            const step = Math.hypot(
              (last?.[index * 3] ?? 0) - (now[index * 3] ?? 0),
              (last?.[index * 3 + 1] ?? 0) - (now[index * 3 + 1] ?? 0),
              (last?.[index * 3 + 2] ?? 0) - (now[index * 3 + 2] ?? 0),
            )
            return step > 0.05 && step < 5
          }
          if (
            last &&
            last.length === now.length &&
            Array.from({ length: object.count }, (_, index) => index).some(glided)
          ) {
            moving.add(object.id)
            return
          }
        }
        label(object, material, object.count)
        for (let index = 0; index < object.count; index++) {
          object.getMatrixAt(index, instance)
          instance.premultiply(object.matrixWorld)
          world.setFromMatrixPosition(instance).sub(shift)
          if (!near(world.x, world.z, eye, 170)) continue
          keys.set(
            `${object.geometry.id}:${Math.round(world.x)},${Math.round(world.y)},${Math.round(world.z)}`,
            {
              x: world.x,
              y: world.y,
              z: world.z,
              faded,
              owner: object.id,
              reach,
            },
          )
        }
        return
      }
      if (!near(world.x, world.z, eye, 170)) return
      label(object, material, 1)
      keys.set(`m${object.id}`, {
        x: world.x,
        y: world.y,
        z: world.z,
        faded,
        owner: object.id,
        reach,
      })
    })
    const sight: Sight = { camera: camera.clone(), eye, shift }
    if (previous) {
      const stood = cells(previous.keys)
      const standing = cells(keys)
      const say = (spot: Spot, key: string) =>
        `${stamp()} ${labels.get(spot.owner)} ${key} at ${Math.round(Math.hypot(spot.x - eye.x, spot.z - eye.z))} m`
      for (const [key, spot] of keys) {
        if (previous.keys.has(key) || moving.has(spot.owner)) continue
        if (spot.faded) report.crossFades++
        else if (inView(sight, spot) && inView(previous, spot) && !occupied(spot, stood))
          report.pops.push(say(spot, key))
      }
      for (const [key, spot] of previous.keys) {
        if (keys.has(key) || spot.faded || moving.has(spot.owner)) continue
        if (inView(sight, spot) && inView(previous, spot) && !occupied(spot, standing))
          report.vanishes.push(say(spot, key))
      }
    }
    previous = { ...sight, keys }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

export async function countPops(options: {
  url: string
  network: Network | 'none'
  seconds: number
  shots?: string
  behind?: boolean
}): Promise<PopCount> {
  const browser = await chromium.launch({
    executablePath: browserExecutable(),
    headless: true,
    args: ['--ignore-gpu-blocklist'],
  })
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    const page = await context.newPage()
    const client = await context.newCDPSession(page)
    await client.send('Network.enable')
    if (options.network !== 'none')
      await client.send('Network.emulateNetworkConditions', {
        offline: false,
        ...networks[options.network],
      })
    const opened = Date.now()
    await page.goto(options.url, { waitUntil: 'commit' })
    await page.waitForSelector('.intro.is-ready', { timeout: 280000 })
    const readyAfter = Date.now() - opened
    await page.waitForTimeout(1600)
    if (options.shots)
      await page.screenshot({ path: `${options.shots}/start-${options.network}.png` })
    const effectiveType = await page.evaluate(
      () => Reflect.get(navigator, 'connection')?.effectiveType ?? 'unknown',
    )
    const pressed = await page.evaluate(() => performance.now())
    await page.locator('.intro .primary-button').click()
    await page.waitForSelector('main.is-driving', { timeout: 20000 })
    await page.keyboard.press('y')
    await page.evaluate(watchScenery, {
      limit: options.seconds * 1000,
      behind: options.behind ?? false,
    })
    await page.waitForFunction(() => Reflect.get(window, 'popWatch')?.done, null, {
      timeout: (options.seconds + 60) * 1000,
      polling: 1000,
    })
    const watch: Watch = await page.evaluate(() => Reflect.get(window, 'popWatch'))
    const lateAfterStart = await page.evaluate(
      (at) =>
        (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
          .filter(
            (entry) =>
              entry.startTime < at &&
              entry.responseEnd > at &&
              /\.(avif|webp|glb|js)$/.test(entry.name),
          )
          .map(
            (entry) =>
              `${entry.name.split('/').pop()} +${((entry.responseEnd - at) / 1000).toFixed(1)}s`,
          ),
      pressed,
    )
    if (options.shots)
      await page.screenshot({ path: `${options.shots}/end-${options.network}.png` })
    return {
      network: options.network,
      effectiveType,
      readyAfter,
      frames: watch.frames,
      pops: watch.pops,
      vanishes: watch.vanishes,
      crossFades: watch.crossFades,
      lateAfterStart,
      qualities: watch.qualities,
    }
  } finally {
    await browser.close()
  }
}

if (import.meta.main) {
  const flags = process.argv.slice(2)
  const flag = (name: string, fallback: string) =>
    flags.find((entry) => entry.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
  const root = flag('root', '')
  const port = Number(process.env.PROFILE_PORT ?? 3061)
  const spot = flag('spot', 'highlands-42@0.0')
  const network = flag('network', 'none') as Network | 'none'
  const shots = flag('shots', '')
  if (shots) await mkdir(shots, { recursive: true })
  const server = root ? servePages(root, port) : null
  try {
    const base = root ? `http://127.0.0.1:${port}/` : flag('url', `http://127.0.0.1:${port}/`)
    const result = await countPops({
      url: `${base}#${spot}`,
      network,
      seconds: Number(flag('seconds', '60')),
      behind: flags.includes('--behind'),
      shots: shots || undefined,
    })
    console.log(
      `${network} (${result.effectiveType}): ready ${result.readyAfter} ms, ${result.frames} frames, ${result.pops.length} pops and ${result.vanishes.length} vanishes within each pool's visible range (150 m at most), ${result.crossFades} cross-faded, ${result.lateAfterStart.length} downloads finishing after Start`,
    )
    for (const [title, list] of [
      ['pops', result.pops],
      ['vanishes', result.vanishes],
      ['late', result.lateAfterStart],
      ['quality', result.qualities],
    ] as const)
      if (list.length) console.log(`${title}: ${list.slice(0, 12).join(' | ')}`)
  } finally {
    server?.stop(true)
  }
}
