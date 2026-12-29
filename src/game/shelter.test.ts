import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { DrivingCamera } from './camera'
import { crossingMaterial } from './crossing-build'
import {
  type Crossing,
  crossingLayout,
  crossingOn,
  crossingWall,
  insideBore,
  overPortal,
  rainHeard,
  shelterAt,
  shelterLayout,
  tunnelPath,
} from './crossings'
import { surfaceGrip } from './grip'
import { CarPhysics, type Input } from './physics'
import { Precipitation } from './precipitation'
import { roadCoordinates, roadPoint } from './road'
import { levelBed, puddleDepth } from './road-condition'
import { filmLayout } from './road-film'
import { coveredExposure, litUnder, shelterLight, tunnelLamps, uncovered } from './shelter'
import { wetLevel } from './sound-design'
import { wakeStrength } from './wake'
import { Wipers } from './wipers'
import { defaults, type Settings, World } from './world'

const rain: Settings = { ...defaults, landscape: 'alpine', weather: 'storm' }

function tunnel() {
  const world = new World(rain)
  for (let stretch = 0; stretch * crossingLayout.stretch < 80000; stretch++) {
    const site = crossingOn(world, stretch)
    if (site?.kind === 'tunnel') return { world, site }
  }
  throw new Error('no tunnel')
}

const { world, site } = tunnel()
const middle = (site.start + site.end) / 2
const rest: Input = {
  throttle: 0,
  boost: false,
  brake: 0,
  steer: 0,
  steeringSource: null,
  handbrake: false,
  regenBrake: 0,
}

function parkedAt(s: number) {
  const car = new CarPhysics(world)
  car.reset(s)
  for (let step = 0; step < 10; step++) car.update(1 / 60, rest, rain)
  return car
}

describe('sheltered amount', () => {
  test('is nothing in the open, full deep inside and ramps over a few metres at each portal', () => {
    const portal = (site: Crossing, depth: number) => [site.start + depth, site.end - depth]
    expect(shelterAt(world, site.start - 30)).toBe(0)
    expect(shelterAt(world, site.end + 30)).toBe(0)
    expect(shelterAt(world, middle)).toBe(1)
    for (const s of portal(site, shelterLayout.ramp + 0.5)) expect(shelterAt(world, s)).toBe(1)
    for (const s of portal(site, shelterLayout.ramp / 2)) {
      expect(shelterAt(world, s)).toBeGreaterThan(0.2)
      expect(shelterAt(world, s)).toBeLessThan(0.8)
    }
    let last = -1
    for (let depth = 0; depth <= shelterLayout.ramp; depth += 0.5) {
      const level = shelterAt(world, site.start + depth)
      expect(level).toBeGreaterThanOrEqual(last)
      last = level
    }
    expect(shelterLayout.ramp).toBeLessThanOrEqual(8)
  })

  test('covers only the bore, not the hillside beside it', () => {
    const wall = crossingWall(world, site).offset
    expect(shelterAt(world, middle, wall - 0.5)).toBe(1)
    expect(shelterAt(world, middle, -(wall - 0.5))).toBe(1)
    expect(shelterAt(world, middle, wall + shelterLayout.side + 1)).toBe(0)
  })

  test('traces the bore for the shaders from portal to portal', () => {
    const path = tunnelPath(world, middle)
    expect(path?.site.s).toBe(site.s)
    expect(path?.points.length).toBe(shelterLayout.points)
    expect(path?.points[0]?.s).toBe(site.start)
    expect(path?.points.at(-1)?.s).toBe(site.end)
    expect(path?.roof).toBeGreaterThan(crossingLayout.tunnel.crown)
    expect(tunnelPath(world, site.s + shelterLayout.reach * 4)?.site.s ?? 0).not.toBe(site.s)
  })

  test('hears the rain roar near each portal but not deep inside', () => {
    expect(rainHeard(world, site.start - 20)).toBe(1)
    const portal = rainHeard(world, site.start + shelterLayout.ramp + 1)
    const deep = rainHeard(world, middle)
    expect(portal).toBeGreaterThan(0.2)
    expect(deep).toBeLessThan(portal / 3)
    expect(deep).toBeLessThan(0.1)
  })
})

describe('road and tyres under the roof', () => {
  test('grip is dry grip in a storm', () => {
    const dry = surfaceGrip({ ...rain, weather: 'clear' }, true)
    expect(surfaceGrip(rain, true)).toBeLessThan(dry)
    expect(surfaceGrip(rain, true, false, 1)).toBeCloseTo(dry, 6)
    expect(surfaceGrip(rain, false, false, 1)).toBe(surfaceGrip(rain, false))
  })

  test('there is no standing water', () => {
    let found = false
    for (let s = 0; s < 4000 && !found; s += 3) {
      const depth = puddleDepth('storm', levelBed(3, world.roadway), s, 1.6, 0.42)
      if (depth <= 0.2) continue
      found = true
      expect(puddleDepth('storm', levelBed(3, world.roadway), s, 1.6, 0.42, 0, 0.5)).toBeCloseTo(
        depth / 2,
        6,
      )
      expect(puddleDepth('storm', levelBed(3, world.roadway), s, 1.6, 0.42, 0, 1)).toBe(0)
    }
    expect(found).toBe(true)
  })

  test('wheels in the bore are sheltered, stand in no water and grip as on dry road', () => {
    const inside = parkedAt(middle)
    const outside = parkedAt(site.start - 120)
    for (const wheel of inside.suspension.wheels) {
      expect(wheel.shelter).toBe(1)
      expect(wheel.puddle).toBe(0)
    }
    for (const wheel of outside.suspension.wheels) expect(wheel.shelter).toBe(0)
    expect(inside.shelter).toBe(1)
    expect(inside.drivingGrip(true)).toBeGreaterThan(outside.drivingGrip(true))
  })
})

describe('screen, lamps and light', () => {
  test('wipers drop to intermittent and park under cover, then resume', () => {
    const wipers = new Wipers()
    for (let step = 0; step < 300; step++) wipers.update(1, 25, 1 / 60)
    expect(wipers.mode).toBe('fast')
    const modes = new Set<string>()
    for (let step = 0; step < 900; step++) {
      wipers.update(0, 25, 1 / 60)
      modes.add(wipers.mode)
    }
    expect(modes.has('intermittent')).toBe(true)
    expect(wipers.mode).toBe('off')
    expect(wipers.at).toBe(0)
    for (let step = 0; step < 300; step++) wipers.update(1, 25, 1 / 60)
    expect(wipers.mode).toBe('fast')
  })

  test('automatic headlights come on inside and stay on briefly after the exit', () => {
    let held = tunnelLamps(0, 1, 1 / 60)
    expect(held).toBeGreaterThan(0)
    for (let step = 0; step < 60; step++) held = tunnelLamps(held, 0, 1 / 60)
    expect(held).toBeGreaterThan(0)
    for (let step = 0; step < 600; step++) held = tunnelLamps(held, 0, 1 / 60)
    expect(held).toBe(0)
    expect(tunnelLamps(0, 0.1, 1 / 60)).toBe(0)
  })

  test('no sun, sky or cloud shade deep inside, a brighter exposure for the lamps', () => {
    expect(uncovered(0)).toBe(1)
    expect(coveredExposure(0)).toBe(1)
    expect(uncovered(1)).toBe(0)
    expect(coveredExposure(1)).toBeGreaterThan(1)
    expect(shelterLight.environment).toBeLessThan(0.5)
  })

  test('shaders drop sun, sky fill and reflections by the open amount', () => {
    const shader = litUnder(
      'void main() {\n#include <lights_fragment_begin>\n#include <lights_fragment_maps>\n}',
      'open',
    )
    expect(shader).toContain('directLight.color *= open;')
    expect(shader).toContain('irradiance = mix(vec3(')
    expect(shader).toContain('shelterPool()')
    expect(shader).toContain('radiance *= mix(')
    expect(shader).not.toContain('#include <lights_fragment_begin>')
  })
})

describe('around the bore', () => {
  test('an orbiting camera is kept inside the walls and under the vault', () => {
    const road = world.road(middle)
    const wall = crossingWall(world, site).offset
    const car = { x: road.x, y: road.y, s: middle }
    const through = insideBore(world, road.x + wall + 3, road.y + 2, middle, car)
    expect(through?.moved).toBe(true)
    const across = roadCoordinates(world, through?.x ?? 0, through?.s ?? 0).distance
    expect(Math.abs(across)).toBeLessThan(wall - 0.4)
    const above = insideBore(world, road.x, road.y + 20, middle, car)
    expect(above?.y ?? 99).toBeLessThan(road.y + crossingLayout.tunnel.crown)
    expect(insideBore(world, road.x, road.y + 2, middle, car)?.moved).toBe(false)
    expect(insideBore(world, road.x, road.y + 2, site.start - 40, car)).toBeNull()
  })

  test('a car that has just left the bore still has its camera kept inside', () => {
    const s = site.end + 3
    const road = world.road(s)
    const behind = world.road(site.end - 4)
    const kept = insideBore(world, behind.x, behind.y + 12, site.end - 4, {
      x: road.x,
      y: road.y,
      s,
    })
    expect(kept?.y ?? 99).toBeLessThan(behind.y + crossingLayout.tunnel.crown)
  })

  test('behind a car on the hill the camera stays above the wall over the opening', () => {
    const { portal, thickness, back } = crossingLayout.tunnel
    for (const [face, outward] of [
      [site.start, -1],
      [site.end, 1],
    ] as const) {
      const road = world.road(face)
      const at = (out: number, across: number, height: number) => ({
        x: road.x + Math.cos(road.yaw) * across - Math.sin(road.yaw) * out * outward,
        y: road.y + height,
        s: face + Math.sin(road.yaw) * across + Math.cos(road.yaw) * out * outward,
      })
      const raised = (out: number, across: number, height: number, car: number) => {
        const eye = at(out, across, height)
        return overPortal(world, eye.x, eye.y, eye.s, at(-back - 4, across, car)) - road.y
      }
      for (const out of [thickness, 0, -back])
        for (const across of [-10, 0, 10]) {
          expect(raised(out, across, portal, 9)).toBeGreaterThan(portal + 0.7)
          expect(raised(out, across, 2, 0)).toBeCloseTo(2, 6)
        }
      expect(raised(-back - 3, 10, portal, 9)).toBeCloseTo(portal, 6)
      let last: number = portal
      for (let out = -back - 2; out <= -back; out += 0.1) {
        const now = raised(out, 10, portal, 9)
        expect(now).toBeGreaterThanOrEqual(last - 1e-9)
        expect(now - last).toBeLessThan(0.1)
        last = now
      }
    }
  })

  test('nothing falls inside the garage', () => {
    const weather = new Precipitation(new THREE.Scene())
    weather.setAppearance(rain, atmosphereProfile(rain, 0.45))
    expect(weather.rain.visible).toBe(true)
    weather.cover(true)
    expect(weather.rain.visible).toBe(false)
    weather.cover(false)
    expect(weather.rain.visible).toBe(true)
    weather.dispose()
  })

  test('tunnel stone takes winter snow outside, sunless sky-free light inside', () => {
    const material = crossingMaterial()
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    }
    material.onBeforeCompile(shader as never, null as never)
    expect(shader.fragmentShader).toContain('crossingDrift')
    expect(shader.fragmentShader).toContain('shelterAt(crossingPosition)')
    expect(shader.fragmentShader).toContain('inverseTransformDirection(normal, viewMatrix).y')
    expect(shader.vertexShader).not.toContain('crossingUp')
    const facing = shader.vertexShader.indexOf(
      'transformedNormal = dot(transformedNormal, mvPosition.xyz)',
    )
    expect(facing).toBeGreaterThan(shader.vertexShader.indexOf('#include <project_vertex>'))
    expect(facing).toBeLessThan(shader.vertexShader.indexOf('#include <shadowmap_vertex>'))
    expect(shader.fragmentShader).toContain('directLight.color *= shelterOpen;')
    expect(shader.vertexShader).toContain('shelterPlace')
    expect(shader.uniforms.crossingSnow).toBeDefined()
    expect(shader.uniforms.shelterPath).toBeDefined()
  })
})

describe('a storm through a tunnel', () => {
  test('the road is dry under the roof once the tyres have shed their water, and wet again outside', () => {
    const storm = new World(rain)
    const car = new CarPhysics(storm)
    car.reset(site.start - 120)
    const cruise: Input = { ...rest, throttle: 0.35 }
    const seen: { s: number; here: number; grip: number; wake: number; hiss: number }[] = []
    let covered = 0
    for (let step = 0; step < 60 * 90 && car.s < site.end + 80; step++) {
      car.update(1 / 60, car.speed > 16 ? rest : cruise, rain)
      covered = car.shelter >= 1 ? covered + 1 / 60 : 0
      const wheel = car.suspension.wheels[2]
      if (covered > filmLayout.drip + 0.1 || car.s < site.start - 20 || car.s > site.end + 40)
        seen.push({
          s: car.s,
          here: storm.film.here,
          grip: storm.film.gripFactor(rain.weather),
          wake:
            wakeStrength(
              car.speed,
              storm.film.here,
              wheel?.onRoad ?? true,
              wheel?.puddle ?? 0,
              true,
            ) *
            (1 - (wheel?.shelter ?? 0)),
          hiss: wetLevel(storm.film.here, 0, rain.weather),
        })
    }
    const inside = seen.filter((spot) => spot.s > site.start && spot.s < site.end)
    const outside = seen.filter((spot) => spot.s < site.start || spot.s > site.end)
    expect(inside.length).toBeGreaterThan(60)
    expect(outside.length).toBeGreaterThan(60)
    expect(storm.film.wetness).toBe(1)
    for (const spot of inside) {
      expect(spot.here).toBe(0)
      expect(spot.grip).toBe(1)
      expect(spot.wake).toBe(0)
      expect(spot.hiss).toBe(0)
    }
    expect(outside.every((spot) => spot.here === 1 && spot.hiss > 0)).toBe(true)
    expect(outside.some((spot) => spot.wake > 0)).toBe(true)
  })
})

describe('on the hill above the bore', () => {
  function crossing(target: number) {
    const road = world.road(middle)
    const start = roadPoint(road, middle, 24)
    const car = new CarPhysics(world)
    car.reset(middle)
    car.x = start.x
    car.s = start.s
    car.y = world.surface(start.x, start.s, road.y + 40).height
    car.yaw = road.yaw + Math.PI / 2
    car.suspension.reset(car)
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 3600)
    const view = new DrivingCamera(camera)
    const seen = { sunk: 0, camera: 0, shelter: 0, side: 24 }
    for (let step = 0; step < 60 * 40 && seen.side > -24; step++) {
      const slow = car.speed < target
      car.update(1 / 60, { ...rest, throttle: slow ? 0.6 : 0, brake: slow ? 0 : 0.2 }, rain)
      view.update(car, world, 'chase', 1 / 60)
      const place = roadCoordinates(world, car.x, car.s)
      seen.side = place.distance
      seen.sunk = Math.max(seen.sunk, world.height(car.x, car.s) - car.y)
      seen.shelter = Math.max(seen.shelter, step > 5 ? car.shelter : 0)
      seen.camera = Math.max(
        seen.camera,
        Math.hypot(
          camera.position.x - car.x,
          camera.position.y - car.y,
          -camera.position.z - car.s,
        ),
      )
    }
    return seen
  }

  test.each([3, 9])(
    'a car crossing at %i m/s stays on the ground, in the weather and in view',
    (speed) => {
      const seen = crossing(speed)
      expect(seen.side).toBeLessThan(-20)
      expect(seen.sunk).toBeLessThan(1)
      expect(seen.shelter).toBe(0)
      expect(seen.camera).toBeLessThan(14)
    },
  )

  test('the road below keeps its own surface', () => {
    const road = world.road(middle)
    expect(world.surface(road.x, middle, road.y + 1).onRoad).toBe(true)
    expect(world.surface(road.x, middle).onRoad).toBe(true)
    const top = world.surface(road.x, middle, road.y + 30)
    expect(top.onRoad).toBe(false)
    expect(top.height).toBeGreaterThan(road.y + crossingLayout.tunnel.crown)
  })
})
