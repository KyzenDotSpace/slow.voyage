import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { garageClearing } from './garages'
import type { Landscape } from './landscapes'
import { roadPoint } from './road'
import type { World } from './world'

export const utilityLayout = {
  span: 42,
  offset: 7.5,
  stretch: 1260,
  height: 8.4,
  foot: 0.14,
  crown: 0.1,
  arm: { width: 1.7, height: 0.1, depth: 0.1, below: 0.35 },
  insulator: { radius: 0.035, height: 0.16 },
  wires: [-0.78, -0.3, 0.78],
  sag: 0.016,
  wireRadius: 0.011,
  wireSteps: 12,
  below: 2.5,
  above: 7,
}

export const utilityShare: Record<Landscape, number> = {
  highlands: 0.8,
  alpine: 0.65,
  desert: 0.9,
  forest: 0.5,
  canyon: 0.45,
  fjord: 0.8,
  jungle: 0.5,
}

export const utilityLook = {
  wood: [0.1, 0.072, 0.05],
  weathered: [0.19, 0.165, 0.13],
  steel: [0.18, 0.19, 0.2],
  glass: [0.26, 0.36, 0.33],
  wire: '#1d1f20',
}

function mix(seed: number) {
  let value = seed | 0
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

export function utilitySide(world: World, s: number) {
  const stretch = Math.floor(s / utilityLayout.stretch)
  const seed = world.settings.seed * 7919 + stretch * 104729
  if (mix(seed) >= utilityShare[world.settings.landscape]) return 0
  return mix(seed + 13) < 0.5 ? -1 : 1
}

export interface UtilityPole {
  station: number
  x: number
  y: number
  s: number
  yaw: number
  side: number
}

export function utilityPole(world: World, s: number): UtilityPole | null {
  const side = utilitySide(world, s)
  if (!side) return null
  const road = world.road(s)
  const point = roadPoint(road, s, side * (utilityLayout.offset + world.roadway.widening))
  if (garageClearing(world, point.x, point.s)) return null
  const ground = world.height(point.x, point.s)
  if (ground < road.y - utilityLayout.below || ground > road.y + utilityLayout.above) return null
  return { station: s, x: point.x, y: ground, s: point.s, yaw: road.yaw, side }
}

export function utilityPoles(world: World, start: number, length: number) {
  const poles: UtilityPole[] = []
  const first = Math.ceil(start / utilityLayout.span) * utilityLayout.span
  for (let s = first; s < start + length; s += utilityLayout.span) {
    const pole = utilityPole(world, s)
    if (pole) poles.push(pole)
  }
  return poles
}

function painted(geometry: THREE.BufferGeometry, tone: readonly number[]) {
  const count = geometry.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let index = 0; index < count; index++) colors.set(tone, index * 3)
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.deleteAttribute('uv')
  return geometry
}

function weathered(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  const { wood, weathered: grey } = utilityLook
  for (let index = 0; index < position.count; index++) {
    const rise = Math.min(1, Math.max(0, position.getY(index) / utilityLayout.height))
    const fade = 0.35 + rise * 0.65
    for (let channel = 0; channel < 3; channel++)
      colors[index * 3 + channel] =
        (wood[channel] ?? 0) + ((grey[channel] ?? 0) - (wood[channel] ?? 0)) * fade
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.deleteAttribute('uv')
  return geometry
}

export function wireAnchor(pole: UtilityPole, wire: number) {
  const across = utilityLayout.wires[wire] ?? 0
  const top =
    pole.y +
    utilityLayout.height -
    utilityLayout.arm.below +
    utilityLayout.arm.height / 2 +
    utilityLayout.insulator.height
  return {
    x: pole.x + Math.cos(pole.yaw) * across,
    y: top,
    s: pole.s + Math.sin(pole.yaw) * across,
  }
}

function poleGeometry() {
  const { height, foot, crown, arm, insulator, wires } = utilityLayout
  const shaft = weathered(new THREE.CylinderGeometry(crown, foot, height, 7, 1))
  shaft.translate(0, height / 2, 0)
  const parts = [shaft]
  const armY = height - arm.below
  const beam = painted(new THREE.BoxGeometry(arm.width, arm.height, arm.depth), utilityLook.wood)
  beam.translate(0, armY, 0)
  parts.push(beam)
  for (const side of [-1, 1]) {
    const brace = painted(new THREE.BoxGeometry(0.04, 0.62, 0.03), utilityLook.steel)
    brace.rotateZ(side * 0.78)
    brace.translate(side * 0.22, armY - 0.25, 0)
    parts.push(brace)
  }
  for (const across of wires) {
    const cap = painted(
      new THREE.CylinderGeometry(insulator.radius * 0.7, insulator.radius, insulator.height, 6, 1),
      utilityLook.glass,
    )
    cap.translate(across, armY + arm.height / 2 + insulator.height / 2, 0)
    parts.push(cap)
  }
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('Utility pole could not be built')
  return merged
}

let poleShape: THREE.BufferGeometry | null = null

export function poleGeometries(poles: UtilityPole[], anchor: number) {
  poleShape ??= poleGeometry()
  return poles.map((pole) => {
    const geometry = poleShape?.clone() ?? poleGeometry()
    geometry.rotateY(pole.yaw)
    geometry.translate(pole.x, pole.y, anchor - pole.s)
    return geometry
  })
}

export function catenary(span: number, sag: number, along: number) {
  if (sag <= 0 || span <= 0) return 0
  const shape = (span * span) / (8 * sag)
  const middle = span / 2
  return shape * (Math.cosh((along - middle) / shape) - Math.cosh(middle / shape))
}

export function wireGeometry(from: UtilityPole, to: UtilityPole, anchor: number) {
  const { wireSteps, wireRadius, sag } = utilityLayout
  const parts: THREE.BufferGeometry[] = []
  for (let wire = 0; wire < utilityLayout.wires.length; wire++) {
    const a = wireAnchor(from, wire)
    const b = wireAnchor(to, wire)
    const span = Math.hypot(b.x - a.x, b.s - a.s)
    const points: THREE.Vector3[] = []
    for (let step = 0; step <= wireSteps; step++) {
      const t = step / wireSteps
      const along = t * span
      points.push(
        new THREE.Vector3(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t + catenary(span, span * sag, along),
          anchor - (a.s + (b.s - a.s) * t),
        ),
      )
    }
    const tube = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(points),
      wireSteps,
      wireRadius,
      3,
      false,
    )
    tube.deleteAttribute('uv')
    parts.push(tube)
  }
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

export function utilityLine(world: World, start: number, length: number) {
  const poles = utilityPoles(world, start, length)
  const wires: THREE.BufferGeometry[] = []
  for (const pole of poles) {
    const next = utilityPole(world, pole.station + utilityLayout.span)
    if (!next || next.side !== pole.side) continue
    const wire = wireGeometry(pole, next, start)
    if (wire) wires.push(wire)
  }
  return { poles, frames: poleGeometries(poles, start), wires }
}

export const wireReach = { pixel: 0.0006 }

export function wireMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: utilityLook.wire,
    roughness: 0.45,
    metalness: 0.6,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 wireView = modelViewMatrix * vec4(transformed, 1.0);
transformed += objectNormal * max(0.0, -wireView.z * ${wireReach.pixel.toFixed(5)} - ${utilityLayout.wireRadius.toFixed(4)});
#include <project_vertex>`,
    )
  }
  material.customProgramCacheKey = () => 'utility-wire'
  return material
}
