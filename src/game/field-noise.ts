import { originShader } from './origin'
import { random } from './world'

export const fieldNoiseLayout = {
  size: 128,
  turn: Math.atan((Math.sqrt(5) - 1) / 2),
  octaves: [
    [0.007, 0.6],
    [0.037, 0.28],
    [0.17, 0.12],
  ],
} as const

export function fieldNoisePixels(seed: number) {
  const { size } = fieldNoiseLayout
  const pixels = new Uint8Array(size * size)
  const rng = random(Math.imul(seed + 1, 941) ^ 0x51ed270b)
  for (let index = 0; index < pixels.length; index++) pixels[index] = Math.floor(rng() * 256)
  return pixels
}

export function fieldTurned(x: number, y: number, turn: number = fieldNoiseLayout.turn) {
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  return [cos * x - sin * y, sin * x + cos * y] as const
}

function texel(pixels: Uint8Array, column: number, row: number) {
  const { size } = fieldNoiseLayout
  const wrapped = (((row % size) + size) % size) * size + (((column % size) + size) % size)
  return (pixels[wrapped] ?? 0) / 255
}

function sampled(pixels: Uint8Array, u: number, v: number) {
  const column = Math.floor(u)
  const row = Math.floor(v)
  const across = u - column
  const along = v - row
  return (
    (texel(pixels, column, row) * (1 - across) + texel(pixels, column + 1, row) * across) *
      (1 - along) +
    (texel(pixels, column, row + 1) * (1 - across) + texel(pixels, column + 1, row + 1) * across) *
      along
  )
}

export function fieldGrain(pixels: Uint8Array, x: number, y: number, turn?: number) {
  const [u, v] = fieldTurned(x, y, turn)
  return sampled(pixels, u, v)
}

export function fieldVariation(pixels: Uint8Array, x: number, y: number, turn?: number) {
  const [u, v] = fieldTurned(x, y, turn)
  let total = 0
  for (const [scale, weight] of fieldNoiseLayout.octaves)
    total += sampled(pixels, u * scale, v * scale) * weight
  return total
}

const size = fieldNoiseLayout.size.toFixed(1)
const cos = Math.cos(fieldNoiseLayout.turn).toFixed(6)
const sin = Math.sin(fieldNoiseLayout.turn).toFixed(6)

function octaveRead(scale: number) {
  return `texture2D(fieldNoiseMap, (turned * ${scale} + 0.5) / ${size} + originCarry(drift * ${scale})).r`
}

export const fieldNoiseShader = `${originShader}
const mat2 fieldTurn = mat2(${cos}, ${sin}, -${sin}, ${cos});
float fieldGrainAt(vec2 p, vec2 perMetre) {
  return texture2D(fieldNoiseMap, (fieldTurn * p + 0.5) / ${size} + originCarry(fieldTurn * perMetre / ${size})).r;
}
float fieldVariationAt(vec2 p, vec2 perMetre) {
  vec2 turned = fieldTurn * p;
  vec2 drift = fieldTurn * perMetre / ${size};
  return ${fieldNoiseLayout.octaves
    .map(([scale, weight]) => `${octaveRead(scale)} * ${weight}`)
    .join('\n    + ')};
}
`

function steadyRead(scale: number) {
  return `textureGrad(fieldNoiseMap, (turned * ${scale} + 0.5) / ${size} + originCarry(drift * ${scale}), across * ${scale}, down * ${scale}).r`
}

export const fieldSteadyShader = `
float fieldVariationSteady(vec2 p, vec2 perMetre, vec2 stepAcross, vec2 stepDown) {
  vec2 turned = fieldTurn * p;
  vec2 drift = fieldTurn * perMetre / ${size};
  vec2 across = fieldTurn * stepAcross / ${size};
  vec2 down = fieldTurn * stepDown / ${size};
  return ${fieldNoiseLayout.octaves
    .map(([scale, weight]) => `${steadyRead(scale)} * ${weight}`)
    .join('\n    + ')};
}
`

const [coarse, middle, fine] = fieldNoiseLayout.octaves

export const fieldPartsShader = `
float fieldCoarseAt(vec2 p, vec2 perMetre) {
  vec2 turned = fieldTurn * p;
  vec2 drift = fieldTurn * perMetre / ${size};
  return ${octaveRead(coarse[0])} * ${coarse[1]};
}
float fieldMiddleAt(vec2 p, vec2 perMetre) {
  vec2 turned = fieldTurn * p;
  vec2 drift = fieldTurn * perMetre / ${size};
  return ${octaveRead(middle[0])} * ${middle[1]};
}
float fieldBroadAt(vec2 p, vec2 perMetre) {
  vec2 turned = fieldTurn * p;
  vec2 drift = fieldTurn * perMetre / ${size};
  return ${octaveRead(coarse[0])} * ${coarse[1]} + ${octaveRead(middle[0])} * ${middle[1]};
}
float fieldFineAt(vec2 p, vec2 perMetre) {
  vec2 turned = fieldTurn * p;
  vec2 drift = fieldTurn * perMetre / ${size};
  return ${octaveRead(fine[0])} * ${fine[1]};
}
`

export const fieldKeptShader = `
float fieldFoot = 0.0;
float fieldSharp = 0.0;
float fieldKept(float foot, float from) {
  return 1.0 - smoothstep(from, from * 2.0, foot);
}
float fieldGrainKept(vec2 p, vec2 perMetre, float from) {
  float kept = fieldKept(fieldFoot, from);
  return kept > 0.0 ? mix(0.5, fieldGrainAt(p, perMetre), kept) : 0.5;
}
float fieldGrainSmooth(vec2 p, vec2 perMetre, float from) {
  float kept = fieldKept(fieldFoot, from);
  vec2 turned = fieldTurn * p + originCarry(fieldTurn * perMetre / ${size}) * ${size};
  vec2 inside = fract(turned);
  return kept > 0.0 ? mix(0.5, textureLod(fieldNoiseMap, (turned - inside + inside * inside * (3.0 - 2.0 * inside) + 0.5) / ${size}, 0.0).r, kept) : 0.5;
}
float fieldCoarseKept(vec2 p, vec2 perMetre, float from) {
  float kept = fieldKept(fieldFoot, from);
  return kept > 0.0 ? mix(${(coarse[1] / 2).toFixed(2)}, fieldCoarseAt(p, perMetre), kept) : ${(coarse[1] / 2).toFixed(2)};
}
float fieldMiddleKept(vec2 p, vec2 perMetre, float from) {
  float kept = fieldKept(fieldFoot, from);
  return kept > 0.0 ? mix(${(middle[1] / 2).toFixed(2)}, fieldMiddleAt(p, perMetre), kept) : ${(middle[1] / 2).toFixed(2)};
}
float fieldFineKept(vec2 p, vec2 perMetre, float from) {
  float kept = fieldKept(fieldFoot, from);
  return kept > 0.0 ? mix(${(fine[1] / 2).toFixed(2)}, fieldFineAt(p, perMetre), kept) : ${(fine[1] / 2).toFixed(2)};
}
float fieldDetailKept(sampler2D detailMap, vec2 uv, float from, float mean) {
  float kept = fieldKept(fieldSharp, from);
  return kept > 0.0 ? mix(mean, texture2D(detailMap, uv).g, kept) : mean;
}
`
