import sharp from 'sharp'
const [port, name, count, steps] = process.argv.slice(2) as string[]
const ask = async (query: string, body = 'return 1') => { const r = await (await fetch(`http://localhost:${port}/${query}`, { method: 'POST', body })).text(); if (!r.startsWith('{')) console.log(r.slice(0, 300)); return r }
const R = 'const m=v.terrain.roadMaterial; window.own??=m.onBeforeCompile; window.ownKey??=m.customProgramCacheKey; '
const E = ' m.needsUpdate=true; s.draw(); return 1'
const after = R + 'm.onBeforeCompile=window.own; m.customProgramCacheKey=window.ownKey;' + E
const before = R + "m.onBeforeCompile=function(h,r){window.own.call(this,h,r); const n=h.fragmentShader.replace(/roadMirrored \\* step\\([\\d.]+, roadMirrored\\)/,'roadMirrored'); if(n===h.fragmentShader) throw new Error('missing'); h.fragmentShader=n}; m.customProgramCacheKey=()=>'road-before';" + E
const raw = async (n: string) => (await sharp(`.review/lab/${n}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true }))
const mask = R + "m.onBeforeCompile=function(h,r){window.own.call(this,h,r); const n=h.fragmentShader.replace(/(gl_FragColor\\.a = 1\\.0 \\+ roadMirrored[^;]*;)/,'$1 if (abs(roadMirrored-0.004)<0.0022) gl_FragColor.rgb=vec3(0.0,60.0,0.0);'); if(n===h.fragmentShader) throw new Error('missing'); h.fragmentShader=n}; m.customProgramCacheKey=()=>'road-mask';" + E
const drive = (n: number) => `for(let i=0;i<${n};i++){v.physics.speed=25;s.step(1/60)}; return 1`
for (let i = 0; i < Number(count); i++) {
  let marked = 0, tries = 0
  while (tries++ < 6) { await ask('', drive(Number(steps))); await ask(`?shot=${name}-${i}-mask`, mask); const { data } = await raw(`${name}-${i}-mask`); marked = 0; for (let p = 0; p < data.length; p += 3) if (data[p + 1]! > 150 && data[p]! < data[p + 1]! - 60 && data[p + 2]! < data[p + 1]! - 60) marked++; if (marked > 5000) break; await ask('', after) }
  console.log('marked', marked)
  await ask(`?shot=${name}-${i}-after`, after); await ask(`?shot=${name}-${i}-before`, before); const at = await ask(`?shot=${name}-${i}-again`, after)
  const [a, b, c] = await Promise.all(['after', 'before', 'again'].map((k) => raw(`${name}-${i}-${k}`)))
  const w = a!.info.width; let n = 0, most = 0, l = 1e9, t = 1e9, r = 0, o = 0; const d = Buffer.alloc(a!.data.length)
  for (let p = 0; p < d.length; p += 3) { let e = 0; for (let k = 0; k < 3; k++) { const q = Math.abs(b!.data[p + k]! - (a!.data[p + k]! + c!.data[p + k]!) / 2); e = Math.max(e, q); d[p + k] = Math.min(255, q * 10) } if (e >= 4) { n++; const x = (p / 3) % w, y = Math.floor(p / 3 / w); l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); o = Math.max(o, y) } most = Math.max(most, e) }
  await sharp(d, { raw: { width: w, height: a!.info.height, channels: 3 } }).png().toFile(`.review/lab/${name}-${i}-diff.png`)
  console.log(i, 'pixels', n, 'most', most, 'box', l, t, r, o, at.slice(10, 90))
}
