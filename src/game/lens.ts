import * as THREE from 'three'

export const lensLook = {
  fringe: 0.0015,
  grain: 0.015,
  flare: 0.05,
  halation: [1.08, 0.97, 0.86],
  aperture: 1.3,
  defocus: 0.0075,
  defocusTaps: 10,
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

export function sunOnScreen(
  target: THREE.Vector3,
  camera: THREE.Camera,
  sunDirection: THREE.Vector3,
) {
  scratch.copy(sunDirection).transformDirection(camera.matrixWorldInverse)
  if (scratch.z >= -0.05) return target.set(0.5, 0.5, 0)
  scratch.applyMatrix4(camera.projectionMatrix)
  const x = scratch.x * 0.5 + 0.5
  const y = scratch.y * 0.5 + 0.5
  const margin = 0.08
  const inside = Math.min(x + margin, 1 + margin - x, y + margin, 1 + margin - y) / margin
  return target.set(x, y, Math.min(1, Math.max(0, inside)))
}

const ghosts = lensLook.ghosts
  .map(
    ([place, size, red, green, blue]) =>
      `flare += ghost(uv, sunSpot.xy, ${place.toFixed(2)}, ${size.toFixed(3)}) * vec3(${red.toFixed(2)}, ${green.toFixed(2)}, ${blue.toFixed(2)});`,
  )
  .join('\n  ')

export const fringeChunk = `
vec3 fringed(sampler2D image, vec2 uv, vec3 color) {
  vec2 lens = (uv - 0.5) * vec2(aspect, 1.0);
  vec2 shift = (uv - 0.5) * dot(lens, lens) * ${lensLook.fringe.toFixed(4)} * 2.0;
  if (dot(shift, shift) < 1e-10) return color;
  return vec3(texture2D(image, uv + shift).r, color.g, texture2D(image, uv - shift).b);
}
`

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
  float ring = smoothstep(1.0, 0.82, reach);
  return ring * (0.35 + 0.65 * smoothstep(0.2, 0.95, reach));
}
vec3 sunFlare(sampler2D image, vec2 uv) {
  if (sunSpot.z <= 0.0) return vec3(0.0);
  vec2 tap = 0.004 * vec2(1.0 / aspect, 1.0);
  float seen = 0.0;
  seen += step(6.0, dot(texture2D(image, sunSpot.xy).rgb, vec3(0.333)));
  seen += step(6.0, dot(texture2D(image, sunSpot.xy + tap).rgb, vec3(0.333)));
  seen += step(6.0, dot(texture2D(image, sunSpot.xy - tap).rgb, vec3(0.333)));
  seen += step(6.0, dot(texture2D(image, sunSpot.xy + tap * vec2(1.0, -1.0)).rgb, vec3(0.333)));
  seen += step(6.0, dot(texture2D(image, sunSpot.xy - tap * vec2(1.0, -1.0)).rgb, vec3(0.333)));
  float shown = seen / 5.0 * sunSpot.z;
  if (shown <= 0.0) return vec3(0.0);
  vec3 flare = vec3(0.0);
  ${ghosts}
  return flare * flareColor * shown * ${lensLook.flare.toFixed(3)};
}
vec3 grained(vec3 display, float frame) {
  float luma = dot(display, vec3(0.2126, 0.7152, 0.0722));
  float noise = filmNoise(gl_FragCoord.xy, frame) - 0.5;
  return display + noise * ${(lensLook.grain * 2).toFixed(4)} * (0.35 + 2.6 * luma * (1.0 - luma));
}
`

export function defocusChunk(read: (spot: string) => string) {
  const { aperture, defocus, defocusTaps } = lensLook
  const reach = (spot: string) => `focusReach(${spot}, ${read(spot)})`
  return `
uniform vec2 focus;
float focusReach(vec2 spot, float value) {
  if (value >= 1.0) return 1e5;
  vec4 view = unprojection * vec4(spot * 2.0 - 1.0, value * 2.0 - 1.0, 1.0);
  return length(view.xyz / view.w);
}
float focusCircle(float reach) {
  return clamp(abs(reach - focus.x) / max(reach, 1e-3) * ${aperture.toFixed(2)}, 0.0, 1.0) * focus.y * ${defocus.toFixed(4)};
}
vec3 defocused(sampler2D image, vec2 uv, vec3 color) {
  if (focus.y <= 0.0) return color;
  float circle = focusCircle(${reach('uv')});
  if (circle < 0.0006) return color;
  vec3 total = color;
  float weight = 1.0;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  for (int index = 0; index < ${defocusTaps}; index++) {
    float ring = sqrt((float(index) + 0.5) / ${defocusTaps.toFixed(1)});
    float angle = turn + float(index) * 2.3999632;
    vec2 tap = uv + vec2(cos(angle) / aspect, sin(angle)) * ring * circle;
    float cover = smoothstep(0.0, 1.0, focusCircle(${reach('tap')}) / max(ring * circle, 1e-5));
    total += texture2D(image, tap).rgb * cover;
    weight += cover;
  }
  return total / weight;
}
`
}
