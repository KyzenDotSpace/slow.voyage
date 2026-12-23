import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

export const exposureMeter = {
  columns: 16,
  rows: 9,
  lift: 0.15,
  drop: 1,
  dimFloor: -4.9,
  dimReach: 1.4,
  share: 0.7,
  brighten: 1.5,
  darken: 0.5,
  key: 0.12,
  sunShare: 2.6,
  hazeShare: 1.5,
  skyShare: 0.22,
  floor: 0.004,
}

const weights = [0.2126, 0.7152, 0.0722] as const

function level(color: { r: number; g: number; b: number }) {
  return weights[0] * color.r + weights[1] * color.g + weights[2] * color.b
}

export function meterReference(
  sunColor: THREE.Color,
  sunRise: number,
  hazeColor: THREE.Color,
  skylight: number,
) {
  const lit =
    level(sunColor) * Math.max(0, sunRise) * exposureMeter.sunShare +
    level(hazeColor) * exposureMeter.hazeShare +
    skylight * exposureMeter.skyShare
  return Math.log2(Math.max(exposureMeter.floor, lit * exposureMeter.key))
}

function smooth(from: number, to: number, value: number) {
  const amount = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return amount * amount * (3 - 2 * amount)
}

export function exposureTarget(measured: number, reference: number) {
  const { lift, drop, share, dimFloor, dimReach } = exposureMeter
  const wanted = Math.min(lift, Math.max(-drop, (reference - measured) * share))
  return wanted < 0 ? wanted * smooth(dimFloor, dimFloor + dimReach, measured) : wanted
}

export function adaptExposure(current: number, target: number, dt: number) {
  const seconds = target < current ? exposureMeter.darken : exposureMeter.brighten
  return target + (current - target) * Math.exp(-Math.max(0, dt) / seconds)
}

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const fragmentShader = `
uniform sampler2D source;
uniform sampler2D previous;
uniform float reference;
uniform float dt;
uniform float jitter;
uniform float settle;
varying vec2 vUv;
void main() {
  float total = 0.0;
  float weight = 0.0;
  for (int row = 0; row < ${exposureMeter.rows}; row++) {
    for (int column = 0; column < ${exposureMeter.columns}; column++) {
      vec2 spot = (vec2(float(column), float(row)) + 0.5 + (jitter - 0.5) * 0.8) / vec2(${exposureMeter.columns.toFixed(1)}, ${exposureMeter.rows.toFixed(1)});
      vec2 centred = spot - 0.5;
      float share = 1.0 - 0.6 * dot(centred, centred) * 2.0;
      vec3 color = texture2D(source, spot).rgb;
      total += log2(max(dot(color, vec3(${weights.join(', ')})), ${exposureMeter.floor.toFixed(4)})) * share;
      weight += share;
    }
  }
  float measured = total / weight;
  float target = clamp((reference - measured) * ${exposureMeter.share.toFixed(3)}, ${(-exposureMeter.drop).toFixed(2)}, ${exposureMeter.lift.toFixed(2)});
  if (target < 0.0) target *= smoothstep(${exposureMeter.dimFloor.toFixed(2)}, ${(exposureMeter.dimFloor + exposureMeter.dimReach).toFixed(2)}, measured);
  float current = texture2D(previous, vec2(0.5)).r;
  float seconds = target < current ? ${exposureMeter.darken.toFixed(3)} : ${exposureMeter.brighten.toFixed(3)};
  float adapted = mix(target, current, exp(-dt / seconds) * (1.0 - settle));
  gl_FragColor = vec4(adapted, measured, target, 1.0);
}`

function cell() {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  })
  target.texture.minFilter = target.texture.magFilter = THREE.NearestFilter
  target.texture.generateMipmaps = false
  return target
}

export class ExposureMeter {
  private cells = [cell(), cell()]
  private turn = 0
  private settled = false
  private clock = 0
  reference = 0
  material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      source: { value: null },
      previous: { value: null },
      reference: { value: 0 },
      dt: { value: 0 },
      jitter: { value: 0 },
      settle: { value: 1 },
    },
    depthTest: false,
    depthWrite: false,
  })
  private quad = new FullScreenQuad(this.material)
  uniform = { value: null as THREE.Texture | null }

  aim(air: {
    sunColor: THREE.Color
    sunDirection: THREE.Vector3
    hazeColor: THREE.Color
    skylight: number
  }) {
    this.reference = meterReference(air.sunColor, air.sunDirection.y, air.hazeColor, air.skylight)
  }

  measure(renderer: THREE.WebGLRenderer, source: THREE.Texture) {
    const now = performance.now() / 1000
    const dt = this.clock ? Math.min(0.25, now - this.clock) : 0
    this.clock = now
    const previous = this.cells[this.turn]
    this.turn = 1 - this.turn
    const next = this.cells[this.turn]
    if (!previous || !next) return
    const uniforms = this.material.uniforms
    if (uniforms.source) uniforms.source.value = source
    if (uniforms.previous) uniforms.previous.value = previous.texture
    if (uniforms.reference) uniforms.reference.value = this.reference
    if (uniforms.dt) uniforms.dt.value = dt
    if (uniforms.jitter) uniforms.jitter.value = Math.random()
    if (uniforms.settle) uniforms.settle.value = this.settled ? 0 : 1
    this.settled = true
    renderer.setRenderTarget(next)
    this.quad.render(renderer)
    this.uniform.value = next.texture
  }

  reset() {
    this.settled = false
  }

  read(renderer: THREE.WebGLRenderer) {
    const target = this.cells[this.turn]
    if (!target) return null
    const half = new Uint16Array(4)
    renderer.readRenderTargetPixels(target, 0, 0, 1, 1, half)
    const [adapted, measured, wanted] = [...half].map((value) =>
      THREE.DataUtils.fromHalfFloat(value),
    )
    return { adapted, measured, wanted, reference: this.reference }
  }

  dispose() {
    for (const target of this.cells) target.dispose()
    this.material.dispose()
    this.quad.dispose()
  }
}

export const exposureChunk = `
uniform sampler2D exposureMap;
float exposureScale() {
  return exp2(texture2D(exposureMap, vec2(0.5)).r);
}
`
