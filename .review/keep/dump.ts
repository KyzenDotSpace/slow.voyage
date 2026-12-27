import { programsFor } from '../../src/game/ground-probe'
const { main, head } = programsFor('highlands', false, 'summer', true)
await Bun.write(process.argv[2]!, main); await Bun.write(process.argv[2]! + '.head', head)
