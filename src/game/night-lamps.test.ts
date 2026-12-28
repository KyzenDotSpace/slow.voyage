import { afterEach, describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { atmosphereProfile } from './atmosphere'
import { nightfall } from './gauges'
import type { LampKind } from './lamp-glow'
import {
  type BeamCookies,
  beamHaze,
  beamVeil,
  duskShare,
  handOver,
  hazeLook,
  headBeam,
  headlightCookiePixels,
  headlightCookies,
  highBeam,
  Lamps,
  lampTint,
  lowBeam,
  nightBuild,
  nightCookiePixels,
  nightHandover,
  nightHigh,
  nightLow,
  nightMain,
  nightPattern,
  nightTail,
  veilKept,
} from './lamps'
import type { VehicleModel } from './model'
import { SignalLamps } from './signal-lamps'

const { height } = headBeam

function lit(
  beam: typeof nightLow,
  ahead: number,
  aside = 0,
  up = -height,
  { decay, norm }: { decay: number; norm: number } = nightPattern,
) {
  const reach = Math.hypot(ahead, aside, up)
  return beam(Math.atan(aside / ahead), Math.atan(up / ahead), 1) / (norm * reach ** decay)
}

const mainLight = (across: number, upward: number, kerb: 1 | -1) =>
  nightHigh(across, upward, kerb)[0]

const main = (ahead: number, aside = 0, up = -height) => lit(mainLight, ahead, aside, up, nightMain)

const byDay = (ahead: number, aside: number, up: number) =>
  lit(lowBeam, ahead, aside, up, { decay: headBeam.decay, norm: 1 })

const hot = Math.max(...Array.from({ length: 60 }, (_, index) => lit(nightLow, index + 3)))

describe('the beam pattern after dark', () => {
  test('has one hot spot ahead and falls away with no hard end', () => {
    const levels = Array.from({ length: 90 }, (_, index) => lit(nightLow, index + 3))
    const top = levels.indexOf(hot)
    expect(top + 3).toBeGreaterThanOrEqual(18)
    expect(top + 3).toBeLessThanOrEqual(32)
    for (let index = 1; index < levels.length; index++) {
      const [before = 0, after = 0] = [levels[index - 1], levels[index]]
      if (index <= top) expect(after).toBeGreaterThanOrEqual(before)
      else expect(after).toBeLessThanOrEqual(before)
      expect(Math.abs(after - before)).toBeLessThan(hot * 0.07)
    }
    expect(lit(nightLow, 50)).toBeGreaterThan(hot * 0.15)
    expect(lit(nightLow, 90)).toBeLessThan(hot * 0.08)
  })

  test('shows two beams close to the car that merge further out', () => {
    const across = (ahead: number, aside: number) =>
      lit(nightLow, ahead, aside - 0.65) + lit(nightLow, ahead, aside + 0.65)
    expect(across(4, 0.65)).toBeGreaterThan(across(4, 0) * 1.1)
    expect(across(24, 0)).toBeGreaterThan(across(24, 0.65))
  })

  test('keeps a cutoff line that is brightest just below it', () => {
    const wall = (up: number) => nightLow(0, up, 1)
    const levels = Array.from({ length: 200 }, (_, index) => ({
      up: index * -0.001,
      level: wall(index * -0.001),
    }))
    const best = levels.reduce((most, next) => (next.level > most.level ? next : most))
    expect(best.up).toBeLessThan(headBeam.cutoff)
    expect(best.up).toBeGreaterThan(headBeam.cutoff - 0.025)
    expect(wall(headBeam.cutoff + 0.02)).toBeLessThan(best.level * 0.2)
    expect(nightLow(0.06, headBeam.cutoff + 0.004, 1)).toBeGreaterThan(
      nightLow(-0.06, headBeam.cutoff + 0.004, 1),
    )
  })

  test('spares rock and rail beside the car but still finds trunks further off', () => {
    for (const [ahead, aside, up, most] of [
      [3, 3, -0.1, 0.4],
      [5, 4, -0.15, 0.4],
      [5, 4, 0.5, 0.65],
      [8, 5, -0.2, 0.55],
    ] as const)
      expect(lit(nightLow, ahead, aside, up)).toBeLessThan(byDay(ahead, aside, up) * most)
    expect(lit(nightLow, 25, 6, 0.6)).toBeGreaterThan(byDay(25, 6, 0.6))
    expect(lit(nightLow, 25, 6, 0.6)).toBeLessThan(hot * 0.1)
  })

  test('main beam throws far down the road and leaves the ground close to the car alone', () => {
    for (const ahead of [150, 200, 250]) {
      expect(main(ahead)).toBeGreaterThan(hot * 0.5)
      expect(main(ahead)).toBeGreaterThan(lit(nightLow, ahead) * 20)
    }
    expect(main(80)).toBeGreaterThan(lit(nightLow, 80) * 4)
    for (const ahead of [4, 8, 12, 16, 20])
      for (const aside of [0, 3, 6])
        expect(main(ahead, aside)).toBeCloseTo(lit(nightLow, ahead, aside), 5)
    expect(main(150)).toBeGreaterThan(main(150, 12) * 1.3)
  })

  test('main beam lights trunks and undergrowth beside the road on both sides', () => {
    for (const ahead of [25, 40, 60])
      for (const aside of [5, 8, 12]) {
        expect(main(ahead, aside, 1)).toBeGreaterThan(hot * 0.2)
        expect(main(ahead, aside, 1)).toBeGreaterThan(lit(nightLow, ahead, aside, 1) * 4)
        expect(main(ahead, aside, 1)).toBeCloseTo(main(ahead, -aside, 1), 3)
      }
  })

  test('main beam fades with height and leaves the crowns dark', () => {
    for (const ahead of [25, 40, 60, 80])
      for (const aside of [-14, -8, 0, 8, 14]) {
        for (let up = 1; up < 20; up++)
          expect(main(ahead, aside, up + 1)).toBeLessThanOrEqual(main(ahead, aside, up))
        expect(main(ahead, aside, 9)).toBeLessThan(hot * 0.13)
        expect(main(ahead, aside, 9)).toBeLessThan(main(ahead, aside, 1) * 0.3)
      }
  })

  test('main beam fades into the depth of a forest', () => {
    for (const aside of [10, 14, 20])
      for (const up of [1, 2, 4]) {
        const bearing = [Math.atan(aside / 40), Math.atan(up / 40)] as const
        const along = (reach: number) => lit(() => mainLight(...bearing, 1), reach, 0, 0, nightMain)
        expect(along(120)).toBeLessThan(along(40) * 0.45)
        expect(along(200)).toBeLessThan(along(40) * 0.3)
      }
    for (const ahead of [60, 100, 150, 200]) expect(main(ahead, 20, 4)).toBeLessThan(hot * 0.3)
  })

  test('main beam adds warm light and keeps the dipped part of the pattern as it was', () => {
    const [red, green, blue] = nightHigh(0.1, 0.02, 1)
    expect(green).toBeLessThan(red)
    expect(blue).toBeLessThan(green)
    const [near, middle, last] = nightHigh(0.1, -0.1, 1)
    expect(middle).toBeCloseTo(near, 9)
    expect(last).toBeCloseTo(near, 9)
  })

  test('main beam does not burn things close to the car as the day pattern does', () => {
    const old = (ahead: number, aside: number, up: number) =>
      lit(highBeam, ahead, aside, up, { decay: headBeam.decay, norm: 1 })
    for (const aside of [-8, -4, 0, 4, 8])
      for (const up of [-0.4, 0, 1]) {
        for (let ahead = 6; ahead <= 18; ahead += 3)
          expect(main(ahead, aside, up)).toBeLessThan(
            Math.max(hot * 1.5, old(ahead, aside, up) * 0.5, lit(nightLow, ahead, aside, up) * 1.1),
          )
        for (let ahead = 24; ahead < 260; ahead += 6)
          expect(main(ahead, aside, up)).toBeLessThan(hot * (up === 0 ? 4 : 1.7))
      }
  })

  test('the road under main beam has no dark gap and no hard end', () => {
    for (let ahead = 20; ahead < 250; ahead++) {
      expect(main(ahead)).toBeGreaterThan(hot * 0.5)
      expect(Math.abs(main(ahead + 1) - main(ahead))).toBeLessThan(hot * 0.05)
    }
  })

  test('the night cookies hold these shapes to the last half float step', () => {
    const { width, height: rows } = headBeam.cookie
    const reach = Math.tan(headBeam.angle)
    const turned = (index: number, count: number) =>
      Math.atan((((index + 0.5) / count) * 2 - 1) * reach)
    for (const kerb of [1, -1] as const) {
      const { low, high } = nightCookiePixels(kerb)
      let apart = 0
      for (let row = 0; row < rows; row += 3)
        for (let column = 0; column < width; column += 5) {
          const index = (row * width + column) * 4
          for (const [pixels, beam] of [
            [low, nightLow],
            [high, nightHigh],
          ] as const) {
            const level = beam(turned(column, width), turned(row, rows), kerb)
            for (let channel = 0; channel < 3; channel++) {
              const wanted = typeof level === 'number' ? level : (level[channel] ?? 0)
              const half = THREE.DataUtils.toHalfFloat(wanted)
              apart = Math.max(apart, Math.abs((pixels[index + channel] as number) - half))
            }
          }
        }
      expect(apart).toBeLessThanOrEqual(1)
    }
  })
})

describe('switching the lamps to their night pattern', () => {
  afterEach(() => {
    nightfall.value = 0
  })

  const clock = performance.now
  let time = 0
  const drawn: THREE.Texture[] = []
  const renderer = {
    extensions: { has: () => false },
    initTexture: (texture: THREE.Texture) => drawn.push(texture),
  } as unknown as THREE.WebGLRenderer

  function car(heads = 2) {
    drawn.length = 0
    time = 0
    performance.now = () => time
    const group = new THREE.Group()
    const cookies = headlightCookies(1)
    const lights = [0, 1].map(() => new THREE.SpotLight('#fff3df', 4500, 90, 1, 0.1, 2))
    const [head, other] = lights as [THREE.SpotLight, THREE.SpotLight]
    const tail = new THREE.SpotLight('#ff2812', 1, 9, 1.15, 0.7, 2)
    const cabin = new THREE.SpotLight('#ffd9a8', 1, 3, 0.5, 1, 2)
    const lamps = new Lamps()
    group.add(head, other, tail, cabin, lamps.group)
    const frame = (dim: number, high = false) => {
      time += 1000 / 60
      nightfall.value = dim
      for (const [index, light] of lights.entries()) {
        light.map = high ? cookies.main : cookies.dipped
        light.intensity = index < heads ? 4500 : 0
        light.distance = 90
      }
      lamps.update(1, 1, 0, 0, 100, true, [0, 0])
      lamps.soften(renderer, null)
    }
    const beam = cookies.dipped.userData.beam.cookies as BeamCookies
    return { cookies, beam, head, other, tail, cabin, lamps, frame }
  }

  afterEach(() => {
    performance.now = clock
  })

  const settle = (frame: (dim: number, high?: boolean) => void, dim: number) => {
    for (let index = 0; index < 60; index++) frame(dim)
  }

  test('leaves everything but the tint alone by day and comes back from the night unchanged', () => {
    const { cookies, head, tail, cabin, frame } = car()
    const day = tail.color.clone()
    const glow = cabin.color.clone()
    for (const dim of [0, 1, 0]) settle(frame, dim)
    expect(head.map).toBe(cookies.dipped)
    expect([head.intensity, head.decay, head.distance, head.angle]).toEqual([4500, 2, 90, 1])
    expect(head.color.toArray()).toEqual([...lampTint.day])
    expect([tail.angle, tail.penumbra, tail.color.equals(day)]).toEqual([1.15, 0.7, true])
    expect(cabin.color.equals(glow)).toBe(true)
  })

  test('changes only uniforms and the picture in the same texture slot at night', () => {
    const { beam, head, other, tail, cabin, frame } = car()
    const lights = head.parent?.children.length
    const glow = cabin.color.clone()
    frame(1)
    frame(1)
    expect(head.parent?.children).toHaveLength(lights ?? 0)
    expect([head.map, other.map]).toEqual([beam.night.low, beam.night.low])
    expect(head.castShadow).toBe(false)
    expect(head.intensity).toBe(4500)
    expect(head.decay).toBe(nightPattern.decay)
    expect(head.color.r).toBeCloseTo(1 / nightPattern.norm, 6)
    expect(tail.angle).toBe(nightTail.angle)
    expect(tail.color.r).toBeCloseTo(nightTail.share, 6)
    expect(cabin.color.equals(glow)).toBe(true)
    frame(1, true)
    expect(head.map).toBe(beam.night.high)
    expect([head.decay, head.distance]).toEqual([nightMain.decay, nightMain.reach])
  })

  test('hands the light from one pattern to the other without a step', () => {
    for (const heads of [2, 1]) {
      const { beam, head, other, tail, frame } = car(heads)
      settle(frame, 0.05)
      expect(beam.night.ready).toBe(true)
      const night = (light: THREE.SpotLight) => light.map === beam.night.low
      const seen = () => ({
        day: (night(head) ? 0 : head.intensity) + (night(other) ? 0 : other.intensity),
        dark: (night(head) ? head.intensity : 0) + (night(other) ? other.intensity : 0),
        each: [head, other].map((light) => light.intensity),
        maps: [head.map, other.map],
        angle: tail.angle,
      })
      let before = seen()
      let most = 0
      let mixed = 0
      for (let step = 0; step < 60 * 40; step++) {
        frame(0.05 + 0.02 * Math.floor(step / 30))
        const after = seen()
        expect(after.day + after.dark).toBeCloseTo(4500 * heads, 6)
        most = Math.max(most, Math.abs(after.dark - before.dark) / (4500 * heads))
        expect(Math.abs(after.angle - before.angle)).toBeLessThan(0.004)
        for (const lamp of [0, 1])
          if (after.maps[lamp] !== before.maps[lamp])
            expect(Math.max(after.each[lamp] ?? 1, before.each[lamp] ?? 1)).toBeLessThan(
              4500 * 0.06,
            )
        if (after.day > 0 && after.dark > 0) mixed++
        before = after
      }
      expect(before.dark).toBe(4500 * heads)
      expect(most).toBeLessThan(0.02)
      expect(mixed).toBeGreaterThan(120)
    }
  })

  test('every steady time of day has one pattern in both lamps', () => {
    for (const daylight of ['day', 'dawn', 'sunset', 'dusk', 'night'] as const)
      for (const weather of ['clear', 'rain', 'fog'] as const) {
        const { dim } = atmosphereProfile({ daylight, weather, season: 'summer' })
        expect([0, 1]).toContain(duskShare(dim))
      }
    expect(handOver(0, 3, 5)).toEqual({ left: 3, right: 5, night: [false, false] })
    expect(handOver(1, 3, 5)).toEqual({ left: 3, right: 5, night: [true, true] })
    expect(nightHandover.from).toBeLessThan(nightHandover.to)
  })

  test('draws one pattern at load and the other in short slices when dusk is near', () => {
    const day = car()
    day.frame(0)
    expect([day.beam.day.ready, day.beam.night.ready]).toEqual([true, false])
    settle(day.frame, 0)
    expect(day.beam.night.ready).toBe(false)
    let slices = 0
    while (!day.beam.night.ready) {
      day.frame(0.05)
      slices++
    }
    expect(slices).toBe(Math.ceil(headBeam.cookie.height / nightBuild.rows))
    expect(drawn).toHaveLength(1)
    day.frame(0.05)
    expect(new Set(drawn)).toEqual(new Set([day.beam.night.low, day.beam.night.high]))
    const { low, high } = nightCookiePixels(1)
    expect(day.beam.night.low.image.data).toEqual(low)
    expect(day.beam.night.high.image.data).toEqual(high)
  })

  test('stops a slice as soon as its time is up', () => {
    const { beam } = car()
    performance.now = () => (time += nightBuild.budget / 3)
    let slices = 0
    while (!beam.night.build(nightBuild.budget)) slices++
    expect(slices).toBeGreaterThan(headBeam.cookie.height / nightBuild.check / 4)
  })

  test('a game that starts at night has its lamps lit from the first frame', () => {
    const { beam, head, other, frame } = car()
    frame(1)
    expect([beam.day.ready, beam.night.ready]).toEqual([false, true])
    expect([head.map, other.map]).toEqual([beam.night.low, beam.night.low])
    expect((head.map as THREE.DataTexture).version).toBeGreaterThan(0)
    settle(frame, 0.9)
    expect(beam.day.ready).toBe(true)
    const { dipped, main } = headlightCookiePixels(1)
    expect(beam.day.low.image.data).toEqual(dipped)
    expect(beam.day.high.image.data).toEqual(main)
  })

  test('lamps fitted again while loading are drawn before the first frame', () => {
    const { beam, cookies, head, lamps } = car()
    head.map = cookies.dipped
    nightfall.value = 1
    lamps.fit([[0.6, 0.7, -2]], [])
    expect(beam.night.ready).toBe(true)
  })

  test('old lamps burn warmer than new ones and the day tint is not green', () => {
    const { bulb, led, day } = lampTint
    expect(bulb[2]).toBeLessThan(led[2] * 0.75)
    expect(day[1] * 0.98).toBeLessThan(0.86)
    const kinds = (glows: VehicleModel['lampGlows']) => {
      const { head } = car()
      const group = head.parent as THREE.Group
      const model = { group, exterior: group, lampGlows: glows } as unknown as VehicleModel
      new SignalLamps().fit(model, 'disc')
      return head.userData.kind as LampKind
    }
    expect(kinds(undefined)).toBe('bulb')
    expect(kinds([])).toBe('led')
  })

  test('drops the night picture together with the day one', () => {
    const { dipped } = headlightCookies(1)
    let gone = false
    dipped.userData.beam.cookies.night.low.addEventListener('dispose', () => {
      gone = true
    })
    dipped.dispose()
    expect(gone).toBe(true)
  })
})

describe('the glow of the beams in the air', () => {
  const veil = new Function(
    `const smoothstep = (from, to, value) => {
      const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
      return amount * amount * (3 - 2 * amount)
    }
    ${beamVeil.replace(/float beamVeil\(([^)]*)\)/, 'function beamVeil(along, struck, kept)').replace('float close', 'const close')}
    return beamVeil`,
  )() as (along: number, struck: number, kept: number) => number

  test('stays off dark things close ahead and is whole further out', () => {
    expect(veil(1, 3, 0)).toBe(0)
    expect(veil(0.98, 6, 0)).toBeLessThan(0.1)
    expect(veil(1, hazeLook.veil.to, 0)).toBe(1)
    let last = 0
    for (let struck = 0; struck < 40; struck += 0.25) {
      const next = veil(1, struck, 0)
      expect(next).toBeGreaterThanOrEqual(last)
      expect(next - last).toBeLessThan(0.025)
      last = next
    }
  })

  test('is whole from the side and from the front, and mostly kept in thick fog', () => {
    for (const along of [0, -0.3, -1]) expect(veil(along, 2, 0)).toBe(1)
    expect(veilKept(beamHaze(0.0052, false, true))).toBe(0)
    expect(veilKept(beamHaze(0.009, false, true, 1))).toBeGreaterThan(0.5)
    expect(veil(1, 2, 0.6)).toBeCloseTo(0.6, 9)
  })
})
