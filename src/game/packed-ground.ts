export const packedLook = {
  mean: [0.45, 0.6129, 0.5],
  wide: { scale: 0.055, bend: 0.4, from: [24, 70] },
} as const

export const faced =
  'smoothstep(0.13, 0.4, abs(dot(normalize(vNormal), vViewPosition)) / fieldReach)'

const { mean, wide } = packedLook
const number = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value))

export const packedWide = `fieldPosition * ${number(wide.scale)} + (vec2(fieldWideBroad.x, fieldWideBroad.y) - 0.5) * ${number(wide.bend)} + vec2(0.13, 0.71) + originCarry(vec2(0.0, ${number(wide.scale)}))`

function between(text: string, from: string, until: string, to: string) {
  const start = text.indexOf(from)
  const end = text.indexOf(until, start)
  if (start < 0 || end < 0)
    throw new Error(`The packed ground has no part from ${from} to ${until}`)
  return text.slice(0, start) + to + text.slice(end)
}

export function smooth(text: string) {
  return text.replace(
    /fieldGrainKept\((?=fieldPosition \* 0\.23|fieldPosition ?\* ?0\.47)/g,
    'fieldGrainSmooth(',
  )
}

export function packedRead(text: string) {
  const read = between(
    text,
    'if (fieldClose > 0.0 && !fieldCovered) {',
    '  diffuseColor.rgb *= mix(1.0, 0.45 + fieldGrain',
    `vec3 packedGrain = vec3(${mean.map(number).join(', ')});
if (fieldClose > 0.0 && !fieldCovered) {
  vec3 packedBroad = texture2D(fieldDetailMap, fieldPosition * 0.11 + vec2(0.37, 0.61) + originCarry(vec2(0.0, 0.11))).rgb;
  packedGrain = texture2D(fieldDetailMap, fieldPosition * 0.42 + originCarry(vec2(0.0, 0.42))).rgb;
  packedGrain = vec3(mix(packedBroad.rg, packedGrain.rg, 0.6), packedGrain.b * 0.8 + packedBroad.b - 0.4);
  fieldGrain = packedGrain.g;
`,
  )
  return between(
    read,
    'if (fieldFar > 0.0 && !fieldCovered) {',
    '#endif',
    `if (fieldReach > ${number(wide.from[0])} && !fieldCovered) packedGrain = mix(packedGrain, texture2D(fieldDetailMap, ${packedWide}).rgb, smoothstep(${wide.from.map(number).join(', ')}, fieldReach));
`,
  )
}
