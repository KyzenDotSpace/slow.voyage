import { describe, expect, test } from 'bun:test'
import { closureFade } from './cinema'
import { footprints, outline } from './collision'
import { neutralInput } from './controls'
import {
  castsShadow,
  corridorTiles,
  exitsForward,
  Frontier,
  frontierLayout,
  heldAhead,
  lightReach,
  retireLine,
  wallObstacle,
} from './frontier'
import { groundLayout } from './ground-grid'
import { sceneryLayout } from './grove-sowing'
import { crownReach, standingTrees } from './open-scenery'
import { CarPhysics, type Input } from './physics'
import { roadWidths } from './road'
import {
  closureLayout,
  closureLine,
  closureReach,
  closureSpots,
  closureVeil,
  mistSheets,
  veiledFog,
  veilShare,
} from './road-closure'
import { SimulationClock } from './simulation-clock'
import { defaults, type Settings, World } from './world'

function rearmost(pose: { s: number; yaw: number }, vehicle: Settings['vehicle']) {
  return Math.min(
    ...outline(footprints[vehicle]).map(
      (point) => pose.s + point.localX * Math.sin(pose.yaw) + point.localS * Math.cos(pose.yaw),
    ),
  )
}

function drive(
  settings: Settings,
  seconds: number,
  prepare: (car: CarPhysics) => void,
  input: (car: CarPhysics, time: number) => Input,
) {
  const world = new World(settings)
  const car = new CarPhysics(world)
  const frontier = new Frontier(car.s)
  car.wall = frontier.wall
  prepare(car)
  const step = new SimulationClock().step
  let lowest = Number.POSITIVE_INFINITY
  let deepest = Number.POSITIVE_INFINITY
  for (let time = 0; time < seconds; time += step) {
    car.update(step, input(car, time), settings)
    car.wall = frontier.reach(car.s)
    lowest = Math.min(lowest, car.s - car.wall)
    deepest = Math.min(deepest, rearmost(car, settings.vehicle) - car.wall)
  }
  return { car, frontier, lowest, deepest }
}

describe('frontier', () => {
  test('the wall trails the furthest point reached and never moves back', () => {
    const frontier = new Frontier(180)
    expect(frontier.wall).toBe(180 - frontierLayout.trail)
    expect(frontier.reach(900)).toBe(900 - frontierLayout.trail)
    expect(frontier.reach(400)).toBe(900 - frontierLayout.trail)
    expect(frontier.reach(899.9)).toBe(900 - frontierLayout.trail)
    expect(frontier.reach(900.5)).toBe(900.5 - frontierLayout.trail)
    let wall = frontier.wall
    for (const s of [700, 1200, 1100, 5000, 20, 5000.2]) {
      const next = frontier.reach(s)
      expect(next).toBeGreaterThanOrEqual(wall)
      wall = next
    }
  })

  test('travelling restarts the frontier at the new place', () => {
    const frontier = new Frontier(180)
    frontier.reach(60000)
    expect(frontier.restart(1200)).toBe(1200 - frontierLayout.trail)
    expect(frontier.reach(1000)).toBe(1200 - frontierLayout.trail)
  })

  test('a capture tool can open the world behind by lengthening the trail without end', () => {
    const frontier = new Frontier(5000)
    frontier.trail = Number.POSITIVE_INFINITY
    expect(frontier.restart(9000)).toBe(Number.NEGATIVE_INFINITY)
    expect(frontier.reach(9100)).toBe(Number.NEGATIVE_INFINITY)
    expect(wallObstacle(frontier.wall, { x: 0, s: 9000, yaw: 2 }, footprints.touring)).toBeNull()
    expect(corridorTiles(9000, 14, frontier.wall).first).toBe(
      corridorTiles(9000, 14, frontier.wall).current - frontierLayout.tilesBehind,
    )
    expect(retireLine(frontier.wall)).toBe(Number.NEGATIVE_INFINITY)
    expect(heldAhead(frontier.wall, 8990)).toBe(8990)
    expect(exitsForward(frontier.wall, 8990)).toBe(false)
  })

  test('the trail keeps the barrier a short drive behind', () => {
    expect(frontierLayout.trail).toBeGreaterThanOrEqual(200)
    expect(frontierLayout.trail).toBeLessThanOrEqual(300)
  })
})

describe('wall collision', () => {
  const footprint = footprints.touring

  test('a car clear of the wall touches nothing', () => {
    expect(wallObstacle(100, { x: 0, s: 110, yaw: 0 }, footprint)).toBeNull()
    expect(
      wallObstacle(100, { x: 0, s: 100 + footprint.rear + 0.01, yaw: 0 }, footprint),
    ).toBeNull()
    expect(wallObstacle(Number.NEGATIVE_INFINITY, { x: 0, s: -5e7, yaw: 1 }, footprint)).toBeNull()
  })

  test('the overlap is pushed out along the road axis', () => {
    const pose = { x: 12, s: 100 + footprint.rear - 0.4, yaw: 0 }
    const obstacle = wallObstacle(100, pose, footprint)
    expect(obstacle?.penetration).toBeCloseTo(0.4, 9)
    expect(obstacle?.normalX).toBe(0)
    expect(obstacle?.normalS).toBe(-1)
    expect(obstacle?.contacts.every((contact) => contact.localS === -footprint.rear)).toBe(true)
  })

  test('every heading and every distance across the world meets the same plane', () => {
    for (const x of [0, 40, -900, 250000])
      for (let yaw = -Math.PI; yaw < Math.PI; yaw += 0.37) {
        const pose = { x, s: 100.5, yaw }
        const obstacle = wallObstacle(100, pose, footprint)
        expect(obstacle).not.toBeNull()
        if (!obstacle) continue
        const cleared = { ...pose, s: pose.s + obstacle.penetration + 0.001 }
        expect(rearmost(cleared, 'touring')).toBeGreaterThan(100)
        expect(wallObstacle(100, cleared, footprint)).toBeNull()
      }
  })

  test('a car thrown far behind the wall is returned in one step', () => {
    const pose = { x: 0, s: 40, yaw: 0.6 }
    const obstacle = wallObstacle(100, pose, footprint)
    expect(obstacle).not.toBeNull()
    if (!obstacle) return
    expect(
      rearmost({ ...pose, s: pose.s + obstacle.penetration + 0.001 }, 'touring'),
    ).toBeGreaterThan(100)
  })
})

describe('driving into the wall', () => {
  const reverse: Input = { ...neutralInput, brake: 1 }
  const forward: Input = { ...neutralInput, throttle: 1 }

  test('reversing stops at the wall for long, short and narrow vehicles', () => {
    for (const vehicle of ['touring', 'bus', 'motorcycle'] as const) {
      const settings = { ...defaults, vehicle }
      const run = drive(
        settings,
        14,
        (car) => {
          car.s = car.wall + 14
          car.x = car.world.road(car.s).x
          car.suspension.reset(car)
        },
        () => reverse,
      )
      expect(run.deepest).toBeGreaterThan(-0.002)
      expect(run.lowest).toBeGreaterThan(0)
      expect(run.car.s - run.car.wall).toBeLessThan(footprints[vehicle].rear + 1.5)
      expect(run.frontier.furthest).toBeCloseTo(180, 6)
    }
  })

  test('a car turned round at full speed cannot pass, on the road or far off it', () => {
    for (const [aside, speed] of [
      [0, 30],
      [0, 140],
      [6, 95],
      [400, 140],
      [-2500, 60],
    ] as const) {
      const run = drive(
        { ...defaults, vehicle: 'supercar' },
        2.5,
        (car) => {
          car.s = car.wall + 40
          car.x = car.world.road(car.s).x + aside
          car.yaw = Math.PI + 0.3
          car.speed = speed
          car.suspension.reset(car)
        },
        () => forward,
      )
      expect(run.deepest).toBeGreaterThan(-0.002)
      expect(run.lowest).toBeGreaterThan(0)
    }
  })

  test('the wall follows a car driving forward and holds when it backs up', () => {
    const run = drive(
      defaults,
      30,
      () => {},
      (_car, time) => (time < 12 ? forward : reverse),
    )
    expect(run.frontier.furthest).toBeGreaterThan(300)
    expect(run.car.wall).toBeCloseTo(run.frontier.furthest - frontierLayout.trail, 9)
    expect(run.deepest).toBeGreaterThan(-0.002)
    expect(run.lowest).toBeGreaterThan(0)
    expect(run.car.s).toBeLessThan(run.frontier.furthest - 20)
  })
})

describe('life and garages at the wall', () => {
  test('nobody is placed behind the wall', () => {
    expect(heldAhead(100, 180)).toBe(180)
    expect(heldAhead(100, 100)).toBe(100 + frontierLayout.lifeMargin)
    expect(heldAhead(100, 20)).toBe(100 + frontierLayout.lifeMargin)
    expect(heldAhead(Number.NEGATIVE_INFINITY, -4000)).toBe(-4000)
  })

  test('a garage close to the wall sends the car out forwards', () => {
    expect(exitsForward(1000, 1000 + frontierLayout.garageExit - 1)).toBe(true)
    expect(exitsForward(1000, 1000 + frontierLayout.garageExit + 1)).toBe(false)
    expect(exitsForward(Number.NEGATIVE_INFINITY, 0)).toBe(false)
  })
})

describe('closure boards', () => {
  test.each(roadWidths)(
    'the row spans the %s road and both verges on the wall line',
    (roadWidth) => {
      const world = new World({ ...defaults, roadWidth })
      const reach = closureReach(world.roadway)
      expect(reach).toBeGreaterThan(world.roadway.railOffset + 8)
      for (const wall of [-70, 1234.5, 80000]) {
        const spots = closureSpots(world, wall)
        const centre = world.road(wall).x
        const pitch = closureLayout.board.width + closureLayout.board.gap
        expect(spots.length).toBeGreaterThanOrEqual(8)
        expect(Math.min(...spots.map((spot) => spot.x))).toBeLessThan(centre - reach + pitch)
        expect(Math.max(...spots.map((spot) => spot.x))).toBeGreaterThan(centre + reach - pitch)
        for (const spot of spots) expect(Number.isFinite(spot.y)).toBe(true)
      }
    },
  )
})

describe('streaming window', () => {
  const length = groundLayout.tileLength

  test('the world is kept just far enough behind the wall for the mist to cover its edge', () => {
    for (const light of [false, true]) {
      const sheets = mistSheets(light)
      const deepest = Math.max(...sheets.map((sheet) => sheet.offset))
      expect(frontierLayout.cover).toBeGreaterThan(deepest)
      expect(closureLayout.mist.far).toBeLessThan(deepest)
      const veiled = sheets.reduce((clear, sheet) => clear * (1 - sheet.level), 1)
      expect(veiled).toBeLessThan(0.02)
    }
    expect(retireLine(1000)).toBe(1000 - frontierLayout.cover)
  })

  test('road sections end at the retire line and reach as far ahead as before', () => {
    for (const ahead of [8, 14])
      for (const s of [180, 5000.5, 64999, 5e7 + 60]) {
        const frontier = corridorTiles(s, ahead, s - frontierLayout.trail)
        expect(frontier.current).toBe(Math.floor(s / length))
        expect(frontier.last).toBe(frontier.current + ahead)
        expect((frontier.first + 1) * length).toBeGreaterThan(retireLine(s - frontierLayout.trail))
        expect(frontier.first * length).toBeLessThanOrEqual(retireLine(s - frontierLayout.trail))
        expect(frontier.current - frontier.first).toBeLessThanOrEqual(frontierLayout.tilesBehind)
        expect(frontier.current - frontier.first).toBeGreaterThanOrEqual(3)
      }
  })

  test('backing up to the wall keeps no section that lies wholly behind the retire line', () => {
    const wall = 9000
    for (let s = wall + frontierLayout.trail; s > wall + 2; s -= 7.5) {
      const { first, current } = corridorTiles(s, 14, wall)
      expect(first).toBeLessThanOrEqual(current)
      expect((first + 1) * length).toBeGreaterThan(retireLine(wall))
      for (let id = first; id <= current; id++)
        expect((id + 1) * length).toBeGreaterThan(retireLine(wall))
    }
  })

  test('without a wall the window is the old one', () => {
    const open = corridorTiles(5000, 14, Number.NEGATIVE_INFINITY)
    expect(open.first).toBe(open.current - frontierLayout.tilesBehind)
  })

  test('the window never grows however far the car has come', () => {
    const sizes = new Set<number>()
    for (let s = 180; s < 2e6; s += 997.3) {
      const { first, last } = corridorTiles(s, 14, s - frontierLayout.trail)
      sizes.add(last - first + 1)
    }
    expect(Math.max(...sizes)).toBeLessThanOrEqual(14 + frontierLayout.tilesBehind + 1)
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
  })
})

describe('light budgets', () => {
  test('on the light world only the section under the car and the next one cast tree shadows', () => {
    expect([-2, -1, 0, 1, 2].filter((gap) => castsShadow(gap, true))).toEqual([0, 1])
    expect([-2, -1, 0, 1, 2].filter((gap) => castsShadow(gap, false))).toEqual([-1, 0, 1])
  })

  test('woodland the car has passed keeps full crowns only half as far on the light world', () => {
    const s = 5000
    const size = sceneryLayout.leaf
    const passed = { level: 0, column: 0, row: Math.floor(s / size) - 1 }
    const under = { level: 0, column: 0, row: Math.floor(s / size) }
    const ahead = { level: 0, column: 0, row: Math.floor(s / size) + 1 }
    expect(crownReach(passed, s, true)).toBe(sceneryLayout.crowns.passed)
    expect(crownReach(under, s, true)).toBe(1)
    expect(crownReach(ahead, s, true)).toBe(1)
    for (const node of [passed, under, ahead]) expect(crownReach(node, s, false)).toBe(1)
    expect(sceneryLayout.crowns.passed).toBeLessThan(1)
  })

  test('the light world never looks further or keeps more behind than the full one', () => {
    expect(lightReach.softwareAhead).toBeLessThanOrEqual(lightReach.ahead)
    expect(lightReach.ahead).toBeLessThan(14)
    expect(lightReach.behind).toBe(0)
    expect(lightReach.shadowsBehind).toBe(0)
    expect(lightReach.rearDetail).toBeGreaterThan(2)
  })
})

describe('mist and the line across the country', () => {
  test('ground and scenery fade into the mist from well ahead of the wall, far ones first', () => {
    const { ahead, behind, near, far } = closureLayout.veil
    expect(ahead).toBeGreaterThanOrEqual(30)
    expect(ahead).toBeLessThanOrEqual(50)
    expect(veilShare(ahead, 500)).toBe(0)
    expect(veilShare(ahead + 80, 500)).toBe(0)
    expect(veilShare(-behind, 500)).toBe(1)
    expect(veilShare(-400, 500)).toBe(1)
    expect(veilShare(0, 500)).toBeGreaterThan(0.25)
    expect(veilShare(0, 500)).toBeLessThan(0.55)
    let last = 0
    for (let reach = ahead; reach >= -behind; reach -= 1) {
      const share = veilShare(reach, 500)
      expect(share).toBeGreaterThanOrEqual(last)
      expect(share - last).toBeLessThan(0.03)
      last = share
    }
    expect(veilShare(-behind, near)).toBe(0)
    expect(veilShare(-behind, 6)).toBe(0)
    expect(veilShare(0, 20)).toBeLessThan(0.05)
    expect(veilShare(-behind, far)).toBe(1)
  })

  test('the world behind the car fades into the sky well behind the driver and before it ends', () => {
    expect(closureFade.full).toBeLessThan(frontierLayout.cover)
    expect(frontierLayout.trail + closureFade.onset).toBeGreaterThan(300)
    expect(closureFade.full - closureFade.onset).toBeGreaterThan(300)
    expect(frontierLayout.tilesBehind * groundLayout.tileLength).toBeGreaterThan(
      frontierLayout.trail + frontierLayout.cover,
    )
  })

  test('the sheets begin where the ground is already the colour of the mist', () => {
    for (const light of [false, true])
      for (const sheet of mistSheets(light))
        expect(sheet.offset).toBeGreaterThanOrEqual(closureLayout.veil.behind)
  })

  test('the light world draws about half the sheets for the same veil', () => {
    const full = mistSheets()
    const light = mistSheets(true)
    expect(light.length).toBe(Math.ceil(full.length / 2))
    const veil = (sheets: typeof full) =>
      sheets.reduce((clear, sheet) => clear * (1 - sheet.level), 1)
    expect(veil(light)).toBeCloseTo(veil(full), 9)
  })

  test('the veil is added to every fogged material and reads the wall from the camera it is drawn for', () => {
    const stock = {
      fog_pars_vertex: '#ifdef USE_FOG\n\tvarying float vFogDepth;\n#endif',
      fog_vertex: '#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z;\n#endif',
      fog_pars_fragment:
        '#ifdef USE_FOG\n\tuniform vec3 fogColor;\n\tvarying float vFogDepth;\n#endif',
      fog_fragment:
        '#ifdef USE_FOG\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );\n#endif',
    }
    const veiled = veiledFog(stock)
    for (const chunk of [veiled.fog_pars_vertex, veiled.fog_pars_fragment]) {
      expect(chunk).toContain('uniform vec4 closureVeil;')
      expect(chunk).toContain('varying float vClosureAhead;')
    }
    expect(veiled.fog_vertex).toContain('viewMatrix[ 2 ].xyz')
    expect(veiled.fog_fragment).toContain('mix( gl_FragColor.rgb, fogColor, closureShare )')
    expect(veiled.fog_fragment.trimEnd().endsWith('#endif')).toBe(true)
    expect(veiled.fog_fragment.indexOf('fogFactor')).toBeLessThan(
      veiled.fog_fragment.indexOf('closureShare'),
    )
    expect(closureVeil.value.length).toBe(4)
  })

  test('posts stand on the ground every ten metres to both sides of the boards and never in water', () => {
    const world = new World(defaults)
    const { pitch, half, water } = closureLayout.line
    let standing = 0
    let taped = 0
    for (const wall of [-70, 1234.5, 5210, 80000])
      for (const aside of [0, 60, -140]) {
        const centre = world.road(wall).x
        const { posts, tapes } = closureLine(world, wall, centre + aside)
        standing += posts.length
        taped += tapes.length
        for (const post of posts) {
          expect(post.x / pitch).toBeCloseTo(Math.round(post.x / pitch), 9)
          expect(Math.abs(post.x - centre - aside)).toBeLessThanOrEqual(half)
          expect(Math.abs(post.x - centre)).toBeGreaterThan(closureReach(world.roadway))
          expect(post.y).toBe(world.surface(post.x, wall).height)
          expect(post.y).toBeGreaterThan(water)
        }
        for (const tape of tapes) {
          const from = posts[tape.from]
          const to = posts[tape.to]
          expect((to?.x ?? 0) - (from?.x ?? 0)).toBeCloseTo(pitch, 9)
        }
        expect(tapes.length).toBeLessThan(Math.max(1, posts.length))
        const again = closureLine(world, wall, centre + aside + pitch * 0.4)
        const shared = again.posts.filter((post) => posts.some((other) => other.x === post.x))
        expect(shared.length).toBeGreaterThanOrEqual(Math.min(posts.length, again.posts.length) - 1)
      }
    expect(standing).toBeGreaterThan(200)
    expect(taped).toBeGreaterThan(150)
  })
})

test('only grove trees with a near neighbour fill their stems with shadowed wood', () => {
  const stands = standingTrees([
    { x: 0, s: 0, width: 6 },
    { x: 6.5, s: 0, width: 6 },
    { x: 40, s: 40, width: 6 },
    { x: 15, s: 0, width: 4 },
  ])
  expect([...stands]).toEqual([1, 1, 0, 0])
})
