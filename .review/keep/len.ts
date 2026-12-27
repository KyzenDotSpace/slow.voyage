import { compiled } from '../../src/game/ground-probe'
import { landscapeIds } from '../../src/game/landscapes'
import { defaults } from '../../src/game/world'
const c = { highlands: 42600, alpine: 37600, desert: 33700, forest: 35400, canyon: 37700, fjord: 47200, jungle: 32400 }
for (const landscape of landscapeIds) {
  const t = compiled({ ...defaults, landscape, season: 'winter' }).shader.fragmentShader
  await Bun.write(`.review/g-${landscape}.glsl`, t)
  console.log(landscape, t.length - c[landscape])
}
