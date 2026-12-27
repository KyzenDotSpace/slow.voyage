import type * as THREE from 'three'

export const wideTaps = {
  halve: { far: 1.786, outer: 0.29167, middle: 0.41667 },
  same: { far: 1.4, outer: 0.41667, middle: 0.16667 },
  grow: Math.SQRT1_2,
} as const

const wideVertex = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`

export const wideShrink = `
uniform sampler2D inputBuffer;
uniform vec2 texelSize;
varying vec2 vUv;
void main() {
  bool centred = dFdx(vUv.x) < texelSize.x * 1.5;
  vec2 far = texelSize * (centred ? ${wideTaps.same.far.toFixed(3)} : ${wideTaps.halve.far.toFixed(3)});
  vec2 share = centred ? vec2(${wideTaps.same.outer.toFixed(5)}, ${wideTaps.same.middle.toFixed(5)}) : vec2(${wideTaps.halve.outer.toFixed(5)}, ${wideTaps.halve.middle.toFixed(5)});
  vec3 side = share.xyx;
  vec3 color = vec3(0.0);
  for (int row = 0; row < 3; row++) {
    for (int column = 0; column < 3; column++) {
      vec2 spot = vUv + far * vec2(float(column - 1), float(row - 1));
      vec2 kept = step(abs(spot - 0.5), vec2(0.5));
      color += texture2D(inputBuffer, spot).rgb * (side[row] * side[column] * kept.x * kept.y);
    }
  }
  gl_FragColor = vec4(color, 1.0);
}`

export const wideGrow = `
uniform sampler2D inputBuffer;
uniform sampler2D supportBuffer;
uniform vec2 texelSize;
uniform float radius;
varying vec2 vUv;
void main() {
  vec2 far = texelSize * ${wideTaps.grow.toFixed(5)};
  vec3 color = texture2D(inputBuffer, vUv - far).rgb + texture2D(inputBuffer, vUv + far).rgb;
  color += texture2D(inputBuffer, vUv + vec2(far.x, -far.y)).rgb + texture2D(inputBuffer, vUv + vec2(-far.x, far.y)).rgb;
  gl_FragColor = vec4(mix(texture2D(supportBuffer, vUv).rgb, color * 0.25, radius), 1.0);
}`

export function leanBlur(material: THREE.ShaderMaterial, fragmentShader: string) {
  material.vertexShader = wideVertex
  material.fragmentShader = fragmentShader
  material.needsUpdate = true
}
