import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { sharpness } from './graphics'
import { hazeByVertex, lightMatte, shadeByVertex, skipSun } from './leaf-light'
import { stockTurf } from './leafage'
import type { Leafage } from './scenes/scene'
import { random, type Season } from './world'

export const grassLook = {
  root: 0.55,
  tip: 1.12,
  gain: stockTurf.tone[1],
  keep: stockTurf.keep,
  rise: { low: 0.7, high: 1.5 },
  straw: 0.82,
  dry: { floor: stockTurf.worn, field: 0.85, sparse: stockTurf.sparse },
  verge: { reach: 1.8, low: 0.8 },
  band: { from: 1.8, peak: 3, hold: 5.5, to: 8, rise: 0.45, floor: 0.25 },
  slope: { steep: 0.65, level: 0.92, low: 0.6 },
  dead: { summer: '#8f7d52', autumn: '#96804f', winter: '#a39370' },
}

export const grassKinds = {
  rise: [1, 1.75, 0.92, 0.8],
  spread: [1, 0.9, 1.05, 1.25],
  tint: [
    [1, 1, 1],
    [1.07, 1.01, 0.84],
    [0.9, 1.05, 0.92],
    [0.96, 0.96, 0.88],
  ],
  drier: [0, 0.12, -0.05, 0.18],
  mown: { from: 0.45, to: 0.7 },
  weeds: { from: 0.56, to: 0.8, share: 0.8 },
  forbs: { from: 0.6, to: 0.84, share: 0.75 },
  tussock: { from: 0.5, to: 0.85, share: 0.55 },
}

export const grassBloom: Record<Season, number> = { summer: 1, autumn: 0.3, winter: 0 }

function vector(values: readonly number[]) {
  return `vec3(${values.map((value) => value.toFixed(2)).join(', ')})`
}

function floats(values: readonly number[]) {
  return `float[${values.length}](${values.map((value) => value.toFixed(2)).join(', ')})`
}

export const petalLook = { white: [0.62, 0.62, 0.56], yellow: [0.66, 0.5, 0.06] } as const

export function turfUniforms() {
  return {
    turfTone: { value: new THREE.Vector3(...stockTurf.tone) },
    turfLook: {
      value: new THREE.Vector4(stockTurf.worn, stockTurf.sparse, stockTurf.through, stockTurf.keep),
    },
  }
}

export function gradeTurf(turf: ReturnType<typeof turfUniforms>, leafage: Leafage | null) {
  const { tone, keep, worn, sparse, through } = leafage?.turf ?? stockTurf
  turf.turfTone.value.set(...tone)
  turf.turfLook.value.set(worn, sparse, through, keep)
}

export function grassDead(season: Season) {
  return grassLook.dead[season]
}

export function vergeHeight(beyond: number) {
  const reach = Math.min(1, Math.max(0, beyond / grassLook.verge.reach))
  return grassLook.verge.low + (1 - grassLook.verge.low) * reach * reach * (3 - 2 * reach)
}

export function vergeBand(beyond: number, along: number) {
  const { from, peak, hold, to, rise, floor } = grassLook.band
  const up = Math.min(1, Math.max(0, (beyond - from) / (peak - from)))
  const down = Math.min(1, Math.max(0, (to - beyond) / (to - hold)))
  const shape = Math.min(up * up * (3 - 2 * up), down * down * (3 - 2 * down))
  const swell = 0.5 + 0.5 * Math.sin(along * 0.29 + Math.sin(along * 0.071) * 3.1)
  return 1 + rise * shape * (floor + (1 - floor) * swell)
}

export function slopeHeight(level: number) {
  const { steep, level: flat, low } = grassLook.slope
  const reach = Math.min(1, Math.max(0, (level - steep) / (flat - steep)))
  return low + (1 - low) * reach
}

export const grassLighting = `#if NUM_DIR_LIGHTS > 0
float grassBacklight = max(dot(-normal, directionalLights[0].direction), 0.0);
grassBacklight *= grassBacklight;
float grassThrough = max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0);
grassThrough *= grassThrough;
grassThrough *= grassThrough * grassHeight;
float grassCloud = cloudLight(-vViewPosition);
float grassReach = dot(diffuseColor.rgb * directionalLights[0].color, vec3(1.0)) * RECIPROCAL_PI * 0.3 * grassCloud;
float grassSunlit = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / max(grassReach, 0.0001), 0.0, 1.0);
outgoingLight += diffuseColor.rgb * directionalLights[0].color * grassCloud * terrainLit.y * (0.04 + grassBacklight * 0.1 + grassThrough * turfLook.z) * mix(0.2, 1.0, grassSunlit);
outgoingLight += reflectedLight.indirectDiffuse * 0.7 * mix(0.4, 1.0, grassSunlit);
#endif
#include <opaque_fragment>`

export const grassTexelsPerMetre = 512 / 0.75

export const grassTips = { fine: 4, coarse: 24, from: 0.3, loss: 0.5 } as const

export const grassVertexHead = `uniform float windTime;
uniform vec2 groveWind;
uniform vec2 grassReach;
uniform float slenderLines;
centroid varying float grassKeep;
uniform float fieldFrost;
uniform vec3 diffuse;
uniform float fieldDryness;
uniform vec3 fieldMeadowShade;
uniform vec3 turfTone;
uniform vec4 turfLook;
centroid varying vec4 grassTuft;
varying vec3 fieldGrassNormal;
centroid varying float grassHeight;
varying float grassBlur;
vec3 fieldGrassField;
float fieldGrassVariation;
float grassLush;
const vec3 grassTint[4] = vec3[4](${grassKinds.tint.map(vector).join(', ')});
const float grassDrier[4] = ${floats(grassKinds.drier)};
const float grassRise[4] = ${floats(grassKinds.rise)};
const float grassSpread[4] = ${floats(grassKinds.spread)};
float grassCell(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float grassPatch(vec2 p, vec2 perMetre) {
  vec2 carry = originCarry(perMetre);
  vec2 shifted = p + carry;
  vec2 cell = floor(shifted) + vec2(originWhole(perMetre.x, carry.x), originWhole(perMetre.y, carry.y));
  vec2 f = fract(shifted);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(grassCell(mod(cell, 1024.0)), grassCell(mod(cell + vec2(1.0, 0.0), 1024.0)), f.x), mix(grassCell(mod(cell + vec2(0.0, 1.0), 1024.0)), grassCell(mod(cell + vec2(1.0, 1.0), 1024.0)), f.x), f.y);
}`

export const grassVertexNormal = `mat3 grassInstance = mat3(instanceMatrix);
mat3 grassNormal = mat3(cross(grassInstance[1], grassInstance[2]), cross(grassInstance[2], grassInstance[0]), cross(grassInstance[0], grassInstance[1]));
transformedNormal = normalMatrix * grassNormal * objectNormal;
fieldGrassNormal = normalize(normalMatrix * grassNormal[1]);`

export const grassTuftColor = `vec3 tuftGreen = diffuse * vColor.rgb;
tuftGreen *= grassTint[grassForm];
tuftGreen *= mix(vec3(1.0), fieldMeadowShade, fieldGrassField.y);
tuftGreen *= mix(vec3(0.84, 0.9, 0.8), vec3(1.12, 1.07, 0.94), fieldGrassField.z) * turfTone;
tuftGreen *= mix(vec3(1.12, 1.03, 0.8), vec3(0.78, 0.93, 0.84), grassLush);
tuftGreen *= mix(vec3(0.93, 1.0, 0.92), vec3(1.08, 1.0, 0.84), fract(fieldGrassVariation * 7.31));
tuftGreen = mix(vec3(dot(tuftGreen, vec3(0.3, 0.59, 0.11))), tuftGreen, turfLook.w);
float tuftDry = clamp(grassDrier[grassForm] + turfLook.x + smoothstep(0.35, 0.7, fieldGrassField.x) * fieldDryness * ${grassLook.dry.field.toFixed(2)} + (1.0 - grassLush) * turfLook.y * (0.4 + fieldDryness), 0.0, 0.94);
grassTuft = vec4(tuftGreen, tuftDry);
grassBlur = 0.07 + smoothstep(6.0, 34.0, grassDistance) * 0.5;`

export const grassVertexBody = `vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
fieldGrassField = vec3(fieldVariationAt(root.xz, vec2(0.0, 1.0)), fieldMeadowAt(root.xz, vec2(0.0, 1.0)), fieldVariationAt(root.xz * 0.13 + vec2(17.3, 61.9), vec2(0.0, 0.13)));
fieldGrassVariation = fract(sin(dot(instanceMatrix[0].xz, vec2(12.9898, 78.233)) * 61.7) * 43758.5453);
grassLush = clamp(grassPatch(root.xz * 0.29, vec2(0.0, 0.29)) * 0.6 + grassPatch(root.xz * 0.073 + vec2(13.7, 4.1), vec2(0.0, 0.073)) * 0.6 - 0.1, 0.0, 1.0);
grassHeight = position.y * 2.0;
float grassMown = smoothstep(${grassKinds.mown.from.toFixed(2)}, ${grassKinds.mown.to.toFixed(2)}, length(instanceMatrix[1].xyz));
float grassWide = grassPatch(root.xz * 0.09 + vec2(5.3, 1.7), vec2(0.0, 0.09));
float grassTight = grassPatch(root.xz * 0.31 + vec2(2.9, 8.1), vec2(0.0, 0.31));
float grassPick = fract(fieldGrassVariation * 13.7);
float grassWeeds = step(grassPick, smoothstep(${grassKinds.weeds.from.toFixed(2)}, ${grassKinds.weeds.to.toFixed(2)}, grassWide) * ${grassKinds.weeds.share.toFixed(2)}) * grassMown;
float grassForbs = step(grassPick, smoothstep(${grassKinds.forbs.from.toFixed(2)}, ${grassKinds.forbs.to.toFixed(2)}, grassTight) * ${grassKinds.forbs.share.toFixed(2)} * (0.4 + 0.6 * fieldGrassField.y)) * (1.0 - grassWeeds);
float grassTussock = step(grassPick, smoothstep(${grassKinds.tussock.from.toFixed(2)}, ${grassKinds.tussock.to.toFixed(2)}, 1.0 - grassLush + grassTight * 0.3) * ${grassKinds.tussock.share.toFixed(2)}) * (1.0 - grassWeeds) * (1.0 - grassForbs);
float grassKind = grassWeeds + grassForbs * 2.0 + grassTussock * 3.0;
int grassForm = int(grassKind + 0.5);
vMapUv = vMapUv * 0.5 + vec2(mod(float(grassForm), 2.0), 1.0 - floor(float(grassForm) / 2.0)) * 0.5;
transformed.y *= grassRise[grassForm];
transformed.xz *= grassSpread[grassForm];
transformed.y *= mix(${grassLook.rise.low.toFixed(2)}, ${grassLook.rise.high.toFixed(2)}, grassLush) * mix(0.82, 1.18, fract(fieldGrassVariation * 5.37));
transformed.y*=1.0-fieldFrost*smoothstep(0.28,0.65,fieldGrassField.x+fieldGrassVariation*0.25)*0.93;
float wind = sin(root.x * 0.3 + root.z * 0.15 + originPhase(0.15) + windTime * 1.8);
float flutter=sin(root.z*1.43+originPhase(1.43)+windTime*3.7+fieldGrassVariation*4.0);
transformed.xz += vec2(wind + flutter*0.36, wind * 0.6) * position.y * position.y * 0.15 * groveWind.y;
float grassDistance = length((viewMatrix * vec4(root, 1.0)).xyz);
transformed *= 1.0 - smoothstep(grassReach.x, grassReach.y, grassDistance);
float grassTexels = grassDistance * ${(2 * grassTexelsPerMetre).toFixed(1)} / (projectionMatrix[1][1] * slenderLines);
grassKeep = 1.0 - ${grassTips.loss.toFixed(2)} * smoothstep(${grassTips.fine.toFixed(1)}, ${grassTips.coarse.toFixed(1)}, grassTexels) * smoothstep(${grassTips.from.toFixed(2)}, 1.0, grassHeight);
${grassTuftColor}`

export const grassFragmentHead = `centroid varying float grassKeep;
centroid varying vec4 grassTuft;
varying vec3 fieldGrassNormal;
centroid varying float grassHeight;
varying float grassBlur;
uniform float grassBloom;
uniform vec3 fieldDryGrass;
uniform vec3 grassDead;
uniform vec4 turfLook;
uniform float fieldFrost;`

export const grassFragmentNormal =
  'normal = normalize(mix(normal, fieldGrassNormal, 0.7));\nnonPerturbedNormal = normal;'

export const bladeRise = [0.1668, 1.12586, -0.29556] as const

export const grassFragmentColor = `float bladeTone = sampledDiffuseColor.r;
float bladeId = sampledDiffuseColor.b;
float bladePetal = smoothstep(0.03, 0.12, sampledDiffuseColor.g - sampledDiffuseColor.r);
float bladeDry = smoothstep(-grassBlur, grassBlur, bladeId - (1.0 - grassTuft.w));
vec3 tuftStraw = mix(fieldDryGrass * ${grassLook.straw.toFixed(2)}, grassDead, smoothstep(0.86, 1.0, bladeId));
float bladeRoot = sqrt(clamp(grassHeight, 0.0, 1.0));
bladeRoot *= ${bladeRise[0].toFixed(5)} + bladeRoot * (${bladeRise[1].toFixed(5)} + bladeRoot * (${bladeRise[2].toFixed(5)}));
diffuseColor.rgb = mix(grassTuft.rgb, tuftStraw, bladeDry * (1.0 - bladePetal)) * bladeTone * mix(${grassLook.root.toFixed(2)}, ${grassLook.tip.toFixed(2)}, bladeRoot);
if (bladePetal > 0.0) {
vec3 petalTone = mix(${vector(petalLook.yellow)}, ${vector(petalLook.white)}, step(0.5, bladeId)) * (0.55 + bladeTone * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, petalTone, bladePetal * grassBloom * (1.0 - fieldFrost));
}`

export function lightGrass(shader: Parameters<typeof lightMatte>[0]) {
  shadeByVertex(shader)
  lightMatte(shader)
  skipSun(shader)
  hazeByVertex(shader)
}

export const grassAtlas = { cell: 512, columns: 2 } as const

export function grassAtlasCell(kind: number) {
  const column = kind % grassAtlas.columns
  const row = Math.floor(kind / grassAtlas.columns)
  return [column / grassAtlas.columns, (grassAtlas.columns - 1 - row) / grassAtlas.columns] as const
}

interface BladeStroke {
  baseX: number
  tipX: number
  tipY: number
  width: number
  bend: number
  value: number
  id: number
}

function strokeBlade(context: CanvasRenderingContext2D, blade: BladeStroke) {
  const { baseX, tipX, tipY, width, value, id } = blade
  const controlX = baseX + (tipX - baseX) * blade.bend
  const controlY = 512 - (512 - tipY) * 0.6
  const color = context.createLinearGradient(baseX, 512, tipX, tipY)
  color.addColorStop(0, `rgb(${value * 0.8} ${value * 0.8} ${id})`)
  color.addColorStop(0.4, `rgb(${value * 0.93} ${value * 0.93} ${id})`)
  color.addColorStop(1, `rgb(${value} ${value} ${id})`)
  context.fillStyle = color
  context.beginPath()
  context.moveTo(baseX - width * 0.5, 512)
  context.quadraticCurveTo(controlX - width, controlY, tipX, tipY)
  context.quadraticCurveTo(controlX + width, controlY, baseX + width * 0.5, 512)
  context.closePath()
  context.fill()
}

function seedHead(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  value: number,
  spikes: number,
  reach: number,
) {
  context.strokeStyle = `rgb(${value * 0.8} ${value * 0.8} 255)`
  context.lineWidth = 1.6
  for (let seed = 0; seed < spikes; seed++) {
    context.beginPath()
    context.moveTo(x, y + seed * 3.4)
    context.lineTo(x + (seed % 2 ? reach : -reach), y + seed * 3.4 + 5)
    context.stroke()
  }
}

function petals(
  context: CanvasRenderingContext2D,
  rng: () => number,
  x: number,
  y: number,
  white: boolean,
) {
  const tone = 180 + rng() * 30
  context.fillStyle = `rgb(${tone} 255 ${white ? 235 : 30})`
  if (white) {
    for (let spoke = 0; spoke < 9; spoke++) {
      const angle = Math.PI * (1.1 + (spoke / 8) * 0.8)
      const reach = 9 + rng() * 6
      context.beginPath()
      context.arc(
        x + Math.cos(angle) * reach,
        y + Math.sin(angle) * reach * 0.6,
        3.2,
        0,
        Math.PI * 2,
      )
      context.fill()
    }
    return
  }
  for (let petal = 0; petal < 5; petal++) {
    const angle = (petal / 5) * Math.PI * 2
    context.beginPath()
    context.arc(x + Math.cos(angle) * 3.2, y + Math.sin(angle) * 2.6, 3, 0, Math.PI * 2)
    context.fill()
  }
}

function meadowCell(context: CanvasRenderingContext2D) {
  const rng = random(831)
  const blades = 116
  for (let blade = 0; blade < blades; blade++) {
    const stalk = blade >= blades - 9
    const baseX = 256 + (rng() + rng() - 1) * 220
    const tipX = clampPixel(baseX + (rng() - 0.5) * (stalk ? 70 : 190))
    const tipY = stalk
      ? 14 + rng() * 120
      : blade < 60
        ? 270 + rng() * 200
        : 60 + rng() * 300 + Math.abs(baseX - 256) * 0.53
    const width = stalk ? 1.6 : 1.4 + rng() * 3.2
    const bend = 0.1 + rng() * 0.35
    const value = 196 + rng() * 44
    const id = stalk ? 255 : Math.floor(rng() * 256)
    strokeBlade(context, { baseX, tipX, tipY, width, bend, value, id })
    if (stalk) seedHead(context, tipX, tipY, value, 9, 4.5)
  }
}

function weedCell(context: CanvasRenderingContext2D) {
  const rng = random(4127)
  for (let blade = 0; blade < 84; blade++) {
    const stalk = blade >= 66
    const baseX = 256 + (rng() + rng() - 1) * 200
    const tipX = clampPixel(baseX + (rng() - 0.5) * (stalk ? 90 : 150))
    const tipY = stalk ? 16 + rng() * 70 : 40 + rng() * 380
    const value = 190 + rng() * 48
    const id = stalk ? 230 + Math.floor(rng() * 25) : Math.floor(rng() ** 0.7 * 256)
    strokeBlade(context, {
      baseX,
      tipX,
      tipY,
      width: stalk ? 1.4 : 1 + rng() * 2,
      bend: 0.15 + rng() * 0.4,
      value,
      id,
    })
    if (stalk) seedHead(context, tipX, tipY, value, 12 + Math.floor(rng() * 6), 3 + rng() * 5)
  }
  for (let leaf = 0; leaf < 6; leaf++) {
    const baseX = 256 + (rng() - 0.5) * 160
    strokeBlade(context, {
      baseX,
      tipX: clampPixel(baseX + (rng() - 0.5) * 220),
      tipY: 330 + rng() * 120,
      width: 9 + rng() * 7,
      bend: 0.3 + rng() * 0.3,
      value: 170 + rng() * 40,
      id: Math.floor(rng() * 200),
    })
  }
}

function forbCell(context: CanvasRenderingContext2D) {
  const rng = random(9533)
  for (let blade = 0; blade < 54; blade++) {
    const baseX = 256 + (rng() + rng() - 1) * 210
    strokeBlade(context, {
      baseX,
      tipX: clampPixel(baseX + (rng() - 0.5) * 170),
      tipY: 250 + rng() * 210,
      width: 1.4 + rng() * 2.6,
      bend: 0.1 + rng() * 0.35,
      value: 196 + rng() * 44,
      id: Math.floor(rng() * 256),
    })
  }
  for (let clover = 0; clover < 26; clover++) {
    const x = 60 + rng() * 392
    const y = 400 + rng() * 96
    const value = 168 + rng() * 50
    context.fillStyle = `rgb(${value} ${value} ${Math.floor(rng() * 160)})`
    for (let leaf = 0; leaf < 3; leaf++) {
      const angle = rng() * 0.6 + (leaf / 3) * Math.PI * 2
      context.beginPath()
      context.ellipse(x + Math.cos(angle) * 7, y + Math.sin(angle) * 5, 8, 6, angle, 0, Math.PI * 2)
      context.fill()
    }
  }
  for (let stem = 0; stem < 14; stem++) {
    const baseX = 256 + (rng() + rng() - 1) * 190
    const tipX = clampPixel(baseX + (rng() - 0.5) * 80)
    const tipY = 70 + rng() * 220
    const value = 180 + rng() * 40
    strokeBlade(context, { baseX, tipX, tipY, width: 1.8, bend: 0.3, value, id: 90 })
    petals(context, rng, tipX, tipY, stem % 3 !== 0)
  }
}

function tussockCell(context: CanvasRenderingContext2D) {
  const rng = random(6271)
  for (let blade = 0; blade < 170; blade++) {
    const baseX = 256 + (rng() + rng() - 1) * 120
    const lean = rng() - 0.5
    strokeBlade(context, {
      baseX,
      tipX: clampPixel(baseX + lean * 420),
      tipY: 90 + rng() * 260 + Math.abs(lean) * 240,
      width: 1.6 + rng() * 3.4,
      bend: 0.05 + rng() * 0.25,
      value: 186 + rng() * 52,
      id: Math.floor((0.3 + rng() * 0.7) * 255),
    })
  }
}

export function tintClear(data: Uint8ClampedArray) {
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] !== 0) continue
    data[index] = data[index + 1] = 214
    data[index + 2] = 128
  }
}

export function grassTexture() {
  const { cell, columns } = grassAtlas
  const size = cell * columns
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Grass texture canvas is unavailable')
  const painters = [meadowCell, weedCell, forbCell, tussockCell]
  for (const [kind, paint] of painters.entries()) {
    context.save()
    context.translate((kind % columns) * cell, Math.floor(kind / columns) * cell)
    context.beginPath()
    context.rect(0, 0, cell, cell)
    context.clip()
    paint(context)
    context.restore()
  }
  const pixels = context.getImageData(0, 0, size, size)
  tintClear(pixels.data)
  const texture = new THREE.DataTexture(pixels.data, size, size)
  texture.flipY = true
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = sharpness(8)
  texture.needsUpdate = true
  return texture
}

function clampPixel(value: number) {
  return Math.max(24, Math.min(488, value))
}

export function grassGeometry(segments = 3) {
  const cards: THREE.PlaneGeometry[] = []
  for (let side = 0; side < 3; side++) {
    const card = new THREE.PlaneGeometry(0.75, 0.5, 1, segments)
    card.translate(0, 0.25, 0)
    card.rotateY((side * Math.PI) / 3)
    const positions = card.getAttribute('position')
    card.setAttribute(
      'color',
      new THREE.BufferAttribute(new Float32Array(positions.count * 3).fill(1), 3),
    )
    cards.push(card)
  }
  const geometry = mergeGeometries(cards)
  for (const card of cards) card.dispose()
  if (!geometry) throw new Error('Grass geometry could not be assembled')
  geometry.computeBoundingBox()
  return geometry
}
