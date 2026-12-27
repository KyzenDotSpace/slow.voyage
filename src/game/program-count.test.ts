import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { groundLayout } from './ground-grid'
import type { Landscape } from './landscapes'
import { specimens } from './specimens'
import { drawnParts } from './start-order'
import { StaticGroup } from './static-group'
import { finished } from './steps'
import { Terrain } from './terrain'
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
