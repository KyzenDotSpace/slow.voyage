import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { tierPlan } from '../src/game/device-tier'
import { firstSceneFiles } from '../src/game/first-scene'
import { landscapeIds } from '../src/game/landscapes'
import { defaults } from '../src/game/world'
import { lighten, lightScaleFor } from './light-textures'

const root = 'dist/client'
const page = `${root}/index.html`
const seasons = ['summer', 'autumn', 'winter'] as const
const compressible = /\.(js|css|glb)$/

const digest = async (path: string) =>
  createHash('sha256')
    .update(new Uint8Array(await Bun.file(path).arrayBuffer()))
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

const lightened = new Map<string, Promise<string>>()
const lightHrefFor = (source: string) => {
  let href = lightened.get(source)
  if (!href) {
    href = (async () => {
      const light = await lighten(
        new Uint8Array(await Bun.file(source).arrayBuffer()),
        lightScaleFor(source),
      )
      const found = built.get(createHash('sha256').update(light).digest('hex'))
      if (!found) throw new Error(`No built light texture matches ${source}`)
      return found
    })()
    lightened.set(source, href)
  }
  return href
}

type Entry = [
  href: string,
  as: string,
  cors: 0 | 1,
  bytes: number,
  car: 0 | 1,
  light: string,
  lightBytes: number,
]
const files: Record<string, Entry[]> = {}
for (const landscape of landscapeIds)
  for (const season of seasons)
    files[`${landscape}/${season}`] = await Promise.all(
      firstSceneFiles(landscape, season).map(async (file): Promise<Entry> => {
        const href = await hrefFor(file.url)
        const light = file.light ? await lightHrefFor(file.url) : ''
        return [
          href,
          file.as,
          file.cors ? 1 : 0,
          await weight(href),
          file.car ? 1 : 0,
          light,
          light ? await weight(light) : 0,
        ]
      }),
    )

let html = await Bun.file(page).text()
html = html.replaceAll(/(<link rel="modulepreload"[^>]*?) fetchPriority="low"/g, '$1')
const shell = await Promise.all(
  [...html.matchAll(/<(?:link|script)[^>]+(?:href|src)="(\/assets\/[^"]+\.(?:js|css))"/g)]
    .map((match) => match[1] ?? '')
    .filter((href, index, all) => all.indexOf(href) === index)
    .map(async (href): Promise<[string, number]> => [href, await weight(href)]),
)
const ultraPath = [...built.values()].find((href) => /^\/assets\/ultra-[\w-]+\.js$/.test(href))
if (!ultraPath) throw new Error('The ultra chunk is missing')
const manifest = {
  files,
  shell,
  ultra: [ultraPath, await weight(ultraPath)],
  unpacked,
  lands: landscapeIds,
  land: defaults.landscape,
  seasons,
  season: defaults.season,
  car: defaults.vehicle,
  lanes: 4,
}
const script = `(()=>{try{const m=${JSON.stringify(manifest)};const read=k=>{try{return JSON.parse(localStorage.getItem(k)||"null")}catch{return null}};const s=read("slow-voyage-settings")||{};const h=/^#([a-z]+)-\\d/.exec(location.hash);const land=h&&m.lands.includes(h[1])?h[1]:m.lands.includes(s.landscape)?s.landscape:m.land;const season=m.seasons.includes(s.season)?s.season:m.season;const chosen=localStorage.getItem("slow-voyage-quality-chosen")==="yes";const d=read(${JSON.stringify(tierPlan.storageKey)})||{};const age=Date.now()-d.measured;const tier=chosen?s.quality:d.version===${tierPlan.version}&&age>=0&&age<${tierPlan.remembered}?d.tier:undefined;const car=s.vehicle||m.car;const c=navigator.connection||{};const light=c.saveData===true||/^(slow-2g|2g|3g)$/.test(c.effectiveType||"")||tier==="low";const list=(m.files[land+"/"+season]||[]).filter(e=>!e[4]||car===m.car).map(e=>light&&e[5]?[e[5],e[1],e[2],e[6],e[4]]:e);const weights=new Map(m.shell);const add=(rel,href,as,cors)=>{const l=document.createElement("link");l.rel=rel;l.href=href;if(as)l.as=as;if(cors)l.crossOrigin="anonymous";l.fetchPriority="high";document.head.appendChild(l);return l};const n=navigator;const mobile=n.userAgentData?n.userAgentData.mobile:matchMedia("(pointer: coarse)").matches&&n.maxTouchPoints>0;const capable=!mobile&&(n.hardwareConcurrency||0)>4&&!((n.deviceMemory||8)<=4);if(tier==="ultra"||(!tier&&capable)){add("modulepreload",m.ultra[0]);weights.set(m.ultra[0],m.ultra[1])}const rank=e=>e[4]?0:e[1]==="fetch"?1:e[2]?2:3;const queue=list.slice().sort((a,b)=>rank(a)-rank(b));for(const e of queue)weights.set(e[0],e[3]);const root=document.documentElement;const parts=new Map();let asked=0;const paint=()=>{asked=0;let done=0,total=0;for(const [path,w] of weights){total+=w;done+=w*(parts.get(path)||0)}root.style.setProperty("--fetched",String(done/total))};const arrive=(path,part)=>{if(!weights.has(path)||parts.get(path)===1)return;parts.set(path,part);asked=asked||requestAnimationFrame(paint)};const shared=!!n.userAgentData&&!(n.serviceWorker&&n.serviceWorker.controller);const follow=async path=>{if(!shared)return;try{const whole=m.unpacked[path]||weights.get(path);const reader=(await fetch(path,{priority:"low"})).body.getReader();let got=0;for(;;){const {done,value}=await reader.read();if(done)return;got+=value.length;arrive(path,Math.min(.99,got/whole))}}catch{}};let active=0;const pump=()=>{while(active<m.lanes&&queue.length){const e=queue.shift();active++;const l=add("preload",e[0],e[1],e[2]);follow(e[0]);l.onload=l.onerror=()=>{active--;pump()}}};pump();for(const [path] of m.shell)follow(path);if(weights.has(m.ultra[0]))follow(m.ultra[0]);const seen=entries=>{for(const e of entries)arrive(new URL(e.name).pathname,1);if([...weights.keys()].every(path=>parts.get(path)===1))watch.disconnect()};const watch=new PerformanceObserver(l=>seen(l.getEntries()));watch.observe({type:"resource",buffered:true})}catch{}})()`
const marker = '<link rel="icon"'
if (!html.includes(marker))
  throw new Error('The page head has no icon link to place the scene preloads before')
html = html.replace(marker, `<script>${script}</script>${marker}`)
await Bun.write(page, html)
const sizes = Object.values(files).map((list) => list.reduce((sum, entry) => sum + entry[3], 0))
console.log(
  `First scene preloads prepared: ${Object.keys(files).length} landscape seasons, ${(Math.min(...sizes) / 1048576).toFixed(1)} to ${(Math.max(...sizes) / 1048576).toFixed(1)} MB each`,
)
