import sharp from 'sharp'
const [out, scale, ...parts] = process.argv.slice(2) as [string, string, ...string[]]
const k = Number(scale)
const cells = await Promise.all(parts.map(async (p) => { const [file, box] = p.split('@') as [string, string]; const [left, top, width, height] = box.split(',').map(Number) as [number, number, number, number]
  return { width: width * k, height: height * k, input: await sharp(file).extract({ left, top, width, height }).resize(width * k, height * k, { kernel: 'nearest' }).png().toBuffer() } }))
const cols = Number(process.env.COLS ?? cells.length)
const cw = Math.max(...cells.map((c) => c.width)) + 6, ch = Math.max(...cells.map((c) => c.height)) + 6
await sharp({ create: { width: cw * cols, height: ch * Math.ceil(cells.length / cols), channels: 3, background: '#fff' } }).composite(cells.map((c, i) => ({ input: c.input, left: (i % cols) * cw, top: Math.floor(i / cols) * ch }))).png().toFile(out)
