import { expect } from 'bun:test'
import { check } from './harness'

check('the result of a race is readable as a whole on a phone', 90000, async (run) => {
  const session = await run.session({ phone: true, lowest: true })
  const { page, errors, fixture } = session
  run.phase('page load')
  await page.goto(fixture.url)
  await run.start(session)
  for (const [width, height] of [
    [844, 390],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const [title, count, button] of [
      ['Maximilian Berger won the cup', 'Race 5 of 5', 'Again'],
      ['Maximilian Berger won the cup', 'Race 5 of 5', ''],
      ['Maximilian Berger won', 'Race 4 of 5', 'Next race'],
      ['Maximilian Berger won', 'Race 4 of 5', ''],
    ] as const) {
      const covered = await page.evaluate(
        ([title, count, button]) => {
          const card = document.createElement('section')
          card.className = 'race-result'
          card.innerHTML = `<button class="race-places"><strong>${title}<small>${count}</small></strong>${'<span><small>1</small><b>Maximilian Berger</b><em>0:42.47</em><u>50</u></span>'.repeat(4)}</button>${button && `<button class="secondary-button">${button}</button>`}`
          document.querySelector('main')?.append(card)
          const words = document.createRange()
          words.selectNodeContents(card.querySelector('strong')?.firstChild as Node)
          const boxes = new Map<string, DOMRect>([['title', words.getBoundingClientRect()]])
          for (const [name, selector] of [
            ['count', '.race-result strong small'],
            ['last row', '.race-result .race-places > span:last-child'],
            ['button', '.race-result > .secondary-button'],
            ['speed', '.gauge-speed'],
          ] as const) {
            const box = document.querySelector(selector)?.getBoundingClientRect()
            if (box) boxes.set(name, box)
          }
          const whole = card.getBoundingClientRect()
          const faults: string[] = []
          for (const [name, box] of boxes) {
            if (!box.width) faults.push(`${name} is hidden`)
            if (name !== 'speed' && (box.left < whole.left || box.right > whole.right))
              faults.push(`${name} leaves the card`)
            for (const [other, next] of boxes)
              if (
                name < other &&
                box.left < next.right &&
                next.left < box.right &&
                box.top < next.bottom &&
                next.top < box.bottom
              )
                faults.push(`${name} and ${other} cover each other`)
          }
          const speed = boxes.get('speed')
          if (!speed) faults.push('no speed')
          else if (whole.bottom > speed.top) faults.push('the card covers the speed')
          card.remove()
          return faults
        },
        [title, count, button],
      )
      expect({ width, title, button, covered }).toEqual({ width, title, button, covered: [] })
    }
  }
  expect(errors.filter((error) => !error.includes('ERR_CONNECTION_REFUSED'))).toEqual([])
})
