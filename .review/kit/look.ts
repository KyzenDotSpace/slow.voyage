import { existsSync, mkdirSync } from 'node:fs'
import { openGame, run } from './browser'
import { scenes } from './sides'

const [side = 'hill', name = 'day', settle = '240'] = process.argv.slice(2)
const scene = scenes[name]
if (!scene) throw new Error(`No scene ${name}`)
const out = `${import.meta.dir}/out/look`
mkdirSync(out, { recursive: true })
if (existsSync(`${out}/${name}-${side}.json`)) process.exit(0)

function hold(view: any) {
  const { voyage } = window as any
  const { world, view: camera, physics } = voyage
  const place = ([s, side, up]: number[]) => {
    const line = world.road(s)
    const x = line.x + side! * Math.cos(line.yaw)
    const at = s! + side! * Math.sin(line.yaw)
    return { x, y: (view.road ? line.y : world.height(x, at)) + up!, z: -at }
  }
  camera.held ??= camera.update.bind(camera)
  camera.update = (...given: unknown[]) => {
    camera.held(...given)
    const eye = place(view.eye)
    const focus = place(view.focus)
    camera.camera.position.set(eye.x, eye.y, eye.z)
    camera.camera.lookAt(focus.x, focus.y, focus.z)
    camera.camera.fov = 58
    camera.camera.updateProjectionMatrix()
  }
  physics.reset(view.car, physics.drivingOffset)
  physics.speed = 0
  physics.wall = voyage.frontier.restart(physics.s)
}

function plants() {
  const { terrain } = (window as any).voyage
  const trees: Record<string, { instances: number; triangles: number }> = {}
  const note = (key: string, mesh: any) => {
    if (!mesh?.count) return
    trees[key] ??= { instances: 0, triangles: 0 }
    const { index, attributes, drawRange } = mesh.geometry
    const corners = Math.min((index ?? attributes.position).count, drawRange.count)
    trees[key].instances += mesh.count
    trees[key].triangles += (corners / 3) * mesh.count
  }
  for (const { source, pools } of terrain.trees.kinds.values())
    for (const [shelf, pool] of Object.entries(pools) as [string, any][])
      if (shelf !== 'mirror')
        note(
          `${source.userData.shrub ? 'bushes' : 'trees'} ${shelf === 'shade' ? 'shadow' : 'seen'}`,
          pool.mesh,
        )
  for (const { item } of terrain.scenery.field.visible()) {
    note('woodland bushes', item.brush)
    note('simple hill bushes', item.hill)
    note('woodland trees', item.cards)
  }
  return trees
}

function watchLayers() {
  const shared = window as any
  const { voyage } = shared
  const { cinema, renderer, sun } = voyage
  const { scene: held } = cinema
  const draw = cinema.render.bind(cinema)
  cinema.render = (scene: any, camera: any) => {
    draw(scene, camera)
    if (shared.layersWanted) shared.layersFound = [1, 2].map((mode) => layers(mode, scene, camera))
  }
  const layers = (mode: number, scene: any, camera: any) => {
    const { width, height } = held
    shared.layerTarget ??= new held.constructor(width, height)
    const target = shared.layerTarget
    target.setSize(width, height)
    const before = renderer.getRenderTarget()
    const shadows = sun.shadow.autoUpdate
    sun.shadow.autoUpdate = false
    shared.layers = mode
    renderer.setRenderTarget(target)
    const { background } = scene
    renderer.getClearColor((shared.cleared ??= new scene.fog.color.constructor()))
    const clearAlpha = renderer.getClearAlpha()
    renderer.setClearColor(0, 0)
    renderer.clear()
    const clearing = renderer.autoClear
    scene.background = null
    renderer.autoClear = false
    renderer.render(scene, camera)
    const bytes = new Uint8Array(width * height * 4)
    renderer.readRenderTargetPixels(target, 0, 0, width, height, bytes)
    scene.background = background
    renderer.autoClear = clearing
    renderer.setClearColor(shared.cleared, clearAlpha)
    shared.layers = 0
    sun.shadow.autoUpdate = shadows
    renderer.setRenderTarget(before)
    const flat = document.createElement('canvas')
    flat.width = width
    flat.height = height
    const pen = flat.getContext('2d') as CanvasRenderingContext2D
    const image = pen.createImageData(width, height)
    let total = 0
    let deep = 0
    let most = 0
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const count = bytes[((height - 1 - y) * width + x) * 4]!
        total += count
        if (count >= 10) deep++
        most = Math.max(most, count)
        const shade = Math.min(255, count * 10)
        image.data.set([shade, Math.max(0, shade - 90), 255 - shade, 255], (y * width + x) * 4)
      }
    pen.putImageData(image, 0, 0)
    const pixels = width * height
    return {
      mean: total / pixels,
      deep: deep / pixels,
      most,
      picture: flat.toDataURL('image/jpeg', 0.85).split(',')[1]!,
    }
  }
}

const { page, close } = await openGame(side, scene.hash, scene.daylight)
await page.evaluate(watchLayers)
const rows: Record<string, unknown> = {}
for (const view of scene.views) {
  const label = `${name}-${view.name}-${side}`
  await page.evaluate(hold, view)
  await run(page, Number(settle))
  await page.evaluate(() => {
    const shared = window as any
    shared.drawing = true
    const { exposure } = shared.voyage.cinema
    Object.defineProperty(exposure.material.uniforms.jitter, 'value', {
      configurable: true,
      get: () => 0.5,
      set() {},
    })
    exposure.reset()
  })
  await run(page, 2)
  await page.evaluate(() => {
    ;(window as any).tally = {}
  })
  await run(page, 1)
  const { tally, seen } = await page.evaluate(
    (text) => ({ tally: (window as any).tally, seen: new Function(`return (${text})()`)() }),
    plants.toString(),
  )
  await page.screenshot({ path: `${out}/${label}.jpg`, type: 'jpeg', quality: 90 })
  const row: Record<string, unknown> = { tally, plants: seen }
  await page.evaluate(() => Object.assign(window, { layersWanted: true }) && undefined)
  await run(page, 1)
  const found = await page.evaluate(() => (window as any).layersFound)
  for (const [at, kind] of ['drawn', 'tried'].entries()) {
    const { picture, ...numbers } = found[at]
    await Bun.write(`${out}/${label}-${kind}.jpg`, Buffer.from(picture, 'base64'))
    row[kind] = numbers
  }
  await page.evaluate(() => {
    const shared = window as any
    shared.drawing = shared.layersWanted = false
  })
  rows[view.name] = row
  console.log(label, JSON.stringify(row))
}
await close()
await Bun.write(`${out}/${name}-${side}.json`, JSON.stringify(rows))
process.exit(0)
