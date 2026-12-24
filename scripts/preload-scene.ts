import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { tierPlan } from '../src/game/device-tier'
import { firstSceneFiles } from '../src/game/first-scene'
import { scoutPace } from '../src/game/ground-scout'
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
const marks = { fetch: 1, cors: 2, car: 4 }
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
      const kind =
        (file.as === 'fetch' ? marks.fetch : 0) |
        (file.cors ? marks.cors : 0) |
        (file.car ? marks.car : 0)
      scene.push(at, kind, light)
      size += listed[at]?.[1] ?? 0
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
}
const script = `(()=>{try{const m=${JSON.stringify(manifest)};const read=k=>{try{return JSON.parse(localStorage.getItem(k)||"null")}catch{return null}};const s=read("slow-voyage-settings")||{};const h=/^#([a-z]+)-\\d/.exec(location.hash);const land=h&&m.lands.includes(h[1])?h[1]:m.lands.includes(s.landscape)?s.landscape:m.land;const season=m.seasons.includes(s.season)?s.season:m.season;const chosen=localStorage.getItem("slow-voyage-quality-chosen")==="yes";const d=read(${JSON.stringify(tierPlan.storageKey)})||{};const age=Date.now()-d.measured;const tier=chosen?s.quality:d.version===${tierPlan.version}&&age>=0&&age<${tierPlan.remembered}?d.tier:undefined;const car=s.vehicle||m.car;const c=navigator.connection||{};const light=c.saveData===true||/^(slow-2g|2g|3g)$/.test(c.effectiveType||"")||tier==="low";const href=i=>"/assets/"+m.list[i][0];const flat=m.scenes[m.files[land+"/"+season]]||[];const list=[];for(let i=0;i<flat.length;i+=3){const kind=flat[i+1];if(kind&4&&car!==m.car)continue;list.push([light&&flat[i+2]>=0?flat[i+2]:flat[i],kind])}const weights=new Map();const whole=new Map();const weigh=i=>{weights.set(href(i),m.list[i][1]);whole.set(href(i),m.list[i][2]||m.list[i][1])};for(const i of m.shell)weigh(i);const code=m.shell.map(href).filter(path=>path.endsWith(".js"));const add=(rel,href,as,cors)=>{const l=document.createElement("link");l.rel=rel;l.href=href;if(as)l.as=as;if(cors)l.crossOrigin="anonymous";l.fetchPriority="high";document.head.appendChild(l);return l};const n=navigator;const mobile=n.userAgentData?n.userAgentData.mobile:matchMedia("(pointer: coarse)").matches&&n.maxTouchPoints>0;const capable=!mobile&&(n.hardwareConcurrency||0)>4&&!((n.deviceMemory||8)<=4);const rank=e=>e[1]&4?0:e[1]&1?1:e[1]&2?2:3;const queue=list.slice().sort((a,b)=>rank(a)-rank(b));if(tier==="ultra"||(!tier&&capable))queue.unshift([m.ultra,-1]);for(const e of queue)weigh(e[0]);const root=document.documentElement;const parts=new Map();let asked=0;const paint=()=>{asked=0;let done=0,total=0;for(const [path,w] of weights){total+=w;done+=w*(parts.get(path)||0)}root.style.setProperty("--fetched",String(done/total))};const arrive=(path,part)=>{if(!weights.has(path)||parts.get(path)===1)return;parts.set(path,part);if(part===1)unlock();asked=asked||requestAnimationFrame(paint)};const shared=!!n.userAgentData&&!(n.serviceWorker&&n.serviceWorker.controller);const follow=async path=>{if(!shared)return;try{const reader=(await fetch(path,{priority:"low"})).body.getReader();let got=0;for(;;){const {done,value}=await reader.read();if(done)return;got+=value.length;arrive(path,Math.min(.99,got/whole.get(path)))}}catch{}};let active=0;let open=false;const pump=()=>{while(open&&active<m.lanes&&queue.length){const [i,kind]=queue.shift();const path=href(i);active++;const l=kind<0?add("modulepreload",path):add("preload",path,kind&1?"fetch":"image",kind&2);follow(path);l.onload=l.onerror=()=>{active--;pump()}}};let scouted=!((n.hardwareConcurrency||0)>=m.cores)||!window.Worker;const unlock=()=>{if(!scouted&&m.needs.every(i=>parts.get(href(i))===1)){scouted=true;window.groundScout=new Worker(m.scout,{type:"module"})}if(!open&&code.filter(path=>parts.get(path)!==1).length<2){open=true;pump()}};for(const i of m.shell)follow(href(i));const seen=entries=>{for(const e of entries)arrive(new URL(e.name).pathname,1);if([...weights.keys()].every(path=>parts.get(path)===1))watch.disconnect()};const watch=new PerformanceObserver(l=>seen(l.getEntries()));watch.observe({type:"resource",buffered:true})}catch{}})()`
const marker = '<link rel="icon"'
if (!html.includes(marker))
  throw new Error('The page head has no icon link to place the scene preloads before')
html = html.replace(marker, `<script>${script}</script>${marker}`)
await Bun.write(page, html)
console.log(
  `First scene preloads prepared: ${Object.keys(files).length} landscape seasons, ${(Math.min(...sizes) / 1048576).toFixed(1)} to ${(Math.max(...sizes) / 1048576).toFixed(1)} MB each`,
)
