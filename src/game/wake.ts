import * as THREE from 'three'
import { filmLayout } from './road-film'

export const wakeLayout = {
  mist: 0.08,
  wheels: 2,
  traffic: 4,
  plume: { from: -0.2, dense: 30, wide: 4.4, lift: 0.95, trail: 0.4 },
  sight: 110,
  slices: 8,
  reach: 7.5,
  startSpeed: 7,
  fullSpeed: 30,
  width: [0.26, 1.18],
  height: [0.12, 0.68],
  denseSpeed: [22.2, 36],
  lamp: [0, 0.75, 0.8],
  glowFalloff: 1.4,
  glowDensity: 0.6,
  groundThin: 0.2,
  opacity: 0.18,
  stacked: 0.55,
  tone: [0.52, 0.56, 0.59],
  skylit: { share: 0.85, level: 1.15 },
  fringe: [0.12, 0.45],
} as const

function plumeGeometry() {
  const positions: number[] = []
  const shape: number[] = []
  const indices: number[] = []
  const { slices, reach, width, height, fringe } = wakeLayout
  const quad = (corners: [number, number, number][], along: [number, number], kind: number) => {
    const base = positions.length / 3
    for (const [index, corner] of corners.entries()) {
      positions.push(...corner)
      shape.push(index % 2, index < 2 ? 0 : 1, along[index < 2 ? 0 : 1] ?? 0, kind)
    }
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
  }
  for (let index = 0; index < slices; index++) {
    const along = (index + 0.6) / slices
    const z = along * reach
    const wide = width[0] + (width[1] - width[0]) * along ** 0.8
    const tall = height[0] + (height[1] - height[0]) * along ** 0.7
    quad(
      [
        [-wide / 2, 0, z],
        [wide / 2, 0, z],
        [-wide / 2, tall, z],
        [wide / 2, tall, z],
      ],
      [along, along],
      0,
    )
  }
  const steps = 6
  for (const offset of [-0.8, 0, 0.8])
    for (let index = 0; index < steps; index++) {
      const from = index / steps
      const to = (index + 1) / steps
      const lift = (along: number) => height[0] + (height[1] - height[0]) * along ** 0.7
      const base = positions.length / 3
      for (const [along, top] of [
        [from, 0],
        [from, 1],
        [to, 0],
        [to, 1],
      ] as const) {
        positions.push(
          offset * (fringe[0] + along * fringe[1]),
          top ? lift(along) : 0,
          along * reach,
        )
        shape.push(0.5 + offset * 0.3, top, along, 1)
      }
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('plume', new THREE.Float32BufferAttribute(shape, 4))
  geometry.setIndex(indices)
  return geometry
}

export function wakeStrength(
  speed: number,
  wetness: number,
  onRoad: boolean,
  puddle: number,
  raining: boolean,
) {
  if (wetness <= filmLayout.damp || !onRoad) return 0
  const pace =
    (Math.abs(speed) - wakeLayout.startSpeed) / (wakeLayout.fullSpeed - wakeLayout.startSpeed)
  return (
    Math.max(0, Math.min(1, pace)) ** 0.7 *
    ((raining ? 0.6 : wakeLayout.mist) * Math.min(1, wetness * 2) + 0.4 * Math.min(1, puddle * 1.5))
  )
}

export function wakeDensity(speed: number) {
  const [from, to] = wakeLayout.denseSpeed
  const t = Math.max(0, Math.min(1, (Math.abs(speed) - from) / (to - from)))
  return 1 + t * t * (3 - 2 * t)
}

export interface WakeSource {
  slot: number
  x: number
  y: number
  along: number
  yaw: number
  speed: number
  brake: number
  halfWidth: number
  halfLength: number
}

function smooth(from: number, to: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

export class Wake {
  group = new THREE.Group()
  private geometry = plumeGeometry()
  private material: THREE.ShaderMaterial
  private plumes: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = []
  private levels: { value: number }[] = []
  constructor(noise: THREE.IUniform) {
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog ?? {},
        {
          wakeTime: { value: 0 },
          wakeLight: { value: 1 },
          wakeLevel: { value: 0 },
          wakeDense: { value: 1 },
          wakeTail: { value: 0 },
        },
      ]),
      vertexShader: `
#include <fog_pars_vertex>
attribute vec4 plume;
varying vec4 wakeShape;
varying float wakeFacing;
varying vec3 wakeLocal;
void main() {
  wakeShape = plume;
  wakeLocal = position;
  vec3 wakePlace = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 wakeFace = normalize(mat3(modelMatrix) * (plume.w < 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
  wakeFacing = abs(dot(normalize(cameraPosition - wakePlace), wakeFace));
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: `
#include <fog_pars_fragment>
uniform sampler2D fieldNoiseMap;
uniform float wakeTime;
uniform float wakeLight;
uniform float wakeLevel;
uniform float wakeDense;
uniform float wakeTail;
varying vec4 wakeShape;
varying float wakeFacing;
varying vec3 wakeLocal;
void main() {
  float along = wakeShape.z;
  float rise = wakeShape.y;
  float across = abs(wakeShape.x - 0.5) * 2.0;
  float churn = texture2D(fieldNoiseMap, vec2(along * 0.13 - wakeTime * 0.21 + wakeShape.x * 0.09, rise * 0.06 + wakeShape.x * 0.11)).r * 0.6
    + texture2D(fieldNoiseMap, vec2(along * 0.37 - wakeTime * 0.47 + 0.4 - wakeShape.x * 0.23, rise * 0.17 - wakeTime * 0.05)).r * 0.4;
  float trailing = smoothstep(0.42, 1.0, along + (0.5 - churn) * 0.42);
  float fade = smoothstep(0.0, 0.12, along) * pow(clamp(1.0 - along, 0.0, 1.0), 1.3) * (1.0 - trailing);
  float dome = wakeShape.w < 0.5
    ? (1.0 - smoothstep(0.3, 1.0, across)) * (1.0 - smoothstep(0.08, 1.0, rise)) * smoothstep(0.0, ${wakeLayout.groundThin.toFixed(2)}, rise) * ${wakeLayout.stacked.toFixed(2)}
    : (1.0 - smoothstep(0.1, 1.0, rise)) * 0.9;
  float alpha = smoothstep(0.12, 0.55, wakeFacing) * fade * dome * smoothstep(0.3, 0.8, churn + wakeLevel * 0.2) * wakeLevel * ${wakeLayout.opacity.toFixed(2)} * wakeDense;
  if (alpha < 0.004) discard;
  vec3 wakeFromLamp = wakeLocal - vec3(${wakeLayout.lamp.map((value) => value.toFixed(2)).join(', ')});
  float wakeGlow = wakeTail / (1.0 + dot(wakeFromLamp, wakeFromLamp) * ${wakeLayout.glowFalloff.toFixed(2)});
  vec3 wakeShade = vec3(${wakeLayout.tone.map((value) => value.toFixed(2)).join(', ')}) * wakeLight;
  #ifdef USE_FOG
    wakeShade = mix(wakeShade, fogColor * ${wakeLayout.skylit.level.toFixed(2)}, ${wakeLayout.skylit.share.toFixed(2)});
  #endif
  gl_FragColor = vec4(wakeShade + vec3(1.0, 0.08, 0.04) * wakeGlow, min(1.0, alpha * (1.0 + wakeGlow * ${wakeLayout.glowDensity.toFixed(2)})));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    })
    this.material.uniforms.fieldNoiseMap = noise
    for (let index = 0; index < wakeLayout.wheels + wakeLayout.traffic; index++) {
      const material = this.material.clone()
      material.uniforms.fieldNoiseMap = noise
      const level = material.uniforms.wakeLevel ?? { value: 0 }
      const plume = new THREE.Mesh(this.geometry, material)
      plume.frustumCulled = false
      plume.visible = false
      plume.renderOrder = 3
      this.plumes.push(plume)
      this.levels.push(level)
      this.group.add(plume)
    }
  }
  setLight(light: number) {
    for (const plume of this.plumes) {
      const uniform = plume.material.uniforms.wakeLight
      if (uniform) uniform.value = light
    }
  }
  place(
    index: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    level: number,
    time: number,
    dt: number,
    dense = 1,
    tail = 0,
    girth = 1,
  ) {
    const plume = this.plumes[index]
    const uniform = this.levels[index]
    if (!plume || !uniform) return
    uniform.value += (level - uniform.value) * Math.min(1, dt * 5)
    plume.visible = uniform.value > 0.02
    if (!plume.visible) return
    plume.position.set(x, y, z)
    plume.rotation.y = yaw
    plume.scale.set(
      (0.72 + uniform.value * 0.28) * girth,
      (0.52 + uniform.value * 0.48) * girth ** wakeLayout.plume.lift,
      (0.55 + uniform.value * 0.45) * girth ** wakeLayout.plume.trail,
    )
    const { wakeTime, wakeDense, wakeTail } = plume.material.uniforms
    if (wakeTime) wakeTime.value = time + index * 3.1
    if (wakeDense) wakeDense.value = dense
    if (wakeTail) wakeTail.value = tail
  }
  hide(from: number, to = this.plumes.length) {
    for (let index = from; index < to; index++) {
      const plume = this.plumes[index]
      const level = this.levels[index]
      if (plume) plume.visible = false
      if (level) level.value = 0
    }
  }
  private near: (WakeSource | null)[] = Array.from({ length: wakeLayout.traffic }, () => null)
  private reach = new Float32Array(wakeLayout.traffic)
  follow(
    cars: readonly WakeSource[],
    x: number,
    s: number,
    water: number,
    raining: boolean,
    time: number,
    dt: number,
  ) {
    const { near, reach } = this
    const { wheels, traffic, sight } = wakeLayout
    near.fill(null)
    reach.fill(sight)
    if (water > filmLayout.damp)
      for (const car of cars) {
        const distance = Math.hypot(car.x - x, car.along - s)
        const slot = car.slot % traffic
        if (distance >= (reach[slot] ?? 0) || car.speed <= wakeLayout.startSpeed) continue
        reach[slot] = distance
        near[slot] = car
      }
    for (let slot = 0; slot < traffic; slot++) {
      const car = near[slot]
      const index = wheels + slot
      if (!car) {
        this.hide(index, index + 1)
        continue
      }
      const back = car.halfLength * wakeLayout.plume.from
      this.place(
        index,
        car.x + Math.sin(car.yaw) * back,
        car.y + 0.02,
        -car.along + Math.cos(car.yaw) * back,
        car.yaw,
        wakeStrength(car.speed, water, true, 0.4, raining) *
          (1 - smooth(sight * 0.6, sight, reach[slot] ?? sight)),
        time,
        dt,
        wakeDensity(car.speed) * wakeLayout.plume.dense,
        car.brake * 0.6,
        car.halfWidth * wakeLayout.plume.wide,
      )
    }
  }
  dispose() {
    this.group.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
    for (const plume of this.plumes) plume.material.dispose()
  }
}
