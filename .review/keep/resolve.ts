import { resolved, shaderWeight } from '../../src/game/shader-weight'
for (const file of process.argv.slice(2)) {
  const text = resolved(await Bun.file(file).text(), { __VERSION__: 300, GL_ES: 1 })
  await Bun.write(file.replace('.glsl', '.out'), text.replace(/\n\s*\n+/g, '\n'))
  const name = /roadSnow|roadDust|asphalt/i.test(text) ? 'road' : ''
  console.log(file, name, /discard/.test(text), JSON.stringify(shaderWeight(text.replace(/layout\([^)]*\)/g,''))))
}
