import type { Landscape } from './landscapes'
import { faced, packedLook, packedRead, packedWide, smooth } from './packed-ground'

interface SlopeCover {
  grass: readonly [number, number, number]
  heath: { tone: readonly [number, number, number]; share: number; edge: readonly [number, number] }
  fern: { tone: readonly [number, number, number]; edge: readonly [number, number] }
  slab: {
    tone: readonly [number, number, number]
    edge: readonly [number, number]
    lean: readonly [number, number]
  }
  straw: number
  turf: { edge: readonly [number, number]; steep: readonly [number, number] }
}

export const slopeLook = {
  tuft: { gain: 2.4, mean: 0.6129 },
  foot: 0.035,
  shade: 0.4,
  tear: { heath: 0.42, slab: 0.4 },
  relief: {
    swell: 0.9,
    fold: 0.34,
    heath: 0.4,
    stone: 0.3,
    tuft: 0.22,
    settle: [0.11, 0.35],
    near: [10, 26],
    far: [150, 260],
  },
  torn: { edge: [0.3, 0.7], tear: 0.9 },
  tread: { rise: 1.15, bend: 3.2, steep: [0.1, 0.22, 0.5, 0.64], dark: 0.3, step: 0.12 },
  shore: { weed: [0.35, 0.65], stone: [0.7, 1.1], tone: [0.03, 0.029, 0.011] },
} as const

export const slopeCovers = {
  fjord: {
    grass: [0.87, 0.8, 0.66],
    heath: { edge: [0.52, 0.6], tone: [1.34, 1.2, 0.68], share: 0.78 },
    fern: { edge: [0.53, 0.59], tone: [0.52, 0.7, 0.5] },
    slab: { edge: [0.64, 0.665], lean: [0.06, 0.4], tone: [1.3, 1.27, 1.18] },
    straw: 0.6,
    turf: { edge: [0.41, 0.54], steep: [0.52, 0.67] },
  },
  alpine: {
    grass: [1.21, 0.955, 0.72],
    heath: { edge: [0.55, 0.62], tone: [0.4, 0.5, 0.26], share: 0.85 },
    fern: { edge: [0.53, 0.59], tone: [0.68, 0.84, 0.55] },
    slab: { edge: [0.59, 0.64], lean: [0.12, 0.42], tone: [1.4, 1.36, 1.24] },
    straw: 0.4,
    turf: { edge: [0.4, 0.52], steep: [0.46, 0.62] },
  },
} satisfies Partial<Record<Landscape, SlopeCover>>

export type Sloped = keyof typeof slopeCovers

const isSloped = (landscape: Landscape): landscape is Sloped => landscape in slopeCovers

export const fjordWall = {
  rock: [0.86, 0.8, 0.68],
  green: {
    height: [110, 420],
    drift: [170, 110],
    steep: [2.4, 4.6],
    ledge: 3,
    share: 0.92,
    grass: [0.062, 0.078, 0.024],
  },
  wood: { height: [90, 300], drift: 160, edge: [0.47, 0.56], tone: [0.017, 0.029, 0.011] },
} as const

const number = (value: number) =>
  Number.isInteger(value) ? value.toFixed(1) : String(+value.toFixed(4))
const vector = (values: readonly number[]) =>
  `vec${values.length}(${values.map(number).join(', ')})`
const ramp = ([from, to]: readonly [number, number], value: string) =>
  `smoothstep(${number(from)}, ${number(to)}, ${value})`

function swapped(text: string, from: string, to: string) {
  if (text.split(from).length !== 2) throw new Error(`The slope has no single place for: ${from}`)
  return text.replace(from, () => to)
}

function between(text: string, from: string, until: string, to: string) {
  const start = text.indexOf(from)
  const end = text.indexOf(until, start)
  if (start < 0 || end < 0) throw new Error(`The slope has no part from ${from} to ${until}`)
  return text.slice(0, start) + to + text.slice(end)
}

function shore(text: string, until: string) {
  const { weed, stone, tone } = slopeLook.shore
  return between(
    text,
    'float shoreWet =',
    until,
    `float shoreLine = fieldHeight + (fieldVariation - 0.5) * 0.4 + (bankPebble - 0.5) * 0.2;
  diffuseColor.rgb = mix(diffuseColor.rgb, fieldRock * (0.6 + bankPebble * 0.9), 0.75 - 0.75 * ${ramp(stone, 'shoreLine')});
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vector(tone)} * (0.5 + bankPebble), 0.92 - 0.92 * ${ramp(weed, 'shoreLine')});
`,
  )
}

export function coloured(text: string) {
  return swapped(
    text,
    'diffuseColor.rgb, 0.87 - fieldHill * 0.',
    'diffuseColor.rgb, 0.98 - fieldHill * 0.3 * 0.',
  )
}

function turf(text: string, mixed: string) {
  return swapped(text, `${mixed}, rockBlend);`, `${mixed}, rockBlend * (1.0 - coverTurf));`)
}

function lifted([from, to]: readonly [number, number], by: number) {
  return [+(from + by).toFixed(4), +(to + by).toFixed(4)] as const
}

const { tread } = slopeLook
const treads = `float coverStep = fract(fieldHeight * ${number(tread.rise)} + fieldClump * ${number(tread.bend)});
float coverTread = smoothstep(0.0, 0.3, coverStep) * (1.0 - smoothstep(0.75, 1.0, coverStep));
float coverTrod = smoothstep(${number(tread.steep[0])}, ${number(tread.steep[1])}, fieldSlope) * (1.0 - smoothstep(${number(tread.steep[2])}, ${number(tread.steep[3])}, fieldSlope)) * smoothstep(0.35, 0.6, fieldHearth) * (1.0 - coverHeath - coverSlab) * (1.0 - smoothstep(0.25, 0.8, fwidth(fieldHeight) * ${number(tread.rise)}));
`

const farGrain = 0.8341

function cover(look: SlopeCover, close: boolean) {
  const grain = close ? 'sampledDiffuseColor.rgb' : number(farGrain)
  const { heath, fern, slab, straw, grass } = look
  const { foot, shade, tear, torn } = slopeLook
  const { mean } = packedLook
  const slabs = lifted(slab.edge, mean[2] * tear.slab - 0.055)
  const heaths = lifted(heath.edge, mean[0] * tear.heath - 0.08)
  return `if (rockBlend > 0.0 && rockBlend < 1.0) rockBlend = ${ramp(torn.edge, `rockBlend + (packedGrain.b - ${number(packedLook.mean[2])}) * ${number(torn.tear)}`)};
float coverTurf = ${ramp(look.turf.edge, 'fieldClump * 0.55 + fieldHearth * 0.2 + fieldFold * 0.25')} * (1.0 - ${ramp(look.turf.steep, 'fieldSlope')}) * (1.0 - fieldFrost);
float coverTuft = clamp(0.5 + (packedGrain.g - ${number(slopeLook.tuft.mean)}) * ${number(slopeLook.tuft.gain)}, 0.0, 1.0);
float coverFine = coverTuft * 0.5 + fieldFold * 0.3 + fieldVariationFine * 1.6667;
float coverLean = ${ramp(slab.lean, 'fieldSlope')};
float coverSlabs = fieldClump * 0.5 + fieldHearth * 0.22 + fieldFold * 0.2 + packedGrain.b * ${number(tear.slab)};
float coverSlab = ${ramp(slabs, 'coverSlabs')} * coverLean;
coverTurf *= 1.0 - coverSlab;
${close ? `float coverFoot = ${ramp([slabs[0] - foot, slabs[0]], 'coverSlabs')} * coverLean;\n` : ''}float coverHeath = max(fieldFrost, ${ramp(heaths, `fieldClump * 0.4 + (1.0 - fieldHearth) * 0.25 + fieldFold * 0.2 + packedGrain.r * ${number(tear.heath)}`)});
float coverFern = ${ramp(fern.edge, 'fieldHearth * 0.4 + fieldDrift * 0.35 + coverFine * 0.25')} * (1.0 - coverHeath);
${close ? treads : ''}diffuseColor.rgb = mix(diffuseColor.rgb * ${vector(grass)}, fieldDryGrass * ${grain}, smoothstep(0.5, 0.8, coverFine) * ${number(straw)} * fieldDryness);
diffuseColor.rgb *= mix(vec3(1.0), ${vector(fern.tone)}, coverFern)${close ? ` * (1.0 - coverTrod * (1.0 - coverTread) * ${number(tread.dark)})` : ''};
diffuseColor.rgb = mix(diffuseColor.rgb * (0.5 + coverFine), fieldSoil * ${vector(heath.tone)} * ${grain} * (0.3 + packedGrain.r * 1.55), coverHeath * (${number(heath.share)} + 0.15 * fieldFrost));
diffuseColor.rgb = mix(diffuseColor.rgb${close ? ` * (1.0 - coverFoot * ${number(shade)})` : ''}, fieldRock * ${vector(slab.tone)} * ${close ? `${grain} * (0.35 + packedGrain.b * 1.3)` : `(${number(0.35 * farGrain)} + packedGrain.b * ${number(1.3 * farGrain)})`}, coverSlab);
`
}

export function slopeGround(text: string, landscape: Sloped) {
  const { relief } = slopeLook
  const turfed = swapped(
    turf(coloured(smooth(text)), 'rockColor * sampledDiffuseColor.rgb'),
    'normal = normalize(mix(normal, rockNormal, rockBlend * ',
    'normal = normalize(mix(normal, rockNormal, rockBlend * (1.0 - coverTurf) * ',
  )
  const shored = landscape === 'fjord' ? shore(turfed, '  if (fieldHeight > -0.018') : turfed
  const read = packedRead(shored)
  const covered = between(
    read,
    'float fieldScrub =',
    'if (fieldSlope > 0.2) {',
    `${cover(slopeCovers[landscape], true)}float coverNear = ${ramp(relief.near, 'fieldReach')} * (1.0 - ${ramp(relief.far, 'fieldReach')}) * ${faced};
if (coverNear > 0.0) sandRelief += ((fieldClump * ${number(relief.swell)} + fieldFold * ${number(relief.fold)} * fieldKept(fieldFoot, ${number(relief.settle[1])})) * smoothstep(0.03, 0.15, fieldSlope) + (coverTuft * ${number(relief.tuft)} + coverHeath * (0.3 + packedGrain.r) * ${number(relief.heath)} + coverSlab * packedGrain.b * ${number(relief.stone)} + coverTrod * coverTread * ${number(tread.step)}) * fieldKept(fieldFoot, ${number(relief.settle[0])})) * coverNear * (1.0 - rockBlend) * ${number(1 / 0.006)};
`,
  )
  return between(
    covered,
    'if (fieldPatchwork > 0.0) {\n  float patchBroad',
    '  if (fieldClose * fieldPatchGrit > 0.0) {',
    `fieldSward *= 1.0 - coverSlab;
{
#ifndef FIELD_PLAIN
`,
  )
}

function wall(text: string) {
  const { rock, green, wood } = fjordWall
  return swapped(
    text,
    '  float peakOpen =',
    `  float wallGreen = (1.0 - ${ramp(green.height, `fieldHeight + (peakBroad - 0.5) * ${number(green.drift[0])} + (peakMiddle - 0.5) * ${number(green.drift[1])}`)}) * (1.0 - ${ramp(green.steep, `peakSteep + (peakFine - peakLedge * 0.5 - 0.25) * ${number(green.ledge)}`)}) * ${number(green.share)};
  float wallWood = ${ramp(wood.edge, 'peakMiddle * 0.6 + peakFine * 0.4')} * (1.0 - ${ramp(wood.height, `fieldHeight + (peakBroad - 0.5) * ${number(wood.drift)}`)});
  vec3 wallTone = mix(mix(${vector(green.grass)}, fieldDryGrass * 0.5, fieldDryness * 0.4), ${vector(wood.tone)}, wallWood) * (0.6 + peakFine * 0.8);
  peakRock = mix(peakRock * ${vector(rock)}, wallTone, wallGreen);
  peakRubble = mix(peakRubble, wallTone, wallGreen);
  float peakOpen =`,
  )
}

export function slopeFar(text: string, landscape: Sloped) {
  const fjord = landscape === 'fjord'
  const walled = fjord && text.includes('  float peakOpen =') ? wall(text) : text
  const turfed = turf(coloured(smooth(walled)), `rockColor * ${number(farGrain)}`)
  const read = between(
    fjord ? shore(turfed, '  float foamRise =') : turfed,
    'if (fieldFar > 0.0) diffuseColor.rgb *= mix(1.0, 0.62 + 0.76 * ',
    '  diffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.8)',
    `vec3 packedGrain = texture2D(fieldDetailMap, ${packedWide}).rgb;
`,
  )
  const covered = between(
    read,
    'float fieldScrub =',
    '  float fieldLoose =',
    cover(slopeCovers[landscape], false),
  )
  const worn = '  fieldSward *= 1.0 - coverSlab;\n'
  return covered.includes('  float patchFine =')
    ? between(covered, '  float patchFine =', '  if (fieldScree > 0.0', worn)
    : swapped(covered, '  if (fieldScree > 0.0', `${worn}  if (fieldScree > 0.0`)
}

export function dressSlope(
  landscape: Landscape,
  shader: { fragmentShader: string },
  software = false,
) {
  if (isSloped(landscape) && !software)
    shader.fragmentShader = slopeGround(shader.fragmentShader, landscape)
}
