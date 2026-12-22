import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { LampGlow } from './lamp-glows'
import type { EffectsLevel } from './particles'
import type { CameraMode, Weather } from './world'

export const beamLayout = { reach: 24, spread: 3, drop: 0.045, segments: 28 } as const

export const headBeam = {
  intensity: 4500,
  reach: 90,
  angle: 1,
  penumbra: 0.1,
  decay: 2,
  backscatter: 0.8,
  groundReturn: { near: 1.7, far: 0.6, from: 20, to: 60 },
  aim: 40,
  lead: 0.3,
  near: 0.05,
  toeOut: 1.12,
  cookie: { width: 512, height: 1024 },
  height: 0.75,
  cutoff: -0.011,
  kick: Math.tan((15 * Math.PI) / 180),
  kickTop: 0.012,
  edge: 0.003,
  peak: -0.014,
  peakSpread: 0.03,
  floor: 0.07,
  nearFade: 0.06,
  glare: 0.035,
  glareRise: 0.045,
  rim: [0.6, 0.97],
} as const

export const haloLook = { size: 0.4, glow: 1.1 } as const

export const dippedPattern = { hot: 40, near: 0.35, rise: [3, 26], verge: 9 } as const

export const mainPattern = {
  far: 2.2,
  from: 60,
  fade: 110,
  furthest: 260,
  centre: 0.05,
  wide: 0.2,
  share: 0.55,
  most: 45,
  above: 0.035,
} as const

function smooth(from: number, to: number, value: number) {
  const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return amount * amount * (3 - 2 * amount)
}

function spreadOver(distance: number, side: number) {
  const { height } = headBeam
  const { hot } = dippedPattern
  return (distance * distance + side * side + height * height) / (hot * hot + height * height)
}

const directCall =
  'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );'

export function spotBackscatter(fragmentShader: string) {
  const { near, far, from, to } = headBeam.groundReturn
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
			float beamReturn = mix( ${near.toFixed(2)}, ${far.toFixed(2)}, smoothstep( ${from.toFixed(1)}, ${to.toFixed(1)}, distance( spotLight.position, geometryPosition ) ) );
			reflectedLight.directDiffuse += directLight.color * ( saturate( dot( beamBent, directLight.direction ) ) * beamReturn - beamFlat ) * BRDF_Lambert( material.diffuseColor );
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

export function noseDive(wheels: readonly { front: boolean; offset: number }[], wheelbase: number) {
  const mean = (front: boolean) => {
    const axle = wheels.filter((wheel) => wheel.front === front)
    return axle.reduce((sum, wheel) => sum + wheel.offset, 0) / Math.max(1, axle.length)
  }
  return (mean(true) - mean(false)) / Math.max(1, wheelbase)
}

export function lowBeam(across: number, upward: number, kerb: 1 | -1) {
  const { cutoff, kick, kickTop, edge, glare, glareRise, height } = headBeam
  const { hot, near, rise, verge } = dippedPattern
  const kerbward = Math.max(0, across * kerb)
  const line = cutoff + Math.min(kerbward * kick, kickTop)
  const lit = smooth(line + edge, line - edge, upward)
  const distance = height / Math.max(height / hot, -Math.tan(upward))
  const side = distance * Math.tan(across)
  const ground =
    (near + (1 - near) * smooth(rise[0], rise[1], distance)) * Math.exp(-((side / verge) ** 2))
  const fringe = Math.exp(-(across * across) / 0.52)
  const glow = glare * fringe * Math.exp(-Math.abs(upward - line) / glareRise) * (1 - lit)
  return (lit * ground * spreadOver(distance, side) + glow) * beamRim(across, upward)
}

export function highBeam(across: number, upward: number, kerb: 1 | -1) {
  const { height } = headBeam
  const { far, from, fade, furthest, centre, wide, share, most, above } = mainPattern
  const horizon = height / furthest
  const distance = height / Math.max(horizon, -Math.tan(upward))
  const level =
    (far / (1 + ((distance - from) / fade) ** 2)) *
    smooth(dippedPattern.hot * 0.9, dippedPattern.hot * 2.2, distance)
  const lateral =
    share * Math.exp(-((across / centre) ** 2)) + (1 - share) * Math.exp(-((across / wide) ** 2))
  const raised = upward > -horizon ? Math.exp(-(((upward + horizon) / above) ** 2)) : 1
  const reach =
    Math.min(most, level * lateral * spreadOver(distance, distance * Math.tan(across))) * raised
  return Math.max(lowBeam(across, upward, kerb), reach * beamRim(across, upward))
}

export function headlightCookiePixels(kerb: 1 | -1, high = false) {
  const { width, height } = headBeam.cookie
  const pixels = new Uint16Array(width * height * 4)
  const reach = Math.tan(headBeam.angle)
  const one = THREE.DataUtils.toHalfFloat(1)
  for (let row = 0; row < height; row++) {
    const upward = Math.atan((((row + 0.5) / height) * 2 - 1) * reach)
    for (let column = 0; column < width; column++) {
      const across = Math.atan((((column + 0.5) / width) * 2 - 1) * reach)
      const level = high ? highBeam(across, upward, kerb) : lowBeam(across, upward, kerb)
      const index = (row * width + column) * 4
      pixels[index] = THREE.DataUtils.toHalfFloat(level)
      pixels[index + 1] = THREE.DataUtils.toHalfFloat(level * 0.98)
      pixels[index + 2] = THREE.DataUtils.toHalfFloat(level * 0.933)
      pixels[index + 3] = one
    }
  }
  return pixels
}

export function headlightCookie(kerb: 1 | -1, high = false) {
  const { width, height } = headBeam.cookie
  const texture = new THREE.DataTexture(
    headlightCookiePixels(kerb, high),
    width,
    height,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  )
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

export const beamAir = {
  clear: 0.025,
  clearDay: 0.01,
  thick: 0.85,
  wet: 0.18,
  bank: 0.9,
  most: 1.8,
} as const

export function beamHaze(fog: number, wet: boolean, night: boolean, shroud = 0) {
  const thick = Math.min(1, Math.max(0, (fog - 0.0012) / 0.0068))
  const plain = Math.min(
    1,
    (night ? beamAir.clear : beamAir.clearDay) + thick * beamAir.thick + (wet ? beamAir.wet : 0),
  )
  return Math.min(beamAir.most, plain + shroud * beamAir.bank)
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
attribute vec2 spread;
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
  haloColor = blinker ? vec3(1.0, 0.42, 0.03) * shown * 3.2 : lamp < 0.5 ? vec3(1.0, 0.93, 0.8) * shown * ${haloLook.glow.toFixed(2)} : vec3(1.0, 0.06, 0.02) * shown * 3.0;
  haloColor *= spread.y;
  vec4 mvPosition = viewMatrix * vec4(world + facing * (spread.x < 1.0 ? 0.03 : 0.12), 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float size = blinker ? 0.4 : lamp < 0.5 ? ${haloLook.size.toFixed(2)} : 0.33 + tailLevel * 0.22;
  gl_PointSize = shown > 0.002 ? haloScale * size * spread.x * (0.55 + 0.45 * toward) / max(0.5, -mvPosition.z) : 0.0;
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

export function roundGlows(heads: Spot[], tails: Spot[]): LampGlow[] {
  return [heads, tails, blinkers(heads), blinkers(tails)].flatMap((spots, lamp) =>
    spots.map((at) => ({
      at,
      aim: [0, 0, lamp % 2 ? 1 : -1] as Spot,
      lamp,
      size: 1,
      strength: 1,
    })),
  )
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

  fit(heads: Spot[], tails: Spot[], glows: LampGlow[] = roundGlows(heads, tails)) {
    this.heads = heads
    const position: number[] = []
    const aim: number[] = []
    const lamp: number[] = []
    const spread: number[] = []
    for (const glow of glows) {
      position.push(...glow.at)
      aim.push(...glow.aim)
      lamp.push(glow.lamp)
      spread.push(glow.size, glow.strength)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('aim', new THREE.Float32BufferAttribute(aim, 3))
    geometry.setAttribute('lamp', new THREE.Float32BufferAttribute(lamp, 1))
    geometry.setAttribute('spread', new THREE.Float32BufferAttribute(spread, 2))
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
