import sharp from 'sharp'
import { readdirSync } from 'node:fs'
const [a, b] = process.argv.slice(2) as [string, string]
let same = 0, pairs = 0, worst = 0
for (const name of readdirSync(a).filter((n) => n.endsWith('.png'))) {
  if (!(await Bun.file(`${b}/${name}`).exists())) { console.log('missing', name); continue }
  const [x, y] = await Promise.all([a, b].map((d) => sharp(`${d}/${name}`).raw().toBuffer()))
  let sum = 0, most = 0, count = 0, light = 0
  for (let i = 0; i < x!.length; i++) { const d = Math.abs(x![i]! - y![i]!); light += x![i]!; if (d) { sum += d; count++; if (d > most) most = d } }
  pairs++; const mean = sum / x!.length; if (!sum) same++; worst = Math.max(worst, mean)
  console.log(name, 'light', (light / x!.length).toFixed(1), sum ? `mean ${mean.toFixed(5)} most ${most} share ${(count / x!.length).toFixed(5)}` : 'same in every bit')
}
console.log('pairs', pairs, 'same', same, 'worst mean', worst.toFixed(5))
