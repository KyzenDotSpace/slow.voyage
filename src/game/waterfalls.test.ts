import { expect, test } from 'bun:test'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { roadCoordinates } from './road'
import {
  fallTime,
  plungeCentre,
  poolReach,
  stretchWaterfalls,
  waterfallClearing,
  waterfallGeometry,
  waterfallLayout,
  waterfallLook,
  waterfallMaterial,
} from './waterfalls'
import { defaults, shoreHeight, World } from './world'

test.each(landscapeIds)(
  '%s waterfalls stand clear of the road and above the water',
  (landscape) => {
    const world = new World({ ...defaults, landscape })
    const falls = stretchWaterfalls(world, 0)
    expect(falls.length).toBeLessThanOrEqual(landscapeProfiles[landscape].falls)
    for (const fall of falls) {
      expect(fall.height).toBeGreaterThanOrEqual(waterfallLayout.lowest)
      expect(fall.height).toBeLessThanOrEqual(
        fall.cliff ? waterfallLayout.sheerTallest : waterfallLayout.tallest,
      )
      expect(Math.hypot(fall.facing.x, fall.facing.s)).toBeCloseTo(1, 6)
      expect(fall.foot.y).toBeGreaterThan(shoreHeight)
      for (const point of [fall.foot, ...fall.path])
        expect(Math.abs(roadCoordinates(world, point.x, point.s).distance)).toBeGreaterThan(
          world.roadway.halfWidth + 8,
        )
      for (let index = 1; index < fall.path.length; index++)
        expect(fall.path[index]?.y ?? 0).toBeLessThanOrEqual((fall.path[index - 1]?.y ?? 0) + 0.05)
    }
  },
)

test('mountain and jungle roads pass several waterfalls and the desert has none', () => {
  expect(
    stretchWaterfalls(new World({ ...defaults, landscape: 'alpine' }), 0).length,
  ).toBeGreaterThan(2)
  expect(
    stretchWaterfalls(new World({ ...defaults, landscape: 'jungle' }), 0).length,
  ).toBeGreaterThan(2)
  expect(stretchWaterfalls(new World({ ...defaults, landscape: 'desert' }), 0)).toEqual([])
})

test('a landscape with sheer rock pours every waterfall over a cliff and others keep hillside falls', () => {
  const fjord = new World({ ...defaults, landscape: 'fjord' })
  const sheer = [0, 1, 2, 3, 4, 5].flatMap((stretch) => stretchWaterfalls(fjord, stretch))
  expect(sheer.length).toBeGreaterThan(3)
  for (const fall of sheer) expect(fall.cliff).toBe(true)
  const hillside = (['alpine', 'jungle', 'highlands'] as const).flatMap((landscape) =>
    [0, 1, 2, 3].flatMap((stretch) =>
      stretchWaterfalls(new World({ ...defaults, landscape }), stretch),
    ),
  )
  expect(hillside.some((fall) => !fall.cliff)).toBe(true)
})

test('waterfalls face the road and keep a clearing in front', () => {
  const world = new World({ ...defaults, landscape: 'jungle' })
  for (const fall of stretchWaterfalls(world, 0)) {
    const here = Math.abs(roadCoordinates(world, fall.foot.x, fall.foot.s).distance)
    const ahead = Math.abs(
      roadCoordinates(world, fall.foot.x + fall.facing.x * 10, fall.foot.s + fall.facing.s * 10)
        .distance,
    )
    expect(ahead).toBeLessThan(here)
    expect(
      waterfallClearing([fall], fall.foot.x + fall.facing.x * 12, fall.foot.s + fall.facing.s * 12),
    ).toBe(true)
    expect(waterfallClearing([fall], fall.foot.x + 300, fall.foot.s)).toBe(false)
  }
})

test('a rock cutting at the road edge stays unless it stands in front of the fall itself', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  for (const fall of stretchWaterfalls(world, 0)) {
    const at = (ahead: number) => ({
      x: fall.foot.x + fall.facing.x * ahead,
      s: fall.foot.s + fall.facing.s * ahead,
    })
    const close = at(waterfallLayout.cuttingView - 10)
    const far = at(waterfallLayout.cuttingView + 10)
    expect(waterfallClearing([fall], close.x, close.s, waterfallLayout.cuttingView)).toBe(true)
    expect(waterfallClearing([fall], far.x, far.s, waterfallLayout.cuttingView)).toBe(false)
    expect(waterfallClearing([fall], far.x, far.s)).toBe(true)
  }
})

test('each stretch of road has its own waterfalls and none sit too close together', () => {
  const world = new World({ ...defaults, landscape: 'alpine' })
  const falls = [0, 1, 2, 3].flatMap((stretch) => stretchWaterfalls(world, stretch))
  expect(new Set(falls.map((fall) => fall.id)).size).toBe(falls.length)
  const along = falls.map((fall) => fall.s).sort((a, b) => a - b)
  for (let index = 1; index < along.length; index++)
    expect((along[index] ?? 0) - (along[index - 1] ?? 0)).toBeGreaterThanOrEqual(
      waterfallLayout.apart,
    )
  const first = stretchWaterfalls(world, 0).map((fall) => fall.foot.x)
  expect(stretchWaterfalls(world, 1).map((fall) => fall.foot.x)).not.toEqual(first)
})

test('a fall down a sheer face pours over the rock itself', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  const sheer = [0, 1]
    .flatMap((stretch) => stretchWaterfalls(world, stretch))
    .filter((fall) => fall.cliff)
  expect(sheer.length).toBeGreaterThan(0)
  for (const fall of sheer) {
    const position = waterfallGeometry(world, fall, 0).getAttribute('position')
    for (let vertex = 0; vertex < 45; vertex++) {
      const x = position.getX(vertex)
      const y = position.getY(vertex)
      const s = -position.getZ(vertex)
      const behind = waterfallLayout.standoff + 2
      expect(world.height(x, s)).toBeLessThan(y + 0.3)
      expect(world.height(x - fall.facing.x * behind, s - fall.facing.s * behind)).toBeGreaterThan(
        y - 4,
      )
    }
  }
})

test('a fall down a sheer face starts at its lip, fed by a stream from above, into a pool', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  const sheer = [0, 1, 2, 3, 4, 5]
    .flatMap((stretch) => stretchWaterfalls(world, stretch))
    .filter((fall) => fall.cliff)
  expect(sheer.some((fall) => fall.height > 18)).toBe(true)
  for (const fall of sheer) {
    const { foot, facing } = fall
    const beyond = waterfallLayout.bench
    const above = (back: number) =>
      world.height(foot.x - facing.x * back, foot.s - facing.s * back) - foot.y
    expect(above(fall.lip)).toBeCloseTo(fall.height, 6)
    if (fall.height < waterfallLayout.sheerTallest)
      expect(above(fall.lip + beyond) - fall.height).toBeLessThan(beyond * waterfallLayout.sheer)
    const geometry = waterfallGeometry(world, fall, 0)
    const position = geometry.getAttribute('position')
    const flow = geometry.getAttribute('fallFlow')
    const top = position.getY(2)
    expect(top).toBeCloseTo(foot.y + fall.height, 4)
    expect(flow.getY(2)).toBe(1)
    const lipX = foot.x - facing.x * fall.lip
    const lipS = foot.s - facing.s * fall.lip
    const fed = Array.from({ length: position.count }, (_, index) => index).filter(
      (index) =>
        flow.getZ(index) === 0 &&
        flow.getX(index) < 1 &&
        Math.hypot(position.getX(index) - lipX, -position.getZ(index) - lipS) < fall.width &&
        position.getY(index) > top - 1,
    )
    expect(fed.length).toBeGreaterThan(0)
    const pool = Array.from({ length: position.count }, (_, index) => index).filter(
      (index) => flow.getZ(index) === 2,
    )
    for (const index of pool) {
      expect(flow.getX(index)).toBe(1)
      expect(position.getY(index)).toBeGreaterThanOrEqual(waterfallLayout.lift - 1e-6)
    }
  }
  for (const fall of stretchWaterfalls(new World({ ...defaults, landscape: 'alpine' }), 0))
    expect(fall.cliff).toBe(false)
})

test('a fall down a sheer face runs off from its pool across the ground below', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  const sheer = [0, 1]
    .flatMap((stretch) => stretchWaterfalls(world, stretch))
    .filter((fall) => fall.cliff)
  expect(sheer.some((fall) => fall.path.length * waterfallLayout.step >= 20)).toBe(true)
  for (const fall of sheer) {
    const first = fall.path[0]
    if (!first) continue
    const centre = plungeCentre(fall, poolReach(fall, true), true)
    expect(Math.hypot(first.x - centre.x, first.s - centre.s)).toBeLessThan(1e-6)
    expect(fall.path.length * waterfallLayout.step).toBeLessThanOrEqual(
      waterfallLayout.runoff + waterfallLayout.step * 2,
    )
    const geometry = waterfallGeometry(world, fall, 0)
    const flow = geometry.getAttribute('fallFlow')
    const normal = geometry.getAttribute('normal')
    for (let index = 0; index < flow.count; index++)
      if (flow.getZ(index) === 2) expect(normal.getY(index)).toBe(1)
      else if (flow.getZ(index) === 1) expect(flow.getX(index)).toBe(1)
  }
})

test('a fall over sheer rock knows which way its cliff faces so it can lie in the cliff shade, and fills a wider pool', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  const sheer = [0, 1].flatMap((stretch) => stretchWaterfalls(world, stretch))
  expect(sheer.length).toBeGreaterThan(0)
  for (const fall of sheer) {
    const geometry = waterfallGeometry(world, fall, 0)
    const flow = geometry.getAttribute('fallFlow')
    const facing = geometry.getAttribute('fallFacing')
    const position = geometry.getAttribute('position')
    const centre = plungeCentre(fall, poolReach(fall, true), true)
    let rim = 0
    for (let index = 0; index < flow.count; index++) {
      const stream = flow.getZ(index) === 0 && flow.getX(index) < 1.2
      expect(facing.getX(index)).toBeCloseTo(stream ? 0 : fall.facing.x, 6)
      expect(facing.getY(index)).toBeCloseTo(stream ? 0 : fall.facing.s, 6)
      if (flow.getZ(index) === 2)
        rim = Math.max(
          rim,
          Math.hypot(position.getX(index) - centre.x, -position.getZ(index) - centre.s),
        )
    }
    expect(rim).toBeGreaterThan(fall.width * waterfallLayout.poolReach)
    expect(rim).toBeLessThanOrEqual(fall.width * waterfallLayout.sheerPool * 1.16)
  }
  for (const landscape of ['alpine', 'jungle'] as const) {
    const other = new World({ ...defaults, landscape })
    for (const fall of stretchWaterfalls(other, 0)) {
      const facing = waterfallGeometry(other, fall, 0).getAttribute('fallFacing')
      for (let index = 0; index < facing.count; index++) {
        expect(facing.getX(index)).toBe(0)
        expect(facing.getY(index)).toBe(0)
      }
    }
  }
})

const poured = (landscape: 'alpine' | 'jungle' | 'fjord', cliff: boolean) => {
  const world = new World({ ...defaults, landscape })
  const fall = [0, 1, 2, 3]
    .flatMap((stretch) => stretchWaterfalls(world, stretch))
    .find((candidate) => candidate.cliff === cliff)
  if (!fall) throw new Error(`no fall in ${landscape}`)
  const geometry = waterfallGeometry(world, fall, 0)
  const at = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const flow = geometry.getAttribute('fallFlow')
  const points = Array.from({ length: at.count }, (_, index) => {
    const x = at.getX(index)
    const s = -at.getZ(index)
    return {
      y: at.getY(index),
      ahead: (x - fall.foot.x) * fall.facing.x + (s - fall.foot.s) * fall.facing.s,
      aside: -(x - fall.foot.x) * fall.facing.s + (s - fall.foot.s) * fall.facing.x,
      u: uv.getX(index),
      v: uv.getY(index),
      kind: flow.getZ(index),
    }
  })
  return {
    world,
    geometry,
    fall,
    falling: points.filter((point) => point.kind < 0.5 && point.u >= waterfallLook.sheet),
    mist: points.filter((point) => point.kind === 1),
  }
}

test('falling water gathers speed all the way down', () => {
  expect(fallTime(0)).toBe(0)
  expect(fallTime(-3)).toBe(0)
  const times = [5, 10, 15, 20].map(fallTime)
  const steps = times.map((time, index) => time - (times[index - 1] ?? 0))
  for (let index = 1; index < steps.length; index++)
    expect(steps[index] ?? 0).toBeLessThan((steps[index - 1] ?? 0) * 0.9)
  const { gravity, push } = waterfallLook
  const time = fallTime(20)
  expect(push * time + (gravity * time * time) / 2).toBeCloseTo(20, 6)
})

test.each([
  ['alpine', false],
  ['jungle', false],
  ['fjord', true],
] as const)(
  '%s falls carry the metres fallen and stay apart from the stream',
  (landscape, cliff) => {
    const { fall, falling } = poured(landscape, cliff)
    expect(falling.length).toBeGreaterThan(50)
    for (const point of falling) {
      const layer = point.u >= waterfallLook.sheet * 2 ? 1 : 0
      const across = point.u - waterfallLook.sheet * (layer + 1)
      expect(across).toBeGreaterThanOrEqual(-0.001)
      expect(across).toBeLessThanOrEqual(1.001)
      expect(point.kind / waterfallLook.share).toBeCloseTo(point.v / fall.height, 4)
    }
    expect(Math.max(...falling.map((point) => point.v))).toBeCloseTo(fall.height, 3)
  },
)

test('a hillside fall leaves from behind its lip and swings clear before it lands', () => {
  for (const landscape of ['alpine', 'jungle'] as const) {
    const { fall, falling } = poured(landscape, false)
    const top = falling.filter((point) => point.v === 0)
    const bottom = falling.filter((point) => point.v > fall.height - 0.001)
    expect(Math.max(...top.map((point) => point.y))).toBeLessThan(fall.foot.y + fall.height)
    expect(Math.min(...top.map((point) => point.ahead))).toBeLessThan(0)
    expect(Math.min(...bottom.map((point) => point.ahead))).toBeGreaterThan(1.5)
    const wide = (points: typeof top) =>
      Math.max(...points.map((point) => point.aside)) -
      Math.min(...points.map((point) => point.aside))
    expect(wide(bottom)).toBeGreaterThan(wide(top) * 1.3)
  }
})

test('spray hangs across the foot of a fall, facing the way the water faces', () => {
  for (const [landscape, cliff] of [
    ['alpine', false],
    ['fjord', true],
  ] as const) {
    const { fall, mist } = poured(landscape, cliff)
    const curtain = mist.filter((point) => point.u >= waterfallLook.sheet)
    const { columns, rows } = waterfallLook.mist
    expect(curtain).toHaveLength((columns + 1) * (rows + 1))
    expect(mist).toHaveLength(curtain.length * 4)
    const { near, ahead } = waterfallLook.spray
    for (const point of curtain) expect(point.ahead).toBeCloseTo(cliff ? near : ahead, 2)
    const wide = Math.max(...curtain.map((point) => Math.abs(point.aside))) * 2
    expect(wide).toBeCloseTo(fall.width * waterfallLook.spray.wide, 1)
    expect(Math.max(...curtain.map((point) => point.y)) - fall.foot.y).toBeLessThan(
      fall.height * 0.7,
    )
  }
})

test('mist thins out to nothing at its edges and where it meets rock or ground', () => {
  for (const [landscape, cliff] of [
    ['alpine', false],
    ['jungle', false],
    ['fjord', true],
  ] as const) {
    const { world, geometry } = poured(landscape, cliff)
    const position = geometry.getAttribute('position')
    const flow = geometry.getAttribute('fallFlow')
    const uv = geometry.getAttribute('uv')
    const seen: number[] = []
    for (let index = 0; index < position.count; index++) {
      if (flow.getZ(index) !== 1) continue
      const u = uv.getX(index) % waterfallLook.sheet
      const body = flow.getY(index)
      const ground = world.height(position.getX(index), -position.getZ(index))
      const edge = u < 0.001 || u > 0.999 || uv.getY(index) > 0.999
      if (edge || position.getY(index) <= ground) expect(body).toBeCloseTo(0, 5)
      seen.push(body)
    }
    expect(Math.max(...seen)).toBeGreaterThan(0.8)
  }
  const { near, facing } = waterfallLook.mist
  expect(near[0]).toBeGreaterThan(0)
  expect(facing[0]).toBeGreaterThan(0.2)
})

test('the mist shader fades sheets seen from the side or right in front of the eye', () => {
  const shader = {
    vertexShader: '#include <begin_vertex>',
    fragmentShader: '#include <color_fragment>',
    uniforms: {},
  }
  const spare = { value: 0 }
  Reflect.apply(waterfallMaterial(spare, spare, spare).onBeforeCompile, null, [shader, null])
  expect(shader.fragmentShader).toContain('float mistAway = length(vViewPosition);')
  expect(shader.fragmentShader).toContain('smoothstep(3.0, 14.0, mistAway)')
  expect(shader.fragmentShader).toContain('plume * across * fallShape.y')
})
