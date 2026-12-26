import * as THREE from 'three'
import { unshaded } from './cinema'
import type { DriverEye } from './driver-eye'
import { convexGlass } from './motorcycle-cabin'
import { reflectSkyline, skylineGain, skylineShown } from './skyline'

export const doorGlass = {
  color: '#aab4bb',
  gap: 0.0005,
  curve: 2.25,
  view: [0.18, -0.07, 0.98],
  inboard: 0.35,
  columns: 12,
  rows: 6,
} as const

export const mirrorPicture = {
  live: 1.7,
  night: 2.2,
  resting: 1,
  gloom: 2.4,
  glimmer: 0.35,
  road: 0.36,
  dark: [0.001, 0.01],
} as const

const skylineLook = 'skylineSeen * skylineGlance * skylineStrength * skylineGain'

const mirrorLook = `diffuseColor.rgb * mix(skylineSeen, skylineHorizon * ${mirrorPicture.road.toFixed(2)}, smoothstep(0.0, 0.06, -skylineRise) * 0.8) * max(skylineGain, 1.0 - smoothstep(${mirrorPicture.dark[0].toFixed(3)}, ${mirrorPicture.dark[1].toFixed(3)}, max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b))))`

export function showMirror(
  material: THREE.MeshStandardMaterial,
  live: THREE.Texture | null,
  environment: THREE.Texture | null,
  dusk: number,
) {
  const { live: day, night, resting, gloom, glimmer } = mirrorPicture
  material.envMap = live ?? environment
  material.envMapIntensity = live ? THREE.MathUtils.lerp(day, night, dusk) : 0
  skylineGain(material, live ? glimmer * dusk : THREE.MathUtils.lerp(resting, gloom, dusk))
}

export function keepClear(material: THREE.Material) {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>\ngl_FragColor.a = ${unshaded.mark.toFixed(4)};`,
      )
      .replace(skylineShown, 'true')
      .replace(skylineLook, mirrorLook)
  }
  material.customProgramCacheKey = () => `${key}-clear-glass`
}

export function polishGlass(material: THREE.MeshStandardMaterial) {
  material.metalness = 1
  material.roughness = 0
  material.userData.sky = true
  reflectSkyline(material, mirrorPicture.resting, 1)
  keepClear(material)
  return material
}

export function doorGlassMaterial() {
  return polishGlass(new THREE.MeshStandardMaterial({ color: doorGlass.color }))
}

export function doorGlassPane(width: number, height: number) {
  return convexGlass(
    new THREE.PlaneGeometry(width, height, doorGlass.columns, doorGlass.rows),
    Math.max(width, height) * doorGlass.curve,
  )
}

export function aimDoorGlass(
  mesh: THREE.Mesh<THREE.BufferGeometry>,
  frame: THREE.Object3D,
  eye: Pick<DriverEye, 'x' | 'y' | 'z'>,
) {
  const geometry = mesh.geometry
  const position = geometry.getAttribute('position')
  const from = geometry.getAttribute('normal')
  if (!position || !from) return
  const toCar = frame.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
  const toMesh = new THREE.Matrix3().setFromMatrix4(toCar).transpose()
  const points = Array.from({ length: position.count }, (_, index) =>
    new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(toCar),
  )
  const normals = new Float32Array(position.count * 3)
  for (let index = 0; index < position.count; index++) {
    normals[index * 3] = from.getX(index)
    normals[index * 3 + 1] = from.getY(index)
    normals[index * 3 + 2] = from.getZ(index)
  }
  const box = new THREE.Box3()
  const middle = new THREE.Vector3()
  const size = new THREE.Vector3()
  const aim = new THREE.Vector3()
  const bulge = new THREE.Vector3()
  const [across, down, back] = doorGlass.view
  for (const side of [-1, 1]) {
    const own = (point: THREE.Vector3) => point.x * side > doorGlass.inboard
    box.setFromPoints(points.filter(own))
    if (box.isEmpty()) continue
    box.getCenter(middle)
    box.getSize(size)
    const curve = Math.max(size.x, size.y) * doorGlass.curve
    aim.set(0, 0, 1)
    if (middle.z < eye.z)
      aim
        .set(Math.abs(eye.x) * side, eye.y, eye.z)
        .sub(middle)
        .normalize()
        .add(bulge.set(across * side, down, back))
        .normalize()
    for (const [index, point] of points.entries()) {
      if (!own(point)) continue
      bulge
        .set((point.x - middle.x) / curve, (point.y - middle.y) / curve, 0)
        .add(aim)
        .normalize()
        .applyMatrix3(toMesh)
        .normalize()
        .toArray(normals, index * 3)
    }
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
}
