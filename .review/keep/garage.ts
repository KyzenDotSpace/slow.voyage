import * as THREE from 'three'
import { garageSteps } from '../../src/game/garage-building'
import { garageBeside } from "../../src/game/garages"
import { World, defaults } from '../../src/game/world'
const m = new THREE.MeshStandardMaterial()
const materials = { body: m, glow: m, glass: m, apron: m, sign: m, pool: m } as never
const world = new World({ ...defaults, landscape: process.argv[2], seed: 42 } as never)
const sites = [...new Set(Array.from({length: 400}, (_, i) => garageBeside(world, i*50)).filter(Boolean))]
;(globalThis as any).document = { createElement: () => ({ width: 1, height: 1, getContext: () => null }) }
for (const site of sites) {
  const line: string[] = []
  const steps = garageSteps(world, site as never, materials)
  for (let i = 0; ; i++) {
    const a = performance.now(); const { done, value } = steps.next(); const b = performance.now() - a
    if (b > 0.6) line.push(i + ':' + b.toFixed(1))
    if (done) { console.log('n', i, line.join(' ')); break }
  }
}
