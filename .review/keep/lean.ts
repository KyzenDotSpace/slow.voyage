import * as THREE from 'three'
import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fuseParts } from '../../src/game/cast'
import { leanCast } from '../../src/game/far-cast'
await MeshoptSimplifier.ready
for (const name of ['man','woman','cattle','bull','elephant','horse','deer','sheep']) {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await Bun.file(`src/assets/models/${name}.glb`).arrayBuffer(), '')
  fuseParts(scene)
  const g: THREE.BufferGeometry[] = []
  scene.traverse((p: any) => { if (p.isSkinnedMesh) g.push(p.geometry) })
  const t = [0,1,2,3].map(() => { const a = performance.now(); leanCast(g[0]!, 1.8); return (performance.now() - a).toFixed(1) })
  console.log(name, g.length, g[0]!.index!.count / 3, t.join(' '))
}
