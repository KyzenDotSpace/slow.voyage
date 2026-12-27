import sharp from 'sharp'
const [port, name, count, steps, speed = '0'] = process.argv.slice(2) as string[]
const ask = async (query: string, body = 'return 1') => { const r = await (await fetch(`http://localhost:${port}/${query}`, { method: 'POST', body })).text(); if (!r.startsWith('{')) console.log(r.slice(0, 300)); return r }
await ask('', "const m=v.terrain.roadMaterial; window.own??=m.onBeforeCompile; window.ownKey??=m.customProgramCacheKey; m.onBeforeCompile=function(h,r){window.own.call(this,h,r); const n=h.fragmentShader.replace(/(gl_FragColor\\.a = 1\\.0 \\+ roadMirrored[^;]*;)/,'$1 if (abs(roadMirrored-0.004)<0.0022) gl_FragColor.rgb=vec3(0.0,60.0,0.0);'); if(n===h.fragmentShader) throw new Error('missing'); h.fragmentShader=n}; m.customProgramCacheKey=()=>'road-mask'; m.needsUpdate=true; return 1")
for (let i = 0; i < Number(count); i++) {
  const at = await ask(`?shot=${name}-${i}`, `for(let i=0;i<${steps};i++){ if(${speed}) v.physics.speed=${speed}; s.step(1/60)}; return 1`)
  const { data, info } = await sharp(`.review/lab/${name}-${i}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let n = 0; for (let p = 0; p < data.length; p += 3) if (data[p + 1]! > 150 && data[p]! < data[p + 1]! - 60 && data[p + 2]! < data[p + 1]! - 60) n++
  console.log(i, 'marked', n, at.slice(10, 100))
}
