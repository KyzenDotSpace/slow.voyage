import * as THREE from 'three'
import { sunOffset } from './atmosphere'
import { prepareGarages } from './garages'
import type { Landscape } from './landscapes'
import { originAlong, worldZ } from './origin'
import { uploads } from './upload-desk'
import type { World } from './world'

export const terrainLightLayout = {
  texels: 384,
  step: 16,
  cell: 32,
  grid: 1024,
  sky: {
    straight: [1, 2, 3, 5, 8, 12, 18, 27, 41, 62],
    diagonal: [1, 2, 3, 4, 6, 9, 13, 19, 29, 44],
  },
  sun: { reach: 3000, growth: 0.06, edge: 1.5, slack: 0.1 },
  least: { sky: 0.5, sun: 0.25 },
  near: 1000,
  refine: 1300,
  fade: [2560, 2800],
  settle: 1.5,
  patience: 400,
  deck: 16,
} as const

const { texels, step, cell, grid } = terrainLightLayout
const tiles = texels / cell
const cells = grid / cell
const tileSpan = cell * step
export const lightSpan = texels * step
const coarseLine = cell / 2 + 1
const mask = grid - 1

const unbaked = 0
const coarse = 1
const fine = 2

const shaded: ReadonlySet<Landscape> = new Set<Landscape>([
  'alpine',
  'fjord',
  'canyon',
  'highlands',
  'desert',
])

export function shadesItself(landscape: Landscape) {
  return shaded.has(landscape)
}

export interface LandSource {
  height(x: number, s: number): number
  ready?(from: number, to: number, deadline: number): boolean
}

export interface BakedLight {
  x: number
  s: number
  course: string
  angle: number
  pixels: Uint8Array<ArrayBuffer>
  heights: Float32Array<ArrayBuffer>
  horizons: Float32Array<ArrayBuffer>
  cellColumns: Int32Array<ArrayBuffer>
  cellRows: Int32Array<ArrayBuffer>
  cellLevels: Uint8Array<ArrayBuffer>
  tileColumns: Int32Array<ArrayBuffer>
  tileRows: Int32Array<ArrayBuffer>
  tileLevels: Uint8Array<ArrayBuffer>
}

export function worldLand(world: World): LandSource {
  return {
    height(x, s) {
      const height = world.height(x, s)
      return Math.abs(x - world.lateral(s).x) <= terrainLightLayout.deck
        ? Math.max(height, world.road(s).y)
        : height
    },
    ready: (from, to, deadline) => prepareGarages(world, from, to, deadline),
  }
}

function lightTexture() {
  const texture = new THREE.DataTexture(
    new Uint8Array(texels * texels * 2).fill(255),
    texels,
    texels,
    THREE.RGFormat,
    THREE.UnsignedByteType,
  )
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  texture.clone = () => texture
  return texture
}

const rangeStride = 4

export const terrainLightMap = { value: lightTexture() }
export const terrainLightFrame = { value: new Float32Array(4) }

function wrapped(value: number, span: number) {
  return ((value % span) + span) % span
}

export function lightTexel(x: number, z: number, along = originAlong()) {
  return {
    column: wrapped(x, lightSpan) / step,
    row: wrapped(wrapped(along, lightSpan) - z, lightSpan) / step,
  }
}

export function texelPlace(
  column: number,
  row: number,
  near: { x: number; z: number },
  along = originAlong(),
) {
  const s = along - near.z
  const nearest = (value: number, centre: number) =>
    value + Math.round((centre - value) / lightSpan) * lightSpan
  return { x: nearest(column * step, near.x), z: along - nearest(row * step, s) }
}

function sunAngle(height: number) {
  return Math.atan2(height, Math.hypot(sunOffset.x, sunOffset.z))
}

interface SkyStep {
  east: number
  north: number
  share: number
}

const skySteps: SkyStep[][] = [-1, 0, 1].flatMap((north) =>
  [-1, 0, 1]
    .filter((east) => east || north)
    .map((east) =>
      (east && north ? terrainLightLayout.sky.diagonal : terrainLightLayout.sky.straight).map(
        (count) => ({
          east: east * count,
          north: north * count,
          share: 1 / (count * step * Math.hypot(east, north)),
        }),
      ),
    ),
)

const sunSteps = (() => {
  const run = Math.hypot(sunOffset.x, sunOffset.z)
  const list: { east: number; north: number; weights: number[]; share: number }[] = []
  const { reach, growth } = terrainLightLayout.sun
  for (let distance: number = step; ; distance += Math.max(step, distance * growth)) {
    const at = Math.min(distance, reach)
    const x = ((sunOffset.x / run) * at) / step
    const s = ((-sunOffset.z / run) * at) / step
    const east = Math.floor(x)
    const north = Math.floor(s)
    const u = x - east
    const v = s - north
    list.push({
      east,
      north,
      weights: [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v],
      share: 1 / at,
    })
    if (at >= reach) return list
  }
})()

const neededCells = (() => {
  const found = new Map<string, { column: number; row: number; near: boolean }>()
  const need = (east: number, north: number, near: boolean) => {
    for (const x of [0, cell])
      for (const s of [0, cell]) {
        const column = Math.floor((x + east) / cell)
        const row = Math.floor((s + north) / cell)
        const key = `${column}/${row}`
        found.set(key, { column, row, near: near || found.get(key)?.near === true })
      }
  }
  need(0, 0, true)
  for (const way of skySteps) for (const { east, north } of way) need(east, north, true)
  for (const { east, north, share } of sunSteps)
    for (const x of [0, 1])
      for (const s of [0, 1]) need(east + x, north + s, 1 / share <= terrainLightLayout.near)
  return [...found.values()]
})()

function spread(source: Float32Array, put: (column: number, row: number, value: number) => void) {
  for (let row = 0; row < cell; row++) {
    const near = (row >> 1) * coarseLine
    const far = ((row + 1) >> 1) * coarseLine
    for (let column = 0; column < cell; column++) {
      const left = column >> 1
      const right = (column + 1) >> 1
      put(
        column,
        row,
        ((source[near + left] as number) +
          (source[near + right] as number) +
          (source[far + left] as number) +
          (source[far + right] as number)) /
          4,
      )
    }
  }
}

export class TerrainLight {
  counts = { heights: 0, sky: 0, sun: 0, sunPasses: 0 }
  strength = 0
  covered = false
  private pixels: Uint8Array
  private whole = true
  private era = 0
  private heights: Float32Array<ArrayBuffer> = new Float32Array(0)
  private horizons: Float32Array<ArrayBuffer> = new Float32Array(0)
  private cellColumns = new Int32Array(cells * cells)
  private cellRows = new Int32Array(cells * cells)
  private cellLevels = new Uint8Array(cells * cells)
  private tileColumns = new Int32Array(tiles * tiles)
  private tileRows = new Int32Array(tiles * tiles)
  private tileLevels = new Uint8Array(tiles * tiles)
  private samples = new Float32Array(coarseLine * coarseLine)
  private openings = new Float32Array(cell * cell)
  private rises = new Float32Array(cell * cell)
  private first = { column: Number.NaN, row: Number.NaN }
  private x = 0
  private s = 0
  private sunHeight = 110
  private bakedAngle = Number.NaN
  private low = 0
  private high = 1
  private lowRise = 0
  private highRise = 1
  private course = ''
  private active = false
  private deadline = 0
  private primed = 0
  private lastTime = Number.NaN
  private baking: { slot: number; steps: Generator<undefined, void, undefined> } | null = null

  constructor(
    private source: LandSource,
    private texture: THREE.DataTexture = terrainLightMap.value,
    private frame: Float32Array = terrainLightFrame.value,
  ) {
    this.pixels = texture.image.data as Uint8Array
    this.pixels.fill(255)
    this.texture.onUpdate = () => {
      this.whole = false
      this.era = uploads.era
    }
    this.send()
    this.frame.fill(0)
    this.aimSun()
  }

  clear() {
    this.cellLevels.fill(unbaked)
    this.first.column = this.first.row = Number.NaN
    this.forget()
    this.write()
  }

  private forget() {
    this.tileLevels.fill(unbaked)
    this.baking = null
    this.covered = false
    this.strength = 0
    this.primed = 0
  }

  setSun(height: number) {
    this.sunHeight = height
    const slack = THREE.MathUtils.degToRad(terrainLightLayout.sun.slack)
    if (Math.abs(sunAngle(height) - this.bakedAngle) < slack) return false
    this.aimSun()
    if (!this.horizons.length) return false
    this.shineAll()
    return true
  }

  private shineAll() {
    for (let slot = 0; slot < tiles * tiles; slot++) {
      if (this.tileLevels[slot] === unbaked) continue
      const start = this.tileStart(slot)
      for (let row = 0; row < cell; row++)
        for (let column = 0; column < cell; column++) this.shine(start + row * texels + column)
    }
    this.counts.sunPasses++
    this.send()
  }

  private send(slot = -1) {
    const { texture } = this
    if (slot < 0 || this.era !== uploads.era) this.whole = true
    if (this.whole) texture.clearUpdateRanges()
    else {
      const start = this.tileStart(slot)
      for (let row = 0; row < cell; row++)
        texture.addUpdateRange((start + row * texels) * rangeStride, cell * rangeStride)
    }
    texture.needsUpdate = true
  }

  private aimSun() {
    const half = THREE.MathUtils.degToRad(terrainLightLayout.sun.edge / 2)
    this.bakedAngle = sunAngle(this.sunHeight)
    this.low = this.bakedAngle - half
    this.high = this.bakedAngle + half
    this.lowRise = Math.tan(this.low)
    this.highRise = Math.tan(this.high)
  }

  private shine(texel: number) {
    const rise = this.horizons[texel] as number
    this.counts.sun++
    this.pixels[texel * 2 + 1] =
      rise <= this.lowRise
        ? 255
        : rise >= this.highRise
          ? 0
          : Math.round(255 * (1 - THREE.MathUtils.smoothstep(Math.atan(rise), this.low, this.high)))
  }

  private tileStart(slot: number) {
    return Math.floor(slot / tiles) * cell * texels + (slot % tiles) * cell
  }

  follow(x: number, s: number, course: string, active: boolean) {
    if (course !== this.course || active !== this.active) {
      this.course = course
      this.active = active
      this.clear()
    }
    this.x = x
    this.s = s
    if (!active) return
    if (!this.heights.length) {
      this.heights = new Float32Array(grid * grid)
      this.horizons = new Float32Array(texels * texels)
    }
    const column = Math.round(x / tileSpan) - tiles / 2
    const row = Math.round(s / tileSpan) - tiles / 2
    if (column === this.first.column && row === this.first.row) return
    const jumped = !(
      Math.abs(column - this.first.column) < tiles / 2 && Math.abs(row - this.first.row) < tiles / 2
    )
    this.first.column = column
    this.first.row = row
    if (jumped) this.forget()
    for (let north = row; north < row + tiles; north++)
      for (let east = column; east < column + tiles; east++) {
        const slot = wrapped(north, tiles) * tiles + wrapped(east, tiles)
        if (this.tileColumns[slot] === east && this.tileRows[slot] === north) continue
        this.tileColumns[slot] = east
        this.tileRows[slot] = north
        this.tileLevels[slot] = unbaked
        if (this.baking?.slot === slot) this.baking = null
        const start = this.tileStart(slot)
        for (let line = 0; line < cell; line++) {
          const at = (start + line * texels) * 2
          this.pixels.fill(255, at, at + cell * 2)
        }
        this.send(slot)
      }
  }

  advance(time: number) {
    const elapsed = Math.min(0.1, Math.max(0, time - this.lastTime || 0))
    this.lastTime = time
    if (this.covered)
      this.strength = Math.min(1, this.strength + elapsed / terrainLightLayout.settle)
    this.write()
  }

  private write() {
    this.frame[0] = this.x
    this.frame[1] = worldZ(this.s)
    this.frame[2] = this.strength
    this.frame[3] = wrapped(originAlong(), lightSpan)
  }

  private distance(slot: number) {
    return Math.hypot(
      ((this.tileColumns[slot] as number) + 0.5) * tileSpan - this.x,
      ((this.tileRows[slot] as number) + 0.5) * tileSpan - this.s,
    )
  }

  private next() {
    let chosen = -1
    let least = Number.POSITIVE_INFINITY
    for (let slot = 0; slot < tiles * tiles; slot++) {
      const held = this.tileLevels[slot] as number
      if (held === fine) continue
      const distance = this.distance(slot)
      if (held === coarse && distance > terrainLightLayout.refine) continue
      const wait = held === coarse ? distance + lightSpan * 2 : distance
      if (wait >= least) continue
      chosen = slot
      least = wait
    }
    if (chosen < 0) return null
    return { slot: chosen, steps: this.bake(chosen, (this.tileLevels[chosen] as number) + 1) }
  }

  work(deadline: number) {
    if (!this.active || !Number.isFinite(this.first.column)) return true
    this.deadline = deadline
    for (;;) {
      this.baking ??= this.next()
      if (!this.baking) return true
      if (this.baking.steps.next().done) this.baking = null
      if (performance.now() >= deadline) return false
    }
  }

  baked(): BakedLight {
    const { x, s, course, heights, horizons, cellColumns, cellRows, cellLevels } = this
    const { tileColumns, tileRows, tileLevels } = this
    return {
      x,
      s,
      course,
      angle: this.bakedAngle,
      pixels: this.pixels.slice(),
      heights,
      horizons,
      cellColumns,
      cellRows,
      cellLevels,
      tileColumns,
      tileRows,
      tileLevels,
    }
  }

  adopt(baked: BakedLight) {
    if (!this.active || this.baking || this.tileLevels.some((level) => level !== unbaked)) return
    if (baked.x !== this.x || baked.s !== this.s || baked.course !== this.course) return
    this.heights = baked.heights
    this.horizons = baked.horizons
    this.cellColumns = baked.cellColumns
    this.cellRows = baked.cellRows
    this.cellLevels = baked.cellLevels
    this.tileColumns = baked.tileColumns
    this.tileRows = baked.tileRows
    this.tileLevels = baked.tileLevels
    this.pixels.set(baked.pixels)
    this.send()
    this.covered = !this.tileLevels.includes(unbaked)
    if (baked.angle !== this.bakedAngle) this.shineAll()
  }

  prime(deadline: number) {
    if (!this.active) return true
    const began = performance.now()
    while (!this.covered && performance.now() < deadline) this.work(performance.now())
    this.primed += performance.now() - began
    if (!this.covered) return this.primed >= terrainLightLayout.patience
    this.strength = 1
    this.write()
    return true
  }

  private *survey(
    column: number,
    row: number,
    level: number,
  ): Generator<undefined, void, undefined> {
    const slot = (row & (cells - 1)) * cells + (column & (cells - 1))
    const same = this.cellColumns[slot] === column && this.cellRows[slot] === row
    const held = same ? (this.cellLevels[slot] as number) : unbaked
    if (held >= level) return
    const left = column * cell
    const near = row * cell
    if (this.source.ready)
      while (!this.source.ready(near * step, (near + cell) * step, this.deadline)) yield
    this.cellColumns[slot] = column
    this.cellRows[slot] = row
    this.cellLevels[slot] = held
    const { heights } = this
    if (level === coarse) {
      for (let north = 0; north < coarseLine; north++) {
        for (let east = 0; east < coarseLine; east++) {
          this.samples[north * coarseLine + east] = this.source.height(
            (left + east * 2) * step,
            (near + north * 2) * step,
          )
          this.counts.heights++
        }
        yield
      }
      spread(this.samples, (east, north, value) => {
        heights[((near + north) & mask) * grid + ((left + east) & mask)] = value
      })
    } else {
      for (let north = 0; north < cell; north++) {
        for (let east = 0; east < cell; east++) {
          if (held === coarse && !(north & 1) && !(east & 1)) continue
          heights[((near + north) & mask) * grid + ((left + east) & mask)] = this.source.height(
            (left + east) * step,
            (near + north) * step,
          )
          this.counts.heights++
        }
        yield
      }
    }
    this.cellLevels[slot] = level
  }

  private openAt(column: number, row: number) {
    const { heights } = this
    const ground = heights[(row & mask) * grid + (column & mask)] as number
    let open = 0
    for (const way of skySteps) {
      let rise = 0
      for (const { east, north, share } of way) {
        const slope =
          ((heights[((row + north) & mask) * grid + ((column + east) & mask)] as number) - ground) *
          share
        if (slope > rise) rise = slope
      }
      open += 1 / (1 + rise * rise)
    }
    this.counts.sky++
    return open / skySteps.length
  }

  private horizonAt(column: number, row: number) {
    const { heights } = this
    const ground = heights[(row & mask) * grid + (column & mask)] as number
    let rise = 0
    for (const { east, north, weights, share } of sunSteps) {
      const near = ((row + north) & mask) * grid
      const far = ((row + north + 1) & mask) * grid
      const left = (column + east) & mask
      const right = (column + east + 1) & mask
      const slope =
        ((heights[near + left] as number) * (weights[0] as number) +
          (heights[near + right] as number) * (weights[1] as number) +
          (heights[far + left] as number) * (weights[2] as number) +
          (heights[far + right] as number) * (weights[3] as number) -
          ground) *
        share
      if (slope > rise) rise = slope
    }
    return rise
  }

  private *bake(slot: number, level: number): Generator<undefined, void, undefined> {
    const column = this.tileColumns[slot] as number
    const row = this.tileRows[slot] as number
    for (const need of neededCells)
      yield* this.survey(
        column + need.column,
        row + need.row,
        level === fine && need.near ? fine : coarse,
      )
    const { openings, rises } = this
    const left = column * cell
    const near = row * cell
    if (level === fine) {
      for (let north = 0; north < cell; north++) {
        for (let east = 0; east < cell; east++) {
          openings[north * cell + east] = this.openAt(left + east, near + north)
          rises[north * cell + east] = this.horizonAt(left + east, near + north)
        }
        yield
      }
    } else {
      const sky = new Float32Array(coarseLine * coarseLine)
      const sun = new Float32Array(coarseLine * coarseLine)
      for (let north = 0; north < coarseLine; north++) {
        for (let east = 0; east < coarseLine; east++) {
          sky[north * coarseLine + east] = this.openAt(left + east * 2, near + north * 2)
          sun[north * coarseLine + east] = this.horizonAt(left + east * 2, near + north * 2)
        }
        yield
      }
      spread(sky, (east, north, value) => {
        openings[north * cell + east] = value
      })
      spread(sun, (east, north, value) => {
        rises[north * cell + east] = value
      })
    }
    const start = this.tileStart(slot)
    for (let north = 0; north < cell; north++)
      for (let east = 0; east < cell; east++) {
        const texel = start + north * texels + east
        this.horizons[texel] = rises[north * cell + east] as number
        this.pixels[texel * 2] = Math.round((openings[north * cell + east] as number) * 255)
        this.shine(texel)
      }
    this.tileLevels[slot] = level
    this.send(slot)
    if (!this.covered) this.covered = !this.tileLevels.includes(unbaked)
  }

  lightAt(x: number, s: number) {
    const { column, row } = lightTexel(x, -s, 0)
    const texel = (Math.round(row) % texels) * texels + (Math.round(column) % texels)
    return {
      open: (this.pixels[texel * 2] as number) / 255,
      sun: (this.pixels[texel * 2 + 1] as number) / 255,
    }
  }
}

export const terrainLightShader = `uniform sampler2D terrainLightMap;
uniform vec4 terrainLightFrame;
vec2 terrainLightAt(vec3 viewPosition) {
  if (terrainLightFrame.z <= 0.0) return vec2(1.0);
  vec3 lightPlace = (viewPosition - viewMatrix[3].xyz) * mat3(viewMatrix);
  vec2 lightAway = abs(lightPlace.xz - terrainLightFrame.xy);
  float lightHeld = terrainLightFrame.z * (1.0 - smoothstep(${terrainLightLayout.fade[0].toFixed(1)}, ${terrainLightLayout.fade[1].toFixed(1)}, max(lightAway.x, lightAway.y)));
  vec2 lightTexel = vec2(lightPlace.x, terrainLightFrame.w - lightPlace.z) / ${lightSpan.toFixed(1)} + ${(0.5 / texels).toFixed(8)};
  vec2 lightBaked = mix(vec2(${terrainLightLayout.least.sky.toFixed(2)}, ${terrainLightLayout.least.sun.toFixed(2)}), vec2(1.0), textureLod(terrainLightMap, lightTexel, 0.0).rg);
  return mix(vec2(1.0), lightBaked, lightHeld);
}
`

const surfacePlace = 'vec3 geometryPosition = - vViewPosition;'
const sunShadow =
  /directLight\.color \*= (\( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*? : 1\.0);\s*#endif/

export function shadedLights(chunk: string) {
  if (chunk.includes('terrainLit') || !chunk.includes(surfacePlace) || !sunShadow.test(chunk))
    return chunk
  return chunk
    .replace(surfacePlace, `${surfacePlace}\nvec2 terrainLit = terrainLightAt( geometryPosition );`)
    .replace(
      sunShadow,
      `directLight.color *= min( terrainLit.y, $1 );
		#else
		directLight.color *= terrainLit.y;
		#endif`,
    )
}

export function shadedAmbient(chunk: string) {
  if (chunk.includes('terrainLit')) return chunk
  return `
#if defined( RE_IndirectDiffuse )
	irradiance *= terrainLit.x;
	iblIrradiance *= terrainLit.x;
#endif
#if defined( RE_IndirectSpecular )
	radiance *= terrainLit.x;
	clearcoatRadiance *= terrainLit.x;
#endif
${chunk}`
}

export function shadeTerrain() {
  const chunks = THREE.ShaderChunk
  if (chunks.lights_pars_begin.includes('terrainLightAt')) return
  chunks.lights_pars_begin = `${chunks.lights_pars_begin}\n${terrainLightShader}`
  chunks.lights_fragment_begin = shadedLights(chunks.lights_fragment_begin)
  chunks.lights_fragment_end = shadedAmbient(chunks.lights_fragment_end)
  Object.assign(THREE.UniformsLib.lights, { terrainLightMap, terrainLightFrame })
  for (const shader of Object.values(THREE.ShaderLib))
    if ('directionalLights' in shader.uniforms)
      Object.assign(shader.uniforms, { terrainLightMap, terrainLightFrame })
}
