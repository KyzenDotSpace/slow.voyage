import sharp from 'sharp'
const b = await sharp({create:{width:1,height:1,channels:3,background:'#000'}}).avif({quality:1,effort:0,chromaSubsampling:'4:4:4'}).toBuffer()
await Bun.write('src/start-failure.ts', `export const startWords = {
  road: 'The renderer could not prepare the road. Reload to try again.',
  graphics:
    'The road needs WebGL to render. Enable hardware acceleration in your browser, then reload to try again.',
  old: 'This browser is too old for the game. Update it and come back.',
}

export const avifPixel =
  'data:image/avif;base64,${b.toString('base64')}'

export const avifPatience = 1000

export async function readsAvif(
  picture: Pick<HTMLImageElement, 'src' | 'decode'> = new Image(),
  patience = avifPatience,
) {
  picture.src = avifPixel
  const late = new Promise<boolean>((resolve) => setTimeout(resolve, patience, true))
  try {
    return await Promise.race([picture.decode().then(() => true), late])
  } catch {
    return false
  }
}

export async function explainFailure(
  usual: string,
  drawsWebGl2 = typeof WebGL2RenderingContext !== 'undefined',
  reads: () => Promise<boolean> = readsAvif,
) {
  return drawsWebGl2 && (await reads()) ? usual : startWords.old
}
`)
await Bun.write('src/start-failure.test.ts', `import { expect, test } from 'bun:test'
import sharp from 'sharp'
import { avifPatience, avifPixel, explainFailure, readsAvif, startWords } from './start-failure'

const picture = (decode: () => Promise<void>) => ({ src: '', decode })

test('a failed start keeps its usual words while the browser can run the game', async () => {
  for (const usual of [startWords.road, startWords.graphics])
    expect(await explainFailure(usual, true, async () => true)).toBe(usual)
})

test('a browser that cannot read the pictures is told to update, never to reload', async () => {
  for (const usual of [startWords.road, startWords.graphics])
    expect(await explainFailure(usual, true, async () => false)).toBe(startWords.old)
  expect(startWords.old).toBe('This browser is too old for the game. Update it and come back.')
})

test('a browser without WebGL 2 is told to update without a look at pictures', async () => {
  let looked = 0
  const reads = async () => {
    looked++
    return true
  }
  expect(await explainFailure(startWords.graphics, false, reads)).toBe(startWords.old)
  expect(looked).toBe(0)
})

test('the picture check decodes one AVIF pixel once', async () => {
  let decoded = 0
  const read = picture(async () => {
    decoded++
  })
  expect(await readsAvif(read)).toBe(true)
  expect(read.src).toBe(avifPixel)
  expect(decoded).toBe(1)
  const [kind, data = ''] = avifPixel.split(',')
  expect(kind).toBe('data:image/avif;base64')
  const { width, height, format } = await sharp(Buffer.from(data, 'base64')).metadata()
  expect({ width, height, format }).toEqual({ width: 1, height: 1, format: 'heif' })
})

test('a refused picture and a browser that cannot decode on request both count as unreadable', async () => {
  expect(await readsAvif(picture(() => Promise.reject(new Error('EncodingError'))))).toBe(false)
  expect(await readsAvif({ src: '' } as HTMLImageElement)).toBe(false)
})

test('a decode that never answers does not hold the message and does not blame the browser', async () => {
  expect(avifPatience).toBeLessThanOrEqual(1000)
  expect(await readsAvif(picture(() => new Promise(() => {})), 5)).toBe(true)
})
`)
const edit = async (p: string, pairs: [string,string][]) => { let t = await Bun.file(p).text(); for (const [a,b] of pairs) { if (t.split(a).length!==2) throw new Error(p+a); t=t.replace(a,()=>b)} await Bun.write(p,t)}
await edit('src/useDrive.ts', [
["import { TelemetryStore } from './telemetry'", "import { explainFailure, startWords } from './start-failure'\nimport { TelemetryStore } from './telemetry'"],
["    let shown = ''\n    setReady(false)\n", `    let shown = ''
    let left = false
    const explain = async (usual: string) => {
      const words = await explainFailure(usual)
      if (!left) setError(words)
    }
    setReady(false)
`],
[`      instance.onError = () =>
        setError('The renderer could not prepare the road. Reload to try again.')
`, `      instance.onError = () => void explain(startWords.road)
`],
[`      setError(
        'The road needs WebGL to render. Enable hardware acceleration in your browser, then reload to try again.',
      )
`, `      void explain(startWords.graphics)
`],
["    return () => {\n      odometer.keep()\n", "    return () => {\n      left = true\n      odometer.keep()\n"],
])
await edit('tests/browser/drive.test.ts', [["const landscapeHalves = [", `check('a browser that cannot read AVIF is told to update', 90000, async (run) => {
  const { page, fixture } = await run.session({
    prepare: async (page) => {
      await page.route(/\\.avif$/, (route) =>
        route.fulfill({ contentType: 'image/avif', body: 'unreadable' }),
      )
      await page.addInitScript(refuseAvif)
    },
  })
  run.phase('failed page load')
  await page.goto(fixture.url)
  await page
    .getByText('This browser is too old for the game. Update it and come back.')
    .waitFor({ timeout: 60000 })
  expect(await page.getByText('Reload to try again.').count()).toBe(0)
  expect(await page.locator('.intro .primary-button').isDisabled()).toBe(true)
})

const landscapeHalves = [`],
["async function reachGarage(", `function refuseAvif() {
  const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...source,
    set(url: string) {
      source?.set?.call(this, url.startsWith('data:image/avif') ? 'data:image/avif,unreadable' : url)
    },
  })
  const decode = window.createImageBitmap
  Reflect.set(window, 'createImageBitmap', (image: ImageBitmapSource, ...rest: []) =>
    image instanceof Blob && image.type === 'image/avif'
      ? Promise.reject(new DOMException('The source image could not be decoded.'))
      : decode(image, ...rest),
  )
}

async function reachGarage(`]])
