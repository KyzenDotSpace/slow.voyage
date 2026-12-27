import * as THREE from 'three'
import { fieldGrain, fieldNoiseShader, fieldPartsShader, fieldVariation } from './field-noise'
import { meadowNoise } from './ground'
import { roadBlocks } from './ground-blocks'
import { lightFromCorners } from './known-place'
import { dippedPattern, headBeam } from './lamps'
import { type Landscape, landscapeProfiles } from './landscapes'
import { originSteps } from './origin'
import { plainLight } from './plain-light'
import type { Roadway } from './road'
import { ConditionWindow, type RoadBed, type RoadWear, roadConditionLayout } from './road-condition'
import type { Scene } from './scenes/scene'
import { blocksKey, chooseBlocks } from './shader-choice'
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
  polish: 0.15,
  gloss: 0.3,
  oilWidth: 0.36,
  oil: 0.32,
  crumble: 0.34,
  tar: 0.6,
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

export const wetLook = {
  darken: 0.37,
  darkenVary: 0.16,
  puddleDiffuse: 0.32,
  filmRough: [0.27, 0.5],
  puddleSheen: 0.62,
  filmSheen: 0.03,
  filmMirror: [0.12, 0.34],
  filmNight: 1.3,
  envWet: 0.42,
  glintAcross: 0.05,
  glintAlong: 1.25,
  glintFilm: 0.5,
  glintFade: 0.06,
  glintTurn: 0.35,
  layAcross: [0.05, 0.05],
  layRise: [0, 0.9],
  layAlong: 1.5,
  layGain: 1.1,
  layRagged: 0.5,
  streakReach: 9,
  streakTaps: 7,
  streakSoft: 0.12,
  streakRough: [0.44, 0.24],
  glintGain: 0.7,
  edge: 0.018,
  soak: 0.5,
  soakReach: 0.07,
  puddleMirror: [0.86, 0.14],
  sunAcross: 0.045,
  sunAlong: 0.35,
  sunNear: [6, 30],
  sunStreak: 22,
  sunSpread: 0.3,
  sunGlow: 3,
  skyToward: 1.7,
  skyAway: 0.45,
  shadeAway: 0.72,
  beaten: {
    near: [2, 9],
    far: [55, 120],
    grain: 7,
    pace: 9,
    speck: [0.6, 0.82],
    splash: 0.2,
    mist: 0.34,
    drift: 0.6,
  },
  puddleImage: {
    sharp: 0,
    exposure: 0.75,
    rim: 0.06,
    rimShine: 0.3,
    sheenKeep: 0.65,
    rippled: 2,
    tilt: 8,
    base: 0.02,
    mirror: 2.2,
    trace: 0.1,
    broken: 0.5,
    ripple: 0.005,
    reach: 40,
  },
} as const

export function nightFilm(dim: number) {
  return 1 + (wetLook.filmNight - 1) * Math.min(1, Math.max(0, dim)) ** 3
}
export const drySheen = { power: 9, gain: 0.26, wetKeep: 0.4 } as const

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

export const markingLook = {
  color: '#c6c4b8',
  roughness: 0.72,
  chipNear: 30,
  chipFar: 80,
  rag: 0.32,
  ragNear: 45,
  retro: 2.6,
  returnSharpness: 16,
}

export const creepLook = {
  reach: 0.25,
  tuftInset: 0.04,
  worn: 0.6,
  share: { fresh: 0, worn: 0.02, broken: 0.045 },
  scale: [0.25, 0.5],
  height: [0.35, 0.8],
} as const

export const markingWear: Record<RoadWear, number> = { fresh: 0.25, worn: 1, broken: 1.25 }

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
	material.roughness = mix( material.roughness, mix( ${film.toFixed(2)}, ${puddle.toFixed(2)}, roadStreakPuddle ), roadWetness );
	geometryNormal = normalize( mix( geometryNormal, nonPerturbedNormal, roadWetness ) );`,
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
float roadRipple(vec2 p, float time) {
  vec2 cell = floor(p);
  vec2 local = p - cell;
  float total = 0.0;
  for (int row = -1; row <= 1; row++) {
    for (int column = -1; column <= 1; column++) {
      vec2 offset = vec2(float(column), float(row));
      vec2 id = mod(cell + offset, 512.0);
      vec2 seed = fract(sin(vec2(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)))) * 43758.5453);
      float clock = time * (1.1 + seed.y * 0.7) + seed.x * 9.0;
      float phase = fract(clock);
      vec2 jump = fract(seed * 7.31 + floor(clock) * vec2(0.37, 0.71));
      float reach = length(local - offset - 0.15 - jump * 0.7);
      float front = reach - phase * 0.85;
      total += sin(front * 46.0) * exp(-abs(front) * 13.0) * (1.0 - phase) * (1.0 - phase);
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
  float boardLit = boardCone * boardReturn / pow(max(boardReachLength, 2.0), ${headBeam.decay.toFixed(2)});`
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
uniform float boardLevel;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if (boardLevel > 0.0) {
${boardReach()}
  totalEmissiveRadiance += diffuseColor.rgb * boardLevel * boardLit * ${(boardRetro.gain / Math.PI).toFixed(4)};
}`,
      )
  }
  material.customProgramCacheKey = () => `retroreflective-${key}`
  return material
}

export function roadMarkingMaterial(
  noise: THREE.IUniform,
  snow: THREE.IUniform = { value: 0 },
  land: { landscape?: Landscape; season?: Season } = {},
) {
  const wear = { value: markingWear.worn }
  const lamp = {
    origin: { value: new THREE.Vector3() },
    aim: { value: new THREE.Vector3(0, 0, -1) },
    rise: { value: new THREE.Vector3(0, 1, 0) },
    level: { value: 0 },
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
      markLamp: lamp.origin,
      markAim: lamp.aim,
      markRise: lamp.rise,
      markLevel: lamp.level,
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
uniform vec3 markLamp;
uniform vec3 markAim;
uniform vec3 markRise;
uniform float markLevel;
${meadowNoise}
${dippedBeam}`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
float markNear = 1.0 - smoothstep(${markingLook.chipNear.toFixed(1)}, ${markingLook.chipFar.toFixed(1)}, length(vViewPosition));
float markStretch = smoothstep(0.3, 0.75, fieldVariationAt(markPosition * 1.3 + vec2(40.0, 9.0), vec2(0.0, 1.3)));
float markBlotch = fieldVariationAt(markPosition * 14.0 + vec2(3.0, 71.0), vec2(0.0, 14.0));
float markChip = fieldGrainAt(markPosition * 23.0, vec2(0.0, 23.0));
float markFleck = fieldGrainAt(markPosition * 71.0, vec2(0.0, 71.0));
float markCover = markBlotch * 0.55 + markChip * 0.3 + markFleck * 0.15;
float markLoss = (0.18 + markStretch * 0.2) * markWear;
if (markCover < markLoss * markNear) discard;
float markRagNear = 1.0 - smoothstep(${(markingLook.ragNear * 0.5).toFixed(1)}, ${markingLook.ragNear.toFixed(1)}, length(vViewPosition));
float markRag = (fieldGrainAt(markPosition * vec2(9.0, 5.5) + vec2(17.0, 3.0), vec2(0.0, 5.5)) * 0.65 + markStretch * 0.35) * ${markingLook.rag.toFixed(2)} * min(markWear, 1.2);
if (abs(markAcross - 0.5) * 2.0 > 1.0 - markRag * markRagNear) discard;
float markDrift = markSnow * (1.0 - shelterAt(markWorld));
if (markDrift > 0.0 && markStretch*0.52+markCover*0.48 < markDrift*0.81) discard;
float markThin = smoothstep(markLoss, markLoss + 0.22, markCover);
diffuseColor.rgb *= mix(0.62, 1.0, markThin) * (0.82 + markBlotch * 0.22) * mix(1.0, 0.86, (1.0 - markNear) * markStretch * min(1.0, markWear));
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.93, 0.9, 0.82), markStretch * 0.5 * min(1.0, markWear));`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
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
  totalEmissiveRadiance += diffuseColor.rgb * markLevel * markCone * markReturn * ${(markingLook.retro / Math.PI).toFixed(4)} / pow(max(markReach, 2.0), ${headBeam.decay.toFixed(2)});
}`,
    )
    shader.fragmentShader = plainLight(shader.fragmentShader, 'markPosition')
    slowClouds(shader)
    chooseBlocks(shader, roadBlocks(land.landscape, land.season))
  }
  material.customProgramCacheKey = () =>
    `road-marking-worn-chipped-ragged-retroreflective-${blocksKey(roadBlocks(land.landscape, land.season))}`
  shelterLit(material)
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
  color: 'vec3(1.0, 0.94, 0.84)',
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
    roadSpan: { value: new THREE.Vector2() },
    roadWetness: { value: 0 },
    roadWear: { value: new THREE.Vector3(1, 0, 1) },
    roadPuddleLevel: { value: 2 },
    roadDirtColor: { value: new THREE.Color('#8d7f63') },
    roadGravelColor: { value: new THREE.Color('#8f8d82') },
    roadVerge: { value: new THREE.Color('#7b9145') },
    roadRain: { value: 0 },
    roadGlossKept: { value: 1 },
    roadFilmGain: { value: 1 },
    roadDryTint: { value: new THREE.Color(1, 1, 1) },
    roadSnow: { value: 0 },
    roadSky: { value: new THREE.Color() },
    roadLamps: { value: [new THREE.Vector3(), new THREE.Vector3()] },
    roadLampGlow: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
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
    this.marking = roadMarkingMaterial(noise, this.uniforms.roadSnow, this.land)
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
uniform vec2 roadSpan;
uniform sampler2D roadConditionMap;
uniform sampler2D roadPaths;
uniform float roadPathCenter;
uniform vec3 roadWear;
uniform vec3 roadDirtColor;
uniform vec3 roadGravelColor;
uniform vec3 roadVerge;
uniform float roadSnowField;
#define roadSnow (roadSnowField * roadOpen)
uniform vec3 roadSky;
uniform vec3 roadLamps[2];
uniform vec3 roadLampGlow[2];
uniform vec4 roadBeams[${roadBeamLook.count}];
${dippedBeam}
uniform vec3 roadBeamAims[${roadBeamLook.count}];
uniform float roadTime;
uniform float roadGlossKept;
uniform float roadFilmGain;
${photo ? 'uniform sampler2D roadOrmMap;' : ''}
${meadowNoise}
float roadFoot = 0.0;
float roadLineOver(float offset, float width, float spread) {
  float reach = max(width, min(spread, roadFoot * 6.0) * 1.3);
  return (1.0 - smoothstep(reach * 0.5, reach, abs(offset))) * min(1.0, width / reach * 1.6);
}
float roadLine(float offset, float width) {
  return roadLineOver(offset, width, fwidth(offset));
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
float roadSurfaceNoise = 0.5;
if (roadWetnessField + roadSnowField + roadWear.y > 0.0 || roadState.g * (0.5 + roadVariation) > 0.3) roadSurfaceNoise = fieldVariationAt(roadPosition * 45.0, vec2(0.0, 45.0));
vec2 roadOrm = ${photo ? 'texture2D(roadOrmMap, vMapUv).rg' : 'vec2(0.0, 0.55)'};
float roadOrmRough = mix(${roughness.binder.toFixed(2)}, ${roughness.top.toFixed(2)}, roadOrm.g);
float roadAcross = abs(roadGrid.x - 0.5) * roadSpan.x;
float roadAlong = -roadPosition.y;
vec2 roadFrame = vec2((roadGrid.x - 0.5) * roadSpan.x, roadAlong);
float roadAged = mix(0.3, 1.0, roadWear.z);
float roadPatchCarry = originCarry(-1.0 / ${patch.cell.toFixed(1)});
float roadPatchAt = roadAlong / ${patch.cell.toFixed(1)} + roadPatchCarry;
float roadPatchSide = step(0.0, roadFrame.x) * 2.0 - 1.0;
float roadPatchIndex = mod(floor(roadPatchAt) + originWhole(-1.0 / ${patch.cell.toFixed(1)}, roadPatchCarry), 1024.0) + roadPatchSide * 0.311;
vec4 roadPatchRoll = vec4(fract(sin(roadPatchIndex * 12.9898) * 43758.5453), 0.0, 0.0, 0.0);
float roadPatchHas = step(roadPatchRoll.x, roadWear.z * (${patch.worn.toFixed(2)} + roadWear.y * ${patch.broken.toFixed(2)}));
roadFoot = length(fwidth(roadPosition));
float roadPatch = 0.0;
float roadPatchRim = 0.0;
if (roadPatchHas > 0.0) {
roadPatchRoll.yzw = fract(sin(roadPatchIndex * vec3(78.233, 37.719, 61.37)) * 43758.5453);
vec2 roadPatchShape = fract(sin(roadPatchIndex * vec2(93.989, 27.113)) * 43758.5453);
float roadPatchHalfLength = mix(${(patch.shortest / 2).toFixed(1)}, ${(patch.longest / 2).toFixed(1)}, roadPatchRoll.y);
float roadPatchTurn = (roadPatchShape.x - 0.5) * ${(patch.turn * 2).toFixed(3)};
float roadPatchMid = roadSpan.y * (1.0 + (roadPatchRoll.w - 0.5) * 0.5);
float roadPatchHalfWidth = (roadSpan.y - abs(roadPatchMid - roadSpan.y)) * mix(0.55, 0.95, roadPatchRoll.z) - roadPatchHalfLength * abs(roadPatchTurn) - 0.05;
vec2 roadPatchLocal = vec2(abs(roadFrame.x) - roadPatchMid, fract(roadPatchAt) * ${patch.cell.toFixed(1)} - ${(patch.cell / 2).toFixed(1)} - (roadPatchShape.y - 0.5) * (${(patch.cell - 1).toFixed(1)} - 2.0 * roadPatchHalfLength));
roadPatchLocal = mat2(1.0, roadPatchTurn, -roadPatchTurn, 1.0) * roadPatchLocal;
float roadPatchBox = max(abs(roadPatchLocal.x) - roadPatchHalfWidth, abs(roadPatchLocal.y) - roadPatchHalfLength);
float roadPatchEdge = min(fwidth(roadPatchBox) * 0.7, 0.08) + 0.004;
roadPatch = (1.0 - smoothstep(-roadPatchEdge, roadPatchEdge, roadPatchBox)) * roadPatchHas;
roadPatchRim = roadLine(roadPatchBox, 0.035) * roadPatchHas;
}
diffuseColor.rgb = diffuse * mix(vec3(${photo ? '0.25' : '0.245'}), sampledDiffuseColor.rgb, ${asphaltLook.contrast.toFixed(2)}) * ${asphaltLook.albedo.toFixed(2)};
vec2 roadPatchUv = vMapUv * 1.63 + vec2(0.37, 0.71);
vec2 roadPatchDx = dFdx(roadPatchUv);
vec2 roadPatchDy = dFdy(roadPatchUv);
if (roadPatch > 0.0) {
  vec3 roadPatchGrain = textureGrad(map, roadPatchUv, roadPatchDx, roadPatchDy).rgb;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * mix(vec3(0.25), roadPatchGrain, ${(asphaltLook.contrast * 0.8).toFixed(2)}) * ${asphaltLook.albedo.toFixed(2)} * mix(0.82, 1.0, fract(sin(roadPatchIndex * 93.989) * 43758.5453) * 0.5 + roadPatchRoll.z * 0.5), roadPatch);
}
diffuseColor.rgb *= 1.0 - roadOrm.r * ${asphaltLook.cavity.toFixed(2)};
diffuseColor.rgb *= (0.92 + roadVariation * 0.16) * mix(1.0, ${fixed(wetLook.darken)} + roadSurfaceNoise * ${fixed(wetLook.darkenVary)}, roadWetness);
float roadSectionCarry = originCarry(-1.0 / ${asphaltLook.sectionLength.toFixed(1)});
float roadSectionAt = roadAlong / ${asphaltLook.sectionLength.toFixed(1)} + roadSectionCarry;
float roadJointIndex = mod(floor(roadSectionAt + 0.5) + originWhole(-1.0 / ${asphaltLook.sectionLength.toFixed(1)}, roadSectionCarry), 1024.0);
float roadJointOff = (fract(roadSectionAt + 0.5) - 0.5) * ${asphaltLook.sectionLength.toFixed(1)};
float roadJoint = 0.0;
float roadSectionTone = 0.0;
if (abs(roadJointOff) < abs(roadFrame.x) * ${Math.tan((joint.tiltMost * Math.PI) / 180).toFixed(4)} + ${(joint.blend / 2 + joint.jitter + 0.2).toFixed(2)} + fwidth(roadAlong) * 2.0) {
vec3 roadJointRoll = fract(sin((roadJointIndex + step(0.0, roadFrame.x) * 0.53) * vec3(91.7, 47.3, 13.9)) * 43758.5453);
float roadJointTilt = tan(radians(mix(${joint.tiltLeast.toFixed(1)}, ${joint.tiltMost.toFixed(1)}, roadJointRoll.x))) * sign(roadJointRoll.y - 0.5);
float roadJointRag = (fieldGrainAt(vec2(roadFrame.x * 2.3, roadJointIndex * 7.1), vec2(0.0)) - 0.5) * 0.16 + (roadVariation - 0.5) * 0.08;
float roadJointAt = roadJointOff - roadFrame.x * roadJointTilt - (roadJointRoll.z - 0.5) * ${(joint.jitter * 2).toFixed(2)};
roadSectionTone = mix(fract(sin(mod(roadJointIndex + 1023.0, 1024.0) * 91.7) * 43758.5453), fract(sin(roadJointIndex * 91.7) * 43758.5453), smoothstep(${(-joint.blend / 2).toFixed(2)}, ${(joint.blend / 2).toFixed(2)}, roadJointAt + roadJointRag));
if (roadSurfaceNoise == 0.5) roadSurfaceNoise = fieldVariationAt(roadPosition * 45.0, vec2(0.0, 45.0));
roadJoint = roadLine(roadJointAt + roadJointRag * 0.35, ${(joint.overband * 0.75).toFixed(3)}) * roadAged * (0.55 + 0.45 * smoothstep(0.3, 0.7, roadSurfaceNoise));
} else roadSectionTone = fract(sin(mod(roadJointIndex + step(roadJointOff, 0.0) * 1023.0, 1024.0) * 91.7) * 43758.5453);
diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.84, 0.85, 0.87), vec3(1.1, 1.08, 1.03), roadSectionTone), roadAged * (1.0 - roadPatch));
float roadPatchy = roadBroad + fieldFineAt(roadPosition * 1.7 + vec2(5.0, 11.0), vec2(0.0, 1.7));
float laneWander=((roadFrame.x > 0.0 ? roadSides.x : roadSides.y)-0.5)*0.44;
float trackSpan=${asphaltLook.trackWidth.toFixed(2)}*(0.9+roadPatchy*0.2);
float roadTrackInner = (roadAcross - roadSpan.y + ${asphaltLook.trackOffset.toFixed(2)}+laneWander) / trackSpan;
float roadTrackOuter = (roadAcross - roadSpan.y - ${asphaltLook.trackOffset.toFixed(2)}+laneWander) / trackSpan;
float roadTracks = exp(-roadTrackInner * roadTrackInner) + exp(-roadTrackOuter * roadTrackOuter);
float roadPolish = roadTracks * (0.8 + roadPatchy * 0.2) * roadAged * (1.0 - roadPatch * 0.75);
diffuseColor.rgb *= 1.0 + min(1.0, roadPolish) * ${asphaltLook.polish.toFixed(2)};
float roadLaneMid = (roadAcross - roadSpan.y) / ${asphaltLook.oilWidth.toFixed(2)};
float roadOil = 0.0;
if (abs(roadLaneMid) < 2.6) {
float roadOilBlot = fieldVariationAt(roadFrame * vec2(7.0, 1.6) + vec2(13.0, 57.0), vec2(0.0, -1.6));
float roadOilDrip = fieldGrainAt(roadFrame * vec2(9.0, 4.0), vec2(0.0, -4.0));
roadOil = exp(-roadLaneMid * roadLaneMid) * (0.45 + smoothstep(0.38, 0.7, roadOilBlot) * 0.35 + smoothstep(0.7, 0.9, roadOilDrip) * 0.25) * roadAged * (1.0 - roadPatch * 0.8);
}
diffuseColor.rgb *= 1.0 - min(roadOil, 1.2) * ${asphaltLook.oil.toFixed(2)};
if (roadSlow.y > 0.57) diffuseColor.rgb *= 1.0 - smoothstep(0.69, 0.72, roadSlow.y + fieldFineAt(roadPosition * 0.9 + vec2(31.0, 7.0), vec2(0.0, 0.9))) * 0.1;
float roadMidJoint = 0.0;
float roadMidOff = roadFrame.x + (roadPatchy - 0.5) * 0.12;
float roadMidWidth = fwidth(roadMidOff);
if (abs(roadMidOff) < max(0.009, roadMidWidth * 1.3)) roadMidJoint = roadLineOver(roadMidOff, 0.009, roadMidWidth) * roadAged * smoothstep(0.41,0.72,roadPatchy);
float roadSealSide = sign(roadFrame.x + 0.25);
float roadSealZone = smoothstep(${asphaltLook.sealZone[0].toFixed(2)}, ${asphaltLook.sealZone[1].toFixed(2)}, roadSealSide > 0.0 ? roadSides.z : roadSides.w) * roadWear.z;
float roadSeal = 0.0;
if (roadSealZone > 0.0) {
float roadSealWobble = (fieldGrainAt(vec2(roadAlong * 0.23, 91.0 + roadSealSide * 13.0), vec2(-0.23, 0.0)) - 0.5) * 0.5;
roadSeal = roadLine(abs(roadFrame.x + 0.25) - 1.25 - roadSealWobble, 0.03) * roadSealZone;
}
float roadCrossCarry = originCarry(-1.0 / 7.0);
float roadCrossAt = roadAlong / 7.0 + roadCrossCarry + (roadPatchy - 0.5) * 0.12;
float roadCrossIndex = mod(floor(roadCrossAt) + originWhole(-1.0 / 7.0, roadCrossCarry), 1024.0);
float roadCrossHas = step(${(1 - asphaltLook.crossSeal).toFixed(2)}, fract(sin(roadCrossIndex * 37.3) * 43758.5453)) * roadWear.z;
if (roadCrossHas > 0.0) {
vec3 roadCrossRoll = fract(sin(roadCrossIndex * vec3(37.3, 71.9, 19.1)) * 43758.5453);
float roadCrossSpan = mix(1.0, step(0.0, roadFrame.x * (roadCrossRoll.y - 0.5)), step(0.45, roadCrossRoll.y) * step(roadCrossRoll.y, 0.9));
roadSeal = max(roadSeal, roadLine((fract(roadCrossAt) - 0.5) * 7.0 - roadFrame.x * (roadCrossRoll.z - 0.5) * 0.22, 0.03) * roadCrossSpan * roadCrossHas);
}
roadSeal = max(roadSeal, roadPatchRim * roadAged);
float roadTar = max(max(roadJoint, roadMidJoint * 0.5), roadSeal * (0.28 + 0.62*roadVariation));
diffuseColor.rgb *= 1.0 - roadTar * ${asphaltLook.tar.toFixed(2)};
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
if (roadCrackZone > 0.0 || roadHairRun > 0.0) {
roadCrackBreak = smoothstep(0.38, 0.55, fieldVariationAt(roadPosition * 5.0 + vec2(47.0, 83.0), vec2(0.0, 5.0)));
}
if (roadHairRun > 0.0) {
float roadHairWobble = (fieldGrainAt(vec2(roadAlong * 0.35, 7.0 + roadHairSide * 19.0), vec2(-0.35, 0.0)) - 0.5) * 0.2 + (fieldGrainAt(vec2(roadAlong * 1.7, 3.0 + roadHairSide * 5.0), vec2(-1.7, 0.0)) - 0.5) * 0.05;
float roadHairAt = roadAcross - roadSpan.y - ${(asphaltLook.trackOffset + cracking.hairline.offset).toFixed(2)} - roadHairWobble;
roadCrack = roadLine(roadHairAt, ${(cracking.width * 0.8).toFixed(4)}) * roadHairRun * (1.0 - roadCrackSealed) * (0.45 + 0.55 * roadCrackBreak);
float roadCrackSeal = roadLine(roadHairAt, 0.03) * roadHairRun * roadCrackSealed;
roadHairSeal = roadCrackSeal;
}
${
  software
    ? `if (roadCrackZone > 0.0) {
  float roadCrackField = fieldVariationAt(roadFrame * vec2(30.0, 9.0) + vec2(3.0, 19.0), vec2(0.0, -9.0));
  float roadCrackWidth = max(0.0035, fwidth(roadCrackField) * 1.2);
  roadCrack = max(roadCrack, (1.0 - smoothstep(roadCrackWidth * 0.4, roadCrackWidth, abs(roadCrackField - 0.5))) * roadCrackZone * min(1.0, 0.0035 / roadCrackWidth * 2.0) * roadCrackBreak);
}`
    : `if (roadCrackZone > 0.0) {
  vec2 roadCrackWarp = (vec2(fieldGrainAt(roadPosition * 1.9 + vec2(3.0, 61.0), vec2(0.0, 1.9)), fieldGrainAt(roadPosition * 1.9 + vec2(37.0, 7.0), vec2(0.0, 1.9))) - 0.5) * ${cracking.warp.toFixed(2)};
  vec2 roadCrackAt = roadFrame + roadCrackWarp;
  float roadCoarse = roadCells(fieldTurn * (roadCrackAt * vec2(${(1 / cracking.coarse[0]).toFixed(3)}, ${(1 / cracking.coarse[1]).toFixed(3)})) + 512.0 * originCarry(fieldTurn * vec2(0.0, -${(1 / cracking.coarse[1]).toFixed(3)}) / 512.0)) * ${((cracking.coarse[0] + cracking.coarse[1]) / 2).toFixed(3)};
  float roadFine = roadCells(fieldTurn * (roadCrackAt * vec2(${(1 / cracking.fine[0]).toFixed(3)}, ${(1 / cracking.fine[1]).toFixed(3)})) + vec2(31.0, 17.0) + 512.0 * originCarry(fieldTurn * vec2(0.0, -${(1 / cracking.fine[1]).toFixed(3)}) / 512.0)) * ${((cracking.fine[0] + cracking.fine[1]) / 2).toFixed(3)};
  float roadNet = min(roadCoarse, mix(9.0, roadFine, roadCrackCore));
  float roadNetWidth = max(${cracking.width.toFixed(4)}, fwidth(roadNet) * 1.2);
  roadCrack = max(roadCrack, (1.0 - smoothstep(roadNetWidth * 0.4, roadNetWidth, roadNet)) * min(1.0, ${cracking.width.toFixed(4)} / roadNetWidth * 1.6) * roadCrackZone * (0.4 + 0.6 * roadCrackBreak));
}`
}
diffuseColor.rgb *= (1.0 - roadCrack * ${cracking.darken.toFixed(2)}) * (1.0 - roadHairSeal * 0.3);
roadTar = max(roadTar, roadHairSeal * 0.8);
float roadHole = 0.0;
float roadRim = 0.0;
float roadPit = 0.0;
if (roadWear.y > 0.0) {
float roadBroken = roadState.b + (roadSurfaceNoise - 0.5) * 0.16 + (roadVariation - 0.5) * 0.1;
roadHole = smoothstep(${(roadConditionLayout.potholeEdge - 0.14).toFixed(2)}, ${(roadConditionLayout.potholeEdge + 0.2).toFixed(2)}, roadBroken) * roadWear.y;
roadRim = smoothstep(0.26, 0.44, roadBroken) * (1.0 - roadHole) * roadWear.y;
roadPit = smoothstep(0.47, 0.53, roadBroken) * roadWear.y;
}
float roadGrit = fieldCoarseAt(roadPosition * 140.0 + vec2(9.0, 4.0), vec2(0.0, 140.0)) + (roadFoot < ${roadSettle.grit[0].toFixed(1)} ? fieldMiddleAt(roadPosition * 140.0 + vec2(9.0, 4.0), vec2(0.0, 140.0)) : 0.14) + (roadFoot < ${roadSettle.grit[1].toFixed(2)} ? fieldFineAt(roadPosition * 140.0 + vec2(9.0, 4.0), vec2(0.0, 140.0)) : 0.06);
if (roadPit > 0.0) {
vec3 roadEye = normalize(cameraPosition - vec3(roadPosition.x, roadLevel, roadPosition.y));
vec2 roadSink = -roadEye.xz / max(roadEye.y, 0.12) * 0.11;
vec2 roadBelow = roadPosition + roadSink;
float roadDeep = texture2D(roadConditionMap, roadGrid + roadGridCarry + vec2(roadSink.x / roadSpan.x, -roadSink.y / ${roadConditionLayout.span.toFixed(1)})).b + (fieldVariationAt(roadBelow * 45.0, vec2(0.0, 45.0)) - 0.5) * 0.16 + (fieldVariationAt(roadBelow * 25.0, vec2(0.0, 25.0)) - 0.5) * 0.1;
float roadFloor = roadPit * smoothstep(0.47, 0.53, roadDeep);
float roadWall = roadPit - roadFloor;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.14, 0.13) * (0.45 + fieldVariationAt(roadBelow * 140.0, vec2(0.0, 140.0)) * 1.2), roadFloor * 0.95);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.185, 0.175) * (0.6 + roadGrit * 0.7), roadWall * 0.92);
diffuseColor.rgb *= 1.0 - roadFloor * (1.0 - roadHole) * 0.4;
}
if (roadRim > 0.0) diffuseColor.rgb *= 1.0 + roadRim * (1.0 - roadPit) * (roadGrit - 0.3) * 0.7;
float roadDirt = smoothstep(0.3, 0.9, roadState.g * (0.5 + roadVariation * 1.0)) * roadWear.x;
diffuseColor.rgb = mix(diffuseColor.rgb, mix(roadDirtColor, vec3(0.42, 0.4, 0.37), 0.35) * (0.6 + roadSurfaceNoise * 0.5) * mix(1.0, 0.5, roadWetness), roadDirt * 0.7);
float roadCrumble = 0.0;
float roadCreep = 0.0;
float roadEdgeReach = (roadAcross - roadSpan.x * 0.5 + ${asphaltLook.crumble.toFixed(2)}) / ${asphaltLook.crumble.toFixed(2)};
if (roadEdgeReach > -1.3) {
  float roadEdgeRag = fieldVariationAt(roadPosition * 6.0 + vec2(91.0, 37.0), vec2(0.0, 6.0));
  float roadEdgeFine = fieldGrainAt(roadPosition * 3.3, vec2(0.0, 3.3));
  roadCrumble = smoothstep(0.42, 0.62, roadEdgeReach + (roadEdgeRag - 0.5) * 1.3 + (roadEdgeFine - 0.5) * 0.45) * mix(0.55, 1.0, roadWear.z);
  float roadDust = smoothstep(-0.6, 1.0, roadEdgeReach + (roadEdgeRag - 0.5) * 1.2) * 0.3 * (1.0 - roadCrumble);
  vec3 roadShoulder = mix(roadGravelColor, roadDirtColor, 0.45 + (roadVariation - 0.5) * 0.5) * (0.5 + roadGrit * 0.55) * mix(1.0, 0.55, roadWetness);
  diffuseColor.rgb = mix(diffuseColor.rgb, roadShoulder, roadCrumble * 0.92 + roadDust);
${
  software
    ? ''
    : `  if (roadWear.z > 0.0) {
    float roadCreepPatch = fieldVariationAt(roadPosition * vec2(0.9, 0.35) + vec2(7.0, 29.0), vec2(0.0, 0.35));
    float roadCreepTuft = fieldGrainAt(roadPosition * 11.0 + vec2(5.0, 9.0), vec2(0.0, 11.0));
    float roadCreepReach = (roadAcross - roadSpan.x * 0.5 + ${creepLook.reach.toFixed(2)}) / ${creepLook.reach.toFixed(2)};
    roadCreep = smoothstep(0.45, 0.8, roadCreepReach + (roadCreepPatch - 0.5) * 1.4 + (roadCreepTuft - 0.5) * 0.6) * roadWear.z * mix(${creepLook.worn.toFixed(2)}, 1.0, roadWear.y) * smoothstep(0.35, 0.55, roadCreepPatch);
    diffuseColor.rgb = mix(diffuseColor.rgb, roadVerge * (0.4 + roadCreepTuft * 0.45) * mix(1.0, 0.6, roadWetness), roadCreep * 0.9);
  }`
}
}
float roadPuddleAt = 0.0;
float roadPuddle = 0.0;
float roadSoak = 0.0;
if (roadPuddleLevelField < 2.0) {
float roadPuddleBreak = ${roadConditionLayout.puddleBreak.map(({ scale, amount, shift }) => `(fieldVariationAt(roadPosition * ${fixed(scale)} + vec2(${fixed(shift[0])}, ${fixed(shift[1])}), vec2(0.0, ${fixed(scale)})) - 0.5) * ${fixed(amount)}`).join(' + ')};
roadPuddleAt = roadState.r + roadHole * 0.3 + (roadVariation - 0.5) * 0.05 + roadPuddleBreak;
float roadPuddleEdge = max(${fixed(wetLook.edge)}, fwidth(roadPuddleAt) * 0.75);
roadPuddle = smoothstep(roadPuddleLevel - roadPuddleEdge, roadPuddleLevel + roadPuddleEdge, roadPuddleAt);
roadSoak = smoothstep(roadPuddleLevel - ${fixed(wetLook.soakReach)}, roadPuddleLevel, roadPuddleAt) * (1.0 - roadPuddle) * roadWetness;
}
float roadPath = 0.0;
float pathDistance=abs(roadAlong-roadPathCenter);
if ((roadSnow>0.0 || roadWetness>0.0) && pathDistance<${(pathSpan / 2).toFixed(1)}) {
  roadPath=texture2D(roadPaths,vec2(roadGrid.x,roadAlong/${pathSpan.toFixed(1)}+originCarry(-1.0/${pathSpan.toFixed(1)}))).r;
  roadPath*=1.0-smoothstep(${(pathSpan * 0.33).toFixed(1)},${(pathSpan * 0.48).toFixed(1)},pathDistance);
}
roadPuddle*=1.0-roadPath*0.88;
float roadStreakPuddle = 0.0;
if (roadWetness > 0.0) {
  for (int tap = 0; tap < ${wetLook.streakTaps}; tap++) {
    float ahead = (float(tap) / ${fixed(wetLook.streakTaps - 1, 1)} * 2.0 - 1.0) * ${fixed(wetLook.streakReach / roadConditionLayout.span, 6)};
    float state = textureLod(roadConditionMap, roadGrid + roadGridCarry + vec2(0.0, ahead), 0.0).r;
    roadStreakPuddle += smoothstep(roadPuddleLevel - ${fixed(wetLook.streakSoft)}, roadPuddleLevel + ${fixed(wetLook.streakSoft)}, state);
  }
  roadStreakPuddle /= ${fixed(wetLook.streakTaps, 1)};
}
float roadStreakWet = roadWetness * mix(${fixed(wetLook.glintFilm)}, 1.0, roadStreakPuddle) * (1.0 - roadPath * 0.6);
float chipDetail = 1.0 - smoothstep(0.008,0.035,roadFoot);
float roadChip = chipDetail > 0.0 ? fieldGrainAt(roadPosition * 63.0, vec2(0.0,63.0)) : 0.5;
diffuseColor.rgb *= (0.81+0.38*roadGrit) * (1.0+(roadChip-0.5)*0.52*chipDetail);
float roadIce = 0.0;
float roadSlush = 0.0;
if (roadSnow > 0.0) {
  float laneDrift = fieldGrainAt(roadFrame * vec2(1.24,0.073),vec2(0.0,-0.073));
  float drift = roadSnow*0.54 + smoothstep(0.69,1.0,abs(roadLane))*0.31 + (laneDrift-0.5)*0.33 + (roadSurfaceNoise-0.5)*0.22 + (roadGrit-0.5)*0.17;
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
diffuseColor.rgb *= mix(1.0, ${fixed(wetLook.puddleDiffuse)}, roadPuddle) * mix(1.0, ${fixed(wetLook.soak)}, roadSoak * (1.0 - roadPath));`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor *= (0.94 + roadVariation * 0.06) * roadOrmRough * mix(1.0, 0.9 + roadPatchRoll.z * 0.2, roadPatch);
roughnessFactor *= 1.0 - min(1.0, roadPolish) * ${asphaltLook.gloss.toFixed(2)} - min(1.0, roadOil) * 0.16 - roadRepair * 0.08;
roughnessFactor = mix(roughnessFactor, 0.38, roadTar * 0.8);
roughnessFactor = mix(roughnessFactor, 1.0, roadCrumble);
roughnessFactor = mix(roughnessFactor, 1.0, roadCreep);
float surfaceWetness = smoothstep(0.25, 0.75, roadSurfaceNoise);
roughnessFactor = mix(roughnessFactor, mix(${fixed(wetLook.filmRough[0])}, ${fixed(wetLook.filmRough[1])}, surfaceWetness), roadWetness);
roughnessFactor = mix(roughnessFactor, mix(1.0, 0.5, roadWetness), roadDirt * 0.7);
roughnessFactor = mix(roughnessFactor,0.29+0.16*roadVariation,roadIce);
roughnessFactor = mix(roughnessFactor,0.83,roadSlush);
roughnessFactor = mix(roughnessFactor, 0.07+roadGrit*0.09+roadRain*0.11, roadPuddle * (1.0 - ${fixed(wetLook.puddleImage.sheenKeep, 2)} * roadProbeLive));
roughnessFactor = mix(roughnessFactor,0.52,roadWetness*roadPath);`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (roadPuddle > 0.0) normal = normalize(mix(normal, nonPerturbedNormal, roadPuddle));
float roadRelief = roadCrumble * (roadGrit - 0.6) * 0.008 + roadPatch * 0.0012 - roadTar * 0.0015 - roadPit * 0.02 + roadPit * roadGrit * 0.012 - roadHole * ${roadConditionLayout.potholeDepth.toFixed(3)} + roadRim * roadSurfaceNoise * 0.006 - roadCrack * 0.0012;
${
  software
    ? ''
    : `float roadNear = 1.0 - smoothstep(14.0, 42.0, length(vViewPosition));
if (roadRain > 0.0) roadRelief += roadRipple(roadPosition * 2.6 + 512.0 * originCarry(vec2(0.0, 2.6 / 512.0)), roadTime) * roadPuddle * roadNear * roadRain * ${wetLook.puddleImage.ripple.toFixed(4)};`
}
roadRelief += roadSlush * (0.012 + roadGrit * 0.006) + roadChip * chipDetail * 0.0008 - roadPath*roadWetness*0.002;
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
bool roadDamp = roadPuddle > 0.0 || roadWetness > 0.0;
bool roadLit = false;
#if NUM_DIR_LIGHTS > 0
roadLit = directLight.color.r + directLight.color.g + directLight.color.b > 0.0;
#endif
float roadGlance = roadDamp || roadLit ? 0.05 + 0.95 * pow4(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0)) : 0.0;
float roadSheen = roadPuddle * (1.0 - roadProbeLive) + roadWetness * (1.0 - roadPuddle) * (1.0 - roadDirt) * ${fixed(wetLook.filmSheen)} * (1.0 - surfaceWetness * 0.6);
float roadSkySide = 1.0;
#if NUM_DIR_LIGHTS > 0
vec3 roadSunMirror = vec3(0.0);
float roadSunward = 0.0;
vec3 roadSunToward = directionalLights[0].direction;
vec3 roadSunUp = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
float roadSunLow = 1.0 - smoothstep(0.2, 0.75, dot(roadSunToward, roadSunUp));
if (roadSunLow > 0.0 && (roadDamp || roadLit)) {
roadSunMirror = reflect(normalize(-vViewPosition), normal);
if (roadDamp) {
vec3 roadMirrorFlat = roadSunMirror - roadSunUp * dot(roadSunMirror, roadSunUp);
vec3 roadSunFlat = roadSunToward - roadSunUp * dot(roadSunToward, roadSunUp);
roadSunward = dot(roadMirrorFlat, roadSunFlat) / max(length(roadMirrorFlat) * length(roadSunFlat), 1e-3);
roadSkySide = mix(1.0, mix(${fixed(wetLook.skyAway)}, ${fixed(wetLook.skyToward)}, roadSunward * 0.5 + 0.5), roadSunLow);
gl_FragColor.rgb *= mix(1.0, ${fixed(wetLook.shadeAway)}, roadWetness * (1.0 - roadDirt) * roadSunLow * smoothstep(0.0, -0.8, roadSunward));
}
if (roadLit) {
float roadDryGlow = pow3(pow3(max(dot(roadSunMirror, roadSunToward), 0.0))) * roadGlance * roadSunLow * (1.0 - roadPuddle) * (1.0 - roadWetness * ${fixed(1 - drySheen.wetKeep, 2)});
gl_FragColor.rgb += directLight.color * roadDryGlow * ${fixed(drySheen.gain)};
}
}
#endif
gl_FragColor.a = 1.0;
if (roadDamp) {
gl_FragColor.rgb += roadSky * roadSkySide * roadGlance * roadSheen * ${fixed(wetLook.puddleSheen)} * (1.0-0.63*roadPath);
float roadRippled = clamp(length(normal - nonPerturbedNormal) * ${fixed(wetLook.puddleImage.tilt, 1)}, 0.0, 1.0) * roadRain;
float roadPuddleFresnel = ${fixed(wetLook.puddleImage.base, 2)} + ${fixed(1 - wetLook.puddleImage.base, 2)} * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
float roadPuddleDeep = mix(${fixed(wetLook.puddleImage.rimShine, 2)}, 1.0, smoothstep(roadPuddleLevel, roadPuddleLevel + ${fixed(wetLook.puddleImage.rim, 2)}, roadPuddleAt));
float roadPuddleShine = roadPuddle * roadPuddleDeep * roadPuddleFresnel * (1.0 - roadRippled * ${fixed(wetLook.puddleImage.broken, 2)});
if (roadProbeLive > 0.0 && roadPuddle > 0.0) {
  vec3 roadSeen = inverseTransformDirection(reflect(normalize(-vViewPosition), normal), viewMatrix);
  roadSeen = normalize(vec3(roadSeen.x, max(roadSeen.y, 0.006), roadSeen.z));
  vec3 roadFromProbe = cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz - roadProbeCentre;
  float roadProbeAlong = dot(roadFromProbe, roadSeen);
  float roadProbeHit = -roadProbeAlong + sqrt(max(roadProbeAlong * roadProbeAlong - dot(roadFromProbe, roadFromProbe) + ${fixed(wetLook.puddleImage.reach ** 2, 1)}, 0.0));
  vec3 roadImage = textureLod(roadProbe, normalize(roadFromProbe + roadSeen * roadProbeHit), ${fixed(wetLook.puddleImage.sharp, 2)} + roadRippled * ${fixed(wetLook.puddleImage.rippled, 2)}).rgb;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, roadImage * ${fixed(wetLook.puddleImage.exposure, 2)}, roadPuddleShine * roadProbeLive);
}
float roadFilm = (1.0 - roadProbeLive) * (1.0 - roadRippled * ${fixed(wetLook.puddleImage.broken, 2)}) * roadPuddle * (${fixed(wetLook.puddleMirror[0])} + ${fixed(wetLook.puddleMirror[1])} * roadVariation) + roadWetness * (1.0 - roadPuddle) * (1.0 - roadDirt) * (${fixed(wetLook.filmMirror[0])} + ${fixed(wetLook.filmMirror[1] - wetLook.filmMirror[0])} * surfaceWetness) * (1.0 - roadPath) * roadFilmGain;
gl_FragColor.a = 1.0 + clamp((roadGlance * 1.5 + 0.3) * roadFilm + roadPuddle * roadPuddleDeep * (1.0 - roadRippled * ${fixed(wetLook.puddleImage.broken, 2)}) * min(1.0, roadPuddleFresnel * ${fixed(wetLook.puddleImage.mirror, 2)} + ${fixed(wetLook.puddleImage.trace, 2)}) * roadProbeLive, 0.0, 1.0);
}
if (roadRain > 0.0) {
  float roadAway = length(vViewPosition);
  float roadLow = 1.0 - clamp(dot(nonPerturbedNormal, normalize(vViewPosition)), 0.0, 1.0);
  float roadBeat = floor(roadTime * ${fixed(wetLook.beaten.pace, 1)});
  float roadSpeck = fieldGrainAt(roadPosition * ${fixed(wetLook.beaten.grain, 1)} + fract(roadBeat * vec2(0.618, 0.387)) * 64.0, vec2(0.0, ${fixed(wetLook.beaten.grain, 1)}));
  float roadDrift = fieldVariationAt(roadPosition * vec2(0.22, 0.09) + vec2(roadTime * ${fixed(wetLook.beaten.drift * 0.22)}, 0.0), vec2(0.0, 0.09));
  float roadSpan01 = smoothstep(${fixed(wetLook.beaten.near[0], 1)}, ${fixed(wetLook.beaten.near[1], 1)}, roadAway);
  float roadSplash = smoothstep(${fixed(wetLook.beaten.speck[0], 2)}, ${fixed(wetLook.beaten.speck[1], 2)}, roadSpeck) * roadSpan01 * (1.0 - smoothstep(${fixed(wetLook.beaten.far[0] * 0.3, 1)}, ${fixed(wetLook.beaten.far[0], 1)}, roadAway)) * ${fixed(wetLook.beaten.splash, 2)};
  float roadMist = pow(roadLow, 12.0) * roadSpan01 * (0.35 + 1.3 * roadDrift) * (1.0 - 0.6 * smoothstep(${fixed(wetLook.beaten.far[0], 1)}, ${fixed(wetLook.beaten.far[1], 1)}, roadAway)) * ${fixed(wetLook.beaten.mist, 2)};
  gl_FragColor.rgb = mix(gl_FragColor.rgb, roadSky, clamp(roadSplash + roadMist, 0.0, 0.6) * roadRain);
}
float roadLampWet = clamp(roadPuddle + roadWetness * (1.0 - roadDirt) * ${fixed(wetLook.glintFilm)}, 0.0, 1.0) * (1.0 - roadPath * 0.6);
#if NUM_DIR_LIGHTS > 0
if (roadLampWet * roadSunLow > 0.0) {
  float roadSunAside = 2.0 * max(1.0 - roadSunward, 0.0);
  float roadSunAbove = max(dot(roadSunMirror, roadSunUp) - dot(roadSunToward, roadSunUp), 0.0);
  float roadSunFar = smoothstep(${fixed(wetLook.sunNear[0], 1)}, ${fixed(wetLook.sunNear[1], 1)}, length(vViewPosition));
  float roadSunFresnel = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
  float roadSunBroken = mix(roadPuddle + surfaceWetness * roadWetness * (1.0 - roadDirt) * ${fixed(wetLook.glintFilm)}, roadLampWet, roadSunFar);
  float roadSunRise = exp(-roadSunAbove * roadSunAbove / ${fixed(wetLook.sunAlong ** 2)}) * roadSunFresnel * roadSunFar;
  float roadSunStreak = (exp(-roadSunAside / ${fixed(wetLook.sunAcross ** 2, 5)}) * ${fixed(wetLook.sunStreak / wetLook.sunGlow)} + exp(-roadSunAside / ${fixed(wetLook.sunSpread ** 2)})) * roadSunRise;
  gl_FragColor.rgb += directLight.color * clamp(roadSunBroken, 0.0, 1.0) * roadSunLow * roadSunStreak * ${fixed(wetLook.sunGlow)};
}
#endif
if (roadLampWet > 0.0) {
  vec3 roadPoint = -vViewPosition;
  vec3 roadMirror = reflect(normalize(roadPoint), nonPerturbedNormal);
  vec3 roadRise = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
  vec3 roadRagged = normal - nonPerturbedNormal;
  for (int lamp = 0; lamp < 2; lamp++) {
    vec3 toLamp = roadLamps[lamp] - roadPoint;
    float lampReach = length(toLamp);
    vec3 fromFoot = roadRise * dot(toLamp, roadRise) - toLamp;
    vec3 toEye = roadRise * dot(roadLamps[lamp], roadRise) - roadLamps[lamp];
    toEye /= max(length(toEye), 1e-3);
    vec3 acrossRoad = cross(roadRise, toEye);
    float laid = dot(fromFoot, toEye);
    float aside = dot(fromFoot, acrossRoad) + dot(roadRagged, acrossRoad) * ${fixed(wetLook.layRagged)} * laid;
    float breadth = ${fixed(wetLook.layAcross[0], 3)} + ${fixed(wetLook.layAcross[1], 3)} * max(laid, 0.0);
    float streak = exp(-aside * aside / (breadth * breadth) - max(laid, 0.0) / ${fixed(wetLook.layAlong)}) * smoothstep(${fixed(wetLook.layRise[0])}, ${fixed(wetLook.layRise[1])}, laid) * ${fixed(wetLook.layGain)} * (0.4 + roadVariation) * (1.0 - 0.75 * surfaceWetness * (1.0 - roadPuddle));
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
    gl_FragColor.rgb += ${roadBeamLook.color} * beamAt.w * facing * facing * streak * roadStreakWet * (0.3 + 0.7 * roadGlance) * ${fixed(roadBeamLook.glint)} / (1.0 + lampReach * lampReach * ${fixed(wetLook.glintFade)});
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
  private span(roadway: Roadway) {
    const width = roadway.halfWidth * 2
    this.roadway = roadway
    this.uniforms.roadSpan.value.set(width, roadway.lane)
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
