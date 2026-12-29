const root = process.argv[2]!, name = process.argv[3]!
const { neutralInput } = await import(`${root}/src/game/controls.ts`)
const { CarPhysics } = await import(`${root}/src/game/physics.ts`)
const { defaults, World } = await import(`${root}/src/game/world.ts`)
class Pad extends World {
  road() { return { x: 0, y: 0, dx: 0, dy: 0, yaw: 0, bank: 0 } }
  surface() { return { height: 0, onRoad: true, sand: false, verge: false, slopeX: 0, slopeS: 0 } }
  guardrail() { return false }
}
const dt = 1 / 120, deg = 180 / Math.PI
function go(vehicle: string, weather: string, kmh: number, at: number, extra = {}) {
  const settings = { ...defaults, vehicle, weather, ...extra }
  const car: any = new CarPhysics(new (Pad as any)(settings)); car.trunks = () => []; car.reset(at)
  for (let i = 0; i < 240; i++) car.update(dt, { ...neutralInput }, settings)
  car.speed = kmh / 3.6; car.lateralSpeed = car.yawRate = 0
  let slip = 0, settle = 0, most = 0; const from = car.x; let across = 0
  for (let i = 0; i < 480; i++) { const t = i * dt; car.speed = kmh / 3.6
    car.update(dt, { ...neutralInput, steer: t < 1 ? 1 : 0, steeringSource: 'digital' }, settings)
    const b = Math.abs(Math.atan2(car.lateralSpeed, Math.abs(car.speed)) * deg); slip = Math.max(slip, b); most = Math.max(most, Math.abs(car.yawRate * car.speed / 9.81))
    if (t < 1) across = Math.abs(car.x - from); else if (Math.abs(car.yawRate) > 0.03 || b > 0.5) settle = t - 1 }
  return { slip, settle, across, most }
}
const all: any = {}
for (const weather of ['clear', 'overcast', 'rain', 'storm']) for (const v of ['touring', 'hatchback', 'supercar', 'pickup', 'bus', 'motorcycle']) for (const kmh of [40, 60, 90, 130]) {
  const r = [0, 50, 137, 300, 412, 690, 1111, 2050].map((at) => go(v, weather, kmh, at))
  const mean = (k: string) => r.reduce((a: number, b: any) => a + b[k], 0) / r.length
  console.log([name, weather, v, kmh, mean('slip').toFixed(1), Math.max(...r.map((x) => x.slip)).toFixed(1), mean('settle').toFixed(2), mean('across').toFixed(2), mean('most').toFixed(2)].join('\t'))
}
