import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Trunk } from './collision'
import { garageClearing } from './garages'
import { sharpness } from './graphics'
import { guardrailAt, roadPoint } from './road'
import { angleDifference, type World } from './world'

export const roadsideLayout = {
  postSpacing: 30,
  postOffset: 3.85,
  postHeight: 0.95,
  chevronSpacing: 20,
  chevronCurve: 1 / 240,
  chevronOffset: 4.7,
} as const

export const delineatorLook = {
  width: 0.12,
  depth: 0.04,
  band: { from: 0.66, to: 0.9, proud: 0.004 },
  reflector: { width: 0.045, height: 0.15, depth: 0.052 },
  body: [0.8, 0.8, 0.77],
  foot: [0.5, 0.47, 0.4],
  dark: [0.035, 0.035, 0.04],
  steel: [0.42, 0.44, 0.45],
} as const
export const delineatorVertices = { post: 48, reflector: 24 } as const
export const delineatorTwist = 0.16

function twist(seed: number, s: number, side: number) {
  let value = Math.imul(seed + 0x5bd1e995, 0x9e3779b1) ^ Math.imul(Math.round(s * 10), 0x85ebca77)
  value = Math.imul(value ^ Math.imul(side + 3, 0xc2b2ae35), 0x27d4eb2f)
  value ^= value >>> 15
  return ((Math.imul(value, 0x165667b1) ^ (value >>> 13)) >>> 0) / 4294967296 - 0.5
}

export function placed(
  geometry: THREE.BufferGeometry,
  yaw: number,
  x: number,
  y: number,
  s: number,
  anchor: number,
) {
  geometry.deleteAttribute('uv')
  geometry.rotateY(yaw)
  geometry.translate(x, y, anchor - s)
  return geometry
}

export function tinted(
  geometry: THREE.BufferGeometry,
  top: readonly number[],
  bottom: readonly number[] = top,
) {
  const position = geometry.getAttribute('position')
  geometry.computeBoundingBox()
  const low = geometry.boundingBox?.min.y ?? 0
  const high = geometry.boundingBox?.max.y ?? 1
  const colors = new Float32Array(position.count * 3)
  for (let index = 0; index < position.count; index++) {
    const rise = (position.getY(index) - low) / Math.max(high - low, 1e-6)
    for (let channel = 0; channel < 3; channel++)
      colors[index * 3 + channel] =
        (bottom[channel] ?? 0) +
        ((top[channel] ?? 0) - (bottom[channel] ?? 0)) * Math.min(1, rise * 3)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geometry
}

function delineatorPost(height: number) {
  const { width, depth, band, body, foot, dark } = delineatorLook
  const stake = tinted(new THREE.BoxGeometry(width, height, depth), body, foot)
  const sleeve = tinted(
    new THREE.BoxGeometry(
      width + band.proud * 2,
      height * (band.to - band.from),
      depth + band.proud * 2,
    ),
    dark,
  )
  sleeve.translate(0, height * ((band.from + band.to) / 2 - 0.5), 0)
  const post = mergeGeometries([stake, sleeve])
  stake.dispose()
  sleeve.dispose()
  if (!post) throw new Error('Delineator post could not be built')
  return post
}

export function roadCurvature(world: World, s: number) {
  return angleDifference(world.road(s + 6).yaw, world.road(s - 6).yaw) / 12
}

export function delineators(world: World, start: number, length: number) {
  const posts: THREE.BufferGeometry[] = []
  const reflectors: THREE.BufferGeometry[] = []
  const spots: { x: number; y: number; s: number }[] = []
  const { postSpacing, postHeight } = roadsideLayout
  const postOffset = roadsideLayout.postOffset + world.roadway.widening
  const first = Math.ceil(start / postSpacing) * postSpacing
  const seed = world.settings.seed
  for (let s = first; s < start + length; s += postSpacing) {
    const road = world.road(s)
    for (const side of [-1, 1]) {
      if (guardrailAt(world, s, side)) continue
      const point = roadPoint(road, s, side * postOffset)
      if (garageClearing(world, point.x, point.s)) continue
      const ground = world.height(point.x, point.s)
      if (ground < road.y - 1.2) continue
      const yaw = road.yaw + twist(seed, s, side) * 2 * delineatorTwist
      spots.push({ x: point.x, y: ground, s: point.s })
      posts.push(
        placed(delineatorPost(postHeight), yaw, point.x, ground + postHeight / 2, point.s, start),
      )
      const { reflector, band } = delineatorLook
      reflectors.push(
        placed(
          new THREE.BoxGeometry(reflector.width, reflector.height, reflector.depth),
          yaw,
          point.x,
          ground + (postHeight * (band.from + band.to)) / 2,
          point.s,
          start,
        ),
      )
    }
  }
  return { posts, reflectors, spots }
}

export function chevronSpots(world: World, start: number, length: number) {
  const spots: { x: number; s: number; yaw: number; side: number; ground: number }[] = []
  const { chevronSpacing, chevronCurve } = roadsideLayout
  const chevronOffset = roadsideLayout.chevronOffset + world.roadway.widening
  const first = Math.ceil(start / chevronSpacing) * chevronSpacing
  for (let s = first; s < start + length; s += chevronSpacing) {
    const curve = roadCurvature(world, s)
    if (Math.abs(curve) < chevronCurve) continue
    const side = Math.sign(curve)
    if (guardrailAt(world, s, side)) continue
    const road = world.road(s)
    const point = roadPoint(road, s, side * chevronOffset)
    if (garageClearing(world, point.x, point.s)) continue
    const ground = world.height(point.x, point.s)
    if (ground < road.y - 1.5) continue
    spots.push({ x: point.x, s: point.s, yaw: road.yaw, side, ground })
  }
  return spots
}

export const chevronPanel = { top: 1.65, height: 0.6, foot: 0.09 }

export function chevrons(world: World, start: number, length: number) {
  const posts: THREE.BufferGeometry[] = []
  const panels: THREE.BufferGeometry[] = []
  const feet: Trunk[] = []
  for (const spot of chevronSpots(world, start, length)) {
    feet.push({
      x: spot.x,
      s: spot.s,
      top: spot.ground + chevronPanel.top,
      radius: chevronPanel.foot,
      material: 'metal',
    })
    posts.push(
      placed(
        tinted(new THREE.BoxGeometry(0.06, 1.5, 0.06), delineatorLook.steel),
        spot.yaw,
        spot.x,
        spot.ground + 0.75,
        spot.s,
        start,
      ),
    )
    const panel = new THREE.PlaneGeometry(0.75, chevronPanel.height)
    if (spot.side < 0) panel.scale(-1, 1, 1)
    panel.rotateY(spot.yaw)
    panel.translate(
      spot.x,
      spot.ground + chevronPanel.top - chevronPanel.height / 2,
      start - spot.s,
    )
    panels.push(panel)
  }
  return { posts, panels, feet }
}

export function canvasTexture(
  width: number,
  height: number,
  paint: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Roadside texture canvas is unavailable')
  paint(context)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = sharpness(4)
  return texture
}

export function chevronTexture() {
  return canvasTexture(128, 96, (context) => {
    context.fillStyle = '#f2c230'
    context.fillRect(0, 0, 128, 96)
    context.fillStyle = '#16181a'
    for (const offset of [0, 44]) {
      context.beginPath()
      context.moveTo(62 + offset, 8)
      context.lineTo(36 + offset, 8)
      context.lineTo(8 + offset, 48)
      context.lineTo(36 + offset, 88)
      context.lineTo(62 + offset, 88)
      context.lineTo(34 + offset, 48)
      context.closePath()
      context.fill()
    }
    context.strokeStyle = '#16181a'
    context.lineWidth = 6
    context.strokeRect(3, 3, 122, 90)
  })
}
