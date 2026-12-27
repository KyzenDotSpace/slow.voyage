import * as THREE from 'three'
import { idle } from './garage-prefetch'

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

export async function oneEachIdle(
  jobs: readonly (() => void)[],
  going: () => boolean,
  rest: () => Promise<void> = idle,
) {
  for (const job of jobs) {
    await rest()
    if (!going()) return false
    job()
  }
  return going()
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
