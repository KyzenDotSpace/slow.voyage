import { describe, expect, it } from 'bun:test'
import { AntilockRumble, antilockRumble, type RumblePad, ShuntRumble, shuntRumble } from './rumble'
import { antilock } from './tires'

function pad() {
  const effects: { strongMagnitude: number; weakMagnitude: number; duration: number }[] = []
  const device: RumblePad = {
    connected: true,
    vibrationActuator: {
      playEffect: (_type, params) => {
        effects.push(params)
        return Promise.resolve()
      },
    },
  }
  return { device, effects }
}

function brake(rumble: AntilockRumble, pads: (RumblePad | null)[], seconds: number, speed: number) {
  let phase = antilock.entry
  for (let t = 0; t < seconds; t += 1 / 60) {
    rumble.update(pads, phase, speed)
    phase = (phase + antilock.pulse / 60) % 1
  }
}

describe('antilock rumble', () => {
  it('pulses the pad once per ABS cycle while it works', () => {
    const { device, effects } = pad()
    const rumble = new AntilockRumble()
    brake(rumble, [device], 2, 20)
    expect(effects.length).toBeGreaterThanOrEqual(antilock.pulse * 2 - 1)
    expect(effects.length).toBeLessThanOrEqual(antilock.pulse * 2 + 1)
    for (const effect of effects) {
      expect(effect.duration).toBe(antilockRumble.duration)
      expect(effect.weakMagnitude).toBeGreaterThan(effect.strongMagnitude)
      expect(effect.weakMagnitude).toBeLessThanOrEqual(1)
    }
  })

  it('stays still when ABS is idle and fades as the car stops', () => {
    const { device, effects } = pad()
    const rumble = new AntilockRumble()
    for (let i = 0; i < 120; i++) rumble.update([device], undefined, 20)
    expect(effects.length).toBe(0)
    brake(rumble, [device], 0.5, 20)
    const fast = effects.at(-1)?.weakMagnitude ?? 0
    brake(rumble, [device], 0.5, 2)
    const slow = effects.at(-1)?.weakMagnitude ?? 0
    expect(slow).toBeLessThan(fast * 0.5)
  })

  it('skips pads without a rumble motor or that are gone', () => {
    const { device, effects } = pad()
    const rumble = new AntilockRumble()
    const gone = { ...pad().device, connected: false }
    brake(
      rumble,
      [null, { connected: true }, { connected: true, vibrationActuator: null }, gone, device],
      1,
      20,
    )
    expect(effects.length).toBeGreaterThan(10)
    expect(rumble.pulses).toBe(effects.length)
  })
})

describe('shunt rumble', () => {
  it('kicks the pad once per shunt, harder for a firmer clunk', () => {
    const { device, effects } = pad()
    const rumble = new ShuntRumble()
    const line = { shunts: 4, force: 0 }
    for (let i = 0; i < 30; i++) rumble.update([device], line)
    expect(effects.length).toBe(0)
    line.shunts = 5
    line.force = 0.4
    for (let i = 0; i < 30; i++) rumble.update([device], line)
    line.shunts = 6
    line.force = 1.6
    rumble.update([device], line)
    expect(effects.length).toBe(2)
    expect(effects[0]?.duration).toBe(shuntRumble.duration)
    expect(effects[1]?.strongMagnitude).toBeGreaterThan((effects[0]?.strongMagnitude ?? 1) * 2)
    expect(effects[1]?.strongMagnitude).toBeLessThanOrEqual(1)
    expect(effects[1]?.strongMagnitude).toBeGreaterThan(effects[1]?.weakMagnitude ?? 1)
  })
})
