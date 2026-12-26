import * as THREE from 'three'
import { SteadyValues, steadyBeforeRender } from './steady'

export const skyline = {
  horizon: { value: new THREE.Color('#dfe9ee') },
  zenith: { value: new THREE.Color('#7fb0dc') },
  ground: { value: new THREE.Color('#3b4034') },
  cloud: { value: new THREE.Color('#f4f6f5') },
  clouds: { value: 0.5 },
  strength: { value: 1 },
  ridges: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
}

export const horizonLayout = {
  sectors: 16,
  reach: [3, 6, 10, 16, 25, 38, 56, 80, 115, 160],
  lift: 0.9,
  perFrame: 4,
  ease: 6,
}

export function horizonRise(
  heightAt: (x: number, s: number) => number,
  x: number,
  y: number,
  s: number,
  sector: number,
) {
  const turn = (sector / horizonLayout.sectors) * Math.PI * 2
  const across = Math.sin(turn)
  const along = -Math.cos(turn)
  const eye = y + horizonLayout.lift
  let steepest = 0
  for (const reach of horizonLayout.reach) {
    const rise = (heightAt(x + across * reach, s + along * reach) - eye) / reach
    if (rise > steepest) steepest = rise
  }
  return steepest / Math.hypot(1, steepest)
}

const lanes = ['x', 'y', 'z', 'w'] as const

export class HorizonTracer {
  private next = 0
  trace(heightAt: (x: number, s: number) => number, x: number, y: number, s: number) {
    for (let step = 0; step < horizonLayout.perFrame; step++) {
      const sector = this.next
      this.next = (this.next + 1) % horizonLayout.sectors
      const rise = horizonRise(heightAt, x, y, s, sector)
      const group = skyline.ridges.value[Math.floor(sector / 4)]
      const lane = lanes[sector % 4]
      if (!group || !lane || !Number.isFinite(rise)) continue
      group[lane] += (rise - group[lane]) * 0.5
    }
  }
}

export const skyCover = { flat: 0.08, canopy: 0.85, floor: 0.2, ease: 1.6, every: 0.2, dim: 0.45 }

export function horizonOpening() {
  let open = 0
  for (const group of skyline.ridges.value)
    for (const lane of lanes) {
      const rise = (group[lane] - skyCover.flat) / (1 - skyCover.flat)
      open += 1 - Math.min(1, Math.max(0, Number.isFinite(rise) ? rise : 0))
    }
  return open / horizonLayout.sectors
}

export function skyVisibility(opening: number, canopy: number) {
  const shaded = Math.min(1, Math.max(0, Number.isFinite(canopy) ? canopy : 0))
  const seen = opening * (1 - shaded * skyCover.canopy)
  return Math.max(skyCover.floor, Math.min(1, Number.isFinite(seen) ? seen : 1))
}

export const glassFace = { floor: 0.3, solid: 0.07, opacity: 0.5 }
export const paintFloor = 0.045
export const skylineDetail = { clear: 0.95, cover: 0.75, soft: 0.18, ridge: 0.025, relief: 0.085 }

export function cloudCover(clouds: number, billow: number) {
  const from = skylineDetail.clear - clouds * skylineDetail.cover
  const reach = Math.min(1, Math.max(0, (billow - from) / skylineDetail.soft))
  return reach * reach * (3 - 2 * reach)
}

export const skylineShade = 'float skylineShade = 1.0;'
export const skylineShown = 'skylineStrength * skylineGain > 0.0'

const skylineSteady = new SteadyValues()
  .keep(skyline.horizon, 'value', 0, 64)
  .keep(skyline.zenith, 'value', 0, 64)
  .keep(skyline.ground, 'value', 0, 64)
  .keep(skyline.cloud, 'value', 0, 64)
  .keep(skyline.clouds, 'value', 0, 1)
  .keep(skyline.strength, 'value', 0, 16)

interface SkylineShares {
  gain: THREE.IUniform<number>
  floor: THREE.IUniform<number>
}

const reflecting = new WeakMap<THREE.Material, SkylineShares>()

export function skylineShare(material: THREE.Material) {
  const shares = reflecting.get(material)
  return shares ? { gain: shares.gain.value, floor: shares.floor.value } : null
}

export function skylineGain(material: THREE.Material, gain: number) {
  const shares = reflecting.get(material)
  if (shares) shares.gain.value = gain
}

export function reflectSkyline(material: THREE.MeshStandardMaterial, gain = 1, floor = paintFloor) {
  if (reflecting.has(material)) return
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  const share = { value: gain }
  const facing = { value: floor }
  reflecting.set(material, { gain: share, floor: facing })
  steadyBeforeRender(
    material,
    new SteadyValues().keep(share, 'value', 0, 100).keep(facing, 'value', 0, 1),
    skylineSteady,
  )
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.uniforms.skylineHorizon = skyline.horizon
    shader.uniforms.skylineZenith = skyline.zenith
    shader.uniforms.skylineGround = skyline.ground
    shader.uniforms.skylineCloud = skyline.cloud
    shader.uniforms.skylineClouds = skyline.clouds
    shader.uniforms.skylineStrength = skyline.strength
    shader.uniforms.skylineGain = share
    shader.uniforms.skylineFloor = facing
    shader.uniforms.skylineRidges = skyline.ridges
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 skylineHorizon;
uniform vec3 skylineZenith;
uniform vec3 skylineGround;
uniform vec3 skylineCloud;
uniform float skylineClouds;
uniform float skylineStrength;
uniform float skylineGain;
uniform float skylineFloor;
uniform vec4 skylineRidges[4];
float skylineRidgeAt(float sector) {
  int slot = int(mod(sector, ${horizonLayout.sectors.toFixed(1)}));
  vec4 group = skylineRidges[slot / 4];
  int lane = slot - (slot / 4) * 4;
  return lane == 0 ? group.x : lane == 1 ? group.y : lane == 2 ? group.z : group.w;
}
bool skylineBroken(vec3 value) {
  return any(isnan(value)) || any(isinf(value)) || any(greaterThan(abs(value), vec3(65000.0)));
}
vec3 skylineSettled(vec3 light, float shade) {
  vec3 shaded = light * shade;
  if (!skylineBroken(shaded)) return shaded;
  return skylineBroken(light) ? vec3(0.0) : light;
}
float skylineHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float skylineNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(skylineHash(cell), skylineHash(cell + vec2(1.0, 0.0)), f.x),
    mix(skylineHash(cell + vec2(0.0, 1.0)), skylineHash(cell + vec2(1.0, 1.0)), f.x),
    f.y
  );
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (${skylineShown}) {
vec3 skylineView = normalize(vViewPosition);
vec3 skylineBounce = inverseTransformDirection(reflect(-skylineView, normal), viewMatrix);
float skylineRise = skylineBounce.y;
vec3 skylineAbove = mix(skylineHorizon, skylineZenith, pow(clamp(skylineRise, 0.0, 1.0), 0.45));
vec2 skylineDome = skylineBounce.xz / (0.3 + max(skylineRise, 0.0));
float skylineBillow = skylineNoise(skylineDome * 1.6) * 0.62 + skylineNoise(skylineDome * 4.1 + 9.0) * 0.38;
float skylineFrom = ${skylineDetail.clear.toFixed(2)} - skylineClouds * ${skylineDetail.cover.toFixed(2)};
float skylineCover = smoothstep(skylineFrom, skylineFrom + ${skylineDetail.soft.toFixed(2)}, skylineBillow);
skylineAbove = mix(skylineAbove, skylineCloud, skylineCover * smoothstep(0.03, 0.25, skylineRise));
vec2 skylineRound = normalize(skylineBounce.xz + vec2(0.00001)) * 2.6;
float skylineTurn = atan(skylineBounce.x, skylineBounce.z) / 6.2831853 * ${horizonLayout.sectors.toFixed(1)};
float skylineSector = floor(skylineTurn);
float skylineCliff = mix(skylineRidgeAt(skylineSector + ${horizonLayout.sectors.toFixed(1)}), skylineRidgeAt(skylineSector + ${(horizonLayout.sectors + 1).toFixed(1)}), smoothstep(0.0, 1.0, skylineTurn - skylineSector));
float skylineRidge = max(${skylineDetail.ridge.toFixed(3)} + ${skylineDetail.relief.toFixed(3)} * skylineNoise(skylineRound + 5.0), skylineCliff + (skylineNoise(skylineRound * 3.0 + 2.0) - 0.5) * 0.04 * smoothstep(0.05, 0.3, skylineCliff));
float skylineHills = 1.0 - smoothstep(skylineRidge - 0.012, skylineRidge + 0.012, skylineRise);
skylineAbove = mix(skylineAbove, mix(skylineGround, skylineHorizon, 0.3 * (1.0 - smoothstep(0.1, 0.5, skylineCliff))), skylineHills);
vec3 skylineBelow = mix(skylineHorizon * 0.5, skylineGround, smoothstep(0.0, 0.3, -skylineRise));
vec3 skylineSeen = mix(skylineBelow, skylineAbove, smoothstep(-0.012, 0.012, skylineRise));
float skylineGlance = skylineFloor + (1.0 - skylineFloor) * pow(1.0 - clamp(dot(normal, skylineView), 0.0, 1.0), 5.0);
vec3 skylineLight = skylineSeen * skylineGlance * skylineStrength * skylineGain;
${skylineShade}
outgoingLight += skylineSettled(skylineLight, skylineShade);
}
#include <opaque_fragment>`,
      )
  }
  material.customProgramCacheKey = () => `${key}-skyline-ridged`
}
