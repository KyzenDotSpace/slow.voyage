import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { LampGlow } from './lamp-glows'
import { type EffectsLevel, readableDepth } from './particles'
import { programKey } from './shader-choice'
import type { CameraMode, Weather } from './world'

export const beamLayout = { reach: 32, spread: 10.4, tall: 0.6, drop: 0.045, segments: 28 } as const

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

export const dippedPattern = {
  hot: 40,
  near: 0.4,
  rise: [3, 21],
  fade: [24, 24],
  verge: 12,
  core: 0.85,
  coreWide: 0.13,
} as const

export const mainPattern = {
  far: 1.5,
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
  const key = programKey(material)
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.fragmentShader = spotBackscatter(shader.fragmentShader)
  }
  material.customProgramCacheKey = () => `${key()}-backscatter`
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
  const { hot, near, rise, fade, verge, core, coreWide } = dippedPattern
  const kerbward = Math.max(0, across * kerb)
  const line = cutoff + Math.min(kerbward * kick, kickTop)
  const lit = smooth(line + edge, line - edge, upward)
  const distance = height / Math.max(height / hot, -Math.tan(upward))
  const side = distance * Math.tan(across)
  const ahead = smooth(rise[0], rise[1], distance)
  const past = Math.max(0, distance - fade[0]) / fade[1]
  const ground =
    ((near + (1 - near) * ahead) * Math.exp(-((side / verge) ** 2)) +
      core * ahead * Math.exp(-((across / coreWide) ** 2))) /
    (1 + past * past)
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

export function headlightCookiePixels(kerb: 1 | -1) {
  const { width, height } = headBeam.cookie
  const { cutoff, kick, kickTop, edge, glare, glareRise, height: lamp, angle, rim } = headBeam
  const { hot, near, rise, fade: dim, verge, core, coreWide } = dippedPattern
  const { far, from, fade, furthest, centre, wide, share, most, above } = mainPattern
  const dipped = new Uint16Array(width * height * 4)
  const main = new Uint16Array(width * height * 4)
  const reach = Math.tan(angle)
  const one = THREE.DataUtils.toHalfFloat(1)
  const across = new Float64Array(width)
  const slant = new Float64Array(width)
  const cut = new Float64Array(width)
  const fringe = new Float64Array(width)
  const lateral = new Float64Array(width)
  const centred = new Float64Array(width)
  for (let column = 0; column < width; column++) {
    const turn = Math.atan((((column + 0.5) / width) * 2 - 1) * reach)
    across[column] = turn
    slant[column] = Math.tan(turn)
    cut[column] = cutoff + Math.min(Math.max(0, turn * kerb) * kick, kickTop)
    fringe[column] = Math.exp(-(turn * turn) / 0.52)
    lateral[column] =
      share * Math.exp(-((turn / centre) ** 2)) + (1 - share) * Math.exp(-((turn / wide) ** 2))
    centred[column] = Math.exp(-((turn / coreWide) ** 2))
  }
  const horizon = lamp / furthest
  const base = hot * hot + lamp * lamp
  const put = (pixels: Uint16Array, index: number, level: number) => {
    pixels[index] = THREE.DataUtils.toHalfFloat(level)
    pixels[index + 1] = THREE.DataUtils.toHalfFloat(level * 0.98)
    pixels[index + 2] = THREE.DataUtils.toHalfFloat(level * 0.933)
  }
  for (let row = 0; row < height; row++) {
    const upward = Math.atan((((row + 0.5) / height) * 2 - 1) * reach)
    const drop = -Math.tan(upward)
    const close = lamp / Math.max(lamp / hot, drop)
    const ahead = smooth(rise[0], rise[1], close)
    const share = near + (1 - near) * ahead
    const past = Math.max(0, close - dim[0]) / dim[1]
    const hotspot = core * ahead
    const falloff = 1 / (1 + past * past)
    const distance = lamp / Math.max(horizon, drop)
    const level =
      (far / (1 + ((distance - from) / fade) ** 2)) * smooth(hot * 0.9, hot * 2.2, distance)
    const raised = upward > -horizon ? Math.exp(-(((upward + horizon) / above) ** 2)) : 1
    for (let column = 0; column < width; column++) {
      const index = (row * width + column) * 4
      dipped[index + 3] = main[index + 3] = one
      const turn = across[column] as number
      const off = Math.sqrt(turn * turn + upward * upward) / angle
      if (off >= rim[1]) continue
      const amount = Math.max(0, (off - rim[0]) / (rim[1] - rim[0]))
      const edging = 1 - amount * amount * (3 - 2 * amount)
      const line = cut[column] as number
      const lit = smooth(line + edge, line - edge, upward)
      let low = 0
      if (lit > 0) {
        const side = close * (slant[column] as number)
        low =
          lit *
          (share * Math.exp(-((side / verge) ** 2)) + hotspot * (centred[column] as number)) *
          falloff *
          ((close * close + side * side + lamp * lamp) / base)
      }
      if (lit < 1)
        low +=
          glare *
          (fringe[column] as number) *
          Math.exp(-Math.abs(upward - line) / glareRise) *
          (1 - lit)
      low *= edging
      put(dipped, index, low)
      let high = 0
      if (level > 0) {
        const side = distance * (slant[column] as number)
        high =
          Math.min(
            most,
            level *
              (lateral[column] as number) *
              ((distance * distance + side * side + lamp * lamp) / base),
          ) *
          raised *
          edging
      }
      put(main, index, Math.max(low, high))
    }
  }
  return { dipped, main }
}

export function headlightCookies(kerb: 1 | -1) {
  const { width, height } = headBeam.cookie
  const { dipped, main } = headlightCookiePixels(kerb)
  const cookie = (pixels: Uint16Array<ArrayBuffer>) => {
    const texture = new THREE.DataTexture(
      pixels,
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
  return { dipped: cookie(dipped), main: cookie(main) }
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

export const hazeLook = {
  samples: 6,
  mouth: 0.6,
  start: 1.3,
  lamp: 1.2,
  thinning: 0.05,
  carry: 2.4,
  floor: 0.55,
  cutoff: headBeam.cutoff + beamLayout.drop,
  raised: 0.05,
  above: 0.09,
  bleed: 5,
  fullest: 1.6,
  strength: 0.17,
  margin: 0.4,
} as const

const beneathAll = -100000
const hazeSlope = (beamLayout.spread - hazeLook.mouth) / beamLayout.reach
const hazeApex = hazeLook.mouth / hazeSlope

function coneGeometry(spots: Spot[]) {
  const { reach, spread, tall, drop, segments } = beamLayout
  const parts = spots.map(([x, y, z]) => {
    const cone = new THREE.CylinderGeometry(hazeLook.mouth, spread, reach, segments, 1, false)
    cone.rotateX(Math.PI / 2)
    cone.scale(1, tall, 1)
    cone.translate(0, 0, -reach / 2)
    cone.rotateX(-drop)
    cone.translate(x, y, z)
    const lamp = new Float32Array(cone.getAttribute('position').count * 3)
    for (let index = 0; index < lamp.length; index += 3) lamp.set([x, y, z], index)
    cone.setAttribute('lamp', new THREE.BufferAttribute(lamp, 3))
    return cone
  })
  const beams = mergeGeometries(parts) ?? new THREE.BufferGeometry()
  const outer = Array.from(beams.index?.array ?? [])
  beams.setIndex([...outer, ...[...outer].reverse()])
  return beams
}

function showBeams(beams: THREE.Mesh<THREE.BufferGeometry, THREE.Material>, inner: boolean) {
  const half = (beams.geometry.index?.count ?? 0) / 2
  beams.geometry.setDrawRange(inner ? half : 0, half)
  beams.material.depthTest = !inner
}

export function insideHaze(eye: THREE.Vector3, spot: Spot) {
  const { reach, tall, drop } = beamLayout
  const up = eye.y - spot[1]
  const ahead = spot[2] - eye.z
  const along = ahead * Math.cos(drop) - up * Math.sin(drop)
  const lift = up * Math.cos(drop) + ahead * Math.sin(drop)
  const { margin } = hazeLook
  return (
    along > -margin &&
    along < reach + margin &&
    Math.hypot(eye.x - spot[0], lift / tall) < (along + hazeApex) * hazeSlope + margin
  )
}

export const beamGlow = `
float beamGlow(float eyeX, float eyeY, float eyeZ, float eyeAbove, float rayX, float rayY, float rayZ, float rayUp, float limit, float high) {
  float reach = ${beamLayout.reach.toFixed(1)};
  float slope = ${hazeSlope.toFixed(6)};
  float apex = ${hazeApex.toFixed(6)};
  float from = 0.0;
  float to = limit;
  if (abs(rayZ) > 0.00001) {
    float near = -eyeZ / rayZ;
    float far = (reach - eyeZ) / rayZ;
    from = max(from, min(near, far));
    to = min(to, max(near, far));
  }
  if (rayUp < -0.00001) to = min(to, -eyeAbove / rayUp);
  float tilt = slope * slope;
  float eyeTall = eyeY * ${(1 / beamLayout.tall).toFixed(4)};
  float rayTall = rayY * ${(1 / beamLayout.tall).toFixed(4)};
  float a = rayX * rayX + rayTall * rayTall - tilt * rayZ * rayZ;
  float b = eyeX * rayX + eyeTall * rayTall - tilt * (eyeZ + apex) * rayZ;
  float c = eyeX * eyeX + eyeTall * eyeTall - tilt * (eyeZ + apex) * (eyeZ + apex);
  if (abs(a) < 0.000001) a = 0.000001;
  float inner = b * b - a * c;
  if (inner <= 0.0) return 0.0;
  float root = sqrt(inner);
  float first = min((-b - root) / a, (-b + root) / a);
  float second = max((-b - root) / a, (-b + root) / a);
  if (a > 0.0) {
    from = max(from, first);
    to = min(to, second);
  } else if (rayZ > 0.0) from = max(from, second);
  else to = min(to, first);
  if (to <= from) return 0.0;
  float closest = -(eyeX * rayX + eyeY * rayY + eyeZ * rayZ);
  float gap = sqrt(max(0.0, eyeX * eyeX + eyeY * eyeY + eyeZ * eyeZ - closest * closest) + ${(hazeLook.lamp ** 2).toFixed(4)});
  float turnFrom = atan((from - closest) / gap);
  float stride = (atan((to - closest) / gap) - turnFrom) / ${hazeLook.samples.toFixed(1)};
  float cut = ${hazeLook.cutoff.toFixed(4)} + ${hazeLook.raised.toFixed(4)} * high;
  float total = 0.0;
  for (int index = 0; index < ${hazeLook.samples}; index++) {
    float off = gap * tan(turnFrom + (float(index) + 0.5) * stride);
    float at = closest + off;
    float x = eyeX + rayX * at;
    float y = eyeY + rayY * at;
    float z = max(0.0, eyeZ + rayZ * at);
    float wide = (z + apex) * slope;
    float tall = y * ${(1 / beamLayout.tall).toFixed(4)};
    float core = max(0.0, 1.0 - (x * x + tall * tall) / (wide * wide));
    float over = max(0.0, y - cut * (z + apex)) / ((z + ${hazeLook.bleed.toFixed(1)}) * ${hazeLook.above.toFixed(4)});
    float start = min(1.0, z * ${(1 / hazeLook.start).toFixed(4)});
    float fade = 1.0 - z / reach;
    float low = clamp((eyeAbove + rayUp * at) * ${(1 / hazeLook.floor).toFixed(4)}, 0.0, 1.0);
    total += core * core * ${hazeLook.carry.toFixed(2)} * sqrt(gap * gap + off * off) * exp(-over * over - z * ${hazeLook.thinning.toFixed(4)}) * start * start * (3.0 - 2.0 * start) * fade * fade * low * low * (3.0 - 2.0 * low);
  }
  return ${hazeLook.fullest.toFixed(2)} * (1.0 - exp(-total * stride / gap / ${hazeLook.fullest.toFixed(2)}));
}`

const beamVertex = `
attribute vec3 lamp;
uniform vec3 beamAim;
varying vec3 hazeEye;
varying vec3 hazeRay;
varying vec2 hazeUp;
varying vec2 hazeLens;
vec3 beamFrame(vec3 offset) {
  vec3 ahead = normalize(mat3(modelMatrix) * beamAim);
  vec3 across = normalize(cross(ahead, vec3(0.0, 1.0, 0.0)));
  return vec3(dot(offset, across), dot(offset, cross(across, ahead)), dot(offset, ahead));
}
void main() {
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  vec4 seen = viewMatrix * vec4(world, 1.0);
  hazeEye = beamFrame(cameraPosition - (modelMatrix * vec4(lamp, 1.0)).xyz);
  hazeRay = beamFrame(world - cameraPosition);
  hazeUp = vec2(world.y - cameraPosition.y, -seen.z);
  hazeLens = vec2(projectionMatrix[3][2], projectionMatrix[2][2]);
  gl_Position = projectionMatrix * seen;
}`

const beamFragment = `
uniform float beamLevel;
uniform float beamHigh;
uniform float floorHeight;
uniform sampler2D softDepth;
uniform vec2 softSize;
uniform float softShare;
varying vec3 hazeEye;
varying vec3 hazeRay;
varying vec2 hazeUp;
varying vec2 hazeLens;
${beamGlow}
void main() {
  float span = length(hazeRay);
  vec3 ray = hazeRay / span;
  float limit = 200.0;
  if (softShare > 0.5) {
    float depth = texture2D(softDepth, gl_FragCoord.xy / softSize).x;
    if (depth > 0.0) limit = min(limit, hazeLens.x / (depth * 2.0 - 1.0 + hazeLens.y) * span / hazeUp.y);
  }
  float glow = beamLevel * ${hazeLook.strength.toFixed(2)} * beamGlow(hazeEye.x, hazeEye.y, hazeEye.z, cameraPosition.y - floorHeight, ray.x, ray.y, ray.z, hazeUp.x / span, limit, beamHigh);
  if (glow <= 0.0) discard;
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

type Turns = readonly (Spot[] | undefined)[]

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

export function roundGlows(heads: Spot[], tails: Spot[], turns: Turns = []): LampGlow[] {
  const [front = blinkers(heads), rear = blinkers(tails)] = turns
  return [heads, tails, front, rear].flatMap((spots, lamp) =>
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
  private beamMaterial: THREE.ShaderMaterial | null = null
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
      beamHigh: { value: 0 },
      floorHeight: { value: 0 },
      softDepth: { value: null },
      softSize: { value: new THREE.Vector2(1, 1) },
      softShare: { value: 0 },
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
      this.beams = null
    }
    if (this.level === 'off' || !this.heads.length) return
    this.beamMaterial ??= new THREE.ShaderMaterial({
      ...additive,
      uniforms: this.beamUniforms,
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
    })
    const beams = new THREE.Mesh(coneGeometry(this.heads), this.beamMaterial)
    const eye = new THREE.Vector3()
    const { heads, beamUniforms } = this
    beams.onBeforeRender = (_renderer, _scene, camera) => {
      if (beamUniforms.softShare?.value) {
        showBeams(beams, true)
        return
      }
      beams.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld))
      showBeams(
        beams,
        heads.some((spot) => insideHaze(eye, spot)),
      )
    }
    beams.frustumCulled = false
    beams.renderOrder = 4
    this.group.add(beams)
    this.beams = beams
  }

  soften(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null | undefined) {
    const depth = readableDepth(renderer, target)
    const { softDepth, softSize, softShare, floorHeight } = this.beamUniforms
    if (!softDepth || !softSize || !softShare || !floorHeight) return
    softDepth.value = depth
    softShare.value = depth ? 1 : 0
    if (!depth) return
    softSize.value.set(Math.max(1, target?.width ?? 1), Math.max(1, target?.height ?? 1))
    floorHeight.value = beneathAll
  }

  update(
    headLevel: number,
    tailLevel: number,
    haze: number,
    floor: number,
    viewportHeight: number,
    beamsShown: boolean,
    blinkers: readonly [number, number],
    high = 0,
  ) {
    this.haloUniforms.blinkers.value.set(blinkers[0], blinkers[1])
    this.haloUniforms.headLevel.value = headLevel * (0.55 + haze * 0.6)
    this.haloUniforms.tailLevel.value = tailLevel
    this.haloUniforms.haloScale.value = viewportHeight * 0.5
    const level = this.beamUniforms.beamLevel
    if (level) level.value = headLevel * haze
    if (this.beamUniforms.beamHigh) this.beamUniforms.beamHigh.value = high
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
    this.beams?.geometry.dispose()
    this.beamMaterial?.dispose()
  }
}
