import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  Cast,
  CastBones,
  castGait,
  castLight,
  castPace,
  castPick,
  castShade,
  castSources,
  fuseParts,
  overRested,
  restClip,
  standing,
  stridePace,
} from './cast'
import type { Member, Placed } from './life'

test('cattle come as a cow and a bull and the elephant has a model of its own', () => {
  const cattle = castSources.filter((source) => source.kind === 'cow')
  expect(cattle.length).toBe(2)
  expect(new Set(cattle.map((source) => source.url)).size).toBe(2)
  expect(castSources.some((source) => source.kind === 'elephant')).toBe(true)
  const elephant = castSources.find((source) => source.kind === 'elephant')
  expect(elephant?.height ?? 0).toBeGreaterThan((cattle[0]?.height ?? 0) * 1.7)
  for (const source of castSources) expect(source.url).toMatch(/\.glb/)
  for (const source of cattle) {
    expect(source.glow ?? 1).toBeGreaterThan(1.2)
    expect(source.height).toBeGreaterThan(1.7)
  }
})

test('a model without an idle clip stands in its rest pose', () => {
  const root = new THREE.Object3D()
  const hip = new THREE.Bone()
  hip.name = 'hip'
  hip.position.set(0, 1.2, 0)
  const knee = new THREE.Bone()
  knee.name = 'knee'
  knee.position.set(0, -0.6, 0.1)
  knee.quaternion.setFromEuler(new THREE.Euler(0.3, 0, 0))
  hip.add(knee)
  root.add(hip)
  const clip = restClip(root, 'Idle')
  expect(clip.name).toBe('Idle')
  expect(clip.tracks.length).toBe(6)
  knee.quaternion.identity()
  knee.position.set(0, 0, 0)
  const mixer = new THREE.AnimationMixer(root)
  mixer.clipAction(clip).play()
  mixer.update(0.5)
  expect(knee.position.y).toBeCloseTo(-0.6, 5)
  expect(knee.position.z).toBeCloseTo(0.1, 5)
  expect(new THREE.Euler().setFromQuaternion(knee.quaternion).x).toBeCloseTo(0.3, 5)
  expect(hip.position.y).toBeCloseTo(1.2, 5)
})

test('standing measures the height and the level of the feet, so a model with a low origin is lifted', () => {
  expect(standing(new THREE.Object3D())).toEqual({ height: 0, base: 0 })
  const root = new THREE.Object3D()
  const body = new THREE.Mesh(new THREE.BoxGeometry(1, 2.5, 1))
  body.position.y = 1.25
  root.add(body)
  expect(standing(root).height).toBeCloseTo(2.5, 5)
  expect(standing(root).base).toBeCloseTo(0, 5)
  body.position.y = 0.25
  expect(standing(root).height).toBeCloseTo(2.5, 5)
  expect(standing(root).base).toBeCloseTo(-1, 5)
})

test('herds are mostly cows with the odd bull, chosen the same way for the same animal', () => {
  const shares = castSources
    .filter((source) => source.kind === 'cow')
    .map((source) => source.share ?? 1)
  const counts = [0, 0]
  for (let animal = 0; animal < 400; animal++) {
    const pick = castPick(shares, animal * 0.0731 + 0.013)
    expect(castPick(shares, animal * 0.0731 + 0.013)).toBe(pick)
    counts[pick] = (counts[pick] ?? 0) + 1
  }
  expect(counts[0] ?? 0).toBeGreaterThan((counts[1] ?? 0) * 2)
  expect(counts[1] ?? 0).toBeGreaterThan(40)
  expect(castPick([1], 0.42)).toBe(0)
  expect(castPick([1, 1], 0)).toBe(0)
})

test('legs turn over at the rate the ground passes, and stop when the animal does', () => {
  const strides = { walk: 0.8, run: 4 }
  expect(castGait(0, 0.4, strides, true)).toBe(null)
  expect(castGait(castPace.still * 0.9, 0.4, strides, true)).toBe(null)
  expect(castGait(0.6, 0.02, strides, true)).toBe(null)
  expect(castGait(0.4, 0.4, strides, true)).toEqual({
    clip: 'Walk',
    rate: 0.5,
  })
  expect(castGait(1.2, 0.4, strides, true)?.clip).toBe('Walk')
  expect(castGait(1.2, 0.4, strides, true)?.rate).toBeCloseTo(1.5, 9)
  expect(castGait(3, 0.9, strides, true)).toEqual({ clip: 'Run', rate: 0.75 })
  expect(castGait(3, 0.9, strides, false)).toEqual({
    clip: 'Walk',
    rate: castPace.fastest,
  })
  expect(castGait(0.15, 0.4, strides, true)?.rate).toBe(castPace.slowest)
  for (const pace of [0.3, 0.7, 1.4, 2.1])
    expect((castGait(pace, 0.4, strides, false)?.rate ?? 0) * strides.walk).toBeCloseTo(pace, 9)
})

test('the ground speed of a walk clip is read from how its planted feet slide', () => {
  const root = new THREE.Object3D()
  const hip = new THREE.Bone()
  hip.name = 'hip'
  hip.position.set(0, 1, 0)
  root.add(hip)
  const period = 1.2
  const reach = 0.3
  const planted = 0.6
  const pace = (reach * 2) / (planted * period)
  const tracks: THREE.KeyframeTrack[] = []
  for (const [name, offset] of [
    ['footL', 0],
    ['footR', 0.5],
  ] as const) {
    const foot = new THREE.Bone()
    foot.name = name
    root.add(foot)
    const times: number[] = []
    const values: number[] = []
    for (let key = 0; key <= 120; key++) {
      const beat = (key / 120 + offset) % 1
      const swing = (beat - planted) / (1 - planted)
      times.push((key / 120) * period)
      values.push(
        name === 'footL' ? -0.2 : 0.2,
        beat < planted ? 0 : Math.sin(Math.PI * swing) * 0.2,
        beat < planted ? reach - (beat / planted) * reach * 2 : -reach + swing * reach * 2,
      )
    }
    tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, times, values))
  }
  const clip = new THREE.AnimationClip('Walk', period, tracks)
  expect(stridePace(root, clip)).toBeGreaterThan(pace * 0.88)
  expect(stridePace(root, clip)).toBeLessThan(pace * 1.12)
  expect(stridePace(root, restClip(root, 'Idle'))).toBe(0)
  expect(stridePace(new THREE.Object3D(), clip)).toBe(0)
})

test('animals and walkers darken with the canopy shade they stand in', () => {
  expect(castLight(0)).toBe(1)
  expect(castLight(0.34)).toBeCloseTo(1 - 0.34 * castShade.depth, 9)
  expect(castLight(0.34)).toBeLessThan(0.75)
  expect(castLight(1)).toBeGreaterThan(0.1)
  expect(castLight(2)).toBe(castLight(1))
  expect(castLight(-1)).toBe(1)
  expect(castLight(0.6)).toBeLessThan(castLight(0.3))
})

test('an actor nobody has needed for a minute is released, one at a time from the end', () => {
  expect(overRested(castPace.rest + 1, 5, 3)).toBe(true)
  expect(overRested(castPace.rest, 5, 3)).toBe(false)
  expect(overRested(castPace.rest * 4, 3, 3)).toBe(false)
  expect(castPace.rest).toBeGreaterThanOrEqual(1800)
})

test('a walker made of six coloured parts is drawn as one skinned mesh with the same colours', async () => {
  for (const name of ['man', 'woman']) {
    const data = await Bun.file(
      new URL(`../assets/models/${name}.glb`, import.meta.url),
    ).arrayBuffer()
    const file = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')
    const before: { name: string; color: number; vertices: number }[] = []
    file.scene.traverse((part) => {
      if (part instanceof THREE.SkinnedMesh)
        before.push({
          name: part.material.name,
          color: part.material.color.getHex(),
          vertices: part.geometry.attributes.position.count,
        })
    })
    expect(before.length).toBe(6)
    fuseParts(file.scene)
    const meshes: THREE.SkinnedMesh[] = []
    file.scene.traverse((part) => {
      if (part instanceof THREE.SkinnedMesh) meshes.push(part)
    })
    expect(meshes.length).toBe(1)
    const fused = meshes[0] as THREE.SkinnedMesh
    const parts = fused.geometry.getAttribute('castPart')
    expect(parts.count).toBe(before.reduce((sum, part) => sum + part.vertices, 0))
    const counts = before.map(() => 0)
    for (let index = 0; index < parts.count; index++) {
      const part = parts.getX(index)
      counts[part] = (counts[part] ?? 0) + 1
    }
    expect(counts).toEqual(before.map((part) => part.vertices))
    expect(fused.skeleton.bones.length).toBe(19)
    const shader = {
      uniforms: {} as Record<string, { value: THREE.Color[] }>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.physical.fragmentShader,
    }
    const material = fused.material as THREE.Material
    material.onBeforeCompile(shader as never, null as never)
    expect(shader.uniforms.castTones?.value.map((color) => color.getHex())).toEqual(
      before.map((part) => part.color),
    )
    expect(shader.fragmentShader).toContain('vec4( vCastTone, opacity )')
    expect(shader.vertexShader).toContain('vCastTone = castTones[int(castPart)]')
    expect(`${shader.vertexShader}${shader.fragmentShader}`).not.toContain('flat varying')
    const order = fused.geometry.getIndex()
    for (let corner = 0; order && corner < order.count; corner += 3) {
      const first = parts.getX(order.getX(corner))
      expect(parts.getX(order.getX(corner + 1))).toBe(first)
      expect(parts.getX(order.getX(corner + 2))).toBe(first)
    }
  }
})

test('models for company ahead are copied one a frame and stay unseen until they are placed', () => {
  const cast = new Cast()
  const template = (order: number, share: number) => ({
    scene: new THREE.Group().add(
      new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()),
    ),
    clips: [],
    scale: 1,
    reach: 1,
    pace: new Map(),
    base: 0,
    share,
    order,
  })
  Reflect.set(cast, 'templates', new Map([['cow', [template(0, 3), template(1, 1)]]]))
  Reflect.set(cast, 'requested', new Set(['cow']))
  const herd = Array.from({ length: 6 }, (_, index) => ({
    kind: 'cow',
    phase: index * 1.37,
    scale: 1,
    along: 0,
  })) as unknown as Member[]
  let frames = 0
  while (!cast.rehearse(herd)) {
    frames++
    expect(cast.group.children.length).toBe(frames)
  }
  expect(frames).toBe(herd.length)
  expect(cast.group.children.every((root) => !root.visible)).toBe(true)
  cast.begin()
  for (const member of herd)
    cast.place(
      {
        kind: 'cow',
        x: 0,
        y: 0,
        s: 0,
        yaw: 0,
        shade: 0,
        stride: 0,
        graze: 0,
        mood: 0,
        tip: 0,
        age: 0,
        pace: 0,
        member,
      } as Placed,
      1 / 60,
      200,
    )
  cast.end()
  expect(cast.group.children.length).toBe(herd.length)
  expect(cast.group.children.every((root) => root.visible)).toBe(true)
  expect(cast.rehearse(herd)).toBe(true)
})

test('the bones of everyone in view go out before the picture, and only when they moved', () => {
  const cast = new Cast()
  const bone = new THREE.Bone()
  const mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  mesh.bind(new THREE.Skeleton([bone]))
  const bones = new CastBones(mesh.skeleton)
  const root = new THREE.Group().add(bone, mesh)
  Reflect.get(cast, 'actors').set({}, [{ root, bones: [bones] }])
  const sent: THREE.Texture[] = []
  const renderer = { initTexture: (texture: THREE.Texture) => void sent.push(texture) }
  bone.position.x = 3
  root.updateMatrixWorld(true)
  root.visible = false
  cast.send(renderer)
  expect(sent.length).toBe(0)
  root.visible = true
  cast.send(renderer)
  cast.send(renderer)
  expect(sent).toEqual([mesh.skeleton.boneTexture as THREE.Texture])
  expect(mesh.skeleton.boneMatrices?.[12]).toBe(3)
  const { version } = sent[0] as THREE.Texture
  mesh.skeleton.update()
  expect(sent[0]?.version).toBe(version)
})
