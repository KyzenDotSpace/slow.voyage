const { GLTFLoader } = await import('/home/user/slow.voyage/node_modules/three/examples/jsm/loaders/GLTFLoader.js')
const { MeshoptDecoder } = await import('/home/user/slow.voyage/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js')
for (const n of ['man','woman','cattle','bull','elephant','horse','deer','sheep']) {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await Bun.file(`${process.cwd()}/src/assets/models/${n}.glb`).arrayBuffer(), '')
  const out: string[] = []
  scene.traverse((o: any) => { if (o.isMesh) out.push(`${o.type}:${o.parent.name}/${o.material.name} v${o.geometry.attributes.position.count} t${o.geometry.index.count/3} b${o.skeleton?.bones.length} ${Object.keys(o.geometry.attributes)} ${o.material.vertexColors} ${!!o.material.map} side${o.material.side}`) })
  console.log(n, out.join('\n   '))
}
