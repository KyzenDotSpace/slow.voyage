import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { airChunk, CinematicPipeline, cloudAloft, cloudFieldChunk, leanAirChunk } from './cinema'
import { filmCurve } from './film'
import { gradeLut } from './grade'
import {
  CloudField,
  cloudFieldLook,
  filmStrip,
  filmStripPixels,
  screenCurve,
  screenLevel,
  ToneTable,
  toneTableLook,
} from './last-pass'

const pixel = 255

function stage() {
  const draws: THREE.Material[] = []
  const renderer = {
    info: { autoReset: true },
    shadowMap: { autoUpdate: true },
    xr: { enabled: false },
    extensions: { has: () => true },
    toneMapping: THREE.NoToneMapping,
    coordinateSystem: THREE.WebGLCoordinateSystem,
    getDrawingBufferSize: (size: THREE.Vector2) => size.set(1280, 720),
    setRenderTarget: () => {},
    getRenderTarget: () => null,
    render: (scene: THREE.Object3D) => {
      if (scene instanceof THREE.Mesh) draws.push(scene.material as THREE.Material)
    },
  } as unknown as THREE.WebGLRenderer
  const cinema = new CinematicPipeline(renderer)
  cinema.air.sunColor.setRGB(1, 0.9, 0.8)
  cinema.air.sunDirection.set(0.3, 0.6, 0.2).normalize()
  cinema.air.clouds = 0.6
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 2000)
  const frame = () => {
    camera.updateMatrixWorld()
    draws.length = 0
    cinema.render(new THREE.Scene(), camera)
    return draws
  }
  const develop = Reflect.get(cinema, 'develop') as THREE.ShaderMaterial
  const table = Reflect.get(cinema, 'table') as ToneTable
  const clouds = Reflect.get(cinema, 'clouds') as CloudField
  return { cinema, camera, frame, develop, table, clouds }
}

test('the film strip gives the film curve and its display level within a quarter of a step', () => {
  const { cells, from, to, gamma } = filmStrip
  const pixels = filmStripPixels()
  const read = (cell: number, channel: number) =>
    THREE.DataUtils.fromHalfFloat(pixels[cell * 2 + channel] as number)
  let display = 0
  let light = 0
  for (let index = 0; index < 20000; index++) {
    const stop = from + ((to - from) * index) / 20000
    const at = ((stop - from) / (to - from)) * (cells - 1)
    const cell = Math.floor(at)
    const share = at - cell
    const real = Math.min(1, Math.max(0, filmCurve(2 ** stop)))
    const shown = read(cell, 0) * (1 - share) + read(cell + 1, 0) * share
    const lit = read(cell, 1) * (1 - share) + read(cell + 1, 1) * share
    display = Math.max(display, Math.abs(shown - real ** gamma) * pixel)
    light = Math.max(light, Math.abs(lit - real) * pixel)
  }
  expect(display).toBeLessThan(0.25)
  expect(light).toBeLessThan(0.25)
})

test('the screen curve stays within a quarter of a step, never turns back and has no edge at its knee', () => {
  const real = (display: number) => {
    const light = display ** 2.2
    return light <= 0.0031308 ? light * 12.92 : 1.055 * light ** 0.41666 - 0.055
  }
  let worst = 0
  let last = -1
  for (let index = 0; index <= 65536; index++) {
    const display = index / 65536
    const shown = screenLevel(display)
    worst = Math.max(worst, Math.abs(shown - real(display)) * pixel)
    expect(shown).toBeGreaterThanOrEqual(last)
    last = shown
  }
  expect(worst).toBeLessThan(0.25)
  const { knee } = screenCurve
  expect(Math.abs(screenLevel(knee) - screenLevel(knee - 1e-9)) * pixel).toBeLessThan(0.001)
})

test('the cloud field is looked up at the very point the clouds were worked out at before', () => {
  const field = new CloudField(1 / 900, '')
  const { span, slack } = cloudFieldLook
  const sun = new THREE.Vector3(0.5, 0.4, -0.3).normalize()
  const eye = new THREE.Vector3(5200, 12, -8100)
  const centre = field.material.uniforms.centre?.value as THREE.Vector2
  for (let step = 0; step < 400; step++) {
    eye.z -= 28
    eye.x += Math.sin(step / 9) * 11
    field.aim(eye, sun, 0, cloudAloft, () => {})
    for (const [x, z] of [
      [0, 0],
      [2600, -900],
      [-1800, 2400],
    ] as const) {
      const place = [
        (eye.x + x + (sun.x / sun.y) * cloudAloft) / 900,
        (eye.z + z + (sun.z / sun.y) * cloudAloft) / 900,
      ] as const
      const spot = [x * field.place.z + field.place.x, z * field.place.z + field.place.y] as const
      expect((spot[0] - 0.5) * span + centre.x).toBeCloseTo(place[0], 6)
      expect((spot[1] - 0.5) * span + centre.y).toBeCloseTo(place[1], 6)
      for (const side of spot) expect(Math.abs(side - 0.5)).toBeLessThan(0.5)
    }
  }
  const driven = (400 * 28) / 900
  expect(field.bakes).toBeLessThanOrEqual(Math.ceil(driven / slack) + 1)
  field.dispose()
})

test('the tone table is made again only when the light has moved, and always when a tone goes to nothing', () => {
  const table = new ToneTable(gradeLut())
  const made: number[] = []
  const draw = () => made.push(table.bakes)
  const tones = { white: 0.1, day: 1, toe: 0.5, golden: 0.001, night: 0 }
  for (let frame = 0; frame < 100; frame++) table.set(tones, draw)
  expect(made).toHaveLength(1)
  table.set({ ...tones, day: 1 - toneTableLook.drift * 0.9 }, draw)
  expect(made).toHaveLength(1)
  table.set({ ...tones, day: 1 - toneTableLook.drift * 1.1 }, draw)
  expect(made).toHaveLength(2)
  expect(table.material.uniforms.day?.value).toBeCloseTo(1 - toneTableLook.drift * 1.1, 9)
  table.set({ ...tones, day: 1 - toneTableLook.drift * 1.1, golden: 0 }, draw)
  expect(made).toHaveLength(3)
  table.forget()
  table.set({ ...tones, golden: 0 }, draw)
  expect(made).toHaveLength(4)
  expect(table.material.fragmentShader).toContain(
    'nightTone(goldenTone(dayPunch(graded(display, white), day, toe), golden), night)',
  )
  table.dispose()
})

test('a steady drive draws neither table again, and a new sky never makes a new program', () => {
  const { cinema, camera, frame, develop, table, clouds } = stage()
  const programs = [develop, table.material, clouds.material]
  const texts = programs.map(({ fragmentShader, version }) => [fragmentShader, version])
  expect(frame()).toContain(table.material)
  camera.position.z -= 28
  for (let index = 0; index < 5; index++) {
    camera.position.z -= 0.5
    const draws = frame()
    expect(draws).not.toContain(table.material)
    expect(draws).not.toContain(clouds.material)
  }
  cinema.air.night = 1
  cinema.air.gloom = 1
  cinema.air.sunColor.setRGB(0, 0, 0)
  expect(frame()).toContain(table.material)
  cinema.finish = 0
  expect(frame()).not.toContain(table.material)
  expect(programs.map(({ fragmentShader, version }) => [fragmentShader, version])).toEqual(texts)
  expect(develop.defines ?? {}).toEqual({})
})

test('the warm-up draws both table programs before the first drive', () => {
  const { cinema, table, clouds } = stage()
  const seen: THREE.Material[] = []
  Reflect.set(cinema, 'draw', (material: THREE.Material) => seen.push(material))
  cinema.warm()
  expect(seen).toContain(table.material)
  expect(seen).toContain(clouds.material)
})

test('parts whose strength is zero are stepped over', () => {
  const { develop } = stage()
  for (const gate of [
    'if (rush > 0.002 && depthValue < 1.0) {',
    'if (mirror > 0.01 && depthValue < 1.0) {',
    'if (shaftStrength > 0.0) beam = ',
    'if (saturation != 1.0) display = ',
    'if (noon > 0.0) {',
    'if (noon > 0.0 && solid < 1.0) {',
    'else if (lensRain > 0.0) lensBend = ',
    'if (cloudShadow.y > 0.0 && sunDirection.y > 0.02)',
    'if (valleyHaze > 0.0) {',
    'if (airThin > 0.0)',
    'if (closureMist.z > 0.0) {',
    'if (valleyDeck.y > 0.0 && reach > ',
    'if (skyHaze > 0.0) color = ',
  ])
    expect(develop.fragmentShader).toContain(gate)
  for (const old of ['gradeLut', 'dayPunch(', 'pow(color', '#include <colorspace_fragment>'])
    expect(develop.fragmentShader).not.toContain(old)
})

test('the air of ultra is letter for letter the same', () => {
  expect(airChunk).toHaveLength(13758)
  expect(Bun.hash(airChunk).toString()).toBe('15693633528286341133')
  expect(leanAirChunk).not.toBe(airChunk)
  expect(airChunk).toContain(cloudFieldChunk.trim().split('\n').at(-2) ?? '')
})

test('the spare stages are asked for together, each for the target it is drawn into', () => {
  const { cinema } = stage()
  const drawn: [unknown, unknown][] = []
  Reflect.set(cinema, 'draw', (material: unknown, target: unknown) =>
    drawn.push([material, target]),
  )
  cinema.warm()
  const asked: [unknown, unknown][] = []
  const renderer = Reflect.get(cinema, 'renderer') as THREE.WebGLRenderer
  let target: unknown = 'before'
  Object.assign(renderer, {
    getRenderTarget: () => target,
    setRenderTarget: (next: unknown) => {
      target = next
    },
    compile: (part: THREE.Mesh) => asked.push([part.material, target]),
  })
  cinema.ask()
  expect(target).toBe('before')
  for (const pair of drawn) expect(asked).toContainEqual(pair)
  expect(asked.map(([material]) => material)).toContain(cinema.exposure.material)
  expect(asked).toHaveLength(drawn.length + 1)
})
