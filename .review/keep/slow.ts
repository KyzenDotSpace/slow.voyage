import { streamOnce } from '../../scripts/stream-steps'
for (const every of [true]) {
  const t = performance.now()
  const r = await streamOnce({ root: '.review/base/client', landscape: 'forest', season: 'summer', profile: '.review/keep/every' }, { frames: 900, warm: 60, speed: 69.4, clock: 'still', hashes: false, bare: false, every })
  console.log(every, performance.now() - t, r.packed.length, r.frames.reduce((a, b) => a + b, 0))
}
process.exit(0)
