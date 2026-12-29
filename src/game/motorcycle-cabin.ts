import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { barGeometry, bikeCockpits } from './bike-cockpits'
import type { CockpitReading } from './car-cockpit'
import { gearLabel } from './car-cockpit'
import { doorGlassMaterial } from './door-glass'
import {
  createBarGauge,
  createDial,
  createInstrumentMaterials,
  createReadout,
  type Dial,
  instrumentPalettes,
  revsMaximum,
  speedMaximum,
  textGeometry,
} from './gauges'
import { matte } from './matte'
import { batchMeshes } from './mesh-batch'
import { bikes } from './motorcycles'
import type { Settings } from './world'

type Point = readonly [number, number, number]

const rake = 0.45
export const mirrorCurve = 0.22
const makerHeight = -0.53

export function convexGlass<T extends THREE.BufferGeometry>(geometry: T, curve = mirrorCurve) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const bulge = new THREE.Vector3()
  for (let index = 0; index < position.count; index++) {
    bulge.set(position.getX(index) / curve, position.getY(index) / curve, 1).normalize()
    normal.setXYZ(index, bulge.x, bulge.y, bulge.z)
  }
  normal.needsUpdate = true
  return geometry
}
const head = new THREE.Vector3(0, 0.92, -0.74)

export function createMotorcycleCabin(
  settings: Pick<Settings, 'bike'>,
  paint: THREE.Material,
  rasterInstruments = false,
) {
  const spec = bikes[settings.bike]
  const style = bikeCockpits[settings.bike]
  const bar = barGeometry[style.bars]
  const group = new THREE.Group()
  group.name = 'saddle'
  group.visible = false
  const theme = createInstrumentMaterials(instrumentPalettes[style.palette])
  const chrome = matte(
    new THREE.MeshStandardMaterial({
      color: '#d6dbdd',
      metalness: 1,
      roughness: 0.16,
    }),
  )
  const black = new THREE.MeshStandardMaterial({ color: '#111213', roughness: 0.55 })
  const satin = matte(
    new THREE.MeshStandardMaterial({
      color: '#8a9094',
      metalness: 0.6,
      roughness: 0.5,
    }),
  )
  const rubber = new THREE.MeshStandardMaterial({ color: '#191a1b', roughness: 0.95 })
  const mirror = doorGlassMaterial()
  const tint = matte(
    new THREE.MeshStandardMaterial({
      color: '#1b2328',
      roughness: 0.05,
      metalness: 0.3,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  const materials: THREE.Material[] = [
    chrome,
    satin,
    black,
    rubber,
    mirror,
    tint,
    ...theme.materials,
  ]
  const barMetal = bar.finish === 'chrome' ? chrome : black
  const yoke = new THREE.Group()
  yoke.position.copy(head)
  yoke.rotation.x = rake
  group.add(yoke)
  const turn = new THREE.Group()
  turn.name = 'handlebars'
  yoke.add(turn)
  const bars = new THREE.Group()
  turn.add(bars)
  yoke.updateMatrix()
  bars.applyMatrix4(yoke.matrix.clone().invert())
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    at: Point,
    parent: THREE.Object3D,
  ) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...at)
    parent.add(mesh)
    return mesh
  }
  const box = (size: Point, at: Point, material: THREE.Material, parent: THREE.Object3D) =>
    add(new RoundedBoxGeometry(...size, 2, Math.min(...size) * 0.3), material, at, parent)
  const up = new THREE.Vector3(0, 1, 0)
  const rod = (
    from: Point,
    to: Point,
    radius: number,
    material: THREE.Material,
    parent: THREE.Object3D,
  ) => {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to)
    const mesh = add(
      new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 12),
      material,
      [0, 0, 0],
      parent,
    )
    mesh.position.copy(a).add(b).multiplyScalar(0.5)
    mesh.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
    return mesh
  }

  const tank = add(
    new THREE.SphereGeometry(0.2, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
    paint,
    [0, 0.9, -0.36],
    group,
  )
  tank.scale.set(style.bars === 'cruiser' ? 1.05 : 0.92, 0.55, 1.55)
  const cap = add(
    new THREE.CylinderGeometry(0.032, 0.034, 0.012, 24),
    chrome,
    [0, 1.0, -0.46],
    group,
  )
  cap.rotation.x = -0.08
  const forkX = style.bars === 'clipon' ? 0.095 : 0.1
  const crown = bar.y - (style.bars === 'clipon' ? -0.03 : 0.06)
  for (const side of [-1, 1])
    rod([side * forkX, 0.7, head.z - 0.1], [side * forkX, crown, bar.z - 0.02], 0.022, satin, bars)
  box([forkX * 2 + 0.06, 0.018, 0.07], [0, crown - 0.03, bar.z - 0.03], black, bars)
  const ends: [THREE.Vector3, THREE.Vector3][] = []
  if (style.bars === 'clipon')
    for (const side of [-1, 1]) {
      const inner = new THREE.Vector3(side * forkX, bar.y, bar.z)
      const outer = new THREE.Vector3(side * bar.half, bar.y + bar.rise, bar.z + bar.sweep)
      rod(inner.toArray(), outer.toArray(), 0.012, barMetal, bars)
      ends.push([inner, outer])
    }
  else {
    const curve = new THREE.CatmullRomCurve3(
      [-1, -0.62, -0.18, 0.18, 0.62, 1].map(
        (u) =>
          new THREE.Vector3(
            u * bar.half,
            bar.y + bar.rise * Math.abs(u) ** 1.5,
            bar.z + bar.sweep * Math.abs(u) ** 2,
          ),
      ),
    )
    add(new THREE.TubeGeometry(curve, 48, 0.0115, 10, false), barMetal, [0, 0, 0], bars)
    for (const side of [-1, 1]) {
      const u = side < 0 ? 0 : 1
      const outer = curve.getPoint(u)
      const inner = curve.getPoint(u - side * 0.14)
      ends.push([inner, outer])
    }
    for (const side of [-1, 1])
      rod(
        [side * 0.05, crown - 0.03, bar.z - 0.01],
        [side * 0.05, bar.y, bar.z],
        0.014,
        barMetal,
        bars,
      )
  }
  for (const [index, [inner, outer]] of ends.entries()) {
    const side = index === 0 ? -1 : 1
    const along = outer.clone().sub(inner).normalize()
    const gripStart = outer.clone().addScaledVector(along, -0.125)
    rod(gripStart.toArray(), outer.toArray(), 0.0175, rubber, bars)
    rod(outer.toArray(), outer.clone().addScaledVector(along, 0.018).toArray(), 0.014, chrome, bars)
    const switches = gripStart.clone().addScaledVector(along, -0.03)
    box([0.05, 0.04, 0.045], switches.toArray(), black, bars)
    const lever = rod(
      switches
        .clone()
        .add(new THREE.Vector3(0, 0.005, -0.04))
        .toArray(),
      outer
        .clone()
        .add(new THREE.Vector3(side * -0.01, 0.0, -0.065))
        .toArray(),
      0.006,
      chrome,
      bars,
    )
    lever.name = 'lever'
    if (style.bars === 'adventure') {
      const guard = rod(
        outer
          .clone()
          .add(new THREE.Vector3(0, 0.01, -0.02))
          .toArray(),
        switches
          .clone()
          .add(new THREE.Vector3(0, 0.03, -0.11))
          .toArray(),
        0.018,
        black,
        bars,
      )
      guard.scale.set(2.2, 1, 0.6)
    }
    if (side > 0)
      box(
        [0.045, 0.035, 0.05],
        switches
          .clone()
          .add(new THREE.Vector3(-0.045, 0.03, 0))
          .toArray(),
        black,
        bars,
      )
    if (!style.fairing) {
      const stalkFoot = switches.clone().add(new THREE.Vector3(-side * 0.03, 0.02, 0))
      const stalkHead = stalkFoot.clone().add(new THREE.Vector3(side * 0.09, 0.17, -0.02))
      rod(stalkFoot.toArray(), stalkHead.toArray(), 0.006, barMetal, bars)
      const holder = new THREE.Group()
      holder.position.copy(stalkHead).add(new THREE.Vector3(0, 0.04, 0))
      holder.rotation.set(-0.15, side * -0.2, 0)
      bars.add(holder)
      if (bar.finish === 'chrome') {
        const shell = add(
          new THREE.CylinderGeometry(0.046, 0.046, 0.022, 28),
          barMetal,
          [0, 0, -0.012],
          holder,
        )
        shell.rotation.x = Math.PI / 2
        add(convexGlass(new THREE.CircleGeometry(0.041, 28)), mirror, [0, 0, 0.002], holder)
      } else {
        box([0.14, 0.07, 0.025], [0, 0, -0.012], black, holder)
        add(convexGlass(new THREE.PlaneGeometry(0.125, 0.058, 8, 4)), mirror, [0, 0, 0.002], holder)
      }
    }
  }

  const eye = new THREE.Vector3(0, bar.eye.y, bar.eye.z)
  const aimed = (holder: THREE.Object3D) => {
    holder.updateMatrixWorld(true)
    const world = new THREE.Vector3()
    holder.getWorldPosition(world)
    const toward = eye.clone().sub(world)
    holder.rotation.x = -Math.atan2(toward.y, toward.z)
    return holder
  }
  const dials: { dial: Dial; kind: 'speed' | 'revs' }[] = []
  const readouts: { show: (text: string) => void; shows: 'speed' | 'gear' }[] = []
  let tach: ReturnType<typeof createBarGauge> | null = null
  const arc: THREE.Mesh[] = []
  const arcColours: THREE.Material[] = []
  const speedTop = speedMaximum(spec.topSpeed / 3.6)
  const revsTop = revsMaximum(spec.profile.redline)
  const maker = spec.maker.toUpperCase()
  const placeDial = (kind: 'speed' | 'revs', radius: number, at: Point, parent: THREE.Object3D) => {
    const dial = createDial(
      {
        kind,
        radius,
        maximum: kind === 'speed' ? speedTop : revsTop,
        redline: spec.profile.redline,
        ...(kind === 'speed' ? { brand: maker, brandHeight: makerHeight } : {}),
      },
      theme,
      rasterInstruments,
    )
    dial.group.position.set(...at)
    parent.add(dial.group)
    const cup = add(
      new THREE.CylinderGeometry(radius * 1.08, radius * 0.9, 0.05, 32),
      bar.finish === 'chrome' || style.palette === 'heritage' || style.palette === 'classic'
        ? chrome
        : black,
      [at[0], at[1], at[2] - 0.027],
      parent,
    )
    cup.rotation.x = Math.PI / 2
    dials.push({ dial, kind })
  }
  const readout = (
    digits: number,
    height: number,
    at: Point,
    shows: 'speed' | 'gear',
    parent: THREE.Object3D,
  ) => {
    const display = createReadout(digits, height, theme)
    display.group.name = `${shows}-readout`
    display.group.position.set(...at)
    parent.add(display.group)
    readouts.push({ show: display.show, shows })
  }
  const clockSpot = new THREE.Vector3(0, bar.y + 0.075, bar.z - 0.05)
  const mountedOnBars = style.clocks !== 'tank' && !style.fairing
  const clocks = new THREE.Group()
  clocks.name = 'clocks'
  clocks.position.copy(clockSpot)
  ;(mountedOnBars ? bars : group).add(clocks)
  aimed(clocks)
  if (style.clocks === 'single') {
    placeDial('speed', 0.064, [0, 0, 0], clocks)
    if (style.nacelle) {
      const nacelle = add(
        new THREE.CylinderGeometry(0.085, 0.085, 0.16, 32, 1, true, Math.PI / 2, Math.PI),
        paint,
        [0, -0.012, -0.07],
        clocks,
      )
      nacelle.rotation.x = Math.PI / 2
      nacelle.scale.set(1, 1, 0.55)
      nacelle.rotation.z = Math.PI
      for (const side of [-1, 1]) {
        const pilot = add(
          new THREE.SphereGeometry(0.012, 12, 8),
          theme.lit,
          [side * 0.05, -0.065, -0.02],
          clocks,
        )
        pilot.scale.z = 0.6
      }
    }
  } else if (style.clocks === 'twin') {
    placeDial('speed', 0.052, [-0.062, 0, 0], clocks)
    placeDial('revs', 0.052, [0.062, 0, 0], clocks)
    box([0.06, 0.02, 0.02], [0, -0.01, -0.02], black, clocks)
  } else if (style.clocks === 'round-screen') {
    const radius = 0.066
    const bezel = add(
      new THREE.CylinderGeometry(radius * 1.12, radius * 1.02, 0.045, 40),
      black,
      [0, 0, -0.024],
      clocks,
    )
    bezel.rotation.x = Math.PI / 2
    add(new THREE.CircleGeometry(radius, 40), theme.screen, [0, 0, 0.0005], clocks)
    const count = 28
    for (let i = 0; i < count; i++) {
      const angle = -2.2 + (i / (count - 1)) * 4.4
      const red = i / (count - 1) >= spec.profile.redline / revsTop
      const segment = add(
        new THREE.BoxGeometry(0.004, 0.009, 0.001),
        red ? theme.warning : theme.lit,
        [Math.sin(angle) * radius * 0.86, Math.cos(angle) * radius * 0.86, 0.002],
        clocks,
      )
      segment.rotation.z = -angle
      arc.push(segment)
      arcColours.push(red ? theme.warning : theme.lit)
    }
    readout(3, 0.022, [0, 0.004, 0.002], 'speed', clocks)
    readout(1, 0.014, [0, -0.034, 0.002], 'gear', clocks)
    const brand = add(textGeometry(maker, 0.006), theme.markings, [0, 0.034, 0.002], clocks)
    brand.name = 'maker'
  } else if (style.clocks === 'screen') {
    box([0.17, 0.105, 0.035], [0, 0, -0.019], black, clocks)
    add(new THREE.PlaneGeometry(0.15, 0.085), theme.screen, [0, 0, 0.0005], clocks)
    tach = createBarGauge(0.13, 0.012, spec.profile.redline / revsTop, theme)
    tach.group.position.set(0, 0.028, 0.001)
    clocks.add(tach.group)
    readout(3, 0.026, [-0.02, -0.008, 0.002], 'speed', clocks)
    readout(1, 0.03, [0.05, -0.008, 0.002], 'gear', clocks)
    const brand = add(textGeometry(maker, 0.0065), theme.markings, [0, -0.047, 0.002], clocks)
    brand.name = 'maker'
  } else {
    clocks.position.set(0, 1.02, -0.3)
    clocks.rotation.set(-1.15, 0, 0)
    box([0.15, 0.24, 0.02], [0, -0.02, -0.012], chrome, clocks)
    placeDial('speed', 0.055, [0, 0.02, 0], clocks)
  }
  if (style.fairing) {
    box([0.46, 0.04, 0.2], [0, bar.y + 0.01, bar.z - 0.17], black, group)
    const screen = add(
      new THREE.SphereGeometry(
        0.3,
        32,
        12,
        Math.PI * 0.2,
        Math.PI * 0.6,
        Math.PI * 0.12,
        Math.PI * 0.22,
      ),
      tint,
      [0, bar.y - 0.04, bar.z - 0.08],
      group,
    )
    screen.rotation.set(Math.PI / 2 + 0.55, 0, Math.PI)
    screen.scale.set(1.05, 1, 1.2)
    for (const side of [-1, 1]) {
      const holder = new THREE.Group()
      holder.position.set(side * 0.3, bar.y + 0.04, bar.z - 0.16)
      holder.rotation.set(-0.1, side * -0.25, 0)
      group.add(holder)
      box([0.13, 0.065, 0.04], [0, 0, -0.02], paint, holder)
      add(convexGlass(new THREE.PlaneGeometry(0.115, 0.05, 8, 4)), mirror, [0, 0, 0.001], holder)
      rod(
        [side * 0.22, bar.y - 0.02, bar.z - 0.16],
        [side * 0.29, bar.y + 0.03, bar.z - 0.16],
        0.008,
        black,
        group,
      )
    }
  }
  const animated: THREE.Object3D[] = [turn, ...(mountedOnBars ? [] : [clocks])]
  batchMeshes(group, animated)
  group.traverse((object) => {
    if (object instanceof THREE.Mesh) object.receiveShadow = true
  })
  for (const material of theme.materials)
    if (!materials.includes(material)) materials.push(material)
  return {
    group,
    materials,
    update(reading: CockpitReading) {
      for (const { dial, kind } of dials)
        dial.update(kind === 'speed' ? reading.speed : reading.rpm)
      for (const display of readouts)
        display.show(
          display.shows === 'speed'
            ? String(Math.round(Math.abs(reading.speed) * 3.6))
            : gearLabel(reading.gear),
        )
      tach?.update(reading.rpm / revsTop)
      const lit = (reading.rpm / revsTop) * arc.length
      for (const [index, segment] of arc.entries())
        segment.material = index < lit ? (arcColours[index] ?? theme.lit) : theme.dim
      turn.rotation.y = reading.steering
      theme.setNight(reading.night)
    },
  }
}
