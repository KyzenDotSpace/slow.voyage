import * as THREE from 'three'
import { type Font, FontLoader } from 'three/addons/loaders/FontLoader.js'
import badgeTypeface from './badge-typeface.json'
import { DialPrint } from './dial-print'
import dialTypeface from './instrument-typeface.json'
import { clamp } from './world'

const fonts = {
  dial: new FontLoader().parse(dialTypeface),
  badge: new FontLoader().parse(badgeTypeface),
}

export type Typeface = keyof typeof fonts

export interface InstrumentPalette {
  face: string
  markings: string
  glow: string
  pointer: string
  bezel: string
  bezelMetal: number
  screen: string
}

export const instrumentPalettes = {
  modern: {
    face: '#0d1114',
    markings: '#eef3f5',
    glow: '#e8f4ff',
    pointer: '#ff5a2c',
    bezel: '#9aa3a8',
    bezelMetal: 0.75,
    screen: '#8fd3ff',
  },
  classic: {
    face: '#efe7d2',
    markings: '#1b1a17',
    glow: '#ffd59a',
    pointer: '#c2261b',
    bezel: '#d9dcd8',
    bezelMetal: 0.9,
    screen: '#ffb347',
  },
  heritage: {
    face: '#14171a',
    markings: '#f1ead8',
    glow: '#ffe0a8',
    pointer: '#f4efe2',
    bezel: '#c9cdc9',
    bezelMetal: 0.9,
    screen: '#ffc773',
  },
  racing: {
    face: '#16181a',
    markings: '#f5f5f2',
    glow: '#ffffff',
    pointer: '#ff3b1f',
    bezel: '#2a2d30',
    bezelMetal: 0.3,
    screen: '#ff4a2a',
  },
  rugged: {
    face: '#101a16',
    markings: '#e0e8d7',
    glow: '#a3c8b3',
    pointer: '#f2b66d',
    bezel: '#59625d',
    bezelMetal: 0.4,
    screen: '#9cf0b4',
  },
  amber: {
    face: '#0b0b0c',
    markings: '#ffd9a0',
    glow: '#ffae4a',
    pointer: '#ff7b2a',
    bezel: '#8d9891',
    bezelMetal: 0.65,
    screen: '#ffae4a',
  },
} satisfies Record<string, InstrumentPalette>

export type PaletteName = keyof typeof instrumentPalettes

export const markingGlow = { day: 0.3, dusk: 0.5, night: 1.5, from: 0.82, full: 0.84 } as const
export const nightfall = { value: 0 }

export function darkInk({ face, markings }: InstrumentPalette) {
  return (
    new THREE.Color(markings).getHSL({ h: 0, s: 0, l: 0 }).l <
    new THREE.Color(face).getHSL({ h: 0, s: 0, l: 0 }).l
  )
}

export function darkInkGlow(dim: number) {
  const { dusk, night, from, full } = markingGlow
  if (dim < from) return 0
  return THREE.MathUtils.lerp(dusk, night, Math.min(1, (dim - from) / (full - from)))
}

export function createInstrumentMaterials(palette: InstrumentPalette = instrumentPalettes.rugged) {
  const face = new THREE.MeshStandardMaterial({
    color: palette.face,
    roughness: 0.85,
    emissive: palette.face,
    emissiveIntensity: 0.1,
  })
  const ring = new THREE.MeshStandardMaterial({
    color: palette.bezel,
    metalness: palette.bezelMetal,
    roughness: 0.35,
  })
  const dark = darkInk(palette)
  const markings = new THREE.MeshStandardMaterial({
    color: palette.markings,
    emissive: palette.glow,
    emissiveIntensity: dark ? 0 : markingGlow.day,
    roughness: 0.9,
  })
  const pointer = new THREE.MeshStandardMaterial({
    color: palette.pointer,
    emissive: palette.pointer,
    emissiveIntensity: 0.2,
    roughness: 0.6,
  })
  const warning = new THREE.MeshStandardMaterial({
    color: '#d23a2a',
    emissive: '#ff3b2a',
    emissiveIntensity: 0.25,
    roughness: 0.8,
  })
  const screen = new THREE.MeshStandardMaterial({
    color: '#05080a',
    emissive: palette.screen,
    emissiveIntensity: 0.03,
    roughness: 0.25,
    metalness: 0.1,
  })
  const lit = new THREE.MeshStandardMaterial({
    color: palette.screen,
    emissive: palette.screen,
    emissiveIntensity: 0.9,
    roughness: 0.6,
  })
  const dim = new THREE.MeshStandardMaterial({
    color: '#0a0d0f',
    emissive: palette.screen,
    emissiveIntensity: 0.06,
    roughness: 0.6,
  })
  const lens = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    metalness: 1,
    roughness: 0.04,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
  })
  const materials = [face, ring, markings, pointer, warning, screen, lit, dim, lens]
  const printedMaterials: THREE.MeshStandardMaterial[] = []
  return {
    face,
    ring,
    markings,
    pointer,
    warning,
    screen,
    lit,
    dim,
    lens,
    materials,
    printed(texture: THREE.Texture) {
      const material = markings.clone()
      material.map = texture
      material.transparent = true
      material.depthWrite = false
      material.alphaTest = 0.001
      material.addEventListener('dispose', () => texture.dispose())
      materials.push(material)
      printedMaterials.push(material)
      return material
    },
    setNight(night: boolean) {
      markings.emissiveIntensity = dark
        ? darkInkGlow(nightfall.value)
        : night
          ? markingGlow.night
          : markingGlow.day
      for (const material of printedMaterials)
        material.emissiveIntensity = markings.emissiveIntensity
      pointer.emissiveIntensity = night ? 1.3 : 0.2
      warning.emissiveIntensity = night ? 0.7 : 0.25
      lit.emissiveIntensity = night ? 1.6 : 0.9
    },
  }
}

export type InstrumentMaterials = ReturnType<typeof createInstrumentMaterials>

export function textShapes(text: string, size: number, typeface: Typeface = 'dial') {
  const font: Font = fonts[typeface]
  return font.generateShapes(text, size)
}

export function textGeometry(text: string, size: number, typeface: Typeface = 'dial') {
  const geometry = new THREE.ShapeGeometry(textShapes(text, size, typeface), 3)
  geometry.computeBoundingBox()
  const center = geometry.boundingBox?.getCenter(new THREE.Vector3())
  if (!center) throw new Error('Lettering has no bounds')
  geometry.translate(-center.x, -center.y, 0)
  return geometry
}

export function textWidth(text: string, size: number, typeface: Typeface = 'dial') {
  const geometry = textGeometry(text, size, typeface)
  const width = geometry.boundingBox
    ? geometry.boundingBox.max.x - geometry.boundingBox.min.x
    : size * text.length * 0.6
  geometry.dispose()
  return width
}

export type DialKind = 'speed' | 'revs' | 'fuel' | 'temp'

export interface DialSpec {
  kind: DialKind
  radius: number
  maximum?: number
  redline?: number
  legend?: string
  brand?: string
  brandHeight?: number
}

interface Tick {
  at: number
  major: boolean
  label?: string
  red?: boolean
}

export function speedMaximum(maxSpeed: number) {
  return Math.ceil((maxSpeed * 3.6 + 10) / 20) * 20
}

export function revsMaximum(redline: number) {
  return Math.ceil(redline / 1000 + 1) * 1000
}

function ticks(spec: DialSpec): Tick[] {
  const list: Tick[] = []
  if (spec.kind === 'speed') {
    const maximum = spec.maximum ?? 200
    const minor = maximum > 200 ? 10 : 5
    const labelled = maximum <= 160 ? 20 : maximum <= 260 ? 40 : 50
    const major = maximum <= 260 ? 20 : 25
    for (let value = 0; value <= maximum; value += minor)
      list.push({
        at: value / maximum,
        major: value % major === 0,
        ...(value % labelled === 0 ? { label: String(value) } : {}),
      })
  } else if (spec.kind === 'revs') {
    const maximum = spec.maximum ?? 8000
    const redline = spec.redline ?? maximum
    const thousands = maximum / 1000
    const step = thousands > 10 ? 1000 : 500
    for (let value = 0; value <= maximum; value += step)
      list.push({
        at: value / maximum,
        major: value % 1000 === 0,
        red: value >= redline,
        ...(value % (thousands > 10 ? 2000 : 1000) === 0 ? { label: String(value / 1000) } : {}),
      })
  } else
    for (let i = 0; i <= 4; i++)
      list.push({
        at: i / 4,
        major: i % 2 === 0,
        red: spec.kind === 'fuel' ? i === 0 : i === 4,
        ...(i === 0
          ? { label: spec.kind === 'fuel' ? 'E' : 'C' }
          : i === 4
            ? { label: spec.kind === 'fuel' ? 'F' : 'H' }
            : {}),
      })
  return list
}

export function dialSweep(kind: DialKind) {
  return kind === 'speed' || kind === 'revs' ? (Math.PI * 4) / 3 : Math.PI / 2
}

export function createDial(spec: DialSpec, theme: InstrumentMaterials, raster = false) {
  const { radius, kind } = spec
  const sweep = dialSweep(kind)
  const start = -sweep / 2
  const small = kind === 'fuel' || kind === 'temp'
  const group = new THREE.Group()
  group.name = `${kind}-dial`
  const print = raster ? new DialPrint(radius) : null
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.004, 48), theme.face)
  disc.rotation.x = Math.PI / 2
  group.add(disc)
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.05, 8, 48), theme.ring)
  bezel.position.z = 0.002
  group.add(bezel)
  const label = (name: string, text: string, x: number, y: number, size: number) => {
    const shapes = textShapes(text, size)
    if (print) {
      const geometry = new THREE.ShapeGeometry(shapes, 3)
      geometry.computeBoundingBox()
      const center = geometry.boundingBox?.getCenter(new THREE.Vector3())
      geometry.dispose()
      if (!center) throw new Error('Instrument label has no bounds')
      print.label(shapes, center, x, y)
      return
    }
    const mesh = new THREE.Mesh(textGeometry(text, size), theme.markings)
    mesh.name = name
    mesh.position.set(x, y, 0.0035)
    group.add(mesh)
  }
  const mark = (angle: number, width: number, length: number, distance: number, red: boolean) => {
    if (print && !red) {
      print.tick(angle, width, length, distance)
      return
    }
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, length, 0.001),
      red ? theme.warning : theme.markings,
    )
    mesh.position.set(Math.sin(angle) * distance, Math.cos(angle) * distance, 0.003)
    mesh.rotation.z = -angle
    group.add(mesh)
  }
  const outer = small ? 0.84 : 0.86
  for (const tick of ticks(spec)) {
    const angle = start + tick.at * sweep
    const length = radius * (tick.major ? 0.14 : 0.07)
    mark(
      angle,
      radius * (tick.major ? 0.03 : 0.016) * (small ? 1.6 : 1),
      length,
      radius * outer - length / 2,
      !!tick.red,
    )
    if (tick.label) {
      const reach = small ? 0.5 : 0.6
      label(
        'number',
        tick.label,
        Math.sin(angle) * radius * reach,
        Math.cos(angle) * radius * reach,
        radius * (small ? 0.2 : tick.label.length > 2 ? 0.12 : 0.145),
      )
    }
  }
  if (kind === 'revs' && spec.redline && spec.maximum && spec.redline < spec.maximum) {
    const from = start + (spec.redline / spec.maximum) * sweep
    const to = start + sweep
    const band = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.88, radius * 0.93, 32, 1, Math.PI / 2 - to, to - from),
      theme.warning,
    )
    band.position.z = 0.0028
    group.add(band)
  }
  const legend = spec.legend ?? (kind === 'speed' ? 'km/h' : kind === 'revs' ? 'x1000 rpm' : '')
  if (legend) label('legend', legend, 0, -radius * 0.32, radius * 0.1)
  if (spec.brand) label('maker', spec.brand, 0, radius * (spec.brandHeight ?? 0.3), radius * 0.085)
  let overlay: THREE.Mesh | null = null
  if (print) {
    overlay = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2, radius * 2),
      theme.printed(print.texture()),
    )
    overlay.name = 'printed-dial'
    overlay.frustumCulled = false
    overlay.position.z = 0.0035
    group.add(overlay)
  }
  const needle = new THREE.Group()
  needle.name = `${kind}-needle`
  needle.position.z = 0.006
  const reach = radius * (small ? 0.72 : 0.84)
  const pointer = new THREE.Mesh(
    new THREE.BoxGeometry(radius * (small ? 0.05 : 0.03), reach, 0.002),
    theme.pointer,
  )
  pointer.position.y = reach / 2 - radius * 0.12
  needle.add(pointer)
  group.add(needle)
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.08, radius * 0.08, 0.006, 16),
    theme.ring,
  )
  hub.rotation.x = Math.PI / 2
  hub.position.z = 0.008
  group.add(hub)
  const cover = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.02, 40), theme.lens)
  cover.name = 'lens'
  cover.position.z = 0.012
  group.add(cover)
  const maximum = spec.maximum ?? 1
  const point = (fraction: number) => {
    needle.rotation.z = -(start + clamp(fraction, 0, 1) * sweep)
  }
  point(0)
  return {
    group,
    needle,
    overlay,
    update(value: number) {
      point(
        kind === 'speed'
          ? (Math.abs(value) * 3.6) / maximum
          : kind === 'revs'
            ? Math.abs(value) / maximum
            : value,
      )
    },
  }
}

export type Dial = ReturnType<typeof createDial>

const segmentGlyphs: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  n: 'ceg',
  r: 'eg',
  '-': 'g',
  ' ': '',
}

export function createReadout(digits: number, height: number, theme: InstrumentMaterials) {
  const group = new THREE.Group()
  group.name = 'readout'
  const width = height * 0.55
  const thickness = height * 0.12
  const across = () => new THREE.BoxGeometry(width - thickness, thickness, 0.001)
  const upright = () => new THREE.BoxGeometry(thickness, height / 2 - thickness, 0.001)
  const places: Record<string, THREE.Mesh>[] = []
  const pitch = width * 1.35
  for (let digit = 0; digit < digits; digit++) {
    const x = (digit - (digits - 1) / 2) * pitch
    const place: Record<string, THREE.Mesh> = {}
    const segment = (
      name: string,
      geometry: () => THREE.BufferGeometry,
      sx: number,
      sy: number,
    ) => {
      const mesh = new THREE.Mesh(geometry(), theme.lit)
      mesh.position.set(x + sx + sy * 0.08, sy, 0)
      group.add(mesh)
      place[name] = mesh
    }
    segment('a', across, 0, height / 2)
    segment('b', upright, width / 2, height / 4)
    segment('c', upright, width / 2, -height / 4)
    segment('d', across, 0, -height / 2)
    segment('e', upright, -width / 2, -height / 4)
    segment('f', upright, -width / 2, height / 4)
    segment('g', across, 0, 0)
    places.push(place)
  }
  const show = (text: string) => {
    const padded = text.slice(-digits).padStart(digits, ' ')
    for (let digit = 0; digit < digits; digit++) {
      const lit = segmentGlyphs[padded[digit] ?? ' '] ?? ''
      const place = places[digit]
      if (!place) continue
      for (const [name, mesh] of Object.entries(place))
        mesh.material = lit.includes(name) ? theme.lit : theme.dim
    }
  }
  show('')
  return { group, show, width: pitch * digits }
}

export function createBarGauge(
  width: number,
  height: number,
  redFrom: number,
  theme: InstrumentMaterials,
) {
  const group = new THREE.Group()
  group.name = 'bar-gauge'
  const track = new THREE.Mesh(new THREE.PlaneGeometry(width * redFrom, height), theme.face)
  track.position.x = (width * redFrom) / 2 - width / 2
  const red = new THREE.Mesh(new THREE.PlaneGeometry(width * (1 - redFrom), height), theme.warning)
  red.position.x = width / 2 - (width * (1 - redFrom)) / 2
  const fillGeometry = new THREE.PlaneGeometry(width, height * 0.8)
  fillGeometry.translate(width / 2, 0, 0)
  const fill = new THREE.Mesh(fillGeometry, theme.lit)
  fill.position.set(-width / 2, 0, 0.0008)
  group.add(track, red, fill)
  return {
    group,
    update(fraction: number) {
      const share = clamp(fraction, 0.0001, 1)
      fill.scale.x = share
    },
  }
}

export type BadgeShape = 'roundel' | 'shield' | 'oval' | 'wings' | 'wordmark'

export interface BadgeSpec {
  text: string
  shape: BadgeShape
  enamel: string
  size: number
}

function shieldShape(width: number, height: number) {
  const shape = new THREE.Shape()
  const w = width / 2,
    h = height / 2
  shape.moveTo(-w, h)
  shape.lineTo(w, h)
  shape.lineTo(w, h * 0.1)
  shape.quadraticCurveTo(w * 0.95, -h * 0.65, 0, -h)
  shape.quadraticCurveTo(-w * 0.95, -h * 0.65, -w, h * 0.1)
  shape.closePath()
  return shape
}

function ovalShape(width: number, height: number) {
  const shape = new THREE.Shape()
  shape.absellipse(0, 0, width / 2, height / 2, 0, Math.PI * 2, false, 0)
  return shape
}

function wingShape(span: number, height: number, side: number) {
  const shape = new THREE.Shape()
  shape.moveTo(0, height * 0.5)
  shape.lineTo(side * span, height * 0.35)
  shape.lineTo(side * span * 0.82, height * 0.1)
  shape.lineTo(side * span * 0.9, -height * 0.05)
  shape.lineTo(side * span * 0.6, -height * 0.2)
  shape.lineTo(side * span * 0.66, -height * 0.32)
  shape.lineTo(0, -height * 0.5)
  shape.closePath()
  return shape
}

function framedShape(outer: THREE.Shape, inner: THREE.Shape) {
  const frame = new THREE.Shape(outer.getPoints(48))
  frame.holes.push(new THREE.Path(inner.getPoints(48).reverse()))
  return frame
}

export function createBadge(spec: BadgeSpec, metal: THREE.Material) {
  const group = new THREE.Group()
  group.name = 'badge'
  const enamel = new THREE.MeshStandardMaterial({
    color: spec.enamel,
    roughness: 0.3,
    metalness: 0.2,
  })
  const { size, text } = spec
  const layer = (geometry: THREE.BufferGeometry, material: THREE.Material, z: number) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.z = z
    group.add(mesh)
    return mesh
  }
  const letters = (height: number, span: number, y = 0) => {
    const natural = textWidth(text, height, 'badge')
    const scale = Math.min(1, span / natural)
    layer(textGeometry(text, height * scale, 'badge'), metal, 0.003).position.y = y
  }
  if (spec.shape === 'wordmark') letters(size, Number.POSITIVE_INFINITY)
  else if (spec.shape === 'roundel' || spec.shape === 'wings') {
    const radius = spec.shape === 'wings' ? size * 0.36 : size / 2
    layer(new THREE.CircleGeometry(radius * 0.86, 40), enamel, 0)
    layer(new THREE.RingGeometry(radius * 0.86, radius, 40), metal, 0.0015)
    if (spec.shape === 'wings')
      for (const side of [-1, 1]) {
        const wing = layer(new THREE.ShapeGeometry(wingShape(size, size * 0.5, side)), metal, 0)
        wing.position.x = side * radius * 0.9
      }
    letters(radius * 0.7, radius * 1.4)
  } else if (spec.shape === 'oval') {
    const width = size * 2.2
    layer(new THREE.ShapeGeometry(ovalShape(width * 0.92, size * 0.84)), enamel, 0)
    layer(
      new THREE.ShapeGeometry(
        framedShape(ovalShape(width, size), ovalShape(width * 0.92, size * 0.84)),
      ),
      metal,
      0.0015,
    )
    letters(size * 0.42, width * 0.75)
  } else {
    const width = size * 0.82
    layer(new THREE.ShapeGeometry(shieldShape(width * 0.88, size * 0.9)), enamel, 0)
    layer(
      new THREE.ShapeGeometry(
        framedShape(shieldShape(width, size), shieldShape(width * 0.88, size * 0.9)),
      ),
      metal,
      0.0015,
    )
    letters(size * 0.38, width * 0.7, size * 0.08)
  }
  return { group, materials: [enamel] }
}
