import sharp from 'sharp'
const [a, b, out, gain = '8'] = process.argv.slice(2) as string[]
const [x, y] = await Promise.all([a, b].map((f) => sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true })))
const d = Buffer.alloc(x!.data.length); let n = 0, most = 0
for (let i = 0; i < d.length; i++) { const e = Math.abs(x!.data[i]! - y!.data[i]!); if (e > 1) n++; most = Math.max(most, e); d[i] = Math.min(255, e * Number(gain)) }
console.log('changed values', n, 'most', most)
await sharp(d, { raw: { width: x!.info.width, height: x!.info.height, channels: 3 } }).png().toFile(out!)
