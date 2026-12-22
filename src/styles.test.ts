import { expect, test } from 'bun:test'

const stylesheet = await Bun.file(new URL('./styles.css', import.meta.url)).text()
const rules = [...stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selectors: (selector ?? '').split(',').map((each) => each.trim()),
  body: body ?? '',
}))
const hides = /(display:\s*none|visibility:\s*hidden|opacity:\s*0\s*;)/
const away =
  /^\.(is-paused|is-photo|is-garage|panel-open|drive\[data-directing="true"\]\[data-idle="true"\]) /

test('nothing hides boost while someone is driving', () => {
  const hidden = rules
    .filter((rule) => hides.test(rule.body))
    .flatMap((rule) => rule.selectors)
    .filter((selector) => /\.(driving|line-charge|touch-boost)(?![\w-])/.test(selector))
    .filter((selector) => !away.test(selector))
    .filter((selector) => !/line-(restart|limit)/.test(selector))
  expect(hidden).toEqual(['.line .line-charge'])
  const touch = stylesheet.slice(
    stylesheet.indexOf('@media (pointer: coarse) {\n  .touch-controls'),
  )
  expect(touch).toContain('.line .line-charge')
  expect(touch.indexOf('display: flex')).toBeLessThan(touch.indexOf('.line .line-charge'))
  expect(touch).toContain('scaleX(var(--charge, 1))')
})

test('text on a phone is never smaller than 13 px', () => {
  const small = rules.filter((rule) => {
    const size = /font-size:\s*(\d+)px/.exec(rule.body)
    return size && Number(size[1]) < 13
  })
  expect(small.map((rule) => rule.selectors.join(', '))).toEqual([])
})

test('the driving display and the pause button hide on the same rule and at the same pace', () => {
  const idle = rules.filter((rule) => rule.selectors.some((each) => /data-idle/.test(each)))
  expect(idle.length).toBe(1)
  const last = idle[0]?.selectors.map((each) => each.split(' ').at(-1)) ?? []
  expect(last).toContain('.driving')
  expect(last).toContain('.pause-button')
  const pace = (selector: string) =>
    rules
      .filter((rule) => rule.selectors.includes(selector))
      .map((rule) => /transition:\s*(opacity [^;]+);/.exec(rule.body)?.[1])
      .find(Boolean)
  expect(pace('.driving')).toBe('opacity 0.4s')
  expect(pace('.pause-button')).toBe(pace('.driving'))
})

test('no screen announces its own features or makes small talk', async () => {
  const chatter =
    /offline (ready|adventure)|works without the internet|take your time|road can wait|wandering|quiet moment|little memory|little more adventure|no destination|no finish lines/i
  const screens = [
    'Drive.tsx',
    'useDrive.ts',
    ...new Bun.Glob('components/*.tsx').scanSync(import.meta.dir),
  ]
  const talking: string[] = []
  for (const screen of screens) {
    const text = await Bun.file(new URL(screen, import.meta.url)).text()
    if (chatter.test(text)) talking.push(screen)
  }
  expect(screens.length).toBeGreaterThan(5)
  expect(talking).toEqual([])
})
