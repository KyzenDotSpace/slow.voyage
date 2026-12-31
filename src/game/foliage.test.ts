import { expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  atlasTile,
  autumnLeaf,
  bareSnow,
  bareTreePhotos,
  boleHeight,
  boleLayout,
  boleNormalShader,
  boleRound,
  boleVertex,
  crownBase,
  crownClearance,
  crownClusters,
  crownEdge,
  crownForms,
  crownGrain,
  crownGrainChunk,
  crownGrainOctaves,
  crownLayers,
  crownLight,
  crownRag,
  crownRagChunk,
  crownShown,
  edgeOn,
  evergreenRelief,
  evergreenTile,
  groveCast,
  leafFill,
  leafFillChunk,
  leafGrade,
  leafShare,
  leafy,
  plantTint,
  recolour,
  snowDusted,
  stockTurn,
  treePhotos,
  treeShade,
  treeTint,
  treeVariety,
  turnedWarmth,
  woodFill,
  woodFillChunk,
} from './foliage'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { shaderProbe } from './shader-probe'

const light = (colour: readonly number[]) =>
  0.3 * (colour[0] ?? 0) + 0.59 * (colour[1] ?? 0) + 0.11 * (colour[2] ?? 0)

test('every tree tile has a photographed tree and the conifer keeps its own tile', () => {
  expect(treePhotos.length).toBe(6)
  expect(new Set(treePhotos).size).toBe(6)
  for (const url of treePhotos) expect(url).toMatch(/\.avif$/)
  expect(treePhotos[evergreenTile]).toContain('conifer')
})

test('only green foliage counts as leaf, never bark or shadowed wood', () => {
  expect(leafy(70, 110, 40)).toBe(true)
  expect(leafy(40, 60, 30)).toBe(true)
  expect(leafy(120, 100, 80)).toBe(false)
  expect(leafy(90, 85, 80)).toBe(false)
  expect(leafy(60, 70, 68)).toBe(false)
})

test('autumn turns leaves from yellow to rust at about the same brightness and leaves bark alone', () => {
  const bark = autumnLeaf(120, 100, 80, 0.5)
  expect(bark).toEqual([120, 100, 80])
  for (const mix of [0, 0.5, 1]) {
    const turned = autumnLeaf(70, 110, 40, mix)
    expect(turned[0]).toBeGreaterThan(turned[1])
    expect(turned[1]).toBeGreaterThan(turned[2])
    expect(light(turned) / light([70, 110, 40])).toBeGreaterThan(1)
    expect(light(turned) / light([70, 110, 40])).toBeLessThan(1.3)
  }
  const yellow = autumnLeaf(70, 110, 40, 0)
  const rust = autumnLeaf(70, 110, 40, 1)
  expect(rust[0] / rust[1]).toBeGreaterThan((yellow[0] / yellow[1]) * 1.5)
})

test('snow lightens needles in proportion to its cover and never darkens them', () => {
  expect(snowDusted(40, 70, 40, 0)).toEqual([40, 70, 40])
  const light = snowDusted(40, 70, 40, 0.3)
  const heavy = snowDusted(40, 70, 40, 1)
  for (const channel of [0, 1, 2]) {
    expect(light[channel] ?? 0).toBeGreaterThan([40, 70, 40][channel] ?? 0)
    expect(heavy[channel] ?? 0).toBeGreaterThan(light[channel] ?? 0)
    expect(heavy[channel] ?? 0).toBeLessThan(240)
  }
  expect(snowDusted(40, 70, 40, 5)).toEqual(heavy)
})

test('each tree takes its own slight warm or cool cast around its shade', () => {
  const color = new THREE.Color()
  const hues = new Set<string>()
  for (let tree = 0; tree < 40; tree++) {
    treeTint(color, 1, tree * 0.137, tree * 0.291)
    expect(color.g).toBe(1)
    expect(Math.abs(color.r - 1)).toBeLessThanOrEqual(treeVariety.warm + 1e-9)
    expect(Math.abs(color.b - 1)).toBeLessThanOrEqual(treeVariety.cool + 1e-9)
    hues.add(`${color.r.toFixed(2)}/${color.b.toFixed(2)}`)
  }
  expect(hues.size).toBeGreaterThan(20)
  expect(treeTint(color, 0.5, 0.5, 0.5).g).toBe(0.5)
})

test('neighbouring trees share a cast that drifts slowly across the country', () => {
  for (let step = 0; step < 200; step++) {
    const x = step * 37.3 - 2100
    const s = step * 91.7
    const here = groveCast(x, s)
    expect(here).toBeGreaterThanOrEqual(-1)
    expect(here).toBeLessThanOrEqual(1)
    expect(Math.abs(groveCast(x + 2, s + 2) - here)).toBeLessThan(0.15)
    expect(groveCast(x, s)).toBe(here)
  }
  const spread = new Set<string>()
  for (let step = 0; step < 60; step++) spread.add(groveCast(step * 400, step * 700).toFixed(1))
  expect(spread.size).toBeGreaterThan(8)
})

test('trees differ in brightness and hue far more than a uniform green and never go black', () => {
  expect(treeShade(1)).toBe(1)
  expect(treeShade(1.1) - treeShade(0.9)).toBeGreaterThan(0.25)
  expect(treeShade(0)).toBeGreaterThanOrEqual(0.45)
  const color = new THREE.Color()
  const levels: number[] = []
  const casts: number[] = []
  for (let tree = 0; tree < 300; tree++) {
    plantTint(color, 0.82 + ((tree * 0.6180339) % 1) * 0.28, tree * 13.7, tree * 29.3)
    expect(color.g).toBeGreaterThan(0.4)
    expect(color.g).toBeLessThan(1.5)
    levels.push(color.g)
    casts.push(color.r / color.g)
  }
  expect(Math.max(...levels) / Math.min(...levels)).toBeGreaterThan(1.5)
  expect(Math.max(...casts) - Math.min(...casts)).toBeGreaterThan(0.3)
  expect(plantTint(color, 1, 40, 90).toArray()).toEqual(
    plantTint(new THREE.Color(), 1, 40, 90).toArray(),
  )
})

test('leaves keep their pictured olive within a small gain and bark is toned to a grey brown', () => {
  const [red, green, blue] = leafGrade.tone
  for (const gain of leafGrade.tone) {
    expect(gain).toBeGreaterThan(0.8)
    expect(gain).toBeLessThan(1.5)
  }
  expect(red).toBeGreaterThanOrEqual(green)
  expect(blue).toBeGreaterThanOrEqual(green)
  const [barkRed, barkGreen, barkBlue] = leafGrade.bark
  expect(barkBlue).toBeGreaterThan(barkRed)
  expect(barkGreen).toBeGreaterThan(barkRed)
  expect(barkBlue).toBeLessThan(0.6)
  expect(leafGrade.root).toBeLessThan(1)
})

test('evergreens keep their own green where the landscape warms its leaves', () => {
  const spread = (colour: THREE.Color) =>
    Math.max(colour.r, colour.g, colour.b) / Math.min(colour.r, colour.g, colour.b)
  const level = (colour: THREE.Color) => (colour.r + colour.g + colour.b) / 3
  expect(evergreenRelief(null).toArray()).toEqual([1, 1, 1])
  let warmed = 0
  for (const profile of Object.values(landscapeProfiles)) {
    if (!profile.foliage) continue
    warmed++
    const tint = new THREE.Color(profile.foliage)
    const worn = tint.clone().multiply(evergreenRelief(profile.foliage))
    expect(spread(worn) - 1).toBeLessThan((spread(tint) - 1) * 0.5)
    expect(spread(worn)).toBeGreaterThanOrEqual(1)
    expect(Math.abs(level(worn) / level(tint) - 1)).toBeLessThan(0.12)
    expect(worn.b / worn.r).toBeGreaterThan(tint.b / tint.r)
  }
  expect(warmed).toBeGreaterThan(2)
})

test('a tree the camera is inside vanishes whole instead of dissolving into dots', () => {
  expect(crownShown(20, 6)).toBe(1)
  expect(crownShown(3 + crownClearance.shown, 6)).toBe(1)
  expect(crownShown(3 + crownClearance.hidden, 6)).toBe(0)
  expect(crownShown(1, 6)).toBe(0)
  const half = crownShown(3 + (crownClearance.hidden + crownClearance.shown) / 2, 6)
  expect(half).toBeGreaterThan(0.3)
  expect(half).toBeLessThan(0.7)
  expect(crownShown(8, 12)).toBe(0)
  expect(crownShown(8, 4)).toBe(1)
  expect(crownClearance.shown - crownClearance.hidden).toBeLessThan(0.6)
})

test('the landscape tint colours leaves and leaves bark its own brown', () => {
  expect(leafShare(0.2, 0.45, 0.12)).toBe(1)
  expect(leafShare(0.42, 0.33, 0.22)).toBe(0)
  expect(leafShare(0.3, 0.3, 0.3)).toBe(0)
  const edge = leafShare(0.3, 0.324, 0.1)
  expect(edge).toBeGreaterThan(0.1)
  expect(edge).toBeLessThan(0.9)
  for (const [red, green, blue] of [
    [0.2, 0.45, 0.12],
    [0.42, 0.33, 0.22],
    [0.5, 0.4, 0.1],
  ] as const)
    expect(leafShare(red, green, blue) > 0.5).toBe(leafy(red, green, blue) && green - red > 0.03)
})

test('the tree atlas is a ninth of the pixels on a software renderer', () => {
  expect(atlasTile.full).toBe(768)
  expect(atlasTile.coarse * 3).toBeLessThanOrEqual(atlasTile.full)
  expect(atlasTile.coarse).toBeGreaterThanOrEqual(128)
})

test('trees carry leaf clusters inside the crown that face outward all round and stay on their photo', () => {
  for (const variant of [0, 1, evergreenTile, 5]) {
    const clusters = crownClusters(variant)
    expect(clusters.length).toBeGreaterThanOrEqual(6)
    const sides = new Set<number>()
    for (const cluster of clusters) {
      const radius = Math.hypot(cluster.x, cluster.z)
      expect(radius).toBeGreaterThan(0.01)
      expect(radius + cluster.size / 2).toBeLessThan(0.5)
      expect(Math.cos(cluster.turn) * cluster.x + Math.sin(cluster.turn) * cluster.z).toBeCloseTo(
        radius,
        9,
      )
      expect(cluster.y).toBeGreaterThan(0.15)
      expect(cluster.u - cluster.size / 2).toBeGreaterThanOrEqual(0.02 - 1e-9)
      expect(cluster.u + cluster.size / 2).toBeLessThanOrEqual(0.98 + 1e-9)
      expect(cluster.v - cluster.size / 2).toBeGreaterThanOrEqual(0.02 - 1e-9)
      expect(cluster.v + cluster.size / 2).toBeLessThanOrEqual(0.98 + 1e-9)
      const angle = ((cluster.turn % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      sides.add(Math.floor(angle / (Math.PI / 2)))
    }
    expect(sides.size).toBe(4)
    expect(crownClusters(variant)).toEqual(clusters)
  }
  expect(crownClusters(2)).toEqual([])
  expect(crownClusters(3)).toEqual([])
  expect(crownLayers.rim + crownLayers.ragged).toBeLessThan(1)
  const fir = crownClusters(evergreenTile)
  expect(fir.at(-1)?.size ?? 1).toBeLessThan(fir[0]?.size ?? 0)
})

test('a card seen edge on is hidden while the other two of a crossed tree stay whole', () => {
  expect(edgeOn.hidden).toBeGreaterThan(0)
  expect(edgeOn.shown).toBeGreaterThan(edgeOn.hidden)
  for (let step = 0; step < 360; step++) {
    const view = (step * Math.PI) / 360
    const facing = [0, 1, 2].map((side) => Math.abs(Math.cos(view - (side * Math.PI) / 3)))
    const hidden = facing.filter((value) => value < edgeOn.shown)
    expect(hidden.length).toBeLessThanOrEqual(1)
    expect(facing.filter((value) => value >= 0.5 - 1e-9).length).toBeGreaterThanOrEqual(2)
    if (hidden.length) expect(facing.filter((value) => value > 0.6).length).toBe(2)
  }
})

test('the three cards of a trunk are lit as one round trunk, so none of them shows as bright dots', () => {
  const probe = shaderProbe(
    `uniform vec3 outward; uniform vec3 view; uniform vec3 up; uniform float round;\n${boleNormalShader}`,
    'vec3 lit = boleNormal(outward, view, up, round);',
    ['lit'],
  )
  const up = new THREE.Vector3(0, 1, 0)
  const sun = new THREE.Vector3(0.8, 0.5, -0.33).normalize()
  let flatGap = 0
  for (const shape of [
    crownForms.broad,
    crownForms.spreading,
    crownForms.conifer,
    crownForms.slender,
  ])
    for (let turn = 0; turn < 24; turn++)
      for (const rise of [-0.5, 0, 0.6])
        for (const across of [-0.05, -0.02, 0, 0.03, 0.05]) {
          const yaw = (turn * Math.PI) / 24 + 0.01
          const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))
          const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
          const view = ahead.clone().addScaledVector(up, rise).normalize()
          const lit: THREE.Vector3[] = []
          const flat: number[] = []
          for (let side = 0; side < 3; side++) {
            const angle = (side * Math.PI) / 3
            const card = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle))
            const face = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle))
            if (Math.abs(face.dot(view)) < edgeOn.hidden) continue
            const spot = card.multiplyScalar((across / card.dot(right)) * (1 / shape[2]))
            const { values } = probe.run({
              outward: [spot.x, -0.8, spot.z],
              view: view.toArray(),
              up: up.toArray(),
              round: boleRound,
            })
            lit.push(new THREE.Vector3(...(values.lit as [number, number, number])))
            flat.push(Math.max(0, face.multiplyScalar(Math.sign(face.dot(view))).dot(sun)))
          }
          expect(lit.length).toBeGreaterThanOrEqual(2)
          for (const normal of lit) {
            expect(normal.length()).toBeCloseTo(1, 6)
            expect(normal.distanceTo(lit[0] as THREE.Vector3)).toBeLessThan(1e-6)
            if (across) expect(normal.dot(right) * across).toBeGreaterThan(0)
          }
          flatGap = Math.max(flatGap, Math.max(...flat) - Math.min(...flat))
        }
  expect(flatGap).toBeGreaterThan(0.6)
})

test('every leaf shedding tree has a bare winter photo of its own and the conifer keeps its needles', () => {
  expect(bareTreePhotos.length).toBe(treePhotos.length)
  bareTreePhotos.forEach((url, index) => {
    if (index === evergreenTile) expect(url).toBeNull()
    else {
      expect(url).toMatch(/-bare.*\.avif$/)
      expect(url).not.toBe(treePhotos[index])
    }
  })
  expect(new Set(bareTreePhotos).size).toBe(bareTreePhotos.length)
  const twig = [96, 84, 70] as const
  const edge = snowDusted(...twig, bareSnow.edge)
  const body = snowDusted(...twig, bareSnow.body)
  expect(light(edge)).toBeGreaterThan(light(body))
  expect(light(body)).toBeGreaterThan(light(twig))
  expect(light(edge)).toBeLessThan(170)
  expect(light(edge)).toBeLessThan(light(snowDusted(...twig, 1)))
})

test('a tree picture can turn gold instead of rust and the stock range is unchanged', () => {
  for (const share of [0, 0.3, 1]) expect(turnedWarmth(share)).toBeCloseTo(share, 9)
  expect(stockTurn).toEqual([0, 1])
  expect(turnedWarmth(0, [-1, -0.4])).toBe(-1)
  expect(turnedWarmth(1, [-1, -0.4])).toBeCloseTo(-0.4, 9)
  const yellow = autumnLeaf(70, 110, 40, 0)
  const gold = autumnLeaf(70, 110, 40, -1)
  expect(gold[1] / gold[0]).toBeGreaterThan(yellow[1] / yellow[0])
  expect(gold[0]).toBeGreaterThanOrEqual(gold[1])
  expect(gold[2] / gold[0]).toBeLessThan(0.12)
  expect(light(gold) / light(yellow)).toBeGreaterThan(0.95)
  expect(light(gold) / light(yellow)).toBeLessThan(1.05)
  expect(autumnLeaf(70, 110, 40, -3)).toEqual(gold)
})

test('leaves turn gold only where larch, birch and cottonwood do, never in the desert or the jungle', () => {
  const golden = landscapeIds.filter((landscape) =>
    Object.values(landscapeProfiles[landscape].trees ?? {}).some((picture) => picture.turn),
  )
  expect(new Set<string>(golden)).toEqual(
    new Set(['forest', 'highlands', 'alpine', 'fjord', 'canyon']),
  )
})

function picture(size: number, crownFrom: number, trunk: number) {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let row = 0; row < size; row++) {
    const fromBottom = size - 1 - row
    const half = fromBottom >= crownFrom ? size * 0.4 : trunk / 2
    for (let column = 0; column < size; column++)
      if (Math.abs(column + 0.5 - size / 2) < half) data[(row * size + column) * 4 + 3] = 255
  }
  return data
}

function cone(size: number, trunkTo: number, widest: number) {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let row = 0; row < size; row++) {
    const fromBottom = size - 1 - row
    const rise = (fromBottom - trunkTo) / (size - trunkTo)
    const half = fromBottom < trunkTo ? 2 : size * (0.07 + Math.min(rise, 1 - rise) * widest)
    for (let column = 0; column < size; column++)
      if (Math.abs(column + 0.5 - size / 2) < half) data[(row * size + column) * 4 + 3] = 255
  }
  return data
}

test('a conifer keeps its first thin branch tiers on the crown, so only the bare trunk stretches', () => {
  expect(crownBase(cone(100, 30, 0.6), 100, 100)).toBeCloseTo(0.3, 2)
  expect(crownBase(cone(100, 18, 0.5), 100, 100)).toBeCloseTo(0.18, 2)
})

test('the crown base is found where a narrow trunk widens into the crown', () => {
  expect(crownBase(picture(100, 42, 6), 100, 100)).toBeCloseTo(0.42, 2)
  expect(crownBase(picture(100, 12, 4), 100, 100)).toBeCloseTo(0.12, 2)
  expect(crownBase(picture(100, 0, 4), 100, 100)).toBe(0)
  expect(crownBase(new Uint8ClampedArray(100 * 100 * 4), 100, 100)).toBe(0)
})

test('the coarse trunk planes bend exactly at the root and crown base, so no crown foliage is smeared downward', () => {
  const lift = 0.45
  for (const base of [0.08, 0.17, 0.3, 0.42, 0.55]) {
    const rows = boleLayout.segments
    const corners = Array.from({ length: rows + 1 }, (_, step) => boleVertex(step / rows, base))
    expect(corners).toContain(base)
    for (let step = 0; step < rows; step++) {
      const low = corners[step] ?? 0
      const high = corners[step + 1] ?? 1
      expect(high).toBeGreaterThan(low)
      for (let share = 0; share <= 1; share += 0.125) {
        const picture = low + (high - low) * share
        const drawn =
          boleHeight(low, base, lift) +
          (boleHeight(high, base, lift) - boleHeight(low, base, lift)) * share
        expect(drawn).toBeCloseTo(boleHeight(picture, base, lift), 9)
      }
    }
  }
})

test('a lifted tree keeps its roots, stretches only the bare trunk and raises the crown whole', () => {
  const base = 0.4
  const lift = 0.45
  const root = base * boleLayout.root
  expect(boleHeight(0, base, lift)).toBe(0)
  expect(boleHeight(root * 0.5, base, lift)).toBeCloseTo(root * 0.5, 9)
  expect(boleHeight(base, base, lift)).toBeCloseTo(base + lift, 9)
  expect(boleHeight(0.9, base, lift)).toBeCloseTo(0.9 + lift, 9)
  expect(boleHeight(1, base, lift) - boleHeight(base, base, lift)).toBeCloseTo(1 - base, 9)
  let previous = -1
  for (let y = 0; y <= 1; y += 0.01) {
    const lifted = boleHeight(y, base, lift)
    expect(lifted).toBeGreaterThan(previous)
    previous = lifted
  }
  expect(boleHeight(0.7, 0, lift)).toBe(0.7)
  expect(boleHeight(0.7, base, 0)).toBe(0.7)
})

test('broadleaf crowns break into lobes and sky gaps near the rim, fading out with distance', () => {
  expect(crownRagChunk).toContain('foliageKind < 1.5')
  expect(crownRagChunk).toContain('clusterRim < 0.001')
  expect(crownRagChunk).toContain('max(foliageUnit.y, 0.0)')
  expect(crownRag.edge[0]).toBeLessThan(crownRag.edge[1])
  expect(crownRag.notch + crownRag.hole).toBeLessThan(1)
  expect(crownRag.hole).toBeLessThan(0.15)
  expect(crownRag.fade[0]).toBeGreaterThanOrEqual(150)
  expect(crownRag.fade[0]).toBeLessThan(crownRag.fade[1])
  expect(crownRag.crown[0]).toBeGreaterThan(0.24)
  expect(crownRag.holeReach[1]).toBeLessThanOrEqual(150)
  expect(crownRag.holeReach[0]).toBeLessThan(crownRag.holeReach[1])
  expect(crownRag.holeWide[0]).toBeGreaterThan(0.6)
  expect(crownRagChunk).toContain('foliageWide')
})

test('a near crown layer frays along the leaves in its picture and never leaves its card', () => {
  const { middle, swing, leaf, blend } = crownEdge
  expect(middle - swing - leaf).toBeGreaterThanOrEqual(0)
  expect(middle + swing).toBeLessThanOrEqual(1)
  expect((blend[0] + blend[1]) / 2).toBeCloseTo(2, 9)
  expect(blend[1]).toBeGreaterThan(blend[0])
  expect(crownGrainChunk).toContain('foliageCluster / clusterRim')
  expect(crownGrainChunk).toContain('max(max(foliageLeaf, foliageTurned), foliageSnow)')
  expect(crownGrainChunk).toContain('sampledDiffuseColor.g')
  expect(crownGrainChunk).toContain('if (clusterNear > 0.0)')
  expect(crownGrainChunk).toContain('if (clusterNear < 1.0) {')
  expect(crownGrainChunk).toContain('discard;\n}')
})

test('the leafy rim keeps as many leaves as the scattered cells it replaces', () => {
  const { middle, swing, leaf, lobe } = crownEdge
  const { rim, ragged } = crownLayers
  const steps = 2000
  const cells = Array.from({ length: steps }, (_, step) => (rim + ragged * (step / steps)) ** 2)
  const leafy = Array.from({ length: steps }, (_, step) => {
    const turn = (step / steps) * Math.PI * 2
    const wave = Math.sin(Math.cos(turn) * lobe[0]) * Math.sin(Math.sin(turn) * lobe[1])
    return (rim + ragged * (middle + swing * wave - leaf * Math.sqrt(0.09))) ** 2
  })
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  expect(Math.abs(mean(leafy) / mean(cells) - 1)).toBeLessThan(0.1)
})

test('the leafy rim reads no further picture, adds no variant and works on rim pixels only', () => {
  expect(crownGrainChunk).not.toContain('texture')
  expect(crownGrainChunk).not.toContain('#')
  expect(crownGrainChunk.startsWith(`if (clusterRim > ${crownLayers.rim.toFixed(2)}) {`)).toBe(true)
  expect(crownGrainChunk).not.toContain('fwidth')
  expect(crownGrainChunk).toContain('foliageStep.y')
  expect(crownGrainChunk.match(/sin\(/g)).toHaveLength(3)
})

test('bark on a near crown layer frays like the far rim and never ends on a circle', () => {
  const probe = shaderProbe(
    'varying vec2 vMapUv; varying vec2 foliageCluster; uniform float clusterRim; uniform vec2 foliageStep; uniform vec4 sampledDiffuseColor; uniform float foliageLeaf; uniform float foliageTurned; uniform float foliageSnow; float kept;',
    `kept = 1.0;\n${crownGrainChunk.replace('discard;', 'kept = 0.0;').replace('exp2(', 'pow(2.0, ')}`,
    ['kept'],
  )
  const { rim, ragged } = crownLayers
  const share = (reach: number, leaf: number, step: number) => {
    const steps = 720
    let kept = 0
    for (let at = 0; at < steps; at++) {
      const turn = (at / steps) * Math.PI * 2
      const cluster = [Math.cos(turn) * reach, Math.sin(turn) * reach]
      kept += probe.run({
        vMapUv: [0.25 + 0.2 * (cluster[0] as number), 0.17 + 0.14 * (cluster[1] as number)],
        foliageCluster: cluster,
        clusterRim: reach,
        foliageStep: [step, step],
        sampledDiffuseColor: [0.09, 0.09, 0.05, 1],
        foliageLeaf: leaf,
        foliageTurned: 0,
        foliageSnow: 0,
      }).values.kept as number
    }
    return kept / steps
  }
  for (const step of [0.0004, 0.002, 0.02]) {
    expect(share(rim + 0.02, 0, step)).toBeGreaterThan(0.8)
    const half = share(rim + ragged / 2, 0, step)
    expect(half).toBeGreaterThan(0.3)
    expect(half).toBeLessThan(0.7)
    expect(share(rim + ragged - 0.01, 0, step)).toBeLessThan(0.2)
  }
  expect(share(rim + 0.02, 1, 0.0004)).toBe(1)
  expect(share(rim + ragged * 0.95, 1, 0.0004)).toBe(0)
})

test('the lobes at the rim of a crown leave no closed holes and no floating pieces', () => {
  const probe = shaderProbe(
    'uniform float clusterRim, foliageKind, foliageDistance, foliageWide; uniform vec2 vMapUv, foliagePhase; uniform vec3 foliageUnit; uniform vec4 diffuseColor, sampledDiffuseColor; uniform float cut;',
    crownRagChunk.replace('discard;', 'cut = 1.0;'),
    ['cut'],
  )
  const size = 72
  const cutAt = (index: number, phase: readonly number[], kind: number) => {
    const u = ((index % size) + 0.5) / size
    const v = (Math.floor(index / size) + 0.5) / size
    const [heart, high, wide] = kind ? crownForms.spreading : crownForms.broad
    const { values } = probe.run({
      clusterRim: 0,
      foliageKind: kind,
      foliageDistance: 60,
      foliageWide: 0,
      sampledDiffuseColor: [0, crownRag.leaf / 2, 0, 1],
      vMapUv: [u / 2, v / 3],
      foliagePhase: phase,
      foliageUnit: [(u - 0.5) / wide, (v - heart) / high, 0],
      diffuseColor: [0, 0, 0, 1],
      cut: 0,
    })
    return values.cut === 1
  }
  const reached = (from: readonly number[], open: (index: number) => boolean) => {
    const seen = new Set(from.filter(open))
    for (const index of seen)
      for (const [x, y] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const column = (index % size) + x
        const row = Math.floor(index / size) + y
        if (column < 0 || row < 0 || column >= size || row >= size) continue
        if (open(row * size + column)) seen.add(row * size + column)
      }
    return seen.size
  }
  const cells = Array.from({ length: size * size }, (_, index) => index)
  const rim = cells.filter(
    (index) =>
      index % size === 0 || index % size === size - 1 || index < size || index >= size * (size - 1),
  )
  for (const kind of [0, 1])
    for (const phase of [
      [0, 0],
      [0.31, 0.72],
      [0.84, 0.13],
      [0.55, 0.45],
    ]) {
      const cut = cells.map((index) => cutAt(index, phase, kind))
      const removed = cut.filter(Boolean).length
      expect(removed).toBeGreaterThan(size * size * 0.03)
      expect(removed - reached(rim, (index) => cut[index] === true)).toBeLessThanOrEqual(2)
      const heart = Math.floor(size * 0.6) * size + size / 2
      const kept = size * size - removed
      expect(kept - reached([heart], (index) => cut[index] === false)).toBeLessThanOrEqual(2)
    }
})

test('the short form of the crown cut decides like the long one', () => {
  const inputs =
    'uniform float clusterRim, foliageKind, foliageDistance, foliageWide, wide; uniform vec2 vMapUv, foliagePhase; uniform vec3 foliageUnit; uniform vec4 diffuseColor, sampledDiffuseColor; uniform float cut, margin;'
  const long = `vec2 heart = vec2(0.5, foliageKind < 0.5 ? 0.6 : 0.66);
float outer = length(vec3(foliageUnit.x, max(foliageUnit.y, 0.0), foliageUnit.z));
vec2 ray = heart + (fract(vMapUv * vec2(2.0, 3.0)) - heart) * min(1.0, 0.6 / max(outer, 0.001));
vec2 at = ray * 7.0 + foliagePhase * 6.2832;
float lobe = 0.5 + 0.25 * sin(at.x * 6.2832 + sin(at.y * 4.7) * 1.8) + 0.25 * sin(at.y * 6.2832 + sin(at.x * 5.3) * 1.8);
float holes = (1.0 - smoothstep(120.0, 150.0, foliageDistance)) * smoothstep(0.72, 0.85, wide);
float ragged = (1.0 - smoothstep(220.0, 420.0, foliageDistance)) * smoothstep(0.32, 0.46, ray.y);
margin = lobe + (min(sampledDiffuseColor.g * 4.0, 1.0) - 0.5) * 0.4 - (smoothstep(0.6, 1.05, outer) * 0.85 + 0.07 * holes) * ragged;`
  const first = shaderProbe(inputs, long, ['margin'])
  const second = shaderProbe(inputs, crownRagChunk.replace('discard;', 'cut = 1.0;'), ['cut'])
  const smooth = (value: number) => {
    const share = Math.min(1, Math.max(0, (value - 0.72) / 0.13))
    return share * share * (3 - 2 * share)
  }
  let seed = 7
  const roll = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  let cuts = 0
  let judged = 0
  for (let round = 0; round < 4000; round++) {
    const wide = 0.5 + roll() * 0.6
    const given = {
      clusterRim: 0,
      foliageKind: round % 2,
      foliageDistance: roll() * 440,
      foliageWide: smooth(wide) * crownRag.hole,
      sampledDiffuseColor: [0, roll() * 0.5, 0, 1],
      wide,
      vMapUv: [roll() / 2, roll() / 3],
      foliagePhase: [roll(), roll()],
      foliageUnit: [roll() * 2 - 1, roll() * 2 - 1, roll() - 0.5],
      diffuseColor: [0, 0, 0, 1],
      cut: 0,
      margin: 0,
    }
    if (given.foliageDistance >= crownRag.fade[1]) continue
    const margin = first.run(given).values.margin as number
    if (Math.abs(margin) < 0.002) continue
    judged++
    const cut = second.run(given).values.cut === 1
    if (cut) cuts++
    expect(cut).toBe(margin < 0)
  }
  expect(judged).toBeGreaterThan(3500)
  expect(cuts).toBeGreaterThan(200)
})

test('the cut at the rim follows the leaves of the picture', () => {
  expect(crownRagChunk).toContain('crownLobe + min(sampledDiffuseColor.g * 1.6, 0.40) <')
  expect(crownRag.fray / 2).toBeLessThan(crownRag.notch / 2)
})

test('the crown cut reads nothing that rain or the tint of a tree changes, so both passes over a crown agree', () => {
  const deciding = crownRagChunk.slice(0, crownRagChunk.indexOf('discard;'))
  expect(deciding).toContain('sampledDiffuseColor.g')
  for (const tinted of ['foliageLevel', 'vColor', 'diffuse,'])
    expect(deciding).not.toContain(tinted)
  expect(deciding.replaceAll('sampledDiffuseColor', '')).not.toMatch(/diffuseColor|outgoingLight/)
})

test('far stand stems fill with dark wood only past the crown hand-over, under broadleaf and slender crowns', () => {
  expect(woodFill.reach[0]).toBeGreaterThanOrEqual(150)
  expect(woodFill.foot).toBeLessThan(woodFill.width)
  expect(Math.max(...woodFill.shade)).toBeLessThan(0.1)
  expect(woodFillChunk).toContain('foliageStand > 0.5')
  expect(woodFillChunk).toContain('foliageKind > 4.5')
  expect(woodFillChunk).not.toContain('foliageKind < 4.5')
})

test('leaves turned from the sun glow with light through the crown instead of going black', () => {
  const { under, wrap, fill, tint } = crownLight
  const lit = (facing: number) => Math.max(0, (facing + wrap) / (1 + wrap)) ** 2
  expect(lit(-1)).toBe(0)
  for (const facing of [-1, -0.7, -0.45]) expect(leafFill(facing, 1, under)).toBeGreaterThan(0.15)
  expect(leafFill(-1, 0, under)).toBeGreaterThan(0.15)
  expect(tint[1]).toBeGreaterThan(tint[0])
  expect(tint[0]).toBeGreaterThan(tint[2])
  expect(fill).toBeLessThan(0.3)
})

test('the light through a crown leaves its sunlit side alone and keeps the crown round', () => {
  const { under, wrap } = crownLight
  expect(leafFill(1, 1, 1)).toBe(0)
  expect(leafFill(0.7, 1, 1)).toBeLessThan(0.02)
  const total = (facing: number, open: number) =>
    Math.max(0, (facing + wrap) / (1 + wrap)) ** 2 * (0.75 + 0.25 * open) +
    leafFill(facing, 1, open)
  expect(total(1, 1)).toBeGreaterThan(total(-1, under) * 4)
  expect(leafFill(-1, 1, under)).toBeLessThan(leafFill(-1, 1, 1))
})

test('light through a crown reaches leaves only and is set by a uniform', () => {
  expect(leafFillChunk).toContain('leafFill')
  expect(leafFillChunk).toContain('max(foliageLeaf, foliageTurned)')
  expect(leafFillChunk).toContain('foliageCloud')
  expect(leafFillChunk).not.toContain('texture')
})

test('the grains that cut crown rims stay as wide as a pixel, so a far rim is ragged but calm', () => {
  expect(crownGrainOctaves(0.1)).toEqual({ fine: 1, coarse: 0.5, blend: 0 })
  for (let step = 0.05; step < 30; step *= 1.07) {
    const { fine, coarse, blend } = crownGrainOctaves(step)
    expect(1 / (step * fine)).toBeGreaterThanOrEqual(1)
    expect(1 / (step * coarse)).toBeGreaterThanOrEqual(crownGrain.pixels)
    expect(blend).toBeLessThan(1)
  }
  let last = crownGrainOctaves(0.4)
  for (let step = 0.4; step < 30; step *= 1.01) {
    const next = crownGrainOctaves(step)
    if (next.fine !== last.fine) {
      expect(last.blend).toBeGreaterThan(0.95)
      expect(next.blend).toBeLessThan(0.05)
      expect(next.fine).toBe(last.coarse)
    }
    last = next
  }
  expect(crownGrainChunk).toContain(`vMapUv * ${crownGrain.cells.toFixed(1)}`)
  expect(crownGrainChunk).toContain('fract(clusterLevel)')
})

test('a tree tile gets the same colours inside the whole atlas as on its own', () => {
  const size = 24
  const atlas = { width: size * 2, data: new Uint8ClampedArray(size * size * 6 * 4) }
  let roll = 7
  for (let at = 0; at < atlas.data.length; at++) {
    roll = (Math.imul(roll, 1103515245) + 12345) >>> 0
    atlas.data[at] = at % 4 === 3 && roll % 3 === 0 ? 0 : (roll >>> 16) & 255
  }
  for (const season of ['autumn', 'winter'] as const) {
    const [left, top] = [size, size]
    const whole = { width: atlas.width, data: atlas.data.slice() }
    const alone = { width: size, data: new Uint8ClampedArray(size * size * 4) }
    for (let y = 0; y < size; y++) {
      const from = ((top + y) * atlas.width + left) * 4
      alone.data.set(atlas.data.subarray(from, from + size * 4), y * size * 4)
    }
    for (const _ of recolour(whole, left, top, 1, season, size, false));
    for (const _ of recolour(alone, 0, 0, 1, season, size, false));
    for (let at = 0; at < whole.data.length; at += 4) {
      const x = ((at / 4) % atlas.width) - left
      const y = Math.floor(at / 4 / atlas.width) - top
      const inside = x >= 0 && x < size && y >= 0 && y < size
      const other = inside ? alone.data : atlas.data
      const place = inside ? (y * size + x) * 4 : at
      expect(whole.data.slice(at, at + 4)).toEqual(other.slice(place, place + 4))
    }
    expect(whole.data).not.toEqual(atlas.data)
  }
})
