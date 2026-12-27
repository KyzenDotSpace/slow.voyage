import sharp from 'sharp'
const [out, box, ...dirs] = process.argv.slice(2)
const [left, top, width, height] = box!.split(',').map(Number) as [number, number, number, number]
const parts: any[] = []
const names = [...new Bun.Glob('*[0-9].png').scanSync(dirs[0]!)].sort()
const w = 280, h = Math.round((w * height) / width)
for (const [c, d] of dirs.entries()) for (const [r, n] of names.entries()) parts.push({ input: await sharp(`${d}/${n}`).extract({ left, top, width, height }).resize(w, h, { kernel: 'nearest' }).toBuffer(), left: (r % 6) * (w + 4), top: (c * 2 + Math.floor(r / 6)) * (h + 4) + c * 12 })
await sharp({ create: { width: 6 * (w + 4), height: dirs.length * (2 * (h + 4) + 12), channels: 3, background: '#f0f' } }).composite(parts).jpeg({ quality: 90 }).toFile(out!)
