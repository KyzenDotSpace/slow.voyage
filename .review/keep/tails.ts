import sharp from 'sharp'
import { landscapeIds } from '../../src/game/landscapes'
for (const d of process.argv.slice(2)) for (const l of landscapeIds) { let s = d.slice(-2) + ' ' + l
  for (const k of ['day','rain','night']) { const [a,b] = await Promise.all(['','-whole'].map((t) => sharp(`${d}/${l}-${k}${t}.png`).removeAlpha().raw().toBuffer()))
    let n = 0; for (let i = 0; i < a!.length; i++) if (Math.abs(a![i]! - b![i]!) > 8) n++; s += ` ${k} ${n}` } console.log(s) }
