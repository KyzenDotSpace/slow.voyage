import { afterAll, beforeAll, expect, test } from 'bun:test'
import * as THREE from 'three'
import { barkMoss, boleLayout, Foliage, leafGrade, pictureWait } from './foliage'
import { landscapeIds, landscapeProfiles } from './landscapes'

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

test('a new landscape keeps its old tree atlas until its own pictures arrive, and paints anyway after a short wait', async () => {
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
  await Bun.sleep(pictureWait + 50)
  expect(painted).toBe(2)
  expect(foliage.stale).toBe(false)
  foliage.dispose()
})
