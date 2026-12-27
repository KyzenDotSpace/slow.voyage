import { mkdir } from 'node:fs/promises'
import type { Page } from 'playwright-core'
import type * as THREE from 'three'
import { advance, openCapture, option, pace } from './media-capture'

export interface Tally {
  pass: string
  kind: string
  part: string
  draws: number
  instances: number
  triangles: number
  vertices: number
  tiny: number
  outside: number
  turned: number
}

const frozen = 1e-6
const reference = { width: 2937, height: 1700 }

export const countedScenes = ['forest', 'jungle', 'alpine', 'fjord'] as const

function installCounter(reference: { width: number; height: number }) {
  const voyage = Reflect.get(window, 'voyage')
  const renderer = voyage.renderer as THREE.WebGLRenderer
  const terrain = voyage.terrain
  type Row = {
    pass: string
    kind: string
    part: string
    draws: number
    instances: number
    triangles: number
    vertices: number
    tiny: number
    outside: number
    turned: number
  }
  type Drawn = THREE.Object3D & {
    material: THREE.Material
    isInstancedMesh?: boolean
    isBatchedMesh?: boolean
    isLine?: boolean
    isPoints?: boolean
    count: number
    instanceMatrix: THREE.InstancedBufferAttribute
    castShadow: boolean
  }
  const Matrix = voyage.camera.matrixWorld.constructor as typeof THREE.Matrix4
  let rows = new Map<string, Row>()
  let counting = false
  let mirrorOnly = false
  const mirrorFrames = 48
  const materialNames = new Map<unknown, string>()
  const learn = () => {
    materialNames.clear()
    for (const holder of [terrain, terrain.foliage, terrain.roadSurface, voyage.water, voyage.sky])
      for (const [key, value] of Object.entries(holder ?? {}))
        if ((value as THREE.Material)?.isMaterial) materialNames.set(value, key)
    const boulders = terrain.boulders
    if (boulders)
      for (const [name, kind] of Object.entries(boulders.kinds)) {
        const model = boulders.models.get(kind)
        for (const [index, part] of (model?.parts ?? []).entries()) {
          materialNames.set(part.material, `plant:${name}#${index}`)
          const loose = boulders.looseLooks.get(part.material)
          if (loose) materialNames.set(loose, `loose:${name}#${index}`)
        }
      }
  }
  const chainOf = (object: THREE.Object3D) => {
    const chain: string[] = []
    for (let node: THREE.Object3D | null = object; node; node = node.parent)
      chain.push(node.name || node.userData?.label || node.constructor.name)
    return chain
  }
  const corners = (geometry: THREE.BufferGeometry) =>
    geometry.index?.count ?? geometry.getAttribute('position').count
  const inside = (object: THREE.Object3D, root: THREE.Object3D | null | undefined) => {
    for (let node: THREE.Object3D | null = object; node; node = node.parent)
      if (node === root) return true
    return false
  }
  const traffic = voyage.traffic?.group ?? null
  const kindOf = (object: Drawn, geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const chain = chainOf(object)
    const name = materialNames.get(object.material ?? material) ?? ''
    const label = `${name || material.name || material.type}/${object.name || object.constructor.name}/${geometry.id}`
    if (inside(object, voyage.car.group))
      return ['own car', `${chain.slice(0, 3).join('<')}/${material.name || material.type}`]
    if (traffic && inside(object, traffic)) return ['traffic', chain.slice(0, 2).join('<')]
    if (chain.some((entry) => entry === 'tree-pool')) {
      const variant = terrain.foliage.treeGeometries.findIndex(
        (shape: THREE.BufferGeometry) =>
          shape.getAttribute('position') === geometry.getAttribute('position'),
      )
      return [
        variant === 2 || variant === 3 ? 'shrubs' : 'tree crowns and trunks',
        `pool ${object.name} v${variant} x${geometry.index ? geometry.index.count / 3 : 0}`,
      ]
    }
    if (inside(object, terrain.scenery.group)) return ['far trees and plants', label]
    if (name.startsWith('plant:'))
      return ['ferns, small plants, rocks', `${name} x${corners(geometry) / 3}`]
    if (name.startsWith('loose:')) return ['ferns, small plants, rocks', name]
    if (inside(object, terrain.open.group)) return ['open ground', label.replace(/\/\d+$/, '')]
    if (name === 'grassMaterial' || object.name.includes('grassMaterial'))
      return ['corridor ground', label]
    if (name === 'palmMaterial')
      return [geometry === terrain.fern ? 'jungle ferns' : 'palms', `x${corners(geometry) / 3}`]
    if (inside(object, terrain.farShadows?.group)) return ['far shadows', 'far-shadows']
    if (object.name === 'shade') return ['contact shade', 'shade']
    if (name === 'bladeMaterial' || name === 'roamingMaterial')
      return ['grass', object.name || 'blade']
    if (object.isBatchedMesh) return ['sections', `${name}/${object.name}`]
    return ['other', `${chain.slice(0, 4).join('<')}|${label}`]
  }
  const seen = new Matrix()
  const placed = new Matrix()
  let points = new Float32Array(3000)
  const original = renderer.renderBufferDirect.bind(renderer)
  renderer.renderBufferDirect = ((
    camera: THREE.Camera,
    scene: THREE.Scene,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    object: Drawn,
    group: { start: number; count: number } | null,
  ) => {
    if (counting && !object.isLine && !object.isPoints) {
      const target = renderer.getRenderTarget()
      const shadow =
        renderer.shadowMap.autoUpdate !== undefined && camera === voyage.sun.shadow.camera
      const main = camera === voyage.camera
      const face = voyage.mirror?.rig?.children?.includes(camera)
      const pass = shadow
        ? 'sun shadow'
        : main
          ? 'picture'
          : face
            ? 'mirror'
            : `${(camera as THREE.OrthographicCamera).isOrthographicCamera ? 'flat' : 'camera'}`
      const [kind, part] = kindOf(object, geometry, material) as [string, string]
      if (pass !== 'flat' && mirrorOnly === (pass === 'mirror')) {
        const width = main ? reference.width : (target?.width ?? reference.width)
        const height = main ? reference.height : (target?.height ?? reference.height)
        const key = `${pass}|${kind}|${part}`
        let row = rows.get(key)
        if (!row) {
          row = {
            pass,
            kind,
            part,
            draws: 0,
            instances: 0,
            triangles: 0,
            vertices: 0,
            tiny: 0,
            outside: 0,
            turned: 0,
          }
          rows.set(key, row)
        }
        row.draws++
        const position = geometry.getAttribute('position')
        const index = geometry.index
        const from = geometry.drawRange.start
        const most = index ? index.count : position.count
        const spans: { start: number; count: number; matrix: THREE.Matrix4 | null }[] = []
        if (object.isBatchedMesh) {
          const batch = object as unknown as {
            _multiDrawStarts: Int32Array
            _multiDrawCounts: Int32Array
            _multiDrawCount: number
            _indirectTexture: { image: { data: Uint32Array } }
            getMatrixAt(id: number, into: THREE.Matrix4): void
          }
          const size = index ? index.array.BYTES_PER_ELEMENT : 1
          for (let at = 0; at < batch._multiDrawCount; at++) {
            const matrix = new Matrix()
            batch.getMatrixAt(batch._indirectTexture.image.data[at] as number, matrix)
            spans.push({
              start: (batch._multiDrawStarts[at] as number) / size,
              count: batch._multiDrawCounts[at] as number,
              matrix,
            })
          }
        } else {
          let start = Math.max(from, group?.start ?? 0)
          let end = Math.min(
            most,
            from + geometry.drawRange.count,
            group ? group.start + group.count : Infinity,
          )
          if ((material as THREE.MeshBasicMaterial).wireframe) end = start = 0
          const copies = object.isInstancedMesh ? object.count : 1
          for (let copy = 0; copy < copies; copy++)
            spans.push({ start, count: Math.max(0, end - start), matrix: null })
        }
        const side = material.side
        seen
          .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
          .multiply(object.matrixWorld)
        const array = position.array as Float32Array
        const unit = !position.normalized
          ? 1
          : 1 /
            (2 **
              (array.BYTES_PER_ELEMENT * 8 - (array.constructor.name.startsWith('Int') ? 1 : 0)) -
              1)
        const flat = (position as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
        const stride = flat
          ? (position as THREE.InterleavedBufferAttribute).data.stride
          : position.itemSize
        const offset = flat ? (position as THREE.InterleavedBufferAttribute).offset : 0
        const data = flat
          ? ((position as THREE.InterleavedBufferAttribute).data.array as Float32Array)
          : array
        for (const [copy, span] of spans.entries()) {
          placed.copy(seen)
          if (span.matrix) placed.multiply(span.matrix)
          else if (object.isInstancedMesh) {
            const one = new Matrix().fromArray(object.instanceMatrix.array, copy * 16)
            placed.multiply(one)
          }
          const e = placed.elements
          if (points.length < position.count * 4) points = new Float32Array(position.count * 4)
          let low = Infinity
          let high = -1
          for (let at = span.start; at < span.start + span.count; at++) {
            const vertex = index ? (index.array[at] as number) : at
            if (vertex < low) low = vertex
            if (vertex > high) high = vertex
          }
          for (let vertex = low; vertex <= high; vertex++) {
            const x = (data[vertex * stride + offset] as number) * unit
            const y = (data[vertex * stride + offset + 1] as number) * unit
            const z = (data[vertex * stride + offset + 2] as number) * unit
            points[vertex * 4] =
              (e[0] as number) * x + (e[4] as number) * y + (e[8] as number) * z + (e[12] as number)
            points[vertex * 4 + 1] =
              (e[1] as number) * x + (e[5] as number) * y + (e[9] as number) * z + (e[13] as number)
            points[vertex * 4 + 2] =
              (e[2] as number) * x +
              (e[6] as number) * y +
              (e[10] as number) * z +
              (e[14] as number)
            points[vertex * 4 + 3] =
              (e[3] as number) * x +
              (e[7] as number) * y +
              (e[11] as number) * z +
              (e[15] as number)
          }
          row.instances++
          row.triangles += span.count / 3
          row.vertices += Math.max(0, high - low + 1)
          for (let at = span.start; at + 2 < span.start + span.count; at += 3) {
            const a = (index ? (index.array[at] as number) : at) * 4
            const b = (index ? (index.array[at + 1] as number) : at + 1) * 4
            const c = (index ? (index.array[at + 2] as number) : at + 2) * 4
            const aw = points[a + 3] as number
            const bw = points[b + 3] as number
            const cw = points[c + 3] as number
            let out = false
            for (let axis = 0; axis < 3 && !out; axis++) {
              const pa = points[a + axis] as number
              const pb = points[b + axis] as number
              const pc = points[c + axis] as number
              out = (pa > aw && pb > bw && pc > cw) || (pa < -aw && pb < -bw && pc < -cw)
            }
            if (out) {
              row.outside++
              continue
            }
            if (aw <= 0 || bw <= 0 || cw <= 0) continue
            const ax = (points[a] as number) / aw
            const ay = (points[a + 1] as number) / aw
            const bx = (points[b] as number) / bw
            const by = (points[b + 1] as number) / bw
            const cx = (points[c] as number) / cw
            const cy = (points[c + 1] as number) / cw
            const twice = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
            if ((side === 0 && twice <= 0) || (side === 1 && twice >= 0)) {
              row.turned++
              continue
            }
            if ((Math.abs(twice) * width * height) / 8 < 1) row.tiny++
          }
        }
      }
    }
    return original(camera, scene, geometry, material, object, group as THREE.GeometryGroup)
  }) as typeof renderer.renderBufferDirect
  Reflect.set(window, 'countTriangles', () => {
    learn()
    rows = new Map()
    counting = true
    renderer.info.autoReset = false
    renderer.info.reset()
    voyage.drawScene()
    const total = renderer.info.render.triangles
    const calls = renderer.info.render.calls
    mirrorOnly = true
    for (let frame = 0; frame < mirrorFrames; frame++) voyage.drawScene()
    mirrorOnly = false
    counting = false
    renderer.info.autoReset = true
    for (const row of rows.values())
      if (row.pass === 'mirror')
        for (const field of [
          'draws',
          'instances',
          'triangles',
          'vertices',
          'tiny',
          'outside',
          'turned',
        ] as const)
          row[field] /= mirrorFrames
    return {
      rows: [...rows.values()],
      total,
      calls,
      programs: renderer.info.programs?.length ?? 0,
      textures: renderer.info.memory.textures,
      geometries: renderer.info.memory.geometries,
    }
  })
}

export async function openGame(width: number, height: number) {
  const { browser, page } = await openCapture(width, height, 1)
  await page.addInitScript((scale) => {
    let state = 20260601
    Math.random = () => {
      state = (state + 0x6d2b79f5) | 0
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }
    ;(window as unknown as { timeScale: number }).timeScale = scale
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 12 })
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 16 })
    for (const kind of [WebGLRenderingContext, WebGL2RenderingContext]) {
      const read = kind.prototype.getParameter
      kind.prototype.getParameter = function (name: number) {
        return name === 37446
          ? 'ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max)'
          : read.call(this, name)
      }
    }
    const muted = new WeakSet<object>()
    const mute = (holder: object | null) => {
      if (!holder || muted.has(holder)) return holder
      muted.add(holder)
      const calls = holder as Record<string, (...values: unknown[]) => void>
      for (const name of [
        'drawElements',
        'drawArrays',
        'drawElementsInstanced',
        'drawArraysInstanced',
        'multiDrawElementsWEBGL',
        'multiDrawArraysWEBGL',
      ]) {
        const draw = calls[name]
        if (!draw) continue
        calls[name] = function (...values) {
          if (Reflect.get(window, 'painting')) draw.apply(this, values)
        }
      }
      return holder
    }
    mute(WebGL2RenderingContext.prototype)
    const context = WebGL2RenderingContext.prototype as unknown as {
      getExtension(name: string): object | null
    }
    const extend = context.getExtension
    context.getExtension = function (name) {
      const found = extend.call(this, name)
      return name === 'WEBGL_multi_draw' ? mute(found) : found
    }
  }, frozen)
  return { browser, page }
}

export async function start(
  page: Page,
  base: string,
  landscape: string,
  seed: number,
  metres: number,
  settings: Record<string, unknown>,
) {
  await page.goto(`${base}#${landscape}-${seed}@${metres / 1000}`)
  await page.evaluate(
    (value) => {
      localStorage.setItem('slow-voyage-settings', JSON.stringify(value))
      localStorage.setItem('slow-voyage-quality-chosen', 'yes')
    },
    {
      quality: 'high',
      volume: 0,
      weather: 'clear',
      daylight: 'day',
      season: 'summer',
      camera: 'chase',
      landscape,
      seed,
      ...settings,
    },
  )
  await page.goto(
    `${base}?scene=${landscape}-${metres}-${settings.camera ?? 'chase'}#${landscape}-${seed}@${metres / 1000}`,
  )
  const began = Date.now()
  while (Date.now() - began < 280000) {
    await page.clock.runFor(100)
    if (await page.locator('.intro .primary-button:not([disabled])').count()) break
    await Bun.sleep(50)
  }
  await page.locator('.intro .primary-button').click({ timeout: 20000 })
  await page.evaluate(() => {
    const voyage = Reflect.get(window, 'voyage')
    voyage.easeQuality = () => {}
    voyage.quality.step = () => null
  })
}

export async function settle(page: Page, limit = 400) {
  let calm = 0
  for (let frames = 0; calm < 4 && frames < limit; frames += 2) {
    await advance(page, 2)
    const busy = await page.evaluate(() => {
      const { terrain, incoming, warmth } = Reflect.get(window, 'voyage')
      return (
        terrain.builds.size +
        terrain.open.field.pending +
        terrain.scenery.field.pending +
        (terrain.rebuilding ? 1 : 0) +
        (terrain.boulders && !terrain.boulders.loaded ? 1 : 0) +
        (incoming ? 1 : 0) +
        (warmth && warmth.share < 1 ? 0 : 0)
      )
    })
    calm = busy === 0 ? calm + 1 : 0
    await Bun.sleep(busy ? 20 : 60)
  }
}

export async function paint(page: Page, on: boolean) {
  await page.evaluate((value) => {
    Reflect.set(window, 'painting', value)
    const { cinema, ultra } = Reflect.get(window, 'voyage')
    for (const pipeline of [cinema, ultra]) if (pipeline) pipeline.frame = 0
  }, on)
}

export async function count(page: Page) {
  await page.evaluate(() => {
    if (!Reflect.get(window, '__name')) Reflect.set(window, '__name', (value: unknown) => value)
  })
  if (!(await page.evaluate(() => Boolean(Reflect.get(window, 'countTriangles')))))
    await page.evaluate(installCounter, reference)
  return (await page.evaluate(() => Reflect.get(window, 'countTriangles')())) as {
    rows: Tally[]
    total: number
    calls: number
    programs: number
    textures: number
    geometries: number
  }
}

export function byKind(rows: readonly Tally[]) {
  const kinds = new Map<string, Tally>()
  for (const row of rows) {
    const key = `${row.pass}|${row.kind}`
    const known = kinds.get(key)
    if (!known) {
      kinds.set(key, { ...row, part: '' })
      continue
    }
    for (const field of [
      'draws',
      'instances',
      'triangles',
      'vertices',
      'tiny',
      'outside',
      'turned',
    ] as const)
      known[field] += row[field]
  }
  return [...kinds.values()].sort((a, b) => b.triangles - a.triangles)
}

if (import.meta.main) {
  const base = option('url') ?? 'http://127.0.0.1:3002/'
  const out = option('out') ?? '.review/triangles'
  const metres = Number(option('at') ?? 4417)
  const seed = Number(option('seed') ?? 42)
  const width = Number(option('width') ?? 864)
  const height = Math.round((width * reference.height) / reference.width)
  const scenes = (option('landscapes') ?? countedScenes.join(',')).split(',')
  const cameras = (option('cameras') ?? 'chase,cockpit').split(',')
  const verbose = process.argv.includes('--verbose')
  const pictured = process.argv.includes('--pictures')
  await mkdir(out, { recursive: true })
  const { browser, page } = await openGame(width, height)
  page.on('pageerror', (error) => console.error(error.message))
  try {
    for (const landscape of scenes)
      for (const camera of cameras) {
        const began = Date.now()
        const say = (step: string) =>
          verbose && console.log(`${step} ${((Date.now() - began) / 1000).toFixed(1)} s`)
        await start(page, base, landscape, seed, metres, { camera })
        say('started')
        await settle(page)
        say('settled')
        await pace(page, 1)
        await advance(page, 90)
        await pace(page, frozen)
        await settle(page)
        say('ready')
        const result = await count(page)
        say('counted')
        const name = `${landscape}-${camera}`
        if (pictured) {
          await paint(page, true)
          await advance(page, Number(option('frames') ?? 6))
        }
        await Bun.write(`${out}/${name}.json`, JSON.stringify(result, null, 1))
        if (pictured) await page.screenshot({ path: `${out}/${name}.png` })
        await paint(page, false)
        if (process.argv.includes('--kinds'))
          for (const { pass, kind, triangles, draws } of byKind(result.rows).slice(0, 16))
            console.log(`  ${pass}, ${kind}: ${Math.round(triangles)} in ${draws} draws`)
        console.log(
          `${name}: ${result.total} triangles, ${result.calls} draws, ${result.programs} programs`,
        )
      }
  } finally {
    await browser.close()
  }
}
