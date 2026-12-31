import type { Settings } from './world'

export const firstScale = 0.5

export function lightScaleFor(file: string) {
  return /(^|\/)asphalt-[^/]*$/.test(file) ? 0.5 : 0.25
}

const slowTypes = new Set(['slow-2g', '2g', '3g'])

interface Connection {
  saveData?: boolean
  effectiveType?: string
  type?: string
  addEventListener?: (type: 'change', listener: () => void) => void
  removeEventListener?: (type: 'change', listener: () => void) => void
}

const connectionOf = (browser: Partial<Navigator>) =>
  (browser as { connection?: Connection }).connection

export function slowLink(browser: Partial<Navigator> = navigator) {
  const connection = connectionOf(browser)
  return connection?.saveData === true || slowTypes.has(connection?.effectiveType ?? '')
}

export function meteredLink(browser: Partial<Navigator> = navigator) {
  return slowLink(browser) || connectionOf(browser)?.type === 'cellular'
}

export function whenUnmetered(go: () => void, browser: Partial<Navigator> = navigator) {
  const connection = connectionOf(browser)
  if (!connection?.addEventListener) return () => {}
  const check = () => {
    if (meteredLink(browser)) return
    connection.removeEventListener?.('change', check)
    go()
  }
  connection.addEventListener('change', check)
  return () => connection.removeEventListener?.('change', check)
}

export function wantsLight(quality: Settings['quality'], browser?: Partial<Navigator>) {
  return quality === 'low' || slowLink(browser)
}

export function knownVisitor(browser: Partial<Navigator> = navigator) {
  return Boolean(browser.serviceWorker?.controller)
}

let light: boolean | null = null
let known: boolean | null = null
let files: Map<string, { light: string; first: string | null }> | null = null

export function chooseTextures(quality: Settings['quality']) {
  light ??= wantsLight(quality)
  known ??= knownVisitor()
  return light
}

function smallFiles() {
  if (files) return files
  let full: Record<string, string> = {}
  let lights: Record<string, string> = {}
  let firsts: Record<string, string> = {}
  try {
    full = import.meta.glob<string>(
      [
        '../assets/{asphalt-albedo,asphalt-normal,ground-detail,rock-albedo,rock-normal}.avif',
        '../assets/asphalt-orm.webp',
        '../assets/trees/*.avif',
        '../assets/scenes/*/*.avif',
      ],
      { query: '?url', import: 'default', eager: true },
    )
    lights = import.meta.glob<string>(
      [
        '../assets/{asphalt-albedo,asphalt-normal,ground-detail,rock-albedo,rock-normal}.avif',
        '../assets/asphalt-orm.webp',
        '../assets/trees/*.avif',
        '../assets/scenes/*/*.avif',
      ],
      { query: '?light', import: 'default', eager: true },
    )
    firsts = import.meta.glob<string>(
      [
        '../assets/{asphalt-albedo,asphalt-normal,ground-detail,rock-albedo,rock-normal}.avif',
        '../assets/trees/*.avif',
        '../assets/scenes/*/*.avif',
      ],
      { query: '?first', import: 'default', eager: true },
    )
  } catch {}
  files = new Map(
    Object.entries(full).flatMap(([path, url]) => {
      const light = lights[path]
      return light ? [[url, { light, first: firsts[path] ?? null }] as const] : []
    }),
  )
  return files
}

export function lighter(url: string) {
  return light ? (smallFiles().get(url)?.light ?? url) : url
}

export function firstCopyOf(url: string) {
  return light === false && known === false ? (smallFiles().get(url)?.first ?? null) : null
}

function askedEarly(url: string) {
  const { href } = new URL(url, location.href)
  const links = document.querySelectorAll<HTMLLinkElement>('link[rel="preload"]')
  return [...links].some((link) => link.href === href)
}

export function earlyCopyOf(url: string) {
  const first = light ? smallFiles().get(url)?.first : undefined
  if (first === undefined) return null
  const early = first ?? url
  const scale = lightScaleFor(url) / (first ? firstScale : 1)
  return askedEarly(early) ? { url: early, scale } : null
}
