import sharp from 'sharp'
const [a, b, out, ...names] = process.argv.slice(2)
const parts: any[] = []
for (const [r, name] of names.entries()) {
  const read = (d: string) => sharp(`${d}/${name}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const [x, y] = await Promise.all([read(a!), read(b!)])
  const { width: w, height: h } = x.info
  let best = 0, at = [0, 0]
  for (let cy = 0; cy + 24 <= h; cy += 8) for (let cx = 0; cx + 40 <= w; cx += 8) { let s = 0; for (let j = 0; j < 24; j++) for (let i = 0; i < 40; i++) for (let c = 0; c < 3; c++) { const k = ((cy + j) * w + cx + i) * 3 + c; s += Math.abs(x.data[k]! - y.data[k]!) } if (s > best) { best = s; at = [cx, cy] } }
  const left = Math.max(0, Math.min(w - 100, at[0]! - 30)), top = Math.max(0, Math.min(h - 60, at[1]! - 18))
  console.log(name, at)
  for (const [c, d] of [a, b].entries()) parts.push({ input: await sharp(`${d}/${name}.png`).extract({ left, top, width: 100, height: 60 }).resize(700, 420, { kernel: 'nearest' }).toBuffer(), left: c * 706, top: r * 426 })
}
await sharp({ create: { width: 1406, height: names.length * 426 - 6, channels: 3, background: '#fff' } }).composite(parts).jpeg({ quality: 90 }).toFile(out!)
