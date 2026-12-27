import * as THREE from 'three'
import { mergeSteps } from '../../src/game/steps'
const parts: THREE.BufferGeometry[] = []
for (let i = 0; i < 700; i++) { const g = i % 9 ? new THREE.BoxGeometry(1,1,1) : new THREE.TorusGeometry(1, .2, 6, 16); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3)); parts.push(g) }
for (let r = 0; r < 4; r++) {
  const line: string[] = []; const st = mergeSteps(parts)
  for (;;) { const a = performance.now(); const { done } = st.next(); line.push((performance.now() - a).toFixed(2)); if (done) break }
  console.log(line.join(' '))
}
