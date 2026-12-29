import * as THREE from 'three'
import {
  fieldGrain,
  fieldNoiseShader,
  fieldPartsShader,
  fieldSteadyShader,
  fieldVariation,
} from './field-noise'
import { meadowNoise } from './ground'
import { roadBlocks } from './ground-blocks'
import { lightFromCorners } from './known-place'
import { beamSpread, dippedPattern, headBeam } from './lamps'
import { type Landscape, landscapeProfiles } from './landscapes'
import { originSteps } from './origin'
import { plainLight } from './plain-light'
import { type Roadway, roadLayout } from './road'
import { ConditionWindow, type RoadBed, type RoadWear, roadConditionLayout } from './road-condition'
import { roadSandiness, sandRange } from './road-sand'
import type { Scene } from './scenes/scene'
import { blocksKey, chooseBlocks, programKey } from './shader-choice'
import { litUnder, shareShelter, shelterLit, shelterShader } from './shelter'
import { slightTilts } from './slight-tilt'
import { slowClouds } from './slow-clouds'
import { pathSpan, WheelPaths } from './wheel-paths'
import type { Season } from './world'

export const asphaltLook = {
  albedo: 0.68,
  contrast: 0.82,
  sectionLength: 96,
  trackOffset: 0.76,
  trackWidth: 0.34,
  grain: 1.35,
  stones: { from: 0.38, to: 0.68, gain: 0.5, wet: 0.35 },
  fresh: 0.86,
  trackShade: 0.36,
  smooth: 0.45,
  crown: { width: 0.62, lift: 0.2 },
  gloss: 0.07,
  oilWidth: 0.3,
  oil: 0.15,
  skid: { half: 0.1, aside: 0.17, darken: 0.62, fade: [0.12, 0.4] as [number, number] },
  crumble: 0.34,
  whole: 0.03,
  bite: { dirt: 0.55, broken: 0.75 },
  sand: { ...sandRange, low: 0.12, high: 0.48, soft: [0.14, 0.5] as [number, number] },
  lane: { tone: 0.07, seam: 0.022 },
  tar: 0.68,
  sealZone: [0.38, 0.54] as [number, number],
  crossSeal: 0.5,
  cracking: {
    coarse: [0.62, 0.95] as [number, number],
    fine: [0.21, 0.28] as [number, number],
    warp: 0.34,
    width: 0.014,
    lump: [0.55, 0.11] as [number, number],
    from: { worn: 0.8, broken: 0.7 },
    placeWeight: 0.45,
    ageWeight: 0.5,
    edgeIn: 0.5,
    edgeBand: 0.42,
    darken: 0.55,
    hairline: { offset: 0.3, run: 0.045, from: 0.66 },
  },
  roughness: { top: 0.82, binder: 1 },
  cavity: 0.12,
  joint: { tiltLeast: 3, tiltMost: 8, jitter: 0.3, overband: 0.06, blend: 0.4 },
  patch: { cell: 23, shortest: 5, longest: 15, worn: 0.15, broken: 0.24, turn: 0.026 },
}

export const longestStep = 1e4
export const roadStepShader = `float roadStep(float step) { return abs(step) < ${longestStep.toFixed(1)} ? step : ${longestStep.toFixed(1)}; }
vec2 roadStepPair(vec2 step) { return vec2(roadStep(step.x), roadStep(step.y)); }`

export const tarmacTone = { wet: '#a9b1b6', dry: '#cbc9c4' } as const
const paleTarmac = new THREE.Color(tarmacTone.dry)
const wetTarmac = new THREE.Color(tarmacTone.wet)

export function dryTarmac(target: THREE.Color, landscape: Landscape, noon: number) {
  const scene: Scene = landscapeProfiles[landscape]
  return target.set(scene.asphalt ?? tarmacTone.dry).lerp(paleTarmac, 1 - noon)
}

export function tarmacRatio(target: THREE.Color, dry: THREE.Color) {
  return target.setRGB(dry.r / wetTarmac.r, dry.g / wetTarmac.g, dry.b / wetTarmac.b)
}

export const asphaltGrain = { painted: 1, photo: 5 / 6 }

export const moonGloss = 0.2

export const wetBeams: Record<Landscape, readonly [film: number, pool: number, rim: number]> = {
  fjord: [0.8, 0.8, 0.25],
  canyon: [0.8, 0.8, 0.25],
  highlands: [0.8, 0.8, 0.25],
  alpine: [0.68, 0.55, 0.25],
  desert: [0.8, 0.8, 0.25],
  forest: [0.45, 0.35, 0.25],
  jungle: [0.6, 0.45, 0.25],
}

export const wetBeamSky = { night: 0.02, day: 0.3, share: 0.45 } as const

export const wetLook = {
  damp: { full: 0.5, spread: 1.1, soft: 0.34 },
  sheet: [0.46, 0.96],
  linger: { from: [0.06, 0.42], share: 1 },
  darken: [0.5, 0.36],
  richer: 0.3,
  hold: { track: 0.42, seam: 0.5, low: 1.5, vary: 1.7 },
  run: { base: 0.14, track: 0.42, low: 2.6, vary: 2.6 },
  lie: { long: 0.5, soft: 0.085, stone: 0.075, fine: 0.09 },
  puddleDiffuse: 0.42,
  soak: 0.72,
  soakReach: 0.2,
  beamMost: [0.92, 0.98],
  filmRough: [0.66, 0.4],
  dampRough: 0.86,
  puddleSheen: 0.62,
  filmNight: 1.3,
  envWet: 0.42,
  mirror: {
    base: [0.015, 0.06],
    film: [0.6, 1],
    filmPower: 3.5,
    pool: 1,
    rippled: 0.3,
    blur: [3.2, 0.4],
    beaten: 0.8,
    tilt: 0.5,
    lift: 0.42,
    grain: 0.5,
    exposure: 1,
    power: 4.4,
    reach: 40,
    trace: 1.15,
    least: 0.01,
  },
  rings: { cells: 3.4, relief: 0.0075, film: 0.3, near: [5, 17], crown: 0.22 },
  mist: 0.2,
  glintAcross: 0.05,
  glintAlong: 1.25,
  glintFilm: 0.5,
  glintFade: 0.06,
  glintTurn: 0.35,
  layAcross: [0.05, 0.055],
  layRise: [0, 0.9],
  layAlong: 1.7,
  layGain: 0.5,
  layRagged: 1.5,
  layBreak: [0.38, 0.64],
  layGap: [0.44, 0.55],
  streakReach: 9,
  streakTaps: 7,
  streakSoft: 0.12,
  streakRough: [0.5, 0.3],
  glintGain: 0.7,
  edge: 0.03,
  sunAcross: 0.045,
  sunAlong: 0.35,
  sunNear: [6, 30],
  sunStreak: 22,
  sunSpread: 0.3,
  sunGlow: 3,
  skyToward: 1.7,
  skyAway: 0.45,
  shadeAway: 0.72,
} as const

export function nightFilm(dim: number) {
  return 1 + (wetLook.filmNight - 1) * Math.min(1, Math.max(0, dim)) ** 3
}
export const drySheen = { power: 9, gain: 0.26, wetKeep: 0.4, grain: 1.6, track: 0.5 } as const

const fixed = (value: number, digits = 3) => value.toFixed(digits)

const dippedBeam = `float dippedBeam(float aside, float upward) {
  float lit = smoothstep(${fixed(headBeam.cutoff + headBeam.edge, 4)}, ${fixed(headBeam.cutoff - headBeam.edge, 4)}, upward);
  float along = ${fixed(headBeam.height, 3)} / max(${fixed(headBeam.height / dippedPattern.hot, 5)}, -upward);
  float side = along * aside;
  float ahead = smoothstep(${fixed(dippedPattern.rise[0], 1)}, ${fixed(dippedPattern.rise[1], 1)}, along);
  float past = max(along - ${fixed(dippedPattern.fade[0], 1)}, 0.0) / ${fixed(dippedPattern.fade[1], 1)};
  float ground = ((${fixed(dippedPattern.near, 3)} + ${fixed(1 - dippedPattern.near, 3)} * ahead) * exp(-side * side / ${fixed(dippedPattern.verge ** 2, 2)}) + ${fixed(dippedPattern.core, 3)} * ahead * exp(-aside * aside / ${fixed(dippedPattern.coreWide ** 2, 5)})) / (1.0 + past * past);
  float spreadOver = (along * along + side * side + ${fixed(headBeam.height ** 2, 4)}) / ${fixed(dippedPattern.hot ** 2 + headBeam.height ** 2, 3)};
  float fringe = exp(-aside * aside / 0.52);
  float rim = 1.0 - smoothstep(${fixed(headBeam.rim[0] * headBeam.angle, 4)}, ${fixed(headBeam.rim[1] * headBeam.angle, 4)}, length(vec2(aside, upward)));
  return (lit * ground * spreadOver + ${fixed(headBeam.glare, 4)} * fringe * exp(-abs(upward - ${fixed(headBeam.cutoff, 4)}) / ${fixed(headBeam.glareRise, 4)}) * (1.0 - lit)) * rim;
}`

export const mainAnswer = {
  near: 14,
  least: 0.5,
  most: 1.4,
  paintMost: 1.1,
  loosen: { from: 60, most: 1.8 },
  half: 130,
  fade: [300, 420],
  board: 0.75,
  paint: 0.55,
  from: 24,
  full: 80,
  centre: 0.045,
  share: 0.5,
  wide: 0.34,
  rise: 1.15,
} as const

const lampLimit = (most: number, reach: string) =>
  `${fixed(most, 2)} * clamp(${reach} * ${fixed(1 / mainAnswer.loosen.from, 6)}, 1.0, ${fixed(mainAnswer.loosen.most, 2)}) * mix(${fixed(mainAnswer.least, 2)}, 1.0, min(1.0, ${reach} * ${reach} * ${fixed(1 / mainAnswer.near ** 2, 6)}))`

const mainBeam = `float mainBeam(float aside, float upward, float away) {
  float above = max(upward, 0.0) * ${fixed(mainAnswer.rise, 2)};
  float turned = aside * aside + above * above;
  float opening = upward < 0.0 ? smoothstep(${fixed(mainAnswer.from, 1)}, ${fixed(mainAnswer.full, 1)}, ${fixed(headBeam.height, 3)} / max(1e-3, -upward)) : 1.0;
  float spread = ${fixed(mainAnswer.share, 3)} * exp(-turned * ${fixed(1 / mainAnswer.centre ** 2, 2)}) + ${fixed(1 - mainAnswer.share, 3)} / (1.0 + turned * ${fixed(1 / mainAnswer.wide ** 2, 3)});
  float far = away * ${fixed(1 / mainAnswer.half, 6)};
  return opening * spread / (1.0 + far * far) * (1.0 - smoothstep(${fixed(mainAnswer.fade[0], 1)}, ${fixed(mainAnswer.fade[1], 1)}, away));
}`

export const markingLook = {
  color: '#c6c4b8',
  roughness: 0.72,
  loss: [0.1, 0.22] as [number, number],
  soft: [0.03, 0.2] as [number, number],
  softFoot: [0.01, 0.3] as [number, number],
  clear: 0.02,
  dust: [0.06, 0.2] as [number, number],
  rag: 0.32,
  ragNear: 45,
  retro: 2.6,
  returnSharpness: 16,
}

export const creepLook = {
  tuftInset: 0.04,
  worn: 0.6,
  share: { fresh: 0, worn: 0.02, broken: 0.045 },
  scale: [0.25, 0.5],
  height: [0.35, 0.8],
} as const

export function crumbleBand({ edgeInset }: Roadway) {
  return Math.min(asphaltLook.crumble, edgeInset - roadLayout.edgeWidth / 2 - asphaltLook.whole)
}

export const markingWear: Record<RoadWear, number> = { fresh: 0, worn: 0, broken: 1.5 }

export const roadWearLook: Record<RoadWear, [dirt: number, damage: number, repairs: number]> = {
  fresh: [0.25, 0, 0],
  worn: [1, 0, 1],
  broken: [1, 1, 1],
}

function easeBetween(from: number, to: number, value: number) {
  const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return amount * amount * (3 - 2 * amount)
}

export function crackPatch(
  pixels: Uint8Array,
  x: number,
  z: number,
  offset: number,
  roadway: Roadway,
  wear: RoadWear,
) {
  const { cracking, trackOffset, trackWidth } = asphaltLook
  const [, damage, aged] = roadWearLook[wear]
  const across = Math.abs(offset)
  const inner = (across - roadway.lane + trackOffset) / trackWidth
  const outer = (across - roadway.lane - trackOffset) / trackWidth
  const tracks = Math.exp(-inner * inner) + Math.exp(-outer * outer)
  const band = (across - roadway.halfWidth + cracking.edgeIn) / cracking.edgeBand
  const place = Math.max(easeBetween(0.05, 0.6, tracks), Math.exp(-band * band))
  const age = fieldVariation(pixels, x * 2.3 + 71, z * 2.3 + 13)
  const [wide, long] = cracking.lump
  const lump =
    fieldGrain(pixels, x * wide + 17, z * long + 3) * 0.65 +
    fieldGrain(pixels, x * wide * 2.4 + 41, z * long * 2.4 + 29) * 0.35
  const score = lump + (place - 0.6) * cracking.placeWeight + (age - 0.5) * cracking.ageWeight
  const from = cracking.from.worn + (cracking.from.broken - cracking.from.worn) * damage
  return { zone: easeBetween(from, from + 0.1, score) * aged, place }
}

function roadConditionTexture(data: Uint8Array) {
  const { rows, columns } = roadConditionLayout
  const texture = new THREE.DataTexture(data, columns, rows, THREE.RGBAFormat)
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const spotsBegin = 'SpotLight spotLight;'
const spotsEnd = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'

export function steadyLamps(fragmentShader: string) {
  const [film, puddle] = wetLook.streakRough
  return fragmentShader
    .replace(
      spotsBegin,
      `${spotsBegin}
	float roadOwnRough = material.roughness;
	vec3 roadOwnNormal = geometryNormal;
	material.roughness = mix( material.roughness, mix( ${film.toFixed(2)}, ${puddle.toFixed(2)}, roadStreakPuddle ), roadSheet );
	geometryNormal = normalize( mix( geometryNormal, nonPerturbedNormal, roadSheet ) );`,
    )
    .replace(
      spotsEnd,
      `#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	material.roughness = roadOwnRough;
	geometryNormal = roadOwnNormal;
#endif
${spotsEnd}`,
    )
}

const cells = `
float roadCells(vec2 p) {
  vec2 cell = floor(p);
  vec2 local = p - cell;
  float nearest = 8.0;
  float second = 8.0;
  for (int row = -1; row <= 1; row++) {
    for (int column = -1; column <= 1; column++) {
      vec2 offset = vec2(float(column), float(row));
      vec2 id = mod(cell + offset, 512.0);
      vec2 seed = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453);
      float reach = length(offset + seed - local);
      if (reach < nearest) {
        second = nearest;
        nearest = reach;
      } else if (reach < second) second = reach;
    }
  }
  return second - nearest;
}
`

const ripples = `
vec2 roadRipple(vec2 p, float time) {
  vec2 cell = floor(p);
  vec2 local = p - cell;
  vec2 total = vec2(0.0);
  for (int row = -1; row <= 1; row++) {
    for (int column = -1; column <= 1; column++) {
      vec2 offset = vec2(float(column), float(row));
      vec2 id = mod(cell + offset, 512.0);
      vec2 seed = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453);
      float clock = time * (1.5 + seed.y * 1.3) + seed.x * 9.0;
      float phase = fract(clock);
      vec2 jump = fract(seed * 7.31 + floor(clock) * vec2(0.37, 0.71));
      float size = 0.35 + fract(jump.x * 17.3 + jump.y * 5.1) * 0.65;
      float reach = length(local - offset - 0.15 - jump * 0.7);
      float front = reach - phase * 0.8 * size;
      total.x += sin(front * 46.0) * exp(-abs(front) * 15.0) * (1.0 - phase) * (1.0 - phase) * size;
      total.y += exp(-reach * reach * 900.0) * (1.0 - smoothstep(0.05, 0.16, phase)) * size;
    }
  }
  return total;
}
`

export const boardRetro = { gain: 2.4, width: 0.62, sharpness: 10, open: 0.35 } as const

function boardReach() {
  return `  vec3 boardBeam = boardWorld - boardLamp;
  float boardReachLength = length(boardBeam);
  vec3 boardRay = boardBeam / max(boardReachLength, 1e-3);
  float boardAhead = dot(boardRay, boardAim);
  float boardUpward = dot(boardRay, boardRise);
  float boardAcross = sqrt(max(0.0, 1.0 - boardAhead * boardAhead - boardUpward * boardUpward));
  float boardCone = smoothstep(0.0, 0.25, boardAhead) * exp(-boardAcross * boardAcross / ${(boardRetro.width ** 2).toFixed(4)})
    * mix(1.0, ${boardRetro.open.toFixed(3)}, smoothstep(${(headBeam.cutoff - headBeam.edge * 2).toFixed(4)}, ${(headBeam.cutoff + headBeam.kickTop).toFixed(4)}, boardUpward))
    * (1.0 - smoothstep(${(headBeam.reach * 0.7).toFixed(1)}, ${headBeam.reach.toFixed(1)}, boardReachLength));
  float boardToward = (boardUpward - ${fixed(headBeam.peak, 4)}) / ${fixed(headBeam.peakSpread, 4)};
  boardCone *= ${fixed(headBeam.floor, 4)} * min(1.0, pow(${fixed(headBeam.nearFade, 4)} / max(-boardUpward, 1e-3), 2.0)) + ${fixed(1 - headBeam.floor, 4)} / (1.0 + boardToward * boardToward);
  float boardReturn = pow(max(dot(normalize(cameraPosition - boardWorld), -boardRay), 0.0), ${boardRetro.sharpness.toFixed(1)});
  boardLit = boardCone * boardReturn / pow(max(boardReachLength, ${fixed(mainAnswer.near, 1)}), ${headBeam.decay.toFixed(2)}) * ${fixed(boardRetro.gain / Math.PI, 4)};
  if (boardHigh > 0.0) boardLit += boardHigh * ${fixed(mainAnswer.board / (headBeam.intensity * 2), 8)} * boardReturn * mainBeam(boardAcross, boardUpward, boardReachLength);
  boardMost = ${lampLimit(mainAnswer.most, 'boardReachLength')};`
}

export function retroreflective(
  material: THREE.MeshStandardMaterial,
  lamp: ReturnType<typeof roadMarkingMaterial>['lamp'],
  key: string,
) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      boardLamp: lamp.origin,
      boardAim: lamp.aim,
      boardRise: lamp.rise,
      boardLevel: lamp.level,
      boardHigh: lamp.high,
    })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 boardWorld;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nboardWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 boardWorld;
uniform vec3 boardLamp;
uniform vec3 boardAim;
uniform vec3 boardRise;
uniform float boardLevel;
uniform float boardHigh;
${mainBeam}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
float boardLit = 0.0;
float boardMost = 1.0;
if (boardLevel > 0.0) {
${boardReach()}
  totalEmissiveRadiance += diffuseColor.rgb * boardLevel * boardLit;
}`,
      )
  }
  material.customProgramCacheKey = () => `retroreflective-${key}`
  return material
}

const boardAnswer =
  'boardLevel * boardLit + dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(material.diffuseColor, vec3(1.0)), 1e-3)'
const paintAnswer = 'dot(reflectedLight.directDiffuse + totalEmissiveRadiance, vec3(0.3333))'

export function heldLamps(fragment: string, lit: string, answer: string, most: string) {
  return fragment.replace(
    spotsEnd,
    `if (${lit} > 0.0) {
  float lampsHeld = min(1.0, ${most} / max(${answer}, 1e-3));
  reflectedLight.directDiffuse *= lampsHeld;
  totalEmissiveRadiance *= lampsHeld;
}
${spotsEnd}`,
  )
}

function wrapFragment(material: THREE.Material, tag: string, change: (fragment: string) => string) {
  const compile = material.onBeforeCompile
  const key = programKey(material)
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.fragmentShader = change(shader.fragmentShader)
  }
  material.customProgramCacheKey = () => `${key()}-${tag}`
}

function settleBlocks(material: THREE.Material, land: { landscape?: Landscape; season?: Season }) {
  const compile = material.onBeforeCompile
  const key = programKey(material)
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    chooseBlocks(shader, roadBlocks(land.landscape, land.season))
  }
  material.customProgramCacheKey = () =>
    `${key()}-${blocksKey(roadBlocks(land.landscape, land.season))}`
}

export function holdBoards(material: THREE.Material) {
  wrapFragment(material, 'held', (fragment) =>
    heldLamps(fragment, 'boardLevel * boardLit', boardAnswer, 'boardMost'),
  )
}

export interface MarkingGround {
  tone: { value: THREE.Color }
  dirt: { value: THREE.Color }
  wetness: { value: number }
}

const bareGround = (): MarkingGround => ({
  tone: { value: new THREE.Color(tarmacTone.dry) },
  dirt: { value: new THREE.Color('#8d7f63') },
  wetness: { value: 0 },
})

export function roadMarkingMaterial(
  noise: THREE.IUniform,
  snow: THREE.IUniform = { value: 0 },
  ground: MarkingGround = bareGround(),
  land: { landscape?: Landscape; season?: Season } = {},
) {
  const wear = { value: markingWear.worn }
  const lamp = {
    origin: { value: new THREE.Vector3() },
    aim: { value: new THREE.Vector3(0, 0, -1) },
    rise: { value: new THREE.Vector3(0, 1, 0) },
    level: { value: 0 },
    high: { value: 0 },
  }
  const material = new THREE.MeshStandardMaterial({
    color: markingLook.color,
    roughness: markingLook.roughness,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      fieldNoiseMap: noise,
      markWear: wear,
      originSteps,
      markSnow: snow,
      markGround: ground.tone,
      markDirt: ground.dirt,
      markWet: ground.wetness,
      markLamp: lamp.origin,
      markAim: lamp.aim,
      markRise: lamp.rise,
      markLevel: lamp.level,
      markHigh: lamp.high,
    })
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec2 markPosition;\nvarying vec3 markWorld;\nvarying float markAcross;',
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nmarkWorld = (modelMatrix * vec4(position, 1.0)).xyz;\nmarkPosition = markWorld.xz;\nmarkAcross = uv.x;',
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying vec2 markPosition;
varying vec3 markWorld;
varying float markAcross;
uniform float markWear;
uniform float markSnow;
uniform vec3 markGround;
uniform vec3 markDirt;
uniform float markWet;
uniform vec3 markLamp;
uniform vec3 markAim;
uniform vec3 markRise;
uniform float markLevel;
uniform float markHigh;
${roadStepShader}
${meadowNoise}
${dippedBeam}
${mainBeam}`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
float markFoot = length(roadStepPair(fwidth(markPosition)));
float markStretch = smoothstep(0.3, 0.75, fieldVariationAt(markPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7)));
float markBlotch = 1.0 - fieldVariationAt(markPosition * 6.0 + vec2(91.0, 37.0), vec2(0.0, 6.0));
float markChip = fieldGrainAt(markPosition * 23.0, vec2(0.0, 23.0));
float markFleck = fieldGrainAt(markPosition * 71.0, vec2(0.0, 71.0));
float markCover = markBlotch * 0.5 + markChip * 0.32 + markFleck * 0.18;
float markLoss = (${markingLook.loss[0].toFixed(2)} + markStretch * markStretch * ${markingLook.loss[1].toFixed(2)}) * markWear;
float markSoft = mix(${markingLook.soft[0].toFixed(2)}, ${markingLook.soft[1].toFixed(2)}, smoothstep(${markingLook.softFoot[0].toFixed(2)}, ${markingLook.softFoot[1].toFixed(2)}, markFoot));
float markKept = smoothstep(markLoss - markSoft, markLoss + markSoft, markCover);
float markRagNear = 1.0 - smoothstep(${(markingLook.ragNear * 0.5).toFixed(1)}, ${markingLook.ragNear.toFixed(1)}, length(vViewPosition));
float markRag = (fieldGrainAt(markPosition * vec2(9.0, 5.5) + vec2(17.0, 3.0), vec2(0.0, 5.5)) * 0.65 + markStretch * 0.35) * ${markingLook.rag.toFixed(2)} * min(markWear, 1.2) * markRagNear;
float markFrayed = 1.0 - abs(markAcross - 0.5) * 2.0 - markRag;
float markBlur = min(0.13, roadStep(fwidth(markAcross))) + 0.02;
markKept = min(markKept, mix(1.0, smoothstep(-markBlur, markBlur, markFrayed), markRagNear));
if (markKept < ${markingLook.clear.toFixed(2)}) discard;
float markDrift = markSnow * (1.0 - shelterAt(markWorld));
if (markDrift > 0.0 && markStretch*0.52+markCover*0.48 < markDrift*0.81) discard;
float markThin = smoothstep(markLoss, markLoss + 0.22, markCover);
diffuseColor.rgb *= mix(0.72, 1.0, markThin) * (0.8 + markBlotch * 0.16 + markFleck * 0.1);
diffuseColor.rgb = mix(diffuseColor.rgb, markDirt * (0.7 + markChip * 0.4), min(0.5, mix(${markingLook.dust[0].toFixed(2)}, ${markingLook.dust[1].toFixed(2)}, markStretch) * markWear * (1.3 - markBlotch)));
diffuseColor.rgb = mix(markGround * ${(0.25 * asphaltLook.albedo).toFixed(4)} * (0.7 + markFleck * 0.6) * mix(1.0, 0.5, markWet), diffuseColor.rgb, markKept);`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
float markLit = 0.0;
float markMost = 1.0;
if (markLevel > 0.0) {
  vec3 markBeam = markWorld - markLamp;
  float markReach = length(markBeam);
  vec3 markRay = markBeam / max(markReach, 1e-3);
  float markAhead = dot(markRay, markAim);
  float markUpward = dot(markRay, markRise);
  float markAcrossBeam = sqrt(max(0.0, 1.0 - markAhead * markAhead - markUpward * markUpward));
  float markForward = max(markAhead, 1e-3);
  float markCone = smoothstep(0.0, 0.25, markAhead) * dippedBeam(markAcrossBeam / markForward, markUpward / markForward)
    * (1.0 - smoothstep(${(headBeam.reach * 0.7).toFixed(1)}, ${headBeam.reach.toFixed(1)}, markReach));
  float markReturn = pow(max(dot(normalize(cameraPosition - markWorld), -markRay), 0.0), ${markingLook.returnSharpness.toFixed(1)});
  markLit = markCone * ${(markingLook.retro / Math.PI).toFixed(4)} / pow(max(markReach, 2.0), ${headBeam.decay.toFixed(2)});
  if (markHigh > 0.0) markLit += markHigh * ${fixed(mainAnswer.paint / (headBeam.intensity * 2), 8)} * mainBeam(markAcrossBeam / markForward, markUpward / markForward, markReach);
  markLit *= markKept * markReturn;
  markMost = ${lampLimit(mainAnswer.paintMost, 'markReach')};
  totalEmissiveRadiance += diffuseColor.rgb * markLevel * markLit;
}`,
    )
    shader.fragmentShader = plainLight(shader.fragmentShader, 'markPosition')
    slowClouds(shader)
  }
  material.customProgramCacheKey = () => 'road-marking-worn-chipped-ragged-retroreflective'
  shelterLit(material)
  wrapFragment(material, 'held', (fragment) =>
    heldLamps(fragment, 'markLevel * markLit', paintAnswer, 'markMost'),
  )
  settleBlocks(material, land)
  return { material, wear, lamp }
}

export interface RoadBeam {
  position: THREE.Vector3
  aim: THREE.Vector3
  level: number
}

export const roadBeamLook = {
  count: 4,
  lamps: 2,
  glint: 9,
  color: 'vec3(1.0, 0.89, 0.82)',
} as const

export const roadSettle = { grit: [3, 0.6] } as const

const beamPlace = new THREE.Vector3()

const roadSlowVaryings = `varying vec4 roadSlow;
varying vec4 roadSides;
varying float roadBroad;`

const roadSlowVertex = `float slowAlong = -roadPosition.y;
roadBroad = fieldBroadAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));
roadSlow = vec4(
  fieldGrainAt(vec2(slowAlong * ${asphaltLook.cracking.hairline.run.toFixed(3)}, 40.0), vec2(-${asphaltLook.cracking.hairline.run.toFixed(3)}, 0.0)),
  fieldBroadAt(roadPosition * 0.9 + vec2(31.0, 7.0), vec2(0.0, 0.9)),
  fieldBroadAt(roadPosition * 2.3 + vec2(71.0, 13.0), vec2(0.0, 2.3)),
  fieldGrainAt(vec2(slowAlong * ${asphaltLook.cracking.hairline.run.toFixed(3)}, 62.0), vec2(-${asphaltLook.cracking.hairline.run.toFixed(3)}, 0.0)));
roadSides = vec4(
  fieldGrainAt(vec2(slowAlong * 0.028, 13.0), vec2(-0.028, 0.0)),
  fieldGrainAt(vec2(slowAlong * 0.028, -13.0), vec2(-0.028, 0.0)),
  fieldGrainAt(vec2(slowAlong * 0.031, 57.0), vec2(-0.031, 0.0)),
  fieldGrainAt(vec2(slowAlong * 0.031, -23.0), vec2(-0.031, 0.0)));`

export class RoadSurface {
  paths = new WheelPaths()
  window = new ConditionWindow()
  condition = roadConditionTexture(this.window.data)
  private uploaded = false
  private roadway: Roadway
  uniforms = {
    roadPaths: { value: this.paths.texture },
    roadPathCenter: { value: 0 },
    roadConditionMap: { value: this.condition },
    roadSpan: { value: new THREE.Vector3() },
    roadWetness: { value: 0 },
    roadWear: { value: new THREE.Vector3(1, 0, 1) },
    roadPuddleLevel: { value: 2 },
    roadDirtColor: { value: new THREE.Color('#8d7f63') },
    roadGravelColor: { value: new THREE.Color('#8f8d82') },
    roadVerge: { value: new THREE.Color('#7b9145') },
    roadSandy: { value: 0 },
    roadRain: { value: 0 },
    roadGlossKept: { value: 1 },
    roadFilmGain: { value: 1 },
    roadDryTint: { value: new THREE.Color(1, 1, 1) },
    roadSnow: { value: 0 },
    roadSky: { value: new THREE.Color() },
    roadLamps: { value: [new THREE.Vector3(), new THREE.Vector3()] },
    roadLampGlow: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
    roadLamplight: { value: 0 },
    roadBeamKept: { value: new THREE.Vector3(...wetBeams.fjord) },
    roadBeams: { value: Array.from({ length: roadBeamLook.count }, () => new THREE.Vector4()) },
    roadBeamAims: { value: Array.from({ length: roadBeamLook.count }, () => new THREE.Vector3()) },
    roadProbe: { value: null as THREE.CubeTexture | null },
    roadProbeLive: { value: 0 },
    roadProbeCentre: { value: new THREE.Vector3() },
  }
  beamSource: (() => { group: THREE.Object3D; beams: readonly RoadBeam[] } | null) | null = null
  material: THREE.MeshStandardMaterial
  marking: ReturnType<typeof roadMarkingMaterial>
  streakGain = 1
  private beamShare = 1
  private land: { landscape?: Landscape; season?: Season } = {}
  constructor(
    private asphalt: THREE.Texture,
    private photo: { albedo: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture } | null,
    noise: THREE.IUniform,
    time: THREE.IUniform,
    software: boolean,
    roadway: Roadway,
    landscape?: Landscape,
    season?: Season,
  ) {
    this.land.landscape = landscape
    this.land.season = season
    this.condition.onUpdate = () => {
      this.uploaded = true
    }
    this.material = new THREE.MeshStandardMaterial({
      map: photo?.albedo ?? asphalt,
      normalMap: photo?.normal ?? null,
      normalScale: new THREE.Vector2(0.6, 0.6),
      bumpMap: asphalt,
      bumpScale: photo ? 0.0006 : 0.0015,
      color: '#c4ccd1',
      roughness: 0.98,
    })
    this.marking = roadMarkingMaterial(
      noise,
      this.uniforms.roadSnow,
      {
        tone: { value: this.material.color },
        dirt: this.uniforms.roadDirtColor,
        wetness: this.uniforms.roadWetness,
      },
      this.land,
    )
    const orm = { value: photo?.orm ?? null }
    const { roughness, joint, patch, cracking } = asphaltLook
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, {
        fieldNoiseMap: noise,
        roadTime: time,
        originSteps,
        roadOrmMap: orm,
        roadWetnessField: this.uniforms.roadWetness,
        roadPuddleLevelField: this.uniforms.roadPuddleLevel,
        roadRainField: this.uniforms.roadRain,
        roadDryTint: this.uniforms.roadDryTint,
        roadSnowField: this.uniforms.roadSnow,
      })
      shareShelter(shader.uniforms)
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>\nvarying vec2 roadPosition;\nvarying float roadLane;\nvarying vec2 roadGrid;\nvarying float roadLevel;\n${roadSlowVaryings}\nuniform sampler2D fieldNoiseMap;\n${fieldNoiseShader}
${fieldPartsShader}`,
      )
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
roadPosition = (modelMatrix * vec4(position, 1.0)).xz;
roadLane = (uv.x - 0.5) * 2.0;
roadLevel = (modelMatrix * vec4(position, 1.0)).y;
roadGrid = vec2(uv.x, -roadPosition.y / ${roadConditionLayout.span.toFixed(1)});
${roadSlowVertex}`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
varying vec2 roadPosition;
varying float roadLane;
varying vec2 roadGrid;
varying float roadLevel;
${roadSlowVaryings}
uniform float roadWetnessField;
uniform float roadPuddleLevelField;
uniform float roadRainField;
uniform samplerCube roadProbe;
uniform float roadProbeLive;
uniform vec3 roadProbeCentre;
${shelterShader}
float roadOpen = 1.0;
uniform vec3 roadDryTint;
#define roadWetness (roadWetnessField * roadOpen)
#define roadPuddleLevel mix(2.0, roadPuddleLevelField, roadOpen)
#define roadRain (roadRainField * roadOpen)
uniform vec3 roadSpan;
uniform sampler2D roadConditionMap;
uniform sampler2D roadPaths;
uniform float roadPathCenter;
uniform vec3 roadWear;
uniform vec3 roadDirtColor;
uniform vec3 roadGravelColor;
uniform vec3 roadVerge;
uniform float roadSandy;
uniform float roadSnowField;
#define roadSnow (roadSnowField * roadOpen)
uniform vec3 roadSky;
uniform vec3 roadLamps[2];
uniform vec3 roadLampGlow[2];
uniform float roadLamplight;
uniform vec3 roadBeamKept;
uniform vec4 roadBeams[${roadBeamLook.count}];
${dippedBeam}
uniform vec3 roadBeamAims[${roadBeamLook.count}];
uniform float roadTime;
uniform float roadGlossKept;
uniform float roadFilmGain;
${photo ? 'uniform sampler2D roadOrmMap;' : ''}
${meadowNoise}
${roadStepShader}
float roadFoot = 0.0;
float roadLineWide(float offset, float width, float spread) {
  float reach = max(width, min(spread, roadFoot * 6.0) * 1.3);
  return (1.0 - smoothstep(reach * 0.5, reach, abs(offset))) * min(1.0, width / reach * 1.6);
}
float roadLine(float offset, float width) {
  return roadLineWide(offset, width, roadStep(fwidth(offset)));
}
${fieldSteadyShader}
float roadSurfaceNoise = -1.0;
mat2 roadSteps = mat2(0.0);
float roadSurfaceOnce() {
  if (roadSurfaceNoise < 0.0) roadSurfaceNoise = fieldVariationSteady(roadPosition * 45.0, vec2(0.0, 45.0), roadSteps[0] * 45.0, roadSteps[1] * 45.0);
  return roadSurfaceNoise;
}
${fieldPartsShader}
${slightTilts()}
${software ? '' : `${cells}${ripples}`}`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
roadOpen = 1.0 - shelterAt(vec3(roadPosition.x, roadLevel, roadPosition.y));
diffuseColor.rgb *= mix(roadDryTint, vec3(1.0), roadOpen);
vec2 roadGridCarry = vec2(0.0, originCarry(${(-1 / roadConditionLayout.span).toFixed(9)}));
vec4 roadState = texture2D(roadConditionMap, roadGrid + roadGridCarry);
float roadVariation = fieldVariationAt(roadPosition * 25.0, vec2(0.0, 25.0));
vec2 roadOrm = ${photo ? 'texture2D(roadOrmMap, vMapUv).rg' : 'vec2(0.0, 0.55)'};
bool roadShone = roadLamplight > 0.0 && (roadWetnessField > 0.0 || roadPuddleLevelField < 2.0);
if (roadShone || roadSnowField + roadWear.y > 0.0) roadSurfaceNoise = fieldVariationAt(roadPosition * 45.0, vec2(0.0, 45.0));
float roadOrmRough = mix(${roughness.binder.toFixed(2)}, ${roughness.top.toFixed(2)}, roadOrm.g);
float roadAcross = abs(roadGrid.x - 0.5) * roadSpan.x;
float roadAlong = -roadPosition.y;
vec2 roadFrame = vec2((roadGrid.x - 0.5) * roadSpan.x, roadAlong);
float roadAged = mix(0.3, 1.0, roadWear.z);
roadSteps = mat2(roadStepPair(dFdx(roadPosition)), roadStepPair(dFdy(roadPosition)));
roadFoot = length(abs(roadSteps[0]) + abs(roadSteps[1]));
float roadLaneFoot = roadStep(fwidth(roadFrame.x));
float roadPatchy = roadBroad + fieldFineAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));
float laneWander=((roadFrame.x > 0.0 ? roadSides.x : roadSides.y)-0.5)*0.44;
float trackSpan=${asphaltLook.trackWidth.toFixed(2)}*(0.9+roadPatchy*0.2);
float roadTrackInner = (roadAcross - roadSpan.y + ${asphaltLook.trackOffset.toFixed(2)}+laneWander) / trackSpan;
float roadTrackOuter = (roadAcross - roadSpan.y - ${asphaltLook.trackOffset.toFixed(2)}+laneWander) / trackSpan;
float roadTracks = exp(-roadTrackInner * roadTrackInner) + exp(-roadTrackOuter * roadTrackOuter);
float roadPatchCarry = originCarry(-1.0 / ${patch.cell.toFixed(1)});
float roadPatchAt = roadAlong / ${patch.cell.toFixed(1)} + roadPatchCarry;
float roadPatchSide = step(0.0, roadFrame.x) * 2.0 - 1.0;
float roadPatchIndex = mod(floor(roadPatchAt) + originWhole(-1.0 / ${patch.cell.toFixed(1)}, roadPatchCarry), 1024.0) + roadPatchSide * 0.311;
vec4 roadPatchRoll = vec4(fract(sin(roadPatchIndex * 12.9898) * 43758.5453), 0.0, 0.0, 0.0);
float roadPatchHas = step(roadPatchRoll.x, roadWear.z * (${patch.worn.toFixed(2)} + roadWear.y * ${patch.broken.toFixed(2)}));
float roadPatch = 0.0;
float roadPatchRim = 0.0;
vec2 roadPatchShape = vec2(0.0);
if (roadPatchHas > 0.0) {
roadPatchRoll.yzw = fract(sin(roadPatchIndex * vec3(78.233, 37.719, 61.37)) * 43758.5453);
roadPatchShape = fract(sin(roadPatchIndex * vec2(93.989, 27.113)) * 43758.5453);
float roadPatchHalfLength = mix(${(patch.shortest / 2).toFixed(1)}, ${(patch.longest / 2).toFixed(1)}, roadPatchRoll.y);
float roadPatchTurn = (roadPatchShape.x - 0.5) * ${(patch.turn * 2).toFixed(3)};
float roadPatchMid = roadSpan.y * (1.0 + (roadPatchRoll.w - 0.5) * 0.5);
float roadPatchHalfWidth = (roadSpan.y - abs(roadPatchMid - roadSpan.y)) * mix(0.55, 0.95, roadPatchRoll.z) - roadPatchHalfLength * abs(roadPatchTurn) - 0.05;
vec2 roadPatchLocal = vec2(abs(roadFrame.x) - roadPatchMid, fract(roadPatchAt) * ${patch.cell.toFixed(1)} - ${(patch.cell / 2).toFixed(1)} - (roadPatchShape.y - 0.5) * (${(patch.cell - 1).toFixed(1)} - 2.0 * roadPatchHalfLength));
roadPatchLocal = mat2(1.0, roadPatchTurn, -roadPatchTurn, 1.0) * roadPatchLocal;
float roadPatchBox = max(abs(roadPatchLocal.x) - roadPatchHalfWidth, abs(roadPatchLocal.y) - roadPatchHalfLength);
float roadPatchEdge = min(roadStep(fwidth(roadPatchBox)) * 0.7, 0.08) + 0.004;
roadPatch = (1.0 - smoothstep(-roadPatchEdge, roadPatchEdge, roadPatchBox)) * roadPatchHas;
roadPatchRim = roadLine(roadPatchBox, 0.035) * roadPatchHas;
}
float roadPolish = min(1.0, roadTracks * (0.8 + roadPatchy * 0.2)) * roadAged * (1.0 - roadPatch * 0.75);
float roadStone = mix(1.0, ${(1 - asphaltLook.smooth).toFixed(2)}, roadPolish);
diffuseColor.rgb = diffuse * max(vec3(0.05), vec3(${photo ? '0.25' : '0.245'}) + (sampledDiffuseColor.rgb - ${photo ? '0.25' : '0.245'}) * ${photo ? asphaltLook.grain.toFixed(2) : asphaltLook.contrast.toFixed(2)} * roadStone) * ${asphaltLook.albedo.toFixed(2)};
float roadCrownAt = roadFrame.x / ${asphaltLook.crown.width.toFixed(2)};
float roadShed = exp(-roadCrownAt * roadCrownAt) + smoothstep(${(asphaltLook.trackOffset + 0.3).toFixed(2)}, ${(asphaltLook.trackOffset + 0.8).toFixed(2)}, roadAcross - roadSpan.y);
float roadSkid = smoothstep(0.05, 0.27, roadState.a) * (1.0 - smoothstep(0.3, 0.36, roadState.a)) * (1.0 - roadPatch) * (1.0 - smoothstep(${asphaltLook.skid.fade[0].toFixed(2)}, ${asphaltLook.skid.fade[1].toFixed(2)}, roadLaneFoot));
vec2 roadPatchUv = vMapUv * 1.63 + vec2(0.37, 0.71);
vec2 roadPatchDx = roadStepPair(dFdx(roadPatchUv));
vec2 roadPatchDy = roadStepPair(dFdy(roadPatchUv));
float roadPebble = sampledDiffuseColor.g;
if (roadPatch > 0.0) {
  vec3 roadPatchGrain = textureGrad(map, roadPatchUv, roadPatchDx, roadPatchDy).rgb;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * mix(vec3(0.25), roadPatchGrain, ${asphaltLook.contrast.toFixed(2)}) * ${asphaltLook.albedo.toFixed(2)} * mix(0.66, 1.08, fract(roadPatchShape.x * 7.3 + roadPatchRoll.z)), roadPatch);
  roadPebble = mix(roadPebble, roadPatchGrain.g, roadPatch);
}
diffuseColor.rgb *= 1.0 - roadOrm.r * ${asphaltLook.cavity.toFixed(2)} * roadStone;
diffuseColor.rgb *= (0.92 + roadVariation * 0.16);
float roadSectionCarry = originCarry(-1.0 / ${asphaltLook.sectionLength.toFixed(1)});
float roadSectionAt = roadAlong / ${asphaltLook.sectionLength.toFixed(1)} + roadSectionCarry;
float roadJointIndex = mod(floor(roadSectionAt + 0.5) + originWhole(-1.0 / ${asphaltLook.sectionLength.toFixed(1)}, roadSectionCarry), 1024.0);
float roadJointOff = (fract(roadSectionAt + 0.5) - 0.5) * ${asphaltLook.sectionLength.toFixed(1)};
float roadJoint = 0.0;
float roadSectionTone = 0.0;
if (abs(roadJointOff) < abs(roadFrame.x) * ${Math.tan((joint.tiltMost * Math.PI) / 180).toFixed(4)} + ${(joint.blend / 2 + joint.jitter + 0.2).toFixed(2)} + roadStep(fwidth(roadAlong)) * 2.0) {
vec3 roadJointRoll = fract(sin((roadJointIndex + step(0.0, roadFrame.x) * 0.53) * vec3(91.7, 47.3, 13.9)) * 43758.5453);
float roadJointTilt = tan(radians(mix(${joint.tiltLeast.toFixed(1)}, ${joint.tiltMost.toFixed(1)}, roadJointRoll.x))) * sign(roadJointRoll.y - 0.5);
float roadJointRag = (fieldGrainAt(vec2(roadFrame.x * 2.3, roadJointIndex * 7.1), vec2(0.0)) - 0.5) * 0.16 + (roadVariation - 0.5) * 0.08;
float roadJointAt = roadJointOff - roadFrame.x * roadJointTilt - (roadJointRoll.z - 0.5) * ${(joint.jitter * 2).toFixed(2)};
roadSectionTone = mix(fract(sin(mod(roadJointIndex + 1023.0, 1024.0) * 91.7) * 43758.5453), fract(sin(roadJointIndex * 91.7) * 43758.5453), smoothstep(${(-joint.blend / 2).toFixed(2)}, ${(joint.blend / 2).toFixed(2)}, roadJointAt + roadJointRag));
roadJoint = roadLine(roadJointAt + roadJointRag * 0.35, ${(joint.overband * 0.75).toFixed(3)}) * roadAged * (0.55 + 0.45 * smoothstep(0.3, 0.7, roadSurfaceOnce()));
} else roadSectionTone = fract(sin(mod(roadJointIndex + step(roadJointOff, 0.0) * 1023.0, 1024.0) * 91.7) * 43758.5453);
diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.84, 0.85, 0.87), vec3(1.1, 1.08, 1.03), roadSectionTone), roadAged * (1.0 - roadPatch));
diffuseColor.rgb *= 1.0 + (fract(sin((roadJointIndex + step(0.0, roadFrame.x) * 0.37) * 57.1) * 43758.5453) - 0.5) * ${(asphaltLook.lane.tone * 2).toFixed(2)} * roadAged * (1.0 - roadPatch);
diffuseColor.rgb *= (1.0 - roadPolish * ${asphaltLook.trackShade.toFixed(2)}) * mix(${asphaltLook.fresh.toFixed(2)}, 0.89 + roadPatchy * 0.22, roadWear.z) * (1.0 + min(1.0, roadShed) * ${asphaltLook.crown.lift.toFixed(2)} * roadAged * (1.0 - roadPatch));
float roadLaneMid = (roadAcross - roadSpan.y) / ${asphaltLook.oilWidth.toFixed(2)};
float roadOilBlot = 0.0;
float roadOil = 0.0;
if (roadShone || abs(roadLaneMid) < 2.6) {
roadOilBlot = fieldVariationAt(roadFrame * vec2(7.0, 1.6) + vec2(13.0, 57.0), vec2(0.0, -1.6));
float roadOilDrip = fieldGrainAt(roadFrame * vec2(9.0, 4.0), vec2(0.0, -4.0));
roadOil = exp(-roadLaneMid * roadLaneMid) * (0.45 + smoothstep(0.38, 0.7, roadOilBlot) * 0.35 + smoothstep(0.7, 0.9, roadOilDrip) * 0.25) * roadAged * (1.0 - roadPatch * 0.8);
}
diffuseColor.rgb *= 1.0 - min(roadOil, 1.2) * ${asphaltLook.oil.toFixed(2)};
if (roadSlow.y > 0.57) diffuseColor.rgb *= 1.0 - smoothstep(0.69, 0.72, roadSlow.y + fieldFineAt(roadPosition * 0.9 + vec2(31.0, 7.0), vec2(0.0, 0.9))) * 0.1;
float roadMidJoint = 0.0;
float roadMidOff = roadFrame.x + (roadPatchy - 0.5) * 0.16 + (roadVariation - 0.5) * 0.05;
float roadMidSpread = roadStep(fwidth(roadMidOff));
if (abs(roadMidOff) < max(${asphaltLook.lane.seam.toFixed(3)}, roadMidSpread * 1.3)) roadMidJoint = roadLineWide(roadMidOff, ${asphaltLook.lane.seam.toFixed(3)}, roadMidSpread) * roadAged * smoothstep(0.36, 0.56, roadPatchy);
float roadSealSide = sign(roadFrame.x + 0.25);
float roadSealZone = smoothstep(${asphaltLook.sealZone[0].toFixed(2)}, ${asphaltLook.sealZone[1].toFixed(2)}, roadSealSide > 0.0 ? roadSides.z : roadSides.w) * roadWear.z;
float roadSeal = 0.0;
if (roadSealZone > 0.0) {
float roadSealWobble = (fieldGrainAt(vec2(roadAlong * 0.23, 91.0 + roadSealSide * 13.0), vec2(-0.23, 0.0)) - 0.5) * 0.5;
float roadSealAt = abs(roadFrame.x + 0.25) - 1.25 - roadSealWobble - (roadVariation - 0.5) * 0.12;
float roadSealSpread = roadStep(fwidth(roadSealAt));
if (abs(roadSealAt) < max(0.07, roadSealSpread * 1.3)) roadSeal = roadLineWide(roadSealAt, 0.03 + roadSurfaceOnce() * 0.04, roadSealSpread) * roadSealZone;
}
float roadCrossCarry = originCarry(-1.0 / 7.0);
float roadCrossAt = roadAlong / 7.0 + roadCrossCarry + (roadPatchy - 0.5) * 0.12;
float roadCrossIndex = mod(floor(roadCrossAt) + originWhole(-1.0 / 7.0, roadCrossCarry), 1024.0);
vec3 roadCrossRoll = fract(sin(roadCrossIndex * vec3(37.3, 71.9, 19.1)) * 43758.5453);
float roadCrossWander = (fract(roadCrossRoll.z * 19.7) - 0.5) * 4.4 + (roadVariation - 0.5) * 0.34;
float roadCrossLine = (fract(roadCrossAt) - 0.5) * 7.0 - roadFrame.x * (roadCrossRoll.z - 0.5) * 0.3 - roadCrossWander;
float roadCrossSpread = roadStep(fwidth(roadCrossLine));
float roadCrossOpen = 0.0;
if (roadWear.z > 0.0 && abs(roadCrossLine) < max(0.07, roadCrossSpread * 1.3)) {
float roadCrossSpan = mix(1.0, step(0.0, roadFrame.x * (roadCrossRoll.y - 0.5)), step(0.45, roadCrossRoll.y) * step(roadCrossRoll.y, 0.9));
float roadCrossHere = roadCrossSpan * roadWear.z * (1.0 - roadPatch);
if (roadCrossRoll.x >= ${(1 - asphaltLook.crossSeal).toFixed(2)}) roadSeal = max(roadSeal, roadLineWide(roadCrossLine, 0.03 + roadSurfaceOnce() * 0.04, roadCrossSpread) * roadCrossHere);
if (roadCrossRoll.x <= 0.16 + roadWear.y * 0.2) roadCrossOpen = roadLineWide(roadCrossLine, 0.014, roadCrossSpread) * roadCrossHere;
}
roadSeal = max(roadSeal, roadPatchRim * roadAged);
float roadTar = max(max(roadJoint, roadMidJoint * 0.7), roadSeal * (0.62 + 0.38 * smoothstep(0.3, 0.6, roadVariation)));
diffuseColor.rgb *= 1.0 - roadTar * ${asphaltLook.tar.toFixed(2)};
if (roadSkid > 0.0) {
vec2 roadSkidAt = abs(vec2(roadTrackInner, roadTrackOuter) * trackSpan + ${asphaltLook.skid.aside.toFixed(2)});
vec2 roadSkidBand = 1.0 - smoothstep(${asphaltLook.skid.half.toFixed(3)} - 0.03, ${asphaltLook.skid.half.toFixed(3)} + 0.03 + roadLaneFoot, roadSkidAt);
roadSkid *= max(roadSkidBand.x, roadSkidBand.y) * (0.65 + 0.5 * roadSurfaceOnce()) * mix(0.55, 1.0, roadWear.z);
diffuseColor.rgb *= 1.0 - roadSkid * ${asphaltLook.skid.darken.toFixed(2)};
}
float roadRepair = smoothstep(0.4, 0.5, roadState.a) * roadWear.z;
float roadSeam = (1.0 - smoothstep(0.0, 0.07, abs(roadState.a - 0.45))) * roadWear.z;
diffuseColor.rgb *= mix(1.0, 0.76 + roadPatchy * 0.12, roadRepair);
diffuseColor.rgb *= 1.0 - roadSeam * 0.42;
float roadCrackEdgeBand = (roadAcross - roadSpan.x * 0.5 + ${cracking.edgeIn.toFixed(2)}) / ${cracking.edgeBand.toFixed(2)};
float roadCrackPlace = max(smoothstep(0.05, 0.6, roadTracks), exp(-roadCrackEdgeBand * roadCrackEdgeBand));
float roadCrackAge = roadSlow.z + fieldFineAt(roadPosition * 2.3 + vec2(71.0, 13.0), vec2(0.0, 2.3));
float roadCrackFrom = mix(${cracking.from.worn.toFixed(2)}, ${cracking.from.broken.toFixed(2)}, roadWear.y);
float roadCrackLift = (roadCrackPlace - 0.6) * ${cracking.placeWeight.toFixed(2)} + (roadCrackAge - 0.5) * ${cracking.ageWeight.toFixed(2)};
float roadCrackScore = roadCrackLift;
if (roadCrackLift > roadCrackFrom - 1.0 && roadWear.z > 0.0) {
float roadCrackLump = fieldGrainAt(roadPosition * vec2(${cracking.lump[0].toFixed(2)}, ${cracking.lump[1].toFixed(2)}) + vec2(17.0, 3.0), vec2(0.0, ${cracking.lump[1].toFixed(2)})) * 0.65 + fieldGrainAt(roadPosition * vec2(${(cracking.lump[0] * 2.4).toFixed(2)}, ${(cracking.lump[1] * 2.4).toFixed(3)}) + vec2(41.0, 29.0), vec2(0.0, ${(cracking.lump[1] * 2.4).toFixed(3)})) * 0.35;
roadCrackScore += roadCrackLump;
}
float roadCrackZone = smoothstep(roadCrackFrom, roadCrackFrom + 0.1, roadCrackScore) * roadWear.z * (1.0 - roadRepair) * (1.0 - roadPatch);
float roadCrackCore = smoothstep(roadCrackFrom + 0.06, roadCrackFrom + 0.2, roadCrackScore);
float roadCrackSealed = smoothstep(0.5, 0.62, roadPatchy) * (1.0 - roadWear.y * 0.6);
float roadHairSide = sign(roadFrame.x);
float roadHairRun = smoothstep(${cracking.hairline.from.toFixed(2)}, ${(cracking.hairline.from + 0.06).toFixed(2)}, (roadHairSide > 0.0 ? roadSlow.w : roadSlow.x) + (roadCrackAge - 0.5) * 0.3) * roadWear.z * (1.0 - roadPatch) * (1.0 - roadRepair);
float roadCrack = 0.0;
float roadHairSeal = 0.0;
float roadCrackBreak = 0.0;
if (roadCrackZone > 0.0 || roadHairRun > 0.0 || roadCrossOpen > 0.0) {
roadCrackBreak = smoothstep(0.38, 0.55, fieldVariationAt(roadPosition * 5.0 + vec2(47.0, 83.0), vec2(0.0, 5.0)));
}
if (roadHairRun > 0.0) {
float roadHairWobble = (fieldGrainAt(vec2(roadAlong * 0.35, 7.0 + roadHairSide * 19.0), vec2(-0.35, 0.0)) - 0.5) * 0.2 + (fieldGrainAt(vec2(roadAlong * 1.7, 3.0 + roadHairSide * 5.0), vec2(-1.7, 0.0)) - 0.5) * 0.05;
float roadHairAt = roadAcross - roadSpan.y - ${(asphaltLook.trackOffset + cracking.hairline.offset).toFixed(2)} - roadHairWobble;
roadCrack = roadLine(roadHairAt, ${(cracking.width * 0.8).toFixed(4)}) * roadHairRun * (1.0 - roadCrackSealed) * (0.45 + 0.55 * roadCrackBreak);
float roadCrackSeal = roadLine(roadHairAt, 0.03) * roadHairRun * roadCrackSealed;
roadHairSeal = roadCrackSeal;
}
roadCrack = max(roadCrack, roadCrossOpen * (0.5 + 0.5 * roadCrackBreak));
${
  software
    ? `if (roadCrackZone > 0.0) {
  float roadCrackField = fieldVariationAt(roadFrame * vec2(30.0, 9.0) + vec2(3.0, 19.0), vec2(0.0, -9.0));
  float roadCrackWidth = max(0.0035, roadStep(fwidth(roadCrackField)) * 1.2);
  roadCrack = max(roadCrack, (1.0 - smoothstep(roadCrackWidth * 0.4, roadCrackWidth, abs(roadCrackField - 0.5))) * roadCrackZone * min(1.0, 0.0035 / roadCrackWidth * 2.0) * roadCrackBreak);
}`
    : `if (roadCrackZone > 0.0) {
  vec2 roadCrackWarp = (vec2(fieldGrainAt(roadPosition * 1.9 + vec2(3.0, 61.0), vec2(0.0, 1.9)), fieldGrainAt(roadPosition * 1.9 + vec2(37.0, 7.0), vec2(0.0, 1.9))) - 0.5) * ${cracking.warp.toFixed(2)};
  vec2 roadCrackAt = roadFrame + roadCrackWarp;
  float roadCoarse = roadCells(fieldTurn * (roadCrackAt * vec2(${(1 / cracking.coarse[0]).toFixed(3)}, ${(1 / cracking.coarse[1]).toFixed(3)})) + 512.0 * originCarry(fieldTurn * vec2(0.0, -${(1 / cracking.coarse[1]).toFixed(3)}) / 512.0)) * ${((cracking.coarse[0] + cracking.coarse[1]) / 2).toFixed(3)};
  float roadFine = roadCells(fieldTurn * (roadCrackAt * vec2(${(1 / cracking.fine[0]).toFixed(3)}, ${(1 / cracking.fine[1]).toFixed(3)})) + vec2(31.0, 17.0) + 512.0 * originCarry(fieldTurn * vec2(0.0, -${(1 / cracking.fine[1]).toFixed(3)}) / 512.0)) * ${((cracking.fine[0] + cracking.fine[1]) / 2).toFixed(3)};
  float roadNet = min(roadCoarse, mix(9.0, roadFine, roadCrackCore));
  float roadNetWidth = max(${cracking.width.toFixed(4)}, roadStep(fwidth(roadNet)) * 1.2);
  roadCrack = max(roadCrack, (1.0 - smoothstep(roadNetWidth * 0.4, roadNetWidth, roadNet)) * min(1.0, ${cracking.width.toFixed(4)} / roadNetWidth * 1.6) * roadCrackZone * (0.4 + 0.6 * roadCrackBreak));
}`
}
diffuseColor.rgb *= (1.0 - roadCrack * ${cracking.darken.toFixed(2)}) * (1.0 - roadHairSeal * 0.3);
roadTar = max(roadTar, roadHairSeal * 0.8);
float roadHole = 0.0;
float roadRim = 0.0;
float roadPit = 0.0;
if (roadWear.y > 0.0) {
float roadBroken = roadState.b + (roadSurfaceOnce() - 0.5) * 0.16 + (roadVariation - 0.5) * 0.1;
roadHole = smoothstep(${(roadConditionLayout.potholeEdge - 0.14).toFixed(2)}, ${(roadConditionLayout.potholeEdge + 0.2).toFixed(2)}, roadBroken) * roadWear.y;
roadRim = smoothstep(0.26, 0.44, roadBroken) * (1.0 - roadHole) * roadWear.y;
roadPit = smoothstep(0.47, 0.53, roadBroken) * roadWear.y;
}
float roadGrit = fieldCoarseAt(roadPosition * 140.0 + vec2(9.0, 4.0), vec2(0.0, 140.0)) + (roadFoot < ${roadSettle.grit[0].toFixed(1)} ? fieldMiddleAt(roadPosition * 140.0 + vec2(9.0, 4.0), vec2(0.0, 140.0)) : 0.14) + (roadFoot < ${roadSettle.grit[1].toFixed(2)} ? fieldFineAt(roadPosition * 140.0 + vec2(9.0, 4.0), vec2(0.0, 140.0)) : 0.06);
if (roadPit > 0.0) {
vec3 roadEye = normalize(cameraPosition - vec3(roadPosition.x, roadLevel, roadPosition.y));
vec2 roadSink = -roadEye.xz / max(roadEye.y, 0.12) * 0.11;
vec2 roadBelow = roadPosition + roadSink;
float roadDeep = texture2D(roadConditionMap, roadGrid + roadGridCarry + vec2(roadSink.x / roadSpan.x, -roadSink.y / ${roadConditionLayout.span.toFixed(1)})).b + (fieldVariationSteady(roadBelow * 45.0, vec2(0.0, 45.0), roadSteps[0] * 45.0, roadSteps[1] * 45.0) - 0.5) * 0.16 + (fieldVariationSteady(roadBelow * 25.0, vec2(0.0, 25.0), roadSteps[0] * 25.0, roadSteps[1] * 25.0) - 0.5) * 0.1;
float roadFloor = roadPit * smoothstep(0.47, 0.53, roadDeep);
float roadWall = roadPit - roadFloor;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.14, 0.13) * (0.45 + fieldVariationSteady(roadBelow * 140.0, vec2(0.0, 140.0), roadSteps[0] * 140.0, roadSteps[1] * 140.0) * 1.2), roadFloor * 0.95);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.185, 0.175) * (0.6 + roadGrit * 0.7), roadWall * 0.92);
diffuseColor.rgb *= 1.0 - roadFloor * (1.0 - roadHole) * 0.4;
}
if (roadRim > 0.0) diffuseColor.rgb *= 1.0 + roadRim * (1.0 - roadPit) * (roadGrit - 0.3) * 0.7;
float roadDirt = smoothstep(0.3, 0.9, roadState.g * (0.5 + roadVariation) * (1.0 - roadPolish * 0.45)) * roadWear.x;
if (roadDirt > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(roadDirtColor, vec3(0.42, 0.4, 0.37), 0.35), roadGravelColor, roadSandy * 0.7) * (0.6 + roadSurfaceOnce() * 0.5), roadDirt * 0.7);
float roadCrumble = 0.0;
float roadCreep = 0.0;
float roadEdgeReach = (roadAcross - roadSpan.x * 0.5 + ${asphaltLook.crumble.toFixed(2)}) / ${asphaltLook.crumble.toFixed(2)};
float roadOuter = (roadAcross - roadSpan.x * 0.5 + roadSpan.z) / roadSpan.z;
float roadBite = (roadState.g * ${asphaltLook.bite.dirt.toFixed(2)} + roadWear.y * ${asphaltLook.bite.broken.toFixed(2)} * smoothstep(0.42, 0.62, roadPatchy)) * roadWear.z;
if (roadEdgeReach > -1.3) {
  float roadLoose = 0.45 + clamp(sampledDiffuseColor.g * 2.2, 0.0, 1.3);
  float roadEdgeRag = fieldVariationAt(roadPosition * 6.0 + vec2(91.0, 37.0), vec2(0.0, 6.0));
  float roadEdgeFine = fieldGrainAt(roadPosition * 3.3, vec2(0.0, 3.3));
  float roadEdgeAt = roadOuter * (1.0 + roadBite + (roadEdgeRag - 0.5) * 1.3 + (roadEdgeFine - 0.5) * 0.45);
  roadCrumble = smoothstep(0.46, 0.58, roadEdgeAt) * mix(0.55, 1.0, roadWear.z);
  diffuseColor.rgb *= 1.0 - smoothstep(0.3, 0.46, roadEdgeAt) * (1.0 - roadCrumble) * roadWear.z * 0.35;
  float roadDust = smoothstep(-0.6, 1.0, roadEdgeReach + (roadEdgeRag - 0.5) * 1.2) * 0.3 * (1.0 - roadCrumble);
  vec3 roadShoulder = mix(roadGravelColor, roadDirtColor, (0.45 + (roadVariation - 0.5) * 0.5) * (1.0 - roadSandy * 0.8)) * (0.42 + roadGrit * 0.75) * roadLoose;
  diffuseColor.rgb = mix(diffuseColor.rgb, roadShoulder, roadCrumble * 0.92 + roadDust);
${
  software
    ? ''
    : `  if (roadWear.z > 0.0) {
    float roadCreepPatch = fieldVariationAt(roadPosition * vec2(0.9, 0.35) + vec2(7.0, 29.0), vec2(0.0, 0.35));
    float roadCreepTuft = fieldGrainAt(roadPosition * 11.0 + vec2(5.0, 9.0), vec2(0.0, 11.0));
    roadCreep = smoothstep(0.45 - roadSandy * 0.25, 0.8 + roadSandy * 0.2, roadOuter * (1.0 + roadBite * 0.4 * (1.0 - roadSandy) + (roadCreepPatch - 0.5) * 1.4 + (roadCreepTuft - 0.5) * 0.6 * (1.0 - roadSandy * 0.7))) * roadWear.z * mix(${creepLook.worn.toFixed(2)}, 1.0, roadWear.y) * smoothstep(0.35, 0.55, roadCreepPatch);
    float roadBetween = smoothstep(${asphaltLook.sand.low.toFixed(2)}, ${asphaltLook.sand.high.toFixed(2)}, roadPebble);
    float roadSettle = mix(${asphaltLook.sand.soft[0].toFixed(2)}, ${asphaltLook.sand.soft[1].toFixed(2)}, smoothstep(0.01, 0.06, roadFoot));
    float roadSettled = mix(roadSettle, 1.0 - roadSettle, roadBetween);
    roadCreep = mix(roadCreep, smoothstep(roadSettled - roadSettle, roadSettled + roadSettle, roadCreep), roadSandy);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(roadVerge, roadDirtColor, 0.35), roadGravelColor, roadSandy) * mix(0.4 + roadCreepTuft * 0.45, (0.72 + roadGrit * 0.4) * mix(1.0, roadLoose, 0.6), roadSandy), roadCreep * 0.9);
  }`
}
}
float roadPuddleBreak = 0.0;
if (roadPuddleLevelField < 2.0 || (roadWetnessField > 0.0 && roadState.r > 0.76)) {
roadPuddleBreak = ${roadConditionLayout.puddleBreak.map(({ scale, amount, shift }) => `(fieldVariationAt(roadPosition * ${fixed(scale)} + vec2(${fixed(shift[0])}, ${fixed(shift[1])}), vec2(0.0, ${fixed(scale)})) - 0.5) * ${fixed(amount)}`).join(' + ')};
}
float roadPuddleAt = roadState.r + roadHole * 0.3 + (roadVariation - 0.5) * 0.05 + roadPuddleBreak;
float roadPuddleEdge = max(${fixed(wetLook.lie.soft)}, roadStep(fwidth(roadPuddleAt)) * 0.75);
float chipDetail = 1.0 - smoothstep(0.008, 0.035, roadFoot);
float roadChip = chipDetail > 0.0 ? fieldGrainAt(roadPosition * 63.0, vec2(0.0,63.0)) : 0.5;
float roadStreakPuddle = 0.0;
float roadLying = roadState.r;
if (roadWetness > 0.0) {
  float along = 0.0;
  for (int tap = 0; tap < ${wetLook.streakTaps}; tap++) {
    float ahead = float(tap) / ${fixed(wetLook.streakTaps - 1, 1)} * 2.0 - 1.0;
    float state = textureLod(roadConditionMap, roadGrid + roadGridCarry + vec2(0.0, ahead * ${fixed(wetLook.streakReach / roadConditionLayout.span, 6)}), 0.0).r;
    roadStreakPuddle += smoothstep(roadPuddleLevel - ${fixed(wetLook.streakSoft)}, roadPuddleLevel + ${fixed(wetLook.streakSoft)}, state);
    along += state * (1.0 - abs(ahead) * 0.75);
  }
  roadStreakPuddle /= ${fixed(wetLook.streakTaps, 1)};
  roadLying = along / ${fixed(
    Array.from(
      { length: wetLook.streakTaps },
      (_, tap) => 1 - Math.abs((tap / (wetLook.streakTaps - 1)) * 2 - 1) * 0.75,
    ).reduce((sum, share) => sum + share, 0),
    4,
  )};
}
float roadPuddle = 0.0;
float roadDamp = 0.0;
float roadRun = 0.0;
float roadSheet = 0.0;
float roadSoak = 0.0;
if (roadWetnessField > 0.0 || roadPuddleLevelField < 2.0) {
float roadHead = roadPuddleAt + (roadLying - roadState.r) * ${fixed(wetLook.lie.long)} * (1.0 - roadHole) - roadPuddleLevel;
float roadProud = ((roadChip - 0.5) * ${fixed(wetLook.lie.stone)} + (0.5 - roadOrm.r) * 0.02) * chipDetail + (roadGrit - 0.5) * ${fixed(wetLook.lie.fine)};
roadPuddle = smoothstep(-roadPuddleEdge, roadPuddleEdge, roadHead - roadProud);
float roadUneven = roadPatchy * 0.45 + roadCrackAge * 0.35 + roadVariation * 0.2 - 0.5;
float roadHold = clamp(0.3 + min(1.0, roadTracks) * ${fixed(wetLook.hold.track)} + max(roadTar, roadCrack) * ${fixed(wetLook.hold.seam)} + (roadLying - 0.4) * ${fixed(wetLook.hold.low)} + roadUneven * ${fixed(wetLook.hold.vary)} - roadProud, 0.0, 1.0);
roadDamp = clamp((min(1.0, roadWetness * ${fixed(1 / wetLook.damp.full)}) * ${fixed(wetLook.damp.spread + wetLook.damp.soft)} - (1.0 - roadHold) * ${fixed(wetLook.damp.spread)}) * ${fixed(1 / wetLook.damp.soft)}, 0.0, 1.0);
roadRun = clamp(${fixed(wetLook.run.base)} + min(1.0, roadTracks) * ${fixed(wetLook.run.track)} + (roadHead + 0.12) * ${fixed(wetLook.run.low)} + roadUneven * ${fixed(wetLook.run.vary)}, 0.0, 1.0);
roadSheet = max(smoothstep(${fixed(wetLook.sheet[0])}, ${fixed(wetLook.sheet[1])}, roadWetness), smoothstep(${fixed(wetLook.linger.from[0])}, ${fixed(wetLook.linger.from[1])}, roadWetness) * roadDamp * (0.25 + 0.75 * roadRun) * ${fixed(wetLook.linger.share)});
roadSoak = smoothstep(-${fixed(wetLook.soakReach)}, 0.0, roadHead) * (1.0 - roadPuddle) * step(0.001, roadWetness);
}
float roadPath = 0.0;
float pathDistance=abs(roadAlong-roadPathCenter);
if ((roadSnow>0.0 || roadWetness>0.0) && pathDistance<${(pathSpan / 2).toFixed(1)}) {
  roadPath=texture2D(roadPaths,vec2(roadGrid.x,roadAlong/${pathSpan.toFixed(1)}+originCarry(-1.0/${pathSpan.toFixed(1)}))).r;
  roadPath*=1.0-smoothstep(${(pathSpan * 0.33).toFixed(1)},${(pathSpan * 0.48).toFixed(1)},pathDistance);
}
roadPuddle*=1.0-roadPath*0.88;
roadSheet*=1.0-roadPath*0.6;
float roadStreakWet = max(roadSheet, roadPuddle) * mix(${fixed(wetLook.glintFilm)}, 1.0, roadStreakPuddle);
diffuseColor.rgb *= (0.81+0.38*roadGrit) * (1.0+(roadChip-0.5)*0.52*chipDetail*roadStone);
diffuseColor.rgb *= 1.0 + smoothstep(${asphaltLook.stones.from.toFixed(2)}, ${asphaltLook.stones.to.toFixed(2)}, roadPebble) * chipDetail * roadStone * (1.0 - roadTar) * ${asphaltLook.stones.gain.toFixed(2)} * mix(1.0, ${asphaltLook.stones.wet.toFixed(2)}, roadDamp);
float roadIce = 0.0;
float roadSlush = 0.0;
if (roadSnow > 0.0) {
  float laneDrift = fieldGrainAt(roadFrame * vec2(1.24,0.073),vec2(0.0,-0.073));
  float drift = roadSnow*0.54 + smoothstep(0.69,1.0,abs(roadLane))*0.31 + (laneDrift-0.5)*0.33 + (roadSurfaceOnce()-0.5)*0.22 + (roadGrit-0.5)*0.17;
  float traffic=fieldGrainAt(vec2(roadAlong*0.064,sign(roadFrame.x)*3.8),vec2(-0.064,0.0));
  float travelled=smoothstep(0.22,0.78,fieldGrainAt(vec2(roadAlong*0.0095,sign(roadFrame.x)*7.1),vec2(-0.0095,0.0)));
  float innerWorn=fieldGrainAt(vec2(roadAlong*0.031,sign(roadFrame.x)*5.3+1.7),vec2(-0.031,0.0));
  float outerWorn=fieldGrainAt(vec2(roadAlong*0.027,sign(roadFrame.x)*9.1+4.3),vec2(-0.027,0.0));
  float rutted=exp(-2.2*roadTrackInner*roadTrackInner)*(0.35+innerWorn*0.9)+exp(-2.2*roadTrackOuter*roadTrackOuter)*(0.35+outerWorn*0.9);
  float swept = smoothstep(0.0,0.95,rutted) * (0.02+traffic*0.2) * (0.45+laneDrift*0.7) * (0.25+travelled*0.95);
  roadSlush = smoothstep(0.24,0.69,drift-swept-0.25*roadPath);
  roadIce = smoothstep(0.08,0.46,drift+roadState.r*0.24) * (1.0-roadSlush);
  diffuseColor.rgb *= 1.0-roadIce*0.36;
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.48,0.54,0.6)*(0.61+roadGrit*0.56),roadSlush);
}
${beamSpread}
float roadStrewn = max(roadDirt * 0.7, max(roadCrumble, roadCreep) * 0.9);
vec3 roadDry = diffuseColor.rgb * mix(vec3(1.0), roadDryTint, roadOpen * (1.0 - roadStrewn));
if (roadWetness > 0.0 || roadPuddle > 0.0) {
  float roadWetted = max(roadDamp, roadPuddle);
  float roadPlain = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = max(mix(vec3(roadPlain), diffuseColor.rgb, 1.0 + ${fixed(wetLook.richer)} * roadWetted), vec3(0.0));
  diffuseColor.rgb *= mix(1.0, mix(${fixed(wetLook.darken[0])}, ${fixed(wetLook.darken[1])}, roadRun), roadWetted) * mix(1.0, ${fixed(wetLook.puddleDiffuse)}, roadPuddle) * mix(1.0, ${fixed(wetLook.soak)}, roadSoak * (1.0 - roadPath));
}`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor *= (0.94 + roadVariation * 0.06) * roadOrmRough * mix(1.0, 0.9 + roadPatchRoll.z * 0.2, roadPatch);
roughnessFactor *= 1.0 - min(1.0, roadPolish) * ${asphaltLook.gloss.toFixed(2)} - min(1.0, roadOil) * 0.16 - roadRepair * 0.08;
roughnessFactor = mix(roughnessFactor, 0.66, roadTar * 0.8);
roughnessFactor = mix(roughnessFactor, 0.62, roadSkid * 0.7);
roughnessFactor = mix(roughnessFactor, 1.0, roadCrumble);
roughnessFactor = mix(roughnessFactor, 1.0, roadCreep);
roughnessFactor = mix(roughnessFactor, 1.0, roadDirt * 0.7);
roughnessFactor = mix(roughnessFactor, roughnessFactor * ${fixed(wetLook.dampRough)}, roadDamp);
roughnessFactor = mix(roughnessFactor, mix(${fixed(wetLook.filmRough[0])}, ${fixed(wetLook.filmRough[1])}, roadRun), roadSheet * (1.0 - roadDirt * 0.5));
roughnessFactor = mix(roughnessFactor,0.29+0.16*roadVariation,roadIce);
roughnessFactor = mix(roughnessFactor,0.83,roadSlush);
roughnessFactor = mix(roughnessFactor, 0.12+roadGrit*0.09+roadRain*0.11, roadPuddle * 0.8);`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float roadFlat = max(roadPuddle, roadSheet * roadRun * 0.45);
if (roadFlat > 0.0) normal = normalize(mix(normal, nonPerturbedNormal, roadFlat));
float roadCrown = 0.0;
float roadRelief = roadCrumble * (roadGrit - 0.6) * 0.008 + roadPatch * 0.0012 - roadTar * 0.0015 - roadPit * 0.02 + roadPit * roadGrit * 0.012 - roadHole * ${roadConditionLayout.potholeDepth.toFixed(3)} + roadRim * roadSurfaceNoise * 0.006 - roadCrack * 0.0012;
${
  software
    ? ''
    : `float roadNear = roadRain * (1.0 - smoothstep(${fixed(wetLook.rings.near[0], 1)}, ${fixed(wetLook.rings.near[1], 1)}, length(vViewPosition))) * (1.0 - smoothstep(0.012, 0.03, roadFoot));
if (roadNear > 0.0) {
  vec2 roadDrops = roadRipple(roadPosition * ${fixed(wetLook.rings.cells, 1)} + 512.0 * originCarry(vec2(0.0, ${fixed(wetLook.rings.cells, 1)} / 512.0)), roadTime) * roadNear;
  roadRelief += roadDrops.x * mix(${fixed(wetLook.rings.film)} * roadRun, 1.0, roadPuddle) * ${fixed(wetLook.rings.relief, 4)};
  roadCrown = roadDrops.y * roadSheet;
}`
}
roadRelief += roadSlush * (0.012 + roadGrit * 0.006) + roadChip * chipDetail * 0.0008;
vec2 roadTilt = vec2(dFdx(roadRelief), dFdy(roadRelief));
normal = slightTilt(normal, roadTilt, faceDirection);`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nreflectedLight.directSpecular *= roadGlossKept;',
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
float roadBare = 1.0 - max(roadDirt * 0.3, max(roadCrumble, roadCreep) * 0.85);
float roadWater = max(roadPuddle, roadSheet * roadBare);
bool roadSoaked = roadWater > 0.0;
bool roadLit = false;
#if NUM_DIR_LIGHTS > 0
roadLit = directLight.color.r + directLight.color.g + directLight.color.b > 0.0;
#endif
float roadGlance = roadSoaked || roadLit ? 0.05 + 0.95 * pow4(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0)) : 0.0;
float roadSkySide = 1.0;
#if NUM_DIR_LIGHTS > 0
vec3 roadSunMirror = vec3(0.0);
float roadSunward = 0.0;
vec3 roadSunToward = directionalLights[0].direction;
vec3 roadSunUp = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
float roadSunLow = 1.0 - smoothstep(0.2, 0.75, dot(roadSunToward, roadSunUp));
if (roadSunLow > 0.0 && (roadSoaked || roadLit)) {
roadSunMirror = reflect(normalize(-vViewPosition), normal);
if (roadSoaked) {
vec3 roadMirrorFlat = roadSunMirror - roadSunUp * dot(roadSunMirror, roadSunUp);
vec3 roadSunFlat = roadSunToward - roadSunUp * dot(roadSunToward, roadSunUp);
roadSunward = dot(roadMirrorFlat, roadSunFlat) / max(length(roadMirrorFlat) * length(roadSunFlat), 1e-3);
roadSkySide = mix(1.0, mix(${fixed(wetLook.skyAway)}, ${fixed(wetLook.skyToward)}, roadSunward * 0.5 + 0.5), roadSunLow);
gl_FragColor.rgb *= mix(1.0, ${fixed(wetLook.shadeAway)}, roadWater * roadSunLow * smoothstep(0.0, -0.8, roadSunward));
}
if (roadLit) {
float roadDryGlow = pow3(pow3(max(dot(roadSunMirror, roadSunToward), 0.0))) * roadGlance * roadSunLow * (1.0 - roadPuddle) * (1.0 - roadWetness * ${fixed(1 - drySheen.wetKeep, 2)});
float roadGlint = max(0.0, 1.0 + (roadGrit - 0.5) * ${fixed(drySheen.grain)} + (roadChip - 0.5) * chipDetail) * (1.0 + (roadPolish + roadTar - 0.4) * ${fixed(drySheen.track)}) * (1.0 - max(roadCrumble, roadCreep) * 0.7) * (1.0 - roadDirt * 0.5);
roadDryGlow *= mix(roadGlint, 1.0, roadWetness);
gl_FragColor.rgb += directLight.color * roadDryGlow * ${fixed(drySheen.gain)};
}
}
#endif
float roadRippled = clamp(length(normal - nonPerturbedNormal) * 6.0, 0.0, 1.0) * roadRain * roadPuddle;
if (roadWater > 0.0) {
  vec3 roadLook = normalize(vViewPosition);
  float roadGrazing = 1.0 - clamp(dot(nonPerturbedNormal, roadLook), 0.0, 1.0);
  float roadFresnel = mix(mix(${fixed(wetLook.mirror.base[0])}, ${fixed(wetLook.mirror.base[1])}, roadPuddle), 1.0, pow(roadGrazing, mix(${fixed(wetLook.mirror.filmPower, 1)}, ${fixed(wetLook.mirror.power, 1)}, roadPuddle)));
  float roadShine = max(roadSheet * roadBare * mix(${fixed(wetLook.mirror.film[0])}, ${fixed(wetLook.mirror.film[1])}, roadRun), roadPuddle * ${fixed(wetLook.mirror.pool)}) * (1.0 - roadRippled * ${fixed(wetLook.mirror.rippled)});
  float roadMirrored = roadFresnel * roadShine;
  vec3 roadImage = roadSky * roadSkySide * ${fixed(wetLook.puddleSheen)};
  if (roadProbeLive > 0.0) {
    vec3 roadSeen = inverseTransformDirection(reflect(-roadLook, normalize(mix(nonPerturbedNormal, normal, ${fixed(wetLook.mirror.tilt)}))), viewMatrix);
    roadSeen.y += (0.35 + (roadGrit - 0.5) * ${fixed(wetLook.mirror.grain)}) * ${fixed(wetLook.mirror.lift)} * (1.0 - roadPuddle) * roadGrazing;
    roadSeen = normalize(vec3(roadSeen.x, max(roadSeen.y, 0.006), roadSeen.z));
    vec3 roadFromProbe = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz - roadProbeCentre;
    float roadProbeAlong = dot(roadFromProbe, roadSeen);
    float roadProbeHit = -roadProbeAlong + sqrt(max(roadProbeAlong * roadProbeAlong - dot(roadFromProbe, roadFromProbe) + ${fixed(wetLook.mirror.reach ** 2, 1)}, 0.0));
    vec3 roadScene = textureLod(roadProbe, normalize(roadFromProbe + roadSeen * roadProbeHit), mix(${fixed(wetLook.mirror.blur[0])}, ${fixed(wetLook.mirror.blur[1])}, roadPuddle) + roadRain * ${fixed(wetLook.mirror.beaten)}).rgb;
    roadImage = mix(roadImage, roadScene * ${fixed(wetLook.mirror.exposure)}, roadProbeLive);
  }
  gl_FragColor.rgb = mix(gl_FragColor.rgb, roadImage, roadMirrored * mix(1.0, roadFilmGain, 0.5));
  gl_FragColor.rgb += roadSky * roadCrown * ${fixed(wetLook.rings.crown)};
  gl_FragColor.rgb = mix(gl_FragColor.rgb, roadSky, pow(roadGrazing, 14.0) * roadRain * smoothstep(8.0, 60.0, length(vViewPosition)) * (0.6 + roadPatchy * 0.8) * ${fixed(wetLook.mist)});
  float roadTrace = clamp(roadMirrored * ${fixed(wetLook.mirror.trace)} * roadFilmGain, 0.0, 1.0);
  gl_FragColor.a = 1.0 + roadTrace * step(${fixed(wetLook.mirror.least)}, roadTrace);
} else gl_FragColor.a = 1.0;
float roadBeamWet = mix(roadBeamKept.x, roadBeamKept.y, roadPuddle);
if (roadBeamWet * max(roadDamp, roadPuddle) > 0.0) {
  vec3 roadBeamDry = beamSpread * RECIPROCAL_PI * roadDry;
  float roadBeamFull = dot(roadBeamDry, vec3(0.2126, 0.7152, 0.0722));
  float roadBeamHeld = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor.rgb += roadBeamDry * clamp(mix(${fixed(wetLook.beamMost[0])}, ${fixed(wetLook.beamMost[1])}, roadPuddle) - roadBeamHeld / max(roadBeamFull, 1e-5), 0.0, roadBeamWet) * (1.0 - roadBeamKept.z * roadSoak) * max(roadDamp, roadPuddle);
}
float roadLampWet = clamp(roadPuddle + roadSheet * roadBare * ${fixed(wetLook.glintFilm)}, 0.0, 1.0);
#if NUM_DIR_LIGHTS > 0
if (roadLampWet * roadSunLow > 0.0) {
  float roadSunAside = 2.0 * max(1.0 - roadSunward, 0.0);
  float roadSunAbove = max(dot(roadSunMirror, roadSunUp) - dot(roadSunToward, roadSunUp), 0.0);
  float roadSunFar = smoothstep(${fixed(wetLook.sunNear[0], 1)}, ${fixed(wetLook.sunNear[1], 1)}, length(vViewPosition));
  float roadSunFresnel = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
  float roadSunBroken = mix(roadPuddle + roadRun * roadSheet * roadBare * ${fixed(wetLook.glintFilm)}, roadLampWet, roadSunFar);
  float roadSunRise = exp(-roadSunAbove * roadSunAbove / ${fixed(wetLook.sunAlong ** 2)}) * roadSunFresnel * roadSunFar;
  float roadSunStreak = (exp(-roadSunAside / ${fixed(wetLook.sunAcross ** 2, 5)}) * ${fixed(wetLook.sunStreak / wetLook.sunGlow)} + exp(-roadSunAside / ${fixed(wetLook.sunSpread ** 2)})) * roadSunRise;
  gl_FragColor.rgb += directLight.color * clamp(roadSunBroken, 0.0, 1.0) * roadSunLow * roadSunStreak * ${fixed(wetLook.sunGlow)};
}
#endif
if (roadShone && roadLampWet > 0.0) {
  vec3 roadPoint = -vViewPosition;
  vec3 roadMirror = reflect(normalize(roadPoint), nonPerturbedNormal);
  vec3 roadRise = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
  vec3 roadRagged = normal - nonPerturbedNormal;
  float roadShard = smoothstep(${fixed(wetLook.layBreak[0])}, ${fixed(wetLook.layBreak[1])}, roadVariation * 0.4 + roadSurfaceNoise * 0.35 + roadOilBlot * 0.25 + (roadGrit - 0.5) * 0.5 + (roadChip - 0.5) * 0.3 * chipDetail);
  float roadGap = smoothstep(${fixed(wetLook.layGap[0])}, ${fixed(wetLook.layGap[1])}, roadCrackAge * 0.35 + roadOilBlot * 0.4 + roadVariation * 0.25);
  float roadScatter = mix((0.12 + 1.3 * roadShard) * (0.2 + 1.1 * roadGap), 0.3 + 0.8 * roadGap, roadPuddle * 0.2);
  for (int lamp = 0; lamp < 2; lamp++) {
    vec3 toLamp = roadLamps[lamp] - roadPoint;
    float lampReach = length(toLamp);
    vec3 fromFoot = roadRise * dot(toLamp, roadRise) - toLamp;
    vec3 toEye = roadRise * dot(roadLamps[lamp], roadRise) - roadLamps[lamp];
    toEye /= max(length(toEye), 1e-3);
    vec3 acrossRoad = cross(roadRise, toEye);
    float laid = dot(fromFoot, toEye);
    float aside = dot(fromFoot, acrossRoad) + (dot(roadRagged, acrossRoad) * ${fixed(wetLook.layRagged)} + (roadVariation - roadSurfaceNoise) * 0.5 + (roadPatchy - 0.5) * 0.3) * max(laid, 0.0);
    float breadth = ${fixed(wetLook.layAcross[0], 3)} + ${fixed(wetLook.layAcross[1], 3)} * max(laid, 0.0);
    float reach = aside * aside / (breadth * breadth);
    float streak = (exp(-reach) + 0.22 * exp(-reach * 0.1)) * exp(-max(laid, 0.0) / ${fixed(wetLook.layAlong)}) * smoothstep(${fixed(wetLook.layRise[0])}, ${fixed(wetLook.layRise[1])}, laid) * ${fixed(wetLook.layGain)} * roadScatter * (0.35 + 0.65 * roadRun);
    gl_FragColor.rgb += roadLampGlow[lamp] * streak * roadStreakWet * (0.3 + 0.7 * roadGlance) * ${fixed(wetLook.glintGain)} / (1.0 + lampReach * lampReach * ${fixed(wetLook.glintFade)});
  }
  for (int beam = 0; beam < ${roadBeamLook.count}; beam++) {
    vec4 beamAt = roadBeams[beam];
    if (beamAt.w <= 0.0) continue;
    float facing = clamp(dot(roadBeamAims[beam], normalize(-beamAt.xyz)), 0.0, 1.0);
    vec3 toLamp = beamAt.xyz - roadPoint;
    float lampReach = length(toLamp);
    vec3 miss = roadMirror - toLamp / max(lampReach, 1e-3);
    float streak = exp(-miss.x * miss.x / ${fixed(wetLook.glintAcross ** 2)} - dot(miss.yz, miss.yz) / ${fixed(wetLook.glintAlong ** 2)});
    gl_FragColor.rgb += ${roadBeamLook.color} * beamAt.w * facing * facing * streak * roadStreakWet * roadScatter * (0.3 + 0.7 * roadGlance) * ${fixed(roadBeamLook.glint)} / (1.0 + lampReach * lampReach * ${fixed(wetLook.glintFade)});
  }
}
vec3 roadUp = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
for (int beam = 0; beam < ${roadBeamLook.count}; beam++) {
  vec4 beamAt = roadBeams[beam];
  if (beamAt.w <= 0.0) continue;
  vec3 offset = -vViewPosition - beamAt.xyz;
  float drop = -dot(offset, roadUp);
  vec3 level = offset + roadUp * drop;
  float ahead = dot(level, roadBeamAims[beam]);
  if (ahead < 0.5 || drop <= 0.0) continue;
  float aside = length(level - roadBeamAims[beam] * ahead) / ahead;
  float upward = -drop / ahead;
  float shape = dippedBeam(aside, upward);
  float reach = length(offset);
  vec3 toBeam = -offset / reach;
  float facingBeam = max(dot(normalize(mix(roadUp, toBeam, ${fixed(headBeam.backscatter, 2)})), toBeam), 0.0);
  gl_FragColor.rgb += diffuseColor.rgb * ${roadBeamLook.color} * beamAt.w * shape * ${fixed((headBeam.intensity * roadBeamLook.lamps) / Math.PI, 2)} * facingBeam / pow(reach, ${fixed(headBeam.decay)});
}`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
material.specularColor = mix(material.specularColor, vec3(0.035), roadPuddle);`,
      )
      shader.fragmentShader = plainLight(steadyLamps(litUnder(shader.fragmentShader, 'roadOpen')))
      lightFromCorners(shader, 'roadPosition')
      slowClouds(shader)
      chooseBlocks(shader, roadBlocks(this.land.landscape, this.land.season))
    }
    this.material.customProgramCacheKey = () =>
      `asphalt-orm-banded-patched-ragged-joints-tracks-oil-seals-block-cracks-crumbling-edge-spanned-${software ? 'plain' : 'full'}-${photo ? 'photo' : 'painted'}-sheltered-${blocksKey(roadBlocks(this.land.landscape, this.land.season))}`
    this.roadway = roadway
    this.span(roadway)
  }
  dress(landscape: Landscape, season?: Season) {
    const worn = this.material.customProgramCacheKey()
    this.land.landscape = landscape
    this.land.season = season
    if (this.material.customProgramCacheKey() === worn) return
    this.material.needsUpdate = this.marking.material.needsUpdate = true
  }
  verge(tone: THREE.Color) {
    this.uniforms.roadVerge.value.copy(tone)
    this.uniforms.roadSandy.value = roadSandiness(tone)
  }
  private span(roadway: Roadway) {
    const width = roadway.halfWidth * 2
    this.roadway = roadway
    this.uniforms.roadSpan.value.set(width, roadway.lane, crumbleBand(roadway))
    this.asphalt.repeat.x = width * asphaltGrain.painted
    if (this.photo)
      for (const texture of [this.photo.albedo, this.photo.normal])
        texture.repeat.x = width * asphaltGrain.photo
  }
  glintFrom(lights: THREE.SpotLight[]) {
    const place = new THREE.Vector3()
    const aim = new THREE.Vector3()
    const eye = new THREE.Vector3()
    this.material.onBeforeRender = (_renderer, _scene, camera) => {
      this.placeBeams(camera)
      const [film, pool, rim] = wetBeams[this.land.landscape ?? 'fjord']
      if (camera.parent instanceof THREE.CubeCamera) this.uniforms.roadBeamKept.value.set(0, 0, 0)
      else this.uniforms.roadBeamKept.value.set(film * this.beamShare, pool * this.beamShare, rim)
      for (const [index, glow] of this.uniforms.roadLampGlow.value.entries()) {
        const light = lights[index]
        const spot = this.uniforms.roadLamps.value[index]
        if (!light || !spot || !light.visible || light.intensity <= 0) {
          glow.setRGB(0, 0, 0)
          continue
        }
        place.setFromMatrixPosition(light.matrixWorld)
        aim.setFromMatrixPosition(light.target.matrixWorld).sub(place).setY(0).normalize()
        eye.setFromMatrixPosition(camera.matrixWorld).sub(place).setY(0).normalize()
        const seen = THREE.MathUtils.smoothstep(aim.dot(eye), 0, wetLook.glintTurn)
        spot.copy(place.applyMatrix4(camera.matrixWorldInverse))
        glow.copy(light.color).multiplyScalar(light.intensity * this.streakGain * seen)
      }
      const { roadLampGlow, roadBeams, roadLamplight } = this.uniforms
      roadLamplight.value =
        roadLampGlow.value.reduce((sum, { r, g, b }) => sum + r + g + b, 0) +
        roadBeams.value.reduce((sum, { w }) => sum + w, 0)
    }
  }
  private placeBeams(camera: THREE.Camera) {
    const source = this.beamSource?.()
    const { roadBeams, roadBeamAims } = this.uniforms
    for (const [index, spot] of roadBeams.value.entries()) {
      const beam = source?.beams[index]
      const aim = roadBeamAims.value[index]
      if (!source || !beam || !aim || beam.level <= 0) {
        spot.set(0, 0, 0, 0)
        continue
      }
      beamPlace
        .copy(beam.position)
        .applyMatrix4(source.group.matrixWorld)
        .applyMatrix4(camera.matrixWorldInverse)
      spot.set(beamPlace.x, beamPlace.y, beamPlace.z, beam.level)
      aim
        .copy(beam.aim)
        .transformDirection(source.group.matrixWorld)
        .transformDirection(camera.matrixWorldInverse)
    }
  }
  update(bed: RoadBed, s: number) {
    if (bed.roadway !== this.roadway) this.span(bed.roadway)
    const { fresh, dirty } = this.window.cover(bed, s)
    if (!dirty.length) return
    const texture = this.condition
    const row = roadConditionLayout.columns * 4
    if (fresh) this.uploaded = false
    if (!this.uploaded) texture.clearUpdateRanges()
    else for (const slot of dirty) texture.addUpdateRange(slot * row, row)
    texture.needsUpdate = true
  }
  setCondition(
    wear: RoadWear,
    puddleLevel: number,
    raining: boolean,
    dirt: THREE.ColorRepresentation,
    sky: THREE.Color,
    gravel: THREE.ColorRepresentation = '#8f8d82',
    dryTint: THREE.Color | null = null,
  ) {
    if (dryTint) this.uniforms.roadDryTint.value.copy(dryTint)
    else this.uniforms.roadDryTint.value.setRGB(1, 1, 1)
    this.uniforms.roadGravelColor.value.set(gravel)
    this.marking.wear.value = markingWear[wear]
    this.uniforms.roadSky.value.copy(sky)
    this.beamShare = THREE.MathUtils.lerp(
      1,
      wetBeamSky.share,
      THREE.MathUtils.smoothstep(
        0.2126 * sky.r + 0.7152 * sky.g + 0.0722 * sky.b,
        wetBeamSky.night,
        wetBeamSky.day,
      ),
    )
    this.uniforms.roadWear.value.set(...roadWearLook[wear])
    this.uniforms.roadPuddleLevel.value = puddleLevel
    this.uniforms.roadRain.value = raining ? 1 : 0
    this.uniforms.roadDirtColor.value.set(dirt)
  }
  reflect(texture: THREE.CubeTexture | null, centre?: THREE.Vector3, strength = 1) {
    this.uniforms.roadProbe.value = texture
    this.uniforms.roadProbeLive.value = texture ? strength : 0
    if (centre) this.uniforms.roadProbeCentre.value.copy(centre)
  }
  dispose() {
    this.photo?.orm.dispose()
    this.paths.texture.dispose()
    this.condition.dispose()
  }
}
