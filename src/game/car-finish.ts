import * as THREE from 'three'
import { reflectSkyline, skylineShare } from './skyline'

export type FinishClass = 'metal' | 'trim' | 'cabin' | 'fitting'

interface Finish {
  roughness: number
  metalness: number
  gain: number
  floor: number
}

interface FinishRange {
  name: string
  from: number
  count: number
}

const standard = new THREE.MeshStandardMaterial()

export function plainFinish(material: THREE.Material): material is THREE.MeshStandardMaterial {
  if (!(material instanceof THREE.MeshStandardMaterial)) return false
  if (material instanceof THREE.MeshPhysicalMaterial) return false
  if (material.userData.sky === true || material.userData.glass === true) return false
  const maps = Object.values(material).some((value) => value instanceof THREE.Texture)
  return (
    !maps &&
    !material.transparent &&
    material.opacity === standard.opacity &&
    material.side === standard.side &&
    material.alphaTest === standard.alphaTest &&
    material.envMapIntensity === standard.envMapIntensity &&
    material.flatShading === standard.flatShading &&
    material.depthWrite === standard.depthWrite &&
    material.toneMapped === standard.toneMapped &&
    material.emissive.getHex() === 0
  )
}

export function finishClass(material: THREE.MeshStandardMaterial): FinishClass {
  const bright = material.metalness >= 0.5
  if (/interior|seat/i.test(material.name)) return bright ? 'fitting' : 'cabin'
  return bright || /^lens/.test(material.name) ? 'metal' : 'trim'
}

function finishOf(material: THREE.MeshStandardMaterial): Finish {
  const sky = skylineShare(material)
  return {
    roughness: material.roughness,
    metalness: material.metalness,
    gain: sky?.gain ?? 0,
    floor: sky?.floor ?? 0,
  }
}

function laySurface(geometry: THREE.BufferGeometry, finish: Finish) {
  const { count } = geometry.getAttribute('position')
  const surface = new Float32Array(count * 4)
  for (let at = 0; at < surface.length; at += 4) {
    surface[at] = finish.roughness
    surface[at + 1] = finish.metalness
    surface[at + 2] = finish.gain
    surface[at + 3] = finish.floor
  }
  geometry.setAttribute('surface', new THREE.BufferAttribute(surface, 4))
}

function whiten(geometry: THREE.BufferGeometry) {
  const { count } = geometry.getAttribute('position')
  const white = new Uint8Array(count * 4).fill(255)
  geometry.setAttribute('color', new THREE.BufferAttribute(white, 4, true))
}

const surfaced = new WeakSet<THREE.Material>()

export function readSurface(material: THREE.MeshStandardMaterial) {
  if (surfaced.has(material)) return
  surfaced.add(material)
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  const sky = skylineShare(material) !== null
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.vertexShader =
      `attribute vec4 surface;\nvarying vec4 vSurface;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvSurface = surface;',
      )
    shader.fragmentShader = `varying vec4 vSurface;\n${shader.fragmentShader}`.replace(
      'void main() {',
      `void main() {
float roughness = vSurface.x;
float metalness = vSurface.y;${
        sky ? '\nfloat skylineGain = vSurface.z;\nfloat skylineFloor = vSurface.w;' : ''
      }`,
    )
  }
  material.customProgramCacheKey = () => `${key}-surface`
}

function classMaterial(kind: FinishClass) {
  const bright = kind === 'metal' || kind === 'fitting'
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 1,
    metalness: bright ? 1 : 0,
  })
  material.name = kind === 'cabin' || kind === 'fitting' ? 'interior' : kind
  if (bright) reflectSkyline(material, 0, 0)
  readSurface(material)
  return material
}

export function finishRanges(mesh: THREE.Mesh, pattern: RegExp): FinishRange[] {
  const ranges = mesh.userData.finishes as FinishRange[] | undefined
  if (ranges) return ranges.filter((range) => pattern.test(range.name))
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  const match = materials.find((material) => pattern.test(material?.name ?? ''))
  const count = mesh.geometry.getAttribute('position')?.count ?? 0
  return match ? [{ name: match.name, from: 0, count }] : []
}

interface Piece {
  mesh: THREE.Mesh
  material: THREE.MeshStandardMaterial
}

function gather(pieces: readonly Piece[], frame: THREE.Object3D) {
  const inverse = frame.matrixWorld.clone().invert()
  const place = new THREE.Matrix4()
  const turn = new THREE.Matrix3()
  const point = new THREE.Vector3()
  const total = pieces.reduce(
    (sum, { mesh }) => sum + mesh.geometry.getAttribute('position').count,
    0,
  )
  const positions = new Float32Array(total * 3)
  const normals = new Float32Array(total * 3)
  const colors = new Float32Array(total * 4)
  const surfaces = new Float32Array(total * 4)
  const indices: number[] = []
  const ranges: FinishRange[] = []
  let from = 0
  for (const { mesh, material } of pieces) {
    const position = mesh.geometry.getAttribute('position')
    const normal = mesh.geometry.getAttribute('normal')
    const shade = material.vertexColors ? mesh.geometry.getAttribute('color') : null
    const index = mesh.geometry.getIndex()
    const { roughness, metalness, gain, floor } = finishOf(material)
    const { r, g, b } = material.color
    place.multiplyMatrices(inverse, mesh.matrixWorld)
    turn.getNormalMatrix(place)
    for (let at = 0; at < position.count; at++) {
      const to = from + at
      point
        .fromBufferAttribute(position, at)
        .applyMatrix4(place)
        .toArray(positions, to * 3)
      point
        .fromBufferAttribute(normal, at)
        .applyMatrix3(turn)
        .normalize()
        .toArray(normals, to * 3)
      colors.set(
        [r * (shade?.getX(at) ?? 1), g * (shade?.getY(at) ?? 1), b * (shade?.getZ(at) ?? 1), 1],
        to * 4,
      )
      surfaces.set([roughness, metalness, gain, floor], to * 4)
    }
    const corners = index?.count ?? position.count
    const flipped = place.determinant() < 0
    for (let at = 0; at < corners; at += 3)
      for (const step of flipped ? [0, 2, 1] : [0, 1, 2])
        indices.push(from + (index ? index.getX(at + step) : at + step))
    ranges.push({ name: material.name, from, count: position.count })
    from += position.count
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4))
  geometry.setAttribute('surface', new THREE.BufferAttribute(surfaces, 4))
  geometry.setIndex(indices)
  return { geometry, ranges }
}

export interface FinishPlan {
  frames: readonly THREE.Object3D[]
  separate: RegExp
  skip: ReadonlySet<THREE.Material>
}

export function mergeFinishes(root: THREE.Object3D, plan: FinishPlan) {
  root.updateMatrixWorld(true)
  const frames = new Set(plan.frames)
  const classes = new Map<FinishClass, THREE.MeshStandardMaterial>()
  const groups = new Map<
    string,
    { frame: THREE.Object3D; kind: FinishClass; casts: boolean; catches: boolean; pieces: Piece[] }
  >()
  const replaced = new Set<THREE.BufferGeometry>()
  const whitened = new Set<THREE.MeshStandardMaterial>()
  const visit = (node: THREE.Object3D, frame: THREE.Object3D) => {
    if (!node.visible && node !== root) return
    const own = frames.has(node) ? node : frame
    if (
      node instanceof THREE.Mesh &&
      !Array.isArray(node.material) &&
      !plan.skip.has(node.material) &&
      plainFinish(node.material) &&
      node.geometry.hasAttribute('normal') &&
      (!node.material.vertexColors || node.geometry.hasAttribute('color'))
    ) {
      const material: THREE.MeshStandardMaterial = node.material
      if (plan.separate.test(material.name)) {
        const geometry = node.geometry.clone()
        laySurface(geometry, finishOf(material))
        if (!material.vertexColors) whiten(geometry)
        whitened.add(material)
        replaced.add(node.geometry)
        node.geometry = geometry
        readSurface(material)
      } else {
        const kind = finishClass(material)
        const { castShadow: casts, receiveShadow: catches } = node
        const key = `${own.id} ${kind} ${casts} ${catches}`
        const group = groups.get(key) ?? { frame: own, kind, casts, catches, pieces: [] }
        group.pieces.push({ mesh: node, material })
        groups.set(key, group)
      }
    }
    for (const child of [...node.children]) visit(child, own)
  }
  visit(root, root)
  for (const material of whitened) material.vertexColors = true
  for (const { frame, kind, casts, catches, pieces } of groups.values()) {
    const { geometry, ranges } = gather(pieces, frame)
    const material = classes.get(kind) ?? classMaterial(kind)
    classes.set(kind, material)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = pieces.length === 1 ? (pieces[0]?.mesh.name ?? '') : `${kind}-finish`
    mesh.castShadow = casts
    mesh.receiveShadow = catches
    mesh.userData.finishes = ranges
    for (const { mesh: source } of pieces) {
      replaced.add(source.geometry)
      source.removeFromParent()
      for (const child of [...source.children]) frame.attach(child)
    }
    frame.add(mesh)
  }
  root.traverse((part) => {
    if (part instanceof THREE.Mesh) replaced.delete(part.geometry)
  })
  for (const geometry of replaced) geometry.dispose()
  return [...classes.values()]
}
