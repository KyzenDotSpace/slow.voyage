import { air, CarPhysics, lying, moves, neutralInput, setting, step, World } from './measure'

const [ground, vehicle, out] = process.argv.slice(2) as [string, string, string]
const settings = setting('desert', 1, vehicle)
const world = new World(settings)
const slopeX = 0.3
world.guardrail = () => false
world.surface = (x: number) => ({
  height: 500 + (x - 60) * slopeX,
  slopeX,
  slopeS: 0,
  onRoad: ground === 'road',
  sand: false,
})

const rows = []
for (const drop of [0.3, 1, 2])
  for (const yaw of [0, 0.8, 1.57])
    for (const roll of [1.6, 2.4, 3.1, -2.4])
      for (const pitch of [0, 0.3]) {
        const car = new CarPhysics(world)
        car.trunks = () => []
        car.fences = () => {}
        car.reset(20)
        Object.assign(car, { x: 60, s: 20, yaw, speed: 0, lateralSpeed: 0, roll, pitch, y: 503 })
        car.y += drop - air(car, world)
        let still = -1
        for (let i = 0; i < 20 / step; i++) {
          car.update(step, neutralInput, settings)
          const rests = !lying(car) || moves(car) < 0.3
          still = rests ? (still < 0 ? i * step : still) : -1
        }
        rows.push({
          id: `slope 0.3 ${ground} ${vehicle} drop ${drop} yaw ${yaw} roll ${roll} pitch ${pitch}`,
          still,
          end: lying(car),
        })
      }

await Bun.write(out, JSON.stringify(rows))
console.log('step', step, 'starts', rows.length)
