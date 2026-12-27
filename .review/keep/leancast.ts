import { MeshoptSimplifier as M } from '/home/user/slow.voyage/node_modules/meshoptimizer/meshopt_simplifier.js'
const { GLTFLoader } = await import('/home/user/slow.voyage/node_modules/three/examples/jsm/loaders/GLTFLoader.js')
const { MeshoptDecoder } = await import('/home/user/slow.voyage/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js')
await M.ready
const heights: any = {man:1.78,woman:1.68,cattle:1.78,bull:1.84,elephant:3.1,horse:1.85,deer:1.6,sheep:.95}
for (const n of Object.keys(heights)) {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await Bun.file(`${process.cwd()}/src/assets/models/${n}.glb`).arrayBuffer(), '')
  let all=0; const res=[0,0,0,0,0,0]
  scene.traverse((o: any) => { if (!o.isMesh) return
    const g=o.geometry; const N=g.attributes.position.count; const p=new Float32Array(N*3); for(let v=0;v<N;v++){p[v*3]=g.attributes.position.getX(v);p[v*3+1]=g.attributes.position.getY(v);p[v*3+2]=g.attributes.position.getZ(v)}
    let lo=1e9,hi=-1e9; for(let a=0;a<3;a++){let l=1e9,h=-1e9;for(let v=0;v<N;v++){l=Math.min(l,p[v*3+a]);h=Math.max(h,p[v*3+a])}; (o as any)['r'+a]=h-l}
    const rel = Math.max(o.r0,o.r1,o.r2)
    const i=Uint32Array.from(g.index.array); all+=i.length/3
    ;[.01,.02,.04].forEach((e,k)=>{ const [a]=M.simplify(i,p,3,12,e,[]); res[k]+=a.length/3; const [b]=M.simplify(i,p,3,12,e,['Permissive']); res[k+3]+=b.length/3 })
    if(n!=='man'&&n!=='woman') console.log(n,'extent',o.r0.toFixed(2),o.r1.toFixed(2),o.r2.toFixed(2), 'weld', new Set(Array.from({length:N},(_,v)=>`${p[v*3]},${p[v*3+1]},${p[v*3+2]}`)).size)
  })
  console.log(n, all, 'rel .01 .02 .04', res.slice(0,3), 'perm', res.slice(3))
}
