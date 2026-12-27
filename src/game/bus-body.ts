import * as THREE from 'three'
import { busLayout } from './bus-layout'
import { carSurface } from './car-body'
import { aimDoorGlass, doorGlassPane } from './door-glass'
import { doorEye } from './driver-eye'
import { vehicleMetrics } from './vehicles'

interface BusMaterials {
  paint: THREE.Material
  glass: THREE.Material
  trim: THREE.Material
  metal: THREE.Material
  mirror: THREE.Material
  well: THREE.Material
  brake: THREE.Material
  lights: THREE.Material
  plate: THREE.Material
}

const frontProfile = [
  [0.22, -4.33],
  [0.45, -4.46],
  [0.92, -4.46],
  [2.7, -4.02],
  [2.77, -4],
] as const
const rearProfile = [
  [0.22, 4.7],
  [0.45, 4.84],
  [2.45, 4.84],
  [2.77, 4.74],
] as const

function depth(profile: readonly (readonly [number, number])[], y: number) {
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1],
      b = profile[i]
    if (a && b && y <= b[0])
      return THREE.MathUtils.lerp(
        a[1],
        b[1],
        THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1),
      )
  }
  return profile.at(-1)?.[1] ?? 0
}

export const busPillars = [-3.48, -2.15, -0.81, 0.53, 1.87, 3.21]

function keepBeyond(outline: [number, number][], cut: number, way: number) {
  return outline.flatMap((from, at): [number, number][] => {
    const to = outline[(at + 1) % outline.length] ?? from
    const here = (from[0] - cut) * way
    const next = (to[0] - cut) * way
    const kept: [number, number][] = here >= 0 ? [from] : []
    if (here * next < 0) kept.push([cut, from[1] + ((to[1] - from[1]) * here) / (here - next)])
    return kept
  })
}

export function windowBays(outline: [number, number][], pillars: readonly number[]) {
  const cuts = [Number.NEGATIVE_INFINITY, ...pillars, Number.POSITIVE_INFINITY]
  return cuts.slice(1).map((end, at) => {
    const start = cuts[at] ?? end
    const from = Number.isFinite(start) ? keepBeyond(outline, start, 1) : outline
    return Number.isFinite(end) ? keepBeyond(from, end, -1) : from
  })
}

export const busTail = { x: 0.91, y: 1.02, z: 4.86 } as const

export function createBusBody(materials: BusMaterials) {
  const group = new THREE.Group()
  const { paint, glass, trim, metal, mirror, well, brake, lights, plate } = materials
  const { halfWidth, archRadius } = busLayout
  const metrics = vehicleMetrics.bus
  const archCenter = metrics.wheelRadius + metrics.suspensionTravel
  const corner = 0.1
  const side = new THREE.Shape()
  side.moveTo(frontProfile[0][1] + corner, frontProfile[0][0])
  for (const [y, z] of frontProfile.slice(1)) side.lineTo(z + corner, y)
  for (const [y, z] of [...rearProfile].reverse()) side.lineTo(z - corner, y)
  for (const axle of [metrics.wheelbase / 2, -metrics.wheelbase / 2]) {
    side.lineTo(axle + archRadius, 0.22)
    side.lineTo(axle + archRadius, archCenter)
    side.absarc(axle, archCenter, archRadius, 0, Math.PI, false)
    side.lineTo(axle - archRadius, 0.22)
  }
  side.closePath()
  for (const sign of [-1, 1]) {
    const geometry = new THREE.ExtrudeGeometry(side, {
      depth: 0.07,
      steps: 1,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.003,
      bevelSegments: 2,
      curveSegments: 20,
    })
    geometry.translate(0, 0, -0.035)
    geometry.rotateY(-Math.PI / 2)
    geometry.translate(sign * (halfWidth - 0.035), 0, 0)
    group.add(new THREE.Mesh(geometry, paint))
    for (const axle of [-metrics.wheelbase / 2, metrics.wheelbase / 2]) {
      const liner = new THREE.Mesh(
        new THREE.CylinderGeometry(
          archRadius - 0.008,
          archRadius - 0.008,
          0.56,
          32,
          1,
          true,
          0,
          Math.PI,
        ),
        well,
      )
      liner.rotation.z = Math.PI / 2
      liner.position.set(sign * 0.88, archCenter, axle)
      group.add(liner)
      const wallShape = new THREE.Shape()
      wallShape.moveTo(-archRadius, 0.22)
      wallShape.lineTo(-archRadius, archCenter)
      wallShape.absarc(0, archCenter, archRadius, Math.PI, 0, true)
      wallShape.lineTo(archRadius, 0.22)
      wallShape.closePath()
      const wall = new THREE.Mesh(new THREE.ShapeGeometry(wallShape, 32), well)
      wall.rotation.y = (sign * Math.PI) / 2
      wall.position.set(sign * 0.6, 0, axle)
      group.add(wall)
      for (const end of [-1, 1]) {
        const z = axle + end * archRadius
        group.add(
          carSurface(
            [
              [sign * 0.6, 0.22, z],
              [sign * halfWidth, 0.22, z],
              [sign * halfWidth, archCenter, z],
              [sign * 0.6, archCenter, z],
            ],
            [0, 0, end],
            well,
          ),
        )
      }
    }
  }
  const end = (profile: readonly (readonly [number, number])[], direction: number) => {
    for (let i = 1; i < profile.length; i++) {
      const a = profile[i - 1],
        b = profile[i]
      if (!a || !b) continue
      const row = ([y, z]: readonly [number, number], sign: number): [number, number, number] => [
        sign * (halfWidth - corner),
        y,
        z,
      ]
      group.add(
        carSurface([row(a, -1), row(a, 1), row(b, 1), row(b, -1)], [0, 0, direction], paint),
      )
      for (const sign of [-1, 1])
        group.add(
          carSurface(
            [
              row(a, sign),
              [sign * halfWidth, a[0], a[1] - direction * corner],
              [sign * halfWidth, b[0], b[1] - direction * corner],
              row(b, sign),
            ],
            [sign, 0, direction],
            paint,
          ),
        )
    }
  }
  end(frontProfile, -1)
  end(rearProfile, 1)
  const roofRows = [
    [2.77, halfWidth, 4.74, -4],
    [2.89, 1.13, 4.65, -3.9],
    [busLayout.roof, 1, 4.5, -3.76],
  ] as const
  const ring = ([y, width, rear, front]: readonly [number, number, number, number]): [
    number,
    number,
    number,
  ][] => [
    [-width + corner, y, rear],
    [width - corner, y, rear],
    [width, y, rear - corner],
    [width, y, front + corner],
    [width - corner, y, front],
    [-width + corner, y, front],
    [-width, y, front + corner],
    [-width, y, rear - corner],
  ]
  for (let i = 1; i < roofRows.length; i++) {
    const a = roofRows[i - 1],
      b = roofRows[i]
    if (!a || !b) continue
    const lower = ring(a),
      upper = ring(b)
    for (let j = 0; j < 8; j++) {
      const n = (j + 1) % 8
      const p = lower[j],
        q = lower[n],
        r = upper[n],
        s = upper[j]
      if (p && q && r && s) group.add(carSurface([p, q, r, s], [p[0], 1, p[2]], paint))
    }
  }
  group.add(carSurface(ring(roofRows[2]), [0, 1, 0], paint))
  const frontPane = (
    left: number,
    right: number,
    low: number,
    high: number,
    material: THREE.Material,
    offset = 0.014,
  ) =>
    group.add(
      carSurface(
        [
          [left, low, depth(frontProfile, low) - offset],
          [right, low, depth(frontProfile, low) - offset],
          [right, high, depth(frontProfile, high) - offset],
          [left, high, depth(frontProfile, high) - offset],
        ],
        [0, 0, -1],
        material,
      ),
    )
  frontPane(-1.055, 1.055, 0.92, 2.72, trim)
  frontPane(-1.025, 1.025, 0.96, 2.68, glass, 0.022)
  const sidePane = (
    sign: number,
    points: [number, number][],
    material: THREE.Material,
    offset: number,
    opening: [number, number][] = [],
  ) => {
    const ring = (corners: [number, number][]) => corners.map(([z, y]) => new THREE.Vector2(z, y))
    const shape = new THREE.Shape(ring(points))
    if (opening.length) shape.holes.push(new THREE.Path(ring(opening)))
    const geometry = new THREE.ShapeGeometry(shape)
    geometry.rotateY(-Math.PI / 2)
    geometry.translate(sign * (halfWidth + offset), 0, 0)
    const index = geometry.index
    if (sign > 0 && index)
      for (let i = 0; i < index.count; i += 3) {
        const second = index.getX(i + 1)
        index.setX(i + 1, index.getX(i + 2))
        index.setX(i + 2, second)
      }
    geometry.computeVertexNormals()
    group.add(new THREE.Mesh(geometry, material))
  }
  const surround: [number, number][] = [
    [-4.34, 0.94],
    [-3.5, 0.9],
    [-3.07, 1.32],
    [-1.94, 1.74],
    [4.7, 1.74],
    [4.64, 2.73],
    [-3.9, 2.73],
  ]
  const window: [number, number][] = [
    [-4.29, 0.99],
    [-3.53, 0.95],
    [-3.1, 1.36],
    [-1.96, 1.78],
    [4.66, 1.78],
    [4.6, 2.69],
    [-3.88, 2.69],
  ]
  for (const sign of [-1, 1]) {
    sidePane(sign, surround, trim, 0.006, window)
    for (const bay of windowBays(window, busPillars)) {
      sidePane(sign, bay, trim, 0.006)
      sidePane(sign, bay, glass, 0.012)
    }
  }
  const rearWindowRows = [1.75, 2.45, 2.68]
  const rearWindowPoint = (y: number, sign: number): [number, number, number] => [
    sign * THREE.MathUtils.lerp(1.055, 1.025, (y - 1.75) / 0.93),
    y,
    depth(rearProfile, y) + 0.014,
  ]
  for (let i = 1; i < rearWindowRows.length; i++) {
    const low = rearWindowRows[i - 1],
      high = rearWindowRows[i]
    if (low === undefined || high === undefined) continue
    group.add(
      carSurface(
        [
          rearWindowPoint(low, -1),
          rearWindowPoint(low, 1),
          rearWindowPoint(high, 1),
          rearWindowPoint(high, -1),
        ],
        [0, 0, 1],
        glass,
      ),
    )
  }
  const box = (
    size: [number, number, number],
    position: [number, number, number],
    material: THREE.Material,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
    mesh.position.set(...position)
    group.add(mesh)
    return mesh
  }
  for (const sign of [-1, 1]) {
    for (const z of busPillars) {
      const sill = z === -3.48 ? 1.02 : z === -2.15 ? 1.68 : 1.74
      box([0.045, 2.73 - sill, 0.075], [sign * (halfWidth + 0.019), (2.73 + sill) / 2, z], trim)
    }
    box([0.026, 0.043, 8.38], [sign * (halfWidth + 0.019), 2.42, 0.35], trim)
    box([0.036, 0.06, 7.4], [sign * (halfWidth + 0.018), 1.63, 0.94], metal)
    for (const z of [-1.52, 0, 1.52]) {
      box([0.018, 0.91, 0.014], [sign * (halfWidth + 0.005), 0.87, z], trim)
      box([0.028, 0.044, 0.19], [sign * (halfWidth + 0.017), 1.21, z + 0.72], trim)
    }
    box([0.05, 0.045, 0.47], [sign * 1.09, 2.45, -4.22], trim)
    box([0.05, 0.45, 0.05], [sign * 1.09, 2.24, -4.44], trim)
    box([0.19, 0.4, 0.085], [sign * 1.12, 1.97, -4.44], trim)
    const pane = new THREE.Mesh<THREE.BufferGeometry>(doorGlassPane(0.16, 0.36), mirror)
    pane.position.set(sign * 1.12, 1.97, -4.395)
    pane.updateMatrixWorld()
    aimDoorGlass(pane, group, doorEye('bus', halfWidth))
    group.add(pane)
    const blade = box(
      [0.88, 0.024, 0.025],
      [sign * 0.52, 1.13, depth(frontProfile, 1.13) - 0.049],
      trim,
    )
    blade.rotation.x = -0.245
    const arm = box(
      [0.018, 0.29, 0.022],
      [sign * 0.64, 1.035, depth(frontProfile, 1.035) - 0.066],
      trim,
    )
    arm.rotation.set(0.243, 0, sign * 0.51)
    frontPane(sign * 0.51, sign * 0.99, 0.65, 0.85, trim, 0.027)
    frontPane(sign * 0.55, sign * 0.95, 0.69, 0.81, lights, 0.04)
    box([0.32, 0.32, 0.024], [sign * 0.91, 0.95, 4.845], trim)
    box([0.28, 0.12, 0.028], [sign * busTail.x, busTail.y, busTail.z], brake)
    box([0.28, 0.1, 0.028], [sign * 0.91, 0.87, 4.86], metal)
  }
  for (let i = 0; i < 8; i++) {
    box([1.37, 0.026, 0.045], [0, 1.07 + i * 0.064, 4.85], trim)
    if (i < 5) box([0.92, 0.024, 0.025], [0, 0.61 + i * 0.057, -4.47], trim)
  }
  box([0.62, 0.052, 0.03], [0, 2.72, 4.775], brake)
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.32, 24, 1, true), metal)
  pipe.rotation.x = Math.PI / 2
  pipe.position.set(-0.86, 0.235, 4.7)
  group.add(pipe)
  const bore = new THREE.Mesh(new THREE.CircleGeometry(0.059, 24), well)
  bore.position.set(-0.86, 0.235, 4.846)
  group.add(bore)
  box([2.13, 0.13, 0.06], [0, 0.45, -4.46], trim)
  box([2.13, 0.13, 0.06], [0, 0.45, 4.85], trim)
  box([0.42, 0.13, 0.028], [0, 0.75, 4.86], plate)
  box([1.9, 0.045, metrics.wheelbase - archRadius * 2], [0, 0.25, 0], trim)
  for (const [from, to] of [
    [-4.3, -metrics.wheelbase / 2 - archRadius],
    [metrics.wheelbase / 2 + archRadius, 4.67],
  ]) {
    if (from === undefined || to === undefined) continue
    box([1.9, 0.045, to - from], [0, 0.25, (from + to) / 2], trim)
  }
  return group
}
