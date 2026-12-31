import { expect } from 'bun:test'
import { shownRows } from '../../src/rooms/race'
import { check } from './harness'

check('the result of a race is readable as a whole on a phone', 90000, async (run) => {
  const session = await run.session({ phone: true, lowest: true })
  const { page, errors, fixture } = session
  run.phase('page load')
  await page.goto(fixture.url)
  await run.start(session)
  const found: string[] = []
  for (const [width, height, most] of [
    [844, 390, 4],
    [667, 375, 4],
    [667, 360, 3],
    [640, 360, 3],
    [844, 340, 2],
    [568, 320, 1],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const [title, count, button] of [
      ['Maximilian Berg won the cup', 'Race 5 of 5', 'Again'],
      ['Maximilian Bergs won the cup', 'Race 5 of 5', 'Again'],
      ['Maximilian Bergs won the cup', 'Race 5 of 5', ''],
      ['Maximilian Bergs won', 'Race 4 of 5', 'Next race'],
      ['Maximilian Bergs won', 'Race 4 of 5', ''],
      ['Maximilian Bergs won', '', 'Again'],
    ] as const)
      for (const [drivers, mine] of [
        [2, 0],
        [2, 1],
        [4, 0],
        [4, 1],
        [4, 3],
        [8, 5],
        [10, 0],
        [10, 6],
        [10, 9],
      ] as const) {
        const near = shownRows(drivers, mine)
        const next = mine > 1 ? mine - 1 : mine ? 2 : 1
        const wanted = {
          4: near,
          3: [0, mine, next, ...(mine ? [] : [2])],
          2: [0, mine || 1],
          1: [mine || 1],
        }[most]
        const expected = [...new Set(wanted)].filter((row) => row < drivers).sort((a, b) => a - b)
        const faults = await page.evaluate(
          ([title, count, button, drivers, mine, near, expected]) => {
            const card = document.createElement('section')
            card.className = 'race-result'
            const rows = Array.from(
              { length: drivers },
              (_, index) =>
                `<span data-me="${index === mine}" data-far="${!near.includes(index)}"><small>${index + 1}</small><i class="face"></i><b>Maximilian Bergs</b><em>10:42.47</em><u>50</u></span>`,
            )
            card.innerHTML = `<button class="race-places"><strong>${title}${count && `<small>${count}</small>`}</strong>${rows.join('')}</button>${button && `<button class="secondary-button">${button}</button>`}`
            document.querySelector('main')?.append(card)
            const textBox = (node: Node) => {
              const words = document.createRange()
              words.selectNodeContents(node)
              const { left, right } = words.getBoundingClientRect()
              const holder = node.parentElement as HTMLElement
              const { top, height, right: edge } = holder.getBoundingClientRect()
              const { overflowX, paddingRight } = getComputedStyle(holder)
              const end =
                overflowX === 'visible' ? right : Math.min(right, edge - parseFloat(paddingRight))
              return new DOMRect(left, top, end - left, height)
            }
            const whole = card.getBoundingClientRect()
            const faults: string[] = []
            const boxes = new Map<string, DOMRect>()
            const heading = card.querySelector('strong')
            boxes.set('title', textBox(heading?.firstChild as Node))
            const counted = heading?.querySelector('small')?.firstChild
            if (counted) boxes.set('count', textBox(counted))
            const shown = [...card.querySelectorAll('.race-places > span')].filter(
              (row) => row.getBoundingClientRect().width > 0,
            )
            const places = shown.map((row) => row.querySelector('small')?.textContent).join(' ')
            if (places !== expected.map((row) => row + 1).join(' '))
              faults.push(`the places ${places} are shown`)
            if (title.includes('Berg won') && heading && heading.scrollWidth > heading.clientWidth)
              faults.push('the title is shortened')
            for (const [index, row] of shown.entries()) {
              boxes.set(`row ${index + 1}`, row.getBoundingClientRect())
              for (const part of row.querySelectorAll('small, b, em, u')) {
                const box = textBox(part.firstChild as Node)
                if (box.left < whole.left || box.right > whole.right)
                  faults.push(`${part.textContent} leaves the card`)
              }
            }
            const next = card.querySelector('.secondary-button')?.getBoundingClientRect()
            if (next) boxes.set('button', next)
            const dial = document.querySelector('.gauge')?.getBoundingClientRect()
            if (!dial?.width) faults.push('no dial')
            else {
              boxes.set('dial', dial)
              if (whole.right > dial.left && whole.left < dial.right && whole.bottom > dial.top)
                faults.push('the card covers the dial')
            }
            const names = [...boxes.keys()]
            for (const [index, name] of names.entries()) {
              const box = boxes.get(name) as DOMRect
              if (!box.width) faults.push(`${name} is hidden`)
              if (name !== 'dial' && (box.left < whole.left || box.right > whole.right))
                faults.push(`${name} leaves the card`)
              for (const other of names.slice(index + 1)) {
                const next = boxes.get(other) as DOMRect
                if (
                  box.left < next.right &&
                  next.left < box.right &&
                  box.top < next.bottom - 0.5 &&
                  next.top < box.bottom - 0.5
                )
                  faults.push(`${name} and ${other} cover each other`)
              }
            }
            card.remove()
            return faults
          },
          [title, count, button, drivers, mine, near, expected] as const,
        )
        for (const fault of faults)
          found.push(
            `${width}x${height}, ${drivers} drivers, place ${mine + 1}, ${title}, ${button}: ${fault}`,
          )
      }
  }
  expect(found).toEqual([])
  expect(errors.filter((error) => !error.includes('ERR_CONNECTION_REFUSED'))).toEqual([])
})
