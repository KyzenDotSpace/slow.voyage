import * as THREE from 'three'
import { desertFar, duneTurn } from './desert-surface'
import { farGroundShader } from './far-ground'
import {
  farPeaks,
  type PeakGround,
  peakFacets,
  peakFog,
  peakGate,
  peakHead,
  peakLooks,
  peakSeen,
  peakShape,
  peakTone,
  peakTurn,
} from './far-peaks'
import { fieldKeptShader, fieldNoiseShader, fieldPartsShader } from './field-noise'
import {
  farCrag,
  farRange,
  groundSettle,
  meadowSpread,
  meadowSward,
  patchwork,
  rockFacing,
  sheerLook,
  snowHaze,
  snowHold,
  snowScour,
  strataLook,
} from './ground'
import { groundLayout } from './ground-grid'
import { ditherShader } from './lod-fade'
import { moorFar, moorHead } from './moor-surface'
import { nodeSize, openLayout } from './open-grid'
import { slopeFar } from './slope-surface'

export const farSplit = {
  at: nodeSize(2),
  rise: [farPeaks.from, farPeaks.to],
  least: 0.08,
  steep: 0.35,
  road: [18, 70],
  grain: 0.8341,
} as const

export interface FarTraits extends PeakGround {
  sheer: number
  crags: boolean
  sanded: boolean
  patched: boolean
  frosted: boolean
  mountains: boolean
}

const sized = (value: number, digits = 4) => value.toFixed(digits)
const tone = (values: readonly number[]) =>
  `vec3(${values.map((value) => sized(value)).join(', ')})`
const ramp = ([from = 0, to = 1]: readonly number[], value: string) =>
  `smoothstep(${sized(from)}, ${sized(to)}, ${value})`

const pair = ([x = 0, y = 0]: readonly number[]) => `vec2(${sized(x)}, ${sized(y)})`

const farRockTone = [0.2314, 0.1465, 0.0838]

type Part = 'Grain' | 'Coarse' | 'Middle' | 'Fine'

const kept = (part: Part, scale: number, x: number, y: number, from: number) =>
  `field${part}Kept(fieldPosition * ${sized(scale)} + vec2(${sized(x, 1)}, ${sized(y, 1)}), vec2(0.0, ${sized(scale)}), ${sized(from, 3)})`

const varied = (scale: number, x: number, y: number) =>
  `fieldVariationAt(fieldPosition * ${sized(scale)} + vec2(${sized(x, 1)}, ${sized(y, 1)}), vec2(0.0, ${sized(scale)}))`

const coarse = (scale: number, x: number, y: number) =>
  `fieldCoarseAt(fieldPosition * ${sized(scale)} + vec2(${sized(x, 1)}, ${sized(y, 1)}), vec2(0.0, ${sized(scale)}))`

const isSheer = ({ sheer }: FarTraits) => sheer < 1

const snowPatches = { slope: [0.36, 0.72], rise: [-30, 78], tone: 0.55 } as const
const isFrosted = ({ frosted, mountains }: FarTraits) => frosted && mountains
const orPatched = (traits: FarTraits) =>
  isFrosted(traits)
    ? ` || fieldSlope < ${sized(snowPatches.slope[1])} && fieldHeight < fieldSnowLine + ${sized(snowPatches.rise[1], 1)}`
    : ''
const isMoor = ({ look, snowy }: FarTraits) => look === peakLooks.highlands && !snowy

const farVaryings = (traits: FarTraits) => `varying vec2 fieldPosition;
varying vec3 fieldNormal;
varying float fieldHeight;
centroid varying vec2 fieldRoad;
centroid varying vec4 fieldWideNear;
centroid varying vec4 fieldWideBroad;
${traits.wooded ? 'centroid varying float fieldGroveCover;\n' : ''}${traits.snowy || traits.sanded || isSheer(traits) ? 'centroid varying vec3 fieldWideCover;\n' : ''}${isSheer(traits) ? 'centroid varying vec4 fieldWideSheer;\n' : ''}`

const sheerFront = ([wide = 0, tall = 0]: readonly number[], offset: string) =>
  `sheerAt(vec2(fieldPosition.x, fieldHeight) * vec2(${sized(wide)}, ${sized(tall)}) + ${offset}, vec2(0.0))`

const sheerFlank = ([wide = 0, tall = 0]: readonly number[], offset: string) =>
  `sheerAt(vec2(fieldPosition.y, fieldHeight) * vec2(${sized(wide)}, ${sized(tall)}) + ${offset}, vec2(${sized(wide)}, 0.0))`

const sheerPair = (stretch: readonly number[], offset: string, share: string) =>
  `mix(${sheerFront(stretch, offset)}, ${sheerFlank(stretch, offset)}, ${share})`

const sheerRead = `float sheerAt(vec2 q, vec2 perMetre) {
  return texture2D(fieldNoiseMap, q / 128.0 + originCarry(perMetre / 128.0)).r;
}
`

const sheerSides = `float sheerOn(vec2 scale, vec2 offset, float side) {
  float value = 0.0;
  if (side > 0.0) value += sheerAt(vec2(fieldPosition.y, fieldHeight) * scale + offset, vec2(scale.x, 0.0)) * side;
  if (side < 1.0) value += sheerAt(vec2(fieldPosition.x, fieldHeight) * scale + offset, vec2(0.0)) * (1.0 - side);
  return value;
}
`

export function farVertex(source: string, traits: FarTraits) {
  const { snowy, sanded, wooded } = traits
  const sheer = isSheer(traits)
  return `#undef USE_SHADOWMAP
${source
  .replace('#include <shadowmap_pars_vertex>', '')
  .replace('#include <shadowmap_vertex>', '')
  .replace(
    '#include <common>',
    `#include <common>
attribute float roadDistance;
attribute float corridorOffset;
${wooded ? 'attribute float groveCover;\n' : ''}${farVaryings(traits)}
${farGroundShader}
uniform sampler2D fieldNoiseMap;
${fieldNoiseShader}
${fieldPartsShader}${sheer ? sheerRead : ''}`,
  )
  .replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
vec4 farPlace = modelMatrix * vec4(position, 1.0);
fieldPosition = farPlace.xz;
fieldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
fieldHeight = farPlace.y;
fieldRoad = vec2(roadDistance, corridorOffset);
${wooded ? 'fieldGroveCover = groveCover;\n' : ''}fieldWideNear = vec4(
  fieldCoarseAt(fieldPosition, vec2(0.0, 1.0)),
  fieldBroadAt(fieldPosition * 0.35 + vec2(41.7, 93.2), vec2(0.0, 0.35)),
  fieldBroadAt(fieldPosition * ${sized(meadowSpread.macro)} + vec2(63.1, 27.7), vec2(0.0, ${sized(meadowSpread.macro)})),
  ${coarse(0.83, 5.1, 33.7)});
fieldWideBroad = vec4(
  ${varied(0.13, 17.3, 61.9)},
  ${varied(0.021, 140.2, 9.4)},
  ${varied(0.046, 71.3, 12.9)},
  fieldGrainAt(fieldPosition * 0.011, vec2(0.0, 0.011)));
${snowy || sanded || sheer ? 'fieldWideCover = vec3(0.5);\n' : ''}${sanded ? `fieldWideCover.x = ${varied(0.19, 91, 12)};\n` : ''}${
  snowy
    ? `fieldWideCover.y = ${varied(snowScour.scale, 5.1, 33.7)};
fieldWideCover.z = ${varied(0.031, 9.7, 2.3)};
`
    : ''
}${
  sheer
    ? `vec3 wideFacing = pow(abs(fieldNormal), vec3(${sized(rockFacing.sharpness)}));
float wideSide = clamp(wideFacing.x / dot(wideFacing, vec3(1.0)), 0.0, 1.0);
fieldWideCover.x = ${sheerPair([sheerLook.broad, sheerLook.broad], 'vec2(5.0, 33.0)', 'wideSide')} * 0.6
  + ${sheerPair([sheerLook.middle, sheerLook.middle], 'vec2(61.0, 2.0)', 'wideSide')} * 0.4;
float strataLift = fieldHeight + (${varied(0.017, 41, 3)} - 0.5) * ${sized(strataLook.warp)} + fieldPosition.x * ${sized(strataLook.dip)};
fieldWideSheer = vec4(
  strataLift - fieldHeight,
  fieldVariationAt(vec2(strataLift * 0.045, 13.0), vec2(0.0)),
  ${sheerPair(sheerLook.channel, 'vec2(29.0, 47.0)', 'wideSide')},
  fieldBroadAt(fieldPosition * 0.004 + vec2(27.0, fieldHeight * 0.003), vec2(0.0, 0.004)));
`
    : ''
}transformed.y -= farSunk(vec3(fieldPosition.x, fieldHeight, fieldPosition.y));`,
  )}`
}

function farMeadowGround(traits: FarTraits) {
  const { snowy, sanded, patched } = traits
  return `if (farBare > 0.0 || peakShare < 1.0${orPatched(traits)}) {
  vec3 fieldStrawTone = fieldDryGrass * ${sized(farSplit.grain)};
  float fieldVariationFine = ${kept('Fine', 1, 0, 0, groundSettle.variation)};
  fieldVariation = fieldWideNear.x + ${kept('Middle', 1, 0, 0, groundSettle.variationMiddle)} + fieldVariationFine;
  float fieldDrift = fieldWideBroad.x;
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldStrawTone, smoothstep(0.35, 0.7, fieldVariation) * fieldDryness);
  diffuseColor.rgb *= mix(vec3(1.0), fieldMeadowShade, smoothstep(0.28, 0.68, fieldWideNear.y + ${kept('Fine', 0.35, 41.7, 93.2, groundSettle.meadow)}));
  float fieldLush = smoothstep(0.3, 0.7, fieldWideBroad.y);
  float fieldHill = smoothstep(0.06, 0.34, fieldSlope) * 0.7 + smoothstep(25.0, 160.0, fieldHeight) * 0.3;
  float fieldAfar = ${ramp(meadowSpread.afar, 'fieldReach')};
  float fieldMacro = fieldWideNear.z + ${kept('Fine', meadowSpread.macro, 63.1, 27.7, groundSettle.macro)};
  float fieldFar = ${sized(0.6)} * (1.0 - smoothstep(260.0, 520.0, fieldReach));
  if (fieldFar > 0.0) diffuseColor.rgb *= mix(1.0, 0.62 + 0.76 * fieldDetailKept(fieldDetailMap, fieldPosition * 0.031 + vec2(0.13, 0.71) + originCarry(vec2(0.0, 0.031)), ${sized(groundSettle.far)}, ${sized(groundSettle.detailMean)}), fieldFar);
  diffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.8), vec3(1.12, 1.07, 0.94), fieldDrift)
    * mix(vec3(1.08, 0.98, 0.8), vec3(0.9, 1.0, 0.93), fieldLush)
    * mix(vec3(1.0), mix(${tone(meadowSpread.damp)}, ${tone(meadowSpread.parched)}, fieldMacro), ${sized(meadowSpread.near)} + fieldAfar * ${sized(meadowSpread.far)})
    * mix(vec3(1.0), ${tone(meadowSpread.olive)}, fieldHill * ${sized(meadowSpread.hill)} * (1.0 - fieldFrost) * (1.0 - fieldSand))
    * ((0.78 + fieldVariation * 0.4) * (0.93 + (${kept('Coarse', 11, 3.1, 8.7, groundSettle.speckle[0])} + ${kept('Middle', 11, 3.1, 8.7, groundSettle.speckle[1])} + 0.06) * 0.14));
  float fieldPatch = 1.0 - fieldDrift;
  float fieldClump = fieldWideBroad.w * 0.6 + ${kept('Grain', 0.23, 31, 7, groundSettle.clump)} * 0.4;
  float fieldHearth = ${kept('Grain', 0.052, 17, 63, groundSettle.hearth)};
  float fieldFold = fieldGrainKept(fieldPosition * 0.47 + fieldHearth * 1.7, vec2(0.0, 0.47), ${sized(groundSettle.fold, 3)});
  diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.64, 0.67, 0.61), vec3(1.21, 1.14, 1.03), smoothstep(0.38, 0.74, fieldHearth * 0.51 + fieldClump * 0.24 + fieldFold * 0.25)), 1.0 - smoothstep(520.0, 1100.0, fieldReach));
  float fieldScrub = smoothstep(0.5, 0.6, fieldPatch * 0.5 + fieldClump * 0.4 + fieldVariation * 0.1);
  diffuseColor.rgb *= mix(vec3(1.0), fieldScrubTint, fieldScrub * fieldBreakup);
  float fieldStraw = smoothstep(0.52, 0.64, fieldDrift * 0.45 + fieldClump * 0.4 + (1.0 - fieldVariation) * 0.15);
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldStrawTone * 0.92, fieldStraw * (0.2 + fieldDryness * 0.5) * fieldBreakup);
  float fieldAltitude = smoothstep(30.0, 150.0, fieldHeight + (fieldPatch - 0.5) * 60.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(fieldStrawTone, fieldSoil * ${sized(farSplit.grain)}, 0.35) * 0.85, fieldAltitude * 0.4 * fieldBreakup);
  float fieldStep = fieldHeight * 5.5 + fieldClump * 7.0;
  diffuseColor.rgb *= 1.0 - smoothstep(0.55, 0.95, sin(fieldStep) * 0.5 + 0.5) * smoothstep(0.1, 0.22, fieldSlope) * (1.0 - smoothstep(0.45, 0.6, fieldSlope)) * (1.0 - smoothstep(0.6, 1.6, fwidth(fieldStep))) * smoothstep(0.5, 0.64, fieldPatch) * 0.12 * fieldBreakup;
  float fieldLoose = clamp((fieldClump * 0.6 + fieldPatch * 0.4 - 0.5) * 2.4 + 0.5, 0.0, 1.0);
  float fieldScree = smoothstep(0.0, 0.12, fieldSlope - mix(0.56, 0.2, fieldLoose)) * fieldBreakup;
  float fieldWorn = fieldWideBroad.z * 0.72 + (fieldWideNear.w + ${kept('Middle', 0.83, 5.1, 33.7, groundSettle.gritMiddle)} + ${kept('Fine', 0.83, 5.1, 33.7, groundSettle.grit)}) * 0.28;
  float fieldBare = smoothstep(0.6, 0.74, fieldWorn) * (1.0 - smoothstep(0.18, 0.42, fieldSlope)) * (1.0 - fieldLush * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * ${sized(farSplit.grain * 1.15)}, fieldBare * 0.72);
  fieldSward = (1.0 - fieldFrost) * (1.0 - fieldBare * 0.72) * (1.0 - fieldScree) * (1.0 - fieldSand) * (1.0 - peakShare);
${patched ? farPatches() : ''}${sanded ? farSand() : ''}  if (fieldScree > 0.0) {
    float screeStone = ${kept('Grain', 2.9, 3, 41, groundSettle.screeStone)};
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(fieldSoil, fieldRock, smoothstep(0.35, 0.75, screeStone) * 0.6) * ${sized(farSplit.grain * (0.75 + groundSettle.detailMean * 0.45))}, fieldScree * ${sized(0.45 + groundSettle.detailMean * 0.5)});
  }
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), diffuseColor.rgb, 0.87 - fieldHill * ${sized(meadowSpread.grey)} - fieldAfar * ${sized(meadowSpread.hazed)});
  farMeadow = diffuseColor.rgb;
  rockBlend = max(rockBlend, smoothstep(0.15, 0.54, fieldSlope + (fieldDrift - 0.5) * 0.18) * smoothstep(0.14, 0.56, fieldVariation));
  fieldSward *= 1.0 - rockBlend;
${farRock(traits)}${snowy ? farSnow(traits) : ''}}
`
}

function farRock(traits: FarTraits) {
  const sheer = isSheer(traits)
  const { rockMean, reliefMean } = groundSettle
  const { farScale, farShare } = rockFacing
  const scale = farScale / 3.6
  const read = (across: string, tall: string, rate: string) =>
    `(${sheer ? `vec2(${tall}, ${across})` : `vec2(${across}, ${tall})`} * ${sized(scale, 6)} + vec2(0.61, 0.13) + originCarry(${rate}))`
  const drift = sized(scale, 6)
  return `  if (rockBlend > 0.0 && peakShare < 1.0) {
    vec3 rockAxes = pow(abs(normalize(fieldNormal)), vec3(${sized(rockFacing.sharpness, 1)}));
    rockAxes /= dot(rockAxes, vec3(1.0));
${sheer ? `    float sheerSide = clamp((rockAxes.x - ${sized(sheerLook.turn[0])}) / ${sized(sheerLook.turn[1] - sheerLook.turn[0])}, 0.0, 1.0);\n` : ''}    rockAxes = max(rockAxes - 0.04, vec3(0.0));
    rockAxes /= dot(rockAxes, vec3(1.0));
    vec3 rockAlbedo = vec3(0.0);
    vec3 rockTilt = vec3(0.0);
    if (rockAxes.x > 0.0) {
      vec2 rockSpot = ${read('fieldPosition.y', 'fieldHeight', sheer ? `vec2(0.0, ${drift})` : `vec2(${drift}, 0.0)`)};
      rockAlbedo += texture2D(fieldRockColorMap, rockSpot).rgb * rockAxes.x;
      vec2 rockLean = texture2D(fieldRockMap, rockSpot).xy - ${pair(reliefMean)};
      rockTilt += vec3(0.0, ${sheer ? 'rockLean.x, rockLean.y' : 'rockLean.y, rockLean.x'}) * rockAxes.x;
    }
    if (rockAxes.y > 0.0) {
      vec2 rockSpot = fieldPosition * ${drift} + vec2(0.61, 0.13) + originCarry(vec2(0.0, ${drift}));
      rockAlbedo += texture2D(fieldRockColorMap, rockSpot).rgb * rockAxes.y;
      vec2 rockLean = texture2D(fieldRockMap, rockSpot).xy - ${pair(reliefMean)};
      rockTilt += vec3(rockLean.x, 0.0, rockLean.y) * rockAxes.y;
    }
    if (rockAxes.z > 0.0) {
      vec2 rockSpot = ${read('fieldPosition.x', 'fieldHeight', 'vec2(0.0)')};
      rockAlbedo += texture2D(fieldRockColorMap, rockSpot).rgb * rockAxes.z;
      vec2 rockLean = texture2D(fieldRockMap, rockSpot).xy - ${pair(reliefMean)};
      rockTilt += vec3(${sheer ? 'rockLean.y, rockLean.x' : 'rockLean.x, rockLean.y'}, 0.0) * rockAxes.z;
    }
    rockAlbedo = mix(${tone(rockMean)}, rockAlbedo, ${sized(farShare)})${sheer ? '' : ` / ${tone(farRockTone)}`};
${sheer ? `    rockAlbedo = mix(rockAlbedo, ${tone(farRockTone)}, sheerFar) / ${tone(farRockTone)};\n` : ''}    farTurn = normalize(fieldNormal) + rockTilt * ${sized(2 * farShare)}${sheer ? ' * (1.0 - sheerFar)' : ''};
    float fault = fieldGrainAt(fieldPosition * 0.036 + vec2(fieldHeight * 0.004, 3.7), vec2(0.0, 0.036));
    float bedding = fieldHeight * 0.26 + fieldPosition.x * 0.052 + fieldPosition.y * 0.036 + originPhase(0.036) + fieldVariation * 4.0 + 0.35 + fault * 6.3;
    float shale = smoothstep(0.38, 0.91, sin(bedding) + 0.18 * sin(bedding * 3.0)) * (1.0 - smoothstep(0.35, 1.55, fwidth(bedding)));
    vec3 rockColor = fieldRock * rockAlbedo * mix(vec3(0.72, 0.77, 0.81), vec3(1.14, 1.07, 0.97), fieldDrift) * (0.9 * (0.78 + ${sheer ? 'mix(fault, 0.5, sheerFace)' : 'fault'} * 0.44 - 0.11 * shale));
    float faceWeight = smoothstep(0.08, 0.48, fieldSlope) * (1.0 - sheerFace);
${sheer ? '    if (faceWeight > 0.0) {\n' : ''}    float cleft = abs(fieldGrainAt(fieldPosition * vec2(0.063, 0.048) + vec2(fieldHeight * 0.008 + fault, fieldHeight * 0.003), vec2(0.0, 0.048)) - 0.49);
    float spine = fieldGrainAt(fieldPosition * 0.014 + vec2(fieldHeight * 0.006 + fieldClump * 0.36, fieldHeight * 0.0017), vec2(0.0, 0.014));
    rockColor *= mix(1.0, (0.68 + 0.5 * smoothstep(0.02, 0.21, cleft + (fieldFold - 0.5) * 0.08)) * (0.72 + 0.44 * smoothstep(0.018, 0.14, abs(spine - 0.48 + (fault - 0.5) * 0.27))), faceWeight);
${sheer ? `    }\n${farCliff()}` : ''}    diffuseColor.rgb = mix(diffuseColor.rgb, rockColor * ${sized(farSplit.grain)}, rockBlend);
  }
`
}

function farCliff() {
  const { gully, channelDepth, green, cliffGreen, moss, lift, snowFrom, snowFull, cling } =
    sheerLook
  const { bed, swell, parting, cool, warm } = strataLook
  return `    if (sheerFace > 0.0) {
      float sheerFine = 1.0 - ${ramp([sheerLook.fineNear, sheerLook.fineFar], 'fieldReach')};
      float sheerSeep = 0.5;
      float sheerStreak = 0.5;
      float sheerClump = 0.5;
      if (sheerFine > 0.0) {
        sheerSeep = sheerOn(vec2(0.07, 0.006), vec2(57.0, 23.0), sheerSide);
        sheerStreak = mix(0.5, sheerOn(vec2(0.45, 0.035), vec2(13.0, 71.0), sheerSide), sheerFine);
        sheerClump = mix(0.5, sheerOn(vec2(0.4, 0.4), vec2(3.0, 41.0), sheerSide), sheerFine);
      }
      float sheerGully = max(smoothstep(0.56, 0.78, sheerSeep) * sheerFine, smoothstep(0.5, 0.74, fieldWideSheer.z) * ${sized(channelDepth / gully)});
      float sheerTuft = sheerOn(vec2(0.09, 0.09), vec2(71.0, 5.0), sheerSide) * 0.7 + sheerClump * 0.3;
      float sheerSlab = sheerOn(vec2(0.035, 0.035), vec2(11.0, 5.0), sheerSide) * 0.55 + sheerOn(vec2(0.12, 0.12), vec2(37.0, 61.0), sheerSide) * 0.3 + sheerClump * 0.15;
      vec3 cliffColor = rockColor * (0.7 + sheerSlab * 0.6) * (0.9 + sheerStreak * 0.2) * (1.0 - sheerGully * ${sized(gully)}) * (${sized(1 - sheerLook.tone / 2)} + fieldWideCover.x * ${sized(sheerLook.tone)});
      cliffColor *= mix(vec3(1.0), vec3(0.9, 0.95, 1.04), sheerGully * sheerFar);
      float strataLift = fieldHeight + fieldWideSheer.x;
      float strataCourse = strataLift / ${sized(bed)} + (fieldWideSheer.y - 0.5) * ${sized(swell)};
      float strataPackage = fract(sin(floor(strataLift / ${sized(strataLook.package)} + 0.3) * 31.7) * 43758.5453);
      float strataIndex = floor(strataCourse);
      float strataHash = fract(sin(strataIndex * 12.9898 + 4.1) * 43758.5453);
      float strataNext = fract(sin(strataIndex * 78.233 + 1.7) * 43758.5453);
      float strataInside = strataCourse - strataIndex;
      float strataParting = (1.0 - smoothstep(0.0, 0.08 + strataNext * 0.1, min(strataInside, 1.0 - strataInside))) * (0.3 + 0.7 * step(0.6, strataNext));
      cliffColor *= mix(vec3(1.0), mix(vec3(${cool}), vec3(${warm}), mix(strataHash, strataPackage, 0.65)) * ((0.86 + mix(strataNext, strataPackage, 0.5) * 0.28) * (1.0 - ${sized(parting)} * strataParting)), 1.0 - smoothstep(0.2, 0.7, fwidth(strataCourse)));
      float sheerGreen = smoothstep(0.52, 0.64, sheerTuft + sheerGully * 0.25) * mix(${sized(cliffGreen)}, 1.0, 1.0 - smoothstep(0.86, 1.0, fieldSlope)) * (1.0 - ${ramp([green - 80, green], 'fieldHeight')}) * (1.0 - fieldFrost);
      cliffColor *= mix(vec3(1.0), mix(vec3(0.96, 0.99, 1.03), vec3(1.03, 1.0, 0.95), fieldWideSheer.w + 0.06), sheerFar);
      rockColor = mix(rockColor, cliffColor * ${sized(lift)}, sheerFace);
      rockColor = mix(rockColor, farMeadow * ${sized(moss / farSplit.grain)}, sheerGreen);
      if (fieldFrost > 0.0) {
        float sheerHold = 1.0 - smoothstep(0.75, 1.0, fieldSlope - sheerTuft * 0.2);
        float sheerCling = smoothstep(0.5, 0.66, sheerTuft + sheerStreak * 0.2 - sheerGully * 0.3) * ${sized(cling)};
        float sheerSnow = max(${ramp([snowFrom, snowFull], 'fieldHeight + (sheerSlab - 0.5) * 160.0')} * max(sheerHold, sheerCling * 1.4), ${ramp([snowFrom * 0.35, snowFrom], 'fieldHeight')} * sheerCling) * fieldFrost;
        rockColor = mix(rockColor, fieldDryGrass, clamp(sheerSnow, 0.0, 1.0) * sheerFace);
      }
    }
`
}

function farPatches() {
  const { broad, dry, lush, earth, grain, lushTint } = patchwork
  const [middle, fine] = [0.28, 0.12]
  const detail = Math.hypot(middle, fine)
  return `  float patchFine = fieldWideBroad.w * ${sized(broad)} + fieldVariationFine * ${sized(detail / fine)} + ${sized((1 - broad - detail) / 2)};
  float patchMix = fieldMacro * 0.4 + fieldDrift * 0.2 + patchFine * 0.4;
  float patchEarth = ${ramp(earth, 'patchFine + (fieldWorn - 0.5) * 0.5')} * (1.0 - smoothstep(0.25, 0.5, fieldSlope)) * (1.0 - fieldFrost);
  float patchDry = ${ramp(dry, 'patchMix')} * (1.0 - fieldFrost);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(fieldStrawTone, fieldSoil * ${sized(farSplit.grain)}, patchEarth) * (${sized(1 - grain / 2)} + patchFine * ${sized(grain)}), max(patchDry, patchEarth) * fieldPatchwork);
  diffuseColor.rgb *= mix(vec3(1.0), ${tone(lushTint)}, (1.0 - ${ramp(lush, 'patchMix')}) * fieldPatchwork);
  fieldSward *= 1.0 - patchEarth * fieldPatchwork;
`
}

function farSand() {
  return `  float sandLee = dot(normalize(fieldNormal.xz + vec2(1e-4)), vec2(0.8, 0.6)) * smoothstep(0.02, 0.2, fieldSlope);
  diffuseColor.rgb *= (1.0 + sandLee * 0.07 * fieldSand) * mix(vec3(1.0), mix(vec3(0.93, 0.91, 0.88), vec3(1.07, 1.05, 1.0), smoothstep(0.42, 0.68, fieldWideCover.x)), fieldSand);
`
}

function farSnow(traits: FarTraits) {
  const { wooded } = traits
  return `  if (peakShare < 1.0${orPatched(traits)}) {
    vec2 scudWarp = (vec2(fieldWideCover.z, fieldWorn) - 0.5) * ${sized(snowScour.warp, 1)};
    float scud = fieldGrainKept((fieldPosition + scudWarp) * 0.089 + vec2(13.0, 41.0), vec2(0.0, 0.089), ${sized(groundSettle.scud, 3)});
    float crust = ${kept('Grain', 0.92, 0, 0, groundSettle.crust)};
    float drift = ((fieldDrift - 0.5) * 0.46 + (scud - 0.5) * 0.48) * mix(${sized(snowScour.calm)}, ${sized(snowScour.exposed)}, smoothstep(0.2, 0.8, fieldWideCover.y)) + (crust - 0.5) * 0.22 + (fieldWorn - 0.5) * 0.38;
    float shelter = ${wooded ? 'fieldGroveCover * 0.13 + ' : ''}dot(fieldNormal.xz, vec2(-0.84, 0.34)) * 0.23;
    float retention = 1.0 - smoothstep(0.16, 0.61, fieldSlope - drift * 0.38 - shelter * 0.26);
    float alpine = smoothstep(fieldSnowLine - ${sized(-snowPatches.rise[0], 1)}, fieldSnowLine + ${sized(snowPatches.rise[1], 1)}, fieldHeight);
    float cover = max(alpine, fieldFrost * 0.66 + 0.15 * smoothstep(5.0, 165.0, fieldHeight));
    fieldPack = smoothstep(0.29, 0.56, cover + drift + shelter - fieldSlope * 0.68 - 0.14 * fieldBare) * retention * ${ramp([snowHold.from, snowHold.to], 'cover')} * smoothstep(0.25, 2.3, fieldHeight);
    vec3 bare = fieldThaw * (${sized(farSplit.grain)} * (0.48 + fieldLush * 0.55 + scud * 0.48 + crust * 0.26));
    bare = mix(bare, fieldRock * (${sized(farSplit.grain)} * (0.55 + fieldVariation)), rockBlend);
    vec3 snow = mix(vec3(0.37, 0.45, 0.54), vec3(0.76, 0.81, 0.85), clamp(cover + drift, 0.0, 1.0)) * ((0.82 + crust * 0.17 + fieldVariation * 0.09) * (1.0 - 0.16 * fieldSlope));
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, bare, max(step(0.001, fieldFrost), alpine) * (1.0 - rockBlend * 0.86)), snow, fieldPack);
${
  isFrosted(traits)
    ? `    float patchHeld = (1.0 - alpine) * (1.0 - ${ramp(snowPatches.slope, 'fieldSlope')});
    peakSnow = mix(peakSnow, fieldPack, patchHeld);
    peakFrost = mix(peakFrost, mix(${sized(snowPatches.tone)}, 1.0, clamp(cover + drift, 0.0, 1.0)) * ((0.82 + crust * 0.17 + fieldVariation * 0.09) * (1.0 - 0.16 * fieldSlope)), patchHeld);
    farMeadow = mix(farMeadow, bare, step(0.001, fieldFrost) * (1.0 - rockBlend * 0.86) * patchHeld);
`
    : ''
}    fieldSward *= 1.0 - fieldPack;
  }
`
}

function farSurface(traits: FarTraits) {
  const { snowy, wooded, crags, sheer, mountains, look } = traits
  const { rib, steep } = farRange
  const rag = `fieldPosition * ${sized(sheerLook.ragScale)} + vec2(fieldHeight * 0.7, 5.3), vec2(0.0, ${sized(sheerLook.ragScale)})`
  const between = `fieldBroadAt(${rag}) + fieldFineKept(${rag}, ${sized(groundSettle.rag)})`
  return `#include <color_fragment>
diffuseColor.rgb *= ${sized(farSplit.grain)};
if (abs(fieldRoad.y) < ${sized(groundLayout.reach - openLayout.overlap, 1)} && -fieldPosition.y > corridorSpan.x && -fieldPosition.y < corridorSpan.y) discard;
float fieldReach = length(vViewPosition);
float farWeight = ${ramp(farSplit.rise, 'fieldReach')} * ${ramp(farSplit.road, 'fieldRoad.x')};
diffuseColor.a = max(farWhole, farWeight);
if (diffuseColor.a <= 0.0) discard;
farWeight = max(farWeight, 1.0 - farWhole);
vec3 footPlace = vec3(fieldPosition.x, fieldHeight, fieldPosition.y);
vec3 footAcross = dFdx(footPlace);
vec3 footDown = dFdy(footPlace);
float footLeast = fieldReach * ${sized(groundSettle.pixel)};
fieldFoot = max(footLeast, max(length(footAcross.xz), length(footDown.xz)));
fieldSharp = max(footLeast, max(min(length(footAcross), length(footDown)), max(length(footAcross), length(footDown)) / 8.0));
float fieldSlope = clamp((1.0 - fieldNormal.y) * 2.0, 0.0, 1.0);
${
  isSheer(traits)
    ? `float sheerDistant = ${ramp([sheerLook.near, sheerLook.far], 'fieldReach')};
float sheerEdge = ${sized(sheer)} - ${sized(sheerLook.farDrop)} * sheerDistant;
float sheerRagged = ${sized(sheerLook.rag)} * (1.0 - sheerDistant);
float sheerRag = 0.0;
if (sheerRagged > 0.0 && abs(fieldSlope - sheerEdge + ${sized(sheerLook.soft / 2)}) < ${sized(sheerLook.soft / 2)} + sheerRagged * ${sized(sheerLook.ragReach)}) sheerRag = clamp(${between} - 0.5, -${sized(sheerLook.ragReach)}, ${sized(sheerLook.ragReach)});
float sheerFace = smoothstep(sheerEdge - ${sized(sheerLook.soft)}, sheerEdge, fieldSlope + sheerRag * sheerRagged);
float sheerFar = sheerFace * sheerDistant;`
    : 'const float sheerFace = 0.0;'
}
float peakAir = farWeight * (1.0 - fieldMurk) * (1.0 - fieldVeil);
float fieldPack = 0.0;
${mountains ? `vec3 peakPlane = cross(footAcross, footDown);\n${peakGate(look)}peakShare *= farWeight;\nif (peakShare + farWhole <= 0.0) discard;\n${peakShape(traits)}float farBare = ${peakSeen};` : 'const float peakShare = 0.0;\nconst float farBare = 1.0;'}
float fieldVariation = 0.5;
float fieldSward = 0.0;
vec3 farMeadow = vec3(0.0);
float rockBlend = max(smoothstep(0.37, 0.69, fieldSlope), sheerFace);
vec3 farTurn = vec3(0.0);
${farMeadowGround(traits)}${mountains ? peakTone(traits, 'farMeadow') : ''}float farVeiled = ${ramp([farRange.from, farRange.to], 'fieldReach')} * fieldVeil;
float farWhite = ${ramp(rib.white, 'dot(diffuseColor.rgb, vec3(0.3333))')};
float farSteep = ${ramp(steep.slope, 'fieldSlope')} * farVeiled;
diffuseColor.rgb = mix(diffuseColor.rgb, fieldRock * ${sized(rib.tone)}, farSteep * farWhite) * mix(vec3(1.0), ${tone(steep.rock)}, farSteep);
${crags ? `diffuseColor.rgb *= mix(1.0, ${sized(farCrag.nightSnow)}, fieldNight * fieldPack * ${ramp(farCrag.nightReach, 'fieldReach')});\n` : ''}float farUnshaded = farVeiled * (1.0 - terrainLightFrame.z);
float farSky = mix(1.0, mix(${sized(farRange.sky.closed)}, ${sized(farRange.sky.bright)}, ${ramp(farRange.sky.open, 'fieldNormal.y')}), farUnshaded);
${snowy ? farHaze() : ''}${wooded ? 'diffuseColor.rgb *= 1.0 - fieldGroveCover * (1.0 - smoothstep(0.4, 0.65, fieldSlope)) * 0.32;\n' : ''}if (fieldHeight < 1.4) {
  float bankPebble = ${kept('Grain', 2.65, 0, 0, groundSettle.bankPebble)};
  float silt = 1.0 - smoothstep(0.08, 0.75, fieldHeight + (fieldVariation - 0.5) * 0.89 + (bankPebble - 0.5) * 0.23);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(fieldSoil, fieldRock, bankPebble) * (0.63 + bankPebble * 0.54), silt * 0.8);
  float shoreWet = (1.0 - smoothstep(0.04, 0.85 + fieldVariation * 0.5, fieldHeight)) * step(-0.4, fieldHeight);
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * ${sized(farSplit.grain * 0.55)}, shoreWet * 0.7);
  float foamRise = fwidth(fieldHeight) * 1.5;
  float foamWidth = min(0.035, max(foamRise, 0.004) * 1.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.9), (1.0 - smoothstep(0.0, foamWidth, abs(fieldHeight - foamWidth * 0.5)))${isSheer(traits) ? ' * min(1.0, foamWidth / max(foamRise, 0.0001)) * (1.0 - 0.6 * smoothstep(0.3, 0.8, fieldSlope))' : ''} * fieldFoam);
  fieldSward *= smoothstep(0.4, 1.4, fieldHeight);
}
float fieldSwardFar = (1.0 - ${ramp(meadowSward.to, 'fieldReach')}) * fieldSward;
if (fieldSwardFar > 0.0) {
  float swardGraze = 1.0 - clamp(dot(normalize(cameraPosition - vec3(fieldPosition.x, fieldHeight, fieldPosition.y)), fieldNormal), 0.0, 1.0);
  float swardClump = ${kept('Grain', 0.55, 9, 3, groundSettle.sward)} * 0.5 + fieldVariation * 0.5;
  diffuseColor.rgb *= mix(1.0, (${sized(1 - meadowSward.clump / 2)} + swardClump * ${sized(meadowSward.clump)}) * (1.0 - swardGraze * swardGraze * ${sized(meadowSward.graze)}), fieldSwardFar);
}`
}

function farHaze() {
  const { below, white, haze, reach, tone: shade } = snowHaze
  return `#ifdef FOG_EXP2
if (fieldMurk > 0.0) {
  float snowAloft = smoothstep(fieldSnowLine - ${sized(below, 1)}, fieldSnowLine, fieldHeight);
  float snowBright = ${ramp(white, 'dot(diffuseColor.rgb, vec3(0.3333))')};
  float snowHazed = ${ramp(haze, '1.0 - exp(-fogDensity * fogDensity * fieldReach * fieldReach)')};
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldRock * ${sized(shade)}, snowAloft * snowBright * snowHazed * fieldMurk * (1.0 - ${ramp(reach, 'fieldReach')}));
}
#endif
`
}

function dropped(chunk: string, from: string, to: string) {
  const start = chunk.indexOf(from)
  const end = chunk.indexOf(to, start)
  if (start < 0 || end < 0) throw new Error(`Far ground met unknown light code at ${from}`)
  return chunk.slice(0, start) + chunk.slice(end)
}

export function farLights(chunk: string) {
  const lit = 'getDirectionalLightInfo( directionalLight, directLight );'
  if (!chunk.includes(lit)) throw new Error('Far ground met no sun')
  return dropped(chunk, '#if ( NUM_POINT_LIGHTS > 0 )', '#if ( NUM_SUN_LIGHTS > 0 )')
    .replace(
      lit,
      `${lit}
#ifdef FAR_CLOUDED
		directLight.color *= cloudLight( geometryPosition );
#endif`,
    )
    .replace(/geometryClearcoatNormal = clearcoatNormal;/, '')
}

export function farAir(chunk: string) {
  const { near, far, least, most } = farRange.layer
  const { low, high, base, top } = farRange.rise
  const stock = 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );'
  if (!chunk.includes(stock)) throw new Error('Far ground met unknown fog')
  return chunk.replaceAll('vFogDepth', 'vViewPosition.z').replace(
    stock,
    `float farLayer = mix(${sized(least)}, ${sized(most)}, ${ramp([near, far], 'fieldReach')}) * mix(1.0, mix(${sized(low)}, ${sized(high)}, ${ramp([base, top], 'fieldHeight')}), fieldThin);
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * ${peakFog.tint}, clamp( fogFactor * mix(1.0, farLayer, farVeiled) * ${peakFog.clear}, 0.0, 1.0 ) );`,
  )
}

function dressedSurface(traits: FarTraits) {
  const surface = farSurface(traits)
  if (traits.look === peakLooks.desert) return desertFar(surface)
  if (traits.look === peakLooks.fjord) return slopeFar(surface, 'fjord')
  if (traits.look === peakLooks.alpine) return slopeFar(surface, 'alpine')
  if (isMoor(traits)) return moorFar(farSurface({ ...traits, patched: false }))
  return surface
}

export function farFragment(source: string, traits: FarTraits) {
  const { sheer, snowy } = traits
  const { ShaderChunk: chunks } = THREE
  return `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
#define FAR_CLOUDED
#endif
#undef USE_SHADOWMAP
${source
  .replace(
    '#include <common>',
    `#include <common>
${farVaryings(traits)}uniform float lodFade;
uniform float farWhole;
uniform vec2 corridorSpan;
uniform sampler2D fieldNoiseMap;
uniform sampler2D fieldDetailMap;
uniform sampler2D fieldRockMap;
uniform sampler2D fieldRockColorMap;
${isMoor(traits) ? moorHead : ''}uniform vec3 fieldDryGrass;
uniform float fieldDryness;
uniform float fieldPatchwork;
uniform vec3 fieldMeadowShade;
uniform vec3 fieldRock;
uniform vec3 fieldSoil;
uniform vec3 fieldScrubTint;
uniform float fieldBreakup;
uniform float fieldSand;
uniform float fieldFrost;
uniform float fieldVeil;
uniform float fieldThin;
uniform float fieldMurk;
uniform float fieldNight;
uniform float fieldSnowLine;
uniform float fieldFarBump;
uniform vec3 fieldThaw;
uniform float fieldFoam;
${fieldNoiseShader}${fieldPartsShader}${fieldKeptShader}${isSheer(traits) ? sheerRead + sheerSides : ''}${traits.mountains ? peakHead : ''}${traits.mountains && traits.look.broken > 0 ? peakFacets : ''}`,
  )
  .replace('#include <clipping_planes_fragment>', ditherShader.test)
  .replace('#include <normal_pars_fragment>', '')
  .replace('#include <shadowmap_pars_fragment>', '')
  .replace(
    '#include <fog_pars_fragment>',
    chunks.fog_pars_fragment.replace(/varying float vFogDepth;/, ''),
  )
  .replace('#include <color_fragment>', () => dressedSurface(traits))
  .replace(
    '#include <normal_fragment_begin>',
    `vec3 normal = normalize((viewMatrix * vec4(fieldNormal, 0.0)).xyz);
vec3 nonPerturbedNormal = normal;`,
  )
  .replace(
    '#include <normal_fragment_maps>',
    `if (rockBlend > 0.0 && dot(farTurn, farTurn) > 0.0) normal = normalize(mix(normal, normalize((viewMatrix * vec4(farTurn, 0.0)).xyz), rockBlend));\n${traits.mountains ? peakTurn : ''}${traits.look === peakLooks.desert ? duneTurn : ''}`,
  )
  .replace('#include <lights_fragment_begin>', farLights(chunks.lights_fragment_begin))
  .replace(
    '#include <lights_fragment_end>',
    `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
reflectedLight.directDiffuse *= 1.0 + pow(max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0), 5.0) * ${sized(meadowSward.sheen)} * fieldSwardFar;
#endif
${
  sheer < 1 || snowy
    ? `#if NUM_HEMI_LIGHTS > 0
${sheer < 1 ? `reflectedLight.indirectDiffuse += sheerFace * ${sized(sheerLook.fill)} * BRDF_Lambert(diffuseColor.rgb) * hemisphereLights[0].skyColor * terrainLit.x;\n` : ''}${snowy ? 'reflectedLight.indirectDiffuse += rockBlend * fieldFrost * BRDF_Lambert(max(diffuseColor.rgb, fieldRock * 0.48)) * hemisphereLights[0].skyColor * 0.62 * terrainLit.x;\n' : ''}#endif`
    : ''
}`,
  )
  .replace(
    '#include <aomap_fragment>',
    `#if NUM_DIR_LIGHTS > 0
farSky *= mix(1.0, mix(${sized(farRange.lean[0])}, ${sized(farRange.lean[1])}, dot(normal, directionalLights[0].direction) * 0.5 + 0.5), farUnshaded);
#endif
reflectedLight.indirectDiffuse *= farSky;`,
  )
  .replace('#include <fog_fragment>', farAir(chunks.fog_fragment))}`
}
