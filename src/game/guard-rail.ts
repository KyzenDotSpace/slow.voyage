import * as THREE from 'three'
import { railTerminal } from './collision'
import { cutFaceSteps } from './cut-face'
import { cutSurfaceShader, cutUniforms, railReflection } from './cut-look'
import { meadowNoise } from './ground'
import { originSteps } from './origin'
import {
  guardrailAt,
  type RoadSample,
  type Roadway,
  roadLayout,
  roadLevel,
  roadPoint,
} from './road'
import { finished, type Steps } from './steps'
import { clamp, type World } from './world'

export const railProfile: readonly (readonly [height: number, offset: number])[] = [
  [0.43, 0.085],
  [0.455, 0.06],
  [0.488, 0.014],
  [0.515, 0],
  [0.542, 0.014],
  [0.575, 0.055],
  [0.605, 0.075],
  [0.635, 0.055],
  [0.668, 0.014],
  [0.695, 0],
  [0.722, 0.014],
  [0.755, 0.06],
  [0.78, 0.085],
]

export const railLook = {
  color: '#8f918f',
  metalness: 0.73,
  roughness: 0.58,
  reflection: railReflection,
  recessShade: 0.3,
  postShade: 0.78,
  post: { width: 0.09, height: 0.82, depth: 0.11 },
  terminal: railTerminal,
}

interface RailWorld {
  roadway: Roadway
  road(s: number): RoadSample
  guardrail(s: number, side: number): boolean
  height?(x: number, s: number): number
}

export const railWear = {
  lap: { reach: 0.17, proud: 0.003 },
  dent: { share: 0.14, deep: [0.02, 0.055], stations: [0.28, 0.4, 0.52, 0.66] },
  tone: [0.78, 1],
  dull: { metal: 0.62, rough: 0.17 },
  dirt: 0.35,
  sunk: 0.35,
  splash: 0.3,
  bolt: { radius: 0.02, high: 0.012, sides: 6, tone: 0.76 },
  splice: 0.09,
  buried: 0.1,
  deepest: 1.3,
} as const

export function railHash(s: number, side: number, salt: number) {
  let value = Math.imul(Math.round(s) ^ 0x2c1b3c6d, 0x9e3779b1) ^ Math.imul(side + 9, 0x85ebca77)
  value = Math.imul(value ^ Math.imul(salt + 31, 0xc2b2ae35), 0x27d4eb2f)
  value ^= value >>> 15
  value = Math.imul(value, 0x165667b1)
  return ((value ^ (value >>> 13)) >>> 0) / 4294967296
}

interface Station {
  s: number
  road: RoadSample
  push: number
  sink: number
  dent: number
}

function soiled(geometry: THREE.BufferGeometry, dirt: readonly number[]) {
  const normal = geometry.getAttribute('normal')
  for (let index = 0; index < normal.count; index++) {
    const length = 1 + clamp(dirt[index] ?? 0, 0, 1) * railWear.dirt
    normal.setXYZ(
      index,
      normal.getX(index) * length,
      normal.getY(index) * length,
      normal.getZ(index) * length,
    )
  }
  return geometry
}

function beam(
  stations: readonly Station[],
  offset: number,
  side: number,
  tone: number,
  anchor: number,
  roadway: Roadway,
) {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const dirt: number[] = []
  const deepest = Math.max(...railProfile.map((point) => point[1]))
  const wide = stations.length
  const flip = side < 0
  for (const [index, [height, recess]] of railProfile.entries()) {
    const middle = 1 - Math.abs(index / (railProfile.length - 1) - 0.42) * 1.5
    const shade = Math.max(
      1 - railLook.recessShade,
      (1 - (recess / deepest) * railLook.recessShade) * tone,
    )
    for (const station of stations) {
      const flat = recess + station.dent * (0.4 + 0.6 * middle) * (1 - (recess / deepest) * 0.6)
      const point = roadPoint(station.road, station.s, offset + side * (flat + station.push))
      const level = roadLevel(station.road, offset, roadway)
      positions.push(point.x, level + height - station.sink, anchor - point.s)
      colors.push(shade, shade, shade)
      dirt.push(index === 0 ? 0.75 : index < 3 ? 0.3 : recess > 0.07 ? 0.25 : 0)
    }
    if (index === railProfile.length - 1) continue
    for (let along = 0; along < wide - 1; along++) {
      const n = index * wide + along
      if (flip) indices.push(n, n + 1, n + wide, n + 1, n + wide + 1, n + wide)
      else indices.push(n, n + wide, n + 1, n + 1, n + wide, n + wide + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return soiled(geometry, dirt)
}

function sheetStations(world: RailWorld, s: number, side: number, dented: boolean): Station[] {
  const { lap, dent } = railWear
  const span = roadLayout.railSegmentLength
  const at = (along: number, push: number, deep: number): Station => ({
    s: along,
    road: world.road(along),
    push,
    sink: 0,
    dent: deep,
  })
  const stations = [at(s - lap.reach, -lap.proud, 0)]
  if (dented) {
    const deep = dent.deep[0] + railHash(s, side, 2) * (dent.deep[1] - dent.deep[0])
    const slide = (railHash(s, side, 3) - 0.5) * 0.3
    for (const [index, share] of dent.stations.entries())
      stations.push(
        at(
          s + (share + slide) * span,
          -lap.proud * (1 - share),
          index === 1 ? deep : index === 2 ? deep * 0.45 : 0,
        ),
      )
  }
  stations.push(at(s + span + lap.reach, 0, 0))
  return stations
}

function bolts(
  world: RailWorld,
  s: number,
  offset: number,
  side: number,
  anchor: number,
  spliced: boolean,
) {
  const { radius, high, sides, tone } = railWear.bolt
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const heads = [
    [0, 0.605, 0.072],
    ...(spliced
      ? [
          [-railWear.splice, 0.515, 0],
          [railWear.splice, 0.515, 0],
          [-railWear.splice, 0.695, 0],
          [railWear.splice, 0.695, 0],
        ]
      : [
          [0, 0.515, 0],
          [0, 0.695, 0],
        ]),
  ]
  for (const [along = 0, height = 0, recess = 0] of heads) {
    const road = world.road(s + along)
    const level = roadLevel(road, offset, world.roadway) + height
    const from = positions.length / 3
    const face = recess - railWear.lap.proud
    const tip = roadPoint(road, s + along, offset + side * Math.max(-0.008, face - high))
    positions.push(tip.x, level, anchor - tip.s)
    colors.push(1, 1, 1)
    for (let corner = 0; corner < sides; corner++) {
      const turn = (corner / sides) * Math.PI * 2
      const point = roadPoint(
        road,
        s + along + Math.cos(turn) * radius,
        offset + side * (face + 0.002),
      )
      positions.push(
        point.x + road.dx * Math.cos(turn) * radius,
        level + Math.sin(turn) * radius,
        anchor - point.s,
      )
      colors.push(tone, tone, tone)
      const next = from + 1 + ((corner + 1) % sides)
      if (side < 0) indices.push(from, next, from + 1 + corner)
      else indices.push(from, from + 1 + corner, next)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function upright(world: RailWorld, s: number, offset: number, side: number, anchor: number) {
  const { post, postShade } = railLook
  const road = world.road(s)
  const level = roadLevel(road, offset, world.roadway)
  const lean = (railHash(s, side, 5) - 0.5) * 0.03
  const tone = postShade * (0.92 + railHash(s, side, 6) * 0.16)
  const channel = [
    [post.width / 2, 0],
    [-post.width / 2, 0],
    [-post.width / 2, post.depth],
    [post.width / 2, post.depth],
  ] as const
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const dirt: number[] = []
  const rows = [
    [-railWear.sunk, 1],
    [0.02, 1],
    [railWear.splash, 0.25],
    [post.height - 0.03, 0],
  ] as const
  for (let plate = 0; plate < channel.length - 1; plate++) {
    const from = positions.length / 3
    for (const [height, grime] of rows)
      for (const [along, deep] of channel.slice(plate, plate + 2)) {
        const shift = along + lean * Math.max(0, height)
        const point = roadPoint(road, s + shift, offset + side * (0.085 + deep))
        positions.push(point.x + road.dx * shift, level + height, anchor - point.s)
        const shade = Math.max(1 - railLook.recessShade, plate === 1 ? tone * 0.94 : tone)
        colors.push(shade, shade, shade)
        dirt.push(grime)
      }
    for (let row = 0; row < rows.length - 1; row++) {
      const n = from + row * 2
      if (side < 0) indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3)
      else indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return soiled(geometry, dirt)
}

function terminalSink(world: RailWorld, s: number, offset: number, side: number) {
  const { terminal } = railLook
  if (!world.height) return terminal.sink
  const road = world.road(s)
  const point = roadPoint(road, s, offset + side * terminal.flare)
  const drop = roadLevel(road, offset, world.roadway) - world.height(point.x, point.s)
  const lowest = railProfile[0]?.[0] ?? 0
  return clamp(drop + lowest + railWear.buried, terminal.sink, railWear.deepest)
}

export function guardRails(world: RailWorld, start: number, length: number) {
  return finished(steelSteps(world, start, length))
}

export const railRoom = { vertices: 4500, indices: 9000 } as const

export function* guardRailSteps(
  world: World,
  start: number,
  length: number,
): Steps<THREE.BufferGeometry[]> {
  const steel = yield* steelSteps(world, start, length)
  const faces = yield* cutFaceSteps(world, start, length)
  yield
  return yield* roomySteps([...steel, ...faces])
}

function* roomySteps(parts: THREE.BufferGeometry[]): Steps<THREE.BufferGeometry[]> {
  const [first] = parts
  if (!first) return parts
  let vertices = railRoom.vertices
  let indices = railRoom.indices
  for (const part of parts) {
    vertices -= part.getAttribute('position').count
    indices -= part.index?.count ?? 0
  }
  if (vertices <= 0 && indices <= 0) return parts
  const count = Math.max(1, vertices)
  const spare = new THREE.BufferGeometry()
  for (const name of Object.keys(first.attributes)) {
    const { array, itemSize } = first.getAttribute(name)
    const values = new Float32Array(count * itemSize)
    values.set(array.subarray(0, itemSize))
    for (let filled = itemSize; filled < values.length; filled *= 2)
      values.copyWithin(filled, 0, filled)
    yield
    spare.setAttribute(name, new THREE.BufferAttribute(values, itemSize))
  }
  const corners = new Uint16Array(Math.max(1, Math.ceil(indices / 3)) * 3)
  spare.setIndex(new THREE.BufferAttribute(corners, 1))
  return [...parts, spare]
}

function* steelSteps(
  world: RailWorld,
  start: number,
  length: number,
): Steps<THREE.BufferGeometry[]> {
  const parts: THREE.BufferGeometry[] = []
  const span = roadLayout.railSegmentLength
  const { terminal } = railLook
  for (const side of [-1, 1]) {
    const offset = side * world.roadway.railOffset
    for (let s = start; s < start + length; s += span) {
      yield
      if (!guardrailAt(world, s, side)) continue
      const before = guardrailAt(world, s - span, side)
      const after = guardrailAt(world, s + span, side)
      const [dull, bright] = railWear.tone
      const tone = dull + (bright - dull) * railHash(s, side, 1)
      const dented = before && after && railHash(s, side, 4) < railWear.dent.share
      parts.push(
        beam(sheetStations(world, s, side, dented), offset, side, tone, start, world.roadway),
        bolts(world, s, offset, side, start, before),
        upright(world, s, offset, side, start),
      )
      if (!after) parts.push(upright(world, s + span, offset, side, start))
      for (const [open, along, reach] of [
        [!before, s, -terminal.reach],
        [!after, s + span, terminal.reach],
      ] as const) {
        if (!open) continue
        const rail = { s: along, road: world.road(along), push: 0, sink: 0, dent: 0 }
        const buried = {
          s: along + reach,
          road: world.road(along + reach),
          push: terminal.flare,
          sink: terminalSink(world, along + reach, offset, side),
          dent: 0,
        }
        parts.push(
          beam(
            reach > 0 ? [rail, buried] : [buried, rail],
            offset,
            side,
            tone,
            start,
            world.roadway,
          ),
        )
      }
    }
  }
  return parts
}

export function guardRailMaterial(noise: THREE.IUniform) {
  const material = new THREE.MeshStandardMaterial({
    color: railLook.color,
    metalness: railLook.metalness,
    roughness: railLook.roughness,
    side: THREE.DoubleSide,
    vertexColors: true,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.fieldNoiseMap = noise
    shader.uniforms.originSteps = originSteps
    Object.assign(shader.uniforms, cutUniforms)
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec3 railPosition;\nvarying float railSurface;',
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
railPosition = (modelMatrix * vec4(position, 1.0)).xyz;
railSurface = length(normal);
${cutSurfaceShader.settle}`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying vec3 railPosition;
varying float railSurface;
${meadowNoise}
${cutSurfaceShader.common}`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
bool cutStone = railSurface > ${cutSurfaceShader.least};
float railSpangle = 0.5;
float railCloud = 0.5;
float railGrime = 0.0;
float railRust = 0.0;
if (cutStone) diffuseColor.rgb = vColor.rgb;
else {
float railAlong = railPosition.x * 0.6 + railPosition.z;
railSpangle = fieldGrainAt(vec2(railAlong * 19.0, railPosition.y * 23.0), vec2(19.0, 0.0));
railCloud = fieldVariationAt(vec2(railAlong, railPosition.y * 2.0) * 21.0 + vec2(5.0, 31.0), vec2(21.0, 0.0));
float railStreak = fieldGrainAt(vec2(railAlong * 27.0, railPosition.y * 2.3), vec2(27.0, 0.0));
float railSoil = clamp((railSurface - 1.0) / ${railWear.dirt.toFixed(2)}, 0.0, 1.0);
railGrime = min(0.92, smoothstep(0.55, 1.0, railStreak * 0.6 + railCloud * 0.45) * 0.3 + smoothstep(0.15, 1.0, railSoil * (0.55 + railCloud * 0.75)) * 0.8);
railRust = smoothstep(0.8, 0.88, fieldVariationAt(vec2(railAlong, railPosition.y * 4.0) * 3.3 + vec2(71.0, 3.0), vec2(3.3, 0.0)) + railSoil * 0.08) * smoothstep(0.35, 0.75, railSpangle);
diffuseColor.rgb *= 0.86 + railSpangle * 0.1 + railCloud * 0.12;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.15, 0.12), railGrime);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.11, 0.065), railRust * 0.75);
}`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + ${railWear.dull.rough.toFixed(2)} + (railSpangle - 0.5) * 0.24 + (railCloud - 0.5) * 0.2 + railGrime * 0.5 + railRust * 0.4, 0.2, 1.0);`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <metalnessmap_fragment>',
      `#include <metalnessmap_fragment>
metalnessFactor *= (1.0 - railGrime * 1.2) * (1.0 - railRust);
metalnessFactor = cutStone ? 0.0 : max(metalnessFactor, 0.0) * ${railWear.dull.metal.toFixed(2)};`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
${cutSurfaceShader.surface}`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_maps>',
      `#include <lights_fragment_maps>
${cutSurfaceShader.sky}`,
    )
  }
  material.customProgramCacheKey = () => 'galvanised-rail-spangle-grime'
  return material
}
