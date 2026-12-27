import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import bullUrl from '../assets/models/bull.glb?url'
import cattleUrl from '../assets/models/cattle.glb?url'
import deerUrl from '../assets/models/deer.glb?url'
import elephantUrl from '../assets/models/elephant.glb?url'
import horseUrl from '../assets/models/horse.glb?url'
import manUrl from '../assets/models/man.glb?url'
import sheepUrl from '../assets/models/sheep.glb?url'
import womanUrl from '../assets/models/woman.glb?url'
import { CastSight } from './cast-sight'
import type { Creature } from './creatures'
import { castShapes, castStep, leanSoon } from './far-cast'
import type { Member, Placed, Stage } from './life'
import { paced } from './paced'
import { shadowLayer } from './shadow-layer'
import { modelLoader } from './steady-load'

export const castSources: {
  kind: Creature
  url: string
  height: number
  glow?: number
  share?: number
}[] = [
  { kind: 'person', url: manUrl, height: 1.78 },
  { kind: 'person', url: womanUrl, height: 1.68 },
  { kind: 'cow', url: cattleUrl, height: 1.78, glow: 1.3, share: 3 },
  { kind: 'cow', url: bullUrl, height: 1.84, glow: 3.6, share: 1 },
  { kind: 'elephant', url: elephantUrl, height: 3.1, glow: 1.35 },
  { kind: 'horse', url: horseUrl, height: 1.85 },
  { kind: 'deer', url: deerUrl, height: 1.6 },
  { kind: 'sheep', url: sheepUrl, height: 0.95 },
]

const sources = castSources

export function castPick(shares: number[], phase: number) {
  const total = shares.reduce((sum, share) => sum + share, 0)
  let mark = ((((phase * 7.3) % 1) + 1) % 1) * total
  for (const [index, share] of shares.entries()) {
    if (mark < share) return index
    mark -= share
  }
  return Math.max(0, shares.length - 1)
}

export function restClip(root: THREE.Object3D, name: string) {
  const tracks: THREE.KeyframeTrack[] = []
  root.traverse((part) => {
    if (!(part instanceof THREE.Bone) || !part.name) return
    const { position, quaternion, scale } = part
    tracks.push(
      new THREE.VectorKeyframeTrack(
        `${part.name}.position`,
        [0, 1],
        [...position.toArray(), ...position.toArray()],
      ),
      new THREE.QuaternionKeyframeTrack(
        `${part.name}.quaternion`,
        [0, 1],
        [...quaternion.toArray(), ...quaternion.toArray()],
      ),
      new THREE.VectorKeyframeTrack(
        `${part.name}.scale`,
        [0, 1],
        [...scale.toArray(), ...scale.toArray()],
      ),
    )
  })
  return new THREE.AnimationClip(name, 1, tracks)
}

export function standing(root: THREE.Object3D) {
  const bounds = boundsOf(root)
  return bounds.isEmpty()
    ? { height: 0, base: 0 }
    : { height: bounds.max.y - bounds.min.y, base: bounds.min.y }
}

function boundsOf(root: THREE.Object3D) {
  root.updateMatrixWorld(true)
  const bounds = new THREE.Box3()
  root.traverse((part) => {
    if (part instanceof THREE.SkinnedMesh) {
      part.computeBoundingBox()
      if (part.boundingBox) bounds.union(part.boundingBox.clone().applyMatrix4(part.matrixWorld))
    } else if (part instanceof THREE.Mesh) bounds.expandByObject(part)
  })
  return bounds
}

export function stridePace(root: THREE.Object3D, clip: THREE.AnimationClip, samples = 48) {
  const bones: THREE.Bone[] = []
  root.traverse((part) => {
    if (part instanceof THREE.Bone) bones.push(part)
  })
  if (!bones.length || clip.duration <= 0) return 0
  const mixer = new THREE.AnimationMixer(root)
  const action = mixer.clipAction(clip)
  action.play()
  const paths: THREE.Vector3[][] = bones.map(() => [])
  for (let index = 0; index <= samples; index++) {
    mixer.setTime((clip.duration * index) / samples)
    root.updateMatrixWorld(true)
    for (const [bone, path] of paths.entries())
      path.push(new THREE.Vector3().setFromMatrixPosition((bones[bone] as THREE.Bone).matrixWorld))
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(root)
  root.updateMatrixWorld(true)
  let floor = Infinity
  let top = -Infinity
  for (const path of paths)
    for (const point of path) {
      floor = Math.min(floor, point.y)
      top = Math.max(top, point.y)
    }
  const tall = top - floor
  if (!(tall > 0)) return 0
  const paces: number[] = []
  const beat = clip.duration / samples
  const middle = (values: number[]) => {
    values.sort((a, b) => a - b)
    const half = values.length >> 1
    return values.length % 2
      ? (values[half] ?? 0)
      : ((values[half - 1] ?? 0) + (values[half] ?? 0)) / 2
  }
  for (const path of paths) {
    const heights = path.map((point) => point.y)
    const lowest = Math.min(...heights)
    const lift = Math.max(...heights) - lowest
    if (lowest > floor + tall * 0.08 || lift < tall * 0.01) continue
    const planted = (point: THREE.Vector3) => point.y <= lowest + lift * 0.3
    const slides: number[] = []
    for (let index = 1; index < path.length; index++) {
      const from = path[index - 1] as THREE.Vector3
      const to = path[index] as THREE.Vector3
      if (planted(from) && planted(to)) slides.push(Math.hypot(to.x - from.x, to.z - from.z) / beat)
    }
    const share = path.filter(planted).length / path.length
    const reach = Math.hypot(
      Math.max(...path.map((point) => point.x)) - Math.min(...path.map((point) => point.x)),
      Math.max(...path.map((point) => point.z)) - Math.min(...path.map((point) => point.z)),
    )
    if (share > 0) paces.push(reach / (share * clip.duration))
    if (slides.length) paces.push(middle(slides))
  }
  return paces.length ? middle(paces) : 0
}

const dyes: Record<string, number> = { Shirt: 0, Pants: 1, Skin: 2 }

const fusedParts = new WeakMap<THREE.Material, { names: string[]; tones: THREE.Color[] }>()

export function partsMaterial(source: THREE.MeshStandardMaterial, tones: THREE.Color[]) {
  const material = source.clone()
  material.onBeforeCompile = (shader) => {
    shader.uniforms.castTones = { value: tones }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute float castPart;\nuniform vec3 castTones[${tones.length}];\nvarying vec3 vCastTone;`,
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvCastTone = castTones[int(castPart)];',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCastTone;')
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec4 diffuseColor = vec4( vCastTone, opacity );',
      )
  }
  material.customProgramCacheKey = () => `cast-parts-${tones.length}`
  return material
}

export function fuseParts(scene: THREE.Object3D) {
  const holders: THREE.Object3D[] = []
  scene.traverse((part) => {
    if (
      part.children.length > 1 &&
      part.children.every(
        (child) =>
          child instanceof THREE.SkinnedMesh &&
          child.material instanceof THREE.MeshStandardMaterial &&
          child.skeleton === (part.children[0] as THREE.SkinnedMesh).skeleton,
      )
    )
      holders.push(part)
  })
  for (const holder of holders) {
    const parts = holder.children as THREE.SkinnedMesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >[]
    const first = parts[0]
    if (!first) continue
    const geometry = mergeGeometries(
      parts.map((part, index) => {
        const piece = part.geometry.clone()
        piece.setAttribute(
          'castPart',
          new THREE.BufferAttribute(
            new Float32Array(piece.attributes.position?.count ?? 0).fill(index),
            1,
          ),
        )
        return piece
      }),
    )
    if (!geometry) continue
    const tones = parts.map((part) => part.material.color.clone())
    const material = partsMaterial(first.material, tones)
    fusedParts.set(material, {
      names: parts.map((part) => part.material.name),
      tones,
    })
    const fused = new THREE.SkinnedMesh(geometry, material)
    fused.name = holder.name
    fused.castShadow = first.castShadow
    fused.receiveShadow = first.receiveShadow
    fused.frustumCulled = first.frustumCulled
    fused.bind(first.skeleton, first.bindMatrix)
    for (const part of parts) {
      part.geometry.dispose()
      part.material.dispose()
    }
    holder.clear()
    holder.add(fused)
  }
}
export const castPace = {
  walker: 1.25,
  grazer: 0.55,
  runner: 4.6,
  gallop: 6.5,
  blend: 0.35,
  shadows: 90,
  collapse: 1.7,
  detail: 60,
  still: 0.1,
  slowest: 0.3,
  fastest: 2.8,
  rest: 3600,
}

export function overRested(idle: number, held: number, used: number) {
  return held > used && idle > castPace.rest
}

export const castShade = { depth: 0.85, steps: 24 }

export function castLight(shade: number) {
  return 1 - Math.min(1, Math.max(0, shade)) * castShade.depth
}

export function castGait(
  pace: number,
  stride: number,
  strides: { walk: number; run: number },
  runs: boolean,
) {
  if (pace <= castPace.still || stride <= 0.08) return null
  const clip = runs && pace > Math.sqrt(strides.walk * strides.run) ? 'Run' : 'Walk'
  const natural = clip === 'Run' ? strides.run : strides.walk
  return {
    clip,
    rate: Math.max(castPace.slowest, Math.min(castPace.fastest, pace / natural)),
  } as const
}

interface Template {
  scene: THREE.Object3D
  clips: THREE.AnimationClip[]
  scale: number
  reach: number
  base: number
  order: number
  share: number
  pace: Map<string, number>
}

interface Tone {
  color: THREE.Color
  base: THREE.Color
}

interface Actor {
  root: THREE.Object3D
  mixer: THREE.AnimationMixer
  actions: Map<string, THREE.AnimationAction>
  playing: string
  member: unknown
  dyed: (Tone | undefined)[]
  tones: Tone[]
  shade: number
  owned: THREE.Material[]
  meshes: THREE.Mesh[]
  shapes: THREE.BufferGeometry[]
  step: number
  shaded: boolean
  owed: number
  idle: number
  bones: CastBones[]
  size: number
  posed: boolean
}

export const castReach = { swing: 1.5, spare: 0.5 }

export function reachOf(root: THREE.Object3D) {
  const corner = new THREE.Vector3()
  const box = new THREE.Box3()
  let far = 0
  root.updateMatrixWorld(true)
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    if (part instanceof THREE.SkinnedMesh) {
      part.computeBoundingBox()
      if (part.boundingBox) box.copy(part.boundingBox).applyMatrix4(part.matrixWorld)
    } else box.setFromObject(part)
    corner.set(
      Math.max(-box.min.x, box.max.x),
      Math.max(-box.min.y, box.max.y),
      Math.max(-box.min.z, box.max.z),
    )
    far = Math.max(far, corner.length())
  })
  return far * castReach.swing
}

export class CastBones {
  stale = true

  constructor(private skeleton: THREE.Skeleton) {
    skeleton.update = () => this.settle()
  }

  settle() {
    const { bones, boneInverses, boneMatrices, boneTexture } = this.skeleton
    if (!this.stale || !boneMatrices) return
    this.stale = false
    for (let index = 0; index < bones.length; index++) {
      const a = (bones[index] as THREE.Bone).matrixWorld.elements
      const b = (boneInverses[index] as THREE.Matrix4).elements
      const at = index * 16
      for (let row = 0; row < 4; row++) {
        const a1 = a[row] as number
        const a2 = a[row + 4] as number
        const a3 = a[row + 8] as number
        const a4 = a[row + 12] as number
        for (let column = 0; column < 16; column += 4)
          boneMatrices[at + column + row] =
            a1 * (b[column] as number) +
            a2 * (b[column + 1] as number) +
            a3 * (b[column + 2] as number) +
            a4 * (b[column + 3] as number)
      }
    }
    if (boneTexture) boneTexture.needsUpdate = true
  }

  send(renderer: Pick<THREE.WebGLRenderer, 'initTexture'>) {
    if (!this.stale) return
    this.settle()
    const { skeleton } = this
    if (!skeleton.boneTexture) skeleton.computeBoneTexture()
    if (skeleton.boneTexture) renderer.initTexture(skeleton.boneTexture)
  }
}

class CastGroup extends THREE.Group {
  settle: (force: boolean) => void = () => {}
  private along = Number.NaN

  override updateMatrixWorld() {
    this.updateMatrix()
    if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix)
    else this.matrixWorld.copy(this.matrix)
    this.matrixWorldNeedsUpdate = false
    const along = this.matrixWorld.elements[14] as number
    this.settle(along !== this.along)
    this.along = along
  }
}

export class Cast implements Stage {
  group = new CastGroup()
  private sight = new CastSight()
  private templates = new Map<Creature, Template[]>()
  private actors = new Map<Template, Actor[]>()
  private used = new Map<Template, number>()
  private disposed = false
  private beat = 0
  private requested = new Set<Creature>()
  warm?: (actor: THREE.Object3D) => void
  constructor() {
    this.group.settle = (force) => this.settle(force)
  }
  cull(camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight) {
    this.sight.aim(camera, sun)
    for (const [template, pool] of this.actors) {
      const used = this.used.get(template) ?? 0
      for (let index = 0; index < used; index++) {
        const actor = pool[index]
        if (!actor) continue
        const { root } = actor
        const reach = template.reach * actor.size + castReach.spare
        const seen = this.sight.sees(root.position, reach)
        root.visible = seen || (actor.shaded && this.sight.shades(root.position, reach))
        const mask = seen ? 1 : 1 << shadowLayer
        actor.step = castStep(root.position.distanceTo(camera.position), actor.step)
        for (const [each, mesh] of actor.meshes.entries()) {
          mesh.layers.mask = mask
          const full = actor.shapes[each] as THREE.BufferGeometry
          mesh.geometry = castShapes(full)[actor.step] ?? full
        }
      }
    }
  }
  send(renderer: Pick<THREE.WebGLRenderer, 'initTexture'>) {
    if (!this.group.visible) return
    for (const pool of this.actors.values())
      for (const actor of pool)
        if (actor.root.visible) for (const bones of actor.bones) bones.send(renderer)
  }
  private settle(force: boolean) {
    for (const pool of this.actors.values())
      for (const actor of pool) {
        if (force) actor.posed = false
        if (actor.posed || !actor.root.visible) continue
        actor.root.updateMatrixWorld(true)
        for (const bones of actor.bones) bones.stale = true
        actor.posed = true
      }
  }
  expect(kinds: Iterable<Creature>) {
    for (const kind of kinds) this.request(kind)
  }
  private request(kind: Creature) {
    if (this.requested.has(kind)) return
    this.requested.add(kind)
    for (const source of sources) if (source.kind === kind) this.load(source)
  }
  private load(source: (typeof sources)[number]) {
    modelLoader().load(source.url, (file) => {
      void paced(this.prepare(source, file))
    })
  }
  private *prepare(
    source: (typeof sources)[number],
    file: { scene: THREE.Group; animations: THREE.AnimationClip[] },
  ) {
    if (this.disposed) return
    const { scene, animations } = file
    const { height: tall, base } = standing(scene)
    yield
    const clips = animations.some((clip) => clip.name === 'Idle')
      ? animations
      : [...animations, restClip(scene, 'Idle')]
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return
      part.castShadow = true
      part.receiveShadow = true
      part.frustumCulled = false
      for (const material of Array.isArray(part.material) ? part.material : [part.material])
        if (material instanceof THREE.MeshStandardMaterial) {
          material.metalness = 0
          material.roughness = 0.88
          material.color.multiplyScalar(source.glow ?? 1)
        }
    })
    fuseParts(scene)
    yield
    const scale = tall > 0 ? source.height / tall : 1
    const span = Math.max(...boundsOf(scene).getSize(new THREE.Vector3()).toArray())
    const geometries: THREE.BufferGeometry[] = []
    scene.traverse((part) => {
      if (part instanceof THREE.SkinnedMesh) geometries.push(part.geometry)
    })
    for (const geometry of geometries) {
      yield
      leanSoon(geometry, span * scale, () => !this.disposed)
    }
    yield
    const pace = new Map<string, number>()
    for (const clip of clips)
      if (clip.name === 'Walk' || clip.name === 'Run') {
        pace.set(clip.name, stridePace(scene, clip) * scale)
        yield
      }
    const reach = reachOf(scene)
    yield
    if (this.disposed) return
    const template: Template = {
      scene,
      clips,
      scale,
      reach,
      pace,
      base,
      share: source.share ?? 1,
      order: sources.indexOf(source),
    }
    const rehearsal = this.actor(template, 0).root
    const list = this.templates.get(source.kind) ?? []
    list.push(template)
    list.sort((a, b) => a.order - b.order)
    this.templates.set(source.kind, list)
    this.warm?.(rehearsal)
    rehearsal.visible = false
  }
  has(kind: Creature) {
    this.request(kind)
    return this.templates.has(kind)
  }
  begin() {
    this.beat++
    this.used.clear()
  }
  private actor(template: Template, index: number) {
    const pool = this.actors.get(template) ?? []
    this.actors.set(template, pool)
    let actor = pool[index]
    if (actor) return actor
    const root = clone(template.scene)
    const owned: THREE.Material[] = []
    const dyed: Actor['dyed'] = []
    const tones: Tone[] = []
    const copies = new Map<THREE.Material, THREE.Material>()
    const meshes: THREE.Mesh[] = []
    root.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return
      meshes.push(part)
      const swap = (material: THREE.Material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) return material
        let copy = copies.get(material)
        if (copy) return copy
        const fused = fusedParts.get(material)
        const dye = (tone: Tone, name: string) => {
          tones.push(tone)
          const slot = dyes[name]
          if (slot !== undefined) dyed[slot] = tone
        }
        if (fused) {
          const colors = fused.tones.map((tone) => tone.clone())
          copy = partsMaterial(material, colors)
          for (const [index, name] of fused.names.entries()) {
            const color = colors[index]
            const base = fused.tones[index]
            if (color && base) dye({ color, base: base.clone() }, name)
          }
        } else {
          const single = material.clone()
          copy = single
          dye({ color: single.color, base: material.color.clone() }, material.name)
        }
        copies.set(material, copy)
        owned.push(copy)
        return copy
      }
      part.material = Array.isArray(part.material) ? part.material.map(swap) : swap(part.material)
    })
    const mixer = new THREE.AnimationMixer(root)
    const actions = new Map<string, THREE.AnimationAction>()
    for (const clip of template.clips) actions.set(clip.name, mixer.clipAction(clip))
    actor = {
      root,
      mixer,
      actions,
      playing: '',
      member: null,
      dyed,
      tones,
      shade: -1,
      owned,
      meshes,
      shapes: meshes.map((mesh) => mesh.geometry),
      step: 0,
      shaded: true,
      owed: 0,
      idle: 0,
      bones: meshes.flatMap((mesh) =>
        mesh instanceof THREE.SkinnedMesh ? [new CastBones(mesh.skeleton)] : [],
      ),
      size: 1,
      posed: false,
    }
    pool[index] = actor
    this.group.add(root)
    return actor
  }
  private templateFor(kind: Creature, phase: number) {
    const options = this.templates.get(kind)
    if (!options?.length) return undefined
    return (
      options[
        castPick(
          options.map((option) => option.share),
          phase,
        )
      ] ?? options[0]
    )
  }
  rehearse(members: Iterable<Member>) {
    const wanted = new Map<Template, number>()
    let ready = true
    for (const member of members) {
      if (!this.has(member.kind)) ready = false
      const template = this.templateFor(member.kind, member.phase)
      if (template) wanted.set(template, (wanted.get(template) ?? 0) + 1)
    }
    for (const [template, count] of wanted) {
      const held = this.actors.get(template)?.length ?? 0
      if (held >= count) continue
      this.actor(template, held).root.visible = false
      return false
    }
    return ready
  }
  place(spot: Placed, dt: number, near: number) {
    const template = this.templateFor(spot.kind, spot.member.phase)
    if (!template) return
    const index = this.used.get(template) ?? 0
    this.used.set(template, index + 1)
    const actor = this.actor(template, index)
    actor.root.visible = true
    actor.idle = 0
    const felled = spot.mood === 2
    const lying = felled && !actor.actions.has('Death') ? spot.tip : 0
    const size = template.scale * spot.member.scale
    const { position, rotation } = actor.root
    const y = spot.y + lying * 0.2 - template.base * size
    const tilt = (-Math.PI / 2) * lying
    if (
      position.x !== spot.x ||
      position.y !== y ||
      position.z !== -spot.s ||
      rotation.x !== tilt ||
      rotation.y !== spot.yaw ||
      actor.size !== size
    ) {
      actor.size = size
      rotation.order = 'YXZ'
      position.set(spot.x, y, -spot.s)
      rotation.set(tilt, spot.yaw, 0)
      actor.root.scale.setScalar(size)
      actor.posed = false
    }
    const fresh = actor.member !== spot.member
    if (fresh) {
      actor.member = spot.member
      if (spot.kind === 'person')
        for (const [slot, tint] of spot.member.tints.entries()) actor.dyed[slot]?.base.copy(tint)
      actor.shade = -1
    }
    const shade = Math.round(spot.shade * castShade.steps) / castShade.steps
    if (shade !== actor.shade) {
      actor.shade = shade
      const light = castLight(shade)
      for (const tone of actor.tones) tone.color.copy(tone.base).multiplyScalar(light)
    }
    const walker = spot.kind === 'person'
    const strides = {
      walk:
        (template.pace.get('Walk') || (walker ? castPace.walker : castPace.grazer)) *
        spot.member.scale,
      run:
        (template.pace.get('Run') || (walker ? castPace.runner : castPace.gallop)) *
        spot.member.scale,
    }
    const gait = castGait(spot.pace, spot.stride, strides, actor.actions.has('Run'))
    const want = felled
      ? actor.actions.has('Death')
        ? 'Death'
        : 'Idle'
      : gait
        ? gait.clip
        : spot.graze > 0.35 && actor.actions.has('Eating')
          ? 'Eating'
          : 'Idle'
    const next = actor.actions.get(want)
    if (next && actor.playing !== want) {
      const previous = actor.actions.get(actor.playing)
      next.reset()
      if (want === 'Death') {
        next.setLoop(THREE.LoopOnce, 1)
        next.clampWhenFinished = true
      }
      next.play()
      if (want === 'Death') {
        next.timeScale = castPace.collapse
        next.time = Math.min(spot.age * castPace.collapse, next.getClip().duration)
      } else
        next.time =
          ((spot.member.phase + spot.member.scale * 91.7 + spot.member.along * 13.1) * 1.7) %
          Math.max(0.1, next.getClip().duration)
      if (previous && !fresh) next.crossFadeFrom(previous, castPace.blend, false)
      else previous?.stop()
      actor.playing = want
    }
    if (next && gait && !felled) next.timeScale = gait.rate
    const shaded = near < castPace.shadows
    if (shaded !== actor.shaded) {
      actor.shaded = shaded
      for (const mesh of actor.meshes) mesh.castShadow = shaded
    }
    actor.owed += dt
    const turn = near < castPace.detail ? 1 : near < castPace.detail * 2.5 ? 2 : 4
    if (fresh || (this.beat + index) % turn === 0) {
      actor.mixer.update(actor.owed)
      actor.posed = false
      actor.owed = 0
    }
  }
  end() {
    for (const [template, pool] of this.actors) {
      const used = this.used.get(template) ?? 0
      for (let index = used; index < pool.length; index++) {
        const actor = pool[index]
        if (!actor) continue
        actor.root.visible = false
        actor.idle++
      }
      const last = pool[pool.length - 1]
      if (last && overRested(last.idle, pool.length, used)) {
        pool.pop()
        this.retire(last)
      }
    }
  }
  private retire(actor: Actor) {
    actor.mixer.stopAllAction()
    actor.mixer.uncacheRoot(actor.root)
    actor.root.removeFromParent()
    actor.root.traverse((part) => {
      if (part instanceof THREE.SkinnedMesh) part.skeleton.dispose()
    })
    for (const material of actor.owned) material.dispose()
  }
  dispose() {
    this.disposed = true
    this.group.removeFromParent()
    for (const pool of this.actors.values()) for (const actor of pool) this.retire(actor)
    for (const list of this.templates.values())
      for (const template of list)
        template.scene.traverse((part) => {
          if (!(part instanceof THREE.Mesh)) return
          for (const shape of castShapes(part.geometry)) shape.dispose()
          for (const material of Array.isArray(part.material) ? part.material : [part.material])
            material.dispose()
        })
  }
}
