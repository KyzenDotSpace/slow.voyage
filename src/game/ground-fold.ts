import * as THREE from 'three'

export const foldLook = { range: 2, grain: 127 }

export function cornerSlope(up: number) {
  return Math.max(0, Math.min(1, (1 - Math.abs(up)) * 2))
}

export function foldAttribute(
  normal: ArrayLike<number>,
  cells: number,
  size: number,
  vertices: number,
) {
  const line = cells + 1
  const fold = new Int8Array(vertices * 4)
  const level = Math.log2(size)
  for (let index = 0; index < vertices; index++) {
    fold[index * 4 + 2] = level
    fold[index * 4 + 3] = cells
  }
  const slope = (index: number) => cornerSlope(normal[index * 3 + 1] ?? 1)
  for (let row = 0; row < cells; row++)
    for (let column = 0; column < cells; column++) {
      const near = row * line + column
      const far = near + line
      const twist = slope(near) + slope(far + 1) - slope(near + 1) - slope(far)
      const held = Math.round((twist / foldLook.range) * foldLook.grain)
      const channel = column & 1
      fold[(near + 1) * 4 + channel] = held
      fold[far * 4 + channel] = held
    }
  return new THREE.BufferAttribute(fold, 4)
}

export function unfolded(slope: number, fold: ArrayLike<number>, across: number, along: number) {
  const u = across - Math.floor(across)
  const v = along - Math.floor(along)
  const twist = ((fold[Math.floor(across) & 1] ?? 0) / foldLook.grain) * foldLook.range
  return slope + twist * (u * v - Math.max(u + v - 1, 0))
}

export const sharedUv = `#include <uv_pars_fragment>
#define vBumpMapUv vMapUv
#define vNormalMapUv vMapUv`

export const foldAttributeShader = `attribute vec4 groundFold;
varying vec3 fieldFold;`

export const foldVertex = `fieldFold = vec3(groundFold.xy * ${(foldLook.range / foldLook.grain).toFixed(6)}, groundFold.w * 0.5 * exp2(-groundFold.z));`

export const foldShader = `varying vec3 fieldFold;
float unfoldedSlope() {
  vec2 halved = fract(vec2(fieldPosition.x, -fieldPosition.y) * fieldFold.z);
  vec2 odd = step(vec2(0.5), halved);
  vec2 inside = halved * 2.0 - odd;
  float twist = odd.x > 0.5 ? fieldFold.y : fieldFold.x;
  return fieldSlope + twist * (inside.x * inside.y - max(inside.x + inside.y - 1.0, 0.0));
}`
