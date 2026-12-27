import * as THREE from 'three'
import { ShoreDepth } from '../../src/game/shore-depth'
import { World, defaults } from '../../src/game/world'
for (const landscape of ['fjord','alpine','highlands'] as const) {
  const world = new World({ ...defaults, landscape, seed: 42 } as never)
  let calls = 0
  const shore = new ShoreDepth((x, s) => { calls++; return world.height(x, s) })
  const sheet = new THREE.BufferGeometry(); sheet.setAttribute('position', new THREE.BufferAttribute(new Float32Array(49152*3),3))
  const up: number[] = [], out: number[] = []; const fore: number[] = []; let most = 0
  for (let f = 0; f < 4000; f++) {
    const s = f * 1.16
    const road = world.road(s)
    const a = performance.now()
    const moved = shore.update(road.x, s)
    const b = performance.now()
    if (moved) shore.outline(sheet)
    const c = performance.now()
    shore.foresee?.(); const d = performance.now(); if (f>5) fore.push(d-c)
    if (moved && f) { up.push(b - a); out.push(c - b); most = Math.max(most, sheet.drawRange.count) }
  }
  const q = (l: number[], p: number) => [...l].sort((a,b)=>a-b)[Math.floor(l.length*p)]?.toFixed(2)
  console.log(landscape, 'moves', up.length, 'update', q(up,.5), q(up,.95), q(up,.99), q(up,.999), 'outline', q(out,.5), q(out,.95), q(out,.99), 'foresee', q(fore,.5), q(fore,.95), q(fore,.99), q(fore,.999), 'corners', most, most*12/1e3+'kB')
}
