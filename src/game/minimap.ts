import { landmarksBetween } from './landmarks'
import { landscapeProfiles } from './landscapes'
import {
  blankSurvey,
  type MapCorner,
  type MapSurvey,
  mapCorner,
  mapGrid,
  surveyRow,
} from './minimap-survey'
import { roadCoordinates } from './road'
import type { Scene } from './scenes/scene'
import { angleDifference, clamp, type Settings, shoreHeight, type World } from './world'

export const minimapLayout = {
  size: 188,
  still: { pixels: 0.5, dim: 0.004 },
  radius: 82,
  range: 320,
  carDrop: 0.42,
  ...mapGrid,
  refresh: 150,
  rowsPerStep: 3,
  paintCost: 0.12,
  roadSpan: 700,
  roadStep: 6,
  guideDistance: 12,
  wallDash: 5,
  roadLine: 0.66,
} as const

export interface MapPose {
  x: number
  s: number
  yaw: number
}

type Tone = readonly [number, number, number]

export const mapInk = {
  ground: [46, 52, 49] as Tone,
  groundShare: 0.22,
  water: [44, 108, 116] as Tone,
  shore: [104, 160, 164] as Tone,
  contour: { step: 15, ink: [204, 210, 202] as Tone, strength: 0.3 },
  backdrop: '#202624',
  ahead: '#f2c14e',
  behind: '#e9e7dccc',
  casing: '#121614d9',
  rim: '#ffffff66',
}

const landTones: Record<Settings['season'], { low: Tone; high: Tone; wood: Tone }> = {
  summer: { low: [122, 146, 82], high: [176, 189, 122], wood: [70, 104, 62] },
  autumn: { low: [160, 148, 92], high: [203, 186, 128], wood: [150, 98, 52] },
  winter: { low: [205, 215, 213], high: [241, 244, 240], wood: [112, 132, 122] },
}
const desertTones = { low: [196, 168, 120] as Tone, high: [226, 201, 152] as Tone }
const rockTone: Tone = [140, 140, 132]
const snowTone: Tone = [240, 243, 244]
const waterTones: Record<Settings['season'], Tone> = {
  summer: [94, 141, 168],
  autumn: [98, 132, 152],
  winter: [176, 199, 211],
}

function mix(a: Tone, b: Tone, t: number): Tone {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

export function terrainTone(
  settings: Settings,
  height: number,
  relief: number,
  woodland: number,
): Tone {
  if (height < shoreHeight) return waterTones[settings.season]
  const lift = clamp(relief / 90 + 0.5, 0, 1)
  const profile = landscapeProfiles[settings.landscape]
  if (profile.map && settings.season !== 'winter')
    return snowCapped(profile, mix(profile.map.low, profile.map.high, lift), height)
  if (profile.sand) return mix(desertTones.low, desertTones.high, lift)
  const tones = landTones[settings.season]
  let tone = mix(tones.low, tones.high, lift)
  tone = mix(tone, tones.wood, clamp(woodland, 0, 1) * 0.75)
  return snowCapped(profile, tone, height)
}

function snowCapped(profile: Scene, tone: Tone, height: number) {
  if (profile.snowLine === null) return tone
  const rock = mix(tone, rockTone, clamp((height - profile.snowLine * 1.25) / 70, 0, 1))
  return mix(rock, snowTone, clamp((height - profile.snowLine * 1.25 - 65) / 40, 0, 1))
}

export function contourTone(
  tone: Tone,
  height: number,
  lit: number,
  neighbours: readonly number[],
): Tone {
  const { contour, ground, groundShare, water, shore } = mapInk
  const wet = height < shoreHeight
  if (wet) return neighbours.some((next) => next >= shoreHeight) ? shore : water
  const shade = clamp(1 + ((height - lit) * 0.9) / minimapLayout.cell, 0.72, 1.3)
  const band = Math.floor(height / contour.step)
  const edge = neighbours.some((next) => Math.floor(next / contour.step) !== band)
  const base = mix(ground, tone, groundShare)
  const lifted = edge ? mix(base, contour.ink, contour.strength) : base
  return [
    clamp(Math.round(lifted[0] * shade), 0, 255),
    clamp(Math.round(lifted[1] * shade), 0, 255),
    clamp(Math.round(lifted[2] * shade), 0, 255),
  ]
}

export function mapOffset(pose: MapPose, x: number, s: number) {
  const dx = x - pose.x
  const ds = s - pose.s
  const cos = Math.cos(pose.yaw)
  const sin = Math.sin(pose.yaw)
  return { right: dx * cos + ds * sin, forward: ds * cos - dx * sin }
}

export function roadGuide(world: World, pose: MapPose) {
  const frame = roadCoordinates(world, pose.x, pose.s)
  const offset = mapOffset(pose, frame.road.x, frame.s)
  return {
    s: frame.s,
    distance: Math.abs(frame.distance),
    angle: Math.atan2(offset.right, offset.forward),
  }
}

export function wallLine(pose: MapPose, wall: number, zoom: number) {
  return (pose.s - wall) * zoom
}

export const mapReach = {
  ahead: minimapLayout.range * (1 + minimapLayout.carDrop),
  behind: minimapLayout.range * (1 - minimapLayout.carDrop),
}

export function rasterRows(moved: number) {
  const { cells, refresh, rowsPerStep, paintCost } = minimapLayout
  return Math.min(
    cells,
    Math.max(rowsPerStep, Math.ceil((cells * (1 + paintCost) * moved * 2) / refresh)),
  )
}

export function rasterAim(pose: MapPose, previous: MapPose | null) {
  const ahead = minimapLayout.range * minimapLayout.carDrop
  const span = minimapLayout.cells * minimapLayout.cell
  const moveX = previous ? pose.x - previous.x : 0
  const moveS = previous ? pose.s - previous.s : 0
  const moved = Math.hypot(moveX, moveS)
  const frames = (minimapLayout.cells * (1 + minimapLayout.paintCost)) / rasterRows(moved)
  const lead = Math.min(moved * frames, span / 2 - mapReach.ahead + ahead) / Math.max(moved, 1e-9)
  return {
    x: pose.x - Math.sin(pose.yaw) * ahead + moveX * lead,
    s: pose.s + Math.cos(pose.yaw) * ahead + moveS * lead,
  }
}

interface Raster {
  canvas: HTMLCanvasElement
  x: number
  s: number
}

interface RasterBuild {
  x: number
  s: number
  row: number
  painted: number
  mean: number
}

export class Minimap {
  private target: HTMLCanvasElement | null = null
  private context: CanvasRenderingContext2D | null = null
  private raster: Raster | null = null
  private build: RasterBuild | null = null
  private heights = blankSurvey().heights
  private woods = blankSurvey().woods
  private survey: MapSurvey | null = null
  private pixels = new Uint8ClampedArray(minimapLayout.cells * minimapLayout.cells * 4)
  private image: ImageData | null = null
  private frame = 0
  private previous: MapPose | null = null
  dim = 1
  wall = Number.NEGATIVE_INFINITY
  found = new Set<number>()
  friends: readonly { x: number; s: number; color: string }[] = []
  finish: number | null = null
  private scale = 1
  drawEvery = 2
  private drawn: {
    x: number
    s: number
    yaw: number
    dim: number
    wall: number
    found: number
    friends: number
    raster: Raster | null
  } | null = null
  private road = new Float64Array(0)

  constructor(private world: World) {}

  attach(canvas: HTMLCanvasElement | null) {
    this.target = canvas
    this.context = canvas?.getContext('2d') ?? null
    this.drawn = null
    if (!canvas) return
    this.scale = Math.min((window.devicePixelRatio || 1) * (canvas.currentCSSZoom || 1), 2)
    canvas.width = canvas.height = Math.round(minimapLayout.size * this.scale)
  }

  invalidate() {
    this.survey = null
    this.raster = null
    this.build = null
    this.previous = null
    this.drawn = null
  }

  update(pose: MapPose) {
    if (!this.context || !this.target) return
    this.advanceRaster(pose)
    if (this.frame++ % this.drawEvery === 0 && this.changed(pose)) this.draw(pose)
  }

  adopt(survey: MapSurvey) {
    this.survey = survey
  }

  private surveyed(corner: MapCorner): RasterBuild {
    const { survey } = this
    this.survey = null
    const near = minimapLayout.refresh / 2
    if (
      !survey ||
      this.raster ||
      Math.abs(survey.x - corner.x) > near ||
      Math.abs(survey.s - corner.s) > near
    )
      return { ...corner, row: 0, painted: 0, mean: 0 }
    this.heights = survey.heights
    this.woods = survey.woods
    return { x: survey.x, s: survey.s, row: minimapLayout.cells, painted: 0, mean: 0 }
  }

  private advanceRaster(pose: MapPose) {
    const { cells, cell, refresh } = minimapLayout
    const span = cells * cell
    const previous = this.previous
    const aim = rasterAim(pose, previous)
    const moved = previous ? Math.hypot(pose.x - previous.x, pose.s - previous.s) : 0
    this.previous = { x: pose.x, s: pose.s, yaw: pose.yaw }
    const view = rasterAim(pose, null)
    const stale =
      !this.raster ||
      Math.abs(this.raster.x + span / 2 - view.x) > refresh ||
      Math.abs(this.raster.s + span / 2 - view.s) > refresh
    if (stale && !this.build) this.build = this.surveyed(mapCorner(aim))
    const build = this.build
    if (!build) return
    let budget = this.raster ? rasterRows(moved < refresh ? moved : 0) : Number.POSITIVE_INFINITY
    const { heights, woods } = this
    const finished = build.painted === cells || budget === Number.POSITIVE_INFINITY
    for (; budget > 0 && build.row < cells; budget--, build.row++)
      surveyRow(this.world, build, build.row, heights, woods)
    if (build.row < cells) return
    if (build.painted === 0) {
      let total = 0
      for (const height of heights) total += height
      build.mean = total / heights.length
    }
    for (; budget > 0 && build.painted < cells; budget -= minimapLayout.paintCost, build.painted++)
      this.paintRow(build.painted, build.mean)
    if (build.painted < cells || !finished) return
    this.raster = { canvas: this.show(), x: build.x, s: build.s }
    this.build = null
  }

  private paintRow(row: number, mean: number) {
    const { cells } = minimapLayout
    const { heights, woods, pixels } = this
    const settings = this.world.settings
    for (let column = 0; column < cells; column++) {
      const index = row * cells + column
      const height = heights[index] ?? 0
      const lit = heights[Math.max(row - 1, 0) * cells + Math.max(column - 1, 0)] ?? height
      const right = heights[row * cells + Math.min(column + 1, cells - 1)] ?? height
      const below = heights[Math.min(row + 1, cells - 1) * cells + column] ?? height
      const tone = contourTone(
        terrainTone(settings, height, height - mean, woods[index] ?? 0),
        height,
        lit,
        [right, below],
      )
      pixels[index * 4] = tone[0]
      pixels[index * 4 + 1] = tone[1]
      pixels[index * 4 + 2] = tone[2]
      pixels[index * 4 + 3] = 255
    }
  }

  private show() {
    const { cells } = minimapLayout
    const canvas = this.raster?.canvas ?? document.createElement('canvas')
    if (canvas.width !== cells) canvas.width = cells
    if (canvas.height !== cells) canvas.height = cells
    const context = canvas.getContext('2d')
    if (!context) return canvas
    const image = this.image ?? context.createImageData(cells, cells)
    this.image = image
    image.data.set(this.pixels)
    context.putImageData(image, 0, 0)
    return canvas
  }

  private changed(pose: MapPose) {
    const drawn = this.drawn
    if (
      !drawn ||
      this.friends.length > 0 ||
      drawn.friends > 0 ||
      drawn.raster !== this.raster ||
      drawn.wall !== this.wall ||
      drawn.found !== this.found.size ||
      Math.abs(drawn.dim - this.dim) > minimapLayout.still.dim
    )
      return true
    const { radius, range, still } = minimapLayout
    const shift = Math.hypot(pose.x - drawn.x, pose.s - drawn.s) * (radius / range)
    const turn = Math.abs(angleDifference(pose.yaw, drawn.yaw)) * radius
    return shift + turn >= still.pixels
  }

  private draw(pose: MapPose) {
    this.drawn = {
      x: pose.x,
      s: pose.s,
      yaw: pose.yaw,
      dim: this.dim,
      wall: this.wall,
      found: this.found.size,
      friends: this.friends.length,
      raster: this.raster,
    }
    const context = this.context
    if (!context) return
    const { size, radius, range, carDrop, cells, cell, roadSpan, roadStep, guideDistance } =
      minimapLayout
    const center = size / 2
    const zoom = radius / range
    const carY = center + radius * carDrop
    context.setTransform(this.scale, 0, 0, this.scale, 0, 0)
    context.clearRect(0, 0, size, size)
    context.save()
    context.beginPath()
    context.arc(center, center, radius, 0, Math.PI * 2)
    context.clip()
    context.fillStyle = mapInk.backdrop
    context.fillRect(0, 0, size, size)
    context.translate(center, carY)
    context.rotate(pose.yaw)
    const closed = wallLine(pose, this.wall, zoom)
    if (closed < size * 2) {
      context.beginPath()
      context.rect(-size * 2, -size * 2, size * 4, size * 2 + closed)
      context.clip()
    }
    if (this.raster) {
      const span = cells * cell
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'
      context.drawImage(
        this.raster.canvas,
        (this.raster.x - pose.x) * zoom,
        -(this.raster.s + span - pose.s) * zoom,
        span * zoom,
        span * zoom,
      )
    }
    if (this.dim < 0.99) {
      context.fillStyle = `rgba(12, 20, 28, ${(1 - this.dim).toFixed(3)})`
      context.fillRect(-size, -size, size * 2, size * 2)
    }
    const guide = roadGuide(this.world, pose)
    const first = Math.floor(Math.max(guide.s - roadSpan, this.wall) / roadStep) * roadStep
    const steps = Math.max(0, Math.floor((guide.s + roadSpan - first) / roadStep) + 1)
    if (this.road.length < steps) this.road = new Float64Array(steps)
    const road = this.road
    for (let step = 0; step < steps; step++) road[step] = this.world.road(first + step * roadStep).x
    const trace = (from: number, to: number) => {
      context.beginPath()
      for (let s = from; s <= to; s += roadStep) {
        const px = ((road[Math.round((s - first) / roadStep)] as number) - pose.x) * zoom
        const py = -(s - pose.s) * zoom
        if (s === from) context.moveTo(px, py)
        else context.lineTo(px, py)
      }
    }
    const split = Math.max(first, Math.round(guide.s / roadStep) * roadStep)
    const ribbon = minimapLayout.roadLine * this.world.roadway.halfWidth
    context.lineJoin = context.lineCap = 'round'
    trace(first, guide.s + roadSpan)
    context.strokeStyle = mapInk.casing
    context.lineWidth = ribbon + 2.6
    context.stroke()
    trace(first, split)
    context.strokeStyle = mapInk.behind
    context.lineWidth = ribbon
    context.stroke()
    trace(split, guide.s + roadSpan)
    context.strokeStyle = mapInk.ahead
    context.stroke()
    for (const landmark of landmarksBetween(
      this.world,
      pose.s - range * 1.5,
      pose.s + range * 1.5,
    )) {
      const offset = { x: landmark.x - pose.x, s: landmark.s - pose.s }
      if (Math.hypot(offset.x, offset.s) > range * 1.5) continue
      const known = this.found.has(landmark.id)
      context.save()
      context.translate(offset.x * zoom, -offset.s * zoom)
      context.rotate(-pose.yaw + Math.PI / 4)
      context.fillStyle = known ? '#ffd98a' : '#fbf8ec'
      context.strokeStyle = '#1d2822'
      context.lineWidth = 1.3
      context.fillRect(-3.4, -3.4, 6.8, 6.8)
      context.strokeRect(-3.4, -3.4, 6.8, 6.8)
      if (!known) {
        context.fillStyle = '#1d2822'
        context.fillRect(-1.1, -1.1, 2.2, 2.2)
      }
      context.restore()
    }
    if (this.finish !== null && Math.abs(this.finish - pose.s) < range * 1.5) {
      const line = this.world.road(this.finish)
      context.save()
      context.translate((line.x - pose.x) * zoom, -(this.finish - pose.s) * zoom)
      context.rotate(-line.yaw)
      for (let square = 0; square < 12; square++) {
        const row = Math.floor(square / 6)
        context.fillStyle = (square + row) % 2 ? '#1d2822' : '#fbf8ec'
        context.fillRect((square % 6) * 3 - 9, row * 3 - 3, 3, 3)
      }
      context.restore()
    }
    if (closed < size * 2) {
      context.lineCap = 'butt'
      context.beginPath()
      context.moveTo(-size * 2, closed)
      context.lineTo(size * 2, closed)
      context.strokeStyle = '#f4f1e6'
      context.lineWidth = 3
      context.stroke()
      context.setLineDash([minimapLayout.wallDash, minimapLayout.wallDash])
      context.strokeStyle = '#c7281d'
      context.stroke()
      context.setLineDash([])
    }
    context.restore()

    for (const friend of this.friends) {
      const { right, forward } = mapOffset(pose, friend.x, friend.s)
      const across = right * zoom
      const down = carY - center - forward * zoom
      const inside = Math.min(1, (radius - 6) / Math.max(1, Math.hypot(across, down)))
      context.beginPath()
      context.arc(center + across * inside, center + down * inside, 5, 0, Math.PI * 2)
      context.fillStyle = friend.color
      context.strokeStyle = '#ffffff'
      context.lineWidth = 2
      context.fill()
      context.stroke()
    }

    context.beginPath()
    context.moveTo(center, carY - 10)
    context.lineTo(center + 7, carY + 8)
    context.lineTo(center, carY + 4)
    context.lineTo(center - 7, carY + 8)
    context.closePath()
    context.fillStyle = '#ffffff'
    context.strokeStyle = '#121614'
    context.lineWidth = 1.6
    context.lineJoin = 'round'
    context.fill()
    context.stroke()

    context.beginPath()
    context.arc(center, center, radius + 0.5, 0, Math.PI * 2)
    context.strokeStyle = mapInk.rim
    context.lineWidth = 1.2
    context.stroke()

    if (guide.distance > guideDistance) {
      context.save()
      context.translate(center, center)
      context.rotate(guide.angle)
      context.beginPath()
      context.moveTo(0, -radius + 2)
      context.lineTo(7, -radius + 15)
      context.lineTo(-7, -radius + 15)
      context.closePath()
      context.fillStyle = '#ffd98a'
      context.strokeStyle = '#1d2822'
      context.lineWidth = 1.2
      context.fill()
      context.stroke()
      context.restore()
    }
  }
}
