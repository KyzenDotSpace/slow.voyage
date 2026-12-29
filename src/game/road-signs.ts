import * as THREE from 'three'
import { plateOf, type Trunk } from './collision'
import { keptClear } from './garages'
import { guardrailAt, roadPoint } from './road'
import { canvasTexture, delineatorLook, roadCurvature, tinted } from './roadside'
import type { World } from './world'

export const signLayout = {
  scan: 6,
  bend: 1 / 230,
  calm: 1 / 330,
  settle: 54,
  sharper: 0.55,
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
  limits: { under: [150, 185], km: [60, 70], mi: [35, 45] },
  open: { km: 80, mi: 50 },
} as const

export const signWear = { lean: 0.022, pivot: 1.6, sunk: 0.4, tone: [0.86, 1], foot: 0.8 } as const

function wear(sign: { s: number }, salt: number) {
  let value =
    Math.imul(Math.round(sign.s * 4) ^ 0x2c1b3c6d, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca77)
  value = Math.imul(value ^ (value >>> 15), 0x27d4eb2f)
  value = Math.imul(value ^ (value >>> 13), 0x165667b1)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

export function signLean(sign: { s: number }) {
  return (wear(sign, 1) - 0.5) * 2 * signWear.lean
}

function weathered(geometry: THREE.BufferGeometry, sign: { s: number }, salt: number) {
  const { tone, foot } = signWear
  const position = geometry.getAttribute('position')
  const color = geometry.getAttribute('color')
  geometry.computeBoundingBox()
  const low = geometry.boundingBox?.min.y ?? 0
  const high = geometry.boundingBox?.max.y ?? 1
  const age = tone[0] + (tone[1] - tone[0]) * wear(sign, 2)
  const soiled = foot + (1 - foot) * wear(sign, salt + 3)
  for (let index = 0; index < color.count; index++) {
    const rise = (position.getY(index) - low) / Math.max(high - low, 1e-6)
    const level = color.getX(index) * age * (soiled + (1 - soiled) * rise)
    color.setXYZ(index, level, level * 0.995, level * (0.95 + 0.04 * rise))
  }
  return geometry
}

export const signBack = {
  color: '#bfbeb9',
  roughness: 0.6,
  behind: 0.004,
  rail: { height: 0.045, depth: 0.028 },
  clamp: { wider: 0.036, height: 0.062, past: 0.012 },
  tone: [0.3, 0.31, 0.31],
  braces: {
    triangle: [
      { down: 0.42, share: 0.3 },
      { down: 0.76, share: 0.66 },
    ],
    disc: [
      { down: 0.28, share: 0.66 },
      { down: 0.72, share: 0.66 },
    ],
    plate: [{ down: 0.5, share: 0.84 }],
  },
} as const
export type SignShape = keyof typeof signBack.braces

export const signFaces = [
  'bendLeft',
  'bendRight',
  'windingLeft',
  'windingRight',
  'limit60',
  'limit70',
  'limit80',
  'limit35',
  'limit45',
  'limit50',
] as const
export type SignFace = (typeof signFaces)[number]
export type SignUnits = World['settings']['units']
export const signPlates = {
  km: [
    [300, '300 m'],
    [500, '500 m'],
    [800, '800 m'],
    [1000, '1 km'],
    [1500, '1.5 km'],
    [2000, '2 km'],
    [3000, '3 km'],
    [4000, '4 km'],
  ],
  mi: [
    [274, '300 yds'],
    [457, '500 yds'],
    [805, '½ mile'],
    [1207, '¾ mile'],
    [1609, '1 mile'],
    [2414, '1½ miles'],
    [3219, '2 miles'],
    [4828, '3 miles'],
  ],
} as const satisfies Record<SignUnits, readonly (readonly [number, string])[]>
const plateLabels: string[] = [...signPlates.km, ...signPlates.mi].map(([, label]) => label)

export interface FieldSign {
  x: number
  s: number
  y: number
  yaw: number
  lean: number
  old: boolean
}

export const fieldDisc = { size: 0.68, middle: 1.725, proud: 0.012, faded: 0.72 } as const

export const fieldPost = { middle: -0.04, size: 0.07 } as const

export interface RoadSign {
  x: number
  s: number
  ground: number
  yaw: number
  faces: SignFace[]
  plate: string | null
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

function limitFor(sharpest: number, units: SignUnits): SignFace | null {
  const radius = 1 / sharpest
  const { under } = signLayout.limits
  for (const [index, bound] of under.entries())
    if (radius < bound) return `limit${signLayout.limits[units][index]}` as SignFace
  return null
}

export function openLimit(units: SignUnits): SignFace {
  return `limit${signLayout.open[units]}` as SignFace
}

function plateFor(length: number, units: SignUnits) {
  const plates = signPlates[units]
  return (plates.find(([value]) => value >= length) ?? plates[7])[1]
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
      const at = s - direction * lead
      if (at < start || at >= start + length) continue
      let approach = 0
      for (let back = scan * 2; back <= signLayout.settle; back += scan)
        approach = Math.max(approach, Math.abs(roadCurvature(world, s - direction * back)))
      const stretch = bendStretch(world, s, direction * scan)
      if (approach > calm && approach > stretch.sharpest * signLayout.sharper) continue
      const left = stretch.first * direction > 0
      const winding = stretch.turns > 1
      const faces: SignFace[] = [
        winding ? (left ? 'windingLeft' : 'windingRight') : left ? 'bendLeft' : 'bendRight',
      ]
      const limit = limitFor(stretch.sharpest, world.settings.units)
      if (limit) faces.push(limit)
      const side = keep * direction
      const road = world.road(at)
      const railed = guardrailAt(world, at, side)
      const reach = railed ? world.roadway.railOffset + railClear : offset + world.roadway.widening
      const point = roadPoint(road, at, side * reach)
      if (keptClear(world, point.x, point.s)) continue
      const ground = world.height(point.x, point.s)
      if (ground < road.y - drop) continue
      signs.push({
        x: point.x,
        s: point.s,
        ground,
        yaw: road.yaw + (direction > 0 ? 0 : Math.PI),
        faces,
        plate: winding ? plateFor(stretch.length, world.settings.units) : null,
      })
    }
  }
  return signs
}

const atlas = { cells: 5, size: 640 } as const

function faceCell(face: SignFace) {
  const index = signFaces.indexOf(face)
  return { column: index % atlas.cells, row: Math.floor(index / atlas.cells), rows: 1 }
}

function plateCell(label: string) {
  const index = plateLabels.indexOf(label)
  const pair = Math.floor(index / 2)
  return {
    column: pair % atlas.cells,
    row: 2 + Math.floor(pair / atlas.cells) + (index % 2) * 0.5,
    rows: 0.5,
  }
}

function panel(
  width: number,
  height: number,
  cell: { column: number; row: number; rows: number },
  facing: number,
  shade = 1,
) {
  const geometry = new THREE.PlaneGeometry(width, height)
  const uv = geometry.getAttribute('uv')
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(new Array(uv.count * 3).fill(shade), 3),
  )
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
  geometry.translate(0, height - signWear.pivot, proud)
  geometry.rotateZ(signLean(sign))
  geometry.translate(0, signWear.pivot, 0)
  geometry.rotateY(sign.yaw)
  geometry.translate(sign.x, sign.ground, start - sign.s)
  return geometry
}

function fittings(
  shape: SignShape,
  width: number,
  height: number,
  back: number,
  post: { middle: number; size: number },
) {
  const { braces, rail, clamp, tone } = signBack
  const rear = post.middle - post.size / 2 - clamp.past
  return braces[shape].flatMap(({ down, share }) => {
    const y = height * (0.5 - down)
    return [
      tinted(new THREE.BoxGeometry(width * share, rail.height, rail.depth), tone).translate(
        0,
        y,
        back - rail.depth / 2,
      ),
      tinted(
        new THREE.BoxGeometry(post.size + clamp.wider, clamp.height, back - rear),
        tone,
      ).translate(0, y, (back + rear) / 2),
    ]
  })
}

export function signBoards(world: World, start: number, length: number) {
  const faces: THREE.BufferGeometry[] = []
  const backs: THREE.BufferGeometry[] = []
  const braces: THREE.BufferGeometry[] = []
  const posts: THREE.BufferGeometry[] = []
  const feet: Trunk[] = []
  const { post, face, disc, plate, top, gap } = signLayout
  const proud = post / 2 + 0.012
  const back = proud - signBack.behind
  for (const sign of roadSigns(world, start, length)) {
    let height: number = top
    const boards: {
      shape: SignShape
      width: number
      height: number
      cell: ReturnType<typeof faceCell>
    }[] = []
    for (const kind of sign.faces) {
      const shape = kind.startsWith('limit') ? 'disc' : 'triangle'
      const size = shape === 'disc' ? disc : face
      boards.push({ shape, width: size, height: size, cell: faceCell(kind) })
      if (sign.plate !== null && boards.length === 1)
        boards.push({
          shape: 'plate',
          width: plate[0],
          height: plate[1],
          cell: plateCell(sign.plate),
        })
    }
    let lowest: number = top
    for (const board of boards) {
      const middle = height - board.height / 2
      faces.push(
        mount(
          weathered(panel(board.width, board.height, board.cell, 1), sign, faces.length % 3),
          sign,
          middle,
          start,
          proud,
        ),
      )
      backs.push(
        mount(
          weathered(panel(board.width, board.height, board.cell, -1), sign, 4),
          sign,
          middle,
          start,
          back,
        ),
      )
      for (const part of fittings(board.shape, board.width, board.height, back, {
        middle: 0,
        size: post,
      })) {
        part.deleteAttribute('uv')
        braces.push(mount(part, sign, middle, start, 0))
      }
      height -= board.height + gap
      lowest = middle
    }
    const tall = Math.max(lowest, top - 0.4)
    const pole = tinted(
      new THREE.CylinderGeometry(post / 2, post / 2, tall + signWear.sunk, 8),
      delineatorLook.steel,
      delineatorLook.steel.map((value) => value * 0.55),
    )
    pole.deleteAttribute('uv')
    posts.push(mount(pole, sign, (tall - signWear.sunk) / 2, start, 0))
    const widest = Math.max(...boards.map((board) => board.width))
    feet.push({
      x: sign.x,
      s: sign.s,
      top: sign.ground + top,
      radius: 0.09,
      material: 'metal',
      sign: plateOf(sign.yaw, widest, sign.ground, height + gap),
    })
  }
  return { faces, backs, braces, posts, feet }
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
  for (const label of plateLabels) {
    const { column, row } = plateCell(label)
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
    context.fillText(`↕ ${label}`, x + cell / 2, y + tall / 2 + 1, cell - 20)
  }
}

function grime(context: CanvasRenderingContext2D) {
  const cell = atlas.size / atlas.cells
  const roll = (index: number, salt: number) => wear({ s: index }, salt + 20)
  context.save()
  context.globalCompositeOperation = 'source-atop'
  for (let index = 0; index < atlas.cells * atlas.cells; index++) {
    const x = (index % atlas.cells) * cell
    const y = Math.floor(index / atlas.cells) * cell
    context.beginPath()
    context.save()
    context.rect(x, y, cell, cell)
    context.clip()
    for (let streak = 0; streak < 9; streak++) {
      const at = index * 16 + streak
      const left = x + roll(at, 1) * cell
      const top = y + roll(at, 2) * cell * 0.6
      const long = cell * (0.2 + roll(at, 3) * 0.6)
      const fade = context.createLinearGradient(0, top, 0, top + long)
      fade.addColorStop(0, `rgba(70, 60, 44, ${0.1 + roll(at, 4) * 0.16})`)
      fade.addColorStop(1, 'rgba(70, 60, 44, 0)')
      context.fillStyle = fade
      context.fillRect(left, top, 1.5 + roll(at, 5) * 6, long)
    }
    for (let speck = 0; speck < 26; speck++) {
      const at = index * 64 + speck
      context.fillStyle = `rgba(66, 54, 38, ${0.12 + roll(at, 6) * 0.24})`
      context.beginPath()
      context.arc(
        x + roll(at, 7) * cell,
        y + cell * (1 - roll(at, 8) ** 1.8),
        0.5 + roll(at, 9) * 1.4,
        0,
        Math.PI * 2,
      )
      context.fill()
    }
    context.restore()
  }
  context.restore()
}

export function fieldDiscs(spots: readonly FieldSign[], start: number, units: SignUnits) {
  const faces: THREE.BufferGeometry[] = []
  const backs: THREE.BufferGeometry[] = []
  const braces: THREE.BufferGeometry[] = []
  const cell = faceCell(openLimit(units))
  const { size, middle, proud, faded } = fieldDisc
  for (const spot of spots) {
    const matrix = new THREE.Matrix4()
      .makeRotationY(spot.yaw)
      .multiply(new THREE.Matrix4().makeRotationZ(spot.lean))
      .setPosition(spot.x, spot.y, start - spot.s)
    const shade = spot.old ? faded : 1
    faces.push(panel(size, size, cell, 1, shade).translate(0, middle, proud).applyMatrix4(matrix))
    backs.push(panel(size, size, cell, -1).translate(0, middle, 0).applyMatrix4(matrix))
    for (const part of fittings('disc', size, size, 0, fieldPost)) {
      part.deleteAttribute('uv')
      braces.push(part.translate(0, middle, 0).applyMatrix4(matrix))
    }
  }
  return { faces, backs, braces }
}

export function signAtlas() {
  return canvasTexture(atlas.size, atlas.size, (context) => {
    paintAtlas(context, false)
    grime(context)
  })
}

export function signSilhouette() {
  return canvasTexture(atlas.size, atlas.size, (context) => paintAtlas(context, true))
}
