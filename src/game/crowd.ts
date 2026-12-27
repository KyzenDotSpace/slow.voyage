import * as THREE from 'three'
import { castShapes } from './far-cast'
import { sendFirst } from './send-first'
import { shadowLayer } from './shadow-layer'

export const crowdLayout = { tones: 8, rows: 8, most: 256 } as const

const poseReader = `
#ifdef USE_SKINNING
uniform mat4 bindMatrix;
uniform mat4 bindMatrixInverse;
uniform highp sampler2D boneTexture;
attribute float castSeat;
vec4 castTexel(int at) {
  return texelFetch(boneTexture, ivec2(at, int(castSeat + 0.5)), 0);
}
mat4 getBoneMatrix(const in float i) {
  int at = ${crowdLayout.tones} + int(i) * 4;
  return mat4(castTexel(at), castTexel(at + 1), castTexel(at + 2), castTexel(at + 3));
}
#endif
`

function swap(source: string, from: string, to: string) {
  if (!source.includes(from)) throw new Error(`Crowd shader lost ${from}`)
  return source.replace(from, to)
}

export function crowdMaterial(source: THREE.MeshStandardMaterial, parted: boolean) {
  const material = source.clone()
  material.onBeforeCompile = (shader) => {
    const head = parted ? 'attribute float castPart;\n' : ''
    const vertex = swap(
      swap(shader.vertexShader, '#include <skinning_pars_vertex>', poseReader),
      '#include <common>',
      `#include <common>\n${head}varying vec3 vCastTone;`,
    )
    shader.vertexShader = swap(
      vertex,
      '#include <begin_vertex>',
      `#include <begin_vertex>\nvCastTone = castTexel(${parted ? 'int(castPart)' : '0'}).rgb;`,
    )
    shader.fragmentShader = swap(
      swap(
        shader.fragmentShader,
        '#include <common>',
        '#include <common>\nvarying vec3 vCastTone;',
      ),
      'vec4 diffuseColor = vec4( diffuse, opacity );',
      'vec4 diffuseColor = vec4( vCastTone, opacity );',
    )
  }
  material.customProgramCacheKey = () => (parted ? 'cast-crowd-parts' : 'cast-crowd')
  return material
}

export function crowdDepth() {
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = swap(shader.vertexShader, '#include <skinning_pars_vertex>', poseReader)
  }
  material.customProgramCacheKey = () => 'cast-crowd-depth'
  return material
}

class Band {
  readonly mesh: THREE.SkinnedMesh<THREE.InstancedBufferGeometry>
  private seats = new THREE.InstancedBufferAttribute(new Float32Array(crowdLayout.most), 1)
  private count = 0
  private closest = Number.POSITIVE_INFINITY

  constructor(
    shape: THREE.BufferGeometry,
    material: THREE.Material,
    depth: THREE.Material,
    shadow: boolean,
  ) {
    const geometry = new THREE.InstancedBufferGeometry()
    for (const [name, attribute] of Object.entries(shape.attributes))
      geometry.setAttribute(name, attribute)
    geometry.setAttribute('castSeat', this.seats.setUsage(THREE.DynamicDrawUsage))
    geometry.setIndex(shape.index)
    this.mesh = new THREE.SkinnedMesh(geometry, material)
    this.mesh.name = shadow ? 'crowd-shadow' : 'crowd'
    this.mesh.frustumCulled = false
    this.mesh.boundingSphere = new THREE.Sphere()
    this.mesh.visible = false
    this.mesh.customDepthMaterial = depth
    if (shadow) {
      this.mesh.castShadow = true
      this.mesh.layers.set(shadowLayer)
    } else this.mesh.receiveShadow = true
  }

  begin() {
    this.count = 0
    this.closest = Number.POSITIVE_INFINITY
  }

  add(row: number, at: THREE.Vector3, distance: number) {
    if (this.count >= crowdLayout.most) return
    this.seats.array[this.count++] = row
    if (distance >= this.closest) return
    this.closest = distance
    this.mesh.position.copy(at)
  }

  end() {
    const { mesh, count, seats } = this
    mesh.visible = count > 0
    mesh.geometry.instanceCount = count
    sendFirst(seats, count)
  }
}

export class Crowd {
  readonly group = new THREE.Group()
  readonly skeleton = new THREE.Skeleton()
  readonly width: number
  readonly material: THREE.MeshStandardMaterial
  private bands: { seen: Band; shaded: Band }[] = []
  private data = new Float32Array(0)
  private rows = 0
  private whole = true
  settle = () => {}

  constructor(
    private source: THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>,
    private depth: THREE.Material,
  ) {
    this.width = crowdLayout.tones + source.skeleton.bones.length * 4
    this.material = crowdMaterial(source.material, source.geometry.hasAttribute('castPart'))
    this.skeleton.update = () => this.settle()
    this.reserve(crowdLayout.rows)
    this.band(0)
  }

  get texture() {
    return this.skeleton.boneTexture as THREE.DataTexture
  }

  private reserve(wanted: number) {
    if (wanted <= this.rows) return
    let rows = Math.max(crowdLayout.rows, this.rows)
    while (rows < wanted) rows *= 2
    const data = new Float32Array(this.width * rows * 4)
    data.set(this.data)
    this.data = data
    this.rows = rows
    this.whole = true
    this.skeleton.boneTexture?.dispose()
    const texture = new THREE.DataTexture(data, this.width, rows, THREE.RGBAFormat, THREE.FloatType)
    texture.onUpdate = () => {
      this.whole = false
    }
    texture.needsUpdate = true
    this.skeleton.boneTexture = texture
  }

  private band(step: number) {
    const known = this.bands[step]
    if (known) return known
    if (step > this.bands.length) this.band(step - 1)
    const { source, material, depth, skeleton, group } = this
    const shape = castShapes(source.geometry)[step]
    if (!shape) return null
    const pair = {
      seen: new Band(shape, material, depth, false),
      shaded: new Band(shape, material, depth, true),
    }
    for (const { mesh } of [pair.seen, pair.shaded]) {
      mesh.bind(skeleton, source.bindMatrix)
      group.add(mesh)
    }
    this.bands[step] = pair
    return pair
  }

  write(
    row: number,
    tones: readonly { color: THREE.Color }[],
    pose: (into: Float32Array, at: number) => void,
  ) {
    this.reserve(row + 1)
    const { data, width, texture } = this
    const start = row * width * 4
    for (const [index, { color }] of tones.entries()) color.toArray(data, start + index * 4)
    pose(data, start + crowdLayout.tones * 4)
    if (!this.whole) texture.addUpdateRange(start, width * 4)
    texture.needsUpdate = true
  }

  begin() {
    for (const { seen, shaded } of this.bands) {
      seen.begin()
      shaded.begin()
    }
  }

  add(
    row: number,
    step: number,
    at: THREE.Vector3,
    distance: number,
    seen: boolean,
    shaded: boolean,
  ) {
    const band = this.band(step) ?? this.band(0)
    if (seen) band?.seen.add(row, at, distance)
    if (shaded) band?.shaded.add(row, at, distance)
  }

  end() {
    for (const { seen, shaded } of this.bands) {
      seen.end()
      shaded.end()
    }
  }

  dispose() {
    this.group.removeFromParent()
    for (const { seen, shaded } of this.bands)
      for (const { mesh } of [seen, shaded]) mesh.geometry.dispose()
    this.material.dispose()
    this.skeleton.dispose()
  }
}
