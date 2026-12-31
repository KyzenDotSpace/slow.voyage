import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import broadleafUrl from '../assets/trees/broadleaf-a.avif'
import bareBroadleafUrl from '../assets/trees/broadleaf-a-bare.avif'
import spreadingUrl from '../assets/trees/broadleaf-b.avif'
import bareSpreadingUrl from '../assets/trees/broadleaf-b-bare.avif'
import bushUrl from '../assets/trees/bush-a.avif'
import bareBushUrl from '../assets/trees/bush-a-bare.avif'
import leafyBushUrl from '../assets/trees/bush-b.avif'
import bareLeafyBushUrl from '../assets/trees/bush-b-bare.avif'
import coniferUrl from '../assets/trees/conifer.avif'
import slenderUrl from '../assets/trees/slender.avif'
import bareSlenderUrl from '../assets/trees/slender-bare.avif'
import { BoleMemory, boleKey } from './bole-memory'
import { shadeClouds } from './cloud-shade'
import { samePlace } from './crown-core'
import {
  barkTone,
  evened,
  eveningTone,
  type LeafLook,
  leafLook,
  lookKey,
  paleShader,
  paleTones,
} from './dry-leaves'
import { farGround, farGroundShader } from './far-ground'
import {
  firstCopyFor,
  framePacer,
  loadFull,
  loadLighter,
  type Picture,
  sharpenLater,
} from './first-look'
import { sharpness } from './graphics'
import { hazeByVertex, lightMatte, shadeByVertex, skipSun } from './leaf-light'
import {
  hangLeaves,
  hangsLow,
  hemLine,
  hugHead,
  hugLayout,
  hugShrub,
  hugTable,
  hugTree,
  leafHem,
  noSpan,
  type Outline,
  pictureOutline,
  rimCard,
  spanLeaf,
  thinSpans,
} from './leaf-outline'
import { calmTint, seasonTone, stockDust, stockLeaves, vary } from './leafage'
import { type Leafage, type Scene, treeSlots } from './scenes/scene'
import { storage } from './settings'
import { shrubClumpChunk, shrubWholeChunk } from './shrub-clumps'
import { leafCut, shrubStems, stemChunk, stemGeometry, stemLook } from './shrub-stems'
import { firstCopyOf, lighter } from './slow-link'
import { loadImage } from './steady-load'
import { shadeTerrain } from './terrain-light'
import { stepFrom, takesStep } from './tree-cards'
import type { FarPlant } from './tree-pool'
import { random, type Season } from './world'

export const treePhotos = [
  broadleafUrl,
  spreadingUrl,
  bushUrl,
  leafyBushUrl,
  coniferUrl,
  slenderUrl,
] as const
export const evergreenTile = 4
export const bareTreePhotos = [
  bareBroadleafUrl,
  bareSpreadingUrl,
  bareBushUrl,
  bareLeafyBushUrl,
  null,
  bareSlenderUrl,
] as const
export const bareSnow = { edge: 0.5, body: 0.2 }
export const bareCrown = 0.45
export const treeVariety = { warm: 0.2, cool: 0.16, shade: 1.6, grove: 0.14 }
export const leafGrade = {
  level: 0.085,
  flatten: stockLeaves.flatten,
  keep: stockLeaves.keep,
  tone: stockLeaves.tone,
  turned: stockLeaves.turned,
  bark: [0.32, 0.33, 0.35] as const,
  root: 0.4,
}
export const crownForms = {
  broad: [0.6, 0.24, 0.48],
  spreading: [0.66, 0.33, 0.45],
  shrub: [0.42, 0.42, 0.5],
  conifer: [0.4, 0.55, 0.36],
  slender: [0.56, 0.42, 0.18],
} as const
export const crownLight = {
  wrap: 0.45,
  under: stockLeaves.under,
  inside: 0.85,
  through: stockLeaves.through,
  glow: [1.15, 1, 0.45],
  fill: 0.19,
  tint: [0.86, 1, 0.5] as const,
  shelter: 0.7,
}
export const crownClearance = { hidden: 2.6, shown: 3 }
export const pictureWait = 1000
export const leafTint = { soft: 0.2, bark: barkTone }
export const barkMoss = { fade: 0.85, root: 0.2, tone: [0.7, 0.85, 0.6] as const }
export const crownLayers = { depth: 0.55, rim: 0.5, ragged: 0.45, lean: 0.3 }
export const crownEdge = {
  blend: [1.6, 2.4],
  lobe: [17, 23],
  leaf: 0.36,
  middle: 0.62,
  swing: 0.26,
} as const
export const crownRag = {
  lobes: 7,
  edge: [0.6, 1.05],
  notch: 0.85,
  hole: 0.07,
  shade: 0.16,
  fade: [220, 420],
  crown: [0.32, 0.46],
  holeReach: [120, 150],
  holeWide: [0.72, 0.85],
  fray: 0.4,
  leaf: 0.25,
} as const
export const edgeOn = { hidden: 0.1, shown: 0.32 }
export const boleRound = 4
export const boleNormalShader = `vec3 boleNormal(vec3 outward, vec3 view, vec3 up, float round) {
vec3 ahead = normalize(view - up * dot(view, up));
vec3 side = outward * round;
side -= up * dot(side, up);
side -= ahead * dot(side, ahead);
return normalize(side + ahead * sqrt(max(1.0 - dot(side, side), 0.0)));
}`
export const woodFill = {
  reach: [170, 240],
  rise: 0.08,
  width: 0.34,
  foot: 0.24,
  grain: [9, 6],
  shade: [0.05, 0.056, 0.04],
  neighbour: 1.3,
} as const
export const woodFillChunk = `if (foliageStand > 0.5 && (foliageKind < 1.5 || (foliageKind > 4.5 && foliageKind < 5.5))) {
vec3 woodShape = foliageKind < 0.5 ? ${vector(crownForms.broad)} : foliageKind < 1.5 ? ${vector(crownForms.spreading)} : ${vector(crownForms.slender)};
float woodHeight = foliageUnit.y * woodShape.y + woodShape.x;
float woodTop = woodShape.x - woodShape.y + ${woodFill.rise.toFixed(2)};
float woodSide = length(foliageUnit.xz) * woodShape.z;
float woodGrain = fract(sin(dot(floor(vec2(woodSide * ${woodFill.grain[0].toFixed(1)} * 2.0, woodHeight * ${woodFill.grain[1].toFixed(1)} * 2.0)) + foliagePhase * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
float woodWidth = mix(${woodFill.foot.toFixed(2)}, ${woodFill.width.toFixed(2)}, smoothstep(0.0, woodTop, woodHeight)) * (0.75 + 0.45 * woodGrain);
float woodReach = smoothstep(${woodFill.reach[0].toFixed(1)}, ${woodFill.reach[1].toFixed(1)}, foliageDistance);
float woodDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
if (woodHeight < woodTop - 0.06 * woodGrain && woodSide < woodWidth && woodReach > woodDither) diffuseColor = vec4(${vector(woodFill.shade)} * mix(1.0, 1.35, woodGrain), 1.0);
}`
export const crownGrain = { cells: 380, pixels: 2, octaves: 6 } as const

export function crownGrainOctaves(step: number) {
  const level = Math.min(crownGrain.octaves, Math.max(0, Math.log2(step * crownGrain.pixels)))
  const fine = Math.floor(level)
  return { fine: 2 ** -fine, coarse: 2 ** -(fine + 1), blend: level - fine }
}

const grainOf = (scale: string) =>
  `fract(sin(dot(floor(clusterSpot * ${scale}), vec2(12.9898, 78.233))) * 43758.5453)`

export const crownRagChunk = `if (foliageKind < 1.5 && clusterRim < 0.001 && foliageDistance < ${crownRag.fade[1].toFixed(1)}) {
float crownOuter = length(vec3(foliageUnit.x, max(foliageUnit.y, 0.0), foliageUnit.z));
vec2 crownHeart = vec2(0.5, foliageKind < 0.5 ? ${crownForms.broad[0].toFixed(2)} : ${crownForms.spreading[0].toFixed(2)});
vec2 crownRay = crownHeart + (fract(vMapUv * vec2(2.0, 3.0)) - crownHeart) * (${crownRag.edge[0].toFixed(2)} / max(crownOuter, ${crownRag.edge[0].toFixed(2)}));
vec2 lobeUv = crownRay * ${(crownRag.lobes * 6.2832).toFixed(4)} + foliagePhase * ${(6.2832 * 6.2832).toFixed(4)};
float crownLobe = (sin(lobeUv.x + sin(lobeUv.y * ${(4.7 / 6.2832).toFixed(5)}) * 1.8) + sin(lobeUv.y + sin(lobeUv.x * ${(5.3 / 6.2832).toFixed(5)}) * 1.8)) * 0.25;
float crownRagged = (1.0 - smoothstep(${crownRag.fade[0].toFixed(1)}, ${crownRag.fade[1].toFixed(1)}, foliageDistance)) * smoothstep(${crownRag.crown[0].toFixed(2)}, ${crownRag.crown[1].toFixed(2)}, crownRay.y);
float crownHoles = (1.0 - smoothstep(${crownRag.holeReach[0].toFixed(1)}, ${crownRag.holeReach[1].toFixed(1)}, foliageDistance)) * foliageWide;
if (crownLobe + min(sampledDiffuseColor.g * ${(crownRag.fray / crownRag.leaf).toFixed(1)}, ${crownRag.fray.toFixed(2)}) < (smoothstep(${crownRag.edge[0].toFixed(2)}, ${crownRag.edge[1].toFixed(2)}, crownOuter) * ${crownRag.notch.toFixed(2)} + crownHoles) * crownRagged - ${(0.5 - crownRag.fray / 2).toFixed(2)}) discard;
diffuseColor.rgb *= 1.0 + crownLobe * ${(crownRag.shade * 2).toFixed(2)} * crownRagged;
}`

const atlasColumns = 2
const atlasRows = 3
const edgeBlend = 1 / (1 / crownEdge.blend[0] - 1 / crownEdge.blend[1])
export const crownGrainChunk = `if (clusterRim > ${crownLayers.rim.toFixed(2)}) {
float clusterNear = clamp(${(edgeBlend / crownEdge.blend[0]).toFixed(2)} - foliageStep.y * ${((edgeBlend * crownGrain.cells) / atlasRows).toFixed(1)}, 0.0, 1.0) * max(max(foliageLeaf, foliageTurned), foliageSnow);
float clusterGrain = 0.0;
if (clusterNear < 1.0) {
vec2 clusterSpot = vMapUv * ${crownGrain.cells.toFixed(1)};
vec2 clusterStep = foliageStep * vec2(${(crownGrain.cells / atlasColumns).toFixed(1)}, ${(crownGrain.cells / atlasRows).toFixed(1)});
float clusterLevel = clamp(log2(max(max(clusterStep.x, clusterStep.y), 1e-4) * ${crownGrain.pixels.toFixed(1)}), 0.0, ${crownGrain.octaves.toFixed(1)});
float clusterFine = exp2(-floor(clusterLevel));
clusterGrain = mix(${grainOf('clusterFine')}, ${grainOf('clusterFine * 0.5')}, fract(clusterLevel));
}
if (clusterNear > 0.0) {
vec2 clusterWave = sin(foliageCluster / clusterRim * vec2(${crownEdge.lobe.map((value) => value.toFixed(1)).join(', ')}));
clusterGrain = mix(clusterGrain, ${crownEdge.middle.toFixed(3)} + ${crownEdge.swing.toFixed(3)} * clusterWave.x * clusterWave.y - ${crownEdge.leaf.toFixed(3)} * sqrt(sampledDiffuseColor.g), clusterNear);
}
if (clusterRim > ${crownLayers.rim.toFixed(2)} + ${crownLayers.ragged.toFixed(2)} * clusterGrain) discard;
}`

function vector(values: readonly number[]) {
  return `vec3(${values.map((value) => value.toFixed(3)).join(', ')})`
}

export const leafFillChunk = `#ifdef USE_MAP
float foliageDim = 1.0 - foliageWrap * crownWeight;
outgoingLight += diffuseColor.rgb * directionalLights[0].color * foliageCloud * RECIPROCAL_PI * ${vector(crownLight.tint)} * (leafFill * foliageDim * foliageDim * mix(${crownLight.shelter.toFixed(2)}, 1.0, foliageOpen) * max(foliageLeaf, foliageTurned));
#endif`

export function leafFill(facing: number, weight: number, open: number) {
  const { wrap, fill, shelter } = crownLight
  const lit = Math.min(1, Math.max(0, (facing + wrap) / (1 + wrap)))
  return fill * (1 - lit * weight) ** 2 * (shelter + (1 - shelter) * open)
}
const crownShapes: Record<
  number,
  { count: number; low: number; high: number; reach: (level: number) => number }
> = {
  0: { count: 9, low: 0.42, high: 0.76, reach: () => 0.38 },
  1: { count: 10, low: 0.42, high: 0.88, reach: () => 0.39 },
  4: { count: 10, low: 0.2, high: 0.78, reach: (level) => 0.31 * ((0.92 - level) / 0.67) },
  5: { count: 6, low: 0.2, high: 0.86, reach: () => 0.15 },
}

export const farShrub = {
  cards: [
    [1, 3, 4, 5, 7],
    [2, 3, 4, 5, 7],
  ],
  grow: 1.04,
} as const

export const boleLayout = {
  root: 0.35,
  wide: 0.22,
  narrow: 0.12,
  segments: 6,
  kinds: [0, 1, 4, 5],
  ceiling: 0.6,
  probe: 128,
} as const

export function crownBase(alpha: ArrayLike<number>, width: number, height: number) {
  let trunk = false
  let branches = -1
  for (let row = height - 1; row >= 0; row--) {
    let left = width
    let right = -1
    for (let column = 0; column < width; column++)
      if ((alpha[(row * width + column) * 4 + 3] ?? 0) > 128) {
        left = Math.min(left, column)
        right = column
      }
    const span = (right - left + 1) / width
    if (right < 0) continue
    if (span <= boleLayout.narrow) {
      if (branches < 0) trunk = true
      continue
    }
    if (trunk && branches < 0) branches = row
    if (span >= boleLayout.wide) return trunk ? (height - 1 - branches) / height : 0
  }
  return 0
}

function boleSteps(base: number) {
  const rows = boleLayout.segments
  const baseStep = Math.min(Math.max(Math.round(base * rows), 1), rows - 1)
  const rootStep = Math.min(Math.round(base * boleLayout.root * rows), baseStep - 1)
  return { baseStep, rootStep, root: rootStep > 0 ? base * boleLayout.root : 0 }
}

export function cardRows(bases: readonly number[], lift: number) {
  const rows = new Set([0, 2, boleLayout.segments])
  if (lift > 0)
    for (const base of bases)
      if (base > 0) {
        const { baseStep, rootStep } = boleSteps(base)
        rows.add(baseStep).add(rootStep)
      }
  return [...rows].sort((a, b) => a - b)
}

export function farCardGeometry(full: THREE.BufferGeometry) {
  const far = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(full.attributes)) far.setAttribute(name, attribute)
  thinSpans(far)
  far.setIndex(new THREE.BufferAttribute(new Uint16Array(boleLayout.segments * 18), 1))
  far.boundingSphere = full.boundingSphere
  return far
}

export function layCardRows(card: THREE.BufferGeometry, rows: readonly number[]) {
  const { index } = card
  if (!index) return
  const { segments } = boleLayout
  let at = 0
  for (let side = 0; side < 3; side++)
    for (let step = 1; step < rows.length; step++) {
      const upper = (side * (segments + 1) + segments - (rows[step] ?? 0)) * 2
      const lower = (side * (segments + 1) + segments - (rows[step - 1] ?? 0)) * 2
      for (const vertex of [upper, lower, upper + 1, lower, lower + 1, upper + 1])
        index.setX(at++, vertex)
    }
  index.needsUpdate = true
  card.setDrawRange(0, at)
}

export function farShrubGeometry(full: THREE.BufferGeometry, cards: readonly number[]) {
  const far = new THREE.BufferGeometry()
  for (const [name, attribute] of Object.entries(full.attributes)) {
    const size = attribute.itemSize * 4
    const values = new Float32Array(cards.length * size)
    for (const [place, card] of cards.entries())
      values.set(attribute.array.subarray(card * size, (card + 1) * size), place * size)
    far.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize))
  }
  const position = far.getAttribute('position')
  const middle = new THREE.Vector3()
  const vertex = new THREE.Vector3()
  for (let first = 0; first < position.count; first += 4) {
    middle.set(0, 0, 0)
    for (let index = first; index < first + 4; index++)
      middle.addScaledVector(vertex.fromBufferAttribute(position, index), 0.25)
    for (let index = first; index < first + 4; index++) {
      vertex.fromBufferAttribute(position, index).sub(middle).multiplyScalar(farShrub.grow)
      vertex.add(middle)
      position.setXYZ(index, vertex.x, vertex.y, vertex.z)
    }
  }
  const spans = far.getAttribute('leafSpan')
  for (let index = 0; index < spans.count; index++)
    for (const axis of [0, 1, 2])
      spans.setComponent(index, axis, spans.getComponent(index, axis) * farShrub.grow)
  far.setIndex(cards.flatMap((_, card) => [0, 2, 1, 2, 3, 1].map((vertex) => card * 4 + vertex)))
  far.boundingSphere = full.boundingSphere
  far.userData.leaves = cards.length * 6
  return far
}

export function boleVertex(y: number, base: number) {
  if (base <= 0) return y
  const step = Math.round(y * boleLayout.segments)
  const { baseStep, rootStep, root } = boleSteps(base)
  if (step === baseStep) return base
  if (step === rootStep && root > 0) return root
  return y
}

export function boleHeight(y: number, base: number, lift: number) {
  if (base <= 0 || lift <= 0) return y
  const { root } = boleSteps(base)
  if (y <= root) return y
  if (y >= base) return y + lift
  return root + ((y - root) * (base + lift - root)) / (base - root)
}

export interface CrownCluster {
  x: number
  y: number
  z: number
  turn: number
  lean: number
  size: number
  u: number
  v: number
}

export function crownClusters(variant: number) {
  const shape = crownShapes[variant]
  const clusters: CrownCluster[] = []
  if (!shape) return clusters
  const rng = random(4177 + variant * 613)
  for (let index = 0; index < shape.count; index++) {
    const level = shape.low + ((index + 0.5) / shape.count) * (shape.high - shape.low)
    const reach = shape.reach(level)
    const turn = index * 2.399963 + Math.PI / 6 + (rng() - 0.5) * 0.3
    const size = Math.min(0.42, Math.max(0.16, reach * 1.15))
    const radius = reach * crownLayers.depth
    clusters.push({
      x: Math.cos(turn) * radius,
      y: level,
      z: Math.sin(turn) * radius,
      turn,
      lean: (rng() - 0.3) * crownLayers.lean,
      size,
      u: Math.min(0.98 - size / 2, Math.max(0.02 + size / 2, 0.5 + (rng() - 0.5) * reach * 0.5)),
      v: Math.min(0.98 - size / 2, Math.max(0.02 + size / 2, level)),
    })
  }
  return clusters
}

export function leafShare(red: number, green: number, blue: number) {
  const reach = Math.min(
    1,
    Math.max(
      0,
      (green - Math.max(red * 0.98, blue * 1.15)) / Math.max(green, 0.001) / leafTint.soft,
    ),
  )
  return reach * reach * (3 - 2 * reach)
}

export function crownShown(distance: number, width: number) {
  const { hidden, shown } = crownClearance
  const reach = Math.min(1, Math.max(0, (distance - width / 2 - hidden) / (shown - hidden)))
  return reach * reach * (3 - 2 * reach)
}

export function treeTint(color: THREE.Color, shade: number, warm: number, cool: number) {
  const sway = Math.abs(warm % 1) - 0.5
  const drift = Math.abs(cool % 1) - 0.5
  return color.setRGB(
    shade * (1 + sway * 2 * treeVariety.warm),
    shade,
    shade * (1 + drift * 2 * treeVariety.cool),
  )
}

export function treeShade(shade: number) {
  return Math.max(0.45, 1 + (shade - 1) * treeVariety.shade)
}

function groveLattice(column: number, row: number) {
  const value = Math.sin(column * 127.1 + row * 311.7) * 43758.5453
  return value - Math.floor(value)
}

export function groveCast(x: number, s: number, scale = 90) {
  const u = x / scale
  const v = s / scale
  const column = Math.floor(u)
  const row = Math.floor(v)
  const tx = (u - column) * (u - column) * (3 - 2 * (u - column))
  const ts = (v - row) * (v - row) * (3 - 2 * (v - row))
  const near = groveLattice(column, row) * (1 - tx) + groveLattice(column + 1, row) * tx
  const far = groveLattice(column, row + 1) * (1 - tx) + groveLattice(column + 1, row + 1) * tx
  return (near * (1 - ts) + far * ts) * 2 - 1
}

export function plantTint(color: THREE.Color, shade: number, x: number, s: number) {
  const grove = groveCast(x, s)
  const patch = groveCast(x + 517, s - 291, 23)
  treeTint(color, treeShade(shade) * (1 + grove * treeVariety.grove), x * 0.37, s * 0.53)
  color.r *= 1 + (grove * 0.6 + patch * 0.4) * treeVariety.warm * 0.6
  return color
}

export function sownTint(
  color: THREE.Color,
  plant: { variant: number; x: number; s: number },
  shade: number,
  crowd: number,
  leafage: Leafage | null,
  relief: THREE.Color,
  season: Season,
) {
  plantTint(color, shade, plant.x, plant.s)
  const evergreen = plant.variant === evergreenTile
  if (evergreen) color.multiply(relief)
  if (!leafage) return color
  const bush = plant.variant === 2 || plant.variant === 3
  const [red, green, blue] = evergreen
    ? seasonTone(leafage.evergreen, season)
    : bush
      ? leafage.shrub
      : stockCast
  const slot = treeSlots[plant.variant] ?? 'broadleaf'
  const [warm, mid, cool] = leafage.kinds?.[slot] ?? stockCast
  const rust = season === 'autumn' && !evergreen && !(bush && leafage.dust)
  vary(color, leafage, plant.x, plant.s, crowd, rust)
  if (!rust) calmTint(color, leafage.calm?.[slot] ?? 1)
  color.r *= red * warm
  color.g *= green * mid
  color.b *= blue * cool
  return color
}

export function plantPose(
  pose: THREE.Object3D,
  x: number,
  s: number,
  yaw: number,
  width: number,
  height: number,
) {
  const skew = Math.sin(2.19 * x - 0.57 * s)
  const reach = Math.cos(0.73 * x + 1.93 * s)
  const lean = height < 5 ? 0.07 : 0.038
  pose.rotation.set(reach * lean, yaw, skew * lean, 'YXZ')
  pose.scale.set(width * (1 + 0.14 * reach), height, width * (1 + 0.17 * skew))
  pose.updateMatrix()
  return pose.matrix
}

export const hillsideLean = { share: 0.75, most: 0.7 } as const

export function followSlope(matrix: THREE.Matrix4, slopeX: number, slopeS: number) {
  const steep = Math.hypot(slopeX, slopeS) * hillsideLean.share
  const ease = hillsideLean.share * Math.min(1, hillsideLean.most / Math.max(steep, 1e-6))
  const { elements } = matrix
  for (const column of [0, 4, 8])
    elements[column + 1] =
      (elements[column + 1] ?? 0) +
      ease * (slopeX * (elements[column] ?? 0) - slopeS * (elements[column + 2] ?? 0))
  return matrix
}

const stockCast = [1, 1, 1] as const

export const evergreenTone = { kept: 0.25 }

export function evergreenRelief(tint: string | null, relief = new THREE.Color()) {
  if (!tint) return relief.setRGB(1, 1, 1)
  relief.set(tint)
  const level = (relief.r + relief.g + relief.b) / 3
  const ease = 1 - evergreenTone.kept
  return relief.setRGB(
    (level / Math.max(0.05, relief.r)) ** ease,
    (level / Math.max(0.05, relief.g)) ** ease,
    (level / Math.max(0.05, relief.b)) ** ease,
  )
}

export function leafy(red: number, green: number, blue: number) {
  return green > red * 0.98 && green > blue * 1.15
}

export function autumnLeaf(red: number, green: number, blue: number, mix: number) {
  if (!leafy(red, green, blue)) return [red, green, blue] as const
  const light = (0.3 * red + 0.59 * green + 0.11 * blue) * 1.18
  const warm = Math.min(1, Math.max(0, mix))
  const gold = Math.min(1, Math.max(0, -mix))
  const hue = [
    0.9 + 0.2 * warm - 0.1 * gold,
    0.7 - 0.15 * warm + 0.1 * gold,
    0.26 - 0.06 * warm - 0.22 * gold,
  ] as const
  const weight = 0.3 * hue[0] + 0.59 * hue[1] + 0.11 * hue[2]
  return [
    Math.min(255, (light * hue[0]) / weight),
    Math.min(255, (light * hue[1]) / weight),
    Math.min(255, (light * hue[2]) / weight),
  ] as const
}

export const stockTurn = [0, 1] as const

export function turnedWarmth(share: number, turn: readonly [number, number] = stockTurn) {
  return turn[0] + (turn[1] - turn[0]) * share
}

export function snowDusted(red: number, green: number, blue: number, cover: number) {
  const amount = Math.min(1, Math.max(0, cover)) * 0.55
  return [
    red + (226 - red) * amount,
    green + (233 - green) * amount,
    blue + (236 - blue) * amount,
  ] as const
}

function patch(x: number, y: number, grain = 3) {
  const value = Math.sin((x >> grain) * 127.1 + (y >> grain) * 311.7) * 43758.5453
  return value - Math.floor(value)
}

export const snowReach = 5
const photoBand = 64

function* drawPhoto(
  context: CanvasRenderingContext2D,
  photo: CanvasImageSource,
  left: number,
  top: number,
  variant: number,
  season: Season,
  tileSize: number,
  bare = false,
  turn: readonly [number, number] = stockTurn,
) {
  context.drawImage(photo, left, top, tileSize, tileSize)
  if (season === 'summer') return
  const image = context.getImageData(left, top, tileSize, tileSize)
  yield* recolour(image, 0, 0, variant, season, tileSize, bare, turn)
  context.putImageData(image, left, top)
}

export function* recolour(
  { data, width }: Pick<ImageData, 'data' | 'width'>,
  left: number,
  top: number,
  variant: number,
  season: Season,
  tileSize: number,
  bare: boolean,
  turn: readonly [number, number] = stockTurn,
) {
  const reach = Math.max(1, Math.round((snowReach * tileSize) / atlasTile.full))
  for (let y = 0; y < tileSize; y++) {
    if (y % photoBand === photoBand - 1) yield
    for (let x = 0; x < tileSize; x++) {
      const index = ((top + y) * width + left + x) * 4
      if ((data[index + 3] ?? 0) === 0) continue
      const red = data[index] ?? 0
      const green = data[index + 1] ?? 0
      const blue = data[index + 2] ?? 0
      const open = y < reach || (data[index + 3 - reach * width * 4] ?? 0) < 60
      const colour =
        season === 'autumn'
          ? variant === evergreenTile
            ? ([red, green, blue] as const)
            : autumnLeaf(
                red,
                green,
                blue,
                turnedWarmth(
                  patch(x + variant * 57, y, 6) * 0.7 + patch(x, y + variant * 31, 3) * 0.3,
                  turn,
                ),
              )
          : bare
            ? snowDusted(red, green, blue, open ? bareSnow.edge : patch(x, y) * bareSnow.body)
            : snowDusted(red, green, blue, open ? 1 : patch(x, y) * 0.45)
      data[index] = colour[0]
      data[index + 1] = colour[1]
      data[index + 2] = colour[2]
    }
  }
}

export const atlasTile = { full: 768, first: 384, coarse: 256 }
const tileBleed = 1.5

function tileCorner(variant: number, tile: number) {
  const row = atlasRows - 1 - Math.floor(variant / atlasColumns)
  return [(variant % atlasColumns) * tile, row * tile] as const
}

export function atlasShift(variant: number) {
  return [(variant % atlasColumns) / atlasColumns, Math.floor(variant / atlasColumns) / atlasRows]
}
const paintSize = 512
function drawConifer(context: CanvasRenderingContext2D, season: Season) {
  const rng = random(5489)
  context.strokeStyle = '#514b3c'
  context.lineWidth = 9
  context.beginPath()
  context.moveTo(256, 503)
  context.lineTo(256, 48)
  context.stroke()
  for (let layer = 15; layer >= 0; layer--) {
    const y = 58 + layer * 25
    const width = (19 + layer * 9.7) * (0.76 + rng() * 0.36)
    const leftWidth = width * (0.85 + rng() * 0.3)
    const rightWidth = width * (0.85 + rng() * 0.3)
    const hue = season === 'winter' ? 142 : 118
    const lightness = 20 + rng() * 7
    context.fillStyle = `hsl(${hue} 24% ${lightness}%)`
    context.beginPath()
    context.moveTo(256, y - 18)
    context.lineTo(256 - leftWidth, y + 31)
    for (let i = 0; i <= 12; i++) {
      const fraction = i / 12
      context.lineTo(256 - leftWidth + fraction * (leftWidth + rightWidth), y + 23 + rng() * 15)
    }
    context.lineTo(256 + rightWidth, y + 31)
    context.closePath()
    context.fill()
    for (const side of [-1, 1]) {
      const branchWidth = side < 0 ? leftWidth : rightWidth
      for (let twig = 0; twig < 36; twig++) {
        const t = rng()
        const x = 256 + side * branchWidth * t
        const branchY = y + 20 * t + rng() * 12
        context.strokeStyle = `hsl(${hue + rng() * 12} ${22 + rng() * 13}% ${lightness + 3 + rng() * 10}%)`
        context.lineWidth = 2 + rng() * 2
        context.beginPath()
        context.moveTo(x - side * 8, branchY - 9)
        context.lineTo(x + side * 7, branchY + 8 + rng() * 8)
        context.stroke()
      }
      if (season === 'winter' && rng() < 0.45) {
        context.strokeStyle = '#cbd7d1'
        context.lineWidth = 2 + rng() * 2
        context.beginPath()
        context.moveTo(256 + side * width * 0.08, y + 1)
        context.lineTo(256 + side * width * 0.52, y + 10)
        context.stroke()
      }
    }
  }
}
function canopy(
  context: CanvasRenderingContext2D,
  rng: () => number,
  season: Season,
  centers: { x: number; y: number; radius: number }[],
) {
  const hue = season === 'autumn' ? 24 + rng() * 18 : 80 + rng() * 12
  for (const center of centers) {
    const phase = rng() * Math.PI * 2
    const lobes = 6 + Math.floor(rng() * 4)
    for (let lobe = 0; lobe < lobes; lobe++) {
      const angle = phase + (lobe / lobes) * Math.PI * 2
      const reach = center.radius * (0.35 + rng() * 0.35)
      const clusterX = center.x + Math.cos(angle) * reach
      const clusterY = center.y + Math.sin(angle) * reach * 0.85
      const radius = center.radius * (0.26 + rng() * 0.19)
      const light = 0.27 - Math.cos(angle) * 0.025 - Math.sin(angle) * 0.045
      for (let leaf = 0; leaf < 110; leaf++) {
        const direction = rng() * Math.PI * 2
        const distance = Math.sqrt(rng())
        const boundary = 1 + Math.sin(direction * 3 + phase) * 0.16
        const nx = Math.cos(direction) * distance
        const ny = Math.sin(direction) * distance
        const x = clusterX + nx * radius * boundary
        const y = clusterY + ny * radius * boundary * 0.8
        const shade = light - nx * 0.03 - ny * 0.055 + (rng() - 0.5) * 0.08
        const saturation = season === 'autumn' ? 51 + rng() * 16 : 30 + rng() * 13
        context.fillStyle = `hsl(${hue + rng() * 9} ${saturation}% ${shade * 100}%)`
        context.beginPath()
        context.ellipse(x, y, 2 + rng() * 3, 1.2 + rng() * 2.5, direction, 0, Math.PI * 2)
        context.fill()
      }
    }
  }
}
function drawTree(context: CanvasRenderingContext2D, variant: number, season: Season) {
  if (variant === 4) {
    drawConifer(context, season)
    return
  }
  if (variant === 5) {
    context.save()
    context.translate(256, 0)
    context.scale(0.58, 1)
    context.translate(-256, 0)
    drawTree(context, 1, season)
    context.restore()
    return
  }
  const rng = random(324 + variant * 981)
  const centers: { x: number; y: number; radius: number }[] = []
  if (variant >= 2) {
    context.strokeStyle = '#68634d'
    context.lineWidth = 5
    if (season === 'winter') {
      for (let i = 0; i < 12; i++) {
        const x = 90 + rng() * 330
        const y = 220 + rng() * 180
        context.beginPath()
        context.moveTo(256 + (rng() - 0.5) * 45, 503)
        context.quadraticCurveTo(256, 385, x, y)
        context.moveTo(x, y)
        context.lineTo(x + (rng() - 0.5) * 65, y - 20 - rng() * 45)
        context.stroke()
      }
      return
    }
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2
      const x = 256 + Math.cos(angle) * (85 + rng() * 60)
      const y = 266 + Math.sin(angle) * (85 + rng() * 60)
      context.beginPath()
      context.moveTo(256, 320)
      context.quadraticCurveTo(256, 256, x, y)
      context.stroke()
      centers.push({ x, y, radius: 42 + rng() * 27 })
    }
    centers.push({ x: 256, y: 280, radius: 80 })
    canopy(context, rng, season, centers)
    return
  }
  function branch(
    x: number,
    y: number,
    length: number,
    angle: number,
    width: number,
    depth: number,
  ) {
    const endX = x + Math.sin(angle) * length
    const endY = y - Math.cos(angle) * length
    context.strokeStyle = depth > 2 ? '#625e4b' : '#77715b'
    context.lineWidth = width
    context.lineCap = 'round'
    context.beginPath()
    context.moveTo(x, y)
    context.quadraticCurveTo(
      x + Math.sin(angle) * length * 0.3 + width * 0.3,
      y - length * 0.5,
      endX,
      endY,
    )
    context.stroke()
    if (depth === 0) {
      centers.push({ x: endX, y: endY, radius: 39 + rng() * 18 })
      return
    }
    branch(
      endX,
      endY,
      length * (0.56 + rng() * 0.2),
      angle - 0.4 - rng() * 0.5,
      width * 0.58,
      depth - 1,
    )
    branch(
      endX,
      endY,
      length * (0.56 + rng() * 0.2),
      angle + 0.4 + rng() * 0.5,
      width * 0.58,
      depth - 1,
    )
    if (depth > 1)
      branch(endX, endY, length * 0.8, angle + (rng() - 0.5) * 0.25, width * 0.54, depth - 1)
  }
  branch(256, 498, 112, (rng() - 0.5) * 0.14, 20 + variant * 1.5, 3)
  if (season !== 'winter') {
    centers.push(
      { x: 146 + variant * 8, y: 246 - variant * 18, radius: 65 },
      { x: 358 - variant * 12, y: 224 + variant * 16, radius: 68 },
      { x: 194 - variant * 8, y: 156 + variant * 20, radius: 74 },
      { x: 285 + variant * 14, y: 143 - variant * 6, radius: 71 },
      { x: 254, y: 222, radius: 58 },
    )
    canopy(context, rng, season, centers)
  } else {
    context.strokeStyle = '#e7ebe4'
    context.lineWidth = 2
    for (const center of centers) {
      context.beginPath()
      context.moveTo(center.x - 8, center.y - 1)
      context.lineTo(center.x + 5, center.y - 3)
      context.stroke()
    }
  }
}
export const dustLook = { ...stockDust, floor: 0.55, lift: 0.5 } as const

const boleMemory = new BoleMemory(import.meta.env.PROD ? storage() : null)

export class Foliage {
  stale = false
  private loads = 0
  private waiting: ReturnType<typeof setTimeout> | undefined
  canvas: HTMLCanvasElement
  texture: THREE.CanvasTexture
  treeMaterial: THREE.MeshStandardMaterial
  dustMaterial: THREE.MeshStandardMaterial
  shadowMaterial: THREE.MeshDepthMaterial
  leafNormals = { value: 1 }
  private look: LeafLook = 'shared'
  private leafage: Leafage | null = null
  private groundLight = 1
  grades = {
    leafTone: { value: new THREE.Vector4(...leafGrade.tone, 0) },
    leafTurned: { value: new THREE.Vector4(...leafGrade.turned, 0) },
    leafKeep: { value: leafGrade.keep as number },
    leafFlatten: { value: -leafGrade.flatten },
    leafUnder: { value: crownLight.under as number },
    leafThrough: { value: crownLight.through as number },
    leafFill: { value: crownLight.fill },
    stemTone: { value: new THREE.Vector4(...stemLook.tone, leafTint.bark) },
  }
  dust = {
    dustTone: { value: new THREE.Vector3(...dustLook.tone) },
    dustCover: { value: dustLook.cover as number },
  }
  treeGeometries: THREE.BufferGeometry[] = []
  distantTreeGeometries: THREE.BufferGeometry[] = []
  winterShrubGeometries: THREE.BufferGeometry[] = []
  farCard: THREE.BufferGeometry
  farShrubs: THREE.BufferGeometry[]
  photos: (Picture | null)[] = treePhotos.map(() => null)
  bare: (Picture | null)[] = bareTreePhotos.map(() => null)
  private bareLoading: Promise<unknown> | null = null
  private pictures: Scene['trees']
  private chosen = false
  private own = new Map<string, Picture | null>()
  private requested = new Set<string>()
  private stock = new Set<number>()
  ready: Promise<void>
  private season: Season
  private disposed = false
  wind = { value: new THREE.Vector2() }
  boles = { value: new THREE.Vector4() }
  lift = { value: 0 }
  private outlines: (Outline | null)[] = treePhotos.map(() => null)
  hug = {
    leafHug: { value: hugTable() },
    leafGrain: { value: hugLayout.grain.fine as number },
  }
  private bend(shader: THREE.WebGLProgramParametersWithUniforms) {
    shader.uniforms.groveWind = this.wind
    shader.uniforms.groveBoles = this.boles
    shader.uniforms.groveLift = this.lift
    Object.assign(shader.uniforms, this.hug)
    shader.vertexShader =
      `uniform vec2 groveWind;\nuniform vec4 groveBoles;\nuniform float groveLift;\nattribute vec2 treeShift;\nvarying float foliageBole;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
transformed = leafAt;
float boleKind = kind + atlasShift.x * 2.0 + atlasShift.y * 6.0;
float boleBase = boleKind < 0.5 ? groveBoles.x : boleKind < 1.5 ? groveBoles.y : boleKind < 3.5 ? 0.0 : boleKind < 4.5 ? groveBoles.z : groveBoles.w;
foliageBole = dot(cluster, cluster) < 0.5 ? boleBase : 0.0;
if (boleBase > 0.0 && groveLift > 0.0) {
  float boleRoot = boleBase * ${boleLayout.root.toFixed(2)};
  if (dot(cluster, cluster) < 0.5) {
    float boleStep = floor(position.y * ${boleLayout.segments.toFixed(1)} + 0.5);
    float baseStep = clamp(floor(boleBase * ${boleLayout.segments.toFixed(1)} + 0.5), 1.0, ${(boleLayout.segments - 1).toFixed(1)});
    float rootStep = min(floor(boleRoot * ${boleLayout.segments.toFixed(1)} + 0.5), baseStep - 1.0);
    if (rootStep < 1.0) boleRoot = 0.0;
    float boleSnap = boleStep == baseStep ? boleBase : boleStep == rootStep && boleRoot > 0.0 ? boleRoot : transformed.y;
#ifdef USE_MAP
    vMapUv.y += (boleSnap - transformed.y) / ${atlasRows.toFixed(1)};
#endif
    transformed.y = boleSnap;
  }
  if (dot(cluster, cluster) > 0.5 || transformed.y >= boleBase) transformed.y += groveLift;
  else if (transformed.y > boleRoot) transformed.y = boleRoot + (transformed.y - boleRoot) * (boleBase + groveLift - boleRoot) / (boleBase - boleRoot);
}
#ifdef USE_INSTANCING
float phase = dot(instanceMatrix[3].xz + treeShift,vec2(0.21,0.13));
float gust = sin(groveWind.x*1.12+phase)*0.53 + sin(groveWind.x*2.31+phase*1.42)*0.29;
vec3 breeze=vec3(0.94,0.0,0.33)*(0.35+gust)*groveWind.y;
float flex=clamp(leafAt.y,0.0,1.0);
transformed.xz+=flex*flex*vec2(dot(normalize(instanceMatrix[0].xyz),breeze),dot(normalize(instanceMatrix[2].xyz),breeze))*0.012;
#endif`,
      )
  }
  tile: number
  private small: boolean
  private paints = 0
  constructor(
    season: Season,
    private readonly coarse = false,
    private readonly notes = boleMemory,
  ) {
    shadeClouds()
    shadeTerrain()
    this.small = !coarse && firstCopyFor(treePhotos[0] ?? '') !== null
    this.tile = coarse ? atlasTile.coarse : this.small ? atlasTile.first : atlasTile.full
    if (this.small) sharpenLater(() => this.sharpened())
    if (coarse) this.hug.leafGrain.value = hugLayout.grain.coarse
    this.season = season
    this.ready = Promise.resolve()
    this.canvas = document.createElement('canvas')
    this.canvas.width = this.tile * atlasColumns
    this.canvas.height = this.tile * atlasRows
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.anisotropy = sharpness(8)
    this.treeMaterial = new THREE.MeshStandardMaterial({
      map: this.texture,
      side: THREE.DoubleSide,
      alphaTest: 0.46,
      alphaToCoverage: false,
      roughness: 1,
    })
    this.treeMaterial.onBeforeCompile = (shader) => {
      this.bend(shader)
      shader.uniforms.leafNormals = this.leafNormals
      shader.vertexShader = samePlace(shader.vertexShader)
      Object.assign(shader.uniforms, this.grades)
      shader.uniforms.farGround = farGround
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>\n${farGroundShader}\nuniform float leafNormals;\nattribute vec2 cluster;\nattribute vec2 atlasShift;\nattribute float kind;\nattribute float standWood;\nvarying vec2 foliageCluster;\nvarying float foliageDistance;\nvarying float foliageShown;\nvarying float foliageFar;\nvarying float foliageFull;\nvarying vec3 foliageNormal;\nvarying float foliageSquash;\nvarying vec3 foliageUnit;\nvarying float foliageKind;\nvarying vec2 foliagePhase;\nvarying float foliageWide;\nvarying float foliageStand;\n${hugHead}`,
      )
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvMapUv += atlasShift + hugLeaf(standWood);',
      )
      shader.vertexShader = shader.vertexShader.replace(
        '#include <defaultnormal_vertex>',
        `#include <defaultnormal_vertex>
float crownKind = kind + atlasShift.x * 2.0 + atlasShift.y * 6.0;
vec3 crownShape = crownKind < 0.5 ? ${vector(crownForms.broad)} : crownKind < 1.5 ? ${vector(crownForms.spreading)} : crownKind < 3.5 ? ${vector(crownForms.shrub)} : crownKind < 4.5 ? ${vector(crownForms.conifer)} : ${vector(crownForms.slender)};
vec3 crownUnit = vec3(leafAt.x / crownShape.z, (leafAt.y - crownShape.x) / crownShape.y, leafAt.z / crownShape.z);
float crownSquash = crownShape.z / crownShape.y;
#ifdef USE_INSTANCING
mat3 crownInstance = mat3(instanceMatrix);
vec3 crownScale = vec3(length(crownInstance[0]), length(crownInstance[1]), length(crownInstance[2]));
crownSquash *= crownScale.x / crownScale.y;
#endif
vec3 crownNormal = vec3(crownUnit.x, crownUnit.y * crownSquash, crownUnit.z);
#ifdef USE_INSTANCING
crownNormal = mat3(crownInstance[0] / crownScale.x, crownInstance[1] / crownScale.y, crownInstance[2] / crownScale.z) * crownNormal;
#endif
foliageNormal = normalMatrix * crownNormal;
foliageSquash = crownSquash * crownSquash - 1.0;
foliageUnit = crownUnit;
foliageKind = crownKind;
foliageStand = standWood;
#ifdef USE_INSTANCING
${shrubWholeChunk}
foliagePhase = fract((instanceMatrix[3].xz + treeShift) * vec2(0.137, 0.291));
foliageWide = smoothstep(${crownRag.holeWide[0].toFixed(2)}, ${crownRag.holeWide[1].toFixed(2)}, crownScale.x / crownScale.y) * ${crownRag.hole.toFixed(2)};
#else
foliagePhase = vec2(0.0);
foliageWide = ${crownRag.hole.toFixed(2)};
#endif`,
      )
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
foliageCluster = cluster;
foliageDistance = length(mvPosition.xyz);
#ifdef USE_INSTANCING
vec4 foliageRoot = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
float foliageSpread = length(instanceMatrix[0].xyz) * 0.5;
#else
vec4 foliageRoot = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
float foliageSpread = 0.5;
#endif
foliageShown = smoothstep(${crownClearance.hidden.toFixed(1)}, ${crownClearance.shown.toFixed(1)}, length(foliageRoot.xz) - foliageSpread);
foliageFar = smoothstep(180.0, 650.0, foliageDistance);
foliageFull = crownKind > 3.5 && crownKind < 4.5 ? 1.0 : leafNormals;
#ifdef USE_INSTANCING
vec3 foliageSunk = viewMatrix[1].xyz * farSunk((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz);
mvPosition.xyz -= foliageSunk;
gl_Position -= projectionMatrix * vec4(foliageSunk, 0.0);
#endif`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>\nuniform vec3 leafTone;\nuniform vec3 leafTurned;\nuniform float leafKeep;\nuniform float leafFlatten;\nuniform float leafUnder;\nuniform float leafThrough;\nuniform float leafFill;\nuniform vec3 stemTone;\nvarying float foliageBole;\nvarying vec2 foliageCluster;\nvarying float foliageDistance;\nvarying float foliageShown;\nvarying float foliageFar;\nvarying float foliageFull;\nvarying vec3 foliageNormal;\nvarying float foliageSquash;\nvarying vec3 foliageUnit;\nvarying float foliageKind;\nvarying vec2 foliagePhase;\nvarying float foliageWide;\nvarying float foliageStand;\n${boleNormalShader}`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
if (abs(dot(normal, normalize(vViewPosition))) < mix(${edgeOn.hidden.toFixed(2)}, ${edgeOn.shown.toFixed(2)}, foliageDither)) discard;
vec2 foliageUv = fract(vMapUv * vec2(2.0, 3.0));
float crownRise = smoothstep(0.24, 0.48, foliageUv.y);
float crownWeight = crownRise * foliageFull;
float crownRim = clamp(dot(foliageNormal, foliageNormal) - foliageUnit.y * foliageUnit.y * foliageSquash, 0.0, 1.0);
vec3 crownNormal = foliageNormal + normalize(vViewPosition) * (sqrt(1.0 - crownRim) + 0.05);
crownNormal = normalize(normalize(crownNormal) + shrubTurn);
if (crownWeight < 0.999) {
float boleLeaf = max(foliageLeaf, foliageTurned);
if (boleLeaf < 1.0 && (foliageKind < 1.5 || foliageKind > 3.5)) normal = normalize(mix(boleNormal(foliageNormal, normalize(vViewPosition), viewMatrix[1].xyz, mix(${boleRound.toFixed(1)}, 1.0, crownRise)), normal, boleLeaf));
normal = normalize(mix(normal, crownNormal, crownWeight));
} else normal = crownNormal;
nonPerturbedNormal = normal;`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
vec2 foliageTile = vMapUv * vec2(${atlasColumns.toFixed(1)}, ${atlasRows.toFixed(1)});
vec2 foliageStep = fwidth(foliageTile);
vec2 foliageInset = min(fract(foliageTile), 1.0 - fract(foliageTile)) / max(foliageStep * ${tileBleed.toFixed(1)}, vec2(1e-5));
diffuseColor.a *= clamp(min(foliageInset.x, foliageInset.y), 0.0, 1.0);
#if defined(USE_ALPHATEST) && !defined(ALPHA_TO_COVERAGE)
if (foliageStand < 0.5 && diffuseColor.a < mix(alphaTest, 0.28, foliageFar)) discard;
#endif
#endif`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
#ifdef USE_MAP
float foliageLeaf = smoothstep(0.0, ${leafTint.soft.toFixed(2)}, (sampledDiffuseColor.g - max(sampledDiffuseColor.r * 0.98, sampledDiffuseColor.b * 1.15)) / max(sampledDiffuseColor.g, 0.001));
float foliageLeafLike = foliageLeaf;
float foliageMoss = foliageBole > 0.0 ? 1.0 - smoothstep(foliageBole * ${barkMoss.fade.toFixed(2)}, foliageBole, fract(vMapUv.y * 3.0)) : 0.0;
foliageLeaf *= 1.0 - foliageMoss;
float foliageTurned = 0.0;
float foliageSnow = 0.0;
vec3 foliageBark = vec3(0.0);
if (foliageLeaf < 1.0) {
foliageTurned = smoothstep(0.7, 0.88, 1.0 - sampledDiffuseColor.b / max(sampledDiffuseColor.r, 0.001)) * (1.0 - foliageLeaf) * (1.0 - foliageMoss);
foliageSnow = smoothstep(0.08, 0.2, min(sampledDiffuseColor.r, min(sampledDiffuseColor.g, sampledDiffuseColor.b))) * (1.0 - smoothstep(1.0, 1.25, sampledDiffuseColor.r / max(sampledDiffuseColor.b, 0.001)));
foliageBark = diffuseColor.rgb / max(diffuse, vec3(0.001)) * ${leafTint.bark.toFixed(2)} * mix(${vector(leafGrade.bark)}, vec3(0.8), foliageSnow);
foliageBark *= mix(${leafGrade.root.toFixed(2)}, 1.0, smoothstep(0.0, ${barkMoss.root.toFixed(2)}, fract(vMapUv.y * 3.0)));
foliageBark *= mix(vec3(1.0), ${vector(barkMoss.tone)}, foliageMoss * foliageLeafLike);
}
float foliageLevel = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
vec3 foliageGraded = diffuseColor.rgb * pow(foliageLevel / ${leafGrade.level.toFixed(2)} + 0.02, leafFlatten);
foliageGraded = mix(vec3(dot(foliageGraded, vec3(0.3, 0.59, 0.11))), foliageGraded, leafKeep);
foliageGraded *= mix(leafTone, leafTurned, foliageTurned);
#ifdef USE_COLOR
if (foliageTurned > 0.0) {
vec3 foliageCast = vColor.rgb / max(vColor.g, 0.001);
foliageGraded *= mix(vec3(1.0), foliageCast * foliageCast, foliageTurned);
}
#endif
diffuseColor.rgb = mix(foliageBark, foliageGraded, max(foliageLeaf, foliageTurned));
#endif`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `${woodFillChunk}\n${stemChunk}\n#ifdef USE_ALPHATEST\nfloat foliageAlpha = mix(alphaTest, 0.28, foliageFar);\n#ifdef ALPHA_TO_COVERAGE\ndiffuseColor.a = clamp((diffuseColor.a - foliageAlpha) / max(fwidth(diffuseColor.a), 1e-4) + 0.5, 0.0, 1.0);\nif (diffuseColor.a <= 0.0) discard;\n#else\nif (diffuseColor.a < foliageAlpha) discard;\n#endif\n#endif\nfloat clusterRim = length(foliageCluster);\nif (clusterRim > 0.001) {\nif (foliageFull < 0.5) discard;\n${crownGrainChunk}\n}\n${crownRagChunk}\n${shrubClumpChunk}\nfloat foliageDither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));\nif (foliageShown < foliageDither) discard;`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `#if NUM_DIR_LIGHTS > 0
vec3 foliageSun = directionalLights[0].direction;
float foliageWrap = clamp((dot(normal, foliageSun) + ${crownLight.wrap.toFixed(2)}) / ${(1 + crownLight.wrap).toFixed(2)}, 0.0, 1.0);
float foliageThrough = max(dot(-normalize(vViewPosition), foliageSun), 0.0);
foliageThrough *= foliageThrough * foliageThrough * (0.25 + 0.75 * crownRim);
float foliageOpen = mix(leafUnder, 1.0, smoothstep(0.3, 0.85, foliageUv.y)) * mix(${crownLight.inside.toFixed(2)}, 1.0, crownRim);
float foliageCloud = cloudLight(-vViewPosition) * terrainLit.y;
vec3 foliageDirect = diffuseColor.rgb * directionalLights[0].color * foliageCloud * RECIPROCAL_PI * (foliageWrap * foliageWrap * mix(0.75, 1.0, foliageOpen) + foliageThrough * leafThrough * ${vector(crownLight.glow)});
vec3 foliageLamps = vec3(0.0);
if (reflectedLight.directDiffuse.r + reflectedLight.directDiffuse.g + reflectedLight.directDiffuse.b > 0.0) foliageLamps = max(reflectedLight.directDiffuse - diffuseColor.rgb * directionalLights[0].color * foliageCloud * RECIPROCAL_PI * max(dot(normal, foliageSun), 0.0), vec3(0.0));
outgoingLight = mix(outgoingLight, foliageDirect + foliageLamps + reflectedLight.indirectDiffuse * foliageOpen + totalEmissiveRadiance, crownWeight);
${leafFillChunk}
#endif
#include <opaque_fragment>`,
      )
      shader.fragmentShader = paleShader(shader.fragmentShader, this.look)
      shadeByVertex(shader)
      lightMatte(shader, 'roughness < 1.0 && crownWeight <= 0.999')
      skipSun(shader, 'crownWeight > 0.999')
      hazeByVertex(shader)
    }
    this.treeMaterial.customProgramCacheKey = () =>
      `seasonal-foliage-zenith-lit-sunlit-crown-snow${lookKey(this.look)}`
    this.dustMaterial = new THREE.MeshStandardMaterial({
      map: this.texture,
      side: THREE.DoubleSide,
      alphaTest: 0.46,
      alphaToCoverage: false,
      roughness: 1,
    })
    this.dustMaterial.onBeforeCompile = (shader, renderer) => {
      this.treeMaterial.onBeforeCompile(shader, renderer)
      Object.assign(shader.uniforms, this.dust)
      shader.fragmentShader =
        `uniform vec3 dustTone;\nuniform float dustCover;\n${shader.fragmentShader}`
          .replace(
            '#include <roughnessmap_fragment>',
            `float dustLevel = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(diffuseColor.rgb, dustTone * (${dustLook.floor.toFixed(2)} + dustLevel), dustCover);
#include <roughnessmap_fragment>`,
          )
          .replace(
            '#include <opaque_fragment>',
            `#if NUM_DIR_LIGHTS > 0
outgoingLight *= 1.0 + ${dustLook.lift.toFixed(2)} * clamp(dot(normal, directionalLights[0].direction) * 0.5 + 0.5, 0.0, 1.0);
#endif
#include <opaque_fragment>`,
          )
    }
    this.dustMaterial.customProgramCacheKey = () =>
      `seasonal-foliage-zenith-lit-sunlit-crown-snow-dust${lookKey(this.look)}`
    this.shadowMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: this.texture,
      alphaTest: 0.46,
      side: THREE.DoubleSide,
    })
    this.shadowMaterial.onBeforeCompile = (shader) => {
      this.bend(shader)
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nattribute vec2 cluster;\nattribute vec2 atlasShift;\nattribute float kind;\n${hugHead}`,
        )
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv += hugLeaf(0.0);')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nif (dot(cluster, cluster) > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);',
        )
    }
    this.shadowMaterial.customProgramCacheKey = () => 'foliage-shadow-whole-crown'
    for (let variant = 0; variant < 8; variant++) {
      const planes: THREE.BufferGeometry[] = []
      const shrub = variant >= 2 && variant < 4
      const atlasVariant = variant >= 6 ? variant - 4 : variant
      const rng = random(635 + variant * 871)
      const count = shrub ? 8 : 3
      for (let side = 0; side < count; side++) {
        const plane = shrub
          ? new THREE.PlaneGeometry(0.68, 0.65 * (1 - leafCut)).translate(
              0,
              (0.65 * leafCut) / 2,
              0,
            )
          : new THREE.PlaneGeometry(1, 1, 1, boleLayout.segments)
        if (shrub) {
          const angle = side * 2.4
          const radius = side === 0 ? 0 : 0.16 + rng() * 0.06
          plane.rotateX((rng() - 0.5) * 0.7)
          plane.rotateY(angle + rng() * 0.7)
          plane.translate(Math.cos(angle) * radius, 0.3 + rng() * 0.24, Math.sin(angle) * radius)
        } else {
          plane.translate(0, 0.5, 0)
          plane.rotateY((side * Math.PI) / 3)
        }
        const uv = plane.getAttribute('uv')
        const mirrored = !shrub && side === 1
        for (let i = 0; i < uv.count; i++)
          uv.setXY(
            i,
            ((mirrored ? 1 - uv.getX(i) : uv.getX(i)) + (atlasVariant % atlasColumns)) /
              atlasColumns,
            ((shrub ? leafCut + uv.getY(i) * (1 - leafCut) : uv.getY(i)) +
              Math.floor(atlasVariant / atlasColumns)) /
              atlasRows,
          )
        spanLeaf(plane, shrub)
        plane.setAttribute(
          'cluster',
          new THREE.BufferAttribute(new Float32Array(plane.getAttribute('position').count * 2), 2),
        )
        planes.push(plane)
      }
      for (const cluster of coarse || variant >= 6 ? [] : crownClusters(variant)) {
        const plane = rimCard(cluster.size, crownLayers.rim + crownLayers.ragged)
        plane.rotateX(-cluster.lean)
        plane.rotateY(Math.PI / 2 - cluster.turn)
        plane.translate(cluster.x, cluster.y, cluster.z)
        const uv = plane.getAttribute('uv')
        for (let i = 0; i < uv.count; i++)
          uv.setXY(
            i,
            (cluster.u + (uv.getX(i) - 0.5) * cluster.size + (atlasVariant % atlasColumns)) /
              atlasColumns,
            (cluster.v +
              (uv.getY(i) - 0.5) * cluster.size +
              Math.floor(atlasVariant / atlasColumns)) /
              atlasRows,
          )
        planes.push(plane)
      }
      if (shrub) {
        for (const plane of planes)
          plane.setAttribute(
            'standWood',
            new THREE.BufferAttribute(new Float32Array(plane.getAttribute('position').count), 1),
          )
        const [column = 0, row = 0] = atlasShift(variant)
        planes.push(
          stemGeometry(shrubStems(variant), [column + 0.5 / atlasColumns, row + 0.02 / atlasRows]),
        )
      }
      for (const plane of planes) noSpan(plane)
      const merged = mergeGeometries(planes)
      if (!merged) throw new Error('Tree geometry could not be assembled')
      merged.setAttribute(
        'kind',
        new THREE.BufferAttribute(
          new Float32Array(merged.getAttribute('position').count).fill(atlasVariant),
          1,
        ),
      )
      if (shrub) merged.userData.leaves = count * 6
      merged.computeBoundingBox()
      merged.computeBoundingSphere()
      if (merged.boundingBox) merged.boundingBox.max.y += boleLayout.ceiling
      if (merged.boundingSphere) merged.boundingSphere.radius += boleLayout.ceiling
      if (variant >= 6) this.winterShrubGeometries.push(merged)
      else {
        this.treeGeometries.push(merged)
        const distant = new THREE.BufferGeometry()
        for (const [name, attribute] of Object.entries(merged.attributes))
          distant.setAttribute(name, attribute)
        distant.setIndex(merged.index)
        distant.setDrawRange(0, count * 6 * (shrub ? 1 : boleLayout.segments))
        this.distantTreeGeometries.push(distant)
      }
      for (const plane of planes) plane.dispose()
    }
    const [tree, , ...shrubs] = this.treeGeometries
    if (!tree) throw new Error('Tree geometry could not be assembled')
    this.farCard = farCardGeometry(tree)
    for (const [variant, geometry] of this.treeGeometries.entries())
      if (takesStep(variant)) geometry.userData.far = this.farPlant(variant, false)
    this.farShrubs = farShrub.cards.flatMap((cards, index) => {
      const shrub = shrubs[index]
      return shrub ? [farShrubGeometry(shrub, cards)] : []
    })
    this.layFarCard()
  }
  private layFarCard() {
    const kept = cardRows(this.boles.value.toArray(), this.lift.value)
    layCardRows(this.farCard, kept)
    for (const [variant, outline] of this.outlines.entries()) {
      const slot = boleLayout.kinds.indexOf(variant as (typeof boleLayout.kinds)[number])
      const base = slot >= 0 && this.lift.value > 0 ? this.boles.value.getComponent(slot) : 0
      const heights = Array.from({ length: hugLayout.rows }, (_, row) =>
        boleVertex(row / boleLayout.segments, base),
      )
      hugTree(this.hug.leafHug.value, variant, outline, heights, kept)
      const cut = hangsLow(outline, leafCut) ? leafCut - leafHem.deep : leafCut
      if (slot < 0) hugShrub(this.hug.leafHug.value, variant, outline, cut)
    }
  }
  farPlant(variant: number, winter: boolean): FarPlant {
    const low = variant >= 2 && variant < 4
    const shrub = low && !winter ? this.farShrubs[variant - 2] : undefined
    const from = stepFrom(variant, winter)
    if (shrub) return { geometry: shrub, low, from }
    const [across = 0, up = 0] = atlasShift(variant)
    return { geometry: this.farCard, tile: [across, up], low, from }
  }
  use(pictures: Scene['trees'], lift = 0) {
    this.lift.value = lift
    this.layFarCard()
    if (this.chosen && pictures === this.pictures) return
    this.chosen = true
    this.pictures = pictures
    this.fetchOwn()
    this.fetchStock()
    if (this.season === 'winter') this.loadBare()
  }
  lightGround(share: number) {
    if (share === this.groundLight) return
    this.groundLight = share
    this.tint()
  }
  private tint() {
    const share = this.groundLight
    const { tone, turned } = paleTones(this.leafage)
    const evening = evened(this.look === 'dry' ? eveningTone.leaves : 1, share)
    this.grades.leafTone.value.set(...tone)
    this.grades.leafTurned.value.set(...turned)
    const bark = leafTint.bark * evened(this.look === 'dry' ? eveningTone.bark : 1, share)
    this.grades.stemTone.value.set(...(this.leafage?.stem ?? stemLook.tone), bark)
    for (const { value } of [this.grades.leafTone, this.grades.leafTurned, this.grades.stemTone]) {
      value.x *= evening
      value.y *= evening
      value.z *= evening
    }
    this.grades.leafTurned.value.w *= share
    const { tone: dust } = this.leafage?.dust ?? stockDust
    const settled = evened(this.look === 'dry' ? eveningTone.dust : 1, share)
    this.dust.dustTone.value.set(...dust).multiplyScalar(settled)
  }
  grade(leafage: Leafage | null) {
    const leaves = leafage ?? stockLeaves
    const look = leafLook(leafage)
    if (look !== this.look) {
      this.look = look
      this.treeMaterial.needsUpdate = true
      this.dustMaterial.needsUpdate = true
    }
    this.leafage = leafage
    this.tint()
    this.grades.leafKeep.value = leaves.keep
    this.grades.leafFlatten.value = -leaves.flatten
    this.grades.leafUnder.value = leaves.under
    this.grades.leafThrough.value = leaves.through
    const dust = leafage?.dust ?? stockDust
    this.dust.dustCover.value = dust.cover
  }
  private fetch(url: string) {
    const first = firstCopyFor(url)
    return first ? loadImage(first) : loadLighter(url)
  }
  private fetchStock() {
    const wanted = treeSlots.flatMap((slot, variant) => {
      const picture = this.pictures?.[slot]
      const covered = picture !== undefined && this.own.get(picture.leafed) !== null
      return covered || this.stock.has(variant) ? [] : [variant]
    })
    if (!wanted.length) return Promise.resolve()
    for (const variant of wanted) this.stock.add(variant)
    const loading = Promise.all(
      wanted.map((variant) =>
        this.fetch(treePhotos[variant] ?? '').then(
          (image) => {
            this.photos[variant] = image
          },
          () => {},
        ),
      ),
    )
    this.ready = Promise.all([this.ready, this.track(loading)]).then(() => {})
    return loading
  }
  private fetchOwn() {
    const wanted = Object.values(this.pictures ?? {})
      .flatMap((picture) =>
        this.season === 'winter' ? [picture.leafed, picture.bare] : [picture.leafed],
      )
      .filter((url): url is string => url !== undefined && !this.requested.has(url))
    if (!wanted.length) return
    for (const url of wanted) this.requested.add(url)
    const loading = Promise.all(
      wanted.map((url) =>
        this.fetch(url).then(
          (image) => {
            this.own.set(url, image)
          },
          () => {
            this.own.set(url, null)
          },
        ),
      ),
    ).then(async () => {
      await this.fetchStock()
    })
    this.ready = Promise.all([this.ready, this.track(loading)]).then(() => {})
  }
  private track(loading: Promise<unknown>) {
    this.loads++
    return loading.finally(() => {
      this.loads--
      if (!this.loads && !this.disposed) this.update(this.season)
    })
  }
  get loading() {
    return this.loads > 0
  }
  repaint(season: Season) {
    clearTimeout(this.waiting)
    this.season = season
    if (season === 'winter') {
      this.loadBare()
      this.fetchOwn()
    }
    if (!this.loading) {
      this.update(season)
      return
    }
    this.stale = true
    this.waiting = setTimeout(() => {
      if (!this.disposed && this.stale) this.update(this.season)
    }, pictureWait)
  }
  loadBare() {
    if (this.bareLoading) return this.bareLoading
    this.bareLoading = Promise.all(
      bareTreePhotos.map((url, index) =>
        url
          ? this.fetch(url).then(
              (image) => {
                this.bare[index] = image
              },
              () => {},
            )
          : undefined,
      ),
    )
    this.ready = Promise.all([this.ready, this.track(this.bareLoading)]).then(() => {})
    return this.bareLoading
  }
  private probe: CanvasRenderingContext2D | null = null
  private measureBole(canvas: HTMLCanvasElement, left: number, top: number, tileSize: number) {
    const size = boleLayout.probe
    if (!this.probe) {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      this.probe = canvas.getContext('2d', { willReadFrequently: true })
    }
    if (!this.probe) return null
    this.probe.clearRect(0, 0, size, size)
    this.probe.drawImage(canvas, left, top, tileSize, tileSize, 0, 0, size, size)
    return crownBase(this.probe.getImageData(0, 0, size, size).data, size, size)
  }
  private shown(variant: number, season: Season) {
    const picture = this.pictures?.[treeSlots[variant] ?? 'broadleaf']
    const own = picture ? this.own.get(picture.leafed) : null
    const leafless =
      season === 'winter' && variant !== evergreenTile && (!own || picture?.bare !== undefined)
    const ownBare = own && leafless ? this.own.get(picture?.bare ?? '') : null
    const photo = own ? (ownBare ?? own) : leafless ? this.bare[variant] : this.photos[variant]
    const source = own
      ? ownBare
        ? picture?.bare
        : picture?.leafed
      : leafless
        ? bareTreePhotos[variant]
        : treePhotos[variant]
    return { source, photo, leafless, turn: own ? picture?.turn : undefined }
  }
  private *paintTile(
    context: CanvasRenderingContext2D,
    variant: number,
    season: Season,
    tileSize: number,
    photo: Picture | null | undefined,
  ) {
    const { leafless, turn } = this.shown(variant, season)
    const [left, top] = tileCorner(variant, tileSize)
    if (photo)
      yield* drawPhoto(context, photo, left, top, variant, season, tileSize, leafless, turn)
    else {
      context.save()
      context.translate(left, top)
      context.scale(tileSize / paintSize, tileSize / paintSize)
      drawTree(context, variant, season)
      context.restore()
    }
    this.hem(context, variant, tileSize)
  }
  private hem(context: CanvasRenderingContext2D, variant: number, tileSize: number) {
    const [left, top] = tileCorner(variant, tileSize)
    const shrub = !boleLayout.kinds.includes(variant as (typeof boleLayout.kinds)[number])
    if (shrub && hangsLow(this.outlines[variant] ?? null, leafCut))
      hangLeaves(context, left, top, tileSize, hemLine(random(8111 + variant), leafCut))
  }
  private async sharpened(): Promise<() => THREE.Texture | null> {
    await this.ready
    const { paints, season } = this
    const full = new Map<Picture, Picture>()
    await Promise.all(
      treeSlots.map(async (_, variant) => {
        const { source, photo } = this.shown(variant, season)
        if (photo && source) full.set(photo, await loadFull(source))
      }),
    )
    const canvas = document.createElement('canvas')
    canvas.width = atlasTile.full * atlasColumns
    canvas.height = atlasTile.full * atlasRows
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Foliage canvas is unavailable')
    const tile = atlasTile.full
    const boles = this.boles.value.clone()
    const pace = framePacer()
    const shown = treeSlots.map((_, variant) => {
      const { photo, ...rest } = this.shown(variant, season)
      return { ...rest, sharp: photo && (full.get(photo) ?? photo) }
    })
    const current = () => paints === this.paints
    for (const [variant, { sharp }] of shown.entries()) {
      await pace(true)
      if (sharp) context.drawImage(sharp, ...tileCorner(variant, tile), tile, tile)
      else for (const _ of this.paintTile(context, variant, season, tile, null)) await pace()
    }
    if (season !== 'summer' && current()) {
      await pace(true)
      const whole = context.getImageData(0, 0, canvas.width, canvas.height)
      for (const [variant, { sharp, leafless, turn }] of shown.entries()) {
        if (!sharp || !current()) continue
        const [left, top] = tileCorner(variant, tile)
        await pace(true)
        const strips = recolour(whole, left, top, variant, season, tile, leafless, turn)
        for (const _ of strips) await pace()
        await pace(true)
        context.putImageData(whole, 0, 0, left, top, tile, tile)
      }
    }
    for (const [variant, { sharp }] of shown.entries()) {
      await pace()
      if (sharp) this.hem(context, variant, tile)
    }
    await pace(true)
    for (const [slot, variant] of boleLayout.kinds.entries()) {
      const { sharp, source } = shown[variant] ?? {}
      if (!sharp || !source) continue
      const measure = () => this.measureBole(canvas, ...tileCorner(variant, tile), tile)
      boles.setComponent(slot, this.notes.measured(boleKey(lighter(source), tile, season), measure))
    }
    this.notes.save()
    return () => {
      if (paints !== this.paints) return null
      const sharp = <Key>(held: Map<Key, Picture | null>) => {
        for (const [key, image] of held) if (image) held.set(key, full.get(image) ?? image)
      }
      sharp(this.own)
      this.photos = this.photos.map((image) => (image ? (full.get(image) ?? image) : image))
      this.bare = this.bare.map((image) => (image ? (full.get(image) ?? image) : image))
      this.small = false
      this.tile = tile
      this.canvas = canvas
      this.boles.value.copy(boles)
      this.layFarCard()
      this.texture.dispose()
      this.texture.image = canvas
      this.texture.needsUpdate = true
      return this.texture
    }
  }
  update(season: Season) {
    clearTimeout(this.waiting)
    this.stale = false
    this.season = season
    if (season === 'winter') {
      this.loadBare()
      this.fetchOwn()
    }
    this.leafNormals.value = season === 'winter' ? bareCrown : 1
    const context = this.canvas.getContext('2d')
    if (!context) throw new Error('Foliage canvas is unavailable')
    context.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.paints++
    for (let variant = 0; variant < 6; variant++) {
      const { source, photo } = this.shown(variant, season)
      this.outlines[variant] = photo ? pictureOutline(source) : null
      for (const _ of this.paintTile(context, variant, season, this.tile, photo));
      const slot = boleLayout.kinds.indexOf(variant as (typeof boleLayout.kinds)[number])
      if (slot < 0) continue
      const [left, top] = tileCorner(variant, this.tile)
      const measure = () => this.measureBole(this.canvas, left, top, this.tile)
      const first = source && (this.small || this.coarse) ? firstCopyOf(source) : null
      const url = first ?? (source && lighter(source))
      this.boles.value.setComponent(
        slot,
        photo && url
          ? this.notes.measured(boleKey(url, this.tile, season), measure)
          : (measure() ?? 0),
      )
    }
    this.notes.save()
    this.layFarCard()
    this.texture.needsUpdate = true
  }
  dispose() {
    this.disposed = true
    clearTimeout(this.waiting)
    this.texture.dispose()
    this.treeMaterial.dispose()
    this.dustMaterial.dispose()
    this.shadowMaterial.dispose()
    for (const geometry of this.treeGeometries) geometry.dispose()
    for (const geometry of this.winterShrubGeometries) geometry.dispose()
    for (const geometry of this.farShrubs) geometry.dispose()
    this.farCard.dispose()
  }
}
