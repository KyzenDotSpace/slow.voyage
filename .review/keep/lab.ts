import { chromium, type Page } from 'playwright-core'
import { installFrameLab, openFrameLab } from '../../scripts/frame-cpu-page'

export const trees = '/tmp/claude-0/s/382470775476/scratchpad/wt'
const types: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json', svg: 'image/svg+xml', png: 'image/png', avif: 'image/avif', webp: 'image/webp',
  woff2: 'font/woff2', glb: 'model/gltf-binary', wasm: 'application/wasm',
}
export function serve(root: string) {
  return Bun.serve({
    port: 0, hostname: '127.0.0.1',
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname)
      const name = path.endsWith('/') ? `${path}index.html` : path
      const file = Bun.file(`${root}${name}`)
      if (!(await file.exists())) return new Response('missing', { status: 404 })
      const body = name.endsWith('.js')
        ? (await file.text()).replace(/Math\.random\(\)(\s*\*\s*4294967295\s*\|\s*0)/g, '(globalThis.frameLabTag ?? Math.random)()$1')
        : file
      return new Response(body, { headers: {
        'content-type': types[name.split('.').pop() ?? ''] ?? 'application/octet-stream',
        'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cache-control': 'no-store' } })
    },
  })
}
export interface Open { build: string; settings: Record<string, unknown>; width?: number; height?: number; spot?: string; chosen?: boolean }
export async function open({ build, settings, width = 1280, height = 720, spot, chosen = true }: Open) {
  const server = serve(`${trees}/${build}/dist/client`)
  const browser = await chromium.launch({
    executablePath: '/opt/pw-browsers/chromium', headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  })
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' })
  const page = await context.newPage()
  page.setDefaultTimeout(1800000)
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(`page: ${error.message}`))
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(`${message.type()}: ${message.text().slice(0, 300)}`) })
  page.on('response', (response) => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`) })
  await page.addInitScript(({ value, chosen }) => {
    localStorage.setItem('slow-voyage-settings', JSON.stringify(value))
    if (chosen) localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  }, { value: { quality: 'high', camera: 'chase', daylight: 'day', weather: 'clear', cinematicAutodrive: false, autodriveMode: 'full', ...settings }, chosen })
  await page.addInitScript(installFrameLab, { proof: 0, dump: -1, garbage: false, drawn: true, reflections: {} })
  await page.goto(`${server.url}#${spot ?? `${settings.landscape}-42@0.0`}`)
  await page.evaluate(openFrameLab)
  await page.evaluate(() => {
    const scope = window as any
    const { frameLab: lab, voyage } = scope
    const draw = voyage.drawScene.bind(voyage)
    const canvas = voyage.renderer.domElement as HTMLCanvasElement
    let picture = ''
    let want = false
    let pose: { at: number[]; to: number[]; fov?: number } | null = null
    const drawing = (...values: unknown[]) => {
      const camera = voyage.camera
      const kept = { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov }
      if (pose) {
        camera.position.set(pose.at[0], pose.at[1], -pose.at[2]!)
        camera.up.set(0, 1, 0)
        camera.lookAt(pose.to[0], pose.to[1], -pose.to[2]!)
        camera.fov = pose.fov ?? 50
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
      }
      const result = draw(...values)
      if (pose) {
        camera.position.copy(kept.p); camera.quaternion.copy(kept.q); camera.fov = kept.fov
        camera.updateProjectionMatrix(); camera.updateMatrixWorld()
      } if (want) picture = canvas.toDataURL('image/png'); return result }
    voyage.drawScene = drawing
    const ground = (x: number, s: number) => voyage.world.surface(x, s).height
    scope.rig = {
      pose(next: typeof pose) { pose = next },
      still() { voyage.setAssistance('off'); voyage.physics.speed = 0; voyage.view.motion = 0 },
      find(kind: string) {
        const p = voyage.physics
        const road = voyage.world.road(p.s)
        if (kind === 'road') { const a = voyage.world.road(p.s + 8), b = voyage.world.road(p.s + 14); return { at: [a.x + 1, ground(a.x + 1, p.s + 8) + 0.7, p.s + 8], to: [b.x + 0.4, ground(b.x, p.s + 14), p.s + 11.5] } }
        if (kind === 'paint') return { at: [p.x + 2.4, p.y + 1.3, p.s + 3.6], to: [p.x, p.y + 0.6, p.s + 0.8] }
        if (kind === 'lamp') return { at: [p.x + 1.3, p.y + 0.9, p.s + 3.4], to: [p.x + 0.55, p.y + 0.62, p.s + 2] }
        if (kind === 'bush') {
          let best: any = null
          const m = new voyage.camera.matrixWorld.constructor()
          voyage.scene.updateMatrixWorld()
          voyage.scene.traverse((o: any) => { if (!o.isInstancedMesh || o.geometry.attributes.position.count !== (window as any).seek) return; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); const e = m.elements, s = -(e[14] - voyage.scene.position.z), away = Math.abs(s - p.s - 5); if (!best || away < best.away) best = { x: e[12], s, away } } })
          if (!best) return null
          const g = ground(best.x, best.s), r = voyage.world.road(best.s), side = Math.sign(r.x - best.x) || 1
          return { at: [best.x + side * 2.1, Math.max(g, ground(best.x + side * 2.1, best.s - 1)) + 0.9, best.s - 1], to: [best.x, g + 0.4, best.s] }
        }
        const facing = (o: any, away: number, up: number, look: number) => {
          const r = voyage.world.road(o.s); const side = Math.sign(r.x - o.x) || 1
          const x = o.x + side * away * 0.9, s = o.s - away * 0.45
          return { at: [x, Math.max(ground(x, s), ground(o.x, o.s) - 0.5) + up, s], to: [o.x, ground(o.x, o.s) + look, o.s] }
        }
        if (kind === 'person') {
          const near = voyage.life.placed.filter((o: any) => o.kind === 'person').sort((a: any, b: any) => Math.abs(a.s - p.s) - Math.abs(b.s - p.s))[0]
          return near ? facing(near, 2.6, 1.5, 1) : null
        }
        if (kind === 'traffic') {
          const near = [...(voyage.traffic?.cars ?? []), ...(voyage.traffic?.parked ?? [])].sort((a: any, b: any) => Math.abs(a.s - p.s) - Math.abs(b.s - p.s))[0]
          return near ? { at: [near.x + 3, ground(near.x, near.s) + 1.6, near.s - 4.2], to: [near.x, ground(near.x, near.s) + 0.7, near.s] } : null
        }
        const want = kind === 'bark' || kind === 'crown' || kind === 'leaves' ? 'tree' : kind
        const found = new Map<string, any>()
        for (let s = p.s - 60; s < p.s + 260; s += 8) { const r = voyage.world.road(s); for (const side of [-24, -14, -7, 7, 14, 24]) for (const t of voyage.physics.trunks(s, r.x + side)) if (t.material === want && t.radius > (want === 'tree' ? 0.12 : want === 'rock' ? 0.4 : 0)) found.set(`${t.x},${t.s}`, { ...t }) }
        const near = [...found.values()].sort((a, b) => Math.abs(a.s - p.s - 12) - Math.abs(b.s - p.s - 12))[0]
        if (!near) return null
        if (kind === 'bark') return facing(near, near.radius + 1.4, 1.5, 1.4)
        if (kind === 'crown') return facing(near, near.radius + 5, 1.7, 7)
        if (kind === 'leaves') return facing(near, near.radius + 9, 2, 4)
        if (kind === 'rock') return facing(near, near.radius + 1.6, 1.4, 0.5)
        return facing(near, 2.6, 1.7, 1.7)
      },
      async skip(frames: number) { voyage.drawScene = () => {}; for (let i = 0; i < frames; i++) await lab.pump(); voyage.drawScene = drawing },
      async run(frames: number) { for (let i = 0; i < frames; i++) await lab.pump() },
      async shot() { want = true; picture = ''; await lab.pump(); want = false; return picture },
      async start() { voyage.drawScene = () => {}; while (lab.clock < 1500) await lab.pump(); voyage.drawScene = drawing; voyage.lifeClock = voyage.dayClock = 2; voyage.reflectionAt = voyage.lightingAt = -100; for (const part of [voyage.cinema, voyage.ultra]) if (part && 'frame' in part) part.frame = 0; lab.seed = 20240607; (document.querySelector('.intro .primary-button') as HTMLButtonElement)?.click(); return lab.pump().then(() => voyage.setAssistance('full')) },
      set(patch: object) { voyage.setSettings({ ...voyage.settings, ...patch }) },
      go(s: number, speed = 22) { voyage.travelTo(s); voyage.physics.speed = speed },
      where() { const p = voyage.physics; return { s: p.s, x: p.x, speed: p.speed, yaw: p.yaw, clock: lab.clock, seed: lab.seed, errors: lab.errors.slice(0, 5), quality: voyage.settings.quality, scale: voyage.scaleApplied, level: voyage.level ?? null, programs: voyage.renderer.info.programs.length } },
    }
  })
  return { page, problems, async close() { await browser.close(); server.stop(true) } }
}
export const rig = <T>(page: Page, name: string, ...values: unknown[]) =>
  page.evaluate(([name, values]) => (window as any).rig[name as string](...(values as unknown[])), [name, values] as const) as Promise<T>
export async function save(page: Page, path: string) {
  const picture = await rig<string>(page, 'shot')
  await Bun.write(path, Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64'))
}
