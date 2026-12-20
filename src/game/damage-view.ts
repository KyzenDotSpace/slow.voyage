import * as THREE from 'three'
import {
  type CarDamage,
  type Corner,
  cornerOf,
  corners,
  type Dent,
  lampNames,
  lampState,
  onRim,
  type PaneName,
  type PartName,
  tyreFlat,
} from './damage'
import { type CubeBurst, type CubeSeat, cubeCount, scatter } from './glass-cubes'
import {
  type BodyShape,
  bumperSag,
  capRegion,
  LooseParts,
  type LoosePiece,
  lampRegion,
  mirrorGlass,
  mirrorRegion,
  partSide,
  type Region,
  type Triangle,
} from './loose-parts'
import type { VehicleModel } from './model'
import { worldZ } from './origin'
import { type Particles, particleKind } from './particles'
import type { CarPhysics } from './physics'
import { clamp } from './world'

export const wreckLook = {
  scuffs: 16,
  crush: 0.36,
  wrinkle: 0.35,
  sagFlat: 0.12,
  sagRim: 0.3,
  squash: 0.08,
  wobble: 0.8,
  toe: 0.45,
  flicker: 14,
  smokeRate: [10, 46],
  bikeSmoke: 0.3,
  sparkRate: 120,
  dragRate: 70,
} as const

export const crackLook = {
  stars: 3,
  lights: 3,
  reach: [0.14, 0.8],
  width: 0.0008,
  depth: 0.15,
  sharp: 10,
  spread: 0.45,
  sheen: 0.05,
  milk: 0.08,
  mist: 0.2,
  faint: 0.36,
  glow: 2.2,
  sun: 1.6,
  beam: 2.4,
  beamReach: 28,
  far: 2000,
  screenDepth: 1,
  inside: { lines: 0.4, crush: 0.6, haze: 0.08, beam: 0.3 },
} as const

const f = (value: number) => (Number.isInteger(value) ? `${value}.0` : String(value))

export type DamageMaterial = 'paint' | 'head' | 'tail' | 'glass'

export interface ScreenSpan {
  low: THREE.Vector3
  high: THREE.Vector3
  half: number
}

export interface GlintSource {
  position: THREE.Vector3
  level: number
}

interface Part {
  mesh: THREE.Mesh
  position: THREE.BufferAttribute
  normal: THREE.BufferAttribute | null
  rest: Float32Array
  restNormal: Float32Array | null
  toCar: THREE.Matrix4
  fromCar: THREE.Matrix4
  normalTo: THREE.Matrix3
  normalFrom: THREE.Matrix3
  box: THREE.Box3
  moved: boolean
}

interface WheelView {
  spin: THREE.Object3D
  pivot: THREE.Object3D
  corner: Corner
  tyres: { mesh: THREE.Object3D; shown: boolean }[]
}

export interface LampLevels {
  heads: [number, number]
  tails: [number, number]
}

const damageVaryings = `
varying vec3 damageSpot;
varying vec3 damageFace;`

const damageVertexCommon = `
uniform mat4 damageFrame;${damageVaryings}`

const damageCommon = `${damageVaryings}
uniform int scuffCount;
uniform vec4 scuffSpots[${wreckLook.scuffs}];
uniform vec4 scuffWays[${wreckLook.scuffs}];
uniform vec4 lampLevels;
uniform vec4 lampCracks;
uniform vec4 screenStars[${crackLook.stars}];
uniform vec4 screenOrigin;
uniform vec4 screenLean;
uniform vec4 crackEye;
uniform vec4 crackLights[${crackLook.lights}];
uniform float crackInside;
uniform float crackBeam;
float damageHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float damageNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(damageHash(i), damageHash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(damageHash(i + vec3(0.0, 1.0, 0.0)), damageHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(damageHash(i + vec3(0.0, 0.0, 1.0)), damageHash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(damageHash(i + vec3(0.0, 1.0, 1.0)), damageHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
vec2 damageScratch(vec3 spot) {
  float scuff = 0.0;
  float bare = 0.0;
  for (int i = 0; i < ${wreckLook.scuffs}; i++) {
    if (i >= scuffCount) break;
    vec4 at = scuffSpots[i];
    vec4 way = scuffWays[i];
    vec3 d = spot - at.xyz;
    vec3 along = vec3(way.x, 0.0, way.y);
    float run = dot(d, along);
    float off = length(d - along * run);
    float seed = float(i) * 7.31;
    float reach = length(vec2(run / at.w, off / (at.w * 0.42)));
    float edge = damageNoise(spot * 11.0 + seed) * 0.5;
    float mask = (1.0 - smoothstep(0.45, 1.0, reach + edge - 0.25)) * way.w;
    if (mask <= 0.0) continue;
    float lines = damageNoise(vec3(d.y * 190.0, run * 2.2, seed));
    float fine = smoothstep(0.6, 0.78, lines);
    float gouge = smoothstep(0.8, 0.9, damageNoise(vec3(d.y * 85.0, run * 1.3, seed + 3.0)));
    scuff = max(scuff, mask * (0.3 + 0.7 * fine));
    bare = max(bare, mask * gouge * smoothstep(0.35, 0.7, way.w));
  }
  return vec2(scuff, bare);
}
vec3 damagePaneNormal() {
  return vec3(0.0, screenLean.y, -screenLean.x);
}
vec2 damagePane(vec3 point) {
  vec3 d = point - screenOrigin.xyz;
  return vec2(d.x, d.y * screenLean.x + d.z * screenLean.y);
}
vec2 damageImage(vec3 light) {
  vec3 normal = damagePaneNormal();
  float eyeSide = dot(crackEye.xyz - screenOrigin.xyz, normal);
  float lightSide = dot(light - screenOrigin.xyz, normal);
  if (eyeSide * lightSide > 0.0) {
    light -= 2.0 * lightSide * normal;
    lightSide = -lightSide;
  }
  float span = eyeSide - lightSide;
  if (abs(span) < 1e-4) return vec2(1e4);
  return damagePane(mix(crackEye.xyz, light, eyeSide / span));
}
float damageLine(float gap, float width) {
  float pixel = fwidth(gap);
  float core = max(width, pixel * 0.35);
  return (1.0 - smoothstep(core, core + pixel * 1.2, gap)) * clamp(width / core + 0.35, 0.0, 1.0);
}
float damageStar(vec2 q, float amount, float seed, out vec2 tangent, out float haze, out float crush) {
  float r = length(q);
  float reach = mix(${f(crackLook.reach[0])}, ${f(crackLook.reach[1])}, amount);
  haze = (1.0 - smoothstep(0.0, reach * (0.22 + 0.2 * amount), r)) * (0.35 + 0.45 * amount);
  crush = 1.0 - smoothstep(0.003, 0.007 + 0.018 * amount, r + (damageNoise(vec3(q * 160.0, seed)) - 0.5) * 0.01);
  vec2 radial = r > 1e-5 ? q / r : vec2(1.0, 0.0);
  tangent = radial;
  if (r > reach) return 0.0;
  float turn = atan(q.y, q.x) / 6.2831853 + 0.5;
  float width = ${f(crackLook.width)} * (0.8 + 0.6 * amount);
  float spokes = 7.0 + floor(amount * 9.0 + damageHash(vec3(seed, 3.0, 1.0)) * 3.0);
  float wobble = (damageNoise(vec3(r * 7.0, turn * 5.0, seed)) - 0.5) * 0.5 + (damageNoise(vec3(r * 34.0, turn * 11.0, seed + 2.0)) - 0.5) * 0.14;
  float lane = turn * spokes + wobble;
  float id = floor(lane);
  float stretch = reach * mix(0.35, 1.0, damageHash(vec3(id, seed, 2.0)));
  float spoke = damageLine(abs(fract(lane) - 0.5) * r * 6.2831853 / spokes, width) * (1.0 - smoothstep(stretch * 0.7, stretch, r));
  float forks = spokes * 2.0;
  float fork = turn * forks + wobble * 1.7 + 0.5;
  float forkId = floor(fork);
  float forkStart = reach * mix(0.2, 0.55, damageHash(vec3(forkId, seed, 5.0)));
  float forkEnd = forkStart + reach * mix(0.12, 0.4, damageHash(vec3(forkId, seed, 6.0)));
  float branch = damageLine(abs(fract(fork) - 0.5) * r * 6.2831853 / forks, width * 0.75) * smoothstep(forkStart, forkStart + 0.012, r) * (1.0 - smoothstep(forkEnd - 0.03, forkEnd, r)) * step(0.5, damageHash(vec3(forkId, seed, 7.0)));
  float fine = 30.0 + floor(amount * 18.0);
  float hair = turn * fine + wobble * 2.3 + damageHash(vec3(seed, 8.0, 1.0));
  float hairId = floor(hair);
  float hairReach = reach * mix(0.06, 0.26, damageHash(vec3(hairId, seed, 11.0)));
  float hairline = damageLine(abs(fract(hair) - 0.5) * r * 6.2831853 / fine, width * 0.6) * (1.0 - smoothstep(hairReach * 0.6, hairReach, r));
  float rings = 1.0 + floor(amount * 2.2);
  float spacing = reach * 0.3 / rings;
  float ringAt = r / spacing + (damageNoise(vec3(turn * 16.0, seed, 4.0)) - 0.5) * 0.5;
  float ringId = floor(ringAt + 0.5);
  float ring = damageLine(abs(ringAt - ringId) * spacing, width * 0.7) * step(0.5, ringId) * step(ringId, rings) * step(0.62, damageHash(vec3(id, ringId, seed + 9.0))) * 0.8;
  float radialLine = max(max(spoke, branch), hairline);
  if (ring > radialLine) tangent = vec2(-radial.y, radial.x);
  return max(radialLine, ring);
}
vec4 damageCrack(vec3 spot, vec3 face) {
  if (screenOrigin.w <= 0.0) return vec4(0.0);
  vec3 normal = damagePaneNormal();
  if (abs(dot(spot - screenOrigin.xyz, normal)) > ${f(crackLook.depth)} || abs(dot(face, normal)) < 0.5) return vec4(0.0);
  vec2 here = damagePane(spot);
  float lines = 0.0;
  float haze = 0.0;
  float crush = 0.0;
  vec2 tangent = vec2(1.0, 0.0);
  for (int i = 0; i < ${crackLook.stars}; i++) {
    vec4 star = screenStars[i];
    if (star.w <= 0.0) continue;
    vec2 way;
    float mist;
    float core;
    float line = damageStar(here - damagePane(star.xyz), star.w, float(i) * 13.7 + 1.0, way, mist, core);
    if (line > lines) {
      lines = line;
      tangent = way;
    }
    haze = max(haze, mist);
    crush = max(crush, core);
  }
  float glint = 0.0;
  float scatter = 0.0;
  for (int i = 0; i < ${crackLook.lights}; i++) {
    vec4 light = crackLights[i];
    if (light.w <= 0.0) continue;
    vec2 off = here - damageImage(light.xyz);
    float apart = length(off);
    float across = 1.0 - abs(dot(tangent, off / max(apart, 1e-4)));
    glint += light.w * (pow(across, ${f(crackLook.sharp)}) * exp(-apart / ${f(crackLook.spread)}) + ${f(crackLook.sheen)} * across * across * exp(-apart / ${f(crackLook.spread * 3)}));
    scatter += light.w * exp(-apart / ${f(crackLook.spread * 2)});
  }
  return vec4(lines, haze, crush, lines * glint + crush * scatter * 0.6 + haze * scatter * ${f(crackLook.milk)});
}
float damageCrackle(vec3 spot, float amount) {
  if (amount <= 0.0) return 0.0;
  float vein = 1.0 - abs(damageNoise(spot * 38.0) * 2.0 - 1.0);
  float fine = 1.0 - abs(damageNoise(spot * 90.0 + 5.0) * 2.0 - 1.0);
  return max(smoothstep(0.9, 0.97, vein), smoothstep(0.93, 0.98, fine) * 0.7) * clamp(amount * 1.5, 0.0, 1.0);
}`

const damageVertex = `
damageSpot = (damageFrame * modelMatrix * vec4(transformed, 1.0)).xyz;
damageFace = normalize(mat3(damageFrame * modelMatrix) * objectNormal);`

const paintSurface = `
vec2 damageMarks = damageScratch(damageSpot);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.5, 0.48), damageMarks.x * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.67, 0.68), damageMarks.y);`

const lampSurface = (head: boolean) => `
float damageLeft = damageSpot.x < 0.0 ? 1.0 : 0.0;
float damageLevel = mix(${head ? 'lampLevels.y' : 'lampLevels.w'}, ${head ? 'lampLevels.x' : 'lampLevels.z'}, damageLeft);
float damageBroken = mix(${head ? 'lampCracks.y' : 'lampCracks.w'}, ${head ? 'lampCracks.x' : 'lampCracks.z'}, damageLeft);
float damageLines = damageCrackle(damageSpot, damageBroken);
totalEmissiveRadiance *= damageLevel;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.3, smoothstep(0.7, 1.0, damageBroken));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.86, 0.84), damageLines * 0.75);`

const glassSurface = `
vec4 damageCracks = damageCrack(damageSpot, damageFace);
vec3 damageSky = vec3(0.0);
#if NUM_HEMI_LIGHTS > 0
for (int i = 0; i < NUM_HEMI_LIGHTS; i++) damageSky += hemisphereLights[i].skyColor;
#endif
vec3 damageScatter = (damageSky + vec3(1.0, 0.94, 0.84) * crackBeam) * crackInside * (damageCracks.x * ${f(crackLook.inside.lines)} + damageCracks.z * ${f(crackLook.inside.crush)} + damageCracks.y * ${f(crackLook.inside.haze)});
float damageLit = clamp(damageCracks.w * 2.0 + dot(damageScatter, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.9), clamp(damageCracks.y * 0.5 + damageCracks.z * 0.75, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.17, 0.18), vec3(0.92, 0.94, 0.95), damageLit), damageCracks.x * 0.9);
diffuseColor.a = max(diffuseColor.a, clamp(damageCracks.y * ${f(crackLook.mist)} + damageCracks.x * (${f(crackLook.faint)} + damageLit * 0.75) + damageCracks.z * 0.45, 0.0, 0.96));`

const glassGlow = `
totalEmissiveRadiance += vec3(1.0, 0.97, 0.92) * damageCracks.w * ${f(crackLook.glow)} + damageScatter;`

const patched = new WeakSet<THREE.Material>()

export function patchDamage(
  material: THREE.Material,
  kind: DamageMaterial,
  uniforms: Record<string, THREE.IUniform>,
) {
  if (patched.has(material) || !(material instanceof THREE.MeshStandardMaterial)) return false
  patched.add(material)
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${damageVertexCommon}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${damageVertex}`)
    let fragment = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>${damageCommon}`,
    )
    if (kind === 'paint')
      fragment = fragment
        .replace('#include <color_fragment>', `#include <color_fragment>${paintSurface}`)
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.62, damageMarks.x * 0.8);
roughnessFactor = mix(roughnessFactor, 0.38, damageMarks.y);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.05, damageMarks.x * 0.7);
metalnessFactor = mix(metalnessFactor, 0.9, damageMarks.y);`,
        )
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= 1.0 - max(damageMarks.x, damageMarks.y);
#endif`,
        )
    else if (kind === 'glass')
      fragment = fragment
        .replace('#include <color_fragment>', `#include <color_fragment>${glassSurface}`)
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.5, damageCracks.y * 0.6 + damageCracks.z * 0.4);`,
        )
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${glassGlow}`)
    else
      fragment = fragment.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>${lampSurface(kind === 'head')}`,
      )
    shader.fragmentShader = fragment
  }
  material.customProgramCacheKey = () => `${key}-damage-${kind}`
  material.needsUpdate = true
  return true
}

const dentPoint = new THREE.Vector3()

export function dentField(
  dents: readonly Dent[],
  x: number,
  y: number,
  z: number,
  out: THREE.Vector3,
) {
  out.set(0, 0, 0)
  for (const dent of dents) {
    const dx = x - dent.x
    const dy = y - dent.y
    const dz = z - dent.z
    const reach = (dx * dx + dy * dy + dz * dz) / (dent.radius * dent.radius)
    if (reach >= 1) continue
    const fall = (1 - reach) * (1 - reach)
    const seed = dent.seed * 1.37
    const wrinkle =
      1 -
      wreckLook.wrinkle +
      wreckLook.wrinkle *
        Math.sin(x * 23 + seed) *
        Math.sin(y * 19 + seed * 1.7) *
        Math.sin(z * 21 + seed * 2.3) *
        2
    const push = dent.depth * fall * wrinkle
    out.x += dent.pushX * push
    out.y += dent.pushY * push
    out.z += dent.pushZ * push
  }
  const length = out.length()
  if (length > wreckLook.crush) out.multiplyScalar(wreckLook.crush / length)
  return out
}

function float32(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const copy = new Float32Array(attribute.count * 3)
  for (let index = 0; index < attribute.count; index++) {
    copy[index * 3] = attribute.getX(index)
    copy[index * 3 + 1] = attribute.getY(index)
    copy[index * 3 + 2] = attribute.getZ(index)
  }
  return new THREE.BufferAttribute(copy, 3)
}

export const paneShare = { side: 0.6, rear: 0.7, seatDrop: 0.42, cabin: 2.1, split: 1.05 }

function faceOf(triangle: Triangle) {
  return new THREE.Vector3()
    .subVectors(triangle.b, triangle.a)
    .cross(new THREE.Vector3().subVectors(triangle.c, triangle.a))
    .normalize()
}

export function paneRegion(
  pane: PaneName,
  model: VehicleModel,
  glass: readonly THREE.Mesh[],
  mirror: number | null,
): Region {
  if (pane === 'rear') {
    let tail = Number.NEGATIVE_INFINITY
    model.group.updateMatrixWorld(true)
    const inverse = model.group.matrixWorld.clone().invert()
    const point = new THREE.Vector3()
    for (const mesh of glass) {
      const position = (mesh.geometry as THREE.BufferGeometry).getAttribute('position')
      if (!position) continue
      const toCar = inverse.clone().multiply(mesh.matrixWorld)
      for (let index = 0; index < position.count; index++)
        tail = Math.max(tail, point.fromBufferAttribute(position, index).applyMatrix4(toCar).z)
    }
    return (triangle) => {
      const face = faceOf(triangle)
      return (
        triangle.material.userData.glass === true &&
        Math.abs(face.z) > 0.3 &&
        face.z * face.y > 0 &&
        triangle.centre.z > tail - 0.9
      )
    }
  }
  const side = pane.endsWith('Left') ? -1 : 1
  const front = pane.startsWith('sideFront')
  const split = -((mirror ?? 0.3) - paneShare.split)
  return (triangle) => {
    const face = faceOf(triangle)
    return (
      triangle.material.userData.glass === true &&
      Math.abs(face.x) > 0.55 &&
      triangle.centre.x * side > 0 &&
      (front ? triangle.centre.z <= split : triangle.centre.z > split)
    )
  }
}

interface ScreenUniforms {
  screenStars: { value: THREE.Vector4[] }
  screenOrigin: { value: THREE.Vector4 }
  screenLean: { value: THREE.Vector4 }
}

function lay(uniforms: ScreenUniforms, span: ScreenSpan, damage: CarDamage) {
  const { low, high, half } = span
  const rise = high.y - low.y
  const back = high.z - low.z
  const tall = Math.hypot(rise, back) || 1
  uniforms.screenLean.value.set(rise / tall, back / tall, tall, 0)
  uniforms.screenOrigin.value.set(0, (low.y + high.y) / 2, (low.z + high.z) / 2, half)
  for (const [index, slot] of uniforms.screenStars.value.entries()) {
    const star = damage.screen.stars[index]
    if (!star) slot.w = 0
    else slot.set(star.x * half, low.y + rise * star.up, low.z + back * star.up, star.amount)
  }
}

function shownWithin(object: THREE.Object3D, root: THREE.Object3D) {
  let node: THREE.Object3D | null = object
  while (node && node !== root) {
    if (!node.visible) return false
    node = node.parent
  }
  return true
}

function within(object: THREE.Object3D, roots: ReadonlySet<THREE.Object3D>) {
  let node: THREE.Object3D | null = object
  while (node) {
    if (roots.has(node)) return true
    node = node.parent
  }
  return false
}

function blinkNoise(value: number) {
  const x = Math.sin(value * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export function lampLevel(health: number, seconds: number, index: number) {
  const state = lampState(health)
  if (state === 'broken') return 0
  if (state === 'intact') return 1
  const tick = Math.floor(seconds * wreckLook.flicker)
  const dropout = blinkNoise(tick + index * 17.3) < 0.28 + (1 - health) * 0.5
  return dropout ? 0.08 : 0.7 + 0.3 * blinkNoise(tick * 0.37 + index)
}

export class DamageView {
  uniforms = {
    damageFrame: { value: new THREE.Matrix4() },
    scuffCount: { value: 0 },
    scuffSpots: { value: Array.from({ length: wreckLook.scuffs }, () => new THREE.Vector4()) },
    scuffWays: { value: Array.from({ length: wreckLook.scuffs }, () => new THREE.Vector4()) },
    lampLevels: { value: new THREE.Vector4(1, 1, 1, 1) },
    lampCracks: { value: new THREE.Vector4() },
    screenStars: {
      value: Array.from({ length: crackLook.stars }, () => new THREE.Vector4()),
    },
    screenOrigin: { value: new THREE.Vector4() },
    screenLean: { value: new THREE.Vector4(0, 1, 0, 0) },
    crackEye: { value: new THREE.Vector4() },
    crackInside: { value: 0 },
    crackBeam: { value: 0 },
    crackLights: {
      value: Array.from({ length: crackLook.lights }, () => new THREE.Vector4()),
    },
  }
  cabin = {
    crackInside: { value: 1 },
    screenStars: {
      value: Array.from({ length: crackLook.stars }, () => new THREE.Vector4()),
    },
    screenOrigin: { value: new THREE.Vector4() },
    screenLean: { value: new THREE.Vector4(0, 1, 0, 0) },
  }
  levels: LampLevels = { heads: [1, 1], tails: [1, 1] }
  private model: VehicleModel | null = null
  private parts: Part[] | null = null
  private bodyVersion = -1
  private wheels: WheelView[] = []
  private spans: { shell: ScreenSpan; cabin: ScreenSpan } | null = null
  private deformable = true
  private loose = new LooseParts()
  private shape: BodyShape | null = null
  private bumpers: Record<Corner, number> = {
    frontLeft: 0,
    frontRight: 0,
    rearLeft: 0,
    rearRight: 0,
  }
  private smokeCarry = 0
  private sparkCarry = new Float32Array(4)
  private dragCarry = new Float32Array(4)
  private steam = new THREE.Color('#e7e9ea')
  private soot = new THREE.Color('#3a3a39')
  private smokeTone = new THREE.Color()
  private ember = new THREE.Color(14, 6.5, 2)
  private emberTone = new THREE.Color()
  private wheelRadius = 0.33
  private track = 1.55
  private wheelbase = 2.7
  private engineSpot = new THREE.Vector3(0, 0.9, -1.6)

  attach(
    model: VehicleModel,
    shape: { wheelRadius: number; track: number; wheelbase: number; engineRear: boolean },
    deformable: boolean,
  ) {
    if (this.model && this.model !== model) this.restore()
    this.loose.forget()
    this.model = model
    this.parts = null
    this.shape = null
    this.spans = null
    this.bodyVersion = -1
    this.deformable = deformable
    this.wheelRadius = shape.wheelRadius
    this.track = shape.track
    this.wheelbase = shape.wheelbase
    const lamp = model.headlightPositions[0] ?? [0, 0.7, -2]
    const tail = model.tailLightPositions?.[0]
    this.engineSpot.set(
      0,
      shape.engineRear ? (tail?.[1] ?? lamp[1]) + 0.22 : lamp[1] + 0.2,
      shape.engineRear ? (tail?.[2] ?? -lamp[2]) - 0.7 : lamp[2] + 0.55,
    )
    this.patch(model)
    this.findWheels(model)
  }

  private patch(model: VehicleModel) {
    const uniforms = this.uniforms as unknown as Record<string, THREE.IUniform>
    const cabin = { ...uniforms, ...this.cabin } as unknown as Record<string, THREE.IUniform>
    const inside = new Set<THREE.Object3D>([model.firstPerson])
    const named = model as unknown as { lights?: THREE.Material; brake?: THREE.Material }
    patchDamage(model.body, 'paint', uniforms)
    if (named.lights) patchDamage(named.lights, 'head', uniforms)
    if (named.brake) patchDamage(named.brake, 'tail', uniforms)
    model.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        if (material === model.body) continue
        if (material.userData.glass)
          patchDamage(material, 'glass', within(object, inside) ? cabin : uniforms)
        else if (/headlight/i.test(object.name)) patchDamage(material, 'head', uniforms)
        else if (/tail|stop|brake/i.test(object.name)) patchDamage(material, 'tail', uniforms)
      }
    })
  }

  private findWheels(model: VehicleModel) {
    this.wheels = []
    for (const spin of model.wheels) {
      const pivot = spin.parent
      if (!pivot) continue
      const tyres: WheelView['tyres'] = []
      spin.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return
        if (object.material.name === 'tyre') tyres.push({ mesh: object, shown: object.visible })
      })
      const front = pivot.position.z < 0
      const right = pivot.position.x > 0
      this.wheels.push({
        spin,
        pivot,
        corner: front ? (right ? 'frontRight' : 'frontLeft') : right ? 'rearRight' : 'rearLeft',
        tyres,
      })
    }
  }

  private prepare(model: VehicleModel) {
    const root = model.exterior ?? model.group
    model.group.updateMatrixWorld(true)
    const inverse = model.group.matrixWorld.clone().invert()
    const skip = new Set<THREE.Object3D>()
    for (const spin of model.wheels) {
      skip.add(spin)
      if (spin.parent && spin.parent !== root) skip.add(spin.parent)
    }
    const named = model as unknown as { cabinSteering?: THREE.Object3D }
    if (named.cabinSteering) skip.add(named.cabinSteering)
    const parts: Part[] = []
    root.traverse((object) => {
      if (
        !(object instanceof THREE.Mesh) ||
        object instanceof THREE.InstancedMesh ||
        object instanceof THREE.SkinnedMesh ||
        within(object, skip) ||
        !shownWithin(object, root)
      )
        return
      const source = object.geometry as THREE.BufferGeometry
      const sourcePosition = source.getAttribute('position')
      if (sourcePosition?.itemSize !== 3) return
      const geometry = source.clone()
      const position = float32(sourcePosition)
      geometry.setAttribute('position', position)
      const sourceNormal = source.getAttribute('normal')
      const normal = sourceNormal ? float32(sourceNormal) : null
      if (normal) geometry.setAttribute('normal', normal)
      object.geometry = geometry
      const toCar = inverse.clone().multiply(object.matrixWorld)
      const fromCar = toCar.clone().invert()
      geometry.computeBoundingBox()
      const box = (geometry.boundingBox ?? new THREE.Box3()).clone().applyMatrix4(toCar)
      parts.push({
        mesh: object,
        position,
        normal,
        rest: new Float32Array(position.array as Float32Array),
        restNormal: normal ? new Float32Array(normal.array as Float32Array) : null,
        toCar,
        fromCar,
        normalTo: new THREE.Matrix3().getNormalMatrix(toCar),
        normalFrom: new THREE.Matrix3().getNormalMatrix(fromCar),
        box,
        moved: false,
      })
    })
    return parts
  }

  private placeStars(model: VehicleModel, damage: CarDamage) {
    if (damage.screen.stars.length === 0) {
      this.uniforms.screenOrigin.value.w = 0
      this.cabin.screenOrigin.value.w = 0
      return
    }
    this.spans ??= {
      shell: this.findScreen(model, model.exterior ?? model.group),
      cabin: this.findScreen(model, model.firstPerson),
    }
    lay(this.uniforms, this.spans.shell, damage)
    lay(this.cabin, this.spans.cabin, damage)
  }

  shine(eye: THREE.Vector3, sources: readonly GlintSource[]) {
    const frame = this.uniforms.damageFrame.value
    this.uniforms.crackEye.value.set(eye.x, eye.y, eye.z, 1).applyMatrix4(frame)
    for (const [index, slot] of this.uniforms.crackLights.value.entries()) {
      const source = sources[index]
      if (!source || source.level <= 0) {
        slot.w = 0
        continue
      }
      slot.set(source.position.x, source.position.y, source.position.z, 1).applyMatrix4(frame)
      slot.w = source.level
    }
  }

  findScreen(model: VehicleModel, shell: THREE.Object3D): ScreenSpan {
    model.group.updateMatrixWorld(true)
    const inverse = model.group.matrixWorld.clone().invert()
    const facing = new THREE.Vector3()
    const points: THREE.Vector3[] = []
    shell.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return
      if (!object.material.userData.glass || !shownWithin(object, shell)) return
      const geometry = object.geometry as THREE.BufferGeometry
      const position = geometry.getAttribute('position')
      const normal = geometry.getAttribute('normal')
      if (!position || !normal) return
      const toCar = inverse.clone().multiply(object.matrixWorld)
      const turn = new THREE.Matrix3().getNormalMatrix(toCar)
      for (let index = 0; index < position.count; index++) {
        facing.fromBufferAttribute(normal, index).applyMatrix3(turn).normalize()
        if (Math.abs(facing.z) < 0.3 || Math.abs(facing.y) < 0.15 || facing.z * facing.y > 0)
          continue
        points.push(new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(toCar))
      }
    })
    const nose = Math.min(...points.map((point) => point.z))
    const low = new THREE.Vector3(0, Number.POSITIVE_INFINITY, 0)
    const high = new THREE.Vector3(0, Number.NEGATIVE_INFINITY, 0)
    let half = 0
    for (const point of points) {
      if (point.z > nose + crackLook.screenDepth) continue
      if (point.y < low.y) low.set(0, point.y, point.z)
      if (point.y > high.y) high.set(0, point.y, point.z)
      half = Math.max(half, Math.abs(point.x))
    }
    if (high.y > low.y) return { low, high, half }
    const lamp = model.headlightPositions[0] ?? [0, 0.7, -2]
    return {
      low: new THREE.Vector3(0, lamp[1] + 0.25, lamp[2] + 1.2),
      high: new THREE.Vector3(0, lamp[1] + 0.75, lamp[2] + 1.9),
      half: Math.abs(lamp[0]) + 0.1,
    }
  }

  private bodyShape(model: VehicleModel, parts: readonly Part[]): BodyShape {
    const box = new THREE.Box3()
    for (const part of parts) box.union(part.box)
    const front = -box.min.z
    const rear = box.max.z
    const halfWidth = Math.max(-box.min.x, box.max.x)
    const head = model.headlightPositions[0]?.[1] ?? 0.7
    const tail = model.tailLightPositions?.[0]?.[1] ?? head
    let floor = Number.POSITIVE_INFINITY
    const point = new THREE.Vector3()
    for (const part of parts)
      for (let at = 0; at < part.rest.length; at += 3) {
        point
          .set(part.rest[at] ?? 0, part.rest[at + 1] ?? 0, part.rest[at + 2] ?? 0)
          .applyMatrix4(part.toCar)
        const s = -point.z
        const end = s > 0 ? front : rear
        if (Math.abs(s) < end - 0.35 || Math.abs(point.x) < halfWidth * 0.6) continue
        floor = Math.min(floor, point.y)
      }
    return {
      front,
      rear,
      halfWidth,
      headTop: head - 0.06,
      tailTop: tail - 0.06,
      floor: Number.isFinite(floor) ? Math.max(0.05, floor) : 0.2,
    }
  }

  private field(dents: readonly Dent[], x: number, y: number, z: number, out: THREE.Vector3) {
    dentField(dents, x, y, z, out)
    if (this.shape) bumperSag(this.bumpers, this.shape, x, y, z, out)
    return out
  }

  private sagging(box: THREE.Box3) {
    const shape = this.shape
    if (!shape) return false
    return corners.some((corner) => {
      if (this.bumpers[corner] <= 0) return false
      const front = corner.startsWith('front')
      const side = corner.endsWith('Right') ? 1 : -1
      const z = front ? -shape.front : shape.rear
      const reach = 0.7
      return (
        box.max.y > 0 &&
        box.min.y < (front ? shape.headTop : shape.tailTop) + 0.05 &&
        (front ? box.min.z < z + reach : box.max.z > z - reach) &&
        (side > 0 ? box.max.x > 0 : box.min.x < 0)
      )
    })
  }

  private deform(model: VehicleModel, damage: CarDamage) {
    const dents = damage.dents
    const hanging = corners.some((corner) => damage.bumpers[corner] > 0)
    if (!dents.length && !hanging && !this.parts) return
    this.parts ??= this.prepare(model)
    this.shape ??= this.bodyShape(model, this.parts)
    for (const corner of corners) this.bumpers[corner] = damage.bumpers[corner]
    const local = new THREE.Vector3()
    const car = new THREE.Vector3()
    const shift = new THREE.Vector3()
    const ahead = new THREE.Vector3()
    const facing = new THREE.Vector3()
    const lean = new THREE.Vector3()
    const step = 0.01
    const sphere = new THREE.Sphere()
    for (const part of this.parts) {
      const touched =
        this.sagging(part.box) ||
        dents.some((dent) => {
          sphere.set(dentPoint.set(dent.x, dent.y, dent.z), dent.radius)
          return part.box.intersectsSphere(sphere)
        })
      const positions = part.position.array as Float32Array
      const normals = part.normal?.array as Float32Array | undefined
      if (!touched) {
        if (part.moved) {
          positions.set(part.rest)
          if (normals && part.restNormal) normals.set(part.restNormal)
          part.position.needsUpdate = true
          if (part.normal) part.normal.needsUpdate = true
          part.moved = false
        }
        continue
      }
      for (let index = 0; index < part.position.count; index++) {
        const at = index * 3
        local.set(part.rest[at] ?? 0, part.rest[at + 1] ?? 0, part.rest[at + 2] ?? 0)
        car.copy(local).applyMatrix4(part.toCar)
        this.field(dents, car.x, car.y, car.z, shift)
        if (shift.lengthSq() === 0) {
          positions[at] = local.x
          positions[at + 1] = local.y
          positions[at + 2] = local.z
          if (normals && part.restNormal) {
            normals[at] = part.restNormal[at] ?? 0
            normals[at + 1] = part.restNormal[at + 1] ?? 0
            normals[at + 2] = part.restNormal[at + 2] ?? 1
          }
          continue
        }
        if (normals && part.restNormal) {
          facing
            .set(
              part.restNormal[at] ?? 0,
              part.restNormal[at + 1] ?? 0,
              part.restNormal[at + 2] ?? 1,
            )
            .applyMatrix3(part.normalTo)
            .normalize()
          const base = shift.dot(facing)
          this.field(dents, car.x + step, car.y, car.z, ahead)
          lean.x = (ahead.dot(facing) - base) / step
          this.field(dents, car.x, car.y + step, car.z, ahead)
          lean.y = (ahead.dot(facing) - base) / step
          this.field(dents, car.x, car.y, car.z + step, ahead)
          lean.z = (ahead.dot(facing) - base) / step
          lean.addScaledVector(facing, -lean.dot(facing))
          if (lean.length() > 1.5) lean.setLength(1.5)
          facing.sub(lean).normalize().applyMatrix3(part.normalFrom).normalize()
          normals[at] = facing.x
          normals[at + 1] = facing.y
          normals[at + 2] = facing.z
        }
        car.add(shift).applyMatrix4(part.fromCar)
        positions[at] = car.x
        positions[at + 1] = car.y
        positions[at + 2] = car.z
      }
      part.position.needsUpdate = true
      if (part.normal) part.normal.needsUpdate = true
      part.moved = true
    }
  }

  private restore() {
    if (this.parts)
      for (const part of this.parts) {
        if (!part.moved) continue
        ;(part.position.array as Float32Array).set(part.rest)
        if (part.normal && part.restNormal) (part.normal.array as Float32Array).set(part.restNormal)
        part.position.needsUpdate = true
        if (part.normal) part.normal.needsUpdate = true
        part.moved = false
      }
    for (const wheel of this.wheels) {
      wheel.pivot.rotation.z = 0
      wheel.pivot.scale.y = 1
      for (const tyre of wheel.tyres) tyre.mesh.visible = tyre.shown
    }
  }

  update(
    damage: CarDamage,
    physics: CarPhysics,
    seconds: number,
    dt: number,
    particles: Particles | null,
  ) {
    const model = this.model
    if (!model) return this.levels
    if (damage.bodyVersion !== this.bodyVersion) {
      this.bodyVersion = damage.bodyVersion
      if (this.deformable) this.deform(model, damage)
      if (!damage.lost.size && !damage.panes.size && this.loose.cut) this.loose.restore()
      for (const [part, name] of [
        ['mirrorLeft', 'wing-mirror-left'],
        ['mirrorRight', 'wing-mirror-right'],
      ] as const) {
        const housing = model.firstPerson.getObjectByName(name)
        if (housing) housing.visible = !damage.lost.has(part)
      }
    }
    const spots = this.uniforms.scuffSpots.value
    const ways = this.uniforms.scuffWays.value
    const count = Math.min(damage.scuffs.length, wreckLook.scuffs)
    for (let index = 0; index < count; index++) {
      const scuff = damage.scuffs[index]
      if (!scuff) continue
      spots[index]?.set(scuff.x, scuff.y, scuff.z, scuff.radius)
      ways[index]?.set(scuff.alongX, scuff.alongZ, 0, scuff.strength)
    }
    this.uniforms.scuffCount.value = count
    const levels = this.levels
    const lamps = lampNames.map((lamp, index) => lampLevel(damage.lamps[lamp], seconds, index))
    levels.heads[0] = lamps[0] ?? 1
    levels.heads[1] = lamps[1] ?? 1
    levels.tails[0] = lamps[2] ?? 1
    levels.tails[1] = lamps[3] ?? 1
    this.uniforms.lampLevels.value.set(
      levels.heads[0],
      levels.heads[1],
      levels.tails[0],
      levels.tails[1],
    )
    this.uniforms.lampCracks.value.set(
      1 - damage.lamps.headLeft,
      1 - damage.lamps.headRight,
      1 - damage.lamps.tailLeft,
      1 - damage.lamps.tailRight,
    )
    this.placeStars(model, damage)
    const drops: Record<Corner, number> = { frontLeft: 0, frontRight: 0, rearLeft: 0, rearRight: 0 }
    for (const wheel of this.wheels) {
      const tyre = damage.tyres[wheel.corner]
      const side = wheel.corner.endsWith('Right') ? 1 : -1
      const turn = wheel.spin.rotation.x
      const bend = tyre.bend
      wheel.pivot.rotation.y +=
        bend * (-side * wreckLook.toe + Math.cos(turn) * wreckLook.wobble * 0.5)
      wheel.pivot.rotation.z = bend * wreckLook.wobble * Math.sin(turn)
      const rim = onRim(tyre)
      const soft = 1 - tyre.pressure
      wheel.pivot.scale.y = rim ? 1 : 1 - soft * wreckLook.squash
      for (const part of wheel.tyres) part.mesh.visible = part.shown && !rim
      drops[wheel.corner] = Math.max(
        drops[wheel.corner],
        this.wheelRadius * (rim ? wreckLook.sagRim : soft * wreckLook.sagFlat),
      )
    }
    const left = (drops.frontLeft + drops.rearLeft) / 2
    const right = (drops.frontRight + drops.rearRight) / 2
    const front = (drops.frontLeft + drops.frontRight) / 2
    const rear = (drops.rearLeft + drops.rearRight) / 2
    if (left + right > 0) {
      model.group.position.y -= (left + right) / 2
      model.group.rotation.z -= (right - left) / Math.max(0.5, this.track)
      model.group.rotation.x -= (front - rear) / Math.max(1, this.wheelbase)
    }
    model.group.updateMatrixWorld()
    this.uniforms.damageFrame.value.copy(model.group.matrixWorld).invert()
    if (particles && dt > 0) {
      this.smoke(damage, physics, seconds, dt, particles)
      this.sparks(damage, physics, seconds, dt, particles)
    }
    return levels
  }

  detach(part: PartName): LoosePiece | null {
    const model = this.model
    if (!model) return null
    const root = model.exterior ?? model.group
    const side = partSide(part)
    const spins = new Set<THREE.Object3D>(model.wheels)
    if (part.startsWith('cap')) {
      const corner = (part.slice(3, 4).toLowerCase() + part.slice(4)) as Corner
      const wheel = this.wheels.find((entry) => entry.corner === corner)
      if (!wheel) return null
      model.group.updateMatrixWorld(true)
      const axle = wheel.spin
        .getWorldPosition(new THREE.Vector3())
        .applyMatrix4(model.group.matrixWorld.clone().invert())
      return this.cut(
        model,
        this.meshes(wheel.spin, new Set()),
        capRegion(axle, side, this.wheelRadius),
        true,
      )
    }
    const body = this.meshes(root, spins)
    if (part.startsWith('mirror')) {
      const region = mirrorRegion(body, model.group, side, this.track / 2)
      return region ? this.cut(model, body, region, false) : null
    }
    const head = part.startsWith('lampHead')
    const lamps = body.filter((mesh) =>
      head ? /headlight/i.test(mesh.name) : /tail|stop|brake/i.test(mesh.name),
    )
    const spots = (head ? model.headlightPositions : model.tailLightPositions) ?? []
    const spot = spots.find(([x]) => x * side > 0)
    if (!spot) return null
    const piece = this.cut(model, lamps, lampRegion(new THREE.Vector3(...spot), side), false)
    if (piece)
      piece.object.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return
        const dark = object.material.clone()
        if (dark instanceof THREE.MeshStandardMaterial) {
          dark.emissive.set(0x000000)
          dark.emissiveIntensity = 0
        }
        object.material = dark
        object.userData.ownMaterial = true
      })
    return piece
  }

  get frame() {
    return this.model?.group.matrixWorld ?? null
  }

  shatter(pane: PaneName): CubeBurst | null {
    const model = this.model
    if (!model) return null
    const shell = model.exterior ?? model.group
    const glass = this.meshes(shell, new Set<THREE.Object3D>(model.wheels)).filter(
      (mesh) => !Array.isArray(mesh.material) && mesh.material.userData.glass === true,
    )
    const region = paneRegion(pane, model, glass, this.mirrorSpot())
    const triangles: THREE.Triangle[] = []
    const piece = this.cut(
      model,
      glass,
      (triangle) => {
        if (!region(triangle)) return false
        triangles.push(
          new THREE.Triangle(triangle.a.clone(), triangle.b.clone(), triangle.c.clone()),
        )
        return true
      },
      false,
    )
    for (const geometry of piece?.geometries ?? []) geometry.dispose()
    if (!triangles.length) return null
    const area = triangles.reduce((sum, triangle) => sum + triangle.getArea(), 0) / 2
    const side = pane === 'rear' ? 0 : pane.endsWith('Left') ? -1 : 1
    const inward =
      pane === 'rear'
        ? new THREE.Vector3(0, -0.3, -1).normalize()
        : new THREE.Vector3(-side, -0.25, 0).normalize()
    return {
      points: scatter(triangles, cubeCount(area)),
      inward,
      share: pane === 'rear' ? paneShare.rear : paneShare.side,
    }
  }

  seat(model: VehicleModel): CubeSeat {
    const span = this.findScreen(model, model.exterior ?? model.group)
    return {
      floor: span.low.y - paneShare.seatDrop,
      halfWidth: this.track / 2 - 0.15,
      front: -span.low.z - 0.25,
      rear: span.low.z + paneShare.cabin,
    }
  }

  mirrorSpot() {
    const model = this.model
    if (!model) return null
    const body = this.meshes(model.exterior ?? model.group, new Set<THREE.Object3D>(model.wheels))
    const glass = mirrorGlass(body, model.group, 1, this.track / 2)
    return glass ? -glass.getCenter(new THREE.Vector3()).z : null
  }

  private meshes(root: THREE.Object3D, skip: ReadonlySet<THREE.Object3D>) {
    const found: THREE.Mesh[] = []
    root.traverse((object) => {
      if (
        !(object instanceof THREE.Mesh) ||
        object instanceof THREE.InstancedMesh ||
        object instanceof THREE.SkinnedMesh ||
        within(object, skip) ||
        !shownWithin(object, root)
      )
        return
      found.push(object)
    })
    return found
  }

  private cut(model: VehicleModel, meshes: readonly THREE.Mesh[], region: Region, owned: boolean) {
    return this.loose.detach(model.group, meshes, region, owned)
  }

  drag(
    damage: CarDamage,
    physics: CarPhysics,
    seconds: number,
    dt: number,
    particles: Particles | null,
  ) {
    const pace = Math.hypot(physics.speed, physics.lateralSpeed)
    const { footprint } = damage.chassis
    const cos = Math.cos(physics.yaw)
    const sin = Math.sin(physics.yaw)
    const moveX = -sin * physics.speed + cos * physics.lateralSpeed
    const moveS = cos * physics.speed + sin * physics.lateralSpeed
    let level = 0
    for (const [index, corner] of corners.entries()) {
      if (!damage.bumperTouching(corner) || pace < 1.5) {
        this.dragCarry[index] = 0
        continue
      }
      const front = corner.startsWith('front')
      const side = corner.endsWith('Right') ? 1 : -1
      const wheel = physics.suspension.wheels.find(
        (entry) => entry.front === front && Math.sign(entry.localX) === side,
      )
      if (!wheel?.contact) continue
      const road = wheel.onRoad ? 1 : 0.3
      level = Math.max(level, road * Math.min(1, pace / 18))
      if (!particles || dt <= 0 || !wheel.onRoad) continue
      const localX = side * footprint.halfWidth * 0.86
      const localS = front ? footprint.front * 0.96 : -footprint.rear * 0.96
      const x = physics.x + localX * cos - localS * sin
      const s = physics.s + localX * sin + localS * cos
      let carry =
        (this.dragCarry[index] ?? 0) +
        (wreckLook.dragRate + pace * 4) * Math.max(0.6, particles.rate) * dt
      while (carry >= 1) {
        carry -= 1
        const r1 = Math.random() - 0.5
        const r2 = Math.random() - 0.5
        const r3 = Math.random()
        this.emberTone.copy(this.ember).multiplyScalar(0.7 + r3 * 0.9)
        particles.emit(
          particleKind.spark,
          x + r1 * 0.2,
          wheel.ground + 0.03,
          worldZ(s) + r2 * 0.2,
          moveX * (0.15 + r3 * 0.35) + r1 * 2.2,
          0.4 + Math.random() * 1.8,
          -(moveS * (0.15 + r3 * 0.35)) + r2 * 2.2,
          0.1 + Math.random() * 0.18,
          0.007 + r3 * 0.007,
          0,
          wheel.ground + 0.02,
          this.emberTone,
          1,
          seconds,
        )
      }
      this.dragCarry[index] = carry
    }
    return level
  }

  private smoke(
    damage: CarDamage,
    physics: CarPhysics,
    seconds: number,
    dt: number,
    particles: Particles,
  ) {
    const heavy = damage.smoke()
    if (heavy <= 0) {
      this.smokeCarry = 0
      return
    }
    const [lightest, thickest] = wreckLook.smokeRate
    const scale = this.deformable ? 1 : wreckLook.bikeSmoke
    this.smokeCarry +=
      (lightest + (thickest - lightest) * heavy) * scale * Math.max(0.5, particles.rate) * dt
    const cos = Math.cos(physics.yaw)
    const sin = Math.sin(physics.yaw)
    const spot = this.engineSpot
    const x = physics.x + spot.x * cos + spot.z * sin
    const z = worldZ(physics.s) - spot.x * sin + spot.z * cos
    const moveX = -Math.sin(physics.yaw) * physics.speed
    const moveZ = -Math.cos(physics.yaw) * physics.speed
    this.smokeTone.copy(this.steam).lerp(this.soot, clamp(heavy * 1.2 - 0.2, 0, 1))
    while (this.smokeCarry >= 1) {
      this.smokeCarry -= 1
      const r1 = Math.random() - 0.5
      const r2 = Math.random() - 0.5
      const r3 = Math.random()
      particles.emit(
        particleKind.smoke,
        x + r1 * 0.5,
        physics.y + spot.y,
        z + r2 * 0.5,
        moveX * 0.55 + r1 * 0.6,
        (0.7 + r3 * 0.9) * scale,
        moveZ * 0.55 + r2 * 0.6,
        (1.8 + r3 * 1.6 + heavy) * Math.sqrt(scale),
        (0.35 + heavy * 0.25) * Math.sqrt(scale),
        (1.6 + heavy * 1.4) * scale,
        physics.y + spot.y - 0.1,
        this.smokeTone,
        0.22 + heavy * 0.38,
        seconds,
      )
    }
  }

  private sparks(
    damage: CarDamage,
    physics: CarPhysics,
    seconds: number,
    dt: number,
    particles: Particles,
  ) {
    const pace = Math.hypot(physics.speed, physics.lateralSpeed)
    const moveX =
      -Math.sin(physics.yaw) * physics.speed + Math.cos(physics.yaw) * physics.lateralSpeed
    const moveZ =
      -Math.cos(physics.yaw) * physics.speed - Math.sin(physics.yaw) * physics.lateralSpeed
    for (const wheel of physics.suspension.wheels) {
      const corner = cornerOf(wheel.front, wheel.localX)
      const index = corners.indexOf(corner)
      const tyre = damage.tyres[corner]
      if (!onRim(tyre) || !wheel.contact || pace < 2) {
        this.sparkCarry[index] = 0
        continue
      }
      let carry =
        (this.sparkCarry[index] ?? 0) +
        (wreckLook.sparkRate + pace * 6) *
          (wheel.onRoad ? 1 : 0.15) *
          Math.max(0.6, particles.rate) *
          dt
      const out = Math.sign(wheel.localX)
      while (carry >= 1) {
        carry -= 1
        const r1 = Math.random() - 0.5
        const r2 = Math.random() - 0.5
        const r3 = Math.random()
        this.emberTone.copy(this.ember).multiplyScalar(0.9 + r3 * 0.9)
        particles.emit(
          particleKind.spark,
          wheel.x + r1 * 0.15,
          wheel.ground + 0.04,
          worldZ(wheel.s) + r2 * 0.15,
          moveX * (0.2 + r3 * 0.4) + Math.cos(physics.yaw) * out * r3 * 1.5 + r1 * 2.5,
          0.6 + Math.random() * 2.4,
          moveZ * (0.2 + r3 * 0.4) - Math.sin(physics.yaw) * out * r3 * 1.5 + r2 * 2.5,
          0.12 + Math.random() * 0.2,
          0.008 + r3 * 0.008,
          0,
          wheel.ground + 0.02,
          this.emberTone,
          1,
          seconds,
        )
      }
      this.sparkCarry[index] = carry
    }
  }

  tyreSound(damage: CarDamage, physics: CarPhysics) {
    let rim = 0
    let flat = 0
    let leak = 0
    for (const corner of corners) {
      const tyre = damage.tyres[corner]
      if (onRim(tyre)) rim = 1
      else if (tyreFlat(tyre)) flat = Math.max(flat, 1)
      else if (tyre.leak > 0) {
        leak = 1
        flat = Math.max(flat, (1 - tyre.pressure) * 0.6)
      }
    }
    const pace = Math.abs(physics.speed)
    return {
      rim,
      flat,
      leak,
      pace,
      revolutions: pace / (2 * Math.PI * this.wheelRadius),
    }
  }
}
