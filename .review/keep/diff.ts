import sharp from 'sharp'
const [a, b] = process.argv.slice(2)
for (const file of [...new Bun.Glob('*.png').scanSync(a!)].sort()) {
  const read = (d: string) => sharp(`${d}/${file}`).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  if (!(await Bun.file(`${b}/${file}`).exists())) { console.log(file, 'missing'); continue }
  const [x, y] = await Promise.all([read(a!), read(b!)])
  let sum = 0, most = 0, off = 0
  for (let i = 0; i < x.data.length; i++) { const d = Math.abs(x.data[i]! - y.data[i]!); sum += d; if (d > most) most = d; if (d > 2) off++ }
  console.log(file, `mean ${(sum / x.data.length).toFixed(5)} largest ${most} values over 2: ${off}`)
}
