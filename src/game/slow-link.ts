import type { Settings } from './world'

const slowTypes = new Set(['slow-2g', '2g', '3g'])

interface Connection {
  saveData?: boolean
  effectiveType?: string
}

export function slowLink(browser: Partial<Navigator> = navigator) {
  const connection = (browser as { connection?: Connection }).connection
  return connection?.saveData === true || slowTypes.has(connection?.effectiveType ?? '')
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
        '../assets/{asphalt-albedo,asphalt-normal,asphalt-orm,ground-detail,rock-albedo,rock-normal}.webp',
        '../assets/trees/*.webp',
        '../assets/scenes/*/*.webp',
      ],
      { query: '?url', import: 'default', eager: true },
    )
    lighter = import.meta.glob<string>(
      [
        '../assets/{asphalt-albedo,asphalt-normal,asphalt-orm,ground-detail,rock-albedo,rock-normal}.webp',
        '../assets/trees/*.webp',
        '../assets/scenes/*/*.webp',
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
