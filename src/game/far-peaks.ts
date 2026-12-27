import * as THREE from 'three'
import type { Landscape } from './landscapes'
import { originLayout } from './origin'

export interface PeakLook {
  relief: number
  beds: number
  scree: number
  forest: number
  broken: number
}

export const peakLooks: Partial<Record<Landscape, PeakLook>> = {
  alpine: { relief: 0.85, beds: 0.6, scree: 0.8, forest: 0.8, broken: 1 },
  fjord: { relief: 0.7, beds: 0.4, scree: 0.6, forest: 0.8, broken: 0.8 },
  highlands: { relief: 0.75, beds: 0.35, scree: 0.7, forest: 0.7, broken: 0.8 },
  canyon: { relief: 0.45, beds: 1, scree: 0.7, forest: 0, broken: 0 },
  desert: { relief: 0.8, beds: 0.85, scree: 0.6, forest: 0, broken: 0 },
}

export function peakSpanStep(landscape: Landscape, level: number, levels: number, step: number) {
  return peakLooks[landscape] && level === levels - 1 ? step / 2 : step
}

export const farPeaks = {
  from: 280,
  to: 640,
  gentle: [0.1, 0.4],
  terrace: { beds: 0.8, skirt: 30, apart: [0.2, 0.7] },
  shaded: {
    open: [0.48, 0.82],
    sun: [0, 0.35],
    least: 0.3,
    layer: [0.6, 1.4],
    desert: [0.2, 7],
    gully: [1.3, 0.5],
  },
  cells: [7, 17, 41],
  wraps: 512,
  jitter: 0.7,
  tilt: [0.62, 0.86, 0.65],
  faint: [0.12, 0.3],
  lean: [0.21, 0.15],
  drop: [0.45, 0.32],
  bend: { rise: [0.021, 0.052], along: [2, 3], across: [0.011, 0.017], reach: [17, 5] },
  shelf: { tall: 46, lip: 0.4, jog: 26, hold: [0.5, 1.5] },
  broken: {
    cliff: [0.84, 1.4],
    ragged: 5,
    snap: 0.2,
    jog: [64, 40, 22],
    warp: [22, 4],
    shove: [13, 4],
    lift: 6,
    hold: [0.35, 1.2],
    facet: [2.5, 2.2],
    edge: [0.3, 0.7],
    blocks: [
      { along: [71, 9], up: [-19, 47], blur: [0.05, 0.16] },
      { along: [197, -61], up: [43, 139], blur: [0.05, 0.25] },
    ],
    bent: 6,
    tilt: [1.4, 1.5],
    fall: 0.8,
    grain: [0.4, 0.6, 1.9],
    rough: [0.75, 1.6],
    crack: [0.3, 0.25],
    seam: 0.045,
    snow: [0.4, 0.25],
  },
  ledge: { along: [0.0137, 0.0176], up: 0.34, cut: 0.8, patch: [0.35, 0.6] },
  broad: 0.04,
  middle: 0.15,
  fine: 0.5,
  settle: 1.6,
  wall: 0.9,
  upright: 0.55,
  step: 1.5,
  crag: [0.95, 0.65],
  bed: 0.11,
  layer: [0.19, 0.047],
  banded: { dark: [0.4, 0.3, 0.3], pale: [1.75, 1.45, 1.2] },
  snow: {
    spread: [-5, 150],
    rag: 70,
    hold: 1.1,
    sheds: [0.42, 1.75, 2.1],
    tongue: 1.1,
    spell: { turn: [-0.4, 0.5], keep: [0.35, 1.05], cover: 0.65 },
    rib: 0.4,
    ledge: { gain: 8, over: 0.59, calm: 0.5 },
    bench: 0.5,
    grain: [0.4, 0.6],
    soft: [0.04, 0.22],
    blur: 0.13,
    dust: 0.3,
  },
  snowTone: [0.76, 0.81, 0.86],
  scree: { slope: [0.38, 0.6, 0.82, 1.1], tone: 1.3 },
  rock: { slope: [0.7, 1.2], sheer: 0.52, cool: [0.74, 0.83, 0.95], warm: [1.3, 1.1, 0.88] },
  sky: { shade: 0.4, open: 1.25, snow: [0.72, 1.12], toward: [-0.62, 0.66, 0.42] },
  canopy: [0.4, 0.5, 0.4],
  air: { base: 40, top: 420, thin: 0.6, tint: [0.86, 0.96, 1.08], from: 500, to: 2400 },
} as const

const decimal = (value: number) => value.toFixed(4)
const list = (values: readonly number[]) => values.map(decimal).join(', ')
const ramp = ([from = 0, to = 1]: readonly number[], value: string) =>
  `smoothstep(${decimal(from)}, ${decimal(to)}, ${value})`

const { broken } = farPeaks

export const peakFacets = `
float peakFacet(float fall, float chip, float planes) {
  float turned = fall * planes + chip;
  float plane = floor(turned);
  return (plane + smoothstep(${broken.edge.map((v) => v.toFixed(4)).join(', ')}, turned - plane) - chip) / planes;
}
vec3 peakBlock(vec2 place, vec2 rate, vec4 grid, vec2 blur) {
  mat2 turn = mat2(grid.xy, grid.zw);
  float pixel = fieldSharp * length(grid.xy) / ${originLayout.step.toFixed(1)};
  float shown = 1.0 - smoothstep(blur.x, blur.y, pixel);
  if (shown <= 0.0) return vec3(0.0);
  vec2 spot = turn * place / ${originLayout.step.toFixed(1)};
  vec2 carried = turn * rate * originSteps;
  float column = floor(spot.x);
  spot.y += peakHash(vec2(column - carried.x, 71.0)).x;
  vec2 cell = vec2(column, floor(spot.y));
  vec2 inside = spot - cell;
  vec2 rim = min(inside, 1.0 - inside);
  float edge = min(rim.x, rim.y);
  vec2 lean = peakHash(cell - carried) - 0.5;
  lean *= abs(lean.x + lean.y) * 1.6;
  return vec3(lean * smoothstep(0.0, pixel, edge), 1.0 - smoothstep(${broken.seam.toFixed(4)} * 0.4, ${broken.seam.toFixed(4)} + pixel, edge)) * vec3(1.0, 1.0, min(1.0, length(lean) * 2.5)) * shown;
}
`

export const peakHead = `
vec2 peakHash(vec2 cell) {
  vec2 held = cell - ${farPeaks.wraps.toFixed(1)} * floor(cell / ${farPeaks.wraps.toFixed(1)});
  vec3 mixed = fract(vec3(held.x, held.y, held.x) * vec3(0.1031, 0.1030, 0.0973));
  mixed += dot(mixed, vec3(mixed.y, mixed.z, mixed.x) + 33.33);
  return fract(vec2(mixed.x + mixed.y, mixed.x + mixed.z) * vec2(mixed.z, mixed.y));
}
vec2 peakWave(vec2 cell, vec2 inside, vec2 across) {
  vec2 pivot = inside - (peakHash(cell) - 0.5) * ${decimal(farPeaks.jitter)};
  float phase = dot(pivot, across) * 6.2831853;
  return vec2(cos(phase), sin(phase));
}
vec2 peakRibs(vec2 point, vec2 across, float cells) {
  vec2 place = point * cells / ${originLayout.step.toFixed(1)};
  vec2 cell = floor(place);
  vec2 inside = place - cell;
  cell.y -= originSteps * cells;
  vec2 share = inside * inside * inside * (inside * (inside * 6.0 - 15.0) + 10.0);
  vec2 near = mix(peakWave(cell, inside, across), peakWave(cell + vec2(1.0, 0.0), inside - vec2(1.0, 0.0), across), share.x);
  vec2 far = mix(peakWave(cell + vec2(0.0, 1.0), inside - vec2(0.0, 1.0), across), peakWave(cell + vec2(1.0, 1.0), inside - vec2(1.0, 1.0), across), share.x);
  vec2 wave = mix(near, far, share.y);
  float strength = length(wave);
  float turned = wave.x / max(strength, 0.0001);
  float kept = smoothstep(0.05, 0.45, strength);
  float hollow = sqrt(max(0.0, 0.5 - 0.5 * turned));
  float fall = sqrt(max(0.0, 0.5 + 0.5 * turned)) * clamp(wave.y * 8.0, -1.0, 1.0);
  return vec2(mix(0.5, hollow, kept), fall * kept);
}
float peakGrain(vec2 point, vec2 rate, float scale, vec2 offset) {
  vec2 spot = (fieldTurn * (point * scale + offset) + 0.5) / 128.0 + originCarry(fieldTurn * rate * scale / 128.0);
  return textureLod(fieldNoiseMap, spot, log2(max(1.0, fieldSharp * scale * 1.6))).r;
}
`

const [first, second, third] = farPeaks.cells
const [wide, medium, small] = farPeaks.tilt
const { snow, scree, rock, air, bend, shelf, ledge, shaded, banded } = farPeaks
const leaned = `fieldPosition + fieldHeight * vec2(${list(farPeaks.lean)})`
const turnsPerMetre = (Math.PI * 2) / originLayout.step

export const peakBedded = (look: PeakLook) => look.beds > farPeaks.terrace.beds

export function peakGate(look: PeakLook) {
  const edge = peakBedded(look)
    ? `float peakTrue = length(peakPlane.xz) / max(abs(peakPlane.y), 0.000001);
if (peakTrue < ${decimal(farPeaks.terrace.skirt)}) peakEdge = mix(peakSteep, min(peakTrue, 4.0), ${ramp(farPeaks.terrace.apart, 'abs(min(peakTrue, 4.0) - min(peakSteep, 4.0))')});
`
    : ''
  return `vec3 peakFacing = normalize(fieldNormal);
vec2 peakSlope = -peakFacing.xz / max(peakFacing.y, 0.12);
float peakSteep = length(peakSlope);
float peakEdge = peakSteep;
${edge}float peakShare = ${ramp(farPeaks.gentle, 'max(peakSteep, peakEdge)')};
`
}

export interface PeakGround {
  look: PeakLook
  snowy: boolean
  wooded: boolean
}

const peakRest: Record<string, readonly string[]> = {
  float: [
    'peakSnow = 0.0',
    'peakHard = 0.0',
    'peakFan = 0.0',
    'peakGrove = 0.0',
    'peakLight = 1.0',
    'peakFrost = 0.0',
  ],
  vec3: ['peakNormal = vec3(0.0, 1.0, 0.0)', 'peakRock = vec3(0.0)', 'peakRubble = vec3(0.0)'],
}

const peakNames = Object.entries(peakRest)
  .flatMap(([type, values]) => values.map((value) => `${type} ${value.split(' ')[0]};\n`))
  .join('')
const peakBare = `{\n${Object.values(peakRest)
  .flat()
  .map((value) => `  ${value};\n`)
  .join('')}}`

function snowfall(rocky: boolean) {
  return `  float peakAloft = max(${ramp(snow.spread, `fieldHeight - fieldSnowLine + (peakBroad - 0.5) * ${decimal(snow.rag * 2)} + dot(peakFacing.xz, vec2(-0.84, 0.34)) * 40.0`)}, fieldFrost * 0.9);
  float peakChosen = smoothstep(0.3, 0.6, peakBroad);
  float peakSpell = ${ramp(snow.spell.turn, 'peakBend * 0.05 + (peakCourse.y - 0.5) * 0.7')};
  float peakTongue = (smoothstep(0.7, 0.96, peakSecond.x) * 0.9 + smoothstep(0.7, 0.96, peakThird.x) * 0.45) * mix(0.3, 1.0, peakChosen) * mix(${list(snow.spell.keep)}, peakSpell) + smoothstep(0.6, 0.95, peakFirst.x) * 0.55 * peakChosen;
  float peakGrained = (peakMiddle - 0.5) * ${decimal(snow.grain[0])} + (peakFine - 0.5) * ${decimal(snow.grain[1])};
  float peakLoad = ${decimal(snow.hold)} - ${decimal(snow.sheds[2])} * smoothstep(${decimal(snow.sheds[0])}, ${decimal(snow.sheds[1])}, peakSteep) + peakTongue * ${decimal(snow.tongue)} - peakRib * ${decimal(snow.rib)}
    + ((peakLedge + (peakBed - 0.5) * 0.45 - ${decimal(snow.ledge.over)}) * ${decimal(snow.ledge.gain)} / (1.0 + fieldSharp * ${decimal(snow.ledge.calm)}) * smoothstep(0.35, 0.75, peakBroad + peakMiddle * 0.3) * mix(0.5, 1.2, peakCourse.x) * (1.0 - ${decimal(snow.spell.cover)} * min(1.0, peakTongue)) + peakBench * ${decimal(snow.bench)}) * peakStair + peakGrained${rocky ? ` + peakSlab.x * ${decimal(broken.snow[0])} + peakShard.x * ${decimal(broken.snow[1])}` : ''} - (1.0 - peakAloft) * 1.2;
  float peakSoft = mix(${decimal(snow.soft[0])}, ${decimal(snow.soft[1])}, smoothstep(0.3, 0.7, peakBroad * 0.6 + peakSecond.x * 0.4)) + min(0.6, fieldSharp * ${decimal(snow.blur)});
  peakSnow = max(smoothstep(-peakSoft, peakSoft, peakLoad), smoothstep(-0.75, 0.1, peakLoad) * ${decimal(snow.dust)} * smoothstep(0.3, 0.75, peakMiddle * 0.5 + peakFine * 0.5) * peakAloft) * smoothstep(0.0, 0.25, peakAloft);
  peakFrost = mix(${decimal(farPeaks.sky.snow[0])}, ${decimal(farPeaks.sky.snow[1])}, peakOpen) * (0.92 + peakBroad * 0.08) * (1.0 - 0.1 * peakCut);
`
}

const block = (index: 0 | 1) => {
  const { along, up, blur } = broken.blocks[index]
  return `peakBlock(peakBent, peakRate, vec4(${list([along[0], along[1], up[0], up[1]])}), vec2(${list(blur)}))`
}

export function peakShape({ look, snowy, wooded }: PeakGround) {
  const { relief, beds, scree: fans, forest } = look
  const rocky = look.broken > 0
  const band = Math.min(1, Math.max(0, (beds - 0.5) / 0.45))
  const banding = band * band * (3 - 2 * band)
  const desert =
    THREE.MathUtils.smoothstep(beds, 0.7, 0.8) * (1 - THREE.MathUtils.smoothstep(beds, 0.87, 0.97))
  const between = ([plain = 0, own = 0]: readonly number[]) =>
    decimal(plain + (own - plain) * desert)
  return `${peakNames}if (peakShare > 0.0) {
  vec2 peakAcross = vec2(-peakSlope.y, peakSlope.x) / peakSteep;
  vec3 peakAxes = abs(peakFacing);
  vec2 peakPlace = fieldPosition;
  vec2 peakRate = vec2(0.0, 1.0);
  if (max(peakAxes.x, peakAxes.z) > peakAxes.y * ${decimal(farPeaks.wall)}) {
    bool peakFlank = peakAxes.x > peakAxes.z;
    peakPlace = vec2(peakFlank ? fieldPosition.y : fieldPosition.x, fieldHeight * ${decimal(farPeaks.upright)});
    peakRate = vec2(peakFlank ? 1.0 : 0.0, 0.0);
  }
  float peakBroad = peakGrain(${leaned}, vec2(0.0, 1.0), ${decimal(farPeaks.broad)}, vec2(7.3, 51.9));
  float peakMiddle = peakGrain(peakPlace, peakRate, ${decimal(farPeaks.middle)}, vec2(29.1, 3.7));
  float peakSettled = fieldKept(fieldSharp, ${decimal(farPeaks.settle)});
  float peakFine = peakSettled > 0.0 ? mix(0.5, peakGrain(peakPlace, peakRate, ${decimal(farPeaks.fine)}, vec2(3.9, 83.1)), peakSettled) : 0.5;
  float peakLevel = fieldHeight + (peakBroad - 0.5) * ${decimal(22 - 16 * beds)} + (peakMiddle - 0.5) * 3.5 + fieldPosition.x * ${decimal(0.05 + 0.22 * (1 - beds))};
  float peakLedge = textureLod(fieldNoiseMap, (vec2(dot(fieldPosition, vec2(${list(ledge.along)})), peakLevel * ${decimal(ledge.up)}) + vec2(11.3, 67.7)) / 128.0 + originCarry(vec2(${decimal(ledge.along[1])}, 0.0) / 128.0), log2(max(1.0, fieldSharp * ${decimal(ledge.up * 1.8)}))).r;
  float peakBed = texture2D(fieldNoiseMap, vec2(peakLevel * ${decimal(farPeaks.bed / 128)}, 0.37)).r;
  float peakLayer = smoothstep(-0.35, 0.35, sin(peakLevel * ${decimal(farPeaks.layer[0])} + sin(peakLevel * ${decimal(farPeaks.layer[1])}) * 2.4) + (peakBed - 0.5) * 1.6);
${
  banding > 0
    ? `  float peakBand = smoothstep(0.3, 0.7, peakEdge) * ${decimal(banding)};
`
    : ''
}  float peakTilt = peakSteep * (${decimal(relief * 0.45)} + peakBroad * ${decimal(relief * 1.1)});
${
  rocky
    ? `  vec2 peakBent = peakPlace + (vec2(peakMiddle, peakBroad) - 0.5) * ${decimal(broken.bent)};
  float peakCliff = ${ramp(broken.cliff, 'peakSteep')};
  vec3 peakSlab = ${block(0)} * peakCliff;
  vec3 peakShard = ${block(1)} * peakCliff;
`
    : ''
}  float peakRise = ${rocky ? `(peakLevel + (peakMiddle - 0.5) * peakCliff * ${decimal(broken.ragged)} + peakSlab.y * ${decimal(broken.lift)})` : 'peakLevel'} / ${decimal(shelf.tall)};
  float peakStep = floor(peakRise);
  peakRise -= peakStep;
  float peakLip = smoothstep(0.0, ${decimal(shelf.lip)}, peakRise);
  vec2 peakCourse = mix(peakHash(vec2(peakStep - 1.0, 5.0)), peakHash(vec2(peakStep, 5.0)), ${rocky ? `mix(peakLip, smoothstep(0.0, ${decimal(broken.snap)}, peakRise), peakCliff)` : 'peakLip'});
  float peakBend = sin(fieldHeight * ${decimal(bend.rise[0])} + fieldPosition.x * ${decimal(bend.across[0])} + fieldPosition.y * ${(turnsPerMetre * bend.along[0]).toFixed(7)}) * ${decimal(bend.reach[0])}
    + sin(fieldHeight * ${decimal(bend.rise[1])} - fieldPosition.x * ${decimal(bend.across[1])} + fieldPosition.y * ${(turnsPerMetre * bend.along[1]).toFixed(7)}) * ${decimal(bend.reach[1])};
  vec2 peakDown = peakSlope / peakSteep * fieldHeight;
${
  rocky
    ? `  float peakJog = (peakCourse.x - 0.5) * mix(${decimal(shelf.jog)} * peakBroad, ${decimal(broken.jog[1])}, peakCliff);
  float peakRag = dot(vec2(peakBroad, peakMiddle) - 0.5, vec2(${list(broken.warp)})) * peakCliff + peakSlab.x * ${decimal(broken.shove[0])} + peakShard.x * ${decimal(broken.shove[1])};
  vec2 peakWarp = fieldPosition + peakAcross * (peakBend + peakRag);
`
    : `  vec2 peakWarp = fieldPosition + peakAcross * peakBend;
  float peakJog = (peakCourse.x - 0.5) * ${decimal(shelf.jog)} * peakBroad;
`
}  vec2 peakFirst = peakRibs(peakWarp${rocky ? ` + peakAcross * (peakCourse.y - 0.5) * ${decimal(broken.jog[0])} * peakCliff` : ''} + peakDown * ${decimal(farPeaks.drop[0])}, peakAcross, ${first.toFixed(1)});
${
  rocky
    ? `  float peakChip = peakSlab.x * 0.8 + peakShard.x * 0.6;
  peakFirst.y = mix(peakFirst.y, peakFacet(peakFirst.y, peakCourse.x, ${decimal(broken.facet[0])}), peakCliff) * mix(1.0, mix(${list(broken.hold)}, peakCourse.x), peakCliff);
`
    : ''
}  vec2 peakLean = peakSlope - peakAcross * peakFirst.y * peakTilt * ${decimal(wide)};
  peakAcross = normalize(vec2(-peakLean.y, peakLean.x));
  vec2 peakSecond = peakRibs(peakWarp + peakAcross * peakJog + peakDown * ${decimal(farPeaks.drop[1])}, peakAcross, ${second.toFixed(1)});
${
  rocky
    ? `  peakSecond.y = mix(peakSecond.y, peakFacet(peakSecond.y, peakChip + peakCourse.y, ${decimal(broken.facet[1])}), peakCliff);
`
    : ''
}  peakLean -= peakAcross * peakSecond.y * peakTilt * mix(${decimal(shelf.hold[0])}, ${decimal(shelf.hold[1])}, peakCourse.y) * ${decimal(medium)};
  vec2 peakThird = vec2(0.5, 0.0);
  float peakClose = fieldFarBump * (1.0 - ${ramp(farPeaks.faint, `fieldFoot * ${decimal(third / originLayout.step)}`)});
  if (peakClose > 0.0) {
    peakAcross = normalize(vec2(-peakLean.y, peakLean.x));
    peakThird = mix(peakThird, peakRibs(${leaned} + peakAcross * ${rocky ? `((peakBend + peakJog) * 0.7 + peakRag + (peakCourse.x - peakCourse.y) * peakCliff * ${decimal(broken.jog[2])})` : '(peakBend + peakJog) * 0.7'}, peakAcross, ${third.toFixed(1)}), peakClose);
    peakLean -= peakAcross * peakThird.y * peakTilt * ${decimal(small)};
  }
${
  rocky
    ? `  vec3 peakJag = (vec3(peakBroad, peakMiddle, peakFine) - 0.5) * mix(vec3(1.0), vec3(${list(broken.grain)}), peakCliff);
  vec2 peakFace = peakSlab.xy * ${decimal(broken.tilt[0] * relief)} + peakShard.xy * ${decimal(broken.tilt[1] * relief)};
  peakLean += (peakAcross * peakFace.x + peakSlope / peakSteep * peakFace.y * ${decimal(broken.fall)}) * min(peakSteep, 4.0) * mix(${list(broken.rough)}, max(peakSecond.x, peakFirst.x));
`
    : `  vec3 peakJag = vec3(peakBroad, peakMiddle, peakFine) - 0.5;
`
}  peakLean += (vec2(peakJag.x + peakJag.z, peakJag.y - peakJag.z) * ${decimal(farPeaks.crag[0] * relief)} + vec2(-peakJag.y, peakJag.x) * ${decimal(farPeaks.crag[1] * relief)}) * min(peakSteep, 4.0);
  float peakPatch = ${ramp(ledge.patch, 'peakBroad * 0.7 + peakCourse.x * 0.3')};
  float peakStair = smoothstep(0.7, 1.6, peakSteep);
  float peakBench = (1.0 - peakLip) * smoothstep(0.35, 0.65, peakBroad * 0.6 + peakCourse.y * 0.5);
  peakLean *= max(0.3, 1.0 + (0.5 - peakLedge) * ${decimal(ledge.cut)} * peakStair * peakPatch - peakBench * 0.3 * peakStair + ((peakBed - 0.5) * ${decimal(farPeaks.step * beds)}${banding > 0 ? ' + (peakLayer - 0.5) * 0.8 * peakBand' : ''}) * peakStair);
  peakNormal = normalize(vec3(-peakLean.x, 1.0, -peakLean.y));
  float peakHollow = peakFirst.x * 0.45 + peakSecond.x * 0.33 + peakThird.x * 0.22;
  float peakCut = smoothstep(0.55, 0.85, peakHollow);
  float peakRib = 1.0 - smoothstep(0.2, 0.45, peakHollow);
  peakHard = ${ramp(rock.slope, `peakEdge + (peakMiddle - 0.5) * 0.3 + (peakFine - 0.5) * 0.3 + peakRib * 0.2 + ${decimal(beds * beds * 0.4)}`)};
  vec3 peakTint = mix(vec3(${list(rock.cool)}), vec3(${list(rock.warm)}), clamp(peakBed * 0.7 + peakBroad * 0.6 - 0.15, 0.0, 1.0));
  peakRock = fieldRock * mix(vec3(1.0), peakTint, ${decimal(beds)}) * ((peakMiddle * 0.95 + peakBroad * 0.6 + peakFine * 0.7)
    * (1.0 - 0.55 * peakCut) * (1.0 + 0.22 * peakRib) * (1.0 - 0.4 * smoothstep(0.75, 0.97, peakThird.x) * peakStair) * mix(1.0, 0.68 + peakLedge * 0.64, peakStair * peakPatch) * mix(1.0, ${decimal(rock.sheer)}, sheerFace) * (1.0 - ${decimal(0.35 * beds)} * smoothstep(0.62, 0.8, peakBed)));
${
  rocky
    ? `  peakRock *= (1.0 - peakSlab.z * ${decimal(broken.crack[0])}) * (1.0 - peakShard.z * ${decimal(broken.crack[1])}) * (1.0 + peakSlab.y * 0.25 + peakShard.y * 0.25) * (1.0 + (peakFine - 0.5) * 0.6 * peakCliff);
`
    : ''
}${
  banding > 0
    ? `  peakRock *= mix(vec3(1.0), mix(vec3(${list(banded.dark)}), vec3(${list(banded.pale)}), peakLayer) * mix(0.72, 1.2, smoothstep(0.38, 0.62, peakBed)), peakBand);
`
    : ''
}  peakFan = smoothstep(${decimal(scree.slope[0])}, ${decimal(scree.slope[1])}, peakEdge) * (1.0 - smoothstep(${decimal(scree.slope[2])}, ${decimal(scree.slope[3])}, peakEdge))
    * smoothstep(0.3, 0.7, peakFirst.x + (peakMiddle - 0.5) * 0.6) * ${decimal(fans)};
  peakRubble = mix(fieldRock, fieldSoil, 0.25) * (${decimal(scree.tone)} * (0.62 + peakMiddle * 0.3 + peakSecond.x * 0.2 + peakFine * 0.26));
${
  wooded
    ? `  peakGrove = smoothstep(0.0, 0.14, fieldGroveCover - peakMiddle * 0.4 - peakBroad * 0.2 - peakFine * 0.25) * (1.0 - peakHard) * ${decimal(forest)};
`
    : ''
}  float peakOpen = dot(peakNormal, vec3(${list(farPeaks.sky.toward)})) * 0.5 + 0.5;
${snowy ? snowfall(rocky) : ''}  float peakShaded = 1.0 - ${ramp(shaded.open, 'peakOpen')};
${
  desert > 0
    ? `  float peakDark = 0.0;
#if NUM_DIR_LIGHTS > 0
  peakDark = 1.0 - ${ramp(shaded.sun, 'dot((viewMatrix * vec4(peakFacing, 0.0)).xyz, directionalLights[0].direction)')};
#endif
  peakShaded = max(peakShaded, max(${decimal(shaded.least)}, peakDark) * ${decimal(desert)});
`
    : ''
}  peakLight = mix(1.0, mix(${between([shaded.layer[0], shaded.desert[0]])}, ${between([shaded.layer[1], shaded.desert[1]])}, peakLayer * 0.6 + peakLedge * 0.4) * mix(${decimal(shaded.gully[0])}, ${decimal(shaded.gully[1])}, peakHollow), peakShaded * peakHard * ${decimal(beds)}) * mix(${decimal(farPeaks.sky.shade)}, ${decimal(farPeaks.sky.open)}, peakOpen);
} else ${peakBare}
`
}

export const peakSeen = '1.0 - peakShare * peakHard * (1.0 - peakFan * 0.7)'

export function peakTone({ snowy, wooded }: PeakGround, ground: string) {
  return `if (peakShare > 0.0) {
  vec3 peakTone = mix(mix(${ground}, peakRubble, peakFan), peakRock, peakHard * (1.0 - peakFan * 0.7));
${
  wooded
    ? `  peakTone = mix(peakTone, ${ground} * vec3(${list(farPeaks.canopy)}), peakGrove);
`
    : ''
}  peakTone *= peakLight;
${
  snowy
    ? `  peakTone = mix(peakTone, vec3(${list(farPeaks.snowTone)}) * peakFrost, peakSnow);
  fieldPack = mix(fieldPack, peakSnow, peakShare);
`
    : ''
}  diffuseColor.rgb = mix(diffuseColor.rgb, peakTone, peakShare);
}
`
}

export const peakTurn =
  'if (peakShare > 0.0) normal = normalize(mix(normal, normalize((viewMatrix * vec4(peakNormal, 0.0)).xyz), peakShare));'

export const peakFog = {
  clear: `(1.0 - ${decimal(air.thin)} * peakAir * ${ramp([air.base, air.top], 'fieldHeight')})`,
  tint: `mix(vec3(1.0), vec3(${list(air.tint)}), peakAir * ${ramp([air.from, air.to], 'fieldReach')} * (1.0 - fieldNight))`,
}
