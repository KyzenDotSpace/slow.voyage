import { routes } from './game'
import { places, wayLength } from './places'

for (const name of (process.argv[2] ?? 'canyon-day').split(','))
  console.log(
    name,
    JSON.stringify(
      await routes({ [name]: places[name as keyof typeof places] }, wayLength),
    ),
  )
process.exit(0)
