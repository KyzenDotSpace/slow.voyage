import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { nightfall } from './gauges'
import type { LampKind } from './lamp-glow'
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

export const haloLook = { size: 0.4, glow: 1.1, stray: 0.4, lift: 0.12 } as const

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

export const nightPattern = {
  decay: 1,
  norm: 28,
  edge: 0.005,
  near: 0.6,
  rise: [2, 20],
  verge: 10.5,
  base: 0.8,
  core: 1,
  coreNear: 0.3,
  coreWide: 0.12,
  fade: [22, 24],
  tail: 0.45,
  hold: 62,
  spill: 0.09,
  spillWide: 0.6,
  spillRise: 0.09,
  rim: [0.3, 0.97],
} as const

export const nightMain = {
  decay: 0.8,
  reach: 460,
  norm: 300,
  peak: 0.73,
  at: 150,
  from: 24,
  full: 140,
  centre: 0.032,
  lift: 0.018,
  verge: 0.34,
  vergeFull: 60,
  wide: 0.4,
  rise: 0.11,
  rim: [0.45, 0.95],
  tint: [1, 0.93, 0.8],
} as const

export const nightHandover = { from: 0.3, to: 0.56, ease: 0.7, snap: 0.002, jump: 0.1 } as const

export const nightBuild = { near: 0.02, budget: 0.7, rows: 64, check: 2 } as const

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

export const beamSpread = 'vec3 beamSpread = vec3(0.0);'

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
  const spread = fragmentShader.includes(beamSpread)
    ? `
			#if UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_MAPS
			beamSpread += directLight.color * saturate( dot( beamBent, directLight.direction ) ) * beamReturn;
			#endif`
    : ''
  const scatter = `
		{
			float beamFlat = saturate( dot( geometryNormal, directLight.direction ) );
			vec3 beamBent = normalize( mix( geometryNormal, directLight.direction, ${headBeam.backscatter.toFixed(2)} ) );
			float beamReturn = mix( ${near.toFixed(2)}, ${far.toFixed(2)}, smoothstep( ${from.toFixed(1)}, ${to.toFixed(1)}, distance( spotLight.position, geometryPosition ) ) );${spread}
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

function mainBeam(across: number, upward: number, above: number = mainPattern.above) {
  const { height } = headBeam
  const { far, from, fade, furthest, centre, wide, share, most } = mainPattern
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
  return reach * beamRim(across, upward)
}

export function highBeam(across: number, upward: number, kerb: 1 | -1) {
  return Math.max(lowBeam(across, upward, kerb), mainBeam(across, upward))
}

export function nightReach(across: number, upward: number, furthest: number) {
  const { height } = headBeam
  const ahead = height / Math.max(height / furthest, -Math.tan(upward))
  return Math.hypot(ahead, ahead * Math.tan(across), height)
}

export function nightLow(across: number, upward: number, kerb: 1 | -1) {
  const { cutoff, kick, kickTop, height } = headBeam
  const look = nightPattern
  const line = cutoff + Math.min(Math.max(0, across * kerb) * kick, kickTop)
  const lit = smooth(line + look.edge, line - look.edge, upward)
  const distance = height / Math.max(height / look.hold, -Math.tan(upward))
  const side = distance * Math.tan(across)
  const ahead = smooth(look.rise[0], look.rise[1], distance)
  const past = Math.max(0, distance - look.fade[0]) / look.fade[1]
  const ground =
    (look.base * (look.near + (1 - look.near) * ahead) * Math.exp(-((side / look.verge) ** 2)) +
      look.core *
        (look.coreNear + (1 - look.coreNear) * ahead) *
        Math.exp(-((across / look.coreWide) ** 2))) /
    (1 + past ** 2 + look.tail * past ** 4)
  const spill =
    look.spill *
    Math.exp(-((across / look.spillWide) ** 2)) *
    Math.exp(-Math.abs(upward - line) / look.spillRise)
  const far = nightReach(across, upward, look.hold)
  const { hot } = dippedPattern
  const even = (look.norm * far) / (hot * hot + height * height)
  return (lit * ground * even + spill) * beamRim(across, upward, look.rim)
}

const hotSpot =
  (nightPattern.base + nightPattern.core) / (dippedPattern.hot ** 2 + headBeam.height ** 2)

const mainTop = () => hotSpot * nightMain.peak * nightMain.norm * nightMain.at ** nightMain.decay

function mainRow(upward: number) {
  const { from, full, vergeFull, lift, verge, rise } = nightMain
  if (upward < 0) {
    const along = headBeam.height / Math.max(1e-6, -Math.tan(upward))
    return { core: smooth(from, full, along), side: verge * smooth(from, vergeFull, along) }
  }
  return {
    core: Math.exp(-((upward / lift) ** 2)),
    side: verge / (1 + (upward / rise) ** 2) ** 2,
  }
}

function mainSpread({ core, side }: ReturnType<typeof mainRow>, turn: number) {
  const { centre, wide } = nightMain
  return core * Math.exp(-((turn / centre) ** 2)) + side / (1 + (turn / wide) ** 2)
}

export function nightHigh(across: number, upward: number, kerb: 1 | -1): Tint {
  const { decay, norm, rim } = nightMain
  const far = nightReach(across, upward, nightPattern.hold)
  const dipped =
    (nightLow(across, upward, kerb) * norm * far ** (decay - nightPattern.decay)) /
    nightPattern.norm
  const main = mainTop() * mainSpread(mainRow(upward), across) * beamRim(across, upward, rim)
  return nightMain.tint.map((tone) => dipped + main * tone) as [number, number, number]
}

type Pixels = Uint16Array<ArrayBuffer>
type Painter = (row: number) => void

const emptyCookie = () =>
  new Uint16Array(headBeam.cookie.width * headBeam.cookie.height * 4) as Pixels

function nightRows(low: Pixels, high: Pixels, kerb: 1 | -1): Painter {
  const { width, height } = headBeam.cookie
  const { cutoff, kick, kickTop, height: lamp, angle } = headBeam
  const look = nightPattern
  const main = nightMain
  const reach = Math.tan(angle)
  const base = dippedPattern.hot ** 2 + lamp * lamp
  const half = THREE.DataUtils.toHalfFloat
  const one = half(1)
  const bend = (main.decay - look.decay) / 2
  const scale = main.norm / look.norm
  const edge = Math.max(look.rim[1], main.rim[1])
  const columns = Array.from({ length: width }, (_, column) => {
    const turn = Math.atan((((column + 0.5) / width) * 2 - 1) * reach)
    return {
      turn,
      slant: Math.tan(turn),
      line: cutoff + Math.min(Math.max(0, turn * kerb) * kick, kickTop),
      core: look.core * Math.exp(-((turn / look.coreWide) ** 2)),
      spill: look.spill * Math.exp(-((turn / look.spillWide) ** 2)),
    }
  })
  return (row) => {
    const upward = Math.atan((((row + 0.5) / height) * 2 - 1) * reach)
    const near = lamp / Math.max(lamp / look.hold, -Math.tan(upward))
    const ahead = smooth(look.rise[0], look.rise[1], near)
    const wide = look.base * (look.near + (1 - look.near) * ahead)
    const middle = look.coreNear + (1 - look.coreNear) * ahead
    const past = Math.max(0, near - look.fade[0]) / look.fade[1]
    const falloff = look.norm / (1 + past ** 2 + look.tail * past ** 4) / base
    const spread = mainRow(upward)
    const top = mainTop()
    for (let column = 0; column < width; column++) {
      const index = (row * width + column) * 4
      low[index + 3] = high[index + 3] = one
      const { turn, slant, line, core, spill } = columns[column] as (typeof columns)[number]
      const off = Math.sqrt(turn * turn + upward * upward) / angle
      if (off >= edge) continue
      const lit = smooth(line + look.edge, line - look.edge, upward)
      const side = near * slant
      const squared = near * near + side * side + lamp * lamp
      let dipped = 0
      if (lit > 0)
        dipped =
          lit *
          (wide * Math.exp(-((side / look.verge) ** 2)) + core * middle) *
          falloff *
          Math.sqrt(squared)
      dipped += spill * Math.exp(-Math.abs(upward - line) / look.spillRise)
      dipped *= 1 - smooth(look.rim[0], look.rim[1], off)
      const level = half(dipped)
      low[index] = low[index + 1] = low[index + 2] = level
      const kept = dipped * scale * squared ** bend
      const raised = top * mainSpread(spread, turn) * (1 - smooth(main.rim[0], main.rim[1], off))
      for (let channel = 0; channel < 3; channel++)
        high[index + channel] = half(kept + raised * (main.tint[channel] ?? 1))
    }
  }
}

export function nightCookiePixels(kerb: 1 | -1) {
  const low = emptyCookie()
  const high = emptyCookie()
  const paint = nightRows(low, high, kerb)
  for (let row = 0; row < headBeam.cookie.height; row++) paint(row)
  return { low, high }
}

function dayRows(dipped: Pixels, main: Pixels, kerb: 1 | -1): Painter {
  const { width, height } = headBeam.cookie
  const { cutoff, kick, kickTop, edge, glare, glareRise, height: lamp, angle, rim } = headBeam
  const { hot, near, rise, fade: dim, verge, core, coreWide } = dippedPattern
  const { far, from, fade, furthest, centre, wide, share, most, above } = mainPattern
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
  return (row) => {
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
}

export function headlightCookiePixels(kerb: 1 | -1) {
  const dipped = emptyCookie()
  const main = emptyCookie()
  const paint = dayRows(dipped, main, kerb)
  for (let row = 0; row < headBeam.cookie.height; row++) paint(row)
  return { dipped, main }
}

function cookieTexture() {
  const { width, height } = headBeam.cookie
  const texture = new THREE.DataTexture(
    emptyCookie(),
    width,
    height,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  )
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  return texture
}

class CookiePair {
  ready = false
  readonly low = cookieTexture()
  readonly high = cookieTexture()
  private paint: Painter | null = null
  private row = 0

  constructor(
    private painter: (low: Pixels, high: Pixels, kerb: 1 | -1) => Painter,
    private kerb: 1 | -1,
  ) {}

  build(budget: number = Number.POSITIVE_INFINITY) {
    if (this.ready) return true
    const until = performance.now() + budget
    this.paint ??= this.painter(
      this.low.image.data as Pixels,
      this.high.image.data as Pixels,
      this.kerb,
    )
    const { height } = headBeam.cookie
    const last = Number.isFinite(budget) ? Math.min(height, this.row + nightBuild.rows) : height
    while (this.row < last) {
      this.paint(this.row++)
      if (this.row % nightBuild.check === 0 && performance.now() >= until) break
    }
    if (this.row < height) return false
    this.paint = null
    this.low.needsUpdate = this.high.needsUpdate = true
    this.ready = true
    return true
  }
}

export interface BeamCookies {
  day: CookiePair
  night: CookiePair
}

export function headlightCookies(kerb: 1 | -1) {
  const cookies: BeamCookies = {
    day: new CookiePair(dayRows, kerb),
    night: new CookiePair(nightRows, kerb),
  }
  const { low: dipped, high: main } = cookies.day
  for (const { low, high } of [cookies.day, cookies.night]) {
    low.userData.beam = { cookies, high: false }
    high.userData.beam = { cookies, high: true }
  }
  dipped.addEventListener('dispose', () => cookies.night.low.dispose())
  main.addEventListener('dispose', () => cookies.night.high.dispose())
  return { dipped, main }
}

type Tint = readonly [red: number, green: number, blue: number]

export const lampTint = {
  day: [1, 0.862, 0.815],
  bulb: [1, 0.8, 0.56],
  led: [1, 0.94, 0.9],
} as const satisfies Record<'day' | LampKind, Tint>

export const nightTail = { angle: 1.35, penumbra: 1, share: 0.5 } as const

interface DayTail {
  angle: number
  penumbra: number
  color: THREE.Color
}

function softenTail(light: THREE.SpotLight, share: number) {
  const data = light.userData as { day?: DayTail }
  if (!data.day) {
    if (light.color.r <= light.color.g * 4) return
    data.day = { angle: light.angle, penumbra: light.penumbra, color: light.color.clone() }
  }
  const { angle, penumbra, color } = data.day
  light.angle = angle + (nightTail.angle - angle) * share
  light.penumbra = penumbra + (nightTail.penumbra - penumbra) * share
  light.color.copy(color).multiplyScalar(1 + (nightTail.share - 1) * share)
}

export function duskShare(dim: number) {
  return smooth(nightHandover.from, nightHandover.to, dim)
}

export function handOver(share: number, left: number, right: number) {
  const both = left + right
  if (share < 0.25) {
    const lent = right * share * 4
    return { left: left + lent, right: right - lent, night: [false, false] }
  }
  if (share < 0.75) {
    const passed = both * (share - 0.25) * 2
    return { left: both - passed, right: passed, night: [false, true] }
  }
  const back = left * (share - 0.75) * 4
  return { left: back, right: both - back, night: [true, true] }
}

function beamOf(light: THREE.SpotLight | undefined) {
  return light?.map?.userData.beam as { cookies: BeamCookies; high: boolean } | undefined
}

function aimBeam(light: THREE.SpotLight, night: boolean) {
  const beam = beamOf(light)
  if (!beam) return
  const pair = beam.cookies[night ? 'night' : 'day']
  const map = beam.high ? pair.high : pair.low
  if (light.map !== map) light.map = map
  if (!night) {
    light.decay = headBeam.decay
    light.color.setRGB(...lampTint.day)
    return
  }
  const { decay, norm } = beam.high ? nightMain : nightPattern
  if (beam.high) light.distance = nightMain.reach
  light.decay = decay
  const [red, green, blue]: Tint = lampTint[light.userData.kind === 'led' ? 'led' : 'bulb']
  light.color.setRGB(red, green, blue).multiplyScalar(1 / norm)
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
  veil: { from: 7, to: 24, along: 0.4, thick: [1, 1.7], keep: 0.6 },
} as const

export function veilKept(haze: number) {
  const { thick, keep } = hazeLook.veil
  return smooth(thick[0], thick[1], haze) * keep
}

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

export const beamVeil = `
float beamVeil(float along, float struck, float kept) {
  float close = smoothstep(0.0, ${hazeLook.veil.along.toFixed(2)}, along) * (1.0 - smoothstep(${hazeLook.veil.from.toFixed(1)}, ${hazeLook.veil.to.toFixed(1)}, struck));
  return 1.0 - close * (1.0 - kept);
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
uniform float beamKept;
uniform float floorHeight;
uniform sampler2D softDepth;
uniform vec2 softSize;
uniform float softShare;
varying vec3 hazeEye;
varying vec3 hazeRay;
varying vec2 hazeUp;
varying vec2 hazeLens;
${beamGlow}
${beamVeil}
void main() {
  float span = length(hazeRay);
  vec3 ray = hazeRay / span;
  float limit = 200.0;
  if (softShare > 0.5) {
    float depth = texture2D(softDepth, gl_FragCoord.xy / softSize).x;
    if (depth > 0.0) limit = min(limit, hazeLens.x / (depth * 2.0 - 1.0 + hazeLens.y) * span / hazeUp.y);
  }
  float glow = beamLevel * ${hazeLook.strength.toFixed(2)} * beamGlow(hazeEye.x, hazeEye.y, hazeEye.z, cameraPosition.y - floorHeight, ray.x, ray.y, ray.z, hazeUp.x / span, limit, beamHigh) * beamVeil(ray.z, hazeEye.z + ray.z * limit, beamKept);
  if (glow <= 0.0) discard;
  gl_FragColor = vec4(vec3(1.0, 0.905, 0.83) * glow, 0.0);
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
  vec4 mvPosition = viewMatrix * vec4(world + facing * 0.03, 1.0);
  if (spread.x >= 1.0) mvPosition.xyz *= 1.0 - min(0.5, ${haloLook.lift.toFixed(2)} / length(mvPosition.xyz));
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

type Turns = readonly (readonly Spot[] | undefined)[]

function blinkers(spots: readonly Spot[]): Spot[] {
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
  const [front = blinkers(heads), rear = blinkers(tails), headLenses, tailLenses] = turns
  const near = (lenses: readonly Spot[] | undefined, [known]: readonly Spot[]) => {
    const kept = lenses?.filter(([, y]) => !known || Math.abs(y - known[1]) < haloLook.stray)
    return kept?.length ? kept : undefined
  }
  const lenses = [near(headLenses, heads), near(tailLenses, tails)]
  const faint = (spots: readonly Spot[] | undefined, x: number) => {
    const beside = spots?.filter(([other]) => Math.sign(other) === Math.sign(x)).length ?? 1
    return 1 / Math.sqrt(Math.max(1, beside))
  }
  return [lenses[0] ?? heads, lenses[1] ?? tails, front, rear].flatMap((spots, lamp) =>
    spots.map((at) => ({
      at,
      aim: [0, 0, lamp % 2 ? 1 : -1] as Spot,
      lamp,
      size: 1,
      strength: faint(lenses[lamp], at[0]),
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
  private lit: THREE.SpotLight[] = []
  private share = -1
  private dim = 0
  private seen = 0
  private leap = true
  private unsent: THREE.Texture[] = []
  private kept: BeamCookies | null = null

  constructor() {
    this.beamUniforms = {
      beamLevel: { value: 0 },
      beamHigh: { value: 0 },
      beamKept: { value: 1 },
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
    if (this.group.parent) this.readyCookies(beamOf(this.findHeads()[0])?.cookies)
  }

  private findHeads() {
    this.lit.length = 0
    for (const light of this.group.parent?.children ?? [])
      if (light instanceof THREE.SpotLight && light.map) this.lit.push(light)
    return this.lit
  }

  private readyCookies(cookies: BeamCookies | undefined) {
    if (!cookies) return
    const { day, night } = cookies
    const dim = nightfall.value
    if (this.kept !== cookies) {
      this.kept = cookies
      this.leap = true
      this.unsent = [night.low, night.high]
    }
    if (!day.ready && !night.ready) (duskShare(dim) < 0.5 ? day : night).build()
    else if (!night.ready && dim > nightBuild.near) night.build(nightBuild.budget)
    else if (!day.ready && dim < 1 - nightBuild.near) day.build(nightBuild.budget)
  }

  private followDusk() {
    const cookies = this.kept
    const dim = nightfall.value
    const now = performance.now()
    const dt = Math.min(0.1, Math.max(0, now - this.seen) / 1000)
    this.seen = now
    if (Math.abs(dim - this.dim) > nightHandover.jump) this.leap = true
    this.dim = dim
    const wanted = duskShare(dim)
    const ready =
      !cookies || (wanted < 1 && !cookies.day.ready ? false : wanted <= 0 || cookies.night.ready)
    if (!ready) {
      this.share = cookies?.night.ready ? 1 : 0
      return
    }
    if (this.leap) this.share = wanted
    else this.share += (wanted - this.share) * (1 - Math.exp(-dt / nightHandover.ease))
    if (Math.abs(wanted - this.share) < nightHandover.snap) this.share = wanted
    this.leap = false
  }

  private dressLights() {
    const heads = this.findHeads()
    this.readyCookies(beamOf(heads[0])?.cookies)
    this.followDusk()
    const { night } = handOver(this.share, 0, 0)
    for (const [index, light] of heads.entries()) aimBeam(light, night[Math.min(index, 1)] ?? false)
    for (const light of this.group.parent?.children ?? [])
      if (light instanceof THREE.SpotLight && !light.map) softenTail(light, this.share)
  }

  private shareLight() {
    const [left, right] = this.lit
    if (!left || !right || this.share <= 0 || this.share >= 1) return
    const dealt = handOver(this.share, left.intensity, right.intensity)
    left.intensity = dealt.left
    right.intensity = dealt.right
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
    this.shareLight()
    if (this.kept?.night.ready) {
      const texture = this.unsent.pop()
      if (texture) renderer.initTexture(texture)
    }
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
    this.dressLights()
    this.haloUniforms.blinkers.value.set(blinkers[0], blinkers[1])
    this.haloUniforms.headLevel.value = headLevel * (0.55 + haze * 0.6)
    this.haloUniforms.tailLevel.value = tailLevel
    this.haloUniforms.haloScale.value = viewportHeight * 0.5
    const level = this.beamUniforms.beamLevel
    if (level) level.value = headLevel * haze
    if (this.beamUniforms.beamHigh) this.beamUniforms.beamHigh.value = high
    if (this.beamUniforms.beamKept) this.beamUniforms.beamKept.value = veilKept(haze)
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
