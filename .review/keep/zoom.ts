import sharp from 'sharp'
const [out, box, ...files] = process.argv.slice(2)
const [left, top, width, height] = box.split(',').map(Number)
const parts = await Promise.all(files.map((f) => sharp(f).extract({ left, top, width, height }).resize(width * 2).toBuffer()))
await sharp({ create: { width: width * 2, height: height * 2 * files.length, channels: 3, background: '#000' } })
  .composite(parts.map((input, i) => ({ input, top: i * height * 2, left: 0 }))).jpeg({ quality: 92 }).toFile(out)
