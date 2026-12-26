import { readdirSync } from 'node:fs'
import sharp from 'sharp'
const [a, b, filter = ''] = process.argv.slice(2) as [string, string, string?]
const rows: string[] = []
for (const name of readdirSync(a).filter((f) => f.endsWith('.png') && f.includes(filter)).sort()) {
  const [x, y] = await Promise.all([a, b].map((d) => sharp(`${d}/${name}`).removeAlpha().raw().toBuffer({ resolveWithObject: true })))
  const { width, height } = x!.info
  let sum = 0
  let over = 0
  const cell = 16
  const blocks = new Float64Array(Math.ceil(width / cell) * Math.ceil(height / cell))
  for (let p = 0; p < width * height; p++) {
    let d = 0
    for (let c = 0; c < 3; c++) d += Math.abs(x!.data[p * 3 + c]! - y!.data[p * 3 + c]!)
    d /= 3
    sum += d
    if (d > 24) over++
    blocks[Math.floor(Math.floor(p / width) / cell) * Math.ceil(width / cell) + Math.floor((p % width) / cell)]! += d / cell / cell
  }
  let worst = 0
  for (let k = 0; k < blocks.length; k++) if (blocks[k]! > blocks[worst]!) worst = k
  const across = Math.ceil(width / cell)
  rows.push(`${name.replace('.png', '').padEnd(34)} mean ${(sum / width / height).toFixed(3)} over24 ${over} worst patch ${blocks[worst]!.toFixed(1)} at ${(worst % across) * cell},${Math.floor(worst / across) * cell}`)
}
console.log(rows.join('\n'))
