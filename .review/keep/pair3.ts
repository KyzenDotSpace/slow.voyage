import { mkdir } from 'node:fs/promises'
import { open, option } from './common'
const out = option('out') ?? '.review/pair', name = option('name') ?? 'x', side = option('side') ?? 'before'
await mkdir(out, { recursive: true })
const { browser, page } = await open()
const t = performance.now()
await page.evaluate(() => { const v = (window as any).voyage; const r = v.render; let from: number | undefined; v.render = function (time: number) { from ??= time; return r.call(this, time - from + 300000) } })
const steps = (option('steps') ?? '20').split(',').map(Number)
const speed = Number(option('speed') ?? 0)
let done = 0
for (const [index, at] of steps.entries()) {
  for (; done < at; done++) await page.evaluate((speed) => { const w = window as any; if (speed) w.voyage.physics.speed = speed; w.stage.step(1 / 60) }, speed)
  const file = `${out}/${name}-${index}.json`
  const given = side === 'before' ? null : await Bun.file(file).json()
  const result = await page.evaluate(({ given, settle }) => {
    const v = (window as any).voyage, s = (window as any).stage
    const read = () => ({ s: v.physics.s, x: v.physics.x, y: v.physics.y, speed: v.physics.speed, camera: v.camera.position.toArray(), turn: v.camera.quaternion.toArray(), fov: v.camera.fov, car: v.car.group.position.toArray(), lean: v.car.group.quaternion.toArray(), wind: v.terrain.windTime.value })
    const own = read()
    if (given) {
      v.physics.s = given.s; v.physics.x = given.x; v.physics.y = given.y; v.physics.speed = given.speed
      v.camera.position.fromArray(given.camera); v.camera.quaternion.fromArray(given.turn); v.camera.fov = given.fov; v.camera.updateProjectionMatrix(); v.camera.updateMatrixWorld()
      v.car.group.position.fromArray(given.car); v.car.group.quaternion.fromArray(given.lean); v.terrain.windTime.value = given.wind
    }
    for (let i = 0; i < settle; i++) s.draw()
    return { image: v.canvas.toDataURL('image/png').split(',')[1], own, used: read() }
  }, { given, settle: Number(option('settle') ?? 2) })
  if (option('jump')) null
  if (!given) await Bun.write(file, JSON.stringify(result.own))
  const target = given ?? result.own
  const off = (a: any) => Math.max(...['s', 'x', 'y', 'fov'].map((k) => Math.abs(a[k] - target[k])), ...['camera', 'turn', 'car', 'lean'].flatMap((k) => a[k].map((n: number, i: number) => Math.abs(n - target[k][i]))))
  await Bun.write(`${out}/${name}-${index}-${side}.png`, Buffer.from(result.image, 'base64'))
  console.log(name, side, index, 's', target.s.toFixed(2), 'x', target.x.toFixed(2), 'own state off by', off(result.own), 'used state off by', off(result.used), ((performance.now() - t) / 1000).toFixed(0))
}
await browser.close()
process.exit(0)
