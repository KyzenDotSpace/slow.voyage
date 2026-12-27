import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

export const shaftLook = {
  reach: 110,
  density: 0.004,
  forward: 0.68,
  forwardShare: 0.75,
  peak: 2.6,
  strength: 0.85,
  openVeil: 0.25,
  broken: [0.04, 0.35],
  scale: 0.5,
  march: 0.25,
  match: 0.08,
} as const

export const shaftSteps = { rate: 1.5, least: 3, most: 14, agree: 0.5 } as const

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

const shaftAir = `
uniform mat4 cameraWorld;
uniform vec3 sunDirection;
float shaftPhase(vec3 ray) {
  float cosine = dot(ray, sunDirection);
  float forward = ${shaftLook.forward.toFixed(3)};
  float lobe = (1.0 - forward * forward) / pow(1.0 + forward * forward - 2.0 * forward * cosine, 1.5);
  return min(${shaftLook.peak.toFixed(2)}, ${shaftLook.forwardShare.toFixed(3)} * lobe + ${(1 - shaftLook.forwardShare).toFixed(3)});
}`

const shaftSight = `
uniform sampler2D depth;
uniform mat4 unprojection;
varying vec2 vUv;
vec4 shaftSight() {
  float value = texelFetch(depth, ivec2(vUv * vec2(textureSize(depth, 0))), 0).x;
  vec4 view = unprojection * vec4(vUv * 2.0 - 1.0, min(value, 0.999999) * 2.0 - 1.0, 1.0);
  vec3 point = view.xyz / view.w;
  return vec4(point, value >= 1.0 ? ${shaftLook.reach.toFixed(1)} : min(length(point), ${shaftLook.reach.toFixed(1)}));
}`

export const marchShader = `
uniform sampler2DShadow sunShadow;
uniform mat4 shadowMatrix;
uniform float shadowed;
${shaftAir}
${shaftSight}
void main() {
  vec4 sight = shaftSight();
  float far = sight.w;
  vec3 ray = normalize(mat3(cameraWorld) * sight.xyz);
  vec3 from = (shadowMatrix * vec4(cameraWorld[3].xyz, 1.0)).xyz;
  vec3 run = mat3(shadowMatrix) * ray;
  run += vec3(lessThan(abs(run), vec3(1e-7))) * 1e-7;
  vec3 near = min(-from / run, (1.0 - from) / run);
  vec3 away = max(-from / run, (1.0 - from) / run);
  float enter = max(0.0, max(near.x, max(near.y, near.z)));
  float inside = max(0.0, min(far, min(away.x, min(away.y, away.z))) - enter) * step(0.5, shadowed);
  float steps = inside > 0.0 ? clamp(ceil(sqrt(shaftPhase(ray) * inside) * ${shaftSteps.rate.toFixed(2)}), ${shaftSteps.least.toFixed(1)}, ${shaftSteps.most.toFixed(1)}) : 0.0;
  float stride = inside / max(steps, 1.0);
  vec2 cell = floor(gl_FragCoord.xy);
  float travelled = enter + stride * (mod(cell.x * 4.0 + cell.y * 3.0, 9.0) + 0.5) / 9.0;
  float shade = 0.0;
  for (int index = 0; index < ${shaftSteps.most}; index++) {
    if (float(index) >= steps) break;
    shade += 1.0 - texture(sunShadow, from + run * travelled);
    travelled += stride;
  }
  gl_FragColor = vec4(shade * stride / far, far / ${shaftLook.reach.toFixed(1)}, 0.0, 1.0);
}`

export const shaftRise = `
uniform sampler2D source;
${shaftAir}
float shaftScatter(vec3 point, float far, vec2 uv) {
  float key = far / ${shaftLook.reach.toFixed(1)};
  vec2 size = vec2(textureSize(source, 0));
  vec2 spot = uv * size - 0.5;
  vec2 part = fract(spot);
  vec2 cell = floor(spot) + 0.5;
  vec2 low = cell - 1.0 + 1.0 / (2.0 - part);
  vec2 high = cell + 1.0 + part / (1.0 + part);
  float total = 0.0;
  float weight = 0.0;
  for (int index = 0; index < 4; index++) {
    vec2 corner = vec2(float(index & 1), float(index >> 1));
    vec2 tap = texture2D(source, mix(low, high, corner) / size).rg;
    vec2 cover = mix(2.0 - part, 1.0 + part, corner);
    float share = cover.x * cover.y * (1.0001 - smoothstep(0.0, ${shaftLook.match.toFixed(3)}, abs(tap.g - key)));
    total += tap.r * share;
    weight += share;
  }
  if (weight < ${(9 * shaftSteps.agree).toFixed(2)}) {
    total = 0.0;
    weight = 0.0;
    ivec2 origin = ivec2(floor(spot)) - 1;
    ivec2 edge = ivec2(size) - 1;
    for (int index = 0; index < 16; index++) {
      ivec2 place = ivec2(index & 3, index >> 2);
      vec2 tap = texelFetch(source, clamp(origin + place, ivec2(0), edge), 0).rg;
      vec2 cover = mix(vec2(1.0), 1.0 - part, equal(place, ivec2(0)));
      cover = mix(cover, part, equal(place, ivec2(3)));
      float share = cover.x * cover.y * (1.0001 - smoothstep(0.0, ${shaftLook.match.toFixed(3)}, abs(tap.g - key)));
      total += tap.r * share;
      weight += share;
    }
  }
  float shade = total / weight;
  float broken = smoothstep(${shaftLook.broken[0].toFixed(2)}, ${shaftLook.broken[1].toFixed(2)}, shade);
  float phase = shaftPhase(normalize(mat3(cameraWorld) * point));
  return phase * (1.0 - exp(-${shaftLook.density.toFixed(4)} * far * (1.0 - shade))) * mix(${shaftLook.openVeil.toFixed(2)}, 1.0, broken);
}`

export const resolveShader = `
${shaftSight}
${shaftRise}
void main() {
  vec4 sight = shaftSight();
  gl_FragColor = vec4(shaftScatter(sight.xyz, sight.w, vUv), 0.0, 0.0, 1.0);
}`

function layer(format: THREE.PixelFormat) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    format,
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

export class ShaftMarch {
  protected sight = {
    depth: { value: null as THREE.Texture | null },
    unprojection: { value: new THREE.Matrix4() },
    cameraWorld: { value: new THREE.Matrix4() },
    sunDirection: { value: new THREE.Vector3(0, 1, 0) },
  }
  protected rough = layer(THREE.RGFormat)
  protected layers = [this.rough]
  march = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: marchShader,
    uniforms: {
      ...this.sight,
      sunShadow: { value: null },
      shadowMatrix: { value: new THREE.Matrix4() },
      shadowed: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  })
  protected quad = new FullScreenQuad(this.march)

  resize(width: number, height: number) {
    for (const [index, scale] of [shaftLook.march, shaftLook.scale].entries()) {
      const w = Math.max(1, Math.round(width * scale))
      const h = Math.max(1, Math.round(height * scale))
      const target = this.layers[index]
      if (target && (target.width !== w || target.height !== h)) target.setSize(w, h)
    }
  }

  trace(
    renderer: THREE.WebGLRenderer,
    depth: THREE.Texture | null,
    camera: THREE.PerspectiveCamera,
    sunDirection: THREE.Vector3,
    shadow: THREE.LightShadow | null,
  ): THREE.Texture | null {
    if (!depth) return null
    const { sight, rough } = this
    const march = this.march.uniforms
    const map = shadow?.map?.depthTexture ?? null
    if (march.sunShadow) march.sunShadow.value = map
    if (march.shadowed) march.shadowed.value = map ? 1 : 0
    if (shadow) march.shadowMatrix?.value.copy(shadow.matrix)
    sight.depth.value = depth
    sight.unprojection.value.copy(camera.projectionMatrixInverse)
    sight.cameraWorld.value.copy(camera.matrixWorld)
    sight.sunDirection.value.copy(sunDirection)
    this.quad.material = this.march
    renderer.setRenderTarget(rough)
    this.quad.render(renderer)
    return rough.texture
  }

  rest() {
    for (const target of this.layers) target.setSize(1, 1)
  }

  dispose() {
    for (const target of this.layers) target.dispose()
    this.march.dispose()
    this.quad.dispose()
  }
}

export class LightShafts extends ShaftMarch {
  private smooth = layer(THREE.RedFormat)
  protected override layers = [this.rough, this.smooth]
  private resolve = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: resolveShader,
    uniforms: { ...this.sight, source: { value: this.rough.texture } },
    depthTest: false,
    depthWrite: false,
  })

  render(
    renderer: THREE.WebGLRenderer,
    depth: THREE.Texture | null,
    camera: THREE.PerspectiveCamera,
    sunDirection: THREE.Vector3,
    shadow: THREE.LightShadow | null,
  ) {
    if (!this.trace(renderer, depth, camera, sunDirection, shadow)) return null
    this.quad.material = this.resolve
    renderer.setRenderTarget(this.smooth)
    this.quad.render(renderer)
    return this.smooth.texture
  }

  get stages() {
    return [this.march, this.resolve]
  }

  override dispose() {
    super.dispose()
    this.resolve.dispose()
  }
}
