import { air, CarPhysics, energy, follow, lying, moves, neutralInput, setting, step, turnOf, World } from './measure'

const [steepText, shape, vehicle, out] = process.argv.slice(2) as [string, string, string, string]
const steep = Number(steepText)
const settings = setting('desert', 1, vehicle)
const world = new World(settings)
const floor = 500,
  top = 508
world.guardrail = () => false
world.surface = (x: number) => {
  const face = floor + (x - 62) * steep
  const plain = { slopeS: 0, onRoad: false, sand: false }
  if (shape === 'face') return { ...plain, height: face, slopeX: steep }
  const height = Math.min(top, Math.max(floor, face))
  return { ...plain, height, slopeX: face > floor && face < top ? steep : 0 }
}

const rows = []
for (const speed of [2, 6, 15])
  for (const yaw of [0, 0.8, 1.57])
    for (const roll of [1.4, 2.2, 3.1, -2.2])
      for (const pitch of [0, 0.4]) {
        const car = new CarPhysics(world)
        car.trunks = () => []
        car.fences = () => {}
        car.reset(20)
        Object.assign(car, {
          x: shape === 'face' ? 58 : 57,
          s: 20,
          yaw,
          speed: -speed * Math.sin(yaw),
          lateralSpeed: speed * Math.cos(yaw),
          roll,
          pitch,
          y: 503,
        })
        car.y += (shape === 'face' ? 0.5 : 1) - air(car, world)
        const began = energy(car)
        let gain = 0,
          gainAt = 0,
          fastest = 0,
          highest = 0,
          still = -1
        const drive = () => {
          const before = car.roll
          car.update(step, neutralInput, settings)
          return turnOf(before, car.roll)
        }
        const seconds = shape === 'face' ? 2 : 20
        let i = 0
        for (; i < seconds / step; i++) {
          drive()
          const more = energy(car) - began
          if (more > gain) {
            gain = more
            gainAt = i * step
          }
          fastest = Math.max(fastest, Math.hypot(car.speed, car.lateralSpeed, car.verticalSpeed))
          if (shape === 'wall') highest = Math.max(highest, air(car, world))
          still = moves(car) < 0.4 ? (still < 0 ? i * step : still) : -1
        }
        const end = lying(car)
        const settled = shape === 'face' || still >= 0 ? still : follow(car, drive, i, 120)
        rows.push({
          id: `slope ${steep} ${shape} ${vehicle} speed ${speed} yaw ${yaw} roll ${roll} pitch ${pitch}`,
          shape,
          vehicle,
          gain,
          gainAt,
          fastest,
          highest,
          still,
          settled,
          end,
        })
      }

await Bun.write(out, JSON.stringify(rows))
console.log('step', step, 'starts', rows.length)
