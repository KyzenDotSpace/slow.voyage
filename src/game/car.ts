import * as THREE from 'three'
import { type BodyLean, wheelDrop } from './body-lean'
import { createBonnet, noCabin } from './bonnet'
import { busTail, createBusBody } from './bus-body'
import { busLayout } from './bus-layout'
import { createBusWheel } from './bus-wheel'
import { type CarBody, wheelGeometry } from './car-bodies'
import { carEndNormal, carFrontDepth, carRearDepth, carSurface, createCarBody } from './car-body'
import { createCarCabin } from './car-cabin'
import { createCarWheel } from './car-wheel'
import { doorGlassMaterial } from './door-glass'
import { matte } from './matte'
import { batchMeshes } from './mesh-batch'
import { createPaint } from './paint'
import { subdividePlanarSurface } from './surface-subdivide'
import type { WheelState } from './suspension'
import { tireDimensions } from './tire-dimensions'
import { textured } from './trim'
import { vehicleMetrics } from './vehicles'
import type { Settings } from './world'

export class CarModel {
  group = new THREE.Group()
  lean?: BodyLean
  exterior = new THREE.Group()
  firstPerson: THREE.Group
  bonnet: ReturnType<typeof createBonnet>
  wheels: THREE.Group[] = []
  wheelPivots: THREE.Group[] = []
  materials: THREE.Material[] = []
  body: THREE.MeshStandardMaterial
  brake = new THREE.MeshStandardMaterial({
    color: '#260e0c',
    emissive: '#ff3424',
    emissiveIntensity: 0.02,
  })
  lights = new THREE.MeshStandardMaterial({
    color: '#a9b2ad',
    emissive: '#fff2cc',
    emissiveIntensity: 0.12,
  })
  exteriorVisible = true
  wheelbase: number
  wheelRadius: number
  wheelRadii: number[] = []
  headlightPositions: [number, number, number][]
  tailLightPositions?: [number, number, number][]
  cabinSteering: THREE.Object3D | undefined
  buildShell: (() => void) | null = null
  constructor(
    settings: Settings,
    software = false,
    body: CarBody | null = null,
    awaiting = false,
    outside = false,
  ) {
    const dimensions = vehicleMetrics[settings.vehicle]
    const geometry = wheelGeometry(settings.vehicle, body)
    this.wheelbase = dimensions.wheelbase
    this.wheelRadius = dimensions.wheelRadius
    this.body = createPaint(settings.color)
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#3a3f44',
      metalness: 0.2,
      roughness: 0.06,
      envMapIntensity: 1.3,
      side: THREE.DoubleSide,
    })
    glass.userData.glass = true
    matte(glass)
    const black = new THREE.MeshStandardMaterial({ color: '#222724', roughness: 0.7 })
    const upholstery = new THREE.MeshStandardMaterial({ color: '#463e34', roughness: 0.94 })
    upholstery.name = 'seat'
    const diffuser = new THREE.MeshStandardMaterial({ color: '#303432', roughness: 0.88 })
    const chrome = matte(
      new THREE.MeshStandardMaterial({
        color: '#bec5c0',
        metalness: 1,
        roughness: 0.16,
        envMapIntensity: 1.4,
      }),
    )
    const tire = new THREE.MeshStandardMaterial({ color: '#232422', roughness: 0.95 })
    tire.name = 'tyre'
    const wheelWell = new THREE.MeshStandardMaterial({
      color: '#151a18',
      roughness: 1,
      side: THREE.DoubleSide,
    })
    const plate = new THREE.MeshStandardMaterial({ color: '#edebdb', roughness: 0.5 })
    this.materials = [
      this.body,
      this.brake,
      this.lights,
      glass,
      black,
      upholstery,
      diffuser,
      chrome,
      tire,
      wheelWell,
      plate,
    ]
    const isBus = settings.vehicle === 'bus',
      isRoadster = settings.vehicle === 'roadster'
    this.headlightPositions = [-1, 1].map((side) =>
      isBus
        ? [side * busLayout.headlights.x, busLayout.headlights.y, busLayout.headlights.z]
        : [side * 0.553, 0.77, carFrontDepth(0.77, side * 0.553) - 0.025],
    )
    if (isBus)
      this.tailLightPositions = [-1, 1].map((side) => [side * busTail.x, busTail.y, busTail.z])
    const shell = () => {
      if (isBus) {
        const mirror = doorGlassMaterial()
        this.materials.push(mirror)
        this.exterior.add(
          createBusBody({
            paint: this.body,
            glass,
            trim: black,
            metal: chrome,
            mirror,
            well: wheelWell,
            brake: this.brake,
            lights: this.lights,
            plate,
          }),
        )
      } else {
        this.exterior.add(
          createCarBody(this.wheelbase, this.wheelRadius, this.body, black, wheelWell),
        )
        const cabin = createCarCabin(
          isRoadster,
          this.body,
          glass,
          black,
          upholstery,
          settings.rightHandDrive,
        )
        this.exterior.add(cabin)
        this.cabinSteering = cabin.getObjectByName('exterior-steering-wheel')
      }
      if (!isBus) {
        const rearSurface = (y: number, x: number) => carRearDepth(y, x, this.wheelbase)
        const endPanel = (
          points: [number, number][],
          material: THREE.Material,
          direction = 1,
          depth = 0.018,
        ) => {
          const mesh = carSurface(
            points.map(([x, y]) => [x, y, 0]),
            [0, 0, direction],
            material,
          )
          const geometry = subdividePlanarSurface(mesh.geometry, 0.065)
          mesh.geometry.dispose()
          const positions = geometry.getAttribute('position')
          for (let i = 0; i < positions.count; i++) {
            const x = positions.getX(i),
              y = positions.getY(i)
            positions.setZ(
              i,
              (direction > 0 ? rearSurface(y, x) : carFrontDepth(y, x)) + direction * depth,
            )
          }
          const normals = geometry.getAttribute('normal')
          const normal = new THREE.Vector3()
          for (let vertex = 0; vertex < positions.count; vertex++) {
            carEndNormal(
              positions.getY(vertex),
              positions.getX(vertex),
              this.wheelbase,
              direction,
              normal,
            )
            normals.setXYZ(vertex, normal.x, normal.y, normal.z)
          }
          mesh.geometry = geometry
          this.exterior.add(mesh)
        }
        {
          const rows = [
            [0.38, 0.56],
            [0.44, 0.68],
            [0.5, 0.705],
            [0.56, 0.71],
            [0.65, 0.62],
          ] as const
          const geometry = new THREE.BufferGeometry()
          const fractions = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]
          geometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(
              rows.flatMap(([y, width]) =>
                fractions.flatMap((fraction) => {
                  const x = width * fraction
                  return [x, y, rearSurface(y, x) + 0.014]
                }),
              ),
              3,
            ),
          )
          const indices: number[] = []
          for (let i = 0; i < rows.length - 1; i++) {
            for (let j = 0; j < fractions.length - 1; j++) {
              const n = i * fractions.length + j,
                next = n + fractions.length
              indices.push(n, n + 1, next, n + 1, next + 1, next)
            }
          }
          geometry.setIndex(indices)
          geometry.computeVertexNormals()
          this.exterior.add(new THREE.Mesh(geometry, diffuser))
        }
        endPanel(
          [
            [-0.65, 0.25],
            [0.65, 0.25],
            [0.56, 0.43],
            [-0.56, 0.43],
          ],
          black,
          -1,
        )
        for (const side of [-1, 1]) {
          endPanel(
            [
              [side * 0.29, 0.856],
              [side * 0.75, 0.856],
              [side * 0.72, 0.786],
              [side * 0.325, 0.786],
            ],
            black,
          )
          endPanel(
            [
              [side * 0.32, 0.839],
              [side * 0.728, 0.839],
              [side * 0.71, 0.814],
              [side * 0.335, 0.814],
            ],
            this.brake,
            1,
            0.021,
          )
          endPanel(
            [
              [side * 0.31, 0.815],
              [side * 0.73, 0.815],
              [side * 0.72, 0.763],
              [side * 0.33, 0.763],
            ],
            black,
            -1,
          )
          endPanel(
            [
              [side * 0.335, 0.802],
              [side * 0.708, 0.802],
              [side * 0.701, 0.773],
              [side * 0.346, 0.773],
            ],
            this.lights,
            -1,
            0.021,
          )
        }
      }
    }
    const axles = [geometry.wheelbase / 2, -geometry.wheelbase / 2]
    for (const [axle, z] of axles.entries())
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group(),
          spin = new THREE.Group()
        const radius = geometry.radius[1 - axle] ?? this.wheelRadius
        const track = geometry.track[1 - axle] ?? dimensions.trackWidth
        pivot.position.set(side * track * 0.5, radius, z)
        if (isBus) spin.position.x = -side * tireDimensions.bus.inset
        pivot.add(spin)
        this.wheels.push(spin)
        this.wheelPivots.push(pivot)
        this.wheelRadii.push(radius)
        this.exterior.add(pivot)
      }
    const shadows = (root: THREE.Object3D) =>
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow =
            o.material !== glass &&
            (Array.isArray(o.material) || !o.material.transparent) &&
            !textured(o.material)
          o.receiveShadow = true
        }
      })
    this.buildShell = () => {
      this.buildShell = null
      shell()
      for (const [index, spin] of this.wheels.entries()) {
        const made = isBus
          ? createBusWheel(index % 2 ? 1 : -1, tire, chrome, black)
          : createCarWheel(settings.vehicle, tire, chrome, black)
        spin.add(...made.children)
        batchMeshes(spin)
      }
      if (this.cabinSteering instanceof THREE.Group) batchMeshes(this.cabinSteering)
      batchMeshes(this.exterior, [
        ...this.wheelPivots,
        ...(this.cabinSteering ? [this.cabinSteering] : []),
      ])
      shadows(this.exterior)
    }
    if (!awaiting) this.buildShell()
    this.bonnet = outside ? noCabin() : createBonnet(settings, this.body, black, software)
    this.materials.push(...this.bonnet.materials)
    this.firstPerson = this.bonnet.group
    this.group.add(this.exterior, this.firstPerson)
    shadows(this.firstPerson)
  }
  setExteriorVisible(visible: boolean) {
    if (this.exteriorVisible === visible) return
    this.exteriorVisible = visible
    this.exterior.visible = visible
    this.firstPerson.visible = !visible
  }
  update(
    wheels: readonly WheelState[],
    braking: boolean,
    night: boolean,
    speed: number,
    rpm = 0,
    gear = 1,
  ) {
    const steering = wheels.find((wheel) => wheel.front)?.steering ?? 0
    this.bonnet.update({ speed, rpm, gear, steering, night })
    if (this.cabinSteering) this.cabinSteering.rotation.z = steering * 2.2
    for (let i = 0; i < wheels.length; i++) {
      const state = wheels[i],
        pivot = this.wheelPivots[i],
        wheel = this.wheels[i]
      if (!state || !pivot || !wheel) continue
      pivot.position.y =
        (this.wheelRadii[i] ?? this.wheelRadius) +
        state.offset +
        (this.lean ? wheelDrop(this.lean, pivot.position.z, pivot.position.x) : 0)
      pivot.rotation.y = state.steering
      wheel.rotation.x = state.rotation
    }
    this.brake.emissiveIntensity = braking ? 3 : night ? 0.8 : 0.02
    this.lights.emissiveIntensity = night ? 4 : 0.12
  }
  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose()
    })
    for (const m of this.materials) m.dispose()
  }
}
