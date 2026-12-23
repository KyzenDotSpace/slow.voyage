import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { createCarWheel } from './car-wheel'
import { DiscGlow } from './disc-glow'
import { Lamps } from './lamps'
import { shadowTwins } from './shadow-twins'

test('the headlamp beams keep one material through every change of effects level', () => {
  const lamps = new Lamps()
  lamps.fit(
    [
      [-0.6, 0.7, 2.1],
      [0.6, 0.7, 2.1],
    ],
    [],
  )
  const beamMaterial = () =>
    lamps.group.children.find(
      (child): child is THREE.Mesh =>
        child instanceof THREE.Mesh &&
        child.material instanceof THREE.ShaderMaterial &&
        'beamAim' in child.material.uniforms,
    )?.material
  lamps.setLevel('ultra')
  const first = beamMaterial()
  expect(first).toBeDefined()
  let disposed = 0
  ;(first as THREE.Material).addEventListener('dispose', () => disposed++)
  for (const level of ['high', 'off', 'ultra', 'high'] as const) lamps.setLevel(level)
  expect(beamMaterial()).toBe(first)
  expect(disposed).toBe(0)
  lamps.dispose()
  expect(disposed).toBe(1)
})

test('brake glow rings are fitted and shown for the warm-up, then hidden again', () => {
  const metal = new THREE.MeshStandardMaterial()
  const tyre = new THREE.MeshStandardMaterial()
  tyre.name = 'tyre'
  const spins = [-1, 1, -1, 1].map((side, index) => {
    const pivot = new THREE.Group()
    pivot.position.set(side * 0.8, 0.3, index < 2 ? 1.3 : -1.3)
    const spin = createCarWheel('touring', tyre, metal, metal)
    pivot.add(spin)
    return spin
  })
  const fronts = [{ front: true }, { front: true }, { front: false }, { front: false }]
  const glow = new DiscGlow()
  const rings = () => spins.map((spin) => spin.children.find((child) => child.name === 'disc-glow'))
  const restore = glow.warm(spins, fronts)
  expect(rings().every((ring) => ring?.visible)).toBe(true)
  expect(glow.front.color.getHex()).toBe(0)
  expect(glow.rear.color.getHex()).toBe(0)
  restore()
  expect(rings().every((ring) => ring?.visible === false)).toBe(true)
  glow.update(spins, fronts, 1.2, 'touring', () => 'vented')
  expect(rings().every((ring) => ring?.visible)).toBe(true)
})

test('shadow twins match the depth pass three draws for every part, cast now or later', () => {
  const root = new THREE.Group()
  const bone = new THREE.Bone()
  const geometry = new THREE.BoxGeometry()
  const coat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
  const skinned = new THREE.SkinnedMesh(geometry, coat)
  skinned.add(bone)
  skinned.bind(new THREE.Skeleton([bone]))
  skinned.castShadow = true
  const stones = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial(), 4)
  stones.castShadow = true
  const leaf = new THREE.MeshStandardMaterial({ alphaTest: 0.5, map: new THREE.Texture() })
  const crown = new THREE.Mesh(geometry, leaf)
  crown.castShadow = true
  const quiet = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial())
  root.add(skinned, stones, crown, quiet)
  const twins = shadowTwins(root).children as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshDepthMaterial
  >[]
  expect(twins.length).toBe(4)
  const [body, many, cut] = twins
  expect(body).toBeInstanceOf(THREE.SkinnedMesh)
  expect(body instanceof THREE.SkinnedMesh && body.skeleton).toBe(skinned.skeleton)
  expect(body?.material.side).toBe(THREE.DoubleSide)
  expect(many).toBeInstanceOf(THREE.InstancedMesh)
  expect(many?.material.side).toBe(THREE.BackSide)
  expect(cut?.material.alphaTest).toBe(0.5)
  expect(cut?.material.map).toBe(leaf.map)
  for (const twin of twins) expect(twin.material.depthPacking).toBe(THREE.BasicDepthPacking)
  expect((shadowTwins(root).children[1] as THREE.Mesh | undefined)?.material).toBe(many?.material)
})
