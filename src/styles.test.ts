import { expect, test } from 'bun:test'

const stylesheet = await Bun.file(new URL('./styles.css', import.meta.url)).text()
const rules = [...stylesheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: (selector ?? '').trim(),
  body: body ?? '',
}))

test('tabular figures survive minification because no rule also sets the font shorthand', () => {
  const tabular = rules.filter((rule) => /font-variant-numeric\s*:\s*tabular-nums/.test(rule.body))
  expect(tabular.map((rule) => rule.selector)).toEqual(
    expect.arrayContaining(['.gauge-speed', '.odometer']),
  )
  const mixed = tabular.filter((rule) => /(^|[;\s])font\s*:/.test(rule.body))
  expect(mixed.map((rule) => rule.selector)).toEqual([])
})

test('on touch screens held upright the callout sits below the top-left minimap and its odometer', () => {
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
  const odometer = 24
  expect(Number(callout?.[1])).toBeGreaterThanOrEqual(
    Number(map?.[2]) + Number(map?.[1]) + odometer,
  )
})
