import sharp from 'sharp'
for (const f of process.argv.slice(2)) { const { data, info } = await sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true }); const W = info.width; let n = 0, lone = 0; const L = (p: number) => data[p]! + data[p + 1]! + data[p + 2]!
 for (let y = 1; y < info.height * 0.55; y++) for (let x = 1; x < W - 1; x++) { const p = (y * W + x) * 3; if (L(p) < 14) { n++; if (Math.max(L(p - 3), L(p + 3), L(p - W * 3), L(p + W * 3)) > 90) lone++ } }
 console.log(f.split('/').pop(), 'black', n, 'beside light', lone) }
