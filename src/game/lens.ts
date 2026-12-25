import * as THREE from 'three'

export const lensLook = {
  grain: 0.015,
  flare: 0.02,
  seen: [1.5, 4],
  halation: [1.08, 0.97, 0.86],
  glare: {
    core: 4,
    coreReach: 0.035,
    haze: 0.22,
    hazeReach: 0.14,
    veil: 0.04,
    veilReach: 0.5,
    warmth: [1, 0.86, 0.66],
    chroma: 0.6,
  },
  facing: { edge: 0.55, from: 0.64, to: 0.97 },
  ghosts: [
    [-0.32, 0.045, 1, 0.72, 0.42],
    [0.26, 0.03, 0.55, 0.78, 1],
    [0.52, 0.07, 0.7, 1, 0.62],
    [0.86, 0.022, 1, 0.86, 0.5],
    [1.22, 0.11, 0.5, 0.72, 1],
    [1.62, 0.055, 1, 0.6, 0.48],
  ],
} as const

const scratch = new THREE.Vector3()

export function glareFacing(cosine: number) {
  const { edge, from, to } = lensLook.facing
  const near = Math.min(1, Math.max(0, (cosine - from) / (to - from)))
  return edge + (1 - edge) * near * near * (3 - 2 * near)
}

export function sunOnScreen(
  target: THREE.Vector3,
  camera: THREE.Camera,
  sunDirection: THREE.Vector3,
) {
  scratch.copy(sunDirection).transformDirection(camera.matrixWorldInverse)
  if (scratch.z >= -0.05) return target.set(0.5, 0.5, 0)
  const strength = glareFacing(-scratch.z)
  scratch.applyMatrix4(camera.projectionMatrix)
  const x = scratch.x * 0.5 + 0.5
  const y = scratch.y * 0.5 + 0.5
  const margin = 0.08
  const inside = Math.min(x + margin, 1 + margin - x, y + margin, 1 + margin - y) / margin
  return target.set(x, y, Math.min(1, Math.max(0, inside)) * strength)
}

const ghosts = lensLook.ghosts
  .map(
    ([place, size, red, green, blue]) =>
      `flare += ghost(uv, sunSpot.xy, ${place.toFixed(2)}, ${size.toFixed(3)}) * vec3(${red.toFixed(2)}, ${green.toFixed(2)}, ${blue.toFixed(2)});`,
  )
  .join('\n  ')

const glare = lensLook.glare

export const lensChunk = `
uniform vec3 sunSpot;
uniform vec3 flareColor;
uniform float lensFrame;
float filmNoise(vec2 pixel, float frame) {
  pixel += frame * vec2(47.0, 17.0) * 0.695;
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}
float ghost(vec2 uv, vec2 sun, float place, float size) {
  vec2 centre = mix(sun, vec2(0.5), place);
  vec2 offset = (uv - centre) * vec2(aspect, 1.0);
  float reach = length(offset) / size;
  float ring = smoothstep(1.0, 0.45, reach);
  return ring * (0.35 + 0.65 * smoothstep(0.2, 0.95, reach));
}
float sunLevel(vec3 color) {
  return max(color.r, max(color.g, color.b));
}
vec3 sunGlare(vec2 uv) {
  vec2 fromSun = (uv - sunSpot.xy) * vec2(aspect, 1.0);
  float spread = dot(fromSun, fromSun);
  float core = exp(-spread * ${(1 / glare.coreReach ** 2).toFixed(2)}) * ${glare.core.toFixed(3)};
  float haze = ${glare.haze.toFixed(3)} / (1.0 + spread * ${(1 / glare.hazeReach ** 2).toFixed(2)});
  float veil = ${glare.veil.toFixed(3)} / (1.0 + spread * ${(1 / glare.veilReach ** 2).toFixed(3)});
  return core + (haze + veil) * vec3(${glare.warmth.map((value) => value.toFixed(2)).join(', ')});
}
vec3 sunFlare(sampler2D image, vec2 uv) {
  if (sunSpot.z <= 0.0) return vec3(0.0);
  vec2 tap = 0.004 * vec2(1.0 / aspect, 1.0);
  float seen = 0.0;
  seen += smoothstep(${lensLook.seen[0].toFixed(1)}, ${lensLook.seen[1].toFixed(1)}, sunLevel(texture2D(image, sunSpot.xy).rgb));
  seen += smoothstep(${lensLook.seen[0].toFixed(1)}, ${lensLook.seen[1].toFixed(1)}, sunLevel(texture2D(image, sunSpot.xy + tap).rgb));
  seen += smoothstep(${lensLook.seen[0].toFixed(1)}, ${lensLook.seen[1].toFixed(1)}, sunLevel(texture2D(image, sunSpot.xy - tap).rgb));
  seen += smoothstep(${lensLook.seen[0].toFixed(1)}, ${lensLook.seen[1].toFixed(1)}, sunLevel(texture2D(image, sunSpot.xy + tap * vec2(1.0, -1.0)).rgb));
  seen += smoothstep(${lensLook.seen[0].toFixed(1)}, ${lensLook.seen[1].toFixed(1)}, sunLevel(texture2D(image, sunSpot.xy - tap * vec2(1.0, -1.0)).rgb));
  float shown = seen / 5.0 * sunSpot.z;
  if (shown <= 0.0) return vec3(0.0);
  vec3 flare = vec3(0.0);
  ${ghosts}
  vec3 glareColor = mix(vec3(dot(flareColor, vec3(0.2126, 0.7152, 0.0722))), flareColor, ${glare.chroma.toFixed(2)});
  return (flare * ${lensLook.flare.toFixed(3)} * flareColor + sunGlare(uv) * glareColor) * shown;
}
vec3 grained(vec3 display, float frame) {
  float luma = dot(display, vec3(0.2126, 0.7152, 0.0722));
  float noise = filmNoise(gl_FragCoord.xy, frame) - 0.5;
  return display + noise * ${(lensLook.grain * 2).toFixed(4)} * (0.35 + 2.6 * luma * (1.0 - luma));
}
`
