import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { FarShadows } from './far-shadows'
import type { Foliage } from './foliage'
import { groundRows } from './ground'
import { groundLayout } from './ground-grid'
import {
  buffersOf,
  GroundScout,
  groveKey,
  lightKey,
  type ScoutedGrove,
  type ScoutedLight,
  type ScoutedShape,
  type ScoutLink,
  scoutPace,
  scoutShapes,
  scoutShore,
  shoreKey,
  tileKey,
  unpackShape,
} from './ground-scout'
import { type SownGrove, sowSteps } from './grove-sowing'
import { nodeKey, type OpenNode, selectNodes } from './open-grid'
import { openGeometry } from './open-ground'
import { OpenScenery } from './open-scenery'
import { ConditionWindow } from './road-condition'
import { ShoreDepth, waterEdge } from './shore-depth'
import { finished } from './steps'
import { primedGround } from './terrain'
import { type BakedLight, TerrainLight, terrainLightLayout, worldLand } from './terrain-light'
import { TreePool } from './tree-pool'
import { Water } from './water'
import { defaults, World } from './world'

const base = new THREE.Color('#5f8544')
const light = new THREE.Color('#a8b77c')

function whole(steps: Generator<undefined, THREE.BufferGeometry, undefined>) {
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}

function sameShape(shape: THREE.BufferGeometry, expected: THREE.BufferGeometry) {
  expect(Object.keys(shape.attributes).sort()).toEqual(Object.keys(expected.attributes).sort())
  for (const [name, attribute] of Object.entries(expected.attributes)) {
    expect(shape.getAttribute(name).itemSize).toBe(attribute.itemSize)
    expect(shape.getAttribute(name).normalized).toBe(attribute.normalized)
    expect(shape.getAttribute(name).array).toEqual(attribute.array)
  }
  expect(shape.index?.array).toEqual(expected.index?.array as THREE.TypedArray)
}

function heldLink() {
  const sent: unknown[] = []
  const link = {
    ended: 0,
    onmessage: null,
    onerror: null,
    postMessage: (message: unknown) => sent.push(message),
    terminate() {
      this.ended++
    },
  }
  return { link: link as unknown as ScoutLink & { ended: number }, sent }
}

const answer = (link: ScoutLink, key: string) =>
  link.onmessage?.call(
    link as Worker,
    {
      data: {
        key,
        attributes: { position: { array: new Float32Array(9), size: 3 } },
        index: new Uint16Array([0, 1, 2]),
      },
    } as MessageEvent,
  )

describe('ground scout', () => {
  test('shapes the same ground as the page does', () => {
    for (const settings of [
      defaults,
      { ...defaults, landscape: 'fjord', season: 'winter', seed: 918 } as const,
    ]) {
      const world = new World(settings)
      const nodes = selectNodes(world.road(900).x, 900).slice(0, 2)
      const shapes = [
        ...scoutShapes({
          settings: structuredClone(settings),
          tiles: [3],
          nodes,
          base: base.toArray(),
          glow: light.toArray(),
        }),
      ].map((shape) => structuredClone(shape as ScoutedShape, { transfer: buffersOf(shape) }))
      expect(shapes.map(({ key }) => key)).toEqual([tileKey(3), ...nodes.map(nodeKey)])
      const { tileLength, fullRows } = groundLayout
      const page = new World(settings)
      const [tile, ...open] = shapes.map(unpackShape)
      sameShape(
        tile as THREE.BufferGeometry,
        whole(groundRows(page, 3 * tileLength, base, light, fullRows, 4)),
      )
      for (const [index, node] of nodes.entries())
        sameShape(
          open[index] as THREE.BufferGeometry,
          whole(openGeometry(page, node, base, light, 4)),
        )
    }
  })

  test('bakes the same hillside light as the page does, and the page can go on from it', () => {
    const settings = { ...defaults, landscape: 'alpine', seed: 918 } as const
    const world = new World(settings)
    const place = { x: world.road(900).x, s: 900 }
    const found = [
      ...scoutShapes({
        settings: structuredClone(settings),
        tiles: [],
        nodes: [],
        lit: place,
        base: base.toArray(),
        glow: light.toArray(),
      }),
    ]
      .filter((news) => news.key === lightKey)
      .map((news) => structuredClone(news as ScoutedLight, { transfer: buffersOf(news) }))[0]
    expect(found?.key).toBe(lightKey)
    const lightOf = () => {
      const texture = new THREE.DataTexture(
        new Uint8Array(terrainLightLayout.texels ** 2 * 2),
        terrainLightLayout.texels,
        terrainLightLayout.texels,
      )
      const made = new TerrainLight(worldLand(new World(settings)), texture, new Float32Array(4))
      made.setSun(64)
      made.follow(place.x, place.s, world.course, true)
      return { made, texture, pixels: texture.image.data as Uint8Array }
    }
    const page = lightOf()
    page.made.prime(Number.POSITIVE_INFINITY)
    const helped = lightOf()
    helped.texture.onUpdate?.(helped.texture)
    helped.texture.addUpdateRange(0, 4)
    helped.made.adopt(found?.baked as BakedLight)
    expect(helped.texture.updateRanges).toHaveLength(0)
    expect(helped.made.covered).toBe(true)
    expect(helped.made.prime(0)).toBe(true)
    expect(helped.made.strength).toBe(1)
    expect(helped.made.counts.heights).toBe(0)
    expect(helped.pixels).toEqual(page.pixels)
    for (const { made } of [page, helped])
      for (let step = 0; step < 400; step++) made.work(performance.now())
    expect(helped.pixels).toEqual(page.pixels)
    const elsewhere = lightOf()
    elsewhere.made.follow(place.x, place.s + 4000, world.course, true)
    elsewhere.made.adopt(page.made.baked())
    expect(elsewhere.made.covered).toBe(false)
  })

  test('asks for hillside light only where the landscape has it', () => {
    for (const [landscape, wanted] of [
      ['alpine', true],
      ['jungle', false],
    ] as const) {
      const settings = { ...defaults, landscape }
      const scout = new GroundScout(heldLink().link)
      scout.send(settings, { tiles: [], nodes: [], lit: { x: 0, s: 0 } }, base, light)
      expect(scout.expects(lightKey, settings)).toBe(wanted)
    }
  })

  test('sows the same trees and shrubs as the page does', () => {
    let found = 0
    for (const [landscape, thinned] of [
      ['alpine', false],
      ['jungle', false],
      ['forest', false],
      ['fjord', true],
    ] as const) {
      const settings = { ...defaults, landscape, seed: 918 }
      const x = new World(settings).road(900).x
      const { groves } = primedGround('high', x, 900, -Infinity)
      const near = groves.filter(({ level }) => level === 0).slice(0, 2)
      const wide = groves.filter(({ level }) => level === 1).slice(0, 1)
      const request = {
        settings: structuredClone(settings),
        tiles: [],
        nodes: [],
        groves: [...near, ...wide],
        light: thinned,
        base: base.toArray(),
        glow: light.toArray(),
      }
      const page = new World(settings)
      const sown = [...scoutShapes(request)].map((news) => structuredClone(news as ScoutedGrove))
      expect(sown.map(({ key }) => key)).toEqual(request.groves.map(groveKey))
      for (const [index, node] of request.groves.entries()) {
        expect(sown[index]?.sown).toEqual(finished(sowSteps(page, node, thinned)))
        found += sown[index]?.sown.trees.length ?? 0
      }
    }
    expect(found).toBeGreaterThan(50)
  })

  test('stands a grove from the worker like one the page has sown itself', () => {
    const card = new THREE.PlaneGeometry()
    const foliage = {
      distantTreeGeometries: [card],
      treeGeometries: [card, card, card, card, card, card],
      winterShrubGeometries: [card],
      treeMaterial: new THREE.MeshStandardMaterial(),
      shadowMaterial: new THREE.MeshDepthMaterial(),
    } as unknown as Foliage
    const settings = { ...defaults, landscape: 'forest', seed: 918 } as const
    const world = new World(settings)
    const { x } = world.road(900)
    const layout = { leaf: 256, levels: 2, detail: 0.8, reach: 300 }
    const stood = (help: boolean) => {
      let helped = 0
      const scene = new THREE.Scene()
      const pool = new TreePool(scene)
      const shadows = new FarShadows(new THREE.PlaneGeometry())
      const take = (node: OpenNode, thinned: boolean) => {
        const [news] = scoutShapes({
          settings,
          tiles: [],
          nodes: [],
          groves: [node],
          light: thinned,
          base: base.toArray(),
          glow: light.toArray(),
        })
        helped++
        return structuredClone((news as ScoutedGrove).sown)
      }
      const scenery = new OpenScenery(
        world,
        foliage,
        null,
        'high',
        layout,
        null,
        shadows,
        pool,
        help ? take : undefined,
      )
      scenery.field.fade = 0
      scene.add(scenery.group)
      for (let pass = 0; pass < 2; pass++) {
        scenery.update(x, 900)
        scenery.field.work(Number.POSITIVE_INFINITY)
      }
      scenery.update(x, 900)
      const planted: unknown[] = []
      scenery.group.traverse((part) => {
        if (part instanceof THREE.InstancedMesh)
          planted.push([part.count, part.instanceMatrix.array, part.instanceColor?.array])
      })
      const groves = [...scenery.field.visible()].map(({ item }) => item)
      return {
        helped,
        adopted: pool.adopted,
        planted,
        trunks: groves.map(({ trunks }) => trunks),
        casters: groves.map(({ casters }) => casters),
        shadows: shadows.mesh.count,
      }
    }
    const { helped: asked, ...page } = stood(false)
    const { helped, ...worker } = stood(true)
    expect(asked).toBe(0)
    expect(helped).toBeGreaterThan(0)
    expect(page.adopted).toBeGreaterThan(0)
    expect(page.casters.some(({ length }) => length > 0)).toBe(true)
    expect(page.trunks.some(({ length }) => length > 0)).toBe(true)
    expect(worker).toEqual(page)
  })

  test('hands a grove over once, and only for the planting it was sown for', () => {
    const { link } = heldLink()
    const scout = new GroundScout(link)
    const node = { level: 0, column: 1, row: 2 }
    const sown: SownGrove = { trees: [], shrubs: [] }
    scout.send(defaults, { tiles: [], nodes: [], groves: [node], light: false }, base, light)
    expect(scout.expects(groveKey(node), defaults)).toBe(true)
    link.onmessage?.call(
      link as unknown as Worker,
      { data: { key: groveKey(node), sown } } as MessageEvent,
    )
    expect(scout.expects(groveKey(node), defaults)).toBe(false)
    expect(scout.takeGrove(node, defaults, true)).toBeNull()
    expect(scout.takeGrove(node, { ...defaults, seed: 5 }, false)).toBeNull()
    expect(scout.takeGrove(node, defaults, false)).toBe(sown)
    expect(scout.takeGrove(node, defaults, false)).toBeNull()
  })

  test('measures the same shore as the page does, and the page can go on from it', () => {
    const settings = { ...defaults, landscape: 'fjord', seed: 918 } as const
    const world = new World(settings)
    const x = world.road(900).x
    let asked = 0
    const height = (across: number, along: number) => {
      asked++
      return world.height(across, along)
    }
    const outlined = (shore: ShoreDepth) => {
      const sheet = new THREE.BufferGeometry()
      sheet.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(waterEdge.most * 3), 3),
      )
      shore.outline(sheet)
      return { count: sheet.drawRange.count, corners: sheet.getAttribute('position').array }
    }
    const page = new ShoreDepth(height)
    page.update(x, 900)
    const helped = new ShoreDepth(height)
    helped.update(x, 600)
    helped.texture.onUpdate?.(helped.texture)
    helped.update(x, 640)
    expect(helped.texture.updateRanges.length).toBeGreaterThan(0)
    const news = { key: shoreKey, shore: scoutShore(new World(settings), { x, s: 900 }) }
    helped.adopt(structuredClone(news, { transfer: buffersOf(news) }).shore)
    expect(helped.texture.updateRanges).toHaveLength(0)
    asked = 0
    expect(helped.update(x, 900)).toBe(true)
    expect(helped.update(x, 900)).toBe(false)
    expect(asked).toBe(0)
    expect(helped.texture.updateRanges).toHaveLength(0)
    expect(helped.texture.image.data).toEqual(page.texture.image.data)
    expect(helped.center).toEqual(page.center)
    expect(outlined(page).count).toBeGreaterThan(0)
    expect(outlined(helped)).toEqual(outlined(page))
    page.update(x + 30, 960)
    helped.update(x + 30, 960)
    expect(helped.texture.image.data).toEqual(page.texture.image.data)
    expect(outlined(helped)).toEqual(outlined(page))
  })

  test('draws the shore sheet from a shore the worker measured', () => {
    const settings = { ...defaults, landscape: 'fjord', seed: 918 } as const
    const world = new World(settings)
    const x = world.road(900).x
    const drawnBy = (help: boolean) => {
      const water = new Water(new THREE.Scene(), (across, along) => world.height(across, along))
      if (help) water.shore?.adopt(scoutShore(new World(settings), { x, s: 900 }))
      water.update(x, 900, 0)
      return water.film.geometry
    }
    const page = drawnBy(false)
    const helped = drawnBy(true)
    expect(page.drawRange.count).toBeGreaterThan(0)
    expect(helped.drawRange).toEqual(page.drawRange)
    expect(helped.getAttribute('position').array).toEqual(page.getAttribute('position').array)
  })

  test('paints the same road condition as the page does, and lets go of it after use', () => {
    const settings = { ...defaults, seed: 918 }
    const { bed } = new World(settings)
    const page = new ConditionWindow()
    const first = page.cover(bed, 900)
    const helped = new ConditionWindow()
    const baked = structuredClone(new ConditionWindow().bake(new World(settings).bed, 900))
    helped.adopt(baked)
    baked.data[5] = (baked.data[5] ?? 0) ^ 255
    expect(helped.cover(bed, 900)).toEqual(first)
    expect(helped.data).toEqual(baked.data)
    helped.data[5] = page.data[5] ?? 0
    expect(helped.data).toEqual(page.data)
    expect(helped.cover(bed, 960)).toEqual(page.cover(bed, 960))
    expect(helped.data).toEqual(page.data)
    const elsewhere = new ConditionWindow()
    elsewhere.adopt(baked)
    const there = new ConditionWindow()
    there.cover(bed, 5000)
    elsewhere.cover(bed, 5000)
    expect(elsewhere.data).toEqual(there.data)
  })

  test('plans the tiles and far ground around the car', () => {
    const plan = primedGround('high', 0, 1000, -Infinity)
    expect(plan.tiles).toContain(Math.floor(1000 / groundLayout.tileLength))
    expect(plan.nodes.length).toBeGreaterThan(0)
  })

  test('hands each shape over once and only for the world it was asked for', () => {
    const { link, sent } = heldLink()
    const scout = new GroundScout(link)
    scout.send(defaults, { tiles: [1, 2], nodes: [] }, base, light)
    expect(sent).toHaveLength(1)
    expect(scout.expects(tileKey(1), defaults)).toBe(true)
    expect(scout.expects(tileKey(9), defaults)).toBe(false)
    answer(link, tileKey(1))
    expect(scout.expects(tileKey(1), defaults)).toBe(false)
    const other = { ...defaults, seed: defaults.seed + 1 }
    expect(scout.take(tileKey(1), other)).toBeNull()
    expect(scout.expects(tileKey(2), other)).toBe(false)
    expect(scout.take(tileKey(1), defaults)?.index?.count).toBe(3)
    expect(scout.take(tileKey(1), defaults)).toBeNull()
  })

  test('stops waiting for a worker that has gone quiet', () => {
    let now = 5
    const { link } = heldLink()
    const scout = new GroundScout(link, () => now)
    scout.send(defaults, { tiles: [1, 2], nodes: [] }, base, light)
    expect(scout.expects(tileKey(1), defaults)).toBe(true)
    now += scoutPace.patience - 1
    expect(scout.expects(tileKey(1), defaults)).toBe(true)
    answer(link, tileKey(2))
    now += scoutPace.patience
    expect(scout.expects(tileKey(1), defaults)).toBe(false)
    expect(link.ended).toBe(1)
    expect(scout.take(tileKey(2), defaults)).not.toBeNull()
  })

  test('gives up at once when the worker fails and closes one that arrives late', async () => {
    const { link } = heldLink()
    const failed = new GroundScout(link)
    failed.send(defaults, { tiles: [1], nodes: [] }, base, light)
    link.onerror?.call(link as unknown as Worker, {} as ErrorEvent)
    expect(failed.expects(tileKey(1), defaults)).toBe(false)
    const late = heldLink()
    const left = new GroundScout(Promise.resolve(late.link))
    left.dispose()
    await Promise.resolve()
    expect(late.link.ended).toBe(1)
    expect(late.sent).toHaveLength(0)
  })
})
