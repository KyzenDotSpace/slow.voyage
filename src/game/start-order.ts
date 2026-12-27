import * as THREE from 'three'

export function drawnParts(root: THREE.Object3D) {
  const parts = new THREE.Group()
  parts.traverse = (visit) =>
    root.traverse((object) => {
      if (object.layers.mask) visit(object)
    })
  parts.traverseVisible = () => {}
  return parts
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
