import { expect, test } from 'bun:test'
import sharp from 'sharp'
import { areaRows, leanDecoder, leanLookups, leanWeights } from './lean-ultra'

const read = (path: string) => Bun.file(new URL(`../node_modules/${path}`, import.meta.url)).text()
const pictures = /data:image\/\w+;base64,([A-Za-z0-9+/=]+)/g

test('the edge smoothing pictures keep every pixel the shader reads', async () => {
  const code = await read('postprocessing/build/index.js')
  const lean = await leanLookups(code)
  const opened = (text: string) =>
    Promise.all(
      [...text.matchAll(pictures)].map(([, body = '']) =>
        sharp(Buffer.from(body, 'base64'))
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true }),
      ),
    )
  const [before, after] = await Promise.all([opened(code), opened(lean)])
  expect(before).toHaveLength(2)
  for (const [at, { data, info }] of before.entries()) {
    expect(after[at]?.info).toMatchObject({ width: info.width, height: info.height })
    const seen = Math.min(info.height, areaRows) * info.width * 4
    expect(after[at]?.data.subarray(0, seen).equals(data.subarray(0, seen))).toBe(true)
  }
  expect(Math.max(...before.map(({ info }) => info.height)) / 7).toBeLessThan(areaRows)
  expect(code.length - lean.length).toBeGreaterThan(60000)
})

test('only the weights of the denoiser that stays off are left out', async () => {
  const code = await read('n8ao/dist/N8AO.js')
  const lean = leanWeights(code)
  expect(code.length - lean.length).toBeGreaterThan(20000)
  const words = (text: string) => text.replace(/JSON\.parse\('.*?'\)/g, '')
  expect(words(lean)).toBe(words(code))
  for (const file of new Bun.Glob('src/**/*.ts').scanSync()) {
    if (file.endsWith('.test.ts')) continue
    expect(await Bun.file(file).text()).not.toMatch(/neuralDenoise|setQualityMode/)
  }
})

test('only the mesh decoder for browsers without wide instructions is left out', async () => {
  const code = await read('three/examples/jsm/libs/meshopt_decoder.module.js')
  const lean = leanDecoder(code)
  expect(code.length - lean.length).toBeGreaterThan(9000)
  const words = (text: string) => text.replace(/(var wasm_base =\s*)'[^']*'/, '$1')
  expect(words(lean)).toBe(words(code))
})
