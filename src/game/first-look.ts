import type * as THREE from 'three'
import { earlyCopyOf, firstCopyOf, lighter } from './slow-link'
import { loadImage } from './steady-load'

export const sharpening = { from: 1, seconds: 1.2, off: -1000 } as const

type Show = () => THREE.Texture | null
type Sharpen = () => Promise<Show>

export const lineWait = 6000
const waiting: Sharpen[] = []
let open = false
let line: { free: Promise<void>; release: () => void } | null = null

function holdLine() {
  let release = () => {}
  const free = new Promise<void>((resolve) => {
    release = resolve
  })
  return { free, release }
}

export function firstCopyFor(url: string) {
  return open ? null : firstCopyOf(url)
}

export function sharpenLater(task: Sharpen) {
  waiting.push(task)
  line ??= holdLine()
}

export function lineFree() {
  return line?.free ?? Promise.resolve()
}

export type Picture = HTMLImageElement | HTMLCanvasElement

function shrunk(image: HTMLImageElement, scale: number): Picture {
  if (scale === 1) return image
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return image
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function loadLighter(url: string) {
  const early = earlyCopyOf(url)
  if (!early) return loadImage(lighter(url))
  const image = await loadImage(early.url)
  await image.decode()
  return shrunk(image, early.scale)
}

export async function loadFull(url: string) {
  const image = await loadImage(lighter(url))
  await image.decode()
  return image
}

const unpacksAlike = () => 'userAgentData' in navigator

export async function readyToSend(url: string) {
  if (!unpacksAlike()) return null
  try {
    const file = await fetch(lighter(url))
    if (!file.ok) return null
    return await createImageBitmap(await file.blob(), {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    })
  } catch {
    return null
  }
}

export function sendInstead(texture: THREE.Texture, unpacked: ImageBitmap | null) {
  if (!unpacked) return
  const { image, flipY, onUpdate } = texture
  texture.image = unpacked
  texture.flipY = false
  texture.onUpdate = () => {
    texture.image = image
    texture.flipY = flipY
    texture.onUpdate = onUpdate
    unpacked.close()
  }
}

export function finestLevel(age: number) {
  const part = Math.min(1, Math.max(0, age / sharpening.seconds))
  return part === 1 ? sharpening.off : sharpening.from * (1 - part)
}

function limitLevel(renderer: THREE.WebGLRenderer, texture: THREE.Texture, level: number) {
  const { __webglTexture: held } = renderer.properties.get(texture) as {
    __webglTexture?: WebGLTexture
  }
  if (!held) return false
  const gl = renderer.getContext() as WebGL2RenderingContext
  renderer.state.bindTexture(gl.TEXTURE_2D, held)
  gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_MIN_LOD, level)
  return true
}

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))

let taken: Promise<unknown> = Promise.resolve()

export function ownFrame() {
  const mine = taken.then(nextFrame)
  taken = mine
  return mine
}

export const sliceTime = 6

export function framePacer(frame = ownFrame, clock = () => performance.now()) {
  let since = Number.NEGATIVE_INFINITY
  return async (fresh = false) => {
    if (!fresh && clock() - since < sliceTime) return
    await frame()
    since = clock()
  }
}

async function reveal(renderer: THREE.WebGLRenderer, texture: THREE.Texture) {
  renderer.initTexture(texture)
  limitLevel(renderer, texture, sharpening.from)
  const start = await nextFrame()
  for (let age = 0; age < sharpening.seconds; ) {
    age = ((await nextFrame()) - start) / 1000
    if (!limitLevel(renderer, texture, finestLevel(age))) return
  }
}

export async function sharpenPictures(renderer: THREE.WebGLRenderer, gone: () => boolean) {
  open = true
  const release = () => {
    clearTimeout(patience)
    line?.release()
    line = null
  }
  const patience = setTimeout(release, lineWait)
  const sharpen = async (making: Promise<Show>, task: Sharpen): Promise<void> => {
    const show = await making
    if (gone()) return
    await ownFrame()
    if (gone()) return
    const texture = show()
    if (!texture) return sharpen(task(), task)
    await reveal(renderer, texture)
  }
  const tasks = waiting.splice(0).map((task) => ({ task, making: task() }))
  void Promise.allSettled(tasks.map(({ making }) => making)).then(release)
  await Promise.allSettled(tasks.map(({ making, task }) => sharpen(making, task)))
}
