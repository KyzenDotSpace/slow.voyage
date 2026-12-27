import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { roadsideClutter } from './fences'
import { landscapeIds } from './landscapes'
import { roadCoordinates } from './road'
import {
  fieldDiscs,
  fieldPost,
  openLimit,
  type RoadSign,
  roadSigns,
  type SignShape,
  signBack,
  signBoards,
  signFaces,
  signLayout,
  signLean,
  signPlates,
  signWear,
} from './road-signs'
import { delineatorLook, roadCurvature } from './roadside'
import { defaults, type Settings, World } from './world'

function along(settings: Partial<Settings>, to = 12000) {
  const world = new World({ ...defaults, ...settings })
  const signs = []
  for (let start = 0; start < to; start += 120) signs.push(...roadSigns(world, start, 120))
  return { world, signs }
}

test.each(landscapeIds)('%s warns of bends about once a kilometre', (landscape) => {
  const { signs } = along({ landscape })
  expect(signs.length).toBeGreaterThan(8)
  expect(signs.length).toBeLessThan(40)
  for (const sign of signs) {
    for (const face of sign.faces) expect(signFaces).toContain(face)
    expect(sign.faces[0]?.startsWith('limit')).toBe(false)
    if (sign.plate !== null)
      expect(signPlates.km.map(([, label]) => label) as string[]).toContain(sign.plate)
  }
})

test.each(['km', 'mi'] as const)('limits and plates read in %s', (units) => {
  const { signs } = along({ landscape: 'alpine', units }, 30000)
  const limits = new Set(signLayout.limits[units].map((value) => `limit${value}`))
  const labels = new Set<string>(signPlates[units].map(([, label]) => label))
  const seen = { limits: 0, plates: 0 }
  for (const sign of signs) {
    for (const face of sign.faces.filter((face) => face.startsWith('limit'))) {
      expect(limits.has(face)).toBe(true)
      seen.limits++
    }
    if (sign.plate === null) continue
    expect(labels.has(sign.plate)).toBe(true)
    seen.plates++
  }
  expect(seen.limits).toBeGreaterThan(0)
  expect(seen.plates).toBeGreaterThan(0)
  expect(openLimit(units)).toBe(`limit${signLayout.open[units]}`)
})

test('every round sign carries a real speed in each unit', () => {
  for (const face of signFaces.filter((face) => face.startsWith('limit')))
    expect(face).toMatch(/^limit[1-9]0$|^limit[1-9]5$/)
  for (const units of ['km', 'mi'] as const) {
    for (const value of [...signLayout.limits[units], signLayout.open[units]])
      expect(signFaces as readonly string[]).toContain(`limit${value}`)
  }
})

test('plates count up and a mile plate reads in yards or miles', () => {
  for (const units of ['km', 'mi'] as const) {
    const lengths = signPlates[units].map(([length]) => length)
    expect([...lengths].sort((a, b) => a - b)).toEqual(lengths)
  }
  for (const [length, label] of signPlates.mi) {
    const yards = /^(\d+) yds$/.exec(label)
    if (yards) expect(Math.abs(Number(yards[1]) * 0.9144 - length)).toBeLessThan(1)
    else expect(label).toMatch(/^(½|¾|\d+½?) miles?$/)
  }
})

test('roadside limit signs get a disc for each spot in either unit', () => {
  const world = new World({ ...defaults, landscape: 'highlands' })
  let total = 0
  for (let start = 0; start < 20000; start += 600) {
    const clutter = roadsideClutter(world, start, 600)
    for (const units of ['km', 'mi'] as const) {
      const discs = fieldDiscs(clutter.limits, start, units)
      expect(discs.faces.length).toBe(clutter.limits.length)
      expect(discs.backs.length).toBe(clutter.limits.length)
    }
    total += clutter.limits.length
  }
  expect(total).toBeGreaterThan(0)
})

test('each sign stands off the carriageway on the side its traffic keeps to, ahead of a bend', () => {
  for (const rightHandDrive of [false, true]) {
    const { world, signs } = along({ landscape: 'alpine', rightHandDrive })
    for (const sign of signs) {
      const { distance, road } = roadCoordinates(world, sign.x, sign.s)
      expect(Math.abs(distance)).toBeGreaterThan(world.roadway.halfWidth + 0.8)
      const direction = Math.abs(sign.yaw - road.yaw) < 1 ? 1 : -1
      expect(Math.sign(distance)).toBe(direction * (rightHandDrive ? -1 : 1))
      let bent = false
      for (let ahead = 0; ahead <= signLayout.lead + 30; ahead += 6)
        if (Math.abs(roadCurvature(world, sign.s + direction * ahead)) > signLayout.bend)
          bent = true
      expect(bent).toBe(true)
    }
  }
})

test('signs are the same however the road is cut into tiles', () => {
  const world = new World({ ...defaults, landscape: 'forest' })
  const fine = []
  for (let start = 0; start < 6000; start += 120) fine.push(...roadSigns(world, start, 120))
  const coarse = []
  for (let start = 0; start < 6000; start += 600) coarse.push(...roadSigns(world, start, 600))
  const key = (sign: { s: number; yaw: number }) => `${sign.s.toFixed(3)}:${sign.yaw.toFixed(3)}`
  expect(new Set(fine.map(key))).toEqual(new Set(coarse.map(key)))
  expect(fine.length).toBe(coarse.length)
})

function local(geometry: THREE.BufferGeometry, sign: RoadSign, start: number) {
  const position = geometry.getAttribute('position')
  const box = new THREE.Box3()
  const point = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)
  for (let index = 0; index < position.count; index++)
    box.expandByPoint(
      point
        .fromBufferAttribute(position, index)
        .sub(new THREE.Vector3(sign.x, sign.ground, start - sign.s))
        .applyAxisAngle(up, -sign.yaw),
    )
  return box
}

const allowed: Record<SignShape, (down: number) => number> = {
  triangle: (down) => ((down - 0.07) / 0.81) * 0.9,
  disc: (down) => 2 * Math.sqrt(0.47 ** 2 - (down - 0.5) ** 2),
  plate: () => 0.96,
}

test('from behind, a sign shows its post with a clamp on every rail', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  const half = signLayout.post / 2
  let seen = 0
  for (let start = 0; start < 6000; start += 120) {
    const [sign, ...others] = roadSigns(world, start, 120)
    if (!sign || others.length) continue
    seen++
    const { faces, backs, braces } = signBoards(world, start, 120)
    expect(backs.length).toBe(faces.length)
    const rails = sign.faces.length * 2 + (sign.plate === null ? 0 : 1)
    expect(braces.length).toBe(rails * 2)
    const behind = backs.map((back) => local(back, sign, start).max.z)
    for (const [index, face] of faces.entries()) {
      const back = behind[index] ?? Number.NaN
      expect(back).toBeLessThan(local(face, sign, start).min.z)
      expect(back).toBeGreaterThan(half)
    }
    for (let index = 0; index < braces.length; index += 2) {
      const [rail, clamp] = braces.slice(index, index + 2).map((part) => local(part, sign, start))
      if (!rail || !clamp) throw new Error('a rail has no clamp')
      expect(rail.max.x - rail.min.x).toBeGreaterThan(signLayout.post * 2)
      expect(rail.min.z).toBeLessThan(half)
      expect(clamp.min.z).toBeLessThan(-half)
      expect(clamp.max.x).toBeGreaterThan(half)
    }
  }
  expect(seen).toBeGreaterThan(0)
})

test('rails stay inside the shape of the sign and the bare metal is brighter than its fittings', () => {
  for (const [shape, braces] of Object.entries(signBack.braces) as [
    SignShape,
    (typeof signBack.braces)[SignShape],
  ][])
    for (const { down, share } of braces)
      for (const edge of [down - 0.04, down + 0.04])
        expect(share).toBeLessThan(allowed[shape](edge))
  const bare = new THREE.Color(signBack.color)
  for (const channel of [bare.r, bare.g, bare.b]) {
    expect(channel).toBeGreaterThan(Math.max(...delineatorLook.steel))
    expect(channel).toBeGreaterThan(Math.max(...signBack.tone) * 1.5)
  }
})

test('a field sign carries its rails and clamps on its own post', () => {
  const spot = { x: 3, s: 40, y: 2, yaw: 0, lean: 0, old: false }
  const { backs, braces } = fieldDiscs([spot], 0, 'km')
  expect(backs.length).toBe(1)
  expect(braces.length).toBe(signBack.braces.disc.length * 2)
  const box = new THREE.Box3()
  for (const part of braces) {
    part.computeBoundingBox()
    if (part.boundingBox) box.union(part.boundingBox)
  }
  expect(box.max.z + spot.s).toBeCloseTo(0, 5)
  expect(box.min.z + spot.s).toBeLessThan(fieldPost.middle - fieldPost.size / 2)
})

test('signs lean a touch, darken towards the foot and stand in the ground', () => {
  const world = new World({ ...defaults, landscape: 'fjord' })
  const leans = new Set<string>()
  for (let start = 0; start < 9000; start += 120) {
    const [sign, ...others] = roadSigns(world, start, 120)
    if (!sign || others.length) continue
    const lean = signLean(sign)
    expect(Math.abs(lean)).toBeLessThanOrEqual(signWear.lean)
    leans.add(lean.toFixed(5))
    const { faces, posts } = signBoards(world, start, 120)
    for (const face of faces) {
      const position = face.getAttribute('position')
      const color = face.getAttribute('color')
      const order = Array.from({ length: position.count }, (_, index) => index).sort(
        (a, b) => position.getY(a) - position.getY(b),
      )
      expect(color.getX(order[0] ?? 0)).toBeLessThanOrEqual(color.getX(order.at(-1) ?? 0))
      expect(color.getX(order[0] ?? 0)).toBeGreaterThan(0.6)
    }
    const [post] = posts
    if (!post) throw new Error('A sign has no post')
    expect(local(post, sign, start).min.y).toBeLessThan(-0.3)
  }
  expect(leans.size).toBeGreaterThan(2)
})
