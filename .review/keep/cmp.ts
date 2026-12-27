import sharp from 'sharp'
const [a = '', b = '', tail = ''] = process.argv.slice(2)
const all: string[] = []
for (const f of [...new Bun.Glob('*-{day,rain,night,winter,sunset}' + tail + '.png').scanSync(a)].sort()) {
  if (!(await Bun.file(`${b}/${f}`).exists())) continue
  const [x, y] = await Promise.all([a, b].map((d) => sharp(`${d}/${f}`).removeAlpha().raw().toBuffer()))
  let sum = 0, over = 0, most = 0
  for (let i = 0; i < x!.length; i += 3) {
    const d = (Math.abs(x![i]! - y![i]!) + Math.abs(x![i + 1]! - y![i + 1]!) + Math.abs(x![i + 2]! - y![i + 2]!)) / 3
    sum += d; if (d > 8) over++; most = Math.max(most, d)
  }
  const n = x!.length / 3
  all.push(`${f.replace('.png', '').padEnd(18)} mean ${(sum / n).toFixed(3)} over8 ${((over / n) * 100).toFixed(2)}% most ${most.toFixed(0)}`)
}
console.log(all.join('\n'))
