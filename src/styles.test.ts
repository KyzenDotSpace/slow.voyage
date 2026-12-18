import { expect, test } from 'bun:test'

const rules = [
  ...(await Bun.file(new URL('./styles.css', import.meta.url)).text()).matchAll(
    /([^{}]+)\{([^{}]*)\}/g,
  ),
].map(([, selector, body]) => ({ selector: (selector ?? '').trim(), body: body ?? '' }))

test('tabular figures survive minification because no rule also sets the font shorthand', () => {
  const tabular = rules.filter((rule) => /font-variant-numeric\s*:\s*tabular-nums/.test(rule.body))
  expect(tabular.map((rule) => rule.selector)).toEqual(
    expect.arrayContaining(['.gauge-speed', '.place-ahead']),
  )
  const mixed = tabular.filter((rule) => /(^|[;\s])font\s*:/.test(rule.body))
  expect(mixed.map((rule) => rule.selector)).toEqual([])
})
