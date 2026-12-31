import { afterEach, beforeEach, expect, jest, test } from 'bun:test'
import * as THREE from 'three'
import {
  finestLevel,
  framePacer,
  lineFree,
  lineWait,
  ownFrame,
  readyToSend,
  sendInstead,
  sharpening,
  sharpenLater,
  sharpenPictures,
  sliceTime,
} from './first-look'

const frames = globalThis.requestAnimationFrame
let clock = 0
beforeEach(() => {
  clock = 0
  globalThis.requestAnimationFrame = (call) => {
    clock += 100
    const now = clock
    queueMicrotask(() => call(now))
    return 1
  }
})
afterEach(() => {
  globalThis.requestAnimationFrame = frames
})

function printer() {
  const levels: number[] = []
  const events: string[] = []
  const renderer = {
    properties: { get: () => ({ __webglTexture: {} }) },
    state: { bindTexture: () => {} },
    initTexture: (texture: THREE.Texture) => events.push(`sent ${texture.name}`),
    getContext: () => ({
      TEXTURE_2D: 1,
      TEXTURE_MIN_LOD: 2,
      texParameterf: (_: number, __: number, level: number) => levels.push(level),
    }),
  } as unknown as THREE.WebGLRenderer
  return { levels, events, renderer }
}

test('a full picture starts at the detail of the half-size one and gains the rest without a step', () => {
  expect(finestLevel(0)).toBe(1)
  let last = finestLevel(0)
  for (let age = 1 / 60; age < sharpening.seconds; age += 1 / 60) {
    const level = finestLevel(age)
    expect(level).toBeLessThan(last)
    expect(last - level).toBeLessThan(0.02)
    last = level
  }
  expect(finestLevel(sharpening.seconds)).toBe(sharpening.off)
})

test('each full picture is sent once in a frame of its own and ends without a limit', async () => {
  const { levels, events, renderer } = printer()
  const shownAt: number[] = []
  for (const name of ['road', 'rock'])
    sharpenLater(async () => () => {
      shownAt.push(clock)
      const texture = new THREE.Texture()
      texture.name = name
      return texture
    })
  await sharpenPictures(renderer, () => false)
  expect(events).toEqual(['sent road', 'sent rock'])
  expect(new Set(shownAt).size).toBe(2)
  expect(levels[0]).toBe(sharpening.from)
  expect(levels.filter((level) => level === sharpening.off)).toHaveLength(2)
})

test('a picture painted for another season is made again, and nothing is sent after the end', async () => {
  const { events, renderer } = printer()
  let tries = 0
  sharpenLater(async () => () => (++tries < 2 ? null : new THREE.Texture()))
  await sharpenPictures(renderer, () => false)
  expect(tries).toBe(2)
  sharpenLater(async () => () => new THREE.Texture())
  await sharpenPictures(renderer, () => true)
  expect(events).toHaveLength(1)
})

test('other files wait until the full pictures have arrived, but never longer than the cap', async () => {
  const { renderer } = printer()
  const settle = async () => {
    for (let turn = 0; turn < 20; turn++) await Promise.resolve()
  }
  const begin = () => {
    let arrive = () => {}
    sharpenLater(
      () =>
        new Promise((resolve) => {
          arrive = () => resolve(() => new THREE.Texture())
        }),
    )
    const seen = { free: false }
    void lineFree().then(() => {
      seen.free = true
    })
    void sharpenPictures(renderer, () => true)
    return { seen, arrive: () => arrive() }
  }
  jest.useFakeTimers()
  try {
    const quick = begin()
    await settle()
    expect(quick.seen.free).toBe(false)
    quick.arrive()
    await settle()
    expect(quick.seen.free).toBe(true)
    const slow = begin()
    jest.advanceTimersByTime(lineWait - 1)
    await settle()
    expect(slow.seen.free).toBe(false)
    jest.advanceTimersByTime(1)
    await settle()
    expect(slow.seen.free).toBe(true)
  } finally {
    jest.useRealTimers()
  }
})

test('work in slices waits for a frame only once its slice is used up', async () => {
  let now = 0
  let frames = 0
  const pace = framePacer(
    async () => ++frames,
    () => now,
  )
  await pace()
  expect(frames).toBe(1)
  now += sliceTime - 1
  await pace()
  expect(frames).toBe(1)
  now += 1
  await pace()
  expect(frames).toBe(2)
  await pace(true)
  expect(frames).toBe(3)
})

test('everybody who asks for a frame of his own gets another one', async () => {
  const frames = await Promise.all([ownFrame(), ownFrame(), ownFrame()])
  expect(new Set(frames).size).toBe(3)
})

test('the unpacked picture is only sent, the texture keeps the picture itself', () => {
  const image = { width: 4, height: 4 }
  let closed = 0
  const unpacked = { width: 4, height: 4, close: () => closed++ } as unknown as ImageBitmap
  const texture = new THREE.Texture()
  texture.image = image
  sendInstead(texture, unpacked)
  expect(texture.image).toBe(unpacked)
  expect(texture.flipY).toBe(false)
  texture.onUpdate?.(texture)
  expect(texture.image).toBe(image)
  expect(texture.flipY).toBe(true)
  expect(closed).toBe(1)
  sendInstead(texture, null)
  expect(texture.image).toBe(image)
})

test('only a browser proven to unpack alike gets the picture unpacked ahead', async () => {
  const { fetch, createImageBitmap, navigator } = globalThis
  let asked = 0
  Reflect.set(globalThis, 'fetch', async () => {
    asked++
    return new Response('picture')
  })
  Reflect.set(globalThis, 'createImageBitmap', async () => 'unpacked')
  const visit = (browser: object) =>
    Object.defineProperty(globalThis, 'navigator', { value: browser, configurable: true })
  try {
    visit({})
    expect(await readyToSend('/road.avif')).toBeNull()
    expect(asked).toBe(0)
    visit({ userAgentData: {} })
    expect(await readyToSend('/road.avif')).toBe('unpacked' as unknown as ImageBitmap)
  } finally {
    visit(navigator)
    Object.assign(globalThis, { fetch, createImageBitmap })
  }
})
