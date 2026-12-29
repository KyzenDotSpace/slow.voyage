const root = process.argv[2]!, name = process.argv[3]!
const { neutralInput } = await import(`${root}/src/game/controls.ts`)
const { CarPhysics } = await import(`${root}/src/game/physics.ts`)
const { defaults, World } = await import(`${root}/src/game/world.ts`)
class Pad extends World { road() { return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 } } surface() { return { height: 0, onRoad: true, sand: false, verge: false, slopeX: 0, slopeS: 0 } } guardrail() { return false } }
const dt = 1 / 120, deg = 180 / Math.PI
const cases: [string, any][] = [['full gas', { throttle: 1 }], ['boost', { throttle: 1, boost: true }], ['lift', { throttle: 0 }], ['brake', { brake: 0.5 }]]
for (const weather of ['clear', 'rain']) for (const v of ['touring', 'hatchback', 'supercar', 'roadster', 'pickup']) for (const [label, extra] of cases) for (const kmh of [50, 90]) {
  let slip = 0, most = 0, settle = 0; const n = 6
  for (const at of [0, 137, 300, 412, 690, 1111]) {
    const settings = { ...defaults, vehicle: v, weather }; const car: any = new CarPhysics(new (Pad as any)(settings)); car.trunks = () => []; car.reset(at)
    for (let i = 0; i < 240; i++) car.update(dt, { ...neutralInput }, settings)
    car.speed = kmh / 3.6; car.lateralSpeed = car.yawRate = 0; let peak = 0, calm = 0
    for (let i = 0; i < 600; i++) { const t = i * dt; car.update(dt, { ...neutralInput, ...(t < 2 ? extra : {}), steer: t < 2 ? 1 : 0, steeringSource: 'digital' }, settings); const b = Math.abs(Math.atan2(car.lateralSpeed, Math.max(1, Math.abs(car.speed))) * deg); peak = Math.max(peak, b); if (t > 2 && (Math.abs(car.yawRate) > 0.03 || b > 0.5)) calm = t - 2 }
    slip += peak / n; most = Math.max(most, peak); settle += calm / n
  }
  console.log([weather, v, label.replace(' ', '-'), kmh, slip.toFixed(1), most.toFixed(1), settle.toFixed(2)].join(' '))
}
