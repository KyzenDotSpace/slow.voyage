import * as THREE from 'three'
import { random } from './world'

export const stemLook = {
  count: 6,
  foot: [0.012, 0.042],
  sunk: 0.02,
  head: [0.13, 0.25],
  rise: [0.36, 0.5],
  girth: [0.026, 0.044],
  grain: [3, 34],
  shade: [0.55, 1.25],
  tone: [0.058, 0.045, 0.034],
} as const

export const leafCut = 0.13

export const stemFlare = { rise: 0.3, swell: 0.022 } as const

export interface ShrubStem {
  foot: THREE.Vector3
  head: THREE.Vector3
  girth: number
}

const between = ([least, most]: readonly [number, number], share: number) =>
  least + (most - least) * share

export function shrubStems(seed: number) {
  const rng = random(7919 + seed * 431)
  const { count, foot, sunk, head, rise, girth } = stemLook
  const turn = rng() * Math.PI * 2
  return Array.from({ length: count }, (_, index): ShrubStem => {
    const angle = turn + ((index + (rng() - 0.5) * 0.5) / count) * Math.PI * 2
    const near = between(foot, rng())
    const far = between(head, rng())
    const swing = angle + (rng() - 0.5) * 0.7
    return {
      foot: new THREE.Vector3(Math.cos(angle) * near, -sunk, Math.sin(angle) * near),
      head: new THREE.Vector3(
        Math.cos(swing) * far,
        between(rise, 1 - ((far - head[0]) / (head[1] - head[0])) * 0.6 - rng() * 0.4),
        Math.sin(swing) * far,
      ),
      girth: between(girth, rng()),
    }
  })
}

export function stemGeometry(stems: readonly ShrubStem[], bark: readonly [u: number, v: number]) {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  for (const [index, { foot, head, girth }] of stems.entries())
    for (const across of [0, Math.PI / 2]) {
      const turn = index * 1.1 + across
      const x = (Math.cos(turn) * girth) / 2
      const z = (Math.sin(turn) * girth) / 2
      positions.push(foot.x - x, foot.y, foot.z - z, foot.x + x, foot.y, foot.z + z)
      positions.push(head.x, head.y, head.z)
      for (let corner = 0; corner < 3; corner++) {
        normals.push(-Math.sin(turn), 0, Math.cos(turn))
        uvs.push(...bark)
      }
    }
  const geometry = new THREE.BufferGeometry()
  const vertices = positions.length / 3
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute(
    'cluster',
    new THREE.Float32BufferAttribute(new Float32Array(vertices * 2), 2),
  )
  geometry.setAttribute(
    'standWood',
    new THREE.Float32BufferAttribute(new Float32Array(vertices).fill(1), 1),
  )
  geometry.setIndex(Array.from({ length: vertices }, (_, vertex) => vertex))
  return geometry
}

export function flareStems(wood: THREE.BufferGeometry, rise: number, span: number) {
  const position = wood.getAttribute('position')
  const normal = wood.getAttribute('normal')
  for (let vertex = 0; vertex < position.count; vertex++) {
    const height = Math.max(0, position.getY(vertex)) / (rise * stemFlare.rise)
    if (height >= 1) continue
    const swell = (1 - height) ** 2 * stemFlare.swell * span
    position.setX(vertex, position.getX(vertex) + normal.getX(vertex) * swell)
    position.setZ(vertex, position.getZ(vertex) + normal.getZ(vertex) * swell)
  }
  return wood
}

export function leavesOnly(geometry: THREE.BufferGeometry, source = geometry) {
  const { leaves } = source.userData
  if (typeof leaves === 'number') geometry.setDrawRange(0, leaves)
  return geometry
}

export const stemChunk = `if (foliageStand > 0.5 && foliageKind > 1.5 && foliageKind < 3.5) {
float stemRise = clamp(foliageUnit.y * 0.42 + 0.42, 0.0, 0.5) * 2.0;
float stemGrain = fract(sin(dot(floor(vec2(foliageUnit.x * ${stemLook.grain[0].toFixed(1)}, stemRise * ${stemLook.grain[1].toFixed(1)})) + foliagePhase * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
diffuseColor = vec4(stemTone * (0.8 + 0.4 * stemGrain) * mix(${stemLook.shade[1].toFixed(2)}, ${stemLook.shade[0].toFixed(2)}, stemRise), 1.0);
}`
