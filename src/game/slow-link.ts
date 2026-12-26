import type { Settings } from './world'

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

let light: boolean | null = null
let files: Map<string, string> | null = null

export function chooseTextures(quality: Settings['quality']) {
  light ??= wantsLight(quality)
  return light
}

function lightFiles() {
  if (files) return files
  let full: Record<string, string> = {}
  let lighter: Record<string, string> = {}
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
    lighter = import.meta.glob<string>(
      [
        '../assets/{asphalt-albedo,asphalt-normal,ground-detail,rock-albedo,rock-normal}.avif',
        '../assets/asphalt-orm.webp',
        '../assets/trees/*.avif',
        '../assets/scenes/*/*.avif',
      ],
      { query: '?light', import: 'default', eager: true },
    )
  } catch {}
  files = new Map(
    Object.entries(full).flatMap(([path, url]) => {
      const small = lighter[path]
      return small ? [[url, small] as const] : []
    }),
  )
  return files
}

export function lighter(url: string) {
  return light ? (lightFiles().get(url) ?? url) : url
}
