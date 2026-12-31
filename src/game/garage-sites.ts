import * as THREE from 'three'
import {
  type BuiltGarage,
  type GarageMaterials,
  garageMaterials,
  garageSteps,
} from './garage-building'
import { stepDoor } from './garage-rig'
import { type Garage, garageLayout, garagesNear } from './garages'
import type { Specimen } from './specimens'
import { finished, type Steps } from './steps'
import { uploads } from './upload-desk'
import type { World } from './world'

export const garageStreaming = {
  reach: 650,
  lead: 300,
  keep: 800,
  footprint: 48,
  budget: 0.5,
} as const

interface Built extends BuiltGarage {
  garage: Garage
}

interface Raising {
  garage: Garage
  steps: Steps<BuiltGarage>
  made: BuiltGarage | null
  ready: Promise<unknown> | null
}

function clearParts(group: THREE.Group) {
  group.traverse((part) => {
    if (part instanceof THREE.Mesh) part.geometry.dispose()
  })
}

export class GarageSites {
  built = new Map<number, Built>()
  warm: ((group: THREE.Group, wanted: () => boolean) => Promise<unknown>) | null = null
  private raising: Raising | null = null
  constructor(
    private scene: THREE.Scene,
    private world: World,
    public materials: GarageMaterials = garageMaterials(),
  ) {}
  refresh() {
    for (const site of this.built.values()) this.retire(site)
    this.built.clear()
    this.drop()
  }
  update(s: number, dark: number, dt = 0, floor = Number.NEGATIVE_INFINITY) {
    for (const site of this.built.values()) stepDoor(site.rig, dt)
    const gone = floor - garageStreaming.footprint
    for (const garage of garagesNear(this.world, s, garageStreaming.reach)) {
      if (Math.abs(garage.s - s) > garageStreaming.reach || this.built.has(garage.id)) continue
      if (garage.s < gone) continue
      const { made, ready } = this.raise(garage)
      this.scene.add(made.group)
      if (ready) this.reveal(made.group, ready)
      this.built.set(garage.id, { garage, ...made })
    }
    this.prepare(s, gone)
    for (const [id, site] of this.built)
      if (Math.abs(site.garage.s - s) > garageStreaming.keep || site.garage.s < gone) {
        this.retire(site)
        this.built.delete(id)
      }
    const { glass, glow, sign, pool } = this.materials
    glass.emissiveIntensity = dark * 0.12
    glow.emissiveIntensity = 0.6 + dark * 2.4
    sign.emissiveIntensity = 0.15 + dark * 1.1
    pool.opacity = dark * 0.16
  }
  private begin(garage: Garage) {
    if (this.raising?.garage === garage) return this.raising
    this.drop()
    this.raising = {
      garage,
      steps: garageSteps(this.world, garage, this.materials),
      made: null,
      ready: null,
    }
    return this.raising
  }
  private raise(garage: Garage) {
    const raising = this.begin(garage)
    this.raising = null
    return {
      made: raising.made ?? this.complete(raising, finished(raising.steps)),
      ready: raising.ready,
    }
  }
  private complete(raising: Raising, made: BuiltGarage) {
    raising.made = made
    uploads.deliver(made.group)
    const { group } = made
    const wanted = () =>
      this.raising === raising || this.built.get(raising.garage.id)?.group === group
    raising.ready = this.warm?.(group, wanted) ?? null
    return made
  }
  private reveal(group: THREE.Group, ready: Promise<unknown>) {
    group.visible = false
    const show = () => {
      group.visible = true
    }
    void ready.then(show, show)
  }
  private drop() {
    if (this.raising?.made) clearParts(this.raising.made.group)
    this.raising = null
  }
  private prepare(s: number, gone: number) {
    const { reach, lead, budget } = garageStreaming
    const garage = garagesNear(this.world, s + reach + lead / 2, lead / 2).find(
      (site) => site.s > s + reach && site.s <= s + reach + lead && site.s >= gone,
    )
    if (!garage || this.built.has(garage.id)) return
    const raising = this.begin(garage)
    const deadline = performance.now() + budget
    while (!raising.made) {
      const step = raising.steps.next()
      if (step.done) this.complete(raising, step.value)
      if (performance.now() >= deadline) return
    }
  }
  specimens(): Specimen[] {
    const { body, apron, glass, glow, sign, pool } = this.materials
    return [
      { material: body, shadowed: true },
      ...[apron, glass, glow, sign, pool].map((material) => ({ material })),
    ]
  }
  site(garage: Garage) {
    return this.built.get(garage.id) ?? null
  }
  *trunksNear(s: number) {
    for (const site of this.built.values())
      if (Math.abs(site.garage.s - s) < garageLayout.clearing + 30) yield* site.trunks
  }
  private retire(site: Built) {
    site.group.removeFromParent()
    clearParts(site.group)
  }
  dispose() {
    this.refresh()
    const { body, apron, glass, glow, sign, pool } = this.materials
    sign.map?.dispose()
    for (const material of [body, apron, glass, glow, sign, pool]) material.dispose()
  }
}
