import { open, rig, save } from './lab'
await Promise.all(['24', '28'].map(async (build) => {
  const lab = await open({ build, settings: { landscape: 'jungle', quality: 'high' }, width: 640, height: 360 })
  await rig(lab.page, 'start')
  await rig(lab.page, 'set', { daylight: 'sunset', camera: 'cockpit' })
  await rig(lab.page, 'go', 3500)
  await rig(lab.page, 'still')
  await rig(lab.page, 'skip', 180)
  const state = () => lab.page.evaluate(() => { const m = (window as any).voyage.mirror; return m && { drawn: m.drawn, slot: m.slot, ready: m.ready } })
  await rig(lab.page, 'run', 40)
  await save(lab.page, `.review/shots/mirror/sunset-${build}.png`)
  console.log(build, 'sunset', JSON.stringify(await state()))
  await rig(lab.page, 'set', { daylight: 'day', weather: 'rain' })
  for (const n of [6, 30, 30]) { await rig(lab.page, 'run', n); await save(lab.page, `.review/shots/mirror/rain${n === 6 ? 0 : (await state() as any).drawn}-${build}.png`); console.log(build, 'rain', JSON.stringify(await state())) }
  await lab.close()
}))
process.exit(0)
