import sharp from 'sharp'
const [out, box, ...files] = process.argv.slice(2)
const [left, top, width, height, zoom] = box!.split(',').map(Number) as number[]
const parts = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).extract({ left: left!, top: top!, width: width!, height: height! }).resize(width! * zoom!, height! * zoom!, { kernel: 'lanczos3' }).png().toBuffer(), left: (i % 2) * width! * zoom!, top: Math.floor(i / 2) * height! * zoom! })))
await sharp({ create: { width: width! * zoom! * Math.min(2, files.length), height: height! * zoom! * Math.ceil(files.length / 2), channels: 3, background: '#000' } }).composite(parts).jpeg({ quality: 88 }).toFile(out!)
