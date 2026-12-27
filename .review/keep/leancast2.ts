import { MeshoptSimplifier as M } from '/home/user/slow.voyage/node_modules/meshoptimizer/meshopt_simplifier.js'
const { GLTFLoader } = await import('/home/user/slow.voyage/node_modules/three/examples/jsm/loaders/GLTFLoader.js')
const { MeshoptDecoder } = await import('/home/user/slow.voyage/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js')
const { leanCast } = await import(`${process.cwd()}/src/game/far-cast.ts`)
const { fuseParts } = await import(`${process.cwd()}/src/game/cast.ts`)
await M.ready
const spans: any = {man:1.78,woman:1.68,cattle:2.5,bull:2.4,elephant:4.6,horse:2.3,deer:1.6,sheep:1.3}
for (const n of Object.keys(spans)) {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await Bun.file(`${process.cwd()}/src/assets/models/${n}.glb`).arrayBuffer(), '')
  fuseParts(scene)
  scene.traverse((o: any) => { if (!o.isMesh) return
    const t=performance.now(); const s = leanCast(o.geometry, spans[n]); const ms=performance.now()-t
    const used=(g:any)=>new Set(g.index.array).size
    console.log(n, [o.geometry, ...s].map((g:any)=>`${g.index.count/3}t ${used(g)}v`).join('  '), ms.toFixed(1)+'ms', o.geometry.index.array.constructor.name, o.geometry.attributes.position.isInterleavedBufferAttribute)
  })
}
