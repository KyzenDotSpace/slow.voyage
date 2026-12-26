import * as THREE from 'three'
import type { Trunk } from './collision'
import { type Crossing, type CrossingWorld, crossingLayout, crossingWall } from './crossings'
import { type RoadSample, roadLevel } from './road'
import { shelterLit } from './shelter'
import { finished, mergeSteps, normalSteps, type Steps } from './steps'

type Shade = readonly [number, number, number]
interface Point {
  d: number
  h: number
}
interface Line {
  points: Point[]
  shade: Shade
  grain: number
}

interface BuildWorld extends CrossingWorld {
  height(x: number, s: number): number
}

export const crossingLook = {
  concrete: [0.62, 0.6, 0.56],
  soot: [0.3, 0.29, 0.27],
  vault: [0.52, 0.5, 0.47],
  rock: [0.36, 0.34, 0.31],
  stone: [0.6, 0.55, 0.47],
  coping: [0.66, 0.63, 0.57],
  steel: [0.4, 0.19, 0.13],
  kerb: [0.56, 0.55, 0.52],
  snow: [0.86, 0.88, 0.91],
  railing: [0.5, 0.52, 0.5],
  lamp: [1.8, 1.55, 1.1],
  sweep: 2.5,
  arch: 14,
  rows: 6,
  bars: 6,
} as const

const grains = { smooth: 0, blocks: 1, metal: 2 } as const

export const endPost = { size: 0.75, cap: 0.14, weather: 0.55 } as const

export function weathered(tone: Shade, amount: number): Shade {
  const [red, green, blue] = tone
  const [sootRed, sootGreen, sootBlue] = crossingLook.soot
  return [
    red + (sootRed - red) * amount,
    green + (sootGreen - green) * amount,
    blue + (sootBlue - blue) * amount,
  ]
}

class Parts {
  list: THREE.BufferGeometry[] = []
  add(geometry: THREE.BufferGeometry, shade: Shade, grain: number) {
    geometry.deleteAttribute('uv')
    geometry.deleteAttribute('normal')
    const count = geometry.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let index = 0; index < count; index++) colors.set(shade, index * 3)
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.setAttribute(
      'grain',
      new THREE.Float32BufferAttribute(new Float32Array(count).fill(grain), 1),
    )
    if (!geometry.index) geometry.setIndex(Array.from({ length: count }, (_, index) => index))
    this.list.push(geometry)
  }
  *merge(): Steps<THREE.BufferGeometry | null> {
    if (!this.list.length) return null
    const merged = yield* mergeSteps(this.list)
    for (const part of this.list) part.dispose()
    if (merged) yield* normalSteps(merged)
    return merged
  }
}

function frameOf(road: RoadSample, s: number, anchor: number) {
  const cos = Math.cos(road.yaw)
  const sin = Math.sin(road.yaw)
  return (d: number, h: number, a = 0) => [
    road.x + cos * d - sin * a,
    road.y + h,
    anchor - (s + sin * d + cos * a),
  ]
}

function placed(geometry: THREE.BufferGeometry, road: RoadSample, s: number, anchor: number) {
  const at = frameOf(road, s, anchor)
  const position = geometry.getAttribute('position')
  for (let index = 0; index < position.count; index++) {
    const [x, y, z] = at(position.getX(index), position.getY(index), position.getZ(index))
    position.setXYZ(index, x ?? 0, y ?? 0, z ?? 0)
  }
  return geometry
}

function block(
  parts: Parts,
  road: RoadSample,
  s: number,
  anchor: number,
  size: [number, number, number],
  center: [number, number, number],
  shade: Shade,
  grain: number,
) {
  const box = new THREE.BoxGeometry(...size)
  box.translate(...center)
  parts.add(placed(box, road, s, anchor), shade, grain)
}

function* sweepSteps(
  parts: Parts,
  world: CrossingWorld,
  from: number,
  to: number,
  anchor: number,
  section: (road: RoadSample, s: number) => Line[],
  step: number = crossingLook.sweep,
): Steps<void> {
  if (to - from < 0.05) return
  const count = Math.max(1, Math.ceil((to - from) / step))
  const rows: { at: ReturnType<typeof frameOf>; lines: Line[] }[] = []
  for (let index = 0; index <= count; index++) {
    if (index % crossingLook.rows === 0) yield
    const s = from + ((to - from) * index) / count
    const road = world.road(s)
    rows.push({ at: frameOf(road, s, anchor), lines: section(road, s) })
  }
  const lines = rows[0]?.lines.length ?? 0
  for (let line = 0; line < lines; line++) {
    yield
    const width = rows[0]?.lines[line]?.points.length ?? 0
    const positions: number[] = []
    const indices: number[] = []
    for (const row of rows) {
      const points = row.lines[line]?.points ?? []
      for (const point of points) positions.push(...row.at(point.d, point.h))
    }
    for (let r = 0; r < count; r++)
      for (let c = 0; c < width - 1; c++) {
        const a = r * width + c
        const b = a + width
        indices.push(a, b, a + 1, a + 1, b, b + 1)
      }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    const first = rows[0]?.lines[line]
    parts.add(geometry, first?.shade ?? crossingLook.concrete, first?.grain ?? 0)
  }
}

function quad(points: [number, number][], shade: Shade, grain: number): Line {
  return { points: points.map(([d, h]) => ({ d, h })), shade, grain }
}

function boxLines(d0: number, d1: number, h0: number, h1: number, shade: Shade, grain: number) {
  return [
    quad(
      [
        [d0, h0],
        [d0, h1],
      ],
      shade,
      grain,
    ),
    quad(
      [
        [d0, h1],
        [d1, h1],
      ],
      shade,
      grain,
    ),
    quad(
      [
        [d1, h1],
        [d1, h0],
      ],
      shade,
      grain,
    ),
    quad(
      [
        [d1, h0],
        [d0, h0],
      ],
      shade,
      grain,
    ),
  ]
}

function vault(wall: number) {
  const { spring, crown } = crossingLayout.tunnel
  const points: Point[] = []
  for (let index = 0; index <= crossingLook.arch; index++) {
    const angle = (index / crossingLook.arch) * Math.PI
    points.push({ d: wall * Math.cos(angle), h: spring + (crown - spring) * Math.sin(angle) })
  }
  return points
}

function clip(start: number, length: number, from: number, to: number) {
  return [Math.max(start, from), Math.min(start + length, to)] as const
}

function inside(start: number, length: number, s: number) {
  return s >= start && s < start + length
}

interface Built {
  parts: Parts
  glow: Parts
  solids: Trunk[]
}

function* tunnelSteps(
  world: BuildWorld,
  site: Crossing,
  start: number,
  length: number,
): Steps<Built> {
  const parts = new Parts()
  const glow = new Parts()
  const solids: Trunk[] = []
  const { thickness, portal, wing, lamp, spring, crown, lip } = crossingLayout.tunnel
  const wall = crossingWall(world, site).offset
  const [from, to] = clip(start, length, site.start - thickness + 0.1, site.end + thickness - 0.1)
  const arch = vault(wall)
  const [inner, outer] = clip(start, length, site.start, site.end)
  yield* sweepSteps(parts, world, inner, outer, start, () => [
    quad(
      [
        [wall, -0.3],
        [wall, 1.1],
      ],
      crossingLook.soot,
      grains.smooth,
    ),
    quad(
      [
        [wall, 1.1],
        [wall, spring],
      ],
      crossingLook.concrete,
      grains.smooth,
    ),
    { points: arch, shade: crossingLook.vault, grain: grains.smooth },
    quad(
      [
        [-wall, spring],
        [-wall, 1.1],
      ],
      crossingLook.concrete,
      grains.smooth,
    ),
    quad(
      [
        [-wall, 1.1],
        [-wall, -0.3],
      ],
      crossingLook.soot,
      grains.smooth,
    ),
  ])
  const { halfWidth } = world.roadway
  yield* sweepSteps(parts, world, from, to, start, (road) =>
    [-1, 1].flatMap((side) => {
      const floor = deckFloor(world, road, side)
      const edge = side * (halfWidth + 0.05)
      const top = floor + 0.16
      return [
        quad(
          [
            [edge, floor - 0.05],
            [edge, top],
          ],
          crossingLook.kerb,
          grains.smooth,
        ),
        quad(
          [
            [edge, top],
            [side * wall, top],
          ],
          crossingLook.kerb,
          grains.smooth,
        ),
      ]
    }),
  )
  for (let s = site.start + lamp / 2; s < site.end; s += lamp) {
    if (!inside(start, length, s)) continue
    yield
    const road = world.road(s)
    for (const side of [-1, 1]) {
      const across = (wall - 0.95) / wall
      const d = side * (wall - 0.95)
      const h = spring + (crown - spring) * Math.sqrt(1 - across * across) - 0.06
      const slope = (-(crown - spring) * across) / (wall * Math.sqrt(1 - across * across))
      const fitting = new THREE.BoxGeometry(0.32, 0.08, 1.2)
      fitting.rotateZ(side * Math.atan(slope))
      fitting.translate(d, h, 0)
      glow.add(placed(fitting, road, s, start), crossingLook.lamp, grains.smooth)
    }
  }
  for (const [face, outward] of [
    [site.start, -1],
    [site.end, 1],
  ] as const) {
    const near = face + outward * (thickness - 0.1)
    if (!inside(start, length, near)) continue
    yield
    const road = world.road(face)
    const reach = wall + wing
    const shape = new THREE.Shape()
    shape.moveTo(-reach, -1.6)
    shape.lineTo(reach, -1.6)
    shape.lineTo(reach, portal)
    shape.lineTo(-reach, portal)
    shape.closePath()
    const hole = new THREE.Path()
    hole.moveTo(wall - lip, -0.25)
    for (const point of arch)
      hole.lineTo(
        point.d * (1 - lip / wall),
        spring + (point.h - spring) * (1 - lip / (crown - spring)),
      )
    hole.lineTo(-wall + lip, -0.25)
    hole.closePath()
    shape.holes.push(hole)
    const face3 = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
    face3.translate(0, 0, outward > 0 ? -0.1 : 0.1 - thickness)
    yield
    parts.add(placed(face3, road, face, start), crossingLook.stone, grains.blocks)
    yield
    block(
      parts,
      road,
      face,
      start,
      [reach * 2 + 0.4, 0.45, thickness + 0.4],
      [0, portal + 0.2, outward * (thickness / 2 - 0.1)],
      crossingLook.coping,
      grains.smooth,
    )
    for (const side of [-1, 1])
      for (let d = wall + 0.7; d < reach; d += 1.1) {
        const a = outward * (thickness / 2)
        const x = road.x + Math.cos(road.yaw) * side * d - Math.sin(road.yaw) * a
        const s = face + Math.sin(road.yaw) * side * d + Math.cos(road.yaw) * a
        solids.push({
          x,
          s,
          radius: 0.75,
          top: road.y + portal,
          material: 'masonry',
          rise: portal,
        })
      }
  }
  return { parts, glow, solids }
}

function deckFloor(world: CrossingWorld, road: RoadSample, side: number) {
  return roadLevel(road, side * world.roadway.halfWidth, world.roadway) - road.y - 0.005
}

function* bridgeSteps(
  world: BuildWorld,
  site: Crossing,
  start: number,
  length: number,
): Steps<Built> {
  const parts = new Parts()
  const solids: Trunk[] = []
  const stone = site.style === 'stone'
  const { halfWidth, railOffset } = world.roadway
  const barrier = crossingWall(world, site)
  const outer = railOffset + barrier.thickness
  const [from, to] = clip(start, length, site.start - 0.6, site.end + 0.6)
  const span = site.end - site.start
  const bays = Math.max(2, Math.round(span / crossingLayout.bridge.bay[site.style]))
  const bay = span / bays
  const pier = stone ? 2.6 : 1.6
  const deck = stone ? 1.3 : 0.4
  const body = stone ? crossingLook.stone : crossingLook.concrete
  yield* sweepSteps(parts, world, from, to, start, (road) => {
    const left = deckFloor(world, road, -1)
    const right = deckFloor(world, road, 1)
    const grain = stone ? grains.blocks : grains.smooth
    return [
      quad(
        [
          [halfWidth - 0.15, right],
          [outer, right],
        ],
        crossingLook.concrete,
        grains.smooth,
      ),
      quad(
        [
          [-outer, left],
          [-halfWidth + 0.15, left],
        ],
        crossingLook.concrete,
        grains.smooth,
      ),
      quad(
        [
          [outer, right],
          [outer, -deck],
        ],
        body,
        grain,
      ),
      quad(
        [
          [outer, -deck],
          [-outer, -deck],
        ],
        body,
        grain,
      ),
      quad(
        [
          [-outer, -deck],
          [-outer, left],
        ],
        body,
        grain,
      ),
    ]
  })
  if (stone) {
    const rise = Math.min(bay / 2 - pier / 2, 9)
    for (let index = 0; index < bays; index++) {
      const a = site.start + index * bay + (index ? pier / 2 : 0)
      const b = site.start + (index + 1) * bay - (index < bays - 1 ? pier / 2 : 0)
      const middle = (a + b) / 2
      const halfOpen = (b - a) / 2
      const [p, q] = clip(start, length, a, b)
      yield* sweepSteps(
        parts,
        world,
        p,
        q,
        start,
        (_, s) => {
          const t = Math.min(1, Math.abs(s - middle) / halfOpen)
          const soffit = -deck - (rise + 0.2) + rise * Math.sqrt(1 - t * t)
          return [
            quad(
              [
                [outer, -deck + 0.01],
                [outer, soffit],
              ],
              crossingLook.stone,
              grains.blocks,
            ),
            quad(
              [
                [outer, soffit],
                [-outer, soffit],
              ],
              crossingLook.stone,
              grains.blocks,
            ),
            quad(
              [
                [-outer, soffit],
                [-outer, -deck + 0.01],
              ],
              crossingLook.stone,
              grains.blocks,
            ),
          ]
        },
        0.8,
      )
    }
  } else {
    yield* sweepSteps(parts, world, from, to, start, () =>
      [-1, 1].flatMap((side) => {
        const d = side * (halfWidth - 1)
        return [
          quad(
            [
              [d, -deck],
              [d, -deck - 2.4],
            ],
            crossingLook.steel,
            grains.metal,
          ),
          quad(
            [
              [d - 0.35, -deck - 2.4],
              [d + 0.35, -deck - 2.4],
            ],
            crossingLook.steel,
            grains.metal,
          ),
        ]
      }),
    )
  }
  const spring = stone ? -deck - Math.min(bay / 2 - pier / 2, 9) - 0.2 : -deck - 2.4
  for (let index = 1; index < bays; index++) {
    const s = site.start + index * bay
    if (!inside(start, length, s)) continue
    yield
    const road = world.road(s)
    const floor =
      Math.min(
        ...[-outer, 0, outer].map((d) =>
          world.height(road.x + Math.cos(road.yaw) * d, s + Math.sin(road.yaw) * d),
        ),
      ) - road.y
    if (floor > spring - 0.5) continue
    const bottom = floor - 2
    if (stone)
      block(
        parts,
        road,
        s,
        start,
        [outer * 2 + 0.7, spring + 0.4 - bottom, pier],
        [0, (spring + 0.4 + bottom) / 2, 0],
        crossingLook.stone,
        grains.blocks,
      )
    else {
      for (const side of [-1, 1])
        block(
          parts,
          road,
          s,
          start,
          [1.3, spring - 0.6 - bottom, 1.3],
          [side * (halfWidth - 1), (spring - 0.6 + bottom) / 2, 0],
          crossingLook.concrete,
          grains.smooth,
        )
      block(
        parts,
        road,
        s,
        start,
        [halfWidth * 2 + 0.6, 0.8, 1.6],
        [0, spring - 0.4, 0],
        crossingLook.concrete,
        grains.smooth,
      )
    }
  }
  const [p, q] = clip(start, length, site.start, site.end)
  if (stone)
    yield* sweepSteps(parts, world, p, q, start, (road) =>
      [-1, 1].flatMap((side) => {
        const floor = deckFloor(world, road, side)
        const near = side * railOffset
        const far = side * outer
        const top = floor + barrier.height - 0.12
        return [
          ...boxLines(
            Math.min(near, far),
            Math.max(near, far),
            floor,
            top,
            crossingLook.stone,
            grains.blocks,
          ),
          ...boxLines(
            Math.min(near, far) - 0.07,
            Math.max(near, far) + 0.07,
            top,
            top + 0.14,
            crossingLook.coping,
            grains.smooth,
          ),
        ]
      }),
    )
  else {
    yield* sweepSteps(parts, world, p, q, start, (road) =>
      [-1, 1].flatMap((side) => {
        const floor = deckFloor(world, road, side)
        const lines: Line[] = []
        const d = side * (railOffset + 0.08)
        const kerb = [side * railOffset, side * outer]
        lines.push(
          ...boxLines(
            Math.min(...kerb),
            Math.max(...kerb),
            floor,
            floor + 0.3,
            crossingLook.concrete,
            grains.smooth,
          ),
        )
        for (const h of [0.55, 0.82, barrier.height - 0.05])
          lines.push(
            ...boxLines(
              d - 0.03,
              d + 0.03,
              floor + h - 0.05,
              floor + h + 0.05,
              crossingLook.railing,
              grains.metal,
            ),
          )
        return lines
      }),
    )
    let bars = 0
    for (let s = site.start; s <= site.end; s += 1.8) {
      if (!inside(start, length, s)) continue
      if (bars++ % crossingLook.bars === 0) yield
      const road = world.road(s)
      for (const side of [-1, 1])
        block(
          parts,
          road,
          s,
          start,
          [0.07, barrier.height, 0.07],
          [side * (railOffset + 0.08), deckFloor(world, road, side) + barrier.height / 2, 0],
          crossingLook.railing,
          grains.metal,
        )
    }
  }
  for (const face of [site.start, site.end]) {
    if (!inside(start, length, face)) continue
    yield
    const road = world.road(face)
    for (const side of [-1, 1]) {
      const d = side * (railOffset + barrier.thickness / 2)
      const { cap, size } = endPost
      const floor = deckFloor(world, road, side)
      const tall = barrier.height + 0.35
      block(
        parts,
        road,
        face,
        start,
        [size, tall - cap, size],
        [d, floor + (tall - cap) / 2, 0],
        weathered(body, endPost.weather),
        grains.blocks,
      )
      block(
        parts,
        road,
        face,
        start,
        [size + 0.1, cap, size + 0.1],
        [d, floor + tall - cap / 2, 0],
        crossingLook.coping,
        grains.smooth,
      )
      solids.push({
        x: road.x + Math.cos(road.yaw) * d,
        s: face + Math.sin(road.yaw) * d,
        radius: 0.45,
        top: road.y + barrier.height + 0.35,
        material: stone ? 'masonry' : 'metal',
        rise: barrier.height + 0.35,
      })
    }
  }
  return { parts, glow: new Parts(), solids }
}

export function crossingSolids(world: BuildWorld, site: Crossing, start: number, length: number) {
  const built = crossingParts(world, site, start, length)
  built.body?.dispose()
  built.glow?.dispose()
  return built.solids
}

export function crossingParts(world: BuildWorld, site: Crossing, start: number, length: number) {
  return finished(crossingSteps(world, site, start, length))
}

export function* crossingSteps(
  world: BuildWorld,
  site: Crossing,
  start: number,
  length: number,
): Steps<{
  body: THREE.BufferGeometry | null
  glow: THREE.BufferGeometry | null
  solids: Trunk[]
}> {
  const built = yield* site.kind === 'tunnel'
    ? tunnelSteps(world, site, start, length)
    : bridgeSteps(world, site, start, length)
  yield
  const body = yield* built.parts.merge()
  const glow = yield* built.glow.merge()
  return { body, glow, solids: built.solids }
}

export const crossingSnow = { value: 0 }

export const crossingShader = {
  grain: `
attribute float grain;
varying float crossingGrain;
varying vec3 crossingPosition;`,
  fragment: `
varying float crossingGrain;
varying vec3 crossingPosition;
uniform float crossingSnow;
float crossingHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}`,
}

export function crossingMaterial() {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.crossingSnow = crossingSnow
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${crossingShader.grain}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
crossingGrain = grain;
crossingPosition = (modelMatrix * vec4(position, 1.0)).xyz;`,
      )
      .replace(
        '#include <shadowmap_vertex>',
        `transformedNormal = dot(transformedNormal, mvPosition.xyz) > 0.0 ? -transformedNormal : transformedNormal;
#include <shadowmap_vertex>`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${crossingShader.fragment}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 crossingFace = vec2(crossingPosition.x + crossingPosition.z, crossingPosition.y);
float crossingSpeck = crossingHash(floor(crossingFace * 9.0));
float crossingCloud = crossingHash(floor(crossingFace * 0.8));
diffuseColor.rgb *= 0.9 + crossingSpeck * 0.08 + crossingCloud * 0.08;
if (crossingGrain > 0.5 && crossingGrain < 1.5) {
  float course = floor(crossingFace.y / 0.42);
  vec2 stone = vec2(crossingFace.x / 0.95 + mod(course, 2.0) * 0.5, crossingFace.y / 0.42);
  vec2 cell = fract(stone);
  float joint = min(min(cell.x, 1.0 - cell.x) * 0.95, min(cell.y, 1.0 - cell.y) * 0.42);
  float mortar = 1.0 - smoothstep(0.012, 0.035, joint);
  diffuseColor.rgb *= 0.82 + crossingHash(floor(stone)) * 0.3;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5, mortar);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
if (crossingGrain > 1.5) { roughnessFactor = 0.55; }`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
if (crossingGrain > 1.5) { metalnessFactor = 0.55; }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
float crossingUp = inverseTransformDirection(normal, viewMatrix).y;
vec2 crossingPatch = crossingPosition.xz;
float crossingDrift = crossingSnow * smoothstep(0.35, 0.8, crossingUp) * (1.0 - shelterAt(crossingPosition));
crossingDrift *= smoothstep(0.25, 0.6, crossingSnow * 0.6 + crossingHash(floor(crossingPatch * 9.0)) * 0.5 + crossingHash(floor(crossingPatch * 0.8)) * 0.3);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${crossingLook.snow.join(', ')}), crossingDrift);
roughnessFactor = mix(roughnessFactor, 0.92, crossingDrift);
metalnessFactor = mix(metalnessFactor, 0.0, crossingDrift);`,
      )
  }
  material.customProgramCacheKey = () => 'crossing-stone-snowed'
  shelterLit(material)
  return material
}

export function crossingGlow() {
  return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
}
