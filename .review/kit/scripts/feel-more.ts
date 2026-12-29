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
function car0(vehicle: string, weather: string, kmh: number) {
  const settings = { ...defaults, vehicle, weather }; const car: any = new CarPhysics(new (Pad as any)(settings)); car.trunks = () => []; car.reset(300)
  for (let i = 0; i < 240; i++) car.update(dt, { ...neutralInput }, settings)
  car.speed = kmh / 3.6; car.lateralSpeed = car.yawRate = 0; return { car, settings }
}
for (const weather of ['clear', 'rain']) for (const v of ['touring', 'hatchback', 'supercar', 'roadster', 'pickup', 'bus', 'motorcycle']) {
  const b = car0(v, weather, 100); let d = 0, i = 0; for (; i < 2400 && b.car.speed > 0.3; i++) { b.car.update(dt, { ...neutralInput, brake: 1 }, b.settings); d += b.car.speed * dt }
  const c = car0(v, weather, 120); let g = 0, n = 0, s = 0; for (let k = 0; k < 480; k++) { c.car.speed = 120 / 3.6; c.car.update(dt, { ...neutralInput, steer: 1, throttle: 0.4, steeringSource: 'digital' }, c.settings); if (k > 240) { g += Math.abs(c.car.yawRate * c.car.speed / 9.81); s = Math.max(s, Math.abs(Math.atan2(c.car.lateralSpeed, c.car.speed) * deg)); n++ } }
  const z = car0(v, weather, 90); let peak = 0, lag = 0, m = 0; for (let k = 0; k < 720; k++) { const t = k * dt, want = Math.floor(t / 0.8) % 2 ? -1 : 1; z.car.speed = 25; z.car.update(dt, { ...neutralInput, steer: want, steeringSource: 'digital' }, z.settings); peak = Math.max(peak, Math.abs(Math.atan2(z.car.lateralSpeed, z.car.speed) * deg)); if (Math.sign(z.car.yawRate) !== want) lag += dt; m++ }
  console.log([weather, v, 'brake100', d.toFixed(1), 'curve120g', (g / n).toFixed(2), 'slip', s.toFixed(1), 'slalom slip', peak.toFixed(1), 'late s', lag.toFixed(2), name].join('\t'))
}
