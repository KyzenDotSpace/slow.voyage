import sharp from 'sharp'
const [out, w0, cols0, ...files] = process.argv.slice(2) as string[]
const crop = process.env.CROP
const w = Number(w0), cols = Number(cols0), h = Math.round(w * (crop ? 0.29 : 9 / 16))
const parts = []
for (const [i, f] of files.entries()) {
  const x = (i % cols) * w, y = Math.floor(i / cols) * h
  parts.push({ input: await (crop ? sharp(f).extract({ left: 0, top: 0, width: 960, height: 278 }) : sharp(f)).resize(w, h).toBuffer(), left: x, top: y })
  parts.push({ input: Buffer.from(`<svg width="260" height="22"><rect width="260" height="22" fill="#000a"/><text x="4" y="16" font-size="15" fill="#fff">${f.replace('-whole.png', '')}</text></svg>`), left: x, top: y })
}
await sharp({ create: { width: w * cols, height: h * Math.ceil(files.length / cols), channels: 3, background: '#000' } }).composite(parts).jpeg({ quality: 86 }).toFile(out)
