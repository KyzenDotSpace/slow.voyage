import sharp from 'sharp'
const [out, wide, ...files] = process.argv.slice(2)
const w = Number(wide), h = Math.round(w * 9 / 16), cols = 2
const rows = Math.ceil(files.length / cols)
const composite = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(w, h).toBuffer(), left: (i % cols) * w, top: Math.floor(i / cols) * h })))
await sharp({ create: { width: w * cols, height: h * rows, channels: 3, background: '#000' } }).composite(composite).jpeg({ quality: 82 }).toFile(out!)
