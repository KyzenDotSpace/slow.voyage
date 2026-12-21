import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  boundaryObstacle,
  clearance,
  footprints,
  outline,
  railFaces,
  railObstacles,
  railTerminal,
  type Trunk,
  terrainBounds,
  trunkObstacle,
  trunkRadius,
} from './collision'
import { neutralInput } from './controls'
import { railProfile } from './guard-rail'
import { createVehicleModel } from './model'
import { CarPhysics, type Input } from './physics'
import { roadCoordinates, roadLayout, roadLevel, roadways } from './road'
import { defaults, type Settings, type Vehicle, vehicles, World } from './world'

const faces = railFaces(roadways[defaults.roadWidth])

class OpenWorld extends World {
  constructor(
    settings: Settings,
    public rails = false,
  ) {
    super(settings)
  }
  override road(_s: number) {
    return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 }
  }
  override surface(_x: number, _s: number) {
    return { height: 0, onRoad: true, sand: false, slopeX: 0, slopeS: 0 }
  }
  override guardrail(_s: number, _side: number) {
    return this.rails
  }
}

class CliffWorld extends OpenWorld {
  override surface(x: number, _s: number) {
    const onRoad = Math.abs(x) < 3
    return { height: onRoad ? 0 : x, onRoad, sand: false, slopeX: onRoad ? 0 : 1, slopeS: 0 }
  }
}

function gap(car: CarPhysics, trunk: Trunk) {
  const footprint = footprints[car.world.settings.vehicle]
  const cos = Math.cos(car.yaw),
    sin = Math.sin(car.yaw)
  const dx = trunk.x - car.x,
    ds = trunk.s - car.s
  const right = dx * cos + ds * sin
  const forward = -dx * sin + ds * cos
  const outsideX = Math.max(0, Math.abs(right) - footprint.halfWidth)
  const outsideS = Math.max(0, forward - footprint.front, -forward - footprint.rear)
  return Math.hypot(outsideX, outsideS) - trunk.radius
}

function driveAt(
  vehicle: Vehicle,
  speed: number,
  trunk: Trunk,
  seconds = 3,
  input: Input = neutralInput,
) {
  const settings = { ...defaults, vehicle }
  const car = new CarPhysics(new OpenWorld(settings))
  car.reset(0)
  car.speed = speed
  car.suspension.reset(car)
  car.trunks = () => [trunk]
  let closest = Number.POSITIVE_INFINITY
  let impact = 0
  for (let step = 0; step < seconds * 120; step++) {
    car.update(1 / 120, input, settings)
    closest = Math.min(closest, gap(car, trunk))
    impact = Math.max(impact, car.impact)
  }
  return { car, closest, impact }
}

describe('vehicle footprints', () => {
  test.each(vehicles)('%s footprint matches its rendered body', (vehicle) => {
    const model = createVehicleModel({ ...defaults, vehicle })
    model.group.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(model.exterior ?? model.group)
    const footprint = footprints[vehicle]
    expect(footprint.front).toBeCloseTo(-box.min.z, 1)
    expect(footprint.rear).toBeCloseTo(box.max.z, 1)
    expect(footprint.halfWidth).toBeCloseTo(box.max.x, 1)
  })

  test.each(vehicles)('%s outline samples every edge no more than 1.5 m apart', (vehicle) => {
    const points = outline(footprints[vehicle])
    const left = points.filter((point) => point.localX < 0).map((point) => point.localS)
    for (let index = 1; index < left.length; index++)
      expect((left[index - 1] ?? 0) - (left[index] ?? 0)).toBeLessThanOrEqual(1.5)
    expect(Math.max(...left)).toBeCloseTo(footprints[vehicle].front, 9)
    expect(Math.min(...left)).toBeCloseTo(-footprints[vehicle].rear, 9)
  })
})

describe('tree trunks', () => {
  test('trunk size follows the drawn canopy width', () => {
    expect(trunkRadius(4)).toBeCloseTo(0.33, 6)
    expect(trunkRadius(9)).toBeGreaterThan(trunkRadius(4))
  })

  test('reports contact only where the body overlaps the trunk', () => {
    const footprint = footprints.touring
    const pose = { x: 0, s: 0, yaw: 0 }
    expect(
      trunkObstacle(pose, footprint, {
        x: 0,
        s: footprint.front + 0.5,
        radius: 0.4,
        top: 10,
        material: 'tree',
      }),
    ).toBeNull()
    expect(
      trunkObstacle(pose, footprint, { x: 3, s: 0, radius: 0.4, top: 10, material: 'tree' }),
    ).toBeNull()
    const ahead = trunkObstacle(pose, footprint, {
      x: 0,
      s: footprint.front + 0.3,
      radius: 0.4,
      top: 10,
      material: 'tree',
    })
    expect(ahead?.penetration).toBeCloseTo(0.1, 6)
    expect(ahead?.normalS).toBeCloseTo(1, 6)
    expect(ahead?.material).toBe('tree')
    const corner = trunkObstacle(pose, footprint, {
      x: footprint.halfWidth + 0.2,
      s: footprint.front + 0.2,
      radius: 0.4,
      top: 10,
      material: 'tree',
    })
    expect(corner?.normalX).toBeCloseTo(Math.SQRT1_2, 6)
    expect(corner?.contacts[0]?.localX).toBe(footprint.halfWidth)
  })

  test('a trunk swallowed in one step is pushed out of the nearest edge', () => {
    const footprint = footprints.touring
    const obstacle = trunkObstacle({ x: 0, s: 0, yaw: 0 }, footprint, {
      x: 0.6,
      s: 0.2,
      radius: 0.3,
      top: 10,
      material: 'tree',
    })
    expect(obstacle?.normalX).toBe(1)
    expect(obstacle?.penetration).toBeCloseTo(footprint.halfWidth - 0.6 + 0.3, 6)
  })

  test.each(vehicles)('%s stops dead against a tree it drives straight into', (vehicle) => {
    for (const speed of [8, 20, 45]) {
      const trunk: Trunk = { x: 0, s: 15, radius: trunkRadius(6), top: 10, material: 'tree' }
      const { car, closest, impact } = driveAt(vehicle, speed, trunk)
      expect(closest).toBeGreaterThan(-0.05)
      expect(Math.abs(car.speed)).toBeLessThan(2)
      expect(car.s).toBeLessThan(trunk.s)
      expect(impact).toBeGreaterThan(speed > 10 ? 0.9 : 0.3)
      expect(Number.isFinite(car.x + car.s + car.yaw)).toBe(true)
    }
  })

  test.each(vehicles)('%s clipping a tree with its flank glances off and slows', (vehicle) => {
    const footprint = footprints[vehicle]
    const trunk: Trunk = {
      x: footprint.halfWidth + 0.33,
      s: 40,
      radius: 0.4,
      top: 10,
      material: 'tree',
    }
    const free = driveAt(vehicle, 20, { x: 50, s: 40, radius: 0.4, top: 10, material: 'tree' }, 4)
    const { car, closest, impact } = driveAt(vehicle, 20, trunk, 4)
    expect(closest).toBeGreaterThan(-0.05)
    expect(impact).toBeGreaterThan(0)
    expect(car.s).toBeGreaterThan(trunk.s)
    expect(car.distance).toBeLessThan(free.car.distance)
    expect(car.x).toBeLessThan(0)
  })

  test.each(vehicles)('%s flying over a tree keeps its speed', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new OpenWorld(settings))
    car.reset(0)
    car.suspension.reset(car)
    car.y = 12
    car.speed = 32
    const tree: Trunk = { x: 0, s: 12, radius: trunkRadius(6), top: 9, material: 'tree' }
    car.trunks = () => [tree]
    let impact = 0
    let lowest = car.y
    for (let step = 0; step < 120 && car.s < tree.s + 6; step++) {
      car.update(1 / 120, neutralInput, settings)
      impact = Math.max(impact, car.impact)
      if (Math.abs(car.s - tree.s) < 3) lowest = Math.min(lowest, car.y)
    }
    expect(car.s).toBeGreaterThan(tree.s + 6)
    expect(lowest).toBeGreaterThan(tree.top)
    expect(impact).toBe(0)
    expect(car.speed).toBeGreaterThan(30)
  })

  test('the car keeps driving past trees beside the road', () => {
    const free = driveAt('touring', 25, { x: 50, s: 40, radius: 0.5, top: 10, material: 'tree' }, 3)
    const { car, impact } = driveAt(
      'touring',
      25,
      { x: 3.5, s: 40, radius: 0.5, top: 10, material: 'tree' },
      3,
    )
    expect(impact).toBe(0)
    expect(car.s).toBeCloseTo(free.car.s, 9)
  })
})

describe('guard rails', () => {
  function railRun(vehicle: Vehicle, start: number, yaw: number, speed: number) {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new OpenWorld(settings, true))
    car.reset(0)
    car.x = start
    car.yaw = yaw
    car.speed = speed
    car.suspension.reset(car)
    let worst = 0
    for (let step = 0; step < 240; step++) {
      car.update(1 / 120, { ...neutralInput, throttle: 0.3 }, settings)
      for (const point of outline(footprints[vehicle])) {
        const x = car.x + point.localX * Math.cos(car.yaw) - point.localS * Math.sin(car.yaw)
        const s = car.s + point.localX * Math.sin(car.yaw) + point.localS * Math.cos(car.yaw)
        worst = Math.max(worst, Math.abs(roadCoordinates(car.world, x, s).distance))
      }
    }
    return { car, worst }
  }

  test.each(vehicles)('%s body never passes through a rail it steers into at speed', (vehicle) => {
    for (const side of [-1, 1]) {
      const { car, worst } = railRun(vehicle, 0, -side * 0.35, 35)
      expect(worst).toBeLessThan(faces.inner + 0.01)
      expect(car.impact).toBeGreaterThanOrEqual(0)
      expect(car.speed).toBeLessThan(35)
    }
  })

  test('a car beyond the rail is held outside it', () => {
    const settings = { ...defaults }
    const car = new CarPhysics(new OpenWorld(settings, true))
    car.reset(0)
    car.x = faces.outer + 2.48
    car.yaw = 0.5
    car.speed = 15
    car.suspension.reset(car)
    let nearest = Number.POSITIVE_INFINITY
    for (let step = 0; step < 240; step++) {
      car.update(1 / 120, neutralInput, settings)
      for (const point of outline(footprints.touring)) {
        const x = car.x + point.localX * Math.cos(car.yaw) - point.localS * Math.sin(car.yaw)
        nearest = Math.min(nearest, x)
      }
    }
    expect(nearest).toBeGreaterThan(faces.outer - 0.01)
  })

  test('there is nothing to hit where the road has no rail', () => {
    const world = new OpenWorld({ ...defaults }, false)
    expect(railObstacles(world, { x: 3, s: 0, yaw: 0.3 }, footprints.touring)).toEqual([])
  })
})

class ShoreWorld extends OpenWorld {
  override surface(x: number, _s: number) {
    const onRoad = Math.abs(x) < 3
    return { height: onRoad ? 1 : 1 - 0.05 * x, onRoad, sand: false, slopeX: -0.05, slopeS: 0 }
  }
}

function deepestPoint(car: CarPhysics) {
  let deepest = Number.POSITIVE_INFINITY
  for (const point of outline(footprints[car.world.settings.vehicle])) {
    const cos = Math.cos(car.yaw),
      sin = Math.sin(car.yaw)
    const x = car.x + point.localX * cos - point.localS * sin
    const s = car.s + point.localX * sin + point.localS * cos
    deepest = Math.min(deepest, car.world.surface(x, s).height)
  }
  return deepest
}

describe('terrain bounds', () => {
  const throttle: Input = { ...neutralInput, throttle: 1 }
  const reverse: Input = { ...neutralInput, brake: 1 }

  test.each(vehicles)('%s wades into shallow water but cannot drive into the deep', (vehicle) => {
    const settings = { ...defaults, vehicle }
    const car = new CarPhysics(new ShoreWorld(settings))
    car.reset(0)
    car.x = 4
    car.yaw = -Math.PI / 2
    car.suspension.reset(car)
    let deepest = Number.POSITIVE_INFINITY
    for (let step = 0; step < 20 * 120; step++) {
      car.update(1 / 120, throttle, settings)
      deepest = Math.min(deepest, deepestPoint(car))
      expect(Number.isFinite(car.x + car.s + car.y + car.speed)).toBe(true)
    }
    expect(deepest).toBeLessThan(0)
    expect(deepest).toBeGreaterThan(-terrainBounds.wadeDepth - 0.05)
    expect(car.wading).toBeGreaterThan(0)
    expect(car.scrapeMaterial).toBe('water')
    expect(Math.abs(car.speed)).toBeLessThan(1)
    const stuck = car.x
    for (let step = 0; step < 9 * 120; step++) car.update(1 / 120, reverse, settings)
    expect(car.x).toBeLessThan(stuck - 3)
  })

  test('driving full throttle toward the real coastline ends at the water line', () => {
    const settings = { ...defaults, vehicle: 'touring' as const }
    const world = new World(settings)
    const car = new CarPhysics(world)
    car.reset(900)
    car.x = world.road(900).x + 12
    car.yaw = -Math.PI / 2 + 0.3
    car.suspension.reset(car)
    for (let step = 0; step < 40 * 120; step++) {
      car.update(1 / 120, throttle, settings)
      expect(deepestPoint(car)).toBeGreaterThan(-terrainBounds.wadeDepth - 0.3)
    }
  })
})

class EndingRailWorld extends OpenWorld {
  override guardrail(s: number, side: number) {
    return side === 1 && s < 300
  }
}

describe('guardrail terminals', () => {
  test('the sloping end piece beyond the last rail segment is solid', () => {
    const world = new EndingRailWorld({ ...defaults })
    const footprint = footprints.touring
    const flared = (reach: number) =>
      faces.inner + (railTerminal.flare * reach) / railTerminal.reach - footprint.halfWidth + 0.05
    for (const reach of [0.3, 1, 2, railTerminal.reach - 0.1]) {
      const obstacles = railObstacles(
        world,
        { x: flared(reach), s: 300 + reach + footprint.rear, yaw: 0 },
        footprint,
      )
      expect(obstacles.length).toBe(1)
      const top =
        (obstacles[0]?.top ?? 0) -
        roadLevel(world.road(300), world.roadway.railOffset, world.roadway)
      expect(top).toBeLessThanOrEqual(
        roadLayout.railHeight - (railTerminal.sink * reach) / railTerminal.reach + 0.001,
      )
      expect(top).toBeGreaterThanOrEqual(roadLayout.railHeight - railTerminal.sink - 0.001)
    }
    expect(
      railObstacles(
        world,
        {
          x: flared(railTerminal.reach),
          s: 300 + railTerminal.reach + 0.3 + footprint.rear,
          yaw: 0,
        },
        footprint,
      ).length,
    ).toBe(0)
  })

  test('a car sliding off the end of a rail at 127 km/h is stopped by the terminal', () => {
    const settings: Settings = { ...defaults }
    const car = new CarPhysics(new EndingRailWorld(settings))
    car.reset(299)
    car.x = faces.inner - footprints.touring.halfWidth - 0.3
    car.yaw = -0.2
    car.speed = 35.3
    car.suspension.reset(car)
    let farthest = 0
    for (let step = 0; step < 240; step++) {
      car.update(1 / 120, neutralInput, settings)
      for (const point of outline(footprints.touring)) {
        const x = car.x + point.localX * Math.cos(car.yaw) - point.localS * Math.sin(car.yaw)
        const s = car.s + point.localX * Math.sin(car.yaw) + point.localS * Math.cos(car.yaw)
        if (s > 300 && s < 300 + railTerminal.reach)
          farthest = Math.max(farthest, x - (railTerminal.flare * (s - 300)) / railTerminal.reach)
      }
    }
    expect(farthest).toBeLessThan(faces.inner + 0.01)
    expect(car.x).toBeLessThan(faces.inner)
  })
})

describe('obstacles have a height', () => {
  const footprint = footprints.touring
  const beside = faces.inner - footprint.halfWidth + 0.1
  const flying = (y: number) => ({ x: beside, s: 0, yaw: 0, y, pitch: 0, roll: 0 })

  test('a car on the ground meets the guard rail and a car above it passes over', () => {
    const world = new OpenWorld({ ...defaults }, true)
    const base = roadLevel(world.road(0), world.roadway.railOffset, world.roadway)
    expect(base).toBeLessThan(0)
    expect(railObstacles(world, flying(0), footprint).length).toBe(1)
    expect(
      railObstacles(
        world,
        flying(base + roadLayout.railHeight - clearance.underbody - 0.05),
        footprint,
      ).length,
    ).toBe(1)
    expect(
      railObstacles(
        world,
        flying(base + roadLayout.railHeight - clearance.underbody + 0.05),
        footprint,
      ),
    ).toEqual([])
  })

  test('a nose pitched down into the rail still strikes it', () => {
    const world = new OpenWorld({ ...defaults }, true)
    const level = roadLayout.railHeight - clearance.underbody + 0.05
    expect(railObstacles(world, { ...flying(level), pitch: -0.2 }, footprint).length).toBe(1)
  })

  test('the drawn rail is exactly as tall as the solid one', () => {
    expect(Math.max(...railProfile.map(([height]) => height))).toBe(roadLayout.railHeight)
  })

  test('a rock stops a car on the ground and lets a car above its top through', () => {
    const rock: Trunk = { x: 0, s: footprint.front + 0.2, radius: 0.5, top: 0.6, material: 'rock' }
    expect(trunkObstacle({ x: 0, s: 0, yaw: 0, y: 0 }, footprint, rock)).not.toBeNull()
    expect(trunkObstacle({ x: 0, s: 0, yaw: 0, y: 0.4 }, footprint, rock)).not.toBeNull()
    expect(trunkObstacle({ x: 0, s: 0, yaw: 0, y: 0.5 }, footprint, rock)).toBeNull()
  })

  test('a tree stops the body up to its crown and lets it fly clear above', () => {
    const tree: Trunk = { x: 0, s: footprint.front + 0.2, radius: 0.5, top: 9, material: 'tree' }
    expect(trunkObstacle({ x: 0, s: 0, yaw: 0, y: 0 }, footprint, tree)).not.toBeNull()
    expect(trunkObstacle({ x: 0, s: 0, yaw: 0, y: 8.5 }, footprint, tree)).not.toBeNull()
    expect(trunkObstacle({ x: 0, s: 0, yaw: 0, y: 9 }, footprint, tree)).toBeNull()
    expect(trunkObstacle({ x: 0, s: 0, yaw: 0, y: 30 }, footprint, tree)).toBeNull()
  })

  test('a car thrown over a rock at speed lands beyond it untouched', () => {
    const settings: Settings = { ...defaults }
    const car = new CarPhysics(new OpenWorld(settings))
    const rock: Trunk = { x: 0, s: 12, radius: 0.6, top: 0.7, material: 'rock' }
    car.trunks = () => [rock]
    car.reset(0)
    car.speed = 30
    car.y = 1.2
    car.verticalSpeed = 2
    for (let step = 0; step < 120; step++) car.update(1 / 120, neutralInput, settings)
    expect(car.hits).toBe(0)
    expect(car.s).toBeGreaterThan(20)
  })

  test('the same rock stops a car that drives into it', () => {
    const settings: Settings = { ...defaults }
    const car = new CarPhysics(new OpenWorld(settings))
    car.trunks = () => [{ x: 0, s: 12, radius: 0.6, top: 0.7, material: 'rock' }]
    car.reset(0)
    car.speed = 30
    for (let step = 0; step < 120; step++) car.update(1 / 120, neutralInput, settings)
    expect(car.hits).toBeGreaterThan(0)
    expect(car.s).toBeLessThan(12)
  })

  test('a steep bank only pushes back a car that is down on it', () => {
    const world = new CliffWorld({ ...defaults })
    expect(boundaryObstacle(world, { x: 8, s: 0, yaw: 0, y: 8 }, footprint)).not.toBeNull()
    expect(
      boundaryObstacle(world, { x: 8, s: 0, yaw: 0, y: 8 + footprint.halfWidth + 2 }, footprint),
    ).toBeNull()
  })
})
