import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { EffectsLevel } from './particles'
import type { CameraMode, Weather } from './world'

export const beamLayout = { reach: 24, spread: 3, drop: 0.045, segments: 28 } as const

export const headBeam = {
  intensity: 1300,
  reach: 90,
  angle: 1,
  penumbra: 0.1,
  decay: 2,
  backscatter: 0.5,
  aim: 40,
  lead: 0.3,
  toeOut: 1.12,
  cookie: 512,
  cutoff: -0.011,
  kick: Math.tan((15 * Math.PI) / 180),
  kickTop: 0.012,
  edge: 0.008,
  peak: -0.014,
  peakSpread: 0.03,
  floor: 0.07,
  nearFade: 0.06,
  width: 0.36,
  widen: 9,
  glare: 0.035,
  glareRise: 0.045,
  rim: [0.3, 0.85],
  flood: { level: 0.26, width: 0.88, side: [0.3, 0.75], near: [0.012, 0.06], rim: [0.76, 0.95] },
} as const

const directCall =
  'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'

export function spotBackscatter(fragmentShader: string) {
  const chunk = fragmentShader.replace(
    '#include <lights_fragment_begin>',
    THREE.ShaderChunk.lights_fragment_begin,
  )
  const spots = chunk.indexOf('#if ( NUM_SPOT_LIGHTS > 0 )')
  const call = chunk.indexOf(directCall, spots)
  if (spots < 0 || call < 0) return chunk
  const at = call + directCall.length
  const scatter = `
		{
			float beamFlat = saturate( dot( geometryNormal, directLight.direction ) );
			vec3 beamBent = normalize( mix( geometryNormal, directLight.direction, ${headBeam.backscatter.toFixed(2)} ) );
			reflectedLight.directDiffuse += directLight.color * ( saturate( dot( beamBent, directLight.direction ) ) - beamFlat ) * BRDF_Lambert( material.diffuseColor );
		}`
  return chunk.slice(0, at) + scatter + chunk.slice(at)
}

export function backscatterLit(material: THREE.Material) {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.fragmentShader = spotBackscatter(shader.fragmentShader)
  }
  material.customProgramCacheKey = () => `${key}-backscatter`
}

export function beamNear(upward: number) {
  return Math.min(1, (headBeam.nearFade / Math.max(-upward, 1e-3)) ** 2)
}

export function beamRim(
  across: number,
  upward: number,
  [from, to]: readonly [number, number] = headBeam.rim,
) {
  const off = Math.hypot(across, upward) / headBeam.angle
  const amount = Math.min(1, Math.max(0, (off - from) / (to - from)))
  return 1 - amount * amount * (3 - 2 * amount)
}

interface LampWeather {
  dim: number
  wet: boolean
  snow: boolean
}

export const lampSwitch = { player: 0.3, early: 0.15, late: 0.75, forgetful: 0.1, warm: 0.2 }

export function lampWeather(profile: LampWeather, weather: Weather) {
  return profile.wet || profile.snow || weather === 'fog'
}

export function lampDemand(
  profile: LampWeather,
  weather: Weather,
  threshold: number = lampSwitch.player,
) {
  return lampWeather(profile, weather) || profile.dim >= threshold ? 1 : 0
}

export function lampThreshold(habit: number, memory: number) {
  if (memory < lampSwitch.forgetful) return 1
  return lampSwitch.early + (lampSwitch.late - lampSwitch.early) * habit
}

export function lampWarm(level: number, target: number, dt: number) {
  if (dt <= 0 || level < 0) return target
  const step = dt / lampSwitch.warm
  return level + Math.max(-step, Math.min(step, target - level))
}

export function lowBeam(across: number, upward: number, kerb: 1 | -1) {
  const { cutoff, kick, kickTop, edge, peak, peakSpread, floor, glare } = headBeam
  const width = headBeam.width * (1 + headBeam.widen * Math.max(0, peak - upward))
  const kerbward = Math.max(0, across * kerb)
  const line = cutoff + Math.min(kerbward * kick, kickTop)
  const below = Math.min(1, Math.max(0, (line + edge - upward) / (2 * edge)))
  const lit = below * below * (3 - 2 * below)
  const toward = (upward - peak) / peakSpread
  const spot = floor * beamNear(upward) + (1 - floor) / (1 + toward * toward)
  const centre = across - 0.04 * kerb
  const spread = Math.exp(-(centre * centre) / (width * width))
  const fringe = Math.exp(-(across * across) / (width * width * 4))
  const glow = glare * fringe * Math.exp(-Math.abs(upward - line) / headBeam.glareRise)
  const [nearFrom, nearTo] = headBeam.flood.near
  const close = Math.min(1, Math.max(0, (line - upward - nearFrom) / (nearTo - nearFrom)))
  const wide = (across / headBeam.flood.width) ** 4
  const [sideFrom, sideTo] = headBeam.flood.side
  const side = Math.min(1, Math.max(0, (Math.abs(across) - sideFrom) / (sideTo - sideFrom)))
  const flood =
    headBeam.flood.level *
    lit *
    close *
    close *
    (3 - 2 * close) *
    side *
    side *
    (3 - 2 * side) *
    Math.exp(-wide)
  return Math.min(
    1,
    (lit * spot * (0.25 * fringe + 0.75 * spread) + glow) * beamRim(across, upward) +
      flood * beamRim(across, upward, headBeam.flood.rim),
  )
}

export const mainBeam = {
  peak: 0.004,
  spread: 0.05,
  width: 0.22,
  fringe: 0.62,
  floor: 0.1,
  verge: 0.5,
}

export function highBeam(across: number, upward: number, kerb: 1 | -1) {
  const { peak, spread, width, fringe, floor, verge } = mainBeam
  const toward = (upward - peak) / spread
  const spot = floor * beamNear(upward) + (1 - floor) / (1 + toward * toward)
  const core = Math.exp(-(across * across) / (width * width))
  const edge = Math.exp(-(across * across) / (fringe * fringe))
  return Math.max(
    lowBeam(across, upward, kerb),
    Math.min(1, spot * (verge * edge + (1 - verge) * core) + headBeam.glare * edge) *
      beamRim(across, upward),
  )
}

export function headlightCookiePixels(size: number, kerb: 1 | -1, high = false) {
  const pixels = new Uint8Array(size * size * 4)
  const reach = Math.tan(headBeam.angle)
  for (let row = 0; row < size; row++) {
    const upward = Math.atan((((row + 0.5) / size) * 2 - 1) * reach)
    for (let column = 0; column < size; column++) {
      const across = Math.atan((((column + 0.5) / size) * 2 - 1) * reach)
      const level = high ? highBeam(across, upward, kerb) : lowBeam(across, upward, kerb)
      const index = (row * size + column) * 4
      pixels[index] = Math.round(255 * level)
      pixels[index + 1] = Math.round(250 * level)
      pixels[index + 2] = Math.round(238 * level)
      pixels[index + 3] = 255
    }
  }
  return pixels
}

export function headlightCookie(kerb: 1 | -1, high = false) {
  const size = headBeam.cookie
  const texture = new THREE.DataTexture(headlightCookiePixels(size, kerb, high), size, size)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

type Spot = readonly [number, number, number]

export function beamGloom(sunlight: number, ambient: number, night: boolean) {
  return night ? 1 : Math.min(1, Math.max(0.08, 1 - sunlight * 1.2 - ambient * 0.25))
}

export const insideBeams: readonly CameraMode[] = ['cockpit', 'bonnet']

export const beamAir = { clear: 0.025, clearDay: 0.01, thick: 0.85, wet: 0.18 } as const

export function beamHaze(fog: number, wet: boolean, night: boolean) {
  const thick = Math.min(1, Math.max(0, (fog - 0.0012) / 0.0068))
  return Math.min(
    1,
    (night ? beamAir.clear : beamAir.clearDay) + thick * beamAir.thick + (wet ? beamAir.wet : 0),
  )
}

function coneGeometry(spots: Spot[]) {
  const { reach, spread, drop, segments } = beamLayout
  const parts = spots.map(([x, y, z]) => {
    const cone = new THREE.CylinderGeometry(0.07, spread, reach, segments, 4, true)
    cone.rotateX(Math.PI / 2)
    cone.translate(0, 0, -reach / 2)
    cone.rotateX(-drop)
    cone.translate(x, y, z)
    const position = cone.getAttribute('position')
    const along = new Float32Array(position.count)
    for (let index = 0; index < position.count; index++)
      along[index] = Math.min(1, Math.max(0, (z - position.getZ(index)) / reach))
    cone.setAttribute('along', new THREE.BufferAttribute(along, 1))
    cone.setAttribute('side', new THREE.BufferAttribute(new Float32Array(position.count), 1))
    return cone
  })
  return mergeGeometries(parts) ?? new THREE.BufferGeometry()
}

function spriteGeometry(spots: Spot[]) {
  const position: number[] = []
  const along: number[] = []
  const side: number[] = []
  const index: number[] = []
  for (const [x, y, z] of spots) {
    const base = position.length / 3
    for (const [reach, across] of [
      [0, -1],
      [0, 1],
      [1, -1],
      [1, 1],
    ] as const) {
      position.push(x, y, z)
      along.push(reach)
      side.push(across)
    }
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 1))
  geometry.setAttribute('side', new THREE.Float32BufferAttribute(side, 1))
  geometry.setIndex(index)
  return geometry
}

const beamVertex = `
attribute float along;
attribute float side;
uniform float floorHeight;
uniform vec3 beamAim;
varying float beamAlong;
varying float beamSide;
varying float beamFacing;
varying float beamFloor;
void main() {
  beamAlong = along;
  beamSide = side;
  #ifdef SPRITE
    vec3 aim = normalize(mat3(modelMatrix) * beamAim);
    vec3 origin = (modelMatrix * vec4(position, 1.0)).xyz;
    vec3 middle = origin + aim * along * ${beamLayout.reach.toFixed(1)};
    vec3 across = normalize(cross(aim, cameraPosition - middle));
    vec3 world = middle + across * side * mix(0.08, ${(beamLayout.spread * 0.8).toFixed(2)}, along);
    beamFacing = 1.0;
  #else
    vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
    vec3 facing = normalize(mat3(modelMatrix) * normal);
    vec3 sight = normalize(cameraPosition - world);
    float lined = pow(abs(dot(normalize(mat3(modelMatrix) * beamAim), sight)), 4.0);
    beamFacing = sqrt(mix(pow(abs(dot(facing, sight)), 2.0), 1.0, lined * 0.75));
  #endif
  beamFloor = world.y - floorHeight;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`

const beamFragment = `
uniform float beamLevel;
varying float beamAlong;
varying float beamSide;
varying float beamFacing;
varying float beamFloor;
void main() {
  #ifdef SPRITE
    float core = pow(max(0.0, 1.0 - beamSide * beamSide), 1.6);
  #else
    float core = beamFacing * beamFacing;
  #endif
  float falloff = smoothstep(0.0, 0.2, beamAlong) * pow(clamp(1.0 - beamAlong, 0.0, 1.0), 1.5) / (0.5 + beamAlong * 1.6);
  float grounded = smoothstep(0.0, 0.55, beamFloor);
  float glow = beamLevel * core * falloff * grounded * 0.4;
  if (glow < 0.0015) discard;
  gl_FragColor = vec4(vec3(1.0, 0.94, 0.84) * glow, 0.0);
}`

const haloVertex = `
attribute vec3 aim;
attribute float lamp;
uniform float headLevel;
uniform float tailLevel;
uniform float haloScale;
uniform vec2 blinkers;
uniform vec4 lampHealth;
varying vec3 haloColor;
void main() {
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 facing = normalize(mat3(modelMatrix) * aim);
  float toward = dot(facing, normalize(cameraPosition - world));
  bool blinker = lamp > 1.5;
  float left = position.x < 0.0 ? 1.0 : 0.0;
  float health = lamp < 0.5 ? mix(lampHealth.y, lampHealth.x, left) : mix(lampHealth.w, lampHealth.z, left);
  float level = blinker ? (position.x < 0.0 ? blinkers.x : blinkers.y) : (lamp < 0.5 ? headLevel : tailLevel) * health;
  float shown = level * smoothstep(blinker ? -0.45 : -0.05, 0.55, toward);
  haloColor = blinker ? vec3(1.0, 0.42, 0.03) * shown * 3.2 : lamp < 0.5 ? vec3(1.0, 0.93, 0.8) * shown * 2.4 : vec3(1.0, 0.06, 0.02) * shown * 3.0;
  vec4 mvPosition = viewMatrix * vec4(world + facing * 0.12, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float size = blinker ? 0.4 : lamp < 0.5 ? 0.65 : 0.33 + tailLevel * 0.22;
  gl_PointSize = shown > 0.002 ? haloScale * size * (0.55 + 0.45 * toward) / max(0.5, -mvPosition.z) : 0.0;
}`

const haloFragment = `
varying vec3 haloColor;
void main() {
  float reach = length(gl_PointCoord - 0.5) * 2.0;
  if (reach > 1.0) discard;
  float glow = exp(-reach * reach * 7.0) * 1.4 + exp(-reach * 3.2) * 0.25;
  gl_FragColor = vec4(haloColor * glow * (1.0 - reach), 0.0);
}`

const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const

function blinkers(spots: Spot[]): Spot[] {
  const outboard: Spot[] = []
  for (const side of [-1, 1]) {
    const outer = spots.reduce<Spot | null>(
      (best, spot) => (side * spot[0] > (best ? side * best[0] : 0) ? spot : best),
      null,
    )
    if (outer) outboard.push([outer[0] + side * 0.08, outer[1], outer[2]])
  }
  return outboard
}

export class Lamps {
  group = new THREE.Group()
  level: EffectsLevel = 'off'
  private beams: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null
  private halos: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private beamUniforms: Record<string, THREE.IUniform>
  private haloUniforms = {
    headLevel: { value: 0 },
    tailLevel: { value: 0 },
    haloScale: { value: 400 },
    blinkers: { value: new THREE.Vector2() },
    lampHealth: { value: new THREE.Vector4(1, 1, 1, 1) },
  }
  private heads: Spot[] = []

  constructor() {
    this.beamUniforms = {
      beamLevel: { value: 0 },
      floorHeight: { value: 0 },
      beamAim: { value: new THREE.Vector3(0, -Math.sin(beamLayout.drop), -1).normalize() },
    }
    this.halos = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        ...additive,
        uniforms: this.haloUniforms,
        vertexShader: haloVertex,
        fragmentShader: haloFragment,
      }),
    )
    this.halos.frustumCulled = false
    this.halos.renderOrder = 4
    this.group.add(this.halos)
  }

  fit(heads: Spot[], tails: Spot[]) {
    this.heads = heads
    const position: number[] = []
    const aim: number[] = []
    const lamp: number[] = []
    for (const [kind, spots] of [heads, tails, blinkers(heads), blinkers(tails)].entries())
      for (const spot of spots) {
        position.push(...spot)
        aim.push(0, 0, kind % 2 ? 1 : -1)
        lamp.push(kind)
      }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('aim', new THREE.Float32BufferAttribute(aim, 3))
    geometry.setAttribute('lamp', new THREE.Float32BufferAttribute(lamp, 1))
    this.halos.geometry.dispose()
    this.halos.geometry = geometry
    this.rebuildBeams()
  }

  setLevel(level: EffectsLevel) {
    if (level === this.level) return
    this.level = level
    this.rebuildBeams()
  }

  private rebuildBeams() {
    if (this.beams) {
      this.group.remove(this.beams)
      this.beams.geometry.dispose()
      this.beams.material.dispose()
      this.beams = null
    }
    if (this.level === 'off' || !this.heads.length) return
    const sprite = this.level !== 'ultra'
    this.beams = new THREE.Mesh(
      sprite ? spriteGeometry(this.heads) : coneGeometry(this.heads),
      new THREE.ShaderMaterial({
        ...additive,
        side: THREE.DoubleSide,
        defines: sprite ? { SPRITE: '' } : {},
        uniforms: this.beamUniforms,
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
      }),
    )
    this.beams.frustumCulled = false
    this.beams.renderOrder = 4
    this.group.add(this.beams)
  }

  update(
    headLevel: number,
    tailLevel: number,
    haze: number,
    floor: number,
    viewportHeight: number,
    beamsShown: boolean,
    blinkers: readonly [number, number],
  ) {
    this.haloUniforms.blinkers.value.set(blinkers[0], blinkers[1])
    this.haloUniforms.headLevel.value = headLevel * (0.55 + haze * 0.6)
    this.haloUniforms.tailLevel.value = tailLevel
    this.haloUniforms.haloScale.value = viewportHeight * 0.5
    const level = this.beamUniforms.beamLevel
    if (level) level.value = headLevel * haze
    const ground = this.beamUniforms.floorHeight
    if (ground) ground.value = floor
    if (this.beams) this.beams.visible = beamsShown && headLevel * haze > 0.01
  }

  damage(heads: readonly [number, number], tails: readonly [number, number]) {
    this.haloUniforms.lampHealth.value.set(heads[0], heads[1], tails[0], tails[1])
    const level = this.beamUniforms.beamLevel
    if (level) level.value *= (heads[0] + heads[1]) / 2
  }

  dispose() {
    this.group.removeFromParent()
    this.halos.geometry.dispose()
    this.halos.material.dispose()
    if (this.beams) {
      this.beams.geometry.dispose()
      this.beams.material.dispose()
    }
  }
}
