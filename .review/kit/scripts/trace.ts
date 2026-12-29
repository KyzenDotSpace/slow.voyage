import { air, energy, launch, lying, setting, step, World } from './measure'

const [landscape, seedText, vehicle, nText, from = '0', to = '30', every = '0.5'] = process.argv.slice(2) as string[]
const settings = setting(landscape!, Number(seedText), vehicle!)
const world = new World(settings)
const { car, input } = launch(world, Number(nText))
let next = Number(from)

for (let i = 0; i * step < Number(to); i++) {
  const t = i * step
  const before = energy(car)
  car.update(step, input(t), settings)
  const gain = energy(car) - before
  const sudden = gain > 0.3
  if (t < Number(from) || (t < next && !sudden)) continue
  if (t >= next) next += Number(every)
  const ground = world.surface(car.x, car.s, car.y)
  console.log(
    [
      t.toFixed(3),
      lying(car) ? 'lies  ' : 'wheels',
      `air ${air(car, world).toFixed(2)}`,
      `x ${car.x.toFixed(1)} s ${car.s.toFixed(1)} y ${car.y.toFixed(1)}`,
      `slope ${ground.slopeX.toFixed(2)} ${ground.slopeS.toFixed(2)}`,
      `speed ${Math.hypot(car.speed, car.lateralSpeed).toFixed(1)} up ${car.verticalSpeed.toFixed(1)}`,
      `roll ${car.roll.toFixed(2)} pitch ${car.pitch.toFixed(2)} yaw ${car.yaw.toFixed(2)}`,
      `energy ${energy(car).toFixed(1)} m${sudden ? ` GAINED ${gain.toFixed(2)} m IN ONE STEP` : ''}`,
    ].join('  '),
  )
}
