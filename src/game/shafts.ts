import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

export const shaftLook = {
  steps: 14,
  reach: 110,
  density: 0.004,
  forward: 0.68,
  forwardShare: 0.75,
  peak: 2.6,
  strength: 0.85,
  openVeil: 0.25,
  broken: [0.04, 0.35],
  scale: 0.5,
  match: 0.08,
} as const

export function shaftPhase(cosine: number) {
  const { forward, forwardShare } = shaftLook
  const lobe = (1 - forward * forward) / (1 + forward * forward - 2 * forward * cosine) ** 1.5
  return Math.min(shaftLook.peak, forwardShare * lobe + (1 - forwardShare))
}

function smooth(from: number, to: number, value: number) {
  const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return amount * amount * (3 - 2 * amount)
}

export function shaftScatter(cosine: number, litLength: number, shadedShare = 0) {
  const veil =
    shaftLook.openVeil + (1 - shaftLook.openVeil) * smooth(...shaftLook.broken, shadedShare)
  return shaftPhase(cosine) * (1 - Math.exp(-shaftLook.density * Math.max(0, litLength))) * veil
}

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

export function shaftMarch(steps: number) {
  return `
uniform sampler2DShadow sunShadow;
uniform mat4 shadowMatrix;
uniform mat4 cameraWorld;
uniform vec3 sunDirection;
uniform float shadowed;
float shaftScatter(vec3 point, float far, float start) {
  vec3 eye = cameraWorld[3].xyz;
  vec3 ray = normalize(mat3(cameraWorld) * point);
  float stride = far / ${steps.toFixed(1)};
  float travelled = start * stride;
  float lit = 0.0;
  float shade = 0.0;
  for (int index = 0; index < ${steps}; index++) {
    vec4 coord = shadowMatrix * vec4(eye + ray * travelled, 1.0);
    bool inside = all(greaterThan(coord.xyz, vec3(0.0))) && all(lessThan(coord.xyz, vec3(1.0)));
    float tap = inside && shadowed > 0.5 ? texture(sunShadow, coord.xyz) : 1.0;
    lit += tap;
    shade += 1.0 - tap;
    travelled += stride;
  }
  float broken = smoothstep(${shaftLook.broken[0].toFixed(2)}, ${shaftLook.broken[1].toFixed(2)}, shade / ${steps.toFixed(1)});
  float cosine = dot(ray, sunDirection);
  float forward = ${shaftLook.forward.toFixed(3)};
  float lobe = (1.0 - forward * forward) / pow(1.0 + forward * forward - 2.0 * forward * cosine, 1.5);
  float phase = min(${shaftLook.peak.toFixed(2)}, ${shaftLook.forwardShare.toFixed(3)} * lobe + ${(1 - shaftLook.forwardShare).toFixed(3)});
  return phase * (1.0 - exp(-${shaftLook.density.toFixed(4)} * far * lit / ${steps.toFixed(1)})) * mix(${shaftLook.openVeil.toFixed(2)}, 1.0, broken);
}`
}

const marchShader = `
uniform sampler2D depth;
uniform mat4 unprojection;
varying vec2 vUv;
${shaftMarch(shaftLook.steps)}
float marchNoise(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}
void main() {
  float value = texture2D(depth, vUv).x;
  vec4 view = unprojection * vec4(vUv * 2.0 - 1.0, min(value, 0.999999) * 2.0 - 1.0, 1.0);
  vec3 point = view.xyz / view.w;
  float reach = ${shaftLook.reach.toFixed(1)};
  float far = value >= 1.0 ? reach : min(length(point), reach);
  gl_FragColor = vec4(shaftScatter(point, far, marchNoise(gl_FragCoord.xy)), far / reach, 0.0, 1.0);
}`

const blurShader = `
uniform sampler2D source;
uniform vec2 step;
varying vec2 vUv;
void main() {
  vec2 centre = texture2D(source, vUv).rg;
  float total = centre.r * 3.0;
  float weight = 3.0;
  for (int index = -3; index <= 3; index++) {
    if (index == 0) continue;
    vec2 tap = texture2D(source, vUv + step * float(index)).rg;
    float share = (4.0 - abs(float(index))) * (1.0 - smoothstep(0.0, ${shaftLook.match.toFixed(3)}, abs(tap.g - centre.g)));
    total += tap.r * share;
    weight += share;
  }
  gl_FragColor = vec4(total / weight, centre.g, 0.0, 1.0);
}`

function layer() {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    format: THREE.RGFormat,
    type: THREE.HalfFloatType,
    depthBuffer: false,
  })
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter
  target.texture.generateMipmaps = false
  return target
}

export const shaftChunk = `
uniform sampler2D shafts;
uniform float shaftStrength;
vec3 shaftLight(vec2 uv) {
  return sunColor * texture2D(shafts, uv).r * shaftStrength;
}
`

export class LightShafts {
  private layers = [layer(), layer()]
  private march = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: marchShader,
    uniforms: {
      depth: { value: null },
      sunShadow: { value: null },
      shadowMatrix: { value: new THREE.Matrix4() },
      unprojection: { value: new THREE.Matrix4() },
      cameraWorld: { value: new THREE.Matrix4() },
      sunDirection: { value: new THREE.Vector3(0, 1, 0) },
      shadowed: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  })
  private blur = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: blurShader,
    uniforms: { source: { value: null }, step: { value: new THREE.Vector2() } },
    depthTest: false,
    depthWrite: false,
  })
  private quad = new FullScreenQuad(this.march)
  texture: THREE.Texture | null = null

  resize(width: number, height: number) {
    const w = Math.max(1, Math.round(width * shaftLook.scale))
    const h = Math.max(1, Math.round(height * shaftLook.scale))
    for (const target of this.layers)
      if (target.width !== w || target.height !== h) target.setSize(w, h)
  }

  render(
    renderer: THREE.WebGLRenderer,
    depth: THREE.Texture | null,
    camera: THREE.PerspectiveCamera,
    sunDirection: THREE.Vector3,
    shadow: THREE.LightShadow | null,
  ) {
    const first = this.layers[0]
    const second = this.layers[1]
    if (!first || !second || !depth) return null
    const march = this.march.uniforms
    const map = shadow?.map?.depthTexture ?? null
    if (march.depth) march.depth.value = depth
    if (march.sunShadow) march.sunShadow.value = map
    if (march.shadowed) march.shadowed.value = map ? 1 : 0
    if (shadow) march.shadowMatrix?.value.copy(shadow.matrix)
    march.unprojection?.value.copy(camera.projectionMatrixInverse)
    march.cameraWorld?.value.copy(camera.matrixWorld)
    march.sunDirection?.value.copy(sunDirection)
    this.quad.material = this.march
    renderer.setRenderTarget(first)
    this.quad.render(renderer)
    this.quad.material = this.blur
    const blur = this.blur.uniforms
    if (blur.source) blur.source.value = first.texture
    blur.step?.value.set(1.5 / first.width, 0)
    renderer.setRenderTarget(second)
    this.quad.render(renderer)
    if (blur.source) blur.source.value = second.texture
    blur.step?.value.set(0, 1.5 / first.height)
    renderer.setRenderTarget(first)
    this.quad.render(renderer)
    this.texture = first.texture
    return first.texture
  }

  rest() {
    for (const target of this.layers) target.setSize(1, 1)
  }

  dispose() {
    for (const target of this.layers) target.dispose()
    this.march.dispose()
    this.blur.dispose()
    this.quad.dispose()
  }
}
