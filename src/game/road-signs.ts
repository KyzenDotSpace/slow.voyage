import * as THREE from 'three'
import type { Trunk } from './collision'
import { garageClearing } from './garages'
import { guardrailAt, roadPoint } from './road'
import { canvasTexture, delineatorLook, placed, roadCurvature, tinted } from './roadside'
import type { World } from './world'

export const signLayout = {
  scan: 6,
  bend: 1 / 230,
  calm: 1 / 330,
  settle: 54,
  chain: 110,
  lead: 75,
  offset: 5.1,
  railClear: 1.1,
  drop: 1.4,
  post: 0.065,
  face: 0.92,
  disc: 0.74,
  plate: [0.72, 0.26],
  top: 2.45,
  gap: 0.06,
  limits: [
    [150, 60],
    [185, 70],
  ],
} as const

export const signFaces = [
  'bendLeft',
  'bendRight',
  'windingLeft',
  'windingRight',
  'limit60',
  'limit70',
] as const
export type SignFace = (typeof signFaces)[number]
export const plateLengths = [300, 500, 800, 1000, 1500, 2000, 3000, 4000] as const

export interface RoadSign {
  x: number
  s: number
  ground: number
  yaw: number
  faces: SignFace[]
  plate: number | null
}

function bendStretch(world: World, from: number, step: number) {
  const { scan, bend, calm, chain } = signLayout
  const first = roadCurvature(world, from)
  let sharpest = Math.abs(first)
  let turns = 1
  let sign = Math.sign(first)
  let quiet = 0
  let end = from
  for (let s = from + step; Math.abs(s - from) < 4000; s += step) {
    const curve = roadCurvature(world, s)
    if (Math.abs(curve) > bend) {
      if (Math.sign(curve) !== sign) {
        turns++
        sign = Math.sign(curve)
      }
      sharpest = Math.max(sharpest, Math.abs(curve))
      quiet = 0
      end = s
    } else if (Math.abs(curve) < calm) {
      quiet += scan
      if (quiet > chain) break
    }
  }
  return { sharpest, turns, length: Math.abs(end - from), first }
}

function limitFor(sharpest: number): SignFace | null {
  const radius = 1 / sharpest
  for (const [under, limit] of signLayout.limits) if (radius < under) return `limit${limit}`
  return null
}

function plateFor(length: number) {
  return plateLengths.find((value) => value >= length) ?? 4000
}

export function roadSigns(world: World, start: number, length: number) {
  const signs: RoadSign[] = []
  const { scan, bend, calm, lead, offset, railClear, drop } = signLayout
  const keep = world.settings.rightHandDrive ? -1 : 1
  for (const direction of [1, -1] as const) {
    const near = start + direction * lead
    const first = Math.floor((near - scan) / scan) * scan
    for (let s = first; s < first + length + scan * 2; s += scan) {
      const curve = Math.abs(roadCurvature(world, s))
      const before = Math.abs(roadCurvature(world, s - direction * scan))
      if (curve <= bend || before > bend) continue
      let settled = true
      for (let back = scan * 2; back <= signLayout.settle; back += scan)
        if (Math.abs(roadCurvature(world, s - direction * back)) > calm) settled = false
      if (!settled) continue
      const at = s - direction * lead
      if (at < start || at >= start + length) continue
      const stretch = bendStretch(world, s, direction * scan)
      const left = stretch.first * direction > 0
      const winding = stretch.turns > 1
      const faces: SignFace[] = [
        winding ? (left ? 'windingLeft' : 'windingRight') : left ? 'bendLeft' : 'bendRight',
      ]
      const limit = limitFor(stretch.sharpest)
      if (limit) faces.push(limit)
      const side = keep * direction
      const road = world.road(at)
      const railed = guardrailAt(world, at, side)
      const reach = railed ? world.roadway.railOffset + railClear : offset + world.roadway.widening
      const point = roadPoint(road, at, side * reach)
      if (garageClearing(world, point.x, point.s)) continue
      const ground = world.height(point.x, point.s)
      if (ground < road.y - drop) continue
      signs.push({
        x: point.x,
        s: point.s,
        ground,
        yaw: road.yaw + (direction > 0 ? 0 : Math.PI),
        faces,
        plate: winding ? plateFor(stretch.length) : null,
      })
    }
  }
  return signs
}

const atlas = { cells: 4, size: 512 } as const

function faceCell(face: SignFace) {
  const index = signFaces.indexOf(face)
  return { column: index % atlas.cells, row: Math.floor(index / atlas.cells), rows: 1 }
}

function plateCell(length: number) {
  const index = plateLengths.indexOf(length as (typeof plateLengths)[number])
  return {
    column: Math.floor(index / 2),
    row: 2 + (index % 2) * 0.5,
    rows: 0.5,
  }
}

function panel(
  width: number,
  height: number,
  cell: { column: number; row: number; rows: number },
  facing: number,
) {
  const geometry = new THREE.PlaneGeometry(width, height)
  const uv = geometry.getAttribute('uv')
  const step = 1 / atlas.cells
  for (let index = 0; index < uv.count; index++) {
    const u = (cell.column + uv.getX(index)) * step
    const v = 1 - (cell.row + (1 - uv.getY(index)) * cell.rows) * step
    uv.setXY(index, u, v)
  }
  if (facing < 0) geometry.rotateY(Math.PI)
  return geometry
}

function mount(
  geometry: THREE.BufferGeometry,
  sign: RoadSign,
  height: number,
  start: number,
  proud: number,
) {
  geometry.rotateY(sign.yaw)
  geometry.translate(
    sign.x + Math.sin(sign.yaw) * proud,
    sign.ground + height,
    start - sign.s + Math.cos(sign.yaw) * proud,
  )
  return geometry
}

export function signBoards(world: World, start: number, length: number) {
  const faces: THREE.BufferGeometry[] = []
  const backs: THREE.BufferGeometry[] = []
  const posts: THREE.BufferGeometry[] = []
  const feet: Trunk[] = []
  const { post, face, disc, plate, top, gap } = signLayout
  const proud = post / 2 + 0.012
  for (const sign of roadSigns(world, start, length)) {
    let height: number = top
    const boards: { width: number; height: number; cell: ReturnType<typeof faceCell> }[] = []
    for (const kind of sign.faces) {
      const size = kind.startsWith('limit') ? disc : face
      boards.push({ width: size, height: size, cell: faceCell(kind) })
      if (sign.plate !== null && boards.length === 1)
        boards.push({ width: plate[0], height: plate[1], cell: plateCell(sign.plate) })
    }
    let lowest: number = top
    for (const board of boards) {
      const middle = height - board.height / 2
      faces.push(mount(panel(board.width, board.height, board.cell, 1), sign, middle, start, proud))
      backs.push(
        mount(panel(board.width, board.height, board.cell, -1), sign, middle, start, -proud),
      )
      height -= board.height + gap
      lowest = middle
    }
    const tall = Math.max(lowest, top - 0.4)
    posts.push(
      placed(
        tinted(new THREE.CylinderGeometry(post / 2, post / 2, tall, 8), delineatorLook.steel),
        sign.yaw,
        sign.x,
        sign.ground + tall / 2,
        sign.s,
        start,
      ),
    )
    feet.push({ x: sign.x, s: sign.s, top: sign.ground + top, radius: 0.09, material: 'metal' })
  }
  return { faces, backs, posts, feet }
}

function triangle(context: CanvasRenderingContext2D, x: number, y: number, cell: number) {
  context.beginPath()
  context.moveTo(x + cell / 2, y + cell * 0.07)
  context.lineTo(x + cell * 0.95, y + cell * 0.88)
  context.lineTo(x + cell * 0.05, y + cell * 0.88)
  context.closePath()
}

function bendSymbol(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
  left: boolean,
  winding: boolean,
) {
  context.save()
  context.translate(x + cell / 2, y + cell * 0.6)
  if (!left) context.scale(-1, 1)
  context.strokeStyle = '#141414'
  context.fillStyle = '#141414'
  context.lineWidth = cell * 0.085
  context.lineCap = 'butt'
  context.beginPath()
  const low = cell * 0.2
  if (winding) {
    context.moveTo(cell * 0.06, low)
    context.bezierCurveTo(
      cell * 0.06,
      cell * 0.06,
      -cell * 0.12,
      cell * 0.06,
      -cell * 0.1,
      -cell * 0.04,
    )
    context.bezierCurveTo(
      -cell * 0.08,
      -cell * 0.12,
      cell * 0.08,
      -cell * 0.1,
      cell * 0.06,
      -cell * 0.2,
    )
  } else {
    context.moveTo(cell * 0.06, low)
    context.lineTo(cell * 0.06, -cell * 0.02)
    context.quadraticCurveTo(cell * 0.06, -cell * 0.16, -cell * 0.06, -cell * 0.2)
  }
  context.stroke()
  const tip = winding ? { x: cell * 0.05, y: -cell * 0.27 } : { x: -cell * 0.13, y: -cell * 0.22 }
  const turn = winding ? -Math.PI / 2 : Math.PI + 0.3
  context.translate(tip.x, tip.y)
  context.rotate(turn)
  context.beginPath()
  context.moveTo(cell * 0.07, 0)
  context.lineTo(-cell * 0.04, cell * 0.06)
  context.lineTo(-cell * 0.04, -cell * 0.06)
  context.closePath()
  context.fill()
  context.restore()
}

function paintAtlas(context: CanvasRenderingContext2D, silhouette: boolean) {
  const cell = atlas.size / atlas.cells
  context.clearRect(0, 0, atlas.size, atlas.size)
  const ink = (color: string) => (silhouette ? '#ffffff' : color)
  for (const kind of signFaces) {
    const { column, row } = faceCell(kind)
    const x = column * cell
    const y = row * cell
    if (kind.startsWith('limit')) {
      context.fillStyle = ink('#d8231f')
      context.beginPath()
      context.arc(x + cell / 2, y + cell / 2, cell * 0.47, 0, Math.PI * 2)
      context.fill()
      if (silhouette) continue
      context.fillStyle = '#f4f2ec'
      context.beginPath()
      context.arc(x + cell / 2, y + cell / 2, cell * 0.35, 0, Math.PI * 2)
      context.fill()
      context.fillStyle = '#141414'
      context.font = `600 ${cell * 0.34}px Arial, Helvetica, sans-serif`
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(kind.slice(5), x + cell / 2, y + cell * 0.52)
      continue
    }
    context.lineJoin = 'round'
    context.lineWidth = cell * 0.06
    context.fillStyle = ink('#d8231f')
    context.strokeStyle = ink('#d8231f')
    triangle(context, x, y, cell)
    context.fill()
    context.stroke()
    if (silhouette) continue
    context.save()
    context.translate(x + cell / 2, y + cell * 0.62)
    context.scale(0.68, 0.68)
    context.translate(-(x + cell / 2), -(y + cell * 0.62))
    context.fillStyle = '#f4f2ec'
    triangle(context, x, y, cell)
    context.fill()
    context.restore()
    bendSymbol(context, x, y, cell, kind.endsWith('Left'), kind.startsWith('winding'))
  }
  for (const length of plateLengths) {
    const { column, row } = plateCell(length)
    const x = column * cell
    const y = row * cell
    const tall = cell / 2
    context.fillStyle = ink('#141414')
    context.fillRect(x + 2, y + 4, cell - 4, tall - 8)
    if (silhouette) continue
    context.fillStyle = '#f4f2ec'
    context.fillRect(x + 6, y + 8, cell - 12, tall - 16)
    context.fillStyle = '#141414'
    context.font = `600 ${tall * 0.42}px Arial, Helvetica, sans-serif`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    const label = length >= 1000 ? `${length / 1000} km` : `${length} m`
    context.fillText(`↕ ${label}`, x + cell / 2, y + tall / 2 + 1)
  }
}

export function signAtlas() {
  return canvasTexture(atlas.size, atlas.size, (context) => paintAtlas(context, false))
}

export function signSilhouette() {
  return canvasTexture(atlas.size, atlas.size, (context) => paintAtlas(context, true))
}
