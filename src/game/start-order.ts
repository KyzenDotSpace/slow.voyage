import * as THREE from 'three'
import { idle } from './garage-prefetch'
import { type Pacing, warmthPace } from './mirror-warmup'

export const sparePlan = { speed: 1, still: 1, pause: 250 }

export function drawnParts(root: THREE.Object3D, later: THREE.Object3D | null = null) {
  const parts = new THREE.Group()
  const walk = (object: THREE.Object3D, visit: (object: THREE.Object3D) => unknown) => {
    if (object === later) return
    if (object.layers.mask) visit(object)
    for (const child of object.children) walk(child, visit)
  }
  parts.traverse = (visit) => walk(root, visit)
  parts.traverseVisible = () => {}
  return parts
}

export class SpareTime {
  private still = 0
  private closed = false

  constructor(
    private readonly ready: () => Promise<unknown> = idle,
    private readonly rest: (time: number) => Promise<unknown> = (time) =>
      new Promise((resolve) => setTimeout(resolve, time)),
  ) {}

  get free() {
    return this.closed || this.still >= sparePlan.still
  }

  frame(elapsed: number, moving: boolean) {
    this.still = moving ? 0 : this.still + elapsed
  }

  close() {
    this.closed = true
  }

  async wait(pressed: () => boolean = () => false) {
    for (;;) {
      if (!this.free) await this.rest(sparePlan.pause)
      if (!this.free && !pressed()) continue
      await this.ready()
      if (this.free || pressed()) return
    }
  }

  pacing(pressed?: () => boolean): Pacing {
    return {
      idle: () => this.wait(pressed),
      now: () => performance.now(),
      slice: () => (this.free ? warmthPace.slice : 0),
    }
  }
}

export interface StartSteps {
  compile: () => Promise<unknown>
  plant: () => Promise<unknown>
  settle: () => Promise<unknown>
  gone: () => boolean
  draw: () => void
  open: () => void
}

export async function openDrive(steps: StartSteps) {
  await steps.compile()
  await steps.plant()
  await steps.settle()
  if (steps.gone()) return false
  steps.draw()
  if (steps.gone()) return false
  steps.open()
  return true
}
