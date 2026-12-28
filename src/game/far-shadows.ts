import * as THREE from 'three'
import type { AtmosphereProfile } from './atmosphere'
import type { Boulder } from './boulders'
import { BufferSwap, originAhead } from './buffer-swap'
import { instances } from './instances'
import { LoosePlaces } from './loose-places'
import { nextOrigin } from './origin'
import { shadowEdge } from './shadow-filter'
import type { Placing } from './shadow-places'
import type { House } from './shores'
import { StaticGroup } from './static-group'
import { finished, type Steps, sift } from './steps'
import { terrainLightFrame, terrainLightMap, terrainLightShader } from './terrain-light'
import { streamed } from './tree-pool'
import { uploads } from './upload-desk'

export const farShadowLook = {
  peak: 0.78,
  core: 0.45,
  stretch: 3,
  longest: 40,
  lift: 0.07,
  toward: 0.004,
  handover: [shadowEdge.from, shadowEdge.to],
  steepest: 0.5,
  farthest: [620, 800],
  levels: 2,
  tallEnough: 1.5,
  spacing: 0.4,
  cell: 16,
  turned: 0.02,
  faintest: 0.01,
  room: 49152,
  slack: 8192,
  slice: 2048,
  change: 300_000,
} as const

export interface Caster {
  x: number
  s: number
  ground: number
  slopeX: number
  slopeS: number
  width: number
  height: number
}

const stride = 7

export function shadowLength(height: number, cotangent: number) {
  return Math.min(height * Math.min(cotangent, farShadowLook.stretch), farShadowLook.longest)
}

export function shadowStrength(
  profile: Pick<AtmosphereProfile, 'sunlight' | 'sunHeight' | 'fill' | 'dim' | 'night'>,
  sunRise: number,
) {
  if (profile.sunlight <= 0 || profile.night > 0.5) return 0
  const direct = profile.sunlight * Math.max(0, sunRise)
  const strength = (farShadowLook.peak * direct * (1 - profile.dim)) / (direct + profile.fill)
  return strength < farShadowLook.faintest ? 0 : strength
}

function smooth(from: number, to: number, value: number) {
  const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return amount * amount * (3 - 2 * amount)
}

export function shadowFade(
  across: number,
  along: number,
  half: number,
  sunRise: number,
  climb = 0,
) {
  const { handover, steepest, farthest } = farShadowLook
  const slant = along * Math.max(steepest, sunRise) + climb * Math.sqrt(1 - sunRise * sunRise)
  const edge = Math.max(Math.abs(across), Math.abs(slant)) / half
  return (
    Math.min(1, Math.max(0, (edge - handover[0]) / (handover[1] - handover[0]))) *
    (1 - smooth(farthest[0], farthest[1], Math.hypot(across, along)))
  )
}

export function softEllipse(away: number) {
  return 1 - smooth(farShadowLook.core, 1, away)
}

export function softEllipseTexture(size = 64) {
  const pixels = new Uint8Array(size * size * 4)
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) {
      const across = ((column + 0.5) / size) * 2 - 1
      const along = ((row + 0.5) / size) * 2 - 1
      pixels.fill(
        Math.round(255 * softEllipse(Math.hypot(across, along))),
        (row * size + column) * 4,
        (row * size + column + 1) * 4,
      )
    }
  const texture = new THREE.DataTexture(pixels, size, size)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export const casterSlices = { spaced: 60, housed: 12 }

export function spacedCasters(casters: readonly Caster[]) {
  return finished(spacedSteps(casters))
}

export function spacedSteps(casters: readonly Caster[]): Steps<Caster[]> {
  const { cell, spacing } = farShadowLook
  const cells = new Map<number, Caster[]>()
  const key = (column: number, row: number) => column * 65536 + row
  const apart = (caster: Caster) => {
    const column = Math.floor(caster.x / cell)
    const row = Math.floor(caster.s / cell)
    for (let x = column - 1; x <= column + 1; x++)
      for (let s = row - 1; s <= row + 1; s++)
        for (const other of cells.get(key(x, s)) ?? [])
          if (
            Math.hypot(other.x - caster.x, other.s - caster.s) <
            (other.width + caster.width) * spacing
          )
            return false
    const home = cells.get(key(column, row))
    if (home) home.push(caster)
    else cells.set(key(column, row), [caster])
    return true
  }
  return sift(casters, apart, casterSlices.spaced)
}

export function groundCaster(
  { x, s, width, height }: { x: number; s: number; width: number; height: number },
  ground: number,
  normal: { x: number; y: number; z: number },
): Caster {
  return {
    x,
    s,
    ground,
    slopeX: -normal.x / normal.y,
    slopeS: normal.z / normal.y,
    width,
    height,
  }
}

export function plantCasters(plants: readonly Boulder[]): Caster[] {
  return plants.flatMap((plant) =>
    plant.rise < farShadowLook.tallEnough
      ? []
      : [
          {
            x: plant.x,
            s: plant.s,
            ground: plant.ground ?? 0,
            slopeX: plant.slopeX ?? 0,
            slopeS: plant.slopeS ?? 0,
            width: plant.size,
            height: plant.rise,
          },
        ],
  )
}

export function houseCasters(
  houses: readonly House[],
  surface: (x: number, s: number) => { height: number; slopeX: number; slopeS: number },
): Caster[] {
  return finished(houseSteps(houses, surface))
}

export function* houseSteps(
  houses: readonly House[],
  surface: (x: number, s: number) => { height: number; slopeX: number; slopeS: number },
): Steps<Caster[]> {
  const casters: Caster[] = []
  for (const [index, house] of houses.entries()) {
    if (index && index % casterSlices.housed === 0) yield
    const { height, slopeX, slopeS } = surface(house.x, house.s)
    casters.push({
      x: house.x,
      s: house.s,
      ground: height,
      slopeX,
      slopeS,
      width: Math.max(house.width, house.depth),
      height: Math.max(0, house.base - height) + house.height,
    })
  }
  return casters
}

export function packCasters(casters: readonly Caster[]) {
  const packed = new Float64Array(casters.length * stride)
  let at = 0
  for (const caster of casters) {
    packed[at++] = caster.x
    packed[at++] = caster.s
    packed[at++] = caster.ground
    packed[at++] = caster.slopeX
    packed[at++] = caster.slopeS
    packed[at++] = caster.width
    packed[at++] = caster.height
  }
  return packed
}

const countOf = (tile: Float64Array) => tile.length / stride

function layShadows(
  matrices: ArrayLike<number> & { [index: number]: number },
  start: number,
  casters: Float64Array,
  awayX: number,
  awayZ: number,
  cotangent: number,
  anchor: number,
) {
  let at = start * 16
  for (let from = 0; from < casters.length; from += stride) {
    const slopeX = casters[from + 3] ?? 0
    const slopeZ = -(casters[from + 4] ?? 0)
    const side = (casters[from + 5] ?? 0) / 2
    const reach = shadowLength(casters[from + 6] ?? 0, cotangent) / 2
    matrices[at] = awayZ * side
    matrices[at + 1] = (slopeX * awayZ - slopeZ * awayX) * side
    matrices[at + 2] = -awayX * side
    matrices[at + 3] = 0
    matrices[at + 4] = -slopeX
    matrices[at + 5] = 1
    matrices[at + 6] = -slopeZ
    matrices[at + 7] = 0
    const climb = (slopeX * awayX + slopeZ * awayZ) * reach
    matrices[at + 8] = awayX * reach
    matrices[at + 9] = climb
    matrices[at + 10] = awayZ * reach
    matrices[at + 11] = 0
    matrices[at + 12] = (casters[from] ?? 0) + awayX * reach
    matrices[at + 13] = (casters[from + 2] ?? 0) + farShadowLook.lift + climb
    matrices[at + 14] = anchor - (casters[from + 1] ?? 0) + awayZ * reach
    matrices[at + 15] = 1
    at += 16
  }
}

interface ShadeUniforms {
  shadeSun: { value: THREE.Vector4 }
  shadeCentre: { value: THREE.Vector4 }
  shadeLevel: { value: THREE.Vector2 }
}

const decimal = (value: number) => value.toFixed(4)

const shadeIdle = `vec3 shadeWide = instanceMatrix[0].xyz;
  vec3 shadeLong = instanceMatrix[2].xyz;
  vec3 shadeMiddle = instanceMatrix[3].xyz;
  vec2 shadeFrom = shadeMiddle.xz - shadeCentre.xy;
  vec2 shadeSide = vec2(-shadeSun.y, shadeSun.x);
  float shadeAcross = abs(dot(shadeFrom, shadeSide)) + abs(dot(shadeWide.xz, shadeSide)) + abs(dot(shadeLong.xz, shadeSide));
  float shadeSlant = abs(dot(shadeFrom, shadeSun.xy) * shadeSun.z + (shadeMiddle.y - shadeLevel.x) * shadeLevel.y) + abs(dot(shadeWide.xz, shadeSun.xy) * shadeSun.z + shadeWide.y * shadeLevel.y) + abs(dot(shadeLong.xz, shadeSun.xy) * shadeSun.z + shadeLong.y * shadeLevel.y);
  float shadeNearest = length(shadeFrom) - length(shadeWide.xz) - length(shadeLong.xz);
  bool shadeUnseen = max(shadeAcross, shadeSlant) < shadeCentre.z * ${decimal(farShadowLook.handover[0])} || shadeNearest > ${decimal(farShadowLook.farthest[1])};`

export const shadeShader = {
  vertexIdle: shadeIdle,
  vertexHead: `uniform vec4 shadeSun;
uniform vec4 shadeCentre;
uniform vec2 shadeLevel;
varying vec3 vShadeAway;
varying vec3 vShadeView;`,
  vertexBody: `vShadeAway = vec3(0.0);
vShadeView = mvPosition.xyz;
#ifdef USE_INSTANCING
if (shadeCentre.w > 0.0) {
  vec3 shadePlace = (instanceMatrix * vec4(transformed, 1.0)).xyz;
  vec2 shadeSpot = shadePlace.xz - shadeCentre.xy;
  float shadeAlong = dot(shadeSpot, shadeSun.xy);
  vShadeAway = vec3(dot(shadeSpot, vec2(-shadeSun.y, shadeSun.x)), shadeAlong, shadeAlong * shadeSun.z + (shadePlace.y - shadeLevel.x) * shadeLevel.y);
  gl_Position = projectionMatrix * vec4(mvPosition.xyz * ${decimal(1 - farShadowLook.toward)}, 1.0);
  ${shadeIdle}
  if (shadeUnseen) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
#endif`,
  fragmentHead: `uniform vec4 shadeSun;
uniform vec4 shadeCentre;
varying vec3 vShadeAway;
varying vec3 vShadeView;
${terrainLightShader}`,
  fragmentBody: `if (shadeCentre.w > 0.0) {
  float shadeEdge = max(abs(vShadeAway.x), abs(vShadeAway.z)) / shadeCentre.z;
  float shade = diffuseColor.a * clamp((shadeEdge - ${decimal(farShadowLook.handover[0])}) * ${decimal(1 / (farShadowLook.handover[1] - farShadowLook.handover[0]))}, 0.0, 1.0);
  shade *= 1.0 - smoothstep(${decimal(farShadowLook.farthest[0])}, ${decimal(farShadowLook.farthest[1])}, length(vShadeAway.xy));
  shade *= terrainLightAt(vShadeView).y;
#ifdef USE_FOG
  shade *= 1.0 - dot(vec3(fogFactor), vec3(1.0 / 3.0));
#endif
  gl_FragColor = vec4(diffuse * shade, shade);
}`,
}

function shadeUniforms(): ShadeUniforms {
  return {
    shadeSun: { value: new THREE.Vector4(1, 0, 1, 0) },
    shadeCentre: { value: new THREE.Vector4(0, 0, 1, 0) },
    shadeLevel: { value: new THREE.Vector2() },
  }
}

export function groundShade(material: THREE.MeshBasicMaterial, uniforms = shadeUniforms()) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { terrainLightMap, terrainLightFrame })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${shadeShader.vertexHead}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${shadeShader.vertexBody}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${shadeShader.fragmentHead}`)
      .replace('#include <fog_fragment>', `#include <fog_fragment>\n${shadeShader.fragmentBody}`)
  }
  material.customProgramCacheKey = () => 'ground-shade'
  return material
}

function farShadowMaterial(uniforms: ShadeUniforms) {
  return groundShade(
    new THREE.MeshBasicMaterial({
      color: '#000000',
      alphaMap: softEllipseTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    uniforms,
  )
}

export class FarShadows {
  group = new StaticGroup()
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private uniforms = shadeUniforms()
  private tiles: Float64Array[] = []
  private capacity: number = farShadowLook.room
  private profile: AtmosphereProfile | null = null
  private anchor = 0
  private dirty = false
  private turned = true
  private next = 0
  private waiting: Float64Array[] = []
  private laid = 0
  private places = new LoosePlaces<Float64Array>()
  private ahead = new BufferSwap<THREE.InstancedBufferAttribute>(16)
  private away = new THREE.Vector2(1, 0)
  private cotangent = Number.NaN

  constructor(disc: THREE.BufferGeometry) {
    this.mesh = instances(disc, farShadowMaterial(this.uniforms), 1) as typeof this.mesh
    this.mesh.instanceMatrix = this.matrices()
    uploads.reserve(this.mesh.instanceMatrix)
    this.mesh.count = 0
    this.mesh.visible = false
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.group.userData.label = 'far-shadows'
    this.group.add(this.mesh)
  }

  show(tiles: Iterable<Float64Array>) {
    let index = 0
    for (const tile of tiles) {
      if (this.tiles[index] !== tile) {
        this.tiles[index] = tile
        this.dirty = true
      }
      index++
    }
    if (index !== this.tiles.length) {
      this.tiles.length = index
      this.dirty = true
    }
    if (this.dirty && this.mesh.visible) uploads.spend(farShadowLook.change)
  }

  light(profile: AtmosphereProfile) {
    this.profile = profile
  }

  aim(sun: THREE.DirectionalLight) {
    const target = sun.target.position
    const x = target.x - sun.position.x
    const y = sun.position.y - target.y
    const z = target.z - sun.position.z
    const flat = Math.hypot(x, z)
    const rise = y / Math.hypot(flat, y)
    const strength = this.profile && flat > 0 && y > 0 ? shadowStrength(this.profile, rise) : 0
    this.mesh.material.opacity = strength
    this.mesh.visible = strength > 0 && this.tiles.length > 0
    if (!this.mesh.visible) return
    const anchor = nextOrigin(this.anchor, -target.z)
    if (anchor !== this.anchor) {
      this.anchor = anchor
      this.group.anchorAlong(anchor)
      while (this.waiting.length) this.layAhead()
      const matrices = this.turned ? null : this.ahead.take(this.mesh.instanceMatrix, anchor)
      if (matrices) this.mesh.instanceMatrix = matrices
      else this.turned = true
    }
    const cotangent = flat / y
    const { turned, steepest } = farShadowLook
    if (
      !(Math.abs(cotangent - this.cotangent) <= this.cotangent * turned) ||
      Math.hypot(x / flat - this.away.x, z / flat - this.away.y) > turned
    ) {
      this.cotangent = cotangent
      this.away.set(x / flat, z / flat)
      this.turned = true
    }
    this.uniforms.shadeSun.value.set(this.away.x, this.away.y, Math.max(steepest, rise), 0)
    this.uniforms.shadeCentre.value.set(target.x, target.z + anchor, sun.shadow.camera.right, 1)
    this.uniforms.shadeLevel.value.set(target.y, Math.sqrt(1 - rise * rise))
    if (this.dirty || this.turned) this.lay()
    else this.send(this.places.tighten(farShadowLook.slack))
    this.foresee(originAhead(anchor, -target.z))
    this.mesh.visible = this.mesh.count > 0
  }

  private foresee(next: number) {
    if (next === this.anchor) return
    const array = this.ahead.begin(this.mesh.instanceMatrix, next)
    if (array) {
      array.fill(0)
      this.next = next
      this.laid = 0
      this.waiting = this.places.inOrder()
    }
    if (this.waiting.length) this.layAhead()
  }

  private layAhead() {
    const from = this.laid
    const rows: Float64Array[] = []
    while (this.waiting.length && this.laid - from < farShadowLook.slice) {
      const tile = this.waiting.shift() as Float64Array
      const place = this.places.at(tile)
      if (!place) continue
      rows.push(tile)
      this.laid = Math.max(this.laid, place.start + place.count)
    }
    if (!this.waiting.length) this.laid = Math.max(this.laid, this.places.end)
    this.ahead.renew([[from, this.laid - from]], (array) => {
      for (const tile of rows) this.put(array, this.places.at(tile)?.start ?? 0, tile, this.next)
    })
  }

  private write(array: THREE.TypedArray, anchor: number) {
    array.fill(0, 0, this.places.end * 16)
    for (const [tile, { start }] of this.places.each()) this.put(array, start, tile, anchor)
  }

  private put(array: THREE.TypedArray, start: number, tile: Float64Array, anchor: number) {
    layShadows(array, start, tile, this.away.x, this.away.y, this.cotangent, anchor)
  }

  private lay() {
    this.dirty = false
    if (this.turned) while (this.waiting.length) this.layAhead()
    let count = 0
    for (const tile of this.tiles) count += countOf(tile)
    if (count > this.capacity) {
      while (this.capacity < count) this.capacity *= 2
      this.mesh.dispose()
      this.mesh.instanceMatrix = this.matrices()
      this.restart()
    }
    const placing = this.places.arrange(this.tiles, countOf, this.capacity)
    if (!placing) {
      this.restart()
      this.places.arrange(this.tiles, countOf, this.capacity)
    }
    if (placing && !this.turned) return this.send(placing)
    this.turned = false
    this.mesh.count = this.places.end
    const live = this.mesh.instanceMatrix
    this.write(live.array, this.anchor)
    const matrices = this.ahead.swap(live, this.places.end)
    this.mesh.instanceMatrix = matrices
    if (matrices !== live) return
    this.ahead.ready(live)
    matrices.clearUpdateRanges()
    if (!this.mesh.count) return
    matrices.addUpdateRange(0, this.mesh.count * 16)
    matrices.needsUpdate = true
  }

  private restart() {
    this.ahead.drop()
    this.places.clear()
    this.waiting = []
    this.turned = true
  }

  private matrices() {
    return streamed(new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 16), 16))
  }

  private send({ put, empty }: Placing<Float64Array>) {
    this.mesh.count = this.places.end
    if (!put.length && !empty.length) return
    const matrices = this.mesh.instanceMatrix
    const change = (array: THREE.TypedArray, anchor: number) => {
      for (const { start, count } of empty) array.fill(0, start * 16, (start + count) * 16)
      for (const { tile, start } of put) this.put(array, start, tile, anchor)
    }
    const rows = [
      ...empty.map(({ start, count }) => [start, count] as const),
      ...put.map(({ tile, start }) => [start, countOf(tile)] as const),
    ]
    change(matrices.array, this.anchor)
    for (const [start, count] of rows) matrices.addUpdateRange(start * 16, count * 16)
    matrices.needsUpdate = true
    this.ahead.renew(rows, (array) => change(array, this.next))
  }

  dispose() {
    this.group.removeFromParent()
    this.ahead.drop()
    this.mesh.dispose()
    this.mesh.material.alphaMap?.dispose()
    this.mesh.material.dispose()
  }
}
