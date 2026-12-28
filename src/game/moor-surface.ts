import { moorLook } from './moor'
import { coloured } from './slope-surface'

const number = (value: number) =>
  Number.isInteger(value) ? value.toFixed(1) : String(+value.toFixed(4))
const ramp = ([from, to]: readonly [number, number], value: string) =>
  `smoothstep(${number(from)}, ${number(to)}, ${value})`

function swapped(text: string, from: string, to: string) {
  if (text.split(from).length !== 2) throw new Error(`The moor has no single place for: ${from}`)
  return text.replace(from, () => to)
}

function between(text: string, from: string, until: string, to: string) {
  const start = text.indexOf(from)
  const end = text.indexOf(until, start)
  if (start < 0 || end < 0) throw new Error(`The moor has no part from ${from} to ${until}`)
  return text.slice(0, start) + to + text.slice(end)
}

export const moorHead = `uniform vec3 moorGrass;
uniform vec3 moorHeather;
uniform vec3 moorBloom;
uniform vec3 moorBracken;
uniform vec3 moorMoss;
uniform vec3 moorPeat;
uniform vec3 moorCrag;
uniform vec3 moorPath;
`

const closer = 'if (fieldClose > 0.0) moorRag = mix(moorRag, moorNear, fieldClose);\n'

const tussock = (read: string) =>
  `${number(moorLook.mean)} + (${read.replaceAll('0.031', String(moorLook.tussock.scale))} - ${number(moorLook.mean)}) * fieldFar * ${number(moorLook.tussock.gain)}`

const patches = `vec4 moorEdge = ${ramp(moorLook.edge, 'vec4(vColor.rgb, -vColor.b) + moorRag')};
vec3 moorTone = mix(moorGrass, mix(moorHeather, moorBloom, moorRag * ${number(moorLook.bloom)}), moorEdge.x * (1.0 - fieldVeil * ${number(moorLook.veiled)}));
moorTone = mix(moorTone, moorBracken, moorEdge.y);
moorTone = mix(moorTone, mix(moorMoss, moorPeat, ${ramp(moorLook.worn, 'fieldVariation + moorRag * 0.4')} * ${number(moorLook.peaty)}), moorEdge.z);
moorTone = mix(moorTone, moorPeat, (moorEdge.z - moorEdge.z * moorEdge.z) * ${number(moorLook.peat)});
diffuseColor.rgb *= mix(moorTone, moorCrag, moorEdge.w) * (${number(moorLook.clump[0])} + moorRag * ${number(moorLook.clump[1])});
`

const { path, stone } = moorLook

const torn = `if (rockBlend < 1.0) rockBlend *= ${ramp(stone.edge, `rockBlend + (moorRag - ${number(moorLook.mean)}) * ${number(stone.tear)}`)};
`

const paths = (base: string) => `if (fieldSlope > ${number(path.slope[0])}) {
  float fieldStep = fieldHeight * 5.5 + fieldClump * 7.0;
  float moorTrail = abs(fract(fieldStep * ${number(path.spacing)}) - 0.5);
  if (moorTrail < ${number(path.width)}) diffuseColor.rgb = mix(diffuseColor.rgb, moorPath * ${base}, smoothstep(${number(path.width)}, 0.0, moorTrail) * ${number(path.share)} * ${ramp(path.slope, 'fieldSlope')} * (1.0 - smoothstep(0.5, 1.6, fwidth(fieldStep))));
}
`

export function moorGround(shader: { fragmentShader: string }) {
  let text = swapped(
    shader.fragmentShader,
    'uniform vec3 fieldDryGrass;',
    `${moorHead}uniform vec3 fieldDryGrass;`,
  )
  text = between(
    text,
    'float dryBlend = ',
    'float fieldMeadowOut = ',
    'diffuseColor.rgb = sampledDiffuseColor.rgb;\n',
  )
  text = swapped(
    text,
    'float fieldClose = (1.0 - smoothstep(18.0, 80.0, fieldReach)) * fieldDetail;',
    `float moorRag = ${number(moorLook.mean)};
float moorNear = moorRag;
float fieldClose = (1.0 - smoothstep(18.0, 80.0, fieldReach)) * fieldDetail;`,
  )
  const near = /texture2D\(fieldDetailMap, fieldPosition \* 0\.11[^;]*?\.g(?= \* 0\.4;)/.exec(
    text,
  )?.[0]
  const far =
    /fieldDetailKept\(fieldDetailMap, fieldPosition \* 0\.031.*?, [\d.]+, [\d.]+\)(?= \* 0\.76)/.exec(
      text,
    )?.[0]
  if (!near || !far) throw new Error('The moor finds no grain to tear its edges with')
  text = swapped(
    text,
    '  fieldGrain = texture2D(',
    `  moorNear = ${near};\n  fieldGrain = texture2D(`,
  )
  text = swapped(text, `${near} * 0.4`, 'moorNear * 0.4')
  text = swapped(
    text,
    'if (fieldFar > 0.0 && !fieldCovered) {\n',
    `if (fieldFar > 0.0 && !fieldCovered) {\n  moorRag = ${tussock(far)};\n`,
  )
  text = swapped(text, `0.62 + ${far}`, '0.62 + moorRag')
  text = swapped(
    text,
    'diffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.8), vec3(1.12, 1.07, 0.94), fieldDrift);\n',
    `${closer}${patches}diffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.8), vec3(1.12, 1.07, 0.94), fieldDrift);\n`,
  )
  text = between(
    text,
    'float fieldScrub =',
    'if (fieldSlope > 0.2) {',
    torn + paths('sampledDiffuseColor.rgb'),
  )
  text = between(
    text,
    'if (fieldPatchwork > 0.0) {',
    '#ifndef FIELD_PLAIN\nif (fieldSand > 0.0) {',
    '',
  )
  text = swapped(
    text,
    ' / max(sampledDiffuseColor.rgb, vec3(0.05)), sheerGreen);',
    ` / max(sampledDiffuseColor.rgb, vec3(0.05)), sheerGreen * ${ramp(moorLook.ledge.face, 'sheerFace')} * ${ramp(moorLook.ledge.torn, 'moorRag * 0.8 + fieldVariation * 0.6')});`,
  )
  shader.fragmentShader = coloured(text)
}

export function moorFar(text: string) {
  const plain = `vec3(${number(moorLook.grain)})`
  const straw =
    'diffuseColor.rgb = mix(diffuseColor.rgb, fieldStrawTone, smoothstep(0.35, 0.7, fieldVariation) * fieldDryness);'
  let far = swapped(text, straw, `diffuseColor.rgb = ${plain};`)
  const read = /fieldDetailKept\(fieldDetailMap, .*?, [\d.]+, [\d.]+\)(?=, fieldFar\);)/.exec(
    far,
  )?.[0]
  if (!read) throw new Error('The moor finds no grain to tear its far edges with')
  far = swapped(
    far,
    '  if (fieldFar > 0.0) diffuseColor.rgb *= ',
    `  float moorRag = fieldFar > 0.0 ? ${tussock(read)} : ${number(moorLook.mean)};\n  if (fieldFar > 0.0) diffuseColor.rgb *= `,
  )
  far = swapped(far, `0.76 * ${read}`, '0.76 * moorRag')
  far = swapped(
    far,
    '  diffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.8), vec3(1.12, 1.07, 0.94), fieldDrift)',
    `${patches}  diffuseColor.rgb *= mix(vec3(0.84, 0.9, 0.8), vec3(1.12, 1.07, 0.94), fieldDrift)`,
  )
  return coloured(between(far, 'float fieldScrub = ', '  float fieldLoose = ', torn + paths(plain)))
}
