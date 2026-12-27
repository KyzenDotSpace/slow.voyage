type Tint = readonly [number, number, number]

const dryTints: readonly (readonly [Tint, Tint])[] = [
  [
    [0.84, 0.9, 0.8],
    [0.89, 0.86, 0.83],
  ],
  [
    [1.12, 1.07, 0.94],
    [1.11, 1.06, 0.98],
  ],
  [
    [1.08, 0.98, 0.8],
    [1.06, 0.97, 0.86],
  ],
  [
    [0.9, 1.0, 0.93],
    [0.98, 0.96, 0.94],
  ],
  [
    [0.87, 0.93, 0.9],
    [0.93, 0.9, 0.87],
  ],
  [
    [1.1, 1.05, 0.88],
    [1.08, 1.04, 0.95],
  ],
  [
    [0.74, 0.8, 0.76],
    [0.85, 0.82, 0.78],
  ],
  [
    [0.64, 0.67, 0.61],
    [0.7, 0.67, 0.64],
  ],
]

export const duneLook = {
  wind: [0.8, 0.6],
  band: 0.42,
  bend: 5,
  bandTone: 0.12,
  bandTilt: 0.2,
  tilted: [50, 120],
  streak: 0.45,
  fall: 0.05,
  streakTone: 0.5,
  slip: [1.09, 1.03, 0.95],
  scoured: [0.9, 0.88, 0.87],
  ripple: 52,
} as const

export const plainLook = {
  stony: [0.49, 0.56],
  sand: 0.4,
  gravel: 0.8,
  varnish: [1.12, 0.99, 0.86],
  crust: [0.48, 0.53],
  flat: [0.001, 0.005],
  near: [140, 240],
  tongue: [0.42, 0.54],
} as const

const number = (value: number) =>
  Number.isInteger(value) ? value.toFixed(1) : String(+value.toFixed(4))
const vector = (values: readonly number[]) =>
  `vec${values.length}(${values.map(number).join(', ')})`
const ramp = ([from, to]: readonly [number, number], value: string) =>
  `smoothstep(${number(from)}, ${number(to)}, ${value})`

function swapped(text: string, from: string, to: string) {
  if (text.split(from).length !== 2) throw new Error(`The desert has no single place for: ${from}`)
  return text.replace(from, () => to)
}

function between(text: string, from: string, until: string, to: string) {
  const start = text.indexOf(from)
  const end = text.indexOf(until, start)
  if (start < 0 || end < 0) throw new Error(`The desert has no part from ${from} to ${until}`)
  return text.slice(0, start) + to + text.slice(end)
}

export function dryTinted(text: string) {
  return text.replace(/vec3\((\d+\.\d+), ?(\d+\.\d+), ?(\d+\.\d+)\)/g, (whole, ...parts) => {
    const own = parts.slice(0, 3).map(Number)
    const dry = dryTints.find(([green]) => green.every((value, at) => value === own[at]))
    return dry ? vector(dry[1]) : whole
  })
}

const [windX, windZ] = duneLook.wind

const dunes = `float duneFacing = dot(fieldNormal.xz, ${vector(duneLook.wind)});
  float duneSlip = smoothstep(0.09, 0.2, -duneFacing);
  float duneBare = smoothstep(0.008, 0.07, fieldSlope) * (1.0 - duneSlip);
  float dunePhase = dot(fieldPosition, ${vector(duneLook.wind)}) * ${number(duneLook.band)} + originPhase(${number(windZ * duneLook.band)}) + fieldHearth * ${number(duneLook.bend)};
  if (duneBare > 0.0) {
    float duneWidth = fwidth(dunePhase);
    duneBand = (sin(dunePhase) * 0.6 * (1.0 - smoothstep(0.5, 1.8, duneWidth)) + sin(dunePhase * 0.27 + fieldClump * 4.0) * (1.0 - smoothstep(1.8, 6.0, duneWidth))) * duneBare;
  }
  diffuseColor.rgb *= mix(vec3(1.0 + duneBand * ${number(duneLook.bandTone)}), ${vector(duneLook.slip)}, duneSlip) * mix(vec3(1.0), ${vector(duneLook.scoured)}, duneBare);
`

export const duneTurn = `if (duneBand != 0.0 && fieldReach > ${number(duneLook.tilted[0])}) normal = normalize(normal + (viewMatrix * vec4(${number(windX)}, 0.0, ${number(windZ)}, 0.0)).xyz * duneBand * (1.0 - rockBlend) * ${ramp(duneLook.tilted, 'fieldReach')} * ${number(duneLook.bandTilt)});
`

const plains = `if (fieldSand > 0.0) {
  ${dunes}  float desertNear = 1.0 - ${ramp(plainLook.near, 'fieldReach')};
  if (desertNear > 0.0) {
    if (duneSlip > 0.0 && rockBlend < 1.0 && fieldReach > 20.0) diffuseColor.rgb *= 1.0 + (fieldGrainKept(vec2(dot(fieldPosition, ${vector([-windZ, windX])}) * ${number(duneLook.streak)}, fieldHeight * ${number(duneLook.fall)}), vec2(${number(windX * duneLook.streak)}, 0.0), 1.6) - 0.5) * ${number(duneLook.streakTone)} * duneSlip * desertNear;
    float desertStony = ${ramp(plainLook.stony, 'fieldHearth * 0.35 + fieldClump * 0.65 + fieldVariationFine * 1.8 + fieldGrain * 0.45 - 0.384')} * (1.0 - smoothstep(0.03, 0.14, fieldSlope)) * desertNear;
    float desertCrust = ${ramp(plainLook.crust, 'fieldWorn')} * (1.0 - ${ramp(plainLook.flat, 'fieldSlope')}) * (1.0 - desertStony) * desertNear;
    diffuseColor.rgb = mix(diffuseColor.rgb, fieldDryGrass * sampledDiffuseColor.rgb, ${number(plainLook.sand)} * desertNear);
    if (desertStony > 0.0) {
      float desertGrit = 1.0 - smoothstep(40.0, 62.0, fieldReach);
      float desertStone = desertGrit > 0.0 ? mix(0.5, stoneAt(fieldPosition * 0.13 + originCarry(vec2(0.0, 0.13))), desertGrit) : 0.5;
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(fieldRock, fieldGravel, desertStone * desertStone * 0.9 + fieldGrain * 0.35) * ${vector(plainLook.varnish)} * sampledDiffuseColor.rgb, desertStony * ${number(plainLook.gravel)});
    }
    if (desertCrust > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, fieldGravel * sampledDiffuseColor.rgb * (0.85 + fieldGrain * 0.25), desertCrust * 0.75);
    float sandOpen = fieldReach < 48.0 ? (1.0 - smoothstep(14.0, 48.0, fieldReach)) * (1.0 - desertStony - desertCrust) * (1.0 - duneSlip) * (1.0 - rockBlend) : 0.0;
    if (sandOpen > 0.0) {
      float sandPhase = dot(fieldPosition, ${vector(duneLook.wind)}) * ${number(duneLook.ripple)} + originPhase(${number(windZ * duneLook.ripple)})
        + fieldVariationAt(fieldPosition * 9.0 + vec2(3.0, 77.0), vec2(0.0, 9.0)) * 6.0 + fieldClump * 9.0;
      sandOpen *= 1.0 - smoothstep(0.35, 1.1, fwidth(sandPhase));
      float sandCrest = sin(sandPhase) * 0.5 + 0.5;
      sandRelief = sandRelief * 0.3 + sandCrest * sandCrest * sandOpen;
      diffuseColor.rgb *= 1.0 - (1.0 - sandCrest) * sandOpen * 0.12;
    }
  }
}
`

export function desertGround(shader: { fragmentShader: string }) {
  let dry = dryTinted(shader.fragmentShader)
  dry = between(dry, 'float fieldTuft = fieldVariation;', 'if (fieldSlope > 0.2) {', '')
  dry = between(dry, 'if (fieldSand > 0.0) {\n  float sandNear', 'if (fieldScree > 0.0', plains)
  dry = swapped(
    dry,
    '0.45 + fieldGrain * 1.1, fieldClose * 0.75',
    '0.45 + fieldGrain * 1.1, fieldClose * 0.45',
  )
  dry = swapped(
    dry,
    'if (gravelBlend < 1.0) {\n      float apronNoise',
    'if (gravelEdge > -0.07 && gravelBlend < 1.0) {\n      float apronNoise',
  )
  dry = swapped(
    dry,
    'fieldFineKept(fieldPosition * 11.0000 + vec2(3.1, 8.7), vec2(0.0, 11.0000), 0.250)',
    '0.06',
  )
  dry = between(dry, 'float fieldHeightWidth =', 'float fieldSwardFar = 0.0;', '')
  dry = swapped(dry, 'float sandRelief = 0.0;', 'float sandRelief = 0.0;\nfloat duneBand = 0.0;')
  dry = swapped(
    dry,
    'if (sandRelief > 0.0) {\n  float sandHeight',
    `${duneTurn}if (sandRelief > 0.0) {\n  float sandHeight`,
  )
  shader.fragmentShader = swapped(
    dry,
    'float gravelBlend = 1.0 - smoothstep(-0.07, 0.09, gravelEdge);',
    `float gravelBlend = (1.0 - smoothstep(-0.07, 0.09, gravelEdge)) * (1.0 - ${ramp(plainLook.tongue, 'fieldHearth * 0.5 + gravelRag * 0.4 + fieldVariation * 0.4')} * 0.9);`,
  )
}

export function desertFar(text: string) {
  const dressed = between(
    between(dryTinted(text), 'float fieldScrub =', '  float fieldLoose =', ''),
    'float sandLee =',
    '  if (fieldScree > 0.0',
    dunes,
  )
  return `float duneBand = 0.0;\n${dressed}${text.includes('float peakShare') ? '\nduneBand *= 1.0 - peakShare;' : ''}`
}
