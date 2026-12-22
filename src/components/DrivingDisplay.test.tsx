import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { initial } from '../drive-state'
import { DrivingCallouts } from '../game/callouts'
import type { DriveState } from '../game/engine'
import { defaults, vehicles } from '../game/world'
import { TelemetryStore } from '../telemetry'
import { DrivingDisplay } from './DrivingDisplay'

const draw = (state: Partial<DriveState>, settings = defaults) =>
  renderToStaticMarkup(
    <DrivingDisplay
      store={new TelemetryStore({ ...initial, ...state })}
      settings={settings}
      callouts={new DrivingCallouts()}
      read={() => null}
      touch={() => {}}
    />,
  )

test('boost is on the driving display in every vehicle, camera and assistance mode', () => {
  for (const vehicle of vehicles)
    for (const camera of ['chase', 'bonnet', 'door', 'cockpit', 'cinematic'] as const)
      for (const assistance of ['off', 'steer', 'speed', 'full'] as const)
        for (const nitro of [0, 0.4, 1]) {
          const html = draw({ assistance, nitro }, { ...defaults, vehicle, camera })
          expect(html).toContain('line-charge')
          expect(html).toContain('touch-boost')
          expect(html).toContain('>Boost<')
        }
})

test('the boost key is named until boost has been used', () => {
  expect(draw({})).toContain('Shift to boost')
  expect(draw({ controller: 'connected' })).toContain('RB to boost')
  expect(draw({ assistance: 'full' })).not.toContain('to boost')
})

test('the only words under the speed are the boost hint and autodrive when nothing is passed', () => {
  const word = (html: string) => /<p class="line-word"[^>]*>([^<]*)</.exec(html)?.[1]
  expect(word(draw({}))).toBe('Shift to boost')
  expect(word(draw({ assistance: 'full' }))).toBe('Autodrive')
})

test('nothing on the driving display comes or goes on a timer of its own', async () => {
  const source = await Bun.file(new URL('./DrivingDisplay.tsx', import.meta.url)).text()
  expect(source).not.toMatch(/setTimeout|setInterval/)
})

test('speed follows the chosen units', () => {
  expect(draw({ speed: 27.7778 })).toContain('>100<')
  expect(draw({ speed: 27.7778 }, { ...defaults, units: 'mi' })).toContain('>62<')
})
