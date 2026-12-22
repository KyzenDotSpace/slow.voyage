import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { initial } from '../drive-state'
import type { DriveState } from '../game/engine'
import { TelemetryStore } from '../telemetry'
import { BoostButton, Gauge } from './Dashboard'

const store = (state: Partial<DriveState>) => new TelemetryStore({ ...initial, ...state })
const gauge = (state: Partial<DriveState>, revs = true) =>
  renderToStaticMarkup(
    <Gauge
      store={store(state)}
      units="km"
      manual={false}
      revs={revs}
      redline={6500}
      live={() => null}
      onNeutral={() => {}}
    />,
  )

test('the dial names boost and shows its charge in every assistance mode, with or without revs', () => {
  for (const assistance of ['off', 'steer', 'speed', 'full'] as const)
    for (const revs of [true, false])
      for (const nitro of [0, 0.4, 1]) {
        const html = gauge({ assistance, nitro }, revs)
        expect(html).toContain('BOOST')
        expect(html).toContain(`stroke-dasharray="${nitro} 1"`)
      }
})

test('the dial shows that boost is burning', () => {
  expect(gauge({ boost: true })).toContain('data-boosting="true"')
  expect(gauge({ boost: false })).toContain('data-boosting="false"')
})

test('the phone button fills with the same charge', () => {
  const html = renderToStaticMarkup(<BoostButton store={store({ nitro: 0.4 })} touch={() => {}} />)
  expect(html).toContain('--charge:0.4')
  expect(html).toContain('aria-label="Boost"')
})
