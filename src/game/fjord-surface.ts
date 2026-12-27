import type { Landscape } from './landscapes'

export const slopeCover = {
  tuft: { gain: 2.4, mean: 0.6129 },
  grass: [0.98, 0.92, 0.72],
  heath: { edge: [0.52, 0.6], lean: 0.03, tone: [1.34, 1.2, 0.68], share: 0.78 },
  fern: { edge: [0.53, 0.59], tone: [0.52, 0.7, 0.5] },
  slab: {
    edge: [0.64, 0.665],
    foot: 0.035,
    lean: [0.06, 0.4],
    shade: 0.4,
    tone: [1.3, 1.27, 1.18],
  },
  straw: 0.6,
  relief: 40,
  reach: [22, 40, 260, 420],
} as const

const number = (value: number) =>
  Number.isInteger(value) ? value.toFixed(1) : String(+value.toFixed(4))
const vector = (values: readonly number[]) =>
  `vec${values.length}(${values.map(number).join(', ')})`
const ramp = ([from, to]: readonly [number, number], value: string) =>
  `smoothstep(${number(from)}, ${number(to)}, ${value})`

function swapped(text: string, from: string, to: string) {
  if (text.split(from).length !== 2) throw new Error(`The fjord has no single place for: ${from}`)
  return text.replace(from, () => to)
}

function between(text: string, from: string, until: string, to: string) {
  const start = text.indexOf(from)
  const end = text.indexOf(until, start)
  if (start < 0 || end < 0) throw new Error(`The fjord has no part from ${from} to ${until}`)
  return text.slice(0, start) + to + text.slice(end)
}

function cover(grain: string, tuft: string) {
  const { heath, fern, slab, straw, grass } = slopeCover
  return `float coverTuft = clamp(0.5 + (${tuft} - ${number(slopeCover.tuft.mean)}) * ${number(slopeCover.tuft.gain)}, 0.0, 1.0);
float coverFine = coverTuft * 0.5 + fieldFold * 0.3 + fieldVariationFine * 1.6667;
float coverLean = ${ramp(slab.lean, 'fieldSlope')};
float coverSlabs = fieldClump * 0.5 + fieldHearth * 0.22 + fieldFold * 0.2 + coverTuft * 0.08 + coverLean * 0.03;
float coverSlab = ${ramp(slab.edge, 'coverSlabs')} * coverLean;
float coverFoot = ${ramp([slab.edge[0] - slab.foot, slab.edge[0]], 'coverSlabs')} * coverLean;
float coverHeath = ${ramp(heath.edge, `fieldClump * 0.4 + (1.0 - fieldHearth) * 0.25 + coverFine * 0.35 + coverLean * ${number(heath.lean)}`)};
float coverFern = ${ramp(fern.edge, 'fieldHearth * 0.4 + fieldDrift * 0.35 + coverFine * 0.25')} * (1.0 - coverHeath);
diffuseColor.rgb = mix(diffuseColor.rgb * ${vector(grass)}, fieldDryGrass * ${grain}, smoothstep(0.5, 0.8, coverFine) * ${number(straw)} * fieldDryness);
diffuseColor.rgb *= mix(vec3(1.0), ${vector(fern.tone)}, coverFern);
diffuseColor.rgb = mix(diffuseColor.rgb, fieldSoil * ${vector(heath.tone)} * ${grain}, coverHeath * ${number(heath.share)}) * (0.5 + coverFine);
diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - coverFoot * ${number(slab.shade)}), fieldRock * ${vector(slab.tone)} * ${grain} * (0.5 + coverFine), coverSlab);
`
}

export function fjordGround(text: string) {
  const { reach, relief } = slopeCover
  const read = swapped(
    text,
    'if (fieldFar > 0.0 && !fieldCovered) {\n  diffuseColor.rgb *= mix(1.0, 0.62 + ',
    'float coverRead = fieldGrain;\nif (fieldFar > 0.0 && !fieldCovered) {\n  coverRead = mix(fieldGrain, ',
  )
  const held = swapped(read, ' * 0.76, fieldFar * 0.6);', ', smoothstep(30.0, 90.0, fieldReach));')
  const covered = between(
    held,
    'float fieldTuft = fieldVariation;',
    'if (fieldSlope > 0.2) {',
    `${cover('sampledDiffuseColor.rgb', 'coverRead')}float coverNear = ${ramp([reach[0], reach[1]], 'fieldReach')} * (1.0 - ${ramp([reach[2], reach[3]], 'fieldReach')});
if (coverNear > 0.0) sandRelief += (coverFine * (0.4 + coverHeath + coverFern) + coverSlab * 0.8) * coverNear * ${number(relief)};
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

export function fjordFar(text: string) {
  const read = swapped(
    text,
    'if (fieldFar > 0.0) diffuseColor.rgb *= mix(1.0, 0.62 + 0.76 * ',
    `float coverRead = ${number(slopeCover.tuft.mean)};
  if (fieldFar > 0.0) coverRead = mix(coverRead, `,
  )
  const covered = between(
    read,
    'float fieldScrub =',
    '  float fieldLoose =',
    cover('0.8341', 'coverRead'),
  )
  const worn = '  fieldSward *= 1.0 - coverSlab;\n'
  return covered.includes('  float patchFine =')
    ? between(covered, '  float patchFine =', '  if (fieldScree > 0.0', worn)
    : swapped(covered, '  if (fieldScree > 0.0', `${worn}  if (fieldScree > 0.0`)
}

export function dressFjord(
  landscape: Landscape,
  shader: { fragmentShader: string },
  software = false,
) {
  if (landscape === 'fjord' && !software) shader.fragmentShader = fjordGround(shader.fragmentShader)
}
