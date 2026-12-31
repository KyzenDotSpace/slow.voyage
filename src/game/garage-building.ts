import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Trunk } from './collision'
import { bayRoom } from './garage-plan'
import { type BayRig, bayRigSteps } from './garage-rig'
import {
  type Garage,
  type GarageFrame,
  garageFrame,
  garageLayout,
  garagePoint,
  garageSolids,
} from './garages'
import { groundSurface } from './ground-grid'
import { finished, mergeSteps, normalSteps, type Steps } from './steps'
import type { World } from './world'

export const garagePalette = {
  wall: '#dcd6c8',
  plinth: '#55595c',
  roof: '#3a3f43',
  stripe: '#b8352a',
  frame: '#2b2f33',
  floor: '#a3a19a',
  apron: '#77756f',
  line: '#e9e3cf',
  steel: '#8d9398',
  cabinet: '#b8352a',
  bench: '#6b5340',
  rubber: '#1d1e1f',
  drum: '#2f5f8a',
  shutter: '#9aa0a3',
  glass: '#1c2a33',
} as const

class Kit {
  parts: THREE.BufferGeometry[] = []
  constructor(private side: 1 | -1) {}
  paint(geometry: THREE.BufferGeometry, color: string) {
    const solid = geometry.index ? geometry.toNonIndexed() : geometry
    if (solid !== geometry) geometry.dispose()
    solid.deleteAttribute('uv')
    const tone = new THREE.Color(color)
    const count = solid.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let index = 0; index < count; index++) tone.toArray(colors, index * 3)
    solid.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return solid
  }
  box(color: string, u: number, y: number, v: number, along: number, high: number, across: number) {
    const geometry = new THREE.BoxGeometry(across, high, along)
    geometry.translate(this.side * v, y + high / 2, -u)
    this.parts.push(this.paint(geometry, color))
  }
  drum(color: string, u: number, y: number, v: number, radius: number, high: number, sides = 14) {
    const geometry = new THREE.CylinderGeometry(radius, radius, high, sides)
    geometry.translate(this.side * v, y + high / 2, -u)
    this.parts.push(this.paint(geometry, color))
  }
  tyre(u: number, y: number, v: number, radius: number, width: number, flat = true) {
    const geometry = new THREE.TorusGeometry(radius - width / 2, width / 2, 6, 16)
    if (flat) geometry.rotateX(Math.PI / 2)
    else geometry.rotateY(Math.PI / 2)
    geometry.scale(1, flat ? 1.5 : 1, 1)
    geometry.translate(this.side * v, y, -u)
    this.parts.push(this.paint(geometry, garagePalette.rubber))
  }
  *build(): Steps<THREE.BufferGeometry> {
    const merged = yield* mergeSteps(this.parts)
    for (const part of this.parts) part.dispose()
    this.parts = []
    if (!merged) throw new Error('Garage could not be assembled')
    yield* normalSteps(merged)
    return merged
  }
}

const lip = 0.006

export const apronLayout = { columns: 60, rows: 18, batch: 16, road: 0.012, door: 0.016 } as const

export function apronHeight(world: World, frame: GarageFrame, u: number, v: number) {
  const { apron, front } = garageLayout
  const point = garagePoint(frame, u, v)
  const ground = groundSurface(world, point.x, point.s)?.height ?? world.height(point.x, point.s)
  const along = Math.min(1, Math.max(0, (v - apron.v) / (front - apron.v)))
  return ground + apronLayout.road + (apronLayout.door - apronLayout.road) * along
}

function* apronSteps(world: World, frame: GarageFrame): Steps<THREE.BufferGeometry> {
  const { apron, front } = garageLayout
  const { columns, rows } = apronLayout
  const positions: number[] = []
  const colors: number[] = []
  const tone = new THREE.Color(garagePalette.apron)
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column <= columns; column++) {
      if (column % apronLayout.batch === 0) yield
      const u = -apron.u + (2 * apron.u * column) / columns
      const v = apron.v + ((front + 0.2 - apron.v) * row) / rows
      positions.push(frame.side * v, apronHeight(world, frame, u, v) - frame.y, -u)
      tone.toArray(colors, colors.length)
    }
  const indices: number[] = []
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const a = row * (columns + 1) + column
      const b = a + 1
      const c = a + columns + 1
      const d = c + 1
      if (frame.side > 0) indices.push(a, c, b, b, c, d)
      else indices.push(a, b, c, b, d, c)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  yield* normalSteps(geometry)
  return geometry
}

export function garageSign() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 160
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = '#7d1f18'
    context.fillRect(0, 0, 1024, 160)
    context.fillStyle = '#f4efe2'
    context.fillRect(0, 140, 1024, 6)
    context.font = '700 78px "DM Sans", "Manrope", sans-serif'
    context.textBaseline = 'middle'
    context.textAlign = 'center'
    context.fillText('SERVICE  ·  WASH  ·  PAINT', 512, 76)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

export interface GarageMaterials {
  body: THREE.MeshStandardMaterial
  apron: THREE.MeshStandardMaterial
  glass: THREE.MeshStandardMaterial
  glow: THREE.MeshStandardMaterial
  sign: THREE.MeshStandardMaterial
  pool: THREE.MeshBasicMaterial
}

export function garageMaterials(): GarageMaterials {
  const sign = garageSign()
  const body = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.83,
    metalness: 0.045,
  })
  body.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 shopPoint;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
shopPoint=position;`,
    )
    shader.fragmentShader = `varying vec3 shopPoint;
float shopHash(vec2 p){
  vec3 v=fract(vec3(p.xyx)*vec3(0.1031,0.103,0.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float shopNoise(vec2 p){
  vec2 q=floor(p);
  vec2 f=fract(p);
  f=f*f*(3.0-2.0*f);
  return mix(mix(shopHash(q),shopHash(q+vec2(1.0,0.0)),f.x),mix(shopHash(q+vec2(0.0,1.0)),shopHash(q+1.0),f.x),f.y);
}
${shader.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 surface=shopPoint.xz+shopPoint.y*vec2(0.63,0.81);
float wear=shopNoise(surface*1.8)*0.62+shopNoise(surface*8.6)*0.25+shopNoise(surface*41.0)*0.13;
float aggregate=shopNoise(surface*125.0);
float slab=1.0-smoothstep(0.07,0.09,abs(shopPoint.y));
float rubbed=1.0-smoothstep(0.0,0.42,shopPoint.y);
diffuseColor.rgb*=0.83+wear*0.27+aggregate*0.07-rubbed*0.17;
if(slab>0.0){
  vec2 joint=abs(fract(shopPoint.xz/2.4)-0.5)*2.4;
  float seam=1.0-smoothstep(0.001,0.009,min(joint.x,joint.y));
  float stain=smoothstep(0.58,0.81,wear);
  diffuseColor.rgb*=1.0-slab*(0.28*seam+0.34*stain);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor=mix(roughnessFactor,0.32+0.36*wear,slab);`,
      )
  }
  return {
    body,
    apron: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: garagePalette.glass,
      roughness: 0.12,
      metalness: 0.5,
      emissive: '#ffd9a0',
      emissiveIntensity: 0,
    }),
    glow: new THREE.MeshStandardMaterial({
      color: '#f4f1e6',
      emissive: '#fff6e0',
      emissiveIntensity: 0.6,
    }),
    sign: new THREE.MeshStandardMaterial({
      map: sign,
      emissiveMap: sign,
      emissive: '#ffffff',
      emissiveIntensity: 0.15,
      roughness: 0.6,
    }),
    pool: new THREE.MeshBasicMaterial({
      color: '#ffdcaa',
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -12,
    }),
  }
}

export const garageGlow = {
  bay: 4.2,
  window: { u: 5.3, y: 0.9, wide: 5.8, high: 2 },
  room: { tone: 5, dim: 0.3, lamp: 1.4, lampWide: 0.7, lampHigh: 0.45, shelf: 0.62, cell: 0.1 },
  spill: { tone: 3.2, reach: 3, wide: 1.4, from: 5, lift: 0.03, step: 0.45 },
} as const

type Shade = (across: number, up: number) => { point: readonly number[]; tone: number }

function shadedSheet(columns: number, rows: number, turned: boolean, shade: Shade) {
  const positions: number[] = []
  const tones: number[] = []
  const indices: number[] = []
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column <= columns; column++) {
      const { point, tone } = shade(column / columns, row / rows)
      positions.push(...point)
      tones.push(tone, tone, tone)
      if (row === rows || column === columns) continue
      const a = row * (columns + 1) + column
      const [b, c, d] = [a + 1, a + columns + 1, a + columns + 2]
      indices.push(...(turned ? [a, b, c, b, d, c] : [a, c, b, b, c, d]))
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3))
  geometry.setIndex(indices)
  return geometry
}

function roomTone(u: number, y: number) {
  const { tone, dim, lamp, lampWide, lampHigh, shelf } = garageGlow.room
  const height = Math.min(1, Math.max(0, (y - 0.7) / 2.2))
  let lamps = 0
  for (const at of [3.7, 6.9])
    lamps += Math.exp(-(((u - at) / lampWide) ** 2) - ((y - 2.75) / lampHigh) ** 2)
  const place = Math.floor(u / 0.42)
  const stock =
    0.18 + 0.24 * Math.abs(Math.sin(place * 12.9898 + Math.floor((y + 0.1) / 0.55) * 4.1))
  const above = (y + 0.1) % 0.55
  const shelved = u > 2.9 && Math.abs(u - 5.4) > 0.55 && y < 2.3 && above < stock
  return tone * (dim + (1 - dim) * height ** 1.5 + lamp * lamps) * (shelved ? 1 - shelf : 1)
}

function spillTone(u: number, v: number) {
  const { tone, reach, wide, from } = garageGlow.spill
  const { window } = garageGlow
  const out = garageLayout.front - v
  const past = Math.max(0, Math.abs(u - window.u) - window.wide / 2)
  const level = Math.exp(-((past / (wide + out * 0.5)) ** 2)) * (1 + (out / reach) ** 2) ** -1.5
  return tone * level * Math.min(1, (v - from) / 1.5)
}

function garageGlowGeometry(world: World, frame: GarageFrame) {
  const { side } = frame
  const { front, bay } = garageLayout
  const { room, spill, window, bay: radius } = garageGlow
  const turned = side < 0
  const flat = shadedSheet(20, 20, turned, (across, up) => {
    const u = bay.u + (across * 2 - 1) * radius
    const v = bay.v + (up * 2 - 1) * radius
    const out = Math.hypot(u - bay.u, v - bay.v) / radius
    return { point: [side * v, 0.075, -u], tone: Math.max(0, 1 - out * out) ** 2 }
  })
  const [from, to] = [-2, 12]
  const ground = shadedSheet(
    Math.round((to - from) / spill.step),
    Math.round((front - 0.2 - spill.from) / spill.step),
    turned,
    (across, up) => {
      const u = from + (to - from) * across
      const v = spill.from + (front - 0.2 - spill.from) * up
      return {
        point: [side * v, apronHeight(world, frame, u, v) - frame.y + spill.lift, -u],
        tone: spillTone(u, v),
      }
    },
  )
  const lit = shadedSheet(
    Math.round(window.wide / room.cell),
    Math.round(window.high / room.cell),
    turned,
    (across, up) => {
      const u = window.u + (across - 0.5) * window.wide
      const y = window.y + lip + up * window.high
      return { point: [side * (front - 0.05), y, -u], tone: roomTone(u, y) }
    },
  )
  const parts = [flat, ground, lit]
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('Garage light could not be assembled')
  return merged
}

export interface BuiltGarage {
  group: THREE.Group
  trunks: Trunk[]
  frame: GarageFrame
  rig: BayRig
}

export function buildGarage(world: World, garage: Garage, materials: GarageMaterials) {
  return finished(garageSteps(world, garage, materials))
}

export function* garageSteps(
  world: World,
  garage: Garage,
  materials: GarageMaterials,
): Steps<BuiltGarage> {
  const frame = garageFrame(world, garage)
  const side = garage.side
  const { front, back, half, door, bay } = garageLayout
  const depth = back - front
  const lining = depth - 0.1
  const middle = (front + back) / 2
  const wallHeight = garageLayout.wall
  const kit = new Kit(side)
  const shine = new Kit(side)
  const panes = new Kit(side)
  kit.box(garagePalette.plinth, 0, -3, middle, 2 * half + 0.4, 3.045, depth + 0.4)
  const slab = new Kit(side)
  slab.box(garagePalette.floor, 0, 0, middle, 2 * half, 0.06, depth)
  const trim = new Kit(side)
  kit.box(garagePalette.wall, 0, 0, back - 0.15, 2 * half, wallHeight, 0.3)
  for (const end of [-half, half])
    kit.box(garagePalette.wall, end, 0, middle, 0.3, wallHeight, depth)
  for (const sign of [-1, 1]) {
    yield
    const end = sign * (half - 0.16)
    kit.box(garagePalette.plinth, end, 0.06, middle, 0.04, 0.86, lining)
    kit.box(garagePalette.stripe, end, 0.96, middle, 0.045, 0.09, lining)
    kit.box(garagePalette.steel, end, 2.86, middle, 0.05, 0.038, lining)
    for (let v = front + 1; v < back; v += 2.35) {
      kit.box(garagePalette.frame, end, 0.06, v, 0.08, wallHeight - 0.1, 0.075)
      kit.box(garagePalette.steel, end - sign * 0.05, 1.1, v, 0.025, 1.8, 0.025)
      kit.box(garagePalette.rubber, end - sign * 0.05, 1.04, v, 0.08, 0.16, 0.12)
    }
  }
  yield
  for (const [from, to] of [
    [-half - 0.15 - lip, door.from - 0.24],
    [door.to + 0.24, half + 0.15 + lip],
  ] as const)
    kit.box(garagePalette.plinth, (from + to) / 2, 0, front - 0.05, to - from, 0.7, 0.32)
  for (const edge of [-3, 3])
    kit.box(garagePalette.line, bay.u + edge, 0.05, front - 1.6, 0.12, 0.012, 3)
  kit.box(
    garagePalette.wall,
    (door.from - lip - half) / 2,
    0.7,
    front,
    door.from - lip + half,
    wallHeight - 0.7,
    0.3,
  )
  kit.box(
    garagePalette.wall,
    0,
    door.height + lip,
    front,
    2 * half,
    wallHeight - door.height - lip,
    0.3,
  )
  kit.box(
    garagePalette.wall,
    (door.to + lip + 0.6) / 2,
    0.7,
    front,
    0.6 - door.to - lip,
    wallHeight - 0.7,
    0.3,
  )
  kit.box(garagePalette.wall, (8.2 + half) / 2, 0.7, front, half - 8.2, wallHeight - 0.7, 0.3)
  kit.box(garagePalette.wall, 4.4, 2.9 + lip, front, 7.6, wallHeight - 2.9 - lip, 0.3)
  kit.box(garagePalette.wall, 2.2, 0.7, front, 0.5, 2.2 + 2 * lip, 0.3)
  yield
  const { window } = garageGlow
  panes.box(garagePalette.glass, 1.15, 0.7 + lip, front, 1.6, 2.2, 0.08)
  panes.box(garagePalette.glass, window.u, window.y + lip, front, window.wide, window.high, 0.08)
  kit.box(garagePalette.frame, 5.3, 0.7 - lip, front - 0.06 + lip / 2, 6.0, 0.22 + lip, 0.2 + lip)
  kit.box(garagePalette.frame, 5.3, 2.9, front - 0.06 + lip / 2, 6.0, 0.08, 0.2 + lip)
  for (const post of [2.4, 4.3, 6.3, 8.2])
    kit.box(garagePalette.frame, post, 0.9, front - 0.04 + lip / 2, 0.08, 2, 0.16 + lip)
  kit.box(garagePalette.frame, 1.15, 0, front - 0.06, 1.75, 2.95, 0.12)
  for (const edge of [door.from - 0.12, door.to + 0.12])
    trim.box(garagePalette.frame, edge, 0, front - 0.05, 0.24, door.height + 0.1, 0.36)
  trim.box(
    garagePalette.frame,
    (door.from + door.to) / 2,
    door.height,
    front - 0.05 + lip / 2,
    door.to - door.from + 0.5,
    0.22,
    0.4 + lip,
  )
  kit.box(
    garagePalette.shutter,
    (door.from + door.to) / 2,
    door.height + 0.22,
    front + 0.42,
    door.to - door.from + 0.2,
    0.5,
    0.5,
  )
  kit.box(
    garagePalette.roof,
    0,
    wallHeight,
    middle - 0.6,
    2 * half + 0.8,
    garageLayout.roof,
    depth + 1.8,
  )
  kit.box(
    garagePalette.stripe,
    0,
    wallHeight - 0.45,
    front - 0.17,
    2 * half + 0.34,
    0.45 + lip,
    0.06,
  )
  kit.box(
    garagePalette.stripe,
    0,
    wallHeight - 0.45,
    back + 0.02,
    2 * half + 0.34,
    0.45 + lip,
    0.06,
  )
  yield
  const lift = bay.u
  for (const offset of [-bayRoom.post, bayRoom.post])
    kit.box(garagePalette.steel, lift + offset, 0.06, bay.v, 0.44, 0.08, 0.44)
  kit.box(garagePalette.steel, lift, 3.66, bay.v, 2 * bayRoom.post + 0.4, 0.2, 0.26)
  for (const [u, v, high] of [
    [-8.2, back - 0.75, 1.05],
    [-7.3, back - 0.75, 1.5],
    [-6.4, back - 0.75, 1.05],
  ] as const) {
    kit.box(garagePalette.cabinet, u, 0.06, v, 0.85, high, 0.75)
    for (let drawer = 0.25; drawer < high - 0.1; drawer += 0.2)
      kit.box(garagePalette.steel, u, 0.06 + drawer, v - 0.39, 0.6, 0.03, 0.03)
  }
  kit.box(garagePalette.bench, -1.2, 0.95, back - 0.6, 3.2, 0.08, 0.9)
  for (const leg of [-2.6, 0.2]) kit.box(garagePalette.frame, leg, 0.06, back - 0.6, 0.08, 0.9, 0.8)
  kit.box(garagePalette.frame, -1.2, 1.2, back - 0.33, 3.2, 1.3, 0.04)
  for (let tool = 0; tool < 14; tool++) {
    if (tool % 5 === 0) yield
    const u = -2.52 + tool * 0.19
    const high = 0.19 + (tool % 7) * 0.042
    kit.box(garagePalette.steel, u, 2.14 - high, back - 0.37, 0.027, high, 0.024)
    kit.box(garagePalette.steel, u, 2.12, back - 0.37, 0.086, 0.046, 0.029)
    kit.box(
      tool < 7 ? garagePalette.rubber : garagePalette.stripe,
      u,
      2.07 - high,
      back - 0.37,
      0.043,
      0.115,
      0.041,
    )
  }
  for (let bottle = 0; bottle < 6; bottle++) {
    yield
    const u = -2.4 + bottle * 0.15
    const high = 0.18 + (bottle % 3) * 0.04
    kit.drum(
      bottle % 2 ? garagePalette.drum : garagePalette.cabinet,
      u,
      1.03,
      back - 0.58,
      0.05,
      high,
    )
    kit.drum(garagePalette.line, u, 1.08, back - 0.58, 0.053, 0.085)
    kit.drum(garagePalette.frame, u, 1.03 + high, back - 0.58, 0.029, 0.038)
  }
  yield
  for (let layer = 0; layer < 5; layer++) {
    kit.tyre(1.4 + 0.02 * layer, 0.2 + layer * 0.27, back - 0.75, 0.34, 0.24)
    yield
  }
  for (let layer = 0; layer < 4; layer++) {
    kit.tyre(2.2, 0.2 + layer * 0.27, back - 0.75, 0.34, 0.24)
    yield
  }
  kit.drum(garagePalette.drum, 8.3, 0.06, front + 2.6, 0.3, 0.9)
  kit.drum(garagePalette.drum, 8.3, 0.06, front + 3.3, 0.3, 0.9)
  kit.drum('#c9a23a', 7.7, 0.06, front + 3.0, 0.3, 0.9)
  kit.box('#c33a2c', 8.3, 0.06, front + 4.4, 0.5, 0.95, 0.6)
  kit.drum(garagePalette.rubber, 8.3, 0.25, front + 4.4, 0.24, 0.1)
  yield
  for (let rack = 0; rack < 4; rack++) {
    kit.tyre(3.1 + rack * 1.2, 1.4, front - 1.0, 0.33, 0.22, false)
    yield
  }
  kit.box(garagePalette.frame, 4.9, 0.06, front - 1.0, 4.6, 0.08, 0.5)
  for (const post of [2.7, 7.1])
    kit.box(garagePalette.frame, post, 0.06, front - 1.0, 0.08, 1.8, 0.08)
  kit.box(garagePalette.frame, 4.9, 1.86, front - 1.0, 4.6, 0.06, 0.08)
  kit.box(
    garagePalette.plinth,
    garageLayout.apron.u - 2.2,
    0,
    garageLayout.apron.v + 0.6,
    0.18,
    4.36,
    0.18,
  )
  kit.box(
    garagePalette.frame,
    garageLayout.apron.u - 2.2,
    4.3,
    garageLayout.apron.v + 0.6,
    0.16,
    1.0,
    2.2,
  )
  for (const [u, v] of [
    [-6, bay.v - 1.8],
    [-3, bay.v - 1.8],
    [-6, bay.v + 1.8],
    [-3, bay.v + 1.8],
    [4, middle],
  ] as const)
    shine.box('#ffffff', u, wallHeight - 0.12, v, 1.6, 0.06, 0.14)
  const body = new THREE.Mesh(yield* kit.build(), materials.body)
  const floor = new THREE.Mesh(yield* slab.build(), materials.body)
  const guides = new THREE.Mesh(yield* trim.build(), materials.body)
  guides.castShadow = true
  const glow = new THREE.Mesh(yield* shine.build(), materials.glow)
  const glass = new THREE.Mesh(yield* panes.build(), materials.glass)
  const apron = new THREE.Mesh(yield* apronSteps(world, frame), materials.apron)
  yield
  const signGeometry = new THREE.PlaneGeometry(2 * half - 1, 1.1)
  if (side < 0) signGeometry.rotateY(Math.PI)
  const sign = new THREE.Mesh(signGeometry, materials.sign)
  sign.position.set(side * (front - 0.24), wallHeight - 0.62, 0)
  sign.rotation.y = -Math.PI / 2
  const pole = new THREE.PlaneGeometry(2.0, 0.82)
  const roadSign = new THREE.Group()
  for (const face of [1, -1]) {
    const panel = new THREE.Mesh(pole, materials.sign)
    panel.position.set(0, 0, face * 0.09)
    panel.rotation.y = face > 0 ? 0 : Math.PI
    roadSign.add(panel)
  }
  roadSign.position.set(side * (garageLayout.apron.v + 0.6), 4.8, -(garageLayout.apron.u - 2.2))
  yield
  const pool = new THREE.Mesh(garageGlowGeometry(world, frame), materials.pool)
  const group = new THREE.Group()
  yield
  const rig = yield* bayRigSteps(side, materials.body)
  group.add(body, floor, guides, glow, glass, apron, sign, roadSign, pool, rig.group)
  group.position.set(frame.x, frame.y, -frame.s)
  group.rotation.y = frame.yaw
  body.castShadow = true
  body.receiveShadow = true
  apron.receiveShadow = true
  floor.receiveShadow = true
  glass.receiveShadow = true
  const trunks = garageSolids(frame)
  return { group, trunks, frame, rig }
}
