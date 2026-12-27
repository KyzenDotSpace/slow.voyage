const any: any = new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true }); (globalThis as any).document = { createElement: () => ({ width: 1, height: 1, getContext: () => any }) }
import { Life } from '../../src/game/life'
import { World, defaults } from '../../src/game/world'
for (const landscape of ['canyon','desert'] as const) {
  const settings = { ...defaults, landscape, seed: 42 }
  const world = new World(settings as never)
  const life = new Life(world)
  life.stage = null
  const t: number[] = []
  const speed = 69.4
  for (let f = 0; f < 6000; f++) {
    const s = f * speed / 60
    const road = world.road(s)
    const a = performance.now()
    life.update(settings as never, { x: road.x, s, yaw: road.yaw, speed, velocityX: 0, velocityS: speed, lateralSpeed: 0 } as never, f / 60, true, true)
    t.push(performance.now() - a)
  }
  const q = (p: number) => [...t].sort((a, b) => a - b)[Math.floor(t.length * p)]?.toFixed(2)
  console.log(landscape, q(.5), q(.9), q(.95), q(.99), q(.999), t.flatMap((v, i) => v > 1.5 ? [i + ':' + v.toFixed(1)] : []).slice(0, 40).join(' '))
}
