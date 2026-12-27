import * as THREE from 'three'
import { canyonDistance } from './canyon-rock'
import { drawRank, rankMaterial } from './draw-order'
import { farGround } from './far-ground'
import { type PeakLook, peakLooks } from './far-peaks'
import { type FarTraits, farFragment, farSplit, farVertex } from './far-shader'
import type { MeadowMaterial } from './ground'
import { landscapeProfiles } from './landscapes'
import { fadeObject, fadeStep, fadeSteps, releaseFade } from './lod-fade'
import { nodeDistance, nodeSize, type OpenNode } from './open-grid'
import { originSteps } from './origin'
import type { Settings } from './world'

export type FarView = 'far' | 'main' | 'empty'
export type FarPart = 'near' | 'both' | 'far'

type Uniforms = MeadowMaterial['fieldUniforms']

export function farTraits(settings: Settings, uniforms: Uniforms): FarTraits | null {
  const look: PeakLook | undefined = peakLooks[settings.landscape]
  if (!look) return null
  const profile = landscapeProfiles[settings.landscape]
  return {
    look,
    snowy: profile.snowLine !== null || settings.season === 'winter',
    frosted: settings.season === 'winter',
    wooded: !!profile.woodland,
    sheer: uniforms.fieldSheer.value,
    crags: !!profile.crags,
    sanded: uniforms.fieldSand.value > 0,
    patched: uniforms.fieldPatchwork.value > 0,
    mountains: true,
  }
}

export function farKey(settings: Settings, traits: FarTraits) {
  const { snowy, frosted, sanded, patched, mountains } = traits
  return [
    settings.landscape,
    snowy ? 'snowy' : 'bare',
    ...(frosted ? ['frosted'] : []),
    ...(sanded ? ['sanded'] : []),
    ...(patched ? ['patched'] : []),
    ...(mountains ? [] : ['empty']),
  ].join('-')
}

export function farPart(node: OpenNode, x: number, s: number): FarPart {
  if (nodeDistance(node, x, s) >= farSplit.at) return 'far'
  const size = nodeSize(node.level)
  const left = node.column * size - x
  const near = node.row * size - s
  const furthest = Math.hypot(
    Math.max(Math.abs(left), Math.abs(left + size)),
    Math.max(Math.abs(near), Math.abs(near + size)),
  )
  return furthest > farShown ? 'both' : 'near'
}

const [rise, risen] = farSplit.rise

export const farShown = rise + (risen - rise) * Math.sqrt(farSplit.least / 3)

export function farSteep(geometry: THREE.BufferGeometry) {
  const { array } = geometry.getAttribute('normal')
  const flattest = 1 / Math.hypot(1, farSplit.steep)
  for (let i = 1; i < array.length; i += 3) if ((array[i] as number) < flattest) return true
  return false
}

const texts = new WeakMap<FarTraits, { vertex: string; fragment: string }>()

export class FarMaterial extends THREE.MeshStandardMaterial {
  readonly fade = { value: 1 }

  constructor(
    open: MeadowMaterial,
    readonly traits: FarTraits,
    readonly key: string,
    readonly whole: boolean,
  ) {
    super({ vertexColors: true, roughness: open.roughness })
    this.color = open.color
    this.blending = whole ? THREE.NoBlending : THREE.CustomBlending
    this.blendSrc = THREE.SrcAlphaFactor
    this.blendDst = THREE.OneMinusSrcAlphaFactor
    this.blendSrcAlpha = THREE.ZeroFactor
    this.blendDstAlpha = THREE.OneFactor
    this.depthWrite = whole
    this.polygonOffset = !whole
    this.polygonOffsetFactor = -1
    this.polygonOffsetUnits = -1
    rankMaterial(this, drawRank.distant)
    this.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, open.fieldUniforms, {
        corridorSpan: open.corridorSpan,
        farGround,
        originSteps,
        lodFade: this.fade,
        farWhole: { value: whole ? 1 : 0 },
      })
      const text = texts.get(traits) ?? {
        vertex: farVertex(shader.vertexShader, traits),
        fragment:
          traits.look === peakLooks.canyon
            ? canyonDistance(farFragment(shader.fragmentShader, traits))
            : farFragment(shader.fragmentShader, traits),
      }
      texts.set(traits, text)
      shader.vertexShader = text.vertex
      shader.fragmentShader = text.fragment
    }
  }

  override customProgramCacheKey() {
    return `far-ground-${this.key}`
  }
}

interface Settled {
  settings: Settings
}

export class FarGround {
  view: FarView = 'far'
  private x = 0
  private s = 0
  private held = false
  private worn: Settings | null = null
  private key = ''
  private traits: FarTraits | null = null
  private kinds = new Map<number, FarMaterial>()
  private nodes = new WeakMap<THREE.Mesh, OpenNode>()
  private overlays = new Map<THREE.Mesh, THREE.Mesh>()
  private steep = new WeakMap<THREE.Mesh, boolean>()

  constructor(
    private world: Settled,
    private open: THREE.Material,
    private group: THREE.Group,
  ) {}

  aim(x: number, s: number) {
    this.x = x
    this.s = s
    this.dress()
    for (const material of this.kinds.values()) material.roughness = this.meadow?.roughness ?? 1
  }

  show(view: FarView) {
    this.view = view
    this.worn = null
  }

  keep(mesh: THREE.Mesh, node: OpenNode) {
    this.nodes.set(mesh, node)
    return mesh
  }

  fade(mesh: THREE.Mesh, amount: number) {
    const node = this.nodes.get(mesh)
    const step = fadeStep(amount)
    const part = node && step && this.dressed ? farPart(node, this.x, this.s) : 'near'
    if (part === 'far') {
      releaseFade(mesh)
      mesh.visible = true
      mesh.material = this.material(true, step)
    } else {
      if (mesh.material instanceof FarMaterial) mesh.material = this.open
      fadeObject(mesh, amount)
    }
    this.lay(mesh, part === 'both' && this.rises(mesh), step)
  }

  private rises(mesh: THREE.Mesh) {
    let steep = this.steep.get(mesh)
    if (steep === undefined) {
      steep = farSteep(mesh.geometry)
      this.steep.set(mesh, steep)
    }
    return steep
  }

  drop(mesh: THREE.Mesh) {
    releaseFade(mesh)
    const overlay = this.overlays.get(mesh)
    if (overlay) this.group.remove(overlay)
    this.overlays.delete(mesh)
  }

  specimens() {
    this.dress()
    return this.dressed ? [{ material: this.material(true, 1) }] : []
  }

  async warm(compile: (group: THREE.Group) => Promise<unknown>) {
    const key = this.key
    const [specimen] = this.specimens()
    if (!specimen || key === this.key) return
    this.held = true
    const group = new THREE.Group()
    const shape = new THREE.BufferGeometry()
    for (const [name, size] of [
      ['position', 3],
      ['normal', 3],
      ['color', 3],
    ] as const)
      shape.setAttribute(name, new THREE.Float32BufferAttribute(new Array(size * 3).fill(0), size))
    const mesh = new THREE.Mesh(shape, specimen.material)
    mesh.receiveShadow = true
    group.add(mesh)
    await compile(group).catch(() => {})
    shape.dispose()
    this.held = false
  }

  private get meadow() {
    return 'fieldUniforms' in this.open ? (this.open as MeadowMaterial) : null
  }

  private get dressed() {
    return this.traits !== null && !this.held && this.view !== 'main'
  }

  private dress() {
    const { meadow } = this
    const { settings } = this.world
    if (!meadow || settings === this.worn) return
    this.worn = settings
    const plain = 'FIELD_PLAIN' in (meadow.defines ?? {})
    const traits = plain ? null : farTraits(settings, meadow.fieldUniforms)
    if (traits && this.view === 'empty') traits.mountains = false
    const key = traits ? farKey(settings, traits) : ''
    if (key === this.key) return
    this.key = key
    this.traits = traits
    for (const material of this.kinds.values()) material.dispose()
    this.kinds.clear()
  }

  private material(whole: boolean, step: number) {
    const kind = (Math.round(step * fadeSteps) + fadeSteps) * 2 + (whole ? 1 : 0)
    let material = this.kinds.get(kind)
    if (!material) {
      material = new FarMaterial(
        this.open as MeadowMaterial,
        this.traits as FarTraits,
        this.key,
        whole,
      )
      material.fade.value = step
      this.kinds.set(kind, material)
    }
    return material
  }

  private lay(mesh: THREE.Mesh, shown: boolean, step: number) {
    let overlay = this.overlays.get(mesh)
    if (overlay) overlay.visible = shown
    if (!shown) return
    const material = this.material(false, step)
    if (!overlay) {
      overlay = new THREE.Mesh(mesh.geometry, material)
      overlay.position.copy(mesh.position)
      overlay.renderOrder = 1
      overlay.receiveShadow = true
      this.overlays.set(mesh, overlay)
      this.group.add(overlay)
    }
    overlay.material = material
  }
}
