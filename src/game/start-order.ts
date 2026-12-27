import * as THREE from 'three'

export const quietPlan = { seconds: 10, poll: 500, slow: 1 / 40, patience: 3 }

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

export class QuietStart {
  private since = Number.NaN
  private slow = 0
  private waiting: Promise<void> | null = null

  constructor(
    private readonly pace: () => number,
    private readonly now: () => number = () => performance.now(),
    private readonly rest: (time: number) => Promise<unknown> = (time) =>
      new Promise((resolve) => setTimeout(resolve, time)),
  ) {}

  begin() {
    if (Number.isNaN(this.since)) this.since = this.now()
  }

  get quiet() {
    return this.slow < quietPlan.patience && this.now() - this.since < quietPlan.seconds * 1000
  }

  over() {
    this.waiting ??= this.wait().finally(() => {
      this.waiting = null
    })
    return this.waiting
  }

  private async wait() {
    while (this.quiet) {
      await this.rest(quietPlan.poll)
      this.slow = this.pace() > quietPlan.slow ? this.slow + 1 : 0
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
