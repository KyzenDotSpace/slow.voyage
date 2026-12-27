import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { GarageSites, garageStreaming } from './garage-sites'
import { garagesNear } from './garages'
import { groundLayout } from './ground-grid'
import type { Landscape } from './landscapes'
import { probeDetail, ReflectionProbe } from './reflection-probe'
import { specimens } from './specimens'
import { drawnParts } from './start-order'
import { StaticGroup } from './static-group'
import { finished } from './steps'
import { Terrain } from './terrain'
import { UltraPipeline } from './ultra'
import { uploads } from './upload-desk'
import { defaults, World } from './world'

const page = globalThis as { document?: unknown }
const { document: held } = page

function answers(known: Record<string, unknown> = {}) {
  const blank: unknown = new Proxy(() => blank, {
    get: (_, name) => {
      if (typeof name === 'string' && name in known) return known[name]
      if (typeof name === 'string' && /^[A-Z][A-Z0-9_]+$/.test(name)) return name
      return name === Symbol.toPrimitive ? () => 0 : blank
    },
    set: () => true,
    apply: () => blank,
  })
  return blank
}

const limits: Record<string, unknown> = {
  VERSION: 'WebGL 2.0',
  SCISSOR_BOX: new Int32Array(4),
  VIEWPORT: new Int32Array(4),
}

function context(texts: string[]) {
  return answers({
    getContextAttributes: () => ({ alpha: true }),
    getParameter: (name: string) => limits[name] ?? 4096,
    getExtension: () => answers(),
    getSupportedExtensions: () => [],
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    shaderSource: (_: unknown, text: string) => texts.push(text),
    createProgram: () => ({}),
    createShader: () => ({}),
    createTexture: () => ({}),
    createBuffer: () => ({}),
    createFramebuffer: () => ({}),
    createVertexArray: () => ({}),
    isContextLost: () => false,
  })
}

function paper() {
  const idle = () => {}
  return {
    width: 0,
    height: 0,
    style: {},
    getContext: () => answers(),
    addEventListener: idle,
    removeEventListener: idle,
  }
}

beforeAll(() => {
  page.document = { createElement: paper, createElementNS: paper }
})

afterAll(async () => {
  await new Promise((settle) => setTimeout(settle, 50))
  page.document = held
  uploads.clear()
})

function land(landscape: Landscape) {
  const texts: string[] = []
  const renderer = new THREE.WebGLRenderer({
    canvas: paper() as unknown as HTMLCanvasElement,
    context: context(texts) as WebGL2RenderingContext,
  })
  const scene = new THREE.Scene()
  const terrain = new Terrain(scene, new World({ ...defaults, landscape }), 'high', false)
  if (terrain.boulders) terrain.boulders.failed = false
  for (let id = 3; id < 9; id++) {
    const group = new StaticGroup()
    finished(terrain.buildTile(id, groundLayout.fullRows, group))
    scene.add(group)
  }
  terrain.sections.update()
  const warming = specimens(terrain.specimens())
  scene.add(warming.group)
  return { renderer, scene, texts }
}

const asked: [Landscape, number, number][] = [
  ['alpine', 42, 30],
  ['forest', 38, 27],
  ['fjord', 37, 27],
  ['jungle', 40, 29],
]

test.each(asked)(
  'the ground of %s asks for few programs before the drive',
  (landscape, all, now) => {
    const { renderer, scene, texts } = land(landscape)
    const camera = new THREE.PerspectiveCamera()
    renderer.compile(drawnParts(scene), camera, scene)
    const programs = renderer.info.programs ?? []
    expect(programs).toHaveLength(now)
    expect(new Set(programs.map(({ cacheKey }) => cacheKey)).size).toBe(now)
    const pairs = new Set<string>()
    for (let at = 0; at < texts.length; at += 2) pairs.add(`${texts[at]}|${texts[at + 1]}`)
    expect(pairs.size).toBe(now)
    renderer.compile(scene, camera)
    expect(programs).toHaveLength(all)
  },
)

test.each([probeDetail.size, probeDetail.ultra])(
  'paint asked for before the mirror of %i is filled is the paint of the live mirror',
  (size) => {
    const texts: string[] = []
    const renderer = new THREE.WebGLRenderer({
      canvas: paper() as unknown as HTMLCanvasElement,
      context: context(texts) as WebGL2RenderingContext,
    })
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera()
    const probe = new ReflectionProbe(size)
    const paint = new THREE.MeshStandardMaterial({ metalness: 1 })
    const body = new THREE.Mesh(new THREE.BoxGeometry(), paint)
    const standIn = probe.standIn()
    paint.envMap = standIn
    renderer.compile(body, camera, scene)
    const asked = renderer.info.programs?.map(({ cacheKey }) => cacheKey) ?? []
    expect(asked).toHaveLength(1)
    expect(texts.join()).toContain(`#define ENVMAP_SIZE ${size}.0`)
    paint.envMap = probe.texture
    renderer.compile(body, camera, scene)
    const keys = renderer.info.programs?.map(({ cacheKey }) => cacheKey)
    expect(keys?.filter((key) => key.startsWith('physical,'))).toEqual(asked)
  },
)

test('every pass of ultra is asked for before the first picture and none is asked for twice', () => {
  const renderer = new THREE.WebGLRenderer({
    canvas: paper() as unknown as HTMLCanvasElement,
    context: context([]) as WebGL2RenderingContext,
  })
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera()
  const ultra = new UltraPipeline(renderer, scene, camera)
  ultra.air.sunDirection.set(0, 0.5, 0)
  ultra.resize()
  ultra.ask()
  const keys = () => (renderer.info.programs ?? []).map(({ cacheKey }) => cacheKey)
  const asked = keys()
  expect(asked).toHaveLength(15)
  expect(new Set(asked).size).toBe(asked.length)
  ultra.render(scene, camera)
  expect(keys()).toEqual(asked)
})

function garageAhead(warmed: boolean) {
  const { renderer, scene } = land('jungle')
  const camera = new THREE.PerspectiveCamera()
  const world = new World({ ...defaults, landscape: 'jungle' })
  const garage = garagesNear(world, 4500, 4500).find((site) => site.s > 2000)
  if (!garage) throw new Error('no garage ahead')
  const sites = new GarageSites(scene, world)
  renderer.compile(drawnParts(scene), camera, scene)
  const asked: number[] = []
  const linked = Promise.withResolvers<void>()
  if (warmed)
    sites.warm = (group) => {
      expect(group.parent).toBeNull()
      renderer.compile(group, camera, scene)
      asked.push(renderer.info.programs?.length ?? 0)
      return linked.promise
    }
  let s = garage.s - garageStreaming.reach - garageStreaming.lead - 20
  const near = () => {
    while (!sites.built.has(garage.id)) sites.update(++s, 0)
    return sites.built.get(garage.id)?.group
  }
  const drawn = () => {
    const parts: THREE.Object3D[] = []
    scene.traverseVisible((part) => parts.push(part))
    for (const part of parts)
      if (part instanceof THREE.Mesh) renderer.compile(standing(part), camera, scene)
    return renderer.info.programs?.length ?? 0
  }
  return { sites, near, drawn, asked, linked }
}

const standing = (part: THREE.Mesh) =>
  Object.create(part, { children: { value: [] } }) as THREE.Object3D

test('a garage is asked for while it is prepared and adds no program when it comes into sight', async () => {
  const { sites, near, drawn, asked, linked } = garageAhead(true)
  const before = drawn()
  const group = near()
  expect(asked).toHaveLength(1)
  expect(asked[0]).toBeGreaterThan(before)
  expect(group?.visible).toBe(false)
  expect(drawn()).toBe(asked[0] as number)
  linked.resolve()
  await linked.promise
  await Promise.resolve()
  expect(group?.visible).toBe(true)
  expect(drawn()).toBe(asked[0] as number)
  sites.dispose()
  const plain = garageAhead(false)
  const without = plain.drawn()
  plain.near()
  expect(plain.drawn()).toBeGreaterThan(without)
  plain.sites.dispose()
})
