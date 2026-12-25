import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Trunk } from './collision'
import { keptClear } from './garages'
import type { Landscape } from './landscapes'
import { roadPoint } from './road'
import { finished, type Steps } from './steps'
import type { World } from './world'

export const utilityLayout = {
  span: 42,
  offset: 7.5,
  stretch: 1260,
  height: 8.4,
  foot: 0.14,
  buried: 0.7,
  solid: 0.16,
  crown: 0.1,
  arm: { width: 1.7, height: 0.1, depth: 0.1, below: 0.35 },
  insulator: { radius: 0.035, height: 0.16 },
  wires: [-0.78, -0.3, 0.78],
  sag: 0.016,
  wireRadius: 0.011,
  wireSteps: 12,
  below: 2.5,
  above: 7,
  lean: 0.026,
  old: { share: 0.05, lean: 0.075 },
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
  lean: number
  tilt: number
  old: boolean
}

export function utilityPole(world: World, s: number): UtilityPole | null {
  const side = utilitySide(world, s)
  if (!side) return null
  const road = world.road(s)
  const point = roadPoint(road, s, side * (utilityLayout.offset + world.roadway.widening))
  if (keptClear(world, point.x, point.s)) return null
  const ground = world.height(point.x, point.s)
  if (ground < road.y - utilityLayout.below || ground > road.y + utilityLayout.above) return null
  const seed = world.settings.seed * 7919 + Math.round(s) * 3571
  const old = mix(seed + 101) < utilityLayout.old.share
  const reach = old ? utilityLayout.old.lean : utilityLayout.lean
  return {
    station: s,
    x: point.x,
    y: ground,
    s: point.s,
    yaw: road.yaw + (mix(seed + 103) - 0.5) * 0.16,
    side,
    lean: (mix(seed + 107) - 0.5) * 2 * reach,
    tilt: (mix(seed + 109) - 0.5) * 2 * reach * 0.6,
    old,
  }
}

const poseScratch = new THREE.Matrix4()

export function poleSolid(pole: UtilityPole): Trunk {
  return {
    x: pole.x,
    s: pole.s,
    top: pole.y + utilityLayout.height,
    radius: utilityLayout.solid,
    material: 'pole',
  }
}

export function polePose(pole: UtilityPole, anchor: number, target = new THREE.Matrix4()) {
  target.makeRotationY(pole.yaw)
  target.multiply(poseScratch.makeRotationZ(pole.lean))
  target.multiply(poseScratch.makeRotationX(pole.tilt))
  target.setPosition(pole.x, pole.y, anchor - pole.s)
  return target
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

export function poleRise(pole: UtilityPole, across: number, rise: number) {
  const point = new THREE.Vector3(across, rise, 0).applyMatrix4(polePose(pole, 0))
  return { x: point.x, y: point.y, s: -point.z, rise }
}

export function wireAnchor(pole: UtilityPole, wire: number) {
  return poleRise(
    pole,
    utilityLayout.wires[wire] ?? 0,
    utilityLayout.height -
      utilityLayout.arm.below +
      utilityLayout.arm.height / 2 +
      utilityLayout.insulator.height,
  )
}

function poleGeometry() {
  const { height, foot, buried, crown, arm, insulator, wires } = utilityLayout
  const shaft = weathered(new THREE.CylinderGeometry(crown, foot, height + buried, 7, 1))
  shaft.translate(0, (height - buried) / 2, 0)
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
  const pose = new THREE.Matrix4()
  return poles.map((pole) => {
    const geometry = poleShape?.clone() ?? poleGeometry()
    geometry.applyMatrix4(polePose(pole, anchor, pose))
    const color = geometry.getAttribute('color')
    const tone = 0.86 + mix(Math.round(pole.station) * 131 + 17) * 0.28
    for (let index = 0; index < color.count; index++)
      for (let channel = 0; channel < 3; channel++) {
        const value = color.getComponent(index, channel) * tone
        color.setComponent(index, channel, pole.old ? value * 0.7 + 0.06 : value)
      }
    return geometry
  })
}

export function catenary(span: number, sag: number, along: number) {
  if (sag <= 0 || span <= 0) return 0
  const shape = (span * span) / (8 * sag)
  const middle = span / 2
  return shape * (Math.cosh((along - middle) / shape) - Math.cosh(middle / shape))
}

const strandSides = 3
const strandCorners = Array.from({ length: strandSides }, (_, index) => {
  const angle = Math.PI / 2 + (index / strandSides) * Math.PI * 2
  return [Math.cos(angle), Math.sin(angle)] as const
})

export function wireStrands(runs: readonly (readonly THREE.Vector3[])[]) {
  let rings = 0
  let spans = 0
  for (const run of runs) {
    rings += run.length
    spans += run.length - 1
  }
  if (spans <= 0) return null
  const positions = new Float32Array(rings * strandSides * 3)
  const normals = new Float32Array(rings * strandSides * 3)
  const indices = new Uint32Array(spans * strandSides * 6)
  let at = 0
  let cursor = 0
  for (const run of runs)
    for (const [step, point] of run.entries()) {
      const before = run[Math.max(0, step - 1)] ?? point
      const after = run[Math.min(run.length - 1, step + 1)] ?? point
      const x = after.x - before.x
      const y = after.y - before.y
      const z = after.z - before.z
      const flat = Math.hypot(x, z) || 1
      const length = Math.hypot(flat, y)
      const sideX = -z / flat
      const sideZ = x / flat
      const upX = (-x * y) / (flat * length)
      const upY = flat / length
      const upZ = (-z * y) / (flat * length)
      const ring = at / 3
      for (const [across, rise] of strandCorners) {
        normals[at] = sideX * across + upX * rise
        normals[at + 1] = upY * rise
        normals[at + 2] = sideZ * across + upZ * rise
        positions[at] = point.x + (normals[at] ?? 0) * utilityLayout.wireRadius
        positions[at + 1] = point.y + (normals[at + 1] ?? 0) * utilityLayout.wireRadius
        positions[at + 2] = point.z + (normals[at + 2] ?? 0) * utilityLayout.wireRadius
        at += 3
      }
      if (step + 1 === run.length) continue
      for (let side = 0; side < strandSides; side++) {
        const a = ring + side
        const b = ring + ((side + 1) % strandSides)
        indices.set([a, a + strandSides, b, b, a + strandSides, b + strandSides], cursor)
        cursor += 6
      }
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  return geometry
}

export function* wireSteps(
  from: UtilityPole,
  to: UtilityPole,
  anchor: number,
): Steps<THREE.BufferGeometry | null> {
  const { wireSteps: pieces, sag } = utilityLayout
  const runs: THREE.Vector3[][] = []
  for (let wire = 0; wire < utilityLayout.wires.length; wire++) {
    if (wire) yield
    const a = wireAnchor(from, wire)
    const b = wireAnchor(to, wire)
    const span = Math.hypot(b.x - a.x, b.s - a.s)
    const points: THREE.Vector3[] = []
    for (let step = 0; step <= pieces; step++) {
      const t = step / pieces
      const along = t * span
      points.push(
        new THREE.Vector3(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t + catenary(span, span * sag, along),
          anchor - (a.s + (b.s - a.s) * t),
        ),
      )
    }
    runs.push(points)
  }
  yield
  return wireStrands(runs)
}

export function utilityLine(world: World, start: number, length: number) {
  return finished(utilitySteps(world, start, length))
}

export function* utilitySteps(
  world: World,
  start: number,
  length: number,
): Steps<{ poles: UtilityPole[]; frames: THREE.BufferGeometry[]; wires: THREE.BufferGeometry[] }> {
  const poles = utilityPoles(world, start, length)
  const wires: THREE.BufferGeometry[] = []
  for (const pole of poles) {
    yield
    const next = utilityPole(world, pole.station + utilityLayout.span)
    if (!next || next.side !== pole.side) continue
    const wire = yield* wireSteps(pole, next, start)
    if (wire) wires.push(wire)
  }
  const frames: THREE.BufferGeometry[] = []
  for (const pole of poles) {
    yield
    frames.push(...poleGeometries([pole], start))
  }
  return { poles, frames, wires }
}

export const wireReach = { width: 1.3, prism: 1.5, faint: 0.5, least: 0.22 } as const
export const wireVeil = { clear: 0.22, wet: 0.08, thin: 0.0012, thick: 0.0032 } as const

export function wireDrawn(distance: number, lines: number, focal: number) {
  const pixel = (2 * distance) / (focal * lines)
  const radius = Math.max(utilityLayout.wireRadius, (pixel * wireReach.width) / wireReach.prism)
  return {
    pixels: (radius * wireReach.prism) / pixel,
    opacity: Math.max(wireReach.least, (utilityLayout.wireRadius / radius) ** wireReach.faint),
  }
}

export function wireAir(density: number) {
  const { clear, wet, thin, thick } = wireVeil
  return clear + (wet - clear) * THREE.MathUtils.smoothstep(density, thin, thick)
}

export function wireMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: utilityLook.wire,
    roughness: 0.45,
    metalness: 0.6,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  })
  const lines = { value: 1080 }
  const veil = { value: 0 }
  const canvas = new THREE.Vector2()
  material.onBeforeRender = (renderer, scene) => {
    const target = renderer.getRenderTarget()
    lines.value = target?.height ?? renderer.getDrawingBufferSize(canvas).y
    const veiled = Boolean(target?.depthTexture)
    veil.value = veiled && scene.fog instanceof THREE.FogExp2 ? wireAir(scene.fog.density) : 0
    material.blendDstAlpha = veiled ? THREE.ZeroFactor : THREE.OneFactor
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wireLines = lines
    shader.uniforms.wireVeil = veil
    const radius = utilityLayout.wireRadius.toFixed(4)
    const share = ((2 * wireReach.width) / wireReach.prism).toFixed(4)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float wireLines;\nvarying float wireShown;',
      )
      .replace(
        '#include <project_vertex>',
        `vec4 wireView = modelViewMatrix * vec4(transformed, 1.0);
float wireWide = max(${radius}, -wireView.z * ${share} / (projectionMatrix[1][1] * wireLines));
wireShown = max(${wireReach.least.toFixed(2)}, pow(${radius} / wireWide, ${wireReach.faint.toFixed(2)}));
transformed += objectNormal * (wireWide - ${radius});
#include <project_vertex>`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float wireVeil;\nvarying float wireShown;',
      )
      .replace(
        '#include <opaque_fragment>',
        'diffuseColor.a *= wireShown;\n#include <opaque_fragment>',
      )
      .replace(
        '#include <dithering_fragment>',
        `gl_FragColor.rgb *= gl_FragColor.a;
#ifdef USE_FOG
gl_FragColor.rgb += fogColor * (wireVeil * (1.0 - gl_FragColor.a));
#endif
#include <dithering_fragment>`,
      )
  }
  material.customProgramCacheKey = () => 'utility-wire'
  return material
}
