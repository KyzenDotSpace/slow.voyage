import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { CockpitStyle, GaugePlacement } from './cockpit-styles'
import { doorGlass, doorGlassMaterial, doorGlassPane, polishGlass } from './door-glass'
import {
  createBarGauge,
  createDial,
  createInstrumentMaterials,
  createReadout,
  type Dial,
  type InstrumentMaterials,
  instrumentPalettes,
} from './gauges'
import { matte } from './matte'
import { batchInstances, batchMeshes } from './mesh-batch'
import { convexGlass } from './motorcycle-cabin'
import { createSteeringWheel, steeringRatio } from './steering-wheel'
import { cockpitGlass, cockpitGlazing, stitchLine, type TrimFinish, trimMaterial } from './trim'
import { boxUv } from './trim-textures'

type Point = readonly [number, number, number]

export interface CockpitReading {
  speed: number
  rpm: number
  gear: number
  steering: number
  night: boolean
}

export interface CockpitFrame {
  eye: { x: number; y: number; z: number }
  base: { y: number; z: number; half: number }
  top: { y: number; z: number; half: number }
  belt: number
  door: number
  roof: boolean
}

export interface CockpitParts {
  paint: THREE.Material
  trim: THREE.Material
  bonnet?: THREE.BufferGeometry
  speedMaximum: number
  revsMaximum: number
  redline: number
  raster?: boolean
}

export const cabinGlow = { day: 0.9, night: 0.04, accent: 0.15 }
export const ambientGlow = { day: 0.6, night: 2.4 }
export const cowlDrop = 0.1
export const rearView = {
  width: 256,
  height: 64,
  window: [0.04, 0.1, 0.96, 0.95],
  pillar: 0.05,
  corner: 0.12,
  soft: 0.012,
  rests: [0.3, 0.7],
  rest: [0.1, 0.28],
  cabin: 0.16,
  glass: '#eef0ee',
  tilt: 0.012,
  curve: 0.7,
}

export const wingMirror = {
  backing: [0.17, 0.09, 0.01],
  seat: 0.033,
  glass: [0.155, 0.076],
} as const

function roundedInside(x: number, y: number, box: readonly number[], corner: number, soft: number) {
  const [left = 0, top = 0, right = 1, bottom = 1] = box
  const dx = Math.max(left + corner - x, 0, x - (right - corner))
  const dy = Math.max(top + corner - y, 0, y - (bottom - corner))
  const outside = Math.hypot(dx, dy) - corner
  return Math.min(1, Math.max(0, 0.5 - outside / soft))
}

export function rearViewMask() {
  const { width, height } = rearView
  const pixels = new Uint8Array(width * height * 4)
  const [restWidth = 0, restHeight = 0] = rearView.rest
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++) {
      const x = (column + 0.5) / width
      const y = (row + 0.5) / height
      const [, bottom = 0, , top = 1] = rearView.window
      const rise = Math.min(1, Math.max(0, (y - bottom) / (top - bottom)))
      const narrow = rearView.pillar * rise
      const [left = 0, , right = 1] = rearView.window
      let open = roundedInside(
        x,
        y,
        [left + narrow, bottom, right - narrow, top],
        rearView.corner * 0.5,
        rearView.soft,
      )
      for (const centre of rearView.rests) {
        const rest = [centre - restWidth / 2, -1, centre + restWidth / 2, restHeight]
        open *= 1 - roundedInside(x, y, rest, restWidth * 0.4, rearView.soft)
      }
      const level = Math.round(255 * (rearView.cabin + (1 - rearView.cabin) * open))
      const at = (row * width + column) * 4
      pixels[at] = level
      pixels[at + 1] = level
      pixels[at + 2] = level
      pixels[at + 3] = 255
    }
  const texture = new THREE.DataTexture(pixels, width, height)
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function gearLabel(gear: number) {
  return gear < 0 ? 'r' : gear > 0 ? String(gear) : 'n'
}

function sheet(rows: readonly (readonly Point[])[]) {
  const positions: number[] = []
  const indices: number[] = []
  const width = rows[0]?.length ?? 0
  for (const row of rows) for (const point of row) positions.push(...point)
  for (let r = 0; r < rows.length - 1; r++)
    for (let c = 0; c < width - 1; c++) {
      const a = r * width + c,
        b = a + 1,
        d = a + width,
        e = d + 1
      indices.push(a, d, b, b, d, e)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function createCarCockpit(frame: CockpitFrame, style: CockpitStyle, parts: CockpitParts) {
  const group = new THREE.Group()
  group.name = 'cockpit'
  group.visible = false
  const { eye, base, top } = frame
  const theme = createInstrumentMaterials(instrumentPalettes[style.cluster.palette])
  const trims = new Map<string, ReturnType<typeof trimMaterial>>()
  const cabinTrim = (finish: TrimFinish, side: THREE.Side) => {
    const key = [finish.color, finish.grain, side].join()
    const material = trims.get(key) ?? trimMaterial(finish, cabinGlow.day, side)
    trims.set(key, material)
    return material
  }
  const dash = cabinTrim(style.dash, THREE.DoubleSide)
  const upper = cabinTrim(style.upper, THREE.DoubleSide)
  const pillar = cabinTrim(style.pillar, THREE.DoubleSide)
  const door = cabinTrim(style.door, THREE.FrontSide)
  const lining = style.lining && cabinTrim(style.lining, THREE.DoubleSide)
  const roof = lining ?? pillar
  const glowing = [...trims.values()]
  const accent = style.accent === 'paint' ? null : trimMaterial(style.accent, cabinGlow.accent)
  const thread = new THREE.MeshStandardMaterial({
    color: style.stitch ?? '#000000',
    roughness: 0.75,
    emissive: style.stitch ?? '#000000',
    emissiveIntensity: 0.2,
  })
  const ambience = new THREE.MeshStandardMaterial({
    color: style.ambient ?? '#000000',
    emissive: style.ambient ?? '#000000',
    emissiveIntensity: ambientGlow.day,
  })
  const metal = matte(
    new THREE.MeshStandardMaterial({
      color: '#c4cacd',
      metalness: 0.9,
      roughness: 0.25,
    }),
  )
  const satin = matte(
    new THREE.MeshStandardMaterial({
      color: '#6d7377',
      metalness: 0.7,
      roughness: 0.45,
    }),
  )
  const mirror = doorGlassMaterial()
  const rearGlass = polishGlass(
    new THREE.MeshStandardMaterial({
      color: rearView.glass,
      map: rearViewMask(),
    }),
  )
  const black = new THREE.MeshStandardMaterial({ color: '#0c0d0e', roughness: 0.6 })
  const tint = matte(
    new THREE.MeshStandardMaterial({
      color: '#1f2a30',
      metalness: 0.2,
      roughness: 0.05,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  const materials: THREE.Material[] = [
    ...glowing,
    metal,
    satin,
    mirror,
    rearGlass,
    black,
    tint,
    thread,
    ambience,
    ...(accent ? [accent] : []),
    ...theme.materials,
  ]
  const animated: THREE.Object3D[] = []
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: Point = [0, 0, 0],
    parent: THREE.Object3D = group,
  ) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...position)
    parent.add(mesh)
    return mesh
  }
  const box = (
    size: Point,
    position: Point,
    material: THREE.Material,
    parent: THREE.Object3D = group,
  ) => add(new RoundedBoxGeometry(...size, 2, Math.min(...size) * 0.3), material, position, parent)
  const up = new THREE.Vector3(0, 1, 0)
  const beam = (from: Point, to: Point, width: number, depth: number, material: THREE.Material) => {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to)
    const mesh = box([width, a.distanceTo(b), depth], [0, 0, 0], material)
    mesh.position.copy(a).add(b).multiplyScalar(0.5)
    mesh.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
    return mesh
  }

  const wheel = style.wheel
  const wheelCentre: Point = [eye.x, eye.y - style.wheelDrop - 0.057, eye.z - style.wheelReach]
  const lipZ = wheelCentre[2] - 0.16
  const lipY = eye.y - style.lipDrop
  const frontZ = base.z + 0.03
  const frontY = base.y - 0.012
  const frontHalf = base.half - 0.05
  const columns = 13
  const row = (z: number, y: number, half: number, crown: number) =>
    Array.from({ length: columns }, (_, i): Point => {
      const u = (i / (columns - 1)) * 2 - 1
      return [u * half, y + crown * (1 - u * u), z]
    })
  group.add(
    new THREE.Mesh(
      sheet([
        row(frontZ, frontY, frontHalf, 0.01),
        row((frontZ + lipZ) / 2, (frontY + lipY) / 2 + 0.006, (frontHalf + frame.door) / 2, 0.012),
        row(lipZ, lipY, frame.door, 0.008),
      ]),
      upper,
    ),
  )
  const faceDrop = 0.3
  const faceLean = 0.1
  const faceBottom: [number, number] = [lipY - faceDrop, lipZ + faceLean]
  group.add(
    new THREE.Mesh(
      sheet([row(lipZ, lipY, frame.door, 0.008), row(faceBottom[1], faceBottom[0], frame.door, 0)]),
      dash,
    ),
  )
  const roll = add(new THREE.CylinderGeometry(0.022, 0.022, frame.door * 2, 16), upper, [
    0,
    lipY - 0.008,
    lipZ + 0.006,
  ])
  roll.rotation.z = Math.PI / 2
  const faceAngle = Math.atan2(faceLean, faceDrop)
  const onFace = (x: number, drop: number, out = 0.004): Point => [
    x,
    lipY - drop + Math.sin(faceAngle) * out,
    lipZ + drop * Math.tan(faceAngle) + Math.cos(faceAngle) * out,
  ]
  const facing = (object: THREE.Object3D) => {
    object.rotation.x = -faceAngle
    return object
  }
  facing(box([frame.door * 2 - 0.06, 0.024, 0.01], onFace(0, 0.06, 0.005), accent ?? parts.paint))

  const gauges: { dial: Dial; kind: GaugePlacement['kind'] }[] = []
  const readouts: { show: (text: string) => void; shows: 'speed' | 'gear' }[] = []
  let bar: ReturnType<typeof createBarGauge> | null = null
  const placeDial = (
    placement: GaugePlacement,
    parent: THREE.Object3D,
    theme: InstrumentMaterials,
  ) => {
    const dial = createDial(
      {
        kind: placement.kind,
        radius: placement.radius,
        maximum:
          placement.kind === 'speed'
            ? parts.speedMaximum
            : placement.kind === 'revs'
              ? parts.revsMaximum
              : 1,
        redline: parts.redline,
        ...(placement.legend ? { legend: placement.legend } : {}),
        ...(placement.branded ? { brand: style.marque } : {}),
      },
      theme,
      parts.raster,
    )
    dial.group.position.set(placement.x, placement.y, 0.004)
    parent.add(dial.group)
    animated.push(dial.needle, ...(dial.overlay ? [dial.overlay] : []))
    gauges.push({ dial, kind: placement.kind })
  }

  const cluster = style.cluster
  const hooded = cluster.hood > 0
  const clusterCentre: Point = hooded
    ? [eye.x, lipY + cluster.height * 0.42, lipZ - 0.06]
    : [eye.x, lipY - cluster.height / 2 - 0.012, lipZ + 0.015]
  const binnacle = new THREE.Group()
  binnacle.position.set(...clusterCentre)
  binnacle.rotation.x = hooded
    ? -Math.atan2(eye.y - clusterCentre[1], eye.z - clusterCentre[2])
    : -faceAngle
  group.add(binnacle)
  box([cluster.width, cluster.height, 0.012], [0, 0, -0.006], black, binnacle)
  if (hooded) {
    box([cluster.width + 0.04, cluster.height + 0.03, 0.1], [0, 0, -0.06], dash, binnacle)
    const radius = cluster.width / 2 + 0.02
    const hood = add(
      new THREE.CylinderGeometry(radius, radius, 0.13, 32, 1, true, Math.PI / 2, Math.PI),
      upper,
      [0, cluster.height / 2 - 0.01, -0.035],
      binnacle,
    )
    hood.rotation.x = Math.PI / 2
    hood.scale.set(1, 1, (cluster.hood + 0.01) / radius)
    hood.position.y = cluster.height / 2 - 0.012
  } else
    box(
      [cluster.width + 0.02, cluster.height + 0.02, 0.008],
      [0, 0, -0.01],
      accent ?? metal,
      binnacle,
    )
  for (const placement of cluster.dials) placeDial(placement, binnacle, theme)
  for (const placement of cluster.readouts ?? []) {
    const readout = createReadout(placement.digits, placement.height, theme)
    readout.group.position.set(placement.x, placement.y, 0.012)
    binnacle.add(readout.group)
    animated.push(readout.group)
    readouts.push({ show: readout.show, shows: placement.shows })
  }
  if (cluster.bar) {
    bar = createBarGauge(
      cluster.bar.width,
      cluster.bar.height,
      parts.redline / parts.revsMaximum,
      theme,
    )
    bar.group.position.set(cluster.bar.x, cluster.bar.y, 0.004)
    binnacle.add(bar.group)
    animated.push(bar.group)
  }
  if (style.centre) {
    const centre = new THREE.Group()
    centre.position.set(...onFace(0, 0.17, 0.004))
    facing(centre)
    group.add(centre)
    box([0.24, 0.085, 0.01], [0, 0, -0.004], accent ?? metal, centre)
    for (const placement of style.centre) placeDial(placement, centre, theme)
  }

  const vent = (x: number, drop: number) => {
    const holder = new THREE.Group()
    holder.position.set(...onFace(x, drop, 0.006))
    facing(holder)
    group.add(holder)
    if (style.vents === 'round') {
      add(new THREE.TorusGeometry(0.03, 0.004, 8, 28), satin, [0, 0, 0], holder)
      add(new THREE.CircleGeometry(0.029, 28), black, [0, 0, -0.004], holder)
      box([0.05, 0.006, 0.008], [0, 0, 0.001], satin, holder)
    } else {
      box([0.13, 0.045, 0.012], [0, 0, -0.004], black, holder)
      for (let slat = 0; slat < 4; slat++)
        box([0.12, 0.004, 0.01], [0, -0.016 + slat * 0.011, 0.003], satin, holder)
    }
  }
  const outer = Math.min(frame.door - 0.1, Math.abs(eye.x) + 0.27)
  vent(-outer, 0.16)
  vent(outer, 0.16)
  vent(-0.07, style.centre ? 0.27 : 0.16)
  vent(0.07, style.centre ? 0.27 : 0.16)
  const stack = new THREE.Group()
  stack.position.set(...onFace(0, style.centre ? 0.33 : 0.27, 0.006))
  facing(stack)
  group.add(stack)
  if (style.stack === 'screen') {
    box([0.21, 0.13, 0.02], [0, 0, -0.006], black, stack)
    add(new THREE.PlaneGeometry(0.19, 0.11), theme.screen, [0, 0, 0.0045], stack)
    box([0.11, 0.006, 0.002], [-0.03, 0.03, 0.006], theme.lit, stack)
    box([0.06, 0.006, 0.002], [-0.055, 0.012, 0.006], theme.lit, stack)
  } else if (style.stack === 'radio') {
    box([0.19, 0.06, 0.016], [0, 0, -0.004], black, stack)
    box([0.08, 0.016, 0.002], [0, 0.006, 0.005], theme.lit, stack)
    for (const side of [-1, 1]) {
      const knob = add(
        new THREE.CylinderGeometry(0.011, 0.012, 0.018, 16),
        metal,
        [side * 0.072, 0, 0.006],
        stack,
      )
      knob.rotation.x = Math.PI / 2
    }
  } else
    for (let i = 0; i < 5; i++) {
      const toggle = box([0.012, 0.03, 0.012], [-0.06 + i * 0.03, 0, 0.004], metal, stack)
      toggle.rotation.x = 0.4
    }

  const mount = new THREE.Group()
  mount.position.set(...wheelCentre)
  mount.rotation.x = -style.wheelTilt
  group.add(mount)
  const steering = createSteeringWheel(
    { ...wheel, ...(style.stitch ? { stitch: style.stitch } : {}) },
    black,
    metal,
  )
  mount.add(steering.group)
  materials.push(...steering.materials)
  animated.push(steering.group)
  const column = add(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 16), black, [0, 0, -0.18], mount)
  column.rotation.x = Math.PI / 2
  box([0.13, 0.1, 0.2], [0, -0.035, -0.17], dash, mount)
  for (const side of [-1, 1]) {
    const stalk = add(
      new THREE.CylinderGeometry(0.006, 0.008, 0.13, 8),
      black,
      [side * 0.11, -0.01, -0.1],
      mount,
    )
    stalk.rotation.z = side * (Math.PI / 2 - 0.25)
  }

  for (const side of [-1, 1]) {
    const foot: Point = [side * (base.half - 0.04), base.y + 0.01, base.z + 0.02]
    const head: Point = [side * (top.half - 0.05), top.y - 0.02, top.z + 0.03]
    if (frame.roof) beam(foot, head, 0.05, 0.04, pillar)
    else beam(foot, head, 0.03, 0.025, metal)
    const back = eye.z + 0.55
    const sill = side * (frame.door + 0.02)
    const card: Point = [side * frame.door, frame.belt - 0.22, (foot[2] + back) / 2]
    box([0.05, 0.42, back - foot[2]], card, door)
    box([0.12, 0.045, back - foot[2]], [sill, frame.belt, card[2]], door)
    if (style.stitch)
      for (const edge of [-0.035, 0.035])
        group.add(
          stitchLine(
            [
              new THREE.Vector3(sill + edge, frame.belt + 0.023, foot[2] + 0.05),
              new THREE.Vector3(sill + edge, frame.belt + 0.023, back - 0.05),
            ],
            thread,
          ),
        )
    if (style.ambient)
      box(
        [0.006, 0.006, back - foot[2] - 0.1],
        [sill - side * 0.062, frame.belt - 0.035, card[2]],
        ambience,
      )
    const sail = new THREE.Mesh(
      sheet([
        [foot, [sill, frame.belt + 0.02, foot[2] + 0.02]],
        [
          [side * (base.half - 0.03), base.y + 0.13, base.z + 0.08],
          [sill, frame.belt + 0.03, foot[2] + 0.2],
        ],
      ]),
      black,
    )
    group.add(sail)
    const housing = new THREE.Group()
    housing.name = side > 0 ? 'wing-mirror-right' : 'wing-mirror-left'
    animated.push(housing)
    housing.position.set(side * (base.half + 0.15), base.y + 0.09, base.z + 0.17)
    housing.rotation.y =
      Math.atan2(eye.x - housing.position.x, eye.z - housing.position.z) * 0.5 + side * 0.085
    housing.rotation.x =
      -0.5 * Math.atan2(eye.y - housing.position.y, eye.z - housing.position.z) + 0.038
    group.add(housing)
    add(new RoundedBoxGeometry(0.19, 0.11, 0.07, 4, 0.034), parts.paint, [0, 0, 0], housing)
    const [width, height, depth] = wingMirror.backing
    add(
      new RoundedBoxGeometry(width, height, depth, 2, 0.004),
      black,
      [0, 0, wingMirror.seat],
      housing,
    )
    add(
      doorGlassPane(...wingMirror.glass),
      mirror,
      [0, 0, wingMirror.seat + depth / 2 + doorGlass.gap],
      housing,
    )
    beam(
      [side * (base.half - 0.01), base.y + 0.07, base.z + 0.1],
      [side * (base.half + 0.07), base.y + 0.08, base.z + 0.15],
      0.035,
      0.025,
      black,
    )
    if (frame.roof) {
      const rail: Point = [side * (top.half - 0.03), top.y - 0.03, (head[2] + back) / 2]
      box([0.06, 0.05, back - head[2]], rail, roof)
      group.add(
        new THREE.Mesh(
          sheet([
            [foot, head],
            [
              [sill, frame.belt + 0.02, back],
              [side * (top.half - 0.03), top.y - 0.05, back],
            ],
          ]),
          tint,
        ),
      )
    }
  }
  const slope = new THREE.Vector2(top.y - base.y, top.z - base.z).normalize()
  const cowl = (drop: number): Point[] =>
    [1, -1].map(
      (side): Point => [side * base.half, base.y - slope.x * drop, base.z - slope.y * drop],
    )
  add(sheet([cowl(0), cowl(cowlDrop)]), black)
  if (frame.roof) {
    beam(
      [-top.half + 0.03, top.y - 0.016, top.z + 0.04],
      [top.half - 0.03, top.y - 0.016, top.z + 0.04],
      0.038,
      0.05,
      roof,
    )
    const ceiling = add(new THREE.PlaneGeometry(top.half * 2, eye.z + 0.6 - top.z), roof, [
      0,
      top.y - 0.012,
      (top.z + eye.z + 0.6) / 2,
    ])
    ceiling.rotation.x = Math.PI / 2
    for (const side of [-1, 1]) {
      box([0.34, 0.012, 0.15], [side * 0.34, top.y - 0.014, top.z + 0.18], roof)
    }
  } else beam([-top.half + 0.03, top.y, top.z], [top.half - 0.03, top.y, top.z], 0.03, 0.025, metal)
  const glassAt = (share: number): Point => [
    0,
    base.y + (top.y - base.y) * share,
    base.z + (top.z - base.z) * share,
  ]
  const foot = glassAt(frame.roof ? 0.76 : 0.97)
  const rear = new THREE.Group()
  const toward = Math.sign(eye.x) || -1
  rear.position.set(-toward * 0.03, foot[1] - 0.06, foot[2] + 0.045)
  rear.rotation.set(
    rearView.tilt - 0.5 * Math.atan2(eye.y - rear.position.y, eye.z - rear.position.z),
    0.5 * Math.atan2(eye.x - rear.position.x, eye.z - rear.position.z),
    0,
  )
  group.add(rear)
  add(new RoundedBoxGeometry(0.22, 0.062, 0.032, 4, 0.015), black, [0, 0, 0], rear)
  add(
    convexGlass(new THREE.PlaneGeometry(0.2, 0.047, 12, 4), rearView.curve),
    rearGlass,
    [0, 0, 0.0165],
    rear,
  )
  beam(foot, [-toward * 0.03, foot[1] - 0.045, foot[2] + 0.04], 0.016, 0.016, black)
  if (parts.bonnet) group.add(new THREE.Mesh(parts.bonnet, parts.paint))

  if (style.stitch) {
    const lip: THREE.Vector3[] = []
    for (let i = 0; i < columns; i++) {
      const u = (i / (columns - 1)) * 2 - 1
      lip.push(
        new THREE.Vector3(
          u * (frame.door - 0.03),
          lipY + 0.014 + 0.008 * (1 - u * u),
          lipZ + 0.016,
        ),
      )
    }
    group.add(stitchLine(lip, thread))
  }
  if (style.ambient)
    facing(box([frame.door * 2 - 0.12, 0.005, 0.005], onFace(0, 0.1, 0.008), ambience))
  if (style.cage) {
    const tube = (from: Point, to: Point) => {
      const a = new THREE.Vector3(...from),
        b = new THREE.Vector3(...to)
      const mesh = add(new THREE.CylinderGeometry(0.017, 0.017, a.distanceTo(b), 14), satin)
      mesh.position.copy(a).add(b).multiplyScalar(0.5)
      mesh.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
    }
    for (const side of [-1, 1]) {
      tube(
        [side * (base.half - 0.05), base.y - 0.01, base.z + 0.06],
        [side * (top.half - 0.06), top.y - 0.045, top.z + 0.06],
      )
      tube(
        [side * (top.half - 0.06), top.y - 0.045, top.z + 0.06],
        [side * (top.half - 0.06), top.y - 0.045, eye.z + 0.4],
      )
    }
    tube(
      [-(top.half - 0.06), top.y - 0.045, top.z + 0.06],
      [top.half - 0.06, top.y - 0.045, top.z + 0.06],
    )
  }
  const tunnelTop = eye.y - 0.56
  const tunnelFront = faceBottom[1]
  const tunnelBack = eye.z + 0.25
  box(
    [0.24, Math.max(0.1, tunnelTop - (eye.y - 0.95)), tunnelBack - tunnelFront],
    [0, (tunnelTop + eye.y - 0.95) / 2, (tunnelFront + tunnelBack) / 2],
    style.shifter === 'gated' || style.shifter === 'lever' ? door : dash,
  )
  const knob: Point = [0, tunnelTop + 0.01, eye.z - 0.12]
  if (style.shifter === 'gated') {
    box([0.11, 0.008, 0.15], knob, metal)
    for (const x of [-0.035, 0, 0.035])
      box([0.008, 0.01, 0.1], [x, knob[1] + 0.002, knob[2]], black)
    box([0.078, 0.01, 0.008], [0, knob[1] + 0.002, knob[2]], black)
  }
  if (style.shifter === 'selector') {
    box([0.07, 0.02, 0.1], knob, accent ?? metal)
    for (let i = 0; i < 4; i++)
      box([0.012, 0.008, 0.012], [0, knob[1] + 0.014, knob[2] - 0.036 + i * 0.024], metal)
  } else {
    const stick = add(
      new THREE.CylinderGeometry(0.007, 0.009, style.shifter === 'rugged' ? 0.22 : 0.15, 10),
      style.shifter === 'gated' ? metal : black,
      [knob[0], knob[1] + (style.shifter === 'rugged' ? 0.11 : 0.075), knob[2]],
    )
    stick.rotation.x = style.shifter === 'sequential' ? -0.2 : 0
    const ball = add(
      style.shifter === 'sequential'
        ? new THREE.CylinderGeometry(0.018, 0.018, 0.07, 14)
        : new THREE.SphereGeometry(style.shifter === 'rugged' ? 0.03 : 0.022, 18, 12),
      style.shifter === 'lever' && accent ? accent : black,
      [knob[0], knob[1] + (style.shifter === 'rugged' ? 0.23 : 0.16), knob[2]],
    )
    ball.rotation.x = 0.2
  }
  if (style.shifter !== 'rugged' && style.shifter !== 'lever')
    add(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 18), theme.warning, [
      0.12,
      tunnelTop + 0.01,
      eye.z - 0.32,
    ])
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh) return
    const material = object.material
    if (material instanceof THREE.MeshStandardMaterial && material.userData.tile)
      boxUv(object.geometry, material.userData.tile)
  })
  batchMeshes(steering.group)
  batchMeshes(group, animated)
  batchInstances(group, animated)
  const inset = cockpitGlass.inset
  const pane = new THREE.BufferGeometry()
  pane.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -base.half + inset,
        base.y,
        base.z,
        base.half - inset,
        base.y,
        base.z,
        top.half - inset,
        top.y,
        top.z,
        -top.half + inset,
        top.y,
        top.z,
      ],
      3,
    ),
  )
  pane.setIndex([0, 2, 1, 0, 3, 2])
  pane.computeVertexNormals()
  const glazing = cockpitGlazing()
  materials.push(glazing)
  const screen = new THREE.Mesh(pane, glazing)
  screen.name = 'cockpit-windscreen'
  screen.renderOrder = 2
  screen.raycast = () => {}
  group.add(screen)
  group.traverse((object) => {
    if (object instanceof THREE.Mesh) object.receiveShadow = true
  })
  for (const material of theme.materials)
    if (!materials.includes(material)) materials.push(material)
  return {
    group,
    materials,
    update(reading: CockpitReading) {
      for (const { dial, kind } of gauges)
        dial.update(
          kind === 'speed'
            ? reading.speed
            : kind === 'revs'
              ? reading.rpm
              : kind === 'fuel'
                ? 0.72
                : 0.48,
        )
      for (const readout of readouts)
        readout.show(
          readout.shows === 'speed'
            ? String(Math.round(Math.abs(reading.speed) * 3.6))
            : gearLabel(reading.gear),
        )
      bar?.update(reading.rpm / parts.revsMaximum)
      steering.group.rotation.z = reading.steering * steeringRatio
      theme.setNight(reading.night)
      for (const material of glowing)
        material.emissiveIntensity =
          (reading.night ? cabinGlow.night : cabinGlow.day) * (material.userData.glowShare ?? 1)
      ambience.emissiveIntensity = reading.night ? ambientGlow.night : ambientGlow.day
    },
  }
}
