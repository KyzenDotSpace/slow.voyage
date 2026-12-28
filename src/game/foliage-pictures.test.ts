import { afterAll, afterEach, beforeAll, expect, jest, test } from 'bun:test'
import * as THREE from 'three'
import {
  atlasShift,
  barkMoss,
  boleHeight,
  boleLayout,
  boleVertex,
  cardRows,
  Foliage,
  layCardRows,
  leafGrade,
  pictureWait,
} from './foliage'
import { landscapeIds, landscapeProfiles } from './landscapes'
import { stepFrom } from './tree-cards'

const requested: string[] = []
const stubbed = ['document', 'Image'] as const
const saved = new Map(
  stubbed.filter((key) => key in globalThis).map((key) => [key, Reflect.get(globalThis, key)]),
)

class StubImage {
  addEventListener() {}
  removeEventListener() {}
  set src(url: string) {
    requested.push(url)
  }
}

const context = new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4) }) })

beforeAll(() => {
  Object.assign(globalThis, {
    Image: StubImage,
    document: {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
      createElementNS: () => new StubImage(),
    },
  })
})

afterAll(() => {
  for (const key of stubbed)
    if (saved.has(key)) Reflect.set(globalThis, key, saved.get(key))
    else Reflect.deleteProperty(globalThis, key)
})

afterEach(() => {
  jest.useRealTimers()
})

test('a landscape without its own tree pictures still fetches the stock trees', () => {
  const bare = landscapeIds.filter((id) => !landscapeProfiles[id].trees)
  expect(bare.length).toBeGreaterThan(0)
  for (const id of bare) {
    requested.length = 0
    new Foliage('summer').use(landscapeProfiles[id].trees)
    expect(requested.length).toBeGreaterThan(0)
  }
})

test('every tree card attribute covers every vertex and the bounds leave room for a lifted crown', () => {
  const foliage = new Foliage('summer')
  for (const geometry of [...foliage.treeGeometries, ...foliage.winterShrubGeometries]) {
    const vertices = geometry.getAttribute('position').count
    for (const attribute of Object.values(geometry.attributes))
      expect(attribute.count).toBe(vertices)
    const position = geometry.getAttribute('position')
    let top = Number.NEGATIVE_INFINITY
    for (let index = 0; index < position.count; index++) top = Math.max(top, position.getY(index))
    expect(geometry.boundingBox?.max.y ?? 0).toBeCloseTo(top + boleLayout.ceiling, 6)
  }
  for (const [variant, distant] of foliage.distantTreeGeometries.entries()) {
    const full = foliage.treeGeometries[variant]
    expect(distant.drawRange.count).toBeLessThanOrEqual(full?.index?.count ?? 0)
    expect(distant.drawRange.count % 6).toBe(0)
  }
})

test('only landscapes that ask for tall trunks lift their crowns, and never past the padded bounds', () => {
  for (const id of landscapeIds) {
    const foliage = new Foliage('summer')
    foliage.use(landscapeProfiles[id].trees, landscapeProfiles[id].boles)
    expect(foliage.lift.value).toBe(landscapeProfiles[id].boles ?? 0)
    expect(foliage.lift.value).toBeLessThanOrEqual(boleLayout.ceiling)
  }
  expect(landscapeProfiles.forest.boles).toBeGreaterThan(0.3)
})

test('green moss on a trunk below its crown takes the bark shading, not the leaf grade', () => {
  const foliage = new Foliage('summer')
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms
  foliage.treeMaterial.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(shader.vertexShader).toContain('varying float foliageBole;')
  expect(shader.vertexShader).toMatch(
    /foliageBole = dot\(cluster, cluster\) < 0\.5 \? boleBase : 0\.0;/,
  )
  expect(shader.fragmentShader).toContain('varying float foliageBole;')
  const moss = shader.fragmentShader.indexOf('float foliageMoss')
  const cut = shader.fragmentShader.indexOf('foliageLeaf *= 1.0 - foliageMoss;')
  const graded = shader.fragmentShader.indexOf('diffuseColor.rgb = mix(foliageBark, foliageGraded')
  expect(moss).toBeGreaterThan(0)
  expect(cut).toBeGreaterThan(moss)
  expect(graded).toBeGreaterThan(cut)
  expect(shader.fragmentShader).toContain('foliageBole > 0.0 ?')
  expect(barkMoss.fade).toBeLessThan(1)
  expect(leafGrade.root).toBeLessThan(0.5)
})

test('a new landscape keeps its old tree atlas until its own pictures arrive, and paints anyway after a short wait', () => {
  jest.useFakeTimers()
  const own = landscapeIds.find((id) => landscapeProfiles[id].trees)
  if (!own) throw new Error('No landscape has its own tree pictures')
  const foliage = new Foliage('summer')
  let painted = 0
  const paint = foliage.update.bind(foliage)
  foliage.update = (season) => {
    painted++
    paint(season)
  }
  foliage.repaint('summer')
  expect(painted).toBe(1)
  expect(foliage.stale).toBe(false)
  foliage.use(landscapeProfiles[own].trees)
  expect(foliage.loading).toBe(true)
  foliage.repaint('summer')
  expect(painted).toBe(1)
  expect(foliage.stale).toBe(true)
  jest.advanceTimersByTime(pictureWait - 1)
  expect(painted).toBe(1)
  jest.advanceTimersByTime(1)
  expect(painted).toBe(2)
  expect(foliage.stale).toBe(false)
  foliage.dispose()
})

test('far trees share one light card and far bushes keep five of their eight', () => {
  const foliage = new Foliage('summer')
  expect(foliage.treeGeometries.map((geometry) => geometry.index?.count)).toEqual([
    216, 228, 84, 84, 228, 180,
  ])
  for (const shrub of foliage.treeGeometries.slice(2, 4)) expect(shrub.userData.leaves).toBe(48)
  layCardRows(foliage.farCard, cardRows([0.390625, 0.234375, 0.1171875, 0.2734375], 0.45))
  expect(foliage.farCard.drawRange.count).toBe(54)
  for (const variant of [0, 1, 4, 5]) {
    expect(foliage.farPlant(variant, false)).toEqual({
      geometry: foliage.farCard,
      tile: atlasShift(variant) as [number, number],
      low: false,
      from: stepFrom(variant),
    })
  }
  for (const variant of [2, 3]) {
    const { geometry, tile, low, from } = foliage.farPlant(variant, false)
    expect(geometry.index?.count).toBe(30)
    expect(geometry.getAttribute('position').count).toBe(20)
    expect(tile).toBeUndefined()
    expect(low).toBe(true)
    expect(from).toBe(stepFrom(variant))
    expect(foliage.farPlant(variant, true).from).toBeUndefined()
    expect(foliage.farPlant(variant, true).geometry).toBe(foliage.farCard)
  }
  foliage.dispose()
})

test('a far card bends its trunk exactly where the full tree does', () => {
  const lift = 0.45
  for (const bases of [
    [0.39, 0.234, 0.117, 0.273],
    [0.62, 0.5, 0.1, 0.8],
  ]) {
    const rows = cardRows(bases, lift)
    for (const base of bases) {
      const place = (row: number) =>
        boleHeight(boleVertex(row / boleLayout.segments, base), base, lift)
      for (let row = 0; row <= boleLayout.segments; row++) {
        const upper = rows.find((kept) => kept >= row) ?? 0
        const lower = rows.filter((kept) => kept <= row).at(-1) ?? 0
        const from = boleVertex(lower / boleLayout.segments, base)
        const to = boleVertex(upper / boleLayout.segments, base)
        const share =
          to > from ? (boleVertex(row / boleLayout.segments, base) - from) / (to - from) : 0
        expect(place(lower) + (place(upper) - place(lower)) * share).toBeCloseTo(place(row), 9)
      }
    }
  }
})

test('the far card covers the same three upright pictures as the full tree', () => {
  const foliage = new Foliage('summer')
  const area = (geometry: THREE.BufferGeometry, count: number) => {
    const position = geometry.getAttribute('position')
    const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const
    const facing = new THREE.Vector3()
    let sum = 0
    for (let at = 0; at < count; at += 3) {
      for (const [offset, point] of corner.entries())
        point.fromBufferAttribute(position, geometry.index?.getX(at + offset) ?? 0)
      facing.crossVectors(corner[1].sub(corner[0]), corner[2].sub(corner[0]))
      sum += facing.length() / 2
    }
    return sum
  }
  expect(area(foliage.farCard, foliage.farCard.drawRange.count)).toBeCloseTo(3, 6)
  expect(area(foliage.treeGeometries[0] as THREE.BufferGeometry, 108)).toBeCloseTo(3, 6)
  foliage.dispose()
})

test('a winter bush shows its whole picture down to the ground, and only summer and autumn cut a hem', () => {
  const { trees } = landscapeProfiles.forest
  const leafed = trees?.bush?.leafed
  if (!leafed) throw new Error('The forest has its own picture of a bush')
  const cuts = (['summer', 'autumn', 'winter'] as const).map((season) => {
    const foliage = new Foliage(season)
    foliage.use(trees)
    const own = Reflect.get(foliage, 'own') as Map<string, object>
    own.set(leafed, new StubImage())
    let mode = ''
    let strands = 0
    const recorder = new Proxy(
      {},
      {
        get: (_, key) => () => {
          if (key === 'restore') mode = ''
          if (key === 'quadraticCurveTo' && mode === 'destination-out') strands++
          return { data: new Uint8ClampedArray(4) }
        },
        set: (_, key, value) => {
          if (key === 'globalCompositeOperation') mode = value
          return true
        },
      },
    )
    Object.assign(foliage.canvas, { getContext: () => recorder })
    foliage.update(season)
    return strands
  })
  expect(cuts[0]).toBeGreaterThan(20)
  expect(cuts[1]).toBe(cuts[0] ?? 0)
  expect(cuts[2]).toBe(0)
  for (const geometry of new Foliage('winter').winterShrubGeometries) {
    const uv = geometry.getAttribute('uv')
    const rows = Array.from({ length: uv.count }, (_, at) => uv.getY(at) * 3)
    expect(Math.min(...rows)).toBeCloseTo(1, 6)
  }
})
