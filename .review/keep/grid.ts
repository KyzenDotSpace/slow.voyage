import sharp from 'sharp'
import { landscapeIds } from '../../src/game/landscapes'
const [dir = '', out = '', looks = 'day,rain,night', tail = '-whole'] = process.argv.slice(2)
const list = looks.split(','), w = 420, h = 236
const parts = []
for (const [y, land] of landscapeIds.entries())
  for (const [x, look] of list.entries())
    parts.push({ input: await sharp(`${dir}/${land}-${look}${tail}.png`).resize(w, h).toBuffer(), left: x * w, top: y * h })
await sharp({ create: { width: w * list.length, height: h * landscapeIds.length, channels: 3, background: '#000' } }).composite(parts).jpeg({ quality: 85 }).toFile(out)
