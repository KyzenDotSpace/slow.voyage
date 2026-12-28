import { open, rig, save } from './lab'
const t = () => performance.now()
let a = t()
const say = (n: string) => { console.log(n, Math.round(t() - a), 'ms'); a = t() }
const lab = await open({ build: '18', settings: { landscape: 'forest' }, width: 1280, height: 720 })
say('open'); await rig(lab.page, 'start'); await rig(lab.page, 'skip', 60); say('skip 60'); await rig(lab.page, 'skip', 60); say('skip 60')
await rig(lab.page, 'run', 1); say('draw 1'); await rig(lab.page, 'run', 5); say('draw 5')
await save(lab.page, '.review/shots/t0.png'); say('save'); console.log(await rig(lab.page, 'where'), lab.problems)
await lab.page.evaluate(() => { const v = (window as any).voyage; v.setSettings({ ...v.settings, daylight: 'night' }) })
await rig(lab.page, 'skip', 60); say('night skip 60'); await rig(lab.page, 'run', 1); say('draw'); await rig(lab.page, 'run', 5); say('5'); await save(lab.page, '.review/shots/t1.png')
await lab.close(); process.exit(0)
