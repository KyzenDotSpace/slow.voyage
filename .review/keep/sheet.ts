import sharp from 'sharp'
const [out, dirs, ...names] = process.argv.slice(2)
const w = 800, h = 450
const list = dirs!.split(',')
const composite = [] as any[]
for (const [r, n] of names.entries()) for (const [c, d] of list.entries()) composite.push({ input: await sharp(`${d}/${n}.png`).resize(w, h).toBuffer(), left: c * (w + 6), top: r * (h + 6) })
await sharp({ create: { width: list.length * (w + 6) - 6, height: names.length * (h + 6) - 6, channels: 3, background: '#fff' } }).composite(composite).jpeg({ quality: 84 }).toFile(out!)
