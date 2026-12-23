import { expect, test } from 'bun:test'

const stylesheet = await Bun.file(new URL('./styles.css', import.meta.url)).text()
const rules = [...stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: (selector ?? '').trim(),
  body: body ?? '',
}))

test('tabular figures survive minification because no rule also sets the font shorthand', () => {
  const tabular = rules.filter((rule) => /font-variant-numeric\s*:\s*tabular-nums/.test(rule.body))
  expect(tabular.map((rule) => rule.selector)).toEqual(
    expect.arrayContaining(['.gauge-speed', '.trip']),
  )
  const mixed = tabular.filter((rule) => /(^|[;\s])font\s*:/.test(rule.body))
  expect(mixed.map((rule) => rule.selector)).toEqual([])
})

test('on touch screens held upright the callout sits below the top-left minimap', () => {
  const css = stylesheet
  const map =
    /\.minimap\s*\{\s*--map:\s*(\d+)px;\s*top:\s*calc\(max\(24px, env\(safe-area-inset-top\)\) \+ (\d+)px\)/.exec(
      css,
    )
  const callout =
    /\(pointer: coarse\) and \(orientation: portrait\)\s*\{\s*\.callouts\s*\{\s*top:\s*calc\(max\(24px, env\(safe-area-inset-top\)\) \+ (\d+)px\)/.exec(
      css,
    )
  expect(map).not.toBeNull()
  expect(callout).not.toBeNull()
  const gap = 24
  expect(Number(callout?.[1])).toBeGreaterThanOrEqual(Number(map?.[2]) + Number(map?.[1]) + gap)
})

test('the place name rests on the same rule and at the same pace as the drive buttons, and pause stays', () => {
  const hiding = rules.filter(
    (rule) =>
      rule.selector.startsWith('.drive[data-idle="true"]') && /opacity:\s*0/.test(rule.body),
  )
  expect(hiding.map((rule) => rule.selector.replace(/\s+/g, ' '))).toEqual([
    '.drive[data-idle="true"]:not(.panel-open, :has(.hud-actions:focus-within)) :is(.hud-rest, .place)',
  ])
  const pace = (selector: string) =>
    rules
      .filter((rule) => rule.selector === selector)
      .map((rule) => /transition:\s*(opacity [^;]+);/.exec(rule.body)?.[1])
      .find(Boolean)
  expect(pace('.place')).toBe('opacity 0.6s ease')
  expect(pace('.place')).toBe(pace('.hud-rest'))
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

test('no dead or half hidden buttons stay behind pause, settings or the garage', () => {
  const hidden = rules
    .filter((rule) => /opacity:\s*0;\s*pointer-events:\s*none/.test(rule.body))
    .map((rule) => rule.selector.replace(/\s+/g, ' '))
    .join(' ')
  for (const state of ['.is-paused', '.panel-open', '.is-garage'])
    expect(hidden).toMatch(new RegExp(`\\${state} :is\\([^)]*\\.hud-actions`))
})

test('the tool column belongs to phones held upright only', () => {
  const before = stylesheet.slice(0, stylesheet.indexOf('top: calc(100% + 4px)'))
  expect(before.slice(before.lastIndexOf('@media')).split('{')[0]).toContain('portrait')
})
