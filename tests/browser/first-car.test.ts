import { expect } from 'bun:test'
import { check } from './harness'

check(
  'another car chosen while the road is prepared does not stop the start',
  90000,
  async (run) => {
    const file = Promise.withResolvers<void>()
    const session = await run.session({
      lowest: true,
      graphicsCard: true,
      small: true,
      prepare: (page) =>
        page.route(/\/assets\/touring-[^/]+\.glb$/, async (route) => {
          await file.promise
          await route.continue()
        }),
    })
    const { page, errors, fixture } = session
    try {
      run.phase('page load')
      await page.goto(fixture.url)
      await page.locator('.top-actions [aria-label="Open settings"]').click({ timeout: 20000 })
      await page.getByRole('tab', { name: 'vehicle', exact: true }).click()
      expect(await page.locator('.intro.is-ready').count()).toBe(0)
      await page.locator('.engine-current').first().click()
      await page.locator('.engine-popover .engine-option', { hasText: 'Roadster' }).first().click()
      await page.getByRole('button', { name: 'Close settings' }).click()
      await page.waitForSelector('.settings-panel', { state: 'detached' })
      run.phase('the other car')
      await page.waitForSelector('canvas[data-vehicle-shown="roadster"]', {
        state: 'attached',
        timeout: 30000,
      })
      file.resolve()
      await run.start(session)
      expect(errors).toEqual([])
    } finally {
      file.resolve()
    }
  },
)
