import type { Landscape } from './landscapes'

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
  lean: 0.03,
  foot: 0.035,
  shade: 0.4,
  relief: 40,
  reach: [22, 40, 50, 90],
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
    grass: [1.0, 0.95, 0.64],
    heath: { edge: [0.52, 0.66], tone: [0.32, 0.56, 0.27], share: 0.8 },
    fern: { edge: [0.53, 0.59], tone: [0.68, 0.84, 0.55] },
    slab: { edge: [0.56, 0.7], lean: [0.16, 0.5], tone: [1.5, 1.46, 1.34] },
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

function cover(look: SlopeCover, grain: string, tuft: string) {
  const { heath, fern, slab, straw, grass } = look
  const { lean, foot, shade } = slopeLook
  return `float coverTurf = ${ramp(look.turf.edge, 'fieldClump * 0.55 + fieldHearth * 0.2 + fieldFold * 0.25')} * (1.0 - ${ramp(look.turf.steep, 'fieldSlope')}) * (1.0 - fieldFrost);
float coverTuft = clamp(0.5 + (${tuft} - ${number(slopeLook.tuft.mean)}) * ${number(slopeLook.tuft.gain)}, 0.0, 1.0);
float coverFine = coverTuft * 0.5 + fieldFold * 0.3 + fieldVariationFine * 1.6667;
float coverLean = ${ramp(slab.lean, 'fieldSlope')};
float coverSlabs = fieldClump * 0.5 + fieldHearth * 0.22 + fieldFold * 0.2 + coverTuft * 0.08 + coverLean * 0.03;
float coverSlab = ${ramp(slab.edge, 'coverSlabs')} * coverLean;
coverTurf *= 1.0 - coverSlab;
float coverFoot = ${ramp([slab.edge[0] - foot, slab.edge[0]], 'coverSlabs')} * coverLean;
float coverHeath = max(fieldFrost, ${ramp(heath.edge, `fieldClump * 0.4 + (1.0 - fieldHearth) * 0.25 + coverFine * 0.35 + coverLean * ${number(lean)}`)});
float coverFern = ${ramp(fern.edge, 'fieldHearth * 0.4 + fieldDrift * 0.35 + coverFine * 0.25')} * (1.0 - coverHeath);
diffuseColor.rgb = mix(diffuseColor.rgb * ${vector(grass)}, fieldDryGrass * ${grain}, smoothstep(0.5, 0.8, coverFine) * ${number(straw)} * fieldDryness);
diffuseColor.rgb *= mix(vec3(1.0), ${vector(fern.tone)}, coverFern);
diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * ${vector(heath.tone)} * ${grain}, coverHeath * (${number(heath.share)} + 0.2 * fieldFrost)) * (0.5 + coverFine);
diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - coverFoot * ${number(shade)}), fieldRock * ${vector(slab.tone)} * ${grain} * (0.5 + coverFine), coverSlab);
`
}

export function slopeGround(text: string, landscape: Sloped) {
  const { reach, relief } = slopeLook
  const turfed = swapped(
    turf(coloured(text), 'rockColor * sampledDiffuseColor.rgb'),
    'normal = normalize(mix(normal, rockNormal, rockBlend * ',
    'normal = normalize(mix(normal, rockNormal, rockBlend * (1.0 - coverTurf) * ',
  )
  const read = swapped(
    landscape === 'fjord' ? shore(turfed, '  if (fieldHeight > -0.018') : turfed,
    'if (fieldFar > 0.0 && !fieldCovered) {\n  diffuseColor.rgb *= mix(1.0, 0.62 + ',
    'float coverRead = fieldGrain;\nif (fieldFar > 0.0 && !fieldCovered) {\n  coverRead = mix(fieldGrain, ',
  )
  const held = swapped(read, ' * 0.76, fieldFar * 0.6);', ', smoothstep(30.0, 90.0, fieldReach));')
  const covered = between(
    held,
    'float fieldScrub =',
    'if (fieldSlope > 0.2) {',
    `${cover(slopeCovers[landscape], 'sampledDiffuseColor.rgb', 'coverRead')}float coverNear = ${ramp([reach[0], reach[1]], 'fieldReach')} * (1.0 - ${ramp([reach[2], reach[3]], 'fieldReach')});
if (coverNear > 0.0) sandRelief += (coverFine * (0.4 + coverHeath + coverFern) + coverSlab * 0.8) * coverNear * (1.0 - rockBlend) * ${number(relief)};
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
  const turfed = turf(coloured(walled), `rockColor * ${number(0.8341)}`)
  const read = swapped(
    fjord ? shore(turfed, '  float foamRise =') : turfed,
    'if (fieldFar > 0.0) diffuseColor.rgb *= mix(1.0, 0.62 + 0.76 * ',
    `float coverRead = ${number(slopeLook.tuft.mean)};
  if (fieldFar > 0.0) coverRead = mix(coverRead, `,
  )
  const covered = between(
    read,
    'float fieldScrub =',
    '  float fieldLoose =',
    cover(slopeCovers[landscape], '0.8341', 'coverRead'),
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
