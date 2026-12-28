import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const arg = (name: string, other: string) =>
  process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? other
const base = arg('base', 'http://localhost:3002/')
const label = arg('label', 'run')
const landscape = arg('landscape', 'jungle')
const season = arg('season', 'summer')
const daylight = arg('daylight', 'day')
const weather = arg('weather', 'clear')
const drive = Number(arg('drive', '0'))
const frames = Number(arg('frames', '0'))
const width = Number(arg('width', '480'))
const height = Number(arg('height', '278'))
const folder = join('.review', 'probe', label)
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE ?? '/opt/pw-browsers/chromium',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
})
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
page.setDefaultTimeout(900000)
page.on('pageerror', (error) => console.log('page error', error.message))
const opened = Date.UTC(2026, 5, 1)
await page.clock.install({ time: opened })
await page.clock.pauseAt(opened + 1000)
await page.addInitScript(() => {
  const read = WebGL2RenderingContext.prototype.getParameter
  WebGL2RenderingContext.prototype.getParameter = function (name) {
    return name === 0x9246 ? 'Reference renderer' : read.call(this, name)
  }
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 10 })
  Object.defineProperty(navigator, 'deviceMemory', { get: () => 16 })
  const proto = WebGL2RenderingContext.prototype
  const source = proto.shaderSource
  proto.shaderSource = function (shader, text) {
    if (this.getShaderParameter(shader, this.SHADER_TYPE) === this.FRAGMENT_SHADER && text.includes('pc_fragColor')) {
      const calls = /\b(texture2D|texture|textureLod|texture2DLodEXT|textureGrad|texture2DGradEXT|textureProj|texelFetch|textureCube|textureCubeLodEXT|textureProjLod)\s*\(/g
      const wrapCalls = (code: string): string => {
        let made = ''
        let at = 0
        for (;;) {
          calls.lastIndex = at
          const hit = calls.exec(code)
          if (!hit) return made + code.slice(at)
          const lineStart = code.lastIndexOf('\n', hit.index) + 1
          const open = hit.index + hit[0].length
          if (/^\s*#/.test(code.slice(lineStart, hit.index))) {
            made += code.slice(at, open)
            at = open
            continue
          }
          let depth = 1
          let end = open
          while (depth && end < code.length) {
            if (code[end] === '(') depth++
            if (code[end] === ')') depth--
            end++
          }
          const held = calls.lastIndex
          made += `${code.slice(at, hit.index)}(probeReads += 1.0, ${hit[1]}(${wrapCalls(code.slice(open, end - 1))}))`
          calls.lastIndex = held
          at = end
        }
      }
      text = wrapCalls(text)
      const place = text.search(/layout\(location = 0\) out highp vec4 pc_fragColor;/)
      const line = text.indexOf('\n', place) + 1
      if (place < 0) return source.call(this, shader, text)
      text = `${text.slice(0, line)}uniform highp float probeOn;\nhighp float probeReads = 0.0;\n${text.slice(line)}`
      const last = text.lastIndexOf('}')
      text = `${text.slice(0, last)}
if (probeOn > 0.5) { highp float d = 1.0 / gl_FragCoord.w; pc_fragColor = vec4(1.0, probeReads, d < 40.0 ? 1.0 : 0.0, d >= 100.0 ? 1.0 : 0.0); }
}`
    }
    return source.call(this, shader, text)
  }
})
const settings = { quality: arg('quality', 'high'), season, daylight, camera: 'chase', landscape, seed: 4711, volume: 0, weather, traffic: 'off', life: 'none', vehicle: 'touring' }
const step = async (ms: number) => page.clock.runFor(ms)
const hold = () =>
  page.evaluate(() => {
    const w = window as any
    const v = w.voyage
    if (!v || w.probe) return !!w.probe
    const draw = v.drawScene.bind(v)
    w.probe = { draw, held: false }
    v.drawScene = () => {
      if (!w.probe.held) draw()
    }
    return true
  })
const passes = () =>
  page.evaluate(() => {
    const v = (window as any).voyage
    const r = v.renderer
    const render = r.render
    const list: any[] = []
    r.info.autoReset = false
    r.info.reset()
    r.render = function (scene: any, camera: any) {
      const target = r.getRenderTarget()
      const size = target ? { x: target.width, y: target.height } : { x: v.canvas.width, y: v.canvas.height }
      const bytes = (target ? target.textures : [null]).reduce((sum: number, texture: any) => {
        if (!texture) return sum + 4
        const channels = texture.format === 1028 ? 1 : texture.format === 1030 ? 2 : 4
        return sum + channels * (texture.type === 1016 ? 2 : texture.type === 1015 ? 4 : 1)
      }, 0)
      const samples = target?.samples || 1
      const before = r.info.render.calls
      render.call(r, scene, camera)
      list.push([size.x, size.y, bytes, samples, r.info.render.calls - before, scene.type])
    }
    ;(window as any).probe.draw()
    delete r.render
    if (r.render !== render) r.render = render
    return { list, draws: r.info.render.calls, triangles: r.info.render.triangles, programs: r.info.programs.length, shadow: v.sun.shadow.map ? [v.sun.shadow.map.width, v.sun.shadow.map.texture.format] : null, scale: [v.canvas.width, v.canvas.height] }
  })
const count = (fine: boolean, floor = false, cards = false) =>
  page.evaluate(({ fine, floor, cards }) => {
    const w = window as any
    const v = w.voyage
    const r = v.renderer
    const gl = r.getContext() as WebGL2RenderingContext
    gl.getExtension('EXT_color_buffer_float')
    gl.getExtension('EXT_float_blend')
    const W = 480
    const H = 278
    const tex = gl.createTexture()
    const Target = v.sun.shadow.map?.constructor
    r.info.autoReset = false
    r.info.reset()
    v.terrain.boulders?.sort(v.camera, v.sun, v.car.group.position)
    v.terrain.orderMeadow?.(v.camera)
    v.terrain.thin?.(v.camera)
    const eye = v.camera.position.z
    const carry = v.scene.matrixWorld.elements[14]
    v.camera.position.z = eye + w.along()
    v.terrain.trees.update(v.camera, v.sun, Infinity)
    v.scene.updateMatrixWorld()
    v.closure.veil(false)
    const target = new Target(W, H, { type: 1016, depthBuffer: true })
    const t = v.terrain
    const kinds = new Map()
    for (const m of [t.foliage.treeMaterial, t.foliage.dustMaterial]) kinds.set(m, 'trees')
    kinds.set(t.bladeMaterial, 'grass')
    kinds.set(t.grassMaterial, 'verge ground')
    kinds.set(t.openMaterial, 'open ground')
    kinds.set(t.palmMaterial, 'palms and ferns')
    kinds.set(t.roadMaterial, 'road')
    for (const model of t.boulders?.models.values() ?? [])
      for (const part of model?.parts ?? []) kinds.set(part.material, model.rock ? 'rock' : 'small plants')
    const nameOf = (object: any, material: any) => {
      if (material.name === 'crown-core') return 'crown depth'
      const kind = kinds.get(material) ?? (typeof material.key === 'string' && material.traits ? 'far shader' : material === t.cragMaterial ? 'crag' : material.lodBase ? kinds.get(material.lodBase) : undefined)
      if (!kind) return material === v.sky.material ? 'sky' : 'other'
      if (kind === 'trees') return object.name.startsWith('tree-pool') && !object.name.endsWith('far') ? 'trees' : 'far trees'
      if (kind === 'grass') return object.name.startsWith('roaming') ? 'grass roaming' : 'grass'
      if (kind === 'palms and ferns') return object.geometry === t.fern || object.geometry.index === t.fern.index && object.geometry.index?.count === t.fern.index?.count ? 'ferns' : 'palms'
      if (kind === 'small plants') return 'small plants'
      return kind
    }
    const stats: Record<string, any> = {}
    const owner = new Int32Array(W * H).fill(-1)
    const solidOwner = new Int32Array(W * H).fill(-1)
    const names: string[] = []
    const bins = new Float32Array(W * H * 4)
    const seenBins = new Uint8Array(W * H)
    const calls: any[] = []
    let current: any = null
    let active = false
    const render = r.renderBufferDirect
    const read = (record: any) => {
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, bins)
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0])
      const index = names.indexOf(record.name)
      let sum = 0
      for (let p = 0; p < W * H; p++) {
        const here = bins[p * 4] as number
        const bin = 0
        if (!here) continue
        for (let k = 0; k < 4; k++) record.to[k] += bins[p * 4 + k] as number
        sum += here
        owner[p] = index
        seenBins[p] = bin
        if (record.solid) solidOwner[p] = index
      }
      record.shaded += sum
      return sum
    }
    const on = new Map()
    const discards: any[] = []
    const wrap = (name: string) => {
      const original = (gl as any)[name]
      ;(gl as any)[name] = function (...args: any[]) {
        if (!active || !current) return original.apply(gl, args)
        const program = gl.getParameter(gl.CURRENT_PROGRAM)
        let place = on.get(program)
        if (!place) on.set(program, (place = { on: gl.getUniformLocation(program, 'probeOn'), test: gl.getUniformLocation(program, 'alphaTest') }))
        const record = stats[current.name]
        if (record) {
          gl.uniform1f(place.on, 1)
          const dark = current.name === 'crown depth'
          if (dark) gl.colorMask(true, true, true, true)
          const blended = gl.isEnabled(gl.BLEND)
          gl.enable(gl.BLEND)
          gl.blendEquation(gl.FUNC_ADD)
          gl.blendFunc(gl.ONE, gl.ONE)
          const instanced = name === 'drawElementsInstanced'
          if (fine && /grass|small|ferns/.test(current.name) && instanced) {
            const spots: any[] = []
            for (let a = 0; a < 16; a++) {
              if (!gl.getVertexAttrib(a, gl.VERTEX_ATTRIB_ARRAY_ENABLED)) continue
              if (!gl.getVertexAttrib(a, gl.VERTEX_ATTRIB_ARRAY_DIVISOR)) continue
              spots.push({ a, buffer: gl.getVertexAttrib(a, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING), size: gl.getVertexAttrib(a, gl.VERTEX_ATTRIB_ARRAY_SIZE), type: gl.getVertexAttrib(a, gl.VERTEX_ATTRIB_ARRAY_TYPE), norm: gl.getVertexAttrib(a, gl.VERTEX_ATTRIB_ARRAY_NORMALIZED), stride: gl.getVertexAttrib(a, gl.VERTEX_ATTRIB_ARRAY_STRIDE), offset: gl.getVertexAttribOffset(a, gl.VERTEX_ATTRIB_ARRAY_POINTER) })
            }
            const held = gl.getParameter(gl.ARRAY_BUFFER_BINDING)
            const test = place.test ? gl.getUniform(program, place.test) : 0
            const point = (i: number) => {
              for (const s of spots) {
                gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer)
                gl.vertexAttribPointer(s.a, s.size, s.type, s.norm, s.stride, s.offset + i * s.stride)
              }
            }
            const [mode, n, type, offset, instances] = args
            const matrices = current.object.instanceMatrix.array
            const world = current.object.matrixWorld.elements
            const full = v.camera.projectionMatrix.clone().multiply(v.camera.matrixWorldInverse).multiply(current.object.matrixWorld).elements
            const reach = 14
            for (let i = 0; i < instances; i++) {
              const o = i * 16
              const x = matrices[o + 12], y = matrices[o + 13], z = matrices[o + 14]
              const cw = full[3] * x + full[7] * y + full[11] * z + full[15]
              const cx = full[0] * x + full[4] * y + full[8] * z + full[12]
              const size = current.grass ? 2 : reach
              if (cw < -size || (current.grass && cw > 125) || Math.abs(cx) > Math.abs(cw) + size * 2.2) continue
              point(i)
              gl.uniform1f(place.test, -1)
              gl.depthMask(false)
              gl.colorMask(true, true, true, true)
              original.call(gl, mode, n, type, offset, 1)
              gl.uniform1f(place.test, test)
              gl.depthMask(true)
              gl.colorMask(false, false, false, false)
              original.call(gl, mode, n, type, offset, 1)
            }
            gl.colorMask(true, true, true, true)
            point(0)
            gl.bindBuffer(gl.ARRAY_BUFFER, held)
          } else if (floor) {
            const test = place.test ? gl.getUniform(program, place.test) : 0
            if (place.test) gl.uniform1f(place.test, -1)
            const masked = gl.getParameter(gl.DEPTH_WRITEMASK)
            gl.depthMask(false)
            original.apply(gl, args)
            gl.depthMask(masked)
            if (place.test) gl.uniform1f(place.test, test)
            if (cards) {
              gl.colorMask(false, false, false, false)
              original.apply(gl, args)
              gl.colorMask(true, true, true, true)
            }
          } else original.apply(gl, args)
          if (blended) gl.enable(gl.BLEND)
          else gl.disable(gl.BLEND)
          gl.uniform1f(place.on, 0)
          const sum = read(record)
          if (dark) gl.colorMask(false, false, false, false)
          calls.push([current.name, current.object.name || current.object.id, args[args.length - 1], sum, current.object.userData.drawRank ?? current.material.userData.drawRank ?? -1])
          return
        }
        return original.apply(gl, args)
      }
    }
    const wrapped = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']
    for (const name of wrapped) wrap(name)
    r.renderBufferDirect = (camera: any, scene: any, geometry: any, material: any, object: any, group: any) => {
      if (camera !== v.camera) return render.call(r, camera, scene, geometry, material, object, group)
      if (material.transparent || material.transmission > 0) return
      const name = nameOf(object, material)
      stats[name] ??= { name, shaded: 0, seen: 0, card: 0, to: [0, 0, 0, 0], seenTo: [0, 0, 0, 0], solid: true, vertices: 0 }
      if (material.alphaTest > 0) stats[name].solid = false
      if (!names.includes(name)) names.push(name)
      current = { name, object, material, grass: name.startsWith('grass') }
      active = !laying
      render.call(r, camera, scene, geometry, material, object, group)
      active = false
      current = null
    }
    let laying = false
    const auto = r.shadowMap.autoUpdate
    r.shadowMap.autoUpdate = false
    const tone = r.toneMapping
    const cover = [t.foliage.treeMaterial, t.bladeMaterial].map((m: any) => m.alphaToCoverage)
    const multi = r.extensions.get('WEBGL_multi_draw')
    if (multi) {
      const original = multi.multiDrawElementsWEBGL
      multi.multiDrawElementsWEBGL = (mode: number, counts: any, ca: number, type: number, offsets: any, oa: number, n: number) => {
        if (!active) return original.call(multi, mode, counts, ca, type, offsets, oa, n)
        const program = gl.getParameter(gl.CURRENT_PROGRAM)
        const place = gl.getUniformLocation(program, 'probeOn')
        gl.uniform1f(place, 1)
        gl.enable(gl.BLEND)
        gl.blendEquation(gl.FUNC_ADD)
        gl.blendFunc(gl.ONE, gl.ONE)
        original.call(multi, mode, counts, ca, type, offsets, oa, n)
        gl.disable(gl.BLEND)
        gl.uniform1f(place, 0)
        read(stats[current.name])
      }
      w.unmulti = () => (multi.multiDrawElementsWEBGL = original)
    }
    r.setRenderTarget(target)
    const before = v.scene.background
    r.setClearColor(0, 0)
    r.clear(true, true, true)
    const held = r.autoClear
    r.autoClear = false
    if (floor && !cards) {
      laying = true
      r.render(v.scene, v.camera)
      laying = false
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0])
    }
    r.render(v.scene, v.camera)
    r.autoClear = held
    r.setRenderTarget(null)
    for (const name of wrapped) delete (gl as any)[name]
    w.unmulti?.()
    r.renderBufferDirect = render
    r.shadowMap.autoUpdate = auto
    v.camera.position.z = eye
    v.closure.veil(true)
    for (let p = 0; p < W * H; p++) {
      const at = owner[p] as number
      if (at >= 0) {
        const s = stats[names[at] as string]
        s.seen++
        s.seenTo[seenBins[p] as number]++
      }
    }
    for (const s of Object.values(stats)) s.card = s.shaded
    for (const s of Object.values(stats)) if (s.solid) s.card = 0
    for (let p = 0; p < W * H; p++) if ((solidOwner[p] as number) >= 0) stats[names[solidOwner[p] as number] as string].card++
    target.dispose()
    return { stats, calls, draws: r.info.render.calls, triangles: r.info.render.triangles, programs: r.info.programs.length }
  }, { fine, floor, cards })
try {
  await page.goto(`${base}#${landscape}-4711@2`)
  await page.evaluate((value) => {
    localStorage.setItem('slow-voyage-settings', JSON.stringify(value))
    localStorage.setItem('slow-voyage-quality-chosen', 'yes')
  }, settings)
  await page.goto(`${base}?patches=${label}#${landscape}-4711@2`)
  const began = Date.now()
  for (let wait = 0; wait < 6000; wait++) {
    await step(100)
    await hold()
    if (await page.locator('.intro .primary-button:not([disabled])').count()) break
    await Bun.sleep(50)
  }
  await hold()
  await page.evaluate(async () => {
    const w = window as any
    w.probe.held = true
    const originAlong = w.slowOrigin ? () => w.slowOrigin.value * 1024 : (await import('/src/game/origin.ts' as string)).originAlong
    w.along = originAlong
    w.modules = { originAlong }
    for (const pipe of [w.voyage.cinema, w.voyage.ultra])
      for (const part of Object.values(pipe ?? {}) as any[]) {
        const grain = part?.uniforms?.lensFrame
        if (grain) Object.defineProperty(grain, 'value', { get: () => 7, set: () => {} })
      }
  })
  await page.locator('.intro .primary-button').click()
  await page.clock.pauseAt(opened + 3600000)
  console.log('ready', Date.now() - began)
  let clock = opened + 3600000
  const run = async (options: Record<string, string>, say: (line: string) => void) => {
  const arg = (name: string, other: string) => options[name] ?? process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? other
  const places = arg('at', '2000').split(',').map(Number)
  const cameras = arg('cameras', 'chase,cockpit').split(',')
  const counting = arg('count', 'yes') === 'yes'
  const fine = arg('fine', 'no') === 'yes'
  const warm = Number(arg('warm', '0'))
  for (const place of places)
    for (const camera of cameras) {
      clock += 600000
      await page.clock.pauseAt(clock)
      await page.evaluate(
        ([s, camera]) => {
          const v = (window as any).voyage
          v.setSettings({ ...v.settings, camera })
          v.dayClock = 900
          const p = v.physics
          const road = v.world.road(s)
          v.travelTo(s)
          p.x = road.x + 1.8 * Math.cos(road.yaw)
          p.s = s
          p.yaw = road.yaw
          p.speed = 0
          p.suspension.reset(p)
          v.view.center()
          v.view.snap()
        },
        [place, camera] as const,
      )
      for (let i = 0; i < 6; i++) await step(500)
      if (warm) for (let i = 0; i < warm; i++) await step(500)
      const ground = await page.evaluate(() => {
        const v = (window as any).voyage
        return { tiles: v.terrain.tiles.size, builds: v.terrain.builds.size, boulders: v.terrain.boulders?.loaded, software: v.software, limited: v.limited, quality: v.settings.quality, s: v.physics.s }
      })
      say([landscape, place, camera, JSON.stringify(ground)].join(' '))
      const shoot = async (name: string) => {
        const url = await page.evaluate(() => {
          const w = window as any
          const v = w.voyage
          v.terrain.windTime.value = 100
          v.terrain.foliage.wind.value.x = 100
          v.terrain.foliage.wind.value.y = 0.82
          w.probe.draw()
          return v.canvas.toDataURL('image/png')
        })
        await writeFile(join(folder, `${name}.png`), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
      }
      const stem = `${landscape}-${place}-${camera}`
      await page.evaluate(() => { const v = (window as any).voyage; v.dayClock = 1000 })
      await page.evaluate(() => (window as any).probe.draw())
      if (arg('still', 'yes') === 'yes') await shoot(stem)
      for (const extra of arg('js', '').split(',').filter(Boolean)) {
        say(extra + ' ' + JSON.stringify(await page.evaluate(await Bun.file(`.review/keep/${extra}.js`).text())))
        await page.evaluate(() => (window as any).probe.draw())
        await shoot(`${stem}-${extra}`)
      }
      const speed = Number(arg('speed', '0'))
      const frames = Number(arg('frames', '0'))
      for (let i = 0; i < frames; i++) {
        await page.evaluate(([s, i]) => {
          const v = (window as any).voyage
          const p = v.physics
          const road = v.world.road(s)
          p.s = s
          p.x = road.x + 1.8 * Math.cos(road.yaw)
          p.yaw = road.yaw
          p.speed = 0
          p.suspension.reset(p)
          v.view.center()
          v.view.snap()
          v.dayClock = 1000 + i / 60
        }, [place + (speed * i) / 60, i] as const)
        await step(17)
        await shoot(`${stem}-v${Math.round(speed)}-${String(i).padStart(2, '0')}`)
      }
      if (counting) say('passes ' + JSON.stringify(await passes()))
      if (counting)
        for (const setup of arg('setups', 'none').split(',')) {
          if (setup !== 'none') await page.evaluate(await Bun.file(`.review/keep/${setup}.js`).text())
          const plain = await count(false)
          const full = fine ? await count(true) : plain
          const least = arg('floor', 'no') === 'yes' ? await count(false, true) : null
          const wide = arg('cards', 'yes') === 'yes' ? await count(false, true, true) : null
          for (const [name, s] of Object.entries(full.stats) as any) {
            s.cards = wide?.stats[name]?.shaded ?? 0
            s.cardReads = wide?.stats[name]?.to[1] ?? 0
            s.floor = least?.stats[name]?.shaded ?? 0
            s.passed = plain.stats[name].shaded
            s.seen = plain.stats[name].seen
            s.seenTo = plain.stats[name].seenTo
          }
          await writeFile(join(folder, `${stem}-${setup}.json`), JSON.stringify(full))
          say(`== ${landscape} ${place} ${camera} ${setup} draws ${plain.draws} tris ${plain.triangles} programs ${plain.programs} at ${Math.round((Date.now() - began) / 1000)}`)
          const k = (n: number) => (n / 1000).toFixed(1).padStart(6)
          for (const s of (Object.values(full.stats) as any[]).sort((a, b) => b.shaded - a.shaded))
            say(`  ${s.name.padEnd(14)} shaded ${k(s.shaded)} blades ${k(s.passed)} seen ${k(s.seen)} floor ${k(s.floor)} cards ${k(s.cards)} card reads ${k(s.cardReads)} ${s.solid ? 'solid' : 'cut  '} | ${s.to.map(k).join(' ')}`)
        }
    }
  }
  const port = Number(arg('port', '0'))
  if (port) {
    let busy: Promise<unknown> = Promise.resolve()
    Bun.serve({ port, idleTimeout: 0, async fetch(request) {
      const options = Object.fromEntries(new URL(request.url).searchParams)
      const lines: string[] = []
      busy = busy.then(() => run(options, (line) => lines.push(line))).catch((error) => lines.push(String(error)))
      await busy
      return new Response(`${lines.join('\n')}\n`)
    } })
    await new Promise(() => {})
  } else await run({}, (line) => console.log(line))
} finally {
  await browser.close()
}
