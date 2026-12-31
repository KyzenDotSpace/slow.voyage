import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { firstSceneFiles } from '../src/game/first-scene'
import { scoutPace } from '../src/game/ground-scout'
import { landscapeIds } from '../src/game/landscapes'
import { lightScaleFor } from '../src/game/slow-link'
import { defaults } from '../src/game/world'
import { firstCopy, hasFirstCopy, lighten } from './light-textures'
import { unpackModel } from './packed-models'
import { startScript } from './start-script'

const root = 'dist/client'
const page = `${root}/index.html`
const seasons = ['summer', 'autumn', 'winter'] as const
const compressible = /\.(js|css)$/

const digest = async (path: string) =>
  createHash('sha256')
    .update(unpackModel(new Uint8Array(await Bun.file(path).arrayBuffer())))
    .digest('hex')
const built = new Map<string, string>()
for (const path of new Bun.Glob('assets/*').scanSync({ cwd: root, onlyFiles: true }))
  built.set(await digest(`${root}/${path}`), `/${path}`)

const unpacked: Record<string, number> = {}
const weight = async (href: string) => {
  const bytes = new Uint8Array(await Bun.file(`${root}${href}`).arrayBuffer())
  if (!compressible.test(href)) return bytes.length
  unpacked[href] = bytes.length
  return gzipSync(bytes, { level: 6 }).length
}
const served = new Map<string, string>()
const hrefFor = async (source: string) => {
  const known = served.get(source)
  if (known) return known
  const href = built.get(await digest(source))
  if (!href) throw new Error(`No built file matches ${source}`)
  served.set(source, href)
  return href
}

const smallHrefs = (make: (source: Uint8Array, file: string) => Promise<Uint8Array>) => {
  const made = new Map<string, Promise<string>>()
  return (source: string) => {
    let href = made.get(source)
    if (!href) {
      href = (async () => {
        const small = await make(new Uint8Array(await Bun.file(source).arrayBuffer()), source)
        const found = built.get(createHash('sha256').update(small).digest('hex'))
        if (!found) throw new Error(`No built small picture matches ${source}`)
        return found
      })()
      made.set(source, href)
    }
    return href
  }
}
const lightHrefFor = smallHrefs((source, file) => lighten(source, lightScaleFor(file)))
const firstHrefFor = smallHrefs(firstCopy)

const assetRoot = '/assets/'
const listed: [name: string, bytes: number, unpacked?: number][] = []
const places = new Map<string, number>()
const place = async (href: string) => {
  const known = places.get(href)
  if (known !== undefined) return known
  if (!href.startsWith(assetRoot)) throw new Error(`${href} is not a built asset`)
  const at = listed.length
  places.set(href, at)
  listed.push([href.slice(assetRoot.length), 0])
  const bytes = await weight(href)
  const whole = unpacked[href]
  listed[at] = [href.slice(assetRoot.length), bytes, ...(whole ? [whole] : [])] as [string, number]
  return at
}
const marks = { fetch: 1, land: 2, car: 4 }
const scenes: number[][] = []
const scened = new Map<string, number>()
const files: Record<string, number> = {}
const sizes: number[] = []
for (const landscape of landscapeIds)
  for (const season of seasons) {
    const scene: number[] = []
    let size = 0
    for (const file of firstSceneFiles(landscape, season)) {
      const at = await place(await hrefFor(file.url))
      const light = file.light ? await place(await lightHrefFor(file.url)) : -1
      const halved = file.light && hasFirstCopy(file.url)
      const first = halved ? await place(await firstHrefFor(file.url)) : -1
      const kind = (file.as === 'fetch' ? marks.fetch : 0) | (file.car ? marks.car : 0)
      scene.push(at, kind, light, first)
      size += listed[first < 0 ? at : first]?.[1] ?? 0
    }
    sizes.push(size)
    const key = scene.join()
    let index = scened.get(key)
    if (index === undefined) {
      index = scenes.push(scene) - 1
      scened.set(key, index)
    }
    files[`${landscape}/${season}`] = index
  }

const stride = 4
const everywhere = (at: number) =>
  scenes.every((scene) => scene.some((other, slot) => slot % stride === 0 && other === at))
const own = new Set(scenes.flat().filter((at, slot) => slot % stride === 0 && !everywhere(at)))
for (const scene of scenes)
  for (let slot = 0; slot < scene.length; slot += stride)
    if (own.has(scene[slot] ?? -1)) scene[slot + 1] = (scene[slot + 1] ?? 0) | marks.land

let html = await Bun.file(page).text()
html = html.replaceAll(/(<link rel="modulepreload"[^>]*?) fetchPriority="low"/g, '$1')
const shell = await Promise.all(
  [...html.matchAll(/<(?:link|script)[^>]+(?:href|src)="(\/assets\/[^"]+\.(?:js|css))"/g)]
    .map((match) => match[1] ?? '')
    .filter((href, index, all) => all.indexOf(href) === index)
    .map(place),
)
const chunk = (name: string) => {
  const pattern = new RegExp(`^/assets/${name}-[\\w-]{8}\\.js$`)
  const href = [...built.values()].find((path) => pattern.test(path))
  if (!href) throw new Error(`The ${name} chunk is missing`)
  return href
}
const manifest = {
  list: listed,
  scenes,
  files,
  shell,
  ultra: await place(chunk('ultra')),
  scout: chunk('ground-scout-worker'),
  needs: await Promise.all([chunk('ground'), chunk('three')].map(place)),
  cores: scoutPace.cores,
  lands: landscapeIds,
  land: defaults.landscape,
  seasons,
  season: defaults.season,
  car: defaults.vehicle,
  lanes: 4,
  tail: 120000,
}
const script = startScript(manifest)
const marker = '<link rel="icon"'
if (!html.includes(marker))
  throw new Error('The page head has no icon link to place the scene preloads before')
html = html.replace(marker, `<script>${script}</script>${marker}`)
await Bun.write(page, html)
console.log(
  `First scene preloads prepared: ${Object.keys(files).length} landscape seasons, ${(Math.min(...sizes) / 1048576).toFixed(1)} to ${(Math.max(...sizes) / 1048576).toFixed(1)} MB each`,
)
