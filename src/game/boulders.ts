import * as THREE from 'three'
import { BufferSwap, originAhead } from './buffer-swap'
import type { ObstacleMaterial, Trunk } from './collision'
import { drawRank, rankObject } from './draw-order'
import { litPlant } from './dry-leaves'
import { fault, latticeValue } from './field'
import { type Landscape, landscapeProfiles } from './landscapes'
import { skipSun } from './leaf-light'
import {
  bestSteps,
  breath,
  coarseCopy,
  leanFocal,
  leanSteps,
  type PlantStep,
  shapeStep,
} from './lean-plants'
import { lightened, simplifierReady } from './light-model'
import { moorKind } from './moor'
import { nextOrigin } from './origin'
import { RoadPose, roadDistance, roadPoint } from './road'
import { clearOfRoad, stoneReach } from './road-clearance'
import {
  type FloraGroup,
  type Footing,
  type PlantGrade,
  type RoadsideKind,
  type Scene,
  weatheringOf,
} from './scenes/scene'
import { shadowLayer } from './shadow-layer'
import { flareStems } from './shrub-stems'
import { snowLies } from './snow'
import { type SolidCircle, solidForms } from './solid-forms'
import { type Specimen, withFades } from './specimens'
import {
  type GroundRing,
  groundRing,
  type ModelFoot,
  modelFeet,
  ringLevel,
  ringRelief,
  standingLayout,
} from './standing'
import { StaticGroup } from './static-group'
import { modelLoader } from './steady-load'
import { finished, type Steps, sift } from './steps'
import { sendRanges, spans, streamed, treePooling } from './tree-pool'
import { onDryLand, woodlandCoverage } from './woodland'
import { random, type Season, shoreHeight, type World } from './world'

export const boulderLayout = {
  batch: 6,
  plantReach: 0.5,
  nearest: 7.5,
  farthest: 46,
  sink: 0.3,
  cluster: 3.2,
  plantNearest: 6,
  plantFarthest: 40,
  plantBias: 2.6,
  lowUnderstorey: 1 / 3,
  looseReach: [70, 90],
  adrift: 2048,
} as const

export const plantLook = {
  level: 0.8,
  keep: 0.72,
  root: 0.45,
  crown: 0.55,
  cast: 0.14,
  through: 0.3,
  skyward: 0.6,
  soaked: 0.24,
}

export const plantLean = { share: 0.8, reach: 0.6, chest: 0.7 } as const

export const rockSnow = { value: 0 }

export const rockCap = { tone: [0.82, 0.85, 0.88], flat: [0.3, 0.75], slope: 0.35 } as const

export const rockFace = {
  bed: 0.42,
  partingShade: 0.38,
  lip: 0.2,
  lipLight: 0.22,
  crack: 1.1,
  crackWidth: 0.05,
  crackShade: 0.55,
  moss: [0.15, 0.17, 0.08],
  mossUp: [0.55, 0.9],
  lowScale: 0.8,
  mossGrain: 7,
  mossDepth: 0.7,
  steep: [0.25, 0.65],
  streakTurns: [7, 17],
  streakEdge: [0.2, 0.75],
  streakTone: [0.44, 0.38, 0.36],
  wetTone: [0.34, 0.37, 0.38],
  wetGloss: 0.45,
  lichenEdge: [0.17, 0.29],
  dustUp: [0.4, 1],
  dustDepth: 0.5,
  detail: [40, 60],
  cool: [0.925, 0.935, 0.9575],
  warm: [1.055, 1.005, 0.9325],
  bandEdge: 0.3,
} as const

export const rockWeather = {
  rockMossTone: { value: new THREE.Color().setRGB(...rockFace.moss) },
  rockMossDepth: { value: rockFace.mossDepth as number },
  rockLichenWarm: { value: new THREE.Color() },
  rockLichenPale: { value: new THREE.Color() },
  rockLichenCover: { value: 0 },
  rockStreaks: { value: 0 },
  rockWet: { value: 0 },
  rockDustTone: { value: new THREE.Color() },
  rockDustDepth: { value: 0 },
}

export function weatherRocks(scene: Pick<Scene, 'damp' | 'dust' | 'weathering'>) {
  const { moss, lichen, streaks, wet, dust } = weatheringOf(scene)
  rockWeather.rockMossDepth.value = moss * rockFace.mossDepth
  if (lichen) {
    rockWeather.rockLichenWarm.value.set(lichen.tones[0])
    rockWeather.rockLichenPale.value.set(lichen.tones[1])
  }
  rockWeather.rockLichenCover.value = lichen?.cover ?? 0
  rockWeather.rockStreaks.value = streaks
  rockWeather.rockWet.value = wet
  rockWeather.rockDustTone.value.set(scene.dust)
  rockWeather.rockDustDepth.value = dust * rockFace.dustDepth
}

export const rockLattice = { size: 32, seed: 0x5eed } as const

function latticeTexture() {
  const { size, seed } = rockLattice
  const values = new Uint8Array(size * size * size)
  let state: number = seed
  for (let index = 0; index < values.length; index++) {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0
    values[index] = (state >>> 24) & 255
  }
  const texture = new THREE.Data3DTexture(values, size, size, size)
  texture.format = THREE.RedFormat
  texture.type = THREE.UnsignedByteType
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  return texture
}

export const rockNoiseMap = { value: latticeTexture() }

const rockNoise = `
uniform highp sampler3D rockNoiseMap;
float rockValue(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  return texture(rockNoiseMap, (cell + f * f * (3.0 - 2.0 * f) + 0.5) / ${rockLattice.size.toFixed(1)}).r;
}`

const triple = (values: readonly number[]) => values.map((value) => value.toFixed(3)).join(', ')

export function snowOnRock(material: THREE.MeshStandardMaterial, loose = false) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rockSnow = rockSnow
    shader.uniforms.rockNoiseMap = rockNoiseMap
    Object.assign(shader.uniforms, rockWeather)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 rockLocal;\nvarying float rockLevel;\nvarying float rockSeed;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 rockPlace = vec4(transformed, 1.0);
vec3 rockCentre = vec3(0.0);
#ifdef USE_INSTANCING
rockPlace = instanceMatrix * rockPlace;
rockCentre = instanceMatrix[3].xyz;
#endif
rockLocal = rockPlace.xyz - rockCentre;
rockLevel = rockPlace.y;
rockSeed = rockCentre.x * 0.37 + rockCentre.y * 0.11;${
          loose
            ? `
transformed *= 1.0 - smoothstep(${boulderLayout.looseReach[0].toFixed(1)}, ${boulderLayout.looseReach[1].toFixed(1)}, length((modelViewMatrix * vec4(rockCentre, 1.0)).xyz));`
            : ''
        }`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float rockSnow;
uniform vec3 rockMossTone;
uniform float rockMossDepth;
uniform vec3 rockLichenWarm;
uniform vec3 rockLichenPale;
uniform float rockLichenCover;
uniform float rockStreaks;
uniform float rockWet;
uniform vec3 rockDustTone;
uniform float rockDustDepth;
varying vec3 rockLocal;
varying float rockLevel;
varying float rockSeed;
${rockNoise}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float rockUp = dot(normal, viewMatrix[1].xyz);
float rockNear = 1.0 - smoothstep(${rockFace.detail[0].toFixed(1)}, ${rockFace.detail[1].toFixed(1)}, length(vViewPosition));
float rockLow = rockValue(rockLocal * ${rockFace.lowScale.toFixed(2)} + vec3(rockSeed, 3.0, 5.0));
float rockCourse = (rockLevel + (rockLow - 0.5) * 0.5) / ${rockFace.bed.toFixed(2)};
float rockInside = fract(rockCourse);
float rockBand = fract(sin(floor(rockCourse) * 12.9898 + rockSeed) * 43758.5453);
float rockFade = 1.0 - smoothstep(0.3, 0.8, fwidth(rockCourse));
float rockParting = (1.0 - smoothstep(0.0, 0.14, rockInside)) * rockFade;
float rockLip = smoothstep(1.0 - ${rockFace.lip.toFixed(2)}, 1.0, rockInside) * rockFade;
float rockCrack = 0.0;
float rockGrain = 0.5;
if (rockNear > 0.0) {
  vec3 rockJointA = normalize(vec3(cos(rockSeed * 1.7), 0.15, sin(rockSeed * 1.7)));
  vec3 rockJointB = normalize(vec3(-rockJointA.z, -0.2, rockJointA.x));
  float rockWarp = rockValue(rockLocal * 2.3 + vec3(rockSeed)) - 0.5;
  float rockVeinA = dot(rockLocal, rockJointA) * ${rockFace.crack.toFixed(2)} + rockWarp * 0.25;
  float rockVeinB = dot(rockLocal, rockJointB) * ${(rockFace.crack * 0.8).toFixed(2)} + rockWarp * 0.25 + 0.37;
  float rockLineA = (1.0 - smoothstep(0.0, ${rockFace.crackWidth.toFixed(3)}, abs(fract(rockVeinA) - 0.5))) * (1.0 - smoothstep(0.1, 0.4, fwidth(rockVeinA)));
  float rockLineB = (1.0 - smoothstep(0.0, ${rockFace.crackWidth.toFixed(3)}, abs(fract(rockVeinB) - 0.5))) * (1.0 - smoothstep(0.1, 0.4, fwidth(rockVeinB)));
  rockCrack = max(rockLineA, rockLineB * 0.8) * smoothstep(0.35, 0.6, rockLow) * rockNear;
  rockGrain = mix(0.5, rockValue(rockLocal * ${rockFace.mossGrain.toFixed(2)} + vec3(rockSeed, 2.0, 9.0)), rockNear);
}
vec3 rockTint = mix(vec3(${triple(rockFace.cool)}), vec3(${triple(rockFace.warm)}), mix(0.5, rockBand, smoothstep(0.0, ${rockFace.bandEdge.toFixed(2)}, min(rockInside, 1.0 - rockInside))));
diffuseColor.rgb *= mix(vec3(1.0), rockTint, rockFade) * (1.0 - ${rockFace.partingShade.toFixed(2)} * rockParting) * (1.0 - ${rockFace.crackShade.toFixed(2)} * rockCrack) * (1.0 + ${rockFace.lipLight.toFixed(2)} * rockLip);
if (rockStreaks + rockWet > 0.0) {
  vec2 rockSide = rockLocal.xz / max(length(rockLocal.xz), 0.05);
  float rockTurn = atan(rockSide.y, rockSide.x + 1e-5);
  float rockRun = sin(rockTurn * ${rockFace.streakTurns[0].toFixed(1)} + rockSeed + rockLow * 1.5) * 0.55 + sin(rockTurn * ${rockFace.streakTurns[1].toFixed(1)} + rockSeed * 2.3 + rockLow * 2.5) * 0.45;
  float rockStreak = smoothstep(${rockFace.streakEdge[0].toFixed(2)}, ${rockFace.streakEdge[1].toFixed(2)}, rockRun + (rockLow - 0.5) * 0.8) * (1.0 - smoothstep(${rockFace.steep[0].toFixed(2)}, ${rockFace.steep[1].toFixed(2)}, abs(rockUp))) * (1.0 - smoothstep(0.08, 0.2, length(fwidth(rockSide))));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(${triple(rockFace.streakTone)}), rockStreak * rockStreaks) * mix(vec3(1.0), vec3(${triple(rockFace.wetTone)}), rockStreak * rockWet);
  roughnessFactor *= 1.0 - ${rockFace.wetGloss.toFixed(2)} * rockStreak * rockWet;
}
float rockMoss = 0.0;
if (rockMossDepth > 0.0) {
rockMoss = smoothstep(0.62, 0.8, rockLow * 0.5 + rockGrain * 0.25 + smoothstep(${rockFace.mossUp[0].toFixed(2)}, ${rockFace.mossUp[1].toFixed(2)}, rockUp) * 0.4 + (rockParting + rockCrack) * 0.15) * (1.0 - min(1.0, rockSnow / ${rockCap.slope.toFixed(2)})) * rockMossDepth;
diffuseColor.rgb = mix(diffuseColor.rgb, rockMossTone * (0.7 + rockGrain * 0.6), rockMoss);
}
if (rockLichenCover > 0.0) {
float rockLichen = (1.0 - smoothstep(${rockFace.lichenEdge[0].toFixed(2)}, ${rockFace.lichenEdge[1].toFixed(2)}, rockGrain)) * smoothstep(0.3, 0.5, rockLow) * (1.0 - rockMoss) * rockLichenCover;
diffuseColor.rgb = mix(diffuseColor.rgb, mix(rockLichenPale, rockLichenWarm, smoothstep(0.52, 0.6, rockLow)), rockLichen);
}
if (rockDustDepth > 0.0) {
float rockDust = smoothstep(${rockFace.dustUp[0].toFixed(2)}, ${rockFace.dustUp[1].toFixed(2)}, rockUp + (rockLow - 0.5) * 0.3) * rockDustDepth;
diffuseColor.rgb = mix(diffuseColor.rgb, rockDustTone * (0.85 + rockGrain * 0.3), rockDust);
}
if (rockSnow > 0.0) {
float rockCover = smoothstep(${rockCap.flat[0].toFixed(2)}, ${rockCap.flat[1].toFixed(2)}, rockUp) * min(1.0, rockSnow / ${rockCap.slope.toFixed(2)});
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${rockCap.tone.map((value) => value.toFixed(2)).join(', ')}), rockCover);
}`,
      )
    skipSun(shader)
  }
  material.customProgramCacheKey = () => (loose ? 'rock-surface-loose' : 'rock-surface')
}

export function plantGrade(grade?: PlantGrade) {
  const cast = grade?.cast ?? plantLook.cast
  const [red, green, blue] = grade?.tone ?? [1, 1, 1]
  const low = new THREE.Vector3(red * (1 - cast), green * (1 - cast * 0.5), blue * (1 - cast * 0.7))
  const high = new THREE.Vector3(
    red * (1 + cast),
    green * (1 + cast * 0.4),
    blue * (1 - cast * 0.6),
  )
  return {
    plantLow: { value: low },
    plantHigh: { value: high },
    plantKeep: { value: grade?.keep ?? plantLook.keep },
    plantBacklight: { value: grade?.through ?? plantLook.through },
    ...(grade?.fill === undefined ? {} : litPlant(grade, grade.fill, low, high)),
  }
}

export function shadePlant(
  material: THREE.MeshStandardMaterial,
  base: number,
  rise: number,
  grade?: PlantGrade,
) {
  const graded = plantGrade(grade)
  const lit = grade?.fill !== undefined
  const span = { value: new THREE.Vector2(base, Math.max(rise, 0.001)) }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.plantSpan = span
    Object.assign(shader.uniforms, graded)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec2 plantSpan;\ncentroid varying float plantLift;\nvarying float plantCast;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
plantLift = clamp((position.y - plantSpan.x) / plantSpan.y, 0.0, 1.0);
#ifdef USE_INSTANCING
plantCast = fract(sin(dot(instanceMatrix[0].xz, vec2(12.9898, 78.233)) * 61.7) * 43758.5453);
#else
plantCast = 0.5;
#endif`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 plantLow;\nuniform vec3 plantHigh;\nuniform float plantKeep;\nuniform float plantBacklight;\ncentroid varying float plantLift;\nvarying float plantCast;',
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
#ifdef USE_ALPHATEST
vec3 plantSky = viewMatrix[1].xyz;
normal -= 2.0 * min(dot(normal, plantSky), 0.0) * plantSky;
normal = normalize(normal + plantSky * ${plantLook.skyward.toFixed(2)});
#endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, plantKeep);
diffuseColor.rgb *= mix(${plantLook.root.toFixed(2)}, 1.0, smoothstep(0.0, ${plantLook.crown.toFixed(2)}, plantLift));
diffuseColor.rgb *= mix(plantLow, plantHigh, plantCast);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#if NUM_DIR_LIGHTS > 0
float plantThrough = max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0);
plantThrough *= plantThrough * plantThrough * plantLift;
float plantReach = dot(diffuseColor.rgb * directionalLights[0].color, vec3(1.0)) * RECIPROCAL_PI * 0.3;
float plantSunlit = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / max(plantReach, 0.0001), 0.0, 1.0);
outgoingLight += diffuseColor.rgb * directionalLights[0].color * terrainLit.y * RECIPROCAL_PI * plantThrough * plantBacklight * mix(0.25, 1.0, plantSunlit);
#endif
#include <opaque_fragment>`,
      )
    if (lit)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float plantFill;')
        .replace(
          '#include <opaque_fragment>',
          `#if NUM_HEMI_LIGHTS > 0
outgoingLight += diffuseColor.rgb * hemisphereLights[0].groundColor * plantFill;
#endif
#include <opaque_fragment>`,
        )
    skipSun(shader)
  }
  material.customProgramCacheKey = () =>
    lit ? 'grounded-muted-plant-filled' : 'grounded-muted-plant'
}

export function soilLine(
  parts: readonly { geometry: THREE.BufferGeometry; material: THREE.Material }[],
  lowest: number,
  drooping = false,
) {
  if (drooping) return Math.max(lowest, 0)
  const wood = parts.filter((part) => part.material.alphaTest === 0)
  if (!wood.length || wood.length === parts.length) return lowest
  return Math.min(
    ...wood.map(({ geometry }) => {
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      return geometry.boundingBox?.min.y ?? lowest
    }),
  )
}

export const plantSeasons = {
  autumn: [1.3, 0.92, 0.5],
} as const

export interface Boulder {
  kind: string
  x: number
  s: number
  yaw: number
  size: number
  radius: number
  rise: number
  ground?: number
  slopeX?: number
  slopeS?: number
  ring?: GroundRing
  detail?: boolean
}

export interface PlantSolid {
  x: number
  s: number
  radius: number
  tall?: number
  under?: number
}

export const wallSolidity = { radius: 0.45, pitch: 0.8 } as const

function footingSolids(plant: Boulder, footing: readonly Footing[]): PlantSolid[] {
  const cos = Math.cos(plant.yaw)
  const sin = Math.sin(plant.yaw)
  const at = (x: number, z: number, radius: number) => ({
    x: plant.x + x * cos + z * sin,
    s: plant.s + x * sin - z * cos,
    radius,
  })
  return footing.flatMap((piece) => {
    const x = piece.x * plant.size
    const z = piece.z * plant.size
    if ('radius' in piece) {
      const post = at(x, z, piece.radius * plant.size)
      return [piece.under === undefined ? post : { ...post, under: piece.under * plant.size }]
    }
    const width = piece.width * plant.size
    const depth = piece.depth * plant.size
    const radius = Math.min(wallSolidity.radius, width / 2, depth / 2)
    const across = width / 2 - radius
    const along = depth / 2 - radius
    const columns = Math.max(1, Math.ceil((across * 2) / wallSolidity.pitch))
    const rows = Math.max(1, Math.ceil((along * 2) / wallSolidity.pitch))
    const solids = [at(x, z, Math.min(width, depth) / 2)]
    for (let column = 0; column <= columns; column++)
      for (const side of [-along, along])
        solids.push(at(x - across + (column / columns) * across * 2, z + side, radius))
    for (let row = 1; row < rows; row++)
      for (const side of [-across, across])
        solids.push(at(x + side, z - along + (row / rows) * along * 2, radius))
    return solids
  })
}

const solidFormFrom = { one: 0.41, many: 0.62 } as const

function formSolids(plant: Boulder, form: readonly SolidCircle[]): PlantSolid[] {
  const cos = Math.cos(plant.yaw) * plant.size
  const sin = Math.sin(plant.yaw) * plant.size
  return form.map(([x, z, radius, tall]) => ({
    x: plant.x + x * cos + z * sin,
    s: plant.s + x * sin - z * cos,
    radius: radius * plant.size,
    ...(tall === undefined ? {} : { tall: tall * plant.size }),
  }))
}

export function plantTrunks(
  landscape: Landscape,
  plant: Boulder,
  solids: readonly PlantSolid[],
  ground: number,
): Trunk[] {
  const material = boulderMaterial(landscape, plant.kind)
  return solids.map(({ x, s, radius, tall = plant.rise, under }) => ({
    x,
    s,
    radius,
    material,
    rise: plant.rise,
    top: ground + tall,
    ...(under === undefined ? {} : { under: ground + under }),
  }))
}

export interface StoneSeat {
  ground: number
  slope: { x: number; s: number } | null
  ring?: GroundRing
  rest?: { model: object; y: number }
}

function ringUnder(x: number, s: number, size: number, ground: (x: number, s: number) => number) {
  const { few, reach, sectors, small } = standingLayout
  if (size < small) return groundRing(x, s, [reach[1] * size, reach[2] * size], few, ground)
  return groundRing(
    x,
    s,
    reach.map((share) => share * size),
    sectors,
    ground,
  )
}

export function stoneSeat(
  boulder: Boulder,
  landscape: Landscape,
  ground: (x: number, s: number) => number,
): StoneSeat {
  const rock = Boolean(landscapeProfiles[landscape].kinds[boulder.kind]?.rock)
  if (boulder.ground !== undefined) return farSeat(boulder, rock)
  const { x, s, size } = boulder
  const centre = ground(x, s)
  if (rock) return { ground: centre, slope: null, ring: ringUnder(x, s, size, ground) }
  const { reach } = plantLean
  const east = ground(x + reach, s)
  const north = ground(x, s + reach)
  const slight = size < standingLayout.slight
  const west = slight ? centre * 2 - east : ground(x - reach, s)
  const south = slight ? centre * 2 - north : ground(x, s - reach)
  const ring =
    size > standingLayout.large
      ? ringUnder(x, s, size, ground)
      : { points: 4, reaches: [reach], levels: [east, north, west, south] }
  return {
    ground: centre,
    slope: { x: (east - west) / (reach * 2), s: (north - south) / (reach * 2) },
    ring,
  }
}

function farSeat(boulder: Boulder, rock: boolean): StoneSeat {
  const { x, s, size, ground = 0, slopeX = 0, slopeS = 0, ring } = boulder
  const level = (across: number, along: number) =>
    ground + (across - x) * slopeX + (along - s) * slopeS
  return {
    ground,
    slope: rock ? null : { x: slopeX, s: slopeS },
    ring: ring ?? ringUnder(x, s, size, level),
  }
}

export function leaningSolids(
  landscape: Landscape,
  plant: Boulder,
  ground: (x: number, s: number) => number,
) {
  const solids = plantSolids(landscape, plant)
  if (landscapeProfiles[landscape].kinds[plant.kind]?.rock) return solids
  const { reach, share, chest } = plantLean
  const { x, s } = plant
  const level = ground(x, s)
  const leanX = ((level - ground(x + reach, s)) / reach) * share * chest
  const leanS = ((level - ground(x, s + reach)) / reach) * share * chest
  return solids.map((solid) => ({ ...solid, x: solid.x + leanX, s: solid.s + leanS }))
}

export function plantSolids(landscape: Landscape, plant: Boulder): PlantSolid[] {
  const centre = { x: plant.x, s: plant.s, radius: plant.radius }
  const kind = landscapeProfiles[landscape].kinds[plant.kind]
  if (plant.radius > 0 && kind?.footing) return footingSolids(plant, kind.footing)
  const form = plant.rise > solidFormFrom.one ? solidForms[landscape]?.[plant.kind] : undefined
  if (plant.radius > 0 && form)
    return formSolids(plant, plant.rise > solidFormFrom.many ? form.high : [form.low])
  if (plant.radius <= 0 || !kind?.lying) return [centre]
  const reach = Math.max(0, plant.size / 2 - plant.radius)
  const steps = Math.ceil(reach / plant.radius)
  if (!steps) return [centre]
  const along = { x: Math.cos(plant.yaw), s: Math.sin(plant.yaw) }
  return Array.from({ length: steps * 2 + 1 }, (_, index) => {
    const offset = ((index - steps) / steps) * reach
    return { x: plant.x + along.x * offset, s: plant.s + along.s * offset, radius: plant.radius }
  })
}

export function boulderMaterial(landscape: Landscape, kind: string): ObstacleMaterial {
  return landscapeProfiles[landscape].kinds[kind]?.rock ? 'rock' : 'tree'
}

function risen(spec: RoadsideKind | undefined, size: number) {
  return size * (spec?.rise ?? 0)
}

function widened(world: World, [nearest, farthest]: readonly [number, number]) {
  const { widening } = world.roadway
  return [nearest + widening, farthest + widening] as const
}

function present(world: World, spec: RoadsideKind | undefined): spec is RoadsideKind {
  return spec !== undefined && (world.settings.rocks || !spec.rock)
}

function grows(group: FloraGroup, season: Season) {
  return !group.seasons || group.seasons.includes(season)
}

function suits(group: FloraGroup, height: number, slopeX: number, slopeS: number) {
  const slope = Math.hypot(slopeX, slopeS)
  if (group.slope !== undefined && slope > group.slope) return false
  if (group.climb !== undefined && slope < group.climb) return false
  return !group.altitude || (height >= group.altitude[0] && height <= group.altitude[1])
}

function shaded(world: World, group: FloraGroup, x: number, s: number, rng: () => number) {
  if (group.woodland === undefined && group.light === undefined) return true
  const chance = rng()
  const { seed, landscape } = world.settings
  const cover = woodlandCoverage(x, s, seed, landscape)
  if (group.woodland !== undefined && (cover < group.woodland || chance >= cover)) return false
  if (group.light === undefined) return true
  const open = 1 - woodlandCoverage(x, s, seed, landscape, true)
  return rng() < 1 - group.light + group.light * open
}

export function seasonKinds(kinds: Record<string, RoadsideKind>, season: Season) {
  const looks = new Set(Object.values(kinds).flatMap((kind) => Object.values(kind.looks ?? {})))
  const shown = new Set<RoadsideKind>()
  for (const [name, kind] of Object.entries(kinds)) {
    if (looks.has(name)) continue
    const spec = kinds[kind.looks?.[season] ?? name]
    if (spec && !(season === 'winter' && spec.leafy)) shown.add(spec)
  }
  return [...shown]
}

export function openStones(world: World, stones: readonly Boulder[]) {
  return sift(stones, (stone) => clearOfRoad(world, stone.x, stone.s, stoneReach(stone)), 24)
}

export const thicketLayout = {
  scale: 18,
  detail: 0.4,
  hollow: 3,
  bend: 9,
  floor: 0.1,
  single: 0.14,
  most: 7,
} as const

export function thicket(world: World, x: number, s: number) {
  const { scale, detail, hollow, bend, floor } = thicketLayout
  const seed = world.shapeSeed + 4447
  const noise =
    fault(x / scale, s / scale, seed) * 0.7 +
    fault(x / (scale * detail), s / (scale * detail), seed + 31) * 0.3
  const centre = world.height(x, s)
  const curve =
    (world.height(x + hollow, s) +
      world.height(x - hollow, s) +
      world.height(x, s + hollow) +
      world.height(x, s - hollow) -
      4 * centre) /
    (hollow * hollow)
  return Math.min(1, Math.max(floor, 0.45 + noise * 0.6 + curve * bend))
}

export function patchiness(world: World, x: number, s: number, scale: number) {
  const seed = world.shapeSeed + 9173
  return (
    0.5 +
    fault(x / scale, s / scale, seed) * 0.6 +
    fault(x / (scale * 0.37), s / (scale * 0.37), seed + 59) * 0.25
  )
}

export function clump(rng: () => number, favour: number) {
  const { single, most } = thicketLayout
  const members = rng() < single ? 1 : Math.min(most, 2 + Math.floor(rng() * 4 + favour * 2.5))
  const radius = 0.6 + members * 0.45
  return Array.from({ length: members }, () => {
    const angle = rng() * Math.PI * 2
    const distance = radius * Math.sqrt(rng())
    return { across: Math.cos(angle) * distance, along: Math.sin(angle) * distance, growth: rng() }
  })
}

export function dressed(world: World, plants: Boulder[]) {
  const { landscape, season } = world.settings
  const kinds = landscapeProfiles[landscape].kinds
  const snowed = snowLies(world.settings)
  return plants.flatMap((plant) => {
    const kind = kinds[plant.kind]?.looks?.[season] ?? plant.kind
    const spec = kinds[kind]
    if (!present(world, spec) || (season === 'winter' && spec.leafy) || (snowed && spec.buried))
      return []
    if (kind === plant.kind) return [plant]
    return [{ ...plant, kind, radius: plant.size * spec.solid, rise: risen(spec, plant.size) }]
  })
}

function rooted(
  world: World,
  group: FloraGroup,
  kind: string,
  spec: RoadsideKind,
  point: { x: number; s: number },
  size: number,
  rng: () => number,
  yaw = rng() * Math.PI * 2,
): Boulder | null {
  if (!onDryLand(world, point.x, point.s, spec.rock ? 0 : size * boulderLayout.plantReach))
    return null
  const surface = world.surface(point.x, point.s)
  if (surface.onRoad || !suits(group, surface.height, surface.slopeX, surface.slopeS)) return null
  if (group.patch && moorKind(world, point.x, point.s, surface) !== group.patch) return null
  if (!shaded(world, group, point.x, point.s, rng)) return null
  return {
    kind,
    x: point.x,
    s: point.s,
    yaw,
    size,
    radius: size * spec.solid,
    rise: risen(spec, size),
  }
}

const beside = new RoadPose()

function* sitePlants(
  world: World,
  start: number,
  length: number,
  rng: () => number,
  group: FloraGroup,
): Steps<Boulder[]> {
  const list: Boulder[] = []
  const kinds = landscapeProfiles[world.settings.landscape].kinds
  const options = group.kinds
  const wanted = group.count
  const thinned =
    (group.woodland !== undefined || group.climb !== undefined || group.understorey) &&
    world.settings.quality === 'low'
  const [nearest, farthest] = widened(
    world,
    group.band ?? [boulderLayout.plantNearest, boulderLayout.plantFarthest],
  )
  const bias = group.bias ?? boulderLayout.plantBias
  for (let attempt = 0; attempt < wanted * 3 && list.length < wanted; attempt++) {
    if (group.clumped || attempt % boulderLayout.batch === boulderLayout.batch - 1) yield
    const s = start + rng() * length
    const side = rng() > 0.5 ? 1 : -1
    const reach = nearest + rng() ** bias * (farthest - nearest)
    if (group.clumped) {
      const centre = roadPoint(world.road(s, beside), s, side * reach)
      const favour = thicket(world, centre.x, centre.s)
      if (rng() > favour) continue
      for (const member of clump(rng, favour)) {
        if (list.length >= wanted) break
        const kind = options[Math.floor(rng() * options.length)] ?? ''
        const spec = kinds[kind]
        if (!spec) continue
        const along = s + member.along
        const across = Math.min(farthest, Math.max(nearest, reach + member.across))
        const point = roadPoint(world.road(along, beside), along, side * across)
        const size = spec.size[0] + member.growth * (spec.size[1] - spec.size[0])
        const plant = rooted(world, group, kind, spec, point, size, rng)
        if (plant) list.push(plant)
        yield
      }
      continue
    }
    const kind = options[Math.floor(rng() * options.length)] ?? ''
    const yaw = rng() * Math.PI * 2
    const spec = kinds[kind]
    const [least, most] = spec?.size ?? [1, 1]
    const growth = rng()
    if (!spec) continue
    const point = roadPoint(world.road(s, beside), s, side * reach)
    let vigor = 1
    if (group.patchSize) {
      const across = point.x / group.patchSize
      const along = point.s / group.patchSize
      const seed = world.shapeSeed
      const soil =
        fault(across, along, seed + 6721) * 0.72 +
        fault(across * 3.1, along * 2.37, seed + 157) * 0.28
      if (soil < -0.08 && rng() > 0.13) continue
      vigor = Math.min(1, Math.max(0.15, soil + 0.55))
    }
    const size = least + growth * vigor * (most - least)
    const plant = rooted(world, group, kind, spec, point, size, rng, yaw)
    if (plant) list.push(plant)
  }
  if (!thinned) return list
  const soft = Math.round(wanted * boulderLayout.lowUnderstorey)
  return list.filter(({ radius }, index) => radius > 0 || index < soft)
}

function* plantSteps(
  world: World,
  start: number,
  length: number,
  rng: () => number,
  group: FloraGroup | undefined,
): Steps<Boulder[]> {
  if (!group || !grows(group, world.settings.season)) return []
  const sites = yield* sitePlants(world, start, length, rng, group)
  yield
  return yield* openStones(world, dressed(world, sites))
}

export function planPlants(
  world: World,
  start: number,
  length: number,
  rng: () => number,
  group: FloraGroup | undefined = landscapeProfiles[world.settings.landscape].flora[0],
) {
  return finished(plantSteps(world, start, length, rng, group))
}

function floraRandom(world: World, tile: number, index: number) {
  return random(Math.imul(tile, 389) + world.settings.seed * 97 + 11 + index * 7919)
}

export function floraSites(world: World, start: number, length: number, tile: number) {
  return landscapeProfiles[world.settings.landscape].flora.flatMap((group, index) =>
    finished(sitePlants(world, start, length, floraRandom(world, tile, index), group)),
  )
}

export function* floraSteps(
  world: World,
  start: number,
  length: number,
  tile: number,
): Steps<Boulder[]> {
  const planted: Boulder[] = []
  for (const [index, group] of landscapeProfiles[world.settings.landscape].flora.entries()) {
    planted.push(
      ...(yield* plantSteps(world, start, length, floraRandom(world, tile, index), group)),
    )
    yield
  }
  return planted
}

export function planFlora(world: World, start: number, length: number, tile: number) {
  return finished(floraSteps(world, start, length, tile))
}

export const farFlora = { cell: 32, jitter: 24, thinning: 3 } as const

function* farSites(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  level: number,
  group: FloraGroup,
  index: number,
): Steps<Boulder[]> {
  let tried = 0
  const list: Boulder[] = []
  const far = group.far
  if (!far || level >= far.levels) return list
  const { landscape, seed } = world.settings
  const kinds = landscapeProfiles[landscape].kinds
  const { cell, jitter, thinning } = farFlora
  const share = far.share / thinning ** level
  const clear = widened(world, group.band ?? [0, boulderLayout.plantFarthest])[1]
  const lastRow = Math.ceil((near + length) / cell)
  const lastColumn = Math.ceil((left + width) / cell)
  for (let row = Math.floor(near / cell); row < lastRow; row++)
    for (let column = Math.floor(left / cell); column < lastColumn; column++) {
      if ((latticeValue(column, row, seed + 6211 + index * 131) + 1) / 2 >= share) continue
      if (++tried % boulderLayout.batch === 0) yield
      const rng = random(Math.imul(row, 40503) ^ Math.imul(column, 69061) ^ (seed + index * 977))
      const x = (column + 0.5) * cell + (rng() - 0.5) * jitter
      const s = (row + 0.5) * cell + (rng() - 0.5) * jitter
      const kind = group.kinds[Math.floor(rng() * group.kinds.length)] ?? ''
      const growth = rng()
      const yaw = rng() * Math.PI * 2
      const spec = kinds[kind]
      if (!spec || Math.abs(x - world.lateral(s).x) < clear) continue
      const surface = world.surface(x, s)
      const size = spec.size[0] + growth * (spec.size[1] - spec.size[0])
      if (!onDryLand(world, x, s, spec.rock ? 0 : size * boulderLayout.plantReach)) continue
      if (!suits(group, surface.height, surface.slopeX, surface.slopeS)) continue
      if (!shaded(world, group, x, s, rng)) continue
      const firm = level === 0 && (spec.rock || spec.solid > 0)
      list.push({
        ...(firm && {
          ring: ringUnder(x, s, size, (across, along) => world.surface(across, along).height),
        }),
        kind,
        x,
        s,
        yaw,
        size,
        radius: size * spec.solid,
        rise: risen(spec, size),
        ground: surface.height,
        slopeX: surface.slopeX,
        slopeS: surface.slopeS,
      })
    }
  return list
}

export function farFloraSites(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  level: number,
) {
  return landscapeProfiles[world.settings.landscape].flora.flatMap((group, index) =>
    finished(farSites(world, left, near, width, length, level, group, index)),
  )
}

export function planFarFlora(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  level: number,
) {
  return finished(farFloraSteps(world, left, near, width, length, level))
}

export function* farFloraSteps(
  world: World,
  left: number,
  near: number,
  width: number,
  length: number,
  level: number,
): Steps<Boulder[]> {
  const { season } = world.settings
  const planted: Boulder[] = []
  for (const [index, group] of landscapeProfiles[world.settings.landscape].flora.entries()) {
    if (!grows(group, season)) continue
    const sites = yield* farSites(world, left, near, width, length, level, group, index)
    yield
    for (const plant of yield* openStones(world, dressed(world, sites))) planted.push(plant)
  }
  return planted
}

export function planBoulders(world: World, start: number, length: number, rng: () => number) {
  return finished(boulderSteps(world, start, length, rng))
}

export function* boulderSteps(
  world: World,
  start: number,
  length: number,
  rng: () => number,
): Steps<Boulder[]> {
  const scene = landscapeProfiles[world.settings.landscape]
  const { count: wanted, large, small } = scene.rocks
  const kinds = scene.kinds
  const list: Boulder[] = []
  if (!world.settings.rocks) return list
  const [nearest, farthest] = widened(world, [boulderLayout.nearest, boulderLayout.farthest])
  for (let attempt = 0; attempt < wanted * 3 && list.length < wanted; attempt++) {
    if (attempt % boulderLayout.batch === boulderLayout.batch - 1) yield
    const s = start + rng() * length
    const side = rng() > 0.5 ? 1 : -1
    const reach = nearest + rng() ** 1.6 * (farthest - nearest)
    const kind = rng() < 0.3 ? large : rng() < 0.5 ? small[0] : small[1]
    const yaw = rng() * Math.PI * 2
    const spec = kinds[kind]
    const [least, most] = spec?.size ?? [1, 1]
    const size = least + rng() ** 1.5 * (most - least)
    const point = roadPoint(world.road(s, beside), s, side * reach)
    if (world.height(point.x, point.s) < shoreHeight + 0.3) continue
    if (world.surface(point.x, point.s).onRoad) continue
    list.push({
      kind,
      x: point.x,
      s: point.s,
      yaw,
      size,
      radius: size * (spec?.solid ?? 0),
      rise: risen(spec, size),
    })
    const companions = Math.floor(rng() * 3)
    for (let extra = 0; extra < companions; extra++) {
      const angle = rng() * Math.PI * 2
      const apart = size * 0.7 + rng() * boulderLayout.cluster
      const pebble = small[Math.floor(rng() * 2)] ?? small[0]
      const [low, high] = kinds[pebble]?.size ?? [1, 1]
      const girth = low + rng() ** 2 * (high - low)
      const x = point.x + Math.cos(angle) * apart
      const along = point.s + Math.sin(angle) * apart
      if (world.height(x, along) < shoreHeight + 0.3 || world.surface(x, along).onRoad) continue
      if (Math.abs(roadDistance(world, x, along)) < nearest - 1) continue
      list.push({
        kind: pebble,
        x,
        s: along,
        yaw: rng() * 6.283,
        size: girth,
        radius: girth * (kinds[pebble]?.solid ?? 0),
        rise: risen(kinds[pebble], girth),
      })
    }
  }
  yield
  return yield* openStones(world, list)
}

interface PlantModel {
  parts: {
    geometry: THREE.BufferGeometry
    light: THREE.BufferGeometry
    cast?: THREE.BufferGeometry
    solid?: boolean
    material: THREE.Material
  }[]
  steps?: readonly PlantStep[]
  rock: boolean
  leafy: boolean
  glow: number
  span: number
  base: number
  height: number
  soft: boolean
  feet: readonly ModelFoot[]
}

export type StoneBand = 'near' | 'loose' | 'ahead' | 'behind'

interface Pool {
  model: PlantModel
  band: 'standing' | 'loose'
  anchor: number
  foreseen: number
  matrices: THREE.InstancedBufferAttribute
  drawn: Drawn[]
  slots: { index: number }[]
  capacity: number
  girth: number
  girths: Float64Array
  bulk: number
  sorted: boolean
  nearby: number[]
  gathered: boolean
  dirty: number[]
  mirrors: Drawn[]
  lean: Drawn[]
}

interface PreparedKind {
  model: PlantModel
  matrices: Float32Array
  along: Float64Array
  count: number
}

export interface PreparedStones {
  revision: number
  kinds: PreparedKind[]
}

interface Drawn {
  share: 'all' | 'close' | 'apart' | 'lean' | 'shadow' | 'mirrored'
  count: number
  matrices: THREE.InstancedBufferAttribute
  meshes: THREE.InstancedMesh[]
  seats: Int32Array
  slots: Int32Array
  picks: Int32Array
  picked: number
  rounds: Uint32Array
  round: number
  shifted: boolean
  ahead: BufferSwap<THREE.InstancedBufferAttribute>
  free: number[]
  dirty: number[]
}

export const plantDetail = {
  reach: 45,
  step: 6,
  turn: 0.14,
  shade: 75,
  mirror: { small: 40, large: 300, car: 2.5 },
  lens: Math.tan(Math.PI / 6),
  lensSlack: 0.02,
}

class PlantSight {
  eye = new THREE.Vector3()
  focus = new THREE.Vector3()
  ahead = new THREE.Vector3()
  centre = new THREE.Vector3()
  toward = new THREE.Vector3()
  across = new THREE.Vector3()
  upward = new THREE.Vector3()
  lens = 0
  aspect = 0
  shade = 0
  private look = new THREE.Vector3()
  private ray = new THREE.Vector3()
  private sin = 0
  private cos = 1
  aim(
    camera: THREE.PerspectiveCamera,
    sun: THREE.DirectionalLight,
    focus: THREE.Vector3 = camera.position,
  ) {
    const { step, turn } = plantDetail
    const look = this.look.set(0, 0, -1).applyQuaternion(camera.quaternion)
    const ray = this.ray.copy(sun.position).sub(sun.target.position).normalize()
    const lens = Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2)
    const shade = Math.max(sun.shadow.camera.right, plantDetail.shade)
    if (
      Math.abs(lens - this.lens) <= this.lens * plantDetail.lensSlack &&
      this.aspect === camera.aspect &&
      this.shade === shade &&
      this.eye.distanceTo(camera.position) < step &&
      this.centre.distanceTo(sun.target.position) < step &&
      this.ahead.dot(look) > Math.cos(turn) &&
      this.toward.dot(ray) > Math.cos(step / (shade * 4))
    )
      return false
    this.lens = lens
    this.aspect = camera.aspect
    this.shade = shade
    this.eye.copy(camera.position)
    this.focus.copy(focus)
    this.centre.copy(sun.target.position)
    this.ahead.copy(look)
    this.toward.copy(ray)
    this.across.set(ray.z, 0, -ray.x).normalize()
    this.upward.crossVectors(ray, this.across)
    const half = Math.min(Math.PI / 2, Math.atan(lens * Math.hypot(1, camera.aspect)) + turn)
    this.sin = Math.sin(half)
    this.cos = Math.cos(half)
    return true
  }
  sees(x: number, y: number, z: number, girth: number) {
    const { eye, ahead } = this
    const dx = x - eye.x
    const dy = y - eye.y
    const dz = z - eye.z
    const along = dx * ahead.x + dy * ahead.y + dz * ahead.z
    const aside = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along))
    return aside * this.cos - along * this.sin < girth + plantDetail.step
  }
  near(x: number, z: number) {
    const reach = plantDetail.reach * Math.max(1, plantDetail.lens / this.lens)
    const dx = x - this.focus.x
    const dz = z - this.focus.z
    return dx * dx + dz * dz < reach * reach
  }
  pixels(x: number, y: number, z: number, size: number) {
    const { eye } = this
    const dx = x - eye.x
    const dy = y - eye.y
    const dz = z - eye.z
    const away = Math.sqrt(dx * dx + dy * dy + dz * dz) - plantDetail.step
    return (size * leanFocal) / (this.lens * Math.max(1, away))
  }
  shades(x: number, y: number, z: number, girth: number) {
    const { centre, across, upward } = this
    const dx = x - centre.x
    const dy = y - centre.y
    const dz = z - centre.z
    const reach = this.shade + girth + plantDetail.step * 2
    return (
      Math.abs(dx * across.x + dy * across.y + dz * across.z) < reach &&
      Math.abs(dx * upward.x + dy * upward.y + dz * upward.z) < reach
    )
  }
}

function measure(pool: Pool, slot: number) {
  const from = pool.matrices.array
  const at = slot * 16
  pool.girths[slot] = pool.girth * Math.hypot(from[at] ?? 0, from[at + 1] ?? 0, from[at + 2] ?? 0)
}

const mirrorFaces = 6

function pick(drawn: Drawn, slot: number) {
  drawn.picks[drawn.picked++] = slot
  drawn.rounds[slot] = drawn.round
}

function begin(drawn: Drawn) {
  drawn.picked = 0
  drawn.round++
}

function room(drawn: Drawn, wanted: number) {
  if (wanted <= drawn.matrices.count) return
  const capacity = 2 ** Math.ceil(Math.log2(Math.max(32, wanted)))
  for (const mesh of drawn.meshes) mesh.dispose()
  drawn.matrices = matricesFor(capacity)
  for (const mesh of drawn.meshes) mesh.instanceMatrix = drawn.matrices
  const slots = new Int32Array(capacity).fill(-1)
  slots.set(drawn.slots)
  drawn.slots = slots
  drawn.shifted = true
}

function seat(drawn: Drawn, slot: number, at: number, from: THREE.TypedArray) {
  drawn.seats[slot] = at
  drawn.slots[at] = slot
  write(drawn, slot, at, from)
}

function write(drawn: Drawn, slot: number, at: number, from: THREE.TypedArray) {
  const to = drawn.matrices.array
  for (let value = 0; value < 16; value++) to[at * 16 + value] = from[slot * 16 + value] as number
  drawn.dirty.push(at)
}

const fewSlots = 24

function alongRoad(picks: Int32Array, count: number, from: THREE.TypedArray) {
  if (count > fewSlots) {
    picks
      .subarray(0, count)
      .sort((a, b) => (from[a * 16 + 14] as number) - (from[b * 16 + 14] as number))
    return
  }
  for (let next = 1; next < count; next++) {
    const slot = picks[next] as number
    const along = from[slot * 16 + 14] as number
    let at = next
    while (at > 0 && (from[(picks[at - 1] as number) * 16 + 14] as number) > along) {
      picks[at] = picks[at - 1] as number
      at--
    }
    picks[at] = slot
  }
}

function settle(drawn: Drawn, from: THREE.TypedArray) {
  const { seats, rounds, round, picks, picked, free } = drawn
  room(drawn, picked)
  const { slots } = drawn
  free.length = 0
  for (let at = drawn.count - 1; at >= 0; at--) {
    const slot = slots[at] as number
    if (slot >= 0 && rounds[slot] === round) {
      if (drawn.shifted) write(drawn, slot, at, from)
      continue
    }
    if (slot >= 0) seats[slot] = -1
    slots[at] = -1
    free.push(at)
  }
  drawn.shifted = false
  let end = drawn.count
  let coming = 0
  for (let index = 0; index < picked; index++) {
    const slot = picks[index] as number
    if ((seats[slot] as number) < 0) picks[coming++] = slot
  }
  if (coming > 1) alongRoad(picks, coming, from)
  for (let index = 0; index < coming; index++)
    seat(drawn, picks[index] as number, free.pop() ?? end++, from)
  while (free.length) {
    const hole = free.pop() as number
    if (hole >= picked) continue
    do end--
    while ((slots[end] as number) < 0)
    seat(drawn, slots[end] as number, hole, from)
    slots[end] = -1
  }
  drawn.count = picked
  for (const mesh of drawn.meshes) {
    mesh.count = picked
    mesh.visible = picked > 0
  }
  send(drawn.matrices, drawn.dirty, picked)
}

function swapped(drawn: Drawn) {
  const next = drawn.ahead.swap(drawn.matrices, drawn.count)
  if (next === drawn.matrices) return false
  drawn.matrices = next
  for (const mesh of drawn.meshes) mesh.instanceMatrix = next
  return true
}

function loosened(material: THREE.MeshStandardMaterial) {
  const clone = material.clone()
  snowOnRock(clone, true)
  return clone
}

function send(matrices: THREE.InstancedBufferAttribute, dirty: number[], count: number) {
  if (!dirty.length) return
  let kept = 0
  for (const at of dirty) if (at < count) dirty[kept++] = at
  dirty.length = kept
  if (kept) sendRanges(matrices, spans(dirty, treePooling.ranges, treePooling.near))
  dirty.length = 0
}

function leave(drawn: Drawn, slot: number, last: number) {
  const { seats, slots } = drawn
  const gone = seats[slot] as number
  if (gone >= 0) slots[gone] = -1
  const at = seats[last] as number
  if (slot !== last) {
    seats[slot] = at
    if (at >= 0) slots[at] = slot
  }
  seats[last] = -1
}

function slide(values: THREE.TypedArray, count: number, shift: number) {
  for (let at = 14; at < count * 16; at += 16) values[at] = (values[at] as number) + shift
}

function matricesFor(capacity: number) {
  return streamed(new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16))
}

export class Boulders {
  private sight = new PlantSight()
  private mirrorEye = new THREE.Vector3(Number.NaN, 0, 0)
  private mirrorAt = new THREE.Vector3()
  private mirrorFace = 0
  group = new StaticGroup()
  pictured = new THREE.Group()
  mirrored = new THREE.Group()
  private pools = new Map<PlantModel, Map<Pool['band'], Pool>>()
  private poolList: Pool[] = []
  private looseLooks = new Map<THREE.Material, THREE.Material>()
  private warmLooks: Specimen[] = []
  private models = new Map<RoadsideKind, PlantModel | null>()
  private files = new Map<string, Promise<THREE.Object3D>>()
  private kinds: Record<string, RoadsideKind> = {}
  private pose = new THREE.Object3D()
  private up = new THREE.Vector3(0, 1, 0)
  private normal = new THREE.Vector3()
  private tilt = new THREE.Quaternion()
  private foot = new THREE.Vector3()
  private plain = new THREE.Color('#ffffff')
  private tone = new THREE.Color('#8c877a')
  private season: Season = 'summer'
  private wanted = ''
  private disposed = false
  loaded = false
  failed = false
  revision = 0
  anchor = 0
  ready: Promise<void> = Promise.resolve()
  constructor(landscape: Landscape, season: Season) {
    this.group.add(this.pictured, this.mirrored)
    this.mirrored.visible = false
    this.use(landscape, season)
  }
  use(landscape: Landscape, season: Season) {
    const kinds = landscapeProfiles[landscape].kinds
    const wanted = `${landscape}/${season}`
    if (wanted === this.wanted) return
    this.wanted = wanted
    this.kinds = kinds
    weatherRocks(landscapeProfiles[landscape])
    const missing = seasonKinds(kinds, season).filter((kind) => !this.models.has(kind))
    if (!missing.length) {
      this.loaded = true
      this.failed = false
      return
    }
    this.loaded = false
    this.ready = Promise.all(missing.map((kind) => this.load(kind))).then(
      () => {
        if (this.wanted !== wanted || this.disposed) return
        this.loaded = true
        this.failed = false
        this.revision++
        this.tint(this.tone)
        this.dress(this.season)
      },
      () => {
        if (this.wanted !== wanted) return
        this.loaded = false
        this.failed = true
      },
    )
  }
  private fetched(url: string) {
    let file = this.files.get(url)
    if (!file) {
      file = modelLoader()
        .loadAsync(url)
        .then((gltf) => {
          gltf.scene.updateMatrixWorld(true)
          return gltf.scene
        })
      this.files.set(url, file)
      file.catch(() => this.files.delete(url))
    }
    return file
  }
  private async load(kind: RoadsideKind) {
    const [scene] = await Promise.all([this.fetched(kind.url), simplifierReady])
    if (this.models.has(kind)) return
    const rock = kind.rock === true
    const glow = kind.glow ?? 1
    const root = kind.part ? scene.getObjectByName(kind.part) : scene
    const parts: PlantModel['parts'] = []
    const box = new THREE.Box3()
    root?.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || (rock && parts.length)) return
      const geometry = part.geometry.clone()
      for (const name of ['position', 'normal']) {
        const packed = geometry.getAttribute(name)
        if (!packed) continue
        const plain = new Float32Array(packed.count * 3)
        for (let vertex = 0; vertex < packed.count; vertex++)
          plain.set([packed.getX(vertex), packed.getY(vertex), packed.getZ(vertex)], vertex * 3)
        geometry.setAttribute(name, new THREE.BufferAttribute(plain, 3))
      }
      geometry.applyMatrix4(part.matrixWorld)
      geometry.deleteAttribute('color')
      geometry.computeBoundingBox()
      const uncut: number[] | undefined = part.userData.uncut
      if (rock && uncut) box.setFromArray(uncut)
      else if (geometry.boundingBox) box.union(geometry.boundingBox)
      const source = Array.isArray(part.material) ? part.material[0] : part.material
      if (!source) return
      const material = rock ? source : source.clone()
      if (material instanceof THREE.MeshStandardMaterial) {
        material.envMapIntensity = 0.4
        material.vertexColors = false
        if (rock) snowOnRock(material)
        else {
          material.metalness = 0
          material.metalnessMap = null
          material.side = THREE.DoubleSide
          material.color.setScalar(glow * this.plantLevel)
        }
      }
      const solid = kind.solid > 0 && !kind.leafy && material.alphaTest === 0
      parts.push({ geometry, light: geometry, solid, material })
    })
    if (!parts.length) {
      this.models.set(kind, null)
      return
    }
    const span = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 0.001)
    for (const part of parts) {
      if (kind.leafy && part.material.alphaTest === 0)
        flareStems(part.geometry, box.max.y - box.min.y, span)
      part.geometry.translate(-(box.min.x + box.max.x) / 2, 0, -(box.min.z + box.max.z) / 2)
      if (!rock) {
        part.geometry.computeVertexNormals()
        part.light = lightened(part.geometry, kind.size[1])
      }
    }
    if (!rock)
      for (const part of parts)
        if (part.material instanceof THREE.MeshStandardMaterial) {
          shadePlant(part.material, box.min.y, box.max.y - box.min.y, kind.grade)
        }
    const tried: PlantStep[] = []
    for (const pixels of leanSteps.sizes) {
      await breath()
      tried.push(shapeStep(parts, span, pixels))
    }
    const steps = bestSteps(parts, tried)
    await breath()
    if (rock) for (const part of parts) part.cast = coarseCopy(part.geometry, span, kind.size[1])
    if (this.models.has(kind) || this.disposed) return
    if (!rock)
      for (const part of parts)
        if (part.material instanceof THREE.MeshStandardMaterial) {
          part.material.color.setScalar(glow * this.plantLevel)
          this.coverEdge(part.material)
        }
    const base = rock ? box.min.y : soilLine(parts, box.min.y, kind.drooping)
    const height = box.max.y - base
    const wood = kind.leafy ? parts.filter((part) => part.material.alphaTest === 0) : []
    const shapes = (wood.length ? wood : parts).map((part) => part.geometry)
    const make = rock ? 'rock' : kind.solid === 0 ? 'soft' : 'wood'
    this.models.set(kind, {
      parts,
      ...(steps.length ? { steps } : {}),
      rock,
      leafy: kind.leafy === true,
      glow,
      span,
      base,
      height,
      soft: make === 'soft',
      feet: kind.drooping ? [{ x: 0, y: 0, z: 0 }] : modelFeet(shapes, base, height, make),
    })
  }
  private wet = 0
  private sampled = false
  private dryWet = 0
  get plantLevel() {
    return plantLook.level * (1 - plantLook.soaked * this.wet)
  }
  soak(level: number) {
    if (this.wet === 0) this.dryWet = rockWeather.rockWet.value
    this.wet = level
    rockWeather.rockWet.value = Math.max(this.dryWet, level)
    for (const model of this.models.values())
      if (model && !model.rock)
        for (const part of model.parts)
          if (part.material instanceof THREE.MeshStandardMaterial)
            part.material.color.setScalar(model.glow * this.plantLevel)
    this.dress(this.season)
    this.tint(this.tone)
  }
  coverEdges(sampled: boolean) {
    this.sampled = sampled
    for (const model of this.models.values())
      if (model && !model.rock) for (const part of model.parts) this.coverEdge(part.material)
  }
  private coverEdge(material: THREE.Material) {
    if (material.alphaTest <= 0 || material.alphaToCoverage === this.sampled) return
    material.alphaToCoverage = this.sampled
    material.needsUpdate = true
  }
  dress(season: Season) {
    this.season = season
    const [red, green, blue] = season === 'autumn' ? plantSeasons.autumn : [1, 1, 1]
    for (const model of this.models.values())
      if (model?.leafy)
        for (const part of model.parts)
          if (part.material instanceof THREE.MeshStandardMaterial && part.material.alphaTest > 0)
            part.material.color.setRGB(
              model.glow * this.plantLevel * red,
              model.glow * this.plantLevel * green,
              model.glow * this.plantLevel * blue,
            )
  }
  tint(rock: THREE.ColorRepresentation) {
    this.tone.set(rock)
    for (const [{ tint: [red, green, blue] = [1, 1, 1] }, model] of this.models)
      for (const part of model?.rock ? model.parts : [])
        if (part.material instanceof THREE.MeshStandardMaterial)
          part.material.color
            .copy(this.tone)
            .lerp(this.plain, 0.35)
            .multiply(new THREE.Color(red, green, blue))
            .multiplyScalar(1.9 * (1 - plantLook.soaked * this.wet))
  }
  specimens(): Specimen[] {
    const list: Specimen[] = []
    for (const model of this.models.values())
      for (const part of model?.parts ?? [])
        for (const shadowed of [true, false])
          list.push({ material: part.material, geometry: part.geometry, instanced: true, shadowed })
    return [...withFades(list), ...this.looseSpecimens()]
  }
  private looseSpecimens(): Specimen[] {
    if (!this.warmLooks.length)
      for (const model of this.models.values())
        for (const { geometry, material } of model?.rock ? model.parts : [])
          if (material instanceof THREE.MeshStandardMaterial)
            this.warmLooks.push({ material: loosened(material), geometry, instanced: true })
    return this.warmLooks
  }
  private model(kind: string) {
    const spec = this.kinds[kind]
    return (spec && this.models.get(spec)) || null
  }
  follow(s: number) {
    const next = nextOrigin(this.anchor, s)
    if (next !== this.anchor) {
      this.anchor = next
      this.group.anchorAlong(next)
      for (const pool of this.poolList) this.offset(pool)
    }
    let turn = true
    for (const pool of this.poolList) {
      const apart = Math.abs(pool.anchor - next)
      if (!apart || !(turn || apart > boulderLayout.adrift)) continue
      turn = false
      this.rebase(pool)
    }
    if (turn) this.foresee(originAhead(next, s))
  }
  private foresee(next: number) {
    if (next === this.anchor) return
    const pool = this.poolList.find(
      ({ band, foreseen }) => band === 'standing' && foreseen !== next,
    )
    if (!pool) return
    pool.foreseen = next
    for (const { share, matrices, ahead, count } of pool.drawn)
      if (share !== 'mirrored')
        ahead.prepare(matrices, next, (values) => slide(values, count, next - pool.anchor))
  }
  private offset(pool: Pool) {
    for (const { meshes } of pool.drawn)
      for (const mesh of meshes) mesh.position.z = this.anchor - pool.anchor
    this.group.refresh()
  }
  private rebase(pool: Pool) {
    const shift = this.anchor - pool.anchor
    const { length } = pool.slots
    pool.anchor = this.anchor
    pool.foreseen = Number.NaN
    slide(pool.matrices.array, length, shift)
    if (pool.band === 'loose') {
      if (length) sendRanges(pool.matrices, [[0, length]])
      for (const { meshes } of pool.drawn) for (const mesh of meshes) mesh.boundingSphere = null
    } else
      for (const drawn of pool.drawn) {
        const { matrices, count } = drawn
        if (!count) continue
        slide(matrices.array, count, shift)
        if (!swapped(drawn)) sendRanges(matrices, [[0, count]])
      }
    this.offset(pool)
  }
  private *everyPool() {
    for (const pair of this.pools.values()) yield* pair.values()
  }
  private touch(pool: Pool) {
    pool.sorted = false
    pool.gathered = false
    for (const { share, meshes } of pool.drawn)
      for (const mesh of meshes) {
        mesh.boundingSphere = null
        if (share === 'all') mesh.count = pool.slots.length
      }
  }
  private flush(pool: Pool) {
    send(pool.matrices, pool.dirty, pool.slots.length)
  }
  sort(
    camera: THREE.PerspectiveCamera,
    sun: THREE.DirectionalLight,
    focus: THREE.Vector3 = camera.position,
  ) {
    const moved = this.sight.aim(camera, sun, focus)
    for (const pool of this.everyPool())
      if (moved || !pool.sorted) {
        if (pool.band === 'standing') this.share(pool)
        else this.shape(pool)
      }
  }
  private stepFor(pool: Pool, pixels: number) {
    const steps = pool.model.steps ?? []
    let chosen = -1
    for (let step = 0; step < steps.length; step++)
      if (pixels < (steps[step] as PlantStep).pixels) chosen = step
    return chosen
  }
  private shape(pool: Pool) {
    pool.sorted = true
    const from = pool.matrices.array
    let largest = 0
    for (let slot = 0; slot < pool.slots.length; slot++) {
      const at = slot * 16
      const z = (from[at + 14] ?? 0) - this.anchor
      const size = (pool.girths[slot] as number) * pool.bulk
      largest = Math.max(
        largest,
        this.sight.pixels(from[at + 12] ?? 0, from[at + 13] ?? 0, z, size),
      )
    }
    const step = pool.model.steps?.[this.stepFor(pool, largest)]
    for (const { meshes } of pool.drawn)
      for (const [index, mesh] of meshes.entries())
        mesh.geometry =
          step?.geometries[index] ?? (pool.model.parts[index]?.geometry as THREE.BufferGeometry)
  }
  private share(pool: Pool) {
    pool.sorted = true
    const from = pool.matrices.array
    const { girths } = pool
    const share = (name: Drawn['share']) => pool.drawn.find((drawn) => drawn.share === name)
    const close = share('close')
    const apart = share('apart') ?? close
    const shadow = share('shadow')
    const { steps } = pool.model
    const { lean, bulk } = pool
    for (const drawn of pool.drawn) if (drawn.share !== 'mirrored') begin(drawn)
    for (let slot = 0; slot < pool.slots.length; slot++) {
      const at = slot * 16
      const x = from[at + 12] ?? 0
      const y = from[at + 13] ?? 0
      const z = (from[at + 14] ?? 0) - pool.anchor
      const girth = girths[slot] as number
      if (this.sight.sees(x, y, z, girth)) {
        let drawn = steps || this.sight.near(x, z) ? close : apart
        if (steps) {
          drawn = lean[this.stepFor(pool, this.sight.pixels(x, y, z, girth * bulk))] ?? close
        }
        if (drawn) pick(drawn, slot)
      }
      if (shadow && this.sight.shades(x, y, z, girth)) pick(shadow, slot)
    }
    for (const drawn of pool.drawn) if (drawn.share !== 'mirrored') settle(drawn, from)
  }
  reflect(camera: THREE.Camera, along: number) {
    const eye = this.mirrorAt.setFromMatrixPosition(camera.matrixWorld)
    eye.z -= along
    const moved = !(this.mirrorEye.distanceTo(eye) < plantDetail.step)
    if (moved) this.mirrorEye.copy(eye)
    const basis = camera.matrixWorld.elements
    const rx = basis[0] ?? 0
    const ry = basis[1] ?? 0
    const rz = basis[2] ?? 0
    const ux = basis[4] ?? 0
    const uy = basis[5] ?? 0
    const uz = basis[6] ?? 0
    const bx = basis[8] ?? 0
    const by = basis[9] ?? 0
    const bz = basis[10] ?? 0
    const { small, large, car } = plantDetail.mirror
    const face = Math.max(0, camera.parent?.children.indexOf(camera) ?? 0) % mirrorFaces
    const turned = face !== this.mirrorFace
    for (let index = 0; index < this.poolList.length; index++) {
      const pool = this.poolList[index] as Pool
      const mirrored = pool.mirrors[face]
      if (!mirrored) continue
      const from = pool.matrices.array
      const { girths } = pool
      if (moved || !pool.gathered) {
        pool.gathered = true
        pool.nearby.length = 0
        for (let slot = 0; slot < pool.slots.length; slot++) {
          const at = slot * 16
          const girth = girths[slot] as number
          const dx = (from[at + 12] ?? 0) - this.mirrorEye.x
          const dy = (from[at + 13] ?? 0) - this.mirrorEye.y
          const dz = (from[at + 14] ?? 0) - pool.anchor - this.mirrorEye.z
          const reach = (girth < car ? small : large) + girth + plantDetail.step
          if (dx * dx + dy * dy + dz * dz < reach * reach) pool.nearby.push(at)
        }
      }
      begin(mirrored)
      for (let near = 0; near < pool.nearby.length; near++) {
        const at = pool.nearby[near] ?? 0
        const x = (from[at + 12] ?? 0) - eye.x
        const y = (from[at + 13] ?? 0) - eye.y
        const z = (from[at + 14] ?? 0) - pool.anchor - eye.z
        const edge = (girths[at / 16] as number) * Math.SQRT2
        const ahead = -(x * bx + y * by + z * bz)
        if (Math.abs(x * rx + y * ry + z * rz) - ahead > edge) continue
        if (Math.abs(x * ux + y * uy + z * uz) - ahead > edge) continue
        pick(mirrored, at / 16)
      }
      if (turned)
        for (const mesh of pool.mirrors[this.mirrorFace]?.meshes ?? []) mesh.visible = false
      settle(mirrored, from)
    }
    this.mirrorFace = face
  }
  private placed(boulder: Boulder, model: PlantModel, seat: StoneSeat, anchor: number) {
    const { ground, slope } = seat
    const scale = boulder.size / model.span
    this.pose.position.set(boulder.x, ground, anchor - boulder.s)
    this.pose.rotation.set(0, boulder.yaw, 0)
    if (slope && !model.rock) {
      const lean = plantLean.share
      this.normal.set(-slope.x * lean, 1, slope.s * lean).normalize()
      this.tilt.setFromUnitVectors(this.up, this.normal)
      this.pose.quaternion.premultiply(this.tilt)
    }
    if (seat.rest?.model !== model)
      seat.rest = { model, y: this.restingLevel(boulder, model, seat) }
    this.pose.position.y = seat.rest.y
    this.pose.scale.setScalar(scale)
    this.pose.updateMatrix()
    return this.pose.matrix
  }
  private restingLevel(boulder: Boulder, model: PlantModel, { ground, ring }: StoneSeat) {
    const scale = boulder.size / model.span
    const buried = model.rock ? boulder.size * boulderLayout.sink : 0.04
    const { soft, firm, share, relief } = standingLayout.below
    const below =
      Math.min(model.soft ? soft : firm, boulder.size * share) +
      (model.rock && ring ? ringRelief(ring) * relief : 0)
    let gap = -below
    for (const { x, y, z } of model.feet) {
      this.foot.set(x * scale, y * scale, z * scale).applyQuaternion(this.pose.quaternion)
      const level = ring ? ringLevel(ring, ground, this.foot.x, -this.foot.z) : ground
      gap = Math.max(gap, ground - buried + this.foot.y - level)
    }
    const shown = Math.max(0, model.height * scale - buried)
    const most = shown * (model.rock ? standingLayout.rock : standingLayout.plant)
    const settled = Math.min(most, gap + below)
    return ground - model.base * scale - buried - settled
  }
  *prepareSteps(
    list: Boulder[],
    seatOf: (boulder: Boulder) => StoneSeat,
    batch: number,
  ): Steps<PreparedStones> {
    const { revision } = this
    const sorted = new Map<PlantModel, Boulder[]>()
    for (const boulder of this.loaded ? list : []) {
      const model = this.model(boulder.kind)
      if (!model) continue
      const same = sorted.get(model)
      if (same) same.push(boulder)
      else sorted.set(model, [boulder])
    }
    const kinds: PreparedKind[] = []
    let sliced = 0
    for (const [model, members] of sorted) {
      const matrices = new Float32Array(members.length * 16)
      const along = new Float64Array(members.length)
      for (let index = 0; index < members.length; index++) {
        if (sliced++ % batch === 0) yield
        const boulder = members[index] as Boulder
        this.placed(boulder, model, seatOf(boulder), 0).toArray(matrices, index * 16)
        along[index] = boulder.s
      }
      kinds.push({ model, matrices, along, count: members.length })
    }
    return { revision, kinds }
  }
  add(list: Boulder[], seatOf: (boulder: Boulder) => StoneSeat, band: StoneBand) {
    return this.show(finished(this.prepareSteps(list, seatOf, Number.POSITIVE_INFINITY)), band)
  }
  show({ kinds }: PreparedStones, band: StoneBand) {
    const held: [Pool, { index: number }][] = []
    for (const { model, matrices, along, count } of kinds) {
      const pool = this.pool(model, band === 'loose' ? 'loose' : 'standing')
      const first = pool.slots.length
      while (first + count > pool.capacity) this.grow(pool)
      const into = pool.matrices.array
      into.set(matrices, first * 16)
      for (let index = 0; index < count; index++) {
        const slot = { index: first + index }
        pool.slots.push(slot)
        into[slot.index * 16 + 14] = pool.anchor - (along[index] as number)
        measure(pool, slot.index)
        if (pool.band === 'loose') pool.dirty.push(slot.index)
        held.push([pool, slot])
      }
    }
    this.refresh(held)
    return () => {
      const gone = held.splice(0)
      for (const [pool, slot] of gone) {
        const last = pool.slots.pop()
        if (last && last !== slot) {
          pool.slots[slot.index] = last
          last.index = slot.index
        }
        const count = pool.slots.length
        if (slot.index < count) {
          pool.matrices.array.copyWithin(slot.index * 16, count * 16, (count + 1) * 16)
          pool.girths[slot.index] = pool.girths[count] as number
          if (pool.band === 'loose') pool.dirty.push(slot.index)
        }
        if (pool.band === 'standing')
          for (const drawn of pool.drawn) leave(drawn, slot.index, count)
      }
      this.refresh(gone)
    }
  }
  private refresh(held: readonly [Pool, unknown][]) {
    const pools = new Set<Pool>()
    for (const [pool] of held) pools.add(pool)
    for (const pool of pools) {
      this.touch(pool)
      this.flush(pool)
    }
  }
  stand(list: Boulder[], anchor: number) {
    const meshes: THREE.InstancedMesh[] = []
    if (!this.loaded) return meshes
    const sorted = new Map<PlantModel, Boulder[]>()
    for (const boulder of list) {
      const model = this.model(boulder.kind)
      if (!model) continue
      const same = sorted.get(model)
      if (same) same.push(boulder)
      else sorted.set(model, [boulder])
    }
    for (const [model, members] of sorted) {
      const first = model.steps?.find(({ pixels }) => pixels >= leanSteps.sizes[0])
      for (const [index, part] of model.parts.entries()) {
        const mesh = new THREE.InstancedMesh(
          first?.geometries[index] ?? part.light,
          part.material,
          members.length,
        )
        if (!model.rock) rankObject(mesh, drawRank.herbs)
        for (const [member, boulder] of members.entries())
          mesh.setMatrixAt(
            member,
            this.placed(boulder, model, farSeat(boulder, model.rock), anchor),
          )
        mesh.receiveShadow = true
        mesh.computeBoundingSphere()
        meshes.push(mesh)
      }
    }
    return meshes
  }
  private pool(model: PlantModel, band: Pool['band']) {
    let pair = this.pools.get(model)
    if (!pair) {
      pair = new Map()
      this.pools.set(model, pair)
    }
    let pool = pair.get(band)
    if (!pool) {
      const girth = Math.max(
        ...model.parts.map(({ geometry }) => {
          if (!geometry.boundingSphere) geometry.computeBoundingSphere()
          const ball = geometry.boundingSphere
          return ball ? ball.radius + ball.center.length() : 0
        }),
      )
      pool = {
        model,
        band,
        anchor: this.anchor,
        foreseen: Number.NaN,
        matrices: matricesFor(0),
        drawn: [],
        slots: [],
        capacity: 0,
        girth,
        girths: new Float64Array(0),
        bulk: girth > 0 ? model.span / girth : 0,
        sorted: false,
        nearby: [],
        gathered: false,
        dirty: [],
        mirrors: [],
        lean: [],
      }
      pair.set(band, pool)
      this.poolList.push(pool)
      this.grow(pool)
    }
    return pool
  }
  private grow(pool: Pool) {
    const capacity = Math.max(32, pool.capacity * 2)
    const matrices = matricesFor(capacity)
    matrices.array.set(pool.matrices.array)
    pool.matrices = matrices
    const girths = new Float64Array(capacity)
    girths.set(pool.girths)
    pool.girths = girths
    pool.capacity = capacity
    if (!pool.drawn.length) this.open(pool)
    for (const drawn of pool.drawn) {
      if (drawn.share === 'all')
        for (const mesh of drawn.meshes) {
          mesh.dispose()
          mesh.instanceMatrix = matrices
        }
      const seats = new Int32Array(capacity).fill(-1)
      seats.set(drawn.seats)
      drawn.seats = seats
      drawn.picks = new Int32Array(capacity)
      drawn.rounds = new Uint32Array(capacity)
    }
    this.touch(pool)
  }
  private open(pool: Pool) {
    const standing = pool.band === 'standing'
    const draw = (
      home: THREE.Group,
      share: Drawn['share'],
      shape: (part: PlantModel['parts'][number], index: number) => THREE.BufferGeometry,
    ) => {
      const drawn: Drawn = {
        share,
        count: 0,
        matrices: standing ? matricesFor(32) : pool.matrices,
        meshes: [],
        seats: new Int32Array(0),
        slots: new Int32Array(32).fill(-1),
        picks: new Int32Array(0),
        picked: 0,
        rounds: new Uint32Array(0),
        round: 0,
        shifted: false,
        ahead: new BufferSwap(16),
        free: [],
        dirty: [],
      }
      for (const [index, part] of pool.model.parts.entries()) {
        const material =
          pool.band === 'loose' && pool.model.rock ? this.looseLook(part.material) : part.material
        const mesh = new THREE.InstancedMesh(shape(part, index), material, 0)
        if (!pool.model.rock) rankObject(mesh, drawRank.herbs)
        mesh.instanceMatrix = drawn.matrices
        mesh.castShadow = share === 'shadow'
        mesh.receiveShadow = share !== 'shadow'
        mesh.frustumCulled = !standing
        if (standing) mesh.visible = false
        if (share === 'shadow') mesh.layers.set(shadowLayer)
        home.add(mesh)
        drawn.meshes.push(mesh)
      }
      pool.drawn.push(drawn)
      if (share === 'mirrored') pool.mirrors.push(drawn)
      if (share === 'lean') pool.lean.push(drawn)
    }
    if (standing) {
      const { parts, steps } = pool.model
      draw(this.pictured, 'close', ({ geometry }) => geometry)
      if (steps)
        for (const { geometries } of steps)
          draw(this.pictured, 'lean', (part, index) => geometries[index] ?? part.light)
      else if (parts.some(({ geometry, light }) => geometry !== light))
        draw(this.pictured, 'apart', ({ light }) => light)
      draw(this.group, 'shadow', ({ cast, light }) => cast ?? light)
      for (let face = 0; face < mirrorFaces; face++)
        draw(this.mirrored, 'mirrored', ({ cast, light }) => cast ?? light)
    } else draw(this.group, 'all', ({ geometry }) => geometry)
    this.group.refresh()
  }
  private clear(pool: Pool) {
    pool.mirrors.length = 0
    pool.lean.length = 0
    for (const { meshes, ahead } of pool.drawn.splice(0)) {
      ahead.drop()
      for (const mesh of meshes) {
        mesh.removeFromParent()
        mesh.dispose()
      }
    }
  }
  private looseLook(material: THREE.Material) {
    let look = this.looseLooks.get(material)
    if (!look && material instanceof THREE.MeshStandardMaterial) {
      look = loosened(material)
      this.looseLooks.set(material, look)
    }
    return look ?? material
  }
  dispose() {
    this.disposed = true
    for (const look of this.looseLooks.values()) look.dispose()
    for (const { material } of this.warmLooks) material.dispose()
    this.looseLooks.clear()
    for (const pool of this.everyPool()) this.clear(pool)
    this.pools.clear()
    this.poolList.length = 0
    this.group.clear()
    for (const model of this.models.values()) {
      for (const { geometries } of model?.steps ?? [])
        for (const geometry of geometries) geometry.dispose()
      for (const part of model?.parts ?? []) {
        part.geometry.dispose()
        part.light.dispose()
        part.cast?.dispose()
        for (const value of Object.values(part.material))
          if (value instanceof THREE.Texture) value.dispose()
        part.material.dispose()
      }
    }
  }
}
