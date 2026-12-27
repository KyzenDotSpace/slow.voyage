import type * as THREE from 'three'
import type { Landscape } from './landscapes'

type Text = Pick<THREE.WebGLProgramParametersWithUniforms, 'fragmentShader'>
type Tone = readonly [number, number, number]

export const canyonWall = {
  course: 8,
  sway: { rise: 0.131, reach: 0.34 },
  warp: { along: 0.021, lift: 1.4 },
  bed: 0.85,
  joint: 0.19,
  steep: [0.24, 0.46],
  lost: [0.32, 1.1],
  ledge: [0.24, 0.31],
  shade: 0.62,
  crack: 0.5,
  streak: 0.5,
  lean: 0.8,
  rise: [0.55, -0.3],
  rust: [0.8, 0.66, 0.6],
  buff: [1.5, 1.6, 1.62],
  cream: [2.1, 2.55, 2.85],
} as const satisfies Record<string, number | readonly number[] | Readonly<Record<string, number>>>

export const canyonFoot = {
  gate: 0.05,
  firm: 0.34,
  loose: 0.05,
  dark: 0.3,
  stone: 0.9,
} as const

export const canyonFar = {
  dark: [0.5, 0.43, 0.4],
  pale: [1.42, 1.55, 1.6],
} as const satisfies Record<string, Tone>

const sized = (value: number) => {
  const short = String(Number(value.toFixed(3)))
  return short.includes('.') ? short : `${short}.0`
}
const list = (values: readonly number[]) => `vec3(${values.map(sized).join(', ')})`
const ramp = ([from = 0, to = 1]: readonly number[], value: string) =>
  `smoothstep(${sized(from)}, ${sized(to)}, ${value})`

function swapped(text: string, from: string, to: string, put: string) {
  const start = text.indexOf(from)
  const end = text.indexOf(to, start)
  if (start < 0 || end < 0) throw new Error(`Canyon rock found no ${from}`)
  return text.slice(0, start) + put + text.slice(end)
}

function tight(text: string) {
  return text
    .replace(/ ([-+*/=<>?:]|\*=|\+=) /g, '$1')
    .replace(/, /g, ',')
    .replace(/\b0\.(?=\d)/g, '.')
    .replace(/^ +/gm, '')
    .replace(/;\n/g, ';')
    .replace(/\bwall(?=[A-Z])/g, 'w')
}

function wall(open = '') {
  const { course, sway, warp, bed, joint, steep, lost, ledge, shade, crack, streak } = canyonWall
  const { rust, buff, cream, rise, lean } = canyonWall
  return tight(`float wallY = fieldHeight + sin(fieldPosition.x * ${sized(warp.along)}) * ${sized(warp.lift)};
  float wallRow = wallY * ${sized(1 / course)} + sin(wallY * ${sized(sway.rise)}) * ${sized(sway.reach)};
  float wallUp = fract(wallRow);
  float wallDie = fract(sin(floor(wallRow) * 12.9898 + 4.1) * 43758.5);
  float wallEdge = fwidth(wallRow) * 2.0 + 0.001;
  float wallSeam = step(0.001, fwidth(wallDie));
  bool wallBy = abs(fieldNormal.x) > abs(fieldNormal.z);
  float wallWay = wallBy ? fieldPosition.y : fieldPosition.x;
  float wallBed = fieldGrainAt(vec2(wallY * ${sized(bed)}, wallDie * 90.0 + wallWay * 0.02), vec2(0.0, wallBy ? 0.02 : 0.0));
  float wallGap = fieldGrainAt(vec2(wallWay * ${sized(joint)}, wallDie * 70.0 + wallUp * 1.2), vec2(wallBy ? ${sized(joint)} : 0.0, 0.0));
  float wallHard = ${ramp(ledge, 'wallUp + (wallBed - 0.5) * 0.3')} * min((1.0 - wallUp) / wallEdge, 1.0) * (1.0 - wallSeam);
  float wallOn = ${ramp(steep, 'fieldSlope')} * (1.0 - ${ramp(lost, 'wallEdge')})${open};
  float wallCut = smoothstep(0.45, 0.55, wallGap);
  vec3 wallTone = mix(mix(${list(rust)}, ${list(buff)}, smoothstep(0.4, 0.56, wallBed)), ${list(cream)}, smoothstep(0.62, 0.74, wallDie * 0.55 + wallBed * 0.5));
  wallTone *= (1.0 - ${sized(shade)} * max(smoothstep(0.02, 0.26, wallUp), wallSeam * 0.6) * (1.0 - wallHard)) * (1.0 - wallHard * max(wallCut * (1.0 - wallCut) * ${sized(crack * 4)}, ${sized(streak)} * smoothstep(0.6, 0.76, wallGap + wallUp * 0.16)));
  rockColor *= mix(vec3(0.72, 0.77, 0.81), vec3(1.14, 1.07, 0.97), fieldDrift) * mix(vec3(1.0), wallTone, wallOn);
  wallTurn = (vec3(fieldNormal.z, 0.0, -fieldNormal.x) * (wallCut - 0.5) * wallHard * ${sized(lean)} + vec3(0.0, mix(${sized(rise[0])}, ${sized(rise[1])}, wallHard), 0.0)) * wallOn;
`)
}

const wallNormal = tight(`if (rockBlend > 0.0) {
  vec3 wallEye = vViewPosition / fieldReach;
  normal += (viewMatrix * vec4(wallTurn, 0.0)).xyz * rockBlend;
  normal = normalize(normal + wallEye * (max(0.2 - dot(normal, wallEye), 0.0) * rockBlend));
}`)
const still = `${tight('vec3 wallTurn = vec3(0.0);')}\n`
const tail = '    diffuseColor.rgb = mix(diffuseColor.rgb, rockColor'

function after(text: string, line: string, put: string) {
  const at = text.indexOf('\n', text.indexOf(line))
  if (at < 1 || !text.includes(line)) throw new Error(`Canyon rock found no ${line}`)
  return `${text.slice(0, at)}\n${put}${text.slice(at)}`
}

function rubble(source: string) {
  const { gate, firm, loose, dark, stone } = canyonFoot
  const [from, to] = ['mix(0.56, 0.2, ', `mix(${sized(firm)}, ${sized(loose)}, `]
  if (!source.includes(from)) throw new Error(`Canyon rock found no ${from}`)
  return source
    .replace(from, to)
    .replace('if (fieldSlope > 0.2) {', `if (fieldSlope > ${sized(gate)}) {`)
    .replace(
      '(0.5 + screeGrain * 0.45 + screeRubble * 0.5)',
      `(${sized(dark)} + screeGrain * 0.45 + screeRubble * ${sized(stone)})`,
    )
}

export function canyonGround(source: string) {
  const veins = source.indexOf('float fissure=')
  const last = source.slice(source.indexOf('#endif', veins))
  let text = swapped(source, 'float fault=', last, wall(' * (1.0 - cutFace)')).replace(
    last,
    last.slice(7),
  )
  text = swapped(text, 'float rockGrain = ', 'float rockWarp = ', '')
  text = swapped(text, '(0.8 + rockGrain * 0.2)', ';', '0.9')
  text = swapped(text, 'vec3 sheerGround = ', 'vec3 sheerGround = ', still)
  text = after(text, 'normal = normalize(mix(normal, rockNormal, rockBlend', wallNormal)
  return rubble(text)
}

export function dressCanyon(landscape: Landscape, shader: Text) {
  if (landscape === 'canyon') shader.fragmentShader = canyonGround(shader.fragmentShader)
}

export function canyonDistance(source: string) {
  let text = swapped(
    source,
    'float fault = ',
    tail,
    `vec3 rockColor = fieldRock * rockAlbedo * 0.9;\n${wall()}`,
  )
  text = swapped(text, 'vec3 farTurn = ', 'vec3 farTurn = ', still)
  text = after(
    text,
    'normal = normalize(mix(normal, normalize((viewMatrix * vec4(farTurn',
    wallNormal,
  )
  return rubble(text).replace(
    /mix\(vec3\([\d., ]+\), vec3\([\d., ]+\), peakLayer\)/,
    `mix(${list(canyonFar.dark)}, ${list(canyonFar.pale)}, peakLayer)`,
  )
}
