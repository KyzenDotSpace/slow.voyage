import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { landscapeProfiles } from './landscapes'
import { nodeSize } from './open-grid'
import { OpenGround } from './open-ground'
import { CarPhysics } from './physics'
import { roadCoordinates } from './road'
import { angleDifference, clamp, defaults, type Settings, World } from './world'

const step = 1 / 120
const frame = 4
const far = 2_416_000

function drawnHeight(ground: OpenGround, x: number, s: number) {
  let highest = Number.NEGATIVE_INFINITY
  for (const tile of ground.field.visible()) {
    const size = nodeSize(tile.node.level)
    const left = tile.node.column * size
    const near = tile.node.row * size
    if (x < left || x > left + size || s < near || s > near + size) continue
    const position = tile.item.geometry.getAttribute('position')
    const line = Math.round(Math.sqrt(4 + position.count) - 2)
    const cells = line - 1
    const along = ((s - near) / size) * cells
    const across = ((x - left) / size) * cells
    const row = Math.min(cells - 1, Math.floor(along))
    const column = Math.min(cells - 1, Math.floor(across))
    const u = across - column
    const v = along - row
    const n = row * line + column
    const a = position.getY(n)
    const b = position.getY(n + 1)
    const c = position.getY(n + line)
    const d = position.getY(n + line + 1)
    highest = Math.max(
      highest,
      u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v),
    )
  }
  return highest
}

function highestNear(world: World, s: number, side: number) {
  let best = { x: 0, s, height: Number.NEGATIVE_INFINITY }
  const road = world.road(s)
  for (let aside = 300; aside <= 1500; aside += 50)
    for (let along = -600; along <= 600; along += 50) {
      const x = road.x + side * aside
      const height = world.height(x, s + along)
      if (height > best.height) best = { x, s: s + along, height }
    }
  return best
}

test.each(Object.keys(landscapeProfiles))(
  'driving off-road across %s toward its highest ground never sinks below the drawn ground, even when terrain builds starve',
  (landscape) => {
    const settings: Settings = {
      ...defaults,
      landscape: landscape as Settings['landscape'],
      traffic: 'off',
      vehicle: 'supercar',
    }
    const world = new World(settings)
    let deepest = Number.NEGATIVE_INFINITY
    let sunk = Number.NEGATIVE_INFINITY
    let travelled = 0
    for (const side of [-1, 1]) {
      const ground = new OpenGround(
        world,
        new THREE.MeshBasicMaterial(),
        () => ({ base: new THREE.Color(), light: new THREE.Color() }),
        4,
      )
      const car = new CarPhysics(world)
      car.reset(far, side * 40)
      const goal = highestNear(world, far, side)
      const start = { x: car.x, s: car.s }
      for (let i = 0; i < 40 / step; i++) {
        const heading = Math.atan2(-(goal.x - car.x), goal.s - car.s)
        const steer = clamp(angleDifference(heading, car.yaw) * 2, -1, 1)
        car.update(
          step,
          {
            throttle: car.speed < 21 ? 1 : 0,
            brake: 0,
            steer,
            steeringSource: null,
            handbrake: false,
            boost: false,
            regenBrake: 0,
          },
          settings,
        )
        if (i % frame) continue
        ground.field.update(car.x, car.s)
        ground.field.work(performance.now())
        const aside = Math.abs(roadCoordinates(world, car.x, car.s).distance)
        if (aside < 40) continue
        deepest = Math.max(deepest, drawnHeight(ground, car.x, car.s) - car.y)
        sunk = Math.max(sunk, world.height(car.x, car.s) - car.y)
      }
      travelled += Math.hypot(car.x - start.x, car.s - start.s)
    }
    expect(travelled).toBeGreaterThan(200)
    expect(deepest).toBeLessThan(0.3)
    expect(sunk).toBeLessThan(0.3)
  },
  120000,
)
