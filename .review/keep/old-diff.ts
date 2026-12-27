import sharp from 'sharp'
const [a='', b=''] = process.argv.slice(2)
for (const f of [...new Bun.Glob('*.raw').scanSync(a)].sort()) {
  const x = new Uint8Array(await Bun.file(`${a}/${f}`).arrayBuffer()), y = new Uint8Array(await Bun.file(`${b}/${f}`).arrayBuffer())
  let sum = 0, n = 0, most = 0, over = 0
  for (let i = 0; i < x.length; i += 4) { const bg = x[i] === x[0] && x[i+1] === x[1] && x[i+2] === x[2]; const d = (Math.abs(x[i]!-y[i]!) + Math.abs(x[i+1]!-y[i+1]!) + Math.abs(x[i+2]!-y[i+2]!)) / 3; if (bg && !d) continue; n++; sum += d; most = Math.max(most, d); if (d > 4) over++ }
  console.log(f.padEnd(28), 'car px', n, 'mean', (sum / n).toFixed(4), 'most', most.toFixed(1), 'over4', over)
  for (const [d, r] of [[a, x], [b, y]] as const) await sharp(Buffer.from(r), { raw: { width: 1280, height: 720, channels: 4 } }).removeAlpha().flip().png().toFile(`${d}/${f.replace('.raw', '.png')}`)
}
