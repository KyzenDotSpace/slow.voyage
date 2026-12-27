import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { Cast, poseBones } from './cast'
import { Crowd, crowdDepth, crowdLayout, crowdMaterial } from './crowd'
import type { Member, Placed } from './life'
import { shadowLayer } from './shadow-layer'

function body() {
  const bone = new THREE.Bone()
  bone.name = 'hip'
  const geometry = new THREE.BoxGeometry()
  const corners = geometry.getAttribute('position').count
  geometry.setAttribute(
    'skinIndex',
    new THREE.BufferAttribute(new Uint16Array(corners * 4).fill(0), 4),
  )
  geometry.setAttribute(
    'skinWeight',
    new THREE.BufferAttribute(new Float32Array(corners * 4).fill(0.25), 4),
  )
  const mesh = new THREE.SkinnedMesh(
    geometry,
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: 0x806040 }),
  )
  mesh.bind(new THREE.Skeleton([bone]))
  return new THREE.Group().add(bone, mesh)
}

function herd(count: number) {
  const cast = new Cast()
  const scene = body()
  const template = {
    scene,
    clips: [],
    scale: 1,
    reach: 2,
    pace: new Map(),
    base: 0,
    share: 1,
    order: 0,
  }
  Reflect.set(cast, 'templates', new Map([['cow', [template]]]))
  Reflect.set(cast, 'requested', new Set(['cow']))
  const members = Array.from({ length: count }, () => ({
    kind: 'cow',
    phase: 0,
    scale: 1,
    along: 0,
    tints: [],
  })) as unknown as Member[]
  const camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 2000)
  const sun = new THREE.DirectionalLight()
  sun.position.set(-60, 90, -40)
  const lens = sun.shadow.camera
  lens.left = lens.bottom = -75
  lens.right = lens.top = 75
  lens.far = 500
  lens.updateProjectionMatrix()
  sun.updateMatrixWorld()
  sun.target.updateMatrixWorld()
  sun.shadow.updateMatrices(sun)
  const sent: THREE.Texture[] = []
  const renderer = {
    initTexture(texture: THREE.Texture) {
      sent.push(texture)
      texture.onUpdate?.(texture)
      texture.clearUpdateRanges()
    },
  }
  const frame = (at: (index: number) => { x: number; s: number; shade?: number }, near = 20) => {
    cast.begin()
    for (const [index, member] of members.entries())
      cast.place(
        {
          kind: 'cow',
          y: 0,
          yaw: 0,
          shade: 0,
          stride: 0,
          graze: 0,
          mood: 0,
          tip: 0,
          age: 0,
          pace: 0,
          member,
          ...at(index),
        } as Placed,
        1 / 60,
        near,
      )
    cast.end()
    cast.cull(camera, sun)
    cast.group.updateMatrixWorld()
    sent.length = 0
    cast.send(renderer)
  }
  const drawn = (name: string) =>
    cast.crowded.flatMap(({ children }) =>
      (children as THREE.SkinnedMesh<THREE.InstancedBufferGeometry>[]).filter(
        (mesh) => mesh.visible && mesh.name === name,
      ),
    )
  return { cast, frame, drawn, sent, template }
}

const rowOf = (mesh: THREE.SkinnedMesh, row: number) => {
  const { data, width } = (mesh.skeleton.boneTexture as THREE.DataTexture).image as {
    data: Float32Array
    width: number
  }
  return [...data.subarray(row * width * 4, (row + 1) * width * 4)]
}

test('a whole herd is one draw in the picture and one in the shadow map', () => {
  const { frame, drawn } = herd(20)
  frame((index) => ({ x: index % 5, s: 12 + index }))
  const [seen, ...others] = drawn('crowd')
  expect(others.length).toBe(0)
  expect(seen?.geometry.instanceCount).toBe(20)
  expect(seen?.receiveShadow).toBe(true)
  expect(seen?.castShadow).toBe(false)
  expect(seen?.layers.mask).toBe(1)
  expect(seen?.boundingSphere?.center.toArray()).toEqual([0, 0, 0])
  expect(seen?.position.toArray()).toEqual([0, 0, -12])
  const [shaded, ...rest] = drawn('crowd-shadow')
  expect(rest.length).toBe(0)
  expect(shaded?.castShadow).toBe(true)
  expect(shaded?.layers.mask).toBe(1 << shadowLayer)
  const seats = [...(seen?.geometry.getAttribute('castSeat').array ?? [])].slice(0, 20)
  expect(seats).toEqual(Array.from({ length: 20 }, (_, index) => index))
})

test('nothing is drawn or sent for those out of view and no shadow is cast from afar', () => {
  const { frame, drawn, sent } = herd(4)
  frame(() => ({ x: 0, s: -900 }))
  expect(drawn('crowd').length).toBe(0)
  expect(drawn('crowd-shadow').length).toBe(0)
  expect(sent.length).toBe(0)
  frame(() => ({ x: 0, s: 30 }), 400)
  expect(drawn('crowd')[0]?.geometry.instanceCount).toBe(4)
  expect(drawn('crowd-shadow').length).toBe(0)
})

test('every row holds the bones of this very frame, also after an origin step', () => {
  const { cast, frame, drawn, sent } = herd(12)
  const world = new THREE.Group().add(cast.group)
  for (const [step, along] of [0, 0, 512].entries()) {
    world.position.z = along
    world.updateMatrixWorld()
    frame((index) => ({ x: index * 0.3 + step, s: 20 + step - along }))
    const [mesh] = drawn('crowd')
    if (!mesh) {
      expect(along).toBe(512)
      continue
    }
    const actors = [...Reflect.get(cast, 'actors').values()][0] as {
      skeleton: THREE.Skeleton
      root: THREE.Object3D
    }[]
    for (const [row, { skeleton, root }] of actors.entries()) {
      const wanted = new Float32Array(16)
      poseBones(skeleton, wanted, 0)
      expect(rowOf(mesh, row).slice(crowdLayout.tones * 4)).toEqual([...wanted])
      expect(wanted[12]).toBeCloseTo(root.position.x, 5)
      expect(wanted[14]).toBeCloseTo(root.position.z + along, 3)
    }
    expect(sent.length).toBe(1)
  }
})

test('an origin step writes everyone anew though nobody moved', () => {
  const { cast, frame, drawn } = herd(3)
  const world = new THREE.Group().add(cast.group)
  frame(() => ({ x: 1, s: 20 }))
  const [mesh] = drawn('crowd')
  const at = crowdLayout.tones * 4 + 14
  expect(rowOf(mesh as THREE.SkinnedMesh, 2)[at]).toBe(-20)
  world.position.z = 64
  world.updateMatrixWorld()
  cast.send({ initTexture() {} })
  for (const row of [0, 1, 2]) expect(rowOf(mesh as THREE.SkinnedMesh, row)[at]).toBe(44)
  expect((mesh as THREE.SkinnedMesh).matrixWorld.elements[14]).toBe(44)
})

test('shade reaches the row of the one in the shade alone', () => {
  const { frame, drawn } = herd(2)
  frame((index) => ({ x: index, s: 20, shade: index }))
  const [mesh] = drawn('crowd')
  const light = rowOf(mesh as THREE.SkinnedMesh, 0).slice(0, 3)
  const dark = rowOf(mesh as THREE.SkinnedMesh, 1).slice(0, 3)
  const color = new THREE.Color(0x806040).toArray()
  for (const channel of [0, 1, 2]) {
    expect(light[channel]).toBeCloseTo(color[channel] as number, 6)
    expect(dark[channel]).toBeCloseTo((color[channel] as number) * 0.15, 6)
  }
})

test('a growing crowd keeps the rows it has', () => {
  const mesh = body().children[1] as THREE.SkinnedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >
  const crowd = new Crowd(mesh, crowdDepth())
  const first = crowd.texture
  for (let row = 0; row < 40; row++)
    crowd.write(row, [], (into, at) => into.fill(row + 1, at, at + 16))
  expect(crowd.texture).not.toBe(first)
  expect(crowd.texture.image.height).toBe(64)
  const shown = crowd.group.children[0] as THREE.SkinnedMesh
  for (let row = 0; row < 40; row++)
    expect(rowOf(shown, row).slice(crowdLayout.tones * 4)).toEqual(Array(16).fill(row + 1))
  crowd.dispose()
})

test('the crowd shaders read pose and tone by seat and share one program for a kind of body', () => {
  const compiled = (material: THREE.Material, vertexShader: string, fragmentShader: string) => {
    const shader = { uniforms: {}, vertexShader, fragmentShader }
    material.onBeforeCompile(shader as never, null as never)
    return shader
  }
  const { standard, depth } = THREE.ShaderLib
  const source = new THREE.MeshStandardMaterial()
  for (const parted of [true, false]) {
    const material = crowdMaterial(source, parted)
    const { vertexShader, fragmentShader } = compiled(
      material,
      standard.vertexShader,
      standard.fragmentShader,
    )
    expect(vertexShader).toContain('attribute float castSeat')
    expect(vertexShader).not.toContain('#include <skinning_pars_vertex>')
    expect(vertexShader.includes('castPart')).toBe(parted)
    expect(vertexShader).not.toContain('flat')
    expect(fragmentShader).toContain('vec4( vCastTone, opacity )')
    expect(material.customProgramCacheKey()).toBe(
      crowdMaterial(source, parted).customProgramCacheKey(),
    )
  }
  expect(compiled(crowdDepth(), depth.vertexShader, depth.fragmentShader).vertexShader).toContain(
    'castSeat',
  )
})
